import { createElement, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Copy, Heart, MessageCircle, Play } from 'lucide-react-native';

import { colors, hueColor } from '@/constants/theme';
import { API_BASE } from '@/lib/api';
import { assetUrl, formatCount } from '@/lib/format';
import type { PostItem } from '@/lib/types';

/** 后端静态目录拼 API_BASE；/img/ 走前端 public */
export function mediaUri(file?: string | null): string | null {
  const u = assetUrl(file);
  if (!u) return null;
  if (u.startsWith('/img/')) return u;
  return u.startsWith('http') ? u : `${API_BASE}${u}`;
}

/**
 * 三列网格里的单个帖子：有图出图、视频出静音首帧 + 播放角标、纯文字出正文摘要。
 * 个人主页和他人主页共用。
 */
export function PostGridTile({
  post,
  index = 0,
  aspectRatio = 1,
  minimal = false,
  onPress,
}: {
  post: PostItem;
  index?: number;
  aspectRatio?: number;
  /** 纯净展示：不渲染右上角视频/多图角标与悬停赞评遮罩 */
  minimal?: boolean;
  onPress: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const image = mediaUri(post.images?.[0] ?? post.image ?? post.attachment?.track?.cover);
  const video = mediaUri(post.videos?.[0]);
  const showVideo = Boolean(video) && !image;
  const isCarousel = !minimal && !showVideo && (post.images?.length ?? 0) > 1;

  return (
    <Pressable
      testID="profile-tile"
      onPress={onPress}
      style={({ pressed }) => [styles.tile, { aspectRatio }, pressed && styles.pressed]}>
      {showVideo ? (
        Platform.OS === 'web' ? (
          <View style={[StyleSheet.absoluteFill, styles.videoBox]}>
            {createElement('video', {
              src: `${video}#t=0.5`,
              muted: true,
              playsInline: true,
              preload: 'metadata',
              style: { width: '100%', height: '100%', objectFit: 'cover' } as any,
            })}
            {!minimal ? (
              <View style={styles.badge}>
                <Play size={13} color="#fff" strokeWidth={0} fill="#fff" />
              </View>
            ) : null}
          </View>
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.videoBox, styles.center]}>
            <Play size={24} color="#fff" strokeWidth={0} fill="#fff" />
          </View>
        )
      ) : image && !failed ? (
        <>
          <Image
            source={{ uri: image }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            onError={() => setFailed(true)}
          />
          {isCarousel ? (
            <View style={styles.badge}>
              <Copy size={12} color="#fff" strokeWidth={2.2} />
            </View>
          ) : null}
        </>
      ) : (
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.textBox,
            { backgroundColor: hueColor(post.author.hue, 32, 22 + (index % 4) * 5) },
          ]}>
          <Text style={styles.text} numberOfLines={4}>{post.body}</Text>
        </View>
      )}
      {Platform.OS === 'web' && !minimal ? (
        <View testID="profile-tile-overlay" style={styles.overlay}>
          <View style={styles.stat}>
            <Heart size={15} color="#fff" strokeWidth={2} fill="#fff" />
            <Text style={styles.statText}>{formatCount(post.likes)}</Text>
          </View>
          <View style={styles.stat}>
            <MessageCircle size={15} color="#fff" strokeWidth={2} fill="#fff" />
            <Text style={styles.statText}>{formatCount(post.repliesCount)}</Text>
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  /* 默认圆角 10 + marginBottom 2：与探索页网格边框和行距一致（Web CSS 会覆盖 marginBottom） */
  tile: { flex: 1, aspectRatio: 1, marginBottom: 2, borderRadius: 10, backgroundColor: colors.accent, overflow: 'hidden' },
  pressed: { opacity: 0.75 },
  center: { alignItems: 'center', justifyContent: 'center' },
  videoBox: { backgroundColor: '#000', overflow: 'hidden' },
  badge: {
    position: 'absolute', right: 8, top: 8, width: 22, height: 22, borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.68)', alignItems: 'center', justifyContent: 'center',
  },
  textBox: { paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 13, lineHeight: 19, color: 'rgba(255,255,255,0.92)', textAlign: 'center' },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.42)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    opacity: 0,
  },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statText: { fontSize: 14, fontWeight: '700', color: '#fff', fontVariant: ['tabular-nums'] },
});
