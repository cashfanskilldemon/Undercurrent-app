import {
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react-native';
import { createElement, useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { Avatar } from '@/components/avatar';
import { Logo } from '@/components/logo';
import { API_BASE, api } from '@/lib/api';
import { assetUrl, relativeTime } from '@/lib/format';
import { bumpRefresh } from '@/lib/refresh';
import type { StoryItem } from '@/lib/types';

const SLIDE_MS = 5000;

function mediaUri(file?: string | null): string {
  const u = assetUrl(file);
  if (!u) return '';
  if (u.startsWith('/img/')) return u;
  return u.startsWith('http') ? u : `${API_BASE}${u}`;
}

/**
 * Instagram 快拍 / 日常阅读器：
 * 全屏深底、居中 9:16 竖屏卡片、顶部进度条分段自动播放、暂停/继续、左右切换与本人删除/新增。
 */
export function StoryViewerModal({
  visible,
  stories,
  initialIndex = 0,
  isOwner = false,
  onClose,
  onAdd,
  onDeleted,
}: {
  visible: boolean;
  stories: StoryItem[];
  initialIndex?: number;
  isOwner?: boolean;
  onClose: () => void;
  onAdd?: () => void;
  onDeleted?: (deletedId: number) => void;
}) {
  const { width: winW, height: winH } = useWindowDimensions();
  const [index, setIndex] = useState(initialIndex);
  const [paused, setPaused] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (visible) {
      setIndex(Math.min(Math.max(0, initialIndex), Math.max(0, stories.length - 1)));
      setPaused(false);
      setMenuOpen(false);
      setProgress(0);
    }
  }, [visible, initialIndex, stories.length]);

  const current = stories[index];

  const goPrev = useCallback(() => {
    setMenuOpen(false);
    setProgress(0);
    setIndex((i) => Math.max(0, i - 1));
  }, []);

  const goNext = useCallback(() => {
    setMenuOpen(false);
    setProgress(0);
    if (index < stories.length - 1) {
      setIndex(index + 1);
    } else {
      onClose();
    }
  }, [index, stories.length, onClose]);

  // 自动播放进度（图片每张 5s，视频手动或播完）
  useEffect(() => {
    if (!visible || !current || paused || menuOpen || current.mediaKind === 'video') return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setProgress((prev) => {
        const next = prev + dt / SLIDE_MS;
        if (next >= 1) {
          setTimeout(goNext, 0);
          return 1;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [visible, current?.id, paused, menuOpen, current?.mediaKind, goNext]);

  // 键盘快捷键：Esc 关闭 / 左右切换 / 空格暂停
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === ' ') {
        e.preventDefault();
        setPaused((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onClose, goPrev, goNext]);

  if (!visible || !current) return null;

  const cardH = Math.min(820, Math.max(460, Math.round(winH * 0.9)));
  const cardW = Math.min(Math.round((cardH * 9) / 16), Math.max(290, winW - 110));
  const uri = mediaUri(current.mediaUrl);
  const author = current.author;

  const removeCurrent = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await api.delete(`/api/stories/${current.id}`);
      setMenuOpen(false);
      bumpRefresh();
      onDeleted?.(current.id);
      if (stories.length <= 1) {
        onClose();
      } else if (index >= stories.length - 1) {
        setIndex(stories.length - 2);
        setProgress(0);
      } else {
        setProgress(0);
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View testID="story-viewer-overlay" style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        {winW >= 720 ? (
          <View style={styles.brandCorner} pointerEvents="none">
            <Logo size={28} color="#ffffff" />
            <Text style={styles.brandText}>UNDERCURRENT</Text>
          </View>
        ) : null}

        <Pressable
          testID="story-viewer-close"
          onPress={onClose}
          hitSlop={12}
          style={styles.closeBtn}
          accessibilityLabel="关闭日常">
          <X size={26} color="#ffffff" strokeWidth={2} />
        </Pressable>

        <View style={styles.stageRow}>
          {winW >= 600 ? (
            <Pressable
              testID="story-prev-btn"
              onPress={goPrev}
              disabled={index === 0}
              style={[styles.navArrow, index === 0 && styles.navArrowHidden]}
              hitSlop={10}
              accessibilityLabel="上一条日常">
              <ChevronLeft size={20} color="#111111" strokeWidth={2.4} />
            </Pressable>
          ) : null}

          <View testID="story-viewer-card" style={[styles.card, { width: cardW, height: cardH }]}>
            {/* 媒体内容区 */}
            {current.mediaKind === 'video' && Platform.OS === 'web' ? (
              createElement('video', {
                key: uri,
                src: uri,
                controls: true,
                autoPlay: !paused,
                playsInline: true,
                onEnded: goNext,
                style: { width: '100%', height: '100%', objectFit: 'contain', backgroundColor: '#000' },
              })
            ) : (
              <Image source={{ uri }} style={styles.media} resizeMode="contain" />
            )}

            {/* 左右点击切换区域（媒体层之上，工具栏之下） */}
            {current.mediaKind !== 'video' ? (
              <View style={styles.tapZones} pointerEvents="box-none">
                <Pressable onPress={goPrev} style={styles.tapHalf} accessibilityLabel="上一条" />
                <Pressable onPress={goNext} style={styles.tapHalf} accessibilityLabel="下一条" />
              </View>
            ) : null}

            {/* 顶部暗角遮罩，保证白字进度条在亮色图片上依然清晰 */}
            <View style={styles.topScrim} pointerEvents="none" />

            {/* 顶部进度条 + 标题栏 */}
            <View style={styles.topBar}>
              <View style={styles.progressRow}>
                {stories.map((st, i) => {
                  const pct = i < index ? 1 : i === index ? progress : 0;
                  return (
                    <View key={st.id} style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${Math.round(pct * 100)}%` as any }]} />
                    </View>
                  );
                })}
              </View>

              <View style={styles.headRow}>
                <View style={styles.headLeft}>
                  <Avatar
                    name={author?.name ?? '我'}
                    hue={author?.hue ?? 122}
                    avatar={author?.avatar}
                    size={32}
                  />
                  <Text style={styles.headTitle} numberOfLines={1}>
                    {current.title || '日常'}
                  </Text>
                  <Text style={styles.headTime}>{relativeTime(current.createdAt)}</Text>
                </View>

                <View style={styles.headRight}>
                  <Pressable
                    testID="story-pause-btn"
                    onPress={() => setPaused((v) => !v)}
                    hitSlop={10}
                    accessibilityLabel={paused ? '继续播放' : '暂停'}>
                    {paused ? (
                      <Play size={18} color="#ffffff" fill="#ffffff" strokeWidth={1.8} />
                    ) : (
                      <Pause size={18} color="#ffffff" fill="#ffffff" strokeWidth={1.8} />
                    )}
                  </Pressable>
                  <Pressable
                    testID="story-more-btn"
                    onPress={() => setMenuOpen((v) => !v)}
                    hitSlop={10}
                    accessibilityLabel="更多选项">
                    <MoreHorizontal size={20} color="#ffffff" strokeWidth={2.2} />
                  </Pressable>
                </View>
              </View>
            </View>

            {/* 弹出菜单：新增 / 删除 */}
            {menuOpen ? (
              <View testID="story-menu-popover" style={styles.menuPop}>
                {isOwner && onAdd ? (
                  <Pressable
                    onPress={() => {
                      setMenuOpen(false);
                      onClose();
                      onAdd();
                    }}
                    style={styles.menuRow}>
                    <Plus size={16} color="#ffffff" strokeWidth={2} />
                    <Text style={styles.menuText}>新增日常</Text>
                  </Pressable>
                ) : null}
                {isOwner ? (
                  <Pressable
                    testID="story-delete-btn"
                    onPress={removeCurrent}
                    disabled={deleting}
                    style={styles.menuRow}>
                    {deleting ? (
                      <ActivityIndicator size="small" color="#ff4d57" />
                    ) : (
                      <Trash2 size={16} color="#ff4d57" strokeWidth={2} />
                    )}
                    <Text style={styles.menuDanger}>删除这条日常</Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => setMenuOpen(false)} style={[styles.menuRow, styles.menuRowLast]}>
                  <Text style={styles.menuMuted}>取消</Text>
                </Pressable>
              </View>
            ) : null}

            {/* 底部配文 */}
            {current.caption ? (
              <View style={styles.captionBar} pointerEvents="none">
                <Text style={styles.captionText}>{current.caption}</Text>
              </View>
            ) : null}
          </View>

          {winW >= 600 ? (
            <Pressable
              testID="story-next-btn"
              onPress={goNext}
              style={styles.navArrow}
              hitSlop={10}
              accessibilityLabel="下一条日常">
              <ChevronRight size={20} color="#111111" strokeWidth={2.4} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: '#1a1a1a',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  brandCorner: {
    position: 'absolute',
    top: 20,
    left: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 20,
  },
  brandText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: '#ffffff',
  },
  closeBtn: {
    position: 'absolute',
    top: 18,
    right: 22,
    zIndex: 20,
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  navArrow: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowHidden: {
    opacity: 0,
    pointerEvents: 'none',
  },
  card: {
    borderRadius: 12,
    backgroundColor: '#000000',
    overflow: 'hidden',
    position: 'relative',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 24px 64px rgba(0,0,0,0.65)' } as any) : null),
  },
  media: {
    width: '100%',
    height: '100%',
  },
  tapZones: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    zIndex: 2,
  },
  tapHalf: {
    flex: 1,
  },
  topScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 110,
    zIndex: 3,
    ...(Platform.OS === 'web'
      ? ({ backgroundImage: 'linear-gradient(to bottom, rgba(0,0,0,0.62), rgba(0,0,0,0))' } as any)
      : { backgroundColor: 'rgba(0,0,0,0.28)' }),
  },
  topBar: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    zIndex: 5,
    gap: 12,
  },
  progressRow: {
    flexDirection: 'row',
    gap: 4,
  },
  progressTrack: {
    flex: 1,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.34)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#ffffff',
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minWidth: 0,
  },
  headTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    flexShrink: 1,
  },
  headTime: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.7)',
  },
  headRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  menuPop: {
    position: 'absolute',
    top: 66,
    right: 14,
    zIndex: 10,
    minWidth: 150,
    borderRadius: 12,
    backgroundColor: 'rgba(28,28,28,0.96)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.12)',
  },
  menuRowLast: {
    borderBottomWidth: 0,
    justifyContent: 'center',
  },
  menuText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#ffffff',
  },
  menuDanger: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#ff4d57',
  },
  menuMuted: {
    fontSize: 13.5,
    color: 'rgba(255,255,255,0.72)',
  },
  captionBar: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 18,
    zIndex: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.58)',
  },
  captionText: {
    fontSize: 13.5,
    lineHeight: 20,
    color: '#ffffff',
    textAlign: 'center',
  },
});
