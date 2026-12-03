import { useEffect, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { BadgeCheck, UserRound } from 'lucide-react-native';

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
 * 鼠标停在用户 ID 上的预览卡（与「推荐关注」那一列同款）：
 * 名字 / handle / 简介 / 粉丝数 + 最近 3 条内容缩略 + 关注按钮，整卡可点进主页。
 */
export function UserHoverCard({
  user,
  followed,
  closing,
  onToggleFollow,
  onEnter,
  onLeave,
  onOpen,
}: {
  user: UserBrief;
  followed: boolean;
  /** 收起中：换 testID 触发退出动画，期间不再响应鼠标 */
  closing?: boolean;
  onToggleFollow: () => void;
  onEnter?: () => void;
  onLeave?: () => void;
  onOpen?: () => void;
}) {
  const [thumbs, setThumbs] = useState<PostItem[]>([]);

  useEffect(() => {
    let alive = true;
    api.get<Paged<PostItem>>('/api/posts', { author: user.id, size: 3 })
      .then((r) => { if (alive) setThumbs(r?.list ?? []); })
      .catch(() => { if (alive) setThumbs([]); });
    return () => { alive = false; };
  }, [user.id]);

  const hoverProps = Platform.OS === 'web' ? { onMouseEnter: onEnter, onMouseLeave: onLeave } : {};

  return (
    <View
      testID={closing ? 'user-hover-card-closing' : 'user-hover-card'}
      style={styles.card}
      {...hoverProps}>
      <View style={styles.top}>
        <Pressable onPress={onOpen} style={styles.info}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>{user.name}</Text>
            {user.verified ? <BadgeCheck size={15} strokeWidth={2.2} color={colors.primary} /> : null}
          </View>
          <Text style={styles.handle} numberOfLines={1}>@{user.handle}</Text>
          {user.city || user.role ? (
            <Text style={styles.bio} numberOfLines={2}>
              {[user.role, user.city].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
          <View style={styles.metaRow}>
            <UserRound size={13} color={colors.mutedForeground} />
            <Text style={styles.meta}>{formatCount(user.followers ?? 0)} 位粉丝</Text>
          </View>
        </Pressable>
        <Pressable onPress={onOpen}>
          <Avatar name={user.name} hue={user.hue} avatar={user.avatar} size={58} />
        </Pressable>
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
      ) : null}

      <Pressable
        onPress={onToggleFollow}
        style={[styles.follow, followed && styles.followOn]}>
        <Text style={[styles.followText, followed && styles.followTextOn]}>
          {followed ? '已关注' : '关注'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 300, padding: 18, borderRadius: 16, backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    gap: 12, zIndex: 20,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 20px 48px rgba(0,0,0,0.6)' } as any) : null),
  },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  info: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  name: { fontSize: 15.5, fontWeight: '700', color: colors.foreground },
  handle: { fontSize: 12.5, color: colors.mutedForeground },
  bio: { fontSize: 12.5, lineHeight: 18, color: colors.foreground, marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  meta: { fontSize: 12, color: colors.mutedForeground },
  thumbs: { flexDirection: 'row', gap: 4 },
  thumb: { flex: 1, aspectRatio: 1, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.accent },
  follow: {
    height: 34, borderRadius: 999, backgroundColor: colors.foreground,
    alignItems: 'center', justifyContent: 'center',
  },
  followOn: { backgroundColor: colors.accent },
  followText: { fontSize: 13, fontWeight: '700', color: colors.background },
  followTextOn: { color: colors.foreground },
});
