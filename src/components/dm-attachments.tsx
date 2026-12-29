import { Search, Upload, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { mediaUri } from '@/components/post-grid';
import { colors, hueColor, radius } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatDuration } from '@/lib/format';
import { pickAndUpload } from '@/lib/image-upload';
import type { Paged, Sticker, TrackItem } from '@/lib/types';

type EmojiCategory = {
  id: string;
  label: string;
  items: string[];
};

/**
 * 私信输入栏 4 枚定制黑白地下编辑风矢量图标（纯几何线面 + 负空间切口，双色模式自适应）。
 */
export function ArtEmojiIcon({ size = 21, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* 贴纸剥角外圆 */}
      <Path
        d="M14.2 21.1A9.3 9.3 0 1 1 21.1 14.2"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path
        d="M14.2 21.1L15 15.8C15.1 15.2 15.5 14.8 16.1 14.7L21.1 14.2Z"
        fill={color}
        fillOpacity={0.26}
        stroke={color}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      {/* 左眼圆点 + 右眼四角星眨眼 */}
      <Circle cx={8.9} cy={9.6} r={1.4} fill={color} />
      <Path
        d="M15.4 7.4L16.15 9.15L17.9 9.9L16.15 10.65L15.4 12.4L14.65 10.65L12.9 9.9L14.65 9.15Z"
        fill={color}
      />
      {/* 偏斜咧嘴笑弧 */}
      <Path
        d="M7.6 13.7C8.9 16.2 11.7 16.8 13.9 15.5"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function ArtImageIcon({ size = 21, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* 错位叠卡后框 */}
      <Path
        d="M7.4 5.2L19.1 3.5C19.8 3.4 20.5 3.9 20.6 4.7L21.7 12.8C21.8 13.5 21.3 14.2 20.6 14.3"
        stroke={color}
        strokeWidth={1.55}
        strokeLinecap="round"
      />
      {/* 主拍立得圆角框 */}
      <Rect
        x={2.6}
        y={6.6}
        width={15.8}
        height={14}
        rx={3}
        stroke={color}
        strokeWidth={1.85}
      />
      {/* 四角星高光 */}
      <Path
        d="M7.6 9.3L8.2 10.6L9.5 11.2L8.2 11.8L7.6 13.1L7 11.8L5.7 11.2L7 10.6Z"
        fill={color}
      />
      {/* 山峦波峰剪影 */}
      <Path
        d="M3.4 18.2L7.7 14.6L10.7 17L14.2 13.1L17.6 16.5V18.2C17.6 19.1 16.9 19.8 16 19.8H5C4.1 19.8 3.4 19.1 3.4 18.2Z"
        fill={color}
      />
    </Svg>
  );
}

export function ArtTrackIcon({ size = 21, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* 黑胶外盘 */}
      <Circle cx={11.1} cy={12.9} r={8.3} stroke={color} strokeWidth={1.85} />
      {/* 唱片纹路弧光 */}
      <Path
        d="M6.4 11.1A5.2 5.2 0 0 1 11.1 7.6"
        stroke={color}
        strokeWidth={1.4}
        strokeLinecap="round"
      />
      <Path
        d="M15.8 14.7A5.2 5.2 0 0 1 11.1 18.2"
        stroke={color}
        strokeWidth={1.4}
        strokeLinecap="round"
      />
      {/* 中心盘标与轴孔 */}
      <Circle cx={11.1} cy={12.9} r={2.85} stroke={color} strokeWidth={1.55} />
      <Circle cx={11.1} cy={12.9} r={1.05} fill={color} />
      {/* 唱臂与唱针 */}
      <Path
        d="M18.6 3.5L21 5.4L16.3 11.1"
        stroke={color}
        strokeWidth={1.85}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={15.8} cy={11.6} r={1.25} fill={color} />
    </Svg>
  );
}

export function ArtSendIcon({ size = 18, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M21 4L3.5 11L10.5 13.5L13 20.5L21 4Z"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M10.5 13.5L16.5 8.5" stroke={color} strokeWidth={1.55} strokeLinecap="round" />
    </Svg>
  );
}

