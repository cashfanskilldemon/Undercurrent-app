import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ChevronLeft,
  ChevronRight,
  Disc3,
  Heart,
  History,
  MessageCircle,
  Pause,
  Play,
  Plus,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react-native';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, WheelEvent as ReactWheelEvent } from 'react';
import { Image, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import {
  AddToCollectionModal,
  CollectionCard,
  CreateCollectionModal,
} from '@/components/collection-card';
import { EmptyView, ErrorView, FootLoading } from '@/components/feedback';
import { useDismiss } from '@/components/moderation-modals';
import { mediaUri } from '@/components/post-grid';
import { UploadTrackModal } from '@/components/upload-track-modal';
import { colors, hueColor, radius, space } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatCount, formatDuration, relativeTime } from '@/lib/format';
import { useAudioPlayer } from '@/lib/player';
import { useSession } from '@/lib/session';
import type { CollectionItem, Meta, Paged, TrackItem, UserBrief, UserProfile } from '@/lib/types';
import { useBreakpoint } from '@/lib/use-breakpoint';
import { usePaged, useResource } from '@/lib/use-paged';

const TABS = [
  { key: 'featured', label: '精选' },
  { key: 'following', label: '关注' },
  { key: 'library', label: '曲库' },
] as const;

type MusicTab = (typeof TABS)[number]['key'];
type LibraryView = 'liked' | 'recent' | 'mine';

const SORT_OPTIONS = [
  { key: 'default', label: '默认' },
  { key: 'plays', label: '播放最多' },
  { key: 'likes', label: '点赞最多' },
  { key: 'latest', label: '最新发布' },
] as const;

const BPM_RANGES = [
  { key: 'all', label: '不限', min: undefined, max: undefined },
  { key: 'slow', label: '< 90', min: undefined, max: 89 },
  { key: 'mid', label: '90–110', min: 90, max: 110 },
  { key: 'fast', label: '110–130', min: 110, max: 130 },
  { key: 'high', label: '130+', min: 130, max: undefined },
] as const;

type BpmKey = (typeof BPM_RANGES)[number]['key'];

/**
 * 音乐社区页（纯黑白克制视觉 + 清晰形状语言）：
 * - 圆形 = 音乐人；圆角方 = 单曲；叠层/2×2 拼贴方 = 专辑/EP & 歌单
 * - 三 Tab 各司其职、互不撞名左导航：
 *   · 精选：专辑/EP & 精选歌单 → 社区音乐人 → 本周热听 → 最新发布（紧凑无重复行）
 *   · 关注：带创作笔记的社交动态卡片流（可点头像筛音乐人）
 *   · 曲库：我喜欢的音乐（全量） / 最近听过 / 我的作品 / 新建与我的歌单
 */
