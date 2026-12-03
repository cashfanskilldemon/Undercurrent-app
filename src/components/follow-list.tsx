import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Search, UserRoundPlus, X } from 'lucide-react-native';

import { Avatar } from '@/components/avatar';
import { UserHoverCard } from '@/components/user-hover-card';
import { colors } from '@/constants/theme';
import { api } from '@/lib/api';
import type { UserProfile } from '@/lib/types';

type Mode = 'followers' | 'following';

/**
 * 个人主页的「粉丝 / 关注」弹窗（INS 风格）。
 * 有数据出列表，0 粉丝 / 0 关注出空状态；粉丝为空时下面补一段「为你推荐」。
 */
export function FollowListSheet({
  mode,
  userId,
  onClose,
}: {
  mode: Mode;
  userId: number;
  onClose: () => void;
}) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [list, setList] = useState<UserProfile[] | null>(null);
  const [suggested, setSuggested] = useState<UserProfile[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  /** 悬停的行：卡片渲染在滚动区外面，避免被 ScrollView 裁掉 */
  const [hovered, setHovered] = useState<{ user: UserProfile; index: number } | null>(null);
  /** 弹窗实际高度：预览卡的 top 要按它夹住，保证整张卡都在框内 */
  const [cardH, setCardH] = useState(660);
  /** 预览卡实测高度（没发过内容的用户没有缩略区，卡片会矮一截） */
  const [hoverH, setHoverH] = useState(300);

  /** 点名字 / 头像 / 卡片进对方主页 */
  const openUser = (u: UserProfile) => {
    onClose();
    router.push(`/u/${u.handle}`);
  };

  useEffect(() => {
    let alive = true;
    setList(null);
    const timer = setTimeout(() => {
      api.get<UserProfile[]>(`/api/users/${userId}/${mode}`, { q, limit: 60 })
        .then((r) => { if (alive) setList(Array.isArray(r) ? r : []); })
        .catch(() => { if (alive) setList([]); });
    }, q ? 200 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [mode, userId, q]);

  // 粉丝为空时给点推荐，避免整页空着
  useEffect(() => {
    if (mode !== 'followers' || q) return;
    if (list && list.length > 0) return;
    api.get<UserProfile[]>('/api/users/recommended', { limit: 5 })
      .then((r) => setSuggested(Array.isArray(r) ? r : []))
      .catch(() => setSuggested([]));
  }, [mode, q, list]);

  const toggleFollow = async (u: UserProfile) => {
    if (busy === u.id) return;
    setBusy(u.id);
    const next = !u.followed;
    // 乐观更新
    setList((prev) => prev?.map((p) => (p.id === u.id ? { ...p, followed: next } : p)) ?? prev);
    try {
      const r = await api.post<{ followed: boolean }>(`/api/users/${u.id}/follow`);
      setList((prev) => prev?.map((p) => (p.id === u.id ? { ...p, followed: r.followed } : p)) ?? prev);
    } catch {
      setList((prev) => prev?.map((p) => (p.id === u.id ? { ...p, followed: !next } : p)) ?? prev);
    } finally {
      setBusy(null);
    }
  };

  const title = mode === 'followers' ? '粉丝' : '关注';
  const emptyText =
    mode === 'followers' ? '所有关注你的用户都会显示在这里哦' : '关注的人会显示在这里哦';
  const isEmpty = list !== null && list.length === 0 && !q;

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.card} onLayout={(e) => setCardH(e.nativeEvent.layout.height)}>
          <View style={styles.head}>
            <Pressable onPress={onClose} hitSlop={10} style={styles.close}>
              <X size={19} color={colors.foreground} strokeWidth={2} />
            </Pressable>
            <Text style={styles.headTitle}>{title}</Text>
          </View>

          <View style={styles.searchWrap}>
            <Search size={15} color={colors.mutedForeground} strokeWidth={2} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="搜索"
              placeholderTextColor={colors.mutedForeground}
              autoCorrect={false}
              style={styles.searchInput}
            />
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false} contentContainerStyle={styles.bodyContent}>
            {list === null ? (
              <View style={styles.loading}>
                <ActivityIndicator color={colors.mutedForeground} />
              </View>
            ) : null}

            {isEmpty ? (
              <View style={styles.empty}>
                <View style={styles.emptyIcon}>
                  <UserRoundPlus size={28} color={colors.foreground} strokeWidth={1.3} />
                </View>
                <Text style={styles.emptyTitle}>{title}</Text>
                <Text style={styles.emptyText}>{emptyText}</Text>
              </View>
            ) : null}

            {list?.map((u, i) => (
              <Row
                key={u.id}
                user={u}
                onToggle={() => toggleFollow(u)}
                busy={busy === u.id}
                onOpen={() => openUser(u)}
                hovered={hovered?.user.id === u.id}
                onHover={(v) => setHovered(v ? { user: u, index: i } : null)}
              />
            ))}

            {isEmpty && suggested.length ? (
              <>
                <Text style={styles.suggestTitle}>为你推荐</Text>
                {suggested.map((u, i) => (
                  <Row
                    key={`s-${u.id}`}
                    user={u}
                    onToggle={() => toggleFollow(u)}
                    busy={busy === u.id}
                    onOpen={() => openUser(u)}
                    hovered={hovered?.user.id === u.id}
                    onHover={(v) => setHovered(v ? { user: u, index: i } : null)}
                  />
                ))}
              </>
            ) : null}
          </ScrollView>

          {/* 预览卡固定在弹窗这一层：不进 ScrollView，避免被滚动容器裁掉；top 按行位置估算并夹在框内 */}
          {hovered ? (
            <View
              style={[
                styles.floatingCard,
                (() => {
                  /* 行顶部：header 52 + 搜索 38 + 列表上边距约 8，行高 58 */
                  const rowTop = 98 + hovered.index * 58;
                  /* 和推荐关注那列一致：卡片贴在 id 文本下沿展开（行高 58，名字约在 12~34） */
                  const below = rowTop + 44;
                  const fitsDown = below + hoverH <= cardH - 12;
                  /* 下方放得下就在 id 下方，放不下就翻到 id 上方（贴行顶），都不出框 */
                  return { top: fitsDown ? below : Math.max(12, rowTop - hoverH - 6) };
                })(),
              ]}
              pointerEvents="box-none">
              <UserHoverCard
                user={hovered.user}
                followed={Boolean(hovered.user.followed)}
                onToggleFollow={() => toggleFollow(hovered.user)}
                onOpen={() => openUser(hovered.user)}
                onEnter={() => setHovered(hovered)}
                onLeave={() => setHovered(null)}
                onHeight={setHoverH}
              />
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function Row({
  user,
  onToggle,
  busy,
  onOpen,
  hovered,
  onHover,
}: {
  user: UserProfile;

  onToggle: () => void;
  busy: boolean;
  onOpen: () => void;
  hovered: boolean;
  onHover: (v: boolean) => void;
}) {
  const hoverProps =
    Platform.OS === 'web'
      ? { onMouseEnter: () => onHover(true), onMouseLeave: () => onHover(false) }
      : {};
  return (
    <View style={[styles.rowWrap, hovered && { zIndex: 50 }]} {...hoverProps}>
      <View style={styles.row}>
        <Pressable onPress={onOpen} hitSlop={4}>
          <Avatar name={user.name} hue={user.hue} avatar={user.avatar} size={42} />
        </Pressable>
        <Pressable onPress={onOpen} style={styles.rowBody} hitSlop={2}>
          <Text style={styles.rowName} numberOfLines={1}>{user.name}</Text>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {user.handle ? `@${user.handle}` : ''}
            {user.bio ? ` · ${user.bio}` : user.city ? ` · ${user.city}` : ''}
          </Text>
        </Pressable>
        <Pressable
          onPress={onToggle}
          disabled={busy}
          style={({ pressed }) => [
            styles.action,
            user.followed && styles.actionOn,
            (pressed || busy) && { opacity: 0.7 },
          ]}>
          <Text style={[styles.actionText, user.followed && styles.actionTextOn]}>
            {user.followed ? '已关注' : '关注'}
          </Text>
        </Pressable>
      </View>

    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.62)', padding: 20,
  },
  card: {
    width: 520, maxWidth: '100%', height: 660, maxHeight: '88%',
    borderRadius: 20, backgroundColor: colors.elevated, overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 24px 64px rgba(0,0,0,0.55)' } as any) : null),
  },
  head: { height: 52, alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', left: 16, top: 16 },
  headTitle: { fontSize: 14.5, fontWeight: '700', color: colors.foreground },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    height: 38, marginHorizontal: 16, paddingHorizontal: 12,
    borderRadius: 999, backgroundColor: colors.input,
  },
  searchInput: { flex: 1, fontSize: 13.5, color: colors.foreground, outlineStyle: 'none' as any },
  body: { marginTop: 8 },
  bodyContent: { paddingHorizontal: 10, paddingBottom: 16 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  empty: { alignItems: 'center', paddingTop: 26, paddingBottom: 18, paddingHorizontal: 30 },
  emptyIcon: {
    width: 66, height: 66, borderRadius: 33, borderWidth: 1.4,
    borderColor: 'rgba(238,235,225,0.55)', alignItems: 'center', justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 15.5, fontWeight: '700', color: colors.foreground, marginBottom: 6 },
  emptyText: { fontSize: 12.5, lineHeight: 18, color: colors.mutedForeground, textAlign: 'center' },
  suggestTitle: {
    fontSize: 13, fontWeight: '700', color: colors.foreground,
    marginTop: 18, marginBottom: 4, paddingHorizontal: 6,
  },
  rowWrap: { position: 'relative' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 6 },
  /* 卡片贴着头像右侧展开（头像 42 + 间距 + 名字缩进），不再右对齐弹窗边 */
  floatingCard: { position: 'absolute', left: 84, zIndex: 80 },
  rowBody: { flex: 1, gap: 2 },
  rowName: { fontSize: 13.5, fontWeight: '600', color: colors.foreground },
  rowMeta: { fontSize: 12, color: colors.mutedForeground },
  action: {
    minWidth: 70, height: 30, paddingHorizontal: 12, borderRadius: 999,
    backgroundColor: colors.foreground, alignItems: 'center', justifyContent: 'center',
  },
  actionOn: { backgroundColor: colors.accent },
  actionText: { fontSize: 12.5, fontWeight: '700', color: colors.background },
  actionTextOn: { color: colors.mutedForeground },
});
