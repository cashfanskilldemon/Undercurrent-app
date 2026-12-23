import { useRouter } from 'expo-router';
import { ChevronRight, Pause, Play } from 'lucide-react-native';
import { createElement, memo, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { mediaUri } from '@/components/post-grid';
import { api } from '@/lib/api';
import { formatDuration } from '@/lib/format';
import { useAudioPlayer } from '@/lib/player';
import type { TrackBrief, TrackItem, UserBrief } from '@/lib/types';
import { buildFallbackPeaks } from '@/lib/waveform';

const web = Platform.OS === 'web';
const heroTok = (name: string, fallback: string) => (web ? `var(--uc-hero-${name}, ${fallback})` : fallback);

const HERO_BG = heroTok('bg', '#111113');
const HERO_BORDER = heroTok('border', 'rgba(255,255,255,0.1)');
const HERO_SCRIM = heroTok('scrim', 'rgba(8,8,10,0.48)');
const HERO_FG = heroTok('fg', '#ffffff');
const HERO_MUTED = heroTok('muted', 'rgba(255,255,255,0.68)');
const HERO_WAVE_UNPLAYED = heroTok('wave-unplayed', 'rgba(255,255,255,0.28)');
const HERO_WAVE_PLAYED = heroTok('wave-played', '#ffffff');
const HERO_COVER_BORDER = heroTok('cover-border', 'rgba(255,255,255,0.16)');
const HERO_COVER_SHADOW = heroTok('cover-shadow', '0 12px 28px rgba(0,0,0,0.42)');

const MiniBars = memo(function MiniBars({ peaks, filled, width }: { peaks: number[]; filled: boolean; width?: number }) {
  const color = filled ? HERO_WAVE_PLAYED : HERO_WAVE_UNPLAYED;
  if (web) {
    return createElement(
      'div',
      {
        style: {
          width: width != null ? `${width}px` : '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          gap: '2px',
          pointerEvents: 'none',
        },
      },
      peaks.map((h, i) =>
        createElement('div', {
          key: i,
          style: {
            flex: 1,
            minWidth: '1px',
            height: `${Math.round(h * 100)}%`,
            backgroundColor: color,
            borderRadius: '1px',
            opacity: filled ? 1 : 0.85,
          },
        }),
      ),
    );
  }
  return (
    <View pointerEvents="none" style={[styles.nativeBars, width != null ? { width } : { width: '100%' }]}>
      {peaks.map((h, i) => (
        <View
          key={i}
          style={{ flex: 1, height: `${Math.round(h * 100)}%`, backgroundColor: color, borderRadius: 1 }}
        />
      ))}
    </View>
  );
});

/**
 * 信息流 / 帖子详情内嵌作品卡片（/track/[id] Hero 展台的轻量微缩版）：
 * - 封面虚化环境底 + 左侧 96×96 1:1 高清专辑封面 + 右侧标题/BPM/时长/56 根细波形
 * - 复用 --uc-hero-* CSS 变量自动适配深浅主题
 * - 点卡片主体跳 /track/{id}；点封面播控钮按需拉取完整 TrackItem 原地播放并同步 MiniPlayer
 */
export function EmbeddedTrackCard({
  track,
  artist,
}: {
  track: TrackBrief;
  artist?: Pick<UserBrief, 'name' | 'hue'>;
}) {
  const router = useRouter();
  const { current, playing, position, duration, playTrack, togglePlay, getCurrentTime } = useAudioPlayer();
  const [busy, setBusy] = useState(false);
  const [waveW, setWaveW] = useState(340);
  const maskRef = useRef<HTMLDivElement | null>(null);

  const isCurrent = current?.id === track.id;
  const isPlaying = isCurrent && playing;
  const safeDur = isCurrent && duration > 0 ? duration : track.durationSec || 1;
  const progress = isCurrent ? Math.min(1, Math.max(0, position / safeDur)) : 0;
  const coverUri = mediaUri(track.cover);
  const peaks = useMemo(() => buildFallbackPeaks(track.id || 1, 56), [track.id]);

  // 播放态用 rAF 直接推进 clip-path，避免切页宽度变化时依赖 onLayout/waveW 闪烁
  useEffect(() => {
    if (!web) return;
    const setPct = (r: number) => {
      if (!maskRef.current) return;
      const clamped = Math.min(1, Math.max(0, r));
      maskRef.current.style.clipPath = `inset(0 ${((1 - clamped) * 100).toFixed(2)}% 0 0)`;
    };
    setPct(progress);
    if (!isPlaying) return;
    let raf = 0;
    const tick = () => {
      setPct(getCurrentTime() / safeDur);
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [isPlaying, progress, safeDur, getCurrentTime, track.id]);

  const openTrack = (e?: any) => {
    e?.stopPropagation?.();
    e?.preventDefault?.();
    router.push(`/track/${track.id}`);
  };

  const onTogglePlay = async (e?: any) => {
    e?.stopPropagation?.();
    e?.preventDefault?.();
    if (busy) return;
    if (isCurrent) {
      togglePlay();
      return;
    }
    setBusy(true);
    try {
      const full = await api.get<TrackItem>(`/api/tracks/${track.id}`);
      playTrack(full);
    } catch {
      router.push(`/track/${track.id}`);
    } finally {
      setBusy(false);
    }
  };

  const meta = [
    artist?.name,
    track.bpm ? `${track.bpm} BPM` : null,
    formatDuration(isCurrent && duration > 0 ? duration : track.durationSec),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      testID="uc-embed-track"
      onPress={openTrack}
      style={styles.card}
      accessibilityLabel={`打开作品 ${track.title}`}>
      {coverUri ? (
        <View testID="uc-embed-track-ambient" pointerEvents="none" style={styles.ambientWrap}>
          <Image source={{ uri: coverUri }} style={styles.ambientImg} resizeMode="cover" blurRadius={28} />
          <View style={styles.ambientScrim} />
        </View>
      ) : null}

      {/* 左侧 96×96 1:1 专辑封面 + 快捷播放圆钮 */}
      <View style={styles.coverBox}>
        {coverUri ? (
          <Image
            testID="uc-embed-track-cover"
            source={{ uri: coverUri }}
            style={styles.coverImg}
            resizeMode="cover"
          />
        ) : (
          <View style={[styles.coverImg, styles.coverFallback]} />
        )}
        <Pressable
          testID="uc-embed-track-play"
          onPress={onTogglePlay}
          hitSlop={6}
          style={styles.playOverlayBtn}
          accessibilityLabel={isPlaying ? '暂停' : '播放'}>
          {busy ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : isPlaying ? (
            <Pause size={15} color="#ffffff" fill="#ffffff" strokeWidth={2} />
          ) : (
            <Play size={15} color="#ffffff" fill="#ffffff" strokeWidth={2} style={{ marginLeft: 2 }} />
          )}
        </Pressable>
      </View>

      {/* 右侧：歌名 + 艺人/BPM/时长 + 微缩波形 */}
      <View style={styles.right}>
        <View style={styles.headRow}>
          <View style={styles.titleCol}>
            <Text style={styles.title} numberOfLines={1}>{track.title}</Text>
            <Text style={styles.meta} numberOfLines={1}>{meta}</Text>
          </View>
          <ChevronRight size={17} color={HERO_MUTED} strokeWidth={2} />
        </View>

        <View style={styles.waveBox} onLayout={web ? undefined : (e) => setWaveW(Math.max(120, e.nativeEvent.layout.width))}>
          <MiniBars peaks={peaks} filled={false} width={web ? undefined : waveW} />
          {web ? (
            createElement(
              'div',
              {
                ref: maskRef,
                style: {
                  position: 'absolute',
                  inset: 0,
                  clipPath: `inset(0 ${((1 - progress) * 100).toFixed(2)}% 0 0)`,
                  pointerEvents: 'none',
                },
              },
              <MiniBars peaks={peaks} filled />,
            )
          ) : (
            <View pointerEvents="none" style={[styles.nativeMask, { width: `${progress * 100}%` }]}>
              <MiniBars peaks={peaks} filled width={waveW} />
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 10,
    padding: 12,
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: HERO_BG,
    borderWidth: 1,
    borderColor: HERO_BORDER,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  ambientWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  ambientImg: {
    width: '100%',
    height: '100%',
    transform: [{ scale: 1.28 }],
  },
  ambientScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: HERO_SCRIM,
  },
  coverBox: {
    width: 96,
    height: 96,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: HERO_COVER_BORDER,
    flexShrink: 0,
    ...(web ? ({ boxShadow: HERO_COVER_SHADOW } as any) : null),
  },
  coverImg: { width: '100%', height: '100%' },
  coverFallback: { backgroundColor: '#1f1f23' },
  playOverlayBtn: {
    position: 'absolute',
    right: 7,
    bottom: 7,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(10,10,12,0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    ...(web ? ({ cursor: 'pointer', backdropFilter: 'blur(6px)' } as any) : null),
  },
  right: {
    flex: 1,
    minWidth: 0,
    height: 96,
    justifyContent: 'space-between',
    paddingVertical: 4,
    gap: 10,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleCol: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontSize: 16.5, lineHeight: 21, fontWeight: '800', color: HERO_FG },
  meta: { fontSize: 12.5, lineHeight: 16, color: HERO_MUTED, fontVariant: ['tabular-nums'] },
  waveBox: { height: 30, position: 'relative', overflow: 'hidden' },
  nativeBars: { height: '100%', flexDirection: 'row', alignItems: 'center', gap: 2 },
  nativeMask: { position: 'absolute', top: 0, bottom: 0, left: 0, overflow: 'hidden' },
});
