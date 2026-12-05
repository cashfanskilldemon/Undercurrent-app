import { useRouter } from 'expo-router';
import { BadgeCheck, Lock, Play } from 'lucide-react-native';
import { Alert, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { ActionBar } from '@/components/action-bar';
import { Avatar } from '@/components/avatar';
import { PostMedia } from '@/components/post-media';
import { colors, icon, radius, space, type } from '@/constants/theme';
import { formatDuration, relativeTime } from '@/lib/format';
import type { PostItem } from '@/lib/types';
import { usePostActions } from '@/lib/use-post-actions';

export function PostCard({ post }: { post: PostItem }) {
  const router = useRouter();
  const { liked, likes, saved, toggleLike, toggleSave } = usePostActions(post);
  const track = post.attachment?.track;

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
    <Pressable onPress={open} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <Pressable
        onPress={openAuthor}
        hitSlop={4}
        style={Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : undefined}>
        <Avatar name={post.author.name} hue={post.author.hue} avatar={post.author.avatar} size={40} />
      </Pressable>

      <View style={styles.main}>
        <View style={styles.head}>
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
            {post.commentsDisabled ? (
              <View style={styles.badge}>
                <Lock size={10} color={colors.mutedForeground} />
              </View>
            ) : null}
            {post.pinned ? (
              <View style={styles.pin}>
                <Text style={styles.pinText}>置顶</Text>
              </View>
            ) : null}
          </View>
        </View>

        <Text style={styles.body} numberOfLines={12}>
          {post.body}
        </Text>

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
          <View style={styles.attach}>
            <View style={styles.cover}>
              <Play size={16} strokeWidth={2} color={colors.primary} fill={colors.primary} />
            </View>
            <View style={styles.attachMain}>
              <Text style={styles.attachTitle} numberOfLines={1}>
                {track.title}
              </Text>
              <Text style={styles.attachMeta} numberOfLines={1}>
                {[track.bpm ? `${track.bpm} BPM` : null, formatDuration(track.durationSec)]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
          </View>
        ) : null}

        <ActionBar
          likes={likes}
          replies={post.repliesCount}
          reposts={post.reposts}
          liked={liked}
          saved={saved}
          onLike={toggleLike}
          onReply={open}
          onRepost={() => Alert.alert('转发', '转发功能还没接，先占个位')}
          onShare={onShare}
          onSave={toggleSave}
        />
      </View>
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
  main: { flex: 1, gap: 2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 5 },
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
  attach: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.md,
    padding: 8,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  cover: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.elevated,
  },
  attachMain: { flex: 1 },
  attachTitle: { ...type.label, color: colors.foreground },
  attachMeta: { ...type.caption, color: colors.mutedForeground },
});
