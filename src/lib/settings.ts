import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

export type ServerSettings = {
  accountEmail?: string | null;
  privacy: {
    privateAccount: boolean;
    defaultVisibility: 'public' | 'followers' | 'mutual' | 'private';
    defaultReplyScope: 'anyone' | 'followers' | 'mutual' | 'following' | 'mentioned';
    defaultHideCounts: boolean;
    allowRepost: boolean;
    dmScope: 'anyone' | 'mutual' | 'none';
    showOnlineStatus: boolean;
    showReadReceipts: boolean;
    hideFollowLists: boolean;
    allowDiscovery: boolean;
  };
  moderation: {
    mutedTags: string[];
    mutedKeywords: string[];
  };
  notifications: {
    repost: boolean;
    mention: boolean;
    dm: boolean;
    poll: boolean;
    collection: boolean;
    system: boolean;
    quietEnabled: boolean;
    quietStart: string;
    quietEnd: string;
    desktopNotify: boolean;
  };
  creator: {
    defaultAttachTime: boolean;
  };
};

export const DEFAULT_SERVER_SETTINGS: ServerSettings = {
  accountEmail: null,
  privacy: {
    privateAccount: false,
    defaultVisibility: 'public',
    defaultReplyScope: 'anyone',
    defaultHideCounts: false,
    allowRepost: true,
    dmScope: 'anyone',
    showOnlineStatus: true,
    showReadReceipts: true,
    hideFollowLists: false,
    allowDiscovery: true,
  },
  moderation: {
    mutedTags: [],
    mutedKeywords: [],
  },
  notifications: {
    repost: true,
    mention: true,
    dm: true,
    poll: true,
    collection: true,
    system: true,
    quietEnabled: false,
    quietStart: '23:00',
    quietEnd: '08:00',
    desktopNotify: false,
  },
  creator: {
    defaultAttachTime: true,
  },
};

export type LocalPrefs = {
  reduceMotion: boolean;
  autoplayMutedVideo: boolean;
  defaultHomeTab: 'forYou' | 'following';
  defaultVolume: number;
  resetMuteOnClose: boolean;
  autoplayNext: boolean;
};

export const DEFAULT_LOCAL_PREFS: LocalPrefs = {
  reduceMotion: false,
  autoplayMutedVideo: true,
  defaultHomeTab: 'forYou',
  defaultVolume: 0.85,
  resetMuteOnClose: true,
  autoplayNext: true,
};

const LOCAL_KEY = 'uc_user_prefs_v1';
const SERVER_CACHE_KEY = 'uc_server_settings_cache_v1';
const SEARCH_HISTORY_KEY = 'uc_search_history';
const RECENT_TRACKS_KEY = 'uc_recent_track_ids';

let cachedServerSettings: ServerSettings | null = null;
const settingsListeners = new Set<() => void>();
const emitServerSettings = () => settingsListeners.forEach((fn) => fn());

export function readLocalPrefs(): LocalPrefs {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') {
    return { ...DEFAULT_LOCAL_PREFS };
  }
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return { ...DEFAULT_LOCAL_PREFS };
    const parsed = JSON.parse(raw) as Partial<LocalPrefs>;
    return {
      reduceMotion: Boolean(parsed.reduceMotion ?? DEFAULT_LOCAL_PREFS.reduceMotion),
      autoplayMutedVideo: Boolean(parsed.autoplayMutedVideo ?? DEFAULT_LOCAL_PREFS.autoplayMutedVideo),
      defaultHomeTab: parsed.defaultHomeTab === 'following' ? 'following' : 'forYou',
      defaultVolume:
        typeof parsed.defaultVolume === 'number' && Number.isFinite(parsed.defaultVolume)
          ? Math.min(1, Math.max(0, parsed.defaultVolume))
          : DEFAULT_LOCAL_PREFS.defaultVolume,
      resetMuteOnClose: Boolean(parsed.resetMuteOnClose ?? DEFAULT_LOCAL_PREFS.resetMuteOnClose),
      autoplayNext: Boolean(parsed.autoplayNext ?? DEFAULT_LOCAL_PREFS.autoplayNext),
    };
  } catch {
    return { ...DEFAULT_LOCAL_PREFS };
  }
}

export function applyLocalPrefs(prefs: LocalPrefs): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  document.documentElement.dataset.reduceMotion = prefs.reduceMotion ? 'true' : 'false';
}

export function saveLocalPrefs(patch: Partial<LocalPrefs>): LocalPrefs {
  const next = { ...readLocalPrefs(), ...patch };
  if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    } catch {
      // 隐私模式忽略
    }
  }
  applyLocalPrefs(next);
  return next;
}

export function readServerSettingsCache(): ServerSettings {
  if (cachedServerSettings) return cachedServerSettings;
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') {
    cachedServerSettings = DEFAULT_SERVER_SETTINGS;
    return cachedServerSettings;
  }
  try {
    const raw = localStorage.getItem(SERVER_CACHE_KEY);
    if (!raw) {
      cachedServerSettings = DEFAULT_SERVER_SETTINGS;
      return cachedServerSettings;
    }
    const s = JSON.parse(raw) as Partial<ServerSettings>;
    cachedServerSettings = {
      accountEmail: s.accountEmail ?? null,
      privacy: { ...DEFAULT_SERVER_SETTINGS.privacy, ...s.privacy },
      moderation: { ...DEFAULT_SERVER_SETTINGS.moderation, ...s.moderation },
      notifications: { ...DEFAULT_SERVER_SETTINGS.notifications, ...s.notifications },
      creator: { ...DEFAULT_SERVER_SETTINGS.creator, ...s.creator },
    };
    return cachedServerSettings;
  } catch {
    cachedServerSettings = DEFAULT_SERVER_SETTINGS;
    return cachedServerSettings;
  }
}

export function saveServerSettingsCache(s: ServerSettings): void {
  cachedServerSettings = s;
  if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SERVER_CACHE_KEY, JSON.stringify(s));
    } catch {
      // 隐私模式忽略
    }
  }
  emitServerSettings();
}

function subscribeServerSettings(fn: () => void) {
  settingsListeners.add(fn);
  return () => settingsListeners.delete(fn);
}

/** 订阅服务端设置缓存（开关变更后角标等 UI 立即生效） */
export function useServerSettings(): ServerSettings {
  return useSyncExternalStore(
    subscribeServerSettings,
    readServerSettingsCache,
    () => DEFAULT_SERVER_SETTINGS,
  );
}

/** 判断当前本地时间是否处于免打扰时段（兼容跨夜如 23:00 → 08:00） */
export function isInQuietWindow(notif: ServerSettings['notifications']): boolean {
  if (!notif.quietEnabled) return false;
  const parse = (hhmm: string) => {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const start = parse(notif.quietStart);
  const end = parse(notif.quietEnd);
  if (start == null || end == null || start === end) return false;
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  return start < end ? cur >= start && cur < end : cur >= start || cur < end;
}

export function readSearchHistory(): string[] {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 10) : [];
  } catch {
    return [];
  }
}

export function pushSearchHistory(term: string): string[] {
  const clean = term.trim();
  if (!clean) return readSearchHistory();
  const next = [clean, ...readSearchHistory().filter((x) => x !== clean)].slice(0, 10);
  if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // 隐私模式忽略
    }
  }
  return next;
}

export function clearLocalRecentTracks(): void {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(RECENT_TRACKS_KEY);
  } catch {
    // 忽略
  }
}

export function clearLocalSearchHistory(): void {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(SEARCH_HISTORY_KEY);
  } catch {
    // 忽略
  }
}
