import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Disc3, ExternalLink } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { mediaUri } from '@/components/post-grid';
import {
  RatingComments,
  ScorePicker,
  type RatingSummary,
  type TopCommentPreview,
} from '@/components/score-picker';
import { colors, radius, space } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatDuration } from '@/lib/format';
import { useBreakpoint } from '@/lib/use-breakpoint';

type ExternalSongDetail = {
  id: number;
  source: 'netease' | 'spotify';
  externalId: string;
  title: string;
  artistName: string;
  albumName?: string | null;
  coverUrl?: string | null;
  durationSec?: number;
  externalUrl?: string | null;
  previewUrl?: string | null;
};

type SongRatingPayload = {
  song: ExternalSongDetail;
  rating: RatingSummary;
};

const SOURCE_NAME: Record<string, string> = {
  netease: '网易云音乐',
  spotify: 'Spotify',
};

/** 站外歌曲评分详情页（来自网易云 / Spotify 搜索自动入库）：封面 + 外链 + -10~+10 打分 + 评论区 */
export default function SongRatingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const songId = Number(id ?? 0);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { wide } = useBreakpoint();

  const [song, setSong] = useState<ExternalSongDetail | null>(null);
  const [summary, setSummary] = useState<RatingSummary | null>(null);
  const [topComment, setTopComment] = useState<TopCommentPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    if (!songId) {
      setErr('无效的歌曲 ID');
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr('');
    try {
      const res = await api.get<SongRatingPayload>(`/api/ratings/song/${songId}`);
      setSong(res.song);
      setSummary(res.rating);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, [songId]);

  useEffect(() => {
    load();
  }, [load]);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const coverUri = mediaUri(song?.coverUrl);

  const openExternal = () => {
    if (!song?.externalUrl) return;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(song.externalUrl, '_blank', 'noopener,noreferrer');
    } else {
      Linking.openURL(song.externalUrl).catch(() => {});
    }
  };

  return (
    <View style={styles.screen}>
      {!wide ? (
        <View style={[styles.mobileHeader, { paddingTop: insets.top + 10 }]}>
          <Pressable onPress={goBack} hitSlop={8} style={styles.backBtn} accessibilityLabel="返回">
            <ArrowLeft size={18} color={colors.strong} strokeWidth={2} />
          </Pressable>
          <Text style={styles.mobileHeaderTitle} numberOfLines={1}>
            {song?.title ?? ''}
          </Text>
          <View style={{ width: 34 }} />
        </View>
      ) : null}

      {loading && !song ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.mutedForeground} />
        </View>
      ) : err && !song ? (
        <View style={styles.center}>
          <Text style={styles.errText}>{err}</Text>
          <Pressable onPress={load} style={styles.ghostBtn}>
            <Text style={styles.ghostBtnText}>重试</Text>
          </Pressable>
        </View>
      ) : song ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.content,
            { paddingTop: wide ? 28 : 16, paddingBottom: insets.bottom + 48 },
          ]}>
          {wide ? (
            <Pressable onPress={goBack} hitSlop={8} style={styles.backBtn} accessibilityLabel="返回">
              <ArrowLeft size={18} color={colors.strong} strokeWidth={2} />
            </Pressable>
          ) : null}

          <View style={styles.hero}>
            {coverUri ? (
              <Image source={{ uri: coverUri }} style={styles.cover} />
            ) : (
              <View style={[styles.cover, styles.coverFallback]}>
                <Disc3 size={32} color={colors.mutedForeground} />
              </View>
            )}
            <View style={styles.heroMeta}>
              <View style={styles.badgeLine}>
                <View style={styles.sourceBadge}>
                  <Text style={styles.sourceBadgeText}>
                    {SOURCE_NAME[song.source] ?? song.source}
                  </Text>
                </View>
                {song.durationSec ? (
                  <Text style={styles.durationText}>{formatDuration(song.durationSec)}</Text>
                ) : null}
              </View>
              <Text style={styles.title}>{song.title}</Text>
              <Text style={styles.subtitle} numberOfLines={2}>
                {[song.artistName, song.albumName].filter(Boolean).join(' · ')}
              </Text>
              {song.externalUrl ? (
                <Pressable onPress={openExternal} style={styles.extBtn}>
                  <ExternalLink size={13} color={colors.strong} strokeWidth={2} />
                  <Text style={styles.extBtnText}>去 {SOURCE_NAME[song.source] ?? '原站'} 收听</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <ScorePicker
            targetType="song"
            targetId={song.id}
            summary={summary}
            topComment={topComment}
            onChange={setSummary}
          />

          <RatingComments
            targetType="song"
            targetId={song.id}
            placeholder="写下评价"
            onTopCommentChange={setTopComment}
            onCountChange={(count) =>
              setSummary((prev) => (prev ? { ...prev, commentCount: count } : prev))
            }
          />
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  mobileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: space.lg,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  mobileHeaderTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: colors.strong,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  errText: { fontSize: 13, lineHeight: 18, color: colors.destructive },
  ghostBtn: {
    height: 34,
    paddingHorizontal: 18,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostBtnText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.strong },
  content: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    paddingTop: 22,
    paddingBottom: 22,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  cover: {
    width: 104,
    height: 104,
    borderRadius: 12,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  coverFallback: { alignItems: 'center', justifyContent: 'center' },
  heroMeta: { flex: 1, minWidth: 0, gap: 6 },
  badgeLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sourceBadge: {
    paddingHorizontal: 9,
    height: 22,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    justifyContent: 'center',
  },
  sourceBadgeText: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.strong },
  durationText: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800', color: colors.strong },
  subtitle: { fontSize: 14, lineHeight: 20, color: colors.mutedForeground },
  extBtn: {
    alignSelf: 'flex-start',
    marginTop: 4,
    height: 32,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  extBtnText: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.strong },
});
