import '@/global.css';

import { Redirect, Stack, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ComposerDialog } from '@/components/composer-dialog';
import { MiniPlayer } from '@/components/mini-player';
import { RightRail } from '@/components/right-rail';
import { SideNav } from '@/components/side-nav';
import { colors } from '@/constants/theme';
import { api, setCurrentUserId, setUnauthorizedHandler } from '@/lib/api';
import { restoreAuth, signOut } from '@/lib/auth';
import { ComposerProvider } from '@/lib/composer';
import { AudioPlayerProvider } from '@/lib/player';
import { SessionContext } from '@/lib/session';
import {
  applyLocalPrefs,
  readLocalPrefs,
  readServerSettingsCache,
  saveServerSettingsCache,
  type ServerSettings,
} from '@/lib/settings';
import { playCue } from '@/lib/sound';
import { applyTheme, readThemeChoice } from '@/lib/theme-mode';
import { setDmUnreadCount, setUnreadCount } from '@/lib/unread';
import { CENTER_MAX_WIDTH, useBreakpoint } from '@/lib/use-breakpoint';

/** 未登录可以停留的页面 */
const AUTH_ROUTES = ['/login', '/register', '/forgot-password'];
/** 整屏独占、不显示导航与右栏的页面（引导页需要登录，但不属于登录页） */
const FULLSCREEN_ROUTES = [...AUTH_ROUTES, '/onboarding'];

