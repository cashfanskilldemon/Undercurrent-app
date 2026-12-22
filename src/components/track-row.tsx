import { useRouter } from 'expo-router';
import { Heart, Pause, Play } from 'lucide-react-native';
import { createElement } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { mediaUri } from '@/components/post-grid';
import { colors, hueColor, radius, space, type } from '@/constants/theme';
import { formatCount, formatDuration, trackMeta } from '@/lib/format';
import { useAudioPlayer } from '@/lib/player';
import type { TrackItem } from '@/lib/types';

/** 社区作品行：显示真实 1:1 封面、复用全局单例播放器与同步点赞状态 */
export function TrackRow({ track, queue }: { track: TrackItem; queue?: TrackItem[] }) {
  const router = useRouter();
  const { current, playing, likeMap, playTrack, toggleLike } = useAudioPlayer();
  const isCurrent = current?.id === track.id;
  const isPlaying = isCurrent && playing;
  const coverUri = mediaUri(track.cover);
  const like = likeMap[track.id] ?? { liked: Boolean(track.liked), likes: track.likes ?? 0 };
  const hasAudio = Boolean(track.audioPath);

  return (
    <View
      testID="uc-track-row"
      style={[styles.row, isCurrent && styles.rowActive]}>
      <Pressable
        onPress={() => playTrack(track, queue)}
        style={styles.coverWrap}
        hitSlop={4}
        accessibilityLabel={isPlaying ? `暂停 ${track.title}` : `播放 ${track.title}`}>
        {coverUri ? (
          <Image source={{ uri: coverUri }} style={styles.coverImg} resizeMode="cover" />
        ) : (
          <View style={[styles.coverImg, { backgroundColor: hueColor(track.artist.hue, 32, 24) }]} />
        )}
        <View
          testID="uc-track-cover-play"
          {...(Platform.OS === 'web'
            ? ({ dataSet: { active: isCurrent ? 'true' : 'false' } } as any)
            : null)}
          style={[styles.playOverlay, isCurrent && styles.playOverlayOn]}>
          <View style={styles.playCircle}>
            {isPlaying ? (
              <Pause size={14} strokeWidth={2} color={colors.primaryForeground} fill={colors.primaryForeground} />
            ) : (
              <Play size={14} strokeWidth={2} color={colors.primaryForeground} fill={colors.primaryForeground} style={{ marginLeft: 2 }} />
            )}
          </View>
        </View>
      </Pressable>

      <Pressable onPress={() => router.push(`/track/${track.id}`)} style={styles.main}>
        <View style={styles.titleRow}>
          {isCurrent && Platform.OS === 'web'
            ? createElement(
                'span',
                {
                  className: 'uc-eq-bars',
                  'data-playing': isPlaying ? 'true' : 'false',
                  'aria-hidden': 'true',
                },
                createElement('span', { className: 'uc-eq-bar' }),
                createElement('span', { className: 'uc-eq-bar' }),
                createElement('span', { className: 'uc-eq-bar' }),
              )
            : null}
          <Text style={[styles.title, isCurrent && styles.titleActive]} numberOfLines={1}>
            {track.title}
          </Text>
          {!hasAudio ? (
            <View style={styles.noAudioPill}>
              <Text style={styles.noAudioText}>演示</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.artistRow}>
          <Avatar name={track.artist.name} hue={track.artist.hue} avatar={track.artist.avatar} size={15} />
          <Text style={styles.artist} numberOfLines={1}>
            {track.artist.name}
          </Text>
          <Text style={styles.dot}>·</Text>
          <Text style={styles.artist}>{formatDuration(track.duration)}</Text>
        </View>
        {track.blurb ? (
          <Text style={styles.blurb} numberOfLines={1}>{track.blurb}</Text>
        ) : null}
        <Text style={styles.meta} numberOfLines={1}>
          {trackMeta(track)}
        </Text>
      </Pressable>

      <View style={styles.right}>
        <Pressable
          onPress={() => toggleLike(track)}
          hitSlop={6}
          style={styles.likeBtn}
          accessibilityLabel={like.liked ? '取消点赞' : '点赞'}>
          <Heart
            size={15}
            color={like.liked ? '#ff3b45' : colors.mutedForeground}
            fill={like.liked ? '#ff3b45' : 'none'}
            strokeWidth={2}
          />
          <Text style={[styles.likeText, like.liked && styles.likeTextOn]}>
            {formatCount(like.likes)}
          </Text>
        </Pressable>
        <Text style={styles.plays}>{formatCount(track.plays)} 播放</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    borderRadius: radius.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowActive: {
    backgroundColor: colors.card,
  },
  coverWrap: {
    width: 68,
    height: 68,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: colors.elevated,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  coverImg: { width: '100%', height: '100%' },
  playOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playOverlayOn: {
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  playCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  main: {
    flex: 1,
    minWidth: 0,
    gap: 3,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 15, fontWeight: '700', color: colors.strong, flexShrink: 1 },
  titleActive: { letterSpacing: -0.1 },
  noAudioPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  noAudioText: { fontSize: 10, fontWeight: '600', color: colors.mutedForeground },
  artistRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  artist: { fontSize: 12.5, color: colors.mutedForeground },
  dot: { fontSize: 12, color: colors.mutedForeground },
  blurb: { fontSize: 12.5, color: colors.foreground },
  meta: { ...type.caption, color: colors.mutedForeground },

  right: { alignItems: 'flex-end', gap: 6 },
  likeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    height: 26,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  likeText: { fontSize: 11.5, fontWeight: '600', color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  likeTextOn: { color: colors.strong },
  plays: { fontSize: 11.5, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
});
