import { useRouter } from 'expo-router';
import { Disc3, Heart, ListMusic, Pause, Play, Plus, Upload } from 'lucide-react-native';
import { createElement, useMemo, useState } from 'react';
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

import { CollectionCard } from '@/components/collection-card';
import { mediaUri } from '@/components/post-grid';
import { colors, hueColor, radius, space } from '@/constants/theme';
import { formatCount, formatDuration } from '@/lib/format';
import { useAudioPlayer } from '@/lib/player';
import type { CollectionItem, TrackItem } from '@/lib/types';

type MusicSub = 'all' | 'own' | 'playlists' | 'saved' | 'liked';

const web = Platform.OS === 'web';

function MiniEq({ playing }: { playing: boolean }) {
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

function ProfileTrackRow({
  index,
  track,
  queue,
  wide,
  onAdd,
}: {
  index: number;
  track: TrackItem;
  queue: TrackItem[];
  wide: boolean;
  onAdd: (t: TrackItem) => void;
}) {
  const router = useRouter();
  const { current, playing, likeMap, playTrack, toggleLike } = useAudioPlayer();
  const isCur = current?.id === track.id;
  const isPlay = isCur && playing;
  const like = likeMap[track.id] ?? { liked: Boolean(track.liked), likes: track.likes ?? 0 };
  const uri = mediaUri(track.cover);

  return (
    <View
      testID="uc-tracks-row"
      style={[
        styles.row,
        isCur && styles.rowActive,
        web ? ({ className: 'uc-col-row' } as any) : null,
      ]}>
      {isCur ? <View style={styles.activeBar} /> : null}
      <Pressable
        onPress={() => playTrack(track, queue)}
        hitSlop={6}
        style={styles.idxCol}
        accessibilityLabel={isPlay ? '暂停' : `播放 ${track.title}`}>
        {isCur ? (
          <MiniEq playing={isPlay} />
        ) : (
          <Text style={styles.idx}>{String(index + 1).padStart(2, '0')}</Text>
        )}
      </Pressable>
      <Pressable onPress={() => playTrack(track, queue)} style={styles.thumbWrap}>
        {uri ? (
          <Image source={{ uri }} style={styles.fill} resizeMode="cover" />
        ) : (
          <View style={[styles.fill, { backgroundColor: hueColor(track.artist.hue, 26, 20) }]} />
        )}
      </Pressable>
      <View style={styles.trackMain}>
        <Pressable onPress={() => router.push(`/track/${track.id}`)}>
          <Text style={styles.trackTitle} numberOfLines={1}>{track.title}</Text>
        </Pressable>
        <Text style={styles.trackSub} numberOfLines={1}>
          {track.artist.name}
          {track.genre ? ` · ${track.genre}` : ''}
          {track.plays ? ` · ${formatCount(track.plays)} 播放` : ''}
        </Text>
      </View>
      {wide && track.bpm ? (
        <Text style={styles.bpmText}>{track.bpm} BPM</Text>
      ) : null}
      <Text style={styles.durText}>{formatDuration(track.duration)}</Text>
      <Pressable onPress={() => toggleLike(track)} hitSlop={6} style={styles.opBtn} accessibilityLabel={like.liked ? '取消点赞' : '点赞'}>
        <Heart
          size={14}
          strokeWidth={2}
          color={like.liked ? '#ff3b45' : colors.mutedForeground}
          fill={like.liked ? '#ff3b45' : 'none'}
        />
      </Pressable>
      <Pressable onPress={() => onAdd(track)} hitSlop={6} style={styles.opBtn} accessibilityLabel="收进歌单">
        <Plus size={15} strokeWidth={2} color={colors.mutedForeground} />
      </Pressable>
    </View>
  );
}

/**
 * 个人主页 / 他人主页共用的「音乐」Tab 内容区：
 * 1. 若用户自己有单曲或专辑/EP，优先展示自己的音乐
 * 2. 展示自建歌单（本人主页带创建入口）
 * 3. 展示收藏的专辑 / 歌单
 * 4. 本人主页额外展示喜欢的单曲
 */
export function ProfileMusicSection({
  isSelf,
  wide,
  tracks,
  albums,
  playlists,
  savedCollections,
  likedTracks = [],
  loading = false,
  onCreateCollection,
  onUploadTrack,
  onAddTrackToCollection,
}: {
  isSelf: boolean;
  wide: boolean;
  tracks: TrackItem[];
  albums: CollectionItem[];
  playlists: CollectionItem[];
  savedCollections: CollectionItem[];
  likedTracks?: TrackItem[];
  loading?: boolean;
  onCreateCollection?: (kind: 'playlist' | 'album') => void;
  onUploadTrack?: () => void;
  onAddTrackToCollection: (track: TrackItem) => void;
}) {
  const [sub, setSub] = useState<MusicSub>('all');
  const cardW = wide ? 172 : 152;
  const ownColIds = useMemo(
    () => new Set([...albums.map((a) => a.id), ...playlists.map((p) => p.id)]),
    [albums, playlists],
  );
  // 收藏与创建严格分开，避免点赞了自己创建的歌单/专辑时重复出现
  const externalSaved = useMemo(
    () => savedCollections.filter((c) => !ownColIds.has(c.id)),
    [savedCollections, ownColIds],
  );
  const savedAlbums = useMemo(() => externalSaved.filter((c) => c.kind === 'album'), [externalSaved]);
  const savedPlaylists = useMemo(() => externalSaved.filter((c) => c.kind === 'playlist'), [externalSaved]);

  const hasOwnMusic = tracks.length > 0 || albums.length > 0;
  const hasAny =
    hasOwnMusic ||
    playlists.length > 0 ||
    externalSaved.length > 0 ||
    (isSelf && likedTracks.length > 0);

  const subTabs = useMemo(() => {
    const list: { key: MusicSub; label: string; count?: number }[] = [{ key: 'all', label: '全部' }];
    if (hasOwnMusic || isSelf) {
      list.push({ key: 'own', label: isSelf ? '我的作品' : 'TA 的作品', count: tracks.length + albums.length });
    }
    if (playlists.length > 0 || isSelf) {
      list.push({ key: 'playlists', label: isSelf ? '自建歌单' : '创建歌单', count: playlists.length });
    }
    list.push({ key: 'saved', label: isSelf ? '收藏合集' : '收藏', count: externalSaved.length });
    if (isSelf) {
      list.push({ key: 'liked', label: '喜欢单曲', count: likedTracks.length });
    }
    return list;
  }, [hasOwnMusic, isSelf, tracks.length, albums.length, playlists.length, externalSaved.length, likedTracks.length]);

  const showOwn = sub === 'all' || sub === 'own';
  const showPlaylists = sub === 'all' || sub === 'playlists';
  const showSaved = sub === 'all' || sub === 'saved';
  const showLiked = isSelf && (sub === 'all' || sub === 'liked');

  return (
    <View style={styles.wrap}>
      {/* 单行子筛选胶囊栏 + 本人快速创建操作 */}
      <View style={styles.toolbar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          style={{ flex: 1, minWidth: 0 }}>
          {subTabs.map((it) => {
            const active = sub === it.key;
            return (
              <Pressable
                key={it.key}
                testID={`profile-music-sub-${it.key}`}
                onPress={() => setSub(it.key)}
                style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {it.label}
                  {it.count != null && it.count > 0 ? ` ${it.count}` : ''}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {isSelf && onCreateCollection ? (
          <Pressable
            testID="profile-music-create-btn"
            onPress={() => onCreateCollection('playlist')}
            style={styles.createPill}>
            <Plus size={14} strokeWidth={2.2} color={colors.primaryForeground} />
            <Text style={styles.createPillText}>新建歌单</Text>
          </Pressable>
        ) : null}
      </View>

      {loading && !hasAny ? (
        <View style={styles.emptyBox}>
          <ActivityIndicator color={colors.mutedForeground} />
        </View>
      ) : !hasAny && sub === 'all' ? (
        <View style={styles.emptyBox}>
          <Disc3 size={28} strokeWidth={1.6} color={colors.mutedForeground} />
          <Text style={styles.emptyTitle}>
            {isSelf ? '这里还没有音乐内容' : 'TA 还没有公开音乐或收藏的合集'}
          </Text>
          <Text style={styles.emptyHint}>
            {isSelf
              ? '上传自己的单曲或专辑，也可以创建歌单、去音乐页收藏喜欢的专辑与歌单。'
              : ''}
          </Text>
          {isSelf ? (
            <View style={styles.emptyActions}>
              {onUploadTrack ? (
                <Pressable onPress={onUploadTrack} style={styles.ctaPrimary}>
                  <Upload size={14} strokeWidth={2.2} color={colors.primaryForeground} />
                  <Text style={styles.ctaPrimaryText}>上传作品</Text>
                </Pressable>
              ) : null}
              {onCreateCollection ? (
                <Pressable onPress={() => onCreateCollection('playlist')} style={styles.ctaGhost}>
                  <Plus size={14} strokeWidth={2.2} color={colors.strong} />
                  <Text style={styles.ctaGhostText}>新建歌单 / EP</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.sections}>
          {/* 1. 自己的单曲与专辑/EP */}
          {showOwn && (hasOwnMusic || sub === 'own') ? (
            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Text style={styles.sectionTitle}>{isSelf ? '我的音乐' : 'TA 的音乐'}</Text>
                {isSelf ? (
                  <View style={styles.headLinks}>
                    {onUploadTrack ? (
                      <Pressable onPress={onUploadTrack} hitSlop={6}>
                        <Text style={styles.headLink}>+ 上传单曲</Text>
                      </Pressable>
                    ) : null}
                    {onCreateCollection ? (
                      <Pressable onPress={() => onCreateCollection('album')} hitSlop={6}>
                        <Text style={styles.headLink}>+ 新建专辑</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>

              {!hasOwnMusic ? (
                <Text style={styles.subEmpty}>
                  {isSelf ? '还没有上传作品或专辑，点上方按钮开始发布。' : '还没有发布单曲或专辑。'}
                </Text>
              ) : (
                <>
                  {albums.length > 0 ? (
                    <View style={styles.colGrid}>
                      {albums.map((al) => (
                        <CollectionCard key={al.id} item={al} width={cardW} />
                      ))}
                    </View>
                  ) : null}
                  {tracks.length > 0 ? (
                    <View style={styles.trackList}>
                      {tracks.map((t, i) => (
                        <ProfileTrackRow
                          key={t.id}
                          index={i}
                          track={t}
                          queue={tracks}
                          wide={wide}
                          onAdd={onAddTrackToCollection}
                        />
                      ))}
                    </View>
                  ) : null}
                </>
              )}
            </View>
          ) : null}

          {/* 2. 自建歌单 */}
          {showPlaylists && (playlists.length > 0 || sub === 'playlists') ? (
            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Text style={styles.sectionTitle}>{isSelf ? '自建歌单' : '创建的歌单'}</Text>
                {isSelf && onCreateCollection ? (
                  <Pressable onPress={() => onCreateCollection('playlist')} hitSlop={6}>
                    <Text style={styles.headLink}>+ 新建歌单</Text>
                  </Pressable>
                ) : null}
              </View>
              {playlists.length === 0 ? (
                <Pressable
                  onPress={() => onCreateCollection?.('playlist')}
                  style={styles.emptyCreateTile}
                  disabled={!onCreateCollection}>
                  <ListMusic size={20} strokeWidth={1.8} color={colors.mutedForeground} />
                  <Text style={styles.subEmpty}>
                    {isSelf ? '还没有自建歌单，点这里创建第一个' : '还没有公开歌单'}
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.colGrid}>
                  {playlists.map((pl) => (
                    <CollectionCard key={pl.id} item={pl} width={cardW} />
                  ))}
                </View>
              )}
            </View>
          ) : null}

          {/* 3. 收藏的专辑与歌单（与「创建」严格分开，并细分专辑 / 歌单） */}
          {showSaved && (externalSaved.length > 0 || sub === 'saved') ? (
            <View style={[styles.section, sub === 'all' && (hasOwnMusic || playlists.length > 0) && styles.groupDivider]}>
              {externalSaved.length === 0 ? (
                <>
                  <View style={styles.sectionHead}>
                    <Text style={styles.sectionTitle}>{isSelf ? '我收藏的专辑与歌单' : '收藏的专辑与歌单'}</Text>
                  </View>
                  <Text style={styles.subEmpty}>
                    {isSelf ? '去音乐页或专辑详情点红心，收藏的专辑与歌单会汇集在这里。' : '还没有收藏公开专辑或歌单。'}
                  </Text>
                </>
              ) : (
                <View style={{ gap: 22 }}>
                  {savedAlbums.length > 0 ? (
                    <View style={styles.section}>
                      <Text style={styles.sectionTitle}>收藏的专辑 / EP</Text>
                      <View style={styles.colGrid}>
                        {savedAlbums.map((sc) => (
                          <CollectionCard key={sc.id} item={sc} width={cardW} />
                        ))}
                      </View>
                    </View>
                  ) : null}
                  {savedPlaylists.length > 0 ? (
                    <View style={styles.section}>
                      <Text style={styles.sectionTitle}>收藏的歌单</Text>
                      <View style={styles.colGrid}>
                        {savedPlaylists.map((sc) => (
                          <CollectionCard key={sc.id} item={sc} width={cardW} />
                        ))}
                      </View>
                    </View>
                  ) : null}
                </View>
              )}
            </View>
          ) : null}

          {/* 4. 喜欢的单曲（仅本人主页） */}
          {showLiked && (likedTracks.length > 0 || sub === 'liked') ? (
            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Text style={styles.sectionTitle}>喜欢的单曲</Text>
              </View>
              {likedTracks.length === 0 ? (
                <Text style={styles.subEmpty}>还没有点亮红心的单曲。</Text>
              ) : (
                <View style={styles.trackList}>
                  {likedTracks.map((t, i) => (
                    <ProfileTrackRow
                      key={t.id}
                      index={i}
                      track={t}
                      queue={likedTracks}
                      wide={wide}
                      onAdd={onAddTrackToCollection}
                    />
                  ))}
                </View>
              )}
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    maxWidth: 1160,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    paddingTop: 18,
    paddingBottom: 24,
    gap: 20,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 8,
  },
  chip: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    ...(web ? ({ cursor: 'pointer', flexShrink: 0 } as any) : null),
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: { fontSize: 12.5, fontWeight: '600', color: colors.foreground },
  chipTextActive: { color: colors.primaryForeground, fontWeight: '700' },
  createPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 13,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    flexShrink: 0,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  createPillText: { fontSize: 12.5, fontWeight: '700', color: colors.primaryForeground },

  sections: { gap: 28 },
  groupDivider: {
    paddingTop: 22,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderStrong,
  },
  section: { gap: 14 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.strong },
  headLinks: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  headLink: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.mutedForeground,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  colGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  trackList: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  row: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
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
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  idx: { fontSize: 12, fontWeight: '600', color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  thumbWrap: {
    width: 40,
    height: 40,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elevated,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  fill: { width: '100%', height: '100%' },
  trackMain: { flex: 1, minWidth: 0, gap: 2 },
  trackTitle: { fontSize: 14, lineHeight: 19, fontWeight: '600', color: colors.strong },
  trackSub: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground },
  bpmText: { fontSize: 12, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  durText: {
    width: 42,
    textAlign: 'right',
    fontSize: 12,
    color: colors.mutedForeground,
    fontVariant: ['tabular-nums'],
  },
  opBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },

  emptyBox: { paddingVertical: 52, alignItems: 'center', gap: 10 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: colors.strong },
  emptyHint: { fontSize: 13, lineHeight: 19, color: colors.mutedForeground, textAlign: 'center', maxWidth: 360 },
  emptyActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  ctaPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 18,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  ctaPrimaryText: { fontSize: 13, fontWeight: '700', color: colors.primaryForeground },
  ctaGhost: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  ctaGhostText: { fontSize: 13, fontWeight: '600', color: colors.strong },
  subEmpty: { fontSize: 13, color: colors.mutedForeground, paddingVertical: 6 },
  emptyCreateTile: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 28,
    paddingHorizontal: 18,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
});
