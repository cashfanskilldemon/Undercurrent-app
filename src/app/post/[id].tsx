import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, ArrowUp, BadgeCheck, Heart, Lock, MapPin, Trash2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionBar } from '@/components/action-bar';
import { Avatar } from '@/components/avatar';
import { EditPostModal } from '@/components/edit-modals';
import { EmbeddedTrackCard } from '@/components/embedded-track-card';
import { ErrorView } from '@/components/feedback';
import { ForwardPostModal } from '@/components/forward-post-modal';
import { ReportModal } from '@/components/moderation-modals';
import { PollCard } from '@/components/poll-card';
import { PostMedia } from '@/components/post-media';
import { PostMenu } from '@/components/post-menu';
import { SaveFolderPickerModal, showActionToast } from '@/components/save-folder-modal';
import { colors, icon, radius, space, type } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatCount, relativeTime } from '@/lib/format';
import { useAudioPlayer } from '@/lib/player';
import { bumpRefresh } from '@/lib/refresh';
import { useSession } from '@/lib/session';
import { playCue } from '@/lib/sound';
import type { Reply, PostDetail } from '@/lib/types';
import { useBreakpoint } from '@/lib/use-breakpoint';
import { usePostActions } from '@/lib/use-post-actions';
import { useResource } from '@/lib/use-paged';

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useBreakpoint();
  const { current: playingTrack } = useAudioPlayer();
  const showInlineBack = Platform.OS !== 'web' || width < 900;
  const { userId } = useSession();
  const inputRef = useRef<any>(null);
  const { data, loading, error, reload } = useResource<PostDetail>(id ? `/api/posts/${id}` : null);
  const [replyText, setReplyText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: number; name: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [replyErr, setReplyErr] = useState<string | null>(null);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/home'));

  if (error) return <ErrorView message={error} onRetry={reload} />;
  if (!data) {
    return (
      <View style={styles.screen}>
        {showInlineBack ? (
          <View style={[styles.inlineBackBar, { paddingTop: Math.max(insets.top, 12) }]}>
            <Pressable onPress={goBack} style={styles.inlineBackBtn} hitSlop={8}>
              <ArrowLeft size={18} strokeWidth={2.1} color={colors.strong} />
              <Text style={styles.inlineBackText}>返回</Text>
            </Pressable>
          </View>
        ) : null}
        {/* 与正文等位置的极简骨架，避免「加载中」居中闪跳到顶部 */}
        {loading ? (
          <View style={styles.skeleton}>
            <View style={styles.authorRow}>
              <View style={styles.skelAvatar} />
              <View style={styles.skelLineShort} />
            </View>
            <View style={styles.skelLineFull} />
            <View style={styles.skelLineMid} />
          </View>
        ) : (
          <Text style={styles.empty}>没有找到这条帖子</Text>
        )}
      </View>
    );
  }

  const replyBlockedReason = data.replyBlockedReason ?? (data.commentsDisabled ? '作者已关闭评论' : null);

  const sendReply = async () => {
    const body = replyText.trim();
    if (!body || sending || !id || replyBlockedReason) return;
    setSending(true);
    setReplyErr(null);
    try {
      await api.post<Reply>(`/api/posts/${id}/replies`, {
        body,
        parentId: replyTo?.id ?? undefined,
      });
      setReplyText('');
      setReplyTo(null);
      bumpRefresh();
      reload();
    } catch (e) {
      setReplyErr(e instanceof Error ? e.message : '回复失败');
    } finally {
      setSending(false);
    }
  };

  const toggleReplyLike = async (replyId: number) => {
    if (!id) return;
    try {
      await api.post(`/api/posts/${id}/replies/${replyId}/like`);
      playCue('dynamic');
      reload(true);
    } catch (e) {
      setReplyErr(e instanceof Error ? e.message : '操作失败');
    }
  };

  const removeReply = async (replyId: number) => {
    if (!id) return;
    try {
      await api.delete(`/api/posts/${id}/replies/${replyId}`);
      bumpRefresh();
      reload(true);
    } catch (e) {
      setReplyErr(e instanceof Error ? e.message : '删除失败');
    }
  };

  const topReplies = data.replies.filter((r) => !r.parentId);
  const childMap = new Map<number, Reply[]>();
  for (const r of data.replies) {
    if (r.parentId) {
      const list = childMap.get(r.parentId) ?? [];
      list.push(r);
      childMap.set(r.parentId, list);
    }
  }

  return (
    <KeyboardAvoidingView
      testID="uc-post-detail"
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}>
      {showInlineBack ? (
        <View style={[styles.inlineBackBar, { paddingTop: Math.max(insets.top, 12) }]}>
          <Pressable onPress={goBack} style={styles.inlineBackBtn} hitSlop={8}>
            <ArrowLeft size={18} strokeWidth={2.1} color={colors.strong} />
            <Text style={styles.inlineBackText}>返回</Text>
          </Pressable>
        </View>
      ) : null}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}>
        <PostBody post={data} onFocusReply={() => inputRef.current?.focus()} onReload={() => reload(true)} onDeleted={() => { bumpRefresh(); goBack(); }} />

        <View style={styles.repliesCard}>
          <View style={styles.replyHead}>
            <Text style={styles.replyHeadText}>{data.replies.length} 条回复</Text>
          </View>

          {data.replies.length ? (
            topReplies.map((r, idx) => {
              const children = childMap.get(r.id) ?? [];
              const isLastGroup = idx === topReplies.length - 1;
              return (
                <View key={r.id}>
                  <ReplyRow
                    reply={r}
                    mine={userId != null && r.author.id === userId}
                    isLast={isLastGroup && children.length === 0}
                    onLike={() => toggleReplyLike(r.id)}
                    onReply={() => {
                      setReplyTo({ id: r.id, name: r.author.name });
                      inputRef.current?.focus();
                    }}
                    onDelete={() => removeReply(r.id)}
                  />
                  {children.map((child, ci) => (
                    <ReplyRow
                      key={child.id}
                      reply={child}
                      nested
                      mine={userId != null && child.author.id === userId}
                      isLast={isLastGroup && ci === children.length - 1}
                      onLike={() => toggleReplyLike(child.id)}
                      onReply={() => {
                        setReplyTo({ id: r.id, name: child.author.name });
                        inputRef.current?.focus();
                      }}
                      onDelete={() => removeReply(child.id)}
                    />
                  ))}
                </View>
              );
            })
          ) : (
            <Text style={styles.empty}>{replyBlockedReason ?? '还没有回复，说点什么'}</Text>
          )}
        </View>
      </ScrollView>

      {replyErr ? <Text style={styles.replyErr}>{replyErr}</Text> : null}
      {replyTo ? (
        <View style={styles.replyToBar}>
          <Text style={styles.replyToText}>回复 @{replyTo.name}</Text>
          <Pressable onPress={() => setReplyTo(null)} hitSlop={6}>
            <Text style={styles.replyToCancel}>取消</Text>
          </Pressable>
        </View>
      ) : null}

      <View
        style={[
          styles.composerWrap,
          { paddingBottom: Math.max(insets.bottom, 12), marginBottom: playingTrack ? 70 : 0 },
        ]}>
        <View style={styles.composer}>
          {replyBlockedReason ? (
            <Text style={styles.disabledTip}>{replyBlockedReason}</Text>
          ) : (
            <>
              <TextInput
                ref={inputRef}
                testID="post-reply-input"
                style={styles.input}
                value={replyText}
                onChangeText={(v) => {
                  setReplyText(v);
                  setReplyErr(null);
                }}
                placeholder="写回复…"
                placeholderTextColor={colors.mutedForeground}
                onSubmitEditing={sendReply}
                returnKeyType="send"
                maxLength={1000}
              />
              <Pressable
                testID="post-reply-submit"
                onPress={sendReply}
                disabled={sending || !replyText.trim()}
                style={[styles.send, (sending || !replyText.trim()) && styles.sendDisabled]}>
                {sending ? (
                  <ActivityIndicator size="small" color={colors.primaryForeground} />
                ) : (
                  <ArrowUp size={17} strokeWidth={2.4} color={colors.primaryForeground} />
                )}
              </Pressable>
            </>
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function PostBody({
  post,
  onFocusReply,
  onReload,
  onDeleted,
}: {
  post: PostDetail;
  onFocusReply: () => void;
  onReload: () => void;
  onDeleted: () => void;
}) {
  const router = useRouter();
  const { userId } = useSession();
  const { liked, likes, saved, toggleLike, toggleSave } = usePostActions(post);
  const [reposts, setReposts] = useState(post.reposts);
  const [forwardOpen, setForwardOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const isMine = userId != null && post.author.id === userId;
  const track = post.attachment?.track;
  const hideNums = Boolean(post.hideCounts) && post.author.id !== userId;
  const openAuthor = () => router.push(`/u/${post.author.handle}`);

  const handleActionSave = () => {
    const wasSaved = saved;
    toggleSave();
    if (!wasSaved) {
      showActionToast('已收藏到「收藏夹」', '更改分类', () => setFolderOpen(true));
    }
  };

  useEffect(() => {
    setReposts(post.reposts);
  }, [post.id, post.reposts]);

  const onShare = async () => {
    const text = `${post.author.name}：${post.body.slice(0, 80)}`;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(`${window.location.origin}/post/${post.id}`);
        return;
      } catch {
        // 降级到系统分享
      }
    }
    try {
      await Share.share({ message: text });
    } catch {
      // 用户取消
    }
  };

  return (
    <View style={[styles.postCard, menuOpen && styles.postCardMenuOpen]}>
      <View style={[styles.authorRow, menuOpen && { zIndex: 50, position: 'relative' }]}>
        <Pressable onPress={openAuthor} hitSlop={4}>
          <Avatar name={post.author.name} hue={post.author.hue} avatar={post.author.avatar} size={44} />
        </Pressable>
        <View style={styles.authorMain}>
          <View style={styles.nameRow}>
            <Pressable onPress={openAuthor} hitSlop={4}>
              <Text style={styles.name}>{post.author.name}</Text>
            </Pressable>
            {post.author.verified ? (
              <BadgeCheck size={14} strokeWidth={2} color="#3897f0" />
            ) : null}
            {/* 参照 Threads：名字后面只跟时间，不再显示 @账号 */}
            <Text style={styles.meta}>{relativeTime(post.createdAt)}</Text>
            {post.visibility && post.visibility !== 'public' ? (
              <View style={[styles.aiTag, { flexDirection: 'row', alignItems: 'center', gap: 3 }]}>
                <Lock size={10} color={colors.mutedForeground} />
                <Text style={styles.aiTagText}>
                  {post.visibility === 'private' ? '私密' : post.visibility === 'followers' ? '粉丝可见' : post.visibility === 'mutual' ? '互关可见' : '屏蔽'}
                </Text>
              </View>
            ) : null}
            {post.aiLabel ? (
              <View style={styles.aiTag}>
                <Text style={styles.aiTagText}>AI 生成</Text>
              </View>
            ) : null}
            <View style={{ marginLeft: 'auto' }}>
              <PostMenu
                post={post}
                isMine={isMine}
                saved={saved}
                onToggleSave={toggleSave}
                onChooseFolder={() => setFolderOpen(true)}
                onEdit={() => setEditOpen(true)}
                onReport={() => setReportOpen(true)}
                onAfterDeleteOrBlock={onDeleted}
                onOpenChange={setMenuOpen}
              />
            </View>
          </View>
        </View>
      </View>

      <EditPostModal visible={editOpen} post={post} onClose={() => setEditOpen(false)} onSaved={() => { bumpRefresh(); onReload(); }} />
      <ReportModal visible={reportOpen} targetType="post" targetId={post.id} label="帖子" onClose={() => setReportOpen(false)} />

      {post.body ? <Text style={styles.bodyText}>{post.body}</Text> : null}

      {post.tags.length ? (
        <View style={styles.tags}>
          {post.tags.map((t) => (
            <Pressable key={t} hitSlop={4} onPress={() => router.push(`/?tag=${encodeURIComponent(t)}` as any)}>
              <Text style={styles.tag}>#{t}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {post.place ? (
        <View style={styles.placeRow}>
          <MapPin size={13} color={colors.mutedForeground} />
          <Text style={styles.meta}>{post.place}</Text>
        </View>
      ) : null}

      <PostMedia post={post} />

      {post.pollId ? <PollCard postId={post.id} /> : null}

      {post.quotedPost ? (
        <Pressable onPress={() => router.push(`/post/${post.quotedPost!.id}`)} style={styles.quoteBox}>
          <Text style={styles.quoteAuthor} numberOfLines={1}>
            {post.quotedPost.authorName} · @{post.quotedPost.authorHandle}
          </Text>
          <Text style={styles.quoteBody} numberOfLines={4}>{post.quotedPost.body}</Text>
        </Pressable>
      ) : null}

      {track ? <EmbeddedTrackCard track={track} artist={post.author} /> : null}

      <View style={styles.actionDivider}>
        <ActionBar
          likes={hideNums ? 0 : likes}
          replies={hideNums ? 0 : post.repliesCount}
          reposts={hideNums ? 0 : reposts}
          liked={liked}
          saved={saved}
          onLike={toggleLike}
          onReply={onFocusReply}
          onRepost={() => setForwardOpen(true)}
          onShare={onShare}
          onSave={handleActionSave}
        />
      </View>
      <ForwardPostModal
        visible={forwardOpen}
        post={post}
        onClose={() => setForwardOpen(false)}
        onForwarded={(n) => setReposts((v) => v + n)}
      />
      <SaveFolderPickerModal
        postId={folderOpen ? post.id : null}
        onClose={() => setFolderOpen(false)}
      />
    </View>
  );
}

function ReplyRow({
  reply,
  nested,
  mine,
  isLast = false,
  onLike,
  onReply,
  onDelete,
}: {
  reply: Reply;
  nested?: boolean;
  mine: boolean;
  isLast?: boolean;
  onLike: () => void;
  onReply: () => void;
  onDelete: () => void;
}) {
  const router = useRouter();
  const openAuthor = () => router.push(`/u/${reply.author.handle}`);
  return (
    <View style={[styles.reply, nested && styles.replyNested, isLast && styles.replyLast]}>
      <Pressable onPress={openAuthor} hitSlop={4}>
        <Avatar name={reply.author.name} hue={reply.author.hue} avatar={reply.author.avatar} size={nested ? 26 : 32} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <View style={styles.nameRow}>
          <Pressable onPress={openAuthor} hitSlop={4}>
            <Text style={styles.replyName}>{reply.author.name}</Text>
          </Pressable>
          <Text style={styles.meta}>{relativeTime(reply.createdAt)}</Text>
        </View>
        <Text style={styles.replyBody}>{reply.body}</Text>
        <View style={styles.replyFoot}>
          <Pressable onPress={onLike} hitSlop={6} style={styles.replyAction}>
            <Heart
              size={13}
              strokeWidth={icon.stroke}
              color={reply.liked ? colors.destructive : colors.mutedForeground}
              fill={reply.liked ? colors.destructive : 'none'}
            />
            <Text style={[styles.meta, reply.liked && { color: colors.destructive }]}>
              {formatCount(reply.likes)}
            </Text>
          </Pressable>
          <Pressable onPress={onReply} hitSlop={6}>
            <Text style={styles.replyActionText}>回复</Text>
          </Pressable>
          {mine ? (
            <Pressable onPress={onDelete} hitSlop={6} style={{ marginLeft: 'auto' }} accessibilityLabel="删除回复">
              <Trash2 size={13} color={colors.mutedForeground} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  inlineBackBar: {
    paddingHorizontal: space.lg,
    paddingBottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  inlineBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingRight: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  inlineBackText: { ...type.label, color: colors.strong, fontWeight: '600' },
  scrollContent: { paddingTop: 12, paddingBottom: space.xl, gap: 12 },
  skeleton: {
    marginHorizontal: space.lg,
    marginTop: 12,
    padding: 18,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  skelAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.elevated },
  skelLineShort: { width: 120, height: 14, borderRadius: 7, backgroundColor: colors.elevated },
  skelLineFull: { width: '92%', height: 14, borderRadius: 7, backgroundColor: colors.elevated },
  skelLineMid: { width: '64%', height: 14, borderRadius: 7, backgroundColor: colors.elevated },
  postCard: {
    marginHorizontal: space.lg,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 14,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(0,0,0,0.03)' } as any) : null),
  },
  postCardMenuOpen: { zIndex: 50, position: 'relative' },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  authorMain: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { ...type.title, fontSize: 15.5, color: colors.strong },
  meta: { ...type.small, color: colors.mutedForeground },
  bodyText: { ...type.body, fontSize: 15.5, lineHeight: 24, fontWeight: '400', color: colors.strong },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tag: { ...type.small, fontWeight: '500', color: colors.primary },
  actionDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
    marginTop: 2,
  },
  repliesCard: {
    marginHorizontal: space.lg,
    paddingHorizontal: 4,
  },
  replyHead: {
    paddingHorizontal: 2,
    paddingTop: 6,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  replyHeadText: { fontSize: 13.5, fontWeight: '700', color: colors.strong },
  reply: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 2,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  replyLast: { borderBottomWidth: 0 },
  replyName: { ...type.label, fontWeight: '600', color: colors.strong },
  replyBody: { ...type.body, fontSize: 14.5, lineHeight: 22, color: colors.strong, marginTop: 3 },
  replyFoot: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 8 },
  replyNested: {
    marginLeft: 42,
    paddingLeft: 14,
    borderLeftWidth: 2,
    borderLeftColor: colors.border,
  },
  replyAction: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  replyActionText: { ...type.small, color: colors.mutedForeground, fontWeight: '600' },
  replyToBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: space.lg,
    marginBottom: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  replyToText: { ...type.small, color: colors.mutedForeground },
  replyToCancel: { ...type.small, color: colors.strong, fontWeight: '600' },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  quoteBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.elevated,
    gap: 4,
  },
  quoteAuthor: { fontSize: 13, fontWeight: '600', color: colors.strong },
  quoteBody: { fontSize: 14, lineHeight: 20, color: colors.foreground },
  empty: { ...type.small, color: colors.mutedForeground, textAlign: 'center', paddingVertical: 32 },
  composerWrap: {
    paddingHorizontal: space.lg,
    paddingTop: 8,
    backgroundColor: colors.background,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    paddingLeft: 10,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 2px 10px rgba(0,0,0,0.04)' } as any) : null),
  },
  input: {
    flex: 1,
    height: 36,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    backgroundColor: colors.input,
    color: colors.foreground,
    outlineStyle: 'none' as any,
    ...type.body,
  },
  send: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  sendDisabled: { opacity: 0.4 },
  replyErr: {
    ...type.small,
    color: colors.destructive,
    paddingHorizontal: space.lg,
    paddingTop: 6,
  },
  disabledTip: {
    ...type.small,
    color: colors.mutedForeground,
    textAlign: 'center',
    flex: 1,
    paddingVertical: 10,
  },
  aiTag: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  aiTagText: { ...type.caption, color: colors.mutedForeground },
});
