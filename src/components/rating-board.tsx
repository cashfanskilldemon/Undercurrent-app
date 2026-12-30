import { useFocusEffect, useRouter } from 'expo-router';
import { Disc3, Mic2, Music2, Search, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { mediaUri } from '@/components/post-grid';
import {
  formatScore,
  type ExternalSearchMeta,
  type RatingBoardItem,
  type RatingBoardPage,
} from '@/components/score-picker';
import { colors, radius } from '@/constants/theme';
import { api } from '@/lib/api';

export type RatingBoardKind = 'artists' | 'tracks';

const SOURCE_LABEL: Record<string, string> = {
  local: '站内',
  netease: '网易云',
  spotify: 'Spotify',
};

/** 讨论区「评分」tab 主体：歌手榜 / 歌曲榜（站内 + 网易云 / Spotify 搜索自动入库） */
export function RatingBoard({
  board,
  onBoardChange,
}: {
  board: RatingBoardKind;
  onBoardChange: (next: RatingBoardKind) => void;
}) {
  const router = useRouter();
  const [sort, setSort] = useState<'desc' | 'asc'>('desc');
  const [inputQ, setInputQ] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<RatingBoardItem[]>([]);
  const [suggested, setSuggested] = useState<RatingBoardItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [externalMeta, setExternalMeta] = useState<ExternalSearchMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [err, setErr] = useState('');
  const mountedRef = useRef(false);
  const fetchSeqRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setQuery(inputQ.trim()), 350);
    return () => clearTimeout(t);
  }, [inputQ]);

  const fetchPage = useCallback(
    async (targetPage: number, append: boolean) => {
      const mySeq = ++fetchSeqRef.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setErr('');
      try {
        const res = await api.get<RatingBoardPage>(`/api/ratings/${board}`, {
          sort,
          page: targetPage,
          size: 30,
          ...(query ? { q: query } : {}),
        });
        if (mySeq !== fetchSeqRef.current) return;
        setItems((prev) => (append ? [...prev, ...(res.list ?? [])] : res.list ?? []));
        if (!append) setSuggested(res.suggested ?? []);
        setTotal(res.total ?? 0);
        setPage(targetPage);
        setHasMore(Boolean(res.hasMore));
        if (!append) setExternalMeta(res.external ?? null);
      } catch (e) {
        if (mySeq !== fetchSeqRef.current) return;
        setErr(e instanceof Error ? e.message : '加载评分榜失败');
      } finally {
        if (mySeq === fetchSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [board, sort, query],
  );

  useEffect(() => {
    fetchPage(1, false);
  }, [fetchPage]);

  useFocusEffect(
    useCallback(() => {
      if (!mountedRef.current) {
        mountedRef.current = true;
        return;
      }
      fetchPage(1, false);
    }, [fetchPage]),
  );

  const openItem = (it: RatingBoardItem) => {
    if (it.targetType === 'artist') router.push(`/artist/${it.id}` as any);
    else if (it.targetType === 'track') router.push(`/track/${it.id}` as any);
    else router.push(`/song/${it.id}` as any);
  };

  const extHint = (() => {
    if (board !== 'tracks' || !externalMeta) return '';
    const notes: string[] = [];
    if (externalMeta.ingestedCount > 0) {
      notes.push(`已自动收录 ${externalMeta.ingestedCount} 首站外歌曲`);
    }
    if (externalMeta.neteaseStatus === 'error') {
      notes.push('网易云搜索暂不可用');
    }
    if (externalMeta.spotifyStatus === 'unconfigured') {
      notes.push('Spotify 未配置凭据，当前检索站内 + 网易云');
    } else if (externalMeta.spotifyStatus === 'error') {
      notes.push('Spotify 搜索暂不可用');
    }
    return notes.join(' · ');
  })();

  // 浏览态只展示已有评分的条目（后端把已评分排在前面）；搜索态保留未评分项方便打分
  const displayItems = query ? items : items.filter((it) => (it.voteCount ?? 0) > 0);
  const showMore =
    hasMore && (Boolean(query) || (displayItems.length > 0 && displayItems.length === items.length));

  return (
    <View style={styles.wrap}>
      <View style={styles.controlsCard}>
        <View style={styles.toggleRow}>
          <Pressable
            testID="uc-rating-tab-artists"
            onPress={() => onBoardChange('artists')}
            style={[styles.modePill, board === 'artists' && styles.modePillOn]}>
            <Mic2
              size={14}
              color={board === 'artists' ? colors.primaryForeground : colors.strong}
              strokeWidth={2}
            />
            <Text style={[styles.modePillText, board === 'artists' && styles.modePillTextOn]}>
              歌手榜
            </Text>
          </Pressable>
          <Pressable
            testID="uc-rating-tab-tracks"
            onPress={() => onBoardChange('tracks')}
            style={[styles.modePill, board === 'tracks' && styles.modePillOn]}>
            <Music2
              size={14}
              color={board === 'tracks' ? colors.primaryForeground : colors.strong}
              strokeWidth={2}
            />
            <Text style={[styles.modePillText, board === 'tracks' && styles.modePillTextOn]}>
              歌曲榜
            </Text>
          </Pressable>
        </View>

        <View style={styles.sortRow}>
          <Pressable
            onPress={() => setSort('desc')}
            style={[styles.sortPill, sort === 'desc' && styles.sortPillOn]}>
            <Text style={[styles.sortPillText, sort === 'desc' && styles.sortPillTextOn]}>
              从高到低
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setSort('asc')}
            style={[styles.sortPill, sort === 'asc' && styles.sortPillOn]}>
            <Text style={[styles.sortPillText, sort === 'asc' && styles.sortPillTextOn]}>
              从低到高
            </Text>
          </Pressable>
        </View>

        <View style={styles.searchBox}>
          <Search size={15} color={colors.mutedForeground} strokeWidth={2} />
          <TextInput
            testID="uc-rating-search"
            value={inputQ}
            onChangeText={setInputQ}
            placeholder={board === 'artists' ? '搜歌手' : '搜歌名 / 歌手'}
            placeholderTextColor={colors.mutedForeground}
            style={styles.searchInput}
          />
          {inputQ ? (
            <Pressable onPress={() => setInputQ('')} hitSlop={6} accessibilityLabel="清除搜索">
              <X size={14} color={colors.mutedForeground} />
            </Pressable>
          ) : null}
        </View>

        {extHint ? <Text style={styles.extHint}>{extHint}</Text> : null}
      </View>

      {err ? (
        <View style={styles.stateCard}>
          <Text style={styles.errText}>{err}</Text>
          <Pressable onPress={() => fetchPage(1, false)} style={styles.ghostBtn}>
            <Text style={styles.ghostBtnText}>重试</Text>
          </Pressable>
        </View>
      ) : loading && items.length === 0 ? (
        <View style={styles.stateCard}>
          <ActivityIndicator color={colors.mutedForeground} />
        </View>
      ) : displayItems.length === 0 ? (
        query ? (
          <View style={styles.stateCard}>
            <Text style={styles.emptyText}>没有找到匹配的条目</Text>
          </View>
        ) : suggested.length > 0 ? (
          <View style={styles.listCard}>
            {suggested.map((it, idx) => {
              const isArtist = it.targetType === 'artist';
              const img = mediaUri(isArtist ? it.avatar : it.cover);
              const primary = isArtist ? it.name ?? '' : it.title ?? '';
              const sourceTag = !isArtist && it.source ? SOURCE_LABEL[it.source] : '';
              const subText = !isArtist
                ? [it.artistName, it.albumName].filter(Boolean).join(' · ')
                : '';
              return (
                <Pressable
                  key={`sug-${it.targetType}-${it.id}`}
                  testID="uc-rating-suggested"
                  onPress={() => openItem(it)}
                  style={({ pressed }) => [
                    styles.row,
                    idx === suggested.length - 1 && styles.rowLast,
                    pressed && styles.rowPressed,
                  ]}>
                  {!isArtist ? (
                    <Text style={[styles.rank, idx < 3 && styles.rankTop]}>{idx + 1}</Text>
                  ) : null}
                  {img ? (
                    <Image source={{ uri: img }} style={isArtist ? styles.avatar : styles.cover} />
                  ) : (
                    <View style={[isArtist ? styles.avatar : styles.cover, styles.imgFallback]}>
                      {isArtist ? (
                        <Mic2 size={18} color={colors.mutedForeground} />
                      ) : (
                        <Disc3 size={18} color={colors.mutedForeground} />
                      )}
                    </View>
                  )}
                  <View style={styles.rowMain}>
                    <View style={styles.rowTitleLine}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {primary}
                      </Text>
                      {sourceTag ? (
                        <View style={styles.sourceBadge}>
                          <Text style={styles.sourceBadgeText}>{sourceTag}</Text>
                        </View>
                      ) : null}
                    </View>
                    {subText ? (
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {subText}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[styles.score, styles.scoreMuted]}>--</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null
      ) : (
        <View style={styles.listCard}>
          {displayItems.map((it, idx) => {
            const rank = idx + 1;
            const img = mediaUri(board === 'artists' ? it.avatar : it.cover);
            const primary = board === 'artists' ? it.name ?? '' : it.title ?? '';
            const sourceTag = board === 'tracks' && it.source ? SOURCE_LABEL[it.source] : '';
            const metaParts: string[] = [];
            if (board === 'tracks') {
              const artistAlbum = [it.artistName, it.albumName].filter(Boolean).join(' · ');
              if (artistAlbum) metaParts.push(artistAlbum);
            }
            if (it.voteCount > 0) {
              metaParts.push(`${it.voteCount} 票`);
            } else {
              metaParts.push('暂无评分');
            }
            metaParts.push(`${it.commentCount} 条评论`);
            const neg = it.avgScore != null && it.avgScore < 0;

            return (
              <Pressable
                key={`${it.targetType}-${it.id}`}
                testID="uc-rating-row"
                onPress={() => openItem(it)}
                style={({ pressed }) => [
                  styles.row,
                  idx === displayItems.length - 1 && styles.rowLast,
                  pressed && styles.rowPressed,
                ]}>
                <Text style={[styles.rank, rank <= 3 && styles.rankTop]}>{rank}</Text>

                {img ? (
                  <Image
                    source={{ uri: img }}
                    style={board === 'artists' ? styles.avatar : styles.cover}
                  />
                ) : (
                  <View style={[board === 'artists' ? styles.avatar : styles.cover, styles.imgFallback]}>
                    {board === 'artists' ? (
                      <Mic2 size={18} color={colors.mutedForeground} />
                    ) : (
                      <Disc3 size={18} color={colors.mutedForeground} />
                    )}
                  </View>
                )}

                <View style={styles.rowMain}>
                  <View style={styles.rowTitleLine}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {primary}
                    </Text>
                    {sourceTag ? (
                      <View style={styles.sourceBadge}>
                        <Text style={styles.sourceBadgeText}>{sourceTag}</Text>
                      </View>
                    ) : null}
                    {it.myScore != null ? (
                      <Text style={[styles.myMini, it.myScore < 0 && styles.scoreNeg]}>
                        我 {it.myScore > 0 ? `+${it.myScore}` : it.myScore}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.rowSub} numberOfLines={2}>
                    {metaParts.join(' · ')}
                  </Text>
                </View>

                <Text
                  style={[
                    styles.score,
                    neg && styles.scoreNeg,
                    it.avgScore == null && styles.scoreMuted,
                  ]}>
                  {formatScore(it.avgScore)}
                </Text>
              </Pressable>
            );
          })}

          {showMore ? (
            <Pressable
              onPress={() => fetchPage(page + 1, true)}
              disabled={loadingMore}
              style={styles.moreBtn}>
              <Text style={styles.moreBtnText}>
                {loadingMore ? '加载中…' : query ? `加载更多（共 ${total} 条）` : '加载更多'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, paddingBottom: 24 },
  controlsCard: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  toggleRow: { flexDirection: 'row', gap: 8 },
  modePill: {
    flex: 1,
    height: 38,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  modePillOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  modePillText: { fontSize: 13.5, fontWeight: '600', color: colors.strong },
  modePillTextOn: { color: colors.primaryForeground },

  sortRow: { flexDirection: 'row', gap: 8 },
  sortPill: {
    flex: 1,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  sortPillOn: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderStrong },
  sortPillText: { fontSize: 12.5, fontWeight: '500', color: colors.mutedForeground },
  sortPillTextOn: { fontWeight: '700', color: colors.strong },

  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5,
    color: colors.foreground,
    paddingVertical: 0,
    outlineStyle: 'none' as any,
  },
  extHint: { fontSize: 12, lineHeight: 17, color: colors.strong, fontWeight: '500' },

  stateCard: {
    padding: 36,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  errText: { fontSize: 13, color: colors.destructive },
  emptyText: { fontSize: 13, color: colors.mutedForeground, textAlign: 'center' },
  ghostBtn: {
    height: 32,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostBtnText: { fontSize: 12.5, fontWeight: '600', color: colors.strong },

  listCard: {
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  rowLast: { borderBottomWidth: 0 },
  rowPressed: { backgroundColor: colors.elevated },
  rank: {
    width: 24,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '600',
    color: colors.mutedForeground,
    fontVariant: ['tabular-nums'],
  },
  rankTop: { fontWeight: '800', color: colors.strong },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.elevated },
  cover: { width: 44, height: 44, borderRadius: 8, backgroundColor: colors.elevated },
  imgFallback: { alignItems: 'center', justifyContent: 'center' },
  rowMain: { flex: 1, minWidth: 0, gap: 3 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowTitle: { fontSize: 14.5, fontWeight: '700', color: colors.strong, flexShrink: 1 },
  sourceBadge: {
    paddingHorizontal: 6,
    height: 18,
    borderRadius: 5,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceBadgeText: { fontSize: 10.5, fontWeight: '600', color: colors.mutedForeground },
  myMini: { fontSize: 11.5, fontWeight: '600', color: colors.strong, fontVariant: ['tabular-nums'] },
  rowSub: { fontSize: 12, lineHeight: 17, color: colors.mutedForeground },
  score: {
    minWidth: 40,
    textAlign: 'right',
    fontSize: 16,
    fontWeight: '800',
    color: colors.strong,
    fontVariant: ['tabular-nums'],
  },
  scoreNeg: { color: colors.destructive },
  scoreMuted: { color: colors.mutedForeground, fontWeight: '600' },

  moreBtn: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  moreBtnText: { fontSize: 13, fontWeight: '600', color: colors.mutedForeground },
});
