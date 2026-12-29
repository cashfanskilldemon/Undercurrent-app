import { usePathname, router } from 'expo-router';
import { useState, type ComponentType } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Logo } from '@/components/logo';
import {
  NavComposeIcon,
  NavDiscoverIcon,
  NavDiscussIcon,
  NavHomeIcon,
  NavLoginIcon,
  NavMessagesIcon,
  NavPluginsIcon,
  NavProfileIcon,
  NavTracksIcon,
  type NavIconProps,
} from '@/components/nav-icons';
import { SideMenu } from '@/components/side-menu';
import { colors, radius, space } from '@/constants/theme';
import { useComposer } from '@/lib/composer';
import { useAudioPlayer } from '@/lib/player';
import { useSession } from '@/lib/session';
import { SIDE_NAV_WIDTH, useBreakpoint } from '@/lib/use-breakpoint';
import { useDmUnreadCount, useUnreadCount } from '@/lib/unread';

const NAV = [
  { href: '/home', label: '首页', Icon: NavHomeIcon },
  { href: '/discover', label: '发现', Icon: NavDiscoverIcon },
  { href: '/messages', label: '消息', Icon: NavMessagesIcon },
  { href: '/', label: '讨论', Icon: NavDiscussIcon },
  { href: '/tracks', label: '音乐', Icon: NavTracksIcon },
  { href: '/plugins', label: '插件', Icon: NavPluginsIcon },
] as const;

/** 帖子详情页算「讨论」的延伸；历史 /notifications 路由也归入「消息」高亮 */
function isActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/' || pathname.startsWith('/post');
  if (href === '/messages') return pathname.startsWith('/messages') || pathname.startsWith('/notifications');
  return pathname === href || pathname.startsWith(`${href}/`);
}

type IconType = ComponentType<NavIconProps>;

/**
 * 尺寸取自 Instagram 桌面端导航（2025 版）：
 * 折叠胶囊 48×48、图标 24、展开宽 196、圆角 8、图标与文字间距 16、行间距 4
 */
const ITEM_HEIGHT = 48;
const COLLAPSED_WIDTH = 48;
const EXPANDED_NAV_WIDTH = 200;
const EXPANDED_COMPOSE_WIDTH = 170;
const ICON_SIZE = 28;
const LABEL_GAP = 16;

/**
 * 单个导航行：悬停时胶囊从左向右推出，文字跟着胶囊一起从左侧滑入（CSS transition 驱动）。
 * hover 事件绑在会变宽的按钮本身 —— 鼠标跟随时不会被判定为「离开」而立刻收回。
 * 动画样式写在 global.css 的 [data-testid='nav-pill']，避开 RN Web SSR 的样式编译器。
 */
function NavRow({
  label,
  Icon,
  active,
  badge,
  variant = 'nav',
  onPress,
}: {
  label: string;
  Icon: IconType;
  active: boolean;
  badge?: number;
  variant?: 'nav' | 'compose';
  onPress: () => void;
}) {
  const isCompose = variant === 'compose';
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const web = Platform.OS === 'web';

  const hoverProps = web
    ? {
        onMouseMove: () => setHovered(true),
        onMouseLeave: () => setHovered(false),
      }
    : {};

  const expanded = hovered || pressed;
  const width = expanded
    ? isCompose
      ? EXPANDED_COMPOSE_WIDTH
      : EXPANDED_NAV_WIDTH
    : COLLAPSED_WIDTH;
  /** 发帖与普通行同一套底色：不再用强调色，只保留悬停胶囊 */
  const bg = expanded ? colors.elevated : 'transparent';
  /** 选中态不换颜色，只把图标轻微放大（见 iconSlot 的 nav-icon 过渡） */
  const iconColor = colors.foreground;

  // Web 端位移/透明度全部交给 CSS；原生端没有 hover，直接给最终值
  const labelFx = web
    ? null
    : { opacity: expanded ? 1 : 0, transform: [{ translateX: expanded ? 0 : -LABEL_GAP }] };

  return (
    <View style={[styles.itemWrap, isCompose && styles.composeWrap]}>
      <Pressable
        testID={expanded ? 'nav-pill-open' : 'nav-pill'}
        onPress={onPress}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        {...hoverProps}
        style={[styles.item, { width, backgroundColor: bg }, pressed && styles.pressed]}
        accessibilityLabel={label}>
        <View style={styles.iconSlot}>
          {/* 选中态只放大图标，不改颜色/线宽；过渡写在 global.css 的 nav-icon 上 */}
          <View testID="nav-icon" style={active ? styles.iconActive : undefined}>
            <Icon size={ICON_SIZE} color={iconColor} active={active} />
          </View>
          {!isCompose && !!badge && badge > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
            </View>
          )}
        </View>
        <Text
          testID="nav-label"
          style={[styles.label, labelFx]}
          numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
    </View>
  );
}