export default function TracksScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ genre?: string }>();
  const { wide, width, height } = useBreakpoint();
  const { userId } = useSession();
  const { current, playing, recentIds, likeMap, playTrack, toggleLike } = useAudioPlayer();

  const [tab, setTab] = useState<MusicTab>('featured');
  const [genre, setGenre] = useState(params.genre || '全部');
  const [sortOverride, setSortOverride] = useState<string>('default');
  const [bpmKey, setBpmKey] = useState<BpmKey>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [createColOpen, setCreateColOpen] = useState(false);
  const [addTrackTarget, setAddTrackTarget] = useState<TrackItem | null>(null);
  const [followArtistId, setFollowArtistId] = useState<number | null>(null);
  const [libView, setLibView] = useState<LibraryView>('liked');
  const [followedMap, setFollowedMap] = useState<Record<number, boolean>>({});
  const filterWrapRef = useRef<any>(null);
  useDismiss(filterOpen, () => setFilterOpen(false), filterWrapRef);

  useEffect(() => {
    if (params.genre) setGenre(params.genre);
  }, [params.genre]);

  const bpmObj = BPM_RANGES.find((b) => b.key === bpmKey) ?? BPM_RANGES[0];
  const hasFilter = genre !== '全部' || bpmKey !== 'all' || sortOverride !== 'default';
  const activeFilterCount =
    (genre !== '全部' ? 1 : 0) + (bpmKey !== 'all' ? 1 : 0) + (sortOverride !== 'default' ? 1 : 0);

  const feedSort = sortOverride !== 'default' ? sortOverride : 'latest';
  const latestParams = useMemo(() => {
    const q: Record<string, string | number | boolean> = { sort: feedSort };
    if (genre !== '全部') q.genre = genre;
    if (bpmObj.min != null) q.bpmMin = bpmObj.min;
    if (bpmObj.max != null) q.bpmMax = bpmObj.max;
    return q;
  }, [feedSort, genre, bpmObj.min, bpmObj.max]);

  const followParams = useMemo(() => {
    const q: Record<string, string | number | boolean> = { following: true, sort: feedSort };
    if (genre !== '全部') q.genre = genre;
    if (bpmObj.min != null) q.bpmMin = bpmObj.min;
    if (bpmObj.max != null) q.bpmMax = bpmObj.max;
    if (followArtistId != null) q.artistId = followArtistId;
    return q;
  }, [feedSort, genre, bpmObj.min, bpmObj.max, followArtistId]);

  const meta = useResource<Meta>('/api/meta');
  const latestFeed = usePaged<TrackItem>('/api/tracks', latestParams, 30);
  const hotRes = useResource<Paged<TrackItem>>('/api/tracks?sort=plays&page=1&size=12', { refreshOnBump: true });
  const followFeed = usePaged<TrackItem>('/api/tracks', followParams, 30);
  const collectionsRes = useResource<CollectionItem[]>('/api/collections?limit=20', { refreshOnBump: true });
  const myColsRes = useResource<CollectionItem[]>(userId ? '/api/collections?mine=true&limit=30' : null, { refreshOnBump: true });
  const savedColsRes = useResource<CollectionItem[]>(userId ? '/api/collections?saved=true&limit=30' : null, { refreshOnBump: true });
  const likedRes = useResource<TrackItem[]>(userId ? '/api/tracks/liked?limit=100' : null, { refreshOnBump: true });
  const myTracksRes = useResource<Paged<TrackItem>>(userId ? `/api/tracks?artistId=${userId}&size=50` : null, { refreshOnBump: true });
  const artistsRes = useResource<UserProfile[]>('/api/users/suggested?limit=18', { refreshOnBump: true });

  const mounted = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!mounted.current) {
        mounted.current = true;
        return;
      }
      latestFeed.refresh();
      followFeed.refresh();
      hotRes.reload(true);
      collectionsRes.reload(true);
      if (userId) {
        myColsRes.reload(true);
        savedColsRes.reload(true);
        likedRes.reload(true);
        myTracksRes.reload(true);
      }
    }, [latestFeed.refresh, followFeed.refresh, hotRes.reload, collectionsRes.reload, myColsRes.reload, savedColsRes.reload, likedRes.reload, myTracksRes.reload, userId]),
  );

  // 缓存已知曲目，供「最近听过」查找
  const seenMap = useMemo(() => {
    const m = new Map<number, TrackItem>();
    for (const t of [...(hotRes.data?.list ?? []), ...latestFeed.items, ...followFeed.items, ...(likedRes.data ?? []), ...(myTracksRes.data?.list ?? [])]) {
      m.set(t.id, t);
    }
    return m;
  }, [hotRes.data, latestFeed.items, followFeed.items, likedRes.data, myTracksRes.data]);

  const genres = useMemo(
    () => ['全部', ...(meta.data?.genres ?? []).filter((g) => g !== '全部')],
    [meta.data?.genres],
  );

  const collections = collectionsRes.data ?? [];
  const myCollections = myColsRes.data ?? [];
  const myColIdSet = useMemo(() => new Set(myCollections.map((c) => c.id)), [myCollections]);
  const savedCollections = useMemo(
    () => (savedColsRes.data ?? []).filter((c) => !myColIdSet.has(c.id)),
    [savedColsRes.data, myColIdSet],
  );
  const hotTracks = useMemo(() => (hotRes.data?.list ?? []).slice(0, 6), [hotRes.data]);
  const hotIdSet = useMemo(() => new Set(hotTracks.map((t) => t.id)), [hotTracks]);

  // 去重：无筛选时，「最新发布」跳过「本周热听」里已经露面的 6 首歌，避免一屏重复刷屏
  const freshRows = useMemo(
    () => (hasFilter ? latestFeed.items : latestFeed.items.filter((t) => !hotIdSet.has(t.id))),
    [latestFeed.items, hasFilter, hotIdSet],
  );

  // 社区音乐人：优先显示有作品的真实音乐人（圆形头像）
  const musicians = useMemo(() => {
    const list = artistsRes.data ?? [];
    const withTracks = list.filter((u) => (u.tracks ?? 0) > 0);
    return (withTracks.length >= 4 ? withTracks : list).slice(0, 12);
  }, [artistsRes.data]);

  // 关注页顶部活跃音乐人头像条
  const followArtists = useMemo(() => {
    const map = new Map<number, UserBrief>();
    for (const t of followFeed.items) {
      if (!map.has(t.artist.id)) map.set(t.artist.id, t.artist);
    }
    return [...map.values()];
  }, [followFeed.items]);

  const likedList = useMemo(() => {
    const raw = likedRes.data ?? [];
    return raw.filter((t) => likeMap[t.id]?.liked ?? true);
  }, [likedRes.data, likeMap]);

  const recentList = useMemo(
    () => recentIds.map((id) => seenMap.get(id)).filter(Boolean) as TrackItem[],
    [recentIds, seenMap],
  );
  const myTracks = myTracksRes.data?.list ?? [];

  const libTracks = libView === 'liked' ? likedList : libView === 'recent' ? recentList : myTracks;

  const toggleFollow = async (u: UserProfile) => {
    if (!userId) {
      router.push('/login');
      return;
    }
    const cur = followedMap[u.id] ?? Boolean(u.followed);
    setFollowedMap((prev) => ({ ...prev, [u.id]: !cur }));
    try {
      const r = await api.post<{ followed: boolean }>(`/api/users/${u.id}/follow`);
      setFollowedMap((prev) => ({ ...prev, [u.id]: r.followed }));
      followFeed.refresh();
    } catch {
      setFollowedMap((prev) => ({ ...prev, [u.id]: cur }));
    }
  };

  const resetFilters = () => {
    setGenre('全部');
    setBpmKey('all');
    setSortOverride('default');
  };

  const activeRefresh = tab === 'following' ? followFeed.refresh : latestFeed.refresh;
  const bottomPad = insets.bottom + (current ? 104 : 44);
  const showFilterBtn = tab !== 'library';

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={tab === 'following' ? followFeed.refreshing : latestFeed.refreshing}
            onRefresh={activeRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.elevated}
          />
        }
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: wide ? (width < 1700 ? 60 : 22) : insets.top + 12,
            paddingBottom: bottomPad,
          },
        ]}>
        {/* 顶栏：精选 / 关注 / 曲库（互不撞名左导航「发现」「我的」） + 筛选浮层 & 上传 */}
        <View style={[styles.topBar, filterOpen && { zIndex: 60 }]}>
          <View style={styles.tabRow} accessibilityRole="tablist" accessibilityLabel="音乐频道">
            {TABS.map((t) => {
              const active = t.key === tab;
              return (
                <Pressable
                  key={t.key}
                  testID={`uc-tracks-tab-${t.key}`}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setTab(t.key)}
                  style={styles.tabBtn}>
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
                  {active ? <View style={styles.tabIndicator} /> : null}
                </Pressable>
              );
            })}
          </View>

          <View style={styles.headerRight}>
            {showFilterBtn ? (
              <View ref={filterWrapRef} style={styles.filterWrap}>
                <Pressable
                  testID="uc-tracks-filter-btn"
                  accessibilityRole="button"
                  accessibilityLabel="筛选"
                  onPress={() => setFilterOpen((v) => !v)}
                  style={[styles.filterBtn, activeFilterCount > 0 && styles.filterBtnOn]}>
                  <SlidersHorizontal
                    size={15}
                    strokeWidth={2}
                    color={activeFilterCount > 0 ? colors.primaryForeground : colors.strong}
                  />
                  <Text style={[styles.filterBtnText, activeFilterCount > 0 && styles.filterBtnTextOn]}>
                    {activeFilterCount > 0 ? `筛选 · ${activeFilterCount}` : '筛选'}
                  </Text>
                </Pressable>

                {filterOpen ? (
                  <View
                    testID="uc-tracks-filter-popover"
                    style={[
                      styles.filterPopover,
                      { maxHeight: Math.min(460, Math.max(240, height - 160)) },
                    ]}>
                    <View style={styles.popSection}>
                      <Text style={styles.popLabel}>排序</Text>
                      <View style={styles.popChips}>
                        {SORT_OPTIONS.map((s) => {
                          const on = sortOverride === s.key;
                          return (
                            <Pressable
                              key={s.key}
                              testID="uc-tracks-chip"
                              onPress={() => setSortOverride(s.key)}
                              style={[styles.popChip, on && styles.popChipOn]}>
                              <Text style={[styles.popChipText, on && styles.popChipTextOn]}>{s.label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                    <View style={styles.popDivider} />
                    <View style={styles.popSection}>
                      <Text style={styles.popLabel}>BPM 区间</Text>
                      <View style={styles.popChips}>
                        {BPM_RANGES.map((b) => {
                          const on = bpmKey === b.key;
                          return (
                            <Pressable
                              key={b.key}
                              testID="uc-tracks-chip"
                              onPress={() => setBpmKey(b.key)}
                              style={[styles.popChip, on && styles.popChipOn]}>
                              <Text style={[styles.popChipText, on && styles.popChipTextOn]}>{b.label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                    <View style={styles.popDivider} />
                    <View style={styles.popSection}>
                      <Text style={styles.popLabel}>流派</Text>
                      <ScrollView
                        testID="uc-tracks-genre-scroll"
                        style={styles.popGenreScroll}
                        contentContainerStyle={styles.popChips}
                        showsVerticalScrollIndicator
                        nestedScrollEnabled>
                        {genres.map((g) => {
                          const on = g === genre;
                          return (
                            <Pressable
                              key={g}
                              testID="uc-tracks-chip"
                              onPress={() => setGenre(g)}
                              style={[styles.popChip, on && styles.popChipOn]}>
                              <Text style={[styles.popChipText, on && styles.popChipTextOn]}>{g}</Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                    <View style={styles.popFoot}>
                      <Pressable onPress={resetFilters} style={styles.popResetBtn}>
                        <Text style={styles.popResetText}>重置</Text>
                      </Pressable>
                      <Pressable onPress={() => setFilterOpen(false)} style={styles.popDoneBtn}>
                        <Text style={styles.popDoneText}>完成</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}

            <Pressable
              testID="uc-tracks-upload-btn"
              onPress={() => setUploadOpen(true)}
              style={styles.uploadBtn}>
              <Upload size={14} strokeWidth={2.2} color={colors.primaryForeground} />
              <Text style={styles.uploadText}>上传</Text>
            </Pressable>
          </View>
        </View>

        {/* 仅启用筛选时展示精简可移除芯片条 */}
        {showFilterBtn && activeFilterCount > 0 ? (
          <View style={styles.activeStrip}>
            {genre !== '全部' ? (
              <Pressable onPress={() => setGenre('全部')} style={styles.activeChip}>
                <Text style={styles.activeChipText}>{genre}</Text>
                <X size={12} strokeWidth={2.2} color={colors.strong} />
              </Pressable>
            ) : null}
            {bpmKey !== 'all' ? (
              <Pressable onPress={() => setBpmKey('all')} style={styles.activeChip}>
                <Text style={styles.activeChipText}>{bpmObj.label} BPM</Text>
                <X size={12} strokeWidth={2.2} color={colors.strong} />
              </Pressable>
            ) : null}
            {sortOverride !== 'default' ? (
              <Pressable onPress={() => setSortOverride('default')} style={styles.activeChip}>
                <Text style={styles.activeChipText}>
                  {SORT_OPTIONS.find((s) => s.key === sortOverride)?.label}
                </Text>
                <X size={12} strokeWidth={2.2} color={colors.strong} />
              </Pressable>
            ) : null}
            <Pressable onPress={resetFilters} hitSlop={6}>
              <Text style={styles.clearAllText}>清空</Text>
            </Pressable>
          </View>
        ) : null}

        {/* ================= Tab 1: 精选 ================= */}
        {tab === 'featured' ? (
          <View style={styles.pageStack}>
            {!hasFilter ? (
              <>
                {/* 1. 专辑 / EP 与社区歌单（叠层方卡 / 2×2 拼贴） */}
                <View style={styles.section}>
                  <View style={styles.sectionHead}>
                    <Text style={styles.sectionTitle}>专辑与精选歌单</Text>
                    <Pressable
                      onPress={() => (userId == null ? router.push('/login') : setCreateColOpen(true))}
                      hitSlop={6}>
                      <Text style={styles.sectionLink}>+ 新建歌单</Text>
                    </Pressable>
                  </View>
                  {collections.length > 0 ? (
                    <DragShelf itemW={176} gap={18} count={collections.length}>
                      {collections.map((c) => (
                        <CollectionCard key={c.id} item={c} width={176} />
                      ))}
                    </DragShelf>
                  ) : (
                    <Text style={styles.emptyColHint}>还没有公开歌单或专辑，点「+ 新建歌单」创建第一个。</Text>
                  )}
                </View>

                {/* 2. 社区音乐人（圆形头像 —— 形状区分于单曲与专辑） */}
                {musicians.length > 0 ? (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>社区音乐人</Text>
                    <DragShelf itemW={124} gap={14} count={musicians.length}>
                      {musicians.map((u) => {
                        const isFlw = followedMap[u.id] ?? Boolean(u.followed);
                        return (
                          <View key={u.id} style={styles.artistTile}>
                            <Pressable onPress={() => router.push(`/u/${u.handle}`)} style={styles.artistTap}>
                              <View style={styles.artistAvatarRing}>
                                <Avatar name={u.name} hue={u.hue} avatar={u.avatar} size={76} />
                              </View>
                              <Text style={styles.artistName} numberOfLines={1}>{u.name}</Text>
                              <Text style={styles.artistSub} numberOfLines={1}>
                                {u.tracks ? `${u.tracks} 首作品` : u.role || '音乐人'}
                              </Text>
                            </Pressable>
                            {userId !== u.id ? (
                              <Pressable
                                onPress={() => toggleFollow(u)}
                                style={[styles.artistFollowBtn, isFlw && styles.artistFollowBtnOn]}>
                                <Text style={[styles.artistFollowText, isFlw && styles.artistFollowTextOn]}>
                                  {isFlw ? '已关注' : '关注'}
                                </Text>
                              </Pressable>
                            ) : null}
                          </View>
                        );
                      })}
                    </DragShelf>
                  </View>
                ) : null}

                {/* 3. 本周热听（Top 6 1:1 方卡横滑） */}
                {hotTracks.length > 0 ? (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>本周热听</Text>
                    <DragShelf itemW={160} gap={16} count={hotTracks.length}>
                      {hotTracks.map((t) => {
                        const isCur = current?.id === t.id;
                        const isPlay = isCur && playing;
                        const uri = mediaUri(t.cover);
                        return (
                          <Pressable
                            key={t.id}
                            testID="uc-track-shelf-card"
                            onPress={() => playTrack(t, hotTracks)}
                            style={styles.shelfCard}>
                            <View style={styles.shelfCoverBox}>
                              {uri ? (
                                <Image source={{ uri }} style={styles.fill} resizeMode="cover" />
                              ) : (
                                <View style={[styles.fill, { backgroundColor: hueColor(t.artist.hue, 28, 22) }]} />
                              )}
                              <View style={[styles.shelfPlay, isCur && { opacity: 1 }]}>
                                <View style={styles.shelfPlayCircle}>
                                  {isPlay ? (
                                    <Pause size={14} color={colors.primaryForeground} fill={colors.primaryForeground} />
                                  ) : (
                                    <Play size={14} color={colors.primaryForeground} fill={colors.primaryForeground} style={{ marginLeft: 2 }} />
                                  )}
                                </View>
                              </View>
                            </View>
                            <Text style={styles.shelfTitle} numberOfLines={1}>{t.title}</Text>
                            <Text style={styles.shelfSub} numberOfLines={1}>
                              {t.artist.name} · {formatCount(t.plays)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </DragShelf>
                  </View>
                ) : null}
              </>
            ) : null}

            {/* 4. 最新发布（紧凑无外框 1px 分割线列表，自动跳过热听 6 首，绝不重复刷屏） */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                {hasFilter ? '筛选结果' : '最新发布'}
              </Text>
              {latestFeed.error && !latestFeed.items.length ? (
                <ErrorView message={latestFeed.error} onRetry={latestFeed.refresh} />
              ) : freshRows.length === 0 && !latestFeed.loading ? (
                <EmptyView text="当前条件下没有更多作品" />
              ) : (
                <View>
                  {freshRows.map((t, i) => (
                    <CompactTrackRow
                      key={t.id}
                      index={i + 1}
                      track={t}
                      queue={freshRows}
                      wide={wide}
                      isCurrent={current?.id === t.id}
                      playing={playing}
                      liked={likeMap[t.id]?.liked ?? Boolean(t.liked)}
                      likesCount={likeMap[t.id]?.likes ?? t.likes ?? 0}
                      onPlay={() => playTrack(t, freshRows)}
                      onOpen={() => router.push(`/track/${t.id}`)}
                      onLike={() => toggleLike(t)}
                      onAdd={() => setAddTrackTarget(t)}
                    />
                  ))}
                  {latestFeed.hasMore ? (
                    <Pressable onPress={latestFeed.loadMore} style={styles.loadMoreBtn}>
                      <Text style={styles.loadMoreText}>
                        {latestFeed.loadingMore ? '加载中…' : '加载更多'}
                      </Text>
                    </Pressable>
                  ) : (
                    <FootLoading loading={latestFeed.loadingMore} hasMore={false} count={freshRows.length} />
                  )}
                </View>
              )}
            </View>
          </View>
        ) : null}

        {/* ================= Tab 2: 关注（社交音乐动态流） ================= */}
        {tab === 'following' ? (
          <View style={styles.pageStack}>
            {followArtists.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.followStrip}>
                <Pressable
                  onPress={() => setFollowArtistId(null)}
                  style={[styles.followChip, followArtistId == null && styles.followChipOn]}>
                  <Text style={[styles.followChipText, followArtistId == null && styles.followChipTextOn]}>全部</Text>
                </Pressable>
                {followArtists.map((a) => {
                  const active = followArtistId === a.id;
                  return (
                    <Pressable
                      key={a.id}
                      onPress={() => setFollowArtistId(active ? null : a.id)}
                      style={[styles.followChip, active && styles.followChipOn]}>
                      <Avatar name={a.name} hue={a.hue} avatar={a.avatar} size={22} />
                      <Text style={[styles.followChipText, active && styles.followChipTextOn]}>{a.name}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {followFeed.error && !followFeed.items.length ? (
              <ErrorView message={followFeed.error} onRetry={followFeed.refresh} />
            ) : followFeed.items.length === 0 && !followFeed.loading ? (
              <EmptyView text="关注的人还没有发布作品，去「精选」或「发现」关注几位音乐人" />
            ) : (
              <View style={styles.feedCol}>
                {followFeed.items.map((t) => {
                  const isCur = current?.id === t.id;
                  const isPlay = isCur && playing;
                  const like = likeMap[t.id] ?? { liked: Boolean(t.liked), likes: t.likes ?? 0 };
                  const uri = mediaUri(t.cover);
                  return (
                    <View key={t.id} style={styles.releaseCard}>
                      <View style={styles.releaseHead}>
                        <Pressable onPress={() => router.push(`/u/${t.artist.handle}`)} style={styles.releaseAuthor}>
                          <Avatar name={t.artist.name} hue={t.artist.hue} avatar={t.artist.avatar} size={28} />
                          <Text style={styles.releaseAuthorName}>{t.artist.name}</Text>
                          <Text style={styles.releaseAction}>发布了新作品</Text>
                        </Pressable>
                        <Text style={styles.releaseTime}>{relativeTime(t.releasedAt ?? '')}</Text>
                      </View>
                      {t.blurb ? <Text style={styles.releaseBlurb}>{t.blurb}</Text> : null}
                      <View style={styles.releaseTrackBox}>
                        <Pressable onPress={() => playTrack(t, followFeed.items)} style={styles.releaseCover}>
                          {uri ? (
                            <Image source={{ uri }} style={styles.fill} resizeMode="cover" />
                          ) : (
                            <View style={[styles.fill, { backgroundColor: hueColor(t.artist.hue, 28, 22) }]} />
                          )}
                          <View style={styles.releasePlay}>
                            {isPlay ? (
                              <Pause size={16} color={colors.primaryForeground} fill={colors.primaryForeground} />
                            ) : (
                              <Play size={16} color={colors.primaryForeground} fill={colors.primaryForeground} style={{ marginLeft: 2 }} />
                            )}
                          </View>
                        </Pressable>
                        <Pressable onPress={() => router.push(`/track/${t.id}`)} style={styles.releaseInfo}>
                          <Text style={styles.releaseTitle} numberOfLines={1}>{t.title}</Text>
                          <Text style={styles.releaseMeta} numberOfLines={1}>
                            {[t.genre, t.bpm ? `${t.bpm} BPM` : null, t.musicalKey, formatDuration(t.duration)]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                        </Pressable>
                      </View>
                      <View style={styles.releaseFoot}>
                        <Pressable onPress={() => toggleLike(t)} style={styles.releaseFootBtn}>
                          <Heart
                            size={15}
                            strokeWidth={2}
                            color={like.liked ? '#ff3b45' : colors.mutedForeground}
                            fill={like.liked ? '#ff3b45' : 'none'}
                          />
                          <Text style={styles.releaseFootText}>{formatCount(like.likes)}</Text>
                        </Pressable>
                        <Pressable onPress={() => router.push(`/track/${t.id}`)} style={styles.releaseFootBtn}>
                          <MessageCircle size={15} strokeWidth={2} color={colors.mutedForeground} />
                          <Text style={styles.releaseFootText}>{formatCount(t.comments)}</Text>
                        </Pressable>
                        <Pressable onPress={() => setAddTrackTarget(t)} style={styles.releaseFootBtn}>
                          <Plus size={15} strokeWidth={2} color={colors.mutedForeground} />
                          <Text style={styles.releaseFootText}>收进歌单</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        ) : null}

        {/* ================= Tab 3: 曲库（个人音乐抽屉） ================= */}
        {tab === 'library' ? (
          <View style={styles.pageStack}>
            {!userId ? (
              <EmptyView text="登录后查看你的喜欢、最近听过和歌单" />
            ) : (
              <>
                <View style={[styles.libGrid, wide ? styles.libGridWide : styles.libGridNarrow]}>
                  <Pressable
                    testID={libView === 'liked' ? 'uc-tracks-lib-card-active' : 'uc-tracks-lib-card'}
                    accessibilityState={{ selected: libView === 'liked' }}
                    onPress={() => setLibView('liked')}
                    style={[styles.libCard, libView === 'liked' && styles.libCardActive]}>
                    <Heart size={18} strokeWidth={2} color={libView === 'liked' ? colors.primaryForeground : colors.strong} />
                    <Text style={[styles.libTitle, libView === 'liked' && styles.libTitleActive]}>我喜欢的音乐</Text>
                    <Text style={[styles.libCount, libView === 'liked' && styles.libCountActive]}>{likedList.length} 首</Text>
                  </Pressable>
                  <Pressable
                    testID={libView === 'recent' ? 'uc-tracks-lib-card-active' : 'uc-tracks-lib-card'}
                    accessibilityState={{ selected: libView === 'recent' }}
                    onPress={() => setLibView('recent')}
                    style={[styles.libCard, libView === 'recent' && styles.libCardActive]}>
                    <History size={18} strokeWidth={2} color={libView === 'recent' ? colors.primaryForeground : colors.strong} />
                    <Text style={[styles.libTitle, libView === 'recent' && styles.libTitleActive]}>最近听过</Text>
                    <Text style={[styles.libCount, libView === 'recent' && styles.libCountActive]}>{recentList.length} 首</Text>
                  </Pressable>
                  <Pressable
                    testID={libView === 'mine' ? 'uc-tracks-lib-card-active' : 'uc-tracks-lib-card'}
                    accessibilityState={{ selected: libView === 'mine' }}
                    onPress={() => setLibView('mine')}
                    style={[styles.libCard, libView === 'mine' && styles.libCardActive]}>
                    <Disc3 size={18} strokeWidth={2} color={libView === 'mine' ? colors.primaryForeground : colors.strong} />
                    <Text style={[styles.libTitle, libView === 'mine' && styles.libTitleActive]}>我的作品</Text>
                    <Text style={[styles.libCount, libView === 'mine' && styles.libCountActive]}>{myTracks.length} 首</Text>
                  </Pressable>
                  <Pressable
                    testID="uc-tracks-lib-card"
                    onPress={() => setCreateColOpen(true)}
                    style={styles.libCard}>
                    <Plus size={18} strokeWidth={2.2} color={colors.strong} />
                    <Text style={styles.libTitle}>新建歌单 / EP</Text>
                    <Text style={styles.libCount}>整理你的听单</Text>
                  </Pressable>
                </View>

                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>
                    {libView === 'liked' ? '我喜欢的音乐' : libView === 'recent' ? '最近听过' : '我的作品'}
                  </Text>
                  {libTracks.length === 0 ? (
                    <EmptyView
                      text={
                        libView === 'liked'
                          ? '点亮红心收藏你喜欢的 Demo'
                          : libView === 'recent'
                            ? '播放过的作品会出现在这里'
                            : '还没有上传作品，点右上角「上传」发第一首'
                      }
                    />
                  ) : (
                    <View>
                      {libTracks.map((t, i) => (
                        <CompactTrackRow
                          key={t.id}
                          index={i + 1}
                          track={t}
                          queue={libTracks}
                          wide={wide}
                          isCurrent={current?.id === t.id}
                          playing={playing}
                          liked={likeMap[t.id]?.liked ?? Boolean(t.liked)}
                          likesCount={likeMap[t.id]?.likes ?? t.likes ?? 0}
                          onPlay={() => playTrack(t, libTracks)}
                          onOpen={() => router.push(`/track/${t.id}`)}
                          onLike={() => toggleLike(t)}
                          onAdd={() => setAddTrackTarget(t)}
                        />
                      ))}
                    </View>
                  )}
                </View>

                <View style={styles.section}>
                  <View style={styles.sectionHead}>
                    <Text style={styles.sectionTitle}>我创建的歌单 & 专辑</Text>
                    <Pressable onPress={() => setCreateColOpen(true)} hitSlop={6}>
                      <Text style={styles.sectionLink}>+ 新建</Text>
                    </Pressable>
                  </View>
                  {myCollections.length === 0 ? (
                    <Text style={styles.emptyColHint}>还没有自建歌单或 EP，点「+ 新建」开始整理。</Text>
                  ) : (
                    <View style={styles.colGrid}>
                      {myCollections.map((c) => (
                        <CollectionCard key={c.id} item={c} width={wide ? 176 : 156} />
                      ))}
                    </View>
                  )}
                </View>

                <View style={styles.section}>
                  <View style={styles.sectionHead}>
                    <Text style={styles.sectionTitle}>我收藏的歌单 & 专辑</Text>
                  </View>
                  {savedCollections.length === 0 ? (
                    <Text style={styles.emptyColHint}>还没有收藏其他人的歌单或专辑，去「精选」页或合集详情点红心即可收藏。</Text>
                  ) : (
                    <View style={styles.colGrid}>
                      {savedCollections.map((c) => (
                        <CollectionCard key={c.id} item={c} width={wide ? 176 : 156} />
                      ))}
                    </View>
                  )}
                </View>
              </>
            )}
          </View>
        ) : null}
      </ScrollView>

      <UploadTrackModal
        visible={uploadOpen}
        genres={genres}
        onClose={() => setUploadOpen(false)}
        onCreated={() => {
          latestFeed.refresh();
          hotRes.reload(true);
          if (userId) myTracksRes.reload(true);
          setTab('featured');
          resetFilters();
        }}
      />

      <CreateCollectionModal
        visible={createColOpen}
        onClose={() => setCreateColOpen(false)}
        onCreated={(created) => {
          collectionsRes.reload(true);
          if (userId) myColsRes.reload(true);
          router.push(`/collection/${created.id}` as any);
        }}
      />

      <AddToCollectionModal
        trackId={addTrackTarget?.id ?? null}
        trackTitle={addTrackTarget?.title}
        onClose={() => setAddTrackTarget(null)}
      />
    </View>
  );
}

/** 紧凑 58px 单曲行（无厚外框，1px 实线底边，高扫读密度） */
function CompactTrackRow({
  index,
  track,
  wide,
  isCurrent,
  playing,
  liked,
  likesCount,
  onPlay,
  onOpen,
  onLike,
  onAdd,
}: {
  index: number;
  track: TrackItem;
  queue: TrackItem[];
  wide: boolean;
  isCurrent: boolean;
  playing: boolean;
  liked: boolean;
  likesCount: number;
  onPlay: () => void;
  onOpen: () => void;
  onLike: () => void;
  onAdd: () => void;
}) {
  const uri = mediaUri(track.cover);
  return (
    <View testID="uc-tracks-row" style={[styles.row, isCurrent && styles.rowActive]}>
      {wide ? (
        <Text style={styles.rowIdx}>{String(index).padStart(2, '0')}</Text>
      ) : null}
      <Pressable onPress={onPlay} style={styles.rowCoverWrap} accessibilityLabel={playing && isCurrent ? '暂停' : '播放'}>
        {uri ? (
          <Image source={{ uri }} style={styles.fill} resizeMode="cover" />
        ) : (
          <View style={[styles.fill, { backgroundColor: hueColor(track.artist.hue, 28, 22) }]} />
        )}
        <View style={[styles.rowCoverOverlay, isCurrent && { opacity: 1 }]}>
          {isCurrent && playing ? (
            <Pause size={14} color="#fff" fill="#fff" />
          ) : (
            <Play size={14} color="#fff" fill="#fff" style={{ marginLeft: 1 }} />
          )}
        </View>
      </Pressable>
      <Pressable onPress={onOpen} style={styles.rowMain}>
        <Text style={styles.rowTitle} numberOfLines={1}>{track.title}</Text>
        <Text style={styles.rowArtist} numberOfLines={1}>{track.artist.name}</Text>
      </Pressable>
      {wide ? (
        <Text style={styles.rowSpec} numberOfLines={1}>
          {[track.bpm ? `${track.bpm} BPM` : null, track.musicalKey].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
      <Text style={styles.rowDur}>{formatDuration(track.duration)}</Text>
      <Pressable onPress={onLike} hitSlop={6} style={styles.rowLike}>
        <Heart
          size={15}
          strokeWidth={2}
          color={liked ? '#ff3b45' : colors.mutedForeground}
          fill={liked ? '#ff3b45' : 'none'}
        />
        {wide ? <Text style={styles.rowLikeNum}>{formatCount(likesCount)}</Text> : null}
      </Pressable>
      <Pressable onPress={onAdd} hitSlop={8} style={styles.rowAdd} accessibilityLabel="收进歌单">
        <Plus size={16} strokeWidth={2} color={colors.mutedForeground} />
      </Pressable>
    </View>
  );
}

/** 通用 GPU 平移横滑条带（支持左右箭头、滚轮、拖拽惯性） */
function DragShelf({
  itemW,
  gap,
  count,
  children,
}: {
  itemW: number;
  gap: number;
  count: number;
  children: ReactNode;
}) {
  const [boxW, setBoxW] = useState(0);
  const [edges, setEdges] = useState({ prev: false, next: false });
  const trackRef = useRef<HTMLDivElement | null>(null);
  const offRef = useRef(0);
  const maxOffRef = useRef(0);

  const totalW = count * itemW + Math.max(0, count - 1) * gap;
  const maxOff = boxW > 0 ? Math.max(0, totalW - boxW) : 0;
  maxOffRef.current = maxOff;

  const syncEdges = useCallback((x: number, lim = maxOffRef.current) => {
    const prev = x > 2;
    const next = lim > 2 && x < lim - 2;
    setEdges((cur) => (cur.prev === prev && cur.next === next ? cur : { prev, next }));
  }, []);

  const slideTo = useCallback(
    (target: number) => {
      const clamped = Math.min(Math.max(target, 0), maxOffRef.current);
      offRef.current = clamped;
      const el = trackRef.current;
      if (el) {
        el.style.transition = 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = `translate3d(${-clamped}px, 0, 0)`;
      }
      syncEdges(clamped);
    },
    [syncEdges],
  );

  useEffect(() => {
    const clamped = Math.min(Math.max(offRef.current, 0), maxOff);
    if (trackRef.current && Math.abs(clamped - offRef.current) > 0.5) {
      trackRef.current.style.transform = `translate3d(${-clamped}px, 0, 0)`;
      offRef.current = clamped;
    }
    syncEdges(clamped, maxOff);
  }, [maxOff, syncEdges]);

  if (Platform.OS !== 'web') {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap }}>
        {children}
      </ScrollView>
    );
  }

  return (
    <View style={{ position: 'relative' }} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
      <div
        style={{ overflow: 'hidden', width: '100%' }}
        onWheel={(e: ReactWheelEvent<HTMLDivElement>) => {
          if (maxOffRef.current <= 0) return;
          const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : 0;
          if (dx === 0) return;
          e.preventDefault();
          slideTo(offRef.current + dx);
        }}>
        <div
          ref={trackRef}
          style={{ display: 'flex', flexDirection: 'row', gap, willChange: 'transform' }}>
          {children}
        </div>
      </div>
      {edges.prev ? (
        <Pressable
          onPress={(e: ReactMouseEvent<any> | any) => {
            e?.stopPropagation?.();
            slideTo(offRef.current - (itemW + gap) * 3);
          }}
          style={[styles.shelfArrow, { left: 8 }]}>
          <ChevronLeft size={16} strokeWidth={2.2} color={colors.strong} />
        </Pressable>
      ) : null}
      {edges.next ? (
        <Pressable
          onPress={(e: ReactMouseEvent<any> | any) => {
            e?.stopPropagation?.();
            slideTo(offRef.current + (itemW + gap) * 3);
          }}
          style={[styles.shelfArrow, { right: 8 }]}>
          <ChevronRight size={16} strokeWidth={2.2} color={colors.strong} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scrollContent: {
    width: '100%',
    maxWidth: 1180,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    gap: 24,
  },
  topBar: {
    position: 'relative',
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    height: 52,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabRow: { flexDirection: 'row', alignItems: 'stretch', gap: 28, height: '100%' },
  tabBtn: {
    position: 'relative',
    justifyContent: 'center',
    paddingHorizontal: 2,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', userSelect: 'none' } as any) : null),
  },
  tabText: { fontSize: 16, lineHeight: 22, fontWeight: '600', letterSpacing: 0.2, color: colors.mutedForeground },
  tabTextActive: { color: colors.strong },
  tabIndicator: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 2, backgroundColor: colors.primary },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  filterWrap: { position: 'relative', zIndex: 50 },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', userSelect: 'none' } as any) : null),
  },
  filterBtnOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterBtnText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.strong },
  filterBtnTextOn: { color: colors.primaryForeground },
  filterPopover: {
    position: 'absolute',
    top: 42,
    right: 0,
    zIndex: 60,
    width: 360,
    maxHeight: 460,
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.menuBg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    gap: 12,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 14px 36px rgba(0,0,0,0.45)', transformOrigin: 'top right' } as any)
      : null),
  },
  popSection: { gap: 8 },
  popGenreScroll: { maxHeight: 192 },
  popLabel: { fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0.4, color: colors.mutedForeground },
  popChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  popChip: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', userSelect: 'none' } as any) : null),
  },
  popChipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  popChipText: { fontSize: 12.5, lineHeight: 17, fontWeight: '500', color: colors.foreground },
  popChipTextOn: { color: colors.primaryForeground, fontWeight: '700' },
  popDivider: { height: 1, backgroundColor: colors.border },
  popFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 2 },
  popResetBtn: { height: 32, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  popResetText: { fontSize: 13, fontWeight: '600', color: colors.mutedForeground },
  popDoneBtn: {
    height: 32,
    paddingHorizontal: 18,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  popDoneText: { fontSize: 13, fontWeight: '700', color: colors.primaryForeground },
  activeStrip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: -8 },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 28,
    paddingHorizontal: 11,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  activeChipText: { fontSize: 12.5, fontWeight: '600', color: colors.strong },
  clearAllText: { fontSize: 12.5, fontWeight: '600', color: colors.mutedForeground, paddingHorizontal: 4 },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 15,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', userSelect: 'none' } as any) : null),
  },
  uploadText: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.primaryForeground },

  pageStack: { gap: 32 },
  section: { gap: 14 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: colors.strong },
  sectionLink: { fontSize: 13, fontWeight: '600', color: colors.mutedForeground },
  fill: { width: '100%', height: '100%' },

  shelfArrow: {
    position: 'absolute',
    top: '38%',
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.menuBg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },

  /* 音乐人圆卡（圆形 = 人） */
  artistTile: { width: 124, alignItems: 'center', gap: 8, flexShrink: 0 },
  artistTap: { alignItems: 'center', gap: 4, width: '100%' },
  artistAvatarRing: {
    padding: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.background,
  },
  artistName: { fontSize: 13.5, lineHeight: 18, fontWeight: '700', color: colors.strong, marginTop: 2 },
  artistSub: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground },
  artistFollowBtn: {
    height: 26,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  artistFollowBtnOn: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  artistFollowText: { fontSize: 11.5, fontWeight: '700', color: colors.primaryForeground },
  artistFollowTextOn: { color: colors.foreground },

  /* 本周热听方卡（圆角方 = 单曲） */
  shelfCard: { width: 160, flexShrink: 0, gap: 6, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null) },
  shelfCoverBox: {
    width: 160,
    height: 160,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  shelfPlay: { position: 'absolute', right: 8, bottom: 8, opacity: 0.92 },
  shelfPlayCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shelfTitle: { fontSize: 13.5, lineHeight: 18, fontWeight: '700', color: colors.strong },
  shelfSub: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground },

  /* 紧凑无外框单曲行（1px 实线底边，高扫读密度） */
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 60,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowActive: { backgroundColor: colors.card },
  rowIdx: { width: 24, fontSize: 12.5, fontWeight: '600', color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  rowCoverWrap: {
    width: 44,
    height: 44,
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  rowCoverOverlay: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0,
  },
  rowMain: { flex: 1, minWidth: 0, gap: 2, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null) },
  rowTitle: { fontSize: 14.5, lineHeight: 20, fontWeight: '600', color: colors.strong },
  rowArtist: { fontSize: 12.5, lineHeight: 16, color: colors.mutedForeground },
  rowSpec: { width: 144, fontSize: 12.5, color: colors.mutedForeground, textAlign: 'right', fontVariant: ['tabular-nums'] },
  rowDur: { width: 46, fontSize: 12.5, color: colors.mutedForeground, textAlign: 'right', fontVariant: ['tabular-nums'] },
  rowLike: { flexDirection: 'row', alignItems: 'center', gap: 5, width: 62, justifyContent: 'flex-end', ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null) },
  rowLikeNum: { fontSize: 12.5, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  rowAdd: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null) },
  loadMoreBtn: { height: 46, alignItems: 'center', justifyContent: 'center' },
  loadMoreText: { fontSize: 13, fontWeight: '600', color: colors.mutedForeground },

  /* Tab 2: 关注 —— 社交动态卡 */
  followStrip: { gap: 8, paddingBottom: 2 },
  followChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  followChipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  followChipText: { fontSize: 13, fontWeight: '600', color: colors.foreground },
  followChipTextOn: { color: colors.primaryForeground, fontWeight: '700' },
  feedCol: { gap: 16, maxWidth: 740 },
  releaseCard: {
    padding: 18,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  releaseHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  releaseAuthor: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  releaseAuthorName: { fontSize: 14, fontWeight: '700', color: colors.strong },
  releaseAction: { fontSize: 13, color: colors.mutedForeground },
  releaseTime: { fontSize: 12, color: colors.mutedForeground },
  releaseBlurb: { fontSize: 14.5, lineHeight: 21, color: colors.strong },
  releaseTrackBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  releaseCover: { width: 64, height: 64, borderRadius: 8, overflow: 'hidden', position: 'relative' },
  releasePlay: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  releaseInfo: { flex: 1, minWidth: 0, gap: 4 },
  releaseTitle: { fontSize: 15.5, fontWeight: '700', color: colors.strong },
  releaseMeta: { fontSize: 12.5, color: colors.mutedForeground },
  releaseFoot: { flexDirection: 'row', alignItems: 'center', gap: 22, paddingTop: 2 },
  releaseFootBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null) },
  releaseFootText: { fontSize: 13, fontWeight: '500', color: colors.mutedForeground, fontVariant: ['tabular-nums'] },

  /* Tab 3: 曲库 */
  libGrid: { gap: 12 },
  libGridWide: { flexDirection: 'row' },
  libGridNarrow: { flexDirection: 'row', flexWrap: 'wrap' },
  libCard: {
    flex: 1,
    minWidth: 150,
    padding: 18,
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  libCardActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  libTitle: { fontSize: 15, fontWeight: '700', color: colors.strong, marginTop: 4 },
  libTitleActive: { color: colors.primaryForeground },
  libCount: { fontSize: 12.5, fontWeight: '500', color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  libCountActive: { color: colors.primaryForeground, opacity: 0.8 },
  colGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 },
  emptyColHint: { fontSize: 13.5, color: colors.mutedForeground, paddingVertical: 12 },
});
