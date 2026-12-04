import { createElement, useEffect, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent } from 'react';
import { Animated, Image as RNImage, Platform, StyleSheet, View } from 'react-native';
import { Play } from 'lucide-react-native';

import { colors } from '@/constants/theme';
import { API_BASE } from '@/lib/api';
import type { PostItem } from '@/lib/types';

type MediaPost = Pick<PostItem, 'image' | 'images' | 'videos'>;

/**
 * 帖子媒体区：Web 端 2 张及以上用横向拖动条带（高度与原 2 图网格一致），单图整幅；视频照旧。
 * 原生端维持原来的 1/2/3+ 图网格（RNW 条带依赖鼠标拖动，原生沿用系统手势）。
 */
export function PostMedia({ post }: { post: MediaPost }) {
  const images = post.images?.length ? post.images.slice(0, 9) : post.image ? [post.image] : [];
  const videos = post.videos ?? [];
  if (!images.length && !videos.length) return null;

  const useStrip = Platform.OS === 'web' && images.length >= 2;

  return (
    <>
      {images.length ? (
        useStrip ? (
          <MediaStrip uris={images.map((img) => (img.startsWith('http') ? img : `${API_BASE}${img}`))} />
        ) : (
          <View style={styles.grid}>
            {images.map((img) => (
              <RNImage
                key={img}
                source={{ uri: img.startsWith('http') ? img : `${API_BASE}${img}` }}
                style={[
                  styles.cell,
                  images.length === 1 && styles.cellSingle,
                  images.length === 2 && styles.cellHalf,
                ]}
                resizeMode="cover"
              />
            ))}
          </View>
        )
      ) : null}

      {videos.length ? (
        <View style={styles.grid}>
          {videos.map((v) => {
            const uri = v.startsWith('http') ? v : `${API_BASE}${v}`;
            return (
              <View key={v} style={[styles.cell, videos.length === 1 && styles.cellSingle]}>
                {Platform.OS === 'web' ? (
                  createElement('video', {
                    src: uri,
                    controls: true,
                    playsInline: true,
                    preload: 'metadata',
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
    </>
  );
}

/** Web 端多图条带：高度锁在与 2 图网格相同（宽 ÷ 2.03）。跟手拖动 + 超界阻尼 + 松手回弹；拖过再松手不算点击 */
function MediaStrip({ uris }: { uris: string[] }) {
  const [boxW, setBoxW] = useState(0);
  const offset = useRef(new Animated.Value(0)).current;
  /** Animated.Value 的实时数值（addListener 同步），mousedown 时取它当起点 */
  const off = useRef(0);
  const drag = useRef({ down: false, startX: 0, startOff: 0, moved: false });

  useEffect(() => {
    const id = offset.addListener((v) => { off.current = v.value; });
    return () => offset.removeListener(id);
  }, [offset]);

  /** 图片 1:1、高 = 容器宽 ÷ 2.03，可位移的最大距离 */
  const cell = boxW / 2.03;
  const maxOff = Math.max(0, uris.length * cell + (uris.length - 1) * 4 - boxW);
  /** 拉出边界按 0.3 阻尼跟随，松手后 spring 弹回，有橡皮筋手感 */
  const rubber = (raw: number) =>
    raw < 0 ? raw * 0.3 : raw > maxOff ? maxOff + (raw - maxOff) * 0.3 : raw;

  const settle = () => {
    const target = Math.min(Math.max(off.current, 0), maxOff);
    if (Math.abs(off.current - target) > 0.5) {
      Animated.spring(offset, { toValue: target, speed: 24, bounciness: 10, useNativeDriver: false }).start();
    }
  };
  const onMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    offset.stopAnimation();
    drag.current = { down: true, startX: e.clientX, startOff: off.current, moved: false };
    e.preventDefault();
  };
  const onMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!drag.current.down) return;
    const dx = e.clientX - drag.current.startX;
    if (Math.abs(dx) > 4) drag.current.moved = true;
    offset.setValue(rubber(drag.current.startOff - dx));
  };
  /** 松手：拖动过就拦下 pointerup / mouseup，不让卡片收到，避免误触发跳详情；随后回弹 */
  const endDrag = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (drag.current.down && drag.current.moved) {
      e.stopPropagation();
      e.preventDefault();
    }
    drag.current.down = false;
    settle();
  };
  const onClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (drag.current.moved) { e.preventDefault(); e.stopPropagation(); }
  };
  const webHandlers: any = Platform.OS === 'web' ? {
    onMouseDown,
    onMouseMove,
    onMouseUp: endDrag,
    onPointerUp: endDrag,
    onMouseLeave: () => { drag.current.down = false; settle(); },
    onClickCapture,
    onDragStart: (e: ReactDragEvent<HTMLDivElement>) => e.preventDefault(),
  } : {};

  return (
    <View style={styles.strip} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)} {...webHandlers}>
      <Animated.View
        style={[styles.stripTrack, { transform: [{ translateX: Animated.multiply(offset, -1) }] }]}>
        {uris.map((uri) => createElement('img', {
          key: uri,
          src: uri,
          alt: '',
          draggable: false,
          style: styles.stripCell,
        }))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 10,
    borderRadius: 12,
    overflow: 'hidden',
  },
  cell: { width: '32%', aspectRatio: 1, backgroundColor: colors.accent, flexGrow: 1 },
  cellSingle: { width: '100%', aspectRatio: 1.25 },
  cellHalf: { width: '49.2%' },
  videoFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
  /* 条带容器：aspectRatio 2.03 让高度正好等于原 2 图网格的高度（每张 49.2% 宽方形）；
     位移交给内部 track 的 translateX，容器本身 overflow hidden */
  strip: {
    width: '100%', aspectRatio: 2.03, overflow: 'hidden',
    borderRadius: 12, cursor: 'grab', userSelect: 'none',
  } as any,
  stripTrack: {
    flexDirection: 'row', gap: 4, height: '100%',
  } as any,
  stripCell: {
    height: '100%', aspectRatio: '1 / 1', flexShrink: 0,
    objectFit: 'cover', backgroundColor: colors.accent,
  } as any,
});