const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'hot',
    label: '常用',
    items: [
      '🔥', '🎧', '🎤', '🎵', '🎶', '💿', '🎚️', '🥁',
      '💯', '⚡', '💀', '🥀', '💔', '🖤', '🌙', '☔',
      '😂', '🥹', '😭', '😤', '🤯', '🥶', '😈', '🫡',
      '🙏', '👏', '🤝', '✌️', '🤘', '👍', '👀', '✨',
    ],
  },
  {
    id: 'faces',
    label: '表情',
    items: [
      '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂',
      '🙂', '😉', '😊', '😇', '🥰', '😍', '🤩', '😘',
      '😋', '😛', '😜', '🤪', '😝', '🤑', '🤗', '🤭',
      '🤫', '🤔', '🫡', '🤐', '🤨', '😐', '😑', '😶',
      '😏', '😒', '🙄', '😬', '😮‍💨', '🤥', '😌', '😔',
      '😪', '🤤', '😴', '😷', '🤒', '🤕', '🤢', '🥵',
      '🥶', '🥴', '😵', '😵‍💫', '🤯', '🤠', '🥳', '😎',
      '🤓', '🧐', '😕', '😟', '🙁', '😮', '😯', '😲',
      '😳', '🥺', '🥹', '😦', '😧', '😨', '😰', '😥',
      '😢', '😭', '😱', '😖', '😣', '😞', '😓', '😩',
      '😫', '🥱', '😤', '😡', '😠', '🤬', '😈', '👿',
      '💀', '☠️', '🤡', '👻', '👽', '🤖', '💩', '🫶',
    ],
  },
  {
    id: 'music',
    label: '音乐',
    items: [
      '🎧', '🎤', '🎙️', '🎵', '🎶', '🎼', '🎹', '🥁',
      '🪘', '🎷', '🎺', '🎸', '🪕', '🎻', '🪗', '🪈',
      '💿', '📀', '📼', '📻', '🎚️', '🎛️', '🔊', '🔉',
      '🔈', '🔇', '📢', '📣', '🔔', '🔕', '🪩', '🎸',
    ].filter((e, i, arr) => arr.indexOf(e) === i),
  },
  {
    id: 'hands',
    label: '手势',
    items: [
      '👋', '🤚', '🖐️', '✋', '🖖', '👌', '🤌', '🤏',
      '✌️', '🤞', '🫰', '🤟', '🤘', '🤙', '👈', '👉',
      '👆', '👇', '☝️', '👍', '👎', '✊', '👊', '🤛',
      '🤜', '👏', '🙌', '🫶', '👐', '🤲', '🤝', '🙏',
      '💪', '✍️', '💅', '👀', '👁️', '🗣️', '🧠', '🫀',
    ],
  },
  {
    id: 'vibe',
    label: '氛围',
    items: [
      '🔥', '⚡', '💥', '💨', '💧', '💦', '☔', '🌧️',
      '⛈️', '🌩️', '🌫️', '❄️', '🌙', '🌑', '🌘', '⭐',
      '🌟', '✨', '🌃', '🌆', '🌉', '🏙️', '🌌', '🪦',
      '🥀', '🌹', '🖤', '🤍', '🩶', '❤️', '💔', '❤️‍🔥',
      '💜', '💙', '💚', '💛', '🧡', '🩸', '⛓️', '🚬',
      '🍾', '🥂', '🍸', '🥃', '🍷', '🧊', '🕷️', '🦇',
    ],
  },
  {
    id: 'life',
    label: '日常',
    items: [
      '🚗', '🏎️', '🏍️', '🚇', '🚆', '✈️', '🛸', '🚀',
      '📷', '📸', '📹', '🎥', '🎞️', '🎬', '📺', '📱',
      '💻', '⌨️', '🖥️', '⌚', '⏰', '🔋', '🔌', '💡',
      '🕶️', '🧢', '👟', '🧥', '🎒', '🎧', '☕', '🍵',
      '🧋', '🍜', '🍕', '🍔', '🍟', '🌮', '🍫', '🍬',
    ].filter((e, i, arr) => arr.indexOf(e) === i),
  },
  {
    id: 'symbols',
    label: '符号',
    items: [
      '💯', '✅', '❌', '❓', '❗', '‼️', '⁉️', '⚠️',
      '🚫', '⛔', '🔞', '♻️', '♾️', '➕', '➖', '✖️',
      '➗', '©️', '®️', '™️', '💬', '💭', '🗯️', '💤',
      '🎯', '🏆', '🥇', '👑', '💎', '🚀', '🔮', '🧿',
      '♠️', '♣️', '♥️', '♦️', '🎵', '⏩', '⏪', '⏯️',
    ],
  },
];

/**
 * 聊天输入框上方的「Emoji | 表情包」浮层：
 * - Emoji：7 栏分类（常用/表情/音乐/手势/氛围/日常/符号），点击插入输入框
 * - 表情包：拉取我的表情库（含自己导入 + 从聊天里收藏的别人表情），支持一键导入新表情与点击直发
 */
