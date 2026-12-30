import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Mic2 } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import { useBreakpoint } from '@/lib/use-breakpoint';

type ArtistDetail = {
  id: number;
  name: string;
  alias?: string | null;
  avatar?: string | null;
  bio?: string | null;
  musicSize?: number;
  albumSize?: number;
  categories?: string[];
};

type ArtistRatingPayload = {
  artist: ArtistDetail;
  rating: RatingSummary;
};

/** 歌手评分详情页：资料头 + -10~+10 打分器 + 点赞排序评论区 */
export default function ArtistRatingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const artistId = Number(id ?? 0);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { wide } = useBreakpoint();

  const [artist, setArtist] = useState<ArtistDetail | null>(null);
  const [summary, setSummary] = useState<RatingSummary | null>(null);
  const [topComment, setTopComment] = useState<TopCommentPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    if (!artistId) {
      setErr('无效的歌手 ID');
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr('');
    try {
      const res = await api.get<ArtistRatingPayload>(`/api/ratings/artist/${artistId}`);
      setArtist(res.artist);
      setSummary(res.rating);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, [artistId]);

  useEffect(() => {
    load();
  }, [load]);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const avatarUri = mediaUri(artist?.avatar);

  return (
    <View style={styles.screen}>
      {!wide ? (
        <View style={[styles.mobileHeader, { paddingTop: insets.top + 10 }]}>
          <Pressable onPress={goBack} hitSlop={8} style={styles.backBtn} accessibilityLabel="返回">
            <ArrowLeft size={18} color={colors.strong} strokeWidth={2} />
          </Pressable>
          <Text style={styles.mobileHeaderTitle} numberOfLines={1}>
            {artist?.name ?? ''}
          </Text>
          <View style={{ width: 34 }} />
        </View>
      ) : null}

      {loading && !artist ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.mutedForeground} />
        </View>
      ) : err && !artist ? (
        <View style={styles.center}>
          <Text style={styles.errText}>{err}</Text>
          <Pressable onPress={load} style={styles.ghostBtn}>
            <Text style={styles.ghostBtnText}>重试</Text>
          </Pressable>
        </View>
      ) : artist ? (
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
            <View style={styles.heroRow}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Mic2 size={32} color={colors.mutedForeground} />
                </View>
              )}
              <View style={styles.heroMeta}>
                <Text style={styles.name}>{artist.name}</Text>
                {artist.alias ? (
                  <Text style={styles.alias} numberOfLines={1}>
                    {artist.alias}
                  </Text>
                ) : null}
                {artist.bio ? (
                  <Text style={styles.bioText} numberOfLines={3}>
                    {artist.bio}
                  </Text>
                ) : null}
                {artist.categories?.length ? (
                  <View style={styles.tagRow}>
                    {artist.categories.map((cat) => (
                      <View key={cat} style={styles.tag}>
                        <Text style={styles.tagText}>{cat}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          <ScorePicker
            targetType="artist"
            targetId={artist.id}
            summary={summary}
            topComment={topComment}
            onChange={setSummary}
          />

          <RatingComments
            targetType="artist"
            targetId={artist.id}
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
    paddingTop: 22,
    paddingBottom: 22,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 14,
  },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  heroMeta: { flex: 1, minWidth: 0, gap: 6 },
  name: { fontSize: 28, lineHeight: 34, fontWeight: '800', color: colors.strong },
  alias: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  tag: {
    paddingHorizontal: 10,
    height: 24,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    justifyContent: 'center',
  },
  tagText: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.foreground },
  bioText: { fontSize: 13, lineHeight: 20, color: colors.mutedForeground },
});
