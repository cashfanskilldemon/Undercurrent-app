import { Plus } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { colors } from '@/constants/theme';

const INNER_SIZE = 74;
const RING_GAP = 4;
const RING_SIZE = INNER_SIZE + RING_GAP * 2 + 2;

/**
 * 个人主页 / 他人主页「日常 / 新建」圆圈（参照 Instagram 精选双环质感）：
 * 1px 细外环 + 4px 底色留白 + 74px 封面图/柔底加号，弱对比高质感、不死黑不厚重。
 */
export function HighlightCircle({
  label,
  testID,
  onPress,
  variant = 'story',
  name = '',
  hue = 122,
  cover,
}: {
  label: string;
  testID?: string;
  onPress: () => void;
  variant?: 'story' | 'add';
  name?: string;
  hue?: number;
  cover?: string | null;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
      hitSlop={4}>
      <View style={styles.outerRing}>
        <View style={styles.innerGap}>
          {variant === 'add' ? (
            <View style={styles.addInner}>
              <Plus size={30} color={colors.mutedForeground} strokeWidth={1.35} />
            </View>
          ) : (
            <View style={styles.coverWrap}>
              <Avatar name={name} hue={hue} avatar={cover} size={INNER_SIZE} />
            </View>
          )}
        </View>
      </View>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: {
    alignItems: 'center',
    gap: 8,
    width: RING_SIZE,
    marginRight: 24,
  },
  pressed: {
    opacity: 0.72,
  },
  outerRing: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  innerGap: {
    padding: RING_GAP,
    borderRadius: 999,
    backgroundColor: colors.background,
  },
  coverWrap: {
    width: INNER_SIZE,
    height: INNER_SIZE,
    borderRadius: INNER_SIZE / 2,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  addInner: {
    width: INNER_SIZE,
    height: INNER_SIZE,
    borderRadius: INNER_SIZE / 2,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '500',
    color: colors.foreground,
    textAlign: 'center',
    maxWidth: RING_SIZE + 8,
  },
});
