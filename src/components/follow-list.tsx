import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Search, UserRoundPlus, X } from 'lucide-react-native';

import { Avatar } from '@/components/avatar';
import { UserHoverCard } from '@/components/user-hover-card';
import { colors } from '@/constants/theme';
import { api } from '@/lib/api';
import type { UserProfile } from '@/lib/types';

type Mode = 'followers' | 'following';
type HoverState = { user: UserProfile; index: number };

/* 列表留白与行内布局。id 首字母相对弹窗左边的 x 由这些常量算出，
   改留白时预览卡的 left 自动跟着变，不再硬编码漂移 */
const LIST_PAD_X = 24;
const ROW_PAD_X = 16;
const ROW_AVATAR = 42;
const ROW_GAP = 10;
const ID_LEFT = LIST_PAD_X + ROW_PAD_X + ROW_AVATAR + ROW_GAP; // = 92
const ROW_EST = 62; // 字号放大后的估算行高，仅作 onLayout 未就绪时的兜底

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
  const [hovered, setHovered] = useState<HoverState | null>(null);
  /** 实际渲染的卡片：hover 变 null 后先播完淡出再卸载，实现渐隐渐显 */
  const [shown, setShown] = useState<HoverState | null>(null);
  const fade = useRef(new Animated.Value(0)).current;
  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 悬停延迟：指针在头像 / id 上停留 200ms 才渐显预览框 */
  const enterTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 弹窗实际高度：预览卡的 top 要按它夹住，保证整张卡都在框内 */
  const [cardH, setCardH] = useState(820);
  /** 预览卡实测高度（INS 布局加大后的兜底值，onLayout 会覆盖） */
  const [hoverH, setHoverH] = useState(316);
  /** 各行的真实 y/h（相对列表内容区），滚动后据此定位，不能用行号硬算 */
  const rowGeom = useRef<Record<number, { y: number; h: number }>>({});
  /** 列表滚动偏移：不能再按 index 估算行位置，否则一滚动卡片就飘出弹窗 */
  const scrollY = useRef(0);
  const hoveredRef = useRef<HoverState | null>(null);
  const [, forceTick] = useState(0);
  hoveredRef.current = hovered;

  const onRowLayout = (id: number, g: { y: number; h: number }) => {
    rowGeom.current[id] = g;
    if (hoveredRef.current?.user.id === id) forceTick((n) => n + 1);
  };

  const clearEnterTimer = () => {
    if (enterTimer.current) { clearTimeout(enterTimer.current); enterTimer.current = null; }
  };
  /** 只在头像 / id 上停留满 200ms 才触发渐显，路过不弹 */
  const scheduleHover = (state: HoverState) => {
    clearEnterTimer();
    enterTimer.current = setTimeout(() => {
      enterTimer.current = null;
      setHovered(state);
    }, 200);
  };
  /** 离开 id、滚动、离开卡片：立刻取消未触发的延迟并收起 */
  const cancelHover = () => {
    clearEnterTimer();
    setHovered(null);
  };
  /** 从 id 移到已显示的预览卡：立即恢复，不再等 200ms，否则会闪断 */
  const resumeHover = (state: HoverState) => {
    clearEnterTimer();
    setHovered(state);
  };

  /** 点名字 / 头像 / 卡片进对方主页 */
  const openUser = (u: UserProfile) => {
    onClose();
    router.push(`/u/${u.handle}`);
  };

  /* 预览卡淡入 / 淡出：从行移到卡片会短暂 leave，延迟 60ms 再淡出避免闪一下 */
  useEffect(() => {
    if (hovered) {
      if (leaveTimer.current) { clearTimeout(leaveTimer.current); leaveTimer.current = null; }
      animRef.current?.stop();
      setShown(hovered);
      animRef.current = Animated.timing(fade, {
        toValue: 1, duration: 180, useNativeDriver: false,
      });
      animRef.current.start();
    } else {
      leaveTimer.current = setTimeout(() => {
        animRef.current?.stop();
        animRef.current = Animated.timing(fade, {
          toValue: 0, duration: 150, useNativeDriver: false,
        });
        animRef.current.start(({ finished }) => { if (finished) setShown(null); });
      }, 60);
    }
  }, [hovered]);

  /* 弹窗卸载时清掉未播完的动画与定时器 */
  useEffect(() => () => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    if (enterTimer.current) clearTimeout(enterTimer.current);
    animRef.current?.stop();
  }, []);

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

  /* 悬停卡定位：全部用实测坐标。行 y 减掉滚动偏移 → 相对弹窗顶；
     left 取 id 文本首字母的 x → 卡片左边缘与 id 首字母严格对齐 */
  const hoverPos = shown
    ? (() => {
        const g = rowGeom.current[shown.user.id];
        const rowY = g?.y ?? shown.index * ROW_EST;
        const rowH = g?.h ?? ROW_EST;
        const rowTop = 98 + rowY - scrollY.current;
        /* 行已滚出可视区就不显示，避免卡片悬在半空 */
        const visible = rowTop + rowH > 92 && rowTop < cardH - 12;
        /* 紧贴 id：卡片顶边落在名字文字下沿（行高 58，名字约在 8~26），
           不再等整行结束，中间隔着简介行会显得飘 */
        const below = rowTop + 30;
        const maxTop = Math.max(92, cardH - hoverH - 12);
        /* 优先在 id 正下方展开；下方放不下整卡才翻到上方，且底边贴住 id 行顶 */
        const fitsDown = below + hoverH <= cardH - 12;
        const raw = fitsDown ? below : rowTop - hoverH + 2;
        return {
          /* id 文本首字母相对弹窗左边的 x，卡片左边缘与首字对齐 */
          left: ID_LEFT,
          top: Math.min(Math.max(92, raw), maxTop),
          visible,
        };
      })()
    : null;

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

          <ScrollView
            style={styles.body}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.bodyContent}
            scrollEventThrottle={16}
            onScroll={(e) => {
              scrollY.current = e.nativeEvent.contentOffset.y;
              /* 滚动即收起预览卡（含还没触发的 200ms 延迟），避免每帧重算位置 */
              if (hoveredRef.current || enterTimer.current) cancelHover();
            }}>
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
                onHover={(v) => (v ? scheduleHover({ user: u, index: i }) : cancelHover())}
                onLayout={(g) => onRowLayout(u.id, g)}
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
                    onHover={(v) => (v ? scheduleHover({ user: u, index: i }) : cancelHover())}
                    onLayout={(g) => onRowLayout(u.id, g)}
                  />
                ))}
              </>
            ) : null}
          </ScrollView>

          {/* 预览卡固定在弹窗这一层：不进 ScrollView，避免被滚动容器裁掉；渐隐渐显。
              显示期间始终可接收移入，从 id 移到卡片时不会因经过简介/空白而闪断 */}
          {shown && hoverPos && (hovered ? hoverPos.visible : true) ? (
            <Animated.View
              style={[styles.floatingCard, {
                top: hoverPos.top, left: hoverPos.left, opacity: fade,
              }]}
              onLayout={(e) => {
                /* 用浮层自身的真实高度，避免「没内容卡片变矮」时按估算高度把卡片顶到上方 */
                const h = e.nativeEvent.layout.height;
                if (h > 0 && Math.abs(h - hoverH) > 1) setHoverH(h);
              }}
              pointerEvents="box-none">
              <UserHoverCard
                user={list?.find((u) => u.id === shown.user.id) ?? shown.user}
                followed={Boolean((list?.find((u) => u.id === shown.user.id) ?? shown.user).followed)}
                onToggleFollow={() => toggleFollow(shown.user)}
                onOpen={() => openUser(shown.user)}
                onEnter={() => resumeHover(shown)}
                onLeave={cancelHover}
                onMessage={() => {
                  onClose();
                  router.push(`/messages?to=${encodeURIComponent(shown.user.handle)}` as any);
                }}
                onHeight={setHoverH}
              />
            </Animated.View>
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
  onLayout,
}: {
  user: UserProfile;

  onToggle: () => void;
  busy: boolean;
  onOpen: () => void;
  hovered: boolean;
  onHover: (v: boolean) => void;
  onLayout?: (g: { y: number; h: number }) => void;
}) {
  /* 上报行的真实 y（相对列表内容区），滚动后卡片才不会错位 */
  const wrap = useRef({ y: 0, h: 58 });
  const report = () => onLayout?.({ y: wrap.current.y, h: wrap.current.h });
  /* 只有头像和 id（名字）会弹出预览卡；简介、关注按钮、行内空白都不触发 */
  const hoverProps =
    Platform.OS === 'web'
      ? { onMouseEnter: () => onHover(true), onMouseLeave: () => onHover(false) }
      : {};
  return (
    <View
      style={[styles.rowWrap, hovered && { zIndex: 50 }]}
      onLayout={(e) => {
        const l = e.nativeEvent.layout;
        wrap.current = { y: l.y, h: l.height };
        report();
      }}>
      <View style={styles.row}>
        <Pressable onPress={onOpen} hitSlop={4} {...hoverProps}>
          <Avatar name={user.name} hue={user.hue} avatar={user.avatar} size={ROW_AVATAR} />
        </Pressable>
        <View style={styles.rowBody}>
          {/* 命中区贴合名字文字宽度，不把 id 右侧的空白算进去 */}
          <Pressable onPress={onOpen} hitSlop={2} style={styles.rowNameHit} {...hoverProps}>
            <Text style={styles.rowName} numberOfLines={1}>{user.name}</Text>
          </Pressable>
          {/* 名字下面只放简介，不显示 @账号；简介、行内空白均不可点进主页 */}
          <Text style={styles.rowMeta} numberOfLines={1}>
            {user.bio || user.city || user.role || ''}
          </Text>
        </View>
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
    /* 参照 INS 关注弹窗（约 562×848）加大，给 380 宽预览卡留足上下空间 */
    width: 560, maxWidth: '100%', height: 820, maxHeight: '90%',
    borderRadius: 20, backgroundColor: colors.elevated, overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 24px 64px rgba(0,0,0,0.55)' } as any) : null),
  },
  head: { height: 52, alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', left: 20, top: 16 },
  headTitle: { fontSize: 16, fontWeight: '700', color: colors.foreground },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    height: 38, marginHorizontal: 24, paddingHorizontal: 14,
    borderRadius: 999, backgroundColor: colors.input,
  },
  searchInput: { flex: 1, fontSize: 14.5, color: colors.foreground, outlineStyle: 'none' as any },
  body: { marginTop: 8 },
  bodyContent: { paddingHorizontal: LIST_PAD_X, paddingBottom: 16 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  empty: { alignItems: 'center', paddingTop: 26, paddingBottom: 18, paddingHorizontal: 30 },
  emptyIcon: {
    width: 66, height: 66, borderRadius: 33, borderWidth: 1.4,
    borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: colors.foreground, marginBottom: 6 },
  emptyText: { fontSize: 13.5, lineHeight: 19, color: colors.mutedForeground, textAlign: 'center' },
  suggestTitle: {
    fontSize: 14, fontWeight: '700', color: colors.foreground,
    marginTop: 18, marginBottom: 4, paddingHorizontal: ROW_PAD_X,
  },
  rowWrap: { position: 'relative' },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: ROW_GAP,
    paddingVertical: 10, paddingHorizontal: ROW_PAD_X,
  },
  /* left 用 ID_LEFT（= id 首字母相对弹窗左边的 x），与首字对齐 */
  floatingCard: { position: 'absolute', zIndex: 80 },
  rowBody: { flex: 1, gap: 3 },
  /* 只让名字文字本身成为 hover 命中区，右侧空白不触发预览卡 */
  rowNameHit: { alignSelf: 'flex-start' },
  rowName: { fontSize: 15, fontWeight: '600', color: colors.foreground },
  rowMeta: { fontSize: 13, color: colors.mutedForeground },
  action: {
    minWidth: 80, height: 34, paddingHorizontal: 14, borderRadius: 999,
    backgroundColor: colors.foreground, alignItems: 'center', justifyContent: 'center',
  },
  actionOn: { backgroundColor: colors.accent },
  actionText: { fontSize: 13.5, fontWeight: '700', color: colors.background },
  actionTextOn: { color: colors.strong },
});
