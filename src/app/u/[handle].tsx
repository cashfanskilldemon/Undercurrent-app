import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, BadgeCheck } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ErrorView } from '@/components/feedback';
import { PostGridTile } from '@/components/post-grid';
import { colors } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatCount } from '@/lib/format';
import type { Paged, PostItem, UserProfile } from '@/lib/types';
import { useResource } from '@/lib/use-paged';

/** 他人主页：从粉丝 / 关注 / 悬停卡跳进来 */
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
          <View style={[styles.profile, { paddingTop: 18 }]}>
            <Avatar
              name={profile.data?.name ?? ''}
              hue={profile.data?.hue ?? 122}
              avatar={profile.data?.avatar}
              size={96}
            />
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>{profile.data?.name ?? ''}</Text>
              {profile.data?.verified ? (
                <BadgeCheck size={18} color={colors.primary} strokeWidth={2} />
              ) : null}
            </View>
            <Text style={styles.handle}>@{profile.data?.handle ?? handle}</Text>
            {profile.data?.bio ? <Text style={styles.bio}>{profile.data.bio}</Text> : null}
            {profile.data?.city || profile.data?.role ? (
              <Text style={styles.meta}>
                {[profile.data?.role, profile.data?.city].filter(Boolean).join(' · ')}
              </Text>
            ) : null}

            <View style={styles.stats}>
              <Stat num={profile.data?.posts ?? 0} label="帖子" />
              <Stat num={profile.data?.followers ?? 0} label="粉丝" />
              <Stat num={profile.data?.following ?? 0} label="关注" />
            </View>

            <Pressable
              onPress={toggle}
              style={({ pressed }) => [styles.followBtn, isFollowing && styles.followBtnOn, pressed && { opacity: 0.8 }]}>
              <Text style={[styles.followText, isFollowing && styles.followTextOn]}>
                {isFollowing ? '已关注' : '关注'}
              </Text>
            </Pressable>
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

function Stat({ num, label }: { num: number; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statNum}>{formatCount(num)}</Text>
      <Text style={styles.statLabel}>{' ' + label}</Text>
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
  profile: { alignItems: 'center', paddingHorizontal: 24, paddingBottom: 16, gap: 6 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  name: { fontSize: 19, fontWeight: '700', color: colors.foreground },
  handle: { fontSize: 13.5, color: colors.mutedForeground },
  bio: { fontSize: 13.5, lineHeight: 19, color: colors.foreground, textAlign: 'center', marginTop: 4 },
  meta: { fontSize: 12.5, color: colors.mutedForeground },
  stats: { flexDirection: 'row', gap: 28, marginTop: 12 },
  stat: { flexDirection: 'row', alignItems: 'baseline' },
  statNum: { fontSize: 14, fontWeight: '700', color: colors.foreground },
  statLabel: { fontSize: 13, color: colors.mutedForeground },
  followBtn: {
    marginTop: 14, minWidth: 132, height: 36, paddingHorizontal: 22, borderRadius: 999,
    backgroundColor: colors.foreground, alignItems: 'center', justifyContent: 'center',
  },
  followBtnOn: { backgroundColor: colors.accent },
  followText: { fontSize: 13.5, fontWeight: '700', color: colors.background },
  followTextOn: { color: colors.foreground },
  empty: { textAlign: 'center', paddingVertical: 48, fontSize: 13, color: colors.mutedForeground },
});
