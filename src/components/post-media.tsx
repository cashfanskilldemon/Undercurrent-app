import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent, WheelEvent as ReactWheelEvent } from 'react';
import { Image as RNImage, Modal, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { ChevronLeft, ChevronRight, Play, X } from 'lucide-react-native';

import { colors } from '@/constants/theme';
import { API_BASE } from '@/lib/api';
import { readLocalPrefs } from '@/lib/settings';
import type { PostItem } from '@/lib/types';

type MediaPost = Pick<PostItem, 'image' | 'images' | 'videos' | 'altText'>;

const STRIP_GAP = 8;
/** 条带卡片默认宽高比（图片尺寸加载前兜底） */
const DEFAULT_CARD_RATIO = 0.92;
const TRANSITION_SLIDE = 'transform 400ms cubic-bezier(0.22, 1, 0.36, 1)';
const TRANSITION_BOUNCE = 'transform 380ms cubic-bezier(0.22, 1.18, 0.36, 1)';

const toAbsUri = (path: string) => (path.startsWith('http') ? path : `${API_BASE}${path}`);

/**
 * 帖子媒体区：参照 Threads 样式与交互。
 * - Web 端 2 张及以上用横向条带（限高 ~240–260px，每张独立圆角与细描边，>=3 张第 3 张露头）
 * - 支持跟手拖动（跨出容器仍可拖）、惯性滑行、超界橡皮筋回弹、悬停翻页箭头、触控板横滑及点击放大预览
 * - 原生端维持 1/2/3+ 图网格
 */
export function PostMedia({ post }: { post: MediaPost }) {
  const rawImages = post.images?.length ? post.images.slice(0, 9) : post.image ? [post.image] : [];
  const imageUris = rawImages.map(toAbsUri);
  const videos = post.videos ?? [];
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  if (!imageUris.length && !videos.length) return null;

  const isWeb = Platform.OS === 'web';
  const useStrip = isWeb && imageUris.length >= 2;

  return (
    <>
      {imageUris.length ? (
        useStrip ? (
          <MediaStrip uris={imageUris} altText={post.altText} onOpen={setLightboxIdx} />
        ) : imageUris.length === 1 && isWeb ? (
          <SingleWebImage uri={imageUris[0]} altText={post.altText} onOpen={() => setLightboxIdx(0)} />
        ) : (
          <View style={styles.grid}>
            {imageUris.map((uri, i) => (
              <Pressable
                key={uri}
                onPress={(e) => {
                  e.stopPropagation();
                  setLightboxIdx(i);
                }}
                style={[
                  styles.cell,
                  imageUris.length === 1 && styles.cellSingle,
                  imageUris.length === 2 && styles.cellHalf,
                ]}>
                <RNImage source={{ uri }} style={styles.nativeImg} resizeMode="cover" />
              </Pressable>
            ))}
          </View>
        )
      ) : null}

      {videos.length ? (
        <View style={styles.grid}>
          {videos.map((v) => {
            const uri = toAbsUri(v);
            return (
              <View key={v} style={[styles.cell, videos.length === 1 && styles.cellSingle]}>
                {isWeb ? (
                  createElement('video', {
                    src: uri,
                    controls: true,
                    playsInline: true,
                    autoPlay: readLocalPrefs().autoplayMutedVideo,
                    muted: readLocalPrefs().autoplayMutedVideo,
                    loop: readLocalPrefs().autoplayMutedVideo,
                    preload: 'metadata',
                    onPointerDown: (e: ReactMouseEvent) => e.stopPropagation(),
                    onPointerUp: (e: ReactMouseEvent) => e.stopPropagation(),
                    onClick: (e: ReactMouseEvent) => e.stopPropagation(),
                    style: {
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      backgroundColor: '#000',
                    } as any,
                  })
                ) : (
                  <View style={styles.videoFallback}>
                    <Play size={26} color="#ffffff" strokeWidth={2} fill="#ffffff" />
                  </View>
                )}
              </View>
            );
          })}
        </View>
      ) : null}

      <MediaLightbox uris={imageUris} altText={post.altText} index={lightboxIdx} onChange={setLightboxIdx} />
    </>
  );
}

/** Web 单图（参照 Threads）：按原图自然比例自适应缩放，限高不铺满全宽、不强制裁剪 */
function SingleWebImage({ uri, altText, onOpen }: { uri: string; altText?: string | null; onOpen: () => void }) {
  const { height: winH } = useWindowDimensions();
  const maxH = Math.min(420, Math.max(280, Math.round(winH * 0.5)));
  return (
    <View style={styles.singleWrap}>
      {createElement(
        'div',
        {
          onPointerDown: (e: ReactMouseEvent) => e.stopPropagation(),
          onPointerUp: (e: ReactMouseEvent) => e.stopPropagation(),
          onMouseDown: (e: ReactMouseEvent) => e.stopPropagation(),
          onMouseUp: (e: ReactMouseEvent) => e.stopPropagation(),
          onClick: (e: ReactMouseEvent) => {
            e.stopPropagation();
            e.preventDefault();
            onOpen();
          },
          style: { display: 'inline-block', maxWidth: '100%', cursor: 'pointer' },
        },
        createElement('img', {
          src: uri,
          alt: altText || '',
          loading: 'lazy',
          decoding: 'async',
          draggable: false,
          'data-testid': 'media-strip-img',
          style: {
            display: 'block',
            width: 'auto',
            height: 'auto',
            maxWidth: '100%',
            maxHeight: maxH,
            borderRadius: 10,
            border: `1px solid ${colors.border}`,
            backgroundColor: colors.accent,
            boxSizing: 'border-box',
            cursor: 'pointer',
          } as any,
        }),
      )}
    </View>
  );
}

/** Web 多图条带（参照 Threads）：限高紧凑卡片 + 按每张图自然宽高比自适应宽度 + 独立圆角描边 + GPU translate3d 拖动/惯性/回弹 */
function MediaStrip({ uris, altText, onOpen }: { uris: string[]; altText?: string | null; onOpen: (idx: number) => void }) {
  const [boxW, setBoxW] = useState(0);
  const [ratios, setRatios] = useState<Record<number, number>>({});
  const [edges, setEdges] = useState({ prev: false, next: false });

  const trackRef = useRef<HTMLDivElement | null>(null);
  const offRef = useRef(0);
  const maxOffRef = useRef(0);
  const dragRef = useRef({
    down: false,
    startX: 0,
    startOff: 0,
    moved: false,
    lastX: 0,
    lastT: 0,
    vx: 0,
    clickedIdx: -1,
  });

  // 参照 Threads：信息流多图高度约 228–248px，保持紧凑不占屏
  const stripH = boxW
    ? Math.min(248, Math.max(176, Math.round(boxW * 0.39)))
    : 232;

  const cardWidths = uris.map((_, i) => Math.round(stripH * (ratios[i] ?? DEFAULT_CARD_RATIO)));
  const totalW = cardWidths.reduce((sum, w) => sum + w, 0) + Math.max(0, uris.length - 1) * STRIP_GAP;
  const maxOff = boxW > 0 ? Math.max(0, totalW - boxW) : 0;
  maxOffRef.current = maxOff;

  const syncEdges = useCallback((x: number, maxVal = maxOffRef.current) => {
    const prev = x > 2;
    const next = maxVal > 2 && x < maxVal - 2;
    setEdges((cur) => (cur.prev === prev && cur.next === next ? cur : { prev, next }));
  }, []);

  const applyTransform = useCallback((x: number, transition = 'none') => {
    offRef.current = x;
    const el = trackRef.current;
    if (!el) return;
    el.style.transition = transition;
    el.style.transform = `translate3d(${-x}px, 0, 0)`;
  }, []);

  useEffect(() => {
    const clamped = Math.min(Math.max(offRef.current, 0), maxOff);
    if (Math.abs(clamped - offRef.current) > 0.5) applyTransform(clamped);
    syncEdges(clamped, maxOff);
  }, [maxOff, applyTransform, syncEdges]);

  const animateTo = useCallback(
    (target: number, bounce = false) => {
      const clamped = Math.min(Math.max(target, 0), maxOffRef.current);
      applyTransform(clamped, bounce ? TRANSITION_BOUNCE : TRANSITION_SLIDE);
      syncEdges(clamped);
    },
    [applyTransform, syncEdges],
  );

  // 拖动时绑定 window 监听，鼠标/触控移出条带外仍可继续拖动和正常松手
  useEffect(() => {
    if (Platform.OS !== 'web') return;

    const onWinMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d.down) return;
      const dx = e.clientX - d.startX;
      if (Math.abs(dx) > 4) d.moved = true;

      const now = performance.now();
      const dt = now - d.lastT;
      if (dt > 8) {
        const instVx = (e.clientX - d.lastX) / dt;
        d.vx = d.vx * 0.45 + instVx * 0.55;
        d.lastX = e.clientX;
        d.lastT = now;
      }

      const raw = d.startOff - dx;
      const lim = maxOffRef.current;
      const damped = raw < 0 ? raw * 0.28 : raw > lim ? lim + (raw - lim) * 0.28 : raw;
      applyTransform(damped, 'none');
    };

    const onWinUp = () => {
      const d = dragRef.current;
      if (!d.down) return;
      d.down = false;

      const cur = offRef.current;
      const lim = maxOffRef.current;
      if (cur < 0 || cur > lim) {
        animateTo(cur, true);
        return;
      }
      if (d.moved && Math.abs(d.vx) > 0.12) {
        animateTo(cur - d.vx * 220, false);
        return;
      }
      syncEdges(cur);
    };

    // 用捕获阶段监听，避免内部 div.onPointerUp stopPropagation 截断 window 上的松手回调
    window.addEventListener('pointermove', onWinMove, true);
    window.addEventListener('pointerup', onWinUp, true);
    window.addEventListener('pointercancel', onWinUp, true);
    return () => {
      window.removeEventListener('pointermove', onWinMove, true);
      window.removeEventListener('pointerup', onWinUp, true);
      window.removeEventListener('pointercancel', onWinUp, true);
    };
  }, [animateTo, applyTransform, syncEdges]);

  const onPointerDown = (e: any) => {
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // 读取当前正在进行的 CSS 动画实时位置，保证连续点击/拖拽衔接不断层
    const el = trackRef.current;
    if (el) {
      const mat = getComputedStyle(el).transform;
      if (mat && mat !== 'none') {
        const m = new DOMMatrixReadOnly(mat);
        offRef.current = -m.m41;
        applyTransform(offRef.current, 'none');
      }
    }
    const idxAttr = (e.target as HTMLElement | null)?.closest?.('[data-strip-idx]')?.getAttribute('data-strip-idx');
    dragRef.current = {
      down: true,
      startX: e.clientX,
      startOff: offRef.current,
      moved: false,
      lastX: e.clientX,
      lastT: performance.now(),
      vx: 0,
      clickedIdx: idxAttr != null ? Number(idxAttr) : -1,
    };
  };

  const onWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (maxOffRef.current <= 0) return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 1) return;
    e.preventDefault();
    e.stopPropagation();
    const next = Math.min(Math.max(offRef.current + e.deltaX, 0), maxOffRef.current);
    applyTransform(next, 'none');
    syncEdges(next);
  };

  const stopEvent = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
  };

  const onClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const d = dragRef.current;
    const targetIdxAttr = (e.target as HTMLElement | null)?.closest?.('[data-strip-idx]')?.getAttribute('data-strip-idx');
    const idx = d.clickedIdx >= 0 ? d.clickedIdx : targetIdxAttr != null ? Number(targetIdxAttr) : -1;
    if (!d.moved && idx >= 0) {
      onOpen(idx);
    }
    d.moved = false;
    d.clickedIdx = -1;
  };

  const stepBy = (dir: -1 | 1, e: ReactMouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const step = Math.max(220, Math.round(boxW * 0.56));
    animateTo(offRef.current + dir * step, false);
  };

  return (
    <View
      style={[styles.strip, { height: stripH }]}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0) setBoxW((prev) => (Math.abs(prev - w) < 1 ? prev : w));
      }}>
      {createElement(
        'div',
        {
          'data-testid': 'media-strip',
          onPointerDown,
          onPointerUp: stopEvent,
          onMouseDown: stopEvent,
          onMouseUp: stopEvent,
          onClick,
          onWheel,
          onDragStart: (e: ReactDragEvent<HTMLDivElement>) => e.preventDefault(),
          style: {
            width: '100%',
            height: '100%',
            overflow: 'hidden',
            position: 'relative',
            touchAction: 'pan-y',
            userSelect: 'none',
          },
        },
        createElement(
          'div',
          {
            ref: trackRef,
            style: {
              display: 'flex',
              flexDirection: 'row',
              gap: STRIP_GAP,
              height: '100%',
              willChange: 'transform',
              transform: `translate3d(${-offRef.current}px, 0, 0)`,
            },
          },
          uris.map((uri, i) =>
            createElement('img', {
              key: uri,
              src: uri,
              alt: altText || '',
              loading: 'lazy',
              decoding: 'async',
              draggable: false,
              'data-strip-idx': i,
              'data-testid': 'media-strip-img',
              onLoad: (e: any) => {
                const { naturalWidth: w, naturalHeight: h } = e.currentTarget || {};
                if (w > 0 && h > 0) {
                  const next = Math.min(1.65, Math.max(0.60, w / h));
                  setRatios((cur) => (cur[i] === next ? cur : { ...cur, [i]: next }));
                }
              },
              style: {
                width: cardWidths[i],
                height: '100%',
                flexShrink: 0,
                objectFit: 'cover',
                borderRadius: 10,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.accent,
                boxSizing: 'border-box',
                cursor: maxOff > 0 ? 'grab' : 'pointer',
                userSelect: 'none',
              } as any,
            }),
          ),
        ),
        edges.prev
          ? createElement(
              'button',
              {
                type: 'button',
                'aria-label': '上一张',
                'data-testid': 'media-strip-arrow',
                onPointerDown: stopEvent,
                onMouseDown: stopEvent,
                onPointerUp: stopEvent,
                onMouseUp: stopEvent,
                onClick: (e: ReactMouseEvent<HTMLDivElement>) => stepBy(-1, e),
                style: arrowCss('left'),
              },
              createElement(ChevronLeft, { size: 18, strokeWidth: 2.2, color: '#ffffff' }),
            )
          : null,
        edges.next
          ? createElement(
              'button',
              {
                type: 'button',
                'aria-label': '下一张',
                'data-testid': 'media-strip-arrow',
                onPointerDown: stopEvent,
                onMouseDown: stopEvent,
                onPointerUp: stopEvent,
                onMouseUp: stopEvent,
                onClick: (e: ReactMouseEvent<HTMLDivElement>) => stepBy(1, e),
                style: arrowCss('right'),
              },
              createElement(ChevronRight, { size: 18, strokeWidth: 2.2, color: '#ffffff' }),
            )
          : null,
      )}
    </View>
  );
}

