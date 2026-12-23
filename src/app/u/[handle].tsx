import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  BadgeCheck,
  Disc3,
  Heart,
  LayoutGrid,
  Link2,
  MessageCircle,
  MoreHorizontal,
  Play,
  Send,
} from 'lucide-react-native';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ErrorView } from '@/components/feedback';
import { FollowListSheet } from '@/components/follow-list';
import { HighlightCircle } from '@/components/highlight-circle';
import { confirmDanger, ReportModal, useDismiss } from '@/components/moderation-modals';
import { PostGridTile } from '@/components/post-grid';
import { StoryViewerModal } from '@/components/story-viewer';
import { colors, hueColor, hueText, space } from '@/constants/theme';
import { API_BASE, api } from '@/lib/api';
import { assetUrl, formatCount } from '@/lib/format';
import { bumpRefresh } from '@/lib/refresh';
import { useSession } from '@/lib/session';
import type { Paged, PostItem, StoryItem, TrackItem, UserProfile } from '@/lib/types';
import { useBreakpoint } from '@/lib/use-breakpoint';
import { useResource } from '@/lib/use-paged';

type UserTab = 'posts' | 'tracks';

type GridItem =
  | { kind: 'post'; key: string; post: PostItem }
  | { kind: 'track'; key: string; track: TrackItem; hue: number }
  | { kind: 'spacer'; key: string };

function imageUri(file?: string | null): string | null {
  const u = assetUrl(file);
  if (!u) return null;
  if (u.startsWith('/img/')) return u;
  return u.startsWith('http') ? u : `${API_BASE}${u}`;
}

