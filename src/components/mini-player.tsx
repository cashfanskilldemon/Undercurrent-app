import { usePathname, useRouter } from 'expo-router';
import { ChevronUp, Repeat, Repeat1, Shuffle, Volume2, VolumeX, X } from 'lucide-react-native';
import { createElement, useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { mediaUri } from '@/components/post-grid';
import { colors, hueColor, radius } from '@/constants/theme';
import { formatDuration } from '@/lib/format';
import { useAudioPlayer } from '@/lib/player';
import { useBreakpoint } from '@/lib/use-breakpoint';

/** 实心精修播控图标（比通用细线图标更压得住 36px 主圆钮） */
function PlayGlyph({ size = 14, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none" style={{ marginLeft: 2 }}>
      <Path d="M4 2.8C4 2.15 4.72 1.75 5.28 2.1L13.1 7.3C13.62 7.62 13.62 8.38 13.1 8.7L5.28 13.9C4.72 14.25 4 13.85 4 13.2V2.8Z" fill={color} />
    </Svg>
  );
}

function PauseGlyph({ size = 14, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <Path d="M4 2.6H6.6V13.4H4V2.6ZM9.4 2.6H12V13.4H9.4V2.6Z" fill={color} stroke={color} strokeWidth={0.8} strokeLinejoin="round" />
    </Svg>
  );
}

function SkipGlyph({ dir, color }: { dir: 'prev' | 'next'; color: string }) {
  return (
    <Svg
      width={16}
      height={16}
      viewBox="0 0 16 16"
      fill="none"
      style={dir === 'prev' ? { transform: [{ scaleX: -1 }] } : undefined}>
      <Path d="M3.2 3.3C3.2 2.75 3.82 2.42 4.28 2.74L10.7 7.24C11.1 7.52 11.1 8.12 10.7 8.4L4.28 12.9C3.82 13.22 3.2 12.89 3.2 12.34V3.3Z" fill={color} />
      <Path d="M12.4 3V12.6" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

function MiniHeartIcon({ color, filled }: { color: string; filled: boolean }) {
  return (
    <Svg width={17} height={17} viewBox="2 2 20 20" fill="none" stroke={color}>
      <Path
        d="M12 19.6L5.1 13.1C3.2 11.2 3.2 8 5.2 6.1C7 4.4 9.9 4.7 11.5 6.6L12 7.2L12.5 6.6C14.1 4.7 17 4.4 18.8 6.1C20.8 8 20.8 11.2 18.9 13.1L12 19.6Z"
        strokeWidth={1.55}
        strokeLinejoin="round"
        fill={filled ? color : 'none'}
      />
    </Svg>
  );
}

/**
 * 极细自定义滑轨（替代浏览器默认粗圆头 <input type="range">）：
 * - 静息 3px，悬停或拖拽时变 4px 并浮现 10px 圆点
 * - 播放态通过外部 ref 直写 style（60fps 零 React 重渲染）
 */
function HairlineSlider({
  value,
  disabled,
  width,
  ariaLabel,
  fillRef,
  thumbRef,
  onDragChange,
  onScrub,
  onCommit,
}: {
  value: number;
  disabled?: boolean;
  width?: number;
  ariaLabel: string;
  fillRef?: React.RefObject<HTMLDivElement | null>;
  thumbRef?: React.RefObject<HTMLDivElement | null>;
  onDragChange?: (dragging: boolean) => void;
  onScrub?: (ratio: number) => void;
  onCommit: (ratio: number) => void;
}) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const lastRef = useRef(value);

  const ratioFromClientX = (clientX: number) => {
    const el = railRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const applyDom = (r: number) => {
    const pct = `${(r * 100).toFixed(3)}%`;
    if (fillRef?.current) fillRef.current.style.width = pct;
    if (thumbRef?.current) thumbRef.current.style.left = pct;
  };

  const clamped = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  const pct = `${(clamped * 100).toFixed(3)}%`;

  return createElement(
    'div',
    {
      ref: railRef,
      role: 'slider',
      tabIndex: disabled ? -1 : 0,
      'aria-label': ariaLabel,
      'aria-disabled': disabled ? 'true' : 'false',
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      'aria-valuenow': Math.round(clamped * 100),
      'data-dragging': 'false',
      className: 'uc-mini-slider',
      style: width ? { width } : { flex: 1, minWidth: 0 },
      onPointerDown: (e: any) => {
        if (disabled) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        e.currentTarget.dataset.dragging = 'true';
        draggingRef.current = true;
        onDragChange?.(true);
        const r = ratioFromClientX(e.clientX);
        lastRef.current = r;
        applyDom(r);
        onScrub?.(r);
      },
      onPointerMove: (e: any) => {
        if (!draggingRef.current || disabled) return;
        const r = ratioFromClientX(e.clientX);
        lastRef.current = r;
        applyDom(r);
        onScrub?.(r);
      },
      onPointerUp: (e: any) => {
        if (!draggingRef.current) return;
        draggingRef.current = false;
        e.currentTarget.dataset.dragging = 'false';
        onDragChange?.(false);
        e.currentTarget.releasePointerCapture?.(e.pointerId);
        onCommit(lastRef.current);
      },
      onPointerCancel: (e: any) => {
        if (!draggingRef.current) return;
        draggingRef.current = false;
        e.currentTarget.dataset.dragging = 'false';
        onDragChange?.(false);
        onCommit(lastRef.current);
      },
      onKeyDown: (e: any) => {
        if (disabled) return;
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          onCommit(Math.min(1, clamped + 0.05));
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          onCommit(Math.max(0, clamped - 0.05));
        }
      },
    },
    createElement(
      'div',
      { className: 'uc-mini-slider-track' },
      createElement('div', {
        ref: fillRef,
        className: 'uc-mini-slider-fill',
        style: { width: pct },
      }),
      createElement('div', {
        ref: thumbRef,
        className: 'uc-mini-slider-thumb',
        style: { left: pct },
      }),
    ),
  );
}

/**
 * 全局底部常驻磨砂播放条（挂在 _layout.tsx，切页不断歌）：
 * - 极细悬浮显点进度/音量轨 + 封面微光背景 + 精修实心播控
 * - 固定 70px 高度，与 /messages、/post/[id] 底部避让量一致
 */
export function MiniPlayer() {
  const router = useRouter();
  const pathname = usePathname();
  const { wide } = useBreakpoint();
  const { width } = useWindowDimensions();
  const {
    current,
    playing,
    buffering,
    error,
    position,
    duration,
    volume,
    muted,
    playMode,
    likeMap,
    hasPrev,
    hasNext,
    togglePlay,
    prev,
    next,
    cyclePlayMode,
    seekTo,
    getCurrentTime,
    setVolume,
    toggleMute,
    toggleLike,
    close,
  } = useAudioPlayer();

  const scrubbingRef = useRef(false);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const timeRef = useRef<HTMLSpanElement | null>(null);

  const safeDur = duration > 0 ? duration : 1;
  useEffect(() => {
    if (Platform.OS !== 'web' || !current || !playing) return;
    let raf = 0;
    const tick = () => {
      if (!scrubbingRef.current) {
        const cur = getCurrentTime();
        const pct = `${(Math.min(1, Math.max(0, cur / safeDur)) * 100).toFixed(3)}%`;
        if (fillRef.current) fillRef.current.style.width = pct;
        if (thumbRef.current) thumbRef.current.style.left = pct;
        if (timeRef.current) timeRef.current.textContent = formatDuration(cur);
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [current?.id, playing, getCurrentTime, safeDur]);

  if (!current) return null;

  const coverUri = mediaUri(current.cover);
  const like = likeMap[current.id] ?? { liked: Boolean(current.liked), likes: current.likes };
  const ratio = Math.min(1, Math.max(0, position / safeDur));
  const showVolume = Platform.OS === 'web' && width >= 760;
  const compact = width < 760;
  const isTabRoute = ['/', '/home', '/discover', '/messages', '/notifications', '/tracks', '/plugins', '/me'].includes(pathname);
  const bottomOffset = !wide && isTabRoute ? 58 : 0;
  const sideWidth = width >= 980 ? 250 : 196;
  const web = Platform.OS === 'web';

  return (
    <View
      testID="uc-mini-player"
      style={[
        styles.bar,
        compact && styles.barCompact,
        web
          ? ({
              position: 'fixed',
              left: 0,
              right: 0,
              bottom: bottomOffset,
              zIndex: 40,
              overflow: 'hidden',
            } as any)
          : null,
      ]}>
      {compact ? (
        <View pointerEvents="none" style={styles.compactProgressTrack}>
          <View style={[styles.progressFill, { width: `${Math.round(ratio * 100)}%` }]} />
        </View>
      ) : null}
      {/* 左侧封面环境微光（极克制氛围染底，随切歌变色） */}
      {web && coverUri ? (
        <View style={styles.ambientWrap} pointerEvents="none">
          {createElement('img', {
            src: coverUri,
            alt: '',
            className: 'uc-mini-ambient-img',
            style: {
              width: 320,
              height: 180,
              objectFit: 'cover',
              transform: 'translate(-40px, -55px)',
            },
          })}
        </View>
      ) : null}

      {/* 左侧：点击专辑封面/歌名进入歌词与评论详情页；点作者名去作者主页 */}
      <Pressable
        testID="uc-mini-album-btn"
        onPress={() => router.push(`/track/${current.id}`)}
        style={[styles.trackInfo, compact ? styles.trackInfoCompact : { width: sideWidth }]}>
        <View
          testID="uc-mini-cover-wrap"
          style={[
            styles.coverWrap,
            compact && styles.coverWrapCompact,
            web ? ({ borderColor: 'var(--uc-mini-cover-ring)' } as any) : null,
          ]}>
          {coverUri ? (
            <Image source={{ uri: coverUri }} style={styles.cover} resizeMode="cover" />
          ) : (
            <View style={[styles.cover, { backgroundColor: hueColor(current.artist.hue, 32, 24) }]} />
          )}
          {web ? (
            <View testID="uc-mini-cover-cue" style={styles.coverCue}>
              <ChevronUp size={15} color="#ffffff" strokeWidth={2.4} />
            </View>
          ) : null}
        </View>
        <View style={styles.meta}>
          <Text style={styles.title} numberOfLines={1}>{current.title}</Text>
          <Text
            onPress={(e) => {
              e.stopPropagation();
              router.push(`/u/${current.artist.handle}`);
            }}
            style={[styles.artist, error && styles.errorText]}
            numberOfLines={1}>
            {error || current.artist.name}
          </Text>
        </View>
      </Pressable>

      {/* 中间：精修播控 + 极细悬浮显点进度条 */}
      <View style={compact ? styles.centerCompact : styles.center}>
        <View style={[styles.controls, compact && styles.controlsCompact]}>
          {!compact ? (
            <Pressable
              testID="uc-mini-mode-btn"
              onPress={cyclePlayMode}
              hitSlop={6}
              style={styles.ctrlIcon}
              accessibilityLabel={
                playMode === 'order' ? '列表循环' : playMode === 'shuffle' ? '随机播放' : '单曲循环'
              }>
              {playMode === 'shuffle' ? (
                <Shuffle size={14} color={colors.strong} strokeWidth={2.1} />
              ) : playMode === 'repeat-one' ? (
                <Repeat1 size={15} color={colors.strong} strokeWidth={2.1} />
              ) : (
                <Repeat size={14} color={colors.mutedForeground} strokeWidth={1.9} />
              )}
              {playMode !== 'order' ? <View style={styles.modeDot} /> : null}
            </Pressable>
          ) : null}

          <Pressable
            testID="uc-mini-icon-prev"
            onPress={prev}
            disabled={!hasPrev && position <= 3}
            hitSlop={8}
            style={[styles.ctrlIcon, !hasPrev && position <= 3 && styles.ctrlDisabled]}
            accessibilityLabel="上一首">
            <SkipGlyph dir="prev" color={colors.strong} />
          </Pressable>

          <Pressable
            testID="uc-mini-play-btn"
            onPress={togglePlay}
            style={styles.playBtn}
            accessibilityLabel={playing ? '暂停' : '播放'}>
            {buffering ? (
              <ActivityIndicator size="small" color={colors.primaryForeground} />
            ) : playing ? (
              <PauseGlyph size={14} color={colors.primaryForeground} />
            ) : (
              <PlayGlyph size={14} color={colors.primaryForeground} />
            )}
          </Pressable>

          <Pressable
            testID="uc-mini-icon-next"
            onPress={next}
            disabled={!hasNext}
            hitSlop={8}
            style={[styles.ctrlIcon, !hasNext && styles.ctrlDisabled]}
            accessibilityLabel="下一首">
            <SkipGlyph dir="next" color={colors.strong} />
          </Pressable>
        </View>

        {!compact ? (
        <View style={styles.progressRow}>
          {web ? (
            createElement(
              'span',
              {
                ref: timeRef,
                style: {
                  width: 36,
                  flexShrink: 0,
                  textAlign: 'right',
                  fontSize: 11,
                  lineHeight: '14px',
                  color: colors.mutedForeground,
                  fontVariantNumeric: 'tabular-nums',
                  opacity: 0.85,
                },
              },
              formatDuration(position),
            )
          ) : (
            <Text style={[styles.time, { textAlign: 'right' }]}>{formatDuration(position)}</Text>
          )}
          {web ? (
            <HairlineSlider
              value={ratio}
              disabled={!current.audioPath}
              ariaLabel="播放进度"
              fillRef={fillRef}
              thumbRef={thumbRef}
              onDragChange={(d) => {
                scrubbingRef.current = d;
              }}
              onScrub={(r) => {
                if (timeRef.current) timeRef.current.textContent = formatDuration(r * duration);
              }}
              onCommit={(r) => {
                if (timeRef.current) timeRef.current.textContent = formatDuration(r * duration);
                seekTo(r);
              }}
            />
          ) : (
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.round(ratio * 100)}%` }]} />
            </View>
          )}
          <Text style={[styles.time, { textAlign: 'left' }]}>{formatDuration(duration)}</Text>
        </View>
        ) : null}
      </View>

      {/* 右侧：点赞 + 极细音量 + 关闭释放 */}
      <View style={[styles.right, compact ? styles.rightCompact : { width: sideWidth }]}>
        <Pressable
          testID="uc-mini-icon-like"
          onPress={() => toggleLike(current)}
          hitSlop={8}
          style={styles.ctrlIcon}
          accessibilityLabel={like.liked ? '取消点赞' : '点赞'}>
          <MiniHeartIcon color={like.liked ? '#ff3b45' : colors.action} filled={like.liked} />
        </Pressable>

        {showVolume ? (
          <View style={styles.volWrap}>
            <Pressable
              testID="uc-mini-icon-vol"
              onPress={toggleMute}
              hitSlop={6}
              style={styles.ctrlIcon}
              accessibilityLabel={muted || volume === 0 ? '取消静音' : '静音'}>
              {muted || volume === 0 ? (
                <VolumeX size={16} color={colors.mutedForeground} strokeWidth={1.85} />
              ) : (
                <Volume2 size={16} color={colors.action} strokeWidth={1.85} />
              )}
            </Pressable>
            <HairlineSlider
              value={muted ? 0 : volume}
              width={74}
              ariaLabel="音量"
              onScrub={(r) => setVolume(r)}
              onCommit={(r) => setVolume(r)}
            />
          </View>
        ) : null}

        <Pressable
          testID="uc-mini-close-btn"
          onPress={close}
          hitSlop={8}
          style={styles.ctrlIcon}
          accessibilityLabel="关闭播放器">
          <X size={16} color={colors.mutedForeground} strokeWidth={1.85} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 70,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 20,
    paddingHorizontal: 18,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  barCompact: {
    height: 60,
    gap: 8,
    paddingHorizontal: 10,
  },
  compactProgressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 2,
    backgroundColor: colors.border,
    zIndex: 2,
  },
  ambientWrap: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 380,
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? ({
          WebkitMaskImage: 'linear-gradient(to right, #000 0%, rgba(0,0,0,0.45) 55%, transparent 100%)',
          maskImage: 'linear-gradient(to right, #000 0%, rgba(0,0,0,0.45) 55%, transparent 100%)',
        } as any)
      : null),
  },
  trackInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
    zIndex: 1,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  trackInfoCompact: {
    flex: 1,
    gap: 8,
  },
  coverWrap: {
    width: 48,
    height: 48,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.elevated,
    position: 'relative',
  },
  coverWrapCompact: {
    width: 40,
    height: 40,
    flexShrink: 0,
  },
  cover: {
    width: '100%',
    height: '100%',
  },
  coverCue: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: { flex: 1, minWidth: 0, gap: 3 },
  title: {
    fontSize: 13.5,
    lineHeight: 17,
    fontWeight: '600',
    letterSpacing: -0.15,
    color: colors.strong,
  },
  artist: { fontSize: 12, lineHeight: 15, color: colors.action },
  errorText: { color: colors.destructive },

  center: {
    flex: 1,
    maxWidth: 520,
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 8,
    zIndex: 1,
  },
  centerCompact: {
    flexShrink: 0,
    alignItems: 'center',
    zIndex: 1,
  },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  controlsCompact: { gap: 2 },
  rightCompact: {
    width: 'auto',
    flexShrink: 0,
    gap: 2,
  },
  ctrlIcon: {
    width: 30,
    height: 30,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  ctrlDisabled: { opacity: 0.3 },
  modeDot: {
    position: 'absolute',
    bottom: 2,
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.strong,
  },
  playBtn: {
    width: 36,
    height: 36,
    flexShrink: 0,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  progressRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  time: {
    fontSize: 11,
    lineHeight: 14,
    color: colors.mutedForeground,
    width: 36,
    flexShrink: 0,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    opacity: 0.85,
  },
  progressTrack: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: colors.strong },

  right: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    zIndex: 1,
  },
  volWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, marginRight: 2 },
});
