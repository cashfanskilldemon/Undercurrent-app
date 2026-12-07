import { Bookmark, Heart, MessageCircle, Repeat2, Share2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, icon, space, type } from '@/constants/theme';
import { formatCount } from '@/lib/format';

export type ActionBarProps = {
  likes: number;
  replies: number;
  reposts: number;
  liked: boolean;
  saved: boolean;
  onLike: () => void;
  onReply: () => void;
  onRepost: () => void;
  onShare: () => void;
  onSave: () => void;
};

type ActionKind = 'like' | 'reply' | 'repost' | 'share' | 'save';
type BurstState =
  | 'like-on'
  | 'like-off'
  | 'save-on'
  | 'save-off'
  | 'reply-tap'
  | 'repost-tap'
  | 'share-tap'
  | null;

const BURST_MS: Record<Exclude<BurstState, null>, number> = {
  'like-on': 460,
  'like-off': 240,
  'save-on': 380,
  'save-off': 220,
  'reply-tap': 340,
  'repost-tap': 400,
  'share-tap': 320,
};

/** 五动作：点赞 / 评论 / 转发 / 分享 / 收藏（顺序与 Web 版一致） */
export function ActionBar({
  likes,
  replies,
  reposts,
  liked,
  saved,
  onLike,
  onReply,
  onRepost,
  onShare,
  onSave,
}: ActionBarProps) {
  const idle = colors.action;
  return (
    <View style={styles.row}>
      <Action
        kind="like"
        label={formatCount(likes)}
        tint={liked ? colors.destructive : idle}
        active={liked}
        onPress={onLike}
        nextBurst={() => (liked ? 'like-off' : 'like-on')}
        icon={
          <Heart
            size={icon.size}
            strokeWidth={icon.stroke}
            color={liked ? colors.destructive : idle}
            fill={liked ? colors.destructive : 'none'}
          />
        }
      />
      <Action
        kind="reply"
        label={formatCount(replies)}
        tint={idle}
        onPress={onReply}
        nextBurst={() => 'reply-tap'}
        icon={<MessageCircle size={icon.size} strokeWidth={icon.stroke} color={idle} />}
      />
      <Action
        kind="repost"
        label={reposts ? formatCount(reposts) : ''}
        tint={idle}
        onPress={onRepost}
        nextBurst={() => 'repost-tap'}
        icon={<Repeat2 size={icon.size} strokeWidth={icon.stroke} color={idle} />}
      />
      <Action
        kind="share"
        tint={idle}
        onPress={onShare}
        nextBurst={() => 'share-tap'}
        icon={<Share2 size={icon.size} strokeWidth={icon.stroke} color={idle} />}
      />
      <Action
        kind="save"
        tint={saved ? colors.primary : idle}
        active={saved}
        onPress={onSave}
        nextBurst={() => (saved ? 'save-off' : 'save-on')}
        icon={
          <Bookmark
            size={icon.size}
            strokeWidth={icon.stroke}
            color={saved ? colors.primary : idle}
            fill={saved ? colors.primary : 'none'}
          />
        }
      />
    </View>
  );
}

function Action({
  kind,
  icon: node,
  label,
  tint,
  active,
  onPress,
  nextBurst,
}: {
  kind: ActionKind;
  icon: React.ReactNode;
  label?: string;
  tint: string;
  active?: boolean;
  onPress: () => void;
  nextBurst: () => Exclude<BurstState, null>;
}) {
  const [burst, setBurst] = useState<BurstState>(null);
  const scale = useRef(new Animated.Value(1)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (rafRef.current != null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const triggerBurst = () => {
    const target = nextBurst();
    if (Platform.OS === 'web') {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (rafRef.current != null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafRef.current);
      }
      // 先清一帧再加标记，连续快速点击也能从 0% 重播关键帧
      setBurst(null);
      rafRef.current = requestAnimationFrame(() => {
        setBurst(target);
        timerRef.current = setTimeout(() => setBurst(null), BURST_MS[target]);
      });
      return;
    }
    scale.stopAnimation();
    const isStrong = target === 'like-on' || target === 'save-on' || target === 'repost-tap';
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.78, duration: 75, useNativeDriver: true }),
      Animated.spring(scale, {
        toValue: isStrong ? 1.24 : 1.12,
        speed: 32,
        bounciness: 14,
        useNativeDriver: true,
      }),
      Animated.spring(scale, { toValue: 1, speed: 28, bounciness: 8, useNativeDriver: true }),
    ]).start();
  };

  const handlePress = () => {
    triggerBurst();
    onPress();
  };

  const iconTestId = burst ? `uc-anim-${burst}` : `uc-action-icon-${kind}`;

  return (
    <Pressable
      testID={`uc-action-${kind}`}
      accessibilityRole="button"
      accessibilityState={active !== undefined ? { selected: active } : undefined}
      onPress={handlePress}
      hitSlop={10}
      style={({ pressed }) => [styles.action, pressed && Platform.OS !== 'web' && styles.pressed]}>
      <Animated.View
        testID={iconTestId}
        style={[styles.iconWrap, Platform.OS !== 'web' && { transform: [{ scale }] }]}>
        {node}
      </Animated.View>
      {label ? (
        <Text testID={`uc-action-count-${kind}`} style={[styles.count, { color: tint }]}>
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 30, marginTop: space.md },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 28 },
  iconWrap: { alignItems: 'center', justifyContent: 'center', position: 'relative' },
  pressed: { opacity: 0.55 },
  count: { ...type.num },
});