function TrackGridTile({ track, index, onPress }: { track: TrackItem; index: number; onPress: () => void }) {
  const [failed, setFailed] = useState(false);
  const cover = imageUri(track.cover);
  const hue = track.artist?.hue ?? 122;

  return (
    <Pressable
      testID="profile-tile"
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
      {cover && !failed ? (
        <Image
          source={{ uri: cover }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.tileFallback,
            { backgroundColor: hueColor(hue, 32, 22 + (index % 4) * 5) },
          ]}>
          <Text style={[styles.tileGlyph, { color: hueText(hue) }]}>
            {(track.title || '作').slice(0, 1)}
          </Text>
        </View>
      )}
      <View style={styles.trackBadge}>
        <Play size={12} color="#fff" strokeWidth={0} fill="#fff" />
      </View>
      {Platform.OS === 'web' ? (
        <View testID="profile-tile-overlay" style={styles.tileOverlay}>
          <View style={styles.tileStat}>
            <Heart size={15} color="#fff" strokeWidth={2} fill="#fff" />
            <Text style={styles.tileStatText}>{formatCount(track.likes)}</Text>
          </View>
          <View style={styles.tileStat}>
            <MessageCircle size={15} color="#fff" strokeWidth={2} fill="#fff" />
            <Text style={styles.tileStatText}>{formatCount(track.comments)}</Text>
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

function Stat({
  num,
  label,
  onPress,
}: {
  num: number;
  label: string;
  onPress?: () => void;
}) {
  const body = (
    <>
      <Text style={styles.statNum}>{formatCount(num)}</Text>
      <Text style={styles.statLabel}>{' ' + label}</Text>
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} style={styles.stat} hitSlop={4}>
      {body}
    </Pressable>
  ) : (
    <View style={styles.stat}>{body}</View>
  );
}

/**
 * 他人主页：与个人主页 /me 保持一致的 INS 风格布局 —— 居中 160px 大头像 + 资料统计 + 链接，
 * 下面居中的「关注 / 已关注 + 发消息」双按钮；「帖子 / 作品」切换 + 严格三列方形网格。
 */
export default function UserProfileScreen() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { wide } = useBreakpoint();

  const profile = useResource<UserProfile>(handle ? `/api/users/by-handle/${handle}` : null, { refreshOnBump: true });
  const uid = profile.data?.id;
  const feed = useResource<Paged<PostItem>>(uid ? `/api/posts?author=${uid}&size=30` : null, { refreshOnBump: true });
  const tracks = useResource<Paged<TrackItem>>(uid ? `/api/tracks?artistId=${uid}&size=50` : null, { refreshOnBump: true });
  const stories = useResource<StoryItem[]>(uid ? `/api/stories?userId=${uid}` : null, { refreshOnBump: true });

  const { userId } = useSession();
  const [tab, setTab] = useState<UserTab>('posts');
  const [following, setFollowing] = useState<boolean | null>(null);
  const [followSheet, setFollowSheet] = useState<'followers' | 'following' | null>(null);
  const [storyViewer, setStoryViewer] = useState<StoryItem[] | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const menuRef = useRef<any>(null);
  useDismiss(menuOpen, () => setMenuOpen(false), menuRef);
  const isFollowing = following ?? profile.data?.followed ?? false;
  const isSelf = userId != null && uid === userId;
  const isBlocked = Boolean(profile.data?.blocked);

  const toggle = async () => {
    if (!uid) return;
    const next = !isFollowing;
    setFollowing(next);
    try {
      const r = await api.post<{ followed: boolean }>(`/api/users/${uid}/follow`);
      setFollowing(r.followed);
      profile.reload(true);
    } catch {
      setFollowing(!next);
    }
  };

  if (profile.error) return <ErrorView message={profile.error} onRetry={profile.reload} />;

  const user = profile.data;
  const posts = feed.data?.list ?? [];
  const userTracks = tracks.data?.list ?? [];
  const userStories = stories.data ?? [];
  const groupMap = new Map<string, StoryItem[]>();
  for (const s of userStories) {
    const key = s.title || '日常';
    const list = groupMap.get(key) ?? [];
    list.push(s);
    groupMap.set(key, list);
  }
  const storyGroups = Array.from(groupMap.entries()).map(([title, items]) => ({ title, items }));

  const rawItems: GridItem[] =
    tab === 'tracks'
      ? userTracks.map((t) => ({ kind: 'track', key: `track-${t.id}`, track: t, hue: user?.hue ?? 122 }))
      : posts.map((p) => ({ kind: 'post', key: `post-${p.id}`, post: p }));

  // 补齐 3 的倍数占位列，确保只有 1~2 条时格子也保持 1/3 宽方形，不拉宽
  const rem = rawItems.length % 3;
  const gridItems: GridItem[] =
    rem === 0
      ? rawItems
      : [
          ...rawItems,
          ...Array.from({ length: 3 - rem }, (_, i) => ({
            kind: 'spacer' as const,
            key: `spacer-${i}`,
          })),
        ];

  const goBack = () => (router.canGoBack() ? router.back() : router.push('/'));
  const tabItems: { key: UserTab; label: string; Icon: typeof LayoutGrid }[] = [
    { key: 'posts', label: '帖子', Icon: LayoutGrid },
    { key: 'tracks', label: '作品', Icon: Disc3 },
  ];

  const loadingTab = tab === 'posts' ? profile.loading || feed.loading : profile.loading || tracks.loading;

  return (
    <View style={styles.screen}>
      {!wide ? (
        <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
          <Pressable onPress={goBack} hitSlop={10}>
            <ArrowLeft size={20} color={colors.foreground} strokeWidth={2} />
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {user?.name ?? `@${handle ?? ''}`}
          </Text>
          <View style={styles.headerSpacer} />
        </View>
      ) : (
        <Pressable onPress={goBack} hitSlop={10} style={styles.wideBack} accessibilityLabel="返回">
          <ArrowLeft size={20} color={colors.mutedForeground} strokeWidth={2} />
        </Pressable>
      )}

      <FlatList
        data={gridItems}
        numColumns={3}
        keyExtractor={(item) => item.key}
        renderItem={({ item, index }) =>
          item.kind === 'spacer' ? (
            <View style={styles.tileSpacer} />
          ) : item.kind === 'track' ? (
            <TrackGridTile track={item.track} index={index} onPress={() => router.push(`/track/${item.track.id}`)} />
          ) : (
            <PostGridTile
              post={item.post}
              index={index}
              onPress={() => router.push(`/post/${item.post.id}`)}
            />
          )
        }
        columnWrapperStyle={styles.tileRow}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View>
            <View style={[styles.profile, { paddingTop: wide ? 40 : 16 }]}>
              <View style={[styles.identity, !wide && styles.identityCompact]}>
                <Avatar
                  name={user?.name ?? ''}
                  hue={user?.hue ?? 122}
                  avatar={user?.avatar}
                  size={wide ? 160 : 96}
                />
                <View style={[styles.identityMain, !wide && styles.identityMainCompact]}>
                  <View style={styles.nameRow}>
                    <Text style={[styles.name, !wide && styles.nameCompact]} numberOfLines={1}>
                      {user?.name ?? ''}
                    </Text>
                    {user?.verified ? (
                      <BadgeCheck size={22} color="#3897f0" strokeWidth={2} />
                    ) : null}
                  </View>
                  <Text style={styles.handle}>@{user?.handle ?? handle}</Text>
                  <View style={styles.stats}>
                    <Stat num={user?.posts ?? 0} label="帖子" onPress={() => setTab('posts')} />
                    <Stat num={user?.followers ?? 0} label="粉丝" onPress={() => uid && setFollowSheet('followers')} />
                    <Stat num={user?.following ?? 0} label="关注" onPress={() => uid && setFollowSheet('following')} />
                  </View>
                  {user?.bio ? <Text style={styles.bio}>{user.bio}</Text> : null}
                  {user?.role || user?.city ? (
                    <Text style={styles.roleCity}>
                      {[user?.role, user?.city].filter(Boolean).join(' · ')}
                    </Text>
                  ) : null}
                  {user?.links?.map((link) => (
                    <Pressable
                      key={link.id}
                      onPress={() => Linking.openURL(link.url)}
                      style={styles.linkRow}
                      hitSlop={4}>
                      <Link2 size={14} color={colors.mutedForeground} />
                      <Text style={styles.linkText} numberOfLines={1}>
                        {link.title || link.url}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={[styles.actions, menuOpen && { zIndex: 50, position: 'relative' }]}>
                {isBlocked ? (
                  <Pressable
                    onPress={async () => {
                      if (!uid) return;
                      await api.delete(`/api/users/${uid}/block`);
                      bumpRefresh();
                      profile.reload(true);
                    }}
                    style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}>
                    <Text style={styles.actionText}>已拉黑 · 解除拉黑</Text>
                  </Pressable>
                ) : (
                  <>
                    <Pressable
                      onPress={toggle}
                      style={({ pressed }) => [
                        styles.actionBtn,
                        !isFollowing && styles.actionBtnMain,
                        pressed && styles.pressed,
                      ]}>
                      <Text style={[styles.actionText, !isFollowing && styles.actionTextMain]}>
                        {isFollowing ? '已关注' : '关注'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => router.push(`/messages?to=${encodeURIComponent(user?.handle ?? handle)}` as any)}
                      style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}>
                      <Send size={15} color={colors.foreground} strokeWidth={1.9} />
                      <Text style={styles.actionText}>发消息</Text>
                    </Pressable>
                  </>
                )}
                {!isSelf && uid ? (
                  <View ref={menuRef} style={{ position: 'relative', zIndex: 50 }}>
                    <Pressable
                      onPress={() => setMenuOpen((v) => !v)}
                      accessibilityLabel="更多操作"
                      style={[styles.actionBtn, { flexGrow: 0, width: 42, paddingHorizontal: 0 }]}>
                      <MoreHorizontal size={18} color={colors.foreground} />
                    </Pressable>
                    {menuOpen ? (
                      <View style={{ position: 'absolute', top: 44, right: 0, zIndex: 40, minWidth: 140, paddingVertical: 4, borderRadius: 12, backgroundColor: colors.menuBg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.menuBorder }}>
                        <Pressable style={{ paddingHorizontal: 14, paddingVertical: 9 }} onPress={() => { setMenuOpen(false); setReportOpen(true); }}>
                          <Text style={{ fontSize: 13.5, fontWeight: '500', color: colors.strong }}>举报用户</Text>
                        </Pressable>
                        <Pressable
                          style={{ paddingHorizontal: 14, paddingVertical: 9 }}
                          onPress={() => {
                            setMenuOpen(false);
                            if (isBlocked) {
                              void api.delete(`/api/users/${uid}/block`).then(() => { bumpRefresh(); profile.reload(true); });
                            } else {
                              confirmDanger('拉黑用户', `拉黑 @${user?.handle ?? handle} 后，双方将互相不可见且解除关注。`, async () => {
                                await api.post(`/api/users/${uid}/block`);
                                setFollowing(false);
                                bumpRefresh();
                                profile.reload(true);
                              });
                            }
                          }}>
                          <Text style={{ fontSize: 13.5, fontWeight: '500', color: colors.destructive }}>
                            {isBlocked ? '取消拉黑' : '拉黑用户'}
                          </Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
              {uid ? (
                <ReportModal visible={reportOpen} targetType="user" targetId={uid} label="用户" onClose={() => setReportOpen(false)} />
              ) : null}

              {storyGroups.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.highlights}
                  contentContainerStyle={styles.highlightsContent}>
                  {storyGroups.map((g) => {
                    const latest = g.items[g.items.length - 1];
                    const cover = latest?.mediaKind === 'image' ? latest.mediaUrl : user?.avatar;
                    return (
                      <HighlightCircle
                        key={g.title}
                        testID={`user-story-${g.title}`}
                        label={g.title}
                        name={user?.name ?? ''}
                        hue={user?.hue ?? 122}
                        cover={cover}
                        onPress={() => setStoryViewer(g.items)}
                      />
                    );
                  })}
                </ScrollView>
              ) : null}
            </View>

            <View style={styles.tabs}>
              {tabItems.map(({ key, label, Icon }) => (
                <Pressable
                  key={key}
                  testID={`profile-tab-${key}`}
                  onPress={() => setTab(key)}
                  style={styles.tab}>
                  <Icon
                    size={20}
                    strokeWidth={tab === key ? 2.2 : 1.8}
                    color={tab === key ? colors.strong : colors.mutedForeground}
                  />
                  <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
                  {tab === key ? <View style={styles.tabBar} /> : null}
                </Pressable>
              ))}
            </View>

            {rawItems.length === 0 ? (
              <View style={styles.empty}>
                {loadingTab ? (
                  <ActivityIndicator color={colors.mutedForeground} />
                ) : (
                  <Text style={styles.emptyText}>
                    {tab === 'posts' ? '还没有发过帖子' : '还没有上传作品'}
                  </Text>
                )}
              </View>
            ) : null}
          </View>
        }
      />

      {followSheet && uid ? (
        <FollowListSheet
          mode={followSheet}
          userId={uid}
          onClose={() => setFollowSheet(null)}
        />
      ) : null}

      <StoryViewerModal
        visible={Boolean(storyViewer)}
        stories={storyViewer ?? []}
        isOwner={false}
        onClose={() => setStoryViewer(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, position: 'relative' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: space.lg,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700', color: colors.foreground },
  headerSpacer: { width: 20 },
  wideBack: {
    position: 'absolute',
    top: 20,
    left: 16,
    zIndex: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profile: { paddingHorizontal: space.lg, alignItems: 'center' },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 40, justifyContent: 'center', maxWidth: '100%' },
  identityCompact: { gap: 20, width: '100%' },
  identityMain: { width: 360, maxWidth: '100%', gap: 4 },
  identityMainCompact: { flex: 1, width: undefined },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 26, lineHeight: 32, fontWeight: '700', color: colors.strong },
  nameCompact: { fontSize: 21, lineHeight: 26 },
  handle: { fontSize: 15, color: colors.mutedForeground },
  stats: { flexDirection: 'row', gap: 22, marginTop: 12 },
  stat: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  statNum: { fontSize: 17, fontWeight: '700', color: colors.strong, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 15, color: colors.mutedForeground },
  bio: { marginTop: 14, fontSize: 16, lineHeight: 24, color: colors.strong },
  roleCity: { marginTop: 6, fontSize: 14, color: colors.mutedForeground },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  linkText: { fontSize: 14, color: colors.foreground },
  actions: { flexDirection: 'row', gap: 10, marginTop: 24, width: '100%', maxWidth: 660 },
  actionBtn: {
    flex: 1,
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 8,
    backgroundColor: colors.border,
  },
  actionBtnMain: { backgroundColor: colors.primary },
  actionText: { fontSize: 14, fontWeight: '600', color: colors.foreground },
  actionTextMain: { fontSize: 14, fontWeight: '700', color: colors.primaryForeground },
  pressed: { opacity: 0.6 },
  highlights: { marginTop: 26, width: '100%', maxWidth: 660 },
  highlightsContent: { paddingHorizontal: 4 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, marginTop: 22 },
  tab: { flex: 1, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, position: 'relative' },
  tabText: { fontSize: 14, color: colors.mutedForeground },
  tabTextActive: { color: colors.strong, fontWeight: '700' },
  tabBar: { position: 'absolute', bottom: -1, left: '22%', width: '56%', height: 2, backgroundColor: colors.strong },
  tileRow: { gap: 3, paddingHorizontal: 1 },
  tile: { flex: 1, aspectRatio: 1, marginBottom: 3, backgroundColor: colors.accent, overflow: 'hidden' },
  tileSpacer: { flex: 1, aspectRatio: 1, marginBottom: 3 },
  tileFallback: { alignItems: 'center', justifyContent: 'center' },
  tileGlyph: { fontSize: 42, fontWeight: '700' },
  trackBadge: {
    position: 'absolute', right: 8, top: 8, width: 22, height: 22, borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center',
  },
  tileOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.42)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    opacity: 0,
  },
  tileStat: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  tileStatText: { fontSize: 14, fontWeight: '700', color: '#fff', fontVariant: ['tabular-nums'] },
  empty: { paddingVertical: 48, alignItems: 'center' },
  emptyText: { fontSize: 13, color: colors.mutedForeground },
});