/** 宽屏 Web 的 Instagram 式左导航：窄图标栏，悬停时胶囊 + 文字一起从左向右推出 */
export function SideNav() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { openComposer } = useComposer();
  const { current: playingTrack } = useAudioPlayer();
  const { userId } = useSession();
  const unread = useUnreadCount();
  const dmUnread = useDmUnreadCount();
  const { width, height, sideNavWidth } = useBreakpoint();
  const isMessages = pathname.startsWith('/messages') || pathname.startsWith('/notifications');
  const isTrackDetail = pathname.startsWith('/track/');
  /** 品牌文字标伸到导航右侧空白里；消息页与 1440~1679 作品详情收起为纯图标窄栏，避免压住正文 */
  const showWordmark = width >= 1440 && !isMessages && !(isTrackDetail && width < 1680);
  const compactH = height < 720;
  const navPadTop = Math.max(insets.top, compactH ? 14 : 20);

  const loggedIn = userId != null;
  const meActive = pathname === '/me' || pathname.startsWith('/me/');

  return (
    <View
      style={[
        styles.nav,
        isMessages && styles.navRailBorder,
        {
          width: sideNavWidth,
          paddingTop: navPadTop,
          paddingBottom: playingTrack ? 86 : 20,
        },
      ]}>
      <Pressable
        onPress={() => router.push('/')}
        style={[
          styles.logoBtn,
          { width: sideNavWidth, marginBottom: compactH ? space.sm : space.lg },
        ]}
        accessibilityLabel="UNDERCURRENT 首页">
        {/* 横向锁定：波浪标居中于左栏，英文标挂在右侧空白里 */}
        <View
          style={[
            styles.brandRow,
            !showWordmark && { width: sideNavWidth },
            { paddingLeft: Math.round((sideNavWidth - 34) / 2) },
          ]}
          pointerEvents="none">
          <Logo size={34} />
          {showWordmark ? (
            <Text testID="brand-wordmark" style={[styles.brandText, Platform.OS === 'web' && styles.brandTextWeb]} numberOfLines={1}>
              UNDERCURRENT
            </Text>
          ) : null}
        </View>
      </Pressable>

      {/* LOGO 旁的菜单：无文字标（<1440）或消息页时收进窄栏内，避免越界撞到返回按钮 */}
      <SideMenu
        left={showWordmark ? sideNavWidth + 134 : Math.round((sideNavWidth - 34) / 2)}
        top={showWordmark ? navPadTop + 5 : navPadTop + 50}
      />

      <View style={styles.menuArea}>
        <View style={styles.menu}>
          {NAV.map(({ href, label, Icon }) => (
            <NavRow
              key={href}
              label={label}
              Icon={Icon}
              active={isActive(pathname, href)}
              badge={loggedIn && href === '/messages' ? unread + dmUnread : undefined}
              onPress={() => router.push(href)}
            />
          ))}
        </View>
      </View>

      <NavRow
        label="新建"
        Icon={NavComposeIcon}
        variant="compose"
        active={false}
        onPress={() => openComposer('post')}
      />

      {loggedIn ? (
        <NavRow
          label="我的"
          Icon={NavProfileIcon}
          active={meActive}
          onPress={() => router.push('/me')}
        />
      ) : (
        <NavRow
          label="登录"
          Icon={NavLoginIcon}
          active={pathname === '/login'}
          onPress={() => router.push('/login')}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  nav: {
    width: SIDE_NAV_WIDTH,
    flexShrink: 0,
    alignItems: 'center',
    paddingBottom: 20,
    backgroundColor: colors.background,
    /** 下拉菜单要浮在内容之上：nav 需定位，否则 zIndex 不生效 */
    position: 'relative',
    zIndex: 30,
  },
  navRailBorder: {
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  /** 品牌区：波浪标居中在 80px 栏里，英文标横向挂在它右侧（横排容器宽于栏，避免被 80px 截断） */
  logoBtn: {
    width: SIDE_NAV_WIDTH,
    height: 44,
    marginBottom: space.lg,
  },
  brandRow: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: 44,
    width: 260,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 23,
  },
  /** 品牌文字标：纯白、字号比导航大一号、圆体（Web 用内置 Nunito） */
  brandText: {
    marginLeft: 10,
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: colors.strong,
  },
  brandTextWeb: { fontFamily: 'Undercurrent Rounded' },
  menuArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  /** Ins 导航行间距 4px */
  menu: { gap: 4, alignItems: 'center' },
  /** 固定锚点宽度，展开的胶囊只向右溢出，不会被居中容器裁掉 */
  itemWrap: { width: COLLAPSED_WIDTH, alignItems: 'flex-start' },
  item: {
    height: ITEM_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: 12,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  iconSlot: { width: ICON_SIZE, alignItems: 'center', justifyContent: 'center' },
  /** 选中态：轻微放大，颜色保持不变 */
  iconActive: { transform: [{ scale: 1.08 }] },
  pressed: { opacity: 0.6 },
  /** Ins 导航文字 16px / 常规字重 */
  label: {
    marginLeft: LABEL_GAP,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.foreground,
    flexShrink: 0,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.destructive,
    borderWidth: 1.5,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: { fontSize: 10, lineHeight: 12, fontWeight: '700', color: '#fff', fontVariant: ['tabular-nums'] },
  composeWrap: { width: COLLAPSED_WIDTH, alignItems: 'flex-start', marginBottom: 4 },
});
