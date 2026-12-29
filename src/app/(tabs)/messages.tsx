import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowUp,
  BadgeCheck,
  Bell,
  BookmarkPlus,
  Check,
  Heart,
  MessageCircle,
  Search,
  Sparkles,
  SquarePen,
  UserPlus,
  X,
} from 'lucide-react-native';
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import {
  ArtEmojiIcon,
  ArtImageIcon,
  ArtSendIcon,
  ArtTrackIcon,
  EmojiStickerPopover,
  TrackShareModal,
} from '@/components/dm-attachments';
import { EmbeddedTrackCard } from '@/components/embedded-track-card';
import { ErrorView } from '@/components/feedback';
import { ForwardedPostCard } from '@/components/forward-post-modal';
import { mediaUri } from '@/components/post-grid';
import { colors, radius } from '@/constants/theme';
import { api } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { downscaleDataUrl, pickImageDataUrl, uploadDataUrl } from '@/lib/image-upload';
import { useAudioPlayer } from '@/lib/player';
import { useSession } from '@/lib/session';
import type {
  ConversationItem,
  DirectMessageItem,
  NotificationItem,
  NotificationPage,
  UserProfile,
} from '@/lib/types';
import { setDmUnreadCount, setUnreadCount } from '@/lib/unread';
import { useBreakpoint } from '@/lib/use-breakpoint';

const NOTIF_ICONS = {
  like: Heart,
  reply: MessageCircle,
  follow: UserPlus,
  system: Sparkles,
} as const;

const GAP_DIVIDER_MS = 5 * 60 * 1000;