const arrowCss = (side: 'left' | 'right') => ({
  position: 'absolute' as const,
  top: '50%',
  [side]: 10,
  marginTop: -17,
  width: 34,
  height: 34,
  borderRadius: 999,
  backgroundColor: 'rgba(18, 18, 18, 0.72)',
  backdropFilter: 'blur(8px)',
  border: '1px solid rgba(255, 255, 255, 0.16)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  padding: 0,
  zIndex: 4,
});

/** 点击图片打开的大图灯箱预览（支持左右切换、键盘 Esc/方向键、点击空白关闭） */
function MediaLightbox({
  uris,
  altText,
  index,
  onChange,
}: {
  uris: string[];
  altText?: string | null;
  index: number | null;
  onChange: (next: number | null) => void;
}) {
  const open = index !== null && index >= 0 && index < uris.length;
  const curIdx = open ? index : 0;

  useEffect(() => {
    if (!open || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onChange(null);
      else if (e.key === 'ArrowLeft' && curIdx > 0) onChange(curIdx - 1);
      else if (e.key === 'ArrowRight' && curIdx < uris.length - 1) onChange(curIdx + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, curIdx, uris.length, onChange]);

  if (!open) return null;

  return (
    <Modal transparent visible animationType="none" onRequestClose={() => onChange(null)}>
      <Pressable
        testID="media-lightbox-backdrop"
        style={styles.lbBackdrop}
        onPress={(e) => {
          e.stopPropagation?.();
          onChange(null);
        }}>
        <Pressable
          style={styles.lbClose}
          onPress={(e) => {
            e.stopPropagation();
            onChange(null);
          }}>
          <X size={20} strokeWidth={2} color="#ffffff" />
        </Pressable>

        {uris.length > 1 ? (
          <View style={styles.lbCounter}>
            <Text style={styles.lbCounterText}>
              {curIdx + 1} / {uris.length}
            </Text>
          </View>
        ) : null}

        {curIdx > 0 ? (
          <Pressable
            style={[styles.lbArrow, styles.lbArrowLeft]}
            onPress={(e) => {
              e.stopPropagation();
              onChange(curIdx - 1);
            }}>
            <ChevronLeft size={22} strokeWidth={2.2} color="#ffffff" />
          </Pressable>
        ) : null}

        {Platform.OS === 'web' ? (
          createElement('img', {
            key: uris[curIdx],
            src: uris[curIdx],
            alt: altText || '',
            'data-testid': 'media-lightbox-img',
            onClick: (e: ReactMouseEvent) => e.stopPropagation(),
            style: {
              maxWidth: '88vw',
              maxHeight: '86vh',
              objectFit: 'contain',
              borderRadius: 10,
              userSelect: 'none',
            } as any,
          })
        ) : (
          <RNImage source={{ uri: uris[curIdx] }} style={styles.lbNativeImg} resizeMode="contain" />
        )}

        {curIdx < uris.length - 1 ? (
          <Pressable
            style={[styles.lbArrow, styles.lbArrowRight]}
            onPress={(e) => {
              e.stopPropagation();
              onChange(curIdx + 1);
            }}>
            <ChevronRight size={22} strokeWidth={2.2} color="#ffffff" />
          </Pressable>
        ) : null}
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  singleWrap: { marginTop: 10, width: '100%' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  cell: {
    width: '32%',
    aspectRatio: 1,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.accent,
    overflow: 'hidden',
    flexGrow: 1,
  },
  cellSingle: { width: '100%', aspectRatio: 1.25, maxHeight: 440 },
  cellHalf: { width: '49%' },
  nativeImg: { width: '100%', height: '100%' },
  videoFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
  strip: {
    width: '100%',
    marginTop: 10,
    overflow: 'hidden',
    position: 'relative',
    touchAction: 'pan-y',
    userSelect: 'none',
  } as any,
  lbBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lbClose: {
    position: 'absolute',
    top: 20,
    right: 22,
    width: 40,
    height: 40,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  lbCounter: {
    position: 'absolute',
    top: 26,
    left: 24,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    zIndex: 10,
  },
  lbCounterText: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  lbArrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  lbArrowLeft: { left: 20 },
  lbArrowRight: { right: 20 },
  lbNativeImg: { width: '90%', height: '82%', borderRadius: 10 },
});
