import { Tabs } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import {
  NavDiscoverIcon,
  NavDiscussIcon,
  NavHomeIcon,
  NavMessagesIcon,
  NavPluginsIcon,
  NavProfileIcon,
  NavTracksIcon,
} from '@/components/nav-icons';
import { colors } from '@/constants/theme';
import { useDmUnreadCount, useUnreadCount } from '@/lib/unread';
import { useBreakpoint } from '@/lib/use-breakpoint';

export default function TabsLayout() {
  // 宽屏 Web 用左侧导航，底部 tab 栏隐藏；窄屏/原生保持底部 tab
  const { wide } = useBreakpoint();
  const unreadTotal = useUnreadCount() + useDmUnreadCount();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'none',
        freezeOnBlur: true,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarStyle: wide
          ? { display: 'none' }
          : {
              backgroundColor: colors.background,
              borderTopColor: colors.border,
              borderTopWidth: StyleSheet.hairlineWidth,
              height: 58,
              paddingTop: 6,
            },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '500' },
        sceneStyle: { backgroundColor: colors.background },
      }}>
      <Tabs.Screen
        name="home"
        options={{
          title: '首页',
          tabBarIcon: ({ color, focused }) => <NavHomeIcon size={22} color={color} active={focused} />,
        }}
      />
      <Tabs.Screen
        name="discover"
        options={{
          title: '发现',
          tabBarIcon: ({ color, focused }) => <NavDiscoverIcon size={22} color={color} active={focused} />,
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: '消息',
          tabBarIcon: ({ color, focused }) => (
            <View style={{ position: 'relative' }}>
              <NavMessagesIcon size={21} color={color} active={focused} />
              {unreadTotal > 0 ? (
                <View
                  style={{
                    position: 'absolute',
                    right: -6,
                    top: -3,
                    minWidth: 14,
                    height: 14,
                    paddingHorizontal: 3,
                    borderRadius: 7,
                    backgroundColor: '#ff3b45',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Text style={{ color: '#fff', fontSize: 9, fontWeight: '700' }}>
                    {unreadTotal > 99 ? '99+' : unreadTotal}
                  </Text>
                </View>
              ) : null}
            </View>
          ),
        }}
      />
      <Tabs.Screen name="notifications" options={{ href: null }} />
      <Tabs.Screen
        name="index"
        options={{
          title: '讨论',
          tabBarIcon: ({ color, focused }) => <NavDiscussIcon size={22} color={color} active={focused} />,
        }}
      />
      <Tabs.Screen
        name="tracks"
        options={{
          title: '音乐',
          tabBarIcon: ({ color, focused }) => <NavTracksIcon size={22} color={color} active={focused} />,
        }}
      />
      <Tabs.Screen
        name="plugins"
        options={{
          title: '插件',
          tabBarIcon: ({ color, focused }) => <NavPluginsIcon size={22} color={color} active={focused} />,
        }}
      />
      <Tabs.Screen
        name="me"
        options={{
          title: '我的',
          tabBarIcon: ({ color, focused }) => <NavProfileIcon size={22} color={color} active={focused} />,
        }}
      />
    </Tabs>
  );
}
