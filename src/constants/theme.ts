/**
 * 主题令牌。Web 端用 CSS 变量（global.css 按 data-theme 切深/浅），原生端吃暗色 fallback。
 * 数值来源：Web 版 oklch 变量换算成 sRGB（RN 不支持 oklch）。
 * Web 源：Undercurrent-web/public/index.html + assets/index-*.css
 */
import { Platform } from 'react-native';

const web = Platform.OS === 'web';
/** Web 拿 var(--x, 暗色兜底)，原生拿暗色兜底 */
const token = (name: string, fallback: string) =>
  web ? `var(--uc-${name}, ${fallback})` : fallback;

export const colors = {
  /** 中性深黑 / 白 */
  background: token('bg', '#0a0a0a'),
  /** 纯净冷白 / 近黑 */
  foreground: token('fg', '#f3f5f7'),
  /** 强对比正文：深色纯白 / 浅色近黑 */
  strong: token('strong', '#ffffff'),
  /** 卡片底 */
  card: token('card', '#101010'),
  /** 抬升层 */
  elevated: token('elevated', '#181818'),
  /** 按钮/胶囊底 */
  accent: token('accent', '#1e1e1e'),
  /** 输入框底 */
  input: token('input', '#1e1e1e'),
  /** 次级文字（暗色 #9a9a9a / 浅色 #525252，确保灰底上清晰可读） */
  mutedForeground: token('muted', '#9a9a9a'),
  /** 互动栏图标与计数（比次级时间更清晰） */
  action: token('action', '#b5b5b5'),

  /** 分隔线 */
  border: token('border', '#262626'),
  /** 按钮/胶囊描边 */
  borderStrong: token('border-strong', '#3a3a3a'),

  /** 主强调色（纯黑白规则，2026-12-03 弃用酸性黄绿）：暗色=白底黑字，浅色=黑底白字 */
  primary: token('primary', '#ffffff'),
  primaryForeground: token('primary-fg', '#0a0a0a'),

  /** 点赞红 / 危险操作红 */
  destructive: token('destructive', '#ff3b45'),
  /** 铁锈色 */
  rust: token('rust', '#e07144'),

  /** 菜单弹层专用 */
  menuBg: token('menu-bg', '#181818'),
  menuBorder: token('menu-border', '#2c2c2c'),
  menuPressed: token('menu-pressed', '#262626'),
  menuDivider: token('menu-divider', '#282828'),
  menuSegment: token('menu-segment', '#101010'),
  menuSelected: token('menu-selected', '#2c2c2c'),
  switchTrack: token('switch-track', '#4a4a4a'),
  switchThumb: token('switch-thumb', '#ffffff'),

  /** 悬停卡片按钮：浅色=关注黑底/发消息白底，暗色=关注白底/发消息深底带描边 */
  hoverFollowBg: token('hover-follow-bg', '#ffffff'),
  hoverFollowFg: token('hover-follow-fg', '#0a0a0a'),
  hoverFollowOnBg: token('hover-follow-on-bg', '#242424'),
  hoverFollowOnFg: token('hover-follow-on-fg', '#ffffff'),
  hoverFollowOnBorder: token('hover-follow-on-border', '#4a4a4a'),
  hoverMessageBg: token('hover-message-bg', '#2a2a2a'),
  hoverMessageFg: token('hover-message-fg', '#ffffff'),
  hoverMessageBorder: token('hover-message-border', '#4a4a4a'),
} as const;

export const radius = {
  sm: 6,
  md: 8,
  lg: 10,
  xl: 14,
  full: 999,
} as const;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** 字号/行高，正文 14/21.5 与 Web 的 0.875rem 对齐 */
export const type = {
  display: { fontSize: 20, lineHeight: 24, letterSpacing: 1.6, fontWeight: '700' as const },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '600' as const },
  body: { fontSize: 14, lineHeight: 21.5, fontWeight: '400' as const },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '500' as const },
  small: { fontSize: 12.5, lineHeight: 18, fontWeight: '400' as const },
  caption: { fontSize: 11.5, lineHeight: 16, fontWeight: '400' as const },
  num: { fontSize: 12.5, lineHeight: 18, fontWeight: '400' as const, fontVariant: ['tabular-nums'] as const },
} as const;

/** 互动图标统一 18px / 1.7 描边 */
export const icon = {
  size: 18,
  stroke: 1.7,
  tab: 22,
} as const;

/** hue(0-360) → hsl 色块，用于无头像图的用户占位 */
export function hueColor(hue: number, s = 38, l = 32) {
  return `hsl(${hue}, ${s}%, ${l}%)`;
}

export function hueText(hue: number) {
  return `hsl(${hue}, 55%, 88%)`;
}
