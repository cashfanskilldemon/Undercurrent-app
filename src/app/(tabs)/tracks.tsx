import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight, Heart, History, Pause, Play, Upload } from 'lucide-react-native';
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent, WheelEvent as ReactWheelEvent } from 'react';
import { Image, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyView, ErrorView, FootLoading } from '@/components/feedback';
import { mediaUri } from '@/components/post-grid';
import { TrackRow } from '@/components/track-row';
import { UploadTrackModal } from '@/components/upload-track-modal';
import { colors, hueColor, radius, space } from '@/constants/theme';
import { formatCount, formatDuration } from '@/lib/format';
import { useAudioPlayer } from '@/lib/player';
import type { Meta, TrackItem } from '@/lib/types';
import { useBreakpoint } from '@/lib/use-breakpoint';
import { usePaged, useResource } from '@/lib/use-paged';

const SORTS = [
  { key: 'latest', label: '最新' },
  { key: 'plays', label: '播放' },
  { key: 'likes', label: '点赞' },
] as const;

/**
 * 作品页（SoundCloud 社区音乐骨架 + 纯黑白体系）：
 * - 上半区：「精选 / 新声」1:1 真实封面方卡横滑
 * - 下半区：左侧社区作品流 + 右侧音乐专属栏（我的点赞 / 最近听过）
 * - 全部播放复用根级全局单例 AudioPlayer，切换标签不断歌
 */
