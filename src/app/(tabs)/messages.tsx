import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowUp,
  AtSign,
  BadgeCheck,
  BarChart2,
  Bell,
  Bookmark,
  BookmarkPlus,
  Check,
  ChevronRight,
  CircleDot,
  Heart,
  MessageCircle,
  Repeat2,
  Search,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  UserPlus,
  X,
} from 'lucide-react-native';
import { type ComponentRef, createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { NotificationSettingsModal } from '@/components/notification-settings-modal';
import { mediaUri } from '@/components/post-grid';
import { colors, radius } from '@/constants/theme';
import { api } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { downscaleDataUrl, pickImageDataUrl, uploadDataUrl } from '@/lib/image-upload';
import { useAudioPlayer } from '@/lib/player';
import { useSession } from '@/lib/session';
import { useServerSettings } from '@/lib/settings';
import type {
  ConversationItem,
  DirectMessageItem,
  NotificationItem,
  NotificationPage,
  UserBrief,
  UserProfile,
} from '@/lib/types';
import { setDmUnreadCount, setUnreadCount } from '@/lib/unread';
import { useBreakpoint } from '@/lib/use-breakpoint';

const NOTIF_ICONS: Record<string, typeof Bell> = {
  like: Heart,
  reply: MessageCircle,
  follow: UserPlus,
  system: Sparkles,
  repost: Repeat2,
  mention: AtSign,
  poll: BarChart2,
  collection: Bookmark,
};

type NotifFilter = 'all' | 'unread' | 'reply' | 'like' | 'follow' | 'repost' | 'mention' | 'poll' | 'collection' | 'system';

const NOTIF_FILTERS: { key: NotifFilter; label: string; Icon: typeof Bell }[] = [
  { key: 'all', label: '全部', Icon: Bell },
  { key: 'unread', label: '未读', Icon: CircleDot },
  { key: 'reply', label: '回复与评论', Icon: MessageCircle },
  { key: 'like', label: '点赞', Icon: Heart },
  { key: 'follow', label: '关注', Icon: UserPlus },
  { key: 'repost', label: '转发与引用', Icon: Repeat2 },
  { key: 'mention', label: '提及', Icon: AtSign },
  { key: 'poll', label: '投票', Icon: BarChart2 },
  { key: 'collection', label: '合集', Icon: Bookmark },
  { key: 'system', label: '系统', Icon: Sparkles },
];

function notifBucket(raw?: string | null): '今天' | '本周' | '更早' {
  const ms = parseTimeMs(raw);
  if (!ms) return '更早';
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (ms >= startToday) return '今天';
  if (ms >= startToday - 6 * 24 * 60 * 60 * 1000) return '本周';
  return '更早';
}

function normalizeNotifHref(href?: string | null): string | null {
  if (!href) return null;
  const h = href.trim().replace('/threads/', '/post/').replace('/posts/', '/post/');
  return h || null;
}

function splitNotifBody(item: NotificationItem): { verb: string; quote: string } {
  let raw = (item.body ?? '').trim();
  const actorName = item.actor?.name?.trim();
  if (actorName && raw.startsWith(`${actorName} `)) {
    raw = raw.slice(actorName.length + 1).trim();
  }
  if (item.type === 'like') {
    const m = raw.match(/^(赞了你的(?:帖子|回复|作品))「(.+?)」?$/);
    if (m) return { verb: m[1], quote: m[2].trim() };
    if (/^赞了你的(?:帖子|回复|作品)$/.test(raw)) return { verb: raw, quote: '' };
    return { verb: raw || '赞了你的内容', quote: '' };
  }
  if (item.type === 'reply') {
    const fallbackVerb = item.href?.includes('/track/') ? '评论了你的作品' : '回复了你';
    const m = raw.match(/^(?:回复了你|评论了你的作品)[：:]\s*(.+)$/);
    if (m) return { verb: fallbackVerb, quote: m[1].trim() };
    return { verb: fallbackVerb, quote: raw };
  }
  if (item.type === 'follow') {
    return { verb: raw || '关注了你', quote: '' };
  }
  if (item.type === 'collection') {
    const m = raw.match(/^(收藏了你的(?:专辑|歌单))「(.+?)」?$/);
    if (m) return { verb: m[1], quote: m[2].trim() };
  }
  return { verb: raw, quote: '' };
}

type NotifGroupItem = {
  key: string;
  ids: number[];
  unreadIds: number[];
  primary: NotificationItem;
  actors: UserBrief[];
  verb: string;
  quote: string;
  thumbUrl: string | null;
  isAgg: boolean;
  read: boolean;
};

const TARGET_HREF_RE = /^\/(?:post|track)\/\d+(?:$|[/?#])/;

function groupNotifs(rows: NotificationItem[]): NotifGroupItem[] {
  const groups: NotifGroupItem[] = [];
  const likeMap = new Map<string, NotifGroupItem>();
  for (const n of rows) {
    const { verb, quote } = splitNotifBody(n);
    const normHref = normalizeNotifHref(n.href);
    const canAgg = n.type === 'like' && normHref != null && TARGET_HREF_RE.test(normHref);
    if (canAgg) {
      const key = `like|${normHref}|${verb}`;
      const existing = likeMap.get(key);
      if (existing) {
        existing.ids.push(n.id);
        if (!n.read) existing.unreadIds.push(n.id);
        existing.read = existing.unreadIds.length === 0;
        if (!existing.thumbUrl && n.thumbUrl) existing.thumbUrl = n.thumbUrl;
        if (!existing.quote && quote) existing.quote = quote;
        if (n.actor && !existing.actors.some((a) => a.id === n.actor!.id)) {
          existing.actors.push(n.actor);
        }
        existing.isAgg = existing.actors.length > 1;
        continue;
      }
      const g: NotifGroupItem = {
        key,
        ids: [n.id],
        unreadIds: n.read ? [] : [n.id],
        primary: n,
        actors: n.actor ? [n.actor] : [],
        verb,
        quote,
        thumbUrl: n.thumbUrl ?? null,
        isAgg: false,
        read: n.read,
      };
      likeMap.set(key, g);
      groups.push(g);
      continue;
    }
    groups.push({
      key: `single|${n.id}`,
      ids: [n.id],
      unreadIds: n.read ? [] : [n.id],
      primary: n,
      actors: n.actor ? [n.actor] : [],
      verb,
      quote,
      thumbUrl: n.thumbUrl ?? null,
      isAgg: false,
      read: n.read,
    });
  }
  return groups;
}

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
  const { wide, width } = useBreakpoint();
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
  const [notifFilter, setNotifFilter] = useState<NotifFilter>('all');
  const [notifPrefOpen, setNotifPrefOpen] = useState(false);
  const serverSettings = useServerSettings();
  const dmNotifyEnabled = serverSettings.notifications.dm;
  const hasLoadedConvsRef = useRef(false);
  const [followMap, setFollowMap] = useState<Record<number, boolean>>({});
  const fetchedFollowIdsRef = useRef<Set<number>>(new Set());

  const [newOpen, setNewOpen] = useState(false);
  const [openErr, setOpenErr] = useState<string | null>(null);
  const [userQ, setUserQ] = useState('');
  const [userHits, setUserHits] = useState<UserProfile[]>([]);
  const [userLoading, setUserLoading] = useState(false);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSnapConvRef = useRef<number | null>(null);
  const activeIdRef = useRef<number | null>(null);
  const convsRef = useRef<ConversationItem[]>([]);
  const convCountRef = useRef(0);
  const notifUnreadRef = useRef(0);
  const lastMsgIdRef = useRef<number>(0);
  const openedHandleRef = useRef<string | null>(null);
  const focusedRef = useRef(true);
  const [threadReady, setThreadReady] = useState(true);

  activeIdRef.current = activeId;
  convsRef.current = convs;
  convCountRef.current = convs.length;
  notifUnreadRef.current = notifUnread;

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

  const syncDmBadge = useCallback(
    (list: ConversationItem[]) => {
      setDmUnreadCount(dmNotifyEnabled ? list.reduce((sum, c) => sum + (c.unreadCount || 0), 0) : 0);
    },
    [dmNotifyEnabled],
  );

  useEffect(() => {
    if (!dmNotifyEnabled) {
      setDmUnreadCount(0);
    } else if (hasLoadedConvsRef.current) {
      syncDmBadge(convs);
    }
  }, [convs, dmNotifyEnabled, syncDmBadge]);

  const loadConversations = useCallback(
    async (silent = false) => {
      if (!userId) return;
      if (!silent) setConvLoading(true);
      try {
        const list = await api.get<ConversationItem[]>('/api/messages/conversations');
        hasLoadedConvsRef.current = true;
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
        const next = convsRef.current.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c));
        convsRef.current = next;
        setConvs(next);
        syncDmBadge(next);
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

  const markNotifIdsRead = async (ids: number[]) => {
    const uniq = Array.from(new Set(ids));
    if (!uniq.length) return;
    const idSet = new Set(uniq);
    const prevRows = notifs;
    const delta = prevRows.filter((n) => idSet.has(n.id) && !n.read).length;
    if (delta === 0) return;
    setNotifs((prev) => prev.map((n) => (idSet.has(n.id) ? { ...n, read: true } : n)));
    const next = Math.max(0, notifUnreadRef.current - delta);
    notifUnreadRef.current = next;
    setNotifUnread(next);
    setUnreadCount(next);
    await Promise.allSettled(uniq.map((id) => api.post(`/api/notifications/${id}/read`)));
  };

  const openNotif = async (group: NotifGroupItem) => {
    if (group.unreadIds.length > 0) {
      await markNotifIdsRead(group.unreadIds);
    }
    const item = group.primary;
    const href = normalizeNotifHref(item.href);
    if (href) {
      router.push(href as any);
    } else if (item.type === 'follow' && item.actor?.handle) {
      router.push(`/u/${item.actor.handle}` as any);
    }
  };

  // 为关注通知异步补齐当前是否已回关的状态（无需改动后端接口）
  useEffect(() => {
    if (!userId || mode !== 'notif') return;
    const missing = notifs
      .filter((n) => n.type === 'follow' && n.actor?.id && n.actor.handle && !fetchedFollowIdsRef.current.has(n.actor.id))
      .map((n) => n.actor!);
    const uniq = Array.from(new Map(missing.map((a) => [a.id, a])).values());
    if (!uniq.length) return;
    for (const a of uniq) fetchedFollowIdsRef.current.add(a.id);
    let alive = true;
    for (const a of uniq) {
      api
        .get<UserProfile>(`/api/users/by-handle/${encodeURIComponent(a.handle)}`)
        .then((u) => {
          if (alive && u) setFollowMap((prev) => ({ ...prev, [a.id]: Boolean(u.followed) }));
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [userId, mode, notifs]);

  const toggleFollowBack = useCallback(async (actorId: number) => {
    const prevVal = Boolean(followMap[actorId]);
    setFollowMap((prev) => ({ ...prev, [actorId]: !prevVal }));
    try {
      const r = await api.post<{ followed: boolean }>(`/api/users/${actorId}/follow`);
      setFollowMap((prev) => ({ ...prev, [actorId]: Boolean(r.followed) }));
    } catch {
      setFollowMap((prev) => ({ ...prev, [actorId]: prevVal }));
    }
  }, [followMap]);

  const notifCounts = useMemo(() => {
    const c: Record<NotifFilter, number> = {
      all: 0,
      unread: 0,
      reply: 0,
      like: 0,
      follow: 0,
      repost: 0,
      mention: 0,
      poll: 0,
      collection: 0,
      system: 0,
    };
    for (const n of notifs) {
      c.all += n.read ? 0 : 1;
      if (!n.read) c.unread += 1;
      if (n.type in c && !n.read) c[n.type as NotifFilter] += 1;
    }
    return c;
  }, [notifs]);

  const filteredNotifs = useMemo(() => {
    if (notifFilter === 'all') return notifs;
    if (notifFilter === 'unread') return notifs.filter((n) => !n.read);
    return notifs.filter((n) => n.type === notifFilter);
  }, [notifs, notifFilter]);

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
  const dmUnreadTotal = dmNotifyEnabled ? convs.reduce((s, c) => s + (c.unreadCount || 0), 0) : 0;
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

                <View style={styles.dmSegmentTrack}>
                  <Pressable
                    testID="uc-dm-filter-all"
                    onPress={() => setDmFilter('all')}
                    style={[styles.dmSegmentBtn, dmFilter === 'all' && styles.dmSegmentBtnOn]}>
                    <Text style={[styles.dmSegmentText, dmFilter === 'all' && styles.dmSegmentTextOn]}>
                      全部
                    </Text>
                  </Pressable>
                  <Pressable
                    testID="uc-dm-filter-unread"
                    onPress={() => setDmFilter('unread')}
                    style={[styles.dmSegmentBtn, dmFilter === 'unread' && styles.dmSegmentBtnOn]}>
                    <Text style={[styles.dmSegmentText, dmFilter === 'unread' && styles.dmSegmentTextOn]}>
                      未读
                    </Text>
                    {unreadConvCount > 0 ? (
                      <Text
                        style={[
                          styles.dmSegmentCount,
                          dmFilter === 'unread' && styles.dmSegmentCountOn,
                        ]}>
                        {unreadConvCount}
                      </Text>
                    ) : null}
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
                items={filteredNotifs}
                filter={notifFilter}
                counts={notifCounts}
                unread={notifUnread}
                loading={notifLoading}
                followMap={followMap}
                onFilterChange={setNotifFilter}
                onToggleFollow={toggleFollowBack}
                onReadAll={readAllNotifs}
                onMarkRead={markNotifIdsRead}
                onOpen={openNotif}
                showMobileFilters
              />
            ) : (
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={styles.convScroll}
                contentContainerStyle={styles.notifNavList}>
                {NOTIF_FILTERS.map(({ key, label, Icon }) => {
                  const active = notifFilter === key;
                  const badgeCount = key === 'all' ? 0 : notifCounts[key];
                  return (
                    <Pressable
                      key={key}
                      testID={`uc-notif-filter-${key}`}
                      onPress={() => setNotifFilter(key)}
                      style={[styles.notifNavItem, active && styles.convRowActive]}>
                      <Icon
                        size={17}
                        strokeWidth={active ? 2.2 : 1.85}
                        color={active ? colors.strong : colors.mutedForeground}
                      />
                      <Text style={[styles.notifNavLabel, active && styles.notifNavLabelActive]}>
                        {label}
                      </Text>
                      {badgeCount > 0 ? (
                        <View style={styles.tabBadge}>
                          <Text style={styles.tabBadgeText}>{badgeCount > 99 ? '99+' : badgeCount}</Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>
        ) : null}

        {/* 右栏：对话气泡区 或 通知流 */}
        {mode === 'notif' && wide ? (
          <View style={styles.notifPane}>
            <NotifList
              items={filteredNotifs}
              allItems={notifs}
              filter={notifFilter}
              counts={notifCounts}
              unread={notifUnread}
              loading={notifLoading}
              followMap={followMap}
              viewportWidth={width}
              onFilterChange={setNotifFilter}
              onToggleFollow={toggleFollowBack}
              onReadAll={readAllNotifs}
              onMarkRead={markNotifIdsRead}
              onOpen={openNotif}
              onOpenUser={(handle) => router.push(`/u/${handle}` as any)}
              onOpenSettings={() => setNotifPrefOpen(true)}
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
                  <View style={styles.msgContentInner}>
                  {hasMoreHistory && messages.length > 0 ? (
                    <Pressable
                      testID="uc-dm-load-older"
                      onPress={loadOlderMessages}
                      disabled={loadingOlder}
                      style={{ alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 14 }}>
                      <Text style={{ fontSize: 12, color: colors.mutedForeground }}>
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
                                  <ChatImage uri={uri} onPress={() => setLightboxUri(uri)} />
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
                  </View>
                </ScrollView>

                <View style={[styles.composerBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
                  <View style={styles.composerInner}>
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

      <NotificationSettingsModal visible={notifPrefOpen} onClose={() => setNotifPrefOpen(false)} />
    </View>
  );
}

function ChatImage({ uri, onPress }: { uri: string; onPress: () => void }) {
  return (
    <Pressable testID="uc-dm-img-msg" onPress={onPress} style={styles.chatImgWrap}>
      {Platform.OS === 'web' ? (
        createElement('img', {
          src: uri,
          alt: '',
          decoding: 'async',
          style: {
            display: 'block',
            width: 'auto',
            height: 'auto',
            maxWidth: '100%',
            maxHeight: 320,
            objectFit: 'cover',
          },
        })
      ) : (
        <Image source={{ uri }} style={styles.chatImg} resizeMode="cover" fadeDuration={0} />
      )}
    </Pressable>
  );
}

function NotifList({
  items,
  allItems,
  filter,
  counts,
  unread,
  loading,
  followMap,
  viewportWidth = 0,
  onFilterChange,
  onToggleFollow,
  onReadAll,
  onMarkRead,
  onOpen,
  onOpenUser,
  onOpenSettings,
  showHeader = false,
  showMobileFilters = false,
}: {
  items: NotificationItem[];
  allItems?: NotificationItem[];
  filter: NotifFilter;
  counts: Record<NotifFilter, number>;
  unread: number;
  loading: boolean;
  followMap: Record<number, boolean>;
  viewportWidth?: number;
  onFilterChange: (next: NotifFilter) => void;
  onToggleFollow: (actorId: number) => void;
  onReadAll: () => void;
  onMarkRead: (ids: number[]) => void;
  onOpen: (g: NotifGroupItem) => void;
  onOpenUser?: (handle: string) => void;
  onOpenSettings?: () => void;
  showHeader?: boolean;
  showMobileFilters?: boolean;
}) {
  const activeMeta = NOTIF_FILTERS.find((f) => f.key === filter) ?? NOTIF_FILTERS[0];
  const groups = (['今天', '本周', '更早'] as const)
    .map((label) => ({
      label,
      rows: groupNotifs(items.filter((n) => notifBucket(n.createdAt) === label)),
    }))
    .filter((g) => g.rows.length > 0);

  const showRail = showHeader && viewportWidth >= 1280;
  const railWidth = viewportWidth >= 1600 ? 332 : 296;
  const sourceItems = allItems ?? items;

  // 右栏「最近互动」：优先展示待回关的关注者，其次按时间补充最近互动者，最多 4 人
  const recentActors = useMemo(() => {
    const map = new Map<number, { actor: UserBrief; isFollow: boolean; reason: string }>();
    const reasonMap: Record<string, string> = {
      follow: '关注了你',
      like: '赞了你的内容',
      reply: '回复 / 评论了你',
      repost: '转发了你的帖子',
      mention: '提到了你',
      poll: '参与了投票',
      collection: '收藏了你的合集',
    };
    for (const n of sourceItems) {
      if (!n.actor?.id || !n.actor.handle) continue;
      const isFollow = n.type === 'follow';
      const existing = map.get(n.actor.id);
      if (existing) {
        if (isFollow && !existing.isFollow) {
          existing.isFollow = true;
          existing.reason = '关注了你';
        }
        continue;
      }
      map.set(n.actor.id, {
        actor: n.actor,
        isFollow,
        reason: reasonMap[n.type] ?? '与你互动',
      });
    }
    return Array.from(map.values())
      .sort((a, b) => {
        const aUnfollowed = a.isFollow && !followMap[a.actor.id] ? 1 : 0;
        const bUnfollowed = b.isFollow && !followMap[b.actor.id] ? 1 : 0;
        if (aUnfollowed !== bUnfollowed) return bUnfollowed - aUnfollowed;
        return Number(b.isFollow) - Number(a.isFollow);
      })
      .slice(0, 4);
  }, [sourceItems, followMap]);

  const filterCount = filter === 'all' ? unread : filter === 'unread' ? unread : counts[filter];
  const headerSubtitle =
    filterCount > 0 ? (filter === 'unread' ? `${filterCount} 条` : `${filterCount} 条未读`) : '';
  const statTiles: { key: NotifFilter; label: string; value: number }[] = [
    { key: 'unread', label: '未读', value: unread },
    { key: 'reply', label: '回复与评论', value: counts.reply },
    { key: 'like', label: '点赞', value: counts.like },
    { key: 'follow', label: '关注', value: counts.follow },
  ];

  return (
    <View style={{ flex: 1 }}>
      {showHeader ? (
        <View style={styles.notifHeadOuter}>
          <View style={styles.notifHeadInner}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
              <Text style={styles.peerName}>{filter === 'all' ? '互动通知' : activeMeta.label}</Text>
              {headerSubtitle ? <Text style={styles.peerHandle}>{headerSubtitle}</Text> : null}
            </View>
            <Pressable
              testID="uc-notif-read-all"
              onPress={onReadAll}
              disabled={unread === 0}
              style={[styles.ghostPill, unread === 0 && { opacity: 0.4 }]}>
              <Text style={styles.ghostPillText}>全部已读</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {showMobileFilters ? (
        <View style={styles.notifMobileBar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.notifMobileChips}>
            {NOTIF_FILTERS.map(({ key, label }) => {
              const active = filter === key;
              const badgeCount = key === 'all' ? 0 : counts[key];
              return (
                <Pressable
                  key={key}
                  onPress={() => onFilterChange(key)}
                  style={[styles.filterChip, active && styles.filterChipOn]}>
                  <Text style={[styles.filterChipText, active && styles.filterChipTextOn]}>
                    {badgeCount > 0 ? `${label} ${badgeCount}` : label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {unread > 0 ? (
            <Pressable onPress={onReadAll} hitSlop={6} style={{ paddingLeft: 8 }}>
              <Text style={styles.notifMobileReadAll}>全部已读</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View style={styles.notifBodySplit}>
        <ScrollView showsVerticalScrollIndicator={false} style={styles.notifStreamScroll}>
          <View style={[styles.notifCol, showMobileFilters && styles.notifColMobile]}>
            {loading && !items.length ? (
              <ActivityIndicator color={colors.mutedForeground} style={{ paddingVertical: 32 }} />
            ) : items.length === 0 ? (
              <View style={styles.emptyList}>
                <Text style={styles.msgEmptyTip}>
                  {filter === 'all' ? '暂时没有互动通知' : `「${activeMeta.label}」暂无通知`}
                </Text>
                {filter !== 'all' ? (
                  <Pressable onPress={() => onFilterChange('all')} style={styles.ghostPill}>
                    <Text style={styles.ghostPillText}>查看全部</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : (
              groups.map((g, gIdx) => (
                <View key={g.label} style={styles.notifGroup}>
                  <Text style={[styles.notifGroupLabel, showMobileFilters && styles.notifGroupLabelMobile]}>
                    {g.label}
                  </Text>
                  <View>
                    {g.rows.map((row, rIdx) => {
                      const isVeryLast = gIdx === groups.length - 1 && rIdx === g.rows.length - 1;
                      const item = row.primary;
                      const Icon = NOTIF_ICONS[item.type] ?? Bell;
                      const isFollow = item.type === 'follow' && item.actor?.id != null;
                      const isFollowing = isFollow ? Boolean(followMap[item.actor!.id]) : false;
                      const thumb = !isFollow ? mediaUri(row.thumbUrl) : null;
                      const hasQuote = Boolean(row.quote) && !isFollow;
                      const avatarSize = showMobileFilters ? 40 : 42;
                      const actorLabel =
                        row.actors.length >= 2
                          ? `${row.actors[0].name}、${row.actors[1].name}`
                          : row.actors[0]?.name ?? '';
                      const aggSuffix =
                        row.actors.length >= 3 ? ` 等 ${row.actors.length} 人 ` : actorLabel ? ' ' : '';
                      return (
                        <Pressable
                          key={row.key}
                          testID="uc-notif-row"
                          onPress={() => onOpen(row)}
                          style={[
                            styles.notifRow,
                            showMobileFilters && styles.notifRowMobile,
                            hasQuote && styles.notifRowTop,
                          ]}>
                          <View style={[styles.notifAvatarWrap, { width: avatarSize, height: avatarSize }]}>
                            {row.isAgg && row.actors.length >= 2 ? (
                              <View style={[styles.notifAvatarStack, { width: avatarSize, height: avatarSize }]}>
                                <View style={styles.notifStackBack}>
                                  <Avatar
                                    name={row.actors[1].name}
                                    hue={row.actors[1].hue}
                                    avatar={row.actors[1].avatar}
                                    size={26}
                                  />
                                </View>
                                <View style={styles.notifStackFront}>
                                  <Avatar
                                    name={row.actors[0].name}
                                    hue={row.actors[0].hue}
                                    avatar={row.actors[0].avatar}
                                    size={26}
                                  />
                                </View>
                              </View>
                            ) : item.actor ? (
                              <Avatar
                                name={item.actor.name}
                                hue={item.actor.hue}
                                avatar={item.actor.avatar}
                                size={avatarSize}
                              />
                            ) : (
                              <View style={[styles.notifIconCircle, { width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2 }]}>
                                <Icon size={16} color={colors.foreground} strokeWidth={1.85} />
                              </View>
                            )}
                            {item.actor ? (
                              <View style={styles.notifTypeBadge}>
                                <Icon size={9.5} color={colors.foreground} strokeWidth={2.2} />
                              </View>
                            ) : null}
                          </View>
                          <View style={styles.notifTextCol}>
                            <Text style={[styles.notifTitleLine, row.read && styles.notifTitleRead]}>
                              {actorLabel ? (
                                <Text style={[styles.notifActor, row.read && styles.notifActorRead]}>
                                  {actorLabel}
                                </Text>
                              ) : null}
                              {aggSuffix ? (
                                <Text style={[styles.notifVerb, row.read && styles.notifTextRead]}>{aggSuffix}</Text>
                              ) : null}
                              <Text style={[styles.notifVerb, row.read && styles.notifTextRead]}>{row.verb}</Text>
                              <Text style={styles.notifMetaTime}> · {relativeTime(item.createdAt)}</Text>
                            </Text>
                            {hasQuote ? (
                              <Text
                                numberOfLines={2}
                                style={[styles.notifQuote, row.read && styles.notifTextRead]}>
                                {row.quote}
                              </Text>
                            ) : null}
                          </View>
                          <View style={styles.notifRightWrap}>
                            {thumb ? (
                              <View
                                testID="uc-notif-thumb-wrap"
                                style={[
                                  styles.notifThumbWrap,
                                  showMobileFilters && styles.notifThumbMobile,
                                  row.read && { opacity: 0.72 },
                                ]}>
                                <Image
                                  source={{ uri: thumb }}
                                  style={styles.notifThumbImg}
                                  resizeMode="cover"
                                />
                              </View>
                            ) : null}
                            {isFollow ? (
                              <Pressable
                                testID="uc-notif-follow-btn"
                                hitSlop={6}
                                onPress={(e) => {
                                  e.stopPropagation?.();
                                  onToggleFollow(item.actor!.id);
                                }}
                                style={[styles.notifFollowBtn, isFollowing && styles.notifFollowBtnOn]}>
                                <Text style={[styles.notifFollowText, isFollowing && styles.notifFollowTextOn]}>
                                  {isFollowing ? '已关注' : '回关'}
                                </Text>
                              </Pressable>
                            ) : null}
                            {!row.read ? (
                              <View style={styles.notifActionSlot}>
                                <View testID="uc-notif-unread-dot" style={styles.notifUnreadDot} />
                                <Pressable
                                  testID="uc-notif-mark-read"
                                  accessibilityLabel="标为已读"
                                  hitSlop={6}
                                  onPress={(e) => {
                                    e.stopPropagation?.();
                                    onMarkRead(row.unreadIds);
                                  }}
                                  style={styles.notifMarkReadBtn}>
                                  <Check size={14} color={colors.foreground} strokeWidth={2.2} />
                                </Pressable>
                              </View>
                            ) : (
                              <View style={styles.notifActionSlot} />
                            )}
                          </View>
                          {!isVeryLast ? (
                            <View
                              style={[
                                styles.notifRowDivider,
                                showMobileFilters && styles.notifRowDividerMobile,
                              ]}
                            />
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))
            )}
          </View>
        </ScrollView>

        {showRail ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            style={[styles.notifRail, { width: railWidth, flexBasis: railWidth }]}
            contentContainerStyle={styles.notifRailContent}>
            <View style={styles.notifRailCard}>
              <Text style={styles.notifRailTitle}>未读概览</Text>
              <View style={styles.notifStatGrid}>
                {statTiles.map((t, idx) => {
                  const active = filter === t.key;
                  return (
                    <Pressable
                      key={t.key}
                      testID={`uc-notif-stat-${t.key}`}
                      onPress={() => onFilterChange(t.key)}
                      style={[
                        styles.notifStatCell,
                        idx % 2 === 0 && styles.notifStatCellColL,
                        idx < 2 && styles.notifStatCellRowT,
                        active && styles.notifStatCellActive,
                      ]}>
                      <Text style={[styles.notifStatNum, t.value === 0 && styles.notifStatNumZero]}>
                        {t.value}
                      </Text>
                      <Text style={styles.notifStatLabel}>{t.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {recentActors.length > 0 ? (
              <View style={styles.notifRailCard}>
                <Text style={styles.notifRailTitle}>最近互动</Text>
                <View style={{ gap: 2 }}>
                  {recentActors.map(({ actor, isFollow, reason }) => {
                    const isFollowing = isFollow ? Boolean(followMap[actor.id]) : false;
                    return (
                      <Pressable
                        key={actor.id}
                        testID="uc-notif-actor-row"
                        onPress={() => onOpenUser?.(actor.handle)}
                        style={styles.notifActorRow}>
                        <Avatar name={actor.name} hue={actor.hue} avatar={actor.avatar} size={32} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text numberOfLines={1} style={styles.notifActorName}>
                            {actor.name}
                          </Text>
                          <Text numberOfLines={1} style={styles.notifActorReason}>
                            {reason}
                          </Text>
                        </View>
                        {isFollow ? (
                          <Pressable
                            testID="uc-notif-follow-btn"
                            hitSlop={6}
                            onPress={(e) => {
                              e.stopPropagation?.();
                              onToggleFollow(actor.id);
                            }}
                            style={[styles.notifFollowBtnSm, isFollowing && styles.notifFollowBtnOn]}>
                            <Text style={[styles.notifFollowTextSm, isFollowing && styles.notifFollowTextOn]}>
                              {isFollowing ? '已关注' : '回关'}
                            </Text>
                          </Pressable>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <Pressable
              testID="uc-notif-pref-link"
              onPress={() => onOpenSettings?.()}
              style={styles.notifPrefLink}>
              <SlidersHorizontal size={15} color={colors.mutedForeground} strokeWidth={1.9} />
              <Text style={styles.notifPrefLinkText}>管理通知偏好</Text>
              <ChevronRight size={14} color={colors.mutedForeground} />
            </Pressable>
          </ScrollView>
        ) : null}
      </View>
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
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.input,
  },
  newDmBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  dmSegmentTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    padding: 3,
    gap: 2,
    borderRadius: 10,
    backgroundColor: colors.input,
  },
  dmSegmentBtn: {
    flex: 1,
    height: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 7.5,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  dmSegmentBtnOn: {
    backgroundColor:
      Platform.OS === 'web' ? ('var(--uc-dm-seg-active, #ffffff)' as any) : colors.card,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: 'var(--uc-dm-seg-shadow, 0 1px 2px rgba(0,0,0,0.07))' } as any)
      : null),
  },
  dmSegmentText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.mutedForeground,
  },
  dmSegmentTextOn: {
    fontWeight: '600',
    color: colors.strong,
  },
  dmSegmentCount: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.mutedForeground,
    fontVariant: ['tabular-nums'],
  },
  dmSegmentCountOn: {
    color: colors.foreground,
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
  emptyHint: { fontSize: 13, lineHeight: 20, fontWeight: '400', color: colors.mutedForeground, textAlign: 'center' },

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
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
    color: colors.strong,
    flexShrink: 1,
  },
  peerHandle: { fontSize: 12, lineHeight: 16, fontWeight: '400', color: colors.mutedForeground },

  msgScroll: {
    flex: 1,
    ...(Platform.OS === 'web' ? ({ overflowAnchor: 'none' } as any) : null),
  },
  msgContent: { paddingHorizontal: 28, paddingVertical: 18, flexGrow: 1 },
  msgContentInner: { width: '100%', flexGrow: 1 },
  msgEmptyTip: { fontSize: 13, fontWeight: '400', color: colors.mutedForeground, textAlign: 'center', paddingVertical: 40 },
  timeDivider: {
    fontSize: 12,
    fontWeight: '500',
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
  bubblePeer: {
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor:
      Platform.OS === 'web' ? ('var(--uc-bubble-peer-border, rgba(0,0,0,0.055))' as any) : colors.border,
  },
  bubbleText: { fontSize: 14, lineHeight: 22, fontWeight: '400' },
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
    maxWidth: Platform.OS === 'web' ? 320 : '72%',
    maxHeight: 320,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.elevated,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : { width: 260, aspectRatio: 1.25 }),
  },
  chatImg: { width: '100%', height: '100%' },
  chatTrackWrap: { width: 340, maxWidth: '100%', marginTop: -10 },
  chatPostWrap: { maxWidth: '78%', gap: 6, alignItems: 'flex-start' },
  quotaBar: {
    marginBottom: 8,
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

  sendErr: { fontSize: 12, color: colors.destructive, paddingHorizontal: 4, paddingBottom: 6 },
  modalErr: { fontSize: 12, color: colors.destructive, paddingHorizontal: 14, paddingTop: 10 },
  composerBar: { paddingHorizontal: 28, paddingTop: 10 },
  composerInner: { width: '100%', position: 'relative' },
  composerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 46,
    paddingLeft: 8,
    paddingRight: 7,
    borderRadius: 23,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: 'var(--uc-composer-shadow, 0 2px 12px rgba(0,0,0,0.05))' } as any)
      : null),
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
    fontSize: 14,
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
  primaryBtnText: { fontSize: 13, fontWeight: '700', color: colors.primaryForeground },
  ghostPill: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  ghostPillText: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.strong },

  notifNavList: { paddingVertical: 6, gap: 2 },
  notifNavItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 10,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 12,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  notifNavLabel: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '500', color: colors.foreground },
  notifNavLabelActive: { fontWeight: '700', color: colors.strong },
  notifPane: { flex: 1, minWidth: 0, backgroundColor: colors.card },
  notifHeadOuter: {
    height: 68,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: 28,
    justifyContent: 'center',
  },
  notifHeadInner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  notifBodySplit: { flex: 1, flexDirection: 'row', minWidth: 0 },
  notifStreamScroll: { flex: 1, minWidth: 0, backgroundColor: colors.card },
  notifMobileBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingBottom: 6,
  },
  notifMobileChips: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  notifMobileReadAll: { fontSize: 12, fontWeight: '600', color: colors.strong },
  notifCol: {
    width: '100%',
    paddingTop: 6,
    paddingBottom: 40,
  },
  notifColMobile: {
    paddingTop: 4,
    paddingBottom: 28,
  },
  notifGroup: { marginTop: 10 },
  notifGroupLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.mutedForeground,
    paddingHorizontal: 28,
    paddingTop: 12,
    paddingBottom: 6,
  },
  notifGroupLabelMobile: { paddingHorizontal: 14 },
  notifRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 28,
    paddingVertical: 15,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  notifRowMobile: {
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  notifRowDivider: {
    position: 'absolute',
    left: 84,
    right: 28,
    bottom: 0,
    height: 1,
    backgroundColor:
      Platform.OS === 'web' ? ('var(--uc-row-divider, rgba(0,0,0,0.06))' as any) : colors.border,
  },
  notifRowDividerMobile: {
    left: 64,
    right: 14,
  },
  notifRowTop: { alignItems: 'flex-start' },
  notifTextCol: { flex: 1, minWidth: 0, maxWidth: 740, gap: 4 },
  notifRightWrap: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flexShrink: 0,
  },
  notifAvatarWrap: { position: 'relative', width: 42, height: 42, flexShrink: 0 },
  notifAvatarStack: { position: 'relative', width: 42, height: 42 },
  notifStackBack: { position: 'absolute', left: 0, top: 0 },
  notifStackFront: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: colors.card,
  },
  notifTypeBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.elevated,
    borderWidth: 2,
    borderColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifTitleLine: { fontSize: 14, lineHeight: 20, color: colors.strong },
  notifTitleRead: { color: colors.mutedForeground },
  notifActor: { fontWeight: '700', color: colors.strong },
  notifActorRead: { fontWeight: '600', color: colors.foreground },
  notifVerb: { color: colors.foreground },
  notifTextRead: { color: colors.mutedForeground },
  notifMetaTime: { fontSize: 12, color: colors.mutedForeground },
  notifQuote: { fontSize: 13, lineHeight: 20, color: colors.foreground },
  notifThumbWrap: {
    width: 46,
    height: 46,
    borderRadius: 9,
    overflow: 'hidden',
    backgroundColor: colors.elevated,
    flexShrink: 0,
  },
  notifThumbImg: { width: '100%', height: '100%' },
  notifThumbMobile: { width: 40, height: 40, borderRadius: 8 },
  notifActionSlot: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    position: 'relative',
  },
  notifUnreadDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: colors.destructive,
  },
  notifMarkReadBtn: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  notifFollowBtn: {
    height: 30,
    minWidth: 62,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  notifFollowBtnSm: {
    height: 26,
    paddingHorizontal: 11,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  notifFollowBtnOn: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  notifFollowText: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.primaryForeground },
  notifFollowTextSm: { fontSize: 12, fontWeight: '700', color: colors.primaryForeground },
  notifFollowTextOn: { color: colors.foreground, fontWeight: '600' },

  notifRail: {
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: colors.background,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  notifRailContent: { padding: 18, gap: 14 },
  notifRailCard: {
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor:
      Platform.OS === 'web' ? ('var(--uc-row-divider, rgba(0,0,0,0.06))' as any) : colors.border,
    padding: 16,
    gap: 10,
  },
  notifRailTitle: { fontSize: 13, fontWeight: '700', color: colors.strong },
  notifStatGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -6,
    marginBottom: -4,
  },
  notifStatCell: {
    width: '50%',
    paddingVertical: 12,
    paddingHorizontal: 10,
    gap: 2,
    borderRadius: 8,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  notifStatCellColL: {
    borderRightWidth: 1,
    borderRightColor:
      Platform.OS === 'web' ? ('var(--uc-row-divider, rgba(0,0,0,0.06))' as any) : colors.border,
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
  },
  notifStatCellRowT: {
    borderBottomWidth: 1,
    borderBottomColor:
      Platform.OS === 'web' ? ('var(--uc-row-divider, rgba(0,0,0,0.06))' as any) : colors.border,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  notifStatCellActive: {
    backgroundColor:
      Platform.OS === 'web' ? ('var(--uc-dm-active-bg, rgba(255,255,255,0.065))' as any) : colors.elevated,
  },
  notifStatNum: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '700',
    color: colors.strong,
    fontVariant: ['tabular-nums'],
  },
  notifStatNumZero: { color: colors.mutedForeground },
  notifStatLabel: { fontSize: 12, color: colors.mutedForeground },
  notifActorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    paddingHorizontal: 6,
    marginHorizontal: -6,
    borderRadius: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  notifActorName: { fontSize: 13, fontWeight: '600', color: colors.strong },
  notifActorReason: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground },
  notifPrefLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  notifPrefLinkText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '500', color: colors.mutedForeground },

  guest: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 },
  guestTitle: { fontSize: 18, fontWeight: '700', color: colors.strong },
  guestHint: { fontSize: 13, lineHeight: 20, color: colors.mutedForeground, textAlign: 'center' },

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
