import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { BadgeCheck, Disc3, Heart, Mic2, Plus } from 'lucide-react-native';
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { EmbeddedTrackCard } from '@/components/embedded-track-card';
import { EmptyView, ErrorView, FootLoading } from '@/components/feedback';
import { PollCard } from '@/components/poll-card';
import { mediaUri } from '@/components/post-grid';
import { RatingBoard, type RatingBoardKind } from '@/components/rating-board';
import { colors, radius, space, type } from '@/constants/theme';
import { api } from '@/lib/api';
import { useComposer } from '@/lib/composer';
import { formatCount, relativeTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { PostItem, UserBrief } from '@/lib/types';
import { useBreakpoint } from '@/lib/use-breakpoint';
import { usePaged } from '@/lib/use-paged';

const DATE_LABELS: Record<string, string> = {
  today: '今天',
  '7d': '近 7 天',
  '30d': '近 30 天',
  '1y': '近一年',
};
const DATE_SPANS: Record<string, number> = {
  today: 1,
  '7d': 7,
  '30d': 30,
  '1y': 365,
};
const KIND_LABELS: Record<string, string> = {
  text: '纯文字',
  track: '带作品',
  plugin: '带插件',
};

type SortKey = 'latest' | 'hot' | 'unanswered' | 'rating';
type MyRatingItem = {
  targetType: 'artist' | 'track' | 'song';
  id: number;
  name?: string;
  title?: string;
  artistName?: string | null;
  avatar?: string | null;
  cover?: string | null;
  myScore: number;
};
const fmtMyScore = (s: number) => (s > 0 ? `+${s}` : String(s));
const SORT_TABS: { key: SortKey; label: string }[] = [
  { key: 'latest', label: '最新' },
  { key: 'hot', label: '热议' },
  { key: 'unanswered', label: '待回复' },
  { key: 'rating', label: '评分' },
];

/** 把帖子正文拆成「首句议题标题 + 简短摘要」，贴合论坛快速扫读体验 */
function splitHeadline(raw?: string | null): { headline: string; summary: string } {
  const clean = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return { headline: '分享了一条内容', summary: '' };
  const m = clean.match(/^(.{6,44}?[。！？?!])\s*(.+)$/);
  if (m) return { headline: m[1], summary: m[2] };
  return { headline: clean, summary: '' };
}

function getPostImages(post: PostItem): string[] {
  const raw = post.images?.length ? post.images : post.image ? [post.image] : [];
  return raw.map((f) => mediaUri(f)).filter((u): u is string => Boolean(u));
}

/** 封面图：Web 端用原生 img（立即解码 + 偏上裁切 center 22%），避免人像切头与首屏灰块 */
function CoverImg({ uri }: { uri: string }) {
  if (Platform.OS === 'web') {
    return createElement('img', {
      src: uri,
      alt: '',
      style: {
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        display: 'block',
        objectFit: 'cover',
        objectPosition: 'center 22%',
      },
    });
  }
  return <Image source={{ uri }} style={styles.thumbImg} resizeMode="cover" />;
}

type MagBlock =
  | { key: string; kind: 'hero'; post: PostItem }
  | { key: string; kind: 'pair'; posts: [PostItem, PostItem] }
  | { key: string; kind: 'single'; post: PostItem };

/** 把列表编排成「焦点横卡 → 3 图条 / 双列小卡 / 波形讨论」交替节奏，彻底打破单调重复 */
function buildMagBlocks(items: PostItem[], wide: boolean): MagBlock[] {
  if (!items.length) return [];
  const blocks: MagBlock[] = [];
  let i = 0;
  blocks.push({ key: `hero-${items[0].id}`, kind: 'hero', post: items[0] });
  i = 1;
  let lastWasPair = false;
  while (i < items.length) {
    const cur = items[i];
    const curIsRich = Boolean(cur.attachment?.track || cur.pollId);
    const curImgs = getPostImages(cur);
    const next = items[i + 1];
    const nextImgs = next && !next.attachment?.track && !next.pollId ? getPostImages(next) : [];

    // 非宽屏不排双列；宽屏下连续两条图文帖优先组成双列小卡，避免整屏都是单行横条
    if (wide && !lastWasPair && !curIsRich && curImgs.length > 0 && next && nextImgs.length > 0) {
      blocks.push({ key: `pair-${cur.id}-${next.id}`, kind: 'pair', posts: [cur, next] });
      i += 2;
      lastWasPair = true;
      continue;
    }
    blocks.push({ key: `single-${cur.id}`, kind: 'single', post: cur });
    i += 1;
    lastWasPair = false;
  }
  return blocks;
}

export default function PostsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { openComposer } = useComposer();
  const { userId } = useSession();
  const params = useLocalSearchParams<{
    q?: string;
    date?: string;
    exact?: string;
    kind?: string;
    author?: string;
    tag?: string;
  }>();
  const keyword = String(params.q ?? '').trim();
  const date = String(params.date ?? '');
  const exact = params.exact === '1';
  const kind = String(params.kind ?? '');
  const authorId = Number(params.author ?? 0) || null;
  const tagParam = String(params.tag ?? '');
  const [localTag, setLocalTag] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>('latest');
  const [ratingBoard, setRatingBoard] = useState<RatingBoardKind>('artists');
  const [myRatings, setMyRatings] = useState<{ artists: MyRatingItem[]; tracks: MyRatingItem[] }>({
    artists: [],
    tracks: [],
  });
  const activeTag = localTag ?? (tagParam || null);
  const hasFilter = !!(keyword || date || exact || kind || authorId || activeTag);

  const { wide, xl, width } = useBreakpoint();
  const feed = usePaged<PostItem>(
    '/api/posts',
    {
      entryType: 'discussion',
      channel: '全部',
      ...(keyword ? { keyword } : {}),
      ...(activeTag ? { tag: activeTag } : {}),
      ...(authorId ? { author: authorId } : {}),
    },
    16,
  );
  const mounted = useRef(false);

  const loadMyRatings = useCallback(() => {
    if (userId == null) {
      setMyRatings({ artists: [], tracks: [] });
      return;
    }
    api
      .get<{ artists?: MyRatingItem[]; tracks?: MyRatingItem[] }>('/api/ratings/mine', { limit: 10 })
      .then((res) => {
        setMyRatings({
          artists: res?.artists ?? [],
          tracks: res?.tracks ?? [],
        });
      })
      .catch(() => {});
  }, [userId]);

  useEffect(() => {
    if (sort === 'rating') loadMyRatings();
  }, [sort, loadMyRatings]);

  useFocusEffect(
    useCallback(() => {
      if (!mounted.current) {
        mounted.current = true;
        return;
      }
      if (sort === 'rating') loadMyRatings();
      else feed.refresh();
    }, [feed.refresh, loadMyRatings, sort]),
  );

  // 热门标签与活跃讨论者直接从当前帖子聚合（零额外接口）
  const { hotTags, activeUsers } = useMemo(() => {
    const tagMap = new Map<string, number>();
    const userMap = new Map<number, { user: UserBrief; replies: number; posts: number }>();
    for (const p of feed.items) {
      for (const rawTag of p.tags ?? []) {
        const t = rawTag.trim();
        if (t) tagMap.set(t, (tagMap.get(t) ?? 0) + 1);
      }
      const prev = userMap.get(p.author.id);
      if (prev) {
        prev.replies += p.repliesCount ?? 0;
        prev.posts += 1;
      } else {
        userMap.set(p.author.id, { user: p.author, replies: p.repliesCount ?? 0, posts: 1 });
      }
    }
    const tags = Array.from(tagMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([t]) => t);
    const users = Array.from(userMap.values())
      .sort((a, b) => b.replies + b.posts * 2 - (a.replies + a.posts * 2))
      .slice(0, 4);
    return { hotTags: tags, activeUsers: users };
  }, [feed.items]);

  const visible = useMemo(() => {
    let list = feed.items;
    if (keyword && exact) {
      const k = keyword.toLowerCase();
      list = list.filter((it) => (it.body ?? '').toLowerCase().includes(k));
    }
    const days = DATE_SPANS[date];
    if (days) {
      const now = Date.now();
      list = list.filter((it) => {
        const t = new Date((it.createdAt ?? '').replace(' ', 'T')).getTime();
        return !Number.isNaN(t) && now - t <= days * 86400000;
      });
    }
    if (kind) {
      list = list.filter((it) =>
        kind === 'text' ? !it.attachment?.kind : it.attachment?.kind === kind,
      );
    }
    if (sort === 'unanswered') {
      list = list.filter((it) => (it.repliesCount ?? 0) === 0);
    } else if (sort === 'hot') {
      list = [...list].sort(
        (a, b) =>
          (b.repliesCount ?? 0) * 3 + (b.likes ?? 0) - ((a.repliesCount ?? 0) * 3 + (a.likes ?? 0)),
      );
    }
    return list;
  }, [feed.items, keyword, exact, date, kind, sort]);

  const authorName = authorId
    ? feed.items.find((it) => it.author.id === authorId)?.author.name ?? `用户 ${authorId}`
    : '';
  const summary = [
    keyword ? `「${keyword}」` : '',
    exact ? '精确' : '',
    DATE_LABELS[date] ?? '',
    KIND_LABELS[kind] ?? '',
    authorName,
    activeTag ? `#${activeTag}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const clearFilters = () => {
    setLocalTag(null);
    if (tagParam || keyword || date || exact || kind || authorId) router.replace('/');
  };

  const blocks = useMemo(() => buildMagBlocks(visible, wide), [visible, wide]);

  const renderMeta = (item: PostItem, showTags = true) => (
    <View style={styles.metaRow}>
      <Pressable
        hitSlop={4}
        onPress={(e) => {
          e?.stopPropagation?.();
          router.push(`/u/${item.author.handle}` as any);
        }}
        style={styles.authorInline}>
        <Avatar
          name={item.author.name}
          hue={item.author.hue}
          avatar={item.author.avatar}
          size={20}
        />
        <Text style={styles.authorName} numberOfLines={1}>
          {item.author.name}
        </Text>
        {item.author.verified ? (
          <BadgeCheck size={12} color="#3897f0" strokeWidth={2.2} />
        ) : null}
      </Pressable>
      <Text style={styles.metaText}>· {relativeTime(item.createdAt)}</Text>
      {!item.hideCounts && (item.likes ?? 0) > 0 ? (
        <View style={styles.metaLike}>
          <Heart size={12} color={colors.mutedForeground} strokeWidth={1.9} />
          <Text style={styles.metaText}>{formatCount(item.likes)}</Text>
        </View>
      ) : null}
      {showTags && item.tags?.length ? (
        <View style={styles.tagRow}>
          {item.tags.slice(0, 2).map((t) => (
            <Pressable
              key={t}
              testID="uc-disc-tag"
              hitSlop={4}
              onPress={(e) => {
                e?.stopPropagation?.();
                setLocalTag((cur) => (cur === t ? null : t));
              }}
              style={[styles.tagPill, activeTag === t && styles.tagPillOn]}>
              <Text style={[styles.tagText, activeTag === t && styles.tagTextOn]}>#{t}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  const renderHero = (item: PostItem) => {
    const { headline, summary: excerpt } = splitHeadline(item.body);
    const track = item.attachment?.track;
    const hasPoll = Boolean(item.pollId);
    const imgs = !track && !hasPoll ? getPostImages(item) : [];
    const showSideMedia = wide && imgs.length > 0;
    const badgeLabel = item.pinned ? '置顶' : sort === 'hot' ? '焦点热议' : sort === 'unanswered' ? '待回复' : '精选话题';

    return (
      <Pressable
        testID="uc-disc-card"
        onPress={() => router.push(`/post/${item.id}` as any)}
        style={[styles.heroCard, showSideMedia && styles.heroCardRow]}>
        <View style={[styles.heroLeft, !wide && styles.cardPadSm]}>
          <View style={styles.heroBadgeRow}>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeText}>{badgeLabel}</Text>
            </View>
            <Text style={styles.heroMetaNote}>
              {imgs.length > 1 ? `${imgs.length} 张 · ` : ''}
              {formatCount(item.repliesCount ?? 0)} 回复
            </Text>
          </View>
          <Text style={styles.heroHeadline} numberOfLines={3}>
            {headline}
          </Text>
          {track ? (
            <View style={styles.embedWrap}>
              <EmbeddedTrackCard track={track} artist={item.author} />
            </View>
          ) : hasPoll ? (
            <View style={styles.embedWrap}>
              <PollCard postId={item.id} />
            </View>
          ) : excerpt ? (
            <Text style={styles.excerpt} numberOfLines={2}>
              {excerpt}
            </Text>
          ) : null}
          {!wide && imgs.length > 0 ? (
            <View testID="uc-disc-thumb-wrap" style={styles.heroMobileMedia}>
              <CoverImg uri={imgs[0]} />
              {imgs.length > 1 ? (
                <View testID="uc-disc-frosted" style={styles.frostedCountPill}>
                  <Text style={styles.frostedCountText}>{imgs.length} 张</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          <View style={{ marginTop: 'auto', paddingTop: 10 }}>{renderMeta(item, wide)}</View>
        </View>

        {showSideMedia ? (
          <View testID="uc-disc-thumb-wrap" style={styles.heroMedia}>
            <CoverImg uri={imgs[0]} />
            {imgs.length > 1 ? (
              <View testID="uc-disc-frosted" style={styles.frostedCountPill}>
                <Text style={styles.frostedCountText}>{imgs.length} 张</Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </Pressable>
    );
  };

  const renderPairCard = (item: PostItem) => {
    const { headline } = splitHeadline(item.body);
    const imgs = getPostImages(item);
    return (
      <Pressable
        key={item.id}
        testID="uc-disc-card"
        onPress={() => router.push(`/post/${item.id}` as any)}
        style={styles.pairCard}>
        {imgs.length > 0 ? (
          <View testID="uc-disc-thumb-wrap" style={styles.pairMedia}>
            <CoverImg uri={imgs[0]} />
            {imgs.length > 1 ? (
              <View testID="uc-disc-frosted" style={styles.frostedCountPillSm}>
                <Text style={styles.frostedCountText}>{imgs.length} 张</Text>
              </View>
            ) : null}
          </View>
        ) : null}
        <View style={styles.pairBody}>
          <Text style={styles.pairTitle} numberOfLines={2}>
            {headline}
          </Text>
          <View style={styles.pairMeta}>
            <View style={styles.authorInline}>
              <Avatar
                name={item.author.name}
                hue={item.author.hue}
                avatar={item.author.avatar}
                size={18}
              />
              <Text style={styles.authorName} numberOfLines={1}>
                {item.author.name}
              </Text>
            </View>
            <Text style={styles.metaText}>
              {formatCount(item.repliesCount ?? 0)} 回复
              {!item.hideCounts && (item.likes ?? 0) > 0 ? ` · ♥ ${formatCount(item.likes)}` : ''}
            </Text>
          </View>
        </View>
      </Pressable>
    );
  };

  const renderSingleCard = (item: PostItem) => {
    const { headline, summary: excerpt } = splitHeadline(item.body);
    const track = item.attachment?.track;
    const hasPoll = Boolean(item.pollId);
    const hasQuote = Boolean(item.quotedPost);
    const imgs = !track && !hasPoll ? getPostImages(item) : [];
    const showStrip = imgs.length >= 2;
    const showSideThumb = imgs.length === 1;
    const isHot = (item.repliesCount ?? 0) >= 3 || item.pinned;
    const stripImgs = imgs.slice(0, 3);
    const extraCount = Math.max(0, imgs.length - 3);

    return (
      <Pressable
        testID="uc-disc-card"
        onPress={() => router.push(`/post/${item.id}` as any)}
        style={[
          styles.singleCard,
          showSideThumb && styles.singleCardCenter,
          !wide && styles.cardPadSm,
        ]}>
        <View style={[styles.statCol, isHot && styles.statColHot]}>
          <Text style={styles.statNum}>{formatCount(item.repliesCount ?? 0)}</Text>
          <Text style={styles.statLabel}>回复</Text>
        </View>

        <View style={styles.mainCol}>
          <View style={styles.titleRow}>
            {item.pinned ? (
              <View style={styles.pinBadge}>
                <Text style={styles.pinBadgeText}>置顶</Text>
              </View>
            ) : null}
            <Text style={styles.headline} numberOfLines={2}>
              {headline}
            </Text>
          </View>

          {track ? (
            <View style={styles.embedWrap}>
              <EmbeddedTrackCard track={track} artist={item.author} />
            </View>
          ) : hasPoll ? (
            <View style={styles.embedWrap}>
              <PollCard postId={item.id} />
            </View>
          ) : showStrip ? (
            <View style={styles.stripRow}>
              {stripImgs.map((u, idx) => {
                const showMore = idx === stripImgs.length - 1 && extraCount > 0;
                return (
                  <View
                    key={`${item.id}-img-${idx}`}
                    testID="uc-disc-thumb-wrap"
                    style={[styles.stripCell, !wide && styles.stripCellSm]}>
                    <CoverImg uri={u} />
                    {showMore ? (
                      <View testID="uc-disc-frosted" style={styles.stripMoreOverlay}>
                        <Text style={styles.stripMoreText}>+{extraCount}</Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : hasQuote && item.quotedPost ? (
            <View style={styles.quoteStrip}>
              <Text style={styles.quoteText} numberOfLines={2}>
                <Text style={styles.quoteAuthor}>{item.quotedPost.authorName}</Text>
                {' · '}
                {item.quotedPost.body}
              </Text>
            </View>
          ) : excerpt ? (
            <Text style={styles.excerpt} numberOfLines={2}>
              {excerpt}
            </Text>
          ) : null}

          {renderMeta(item, true)}
        </View>

        {showSideThumb ? (
          <View testID="uc-disc-thumb-wrap" style={[styles.sideThumb, !wide && styles.sideThumbSm]}>
            <CoverImg uri={imgs[0]} />
          </View>
        ) : null}
      </Pressable>
    );
  };

  const renderBlock = ({ item }: { item: MagBlock }) => {
    if (item.kind === 'hero') return renderHero(item.post);
    if (item.kind === 'pair') {
      return (
        <View style={styles.pairRow}>
          {renderPairCard(item.posts[0])}
          {renderPairCard(item.posts[1])}
        </View>
      );
    }
    return renderSingleCard(item.post);
  };

  return (
    <View
      style={[
        styles.page,
        xl && styles.pageXl,
        wide && width < 1280 && { paddingTop: 68 },
        !wide && { paddingTop: insets.top },
      ]}>
      {/* 主讨论列：方案 1 杂志节奏混排（焦点横卡 / 3 图条 / 双列小卡 / 波形卡） */}
      <View style={styles.mainWrap}>
        <View style={[styles.sortBarCard, !wide && styles.sortBarMobile]}>
          <View style={styles.sortTabs}>
            {SORT_TABS.map((t) => {
              const on = sort === t.key;
              return (
                <Pressable
                  key={t.key}
                  testID="uc-disc-tab"
                  onPress={() => setSort(t.key)}
                  style={styles.sortTab}>
                  <Text style={[styles.sortTabText, on && styles.sortTabTextOn]}>{t.label}</Text>
                  {on ? <View style={styles.sortLine} /> : null}
                </Pressable>
              );
            })}
          </View>
          {!xl ? (
            <Pressable
              onPress={() => openComposer('post', { entryType: 'discussion', channel: '作品反馈' })}
              style={styles.compactNewBtn}
              hitSlop={6}
              accessibilityLabel="发起讨论">
              <Plus size={14} color={colors.primaryForeground} strokeWidth={2.4} />
              <Text style={styles.compactNewText}>发起</Text>
            </Pressable>
          ) : sort === 'rating' ? null : (
            <Text style={styles.sortHint}>
              {sort === 'hot' ? '按互动热度混排' : sort === 'unanswered' ? '仅看 0 回复话题' : '最新发布'}
            </Text>
          )}
        </View>

        {sort === 'rating' ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
            <RatingBoard board={ratingBoard} onBoardChange={setRatingBoard} />
          </ScrollView>
        ) : (
          <>
            {hasFilter ? (
              <View style={[styles.filterCard, !wide && styles.filterCardMobile]}>
                <Text style={styles.filterText} numberOfLines={1}>
                  {summary} · {visible.length} 条结果
                </Text>
                <Pressable onPress={clearFilters} hitSlop={6}>
                  <Text style={styles.filterClear}>清除</Text>
                </Pressable>
              </View>
            ) : null}

            {feed.error && !feed.items.length ? (
              <ErrorView message={feed.error} onRetry={feed.refresh} />
            ) : (
              <FlatList
                showsVerticalScrollIndicator={false}
                data={blocks}
                keyExtractor={(b) => b.key}
                renderItem={renderBlock}
                onEndReached={feed.loadMore}
                onEndReachedThreshold={0.5}
                refreshControl={
                  <RefreshControl
                    refreshing={feed.refreshing}
                    onRefresh={feed.refresh}
                    tintColor={colors.primary}
                    colors={[colors.primary]}
                    progressBackgroundColor={colors.elevated}
                  />
                }
                ListEmptyComponent={
                  feed.loading ? undefined : (
                    <EmptyView
                      text={
                        sort === 'unanswered'
                          ? '暂无待回复的讨论'
                          : hasFilter
                            ? '没有匹配的讨论'
                            : '还没有讨论'
                      }
                    />
                  )
                }
                ListFooterComponent={
                  <FootLoading loading={feed.loadingMore} hasMore={feed.hasMore} count={visible.length} />
                }
                contentContainerStyle={[
                  styles.listContent,
                  !wide && styles.listContentMobile,
                  { paddingBottom: insets.bottom + 24 },
                ]}
              />
            )}
          </>
        )}
      </View>

      {/* 讨论专属右栏（≥1120px）：切到「评分」时独立展示我评价的歌手 / 歌曲（空则留白） */}
      {xl ? (
        <View style={styles.rail}>
          {sort === 'rating' ? (
            <>
              {myRatings.artists.length > 0 ? (
                <View style={styles.railCard}>
                  <Text style={styles.railTitle}>我评价的歌手</Text>
                  <View style={styles.railUsers}>
                    {myRatings.artists.map((it) => {
                      const img = mediaUri(it.avatar);
                      return (
                        <Pressable
                          key={`my-artist-${it.id}`}
                          testID="uc-my-rating-artist"
                          onPress={() => router.push(`/artist/${it.id}` as any)}
                          style={styles.railUserRow}>
                          {img ? (
                            <Image source={{ uri: img }} style={styles.myArtistImg} />
                          ) : (
                            <View style={[styles.myArtistImg, styles.myImgFallback]}>
                              <Mic2 size={14} color={colors.mutedForeground} />
                            </View>
                          )}
                          <Text style={styles.railUserName} numberOfLines={1}>
                            {it.name ?? ''}
                          </Text>
                          <Text style={[styles.myScoreText, it.myScore < 0 && styles.myScoreNeg]}>
                            {fmtMyScore(it.myScore)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {myRatings.tracks.length > 0 ? (
                <View style={styles.railCard}>
                  <Text style={styles.railTitle}>我评价的歌曲</Text>
                  <View style={styles.railUsers}>
                    {myRatings.tracks.map((it) => {
                      const img = mediaUri(it.cover);
                      const route =
                        it.targetType === 'track' ? `/track/${it.id}` : `/song/${it.id}`;
                      return (
                        <Pressable
                          key={`my-${it.targetType}-${it.id}`}
                          testID="uc-my-rating-track"
                          onPress={() => router.push(route as any)}
                          style={styles.railUserRow}>
                          {img ? (
                            <Image source={{ uri: img }} style={styles.myTrackImg} />
                          ) : (
                            <View style={[styles.myTrackImg, styles.myImgFallback]}>
                              <Disc3 size={14} color={colors.mutedForeground} />
                            </View>
                          )}
                          <View style={styles.myTrackMeta}>
                            <Text style={styles.railUserName} numberOfLines={1}>
                              {it.title ?? ''}
                            </Text>
                            {it.artistName ? (
                              <Text style={styles.myTrackArtist} numberOfLines={1}>
                                {it.artistName}
                              </Text>
                            ) : null}
                          </View>
                          <Text style={[styles.myScoreText, it.myScore < 0 && styles.myScoreNeg]}>
                            {fmtMyScore(it.myScore)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </>
          ) : (
            <>
              <View style={styles.railCard}>
                <Pressable
                  testID="uc-disc-new-btn"
                  onPress={() => openComposer('post', { entryType: 'discussion', channel: '作品反馈' })}
                  style={styles.newTopicBtn}>
                  <Text style={styles.newTopicText}>发起讨论</Text>
                </Pressable>
                <Text style={styles.newTopicHint}>发问题、求混音反馈或开投票</Text>
              </View>

              {hotTags.length > 0 ? (
                <View style={styles.railCard}>
                  <Text style={styles.railTitle}>热门标签</Text>
                  <View style={styles.railTagPool}>
                    {hotTags.map((t) => {
                      const on = activeTag === t;
                      return (
                        <Pressable
                          key={t}
                          testID="uc-disc-tag"
                          onPress={() => setLocalTag((cur) => (cur === t ? null : t))}
                          style={[styles.railTag, on && styles.railTagOn]}>
                          <Text style={[styles.railTagText, on && styles.railTagTextOn]}>#{t}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {activeUsers.length > 0 ? (
                <View style={styles.railCard}>
                  <Text style={styles.railTitle}>活跃讨论者</Text>
                  <View style={styles.railUsers}>
                    {activeUsers.map(({ user, replies }) => (
                      <Pressable
                        key={user.id}
                        onPress={() => router.push(`/u/${user.handle}` as any)}
                        style={styles.railUserRow}>
                        <Avatar name={user.name} hue={user.hue} avatar={user.avatar} size={28} />
                        <Text style={styles.railUserName} numberOfLines={1}>
                          {user.name}
                        </Text>
                        <Text style={styles.railUserMeta}>{replies} 回复</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: space.lg,
    paddingTop: 18,
  },
  pageXl: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 20,
    paddingHorizontal: 20,
  },
  mainWrap: {
    flex: 1,
    minWidth: 0,
  },
  sortBarCard: {
    height: 49,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 12,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sortBarMobile: {
    marginHorizontal: -4,
    paddingHorizontal: 14,
  },
  sortHint: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground },
  listContent: { gap: 12 },
  listContentMobile: { gap: 10, paddingHorizontal: 0 },
  filterCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginBottom: 12,
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterCardMobile: { marginHorizontal: -4, paddingHorizontal: 14 },

  heroCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  heroCardRow: { flexDirection: 'row', alignItems: 'stretch', minHeight: 204, maxHeight: 244 },
  heroLeft: { flex: 1, minWidth: 0, padding: 20, gap: 8 },
  heroBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroBadge: {
    paddingHorizontal: 8,
    height: 22,
    borderRadius: 6,
    backgroundColor: colors.elevated,
    justifyContent: 'center',
  },
  heroBadgeText: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.strong },
  heroMetaNote: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  heroHeadline: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
    color: colors.strong,
  },
  heroMedia: {
    width: '40%',
    maxWidth: 310,
    minHeight: 204,
    position: 'relative',
    backgroundColor: colors.elevated,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
    overflow: 'hidden',
  },
  heroMobileMedia: {
    marginTop: 6,
    height: 164,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.elevated,
    position: 'relative',
  },

  pairRow: { flexDirection: 'row', gap: 12, alignItems: 'stretch' },
  pairCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  pairMedia: {
    height: 176,
    width: '100%',
    position: 'relative',
    backgroundColor: colors.elevated,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    overflow: 'hidden',
  },
  pairBody: { flex: 1, padding: 14, gap: 10, justifyContent: 'space-between' },
  pairTitle: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.strong },
  pairMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },

  singleCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  singleCardCenter: { alignItems: 'center' },
  cardPadSm: { padding: 14, gap: 10 },

  stripRow: { flexDirection: 'row', gap: 7, marginTop: 4 },
  stripCell: {
    flex: 1,
    height: 92,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.elevated,
    position: 'relative',
  },
  stripCellSm: { height: 74, borderRadius: 8 },
  stripMoreOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.46)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stripMoreText: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: '#ffffff', fontVariant: ['tabular-nums'] },

  sideThumb: {
    width: 104,
    height: 74,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.elevated,
    flexShrink: 0,
  },
  sideThumbSm: { width: 76, height: 60, borderRadius: 8 },

  frostedCountPill: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    paddingHorizontal: 9,
    height: 22,
    borderRadius: radius.full,
    backgroundColor: 'rgba(0,0,0,0.52)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  frostedCountPillSm: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    paddingHorizontal: 8,
    height: 20,
    borderRadius: radius.full,
    backgroundColor: 'rgba(0,0,0,0.52)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  frostedCountText: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: '#ffffff', fontVariant: ['tabular-nums'] },

  sortTabs: { flexDirection: 'row', alignItems: 'stretch', gap: 24, height: '100%' },
  sortTab: {
    position: 'relative',
    justifyContent: 'center',
    paddingHorizontal: 2,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', userSelect: 'none' } as any) : null),
  },
  sortTabText: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: colors.mutedForeground },
  sortTabTextOn: { fontWeight: '700', color: colors.strong },
  sortLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -1,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.primary,
  },
  compactNewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  compactNewText: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.primaryForeground },
  filterStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 10,
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  filterText: { ...type.small, color: colors.foreground, flex: 1, minWidth: 0 },
  filterClear: { ...type.small, color: colors.strong, fontWeight: '600', marginLeft: 12 },

  statCol: {
    width: 52,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 10,
    gap: 2,
  },
  statColHot: { backgroundColor: colors.elevated },
  statNum: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: colors.strong,
    fontVariant: ['tabular-nums'],
  },
  statLabel: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground },

  mainCol: { flex: 1, minWidth: 0, gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  pinBadge: {
    marginTop: 2,
    paddingHorizontal: 6,
    height: 18,
    borderRadius: 5,
    backgroundColor: colors.elevated,
    justifyContent: 'center',
    flexShrink: 0,
  },
  pinBadgeText: { fontSize: 11, lineHeight: 14, fontWeight: '600', color: colors.foreground },
  headline: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.strong,
  },
  excerpt: { fontSize: 13, lineHeight: 19, color: colors.mutedForeground },
  embedWrap: { marginTop: 2 },
  quoteStrip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.background,
  },
  quoteText: { fontSize: 13, lineHeight: 18, color: colors.foreground },
  quoteAuthor: { fontWeight: '600', color: colors.strong },

  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  authorInline: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 160 },
  authorName: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.foreground },
  metaText: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  metaLike: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto' },
  tagPill: {
    paddingHorizontal: 8,
    height: 20,
    borderRadius: radius.full,
    backgroundColor: colors.background,
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  tagPillOn: { backgroundColor: colors.primary },
  tagText: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground },
  tagTextOn: { color: colors.primaryForeground, fontWeight: '600' },

  thumbWrap: {
    width: 78,
    height: 78,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.elevated,
    flexShrink: 0,
    marginTop: 2,
  },
  thumbWrapSm: { width: 60, height: 60, borderRadius: 8 },
  thumbImg: { width: '100%', height: '100%' },
  thumbMore: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    paddingHorizontal: 5,
    height: 18,
    borderRadius: 5,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbMoreText: { fontSize: 11, lineHeight: 14, fontWeight: '700', color: '#ffffff' },

  rail: {
    width: 276,
    flexShrink: 0,
    gap: 14,
  },
  railCard: {
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor:
      Platform.OS === 'web' ? ('var(--uc-row-divider, rgba(0,0,0,0.06))' as any) : colors.border,
    padding: 16,
    gap: 10,
  },
  newTopicBtn: {
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  newTopicText: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.primaryForeground },
  newTopicHint: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground, textAlign: 'center' },
  railTitle: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.strong },
  railTagPool: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  railTag: {
    paddingHorizontal: 10,
    height: 26,
    borderRadius: radius.full,
    backgroundColor: colors.background,
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  railTagOn: { backgroundColor: colors.primary },
  railTagText: { fontSize: 12, lineHeight: 16, color: colors.foreground },
  railTagTextOn: { color: colors.primaryForeground, fontWeight: '600' },
  railUsers: { gap: 4 },
  railUserRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    paddingHorizontal: 6,
    marginHorizontal: -6,
    borderRadius: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  railUserName: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.strong },
  railUserMeta: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  myArtistImg: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.elevated, flexShrink: 0 },
  myTrackImg: { width: 30, height: 30, borderRadius: 7, backgroundColor: colors.elevated, flexShrink: 0 },
  myImgFallback: { alignItems: 'center', justifyContent: 'center' },
  myTrackMeta: { flex: 1, minWidth: 0 },
  myTrackArtist: { fontSize: 11, lineHeight: 14, color: colors.mutedForeground },
  myScoreText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.strong,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  myScoreNeg: { color: colors.destructive },
});