export default function TracksScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ genre?: string }>();
  const { wide, width } = useBreakpoint();
  const showSidePanel = Platform.OS === 'web' && width >= 1040;

  const { current, playing, recentIds, likeMap, playTrack } = useAudioPlayer();
  const [genre, setGenre] = useState(params.genre || '全部');
  const [sort, setSort] = useState<string>('latest');
  const [uploadOpen, setUploadOpen] = useState(false);

  useEffect(() => {
    if (params.genre) setGenre(params.genre);
  }, [params.genre]);

  const meta = useResource<Meta>('/api/meta');
  const feed = usePaged<TrackItem>('/api/tracks', { genre, sort }, 20);
  const mounted = useRef(false);
  const seenTracksRef = useRef<Map<number, TrackItem>>(new Map());
  for (const t of feed.items) seenTracksRef.current.set(t.id, t);
  const allSeen = useMemo(() => [...seenTracksRef.current.values()], [feed.items]);

  useFocusEffect(
    useCallback(() => {
      if (!mounted.current) {
        mounted.current = true;
        return;
      }
      feed.refresh();
    }, [feed.refresh]),
  );

  const genres = useMemo(
    () => ['全部', ...(meta.data?.genres ?? []).filter((g) => g !== '全部')],
    [meta.data?.genres],
  );

  const shelf = useMemo(() => {
    const items = feed.items;
    return [...items].sort((a, b) => (b.plays ?? 0) - (a.plays ?? 0)).slice(0, 10);
  }, [feed.items]);

  const likedTracks = useMemo(
    () =>
      allSeen
        .filter((t) => (likeMap[t.id]?.liked ?? Boolean(t.liked)))
        .slice(0, 5),
    [allSeen, likeMap],
  );

  const recentTracks = useMemo(() => {
    const map = seenTracksRef.current;
    return recentIds.map((id) => map.get(id)).filter(Boolean).slice(0, 5) as TrackItem[];
  }, [allSeen, recentIds]);

  const bottomPad = insets.bottom + (current ? 96 : 36);

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={feed.refreshing}
            onRefresh={feed.refresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.elevated}
          />
        }
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: wide ? 22 : insets.top + 12, paddingBottom: bottomPad },
        ]}>
        {/* 顶栏 */}
        <View style={styles.header}>
          <Text style={styles.title}>音乐</Text>
          <View style={styles.headerRight}>
            <View style={styles.sortRow}>
              {SORTS.map((s) => {
                const active = s.key === sort;
                return (
                  <Pressable
                    key={s.key}
                    onPress={() => setSort(s.key)}
                    style={[styles.sortPill, active && styles.sortPillOn]}>
                    <Text style={[styles.sortText, active && styles.sortTextOn]}>{s.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              testID="uc-tracks-upload-btn"
              onPress={() => setUploadOpen(true)}
              style={styles.uploadBtn}>
              <Upload size={14} strokeWidth={2.2} color={colors.primaryForeground} />
              <Text style={styles.uploadText}>上传</Text>
            </Pressable>
          </View>
        </View>

        {/* 横向可滚流派条（不截断） */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.genreRow}>
          {genres.map((g) => {
            const active = g === genre;
            return (
              <Pressable
                key={g}
                onPress={() => setGenre(g)}
                style={[styles.genreChip, active && styles.genreChipOn]}>
                <Text style={[styles.genreText, active && styles.genreTextOn]}>{g}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* 主体两栏（宽屏：左侧封面横滑+作品流，右侧音乐专属栏） */}
        <View style={[styles.columns, showSidePanel && styles.columnsWide]}>
          <View style={styles.mainCol}>
            {/* 1. 封面方卡横滑（复用 MediaStrip 的 GPU translate3d 拖动/惯性/回弹方案） */}
            {genre === '全部' && shelf.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>精选新声</Text>
                <TrackDragShelf
                  items={shelf}
                  currentId={current?.id}
                  playing={playing}
                  onSelect={(item) => playTrack(item, feed.items)}
                />
              </View>
            ) : null}

            {/* 2. 社区作品流 */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                {genre === '全部' ? '社区作品' : genre}
              </Text>
              {feed.error && !feed.items.length ? (
                <ErrorView message={feed.error} onRetry={feed.refresh} />
              ) : feed.items.length === 0 && !feed.loading ? (
                <EmptyView text="这个流派还没有作品，来传第一首" />
              ) : (
                <View style={styles.trackList}>
                  {feed.items.map((item) => (
                    <TrackRow key={item.id} track={item} queue={feed.items} />
                  ))}
                  {feed.hasMore ? (
                    <Pressable onPress={feed.loadMore} style={styles.loadMoreBtn}>
                      <Text style={styles.loadMoreText}>
                        {feed.loadingMore ? '加载中…' : '加载更多'}
                      </Text>
                    </Pressable>
                  ) : (
                    <FootLoading loading={feed.loadingMore} hasMore={false} count={feed.items.length} />
                  )}
                </View>
              )}
            </View>
          </View>

          {/* 右侧音乐专属栏（替代通用推荐关注） */}
          {showSidePanel ? (
            <View style={styles.sideCol}>
              <SideList
                icon={<Heart size={14} color={colors.strong} strokeWidth={2} />}
                title="我的点赞"
                empty="点心收藏你想回听的 Demo"
                items={likedTracks}
                currentId={current?.id}
                playing={playing}
                onPlay={(t) => playTrack(t, likedTracks)}
                onOpenArtist={(h) => router.push(`/u/${h}`)}
              />
              <SideList
                icon={<History size={14} color={colors.strong} strokeWidth={2} />}
                title="最近听过"
                empty="播过的作品会记在这里"
                items={recentTracks}
                currentId={current?.id}
                playing={playing}
                onPlay={(t) => playTrack(t, recentTracks)}
                onOpenArtist={(h) => router.push(`/u/${h}`)}
              />
            </View>
          ) : null}
        </View>
      </ScrollView>

      <UploadTrackModal
        visible={uploadOpen}
        genres={genres}
        onClose={() => setUploadOpen(false)}
        onCreated={(created) => {
          setGenre('全部');
          setSort('latest');
          feed.refresh();
          playTrack(created, [created, ...feed.items]);
        }}
      />
    </View>
  );
}

const SHELF_CARD_W = 152;
const SHELF_GAP = 14;
const SHELF_SLIDE = 'transform 400ms cubic-bezier(0.22, 1, 0.36, 1)';
const SHELF_BOUNCE = 'transform 380ms cubic-bezier(0.22, 1.18, 0.36, 1)';

/** 精选新声横滑条带：对齐 post-media.tsx MediaStrip（跟手拖出容器仍响应、惯性滑行、橡皮筋回弹、滚轮与箭头） */
function TrackDragShelf({
  items,
  currentId,
  playing,
  onSelect,
}: {
  items: TrackItem[];
  currentId?: number;
  playing: boolean;
  onSelect: (t: TrackItem) => void;
}) {
  const [boxW, setBoxW] = useState(0);
  const [edges, setEdges] = useState({ prev: false, next: false });
  const trackRef = useRef<HTMLDivElement | null>(null);
  const offRef = useRef(0);
  const maxOffRef = useRef(0);
  const dragRef = useRef({
    down: false,
    startX: 0,
    startOff: 0,
    moved: false,
    lastX: 0,
    lastT: 0,
    vx: 0,
  });

  const totalW = items.length * SHELF_CARD_W + Math.max(0, items.length - 1) * SHELF_GAP;
  const maxOff = boxW > 0 ? Math.max(0, totalW - boxW) : 0;
  maxOffRef.current = maxOff;

  const syncEdges = useCallback((x: number, maxVal = maxOffRef.current) => {
    const prev = x > 2;
    const next = maxVal > 2 && x < maxVal - 2;
    setEdges((cur) => (cur.prev === prev && cur.next === next ? cur : { prev, next }));
  }, []);

  const applyTransform = useCallback((x: number, transition = 'none') => {
    offRef.current = x;
    const el = trackRef.current;
    if (!el) return;
    el.style.transition = transition;
    el.style.transform = `translate3d(${-x}px, 0, 0)`;
  }, []);

  useEffect(() => {
    const clamped = Math.min(Math.max(offRef.current, 0), maxOff);
    if (Math.abs(clamped - offRef.current) > 0.5) applyTransform(clamped);
    syncEdges(clamped, maxOff);
  }, [maxOff, applyTransform, syncEdges]);

  const animateTo = useCallback(
    (target: number, bounce = false) => {
      const clamped = Math.min(Math.max(target, 0), maxOffRef.current);
      applyTransform(clamped, bounce ? SHELF_BOUNCE : SHELF_SLIDE);
      syncEdges(clamped);
    },
    [applyTransform, syncEdges],
  );

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onWinMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d.down) return;
      const dx = e.clientX - d.startX;
      if (Math.abs(dx) > 4) d.moved = true;
      const now = performance.now();
      const dt = now - d.lastT;
      if (dt > 8) {
        const instVx = (e.clientX - d.lastX) / dt;
        d.vx = d.vx * 0.45 + instVx * 0.55;
        d.lastX = e.clientX;
        d.lastT = now;
      }
      const raw = d.startOff - dx;
      const lim = maxOffRef.current;
      const damped = raw < 0 ? raw * 0.28 : raw > lim ? lim + (raw - lim) * 0.28 : raw;
      applyTransform(damped, 'none');
    };
    const onWinUp = () => {
      const d = dragRef.current;
      if (!d.down) return;
      d.down = false;
      const el = trackRef.current;
      if (el) el.style.cursor = 'grab';
      const cur = offRef.current;
      const lim = maxOffRef.current;
      if (d.moved) {
        // 延后清零 moved，拦截紧随 pointerup 之后的误触 click；之后键盘 Enter 仍可正常播放
        window.setTimeout(() => {
          dragRef.current.moved = false;
        }, 80);
      }
      if (cur < 0 || cur > lim) {
        animateTo(cur, true);
        return;
      }
      if (d.moved && Math.abs(d.vx) > 0.12) {
        animateTo(cur - d.vx * 220, false);
        return;
      }
      syncEdges(cur);
    };
    window.addEventListener('pointermove', onWinMove, true);
    window.addEventListener('pointerup', onWinUp, true);
    window.addEventListener('pointercancel', onWinUp, true);
    return () => {
      window.removeEventListener('pointermove', onWinMove, true);
      window.removeEventListener('pointerup', onWinUp, true);
      window.removeEventListener('pointercancel', onWinUp, true);
    };
  }, [animateTo, applyTransform, syncEdges]);

  const renderCard = (item: TrackItem, idx: number) => {
    const isCur = currentId === item.id;
    const isPlay = isCur && playing;
    const uri = mediaUri(item.cover);
    return (
      <Pressable
        key={item.id}
        testID="uc-track-shelf-card"
        onPress={() => {
          if (!dragRef.current.moved) onSelect(item);
        }}
        style={styles.shelfCard}>
        <View style={styles.shelfCoverBox}>
          {uri ? (
            <Image source={{ uri }} style={styles.shelfCover} resizeMode="cover" />
          ) : (
            <View style={[styles.shelfCover, { backgroundColor: hueColor(item.artist.hue, 32, 24) }]} />
          )}
          <View
            testID="uc-track-cover-play"
            {...(Platform.OS === 'web'
              ? ({ dataSet: { active: isCur ? 'true' : 'false' } } as any)
              : null)}
            style={[styles.shelfPlay, isCur && styles.shelfPlayOn]}>
            <View style={styles.shelfPlayCircle}>
              {isPlay ? (
                <Pause size={14} color={colors.primaryForeground} fill={colors.primaryForeground} />
              ) : (
                <Play size={14} color={colors.primaryForeground} fill={colors.primaryForeground} style={{ marginLeft: 2 }} />
              )}
            </View>
          </View>
        </View>
        <Text style={styles.shelfTitle} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.shelfSub} numberOfLines={1}>
          {item.artist.name} · {formatCount(item.plays)}
        </Text>
      </Pressable>
    );
  };

  if (Platform.OS !== 'web') {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
        {items.map((item, idx) => renderCard(item, idx))}
      </ScrollView>
    );
  }

  const onPointerDown = (e: any) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = trackRef.current;
    if (el) {
      const mat = getComputedStyle(el).transform;
      if (mat && mat !== 'none') {
        const m = new DOMMatrixReadOnly(mat);
        offRef.current = -m.m41;
        applyTransform(offRef.current, 'none');
      }
      el.style.cursor = 'grabbing';
    }
    dragRef.current = {
      down: true,
      startX: e.clientX,
      startOff: offRef.current,
      moved: false,
      lastX: e.clientX,
      lastT: performance.now(),
      vx: 0,
    };
  };

  const onWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (maxOffRef.current <= 0) return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 1) return;
    e.preventDefault();
    const next = Math.min(Math.max(offRef.current + e.deltaX, 0), maxOffRef.current);
    applyTransform(next, 'none');
    syncEdges(next);
  };

  const stepBy = (dir: -1 | 1, e: ReactMouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    animateTo(offRef.current + dir * Math.max(300, Math.round(boxW * 0.6)), false);
  };

  return (
    <View style={{ position: 'relative' }} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
      {createElement(
        'div',
        {
          'data-testid': 'uc-track-shelf',
          onPointerDown,
          onWheel,
          onDragStart: (e: ReactDragEvent<HTMLDivElement>) => e.preventDefault(),
          style: {
            width: '100%',
            overflow: 'hidden',
            position: 'relative',
            touchAction: 'pan-y',
            userSelect: 'none',
            paddingBottom: 4,
          },
        },
        createElement(
          'div',
          {
            ref: trackRef,
            style: {
              display: 'flex',
              flexDirection: 'row',
              gap: `${SHELF_GAP}px`,
              cursor: 'grab',
              willChange: 'transform',
            },
          },
          items.map((item, idx) => renderCard(item, idx)),
        ),
        edges.prev
          ? createElement(
              'div',
              {
                'data-testid': 'uc-track-shelf-arrow',
                role: 'button',
                'aria-label': '向左滚动',
                onPointerDown: (e: ReactMouseEvent<HTMLDivElement>) => e.stopPropagation(),
                onClick: (e: ReactMouseEvent<HTMLDivElement>) => stepBy(-1, e),
                style: {
                  position: 'absolute',
                  left: 8,
                  top: 60,
                  width: 32,
                  height: 32,
                  borderRadius: 999,
                  background: 'rgba(0,0,0,0.68)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  zIndex: 4,
                },
              },
              <ChevronLeft size={18} color="#ffffff" strokeWidth={2.2} />,
            )
          : null,
        edges.next
          ? createElement(
              'div',
              {
                'data-testid': 'uc-track-shelf-arrow',
                role: 'button',
                'aria-label': '向右滚动',
                onPointerDown: (e: ReactMouseEvent<HTMLDivElement>) => e.stopPropagation(),
                onClick: (e: ReactMouseEvent<HTMLDivElement>) => stepBy(1, e),
                style: {
                  position: 'absolute',
                  right: 8,
                  top: 60,
                  width: 32,
                  height: 32,
                  borderRadius: 999,
                  background: 'rgba(0,0,0,0.68)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  zIndex: 4,
                },
              },
              <ChevronRight size={18} color="#ffffff" strokeWidth={2.2} />,
            )
          : null,
      )}
    </View>
  );
}