export default function RootLayout() {
  // 启动时同步读回上次登录态（Web 存在 localStorage），避免刷新后闪一下登录页
  const [restored] = useState(() => restoreAuth());
  // 同步恢复主题与本地偏好：渲染前就写好 data-theme / data-reduce-motion，避免首帧闪烁
  useState(() => {
    applyTheme(readThemeChoice());
    applyLocalPrefs(readLocalPrefs());
    return true;
  });

  // 登录态：null = 未登录，此时只能停留在 /login
  const [userId, setUserId] = useState<number | null>(restored?.userId ?? null);

  // 在子组件发请求前先把身份写进 api 模块（渲染期赋值，静态副作用，无状态变更）
  setCurrentUserId(userId);

  // Web 端按需加载免费商用开源字体 Noto Sans SC（SIL OFL 1.1，fonts.loli.net 国内镜像 unicode-range 分片，原生支持 400/500/600/700）
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (document.getElementById('uc-noto-sans-sc')) return;
    const pre = document.createElement('link');
    pre.rel = 'preconnect';
    pre.href = 'https://gstatic.loli.net';
    pre.crossOrigin = 'anonymous';
    document.head.appendChild(pre);
    const link = document.createElement('link');
    link.id = 'uc-noto-sans-sc';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.loli.net/css2?family=Noto+Sans+SC:wght@400;500;600;700&display=swap';
    document.head.appendChild(link);
  }, []);

  // token 失效时后端返回 401，这里统一把界面切回游客态
  useEffect(() => {
    setUnauthorizedHandler(() => {
      signOut();
      setUnreadCount(0);
      setDmUnreadCount(0);
      setUserId(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // 全局轻量未读轮询（20s，仅标签页可见时）：让左导航/移动端角标跨页面实时更新，并在新增未读时响提示音
  useEffect(() => {
    if (userId == null) {
      setUnreadCount(0);
      setDmUnreadCount(0);
      return;
    }
    let alive = true;
    let prevNotif: number | null = null;
    let prevDm: number | null = null;
    api.get<ServerSettings>('/api/users/me/settings')
      .then((s) => { if (alive && s) saveServerSettingsCache(s); })
      .catch(() => {});
    const pushDesktop = (title: string, body: string) => {
      if (Platform.OS !== 'web' || typeof Notification === 'undefined') return;
      if (!readServerSettingsCache().notifications.desktopNotify) return;
      if (Notification.permission === 'granted') {
        try { new Notification(title, { body }); } catch { /* 忽略受限环境 */ }
      }
    };
    const poll = async () => {
      if (Platform.OS === 'web' && typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      try {
        const [n, m] = await Promise.all([
          api.get<{ count?: number }>('/api/notifications/unread-count'),
          api.get<{ count?: number }>('/api/messages/unread-count'),
        ]);
        if (!alive) return;
        const nc = n?.count ?? 0;
        const mc = m?.count ?? 0;
        if (prevNotif != null && nc > prevNotif) {
          playCue('dynamic');
          pushDesktop('UNDERCURRENT', `你有 ${nc} 条未读互动通知`);
        }
        if (prevDm != null && mc > prevDm) {
          playCue('message');
          pushDesktop('UNDERCURRENT', `你有 ${mc} 条未读私信`);
        }
        prevNotif = nc;
        prevDm = mc;
        setUnreadCount(nc);
        setDmUnreadCount(mc);
      } catch {
        // 静默忽略网络抖动
      }
    };
    poll();
    const timer = setInterval(poll, 20000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [userId]);

  /**
   * Web：中列是独立滚动容器（RNW 的列表内部 div），滚轮落在左右两侧空白处时页面不会动。
   * 这里把「不在中列、也不在可滚动区域/弹层里」的滚轮事件转发给中列最大的滚动容器。
   */
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let cache: { el: HTMLElement | null; at: number } = { el: null, at: 0 };
    const isScroller = (n: HTMLElement) => {
      const s = getComputedStyle(n);
      return (
        (s.overflowY === 'auto' || s.overflowY === 'scroll') && n.scrollHeight > n.clientHeight + 2
      );
    };
    const insideScroller = (el: Element | null) => {
      let n = el as HTMLElement | null;
      while (n && n !== document.body) {
        if (isScroller(n)) return true;
        n = n.parentElement;
      }
      return false;
    };
    /** 中列里面积最大的可滚动元素，就是当前页面的主列表 */
    const pickScroller = () => {
      if (cache.el && document.contains(cache.el) && Date.now() - cache.at < 800) return cache.el;
      const center = document.getElementById('uc-center');
      if (!center) return null;
      let best: HTMLElement | null = null;
      let area = 0;
      for (const n of Array.from(center.querySelectorAll('div')) as HTMLElement[]) {
        if (!isScroller(n)) continue;
        const a = n.clientWidth * n.clientHeight;
        if (a > area) { best = n; area = a; }
      }
      cache = { el: best, at: Date.now() };
      return best;
    };
    const onWheel = (e: WheelEvent) => {
      const t = e.target as Element | null;
      if (!t) return;
      const center = document.getElementById('uc-center');
      if (center && center.contains(t)) return;      // 中列内部交给浏览器
      if (t.closest('[role="dialog"]')) return;      // 弹层内部
      if (insideScroller(t)) return;                 // 侧栏/菜单自己的滚动区
      const scroller = pickScroller();
      if (!scroller) return;
      const before = scroller.scrollTop;
      scroller.scrollTop += e.deltaY;
      if (scroller.scrollTop !== before) e.preventDefault();
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  }, []);

  // 只在 Web 宽屏生效：≥768 左导航，≥1120 右栏；App 恒为单列
  const { wide, xl, width, sideNavWidth, railWidth, centerMaxWidth, profileMaxWidth, pluginsMaxWidth, exploreMaxWidth } = useBreakpoint();

  // 登录相关页面整屏独占：不显示左导航 / 右栏，也不限制中列宽度
  const pathname = usePathname();
  const router = useRouter();
  const authPage = AUTH_ROUTES.includes(pathname);
  const bare = FULLSCREEN_ROUTES.includes(pathname);
  const isPlugins = pathname.startsWith('/plugins');
  const isDiscover = pathname.startsWith('/discover');
  const isProfile = pathname.startsWith('/me') || pathname.startsWith('/u/');
  const isTracks = pathname.startsWith('/tracks');
  const isTrackDetail = pathname.startsWith('/track/');
  const isRatingDetail = pathname.startsWith('/artist/') || pathname.startsWith('/song/');
  const isMessages = pathname.startsWith('/messages') || pathname.startsWith('/notifications');
  const isPostDetail = pathname.startsWith('/post/');
  const isDiscussions = pathname === '/';
  // 个人主页 / 他人主页 / 插件库 / 发现页 / 作品页 / 歌词详情页 / 评分详情页 / 消息页 / 讨论页不放通用右栏，给各自专属布局留出完整画布
  const hideRail = isProfile || pathname.startsWith('/settings') || pathname.startsWith('/collection/') || isPlugins || isDiscover || isTracks || isTrackDetail || isRatingDetail || isMessages || isDiscussions;
  const railVisible = xl && !bare && !hideRail;
  // 右栏首次展示后保持挂载，切去 /discover 再回 /home 只切换显隐，避免重建与重复请求
  const [railMounted, setRailMounted] = useState(railVisible);
  useEffect(() => {
    if (railVisible && !railMounted) setRailMounted(true);
  }, [railVisible, railMounted]);

  // 没登录只能待在登录相关页；已登录就不用再进这些页（引导页需要登录，不受这条限制）
  if (userId == null && !authPage) {
    return <Redirect href="/login" />;
  }
  if (userId != null && authPage) {
    return <Redirect href="/home" />;
  }

  /**
   * 中列相对视口尽量居中，同时为中列与右栏之间保留最小呼吸间距（避免 1120–1280 窄桌面上中列贴死右栏）。
   */
  const centerMax = isDiscover || isProfile
    ? exploreMaxWidth
    : isPlugins || isTracks || isTrackDetail || isMessages || isDiscussions
      ? pluginsMaxWidth
      : hideRail
        ? profileMaxWidth
        : centerMaxWidth;
  const freeSpace = Math.max(0, width - sideNavWidth - (railVisible ? railWidth : 0) - centerMax);
  const minRightGap = width >= 1440 ? 36 : 28;
  // 消息页像 Instagram DM 紧贴收起后的左导航并铺满剩余宽度，不留死黑边
  // 讨论页 1280–1679 之间右移避开左上角固定定位的 UNDERCURRENT ≡ 字标（不改动 side-nav.tsx）
  const centerOffset = isMessages
    ? 0
    : isDiscussions && width >= 1280 && width < 1680
      ? 152
      : xl
        ? railVisible
          ? Math.min(
              railWidth - sideNavWidth,
              Math.max(0, freeSpace - minRightGap * 2),
            )
          : -sideNavWidth
        : 0;

  return (
    <SessionContext.Provider value={{ userId, setUserId }}>
      <AudioPlayerProvider>
      <ComposerProvider>
      <SafeAreaProvider>
        <StatusBar style="auto" />
        <View style={styles.frame}>
          {wide && !bare ? <SideNav /> : null}

          {/* 中列：补偿左右两侧宽度差后，相对整个视口水平居中 */}
          <View
            style={[
              styles.centerArea,
              !bare && centerOffset > 0 && { paddingLeft: centerOffset },
              !bare && centerOffset < 0 && { paddingRight: -centerOffset },
            ]}>
            <View
              nativeID="uc-center"
              style={[
                styles.center,
                wide && !bare && !isMessages && { maxWidth: centerMax },
                isMessages && { flex: 1 },
              ]}>
              {/* 帖子详情外挂返回圆钮：放在 Stack 外侧避免被转场容器 overflow 裁切，与 44px 作者头像垂直居中对齐（top 20 + 18 = 38px） */}
              {Platform.OS === 'web' && isPostDetail && width >= 900 ? (
                <Pressable
                  testID="uc-post-back-btn"
                  onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
                  accessibilityLabel="返回"
                  style={styles.postBackFloating}>
                  <ArrowLeft size={18} color={colors.strong} strokeWidth={2.1} />
                </Pressable>
              ) : null}
              <Stack
                key={userId ?? 'guest'}
                screenOptions={{
                  headerShown: false,
                  // Web 端禁用默认横向推入动画，避免切页抽搐与侧栏溢出晃动
                  animation: Platform.OS === 'web' ? 'none' : undefined,
                  contentStyle: { backgroundColor: colors.background },
                }}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="post/[id]" options={{ headerShown: false }} />
                <Stack.Screen name="track/[id]" options={{ headerShown: false }} />
                <Stack.Screen name="collection/[id]" options={{ headerShown: false }} />
                <Stack.Screen name="settings" options={{ headerShown: false }} />
              </Stack>
            </View>
          </View>

          {xl && !bare && railMounted ? (
            <View style={{ display: railVisible ? 'flex' : 'none' }}>
              <RightRail />
            </View>
          ) : null}
        </View>
        {!bare ? <MiniPlayer /> : null}
        <ComposerDialog />
      </SafeAreaProvider>
      </ComposerProvider>
      </AudioPlayerProvider>
    </SessionContext.Provider>
  );
}

const styles = {
  frame: {
    flex: 1,
    flexDirection: 'row' as const,
    backgroundColor: colors.background,
  },
  /** 中列占位区：占满导航与右栏之间的剩余宽度，并把内容水平居中 */
  centerArea: {
    flex: 1,
    flexDirection: 'row' as const,
    justifyContent: 'center' as const,
    minWidth: 0,
    backgroundColor: colors.background,
  },
  center: {
    width: '100%',
    position: 'relative' as const,
    backgroundColor: colors.background,
  },
  postBackFloating: {
    position: 'absolute' as const,
    top: 20,
    left: -56,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    zIndex: 20,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  centerWide: {
    maxWidth: CENTER_MAX_WIDTH,
  },
};
