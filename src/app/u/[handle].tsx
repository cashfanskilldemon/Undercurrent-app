import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, BadgeCheck, LayoutGrid, Send } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ErrorView } from '@/components/feedback';
import { PostGridTile } from '@/components/post-grid';
import { colors } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatCount } from '@/lib/format';
import type { Paged, PostItem, UserProfile } from '@/lib/types';
import { useResource } from '@/lib/use-paged';

/**
 * 他人主页：头部参照 INS —— 头像在左，右侧名字 / @账号 / 帖子·粉丝·关注统计 / 简介，
 * 下面「关注 + 发消息」双按钮；网格三列方形、从左往右、约 2px 缝隙。
 */
export default function UserProfileScreen() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const profile = useResource<UserProfile>(handle ? `/api/users/by-handle/${handle}` : null);
  const uid = profile.data?.id;
  const feed = useResource<Paged<PostItem>>(uid ? `/api/posts?author=${uid}&size=30` : null);

  const [following, setFollowing] = useState<boolean | null>(null);
  const isFollowing = following ?? profile.data?.followed ?? false;

  const toggle = async () => {
    if (!uid) return;
    const next = !isFollowing;
    setFollowing(next);
    try {
      const r = await api.post<{ followed: boolean }>(`/api/users/${uid}/follow`);
      setFollowing(r.followed);
    } catch {
      setFollowing(!next);
    }
  };

  if (profile.error) return <ErrorView message={profile.error} onRetry={profile.reload} />;

  const posts = feed.data?.list ?? [];

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.push('/'))} hitSlop={10}>
          <ArrowLeft size={20} color={colors.foreground} strokeWidth={2} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {profile.data?.name ?? `@${handle ?? ''}`}
        </Text>
        <View style={{ width: 20 }} />
      </View>

      <FlatList
        data={posts}
        numColumns={3}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <PostGridTile post={item} onPress={() => router.push(`/post/${item.id}`)} />
        )}
        columnWrapperStyle={{ gap: 2 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.profile}>
            <View style={styles.identity}>
              <Avatar
                name={profile.data?.name ?? ''}
                hue={profile.data?.hue ?? 122}
                avatar={profile.data?.avatar}
                size={112}
              />
              <View style={styles.identityMain}>
                <View style={styles.nameRow}>
                  <Text style={styles.name} numberOfLines={1}>{profile.data?.name ?? ''}</Text>
                  {profile.data?.verified ? (
                    <BadgeCheck size={18} color="#3897f0" strokeWidth={2} />
                  ) : null}
                </View>
                <Text style={styles.handle}>@{profile.data?.handle ?? handle}</Text>
                <View style={styles.stats}>
                  <Stat num={profile.data?.posts ?? 0} label="帖子" />
                  <Stat num={profile.data?.followers ?? 0} label="粉丝" />
                  <Stat num={profile.data?.following ?? 0} label="关注" />
                </View>
                {profile.data?.bio ? <Text style={styles.bio}>{profile.data.bio}</Text> : null}
                {profile.data?.city || profile.data?.role ? (
                  <Text style={styles.meta}>
                    {[profile.data?.role, profile.data?.city].filter(Boolean).join(' · ')}
                  </Text>
                ) : null}
              </View>
            </View>

            {/* 双按钮参照 INS：未关注=白底黑字主按钮，已关注/发消息=深底白字细描边（高对比） */}
            <View style={styles.actions}>
              <Pressable
                onPress={toggle}
                style={({ pressed }) => [
                  styles.actionBtn,
                  !isFollowing && styles.actionBtnMain,
                  pressed && { opacity: 0.8 },
                ]}>
                <Text style={[styles.actionText, !isFollowing && styles.actionTextMain]}>
                  {isFollowing ? '已关注' : '关注'}
                </Text>
              </Pressable>
              <Pressable onPress={() => Alert.alert('消息', '私信功能还没接，先占个位')} style={styles.actionBtn}>
                <Send size={15} color={colors.hoverMessageFg} strokeWidth={2} />
                <Text style={styles.actionText}>发消息</Text>
              </Pressable>
            </View>

            {/* 单 tab：帖子网格图标 + 白色下划线，下面直接接网格 */}
            <View style={styles.tabs}>
              <View style={styles.tab}>
                <LayoutGrid size={20} color={colors.strong} strokeWidth={2} />
                <View style={styles.tabBar} />
              </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          profile.data && !feed.loading ? (
            <Text style={styles.empty}>还没有发过内容</Text>
          ) : undefined
        }
      />
    </View>
  );
}

/** INS 同款统计：数字粗体白 + 灰标签横排 */
function Stat({ num, label }: { num: number; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statNum}>{formatCount(num)}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 10, paddingHorizontal: 16, paddingBottom: 12,
  },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '700', color: colors.foreground },
  profile: { paddingHorizontal: 24, paddingTop: 20 },
  identity: { flexDirection: 'row', alignItems: 'flex-start', gap: 28 },
  identityMain: { flex: 1, gap: 7 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 21, fontWeight: '700', color: colors.strong },
  handle: { fontSize: 14, color: colors.mutedForeground },
  stats: { flexDirection: 'row', gap: 26, marginTop: 8 },
  stat: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  statNum: { fontSize: 16, fontWeight: '700', color: colors.strong, fontVariant: ['tabular-nums'] as const },
  statLabel: { fontSize: 14, color: colors.mutedForeground },
  bio: { fontSize: 14.5, lineHeight: 21, color: colors.strong, marginTop: 4 },
  meta: { fontSize: 13, color: colors.mutedForeground },
  actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  actionBtn: {
    flex: 1, height: 38, borderRadius: 8,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    backgroundColor: colors.hoverMessageBg,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hoverMessageBorder,
  },
  actionBtnMain: { backgroundColor: colors.hoverFollowBg, borderColor: colors.hoverFollowBg },
  actionText: { fontSize: 14, fontWeight: '600', color: colors.hoverMessageFg },
  actionTextMain: { fontSize: 14, fontWeight: '700', color: colors.hoverFollowFg },
  tabs: {
    marginTop: 18, alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  tab: { width: 160, height: 44, alignItems: 'center', justifyContent: 'center' },
  tabBar: { position: 'absolute', bottom: -1, width: 64, height: 2, backgroundColor: colors.strong },
  empty: { textAlign: 'center', paddingVertical: 48, fontSize: 13, color: colors.mutedForeground },
});
