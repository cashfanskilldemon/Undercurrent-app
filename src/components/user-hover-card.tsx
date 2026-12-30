import { useEffect, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { BadgeCheck, Send } from 'lucide-react-native';

import { Avatar } from '@/components/avatar';
import { colors } from '@/constants/theme';
import { API_BASE, api } from '@/lib/api';
import { assetUrl, formatCount } from '@/lib/format';
import type { Paged, PostItem, UserBrief } from '@/lib/types';

/** 缩略图地址：后端静态目录拼 API_BASE，/img/ 走前端 public */
function thumbUri(file?: string | null): string | null {
  const u = assetUrl(file);
  if (!u) return null;
  if (u.startsWith('/img/')) return u;
  return u.startsWith('http') ? u : `${API_BASE}${u}`;
}

/**
 * 参照 INS 关注列表的悬停预览框（布局/尺寸对齐参考图）：
 * 头部名字·简介·头像 → 帖子/粉丝/已关注 统计三列 → 3 张铺满的大方图 → 发消息 / 关注 双按钮。
 */
export function UserHoverCard({
  user,
  followed,
  closing,
  onToggleFollow,
  onMessage,
  onEnter,
  onLeave,
  onOpen,
  onHeight,
}: {
  user: UserBrief;
  followed: boolean;
  /** 收起中：换 testID 触发退出动画，期间不再响应鼠标 */
  closing?: boolean;
  onToggleFollow: () => void;
  onMessage?: () => void;
  onEnter?: () => void;
  onLeave?: () => void;
  onOpen?: () => void;
  /** 上报实际高度：没有内容时卡片会矮一大截，外层据此重新算定位 */
  onHeight?: (h: number) => void;
}) {
  const [thumbs, setThumbs] = useState<PostItem[]>([]);
  const [postTotal, setPostTotal] = useState(0);

  useEffect(() => {
    const cached = HOVER_PREVIEW_CACHE.get(user.id);
    if (cached && cached.expiresAt > Date.now()) {
      setThumbs(cached.list);
      setPostTotal(cached.total);
      return;
    }
    let alive = true;
    api.get<Paged<PostItem>>('/api/posts', { author: user.id, size: 3 })
      .then((r) => {
        if (!alive) return;
        const list = r?.list ?? [];
        const total = r?.total ?? list.length;
        if (HOVER_PREVIEW_CACHE.size >= 100) HOVER_PREVIEW_CACHE.clear();
        HOVER_PREVIEW_CACHE.set(user.id, { list, total, expiresAt: Date.now() + 60_000 });
        setThumbs(list);
        setPostTotal(total);
      })
      .catch(() => { if (alive) { setThumbs([]); setPostTotal(0); } });
    return () => { alive = false; };
  }, [user.id]);

  const hoverProps = Platform.OS === 'web' ? { onMouseEnter: onEnter, onMouseLeave: onLeave } : {};
  const stats = [
    { n: postTotal, label: '帖子' },
    { n: user.followers ?? 0, label: '粉丝' },
    { n: user.following ?? 0, label: '已关注' },
  ];

  return (
    <View
      testID={closing ? 'user-hover-card-closing' : 'user-hover-card'}
      style={styles.card}
      onLayout={(e) => onHeight?.(e.nativeEvent.layout.height)}
      {...hoverProps}>
      <View style={styles.top}>
        <View style={styles.info}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>{user.name}</Text>
            {user.verified ? <BadgeCheck size={15} strokeWidth={2.2} color="#3897f0" /> : null}
          </View>
          <Text style={styles.bio} numberOfLines={1}>
            {user.bio || [user.role, user.city].filter(Boolean).join(' · ') || ''}
          </Text>
        </View>
        <Pressable onPress={onOpen}>
          <Avatar name={user.name} hue={user.hue} avatar={user.avatar} size={54} />
        </Pressable>
      </View>

      {/* INS 同款统计三列：数字在上、标签在下，等宽居中 */}
      <View style={styles.stats}>
        {stats.map((s) => (
          <View key={s.label} style={styles.statItem}>
            <Text style={styles.statNum}>{formatCount(s.n)}</Text>
            <Text style={styles.statLabel}>{s.label}</Text>
          </View>
        ))}
      </View>

      {thumbs.length ? (
        <View style={styles.thumbs}>
          {thumbs.map((t) => {
            const uri = thumbUri(t.images?.[0] ?? t.image ?? t.attachment?.track?.cover);
            return (
              <Pressable key={t.id} onPress={onOpen} style={styles.thumb}>
                {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : (
        /* 没发过图文/视频：用同高的浅色条占住，卡片高度和有内容时接近 */
        <View style={styles.noContent}>
          <Text style={styles.noContentText}>还没有发过内容</Text>
        </View>
      )}

      <View style={styles.actions}>
        <Pressable onPress={onMessage} style={styles.message}>
          <Send size={14} color={colors.hoverMessageFg} strokeWidth={2.2} />
          <Text style={styles.messageText}>发消息</Text>
        </Pressable>
        <Pressable
          onPress={onToggleFollow}
          style={[styles.follow, followed && styles.followOn]}>
          <Text style={[styles.followText, followed && styles.followTextOn]}>
            {followed ? '已关注' : '关注'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const HOVER_PREVIEW_CACHE = new Map<number, { list: PostItem[]; total: number; expiresAt: number }>();

const styles = StyleSheet.create({
  /* 卡片整体加大到 380（参照 INS 预览框相对弹窗的比例），内边距收小让图片更铺满 */
  card: {
    width: 380, padding: 16, borderRadius: 14, backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    gap: 12, zIndex: 20,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 20px 48px rgba(0,0,0,0.6)' } as any) : null),
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  info: { flex: 1, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  name: { fontSize: 17, fontWeight: '700', color: colors.foreground },
  bio: { fontSize: 13, color: colors.mutedForeground },
  stats: { flexDirection: 'row', alignItems: 'center', paddingVertical: 2 },
  statItem: { flex: 1, alignItems: 'center', gap: 2 },
  statNum: { fontSize: 16, fontWeight: '700', color: colors.foreground },
  statLabel: { fontSize: 12.5, color: colors.mutedForeground },
  thumbs: { flexDirection: 'row', gap: 4 },
  /* 112×112 大方图：三张正好铺满 380 宽卡片的内容区（380-32-8=340≈3×112+8） */
  thumb: { width: 112, aspectRatio: 1, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.accent },
  noContent: {
    height: 112, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.accent, borderRadius: 4,
  },
  noContentText: { fontSize: 12.5, color: colors.mutedForeground },
  actions: { flexDirection: 'row', gap: 8 },
  /* 纯黑白按钮，与右栏推荐关注的悬停卡同款：发消息深底白字描边，关注白底黑字（已关注翻转） */
  message: {
    flex: 1, height: 38, borderRadius: 999, backgroundColor: colors.hoverMessageBg,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hoverMessageBorder,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  messageText: { fontSize: 13.5, fontWeight: '600', color: colors.hoverMessageFg },
  follow: {
    flex: 1, height: 38, borderRadius: 999, backgroundColor: colors.hoverFollowBg,
    alignItems: 'center', justifyContent: 'center',
  },
  followOn: {
    backgroundColor: colors.hoverFollowOnBg,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hoverFollowOnBorder,
  },
  followText: { fontSize: 13.5, fontWeight: '700', color: colors.hoverFollowFg },
  followTextOn: { color: colors.hoverFollowOnFg },
});
