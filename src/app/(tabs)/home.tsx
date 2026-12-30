import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight, ImagePlus, Music2, Tags } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { PostCard } from '@/components/post-card';
import { EmptyView, ErrorView, FootLoading } from '@/components/feedback';
import { StoryViewerModal } from '@/components/story-viewer';
import { colors, radius, space } from '@/constants/theme';
import { useComposer } from '@/lib/composer';
import { useSession } from '@/lib/session';
import { readLocalPrefs } from '@/lib/settings';
import type { PostItem, StoryItem, UserProfile } from '@/lib/types';
import { usePaged, useResource } from '@/lib/use-paged';
import { useBreakpoint } from '@/lib/use-breakpoint';

type FeedTab = 'for-you' | 'following';

const RING_SIZE = 68;
const RING_AVATAR = 56;

/** 纯黑白单色「日常动态」头像环 + 内圈留底色呼吸间隙 */
function StoryRing({ name, hue, avatar }: { name: string; hue: number; avatar?: string | null }) {
  return (
    <View style={styles.storyRingWrap}>
      <View style={styles.storyInner}>
        <Avatar name={name} hue={hue} avatar={avatar} size={RING_AVATAR} />
      </View>
    </View>
  );
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { wide, centerMaxWidth } = useBreakpoint();
  const { openComposer } = useComposer();
  const { userId } = useSession();
  const [tab, setTab] = useState<FeedTab>(() =>
    readLocalPrefs().defaultHomeTab === 'following' ? 'following' : 'for-you',
  );

  // 日常动态横滑：记录滚动位置/视口与内容宽度，决定箭头显示与点击滚动量
  const storiesRef = useRef<ScrollViewInstance>(null);
  const [storyScroll, setStoryScroll] = useState({ x: 0, viewport: 0, content: 0 });

  const onStoryScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    setStoryScroll({ x: contentOffset.x, viewport: layoutMeasurement.width, content: contentSize.width });
  }, []);
  const onStoryLayout = useCallback((e: LayoutChangeEvent) => {
    setStoryScroll((s) => ({ ...s, viewport: e.nativeEvent.layout.width }));
  }, []);
  const onStoryContentSize = useCallback((w: number) => {
    setStoryScroll((s) => ({ ...s, content: w }));
  }, []);
  const canStoryLeft = storyScroll.x > 1;
  const canStoryRight = storyScroll.viewport > 0 && storyScroll.x + storyScroll.viewport < storyScroll.content - 1;
  const scrollStories = useCallback((dir: -1 | 1) => {
    const { x, viewport } = storyScroll;
    const step = Math.max(viewport * 0.8, 200);
    storiesRef.current?.scrollTo({ x: Math.max(0, x + dir * step), animated: true });
  }, [storyScroll]);

  const me = useResource<UserProfile>(userId != null ? `/api/users/${userId}` : null);
  const storyFeed = useResource<StoryItem[]>('/api/stories/feed?limit=100', { refreshOnBump: true });
  const [viewingStories, setViewingStories] = useState<StoryItem[] | null>(null);
  const storyAuthors = useMemo(() => {
    const map = new Map<number, { user: { id: number; name: string; handle: string; hue: number; avatar?: string | null }; items: StoryItem[] }>();
    for (const s of storyFeed.data ?? []) {
      const a = s.author;
      if (!a) continue;
      const entry = map.get(s.userId) ?? { user: a, items: [] };
      entry.items.push(s);
      map.set(s.userId, entry);
    }
    return Array.from(map.values());
  }, [storyFeed.data]);
  const feed = usePaged<PostItem>('/api/posts', {
    entryType: 'home',
    ...(tab === 'following' ? { following: true } : {}),
  }, 10);
  const mounted = useRef(false);

  // 切回首页时自动刷新（发帖/上传已由 usePaged 内置订阅 bumpRefresh 实时刷新）
  useFocusEffect(
    useCallback(() => {
      if (!mounted.current) {
        mounted.current = true;
        return;
      }
      feed.refresh();
    }, [feed.refresh]),
  );

  return (
    <View style={[styles.screen, wide && { width: '100%', maxWidth: centerMaxWidth, alignSelf: 'center' }]}>
      {/* 顶部双 Tab：左侧推荐、右侧关注（去掉标题与副标题） */}
      <View style={[styles.tabs, { paddingTop: wide ? 8 : insets.top + 4 }]}>
        <Pressable testID="home-tab" onPress={() => setTab('for-you')} style={styles.tab}>
          <Text style={[styles.tabText, tab === 'for-you' && styles.tabActive]}>推荐</Text>
          {tab === 'for-you' && <View style={styles.tabBar} />}
        </Pressable>
        <Pressable testID="home-tab" onPress={() => setTab('following')} style={styles.tab}>
          <Text style={[styles.tabText, tab === 'following' && styles.tabActive]}>关注</Text>
          {tab === 'following' && <View style={styles.tabBar} />}
        </Pressable>
      </View>

      <FlatList
        showsVerticalScrollIndicator={false}
        data={feed.items}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => <PostCard post={item} standalone />}
        onEndReached={feed.loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={feed.refreshing}
            onRefresh={feed.refresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.elevated}
          />
        }
        ListHeaderComponent={
          <View>
            {/* 发帖入口 */}
            <View style={styles.composer}>
              <Avatar
                name={me.data?.name ?? '我'}
                hue={me.data?.hue ?? 122}
                avatar={me.data?.avatar}
                size={40}
              />
              <Pressable onPress={() => openComposer('post')} style={styles.composerPrompt}>
                <Text style={styles.composerText} numberOfLines={1}>地下发生了什么？</Text>
              </Pressable>
              <Pressable testID="uc-home-composer-icon" onPress={() => openComposer('post')} style={styles.composerIconBtn} hitSlop={4}>
                <ImagePlus size={20} strokeWidth={1.85} color={colors.foreground} />
              </Pressable>
              <Pressable testID="uc-home-composer-icon" onPress={() => openComposer('post', { tag: '求反馈' })} style={styles.composerIconBtn} hitSlop={4}>
                <Tags size={20} strokeWidth={1.85} color={colors.foreground} />
              </Pressable>
              <Pressable testID="uc-home-composer-icon" onPress={() => openComposer('upload')} style={styles.composerIconBtn} hitSlop={4}>
                <Music2 size={20} strokeWidth={1.85} color={colors.foreground} />
              </Pressable>
              <Pressable onPress={() => openComposer('post')} style={styles.postBtn}>
                <Text style={styles.postBtnText}>新建</Text>
              </Pressable>
            </View>

            {/* 日常动态：真实发布过日常的用户（点击直接打开 StoryViewerModal） */}
            {storyAuthors.length > 0 && (
              <View style={styles.storiesBlock}>
                <View style={styles.storiesWrap} onLayout={onStoryLayout}>
                  <ScrollView
                    ref={storiesRef}
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.stories}
                    onScroll={onStoryScroll}
                    onContentSizeChange={onStoryContentSize}
                    scrollEventThrottle={16}
                  >
                    {storyAuthors.map(({ user: u, items }) => (
                      <Pressable key={u.id} onPress={() => setViewingStories(items)} style={styles.story}>
                        <StoryRing name={u.name} hue={u.hue} avatar={u.avatar} />
                        <Text style={styles.storyName} numberOfLines={1}>{u.name}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                  {canStoryLeft && (
                    <Pressable
                      onPress={() => scrollStories(-1)}
                      style={[styles.storyArrow, styles.storyArrowLeft]}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="向左滚动日常动态"
                    >
                      <ChevronLeft size={16} color={colors.strong} strokeWidth={2.4} />
                    </Pressable>
                  )}
                  {canStoryRight && (
                    <Pressable
                      onPress={() => scrollStories(1)}
                      style={[styles.storyArrow, styles.storyArrowRight]}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="向右滚动日常动态"
                    >
                      <ChevronRight size={16} color={colors.strong} strokeWidth={2.4} />
                    </Pressable>
                  )}
                </View>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          feed.error ? (
            <ErrorView message={feed.error} onRetry={feed.refresh} />
          ) : feed.loading ? undefined : (
            <EmptyView text={tab === 'following' ? '关注流还是空的，去发现页关注几个音乐人' : '还没有帖子'} />
          )
        }
        ListFooterComponent={
          <FootLoading loading={feed.loadingMore} hasMore={feed.hasMore} count={feed.items.length} />
        }
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
      />

      <StoryViewerModal
        visible={Boolean(viewingStories)}
        stories={viewingStories ?? []}
        isOwner={Boolean(viewingStories?.length && userId != null && viewingStories[0].userId === userId)}
        onClose={() => setViewingStories(null)}
        onDeleted={(deletedId) => {
          setViewingStories((prev) => (prev ? prev.filter((s) => s.id !== deletedId) : null));
          storyFeed.reload(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: 12,
  },
  tab: {
    flex: 1,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  tabText: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.mutedForeground },
  tabActive: { color: colors.strong },
  tabBar: { position: 'absolute', bottom: 0, width: 56, height: 2, backgroundColor: colors.primary, borderRadius: 1 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: space.lg,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(0,0,0,0.03)' } as any) : null),
  },
  composerPrompt: {
    flex: 1,
    minWidth: 0,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  composerText: { fontSize: 14, lineHeight: 20, color: colors.mutedForeground },
  composerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  postBtn: { height: 34, paddingHorizontal: 18, borderRadius: radius.full, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  postBtnText: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.primaryForeground },
  /** 日常动态条：独立纯白卡片浮于浅灰画布之上 */
  storiesBlock: {
    marginHorizontal: space.lg,
    marginBottom: 12,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(0,0,0,0.03)' } as any) : null),
  },
  storiesWrap: { position: 'relative' },
  stories: { paddingHorizontal: 14 },
  storyArrow: {
    position: 'absolute',
    top: (RING_SIZE + 8) / 2 - 14,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.menuBg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 2px 8px rgba(0,0,0,0.16)' } as any) : null),
  },
  storyArrowLeft: { left: 6 },
  storyArrowRight: { right: 6 },
  story: { width: 76, alignItems: 'center', marginRight: 10 },
  storyRingWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** 内圈垫一层卡片底色，让单色环和头像之间留出呼吸位 */
  storyInner: { padding: 3, borderRadius: 999, backgroundColor: colors.card },
  storyName: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: colors.foreground, marginTop: 6 },
});