export function EmojiStickerPopover({
  refreshKey,
  onInsertEmoji,
  onSendSticker,
  onClose,
}: {
  refreshKey: number;
  onInsertEmoji: (emoji: string) => void;
  onSendSticker: (path: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'emoji' | 'sticker'>('emoji');
  const [catId, setCatId] = useState<string>(EMOJI_CATEGORIES[0].id);
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState('');

  const activeCat = EMOJI_CATEGORIES.find((c) => c.id === catId) ?? EMOJI_CATEGORIES[0];

  const loadStickers = async () => {
    setLoading(true);
    setErr('');
    try {
      const list = await api.get<Sticker[]>('/api/composer/stickers?mine=true&limit=100');
      setStickers(list ?? []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '加载表情失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'sticker') loadStickers();
  }, [tab, refreshKey]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const importSticker = async () => {
    setUploading(true);
    setErr('');
    const res = await pickAndUpload('/api/composer/stickers');
    if (res.ok) {
      await loadStickers();
    } else if (res.error) {
      setErr(res.error);
    }
    setUploading(false);
  };

  return (
    <View testID="uc-dm-emoji-popover" style={styles.popover}>
      <View style={styles.popHead}>
        <View style={styles.popTabs} accessibilityRole="tablist">
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'emoji' }}
            onPress={() => setTab('emoji')}
            style={[styles.popTab, tab === 'emoji' && styles.popTabActive]}>
            <Text style={[styles.popTabText, tab === 'emoji' && styles.popTabTextActive]}>Emoji</Text>
          </Pressable>
          <Pressable
            testID="uc-dm-sticker-tab"
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'sticker' }}
            onPress={() => setTab('sticker')}
            style={[styles.popTab, tab === 'sticker' && styles.popTabActive]}>
            <Text style={[styles.popTabText, tab === 'sticker' && styles.popTabTextActive]}>表情包</Text>
          </Pressable>
        </View>
        <Pressable onPress={onClose} hitSlop={8} style={styles.closeBtn} accessibilityLabel="关闭">
          <X size={16} color={colors.mutedForeground} />
        </Pressable>
      </View>

      {tab === 'emoji' ? (
        <View style={{ flex: 1 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.catBar}
            contentContainerStyle={styles.catBarContent}>
            {EMOJI_CATEGORIES.map((cat) => {
              const active = cat.id === activeCat.id;
              return (
                <Pressable
                  key={cat.id}
                  testID={`uc-dm-emoji-cat-${cat.id}`}
                  onPress={() => setCatId(cat.id)}
                  style={[styles.catPill, active && styles.catPillActive]}>
                  <Text style={[styles.catText, active && styles.catTextActive]}>{cat.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <ScrollView
            style={styles.popBody}
            contentContainerStyle={styles.emojiGrid}
            showsVerticalScrollIndicator={false}>
            {activeCat.items.map((em) => (
              <Pressable
                key={`${activeCat.id}-${em}`}
                testID="uc-dm-emoji-cell"
                onPress={() => onInsertEmoji(em)}
                style={styles.emojiCell}>
                <Text style={styles.emojiGlyph}>{em}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <ScrollView style={styles.popBody} contentContainerStyle={styles.stickerGrid} showsVerticalScrollIndicator={false}>
            {loading || uploading ? (
              <View style={styles.centerRow}>
                <ActivityIndicator color={colors.mutedForeground} />
              </View>
            ) : stickers.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>还没有收藏的表情包</Text>
                <Text style={styles.emptySub}>可导入本地图片/GIF，或把别人发的表情存进来</Text>
              </View>
            ) : (
              stickers.map((st) => {
                const uri = mediaUri(st.image);
                return (
                  <Pressable
                    key={st.id}
                    testID="uc-dm-sticker-cell"
                    onPress={() => onSendSticker(st.image)}
                    style={styles.stickerCell}>
                    {uri ? <Image source={{ uri }} style={styles.stickerImg} resizeMode="contain" /> : null}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
          {err ? <Text style={styles.errText}>{err}</Text> : null}
          <Pressable
            testID="uc-dm-sticker-import"
            onPress={importSticker}
            disabled={uploading}
            style={styles.importBar}>
            <Upload size={15} color={colors.strong} strokeWidth={2} />
            <Text style={styles.importText}>{uploading ? '导入中…' : '导入表情包'}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/**
 * 分享站内音乐作品弹层（带真实 1:1 封面，选择后直接作为 EmbeddedTrackCard 发进聊天）
 */
export function TrackShareModal({
  visible,
  onPick,
  onClose,
}: {
  visible: boolean;
  onPick: (trackId: number) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<TrackItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    const timer = setTimeout(() => {
      const path = q.trim()
        ? `/api/tracks?size=30&keyword=${encodeURIComponent(q.trim())}`
        : '/api/tracks?sort=plays&size=30';
      api
        .get<Paged<TrackItem>>(path)
        .then((r) => setItems(r.list ?? []))
        .catch(() => setItems([]))
        .finally(() => setLoading(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [visible, q]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle}>分享作品</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <X size={18} color={colors.mutedForeground} />
            </Pressable>
          </View>
          <View style={styles.searchWrap}>
            <Search size={15} color={colors.mutedForeground} strokeWidth={2} />
            <TextInput
              testID="uc-dm-track-search"
              value={q}
              onChangeText={setQ}
              placeholder="搜索作品名"
              placeholderTextColor={colors.mutedForeground}
              autoFocus
              style={styles.searchInput}
            />
          </View>
          <ScrollView style={styles.trackList} showsVerticalScrollIndicator={false}>
            {loading ? (
              <ActivityIndicator color={colors.mutedForeground} style={{ paddingVertical: 24 }} />
            ) : items.length === 0 ? (
              <Text style={[styles.emptyText, { textAlign: 'center', paddingVertical: 24 }]}>
                没有找到匹配的作品
              </Text>
            ) : (
              items.map((t) => {
                const uri = mediaUri(t.cover);
                return (
                  <Pressable
                    key={t.id}
                    testID="uc-dm-pick-track"
                    onPress={() => onPick(t.id)}
                    style={styles.trackRow}>
                    {uri ? (
                      <Image source={{ uri }} style={styles.trackCover} resizeMode="cover" />
                    ) : (
                      <View style={[styles.trackCover, { backgroundColor: hueColor(t.artist.hue, 28, 22) }]} />
                    )}
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text style={styles.trackTitle} numberOfLines={1}>{t.title}</Text>
                      <Text style={styles.trackSub} numberOfLines={1}>
                        {[t.artist.name, t.bpm ? `${t.bpm} BPM` : null, formatDuration(t.duration)]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    </View>
                    <ArtTrackIcon size={17} color={colors.mutedForeground} />
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  popover: {
    position: 'absolute',
    left: 18,
    bottom: 68,
    width: 344,
    height: 368,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
    zIndex: 30,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 16px 40px rgba(0,0,0,0.36)' } as any) : null),
  },
  popHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  popTabs: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  popTab: { paddingVertical: 2, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null) },
  popTabActive: { borderBottomWidth: 2, borderBottomColor: colors.primary },
  popTabText: { fontSize: 13.5, fontWeight: '500', color: colors.mutedForeground },
  popTabTextActive: { color: colors.strong, fontWeight: '700' },
  closeBtn: { padding: 2, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null) },

  catBar: {
    flexGrow: 0,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  catBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 4,
  },
  catPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  catPillActive: { backgroundColor: colors.elevated },
  catText: { fontSize: 12, fontWeight: '500', color: colors.mutedForeground },
  catTextActive: { color: colors.strong, fontWeight: '700' },

  popBody: { flex: 1 },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 10,
    gap: 2,
  },
  emojiCell: {
    width: 38,
    height: 38,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  emojiGlyph: { fontSize: 22, lineHeight: 27 },

  stickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 10,
    gap: 8,
  },
  stickerCell: {
    width: 68,
    height: 68,
    borderRadius: 10,
    backgroundColor: colors.elevated,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  stickerImg: { width: '100%', height: '100%' },
  centerRow: { width: '100%', paddingVertical: 40, alignItems: 'center' },
  emptyBox: { width: '100%', paddingVertical: 32, alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  emptyText: { fontSize: 13.5, fontWeight: '500', color: colors.strong },
  emptySub: { fontSize: 12, color: colors.mutedForeground, textAlign: 'center' },
  errText: { fontSize: 12, color: colors.destructive, paddingHorizontal: 14, paddingBottom: 6 },
  importBar: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  importText: { fontSize: 13, fontWeight: '600', color: colors.strong },

  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '72%',
    borderRadius: 18,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  modalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: { fontSize: 16, fontWeight: '700', color: colors.strong },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    margin: 14,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.input,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    fontSize: 14,
    color: colors.strong,
    outlineStyle: 'none' as any,
  },
  trackList: { paddingHorizontal: 10, paddingBottom: 14 },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  trackCover: { width: 44, height: 44, borderRadius: 6, backgroundColor: colors.elevated },
  trackTitle: { fontSize: 14, fontWeight: '600', color: colors.strong },
  trackSub: { fontSize: 12, color: colors.mutedForeground },
});
