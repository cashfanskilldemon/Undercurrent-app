import { createElement } from 'react';
import { Image as RNImage, Platform, StyleSheet, View } from 'react-native';
import { Play } from 'lucide-react-native';

import { colors } from '@/constants/theme';
import { API_BASE } from '@/lib/api';
import type { PostItem } from '@/lib/types';

type MediaPost = Pick<PostItem, 'image' | 'images' | 'videos'>;

/**
 * 帖子媒体区：多图网格（1 张整幅 / 2 张两列 / 3 张及以上三列）+ 视频。
 * 列表卡片和帖子详情共用，避免两处各写一套导致详情页漏图。
 */
export function PostMedia({ post }: { post: MediaPost }) {
  const images = post.images?.length ? post.images.slice(0, 9) : post.image ? [post.image] : [];
  const videos = post.videos ?? [];
  if (!images.length && !videos.length) return null;

  return (
    <>
      {images.length ? (
        <View style={styles.grid}>
          {images.map((img) => (
            <RNImage
              key={img}
              source={{ uri: img.startsWith('http') ? img : `${API_BASE}${img}` }}
              style={[
                styles.cell,
                images.length === 1 && styles.cellSingle,
                images.length === 2 && styles.cellHalf,
              ]}
              resizeMode="cover"
            />
          ))}
        </View>
      ) : null}

      {videos.length ? (
        <View style={styles.grid}>
          {videos.map((v) => {
            const uri = v.startsWith('http') ? v : `${API_BASE}${v}`;
            return (
              <View key={v} style={[styles.cell, videos.length === 1 && styles.cellSingle]}>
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
    </>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 10,
    borderRadius: 12,
    overflow: 'hidden',
  },
  cell: { width: '32%', aspectRatio: 1, backgroundColor: colors.accent, flexGrow: 1 },
  cellSingle: { width: '100%', aspectRatio: 1.25 },
  cellHalf: { width: '49.2%' },
  videoFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
});
