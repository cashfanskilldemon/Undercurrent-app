import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  Disc3,
  Heart,
  Link2,
  ListMusic,
  Lock,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react-native';
import { createElement, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import {
  AddToCollectionModal,
  CollectionCover,
  CreateCollectionModal,
  PickTracksModal,
} from '@/components/collection-card';
import { ErrorView } from '@/components/feedback';
import { confirmDanger } from '@/components/moderation-modals';
import { mediaUri } from '@/components/post-grid';
import { showActionToast } from '@/components/save-folder-modal';
import { colors, hueColor, radius, space } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatCount, formatDuration, relativeTime } from '@/lib/format';
import { useAudioPlayer } from '@/lib/player';
import { bumpRefresh } from '@/lib/refresh';
import { useSession } from '@/lib/session';
import type { CollectionItem, TrackItem, UserProfile } from '@/lib/types';
import { useBreakpoint } from '@/lib/use-breakpoint';
import { useResource } from '@/lib/use-paged';

const web = Platform.OS === 'web';

function formatTotalDuration(sec: number): string {
  if (!sec || sec <= 0) return '0:00';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatDate(raw?: string): string {
  if (!raw) return '';
  const m = raw.match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}.${m[2]}.${m[3]}` : raw.slice(0, 10);
}

/** 播放态三柱迷你律动条（复用 global.css .uc-eq-bars） */
function EqBars({ playing }: { playing: boolean }) {
  if (!web) {
    return playing ? (
      <Pause size={13} strokeWidth={2.2} color={colors.strong} fill={colors.strong} />
    ) : (
      <Play size={13} strokeWidth={2.2} color={colors.strong} fill={colors.strong} />
    );
  }
  return createElement(
    'span',
    { className: 'uc-eq-bars', 'data-playing': playing ? 'true' : 'false' },
    createElement('span', { className: 'uc-eq-bar' }),
    createElement('span', { className: 'uc-eq-bar' }),
    createElement('span', { className: 'uc-eq-bar' }),
  );
}

/**
 * 专辑 / EP 与社区歌单详情页（原创纯黑白「唱片册编辑室」双栏排版）：
 * - 顶部：左文右图 Split Editorial Hero（无彩底大色块、无黑框标题条），
 *   涵盖类型/私密/发行日期、简介、创作者、曲目时长播放统计、聚合流派标签与全操作坞
 * - 主体：宽屏非对称双栏 —— 左高密度曲目清单（支持站内筛选、律动指示、悬停/聚焦显行内操作）
 *   + 右档案栏（作者卡片含粉丝/作品数/关注按钮、三项统计与收藏者头像条、作者其他专辑与歌单分组）
 */
export default function CollectionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { wide, width } = useBreakpoint();
  const { userId } = useSession();
  const { current, playing, likeMap, playTrack, toggleLike } = useAudioPlayer();

  const res = useResource<CollectionItem>(id ? `/api/collections/${id}` : null, { refreshOnBump: true });
  const col = res.data;
  const ownerHandle = col?.owner?.handle;
  const ownerProfileRes = useResource<UserProfile>(
    ownerHandle ? `/api/users/by-handle/${encodeURIComponent(ownerHandle)}` : null,
    { refreshOnBump: true },
  );

  const tracks = col?.tracks ?? [];
  const likers = col?.likers ?? [];
  const moreByOwner = col?.moreByOwner ?? [];
  const moreAlbums = useMemo(() => moreByOwner.filter((m) => m.kind === 'album').slice(0, 4), [moreByOwner]);
  const morePlaylists = useMemo(() => moreByOwner.filter((m) => m.kind === 'playlist').slice(0, 4), [moreByOwner]);

  const isOwner = userId != null && col?.owner.id === userId;
  const twoCol = width >= 1140;
  const showSpecCol = width >= 1240 || (!twoCol && width >= 760);
  const showPlaysCol = width >= 1180 || (!twoCol && width >= 660);
  const opsWidth = isOwner ? 112 : 84;

  const [likeOverride, setLikeOverride] = useState<{ id: number; liked: boolean; likes: number } | null>(null);
  const [followed, setFollowed] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [addTarget, setAddTarget] = useState<TrackItem | null>(null);

  useEffect(() => {
    setLikeOverride(null);
    setFollowed(null);
    setFilterText('');
  }, [col?.id]);

  // 聚合流派与标签（来自真实曲目）
  const { genreChips, tagChips, totalPlays } = useMemo(() => {
    const gMap = new Map<string, number>();
    const tMap = new Map<string, number>();
    let plays = 0;
    for (const t of tracks) {
      plays += t.plays || 0;
      if (t.genre) gMap.set(t.genre, (gMap.get(t.genre) ?? 0) + 1);
      for (const tg of t.tags ?? []) {
        if (tg) tMap.set(tg, (tMap.get(tg) ?? 0) + 1);
      }
    }
    const gSorted = [...gMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
    const tSorted = [...tMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k);
    return { genreChips: gSorted, tagChips: tSorted, totalPlays: plays };
  }, [tracks]);

  const filteredTracks = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.name.toLowerCase().includes(q) ||
        (t.genre ?? '').toLowerCase().includes(q),
    );
  }, [tracks, filterText]);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/tracks'));

  if (res.error && !col) return <ErrorView message={res.error} onRetry={res.reload} />;
  if (!col) {
    return (
      <View style={[styles.screen, { paddingTop: wide ? 60 : insets.top + 12 }]}>
        <Text style={styles.empty}>{res.loading ? '加载中…' : '合集不存在'}</Text>
      </View>
    );
  }

  const colLiked = likeOverride?.id === col.id ? likeOverride.liked : Boolean(col.liked);
  const colLikes = likeOverride?.id === col.id ? likeOverride.likes : (col.likesCount ?? 0);
  const totalSec = col.totalDuration ?? tracks.reduce((sum, t) => sum + (t.duration || 0), 0);
  const isPlayingThis = playing && current != null && tracks.some((t) => t.id === current.id);
  const ambientUri = mediaUri(col.cover || col.covers?.[0]);
  const ownerProfile = ownerProfileRes.data;
  const isFollowing = followed ?? Boolean(ownerProfile?.followed);

  const toggleSaveCollection = async () => {
    if (userId == null) {
      router.push('/login');
      return;
    }
    const next = !colLiked;
    const prevLikes = colLikes;
    setLikeOverride({ id: col.id, liked: next, likes: Math.max(0, prevLikes + (next ? 1 : -1)) });
    try {
      const r = await api.post<{ liked: boolean; likes: number }>(`/api/collections/${col.id}/like`);
      setLikeOverride({ id: col.id, liked: Boolean(r.liked), likes: r.likes ?? 0 });
      bumpRefresh();
      res.reload(true);
      showActionToast(r.liked ? '已收藏，可在个人主页「音乐」查看' : '已取消收藏');
    } catch (e) {
      setLikeOverride({ id: col.id, liked: !next, likes: prevLikes });
      showActionToast(e instanceof Error ? e.message : '操作失败');
    }
  };

  const toggleFollowOwner = async () => {
    if (userId == null) {
      router.push('/login');
      return;
    }
    const next = !isFollowing;
    setFollowed(next);
    try {
      const r = await api.post<{ followed: boolean }>(`/api/users/${col.owner.id}/follow`);
      setFollowed(Boolean(r.followed));
      ownerProfileRes.reload(true);
    } catch {
      setFollowed(!next);
    }
  };

  const copyText = async (url: string, msg: string, flagHero = false) => {
    if (web && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(url);
        if (flagHero) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        }
        showActionToast(msg);
        return;
      } catch {
        // 降级系统分享
      }
    }
    Share.share({ message: url }).catch(() => {});
  };

  const copyCollectionLink = () => {
    const url =
      web && typeof window !== 'undefined'
        ? `${window.location.origin}/collection/${col.id}`
        : `https://undercurrent.app/collection/${col.id}`;
    void copyText(url, '已复制合集链接', true);
  };

  const copyTrackLink = (t: TrackItem) => {
    const url =
      web && typeof window !== 'undefined'
        ? `${window.location.origin}/track/${t.id}`
        : `https://undercurrent.app/track/${t.id}`;
    void copyText(url, `已复制「${t.title}」链接`);
  };

  const removeTrack = async (trackId: number) => {
    try {
      await api.delete(`/api/collections/${col.id}/tracks/${trackId}`);
      bumpRefresh();
      res.reload(true);
      showActionToast('已从合集移出');
    } catch (e) {
      showActionToast(e instanceof Error ? e.message : '移出失败');
    }
  };

  const removeCollection = () => {
    confirmDanger(
      col.kind === 'album' ? '删除专辑 / EP' : '删除歌单',
      `确定删除「${col.title}」吗？里面的曲目本身不会被删除。`,
      async () => {
        await api.delete(`/api/collections/${col.id}`);
        bumpRefresh();
        showActionToast('已删除合集');
        goBack();
      },
    );
  };

  const handlePlayAll = () => {
    if (tracks.length === 0) return;
    if (isPlayingThis && current) {
      playTrack(current, tracks);
    } else {
      playTrack(tracks[0], tracks);
    }
  };

  const handleShuffle = () => {
    if (tracks.length === 0) return;
    const pool = [...tracks];
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    playTrack(pool[0], pool);
    showActionToast('已开启随机序列播放');
  };

  const createdLabel = col.createdAt ? formatDate(col.createdAt) : '';
  const relLabel = col.createdAt ? relativeTime(col.createdAt) : '';

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: wide ? (width < 1700 ? 54 : 24) : insets.top + 12,
            paddingBottom: insets.bottom + (current ? 108 : 52),
          },
        ]}>
        {/* 顶部轻量导航栏 */}
        <View style={styles.topNav}>
          <Pressable onPress={goBack} hitSlop={8} style={styles.backRow} accessibilityLabel="返回">
            <ArrowLeft size={17} strokeWidth={2.1} color={colors.strong} />
            <Text style={styles.backText}>返回</Text>
          </Pressable>
          <View style={styles.topNavRight}>
            {col.visibility === 'private' ? (
              <View style={styles.visPill}>
                <Lock size={11} strokeWidth={2} color={colors.mutedForeground} />
                <Text style={styles.visText}>仅自己可见</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* ============ 1. 原创 Editorial Split Hero：左排版留白信息 + 右叠层唱片封面 ============ */}
        <View style={[styles.hero, twoCol && styles.heroWide]}>
          {ambientUri ? (
            <View testID="uc-col-ambient" pointerEvents="none" style={styles.ambientWrap}>
              <Image source={{ uri: ambientUri }} style={styles.ambientImg} resizeMode="cover" blurRadius={40} />
              <View style={styles.ambientScrim} />
            </View>
          ) : null}

          <View style={styles.heroLeft}>
            <View style={styles.eyebrowRow}>
              <View style={styles.kindTag}>
                {col.kind === 'album' ? (
                  <Disc3 size={12} strokeWidth={2} color={colors.strong} />
                ) : (
                  <ListMusic size={12} strokeWidth={2} color={colors.strong} />
                )}
                <Text style={styles.kindTagText}>
                  {col.kind === 'album' ? '专辑 / EP' : '社区歌单'}
                </Text>
              </View>
              {createdLabel ? (
                <Text style={styles.dateMeta}>
                  {col.kind === 'album' ? `发行于 ${createdLabel}` : `创建于 ${relLabel || createdLabel}`}
                </Text>
              ) : null}
            </View>

            <Text style={[styles.title, !twoCol && styles.titleCompact]}>{col.title}</Text>

            {col.description ? (
              <Text style={styles.desc} numberOfLines={4}>
                {col.description}
              </Text>
            ) : null}

            <View style={styles.byline}>
              <Pressable
                onPress={() => router.push(`/u/${col.owner.handle}`)}
                style={styles.ownerLink}>
                <Avatar name={col.owner.name} hue={col.owner.hue} avatar={col.owner.avatar} size={24} />
                <Text style={styles.ownerName}>{col.owner.name}</Text>
                {col.owner.verified ? <BadgeCheck size={14} strokeWidth={2} color="#3897f0" /> : null}
              </Pressable>
              <Text style={styles.bylineDot}>·</Text>
              <Text style={styles.bylineStat}>{tracks.length} 首</Text>
              <Text style={styles.bylineDot}>·</Text>
              <Text style={styles.bylineStat}>{formatTotalDuration(totalSec)}</Text>
              {totalPlays > 0 ? (
                <>
                  <Text style={styles.bylineDot}>·</Text>
                  <Text style={styles.bylineStat}>{formatCount(totalPlays)} 播放</Text>
                </>
              ) : null}
            </View>

            {/* 聚合流派与标签胶囊 */}
            {genreChips.length > 0 || tagChips.length > 0 ? (
              <View style={styles.tagRow}>
                {genreChips.map((g) => (
                  <Pressable
                    key={`g-${g}`}
                    onPress={() => router.push(`/tracks?genre=${encodeURIComponent(g)}` as any)}
                    style={styles.genreChip}>
                    <Text style={styles.genreChipText}>{g}</Text>
                  </Pressable>
                ))}
                {tagChips.map((tg) => (
                  <View key={`t-${tg}`} style={styles.tagChip}>
                    <Text style={styles.tagChipText}>#{tg}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {/* 主操作坞 */}
            <View style={styles.actionRow}>
              <Pressable
                testID="col-play-btn"
                disabled={tracks.length === 0}
                onPress={handlePlayAll}
                style={[styles.playPrimary, tracks.length === 0 && styles.disabledBtn]}>
                {isPlayingThis ? (
                  <Pause size={15} strokeWidth={2.2} color={colors.primaryForeground} fill={colors.primaryForeground} />
                ) : (
                  <Play size={15} strokeWidth={2.2} color={colors.primaryForeground} fill={colors.primaryForeground} style={{ marginLeft: 1 }} />
                )}
                <Text style={styles.playPrimaryText}>{isPlayingThis ? '暂停' : '全部播放'}</Text>
              </Pressable>

              {tracks.length > 1 ? (
                <Pressable
                  testID="col-shuffle-btn"
                  onPress={handleShuffle}
                  style={styles.ghostPill}
                  accessibilityLabel="随机播放">
                  <Shuffle size={14} strokeWidth={2} color={colors.strong} />
                  <Text style={styles.ghostPillText}>随机</Text>
                </Pressable>
              ) : null}

              <Pressable
                testID="col-like-btn"
                onPress={toggleSaveCollection}
                style={[styles.ghostPill, colLiked && styles.ghostPillOn]}>
                <Heart
                  size={15}
                  strokeWidth={2}
                  color={colLiked ? '#ff3b45' : colors.strong}
                  fill={colLiked ? '#ff3b45' : 'none'}
                />
                <Text style={styles.ghostPillText}>
                  {colLiked ? '已收藏' : '收藏'}
                  {colLikes > 0 ? ` ${formatCount(colLikes)}` : ''}
                </Text>
              </Pressable>

              <Pressable onPress={copyCollectionLink} style={styles.iconCircle} accessibilityLabel="复制链接">
                {copied ? (
                  <Check size={15} strokeWidth={2.3} color={colors.strong} />
                ) : (
                  <Link2 size={15} strokeWidth={2} color={colors.strong} />
                )}
              </Pressable>

              {isOwner ? (
                <>
                  <Pressable testID="col-add-tracks-btn" onPress={() => setPickOpen(true)} style={styles.ghostPill}>
                    <Plus size={15} strokeWidth={2.2} color={colors.strong} />
                    <Text style={styles.ghostPillText}>添加歌曲</Text>
                  </Pressable>
                  <Pressable testID="col-edit-btn" onPress={() => setEditOpen(true)} style={styles.iconCircle} accessibilityLabel="编辑合集">
                    <Pencil size={14} strokeWidth={2} color={colors.strong} />
                  </Pressable>
                  <Pressable testID="col-delete-btn" onPress={removeCollection} style={styles.iconCircle} accessibilityLabel="删除合集">
                    <Trash2 size={14} strokeWidth={2} color={colors.destructive} />
                  </Pressable>
                </>
              ) : null}
            </View>
          </View>

          <View style={styles.heroRight}>
            <CollectionCover item={col} size={twoCol ? 228 : 168} stacked />
          </View>
        </View>

        {/* ============ 2. 非对称双栏主体：左曲目清单 + 右档案与相关合集 ============ */}
        <View style={[styles.bodyGrid, twoCol && styles.bodyGridWide]}>
          <View style={styles.trackPane}>
            <View style={styles.listToolbar}>
              <View style={styles.listTitleRow}>
                <Text style={styles.sectionHeading}>曲目清单</Text>
                <Text style={styles.sectionCount}>
                  {filterText.trim() ? `${filteredTracks.length} / ${tracks.length}` : `${tracks.length} 首`}
                </Text>
              </View>
              {tracks.length >= 6 ? (
                <View style={styles.filterBox}>
                  <Search size={13} strokeWidth={2} color={colors.mutedForeground} />
                  <TextInput
                    value={filterText}
                    onChangeText={setFilterText}
                    placeholder="筛选曲目…"
                    placeholderTextColor={colors.mutedForeground}
                    style={styles.filterInput}
                  />
                  {filterText ? (
                    <Pressable onPress={() => setFilterText('')} hitSlop={6} accessibilityLabel="清空筛选">
                      <X size={13} strokeWidth={2} color={colors.mutedForeground} />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>

            <View style={styles.listHead}>
              <Text style={[styles.headText, styles.idxCol, { textAlign: 'center' }]}>#</Text>
              <View style={{ width: 42 }} />
              <Text style={[styles.headText, { flex: 1 }]}>曲目</Text>
              {showSpecCol ? <Text style={[styles.headText, styles.specCol]}>流派 / BPM</Text> : null}
              {showPlaysCol ? <Text style={[styles.headText, styles.playsCol]}>播放</Text> : null}
              <Text style={[styles.headText, styles.durCol]}>时长</Text>
              <View style={{ width: opsWidth }} />
            </View>

            {tracks.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.empty}>
                  {isOwner ? '这个合集还是空的，先添几首喜欢的作品吧。' : '作者还没有添加曲目。'}
                </Text>
                {isOwner ? (
                  <Pressable onPress={() => setPickOpen(true)} style={styles.playPrimary}>
                    <Plus size={15} strokeWidth={2.2} color={colors.primaryForeground} />
                    <Text style={styles.playPrimaryText}>添加歌曲</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : filteredTracks.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.empty}>没有匹配「{filterText.trim()}」的曲目</Text>
              </View>
            ) : (
              filteredTracks.map((t, idx) => {
                const isCur = current?.id === t.id;
                const isPlay = isCur && playing;
                const like = likeMap[t.id] ?? { liked: Boolean(t.liked), likes: t.likes ?? 0 };
                const uri = mediaUri(t.cover);
                const specLabel = [t.genre, t.bpm ? `${t.bpm}` : null].filter(Boolean).join(' · ');
                return (
                  <View
                    key={t.id}
                    testID="col-track-row"
                    style={[
                      styles.row,
                      isCur && styles.rowActive,
                      web ? ({ className: 'uc-col-row' } as any) : null,
                    ]}>
                    {isCur ? <View style={styles.activeBar} /> : null}
                    <Pressable
                      onPress={() => playTrack(t, filteredTracks)}
                      hitSlop={6}
                      style={styles.idxCol}
                      accessibilityLabel={isPlay ? '暂停' : `播放 ${t.title}`}>
                      {isCur ? (
                        <EqBars playing={isPlay} />
                      ) : (
                        <Text style={styles.idx}>{String(idx + 1).padStart(2, '0')}</Text>
                      )}
                    </Pressable>

                    <Pressable onPress={() => playTrack(t, filteredTracks)} style={styles.thumbWrap}>
                      {uri ? (
                        <Image source={{ uri }} style={styles.thumb} resizeMode="cover" />
                      ) : (
                        <View style={[styles.thumb, { backgroundColor: hueColor(t.artist.hue, 26, 20) }]} />
                      )}
                    </Pressable>

                    <View style={styles.trackMain}>
                      <Pressable onPress={() => router.push(`/track/${t.id}`)}>
                        <Text style={[styles.trackTitle, isCur && { color: colors.strong }]} numberOfLines={1}>
                          {t.title}
                        </Text>
                      </Pressable>
                      <Pressable onPress={() => router.push(`/u/${t.artist.handle}`)}>
                        <Text style={styles.trackSub} numberOfLines={1}>
                          {t.artist.name}
                          {!twoCol && t.plays ? ` · ${formatCount(t.plays)} 播放` : ''}
                        </Text>
                      </Pressable>
                    </View>

                    {showSpecCol ? (
                      <Text style={styles.specColText} numberOfLines={1}>
                        {specLabel || '—'}
                      </Text>
                    ) : null}

                    {showPlaysCol ? (
                      <Text style={styles.playsColText}>{t.plays ? formatCount(t.plays) : '—'}</Text>
                    ) : null}

                    <Text style={styles.durColText}>{formatDuration(t.duration)}</Text>

                    <View
                      style={[
                        styles.opsCol,
                        { width: opsWidth },
                        web ? ({ className: 'uc-col-ops', dataSet: { liked: like.liked ? 'true' : 'false' } } as any) : null,
                      ]}>
                      <Pressable
                        onPress={() => toggleLike(t)}
                        hitSlop={6}
                        style={[styles.opIcon, like.liked && styles.opIconPinned]}
                        accessibilityLabel={like.liked ? '取消点赞' : '点赞'}>
                        <Heart
                          size={14}
                          strokeWidth={2}
                          color={like.liked ? '#ff3b45' : colors.mutedForeground}
                          fill={like.liked ? '#ff3b45' : 'none'}
                        />
                      </Pressable>
                      <Pressable
                        onPress={() => (userId == null ? router.push('/login') : setAddTarget(t))}
                        hitSlop={6}
                        style={styles.opIcon}
                        accessibilityLabel="收进歌单">
                        <Plus size={15} strokeWidth={2} color={colors.mutedForeground} />
                      </Pressable>
                      <Pressable
                        onPress={() => copyTrackLink(t)}
                        hitSlop={6}
                        style={styles.opIcon}
                        accessibilityLabel="复制单曲链接">
                        <Link2 size={13} strokeWidth={2} color={colors.mutedForeground} />
                      </Pressable>
                      {isOwner ? (
                        <Pressable
                          onPress={() => removeTrack(t.id)}
                          hitSlop={6}
                          style={styles.opIcon}
                          accessibilityLabel="移出合集">
                          <X size={14} strokeWidth={2} color={colors.mutedForeground} />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              })
            )}
          </View>

          {/* 右侧档案与社交栏 */}
          <View style={[styles.rail, twoCol && styles.railWide]}>
            {/* 1. 创作者档案卡 */}
            <View style={styles.railCard}>
              <Pressable onPress={() => router.push(`/u/${col.owner.handle}`)} style={styles.creatorHead}>
                <Avatar name={col.owner.name} hue={col.owner.hue} avatar={col.owner.avatar} size={46} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text style={styles.creatorName} numberOfLines={1}>{col.owner.name}</Text>
                    {col.owner.verified ? <BadgeCheck size={14} color="#3897f0" strokeWidth={2} /> : null}
                  </View>
                  <Text style={styles.moreMeta} numberOfLines={1}>
                    {ownerProfile?.role || ownerProfile?.city
                      ? [ownerProfile.role, ownerProfile.city].filter(Boolean).join(' · ')
                      : `@${col.owner.handle}`}
                  </Text>
                </View>
              </Pressable>

              <View style={styles.creatorStats}>
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{formatCount(ownerProfile?.followers ?? 0)}</Text>
                  <Text style={styles.statLbl}>粉丝</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{formatCount(ownerProfile?.tracks ?? 0)}</Text>
                  <Text style={styles.statLbl}>作品</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{formatCount(ownerProfile?.posts ?? 0)}</Text>
                  <Text style={styles.statLbl}>动态</Text>
                </View>
              </View>

              <View style={styles.creatorBtns}>
                {!isOwner ? (
                  <Pressable
                    onPress={toggleFollowOwner}
                    style={[styles.followBtn, isFollowing && styles.followBtnOn]}>
                    <Text style={[styles.followBtnText, isFollowing && styles.followBtnTextOn]}>
                      {isFollowing ? '已关注' : '关注'}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => router.push(`/u/${col.owner.handle}`)} style={styles.visitBtn}>
                  <Text style={styles.visitText}>查看主页</Text>
                </Pressable>
              </View>
            </View>

            {/* 2. 数据与收藏者头像条 */}
            <View style={styles.railCard}>
              <View style={styles.railHead}>
                <Text style={styles.railTitle}>收藏与热度</Text>
                <Text style={styles.moreMeta}>{formatCount(colLikes)} 人收藏</Text>
              </View>
              <View style={styles.creatorStats}>
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{tracks.length}</Text>
                  <Text style={styles.statLbl}>曲目</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{formatCount(totalPlays)}</Text>
                  <Text style={styles.statLbl}>播放</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>{formatTotalDuration(totalSec)}</Text>
                  <Text style={styles.statLbl}>时长</Text>
                </View>
              </View>
              {likers.length === 0 ? (
                <Text style={styles.railEmpty}>还没有人收藏，成为第一个收藏它的人。</Text>
              ) : (
                <View style={styles.likersStrip}>
                  {likers.map((u, i) => (
                    <Pressable
                      key={u.id}
                      onPress={() => router.push(`/u/${u.handle}`)}
                      style={[styles.likerAvatar, i > 0 && { marginLeft: -8 }]}
                      accessibilityLabel={`查看 ${u.name} 主页`}>
                      <Avatar name={u.name} hue={u.hue} avatar={u.avatar} size={32} />
                    </Pressable>
                  ))}
                </View>
              )}
            </View>

            {/* 3. 来自作者的其他专辑 / EP */}
            {moreAlbums.length > 0 ? (
              <View style={styles.railCard}>
                <Text style={styles.railTitle}>作者的其他专辑 / EP</Text>
                <View style={styles.moreList}>
                  {moreAlbums.map((m) => (
                    <Pressable
                      key={m.id}
                      onPress={() => router.push(`/collection/${m.id}` as any)}
                      style={styles.moreRow}>
                      <CollectionCover item={m} size={46} stacked={false} />
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={styles.moreTitle} numberOfLines={1}>{m.title}</Text>
                        <Text style={styles.moreMeta} numberOfLines={1}>
                          EP · {m.trackCount} 首{m.likesCount ? ` · ${formatCount(m.likesCount)} 收藏` : ''}
                        </Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {/* 4. 来自作者的其他歌单 */}
            {morePlaylists.length > 0 ? (
              <View style={styles.railCard}>
                <Text style={styles.railTitle}>作者的其他歌单</Text>
                <View style={styles.moreList}>
                  {morePlaylists.map((m) => (
                    <Pressable
                      key={m.id}
                      onPress={() => router.push(`/collection/${m.id}` as any)}
                      style={styles.moreRow}>
                      <CollectionCover item={m} size={46} stacked={false} />
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={styles.moreTitle} numberOfLines={1}>{m.title}</Text>
                        <Text style={styles.moreMeta} numberOfLines={1}>
                          歌单 · {m.trackCount} 首{m.likesCount ? ` · ${formatCount(m.likesCount)} 收藏` : ''}
                        </Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        </View>
      </ScrollView>

      {isOwner ? (
        <>
          <CreateCollectionModal
            visible={editOpen}
            editing={col}
            onClose={() => setEditOpen(false)}
            onCreated={() => {
              bumpRefresh();
              res.reload(true);
              showActionToast('已更新合集信息');
            }}
          />
          <PickTracksModal
            visible={pickOpen}
            collectionId={col.id}
            existingIds={tracks.map((t) => t.id)}
            onClose={() => setPickOpen(false)}
            onChanged={() => res.reload(true)}
          />
        </>
      ) : null}

      <AddToCollectionModal
        trackId={addTarget?.id ?? null}
        trackTitle={addTarget?.title}
        onClose={() => setAddTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: {
    width: '100%',
    maxWidth: 1140,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    gap: 24,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  topNavRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  backText: { fontSize: 14, fontWeight: '600', color: colors.strong },
  visPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  visText: { fontSize: 11.5, fontWeight: '600', color: colors.mutedForeground },

  /* 原创 Editorial Split Hero */
  hero: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    padding: 22,
    gap: 22,
    flexDirection: 'column-reverse',
  },
  heroWide: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 30,
    gap: 36,
  },
  ambientWrap: {
    position: 'absolute',
    inset: 0,
    overflow: 'hidden',
  },
  ambientImg: {
    width: '100%',
    height: '100%',
    transform: [{ scale: 1.3 }],
    opacity: 0.24,
  },
  ambientScrim: {
    position: 'absolute',
    inset: 0,
    backgroundColor: web ? ('var(--uc-col-scrim, rgba(10,10,12,0.72))' as any) : 'rgba(10,10,12,0.72)',
  },
  heroLeft: { flex: 1, minWidth: 0, gap: 12, zIndex: 1 },
  heroRight: { alignItems: 'center', justifyContent: 'center', zIndex: 1 },

  eyebrowRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  kindTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.elevated,
  },
  kindTagText: { fontSize: 11.5, fontWeight: '700', letterSpacing: 0.3, color: colors.strong },
  dateMeta: { fontSize: 12.5, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },

  title: {
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '800',
    letterSpacing: -0.7,
    color: colors.strong,
  },
  titleCompact: { fontSize: 26, lineHeight: 32, letterSpacing: -0.4 },
  desc: { fontSize: 14.5, lineHeight: 22, color: colors.foreground, maxWidth: 620 },

  byline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7, marginTop: 2 },
  ownerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  ownerName: { fontSize: 13.5, fontWeight: '700', color: colors.strong },
  bylineDot: { fontSize: 13, color: colors.mutedForeground },
  bylineStat: { fontSize: 13, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },

  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 2 },
  genreChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  genreChipText: { fontSize: 12, fontWeight: '600', color: colors.strong },
  tagChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tagChipText: { fontSize: 12, fontWeight: '500', color: colors.mutedForeground },

  actionRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  playPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 40,
    paddingHorizontal: 22,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  disabledBtn: { opacity: 0.45 },
  playPrimaryText: { fontSize: 13.5, fontWeight: '700', color: colors.primaryForeground },
  ghostPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 15,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.background,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  ghostPillOn: { backgroundColor: colors.elevated, borderColor: colors.strong },
  ghostPillText: { fontSize: 13, fontWeight: '600', color: colors.strong },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },

  /* 主体非对称双栏 */
  bodyGrid: { gap: 24 },
  bodyGridWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 28 },
  trackPane: { flex: 1, minWidth: 0 },
  listToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 10,
  },
  listTitleRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  sectionHeading: { fontSize: 17, fontWeight: '700', color: colors.strong },
  sectionCount: { fontSize: 12.5, fontWeight: '500', color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  filterBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 32,
    width: 210,
    paddingHorizontal: 11,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.input,
  },
  filterInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 12.5,
    color: colors.strong,
    outlineStyle: 'none' as any,
  },

  listHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderStrong,
  },
  headText: { fontSize: 11.5, fontWeight: '600', letterSpacing: 0.3, color: colors.mutedForeground },
  emptyBox: { paddingVertical: 48, alignItems: 'center', gap: 14 },
  empty: { fontSize: 14, color: colors.mutedForeground, textAlign: 'center' },

  row: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowActive: { backgroundColor: colors.card },
  activeBar: {
    position: 'absolute',
    left: 0,
    top: 12,
    bottom: 12,
    width: 2,
    borderRadius: 1,
    backgroundColor: colors.strong,
  },
  idxCol: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center',
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  idx: { fontSize: 12.5, fontWeight: '600', color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  thumbWrap: {
    width: 42,
    height: 42,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elevated,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  thumb: { width: '100%', height: '100%' },
  trackMain: { flex: 1, minWidth: 140, gap: 2 },
  trackTitle: { fontSize: 14.5, lineHeight: 20, fontWeight: '600', color: colors.strong },
  trackSub: { fontSize: 12.5, lineHeight: 16, color: colors.mutedForeground },
  specCol: { width: 116, textAlign: 'right' },
  specColText: {
    width: 116,
    fontSize: 12.5,
    color: colors.mutedForeground,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  playsCol: { width: 52, textAlign: 'right' },
  playsColText: {
    width: 52,
    fontSize: 12.5,
    color: colors.mutedForeground,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  durCol: { width: 44, textAlign: 'right' },
  durColText: {
    width: 44,
    fontSize: 12.5,
    color: colors.mutedForeground,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  opsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
    flexShrink: 0,
  },
  opIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  opIconPinned: { opacity: 1 },

  /* 右侧档案栏 */
  rail: { gap: 14 },
  railWide: { width: 288, flexShrink: 0 },
  railCard: {
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    gap: 14,
  },
  railHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  railTitle: { fontSize: 13.5, fontWeight: '700', color: colors.strong },
  railEmpty: { fontSize: 12.5, lineHeight: 18, color: colors.mutedForeground },
  creatorHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  creatorName: { fontSize: 15, fontWeight: '700', color: colors.strong },
  creatorStats: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  statBox: { flex: 1, alignItems: 'center', gap: 2 },
  statDivider: { width: StyleSheet.hairlineWidth, height: 24, backgroundColor: colors.border },
  statNum: { fontSize: 14.5, fontWeight: '700', color: colors.strong, fontVariant: ['tabular-nums'] },
  statLbl: { fontSize: 11.5, color: colors.mutedForeground },
  creatorBtns: { flexDirection: 'row', gap: 8 },
  followBtn: {
    flex: 1,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  followBtnOn: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  followBtnText: { fontSize: 13, fontWeight: '700', color: colors.primaryForeground },
  followBtnTextOn: { color: colors.strong },
  visitBtn: {
    flex: 1,
    height: 34,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  visitText: { fontSize: 13, fontWeight: '600', color: colors.strong },
  likersStrip: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', paddingLeft: 2 },
  likerAvatar: {
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.card,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  moreList: { gap: 10 },
  moreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  moreTitle: { fontSize: 13.5, fontWeight: '600', color: colors.strong },
  moreMeta: { fontSize: 12, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
});
