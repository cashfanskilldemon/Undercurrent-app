import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { colors, space, type } from '@/constants/theme';
import { formatCount } from '@/lib/format';

/** 互动栏 5 枚极简定制图标（对齐左侧导航圆头描边语汇，viewBox="2 2 20 20"） */
const ACTION_ICON_SIZE = 21;
const ACTION_SW = 1.65;

function ActionLikeIcon({ color, filled }: { color: string; filled: boolean }) {
  return (
    <Svg width={ACTION_ICON_SIZE} height={ACTION_ICON_SIZE} viewBox="2 2 20 20" fill="none" stroke={color}>
      <Path
        d="M12 19.6L5.1 13.1C3.2 11.2 3.2 8 5.2 6.1C7 4.4 9.9 4.7 11.5 6.6L12 7.2L12.5 6.6C14.1 4.7 17 4.4 18.8 6.1C20.8 8 20.8 11.2 18.9 13.1L12 19.6Z"
        strokeWidth={ACTION_SW}
        strokeLinejoin="round"
        fill={filled ? color : 'none'}
      />
    </Svg>
  );
}

function ActionReplyIcon({ color }: { color: string }) {
  return (
    <Svg width={ACTION_ICON_SIZE} height={ACTION_ICON_SIZE} viewBox="2 2 20 20" fill="none" stroke={color}>
      <Path
        d="M4.2 12C4.2 7.45 7.65 4.1 12.1 4.1C16.55 4.1 20 7.45 20 11.75C20 16.05 16.55 19.3 12.1 19.3C10.85 19.3 9.65 19.05 8.55 18.55L4.4 19.9L5.55 16.15C4.7 14.95 4.2 13.55 4.2 12Z"
        strokeWidth={ACTION_SW}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ActionRepostIcon({ color }: { color: string }) {
  return (
    <Svg width={ACTION_ICON_SIZE} height={ACTION_ICON_SIZE} viewBox="2 2 20 20" fill="none" stroke={color}>
      <Path
        d="M17.2 5.4L19.6 7.8L17.2 10.2M5.2 11.6V10.4C5.2 8.95 6.35 7.8 7.8 7.8H19.4"
        strokeWidth={ACTION_SW}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M6.8 18.6L4.4 16.2L6.8 13.8M18.8 12.4V13.6C18.8 15.05 17.65 16.2 16.2 16.2H4.6"
        strokeWidth={ACTION_SW}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ActionShareIcon({ color }: { color: string }) {
  return (
    <Svg width={ACTION_ICON_SIZE} height={ACTION_ICON_SIZE} viewBox="2 2 20 20" fill="none" stroke={color}>
      <Circle cx={17.4} cy={6.2} r={2.2} strokeWidth={ACTION_SW} />
      <Circle cx={6.6} cy={12} r={2.2} strokeWidth={ACTION_SW} />
      <Circle cx={17.4} cy={17.8} r={2.2} strokeWidth={ACTION_SW} />
      <Line x1={8.5} y1={11} x2={15.5} y2={7.2} strokeWidth={1.6} strokeLinecap="round" />
      <Line x1={8.5} y1={13} x2={15.5} y2={16.8} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

function ActionSaveIcon({ color, filled }: { color: string; filled: boolean }) {
  return (
    <Svg width={ACTION_ICON_SIZE} height={ACTION_ICON_SIZE} viewBox="2 2 20 20" fill="none" stroke={color}>
      <Path
        d="M6.4 6.5C6.4 5.15 7.45 4.1 8.8 4.1H15.2C16.55 4.1 17.6 5.15 17.6 6.5V19.6L12.7 16.1C12.28 15.8 11.72 15.8 11.3 16.1L6.4 19.6V6.5Z"
        strokeWidth={ACTION_SW}
        strokeLinejoin="round"
        fill={filled ? color : 'none'}
      />
    </Svg>
  );
}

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
        icon={<ActionLikeIcon color={liked ? colors.destructive : idle} filled={liked} />}
      />
      <Action
        kind="reply"
        label={formatCount(replies)}
        tint={idle}
        onPress={onReply}
        nextBurst={() => 'reply-tap'}
        icon={<ActionReplyIcon color={idle} />}
      />
      <Action
        kind="repost"
        label={reposts ? formatCount(reposts) : ''}
        tint={idle}
        onPress={onRepost}
        nextBurst={() => 'repost-tap'}
        icon={<ActionRepostIcon color={idle} />}
      />
      <Action
        kind="share"
        tint={idle}
        onPress={onShare}
        nextBurst={() => 'share-tap'}
        icon={<ActionShareIcon color={idle} />}
      />
      <Action
        kind="save"
        tint={saved ? colors.primary : idle}
        active={saved}
        onPress={onSave}
        nextBurst={() => (saved ? 'save-off' : 'save-on')}
        icon={<ActionSaveIcon color={saved ? colors.primary : idle} filled={saved} />}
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 28, marginTop: space.md + 2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  iconWrap: { alignItems: 'center', justifyContent: 'center', position: 'relative' },
  pressed: { opacity: 0.55 },
  count: { ...type.num, fontSize: 13.5, lineHeight: 18 },
});
