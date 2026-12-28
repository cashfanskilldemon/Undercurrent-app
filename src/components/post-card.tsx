import { useRouter } from 'expo-router';
import { BadgeCheck, Lock, MapPin, MoreHorizontal } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { ActionBar } from '@/components/action-bar';
import { Avatar } from '@/components/avatar';
import { EditPostModal } from '@/components/edit-modals';
import { EmbeddedTrackCard } from '@/components/embedded-track-card';
import { ForwardPostModal } from '@/components/forward-post-modal';
import { confirmDanger, ReportModal, useDismiss } from '@/components/moderation-modals';
import { PollCard } from '@/components/poll-card';
import { PostMedia } from '@/components/post-media';
import { colors, radius, space, type } from '@/constants/theme';
import { api } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { bumpRefresh } from '@/lib/refresh';
import { useSession } from '@/lib/session';
import type { PostItem } from '@/lib/types';
import { usePostActions } from '@/lib/use-post-actions';

export function PostCard({ post }: { post: PostItem }) {
  const router = useRouter();
  const { userId } = useSession();
  const { liked, likes, saved, toggleLike, toggleSave } = usePostActions(post);
  const [reposts, setReposts] = useState(post.reposts);
  const [forwardOpen, setForwardOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [localPost, setLocalPost] = useState(post);
  const menuRef = useRef<any>(null);
  useDismiss(menuOpen, () => setMenuOpen(false), menuRef);
  const isMine = userId != null && post.author.id === userId;
  const track = localPost.attachment?.track;
  const hideNums = Boolean(localPost.hideCounts) && localPost.author.id !== userId;

  useEffect(() => {
    setLocalPost(post);
    setReposts(post.reposts);
  }, [post]);

  const open = () => router.push(`/post/${post.id}`);
  const openAuthor = (e?: { stopPropagation?: () => void }) => {
    e?.stopPropagation?.();
    router.push(`/u/${post.author.handle}`);
  };
  const isScheduledFuture =
    Boolean(post.scheduledAt) && new Date(post.scheduledAt!.replace(' ', 'T')).getTime() > Date.now();

  const onShare = async () => {
    try {
      await Share.share({ message: `${post.author.name}：${post.body.slice(0, 60)}` });
    } catch {
      // 用户取消分享，不处理
    }
  };

  return (
    <Pressable
      onPress={open}
      style={({ pressed }) => [styles.card, menuOpen && styles.cardMenuOpen, pressed && styles.pressed]}>
      <Pressable
        onPress={openAuthor}
        hitSlop={4}
        style={Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : undefined}>
        <Avatar name={post.author.name} hue={post.author.hue} avatar={post.author.avatar} size={40} />
      </Pressable>

      <View style={[styles.main, menuOpen && styles.cardMenuOpen]}>
        <View style={[styles.head, menuOpen && styles.headMenuOpen]}>
          <Pressable
            onPress={openAuthor}
            hitSlop={4}
            style={Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : undefined}>
            <Text style={styles.name} numberOfLines={1}>
              {post.author.name}
            </Text>
          </Pressable>
          {post.author.verified ? (
            <BadgeCheck size={14} strokeWidth={2} color={colors.primary} />
          ) : null}
          {/* 参照 Threads：名字后面只跟时间，不再显示 @账号 */}
          <Text style={styles.meta}>{relativeTime(post.createdAt)}</Text>
          <View style={styles.badges}>
            {post.aiLabel ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>AI 生成</Text>
              </View>
            ) : null}
            {isScheduledFuture ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>定时</Text>
              </View>
            ) : null}
            {localPost.visibility && localPost.visibility !== 'public' ? (
              <View style={[styles.badge, { flexDirection: 'row', alignItems: 'center', gap: 3 }]}>
                <Lock size={10} color={colors.mutedForeground} />
                <Text style={styles.badgeText}>
                  {localPost.visibility === 'private' ? '私密' : localPost.visibility === 'followers' ? '粉丝可见' : localPost.visibility === 'mutual' ? '互关可见' : '屏蔽'}
                </Text>
              </View>
            ) : localPost.commentsDisabled ? (
              <View style={styles.badge}>
                <Lock size={10} color={colors.mutedForeground} />
              </View>
            ) : null}
            {localPost.pinned ? (
              <View style={styles.pin}>
                <Text style={styles.pinText}>置顶</Text>
              </View>
            ) : null}
            <View ref={menuRef} style={{ position: 'relative', zIndex: 50 }}>
              <Pressable
                hitSlop={6}
                accessibilityLabel="更多操作"
                onPress={(e) => {
                  e?.stopPropagation?.();
                  setMenuOpen((v) => !v);
                }}
                style={styles.moreBtn}>
                <MoreHorizontal size={16} color={colors.mutedForeground} />
              </Pressable>
              {menuOpen ? (
                <View style={styles.moreMenu}>
                  {isMine ? (
                    <>
                      <Pressable
                        style={styles.moreRow}
                        onPress={(e) => {
                          e?.stopPropagation?.();
                          setMenuOpen(false);
                          setEditOpen(true);
                        }}>
                        <Text style={styles.moreText}>编辑帖子</Text>
                      </Pressable>
                      <Pressable
                        style={styles.moreRow}
                        onPress={(e) => {
                          e?.stopPropagation?.();
                          setMenuOpen(false);
                          confirmDanger('删除帖子', '删除后无法恢复，确定删除这条帖子？', async () => {
                            await api.delete(`/api/posts/${localPost.id}`);
                            bumpRefresh();
                          });
                        }}>
                        <Text style={[styles.moreText, { color: colors.destructive }]}>删除帖子</Text>
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <Pressable
                        style={styles.moreRow}
                        onPress={(e) => {
                          e?.stopPropagation?.();
                          setMenuOpen(false);
                          setReportOpen(true);
                        }}>
                        <Text style={styles.moreText}>举报</Text>
                      </Pressable>
                      <Pressable
                        style={styles.moreRow}
                        onPress={(e) => {
                          e?.stopPropagation?.();
                          setMenuOpen(false);
                          confirmDanger('拉黑用户', `拉黑 @${localPost.author.handle} 后，双方将互相不可见且无法互动或私信。`, async () => {
                            await api.post(`/api/users/${localPost.author.id}/block`);
                            bumpRefresh();
                          });
                        }}>
                        <Text style={[styles.moreText, { color: colors.destructive }]}>拉黑 @{localPost.author.handle}</Text>
                      </Pressable>
                    </>
                  )}
                </View>
              ) : null}
            </View>
          </View>
        </View>

        {localPost.body ? (
          <Text style={styles.body} numberOfLines={12}>
            {localPost.body}
          </Text>
        ) : null}

        {localPost.tags.length ? (
          <View style={styles.tags}>
            {localPost.tags.map((t) => (
              <Pressable
                key={t}
                hitSlop={4}
                onPress={(e) => {
                  e?.stopPropagation?.();
                  router.push(`/?tag=${encodeURIComponent(t)}` as any);
                }}>
                <Text style={styles.tag}>#{t}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {localPost.place ? (
          <View style={styles.placeRow}>
            <MapPin size={12} color={colors.mutedForeground} />
            <Text style={styles.placeText} numberOfLines={1}>{localPost.place}</Text>
          </View>
        ) : null}

        <PostMedia post={localPost} />

        {post.pollId ? <PollCard postId={post.id} /> : null}

        {post.quotedPost ? (
          <Pressable
            testID="uc-quoted-post"
            onPress={(e) => {
              e?.stopPropagation?.();
              router.push(`/post/${post.quotedPost!.id}`);
            }}
            style={styles.quoteBox}>
            <Text style={styles.quoteAuthor} numberOfLines={1}>
              {post.quotedPost.authorName} · @{post.quotedPost.authorHandle}
            </Text>
            <Text style={styles.quoteBody} numberOfLines={3}>
              {post.quotedPost.body}
            </Text>
          </Pressable>
        ) : null}

        {track ? <EmbeddedTrackCard track={track} artist={post.author} /> : null}

        <ActionBar
          likes={hideNums ? 0 : likes}
          replies={hideNums ? 0 : post.repliesCount}
          reposts={hideNums ? 0 : reposts}
          liked={liked}
          saved={saved}
          onLike={toggleLike}
          onReply={open}
          onRepost={() => setForwardOpen(true)}
          onShare={onShare}
          onSave={toggleSave}
        />
      </View>
      <ForwardPostModal
        visible={forwardOpen}
        post={localPost}
        onClose={() => setForwardOpen(false)}
        onForwarded={(n) => setReposts((v) => v + n)}
      />
      <EditPostModal
        visible={editOpen}
        post={localPost}
        onClose={() => setEditOpen(false)}
        onSaved={(next) => {
          setLocalPost(next);
          bumpRefresh();
        }}
      />
      <ReportModal
        visible={reportOpen}
        targetType="post"
        targetId={localPost.id}
        label="帖子"
        onClose={() => setReportOpen(false)}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pressed: { backgroundColor: colors.card },
  cardMenuOpen: { zIndex: 50, position: 'relative' },
  main: { flex: 1, gap: 2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  headMenuOpen: { zIndex: 50, position: 'relative' },
  /** 名称：参照 Threads，白色半粗、比正文略大 */
  name: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: colors.strong, maxWidth: 180 },
  meta: { fontSize: 13.5, lineHeight: 18, color: colors.mutedForeground },
  badges: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 6 },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
  },
  badgeText: { ...type.caption, color: colors.mutedForeground },
  pin: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  pinText: { ...type.caption, color: colors.mutedForeground },
  /** 正文：参照 Threads，15px 常规字重 + 纯白，深色底上清晰不雾 */
  body: { ...type.body, fontSize: 15, lineHeight: 22, fontWeight: '400', color: colors.strong, marginTop: 3 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  tag: { fontSize: 13, lineHeight: 18, color: colors.primary },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  placeText: { fontSize: 12, color: colors.mutedForeground },
  quoteBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    gap: 3,
  },
  quoteAuthor: { fontSize: 12.5, fontWeight: '600', color: colors.strong },
  quoteBody: { fontSize: 13, lineHeight: 18, color: colors.foreground },
  moreBtn: {
    padding: 4,
    borderRadius: radius.full,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  moreMenu: {
    position: 'absolute',
    top: 24,
    right: 0,
    zIndex: 40,
    minWidth: 148,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: colors.menuBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.menuBorder,
  },
  moreRow: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  moreText: { fontSize: 13.5, fontWeight: '500', color: colors.strong },
});
