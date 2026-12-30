import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, BadgeCheck, Search, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { EmptyView, ErrorView } from '@/components/feedback';
import { PluginCard, PluginDetailModal } from '@/components/plugin-card';
import { PostCard } from '@/components/post-card';
import { PostGridTile } from '@/components/post-grid';
import { TrackRow } from '@/components/track-row';
import { colors, radius, space } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatCount } from '@/lib/format';
import { useSession } from '@/lib/session';
import { pushSearchHistory, readSearchHistory } from '@/lib/settings';
import type { Paged, PluginItem, PostItem, SearchResult, UserProfile } from '@/lib/types';
import { useBreakpoint } from '@/lib/use-breakpoint';
import { useResource } from '@/lib/use-paged';

type SearchTab = 'all' | 'artists' | 'tracks' | 'posts' | 'plugins';

const SEARCH_TABS: { key: SearchTab; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'artists', label: '艺人' },
  { key: 'tracks', label: '作品' },
  { key: 'posts', label: '帖子' },
  { key: 'plugins', label: '插件' },
];

/**
 * 发现页（对齐 Instagram Explore 质感）：
 * - 闲置态：顶部居中极简搜索胶囊 → 直出 5 列 4:5 竖图紧距媒体墙（按首图去重，零冗余标签/卡片堆叠）
 * - 搜索态：居中 Threads 聚合结果（全部 / 艺人 / 作品 / 帖子 / 插件）
 */
