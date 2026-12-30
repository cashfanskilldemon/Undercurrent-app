import { Check, Folder, FolderPlus, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { colors, radius } from '@/constants/theme';
import { api } from '@/lib/api';
import { bumpRefresh } from '@/lib/refresh';
import type { SaveFolderItem, SaveFoldersPayload } from '@/lib/types';

/** 轻量底部提示条（支持右侧可点操作，如「更改分类」） */
export function showActionToast(message: string, actionLabel?: string, onAction?: () => void) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const id = 'uc-inline-toast';
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    el.style.cssText =
      'position:fixed;left:50%;bottom:88px;transform:translateX(-50%);z-index:9999;' +
      'display:flex;align-items:center;gap:12px;' +
      'padding:10px 18px;border-radius:999px;font-size:13.5px;font-weight:600;' +
      'background:var(--uc-strong,#fff);color:var(--uc-bg,#0a0a0a);' +
      'box-shadow:0 8px 28px rgba(0,0,0,0.32);transition:opacity 180ms ease;';
    document.body.appendChild(el);
  }
  el.innerHTML = '';
  const span = document.createElement('span');
  span.textContent = message;
  el.appendChild(span);
  if (actionLabel && onAction) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = actionLabel;
    btn.style.cssText =
      'background:transparent;border:none;padding:0 2px;cursor:pointer;' +
      'font-size:13.5px;font-weight:700;color:var(--uc-bg,#0a0a0a);text-decoration:underline;';
    btn.onclick = () => {
      el!.style.opacity = '0';
      el!.style.pointerEvents = 'none';
      onAction();
    };
    el.appendChild(btn);
    el.style.pointerEvents = 'auto';
  } else {
    el.style.pointerEvents = 'none';
  }
  el.style.opacity = '1';
  window.clearTimeout((el as any).__t);
  (el as any).__t = window.setTimeout(() => {
    if (el) {
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
    }
  }, actionLabel ? 3200 : 1800);
}