function parseTimeMs(raw?: string | null): number {
  if (!raw) return 0;
  const d = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

function formatDividerTime(raw?: string | null): string {
  const ms = parseTimeMs(raw);
  if (!ms) return '';
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return `今天 ${hh}:${mm}`;
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const isYest =
    d.getFullYear() === yest.getFullYear() &&
    d.getMonth() === yest.getMonth() &&
    d.getDate() === yest.getDate();
  if (isYest) return `昨天 ${hh}:${mm}`;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hh}:${mm}`;
}

/**
 * 消息页（Instagram DM × 纯黑白极简两栏分屏）：
 * - 左栏：私信 / 通知双模式切换 + 新建私信 + 搜索 + 会话列表（仅未读小圆点，无噪点）
 * - 右栏：极简气泡对话（连续同人收紧合并头像，5 分钟分隔时间线）或通知列表
 * - 轻量可见性轮询：仅停留本页且标签页可见时 4s 增量拉当前会话，10s 刷列表
 */
export default function MessagesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ to?: string; tab?: string }>();
  const insets = useSafeAreaInsets();
  const { wide } = useBreakpoint();
  const { userId } = useSession();
  const { current: playingTrack } = useAudioPlayer();

  const [mode, setMode] = useState<'dm' | 'notif'>(params.tab === 'notif' ? 'notif' : 'dm');
  const [convs, setConvs] = useState<ConversationItem[]>([]);
  const [convLoading, setConvLoading] = useState(true);
  const [convError, setConvError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [filterQ, setFilterQ] = useState('');
  const [dmFilter, setDmFilter] = useState<'all' | 'unread'>('all');

  const [messages, setMessages] = useState<DirectMessageItem[]>([]);
  const [msgLoading, setMsgLoading] = useState(false);
  const [msgErr, setMsgErr] = useState<string | null>(null);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [popOpen, setPopOpen] = useState(false);
  const [trackOpen, setTrackOpen] = useState(false);
  const [stickerRefreshKey, setStickerRefreshKey] = useState(0);
  const [savedStickers, setSavedStickers] = useState<Record<string, boolean>>({});
  const [lightboxUri, setLightboxUri] = useState<string | null>(null);

  const [notifs, setNotifs] = useState<NotificationItem[]>([]);
  const [notifUnread, setNotifUnread] = useState(0);
  const [notifLoading, setNotifLoading] = useState(false);

  const [newOpen, setNewOpen] = useState(false);
  const [openErr, setOpenErr] = useState<string | null>(null);
  const [userQ, setUserQ] = useState('');
  const [userHits, setUserHits] = useState<UserProfile[]>([]);
  const [userLoading, setUserLoading] = useState(false);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSnapConvRef = useRef<number | null>(null);
  const activeIdRef = useRef<number | null>(null);
  const convCountRef = useRef(0);
  const lastMsgIdRef = useRef<number>(0);
  const openedHandleRef = useRef<string | null>(null);
  const focusedRef = useRef(true);
  const [threadReady, setThreadReady] = useState(true);

  activeIdRef.current = activeId;
  convCountRef.current = convs.length;

  const scrollToBottom = useCallback((animated = false) => {
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => {
      scrollTimerRef.current = null;
      scrollRef.current?.scrollToEnd({ animated });
    }, animated ? 30 : 0);
  }, []);

  useEffect(() => () => {
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
  }, []);

  const syncDmBadge = useCallback((list: ConversationItem[]) => {
    setDmUnreadCount(list.reduce((sum, c) => sum + (c.unreadCount || 0), 0));
  }, []);

  const loadConversations = useCallback(
    async (silent = false) => {
      if (!userId) return;
      if (!silent) setConvLoading(true);
      try {
        const list = await api.get<ConversationItem[]>('/api/messages/conversations');
        setConvs(list);
        syncDmBadge(list);
        setConvError(null);
      } catch (e) {
        if (!silent) setConvError(e instanceof Error ? e.message : '加载失败');
      } finally {
        if (!silent) setConvLoading(false);
      }
    },
    [userId, syncDmBadge],
  );

  const markConvRead = useCallback(
    async (convId: number) => {
      try {
        await api.post(`/api/messages/conversations/${convId}/read`);
        setConvs((prev) => {
          const next = prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c));
          syncDmBadge(next);
          return next;
        });
      } catch {
        // 静默
      }
    },
    [syncDmBadge],
  );

  const loadThread = useCallback(
    async (convId: number, afterId?: number) => {
      if (!userId) return;
      if (!afterId) {
        setMsgLoading(true);
        setMsgErr(null);
      }
      try {
        const path = afterId
          ? `/api/messages/conversations/${convId}/messages?afterId=${afterId}&limit=50`
          : `/api/messages/conversations/${convId}/messages?limit=50`;
        const rows = await api.get<DirectMessageItem[]>(path);
        if (activeIdRef.current !== convId) return;
        if (afterId) {
          if (rows.length > 0) {
            setMessages((prev) => {
              const seen = new Set(prev.map((m) => m.id));
              const added = rows.filter((m) => !seen.has(m.id));
              return added.length ? [...prev, ...added] : prev;
            });
            lastMsgIdRef.current = rows[rows.length - 1].id;
            const hasIncoming = rows.some((m) => m.senderId !== userId);
            if (hasIncoming) markConvRead(convId);
            scrollToBottom(true);
          }
        } else {
          pendingSnapConvRef.current = rows.length > 0 ? convId : null;
          setMessages(rows);
          setHasMoreHistory(rows.length >= 50);
          lastMsgIdRef.current = rows.length ? rows[rows.length - 1].id : 0;
          if (rows.length === 0) setThreadReady(true);
          markConvRead(convId);
        }
      } catch (e) {
        if (!afterId) {
          pendingSnapConvRef.current = null;
          setThreadReady(true);
          setMsgErr(e instanceof Error ? e.message : '加载消息失败');
        }
      } finally {
        if (!afterId) setMsgLoading(false);
      }
    },
    [userId, markConvRead, scrollToBottom],
  );

  const loadNotifications = useCallback(async () => {
    if (!userId) return;
    setNotifLoading(true);
    try {
      const res = await api.get<NotificationPage>('/api/notifications?size=50');
      setNotifs(res.list ?? []);
      setNotifUnread(res.unreadCount ?? 0);
      setUnreadCount(res.unreadCount ?? 0);
    } catch {
      // 保留旧列表
    } finally {
      setNotifLoading(false);
    }
  }, [userId]);

  const openPeer = useCallback(
    async (opts: { handle?: string; peerId?: number }) => {
      if (!userId) return;
      try {
        const conv = await api.post<ConversationItem>('/api/messages/conversations', opts);
        setMode('dm');
        setConvs((prev) => {
          const rest = prev.filter((c) => c.id !== conv.id);
          return [conv, ...rest];
        });
        setActiveId(conv.id);
        setNewOpen(false);
        setUserQ('');
      } catch (e) {
        const msg = e instanceof Error ? e.message : '无法发起私信';
        setOpenErr(msg);
        setSendErr(msg);
      }
    },
    [userId],
  );

  const loadOlderMessages = async () => {
    if (!activeId || !messages.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const oldestId = messages[0].id;
      const older = await api.get<DirectMessageItem[]>(
        `/api/messages/conversations/${activeId}/messages?beforeId=${oldestId}&limit=50`,
      );
      if (activeIdRef.current !== activeId) return;
      setHasMoreHistory(older.length >= 50);
      if (older.length > 0) {
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          return [...older.filter((m) => !seen.has(m.id)), ...prev];
        });
      }
    } catch {
      setMsgErr('加载更早消息失败');
    } finally {
      setLoadingOlder(false);
    }
  };

  // 首屏加载 + 页面聚焦时刷会话与通知
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      loadConversations(convCountRef.current > 0);
      loadNotifications();
      return () => {
        focusedRef.current = false;
      };
    }, [loadConversations, loadNotifications]),
  );

  // URL ?to=handle 自动打开或新建会话
  useEffect(() => {
    const target = params.to?.trim();
    if (!target || !userId || openedHandleRef.current === target) return;
    openedHandleRef.current = target;
    openPeer({ handle: target });
  }, [params.to, userId, openPeer]);

  // 切换选中会话时立即清空旧列表并在首帧贴底后再显示，避免图片会话闪跳抽搐
  useEffect(() => {
    if (scrollTimerRef.current) {
      clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = null;
    }
    if (!activeId) {
      pendingSnapConvRef.current = null;
      setMessages([]);
      setHasMoreHistory(false);
      setThreadReady(true);
      lastMsgIdRef.current = 0;
      return;
    }
    pendingSnapConvRef.current = activeId;
    setThreadReady(false);
    setMessages([]);
    setHasMoreHistory(false);
    lastMsgIdRef.current = 0;
    setSendErr(null);
    setPopOpen(false);
    loadThread(activeId);
  }, [activeId, loadThread]);

  // 初始消息落盘后等一帧测量贴底，再一次性显示（内容未超一屏时也能兜底显出）
  useEffect(() => {
    if (threadReady || !messages.length || pendingSnapConvRef.current !== activeId) return;
    let cancelled = false;
    const snap = () => {
      if (cancelled) return;
      scrollRef.current?.scrollToEnd({ animated: false });
      pendingSnapConvRef.current = null;
      setThreadReady(true);
    };
    if (typeof requestAnimationFrame === 'function') {
      const id = requestAnimationFrame(() => requestAnimationFrame(snap));
      return () => {
        cancelled = true;
        cancelAnimationFrame(id);
      };
    }
    const t = setTimeout(snap, 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [activeId, messages, threadReady]);

  // 可见性感知轻量轮询：会话 4s 增量、列表 10s
  useEffect(() => {
    if (!userId) return;
    const isVisible = () =>
      focusedRef.current &&
      (Platform.OS !== 'web' || typeof document === 'undefined' || document.visibilityState === 'visible');

    const msgTimer = setInterval(() => {
      if (!isVisible() || mode !== 'dm' || !activeIdRef.current) return;
      loadThread(activeIdRef.current, lastMsgIdRef.current || undefined);
    }, 4000);

    const listTimer = setInterval(() => {
      if (!isVisible()) return;
      loadConversations(true);
    }, 10000);

    return () => {
      clearInterval(msgTimer);
      clearInterval(listTimer);
    };
  }, [userId, mode, loadThread, loadConversations]);

  // 新建私信弹层：按关键词查库内真实用户
  useEffect(() => {
    if (!newOpen || !userId) return;
    const timer = setTimeout(async () => {
      setUserLoading(true);
      try {
        const q = userQ.trim();
        const path = q
          ? `/api/users/suggested?q=${encodeURIComponent(q)}&limit=20`
          : '/api/users/suggested?limit=20';
        const list = await api.get<UserProfile[]>(path);
        setUserHits(list.filter((u) => u.id !== userId));
      } catch {
        setUserHits([]);
      } finally {
        setUserLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [newOpen, userQ, userId]);

  const sendPayload = async (payload: {
    msgType: 'text' | 'image' | 'sticker' | 'track' | 'post';
    content?: string;
    mediaUrl?: string;
    trackId?: number;
    postId?: number;
  }) => {
    if (sending || !activeId) return;
    setSending(true);
    setSendErr(null);
    try {
      const sent = await api.post<DirectMessageItem>(
        `/api/messages/conversations/${activeId}/messages`,
        payload,
      );
      if (payload.msgType === 'text') setDraft('');
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      lastMsgIdRef.current = sent.id;
      const preview =
        sent.msgType === 'image'
          ? '[图片]'
          : sent.msgType === 'sticker'
            ? '[表情]'
            : sent.msgType === 'track'
              ? `[作品] ${sent.track?.title ?? ''}`
              : sent.msgType === 'post'
                ? `[转发] ${(sent.post?.body ?? '').slice(0, 28)}`
                : sent.content;
      setConvs((prev) => {
        const cur = prev.find((c) => c.id === activeId);
        if (!cur) return prev;
        const nextRemaining =
          cur.remainingFreeMessages != null
            ? Math.max(0, cur.remainingFreeMessages - 1)
            : cur.remainingFreeMessages;
        const updated: ConversationItem = {
          ...cur,
          lastMessage: preview,
          lastSenderId: sent.senderId,
          lastMessageAt: sent.createdAt,
          unreadCount: 0,
          remainingFreeMessages: nextRemaining,
        };
        return [updated, ...prev.filter((c) => c.id !== activeId)];
      });
      scrollToBottom(true);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '发送失败';
      setSendErr(msg);
      if (msg.includes('3 条') || msg.includes('回关')) {
        loadConversations(true);
      }
    } finally {
      setSending(false);
    }
  };

  const sendMessage = () => {
    const content = draft.trim();
    if (!content) return;
    sendPayload({ msgType: 'text', content });
  };

  const pickAndSendImage = async () => {
    if (!activeId || uploadingImg || sending) return;
    setSendErr(null);
    const picked = await pickImageDataUrl();
    if (!picked.ok || !picked.dataUrl) {
      if (picked.error) setSendErr(picked.error);
      return;
    }
    setUploadingImg(true);
    try {
      const isGif = picked.dataUrl.startsWith('data:image/gif');
      const ready = isGif ? picked.dataUrl : await downscaleDataUrl(picked.dataUrl, 1400, 0.88);
      const up = await uploadDataUrl('/api/composer/image', ready, picked.fileName);
      if (!up.ok || !up.path) {
        setSendErr(up.error ?? '图片上传失败');
        return;
      }
      await sendPayload({ msgType: 'image', mediaUrl: up.path });
    } finally {
      setUploadingImg(false);
    }
  };

  const savePeerSticker = async (imagePath?: string | null) => {
    if (!imagePath || savedStickers[imagePath]) return;
    try {
      await api.post('/api/composer/stickers/save', { image: imagePath });
      setSavedStickers((prev) => ({ ...prev, [imagePath]: true }));
      setStickerRefreshKey((k) => k + 1);
    } catch (e) {
      setSendErr(e instanceof Error ? e.message : '收藏表情失败');
    }
  };

  const readAllNotifs = async () => {
    try {
      await api.post('/api/notifications/read-all');
      setNotifUnread(0);
      setUnreadCount(0);
      setNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      // 静默
    }
  };

  const openNotif = async (item: NotificationItem) => {
    if (!item.read) {
      try {
        await api.post(`/api/notifications/${item.id}/read`);
        setNotifs((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
        setNotifUnread((n) => {
          const next = Math.max(0, n - 1);
          setUnreadCount(next);
          return next;
        });
      } catch {
        // 静默
      }
    }
    if (item.href) {
      router.push(item.href.replace('/threads/', '/post/').replace('/posts/', '/post/') as any);
    }
  };

  const filteredConvs = useMemo(() => {
    const q = filterQ.trim().toLowerCase();
    return convs.filter((c) => {
      if (dmFilter === 'unread' && !(c.unreadCount > 0)) return false;
      if (!q) return true;
      return (
        c.peer.name.toLowerCase().includes(q) ||
        c.peer.handle.toLowerCase().includes(q) ||
        (c.lastMessage ?? '').toLowerCase().includes(q)
      );
    });
  }, [convs, filterQ, dmFilter]);

  const activeConv = convs.find((c) => c.id === activeId) ?? null;
  const firstUnreadConv = convs.find((c) => c.unreadCount > 0) ?? null;
  const freeLeft = activeConv?.remainingFreeMessages ?? null;
  const quotaBlocked = freeLeft != null && freeLeft <= 0;
  const dmUnreadTotal = convs.reduce((s, c) => s + (c.unreadCount || 0), 0);
  const unreadConvCount = convs.filter((c) => c.unreadCount > 0).length;
  const bottomOffset = playingTrack ? 70 : 0;

  if (userId == null) {
    return (
      <View style={styles.guest}>
        <Text style={styles.guestTitle}>登录后查看消息</Text>
        <Text style={styles.guestHint}>私信沟通 beat、混音、合作以及互动提醒都在这里。</Text>
        <Pressable onPress={() => router.push('/login')} style={styles.primaryBtn}>
          <Text style={styles.primaryBtnText}>去登录</Text>
        </Pressable>
      </View>
    );
  }

  const showListPane = wide || (mode === 'dm' && !activeConv) || mode === 'notif';
  const showChatPane = wide || (mode === 'dm' && Boolean(activeConv));

  return (
    <View
      testID="uc-messages-screen"
      style={[
        styles.screen,
        { paddingBottom: bottomOffset },
        Platform.OS === 'web' ? ({ height: '100vh' } as any) : null,
      ]}>
      <View style={[styles.shell, wide && styles.shellWide]}>
        {/* 左栏：会话列表 / 切换通知 */}
        {showListPane ? (
          <View
            style={[
              styles.listPaneBase,
              wide ? styles.listPaneWide : styles.listPaneNarrow,
            ]}>
            {/* 私信 / 通知 顶栏双 Tab：等宽 68px 高，底线与右侧 chatHead 齐平 */}
            <View
              style={[
                styles.modeTabs,
                wide ? styles.modeTabsWide : { paddingTop: insets.top, height: insets.top + 54 },
              ]}
              accessibilityRole="tablist"
              accessibilityLabel="消息分类">
              <Pressable
                testID="uc-msg-tab-dm"
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'dm' }}
                onPress={() => setMode('dm')}
                style={styles.modeTab}>
                <Text style={[styles.modeTabText, mode === 'dm' && styles.modeTabTextActive]}>私信</Text>
                {dmUnreadTotal > 0 ? (
                  <View style={styles.tabBadge}>
                    <Text style={styles.tabBadgeText}>{dmUnreadTotal > 99 ? '99+' : dmUnreadTotal}</Text>
                  </View>
                ) : null}
              </Pressable>
              <Pressable
                testID="uc-msg-tab-notif"
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'notif' }}
                onPress={() => {
                  setMode('notif');
                  loadNotifications();
                }}
                style={styles.modeTab}>
                <Text style={[styles.modeTabText, mode === 'notif' && styles.modeTabTextActive]}>通知</Text>
                {notifUnread > 0 ? (
                  <View style={styles.tabBadge}>
                    <Text style={styles.tabBadgeText}>{notifUnread > 99 ? '99+' : notifUnread}</Text>
                  </View>
                ) : null}
              </Pressable>
              <View
                pointerEvents="none"
                testID="uc-msg-tab-indicator"
                style={[
                  styles.modeTabIndicatorSlot,
                  Platform.OS === 'web'
                    ? ({ transform: mode === 'notif' ? 'translateX(100%)' : 'translateX(0%)' } as any)
                    : { left: mode === 'notif' ? '50%' : '0%' },
                ]}>
                <View style={styles.modeTabIndicatorBar} />
              </View>
            </View>

            {mode === 'dm' ? (
              <>
                <View style={styles.searchRow}>
                  <View style={styles.searchWrap}>
                    <Search size={15} color={colors.mutedForeground} strokeWidth={2} />
                    <TextInput
                      testID="uc-dm-search"
                      value={filterQ}
                      onChangeText={setFilterQ}
                      placeholder="搜索对话"
                      placeholderTextColor={colors.mutedForeground}
                      style={styles.searchInput}
                    />
                    {filterQ ? (
                      <Pressable onPress={() => setFilterQ('')} hitSlop={6} accessibilityLabel="清除搜索">
                        <X size={14} color={colors.mutedForeground} />
                      </Pressable>
                    ) : null}
                  </View>
                  <Pressable
                    testID="uc-dm-new-btn"
                    onPress={() => setNewOpen(true)}
                    hitSlop={6}
                    style={styles.newDmBtn}
                    accessibilityLabel="新建私信">
                    <SquarePen size={17} color={colors.strong} strokeWidth={1.9} />
                  </Pressable>
                </View>

                <View style={styles.filterChips}>
                  <Pressable
                    testID="uc-dm-filter-all"
                    onPress={() => setDmFilter('all')}
                    style={[styles.filterChip, dmFilter === 'all' && styles.filterChipOn]}>
                    <Text style={[styles.filterChipText, dmFilter === 'all' && styles.filterChipTextOn]}>
                      全部
                    </Text>
                  </Pressable>
                  <Pressable
                    testID="uc-dm-filter-unread"
                    onPress={() => setDmFilter('unread')}
                    style={[styles.filterChip, dmFilter === 'unread' && styles.filterChipOn]}>
                    <Text style={[styles.filterChipText, dmFilter === 'unread' && styles.filterChipTextOn]}>
                      {unreadConvCount > 0 ? `未读 ${unreadConvCount}` : '未读'}
                    </Text>
                  </Pressable>
                </View>

                {convError && !convs.length ? (
                  <ErrorView message={convError} onRetry={() => loadConversations(false)} />
                ) : convLoading && !convs.length ? (
                  <ActivityIndicator color={colors.mutedForeground} style={{ paddingVertical: 28 }} />
                ) : filteredConvs.length === 0 ? (
                  <View style={styles.emptyList}>
                    <Text style={styles.emptyHint}>
                      {filterQ ? '没找到匹配的会话' : dmFilter === 'unread' ? '没有未读私信' : '还没有私信对话'}
                    </Text>
                    {dmFilter === 'unread' && !filterQ ? (
                      <Pressable onPress={() => setDmFilter('all')} style={styles.ghostPill}>
                        <Text style={styles.ghostPillText}>查看全部对话</Text>
                      </Pressable>
                    ) : !filterQ ? (
                      <Pressable onPress={() => setNewOpen(true)} style={styles.ghostPill}>
                        <Text style={styles.ghostPillText}>发起私信</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : (
                  <ScrollView
                    showsVerticalScrollIndicator={false}
                    style={styles.convScroll}
                    contentContainerStyle={{ paddingVertical: 4, gap: 2 }}>
                    {filteredConvs.map((c) => {
                      const active = c.id === activeId;
                      const unread = c.unreadCount > 0;
                      const preview = c.lastMessage
                        ? `${c.lastSenderId === userId ? '你: ' : ''}${c.lastMessage}`
                        : '打个招呼吧';
                      return (
                        <Pressable
                          key={c.id}
                          testID="uc-dm-conv-row"
                          onPress={() => setActiveId(c.id)}
                          style={[styles.convRow, active && styles.convRowActive]}>
                          <View style={styles.avatarWrap}>
                            <Avatar
                              name={c.peer.name}
                              hue={c.peer.hue}
                              avatar={c.peer.avatar}
                              size={46}
                            />
                            {c.peerOnline ? <View style={styles.onlineDot} /> : null}
                          </View>
                          <View style={styles.convMeta}>
                            <View style={styles.convTop}>
                              <View style={styles.nameRow}>
                                <Text
                                  style={[styles.convName, unread && styles.convNameUnread]}
                                  numberOfLines={1}>
                                  {c.peer.name}
                                </Text>
                                {c.peer.verified ? (
                                  <BadgeCheck size={13} color="#3897f0" strokeWidth={2.2} />
                                ) : null}
                              </View>
                              <Text style={[styles.convTime, unread && styles.convTimeUnread]}>
                                {relativeTime(c.lastMessageAt ?? '')}
                              </Text>
                            </View>
                            <View style={styles.convBottom}>
                              <Text
                                style={[
                                  styles.convPreview,
                                  unread && styles.convPreviewUnread,
                                ]}
                                numberOfLines={1}>
                                {preview}
                              </Text>
                              {c.unreadCount > 1 ? (
                                <View style={styles.unreadCountPill}>
                                  <Text style={styles.unreadCountText}>
                                    {c.unreadCount > 99 ? '99+' : c.unreadCount}
                                  </Text>
                                </View>
                              ) : unread ? (
                                <View style={styles.unreadDot} />
                              ) : null}
                            </View>
                          </View>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
              </>
            ) : !wide ? (
              <NotifList
                items={notifs}
                unread={notifUnread}
                loading={notifLoading}
                onReadAll={readAllNotifs}
                onOpen={openNotif}
              />
            ) : (
              <View style={styles.notifSideHint}>
                <Text style={styles.emptyHint}>
                  {notifUnread > 0 ? `${notifUnread} 条互动未读` : '所有互动提醒都已读'}
                </Text>
                <Pressable
                  onPress={readAllNotifs}
                  disabled={notifUnread === 0}
                  style={[styles.ghostPill, notifUnread === 0 && { opacity: 0.4 }]}>
                  <Text style={styles.ghostPillText}>全部已读</Text>
                </Pressable>
              </View>
            )}
          </View>
        ) : null}

        {/* 右栏：对话气泡区 或 通知流 */}
        {mode === 'notif' && wide ? (
          <View style={styles.chatPane}>
            <NotifList
              items={notifs}
              unread={notifUnread}
              loading={notifLoading}
              onReadAll={readAllNotifs}
              onOpen={openNotif}
              showHeader
            />
          </View>
        ) : showChatPane ? (
          <View style={styles.chatPane}>
            {!activeConv ? (
              <View style={styles.emptyChat}>
                {sendErr ? (
                  <Text testID="uc-dm-open-err" style={styles.sendErr}>
                    {sendErr}
                  </Text>
                ) : null}
                <View style={styles.emptyCard}>
                  <View style={styles.emptyCircle}>
                    <ArtSendIcon size={26} color={colors.strong} />
                  </View>
                  <Text style={styles.emptyChatTitle}>你的消息</Text>
                  <Text style={styles.emptyHint}>给社区里的制作人、乐手发私信聊 beat 或合作</Text>
                  <View style={styles.emptyActions}>
                    <Pressable onPress={() => setNewOpen(true)} style={styles.primaryBtn}>
                      <Text style={styles.primaryBtnText}>新建私信</Text>
                    </Pressable>
                    {firstUnreadConv ? (
                      <Pressable
                        testID="uc-dm-open-unread"
                        onPress={() => setActiveId(firstUnreadConv.id)}
                        style={styles.ghostPillLg}>
                        <View style={styles.unreadDotSm} />
                        <Text style={styles.ghostPillText}>
                          查看未读 · {firstUnreadConv.peer.name}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </View>
            ) : (
              <>
                <View style={[styles.chatHead, !wide && { paddingTop: Math.max(insets.top, 10), height: 'auto', paddingBottom: 10 }]}>
                  {!wide ? (
                    <Pressable
                      onPress={() => setActiveId(null)}
                      hitSlop={8}
                      style={styles.backIcon}
                      accessibilityLabel="返回">
                      <ArrowLeft size={20} color={colors.strong} strokeWidth={2.1} />
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => router.push(`/u/${activeConv.peer.handle}`)}
                    style={styles.peerBtn}>
                    <View style={styles.avatarWrap}>
                      <Avatar
                        name={activeConv.peer.name}
                        hue={activeConv.peer.hue}
                        avatar={activeConv.peer.avatar}
                        size={38}
                      />
                      {activeConv.peerOnline ? <View style={styles.onlineDotSm} /> : null}
                    </View>
                    <View style={{ minWidth: 0 }}>
                      <View style={styles.nameRow}>
                        <Text style={styles.peerName} numberOfLines={1}>{activeConv.peer.name}</Text>
                        {activeConv.peer.verified ? (
                          <BadgeCheck size={14} color="#3897f0" strokeWidth={2.2} />
                        ) : null}
                      </View>
                      <Text style={styles.peerHandle} numberOfLines={1}>
                        @{activeConv.peer.handle}{activeConv.peerOnline ? ' · 在线' : ''}
                      </Text>
                    </View>
                  </Pressable>
                </View>

                <ScrollView
                  ref={scrollRef}
                  showsVerticalScrollIndicator={false}
                  style={[styles.msgScroll, !threadReady && messages.length > 0 && { opacity: 0 }]}
                  contentContainerStyle={styles.msgContent}
                  onContentSizeChange={() => {
                    if (pendingSnapConvRef.current != null && pendingSnapConvRef.current === activeId && messages.length > 0) {
                      scrollRef.current?.scrollToEnd({ animated: false });
                    }
                  }}>
                  {hasMoreHistory && messages.length > 0 ? (
                    <Pressable
                      testID="uc-dm-load-older"
                      onPress={loadOlderMessages}
                      disabled={loadingOlder}
                      style={{ alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 14 }}>
                      <Text style={{ fontSize: 12.5, color: colors.mutedForeground }}>
                        {loadingOlder ? '加载中…' : '加载更早消息'}
                      </Text>
                    </Pressable>
                  ) : null}
                  {msgErr && !messages.length ? (
                    <ErrorView message={msgErr} onRetry={() => activeId && loadThread(activeId)} />
                  ) : msgLoading && !messages.length ? (
                    <ActivityIndicator color={colors.mutedForeground} style={{ paddingVertical: 30 }} />
                  ) : messages.length === 0 ? (
                    <Text style={styles.msgEmptyTip}>还没有消息，先打个招呼吧</Text>
                  ) : (
                    messages.map((m, i) => {
                      const mine = m.senderId === userId;
                      const prev = i > 0 ? messages[i - 1] : null;
                      const next = i < messages.length - 1 ? messages[i + 1] : null;
                      const showDivider =
                        !prev || parseTimeMs(m.createdAt) - parseTimeMs(prev.createdAt) > GAP_DIVIDER_MS;
                      const sameAsPrev = !showDivider && prev?.senderId === m.senderId;
                      const sameAsNext =
                        next &&
                        next.senderId === m.senderId &&
                        parseTimeMs(next.createdAt) - parseTimeMs(m.createdAt) <= GAP_DIVIDER_MS;

                      return (
                        <View key={m.id}>
                          {showDivider ? (
                            <Text style={styles.timeDivider}>{formatDividerTime(m.createdAt)}</Text>
                          ) : null}
                          <View
                            style={[
                              styles.bubbleRow,
                              mine ? styles.bubbleRowMine : styles.bubbleRowPeer,
                              { marginTop: sameAsPrev ? 3 : 12 },
                            ]}>
                            {!mine ? (
                              <View style={styles.peerAvatarSlot}>
                                {!sameAsNext ? (
                                  <Avatar
                                    name={activeConv.peer.name}
                                    hue={activeConv.peer.hue}
                                    avatar={activeConv.peer.avatar}
                                    size={26}
                                  />
                                ) : null}
                              </View>
                            ) : null}
                            {(() => {
                              const kind = m.msgType || 'text';
                              if (kind === 'sticker' && m.mediaUrl) {
                                const uri = mediaUri(m.mediaUrl);
                                const isSaved = Boolean(savedStickers[m.mediaUrl]);
                                return (
                                  <View style={[styles.stickerBubbleWrap, mine && { flexDirection: 'row-reverse' }]}>
                                    {uri ? (
                                      <Image
                                        testID="uc-dm-sticker-msg"
                                        source={{ uri }}
                                        style={styles.chatSticker}
                                        resizeMode="contain"
                                      />
                                    ) : null}
                                    {!mine ? (
                                      <Pressable
                                        testID="uc-dm-save-sticker"
                                        onPress={() => savePeerSticker(m.mediaUrl)}
                                        style={[styles.saveStickerBtn, isSaved && styles.saveStickerBtnOn]}
                                        accessibilityLabel={isSaved ? '已存入我的表情' : '添加到我的表情'}>
                                        {isSaved ? (
                                          <Check size={12} color={colors.strong} strokeWidth={2.3} />
                                        ) : (
                                          <BookmarkPlus size={12} color={colors.strong} strokeWidth={2} />
                                        )}
                                        <Text style={styles.saveStickerText}>
                                          {isSaved ? '已存' : '存表情'}
                                        </Text>
                                      </Pressable>
                                    ) : null}
                                  </View>
                                );
                              }
                              if (kind === 'image' && m.mediaUrl) {
                                const uri = mediaUri(m.mediaUrl);
                                return uri ? (
                                  <Pressable
                                    testID="uc-dm-img-msg"
                                    onPress={() => setLightboxUri(uri)}
                                    style={styles.chatImgWrap}>
                                    <Image source={{ uri }} style={styles.chatImg} resizeMode="cover" fadeDuration={0} />
                                  </Pressable>
                                ) : null;
                              }
                              if (kind === 'track' && m.track) {
                                return (
                                  <View testID="uc-dm-track-msg" style={styles.chatTrackWrap}>
                                    <EmbeddedTrackCard track={m.track} artist={m.trackArtist ?? undefined} />
                                  </View>
                                );
                              }
                              if (kind === 'post' && m.post) {
                                return (
                                  <View
                                    testID="uc-dm-post-msg"
                                    style={[styles.chatPostWrap, mine && { alignItems: 'flex-end' }]}>
                                    <ForwardedPostCard post={m.post} />
                                    {m.content ? (
                                      <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubblePeer]}>
                                        <Text style={[styles.bubbleText, mine ? styles.bubbleTextMine : styles.bubbleTextPeer]}>
                                          {m.content}
                                        </Text>
                                      </View>
                                    ) : null}
                                  </View>
                                );
                              }
                              return (
                                <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubblePeer]}>
                                  <Text style={[styles.bubbleText, mine ? styles.bubbleTextMine : styles.bubbleTextPeer]}>
                                    {m.content}
                                  </Text>
                                </View>
                              );
                            })()}
                          </View>
                        </View>
                      );
                    })
                  )}
                </ScrollView>

                {sendErr ? <Text style={styles.sendErr}>{sendErr}</Text> : null}

                {freeLeft != null ? (
                  <View
                    testID="uc-dm-quota-bar"
                    style={[styles.quotaBar, quotaBlocked && styles.quotaBarBlocked]}>
                    <Text style={[styles.quotaText, quotaBlocked && styles.quotaTextBlocked]}>
                      {quotaBlocked
                        ? '已达单向消息上限（3/3）· 等待对方回复或互关后可继续发信'
                        : `单向关注 · 对方回复或互关前还可发 ${freeLeft} 条消息`}
                    </Text>
                  </View>
                ) : null}

                <View style={[styles.composerBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
                  {popOpen && !quotaBlocked ? (
                    <EmojiStickerPopover
                      refreshKey={stickerRefreshKey}
                      onInsertEmoji={(em) => setDraft((prev) => `${prev}${em}`)}
                      onSendSticker={(path) => {
                        setPopOpen(false);
                        sendPayload({ msgType: 'sticker', mediaUrl: path });
                      }}
                      onClose={() => setPopOpen(false)}
                    />
                  ) : null}
                  <View style={[styles.composerPill, quotaBlocked && { opacity: 0.5 }]}>
                    <Pressable
                      testID="uc-dm-emoji-btn"
                      onPress={() => setPopOpen((v) => !v)}
                      disabled={quotaBlocked}
                      hitSlop={6}
                      style={[styles.composerIconBtn, popOpen && styles.composerIconBtnOn]}
                      accessibilityLabel="表情与表情包">
                      <ArtEmojiIcon size={21} color={popOpen ? colors.strong : colors.mutedForeground} />
                    </Pressable>
                    <TextInput
                      testID="uc-dm-input"
                      value={draft}
                      editable={!quotaBlocked}
                      multiline
                      numberOfLines={1}
                      onChangeText={(v) => {
                        setDraft(v);
                        if (sendErr) setSendErr(null);
                      }}
                      onKeyPress={(e: any) => {
                        if (Platform.OS !== 'web') return;
                        const ne = e?.nativeEvent;
                        if (ne?.key === 'Enter' && !ne.shiftKey) {
                          e.preventDefault?.();
                          if (ne.isComposing || ne.keyCode === 229) return;
                          sendMessage();
                        }
                      }}
                      placeholder={quotaBlocked ? '等待对方回复或互关…' : '发消息…'}
                      placeholderTextColor={colors.mutedForeground}
                      maxLength={1000}
                      style={styles.composerInput}
                    />
                    <Pressable
                      testID="uc-dm-img-btn"
                      onPress={pickAndSendImage}
                      disabled={quotaBlocked || uploadingImg || sending}
                      hitSlop={6}
                      style={styles.composerIconBtn}
                      accessibilityLabel="发送图片">
                      {uploadingImg ? (
                        <ActivityIndicator size="small" color={colors.mutedForeground} />
                      ) : (
                        <ArtImageIcon size={21} color={colors.mutedForeground} />
                      )}
                    </Pressable>
                    <Pressable
                      testID="uc-dm-track-btn"
                      onPress={() => {
                        setPopOpen(false);
                        setTrackOpen(true);
                      }}
                      disabled={quotaBlocked}
                      hitSlop={6}
                      style={styles.composerIconBtn}
                      accessibilityLabel="分享音乐作品">
                      <ArtTrackIcon size={21} color={colors.mutedForeground} />
                    </Pressable>
                    <Pressable
                      testID="uc-dm-send"
                      onPress={sendMessage}
                      disabled={quotaBlocked || !draft.trim() || sending}
                      style={[styles.sendBtn, (quotaBlocked || !draft.trim() || sending) && { opacity: 0.35 }]}
                      accessibilityLabel="发送">
                      <ArrowUp size={17} strokeWidth={2.4} color={colors.primaryForeground} />
                    </Pressable>
                  </View>
                </View>
              </>
            )}
          </View>
        ) : null}
      </View>

      <TrackShareModal
        visible={trackOpen}
        onPick={(trackId) => {
          setTrackOpen(false);
          sendPayload({ msgType: 'track', trackId });
        }}
        onClose={() => setTrackOpen(false)}
      />

      {/* 聊天图片大图预览灯箱 */}
      <Modal
        visible={Boolean(lightboxUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxUri(null)}>
        <Pressable style={styles.lightbox} onPress={() => setLightboxUri(null)}>
          {lightboxUri ? (
            <Image source={{ uri: lightboxUri }} style={styles.lightboxImg} resizeMode="contain" />
          ) : null}
          <Pressable onPress={() => setLightboxUri(null)} style={styles.lightboxClose} accessibilityLabel="关闭预览">
            <X size={20} color="#ffffff" />
          </Pressable>
        </Pressable>
      </Modal>

      {/* 新建私信弹层：搜索库内真实用户 */}
      <Modal
        visible={newOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setNewOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setNewOpen(false)}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>新建私信</Text>
              <Pressable
                onPress={() => {
                  setOpenErr(null);
                  setNewOpen(false);
                }}
                hitSlop={8}>
                <X size={18} color={colors.mutedForeground} />
              </Pressable>
            </View>
            {openErr ? (
              <Text testID="uc-dm-modal-err" style={styles.modalErr}>
                {openErr}
              </Text>
            ) : null}
            <View style={styles.modalSearchWrap}>
              <Search size={15} color={colors.mutedForeground} strokeWidth={2} />
              <TextInput
                testID="uc-dm-new-search"
                value={userQ}
                onChangeText={setUserQ}
                placeholder="输入昵称或 @handle"
                placeholderTextColor={colors.mutedForeground}
                autoFocus
                style={styles.searchInput}
              />
            </View>
            <ScrollView style={styles.modalList} showsVerticalScrollIndicator={false}>
              {userLoading ? (
                <ActivityIndicator color={colors.mutedForeground} style={{ paddingVertical: 20 }} />
              ) : userHits.length === 0 ? (
                <Text style={styles.emptyHint}>没有找到匹配的用户</Text>
              ) : (
                userHits.map((u) => (
                  <Pressable
                    key={u.id}
                    testID="uc-dm-pick-user"
                    onPress={() => openPeer({ peerId: u.id })}
                    style={styles.userRow}>
                    <Avatar name={u.name} hue={u.hue} avatar={u.avatar} size={40} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={styles.nameRow}>
                        <Text style={styles.convName} numberOfLines={1}>{u.name}</Text>
                        {u.verified ? <BadgeCheck size={13} color="#3897f0" strokeWidth={2.2} /> : null}
                      </View>
                      <Text style={styles.peerHandle} numberOfLines={1}>
                        {[u.role, `@${u.handle}`].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function NotifList({
  items,
  unread,
  loading,
  onReadAll,
  onOpen,
  showHeader = false,
}: {
  items: NotificationItem[];
  unread: number;
  loading: boolean;
  onReadAll: () => void;
  onOpen: (n: NotificationItem) => void;
  showHeader?: boolean;
}) {
  return (
    <View style={{ flex: 1 }}>
      {showHeader ? (
        <View style={styles.chatHead}>
          <Text style={styles.peerName}>互动通知</Text>
          <Pressable
            onPress={onReadAll}
            disabled={unread === 0}
            style={[styles.ghostPill, unread === 0 && { opacity: 0.4 }]}>
            <Text style={styles.ghostPillText}>全部已读</Text>
          </Pressable>
        </View>
      ) : null}
      <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
        {loading && !items.length ? (
          <ActivityIndicator color={colors.mutedForeground} style={{ paddingVertical: 28 }} />
        ) : items.length === 0 ? (
          <Text style={styles.msgEmptyTip}>暂时没有互动通知</Text>
        ) : (
          items.map((item) => {
            const Icon = NOTIF_ICONS[item.type] ?? Bell;
            return (
              <Pressable
                key={item.id}
                onPress={() => onOpen(item)}
                style={[styles.notifRow, !item.read && styles.notifUnread]}>
                <View style={styles.notifAvatarWrap}>
                  {item.actor ? (
                    <Avatar name={item.actor.name} hue={item.actor.hue} avatar={item.actor.avatar} size={40} />
                  ) : (
                    <View style={styles.notifIconCircle}>
                      <Icon size={16} color={colors.strong} strokeWidth={1.9} />
                    </View>
                  )}
                  {item.actor ? (
                    <View style={styles.notifTypeBadge}>
                      <Icon size={10} color={colors.primaryForeground} strokeWidth={2.2} />
                    </View>
                  ) : null}
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <Text style={styles.notifBody}>
                    {item.actor ? <Text style={styles.notifActor}>{item.actor.name} </Text> : null}
                    {item.body}
                  </Text>
                  <Text style={styles.convTime}>{relativeTime(item.createdAt)}</Text>
                </View>
                {!item.read ? <View style={styles.unreadDot} /> : null}
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  shell: { flex: 1, backgroundColor: colors.background },
  shellWide: { flexDirection: 'row' },

  listPaneBase: { gap: 10, minWidth: 0, backgroundColor: colors.card },
  listPaneNarrow: { flex: 1 },
  listPaneWide: {
    width: 348,
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 348,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  modeTabs: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'stretch',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modeTabsWide: {
    height: 68,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', userSelect: 'none' } as any) : null),
  },
  modeTabText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: 0.2,
    color: colors.mutedForeground,
  },
  modeTabTextActive: {
    color: colors.strong,
  },
  tabBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  tabBadgeText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    color: colors.foreground,
    fontVariant: ['tabular-nums'],
  },
  modeTabIndicatorSlot: {
    position: 'absolute',
    left: 0,
    bottom: -1,
    width: '50%',
    alignItems: 'center',
  },
  modeTabIndicatorBar: {
    width: 56,
    borderBottomWidth: 2,
    borderBottomColor: colors.primary,
  },

  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 2,
  },
  searchWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
  },
  newDmBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  filterChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  filterChip: {
    height: 28,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  filterChipOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.mutedForeground,
    fontVariant: ['tabular-nums'],
  },
  filterChipTextOn: {
    color: colors.primaryForeground,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    fontSize: 14,
    fontWeight: '400',
    letterSpacing: 0.1,
    color: colors.strong,
    outlineStyle: 'none' as any,
  },

  convScroll: { flex: 1 },
  convRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 12,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  convRowActive: {
    backgroundColor:
      Platform.OS === 'web' ? ('var(--uc-dm-active-bg, rgba(255,255,255,0.065))' as any) : colors.elevated,
  },
  avatarWrap: { position: 'relative', flexShrink: 0 },
  onlineDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.card,
  },
  onlineDotSm: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.card,
  },
  convMeta: { flex: 1, minWidth: 0, gap: 4 },
  convTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, minWidth: 0 },
  convName: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
    letterSpacing: -0.1,
    color: colors.strong,
    flexShrink: 1,
  },
  convNameUnread: { fontWeight: '700' },
  convTime: { fontSize: 12, fontWeight: '400', color: colors.mutedForeground, flexShrink: 0 },
  convTimeUnread: { color: colors.foreground, fontWeight: '500' },
  convBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  convPreview: {
    flex: 1,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '400',
    color: colors.mutedForeground,
  },
  convPreviewUnread: { color: colors.strong, fontWeight: '500' },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.destructive, flexShrink: 0 },
  unreadDotSm: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: colors.destructive },
  unreadCountPill: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: colors.destructive,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  unreadCountText: { fontSize: 11, lineHeight: 13, fontWeight: '700', color: '#fff', fontVariant: ['tabular-nums'] },

  emptyList: { paddingVertical: 40, alignItems: 'center', gap: 12 },
  notifSideHint: { paddingVertical: 32, alignItems: 'center', gap: 12 },
  emptyHint: { fontSize: 13.5, lineHeight: 19, fontWeight: '400', color: colors.mutedForeground, textAlign: 'center' },

  chatPane: { flex: 1, minWidth: 0, backgroundColor: colors.background },
  chatHead: {
    height: 68,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 10,
    paddingHorizontal: 22,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backIcon: { paddingRight: 4 },
  peerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  peerName: {
    fontSize: 15.5,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: -0.15,
    color: colors.strong,
    flexShrink: 1,
  },
  peerHandle: { fontSize: 12.5, lineHeight: 16, fontWeight: '400', color: colors.mutedForeground },

  msgScroll: {
    flex: 1,
    ...(Platform.OS === 'web' ? ({ overflowAnchor: 'none' } as any) : null),
  },
  msgContent: { paddingHorizontal: 24, paddingVertical: 18, flexGrow: 1 },
  msgEmptyTip: { fontSize: 13.5, fontWeight: '400', color: colors.mutedForeground, textAlign: 'center', paddingVertical: 40 },
  timeDivider: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.2,
    color: colors.mutedForeground,
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 6,
  },
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  bubbleRowMine: { justifyContent: 'flex-end' },
  bubbleRowPeer: { justifyContent: 'flex-start' },
  peerAvatarSlot: { width: 26, alignItems: 'center', flexShrink: 0 },
  bubble: {
    maxWidth: '68%',
    paddingHorizontal: 15,
    paddingVertical: 9.5,
    borderRadius: 20,
  },
  bubbleMine: { backgroundColor: colors.primary },
  bubblePeer: { backgroundColor: colors.elevated },
  bubbleText: { fontSize: 14.5, lineHeight: 21.5, fontWeight: '400', letterSpacing: 0.1 },
  bubbleTextMine: { color: colors.primaryForeground },
  bubbleTextPeer: { color: colors.strong },

  stickerBubbleWrap: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  chatSticker: { width: 116, height: 116, borderRadius: 12 },
  saveStickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  saveStickerBtnOn: { opacity: 0.65 },
  saveStickerText: { fontSize: 11, fontWeight: '600', color: colors.strong },
  chatImgWrap: {
    width: 224,
    height: 224,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  chatImg: { width: '100%', height: '100%' },
  chatTrackWrap: { width: 340, maxWidth: '100%', marginTop: -10 },
  chatPostWrap: { maxWidth: '78%', gap: 6, alignItems: 'flex-start' },
  quotaBar: {
    marginHorizontal: 18,
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  quotaBarBlocked: { borderColor: colors.borderStrong, opacity: 0.9 },
  quotaText: { fontSize: 12, color: colors.mutedForeground, textAlign: 'center' },
  quotaTextBlocked: { color: colors.strong, fontWeight: '500' },

  sendErr: { fontSize: 12.5, color: colors.destructive, paddingHorizontal: 20, paddingBottom: 6 },
  modalErr: { fontSize: 12.5, color: colors.destructive, paddingHorizontal: 14, paddingTop: 10 },
  composerBar: { paddingHorizontal: 18, paddingTop: 10, position: 'relative' },
  composerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingLeft: 8,
    paddingRight: 6,
    borderRadius: 22,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
  },
  composerIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  composerIconBtnOn: {
    backgroundColor: colors.elevated,
  },
  composerInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 14.5,
    lineHeight: 20,
    paddingTop: 11,
    paddingBottom: 11,
    maxHeight: 110,
    color: colors.strong,
    outlineStyle: 'none' as any,
    ...(Platform.OS === 'web' ? ({ resize: 'none', boxSizing: 'border-box' } as any) : null),
  },
  sendBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },

  emptyChat: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  emptyCard: {
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 36,
    paddingVertical: 32,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: 420,
    width: '100%',
  },
  emptyActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
  },
  ghostPillLg: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 38,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.elevated,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  emptyCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyChatTitle: { fontSize: 18, fontWeight: '700', color: colors.strong },

  primaryBtn: {
    height: 38,
    paddingHorizontal: 20,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  primaryBtnText: { fontSize: 13.5, fontWeight: '700', color: colors.primaryForeground },
  ghostPill: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  ghostPillText: { fontSize: 12.5, fontWeight: '600', color: colors.strong },

  notifRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  notifUnread: {
    backgroundColor:
      Platform.OS === 'web' ? ('var(--uc-dm-hover-bg, rgba(255,255,255,0.04))' as any) : colors.elevated,
  },
  notifAvatarWrap: { position: 'relative', width: 40, height: 40, flexShrink: 0 },
  notifTypeBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBody: { fontSize: 14, lineHeight: 20, color: colors.strong },
  notifActor: { fontWeight: '700', color: colors.strong },

  guest: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 },
  guestTitle: { fontSize: 18, fontWeight: '700', color: colors.strong },
  guestHint: { fontSize: 13.5, color: colors.mutedForeground, textAlign: 'center' },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '72%',
    borderRadius: 18,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  modalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: { fontSize: 16, fontWeight: '700', color: colors.strong },
  modalSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    margin: 14,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.input,
  },
  modalList: { paddingHorizontal: 10, paddingBottom: 14 },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  lightbox: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  lightboxImg: { width: '92%', height: '86%' },
  lightboxClose: {
    position: 'absolute',
    top: 20,
    right: 20,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
});
