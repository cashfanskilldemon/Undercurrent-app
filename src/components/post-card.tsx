import { useRouter } from 'expo-router';
import { BadgeCheck, Play } from 'lucide-react-native';
import { createElement } from 'react';
import { Alert, Image as RNImage, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { ActionBar } from '@/components/action-bar';
import { Avatar } from '@/components/avatar';
import { API_BASE } from '@/lib/api';
import { colors, icon, radius, space, type } from '@/constants/theme';
import { formatDuration, relativeTime } from '@/lib/format';
import type { PostItem } from '@/lib/types';
import { usePostActions } from '@/lib/use-post-actions';

export function PostCard({ post }: { post: PostItem }) {
  const router = useRouter();
  const { liked, likes, saved, toggleLike, toggleSave } = usePostActions(post);
  const track = post.attachment?.track;

  const open = () => router.push(`/post/${post.id}`);

  const onShare = async () => {
    try {
      await Share.share({ message: `${post.author.name}：${post.body.slice(0, 60)}` });
    } catch {
      // 用户取消分享，不处理
    }
  };

  return (
    <Pressable onPress={open} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <Avatar name={post.author.name} hue={post.author.hue} size={40} />

      <View style={styles.main}>
        <View style={styles.head}>
          <Text style={styles.name} numberOfLines={1}>
            {post.author.name}
          </Text>
          {post.author.verified ? (
            <BadgeCheck size={14} strokeWidth={2} color={colors.primary} />
          ) : null}
          <Text style={styles.meta} numberOfLines={1}>
            @{post.author.handle}
          </Text>
          <Text style={styles.dot}>·</Text>
          <Text style={styles.meta}>{relativeTime(post.createdAt)}</Text>
          {post.pinned ? (
            <View style={styles.pin}>
              <Text style={styles.pinText}>置顶</Text>
            </View>
          ) : null}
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

        {/* 多图：1 张整幅，2 张两列，3 张及以上三列网格（最多 9 张） */}
        {(post.images?.length ?? (post.image ? 1 : 0)) > 0 ? (
          <View style={styles.imageGrid}>
            {(post.images ?? [post.image!]).slice(0, 9).map((img) => (
              <RNImage
                key={img}
                source={{ uri: img.startsWith('http') ? img : `${API_BASE}${img}` }}
                style={[
                  styles.imageCell,
                  (post.images?.length ?? 1) === 1 && styles.imageCellSingle,
                  (post.images?.length ?? 0) === 2 && styles.imageCellHalf,
                ]}
                resizeMode="cover"
              />
            ))}
          </View>
        ) : null}

        {/* 视频：Web 用原生 <video> 播放；原生端显示占位（点击进详情） */}
        {(post.videos?.length ?? 0) > 0 ? (
          <View style={styles.imageGrid}>
            {post.videos!.map((v) => {
              const uri = v.startsWith('http') ? v : `${API_BASE}${v}`;
              const single = (post.videos?.length ?? 0) === 1;
              return (
                <View key={v} style={[styles.imageCell, single && styles.imageCellSingle]}>
                  {Platform.OS === 'web' ? (
                    createElement('video', {
                      src: uri,
                      controls: true,
                      playsInline: true,
                      preload: 'metadata',
                      style: {
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        backgroundColor: '#000',
                      } as any,
                    })
                  ) : (
                    <View style={styles.videoFallback}>
                      <Play size={26} color="#ffffff" strokeWidth={2} fill="#ffffff" />
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        ) : null}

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
  /** 名称：参照 X 的观感，白色半粗且比正文略大 */
  name: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: colors.strong, maxWidth: 160 },
  meta: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  dot: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  pin: {
    marginLeft: 'auto',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  pinText: { ...type.caption, color: colors.mutedForeground },
  /** 正文：14px / 细体，行高收紧 */
  body: { ...type.body, fontSize: 14, lineHeight: 20, fontWeight: '300', color: colors.strong, marginTop: 3 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  imageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 10, borderRadius: 12, overflow: 'hidden' },
  imageCell: { width: '32%', aspectRatio: 1, backgroundColor: colors.accent, flexGrow: 1 },
  imageCellSingle: { width: '100%', aspectRatio: 1.25 },
  imageCellHalf: { width: '49.2%' },
  videoFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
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
