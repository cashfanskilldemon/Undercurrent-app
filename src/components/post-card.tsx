import { useRouter } from 'expo-router';
import { BadgeCheck, Folder, Lock, MapPin } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { ActionBar } from '@/components/action-bar';
import { Avatar } from '@/components/avatar';
import { EditPostModal } from '@/components/edit-modals';
import { EmbeddedTrackCard } from '@/components/embedded-track-card';
import { ForwardPostModal } from '@/components/forward-post-modal';
import { ReportModal } from '@/components/moderation-modals';
import { PollCard } from '@/components/poll-card';
import { PostMedia } from '@/components/post-media';
import { PostMenu } from '@/components/post-menu';
import { SaveFolderPickerModal, showActionToast } from '@/components/save-folder-modal';
import { colors, radius, space, type } from '@/constants/theme';
import { relativeTime } from '@/lib/format';
import { bumpRefresh } from '@/lib/refresh';
import { useSession } from '@/lib/session';
import type { PostItem } from '@/lib/types';
import { usePostActions } from '@/lib/use-post-actions';

export function PostCard({
  post,
  folderLabel,
  currentFolderId = 0,
  editorial = false,
  standalone = false,
  onFolderChanged,
  onSavedChange,
}: {
  post: PostItem;
  folderLabel?: string;
  currentFolderId?: number;
  /** 个人主页「文字」/「收藏」等长文阅读场景：更舒展的行高、留白与标签排布 */
  editorial?: boolean;
  /** 首页卡片模式：纯白卡片浮于浅灰画布上（不设 overflow:hidden 以免裁切更多菜单） */
  standalone?: boolean;
  onFolderChanged?: (folderId: number) => void;
  onSavedChange?: (saved: boolean) => void;
}) {
  const router = useRouter();
  const { userId } = useSession();
  const { liked, likes, saved, toggleLike, toggleSave } = usePostActions(post, onSavedChange);
  const [reposts, setReposts] = useState(post.reposts);
  const [forwardOpen, setForwardOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const [localFolderId, setLocalFolderId] = useState(currentFolderId);
  const [localPost, setLocalPost] = useState(post);
  const isMine = userId != null && post.author.id === userId;
  const track = localPost.attachment?.track;
  const hideNums = Boolean(localPost.hideCounts) && localPost.author.id !== userId;

  useEffect(() => {
    setLocalPost(post);
    setReposts(post.reposts);
  }, [post]);

  useEffect(() => {
    setLocalFolderId(currentFolderId);
  }, [currentFolderId]);

  const handleActionSave = () => {
    const wasSaved = saved;
    toggleSave();
    if (!wasSaved) {
      showActionToast('已收藏到「收藏夹」', '更改分类', () => setFolderOpen(true));
    }
  };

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
      style={({ pressed }) => [
        styles.card,
        editorial && styles.cardEditorial,
        standalone && styles.cardStandalone,
        menuOpen && styles.cardMenuOpen,
        pressed && styles.pressed,
      ]}>
      <Pressable
        onPress={openAuthor}
        hitSlop={4}
        style={Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : undefined}>
        <Avatar name={post.author.name} hue={post.author.hue} avatar={post.author.avatar} size={42} />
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
            {folderLabel ? (
              <Pressable
                hitSlop={4}
                onPress={(e) => {
                  e?.stopPropagation?.();
                  setFolderOpen(true);
                }}
                style={styles.folderPill}>
                <Folder size={10} strokeWidth={2} color={colors.mutedForeground} />
                <Text style={styles.badgeText} numberOfLines={1}>{folderLabel}</Text>
              </Pressable>
            ) : null}
            <PostMenu
              post={localPost}
              isMine={isMine}
              saved={saved}
              onToggleSave={toggleSave}
              onChooseFolder={() => setFolderOpen(true)}
              onEdit={() => setEditOpen(true)}
              onReport={() => setReportOpen(true)}
              onOpenChange={setMenuOpen}
            />
          </View>
        </View>

        {localPost.body ? (
          <Text
            style={[styles.body, editorial && styles.bodyEditorial]}
            numberOfLines={editorial ? undefined : 12}>
            {localPost.body}
          </Text>
        ) : null}

        {localPost.tags.length ? (
          <View style={[styles.tags, editorial && styles.tagsEditorial]}>
            {localPost.tags.map((t) => (
              <Pressable
                key={t}
                hitSlop={4}
                style={editorial ? styles.tagPill : undefined}
                onPress={(e) => {
                  e?.stopPropagation?.();
                  router.push(`/?tag=${encodeURIComponent(t)}` as any);
                }}>
                <Text style={[styles.tag, editorial && styles.tagEditorial]}>#{t}</Text>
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
          onSave={handleActionSave}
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
      <SaveFolderPickerModal
        postId={folderOpen ? localPost.id : null}
        currentFolderId={localFolderId}
        onClose={() => setFolderOpen(false)}
        onMoved={(fid) => {
          setLocalFolderId(fid);
          onFolderChanged?.(fid);
        }}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  cardEditorial: {
    gap: 14,
    paddingHorizontal: 0,
    paddingVertical: 24,
  },
  cardStandalone: {
    marginHorizontal: space.lg,
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.card,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(0,0,0,0.03)' } as any) : null),
  },
  pressed: { backgroundColor: colors.elevated },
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
  folderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 160,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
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
  bodyEditorial: {
    fontSize: 15.5,
    lineHeight: 27,
    letterSpacing: 0.25,
    marginTop: 8,
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  tagsEditorial: { gap: 8, marginTop: 14, marginBottom: 4 },
  tagPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  tag: { fontSize: 13, lineHeight: 18, color: colors.primary },
  tagEditorial: { fontSize: 12, lineHeight: 16, fontWeight: '500', color: colors.mutedForeground },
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
});
