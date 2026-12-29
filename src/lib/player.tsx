import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { mediaUri } from '@/components/post-grid';
import { api } from '@/lib/api';
import { readLocalPrefs } from '@/lib/settings';
import type { TrackItem } from '@/lib/types';

const RECENT_KEY = 'uc_recent_track_ids';
const MAX_RECENT = 10;

type LikeState = { liked: boolean; likes: number };
export type PlayMode = 'order' | 'repeat-one' | 'shuffle';

interface AudioPlayerContextValue {
  current: TrackItem | null;
  playing: boolean;
  buffering: boolean;
  error: string | null;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  playMode: PlayMode;
  recentIds: number[];
  likeMap: Record<number, LikeState>;
  hasPrev: boolean;
  hasNext: boolean;
  playTrack: (track: TrackItem, queue?: TrackItem[]) => void;
  togglePlay: () => void;
  prev: () => void;
  next: () => void;
  cyclePlayMode: () => void;
  seekTo: (ratio: number) => void;
  /** 读取当前连续播放秒数（供 60fps 波形/进度条 rAF 使用，不触发全局重渲染） */
  getCurrentTime: () => number;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  toggleLike: (track: TrackItem) => Promise<void>;
  close: () => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

function readRecentIds(): number[] {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((n) => typeof n === 'number' && Number.isFinite(n)).slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

function writeRecentIds(ids: number[]) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(ids.slice(0, MAX_RECENT)));
  } catch {
    // 无痕模式写失败忽略
  }
}

/**
 * 全局单例音频播放器（仅 Web 维护 1 个 HTMLAudioElement，绝不按列表行建实例）：
 * - 切页面不中断播放
 * - preload="metadata" 避免批量预拉 50MB 音频
 * - 关闭/卸载时清空 src 并 load()，立即释放解码缓冲区与 Range 连接
 */
