import { createElement, useRef } from 'react';
import type { DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent } from 'react';
import { Image as RNImage, Platform, StyleSheet, View } from 'react-native';
import { Play } from 'lucide-react-native';

import { colors } from '@/constants/theme';
import { API_BASE } from '@/lib/api';
import type { PostItem } from '@/lib/types';

type MediaPost = Pick<PostItem, 'image' | 'images' | 'videos'>;

/**
 * 帖子媒体区：Web 端 2 张及以上用横向拖动条带（高度与原 2 图网格一致），单图整幅；视频照旧。
 * 原生端维持原来的 1/2/3+ 图网格（RNW 条带依赖鼠标拖动，原生沿用系统手势）。
 */
export function PostMedia({ post }: { post: MediaPost }) {
  const images = post.images?.length ? post.images.slice(0, 9) : post.image ? [post.image] : [];
  const videos = post.videos ?? [];
  if (!images.length && !videos.length) return null;

  const useStrip = Platform.OS === 'web' && images.length >= 2;

  return (
    <>
      {images.length ? (
        useStrip ? (
          <MediaStrip uris={images.map((img) => (img.startsWith('http') ? img : `${API_BASE}${img}`))} />
        ) : (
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
        )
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

/** Web 端多图条带：高度锁在与 2 图网格相同（宽 ÷ 2.03），按住鼠标左右拖动看更多；拖过再松手不算点击，不误进详情页 */
function MediaStrip({ uris }: { uris: string[] }) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef({ down: false, startX: 0, startLeft: 0, moved: false });

  const onMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    drag.current = { down: true, startX: e.clientX, startLeft: trackRef.current?.scrollLeft ?? 0, moved: false };
    e.preventDefault();
  };
  const onMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!drag.current.down || !trackRef.current) return;
    const dx = e.clientX - drag.current.startX;
    if (Math.abs(dx) > 4) drag.current.moved = true;
    trackRef.current.scrollLeft = drag.current.startLeft - dx;
  };
  /** 松手：拖动过就拦下 pointerup / mouseup，不让卡片收到，避免误触发跳详情 */
  const endDrag = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (drag.current.down && drag.current.moved) {
      e.stopPropagation();
      e.preventDefault();
    }
    drag.current.down = false;
  };
  const onClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (drag.current.moved) { e.preventDefault(); e.stopPropagation(); }
  };

  return createElement('div', {
    ref: trackRef,
    'data-testid': 'media-strip',
    style: styles.strip,
    onMouseDown,
    onMouseMove,
    onMouseUp: endDrag,
    onPointerUp: endDrag,
    onMouseLeave: endDrag,
    onClickCapture,
    onDragStart: (e: ReactDragEvent<HTMLDivElement>) => e.preventDefault(),
  }, uris.map((uri) => createElement('img', {
    key: uri,
    src: uri,
    alt: '',
    draggable: false,
    style: styles.stripCell,
  })));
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
  /* 条带：aspectRatio 2.03 让高度正好等于原 2 图网格的高度（每张 49.2% 宽方形） */
  strip: {
    display: 'flex', flexDirection: 'row', gap: 4, width: '100%', aspectRatio: '2.03 / 1',
    overflowX: 'hidden', overflowY: 'hidden', marginTop: 10, borderRadius: 12,
    cursor: 'grab', userSelect: 'none',
  } as any,
  stripCell: {
    height: '100%', aspectRatio: '1 / 1', flexShrink: 0,
    objectFit: 'cover', backgroundColor: colors.accent,
  } as any,
});
