import { Platform, useWindowDimensions } from 'react-native';

/** 宽屏下的中列基准最大宽度：Threads 内容列 640，这里比它稍宽一点 */
export const CENTER_MAX_WIDTH = 680;
/** 左侧导航基准宽（Instagram 式窄图标栏，图标居中） */
export const SIDE_NAV_WIDTH = 80;
/** 右侧推荐栏基准宽（参照 Threads 紧凑右栏比例） */
export const RAIL_WIDTH = 300;

const clamp = (val: number, min: number, max: number) => Math.min(max, Math.max(min, val));

/**
 * 响应式断点与自适应尺寸：只在 Web 上生效，App（iOS/Android）永远是单列手机布局。
 *   wide = ≥768px   左侧导航出现，底部 tab 隐藏（两栏）
 *   xl   = ≥1120px  右侧推荐栏出现（三栏），中列与右栏随视口宽高动态缩放
 */
export function useBreakpoint() {
  const { width, height } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const wide = isWeb && width >= 768;
  const xl = isWeb && width >= 1120;

  const sideNavWidth = isWeb && width >= 1600 ? 88 : SIDE_NAV_WIDTH;
  const railWidth = xl ? Math.round(clamp(width * 0.195, 268, 320)) : RAIL_WIDTH;
  const centerMaxWidth =
    isWeb && width >= 1600 ? Math.round(clamp(width * 0.37, CENTER_MAX_WIDTH, 720)) : CENTER_MAX_WIDTH;
  const profileMaxWidth =
    isWeb && width >= 1600 ? Math.round(clamp(width * 0.56, 935, 1040)) : 935;
  const pluginsMaxWidth =
    isWeb && width >= 1440 ? Math.round(clamp(width * 0.76, 1120, 1240)) : 1120;
  const exploreMaxWidth =
    isWeb ? Math.round(clamp(width * 0.78, 1120, 1480)) : 1120;

  return {
    isWeb,
    wide,
    xl,
    width,
    height,
    sideNavWidth,
    railWidth,
    centerMaxWidth,
    profileMaxWidth,
    pluginsMaxWidth,
    exploreMaxWidth,
  };
}
