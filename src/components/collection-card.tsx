import { useRouter } from 'expo-router';
import { Check, Disc3, Heart, ImagePlus, ListMusic, Lock, Plus, RotateCcw, Search, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { mediaUri } from '@/components/post-grid';
import { showActionToast } from '@/components/save-folder-modal';
import { colors, hueColor, radius } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatCount, formatDuration } from '@/lib/format';
import { downscaleDataUrl, pickImageDataUrl } from '@/lib/image-upload';
import { bumpRefresh } from '@/lib/refresh';
import type { CollectionItem, Paged, TrackItem } from '@/lib/types';

/** 专辑/歌单封面：优先用指定 cover，否则自动拼 2×2 四格封面；带叠层背板一眼区分于单曲 */
export function CollectionCover({
  item,
  size = 168,
  stacked = true,
}: {
  item: Pick<CollectionItem, 'cover' | 'covers' | 'owner' | 'kind'>;
  size?: number;
  stacked?: boolean;
}) {
  const single = mediaUri(item.cover);
  const grid = (item.covers ?? []).map((c) => mediaUri(c)).filter(Boolean).slice(0, 4) as string[];
  const inner = (
    <View
      style={[
        styles.coverBox,
        {
          width: size,
          height: size,
          backgroundColor: hueColor(item.owner?.hue ?? 0, 22, 16),
        },
      ]}>
      {single ? (
        <Image source={{ uri: single }} style={styles.fill} resizeMode="cover" />
      ) : grid.length >= 4 ? (
        <View style={styles.collage}>
          <View style={styles.collageRow}>
            <Image source={{ uri: grid[0] }} style={styles.collageCell} resizeMode="cover" />
            <View style={styles.vLine} />
            <Image source={{ uri: grid[1] }} style={styles.collageCell} resizeMode="cover" />
          </View>
          <View style={styles.hLine} />
          <View style={styles.collageRow}>
            <Image source={{ uri: grid[2] }} style={styles.collageCell} resizeMode="cover" />
            <View style={styles.vLine} />
            <Image source={{ uri: grid[3] }} style={styles.collageCell} resizeMode="cover" />
          </View>
        </View>
      ) : grid.length > 0 ? (
        <Image source={{ uri: grid[0] }} style={styles.fill} resizeMode="cover" />
      ) : (
        <View style={styles.emptyCover}>
          {item.kind === 'album' ? (
            <Disc3 size={Math.round(size * 0.28)} strokeWidth={1.6} color={colors.mutedForeground} />
          ) : (
            <ListMusic size={Math.round(size * 0.28)} strokeWidth={1.6} color={colors.mutedForeground} />
          )}
        </View>
      )}
    </View>
  );

  if (!stacked) return inner;
  return (
    <View style={{ width: size, height: size + 8, justifyContent: 'flex-end' }}>
      <View
        style={[
          styles.stackLayer,
          {
            width: size - 16,
            left: 8,
            top: 2,
          },
        ]}
      />
      {inner}
    </View>
  );
}

export function CollectionCard({
  item,
  width = 172,
  onPress,
}: {
  item: CollectionItem;
  width?: number;
  onPress?: () => void;
}) {
  const router = useRouter();
  const handlePress = onPress ?? (() => router.push(`/collection/${item.id}` as any));
  return (
    <Pressable testID="uc-collection-card" onPress={handlePress} style={[styles.card, { width }]}>
      <CollectionCover item={item} size={width} stacked />
      <Text style={styles.cardTitle} numberOfLines={1}>
        {item.title}
      </Text>
      <View style={styles.cardMetaRow}>
        <Text style={styles.cardMeta} numberOfLines={1}>
          {item.kind === 'album' ? 'EP' : '歌单'} · {item.owner.name} · {item.trackCount} 首
        </Text>
        {(item.likesCount ?? 0) > 0 ? (
          <View style={styles.cardLike}>
            <Heart size={10} strokeWidth={2} color={colors.mutedForeground} />
            <Text style={styles.cardMeta}>{formatCount(item.likesCount ?? 0)}</Text>
          </View>
        ) : null}
        {item.visibility === 'private' ? (
          <Lock size={11} strokeWidth={2} color={colors.mutedForeground} />
        ) : null}
      </View>
    </Pressable>
  );
}