function SideList({
  icon,
  title,
  empty,
  items,
  currentId,
  playing,
  onPlay,
  onOpenArtist,
}: {
  icon: React.ReactNode;
  title: string;
  empty: string;
  items: TrackItem[];
  currentId?: number;
  playing: boolean;
  onPlay: (t: TrackItem) => void;
  onOpenArtist: (handle: string) => void;
}) {
  return (
    <View style={styles.sideCard}>
      <View style={styles.sideHead}>
        {icon}
        <Text style={styles.sideTitle}>{title}</Text>
      </View>
      {items.length === 0 ? (
        <Text style={styles.sideEmpty}>{empty}</Text>
      ) : (
        <View style={styles.sideItems}>
          {items.map((t) => {
            const uri = mediaUri(t.cover);
            const isCur = currentId === t.id;
            return (
              <Pressable key={t.id} onPress={() => onPlay(t)} style={styles.sideRow}>
                {uri ? (
                  <Image source={{ uri }} style={styles.sideCover} resizeMode="cover" />
                ) : (
                  <View style={[styles.sideCover, { backgroundColor: hueColor(t.artist.hue, 32, 24) }]} />
                )}
                <View style={styles.sideMeta}>
                  <Text style={styles.sideTrackTitle} numberOfLines={1}>{t.title}</Text>
                  <Text
                    onPress={(e) => {
                      e.stopPropagation();
                      onOpenArtist(t.artist.handle);
                    }}
                    style={styles.sideArtist}
                    numberOfLines={1}>
                    {t.artist.name} · {formatDuration(t.duration)}
                  </Text>
                </View>
                {isCur && playing ? (
                  <Pause size={13} color={colors.strong} fill={colors.strong} />
                ) : (
                  <Play size={13} color={colors.mutedForeground} />
                )}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scrollContent: { paddingHorizontal: space.lg, gap: 16 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: { fontSize: 22, fontWeight: '800', color: colors.strong },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sortRow: { flexDirection: 'row', gap: 6 },
  sortPill: {
    height: 30,
    paddingHorizontal: 11,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  sortPillOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  sortText: { fontSize: 12.5, fontWeight: '500', color: colors.mutedForeground },
  sortTextOn: { color: colors.primaryForeground, fontWeight: '700' },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  uploadText: { fontSize: 13, fontWeight: '700', color: colors.primaryForeground },

  genreRow: { gap: 8, paddingVertical: 2 },
  genreChip: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  genreChipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  genreText: { fontSize: 13, fontWeight: '500', color: colors.foreground },
  genreTextOn: { color: colors.primaryForeground, fontWeight: '700' },

  columns: { gap: 24 },
  columnsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  mainCol: { flex: 1, minWidth: 0, gap: 24 },
  sideCol: { width: 276, gap: 16 },

  section: { gap: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.strong },

  shelfRow: { gap: 14, paddingBottom: 4 },
  shelfCard: {
    width: 152,
    flexShrink: 0,
    gap: 6,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  shelfCoverBox: {
    width: 152,
    height: 152,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  shelfCover: { width: '100%', height: '100%' },
  shelfPlay: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    opacity: 0.9,
  },
  shelfPlayOn: { opacity: 1 },
  shelfPlayCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shelfTitle: { fontSize: 13.5, fontWeight: '700', color: colors.strong },
  shelfSub: { fontSize: 12, color: colors.mutedForeground },

  trackList: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  loadMoreBtn: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  loadMoreText: { fontSize: 13, fontWeight: '600', color: colors.mutedForeground },

  sideCard: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    padding: 14,
    gap: 12,
  },
  sideHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sideTitle: { fontSize: 13.5, fontWeight: '700', color: colors.strong },
  sideEmpty: { fontSize: 12.5, color: colors.mutedForeground, paddingVertical: 8 },
  sideItems: { gap: 10 },
  sideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  sideCover: { width: 40, height: 40, borderRadius: 6, backgroundColor: colors.elevated },
  sideMeta: { flex: 1, minWidth: 0, gap: 2 },
  sideTrackTitle: { fontSize: 13, fontWeight: '600', color: colors.strong },
  sideArtist: { fontSize: 11.5, color: colors.mutedForeground },
});