/** 新建 / 重命名自定义收藏夹弹窗 */
export function FolderNameModal({
  visible,
  initialName = '',
  mode = 'create',
  folderId,
  onClose,
  onDone,
}: {
  visible: boolean;
  initialName?: string;
  mode?: 'create' | 'rename';
  folderId?: number | null;
  onClose: () => void;
  onDone: (folder: SaveFolderItem) => void;
}) {
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setName(mode === 'rename' ? initialName : '');
    setErr(null);
  }, [visible, mode, initialName]);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setErr('请输入分类名称');
      return;
    }
    if (trimmed === '收藏夹') {
      setErr('「收藏夹」为默认分类名称，请换一个');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const saved =
        mode === 'rename' && folderId
          ? await api.put<SaveFolderItem>(`/api/saves/folders/${folderId}`, { name: trimmed })
          : await api.post<SaveFolderItem>('/api/saves/folders', { name: trimmed });
      bumpRefresh();
      onDone(saved);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation?.()}>
          <View style={styles.head}>
            <Text style={styles.title}>{mode === 'rename' ? '重命名收藏分类' : '新建收藏分类'}</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <X size={18} strokeWidth={2} color={colors.mutedForeground} />
            </Pressable>
          </View>
          <View style={styles.body}>
            <TextInput
              autoFocus
              value={name}
              onChangeText={setName}
              placeholder="例如：混音灵感、MV参考、器材"
              placeholderTextColor={colors.mutedForeground}
              maxLength={20}
              onSubmitEditing={submit}
              style={styles.input}
            />
            <Text style={styles.hint}>最多 20 字。删除自定义分类后，内容会自动归回默认「收藏夹」。</Text>
            {err ? <Text style={styles.err}>{err}</Text> : null}
          </View>
          <View style={styles.foot}>
            <Pressable onPress={onClose} style={styles.ghostBtn}>
              <Text style={styles.ghostText}>取消</Text>
            </Pressable>
            <Pressable onPress={submit} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.6 }]}>
              {busy ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Text style={styles.primaryText}>{mode === 'rename' ? '保存' : '创建'}</Text>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** 将帖子存入或移动到指定收藏夹（0 = 默认「收藏夹」） */
export function SaveFolderPickerModal({
  postId,
  currentFolderId = 0,
  onClose,
  onMoved,
}: {
  postId: number | null;
  currentFolderId?: number;
  onClose: () => void;
  onMoved?: (folderId: number, folderName: string) => void;
}) {
  const [defaultCount, setDefaultCount] = useState(0);
  const [folders, setFolders] = useState<SaveFolderItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!postId) return;
    setLoading(true);
    setErr(null);
    api
      .get<SaveFoldersPayload>('/api/saves/folders')
      .then((res) => {
        setDefaultCount(res?.defaultCount ?? 0);
        setFolders(Array.isArray(res?.folders) ? res.folders : []);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : '加载分类失败'))
      .finally(() => setLoading(false));
  }, [postId]);

  const pick = async (folderId: number, folderName: string) => {
    if (!postId) return;
    setBusyId(folderId);
    setErr(null);
    try {
      await api.put(`/api/posts/${postId}/save-folder`, { folderId });
      bumpRefresh();
      onMoved?.(folderId, folderName);
      showActionToast(`已移至「${folderName}」`);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '移动失败');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <Modal visible={Boolean(postId) && !creating} transparent animationType="fade" onRequestClose={onClose}>
        <Pressable style={styles.backdrop} onPress={onClose}>
          <Pressable style={styles.card} onPress={(e) => e.stopPropagation?.()}>
            <View style={styles.head}>
              <Text style={styles.title}>选择收藏分类</Text>
              <Pressable onPress={onClose} hitSlop={8}>
                <X size={18} strokeWidth={2} color={colors.mutedForeground} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={styles.body}>
              <Pressable onPress={() => setCreating(true)} style={styles.newRow}>
                <View style={styles.newBox}>
                  <FolderPlus size={16} strokeWidth={2} color={colors.strong} />
                </View>
                <Text style={styles.newText}>新建分类</Text>
              </Pressable>

              {loading ? (
                <ActivityIndicator color={colors.mutedForeground} style={{ paddingVertical: 14 }} />
              ) : (
                <>
                  <Pressable
                    onPress={() => pick(0, '收藏夹')}
                    disabled={busyId != null}
                    style={[styles.row, currentFolderId === 0 && styles.rowActive]}>
                    <Folder size={17} strokeWidth={1.9} color={colors.strong} />
                    <Text style={styles.rowName} numberOfLines={1}>收藏夹</Text>
                    <Text style={styles.rowMeta}>默认 · {defaultCount}</Text>
                    {busyId === 0 ? (
                      <ActivityIndicator size="small" color={colors.strong} />
                    ) : currentFolderId === 0 ? (
                      <Check size={16} strokeWidth={2.4} color={colors.strong} />
                    ) : null}
                  </Pressable>

                  {folders.map((f) => {
                    const active = currentFolderId === f.id;
                    return (
                      <Pressable
                        key={f.id}
                        onPress={() => pick(f.id, f.name)}
                        disabled={busyId != null}
                        style={[styles.row, active && styles.rowActive]}>
                        <Folder size={17} strokeWidth={1.9} color={colors.foreground} />
                        <Text style={styles.rowName} numberOfLines={1}>{f.name}</Text>
                        <Text style={styles.rowMeta}>{f.count}</Text>
                        {busyId === f.id ? (
                          <ActivityIndicator size="small" color={colors.strong} />
                        ) : active ? (
                          <Check size={16} strokeWidth={2.4} color={colors.strong} />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </>
              )}
              {err ? <Text style={styles.err}>{err}</Text> : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <FolderNameModal
        visible={creating}
        onClose={() => setCreating(false)}
        onDone={async (created) => {
          setFolders((prev) => [...prev, created]);
          await pick(created.id, created.name);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 16,
    backgroundColor: colors.menuBg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { fontSize: 15.5, lineHeight: 20, fontWeight: '700', color: colors.strong },
  body: { padding: 14, gap: 6 },
  foot: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  input: {
    height: 42,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.input,
    color: colors.strong,
    paddingHorizontal: 12,
    fontSize: 14,
    outlineStyle: 'none' as any,
  },
  hint: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground, marginTop: 4 },
  err: { fontSize: 13, lineHeight: 18, color: colors.destructive, paddingHorizontal: 4, paddingTop: 4 },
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
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: 4,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  newBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newText: { fontSize: 14, fontWeight: '600', color: colors.strong },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  rowActive: {
    backgroundColor: colors.elevated,
    borderColor: colors.borderStrong,
  },
  rowName: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: '600', color: colors.strong },
  rowMeta: { fontSize: 12, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
});
