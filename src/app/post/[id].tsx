import { useLocalSearchParams, useRouter } from 'expo-router';
import { BadgeCheck, Heart, Play, Send } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionBar } from '@/components/action-bar';
import { Avatar } from '@/components/avatar';
import { ErrorView } from '@/components/feedback';
import { PostMedia } from '@/components/post-media';
import { colors, icon, radius, space, type } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatCount, formatDuration, relativeTime } from '@/lib/format';
import { bumpRefresh } from '@/lib/refresh';
import type { Reply, PostDetail } from '@/lib/types';
import { usePostActions } from '@/lib/use-post-actions';
import { useResource } from '@/lib/use-paged';

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const inputRef = useRef<any>(null);
  const { data, loading, error, reload } = useResource<PostDetail>(id ? `/api/posts/${id}` : null);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [replyErr, setReplyErr] = useState<string | null>(null);

  if (error) return <ErrorView message={error} onRetry={reload} />;
  if (!data) {
    return (
      <View style={styles.center}>
        <Text style={styles.loading}>{loading ? '加载中…' : '没有找到这条帖子'}</Text>
      </View>
    );
  }

  const sendReply = async () => {
    const body = replyText.trim();
    if (!body || sending || !id || data.commentsDisabled) return;
    setSending(true);
    setReplyErr(null);
    try {
      await api.post<Reply>(`/api/posts/${id}/replies`, { body });
      setReplyText('');
      bumpRefresh();
      reload();
    } catch (e) {
      setReplyErr(e instanceof Error ? e.message : '回复失败');
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: space.xl }}>
        <PostBody post={data} onFocusReply={() => inputRef.current?.focus()} />

        <View style={styles.replyHead}>
          <Text style={styles.replyHeadText}>{data.replies.length} 条回复</Text>
        </View>

        {data.replies.length ? (
          data.replies.map((r) => <ReplyRow key={r.id} reply={r} />)
        ) : (
          <Text style={styles.empty}>{data.commentsDisabled ? '作者已关闭评论' : '还没有回复，说点什么'}</Text>
        )}
      </ScrollView>

      {replyErr ? <Text style={styles.replyErr}>{replyErr}</Text> : null}

      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {data.commentsDisabled ? (
          <Text style={styles.disabledTip}>作者已关闭评论</Text>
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
                <Send size={16} strokeWidth={2} color={colors.primaryForeground} />
              )}
            </Pressable>
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function PostBody({ post, onFocusReply }: { post: PostDetail; onFocusReply: () => void }) {
  const router = useRouter();
  const { liked, likes, saved, toggleLike, toggleSave } = usePostActions(post);
  const track = post.attachment?.track;
  const openAuthor = () => router.push(`/u/${post.author.handle}`);

  return (
    <View style={styles.body}>
      <View style={styles.authorRow}>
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
            {post.aiLabel ? (
              <View style={styles.aiTag}>
                <Text style={styles.aiTagText}>AI 生成</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      <Text style={styles.bodyText}>{post.body}</Text>

      {post.tags.length ? (
        <View style={styles.tags}>
          {post.tags.map((t) => (
            <Text key={t} style={styles.tag}>
              #{t}
            </Text>
          ))}
        </View>
      ) : null}

      <PostMedia post={post} />

      {track ? (
        <View style={styles.trackCard}>
          <View style={styles.trackCover}>
            <Play size={18} strokeWidth={2} color={colors.primary} fill={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.trackTitle} numberOfLines={1}>
              {track.title}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {[track.bpm ? `${track.bpm} BPM` : null, formatDuration(track.durationSec)]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        </View>
      ) : null}

      <View style={styles.stats}>
        <Text style={styles.meta}>
          {formatCount(likes)} 赞 · {formatCount(post.reposts)} 转发 · {post.channel}
        </Text>
      </View>

      <ActionBar
        likes={likes}
        replies={post.repliesCount}
        reposts={post.reposts}
        liked={liked}
        saved={saved}
        onLike={toggleLike}
        onReply={onFocusReply}
        onRepost={() => Alert.alert('转发', '转发功能还没接')}
        onShare={() => Alert.alert('分享', '分享卡片待接')}
        onSave={toggleSave}
      />
    </View>
  );
}

function ReplyRow({ reply }: { reply: Reply }) {
  const router = useRouter();
  const openAuthor = () => router.push(`/u/${reply.author.handle}`);
  return (
    <View style={styles.reply}>
      <Pressable onPress={openAuthor} hitSlop={4}>
        <Avatar name={reply.author.name} hue={reply.author.hue} avatar={reply.author.avatar} size={32} />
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
          <Heart size={13} strokeWidth={icon.stroke} color={colors.mutedForeground} />
          <Text style={styles.meta}>{formatCount(reply.likes)}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  loading: { ...type.small, color: colors.mutedForeground },
  body: { padding: space.lg, gap: 10 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  authorMain: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { ...type.title, color: colors.strong },
  meta: { ...type.small, color: colors.mutedForeground },
  bodyText: { ...type.body, fontSize: 15, lineHeight: 23, fontWeight: '400', color: colors.strong },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tag: { ...type.small, color: colors.primary },
  trackCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  trackCover: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.elevated,
  },
  trackTitle: { ...type.label, color: colors.foreground },
  stats: { marginTop: 2 },
  replyHead: {
    paddingHorizontal: space.lg,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  replyHeadText: { ...type.label, color: colors.foreground },
  reply: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: space.lg,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  replyName: { ...type.label, color: colors.strong },
  replyBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.strong, marginTop: 2 },
  replyFoot: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  empty: { ...type.small, color: colors.mutedForeground, textAlign: 'center', paddingVertical: 28 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: space.lg,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  input: {
    flex: 1,
    height: 38,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    backgroundColor: colors.input,
    color: colors.foreground,
    ...type.body,
  },
  send: {
    width: 38,
    height: 38,
    borderRadius: 19,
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
    marginLeft: 'auto',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  aiTagText: { ...type.caption, color: colors.mutedForeground },
});
