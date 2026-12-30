import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlignLeft,
  ArrowLeft,
  BadgeCheck,
  Disc3,
  LayoutGrid,
  Link2,
  MoreHorizontal,
  Send,
} from 'lucide-react-native';
import { createElement, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { AddToCollectionModal } from '@/components/collection-card';
import { ErrorView } from '@/components/feedback';
import { FollowListSheet } from '@/components/follow-list';
import { HighlightCircle } from '@/components/highlight-circle';
import { confirmDanger, ReportModal, useDismiss } from '@/components/moderation-modals';
import { PostCard } from '@/components/post-card';
import { PostGridTile, mediaUri } from '@/components/post-grid';
import { ProfileMusicSection } from '@/components/profile-music';
import { StoryViewerModal } from '@/components/story-viewer';
import { colors, space } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatCount } from '@/lib/format';
import { useAudioPlayer } from '@/lib/player';
import { bumpRefresh } from '@/lib/refresh';
import { useSession } from '@/lib/session';
import type { CollectionItem, Paged, PostItem, StoryItem, TrackItem, UserProfile } from '@/lib/types';
import { useBreakpoint } from '@/lib/use-breakpoint';
import { useResource } from '@/lib/use-paged';

type UserTab = 'media' | 'text' | 'music';

function isMediaPost(p: PostItem): boolean {
  return Boolean(p.image || (p.images && p.images.length > 0) || (p.videos && p.videos.length > 0));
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
  const { current: playingTrack } = useAudioPlayer();

  const profile = useResource<UserProfile>(handle ? `/api/users/by-handle/${handle}` : null, { refreshOnBump: true });
  const uid = profile.data?.id;
  const feed = useResource<Paged<PostItem>>(uid ? `/api/posts?author=${uid}&size=100` : null, { refreshOnBump: true });
  const tracks = useResource<Paged<TrackItem>>(uid ? `/api/tracks?artistId=${uid}&size=50` : null, { refreshOnBump: true });
  const albums = useResource<CollectionItem[]>(uid ? `/api/collections?ownerId=${uid}&kind=album&limit=30` : null, { refreshOnBump: true });
  const playlists = useResource<CollectionItem[]>(uid ? `/api/collections?ownerId=${uid}&kind=playlist&limit=30` : null, { refreshOnBump: true });
  const savedCols = useResource<CollectionItem[]>(uid ? `/api/collections?savedByUserId=${uid}&limit=30` : null, { refreshOnBump: true });
  const stories = useResource<StoryItem[]>(uid ? `/api/stories?userId=${uid}` : null, { refreshOnBump: true });

  const { userId } = useSession();
  const [tab, setTab] = useState<UserTab>('media');
  const [following, setFollowing] = useState<boolean | null>(null);
  const [followSheet, setFollowSheet] = useState<'followers' | 'following' | null>(null);
  const [storyViewer, setStoryViewer] = useState<StoryItem[] | null>(null);
  const [addTrackTarget, setAddTrackTarget] = useState<TrackItem | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const menuRef = useRef<any>(null);
  useDismiss(menuOpen, () => setMenuOpen(false), menuRef);
  const isFollowing = following ?? profile.data?.followed ?? false;
  const isSelf = userId != null && uid === userId;
  const isBlocked = Boolean(profile.data?.blocked);

  const posts = feed.data?.list ?? [];
  const mediaPosts = useMemo(() => posts.filter(isMediaPost), [posts]);
  const textPosts = useMemo(() => posts.filter((p) => !isMediaPost(p)), [posts]);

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
  const userTracks = tracks.data?.list ?? [];
  const userAlbums = albums.data ?? [];
  const userPlaylists = playlists.data ?? [];
  const userSavedCols = savedCols.data ?? [];
  const userStories = stories.data ?? [];
  const groupMap = new Map<string, StoryItem[]>();
  for (const s of userStories) {
    const key = s.title || '日常';
    const list = groupMap.get(key) ?? [];
    list.push(s);
    groupMap.set(key, list);
  }
  const storyGroups = Array.from(groupMap.entries()).map(([title, items]) => ({ title, items }));

  const goBack = () => (router.canGoBack() ? router.back() : router.push('/'));
  const tabItems: { key: UserTab; label: string; Icon: typeof LayoutGrid }[] = [
    { key: 'media', label: '图视频', Icon: LayoutGrid },
    { key: 'text', label: '文字', Icon: AlignLeft },
    { key: 'music', label: '音乐', Icon: Disc3 },
  ];

  const mediaRows: (PostItem | null)[][] = [];
  if (Platform.OS !== 'web') {
    for (let i = 0; i < mediaPosts.length; i += 3) {
      const row: (PostItem | null)[] = mediaPosts.slice(i, i + 3);
      while (row.length < 3) row.push(null);
      mediaRows.push(row);
    }
  }

  const bannerUri = mediaUri(user?.banner);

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
        <Pressable
          onPress={goBack}
          hitSlop={10}
          style={[styles.wideBack, bannerUri && styles.wideBackOnBanner]}
          accessibilityLabel="返回">
          <ArrowLeft size={20} color={bannerUri ? colors.strong : colors.mutedForeground} strokeWidth={2} />
        </Pressable>
      )}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + (playingTrack ? 104 : 44) }}>
        <View
          style={[
            styles.profile,
            bannerUri && styles.profileWithBanner,
            { paddingTop: wide ? 40 : 16 },
          ]}>
          {bannerUri ? (
            <>
              {Platform.OS === 'web'
                ? createElement('img', {
                    src: bannerUri,
                    alt: '',
                    style: {
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      objectPosition: 'center',
                      display: 'block',
                      pointerEvents: 'none',
                    },
                  })
                : <Image source={{ uri: bannerUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
              <View pointerEvents="none" style={styles.bannerScrim} />
            </>
          ) : null}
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
                <Stat num={user?.posts ?? 0} label="帖子" onPress={() => setTab('media')} />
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
              <View ref={menuRef} style={{ position: 'relative', zIndex: 50, alignSelf: 'center' }}>
                <Pressable
                  onPress={() => setMenuOpen((v) => !v)}
                  accessibilityLabel="更多操作"
                  style={[styles.actionBtn, { flex: 0, flexGrow: 0, flexShrink: 0, width: 42, paddingHorizontal: 0 }]}>
                  <MoreHorizontal size={18} color={colors.foreground} />
                </Pressable>
                {menuOpen ? (
                  <View style={{ position: 'absolute', top: 44, right: 0, zIndex: 40, minWidth: 140, paddingVertical: 4, borderRadius: 12, backgroundColor: colors.menuBg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.menuBorder }}>
                    <Pressable style={{ paddingHorizontal: 14, paddingVertical: 9 }} onPress={() => { setMenuOpen(false); setReportOpen(true); }}>
                      <Text style={{ fontSize: 13, lineHeight: 18, fontWeight: '500', color: colors.strong }}>举报用户</Text>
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
                      <Text style={{ fontSize: 13, lineHeight: 18, fontWeight: '500', color: colors.destructive }}>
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

        <View style={[styles.tabsOuter, bannerUri && styles.tabsOuterFlush]}>
          <View style={styles.tabs} accessibilityRole="tablist" accessibilityLabel="主页栏目">
            {tabItems.map(({ key, label, Icon }) => {
              const active = tab === key;
              return (
                <Pressable
                  key={key}
                  testID={`profile-tab-${key}`}
                  accessibilityRole="tab"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: active }}
                  {...(Platform.OS === 'web' ? ({ title: label } as any) : null)}
                  onPress={() => setTab(key)}
                  style={styles.tab}>
                  <Icon
                    size={22}
                    strokeWidth={active ? 2.15 : 1.7}
                    color={active ? colors.strong : colors.mutedForeground}
                  />
                  {active ? <View style={styles.tabBar} /> : null}
                </Pressable>
              );
            })}
          </View>
        </View>

        {tab === 'media' ? (
          mediaPosts.length === 0 ? (
            <View style={styles.empty}>
              {profile.loading || feed.loading ? (
                <ActivityIndicator color={colors.mutedForeground} />
              ) : (
                <Text style={styles.emptyText}>还没有发布过图片或视频动态</Text>
              )}
            </View>
          ) : Platform.OS === 'web' ? (
            <View testID="uc-profile-media-grid" style={styles.mediaGridWeb}>
              {mediaPosts.map((p, i) => (
                <PostGridTile
                  key={p.id}
                  post={p}
                  index={i}
                  aspectRatio={5 / 7}
                  onPress={() => router.push(`/post/${p.id}`)}
                />
              ))}
            </View>
          ) : (
            <View style={{ paddingTop: 8 }}>
              {mediaRows.map((row, ri) => (
                <View key={ri} style={styles.tileRow}>
                  {row.map((p, ci) =>
                    p ? (
                      <PostGridTile
                        key={p.id}
                        post={p}
                        index={ri * 3 + ci}
                        aspectRatio={5 / 7}
                        onPress={() => router.push(`/post/${p.id}`)}
                      />
                    ) : (
                      <View key={`sp-${ci}`} style={styles.tileSpacer} />
                    ),
                  )}
                </View>
              ))}
            </View>
          )
        ) : null}

        {tab === 'text' ? (
          <View style={styles.feedCol}>
            {textPosts.length === 0 ? (
              <View style={styles.empty}>
                {profile.loading || feed.loading ? (
                  <ActivityIndicator color={colors.mutedForeground} />
                ) : (
                  <Text style={styles.emptyText}>还没有发布过纯文字动态</Text>
                )}
              </View>
            ) : (
              textPosts.map((p) => <PostCard key={p.id} post={p} editorial />)
            )}
          </View>
        ) : null}

        {tab === 'music' ? (
          <ProfileMusicSection
            isSelf={false}
            wide={wide}
            tracks={userTracks}
            albums={userAlbums}
            playlists={userPlaylists}
            savedCollections={userSavedCols}
            loading={profile.loading || tracks.loading || albums.loading || playlists.loading || savedCols.loading}
            onAddTrackToCollection={(t) => (userId == null ? router.push('/login') : setAddTrackTarget(t))}
          />
        ) : null}
      </ScrollView>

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

      <AddToCollectionModal
        trackId={addTrackTarget?.id ?? null}
        trackTitle={addTrackTarget?.title}
        onClose={() => setAddTrackTarget(null)}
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
  wideBackOnBanner: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  profile: { paddingHorizontal: space.lg, alignItems: 'center', position: 'relative', overflow: 'hidden', width: '100%' },
  profileWithBanner: { paddingBottom: 24 },
  bannerScrim: {
    ...StyleSheet.absoluteFill,
    ...(Platform.OS === 'web'
      ? ({ backgroundImage: 'var(--uc-banner-scrim)' } as any)
      : { backgroundColor: 'rgba(0,0,0,0.45)' }),
  },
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
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 24, width: '100%', maxWidth: 660 },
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
  tabsOuter: {
    width: '100%',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    marginTop: 24,
  },
  tabsOuterFlush: { marginTop: 0 },
  tabs: {
    width: '100%',
    flexDirection: 'row',
    gap: 24,
    paddingHorizontal: space.lg,
  },
  tab: {
    flex: 1,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tabBar: {
    position: 'absolute',
    bottom: -1,
    width: 48,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.strong,
  },
  subPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
  },
  subPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  subPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  subPillText: { fontSize: 13, fontWeight: '600', color: colors.mutedForeground },
  subPillTextActive: { color: colors.primaryForeground },
  albumGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 20,
    paddingHorizontal: space.lg,
    paddingTop: 8,
    paddingBottom: 24,
  },
  tileRow: { gap: 2, paddingHorizontal: 8 },
  tile: { flex: 1, aspectRatio: 5 / 7, marginBottom: 2, backgroundColor: colors.accent, overflow: 'hidden' },
  tileSpacer: { flex: 1, aspectRatio: 5 / 7, marginBottom: 2 },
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
  emptyText: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  mediaGridWeb: { width: '100%' },
  feedCol: { width: '100%', maxWidth: 660 + space.lg * 2, alignSelf: 'center', paddingHorizontal: space.lg },
});
