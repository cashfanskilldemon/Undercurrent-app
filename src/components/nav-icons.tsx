import type { ColorValue } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

export type NavIconProps = {
  size?: number;
  color?: ColorValue;
  active?: boolean;
};

/**
 * UNDERCURRENT 左侧导航 & 底部 Tab 极简定制图标套系。
 * 遵循 2–4 笔触克制原则：统一圆头等宽线条 + 充足留白 + 零冗余外框，
 * 视觉语汇对齐 logo.tsx；选中态仅以柔和墨面填充与微粗笔触区隔，纯黑白自适应深/浅双色。
 */

/** 首页：一笔连贯屋檐小屋 + 极简拱门 */
export function NavHomeIcon({ size = 28, color = 'currentColor', active = false }: NavIconProps) {
  const sw = active ? 1.75 : 1.45;
  return (
    <Svg width={size} height={size} viewBox="2 2.3 20 20" fill="none">
      <Path
        d="M4.2 10.7L11.1 4.6C11.6 4.15 12.4 4.15 12.9 4.6L19.8 10.7V18.3C19.8 19.45 18.85 20.4 17.7 20.4H6.3C5.15 20.4 4.2 19.45 4.2 18.3V10.7Z"
        fill={active ? color : 'none'}
        fillOpacity={active ? 0.14 : 0}
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M9.6 20.4V15.7C9.6 14.35 10.67 13.3 12 13.3C13.33 13.3 14.4 14.35 14.4 15.7V20.4"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** 发现：极简放大镜 + 内置微小星芒 */
export function NavDiscoverIcon({ size = 28, color = 'currentColor', active = false }: NavIconProps) {
  const sw = active ? 1.75 : 1.45;
  return (
    <Svg width={size} height={size} viewBox="2.2 2.2 20 20" fill="none">
      <Circle
        cx={10.8}
        cy={10.8}
        r={6.7}
        fill={active ? color : 'none'}
        fillOpacity={active ? 0.14 : 0}
        stroke={color}
        strokeWidth={sw}
      />
      <Path
        d="M16 16L20.3 20.3"
        stroke={color}
        strokeWidth={active ? 1.9 : 1.6}
        strokeLinecap="round"
      />
      <Path
        d="M10.8 8.3L11.35 10.05L13.1 10.6L11.35 11.15L10.8 12.9L10.25 11.15L8.5 10.6L10.25 10.05Z"
        fill={color}
      />
    </Svg>
  );
}

/** 消息：极简圆角弧盖信封（与「讨论」声纹气泡明显区隔） */
export function NavMessagesIcon({ size = 28, color = 'currentColor', active = false }: NavIconProps) {
  const sw = active ? 1.75 : 1.45;
  return (
    <Svg width={size} height={size} viewBox="2 2 20 20" fill="none">
      <Path
        d="M5.8 5.6H18.2C19.65 5.6 20.8 6.75 20.8 8.2V15.8C20.8 17.25 19.65 18.4 18.2 18.4H5.8C4.35 18.4 3.2 17.25 3.2 15.8V8.2C3.2 6.75 4.35 5.6 5.8 5.6Z"
        fill={active ? color : 'none'}
        fillOpacity={active ? 0.14 : 0}
        stroke={color}
        strokeWidth={sw}
        strokeLinejoin="round"
      />
      <Path
        d="M4.2 7.5L10.75 12.15C11.5 12.68 12.5 12.68 13.25 12.15L19.8 7.5"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** 讨论：留白感对话气泡 + 三段极短声纹 */
export function NavDiscussIcon({ size = 28, color = 'currentColor', active = false }: NavIconProps) {
  const sw = active ? 1.75 : 1.45;
  return (
    <Svg width={size} height={size} viewBox="2.1 2 20 20" fill="none">
      <Path
        d="M4.2 12C4.2 7.45 7.65 4.1 12.1 4.1C16.55 4.1 20 7.45 20 11.75C20 16.05 16.55 19.3 12.1 19.3C10.85 19.3 9.65 19.05 8.55 18.55L4.4 19.9L5.55 16.15C4.7 14.95 4.2 13.55 4.2 12Z"
        fill={active ? color : 'none'}
        fillOpacity={active ? 0.14 : 0}
        stroke={color}
        strokeWidth={sw}
        strokeLinejoin="round"
      />
      <Line x1={9.1} y1={10.5} x2={9.1} y2={13} stroke={color} strokeWidth={sw} strokeLinecap="round" />
      <Line x1={12.1} y1={8.9} x2={12.1} y2={14.6} stroke={color} strokeWidth={sw} strokeLinecap="round" />
      <Line x1={15.1} y1={10.8} x2={15.1} y2={12.7} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    </Svg>
  );
}

/** 音乐：极简连梁双八分音符（三笔完成，去繁就简，一眼识别） */
export function NavTracksIcon({ size = 28, color = 'currentColor', active = false }: NavIconProps) {
  const sw = active ? 1.85 : 1.5;
  return (
    <Svg width={size} height={size} viewBox="1.5 1.8 20 20" fill="none">
      <Path
        d="M9.5 16.5V6.6L18.1 4.4V14.6"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle
        cx={7.2}
        cy={16.5}
        r={2.3}
        fill={active ? color : 'none'}
        fillOpacity={active ? 0.22 : 0}
        stroke={color}
        strokeWidth={sw}
      />
      <Circle
        cx={15.8}
        cy={14.6}
        r={2.3}
        fill={active ? color : 'none'}
        fillOpacity={active ? 0.22 : 0}
        stroke={color}
        strokeWidth={sw}
      />
    </Svg>
  );
}

/** 插件：极简双脚插头（圆润外壳 + 垂直短线，呼应音频插件接入语汇） */
export function NavPluginsIcon({ size = 28, color = 'currentColor', active = false }: NavIconProps) {
  const sw = active ? 1.7 : 1.4;
  return (
    <Svg width={size} height={size} viewBox="2.5 2.75 19 19" fill="none">
      {/* 双插脚 */}
      <Line x1={8.8} y1={4.2} x2={8.8} y2={8.7} stroke={color} strokeWidth={sw} strokeLinecap="round" />
      <Line x1={15.2} y1={4.2} x2={15.2} y2={8.7} stroke={color} strokeWidth={sw} strokeLinecap="round" />
      {/* 插头主体 */}
      <Path
        d="M5.6 8.7H18.4V11.8C18.4 15.3 15.5 18 12 18C8.5 18 5.6 15.3 5.6 11.8V8.7Z"
        fill={active ? color : 'none'}
        fillOpacity={active ? 0.16 : 0}
        stroke={color}
        strokeWidth={sw}
        strokeLinejoin="round"
      />
      {/* 底部接线 */}
      <Line x1={12} y1={18} x2={12} y2={20.4} stroke={color} strokeWidth={sw} strokeLinecap="round" />
    </Svg>
  );
}

/** 新建：断角方框 + 干净斜笔锋 */
export function NavComposeIcon({ size = 28, color = 'currentColor', active = false }: NavIconProps) {
  const sw = active ? 1.75 : 1.5;
  return (
    <Svg width={size} height={size} viewBox="1.85 2.15 20 20" fill="none">
      <Path
        d="M12.2 4.8H7.2C5.45 4.8 4.1 6.15 4.1 7.9V16.8C4.1 18.55 5.45 19.9 7.2 19.9H16.1C17.85 19.9 19.2 18.55 19.2 16.8V11.8"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
      />
      <Path
        d="M10.4 13.6L19.6 4.4"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** 我的：无外圈极简人像（与首页、发现保持同等呼吸留白） */
export function NavProfileIcon({ size = 28, color = 'currentColor', active = false }: NavIconProps) {
  const sw = active ? 1.7 : 1.4;
  return (
    <Svg width={size} height={size} viewBox="2.5 2.65 19 19" fill="none">
      <Circle
        cx={12}
        cy={8.4}
        r={3.7}
        fill={active ? color : 'none'}
        fillOpacity={active ? 0.16 : 0}
        stroke={color}
        strokeWidth={sw}
      />
      <Path
        d="M5.2 19.6C6.4 16.15 8.95 14.3 12 14.3C15.05 14.3 17.6 16.15 18.8 19.6"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** 登录：极简门框 + 滑入箭头 */
export function NavLoginIcon({ size = 28, color = 'currentColor', active = false }: NavIconProps) {
  const sw = active ? 1.75 : 1.45;
  return (
    <Svg width={size} height={size} viewBox="2 2 20 20" fill="none">
      <Path
        d="M14.2 4.6H17.6C18.8 4.6 19.8 5.6 19.8 6.8V17.2C19.8 18.4 18.8 19.4 17.6 19.4H14.2"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
      />
      <Path
        d="M4.2 12H14.3M10.7 8.4L14.4 12L10.7 15.6"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
