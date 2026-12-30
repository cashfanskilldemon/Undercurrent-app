import { useRouter } from 'expo-router';
import { BadgeCheck, Search, SlidersHorizontal, UserRound, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AdvancedSearch, EMPTY_CRITERIA, type AdvancedCriteria } from '@/components/advanced-search';
import { Avatar } from '@/components/avatar';
import { colors, radius, type } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatCount } from '@/lib/format';
import type { Meta, Paged, PostItem, UserBrief } from '@/lib/types';
import { RAIL_WIDTH, useBreakpoint } from '@/lib/use-breakpoint';
import { useResource } from '@/lib/use-paged';

/** 卡片收起动画时长，与外观菜单的 CLOSE_MS 保持一致 */
const CARD_EXIT_MS = 180;

/** 宽屏 Web 的右侧推荐栏（≥1120px）：参照 Threads 紧凑比例，随视口宽高自适应缩放与展示条数 */
export function RightRail() {
  const router = useRouter();
  const { width, height, railWidth } = useBreakpoint();
  const compactH = height < 750;
  const tallH = height >= 960;
  const wideRail = railWidth >= 305;

  const maxPeople = height < 640 ? 4 : tallH ? 6 : 5;
  const avatarSize = compactH ? 36 : wideRail ? 40 : 38;
  const bioLines = compactH ? 2 : 3;
  const padTop = compactH ? 14 : 20;
  const padBottom = compactH ? 10 : 16;
  const padLeft = 12;
  const padRight = width >= 1440 ? 24 : 18;
  const rowPadV = compactH ? 7 : tallH ? 10 : 8;
  const searchHeight = compactH ? 38 : 40;
  const titleSize = compactH ? 15 : 16;
  const nameSize = wideRail ? 14.5 : 14;
  const handleSize = 13;
  const bioSize = 13;
  const metaSize = 12.5;
  const hoverWidth = Math.min(350, Math.max(276, railWidth + 24));
  const [query, setQuery] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [criteria, setCriteria] = useState<AdvancedCriteria>(EMPTY_CRITERIA);
  const [followedMap, setFollowedMap] = useState<Record<number, boolean>>({});
  const [policyTitle, setPolicyTitle] = useState<string | null>(null);
  /** 鼠标悬停的推荐用户 id，用于弹出 ID 卡片（仅名字触发） */
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  /** 卡片收起中：先播退出动画，动画结束才真正卸载（与菜单的 180ms 一致） */
  const [cardClosing, setCardClosing] = useState(false);
  /** 换 key 让卡片重新挂载，CSS 弹出动画才会从头播放 */
  const [cardSeq, setCardSeq] = useState(0);
  /** 当前已完整显示的卡片所属用户；收起时清空，便于重新弹出 */
  const shownId = useRef<number | null>(null);
  const enterTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearHoverTimers = useCallback(() => {
    if (enterTimer.current) { clearTimeout(enterTimer.current); enterTimer.current = null; }
    if (leaveTimer.current) { clearTimeout(leaveTimer.current); leaveTimer.current = null; }
    if (exitTimer.current) { clearTimeout(exitTimer.current); exitTimer.current = null; }
  }, []);
  useEffect(() => () => clearHoverTimers(), [clearHoverTimers]);
  /** 名字进入：缓冲 200ms 才显示卡片，避免扫过时乱弹；收起过程中进入则取消收起 */
  const onNameEnter = useCallback((id: number) => {
    clearHoverTimers();
    setCardClosing(false);
    enterTimer.current = setTimeout(() => {
      enterTimer.current = null;
      setHoveredId(id);
      // 卡片不是这个用户已展开的状态时才重播弹出动画，避免鼠标在卡片上反复重挂载
      if (shownId.current !== id) {
        shownId.current = id;
        setCardSeq((n) => n + 1);
      }
    }, 200);
  }, [clearHoverTimers]);
  /** 名字离开：留一点缓冲让鼠标能移到卡片上，之后播放收起动画再卸载 */
  const onNameLeave = useCallback(() => {
    clearHoverTimers();
    leaveTimer.current = setTimeout(() => {
      leaveTimer.current = null;
      setCardClosing(true);
      shownId.current = null;
      exitTimer.current = setTimeout(() => {
        setHoveredId(null);
        setCardClosing(false);
        exitTimer.current = null;
      }, CARD_EXIT_MS);
    }, 180);
  }, [clearHoverTimers]);

  const meta = useResource<Meta>('/api/meta');
  // 推荐关注：后端按「喜欢的风格 / 艺人」重叠度排序；仅在接口异常或空结果时回退拉取帖子流
  const rec = useResource<UserBrief[]>('/api/users/recommended?limit=6');
  const [fallbackAuthors, setFallbackAuthors] = useState<UserBrief[]>([]);
  useEffect(() => {
    if (rec.loading || (rec.data && rec.data.length > 0)) return;
    let alive = true;
    api.get<Paged<PostItem>>('/api/posts', { size: 10 })
      .then((res) => {
        if (!alive) return;
        const seen = new Set<number>();
        const out: UserBrief[] = [];
        for (const t of res?.list ?? []) {
          if (seen.has(t.author.id)) continue;
          seen.add(t.author.id);
          out.push(t.author);
          if (out.length === 10) break;
        }
        setFallbackAuthors(out);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [rec.loading, rec.data]);

  const people = useMemo(
    () => (rec.data?.length ? rec.data.slice(0, maxPeople) : fallbackAuthors.slice(0, maxPeople)),
    [rec.data, fallbackAuthors, maxPeople],
  );

  // RN 的 URL polyfill 对 URLSearchParams 支持不全，这里手拼查询串
  const buildSearchUrl = (q: string, c: AdvancedCriteria) => {
    const parts: string[] = [];
    if (q) parts.push(`q=${encodeURIComponent(q)}`);
    if (c.date) parts.push(`date=${encodeURIComponent(c.date)}`);
    if (c.exact) parts.push('exact=1');
    if (c.kind) parts.push(`kind=${encodeURIComponent(c.kind)}`);
    if (c.author) parts.push(`author=${c.author}`);
    if (c.tag) parts.push(`tag=${encodeURIComponent(c.tag)}`);
    return parts.length ? `/?${parts.join('&')}` : '/';
  };

  const submit = () => router.push(buildSearchUrl(query.trim(), criteria));

  const applyAdvanced = (c: AdvancedCriteria) => {
    setCriteria(c);
    setShowAdvanced(false);
    router.push(buildSearchUrl(query.trim(), c));
  };

  const toggleFollow = async (p: UserBrief) => {
    const wasFollowing = followedMap[p.id] ?? Boolean(p.followed);
    // 乐观更新：先切 UI，失败回滚
    setFollowedMap((prev) => ({ ...prev, [p.id]: !wasFollowing }));
    try {
      const r = await api.post<{ followed: boolean }>(`/api/users/${p.id}/follow`);
      setFollowedMap((prev) => ({ ...prev, [p.id]: r.followed }));
    } catch {
      setFollowedMap((prev) => ({ ...prev, [p.id]: wasFollowing }));
    }
  };

  return (
    <View
      testID="right-rail"
      style={[
        styles.rail,
        {
          width: railWidth,
          paddingTop: padTop,
          paddingBottom: padBottom,
          paddingLeft: padLeft,
          paddingRight: padRight,
        },
        Platform.OS === 'web' &&
          ({
            maxHeight: '100vh',
            overflowY: height < 640 ? 'auto' : 'visible',
          } as any),
      ]}>
      {/* 搜索：回车跳到讨论页过滤；右侧筛选图标展开高级搜索 */}
      <View style={[styles.searchWrap, { marginBottom: compactH ? 12 : 16 }]}>
        <View style={[styles.searchBox, { height: searchHeight }]}>
          <Search size={16} strokeWidth={1.9} color={colors.mutedForeground} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={submit}
            returnKeyType="search"
            placeholder="搜索"
            placeholderTextColor={colors.mutedForeground}
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={6}>
              <X size={14} strokeWidth={2} color={colors.mutedForeground} />
            </Pressable>
          ) : null}
          <Pressable onPress={() => setShowAdvanced((v) => !v)} hitSlop={8} style={styles.filterBtn}>
            <SlidersHorizontal
              size={16}
              strokeWidth={1.8}
              color={showAdvanced ? colors.primary : colors.mutedForeground}
            />
          </Pressable>
        </View>

        {showAdvanced ? (
          <AdvancedSearch
            people={people}
            tags={meta.data?.tags ?? []}
            initial={criteria}
            onApply={applyAdvanced}
            onClose={() => setShowAdvanced(false)}
          />
        ) : null}
      </View>

      <View style={styles.recCard}>
      <Text style={[styles.title, { fontSize: titleSize, marginBottom: compactH ? 6 : 10 }]}>推荐关注</Text>
      {rec.loading && !people.length ? (
        <Text style={styles.hint}>加载中…</Text>
      ) : null}
      {people.map((p) => {
        const on = followedMap[p.id] ?? Boolean(p.followed);
        /** 只有名字（id）触发卡片，头像/关注按钮不触发 */
        const nameHoverProps =
          Platform.OS === 'web'
            ? { onMouseEnter: () => onNameEnter(p.id), onMouseLeave: onNameLeave }
            : {};
        return (
          <View
            key={p.id}
            style={[styles.personWrap, hoveredId === p.id && styles.personWrapHovered]}>
            <View style={[styles.person, { paddingVertical: rowPadV, gap: 10 }]}>
              <Pressable onPress={() => router.push(`/u/${p.handle}`)} hitSlop={4}>
                <Avatar name={p.name} hue={p.hue} avatar={p.avatar} size={avatarSize} />
              </Pressable>
              <View style={styles.personBody}>
                <View style={styles.personNameRow}>
                  <Text
                    testID="person-name"
                    onPress={() => router.push(`/u/${p.handle}`)}
                    style={[styles.personName, { fontSize: nameSize }]}
                    numberOfLines={1}
                    {...nameHoverProps}>
                    {p.name}
                  </Text>
                  {p.verified ? (
                    <BadgeCheck size={13} strokeWidth={2.2} color="#3897f0" />
                  ) : null}
                </View>
                <Text style={[styles.personHandle, { fontSize: handleSize }]} numberOfLines={1}>
                  @{p.handle}
                </Text>
                <Text
                  style={[styles.personBio, { fontSize: bioSize, marginTop: 3 }]}
                  numberOfLines={bioLines}>
                  {realBio(p)}
                </Text>
                <Text
                  style={[styles.personMeta, { fontSize: metaSize, marginTop: 3 }]}
                  numberOfLines={1}>
                  {p.followers ? `${formatCount(p.followers)}位粉丝` : '暂无粉丝'}
                </Text>
              </View>
              <Pressable
                onPress={() => toggleFollow(p)}
                hitSlop={4}
                style={[
                  styles.followBtn,
                  {
                    minWidth: 60,
                    height: wideRail ? 32 : 30,
                    paddingHorizontal: 14,
                  },
                  on && styles.followBtnOn,
                ]}>
                <Text style={[styles.followText, { fontSize: 13 }, on && styles.followTextOn]}>
                  {on ? '已关注' : '关注'}
                </Text>
              </Pressable>
            </View>
            {hoveredId === p.id ? (
              <HoverCard
                key={cardSeq}
                person={p}
                followed={on}
                closing={cardClosing}
                width={hoverWidth}
                onOpenProfile={() => router.push(`/u/${p.handle}`)}
                onToggleFollow={() => toggleFollow(p)}
                onMessage={() => router.push(`/messages?to=${encodeURIComponent(p.handle)}` as any)}
                onEnter={onNameEnter.bind(null, p.id)}
                onLeave={onNameLeave}
              />
            ) : null}
          </View>
        );
      })}
      </View>

      {/* 参照 Threads 页脚：版权 + 条款 + 隐私政策一行，Cookie 政策另起一行居中 */}
      <View style={[styles.footer, { paddingTop: compactH ? 10 : 16, paddingBottom: 6 }]}>
        <View style={styles.footerLine}>
          <Text style={styles.footerText}>© 2026</Text>
          <Text style={styles.footerText}>Undercurrent</Text>
          <Pressable onPress={() => setPolicyTitle('服务条款')} hitSlop={4}>
            <Text style={[styles.footerText, styles.footerLink]}>条款</Text>
          </Pressable>
          <Pressable onPress={() => setPolicyTitle('隐私政策')} hitSlop={4}>
            <Text style={[styles.footerText, styles.footerLink]}>隐私政策</Text>
          </Pressable>
        </View>
        <Pressable onPress={() => setPolicyTitle('Cookie 政策')} hitSlop={4}>
          <Text style={[styles.footerText, styles.footerLink]}>Cookie 政策</Text>
        </Pressable>
      </View>

      <Modal visible={Boolean(policyTitle)} transparent animationType="fade" onRequestClose={() => setPolicyTitle(null)}>
        <Pressable style={styles.policyBackdrop} onPress={() => setPolicyTitle(null)}>
          <Pressable style={styles.policyCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.policyTitle}>{policyTitle}</Text>
            <Text style={styles.policyBody}>
              {policyTitle === '服务条款'
                ? 'Undercurrent 为地下音乐创作与交流社区。请尊重原创与采样版权，勿上传侵权、违法或骚扰内容。'
                : policyTitle === '隐私政策'
                  ? '我们仅保存账号登录、关注互动与私信所需的最少字段，不会向第三方出售个人数据。'
                  : '本地存储仅用于保存登录令牌、深浅色外观偏好与提示音开关，可随时在浏览器或退出登录时清除。'}
            </Text>
            <Pressable onPress={() => setPolicyTitle(null)} style={styles.policyBtn}>
              <Text style={styles.policyBtnText}>知道了</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function realBio(p: UserBrief): string {
  const b = p.bio?.trim();
  if (b) return b;
  const rc = [p.role, p.city].filter(Boolean).join(' · ');
  return rc || '地下音乐社区成员';
}

/** 推荐关注行上悬浮的 ID 卡片（参照 Threads）：头像、名字、粉丝数、关注/发消息 */
function HoverCard({
  person,
  followed,
  closing,
  width,
  onOpenProfile,
  onToggleFollow,
  onMessage,
  onEnter,
  onLeave,
}: {
  person: UserBrief;
  followed: boolean;
  /** 收起中：换 testID 触发 CSS 退出动画，动画期间不再响应鼠标 */
  closing: boolean;
  width: number;
  onOpenProfile: () => void;
  onToggleFollow: () => void;
  onMessage: () => void;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const hoverProps =
    Platform.OS === 'web' ? { onMouseEnter: onEnter, onMouseLeave: onLeave } : {};
  return (
    <View
      testID={closing ? 'user-hover-card-closing' : 'user-hover-card'}
      style={[styles.hoverCard, { width }]}
      {...hoverProps}>
      <View style={styles.hoverTop}>
        <View style={styles.hoverInfo}>
          <View style={styles.hoverNameRow}>
            <Pressable onPress={onOpenProfile} hitSlop={4}>
              <Text style={styles.hoverName} numberOfLines={1}>
                {person.name}
              </Text>
            </Pressable>
            {person.verified ? <BadgeCheck size={15} strokeWidth={2.2} color="#3897f0" /> : null}
          </View>
          <Text style={styles.hoverHandle} numberOfLines={1}>
            @{person.handle}
          </Text>
          <Text style={styles.hoverBio}>{realBio(person)}</Text>
          <View style={styles.hoverFollowers}>
            <UserRound size={13} color={colors.mutedForeground} />
            <Text style={styles.hoverMeta}>
              {person.followers ? `${formatCount(person.followers)} 位粉丝` : '暂无粉丝'}
            </Text>
          </View>
        </View>
        <Pressable onPress={onOpenProfile} hitSlop={4}>
          <Avatar name={person.name} hue={person.hue} avatar={person.avatar} size={68} />
        </Pressable>
      </View>
      <View style={styles.hoverActions}>
        <Pressable
          onPress={onToggleFollow}
          style={[styles.hoverFollow, followed && styles.hoverFollowOn]}>
          <Text style={[styles.hoverFollowText, followed && styles.hoverFollowTextOn]}>
            {followed ? '已关注' : '关注'}
          </Text>
        </Pressable>
        <Pressable onPress={onMessage} style={styles.hoverMessage}>
          <Text style={styles.hoverMessageText}>发消息</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    width: RAIL_WIDTH,
    flexShrink: 0,
    paddingTop: 24,
    paddingBottom: 20,
    paddingLeft: 16,
    /** 右侧留白，关注按钮不贴边（参照 Threads） */
    paddingRight: 22,
    backgroundColor: colors.background,
  },
  searchWrap: { position: 'relative', zIndex: 60, marginBottom: 16 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(0,0,0,0.03)' } as any) : null),
  },
  recCard: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(0,0,0,0.03)' } as any) : null),
  },
  filterBtn: {
    paddingLeft: 10,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.borderStrong,
  },
  searchInput: {
    flex: 1,
    padding: 0,
    fontSize: 14,
    color: colors.foreground,
  },
  title: { ...type.label, color: colors.strong, fontSize: 16, fontWeight: '700', marginBottom: 10 },
  hint: { ...type.small, color: colors.mutedForeground, fontSize: 12, paddingVertical: 6 },
  /** 悬停整行（含卡片）作为定位与事件容器；悬停时抬高层级，避免卡片被后续行盖住 */
  personWrap: { position: 'relative', zIndex: 2 },
  personWrapHovered: { zIndex: 100 },
  /** 头像与名称/账号顶部对齐（参照 Threads），不随简介多行而垂直居中 */
  person: { flexDirection: 'row', gap: 10, paddingVertical: 8, alignItems: 'flex-start' },
  /** 文字列：占满剩余宽度，名称行与下方各行按 Threads 的行距自然堆叠 */
  personBody: { flex: 1, minWidth: 0 },
  personNameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  personName: { ...type.label, color: colors.strong, fontSize: 14, fontWeight: '700', lineHeight: 18, flexShrink: 1 },
  personHandle: { ...type.small, color: colors.mutedForeground, fontSize: 13, lineHeight: 18, marginTop: 0 },
  /** 列表行简介：紧凑行距（参照 Threads 推荐关注） */
  personBio: { ...type.small, color: colors.foreground, fontSize: 13, lineHeight: 18, marginTop: 3 },
  personMeta: { ...type.caption, color: colors.mutedForeground, fontSize: 13, lineHeight: 18, marginTop: 3 },
  followBtn: {
    minWidth: 60,
    paddingHorizontal: 14,
    height: 30,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followBtnOn: { backgroundColor: colors.elevated, borderColor: colors.border },
  followText: { ...type.small, color: colors.strong, fontSize: 13, fontWeight: '600' },
  followTextOn: { color: colors.mutedForeground, fontWeight: '400' },

  /** 悬停 ID 卡片：从名字下方展开（盖住 handle/粉丝数行），右侧留白避免贴边 */
  hoverCard: {
    position: 'absolute',
    /** 行内上内边距 + 名称行高，卡片贴在名字下沿展开 */
    top: 30,
    right: 0,
    width: 368,
    padding: 24,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 18,
    zIndex: 10,
  },
  hoverTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 15 },
  /** 名字/handle/简介/粉丝数之间留白，卡片更高更舒展 */
  hoverInfo: { flex: 1, gap: 11, paddingTop: 2 },
  hoverNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  hoverName: { fontSize: 18, fontWeight: '700', color: colors.strong },
  hoverHandle: { fontSize: 14, color: colors.mutedForeground },
  /** 简介不限制行数，卡片高度随内容自适应 */
  hoverBio: { fontSize: 14, color: colors.foreground, lineHeight: 20, marginTop: 4, flexShrink: 1 },
  hoverFollowers: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  hoverMeta: { fontSize: 14, color: colors.mutedForeground },
  hoverActions: { flexDirection: 'row', gap: 8 },
  /** 黑白风按钮：关注黑底白字、发消息白底黑字，不随主题 */
  hoverFollow: {
    flex: 1,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.hoverFollowBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hoverFollowBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hoverFollowOn: {
    backgroundColor: colors.hoverFollowOnBg,
    borderColor: colors.hoverFollowOnBorder,
  },
  hoverFollowText: { fontSize: 13, fontWeight: '700', color: colors.hoverFollowFg },
  hoverFollowTextOn: { color: colors.hoverFollowOnFg },
  hoverMessage: {
    flex: 1,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.hoverMessageBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hoverMessageBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hoverMessageText: { fontSize: 13, fontWeight: '600', color: colors.hoverMessageFg },
  /** 底部版权信息（参照 Threads）：贴到右栏底部（marginTop auto），两行灰字居中 */
  footer: {
    marginTop: 'auto',
    paddingTop: 24,
    paddingBottom: 12,
    alignItems: 'center',
    rowGap: 4,
  },
  footerLine: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 8 },
  footerText: { ...type.caption, color: colors.mutedForeground, fontSize: 12, lineHeight: 16 },
  footerLink: { textDecorationLine: 'underline' as any, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null) },
  policyBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.62)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  policyCard: { width: '100%', maxWidth: 380, borderRadius: 16, padding: 20, gap: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderStrong },
  policyTitle: { fontSize: 16, fontWeight: '700', color: colors.strong },
  policyBody: { fontSize: 13, lineHeight: 20, color: colors.foreground },
  policyBtn: { height: 36, borderRadius: radius.full, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  policyBtnText: { fontSize: 13.5, fontWeight: '700', color: colors.primaryForeground },
});
