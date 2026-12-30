import { useRouter } from 'expo-router';
import { BadgeCheck, Check, Search, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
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

import { Avatar } from '@/components/avatar';
import { mediaUri } from '@/components/post-grid';
import { colors, radius } from '@/constants/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { ConversationItem, PostBrief, PostItem, UserProfile } from '@/lib/types';

/** 私信内展示的被转发帖子卡片（点进去跳原帖 /post/[id]） */
export function ForwardedPostCard({ post }: { post: PostBrief }) {
  const router = useRouter();
  const thumb = mediaUri(post.image);
  return (
    <Pressable
      testID="uc-dm-post-card"
      onPress={() => router.push(`/post/${post.id}`)}
      style={({ pressed }) => [styles.postCard, pressed && { opacity: 0.85 }]}>
      <View style={styles.postCardHead}>
        <Avatar
          name={post.authorName}
          hue={post.authorHue ?? 0}
          avatar={post.authorAvatar}
          size={20}
        />
        <Text style={styles.postCardAuthor} numberOfLines={1}>
          {post.authorName}
        </Text>
        {post.channel ? (
          <Text style={styles.postCardChannel} numberOfLines={1}>
            · {post.channel}
          </Text>
        ) : null}
      </View>
      <View style={styles.postCardBodyRow}>
        <Text style={styles.postCardBody} numberOfLines={3}>
          {post.body || '查看原帖'}
        </Text>
        {thumb ? (
          <Image source={{ uri: thumb }} style={styles.postCardThumb} resizeMode="cover" />
        ) : null}
      </View>
    </Pressable>
  );
}

type TabKey = 'friends' | 'following';

/** 转发帖子给朋友（互关）或关注的人：走私信 post 消息并累加原帖 reposts_count */
export function ForwardPostModal({
  visible,
  post,
  onClose,
  onForwarded,
}: {
  visible: boolean;
  post: PostItem;
  onClose: () => void;
  onForwarded?: (count: number) => void;
}) {
  const router = useRouter();
  const { userId } = useSession();

  const [tab, setTab] = useState<TabKey>('friends');
  const [following, setFollowing] = useState<UserProfile[]>([]);
  const [followerIds, setFollowerIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusIsErr, setStatusIsErr] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (!userId) {
      onClose();
      router.push('/login');
      return;
    }
    setLoading(true);
    setLoadErr(null);
    setSelected([]);
    setNote('');
    setQ('');
    setStatusMsg(null);
    setStatusIsErr(false);
    Promise.all([
      api.get<UserProfile[]>(`/api/users/${userId}/following?limit=100`),
      api.get<UserProfile[]>(`/api/users/${userId}/followers?limit=100`),
    ])
      .then(([flw, flwr]) => {
        const fList = flw ?? [];
        const fIds = new Set((flwr ?? []).map((u) => u.id));
        setFollowing(fList);
        setFollowerIds(fIds);
        const hasMutual = fList.some((u) => fIds.has(u.id));
        setTab(hasMutual ? 'friends' : 'following');
      })
      .catch((e) => {
        setLoadErr(e instanceof Error ? e.message : '加载联系人失败');
      })
      .finally(() => setLoading(false));
  }, [visible, userId, onClose, router]);

  const friends = useMemo(
    () => following.filter((u) => followerIds.has(u.id)),
    [following, followerIds],
  );

  const visibleList = useMemo(() => {
    const base = tab === 'friends' ? friends : following;
    const kw = q.trim().toLowerCase();
    if (!kw) return base;
    return base.filter(
      (u) => u.name.toLowerCase().includes(kw) || u.handle.toLowerCase().includes(kw),
    );
  }, [tab, friends, following, q]);

  const togglePick = (id: number) => {
    setStatusMsg(null);
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSend = async () => {
    if (!selected.length || sending) return;
    setSending(true);
    setStatusMsg(null);
    setStatusIsErr(false);
    const trimmedNote = note.trim();
    const succeeded: number[] = [];
    const failures: string[] = [];

    for (const peerId of selected) {
      const peer = following.find((u) => u.id === peerId);
      const label = peer?.name ?? `#${peerId}`;
      try {
        const conv = await api.post<ConversationItem>('/api/messages/conversations', { peerId });
        await api.post(`/api/messages/conversations/${conv.id}/messages`, {
          msgType: 'post',
          postId: post.id,
          content: trimmedNote,
        });
        succeeded.push(peerId);
      } catch (e) {
        const reason = e instanceof Error ? e.message : '发送失败';
        failures.push(`${label}：${reason}`);
      }
    }

    setSending(false);
    if (succeeded.length > 0) {
      onForwarded?.(succeeded.length);
    }
    if (failures.length === 0) {
      setStatusIsErr(false);
      setStatusMsg(`已转发给 ${succeeded.length} 位联系人`);
      setTimeout(onClose, 420);
    } else {
      setSelected((prev) => prev.filter((id) => !succeeded.includes(id)));
      setStatusIsErr(true);
      const prefix = succeeded.length > 0 ? `已成功 ${succeeded.length} 人，` : '';
      setStatusMsg(`${prefix}未发成功：${failures.join('；')}`);
    }
  };

  const previewImg = mediaUri(post.images?.[0] ?? post.image);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          testID="uc-forward-modal"
          style={styles.card}
          onPress={(e) => e.stopPropagation()}>
          <View style={styles.head}>
            <Text style={styles.title}>转发</Text>
            <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="关闭转发窗口">
              <X size={18} color={colors.mutedForeground} />
            </Pressable>
          </View>

          <View style={styles.previewStrip}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={styles.previewAuthor} numberOfLines={1}>
                {post.author.name}
              </Text>
              <Text style={styles.previewBody} numberOfLines={2}>
                {post.body || '查看原帖'}
              </Text>
            </View>
            {previewImg ? (
              <Image source={{ uri: previewImg }} style={styles.previewThumb} resizeMode="cover" />
            ) : null}
          </View>

          <View style={styles.tabs} accessibilityRole="tablist">
            <Pressable
              testID="uc-forward-tab-friends"
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'friends' }}
              onPress={() => setTab('friends')}
              style={[styles.tab, tab === 'friends' && styles.tabActive]}>
              <Text style={[styles.tabText, tab === 'friends' && styles.tabTextActive]}>
                朋友（{friends.length}）
              </Text>
            </Pressable>
            <Pressable
              testID="uc-forward-tab-following"
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'following' }}
              onPress={() => setTab('following')}
              style={[styles.tab, tab === 'following' && styles.tabActive]}>
              <Text style={[styles.tabText, tab === 'following' && styles.tabTextActive]}>
                关注的人（{following.length}）
              </Text>
            </Pressable>
          </View>

          <View style={styles.searchWrap}>
            <Search size={15} color={colors.mutedForeground} strokeWidth={2} />
            <TextInput
              testID="uc-forward-search"
              value={q}
              onChangeText={setQ}
              placeholder="搜索昵称或 @handle"
              placeholderTextColor={colors.mutedForeground}
              style={styles.searchInput}
            />
            {q ? (
              <Pressable onPress={() => setQ('')} hitSlop={6}>
                <X size={14} color={colors.mutedForeground} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {loading ? (
              <ActivityIndicator color={colors.mutedForeground} style={{ paddingVertical: 28 }} />
            ) : loadErr ? (
              <Text style={styles.errCenter}>{loadErr}</Text>
            ) : visibleList.length === 0 ? (
              <Text style={styles.empty}>
                {q
                  ? '没找到匹配的用户'
                  : tab === 'friends'
                    ? '暂无互关朋友，可切到「关注的人」转发'
                    : '还没有关注任何人'}
              </Text>
            ) : (
              visibleList.map((u) => {
                const picked = selected.includes(u.id);
                const isMutual = followerIds.has(u.id);
                return (
                  <Pressable
                    key={u.id}
                    testID="uc-forward-user-row"
                    onPress={() => togglePick(u.id)}
                    style={[styles.userRow, picked && styles.userRowPicked]}>
                    <Avatar name={u.name} hue={u.hue} avatar={u.avatar} size={38} />
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <View style={styles.nameRow}>
                        <Text style={styles.userName} numberOfLines={1}>
                          {u.name}
                        </Text>
                        {u.verified ? (
                          <BadgeCheck size={13} color="#3897f0" strokeWidth={2.2} />
                        ) : null}
                        <View style={styles.relTag}>
                          <Text style={styles.relTagText}>{isMutual ? '互关' : '单向'}</Text>
                        </View>
                      </View>
                      <Text style={styles.userSub} numberOfLines={1}>
                        {isMutual ? `@${u.handle}` : `@${u.handle} · 对方回关前最多发 3 条`}
                      </Text>
                    </View>
                    <View style={[styles.checkCircle, picked && styles.checkCircleOn]}>
                      {picked ? (
                        <Check size={13} color={colors.primaryForeground} strokeWidth={2.8} />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })
            )}
          </ScrollView>

          <View style={styles.footer}>
            <TextInput
              testID="uc-forward-note"
              value={note}
              onChangeText={setNote}
              placeholder="附言（可选）…"
              placeholderTextColor={colors.mutedForeground}
              maxLength={300}
              style={styles.noteInput}
            />
            {statusMsg ? (
              <Text
                testID="uc-forward-status"
                style={[styles.statusText, statusIsErr && styles.statusErr]}>
                {statusMsg}
              </Text>
            ) : null}
            <Pressable
              testID="uc-forward-submit"
              onPress={handleSend}
              disabled={!selected.length || sending}
              style={[styles.sendBtn, (!selected.length || sending) && { opacity: 0.35 }]}>
              {sending ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Text style={styles.sendBtnText}>
                  {selected.length > 0 ? `转发给 ${selected.length} 人` : '选择联系人'}
                </Text>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  postCard: {
    width: 280,
    maxWidth: '100%',
    borderRadius: 14,
    padding: 11,
    gap: 7,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  postCardHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  postCardAuthor: { fontSize: 13, fontWeight: '600', color: colors.strong, flexShrink: 1 },
  postCardChannel: { fontSize: 11.5, color: colors.mutedForeground, flexShrink: 0 },
  postCardBodyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  postCardBody: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.foreground },
  postCardThumb: { width: 48, height: 48, borderRadius: 8, backgroundColor: colors.elevated },

  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '82%',
    borderRadius: 18,
    backgroundColor: colors.card,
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
  title: { fontSize: 16, fontWeight: '700', color: colors.strong },
  previewStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 14,
    marginTop: 12,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  previewAuthor: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.strong },
  previewBody: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  previewThumb: { width: 40, height: 40, borderRadius: 6, backgroundColor: colors.background },

  tabs: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  tabActive: { borderBottomColor: colors.primary },
  tabText: { fontSize: 13.5, fontWeight: '500', color: colors.mutedForeground },
  tabTextActive: { color: colors.strong, fontWeight: '700' },

  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    marginHorizontal: 14,
    marginVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.input,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    fontSize: 14,
    color: colors.strong,
    outlineStyle: 'none' as any,
  },

  list: { paddingHorizontal: 10, maxHeight: 260 },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  userRowPicked: { backgroundColor: colors.elevated },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  userName: { fontSize: 14, fontWeight: '600', color: colors.strong, flexShrink: 1 },
  relTag: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  relTagText: { fontSize: 10.5, fontWeight: '600', color: colors.mutedForeground },
  userSub: { fontSize: 12, color: colors.mutedForeground },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleOn: { backgroundColor: colors.primary, borderColor: colors.primary },

  empty: {
    fontSize: 13,
    color: colors.mutedForeground,
    textAlign: 'center',
    paddingVertical: 28,
    paddingHorizontal: 14,
  },
  errCenter: {
    fontSize: 13,
    color: colors.destructive,
    textAlign: 'center',
    paddingVertical: 24,
  },

  footer: {
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  noteInput: {
    height: 38,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    backgroundColor: colors.input,
    color: colors.strong,
    fontSize: 13.5,
    outlineStyle: 'none' as any,
  },
  statusText: { fontSize: 12.5, color: colors.strong, paddingHorizontal: 4 },
  statusErr: { color: colors.destructive },
  sendBtn: {
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  sendBtnText: { fontSize: 14, fontWeight: '700', color: colors.primaryForeground },
});