export default function DiscoverScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { userId } = useSession();
  const { wide } = useBreakpoint();
  const params = useLocalSearchParams<{ q?: string; tag?: string }>();
  const tag = (params.tag ?? '').trim();
  const query = (params.q ?? params.tag ?? '').trim();

  const [draft, setDraft] = useState(query);
  const [searchTab, setSearchTab] = useState<SearchTab>('all');
  const [selectedPlugin, setSelectedPlugin] = useState<PluginItem | null>(null);
  const [followedMap, setFollowedMap] = useState<Record<number, boolean>>({});
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    setDraft(query);
    if (query) setSearchTab('all');
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [query]);

  // 闲置只拉媒体墙（100 条去重后正好铺满 5 列 × 多行，零重复图）；搜索时才拉聚合结果
  const exploreFeed = useResource<Paged<PostItem>>('/api/posts?page=1&size=100', {
    refreshOnBump: true,
  });
  const result = useResource<SearchResult>(
    params.q?.trim() ? `/api/search?q=${encodeURIComponent(params.q.trim())}&limit=12` : null,
    { refreshOnBump: true },
  );
  const tagPostsRes = useResource<Paged<PostItem>>(
    !params.q?.trim() && tag ? `/api/posts?tag=${encodeURIComponent(tag)}&size=50` : null,
    { refreshOnBump: true },
  );

  // 探索墙筛选：剔除 160x160 低清艺人缩略图与带白边旧方图，按文件名去重并优先高清实拍/视频，凑满 5 列整行
  const exploreTiles = useMemo(() => {
    const list = exploreFeed.data?.list ?? [];
    const seen = new Set<string>();
    const hd: PostItem[] = [];
    const fallback: PostItem[] = [];
    for (const p of list) {
      const raw = p.images?.[0] ?? p.image ?? p.videos?.[0] ?? p.attachment?.track?.cover;
      if (!raw || /\/artists\//i.test(raw)) continue;
      const base = raw.split('/').pop()?.toLowerCase() ?? raw.toLowerCase();
      if (seen.has(base) || /^cover-\d+\.png$/i.test(base)) continue;
      seen.add(base);
      if (/^mix-/i.test(base)) {
        fallback.push(p);
      } else {
        hd.push(p);
      }
    }
    const ordered = [...hd, ...fallback];
    const target = ordered.length >= 25 ? Math.floor(ordered.length / 5) * 5 : ordered.length;
    return ordered.slice(0, target);
  }, [exploreFeed.data?.list]);

  const data = result.data;
  const artistHits = data?.users ?? [];
  const trackHits = data?.tracks ?? [];
  const postHits = !params.q?.trim() && tag ? (tagPostsRes.data?.list ?? []) : (data?.posts ?? []);
  const pluginHits = data?.plugins ?? [];
  const total = !params.q?.trim() && tag ? postHits.length : (data?.total ?? 0);

  const [history, setHistory] = useState<string[]>(() => readSearchHistory());

  const submit = () => {
    const q = draft.trim();
    if (q) setHistory(pushSearchHistory(q));
    router.push(q ? `/discover?q=${encodeURIComponent(q)}` : '/discover');
  };

  const clearQuery = () => {
    setDraft('');
    if (query) router.push('/discover');
  };

  const isFollowed = (u: UserProfile) => followedMap[u.id] ?? Boolean(u.followed);

  const toggleFollow = async (u: UserProfile) => {
    const prev = isFollowed(u);
    setFollowedMap((m) => ({ ...m, [u.id]: !prev }));
    try {
      const r = await api.post<{ followed: boolean }>(`/api/users/${u.id}/follow`);
      setFollowedMap((m) => ({ ...m, [u.id]: r.followed }));
    } catch {
      setFollowedMap((m) => ({ ...m, [u.id]: prev }));
    }
  };

  const showSearch = (k: SearchTab) => searchTab === 'all' || searchTab === k;
  const pluginIdx = selectedPlugin ? pluginHits.findIndex((p) => p.id === selectedPlugin.id) : -1;

  return (
    <View style={styles.screen}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: wide ? 18 : insets.top + 10, paddingBottom: insets.bottom + 36 },
        ]}>
        {/* 顶部极简搜索条（对齐 Instagram Explore，无标签、无副文） */}
        <View style={styles.searchOuter}>
          <View testID="uc-discover-search-wrap" style={styles.searchPill}>
            <Search size={16} strokeWidth={2} color={colors.action} />
            <TextInput
              testID="uc-discover-search"
              style={styles.searchInput}
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={Platform.OS === 'web' ? undefined : submit}
              onKeyPress={(e: any) => {
                if (Platform.OS !== 'web') return;
                const ne = e?.nativeEvent;
                if (ne?.key === 'Enter') {
                  e.preventDefault?.();
                  // IME 组字回车保护（含 Safari keyCode === 229 回退）
                  if (ne.isComposing || ne.keyCode === 229) return;
                  submit();
                }
              }}
              placeholder="搜索"
              placeholderTextColor="#a8a8a8"
              returnKeyType="search"
              accessibilityLabel="搜索"
            />
            {draft ? (
              <Pressable onPress={clearQuery} hitSlop={8} style={styles.iconBtn} accessibilityLabel="清空">
                <X size={15} strokeWidth={2.2} color={colors.mutedForeground} />
              </Pressable>
            ) : null}
            {draft.trim() ? (
              <Pressable
                testID="uc-discover-submit"
                onPress={submit}
                hitSlop={6}
                style={styles.submitDot}
                accessibilityLabel="搜索">
                <ArrowRight size={14} strokeWidth={2.4} color={colors.primaryForeground} />
              </Pressable>
            ) : null}
          </View>

          {!query && history.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingTop: 10 }}>
              {history.map((term) => (
                <Pressable
                  key={term}
                  onPress={() => {
                    setDraft(term);
                    setHistory(pushSearchHistory(term));
                    router.push(`/discover?q=${encodeURIComponent(term)}`);
                  }}
                  style={{
                    height: 28,
                    paddingHorizontal: 11,
                    borderRadius: radius.full,
                    backgroundColor: colors.elevated,
                    borderWidth: 1,
                    borderColor: colors.border,
                    justifyContent: 'center',
                  }}>
                  <Text style={{ fontSize: 13, lineHeight: 18, color: colors.foreground }}>{term}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          {query ? (
            <>
              <View style={styles.queryMetaRow}>
                <Text style={styles.queryMetaText}>
                  “{query}” · {result.loading ? '搜索中…' : `${total} 条结果`}
                </Text>
                <Pressable onPress={clearQuery} hitSlop={6}>
                  <Text style={styles.queryReset}>返回探索</Text>
                </Pressable>
              </View>
              <View style={styles.tabs}>
                {SEARCH_TABS.map((t) => {
                  const on = searchTab === t.key;
                  return (
                    <Pressable key={t.key} onPress={() => setSearchTab(t.key)} style={styles.tab}>
                      <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
                      {on ? <View style={styles.tabBar} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
        </View>

        {!query ? (
          /* ================= 闲置态：纯 Instagram Explore 5 列 4:5 视觉墙 ================= */
          exploreFeed.error ? (
            <ErrorView message={exploreFeed.error} onRetry={exploreFeed.reload} />
          ) : exploreFeed.loading && !exploreFeed.data ? (
            <View style={styles.centerState}>
              <ActivityIndicator color={colors.mutedForeground} />
            </View>
          ) : exploreTiles.length === 0 ? (
            <EmptyView text="还没有可探索的内容" />
          ) : (
            <View testID="uc-discover-explore-grid" style={styles.exploreFallbackGrid}>
              {exploreTiles.map((post, i) => (
                <PostGridTile
                  key={post.id}
                  post={post}
                  index={i}
                  aspectRatio={5 / 7}
                  minimal
                  onPress={() => router.push(`/post/${post.id}`)}
                />
              ))}
            </View>
          )
        ) : result.error ? (
          <ErrorView message={result.error} onRetry={result.reload} />
        ) : result.loading && !data ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.mutedForeground} />
          </View>
        ) : total === 0 ? (
          <View style={styles.searchOuter}>
            <EmptyView text="没有找到相关内容" />
          </View>
        ) : (
          /* ================= 搜索结果态：居中 Threads 聚合视图 ================= */
          <View style={searchTab === 'plugins' ? styles.wideWrap : styles.trackWrap}>
            {showSearch('artists') && artistHits.length > 0 ? (
              <Section title="艺人" count={artistHits.length}>
                {artistHits.map((u) => (
                  <ArtistRow
                    key={u.id}
                    user={u}
                    followed={isFollowed(u)}
                    isSelf={userId != null && u.id === userId}
                    onToggle={() => toggleFollow(u)}
                  />
                ))}
              </Section>
            ) : null}
            {showSearch('tracks') && trackHits.length > 0 ? (
              <Section title="作品" count={trackHits.length} flush>
                {trackHits.map((t) => <TrackRow key={t.id} track={t} />)}
              </Section>
            ) : null}
            {showSearch('posts') && postHits.length > 0 ? (
              <Section title="帖子" count={postHits.length} flush>
                {postHits.map((p) => <PostCard key={p.id} post={p} />)}
              </Section>
            ) : null}
            {showSearch('plugins') && pluginHits.length > 0 ? (
              <Section title="插件" count={pluginHits.length}>
                <View testID="uc-discover-plugin-grid" style={styles.pluginFallbackGrid}>
                  {pluginHits.map((p) => (
                    <PluginCard key={p.id} plugin={p} onPress={setSelectedPlugin} />
                  ))}
                </View>
              </Section>
            ) : null}
          </View>
        )}
      </ScrollView>

      <PluginDetailModal
        plugin={selectedPlugin}
        onClose={() => setSelectedPlugin(null)}
        onPrev={pluginIdx > 0 ? () => setSelectedPlugin(pluginHits[pluginIdx - 1]) : undefined}
        onNext={
          pluginIdx >= 0 && pluginIdx < pluginHits.length - 1
            ? () => setSelectedPlugin(pluginHits[pluginIdx + 1])
            : undefined
        }
      />
    </View>
  );
}

function Section({
  title,
  count,
  flush,
  children,
}: {
  title: string;
  count: number;
  flush?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.searchSection}>
      <View style={[styles.blockHead, flush && { paddingHorizontal: space.lg }]}>
        <Text style={styles.blockTitle}>{title}</Text>
        <Text style={styles.sectionCount}>{formatCount(count)}</Text>
      </View>
      {children}
    </View>
  );
}

function ArtistRow({
  user,
  followed,
  isSelf,
  onToggle,
}: {
  user: UserProfile;
  followed: boolean;
  isSelf: boolean;
  onToggle: () => void;
}) {
  const router = useRouter();
  const sub = [user.role, user.city].filter(Boolean).join(' · ');
  return (
    <Pressable
      testID="uc-discover-artist-row"
      onPress={() => router.push(`/u/${user.handle}`)}
      style={styles.artistRow}>
      <Avatar name={user.name} hue={user.hue} avatar={user.avatar} size={46} />
      <View style={styles.artistMain}>
        <View style={styles.artistNameRow}>
          <Text style={styles.artistName} numberOfLines={1}>{user.name}</Text>
          {user.verified ? <BadgeCheck size={14} strokeWidth={2.2} color="#3897f0" /> : null}
        </View>
        <Text style={styles.artistMeta} numberOfLines={1}>
          @{user.handle}
          {sub ? ` · ${sub}` : ''}
        </Text>
        {user.bio ? (
          <Text style={styles.artistBio} numberOfLines={1}>{user.bio}</Text>
        ) : (
          <Text style={styles.artistFollowers}>
            {user.followers ? `${formatCount(user.followers)} 位粉丝` : '暂无粉丝'}
          </Text>
        )}
      </View>
      <View style={styles.artistRight}>
        {!isSelf ? (
          <Pressable
            testID="uc-discover-follow-btn"
            onPress={(e) => {
              e.stopPropagation();
              onToggle();
            }}
            hitSlop={4}
            style={[styles.followBtn, followed && styles.followBtnOn]}>
            <Text style={[styles.followBtnText, followed && styles.followBtnTextOn]}>
              {followed ? '已关注' : '关注'}
            </Text>
          </Pressable>
        ) : null}
        {user.bio ? (
          <Text style={styles.artistFollowersRight}>
            {user.followers ? `${formatCount(user.followers)} 粉丝` : ''}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scrollContent: { paddingHorizontal: 8, gap: 18 },
  searchOuter: { width: '100%', maxWidth: 820, alignSelf: 'center', paddingHorizontal: 4 },
  trackWrap: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  wideWrap: { width: '100%', maxWidth: 1080, alignSelf: 'center' },
  centerState: { paddingVertical: 64, alignItems: 'center' },

  /* 极简搜索栏（对齐 INS Explore：无毛边底色 + 12px 圆角矩形 + 高对比占位字） */
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 42,
    paddingLeft: 16,
    paddingRight: 10,
    borderRadius: 12,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    fontSize: 15,
    fontWeight: '400',
    color: colors.strong,
    outlineStyle: 'none' as any,
  },
  iconBtn: {
    width: 26,
    height: 26,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  submitDot: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },

  queryMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingHorizontal: 4,
  },
  queryMetaText: { fontSize: 13, color: colors.mutedForeground },
  queryReset: { fontSize: 13, fontWeight: '600', color: colors.strong },

  tabs: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 4,
    marginTop: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tab: {
    position: 'relative',
    paddingHorizontal: 18,
    paddingVertical: 10,
    alignItems: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  tabText: { fontSize: 14, fontWeight: '500', color: colors.mutedForeground },
  tabTextOn: { color: colors.strong, fontWeight: '700' },
  tabBar: {
    position: 'absolute',
    bottom: 0,
    left: 14,
    right: 14,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.strong,
  },

  blockHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  blockTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: colors.strong },
  sectionCount: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  searchSection: { marginBottom: 22, gap: 6 },

  artistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 12,
    borderRadius: radius.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  artistMain: { flex: 1, minWidth: 0, gap: 2 },
  artistNameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  artistName: { fontSize: 15, fontWeight: '700', color: colors.strong, flexShrink: 1 },
  artistMeta: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  artistBio: { fontSize: 13, lineHeight: 18, color: colors.foreground, marginTop: 1 },
  artistFollowers: { fontSize: 12, color: colors.mutedForeground, marginTop: 1 },
  artistRight: { alignItems: 'flex-end', gap: 4 },
  artistFollowersRight: { fontSize: 11, color: colors.mutedForeground },

  followBtn: {
    minWidth: 74,
    height: 32,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followBtnOn: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  followBtnText: { fontSize: 13, fontWeight: '600', color: colors.primaryForeground },
  followBtnTextOn: { color: colors.strong },

  exploreFallbackGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  pluginFallbackGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
});