export function AudioPlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const queueRef = useRef<TrackItem[]>([]);
  const countedIdRef = useRef<number | null>(null);
  const lastUiTickRef = useRef(0);
  const waitingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [current, setCurrent] = useState<TrackItem | null>(null);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(() => readLocalPrefs().defaultVolume);
  const [muted, setMuted] = useState(false);
  const [playMode, setPlayMode] = useState<PlayMode>('order');
  const [recentIds, setRecentIds] = useState<number[]>(() => readRecentIds());
  const [likeMap, setLikeMap] = useState<Record<number, LikeState>>({});

  const pushRecent = useCallback((id: number) => {
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, MAX_RECENT);
      writeRecentIds(next);
      return next;
    });
  }, []);

  const releaseAudio = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    el.pause();
    el.removeAttribute('src');
    el.load();
  }, []);

  const playTrack = useCallback(
    (track: TrackItem, queue?: TrackItem[]) => {
      if (queue?.length) queueRef.current = queue;
      const isSame = current?.id === track.id;

      // 同一首已加载且有音频：直接切换播放/暂停
      if (isSame && track.audioPath && audioRef.current) {
        if (audioRef.current.paused) {
          audioRef.current.play().catch(() => setError('浏览器阻止了自动播放，请再点一次'));
        } else {
          audioRef.current.pause();
        }
        return;
      }

      setCurrent(track);
      setPosition(0);
      setDuration(track.duration || 0);
      setError(null);
      countedIdRef.current = null;
      pushRecent(track.id);

      const url = mediaUri(track.audioPath);
      if (waitingTimerRef.current) {
        clearTimeout(waitingTimerRef.current);
        waitingTimerRef.current = null;
      }
      if (!url) {
        releaseAudio();
        setPlaying(false);
        setBuffering(false);
        setError('该作品暂未上传音频');
        return;
      }

      if (Platform.OS !== 'web') {
        setPlaying(false);
        setError('原生端音频播控暂未接入，请在 Web 端试听');
        return;
      }

      const el = audioRef.current;
      if (!el) return;
      el.pause();
      el.src = url;
      el.preload = 'auto';
      el.volume = muted ? 0 : volume;
      setBuffering(true);
      el.play().catch(() => {
        setBuffering(false);
        setPlaying(false);
        setError('播放启动失败，请点击播放重试');
      });
    },
    [current?.id, muted, pushRecent, releaseAudio, volume],
  );

  const findAdjacent = useCallback(
    (dir: -1 | 1): TrackItem | null => {
      if (!current) return null;
      const list = queueRef.current;
      const idx = list.findIndex((t) => t.id === current.id);
      if (idx < 0) return null;
      for (let i = idx + dir; i >= 0 && i < list.length; i += dir) {
        if (list[i].audioPath) return list[i];
      }
      return null;
    },
    [current],
  );

  const next = useCallback(() => {
    const t = findAdjacent(1);
    if (t) playTrack(t);
  }, [findAdjacent, playTrack]);

  const prev = useCallback(() => {
    const el = audioRef.current;
    if (el && el.currentTime > 3) {
      el.currentTime = 0;
      setPosition(0);
      return;
    }
    const t = findAdjacent(-1);
    if (t) playTrack(t);
  }, [findAdjacent, playTrack]);

  // 初始化并绑定唯一 <audio> 实例事件，卸载时彻底释放
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const el = new window.Audio();
    el.preload = 'metadata';
    el.volume = readLocalPrefs().defaultVolume;
    audioRef.current = el;

    const clearWaiting = () => {
      if (waitingTimerRef.current) {
        clearTimeout(waitingTimerRef.current);
        waitingTimerRef.current = null;
      }
      setBuffering(false);
    };
    const onLoaded = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
    };
    const onTime = () => {
      // 节流到 ~4Hz，避免每秒高频触发全局 Provider 重渲染
      const now = Date.now();
      if (now - lastUiTickRef.current < 250) return;
      lastUiTickRef.current = now;
      setPosition(el.currentTime || 0);
    };
    const onPlaying = () => {
      setPlaying(true);
      clearWaiting();
      setError(null);
    };
    const onPause = () => {
      setPlaying(false);
      clearWaiting();
    };
    // 拖拽 seek 会瞬时触发 waiting，延后 260ms 才显转圈，避免暂停图标闪跳抽搐
    const onWaiting = () => {
      if (waitingTimerRef.current) return;
      waitingTimerRef.current = setTimeout(() => {
        waitingTimerRef.current = null;
        if (!el.paused) setBuffering(true);
      }, 260);
    };
    const onError = () => {
      if (!el.getAttribute('src')) return;
      setPlaying(false);
      clearWaiting();
      setError('音频加载失败或格式不支持');
    };
    const onEnded = () => {
      setPlaying(false);
      clearWaiting();
      setPosition(el.duration || 0);
    };

    el.addEventListener('loadedmetadata', onLoaded);
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('playing', onPlaying);
    el.addEventListener('pause', onPause);
    el.addEventListener('waiting', onWaiting);
    el.addEventListener('canplay', clearWaiting);
    el.addEventListener('seeked', clearWaiting);
    el.addEventListener('error', onError);
    el.addEventListener('ended', onEnded);

    return () => {
      if (waitingTimerRef.current) {
        clearTimeout(waitingTimerRef.current);
        waitingTimerRef.current = null;
      }
      el.removeEventListener('loadedmetadata', onLoaded);
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('playing', onPlaying);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('waiting', onWaiting);
      el.removeEventListener('canplay', clearWaiting);
      el.removeEventListener('seeked', clearWaiting);
      el.removeEventListener('error', onError);
      el.removeEventListener('ended', onEnded);
      el.pause();
      el.removeAttribute('src');
      el.load();
      audioRef.current = null;
    };
  }, []);

  // 每首歌仅在真正进入播放态时 +1 播放量（暂停恢复与拖动不重复记）
  useEffect(() => {
    if (!playing || !current || countedIdRef.current === current.id) return;
    countedIdRef.current = current.id;
    api.post(`/api/tracks/${current.id}/play`).catch(() => {});
  }, [playing, current]);

  // 播完按播放模式自动续播：单曲循环 / 随机 / 列表循环
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onAutoNext = () => {
      if (playMode === 'repeat-one' && current?.audioPath) {
        el.currentTime = 0;
        setPosition(0);
        el.play().catch(() => {});
        return;
      }
      if (!readLocalPrefs().autoplayNext) {
        return;
      }
      const playable = queueRef.current.filter((t) => Boolean(t.audioPath));
      if (playMode === 'shuffle' && playable.length > 1 && current) {
        const pool = playable.filter((t) => t.id !== current.id);
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (pick) {
          playTrack(pick);
          return;
        }
      }
      const target = findAdjacent(1) ?? (playable.length > 1 ? playable[0] : null);
      if (target) playTrack(target);
    };
    el.addEventListener('ended', onAutoNext);
    return () => el.removeEventListener('ended', onAutoNext);
  }, [findAdjacent, playTrack, playMode, current]);

  // 全局 Space 快捷播放/暂停（聚焦输入框或按钮时不抢占）
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.metaKey || e.ctrlKey || e.altKey || !current) return;
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button' || t?.isContentEditable) return;
      e.preventDefault();
      const el = audioRef.current;
      if (!el || !current.audioPath) return;
      if (el.paused) el.play().catch(() => {});
      else el.pause();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current]);

  const cyclePlayMode = useCallback(() => {
    setPlayMode((m) => (m === 'order' ? 'shuffle' : m === 'shuffle' ? 'repeat-one' : 'order'));
  }, []);

  const togglePlay = useCallback(() => {
    if (!current) return;
    const el = audioRef.current;
    if (!current.audioPath) {
      setError('该作品暂未上传音频');
      return;
    }
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => setError('播放启动失败，请重试'));
    } else {
      el.pause();
    }
  }, [current]);

  const seekTo = useCallback((ratio: number) => {
    const el = audioRef.current;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    const clamped = Math.min(1, Math.max(0, ratio));
    const sec = clamped * el.duration;
    el.currentTime = sec;
    setPosition(sec);
  }, []);

  const getCurrentTime = useCallback(() => audioRef.current?.currentTime ?? 0, []);

  const setVolume = useCallback((v: number) => {
    const clamped = Math.min(1, Math.max(0, v));
    setVolumeState(clamped);
    setMuted(clamped === 0);
    if (audioRef.current) audioRef.current.volume = clamped;
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const nextMuted = !prev;
      if (audioRef.current) audioRef.current.volume = nextMuted ? 0 : volume || 0.8;
      return nextMuted;
    });
  }, [volume]);

  const toggleLike = useCallback(
    async (track: TrackItem) => {
      const base = likeMap[track.id] ?? { liked: Boolean(track.liked), likes: track.likes ?? 0 };
      const optimistic = {
        liked: !base.liked,
        likes: Math.max(0, base.likes + (base.liked ? -1 : 1)),
      };
      setLikeMap((m) => ({ ...m, [track.id]: optimistic }));
      try {
        const r = await api.post<{ liked: boolean; likes: number }>(`/api/tracks/${track.id}/like`);
        setLikeMap((m) => ({ ...m, [track.id]: { liked: r.liked, likes: r.likes } }));
      } catch {
        setLikeMap((m) => ({ ...m, [track.id]: base }));
      }
    },
    [likeMap],
  );

  const close = useCallback(() => {
    if (waitingTimerRef.current) {
      clearTimeout(waitingTimerRef.current);
      waitingTimerRef.current = null;
    }
    releaseAudio();
    setCurrent(null);
    setPlaying(false);
    setBuffering(false);
    setError(null);
    setPosition(0);
    setDuration(0);
    if (readLocalPrefs().resetMuteOnClose) {
      setMuted(false);
    }
    countedIdRef.current = null;
  }, [releaseAudio]);

  const value = useMemo<AudioPlayerContextValue>(
    () => ({
      current,
      playing,
      buffering,
      error,
      position,
      duration,
      volume,
      muted,
      playMode,
      recentIds,
      likeMap,
      hasPrev: Boolean(findAdjacent(-1)),
      hasNext: Boolean(findAdjacent(1)),
      playTrack,
      togglePlay,
      prev,
      next,
      cyclePlayMode,
      seekTo,
      getCurrentTime,
      setVolume,
      toggleMute,
      toggleLike,
      close,
    }),
    [
      current,
      playing,
      buffering,
      error,
      position,
      duration,
      volume,
      muted,
      playMode,
      recentIds,
      likeMap,
      findAdjacent,
      playTrack,
      togglePlay,
      prev,
      next,
      cyclePlayMode,
      seekTo,
      getCurrentTime,
      setVolume,
      toggleMute,
      toggleLike,
      close,
    ],
  );

  return <AudioPlayerContext.Provider value={value}>{children}</AudioPlayerContext.Provider>;
}

export function useAudioPlayer() {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) throw new Error('useAudioPlayer must be used inside AudioPlayerProvider');
  return ctx;
}