/** 新建 / 编辑专辑·EP 或歌单弹窗（传入 editing 即切换编辑模式） */
export function CreateCollectionModal({
  visible,
  defaultKind = 'playlist',
  editing = null,
  onClose,
  onCreated,
}: {
  visible: boolean;
  defaultKind?: 'album' | 'playlist';
  editing?: CollectionItem | null;
  onClose: () => void;
  onCreated: (item: CollectionItem) => void;
}) {
  const [kind, setKind] = useState<'album' | 'playlist'>(defaultKind);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [coverPath, setCoverPath] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setKind(editing?.kind ?? defaultKind);
    setTitle(editing?.title ?? '');
    setDescription(editing?.description ?? '');
    setCoverPath(editing?.cover ?? null);
    setCoverPreview(editing?.cover ? mediaUri(editing.cover) : null);
    setVisibility(editing?.visibility ?? 'public');
    setUploadingCover(false);
    setErr(null);
  }, [visible, defaultKind, editing]);

  const pickCover = async () => {
    const picked = await pickImageDataUrl();
    if (!picked.ok || !picked.dataUrl) {
      if (picked.error) setErr(picked.error);
      return;
    }
    setUploadingCover(true);
    setErr(null);
    try {
      const compact = await downscaleDataUrl(picked.dataUrl, 1000, 0.88);
      const r = await api.post<{ path: string }>('/api/tracks/upload-cover', { data: compact });
      setCoverPath(r.path);
      setCoverPreview(compact);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '封面上传失败');
    } finally {
      setUploadingCover(false);
    }
  };

  const resetCover = () => {
    setCoverPath('');
    setCoverPreview(null);
  };

  const submit = async () => {
    if (!title.trim()) {
      setErr('请输入标题');
      return;
    }
    if (uploadingCover) {
      setErr('封面正在上传，请稍候');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const payload: Record<string, unknown> = {
        kind,
        title: title.trim(),
        description: description.trim() || (editing ? '' : undefined),
        visibility,
      };
      if (coverPath !== null && coverPath !== (editing?.cover ?? null)) {
        payload.cover = coverPath;
      }
      const saved = editing
        ? await api.put<CollectionItem>(`/api/collections/${editing.id}`, payload)
        : await api.post<CollectionItem>('/api/collections', payload);
      bumpRefresh();
      onCreated(saved);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : editing ? '保存失败' : '创建失败');
    } finally {
      setBusy(false);
    }
  };

  const previewItem = {
    kind,
    cover: coverPath || null,
    covers: editing?.covers ?? [],
    owner: editing?.owner ?? { id: 0, name: '', handle: '', hue: 0 },
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation?.()}>
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle}>{editing ? '编辑合集' : '新建合集'}</Text>
            <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="关闭">
              <X size={18} strokeWidth={2} color={colors.mutedForeground} />
            </Pressable>
          </View>
          <View style={styles.modalBody}>
            <View style={styles.coverEditorRow}>
              <Pressable
                onPress={pickCover}
                disabled={uploadingCover}
                style={styles.coverPreviewBtn}
                accessibilityLabel="上传自定义封面">
                {coverPreview ? (
                  <Image source={{ uri: coverPreview }} style={styles.fill} resizeMode="cover" />
                ) : (
                  <CollectionCover item={previewItem} size={78} stacked={false} />
                )}
                {uploadingCover ? (
                  <View style={styles.coverBusyOverlay}>
                    <ActivityIndicator size="small" color="#fff" />
                  </View>
                ) : null}
              </Pressable>
              <View style={styles.coverEditorMeta}>
                <Text style={styles.coverEditorTitle}>合集封面</Text>
                <Text style={styles.coverEditorHint}>不上传则自动用前 4 首作品拼贴</Text>
                <View style={styles.coverEditorBtns}>
                  <Pressable onPress={pickCover} disabled={uploadingCover} style={styles.miniActionBtn}>
                    <ImagePlus size={13} strokeWidth={2} color={colors.strong} />
                    <Text style={styles.miniActionText}>{coverPreview ? '更换封面' : '上传封面'}</Text>
                  </Pressable>
                  {coverPreview ? (
                    <Pressable onPress={resetCover} style={styles.miniActionBtn}>
                      <RotateCcw size={12} strokeWidth={2} color={colors.mutedForeground} />
                      <Text style={styles.miniActionMuted}>恢复拼贴</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            </View>
            <View style={styles.chipRow}>
              <Pressable
                onPress={() => setKind('playlist')}
                style={[styles.chip, kind === 'playlist' && styles.chipOn]}>
                <Text style={[styles.chipText, kind === 'playlist' && styles.chipTextOn]}>歌单</Text>
              </Pressable>
              <Pressable
                onPress={() => setKind('album')}
                style={[styles.chip, kind === 'album' && styles.chipOn]}>
                <Text style={[styles.chipText, kind === 'album' && styles.chipTextOn]}>专辑 / EP</Text>
              </Pressable>
            </View>
            <TextInput
              testID="uc-col-title-input"
              value={title}
              onChangeText={setTitle}
              placeholder={kind === 'album' ? '专辑 / EP 名称' : '歌单名称'}
              placeholderTextColor={colors.mutedForeground}
              maxLength={80}
              onSubmitEditing={submit}
              style={styles.input}
            />
            <TextInput
              testID="uc-col-desc-input"
              value={description}
              onChangeText={setDescription}
              placeholder="一句简介（可选）"
              placeholderTextColor={colors.mutedForeground}
              multiline
              maxLength={300}
              style={[styles.input, { minHeight: 74, textAlignVertical: 'top', paddingTop: 10 }]}
            />
            <View style={styles.chipRow}>
              <Pressable
                onPress={() => setVisibility('public')}
                style={[styles.chip, visibility === 'public' && styles.chipOn]}>
                <Text style={[styles.chipText, visibility === 'public' && styles.chipTextOn]}>公开</Text>
              </Pressable>
              <Pressable
                onPress={() => setVisibility('private')}
                style={[styles.chip, visibility === 'private' && styles.chipOn]}>
                <Text style={[styles.chipText, visibility === 'private' && styles.chipTextOn]}>私密</Text>
              </Pressable>
            </View>
            {err ? <Text style={styles.err}>{err}</Text> : null}
          </View>
          <View style={styles.modalFoot}>
            <Pressable onPress={onClose} style={styles.ghostBtn}>
              <Text style={styles.ghostText}>取消</Text>
            </Pressable>
            <Pressable
              testID="uc-col-submit-btn"
              onPress={submit}
              disabled={busy || uploadingCover}
              style={[styles.primaryBtn, (busy || uploadingCover) && { opacity: 0.6 }]}>
              {busy ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Text style={styles.primaryText}>{editing ? '保存' : '创建'}</Text>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** 将某首作品收入我的歌单 / 专辑 */
export function AddToCollectionModal({
  trackId,
  trackTitle,
  onClose,
  onChanged,
}: {
  trackId: number | null;
  trackTitle?: string;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [inCol, setInCol] = useState<Record<number, boolean>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!trackId) return;
    setLoading(true);
    setErr(null);
    api
      .get<CollectionItem[]>(`/api/collections?mine=true&trackId=${trackId}&limit=50`)
      .then((res) => {
        const list = Array.isArray(res) ? res : [];
        setItems(list);
        const init: Record<number, boolean> = {};
        for (const c of list) init[c.id] = Boolean(c.hasTrack);
        setInCol(init);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : '加载歌单失败'))
      .finally(() => setLoading(false));
  }, [trackId]);

  const toggle = async (col: CollectionItem) => {
    if (!trackId || busyId != null) return;
    const has = Boolean(inCol[col.id]);
    setBusyId(col.id);
    setErr(null);
    try {
      if (has) {
        const r = await api.delete<{ trackCount?: number }>(`/api/collections/${col.id}/tracks/${trackId}`);
        setInCol((prev) => ({ ...prev, [col.id]: false }));
        setItems((prev) =>
          prev.map((c) =>
            c.id === col.id ? { ...c, trackCount: r?.trackCount ?? Math.max(0, (c.trackCount || 0) - 1) } : c,
          ),
        );
        showActionToast(`已从「${col.title}」移出`);
      } else {
        const r = await api.post<{ added?: boolean; trackCount?: number }>(
          `/api/collections/${col.id}/tracks`,
          { trackId },
        );
        setInCol((prev) => ({ ...prev, [col.id]: true }));
        setItems((prev) =>
          prev.map((c) =>
            c.id === col.id ? { ...c, trackCount: r?.trackCount ?? (c.trackCount || 0) + (r?.added === false ? 0 : 1) } : c,
          ),
        );
        showActionToast(r?.added === false ? `已在「${col.title}」中` : `已收入「${col.title}」`);
      }
      bumpRefresh();
      onChanged?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '操作失败');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <Modal visible={Boolean(trackId) && !createOpen} transparent animationType="fade" onRequestClose={onClose}>
        <Pressable style={styles.backdrop} onPress={onClose}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation?.()}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                收进歌单{trackTitle ? ` · ${trackTitle}` : ''}
              </Text>
              <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="关闭">
                <X size={18} strokeWidth={2} color={colors.mutedForeground} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={styles.modalBody}>
              <Pressable onPress={() => setCreateOpen(true)} style={styles.newRow}>
                <View style={styles.newIconBox}>
                  <Plus size={16} strokeWidth={2.2} color={colors.strong} />
                </View>
                <Text style={styles.newRowText}>新建歌单 / EP</Text>
              </Pressable>
              {loading ? (
                <ActivityIndicator color={colors.mutedForeground} style={{ paddingVertical: 16 }} />
              ) : items.length === 0 ? (
                <Text style={styles.emptyHint}>还没有自己的歌单，点上方新建一个</Text>
              ) : (
                items.map((c) => {
                  const selected = Boolean(inCol[c.id]);
                  return (
                    <Pressable key={c.id} onPress={() => toggle(c)} style={styles.pickRow}>
                      <CollectionCover item={c} size={42} stacked={false} />
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={styles.pickTitle} numberOfLines={1}>{c.title}</Text>
                        <Text style={styles.cardMeta}>
                          {c.kind === 'album' ? 'EP' : '歌单'} · {c.trackCount} 首
                        </Text>
                      </View>
                      {busyId === c.id ? (
                        <ActivityIndicator size="small" color={colors.strong} />
                      ) : selected ? (
                        <View style={styles.checkPill}>
                          <Check size={13} strokeWidth={2.5} color={colors.primaryForeground} />
                        </View>
                      ) : (
                        <View style={styles.plusPill}>
                          <Plus size={14} strokeWidth={2.2} color={colors.strong} />
                        </View>
                      )}
                    </Pressable>
                  );
                })
              )}
              {err ? <Text style={styles.err}>{err}</Text> : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <CreateCollectionModal
        visible={createOpen}
        defaultKind="playlist"
        onClose={() => setCreateOpen(false)}
        onCreated={async (created) => {
          setItems((prev) => [created, ...prev]);
          if (trackId) await toggle(created);
        }}
      />
    </>
  );
}

/** 在合集详情页内直接搜索并添加/移出站内作品 */
export function PickTracksModal({
  visible,
  collectionId,
  existingIds,
  onClose,
  onChanged,
}: {
  visible: boolean;
  collectionId: number;
  existingIds: number[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [keyword, setKeyword] = useState('');
  const [allTracks, setAllTracks] = useState<TrackItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [inSet, setInSet] = useState<Record<number, boolean>>({});
  const [busyIds, setBusyIds] = useState<Record<number, boolean>>({});
  const [err, setErr] = useState<string | null>(null);
  const existingRef = useRef(existingIds);
  existingRef.current = existingIds;

  useEffect(() => {
    if (!visible) return;
    const init: Record<number, boolean> = {};
    for (const tid of existingRef.current) init[tid] = true;
    setInSet(init);
    setBusyIds({});
    setKeyword('');
    setErr(null);
    let alive = true;
    setLoading(true);
    api
      .get<Paged<TrackItem>>('/api/tracks?sort=latest&page=1&size=100')
      .then((res) => {
        if (alive) setAllTracks(res?.list ?? []);
      })
      .catch((e) => {
        if (alive) setErr(e instanceof Error ? e.message : '加载曲目失败');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [visible, collectionId]);

  const tracks = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    if (!q) return allTracks;
    return allTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.name.toLowerCase().includes(q) ||
        (t.genre ?? '').toLowerCase().includes(q) ||
        (t.tags ?? []).some((tg) => tg.toLowerCase().includes(q)),
    );
  }, [allTracks, keyword]);

  const selectedCount = useMemo(
    () => Object.values(inSet).filter(Boolean).length,
    [inSet],
  );

  const toggle = async (trackId: number) => {
    if (busyIds[trackId]) return;
    const has = Boolean(inSet[trackId]);
    setBusyIds((prev) => ({ ...prev, [trackId]: true }));
    setErr(null);
    try {
      if (has) {
        await api.delete(`/api/collections/${collectionId}/tracks/${trackId}`);
      } else {
        await api.post(`/api/collections/${collectionId}/tracks`, { trackId });
      }
      setInSet((prev) => ({ ...prev, [trackId]: !has }));
      bumpRefresh();
      onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '操作失败');
    } finally {
      setBusyIds((prev) => {
        const next = { ...prev };
        delete next[trackId];
        return next;
      });
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation?.()}>
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle}>添加作品到合集 · 已选 {selectedCount} 首</Text>
            <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="关闭">
              <X size={18} strokeWidth={2} color={colors.mutedForeground} />
            </Pressable>
          </View>
          <View style={styles.searchWrap}>
            <Search size={15} strokeWidth={2} color={colors.mutedForeground} />
            <TextInput
              value={keyword}
              onChangeText={setKeyword}
              placeholder="搜索歌名、艺人或流派…"
              placeholderTextColor={colors.mutedForeground}
              style={styles.searchInput}
            />
          </View>
          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={[styles.modalBody, { paddingTop: 6 }]}>
            {loading ? (
              <ActivityIndicator color={colors.mutedForeground} style={{ paddingVertical: 18 }} />
            ) : tracks.length === 0 ? (
              <Text style={styles.emptyHint}>没有找到匹配的作品</Text>
            ) : (
              tracks.map((t) => {
                const uri = mediaUri(t.cover);
                const selected = Boolean(inSet[t.id]);
                return (
                  <Pressable key={t.id} onPress={() => toggle(t.id)} style={styles.pickRow}>
                    {uri ? (
                      <Image source={{ uri }} style={styles.trackThumb} resizeMode="cover" />
                    ) : (
                      <View style={[styles.trackThumb, { backgroundColor: hueColor(t.artist.hue, 24, 20) }]} />
                    )}
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text style={styles.pickTitle} numberOfLines={1}>{t.title}</Text>
                      <Text style={styles.cardMeta} numberOfLines={1}>
                        {t.artist.name} · {formatDuration(t.duration)}
                      </Text>
                    </View>
                    {busyIds[t.id] ? (
                      <ActivityIndicator size="small" color={colors.strong} />
                    ) : selected ? (
                      <View style={styles.checkPill}>
                        <Check size={13} strokeWidth={2.5} color={colors.primaryForeground} />
                      </View>
                    ) : (
                      <View style={styles.plusPill}>
                        <Plus size={14} strokeWidth={2.2} color={colors.strong} />
                      </View>
                    )}
                  </Pressable>
                );
              })
            )}
            {err ? <Text style={styles.err}>{err}</Text> : null}
          </ScrollView>
          <View style={styles.modalFoot}>
            <Pressable onPress={onClose} style={styles.primaryBtn}>
              <Text style={styles.primaryText}>完成</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: {
    flexShrink: 0,
    gap: 6,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  stackLayer: {
    position: 'absolute',
    height: 12,
    borderRadius: 8,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  coverBox: {
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  fill: { width: '100%', height: '100%' },
  collage: { flex: 1 },
  collageRow: { flex: 1, flexDirection: 'row' },
  collageCell: { flex: 1, height: '100%' },
  vLine: { width: 1, backgroundColor: colors.background },
  hLine: { height: 1, backgroundColor: colors.background },
  emptyCover: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 14, lineHeight: 19, fontWeight: '700', color: colors.strong },
  cardMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  cardLike: { flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: 'auto' },
  cardMeta: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: colors.mutedForeground, flexShrink: 1 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 18,
    marginTop: 14,
    marginBottom: 6,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.input,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: colors.strong,
    outlineStyle: 'none' as any,
  },
  trackThumb: {
    width: 42,
    height: 42,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.elevated,
  },
  checkPill: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusPill: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },

  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 16,
    backgroundColor: colors.menuBg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  modalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: { fontSize: 15.5, lineHeight: 20, fontWeight: '700', color: colors.strong, flexShrink: 1 },
  modalBody: { padding: 18, gap: 12 },
  modalFoot: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.foreground },
  chipTextOn: { color: colors.primaryForeground, fontWeight: '700' },
  input: {
    minHeight: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.input,
    color: colors.strong,
    paddingHorizontal: 12,
    fontSize: 14,
    outlineStyle: 'none' as any,
  },
  err: { fontSize: 13, color: colors.destructive },
  ghostBtn: {
    height: 34,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostText: { fontSize: 13, fontWeight: '600', color: colors.foreground },
  primaryBtn: {
    height: 34,
    paddingHorizontal: 18,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { fontSize: 13, fontWeight: '700', color: colors.primaryForeground },
  newRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  newIconBox: {
    width: 42,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newRowText: { fontSize: 14, fontWeight: '600', color: colors.strong },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  pickTitle: { fontSize: 14, fontWeight: '600', color: colors.strong },
  emptyHint: { fontSize: 13, color: colors.mutedForeground, textAlign: 'center', paddingVertical: 14 },
  coverEditorRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  coverPreviewBtn: {
    width: 78,
    height: 78,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.elevated,
    position: 'relative',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  coverBusyOverlay: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.52)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverEditorMeta: { flex: 1, minWidth: 0, gap: 5 },
  coverEditorTitle: { fontSize: 13.5, fontWeight: '700', color: colors.strong },
  coverEditorHint: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground },
  coverEditorBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  miniActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 28,
    paddingHorizontal: 11,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  miniActionText: { fontSize: 12, fontWeight: '600', color: colors.strong },
  miniActionMuted: { fontSize: 12, fontWeight: '600', color: colors.mutedForeground },
});
