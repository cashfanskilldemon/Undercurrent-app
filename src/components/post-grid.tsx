import { createElement, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Play } from 'lucide-react-native';

import { colors } from '@/constants/theme';
import { API_BASE } from '@/lib/api';
import { assetUrl } from '@/lib/format';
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
export function PostGridTile({ post, onPress }: { post: PostItem; onPress: () => void }) {
  const [failed, setFailed] = useState(false);
  const image = mediaUri(post.images?.[0] ?? post.image ?? post.attachment?.track?.cover);
  const video = mediaUri(post.videos?.[0]);
  const showVideo = Boolean(video) && !image;

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
      {showVideo ? (
        Platform.OS === 'web' ? (
          <View style={[StyleSheet.absoluteFill, styles.videoBox]}>
            {createElement('video', {
              src: `${video}#t=0.5`,
              muted: true,
              playsInline: true,
              preload: 'auto',
              style: { width: '100%', height: '100%', objectFit: 'cover' } as any,
            })}
            <View style={styles.badge}>
              <Play size={12} color="#fff" strokeWidth={0} fill="#fff" />
            </View>
          </View>
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.videoBox, styles.center]}>
            <Play size={22} color="#fff" strokeWidth={0} fill="#fff" />
          </View>
        )
      ) : image && !failed ? (
        <Image
          source={{ uri: image }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.textBox]}>
          <Text style={styles.text} numberOfLines={5}>{post.body}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  /* aspectRatio 1 方形 + marginBottom 2：行距=列距（2px），INS 网格同款 */
  tile: { flex: 1, aspectRatio: 1, marginBottom: 2, backgroundColor: colors.accent, overflow: 'hidden' },
  pressed: { opacity: 0.85 },
  center: { alignItems: 'center', justifyContent: 'center' },
  videoBox: { backgroundColor: '#000', overflow: 'hidden' },
  badge: {
    position: 'absolute', right: 6, top: 6, width: 20, height: 20, borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center',
  },
  textBox: { padding: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1a2a1a' },
  text: { fontSize: 12, lineHeight: 17, color: 'rgba(255,255,255,0.92)', textAlign: 'center' },
});
