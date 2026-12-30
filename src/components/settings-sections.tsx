import { ChevronRight } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '@/constants/theme';

export type SettingsModuleKey = 'account' | 'dashboard' | 'notifications' | 'privacy';

export type SettingsModuleMeta = {
  key: SettingsModuleKey;
  title: string;
  desc: string;
  keywords: string;
};

/** 参照 Tumblr 精简为 4 个核心模块，去掉字号/密度/伪开关 */
export const SETTINGS_MODULES: SettingsModuleMeta[] = [
  {
    key: 'account',
    title: '账户',
    desc: '重要设置、过滤与会话',
    keywords: '账户 账号 邮箱 密码 修改密码 过滤 标签 关键词 会话 设备 踢出 黑名单 拉黑 不看他 限制 举报 退出 删除 注销',
  },
  {
    key: 'dashboard',
    title: '首页',
    desc: '外观选项、视频与播放',
    keywords: '首页 外观 主题 浅色 深色 自动 暗黑 减少动态 动效 视频 静音 自动播放 默认 推荐 关注 音量 连播 时间点 缓存 历史',
  },
  {
    key: 'notifications',
    title: '通知',
    desc: '站内提醒、声音与推送',
    keywords: '通知 点赞 回复 评论 关注 转发 引用 提及 私信 投票 合集 公告 提示音 声音 免打扰 桌面 推送',
  },
  {
    key: 'privacy',
    title: '隐私',
    desc: '可见范围、关注申请与数据',
    keywords: '隐私 私密 账号 关注申请 审核 可见 公开 粉丝 互关 回复 隐藏点赞 转发 私信 在线 已读 搜索 推荐 收藏夹 导出 json 反馈 版本',
  },
];

export function SectionCard({
  title,
  desc,
  right,
  children,
}: {
  title?: string;
  desc?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={s.card}>
      {title || right ? (
        <View style={s.cardHead}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            {title ? <Text style={s.cardTitle}>{title}</Text> : null}
            {desc ? <Text style={s.cardDesc}>{desc}</Text> : null}
          </View>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function SwitchItem({
  label,
  desc,
  on,
  disabled = false,
  onToggle,
}: {
  label: string;
  desc?: string;
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled }}
      {...(Platform.OS === 'web' ? ({ 'aria-checked': on } as any) : null)}
      disabled={disabled}
      onPress={onToggle}
      style={[s.switchItem, disabled && { opacity: 0.5 }]}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={s.itemTitle}>{label}</Text>
        {desc ? <Text style={s.itemDesc}>{desc}</Text> : null}
      </View>
      <View style={[s.switchTrack, on && s.switchTrackOn]}>
        <View style={[s.switchThumb, on && s.switchThumbOn]} />
      </View>
    </Pressable>
  );
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { key: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <View style={s.segmentWrap} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((opt) => {
        const active = value === opt.key;
        return (
          <Pressable
            key={opt.key}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.key)}
            style={[s.segmentBtn, active && s.segmentBtnOn]}>
            <Text style={[s.segmentText, active && s.segmentTextOn]} numberOfLines={1}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ChipGroup<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: readonly { key: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <View style={s.chipWrap}>
      {options.map((opt) => {
        const active = value === opt.key;
        return (
          <Pressable
            key={opt.key}
            onPress={() => onChange(opt.key)}
            style={[s.chip, active && s.chipOn]}>
            <Text style={[s.chipText, active && s.chipTextOn]}>{opt.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function LinkItem({
  label,
  desc,
  trailing,
  onPress,
}: {
  label: string;
  desc?: string;
  trailing?: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.linkItem, pressed && { opacity: 0.65 }]}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={s.itemTitle}>{label}</Text>
        {desc ? <Text style={s.itemDesc}>{desc}</Text> : null}
      </View>
      {trailing ? <Text style={s.trailing}>{trailing}</Text> : null}
      <ChevronRight size={15} color={colors.mutedForeground} strokeWidth={2} />
    </Pressable>
  );
}

export function Divider() {
  return <View style={s.divider} />;
}

const s = StyleSheet.create({
  card: {
    padding: 18,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(0,0,0,0.03)' } as any) : null),
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 2,
  },
  cardTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: colors.strong },
  cardDesc: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  itemTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.strong,
    lineHeight: 20,
  },
  itemDesc: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedForeground,
  },
  switchItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingVertical: 2,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  switchTrack: {
    width: 44,
    height: 26,
    borderRadius: 13,
    padding: 3,
    backgroundColor: colors.switchTrack,
    justifyContent: 'center',
    flexShrink: 0,
  },
  switchTrackOn: { backgroundColor: colors.primary },
  switchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.switchThumb,
  },
  switchThumbOn: { alignSelf: 'flex-end', backgroundColor: colors.primaryForeground },
  segmentWrap: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radius.lg,
    backgroundColor: colors.menuSegment,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  segmentBtnOn: { backgroundColor: colors.menuSelected },
  segmentText: { fontSize: 13, fontWeight: '500', color: colors.mutedForeground },
  segmentTextOn: { color: colors.strong, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    height: 31,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.foreground },
  chipTextOn: { color: colors.primaryForeground },
  linkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 3,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  trailing: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
});
