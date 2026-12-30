import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowUp,
  BadgeCheck,
  Check,
  Clock,
  Copy,
  Heart,
  ListPlus,
  MessageCircle,
  MoreHorizontal,
  Pause,
  Play,
  Trash2,
  X,
} from 'lucide-react-native';
import { type ComponentRef, createElement, memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Avatar } from '@/components/avatar';
import { AddToCollectionModal } from '@/components/collection-card';
import { EditTrackModal } from '@/components/edit-modals';
import { ScorePicker, type RatingSummary } from '@/components/score-picker';
import { ErrorView } from '@/components/feedback';
import { confirmDanger, ReportModal, useDismiss } from '@/components/moderation-modals';
import { mediaUri } from '@/components/post-grid';
import { colors, hueColor, radius, space } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatCount, formatDuration } from '@/lib/format';
import { useAudioPlayer } from '@/lib/player';
import { readServerSettingsCache } from '@/lib/settings';
import { bumpRefresh } from '@/lib/refresh';
import { useSession } from '@/lib/session';
import type { Paged, TrackComment, TrackItem, UserBrief, UserProfile } from '@/lib/types';
import { useBreakpoint } from '@/lib/use-breakpoint';
import { useResource } from '@/lib/use-paged';
import { buildFallbackPeaks, loadAudioPeaks } from '@/lib/waveform';

const web = Platform.OS === 'web';
const heroTok = (name: string, fallback: string) => (web ? `var(--uc-hero-${name}, ${fallback})` : fallback);

const HERO_BG = heroTok('bg', '#111113');
const HERO_BORDER = heroTok('border', 'rgba(255,255,255,0.1)');
const HERO_SCRIM = heroTok('scrim', 'rgba(8,8,10,0.48)');
const HERO_PLAY_BG = heroTok('play-bg', '#ffffff');
const HERO_PLAY_FG = heroTok('play-fg', '#0a0a0a');
const HERO_FG = heroTok('fg', '#ffffff');
const HERO_FG2 = heroTok('fg-2', 'rgba(255,255,255,0.9)');
const HERO_MUTED = heroTok('muted', 'rgba(255,255,255,0.68)');
const HERO_DIM = heroTok('dim', 'rgba(255,255,255,0.45)');
const HERO_WAVE_UNPLAYED = heroTok('wave-unplayed', 'rgba(255,255,255,0.28)');
const HERO_WAVE_PLAYED = heroTok('wave-played', '#ffffff');
const HERO_WAVE_REF_UNPLAYED = heroTok('wave-ref-unplayed', 'rgba(255,255,255,0.12)');
const HERO_WAVE_REF_PLAYED = heroTok('wave-ref-played', 'rgba(255,255,255,0.42)');
const HERO_WAVE_LINE = heroTok('wave-line', 'rgba(255,255,255,0.14)');
const HERO_WAVE_CURSOR = heroTok('wave-cursor', 'rgba(255,255,255,0.55)');
const HERO_DOCK_BG = heroTok('tab-bg', 'rgba(0,0,0,0.34)');
const HERO_DOCK_BORDER = heroTok('tab-border', 'rgba(255,255,255,0.14)');
const HERO_PILL_BG = heroTok('pill-bg', 'rgba(0,0,0,0.68)');
const HERO_PILL_FG = heroTok('pill-fg', '#ffffff');
const HERO_PIN_BORDER = heroTok('pin-border', 'rgba(255,255,255,0.48)');
const HERO_COVER_BORDER = heroTok('cover-border', 'rgba(255,255,255,0.16)');
const HERO_COVER_SHADOW = heroTok('cover-shadow', '0 22px 48px rgba(0,0,0,0.48)');

/** 波形弹幕右侧 3 枚极简操作标：回复 / 点赞 / 差评（中指） */
function PinReplyIcon({ color }: { color: string }) {
  return (
    <Svg width={15} height={15} viewBox="2 2 20 20" fill="none" stroke={color}>
      <Path
        d="M9.4 14.2L4.8 9.8L9.4 5.4M5.4 9.8H14.2C17 9.8 19.2 12 19.2 14.8V17.4"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function PinLikeIcon({ color, filled }: { color: string; filled: boolean }) {
  return (
    <Svg width={15} height={15} viewBox="2 2 20 20" fill="none" stroke={color}>
      <Path
        d="M12 19.6L5.1 13.1C3.2 11.2 3.2 8 5.2 6.1C7 4.4 9.9 4.7 11.5 6.6L12 7.2L12.5 6.6C14.1 4.7 17 4.4 18.8 6.1C20.8 8 20.8 11.2 18.9 13.1L12 19.6Z"
        strokeWidth={1.65}
        strokeLinejoin="round"
        fill={filled ? color : 'none'}
      />
    </Svg>
  );
}

function MiddleFingerIcon({ color, filled }: { color: string; filled: boolean }) {
  return (
    <Svg width={16} height={16} viewBox="2 1 20 21" fill="none" stroke={color}>
      <Path
        d="M7.8 20.2C6.4 19.2 5.7 17.5 5.7 15.8V14.4C5.7 13.4 6.5 12.9 7.2 13.1V10.7C7.2 9.4 8.2 8.9 9.1 9.1C9.5 9.2 9.9 9.5 10.1 9.9V3.9C10.1 2.7 10.95 2 12 2C13.05 2 13.9 2.7 13.9 3.9V10.2C14.2 9.6 14.8 9.2 15.5 9.2C16.35 9.2 17 9.8 17.1 10.6C17.45 10.15 18 9.95 18.55 10.15C19.2 10.4 19.6 11.05 19.6 11.9V15.3C19.6 18 17.7 20.2 14.9 20.2H7.8Z"
        fill={filled ? color : 'none'}
        fillOpacity={filled ? 0.28 : 0}
        strokeWidth={filled ? 1.8 : 1.55}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M10.1 10V13.2M13.9 10.2V13.3M16.95 10.8V13.5" strokeWidth={1.35} strokeLinecap="round" />
      <Path d="M7.2 13.2C8.9 13.2 10.6 13.5 11.3 15.2" strokeWidth={1.35} strokeLinecap="round" />
    </Svg>
  );
}

type LyricLine = { sec: number | null; text: string };

/** 解析 [mm:ss] / [mm:ss.xx] LRC 歌词；无时间戳则按纯文本行展示 */
function parseLyrics(raw?: string | null): { synced: boolean; lines: LyricLine[] } {
  if (!raw?.trim()) return { synced: false, lines: [] };
  const rows = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const re = /^\[(\d{1,2}):(\d{2})(?:\.\d{1,3})?\]\s*(.*)$/;
  let synced = false;
  const lines = rows.map((row) => {
    const m = row.match(re);
    if (!m) return { sec: null, text: row };
    synced = true;
    return { sec: Number(m[1]) * 60 + Number(m[2]), text: m[3] };
  }).filter((l) => l.text.length > 0);
  return { synced, lines };
}

/** 按播放秒数定位当前 LRC 歌词索引（未到首句返回 -1） */
function findLyricIndex(lines: LyricLine[], sec: number): number {
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].sec;
    if (s !== null && sec >= s) idx = i;
  }
  return idx;
}

/** 镜像双层细波形（72% 上半实波 + 28% 下半倒影，供遮罩无锯齿逐像素扫过） */
const WaveformBars = memo(function WaveformBars({
  peaks,
  width,
  filled,
}: {
  peaks: number[];
  width: number;
  filled: boolean;
}) {
  const upperColor = filled ? HERO_WAVE_PLAYED : HERO_WAVE_UNPLAYED;
  const lowerColor = filled ? HERO_WAVE_REF_PLAYED : HERO_WAVE_REF_UNPLAYED;
  if (web) {
    return createElement(
      'div',
      {
        style: {
          width: `${width}px`,
          height: '100%',
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'stretch',
          gap: '1.5px',
          pointerEvents: 'none',
        },
      },
      peaks.map((h, i) =>
        createElement(
          'div',
          {
            key: i,
            style: {
              flex: 1,
              minWidth: '1px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
            },
          },
          createElement('div', {
            style: {
              height: '72%',
              display: 'flex',
              alignItems: 'flex-end',
            },
          },
            createElement('div', {
              style: {
                width: '100%',
                height: `${Math.round(h * 100)}%`,
                backgroundColor: upperColor,
                borderRadius: '1px 1px 0 0',
              },
            }),
          ),
          createElement('div', {
            style: {
              height: '28%',
              display: 'flex',
              alignItems: 'flex-start',
              paddingTop: '1px',
            },
          },
            createElement('div', {
              style: {
                width: '100%',
                height: `${Math.round(h * 92)}%`,
                backgroundColor: lowerColor,
                borderRadius: '0 0 1px 1px',
              },
            }),
          ),
        ),
      ),
    );
  }
  return (
    <View pointerEvents="none" style={[styles.nativeWaveRow, { width }]}>
      {peaks.map((h, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height: `${Math.round(h * 100)}%`,
            backgroundColor: upperColor,
            borderRadius: 1,
          }}
        />
      ))}
    </View>
  );
});

/**
 * 作品歌词与时间轴评论页：
 * - Hero 展台：波形上方单行实时字幕（支持悬停预览）+ 顶边歌词刻度 + 底对齐真实音频波形 + 下方评论头像钉
 * - 下方两栏：左侧纯净时间轴评论流，右侧艺人卡片/数据/作品详情
 */
export default function TrackDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trackId = Number(id);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { userId } = useSession();
  const { wide, width, height } = useBreakpoint();
  const isTwoCol = Platform.OS === 'web' && width >= 960;

  const { current, playing, position, duration, likeMap, playTrack, seekTo, getCurrentTime, toggleLike } = useAudioPlayer();

  const detail = useResource<TrackItem>(trackId ? `/api/tracks/${trackId}` : null, { refreshOnBump: true });
  const commentsRes = useResource<TrackComment[]>(trackId ? `/api/tracks/${trackId}/comments` : null);
  const allTracksRes = useResource<Paged<TrackItem>>('/api/tracks?sort=plays&page=1&size=40');
  const track = detail.data;
  const artistProfile = useResource<UserProfile>(
    track?.artist.handle ? `/api/users/by-handle/${encodeURIComponent(track.artist.handle)}` : null,
  );

  const [comments, setComments] = useState<TrackComment[]>([]);
  const [commentsCount, setCommentsCount] = useState<number>(0);
  const [draft, setDraft] = useState('');
  const [attachTs, setAttachTs] = useState(() => readServerSettingsCache().creator.defaultAttachTime);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [waveWidth, setWaveWidth] = useState(540);
  const [measuredBubble, setMeasuredBubble] = useState<{ id: number; w: number } | null>(null);
  const [activePinId, setActivePinId] = useState<number | null>(null);
  const [hoverPinId, setHoverPinId] = useState<number | null>(null);
  const [clusterIdxMap, setClusterIdxMap] = useState<Record<number, number>>({});
  const [heldPin, setHeldPin] = useState<TrackComment | null>(null);
  const [pinReactions, setPinReactions] = useState<Record<number, 'like' | 'dislike'>>({});
  const [replyToId, setReplyToId] = useState<number | null>(null);
  const [replyErr, setReplyErr] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [replySending, setReplySending] = useState(false);
  const [followedOverride, setFollowedOverride] = useState<boolean | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [addColOpen, setAddColOpen] = useState(false);
  const menuRef = useRef<any>(null);
  useDismiss(menuOpen, () => setMenuOpen(false), menuRef);
  const [hoverSec, setHoverSec] = useState<number | null>(null);
  const [decodedPeaks, setDecodedPeaks] = useState<number[] | null>(null);
  const [sideColH, setSideColH] = useState(0);
  const [ratingSummary, setRatingSummary] = useState<RatingSummary | null>(null);

  useEffect(() => {
    const tid = track?.id;
    setRatingSummary(null);
    if (!tid) return;
    let alive = true;
    api
      .get<{ rating: RatingSummary }>(`/api/ratings/track/${tid}`)
      .then((res) => {
        if (alive && res?.rating) setRatingSummary(res.rating);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [track?.id, userId]);

  const waveRef = useRef<View>(null);
  const commentInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const waveMaskRef = useRef<HTMLDivElement | null>(null);
  const waveHeadRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const list = commentsRes.data ?? [];
    setComments(list);
    const hydrated: Record<number, 'like' | 'dislike'> = {};
    for (const c of list) {
      if (c.myReaction === 'like' || c.myReaction === 'dislike') hydrated[c.id] = c.myReaction;
    }
    setPinReactions(hydrated);
  }, [commentsRes.data]);

  useEffect(() => {
    if (track) setCommentsCount(track.comments ?? comments.length);
  }, [track?.id, track?.comments]);

  useEffect(() => {
    setFollowedOverride(null);
    setActivePinId(null);
    setHoverPinId(null);
    setClusterIdxMap({});
    setHeldPin(null);
    setMeasuredBubble(null);
    setPinReactions({});
    setReplyToId(null);
    setReplyDraft('');
    setDraft('');
    setHoverSec(null);
    setDecodedPeaks(null);
  }, [trackId]);

  const barCount = waveWidth >= 600 ? 180 : Math.max(64, Math.floor(waveWidth / 4.2));
  const fallbackPeaks = useMemo(() => buildFallbackPeaks(trackId || 1, barCount), [trackId, barCount]);
  const audioUrl = mediaUri(track?.audioPath);

  useEffect(() => {
    if (!audioUrl || !web) {
      setDecodedPeaks(null);
      return;
    }
    const ac = new AbortController();
    loadAudioPeaks(audioUrl, barCount, ac.signal)
      .then((res) => {
        if (!ac.signal.aborted && res?.length) setDecodedPeaks(res);
      })
      .catch(() => {});
    return () => ac.abort();
  }, [audioUrl, barCount]);

  const peaks = decodedPeaks && decodedPeaks.length === barCount ? decodedPeaks : fallbackPeaks;
  const parsedLyrics = useMemo(() => parseLyrics(track?.lyrics), [track?.lyrics]);
  const hasLyrics = parsedLyrics.lines.length > 0;
  const activeLyricIdx = useMemo(() => {
    if (!track || !parsedLyrics.synced || current?.id !== track.id) return -1;
    return findLyricIndex(parsedLyrics.lines, position);
  }, [track?.id, parsedLyrics, current?.id, position]);

  // 播放态用 rAF 直接驱动遮罩 width 与播放头 left（逐像素连续走条，0 次 React 重渲染/帧）
  const isCurrentTrack = Boolean(track && current?.id === track.id);
  const isPlayingTrack = isCurrentTrack && playing;
  const safeTotalDur = isCurrentTrack && duration > 0 ? duration : track?.duration || 1;
  const staticProgress = isCurrentTrack ? Math.min(1, Math.max(0, position / safeTotalDur)) : 0;

  useEffect(() => {
    if (!web) return;
    const setPct = (ratio: number) => {
      const pct = `${(Math.min(1, Math.max(0, ratio)) * 100).toFixed(3)}%`;
      if (waveMaskRef.current) waveMaskRef.current.style.width = pct;
      if (waveHeadRef.current) waveHeadRef.current.style.left = pct;
    };
    setPct(staticProgress);
    if (!isPlayingTrack) return;
    let raf = 0;
    const tick = () => {
      setPct(getCurrentTime() / safeTotalDur);
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [isPlayingTrack, safeTotalDur, staticProgress, getCurrentTime, trackId]);

  if (detail.error && !track) {
    return <ErrorView message={detail.error} onRetry={detail.reload} />;
  }
  if (!track) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator color={colors.mutedForeground} />
      </View>
    );
  }

  const isCurrent = current?.id === track.id;
  const isPlaying = isCurrent && playing;
  const totalDur = isCurrent && duration > 0 ? duration : track.duration || 1;
  const curPos = isCurrent ? position : 0;
  const progress = Math.min(1, Math.max(0, curPos / totalDur));
  const coverUri = mediaUri(track.cover);
  const like = likeMap[track.id] ?? { liked: Boolean(track.liked), likes: track.likes ?? 0 };
  const pinnedComments = comments
    .filter((c) => c.atSec != null)
    .sort((a, b) => (a.atSec ?? 0) - (b.atSec ?? 0) || a.id - b.id);
  // 像素级聚合同秒/邻近评论头像钉（间距 < 28px 合并成簇并显示数量角标，避免 100+ 评论叠死）
  const pinClusters: { key: number; pct: number; anchorX: number; items: TrackComment[] }[] = [];
  const CLUSTER_GAP_PX = 28;
  for (const c of pinnedComments) {
    const pct = Math.min(97, Math.max(1.5, ((c.atSec ?? 0) / totalDur) * 100));
    const px = (pct / 100) * waveWidth;
    const last = pinClusters[pinClusters.length - 1];
    if (last && px - last.anchorX < CLUSTER_GAP_PX) {
      last.items.push(c);
    } else {
      pinClusters.push({ key: c.id, pct, anchorX: px, items: [c] });
    }
  }
  const clusterForComment = (cid: number) =>
    pinClusters.find((cl) => cl.items.some((x) => x.id === cid)) ?? null;
  const pickClusterItem = (cl: (typeof pinClusters)[number]) => {
    const idx = ((clusterIdxMap[cl.key] ?? 0) % cl.items.length + cl.items.length) % cl.items.length;
    return { item: cl.items[idx], idx };
  };

  // 波形评论按时间轴自动浮现：优先悬停簇 > 手动点击簇 > 悬停波形 3s 内 > 播放头 4s 窗口
  let activeCluster: (typeof pinClusters)[number] | null = null;
  let activePin: TrackComment | null = null;
  if (pinClusters.length > 0) {
    if (hoverPinId != null) {
      activeCluster = clusterForComment(hoverPinId);
      if (activeCluster) activePin = pickClusterItem(activeCluster).item;
    }
    if (!activePin && activePinId != null && !isCurrent) {
      activeCluster = clusterForComment(activePinId);
      if (activeCluster) activePin = pickClusterItem(activeCluster).item;
    }
    if (!activePin && hoverSec !== null) {
      let bestDist = 3;
      for (const c of pinnedComments) {
        const d = Math.abs((c.atSec ?? 0) - hoverSec);
        if (d <= bestDist) {
          activePin = c;
          bestDist = d;
        }
      }
      if (activePin) activeCluster = clusterForComment(activePin.id);
    }
    if (!activePin && isCurrent) {
      if (activePinId != null) {
        activeCluster = clusterForComment(activePinId);
        if (activeCluster) activePin = pickClusterItem(activeCluster).item;
      }
      if (!activePin) {
        for (const c of pinnedComments) {
          const t = c.atSec ?? 0;
          if (curPos >= t - 0.3 && curPos <= t + 3.8) {
            activePin = c;
            activeCluster = clusterForComment(c.id);
          }
        }
      }
    }
  }
  // 指针停在弹幕上时冻结当前条，避免操作途中随播放头切换或消失
  const shownPin = heldPin ?? activePin;
  const shownCluster = shownPin ? clusterForComment(shownPin.id) ?? activeCluster : null;
  const shownClusterIdx = shownCluster && shownPin
    ? Math.max(0, shownCluster.items.findIndex((x) => x.id === shownPin.id))
    : 0;
  const shownPinPct = shownCluster
    ? shownCluster.pct
    : shownPin
      ? Math.min(97, Math.max(1.5, ((shownPin.atSec ?? 0) / totalDur) * 100))
      : 0;
  // pinDot 含 22px 头像 + 1.5px 边框 + marginLeft:-11，视觉中心在 pct% + 1.5px
  const pinAnchorX = (shownPinPct / 100) * waveWidth + 1.5;
  const bubbleReady = Boolean(shownPin && measuredBubble && measuredBubble.id === shownPin.id);
  const effBubbleW = bubbleReady ? Math.min(measuredBubble!.w, waveWidth) : Math.min(340, waveWidth);
  const bubbleLeft = Math.round(Math.max(0, Math.min(Math.max(0, waveWidth - effBubbleW), pinAnchorX - effBubbleW / 2)));
  const caretLeft = Math.round(Math.max(14, Math.min(Math.max(14, effBubbleW - 14), pinAnchorX - bubbleLeft)));

  // 悬停预览优先于当前播放句；未开播且在首句前则淡显第一句占位
  const hoverLyricIdx =
    parsedLyrics.synced && hoverSec !== null ? findLyricIndex(parsedLyrics.lines, hoverSec) : -1;
  const isPreviewingLyric = parsedLyrics.synced && hoverSec !== null;
  const slotLyric = isPreviewingLyric
    ? parsedLyrics.lines[hoverLyricIdx >= 0 ? hoverLyricIdx : 0]
    : activeLyricIdx >= 0
      ? parsedLyrics.lines[activeLyricIdx]
      : parsedLyrics.lines[0] ?? null;
  const slotMuted = !isPreviewingLyric && activeLyricIdx < 0;
  const slotTime = isPreviewingLyric
    ? hoverSec
    : activeLyricIdx >= 0
      ? parsedLyrics.lines[activeLyricIdx]?.sec ?? null
      : slotLyric?.sec ?? null;

  const secFromPointer = (e: any): number | null => {
    if (Platform.OS === 'web') {
      const node = waveRef.current as any;
      const rect = node?.getBoundingClientRect?.();
      const clientX = e?.nativeEvent?.clientX ?? e?.clientX;
      if (rect && rect.width > 0 && typeof clientX === 'number') {
        const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        return ratio * totalDur;
      }
    }
    const lx = e?.nativeEvent?.locationX;
    if (typeof lx === 'number' && waveWidth > 0) {
      return Math.min(1, Math.max(0, lx / waveWidth)) * totalDur;
    }
    return null;
  };

  const jumpToSec = (sec: number) => {
    if (!isCurrent) {
      playTrack(track);
      setTimeout(() => seekTo(sec / totalDur), 180);
    } else {
      seekTo(sec / totalDur);
    }
  };

  const artistData = artistProfile.data;
  const isSelf = userId != null && track.artist.id === userId;
  const isFollowed = followedOverride ?? Boolean(artistData?.followed);

  const toggleFollow = async () => {
    const prev = isFollowed;
    setFollowedOverride(!prev);
    try {
      const r = await api.post<{ followed: boolean }>(`/api/users/${track.artist.id}/follow`);
      setFollowedOverride(r.followed);
    } catch {
      setFollowedOverride(prev);
    }
  };

  const copyLink = () => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(`${window.location.origin}/track/${track.id}`).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const submitComment = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const atSec = attachTs && isCurrent ? Math.floor(curPos) : null;
      const created = await api.post<TrackComment>(`/api/tracks/${track.id}/comments`, {
        body,
        atSec,
      });
      setComments((prev) => [created, ...prev]);
      setCommentsCount((n) => n + 1);
      setDraft('');
      if (created.atSec != null) setActivePinId(created.id);
    } catch {
      // 保留输入供重试
    } finally {
      setSending(false);
    }
  };

  const toggleReaction = async (cid: number, kind: 'like' | 'dislike') => {
    const prevReaction = pinReactions[cid] ?? comments.find((c) => c.id === cid)?.myReaction ?? null;
    const optimistic = prevReaction === kind ? null : kind;
    const likeDelta = optimistic === 'like' ? 1 : prevReaction === 'like' ? -1 : 0;
    const dislikeDelta = optimistic === 'dislike' ? 1 : prevReaction === 'dislike' ? -1 : 0;
    setPinReactions((prev) => {
      const next = { ...prev };
      if (optimistic) next[cid] = optimistic;
      else delete next[cid];
      return next;
    });
    if (likeDelta !== 0 || dislikeDelta !== 0) {
      setComments((list) =>
        list.map((c) =>
          c.id === cid
            ? {
                ...c,
                likesCount: Math.max(0, (c.likesCount ?? 0) + likeDelta),
                dislikesCount: Math.max(0, (c.dislikesCount ?? 0) + dislikeDelta),
              }
            : c,
        ),
      );
    }
    try {
      const r = await api.post<{ myReaction?: 'like' | 'dislike' | null; likesCount?: number; dislikesCount?: number }>(
        `/api/tracks/${track.id}/comments/${cid}/reaction`,
        { kind },
      );
      setPinReactions((prev) => {
        const next = { ...prev };
        if (r.myReaction) next[cid] = r.myReaction;
        else delete next[cid];
        return next;
      });
      setComments((list) =>
        list.map((c) =>
          c.id === cid
            ? { ...c, myReaction: r.myReaction ?? null, likesCount: r.likesCount, dislikesCount: r.dislikesCount }
            : c,
        ),
      );
    } catch {
      setPinReactions((prev) => {
        const next = { ...prev };
        if (prevReaction) next[cid] = prevReaction;
        else delete next[cid];
        return next;
      });
      if (likeDelta !== 0 || dislikeDelta !== 0) {
        setComments((list) =>
          list.map((c) =>
            c.id === cid
              ? {
                  ...c,
                  likesCount: Math.max(0, (c.likesCount ?? 0) - likeDelta),
                  dislikesCount: Math.max(0, (c.dislikesCount ?? 0) - dislikeDelta),
                }
              : c,
          ),
        );
      }
    }
  };

  const openInlineReply = (c: TrackComment) => {
    if (replyToId === c.id) {
      setReplyToId(null);
      setReplyDraft('');
      setReplyErr(null);
      return;
    }
    setReplyToId(c.id);
    setReplyDraft(`@${c.user.name} `);
    setReplyErr(null);
  };

  const submitInlineReply = async (target: TrackComment) => {
    const body = replyDraft.trim();
    if (!body || replySending) return;
    setReplySending(true);
    setReplyErr(null);
    try {
      const created = await api.post<TrackComment>(`/api/tracks/${track.id}/comments`, {
        body,
        atSec: target.atSec ?? null,
        parentId: target.parentId ?? target.id,
      });
      setComments((prev) => [created, ...prev]);
      setCommentsCount((n) => n + 1);
      setReplyToId(null);
      setReplyDraft('');
    } catch (e) {
      setReplyErr(e instanceof Error ? e.message : '回复失败，请重试');
    } finally {
      setReplySending(false);
    }
  };

  const removeComment = async (cid: number) => {
    const prev = comments;
    setComments((list) => list.filter((c) => c.id !== cid));
    setCommentsCount((n) => Math.max(0, n - 1));
    if (activePinId === cid) setActivePinId(null);
    if (heldPin?.id === cid) setHeldPin(null);
    try {
      await api.delete(`/api/tracks/${track.id}/comments/${cid}`);
    } catch {
      setComments(prev);
      setCommentsCount(prev.length);
    }
  };

  const allTracks = allTracksRes.data?.list ?? [];
  const otherTracks = allTracks.filter((t) => t.id !== track.id);

  // 右栏多元推荐（全部源自真实库表数据，无 mock）
  const moreByArtist = otherTracks
    .filter((t) => t.artist.id === track.artist.id)
    .slice(0, 3);

  const artistIdsShown = new Set(moreByArtist.map((t) => t.id));
  const relatedTracks = [...otherTracks]
    .filter((t) => !artistIdsShown.has(t.id))
    .sort((a, b) => {
      const sameA = track.genre && a.genre === track.genre ? 1 : 0;
      const sameB = track.genre && b.genre === track.genre ? 1 : 0;
      if (sameA !== sameB) return sameB - sameA;
      const bpmA = track.bpm && a.bpm ? Math.abs(a.bpm - track.bpm) : 999;
      const bpmB = track.bpm && b.bpm ? Math.abs(b.bpm - track.bpm) : 999;
      if (bpmA !== bpmB) return bpmA - bpmB;
      return (b.plays ?? 0) - (a.plays ?? 0);
    })
    .slice(0, 4);

  const listenerMap = new Map<number, { user: UserBrief; count: number; firstSec: number | null }>();
  for (const c of comments) {
    const prev = listenerMap.get(c.user.id);
    if (!prev) {
      listenerMap.set(c.user.id, { user: c.user, count: 1, firstSec: c.atSec ?? null });
    } else {
      prev.count += 1;
      if (c.atSec != null && (prev.firstSec == null || c.atSec < prev.firstSec)) {
        prev.firstSec = c.atSec;
      }
    }
  }
  const topListeners = [...listenerMap.values()]
    .sort((a, b) => b.count - a.count || (a.firstSec ?? 9999) - (b.firstSec ?? 9999))
    .slice(0, 5);

  const genreMap = new Map<string, { genre: string; count: number; cover: string | null; hue: number; plays: number }>();
  for (const t of allTracks) {
    if (!t.genre) continue;
    const prev = genreMap.get(t.genre);
    if (!prev) {
      genreMap.set(t.genre, { genre: t.genre, count: 1, cover: t.cover ?? null, hue: t.artist.hue, plays: t.plays ?? 0 });
    } else {
      prev.count += 1;
      prev.plays += t.plays ?? 0;
      if (!prev.cover && t.cover) prev.cover = t.cover;
    }
  }
  const genreCollections = [...genreMap.values()]
    .sort((a, b) => {
      const curA = track.genre && a.genre === track.genre ? 1 : 0;
      const curB = track.genre && b.genre === track.genre ? 1 : 0;
      if (curA !== curB) return curB - curA;
      return b.count - a.count || b.plays - a.plays;
    })
    .slice(0, 3);

  // 相似艺人：从已拉取的真实作品流按同流派 / 近 BPM / 播放量排序，不新增接口请求
  const simArtistMap = new Map<
    number,
    { artist: UserBrief; sameGenre: number; bestBpmGap: number; topGenre: string | null; topPlays: number; tracks: number; totalPlays: number }
  >();
  for (const t of otherTracks) {
    if (t.artist.id === track.artist.id) continue;
    const same = track.genre && t.genre === track.genre ? 1 : 0;
    const gap = track.bpm && t.bpm ? Math.abs(t.bpm - track.bpm) : 999;
    const plays = t.plays ?? 0;
    const prev = simArtistMap.get(t.artist.id);
    if (!prev) {
      simArtistMap.set(t.artist.id, {
        artist: t.artist,
        sameGenre: same,
        bestBpmGap: gap,
        topGenre: t.genre ?? null,
        topPlays: plays,
        tracks: 1,
        totalPlays: plays,
      });
    } else {
      if (same > prev.sameGenre) prev.sameGenre = same;
      if (gap < prev.bestBpmGap) prev.bestBpmGap = gap;
      if (plays > prev.topPlays && t.genre) {
        prev.topGenre = t.genre;
        prev.topPlays = plays;
      }
      prev.tracks += 1;
      prev.totalPlays += plays;
    }
  }
  const similarArtists = [...simArtistMap.values()]
    .sort((a, b) => b.sameGenre - a.sameGenre || a.bestBpmGap - b.bestBpmGap || b.totalPlays - a.totalPlays)
    .slice(0, 4);
  const bottomPad = insets.bottom + (current ? 96 : 40);

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: wide ? 18 : insets.top + 8, paddingBottom: bottomPad },
        ]}>
        {/* 顶部返回条：避开 1440px 品牌栏，右侧补充克制的曲目路径信息 */}
        <View style={styles.backBar}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.push('/tracks'))}
            style={styles.backBtn}
            hitSlop={8}
            accessibilityLabel="返回音乐">
            <View style={styles.backCircle}>
              <ArrowLeft size={16} color={colors.strong} strokeWidth={2.1} />
            </View>
            <Text style={styles.backText}>音乐</Text>
          </Pressable>
        </View>

        {/* ============ 1. SoundCloud 风格 Hero 波形展台 ============ */}
        <View style={styles.hero}>
          {coverUri ? (
            <View testID="uc-track-hero-ambient" pointerEvents="none" style={styles.heroAmbientWrap}>
              <Image
                source={{ uri: coverUri }}
                style={styles.heroAmbientImg}
                resizeMode="cover"
                blurRadius={32}
              />
              <View style={styles.heroAmbientScrim} />
            </View>
          ) : (
            <View
              pointerEvents="none"
              style={[
                styles.heroAmbientWrap,
                { backgroundColor: hueColor(track.artist.hue, 24, 14) },
              ]}
            />
          )}

          <View style={[styles.heroInner, isTwoCol && styles.heroInnerWide]}>
            {/* 左：播控 + 标题 + 波形/歌词双视图 */}
            <View style={[styles.heroLeft, isTwoCol && styles.heroLeftWide]}>
              <View style={styles.heroHead}>
                <Pressable
                  testID="uc-track-hero-play"
                  onPress={() => playTrack(track)}
                  style={styles.heroPlayBtn}
                  accessibilityLabel={isPlaying ? '暂停' : '播放'}>
                  {isPlaying ? (
                    <Pause size={24} color={HERO_PLAY_FG} fill={HERO_PLAY_FG} strokeWidth={2} />
                  ) : (
                    <Play size={24} color={HERO_PLAY_FG} fill={HERO_PLAY_FG} strokeWidth={2} style={{ marginLeft: 3 }} />
                  )}
                </Pressable>
                <View style={styles.heroTitleCol}>
                  <Text style={styles.heroTitle} numberOfLines={2}>{track.title}</Text>
                  <View style={styles.heroArtistRow}>
                    <Pressable
                      onPress={() => router.push(`/u/${track.artist.handle}`)}
                      style={styles.inlineRow}>
                      <Text style={styles.heroArtist}>{track.artist.name}</Text>
                      {track.artist.verified ? (
                        <BadgeCheck size={14} color="#3897f0" strokeWidth={2.2} />
                      ) : null}
                    </Pressable>
                    {track.genre ? <Text style={styles.heroDot}>·</Text> : null}
                    {track.genre ? <Text style={styles.heroMeta}>{track.genre}</Text> : null}
                    {track.bpm ? <Text style={styles.heroDot}>·</Text> : null}
                    {track.bpm ? <Text style={styles.heroMeta}>{track.bpm} BPM</Text> : null}
                  </View>
                </View>
              </View>

              {/* 上方单行实时字幕槽（悬停波形可预览对应行）+ 顶边歌词刻度 + 底对齐真实波形 + 下方评论头像钉 */}
              <View style={styles.waveSection}>
                {hasLyrics && slotLyric ? (
                  <View testID="uc-track-lyric-slot" style={styles.lyricSlot}>
                    {slotTime != null ? (
                      <Text
                        style={[
                          styles.lyricSlotTime,
                          isPreviewingLyric && styles.lyricSlotTimePreview,
                        ]}>
                        {formatDuration(slotTime)}
                      </Text>
                    ) : null}
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.lyricSlotText,
                        slotMuted && styles.lyricSlotTextMuted,
                      ]}>
                      {slotLyric.text}
                    </Text>
                  </View>
                ) : null}

                  <View
                    ref={waveRef}
                    onLayout={(e) => setWaveWidth(Math.max(120, e.nativeEvent.layout.width))}
                    {...(Platform.OS === 'web'
                      ? ({
                          onMouseMove: (e: any) => {
                            const sec = secFromPointer(e);
                            if (sec != null) setHoverSec(sec);
                          },
                          onMouseLeave: () => setHoverSec(null),
                        } as any)
                      : null)}>
                    <Pressable
                      testID="uc-track-waveform"
                      onPress={(e) => {
                        if (!track.audioPath) return;
                        const sec = secFromPointer(e);
                        if (sec != null) jumpToSec(sec);
                      }}
                      style={styles.waveRow}>
                      <WaveformBars peaks={peaks} width={waveWidth} filled={false} />

                      {/* 双层裁剪遮罩：宽度按真实时间轴 0→100% 连续推进，直接切过细波形柱 */}
                      {web ? (
                        <>
                          {createElement(
                            'div',
                            {
                              ref: waveMaskRef,
                              style: {
                                position: 'absolute',
                                top: 0,
                                bottom: 0,
                                left: 0,
                                width: `${(progress * 100).toFixed(3)}%`,
                                overflow: 'hidden',
                                pointerEvents: 'none',
                              },
                            },
                            <WaveformBars peaks={peaks} width={waveWidth} filled />,
                          )}
                          {createElement('div', {
                            ref: waveHeadRef,
                            style: {
                              position: 'absolute',
                              top: 0,
                              bottom: 0,
                              left: `${(progress * 100).toFixed(3)}%`,
                              width: '1.5px',
                              marginLeft: '-0.75px',
                              backgroundColor: HERO_WAVE_PLAYED,
                              pointerEvents: 'none',
                              zIndex: 4,
                              opacity: isCurrent ? 1 : 0,
                            },
                          })}
                        </>
                      ) : (
                        <View
                          pointerEvents="none"
                          style={[styles.nativeWaveMask, { width: `${progress * 100}%` }]}>
                          <WaveformBars peaks={peaks} width={waveWidth} filled />
                        </View>
                      )}

                      <View pointerEvents="none" style={styles.waveBaseline} />

                      {hoverSec !== null ? (
                        <View
                          pointerEvents="none"
                          style={[
                            styles.waveHoverCursor,
                            { left: `${Math.min(100, Math.max(0, (hoverSec / totalDur) * 100))}%` },
                          ]}
                        />
                      ) : null}

                      <View pointerEvents="none" style={styles.timeLeftPill}>
                        <Text style={styles.timePillText}>{formatDuration(curPos)}</Text>
                      </View>
                      <View pointerEvents="none" style={styles.timeRightPill}>
                        <Text style={styles.timePillText}>{formatDuration(totalDur)}</Text>
                      </View>
                    </Pressable>
                  </View>

                  {/* 评论头像钉行 */}
                  {pinnedComments.length > 0 ? (
                    <>
                      <View style={styles.pinTrack}>
                        {pinClusters.map((cl) => {
                          const { item: rep } = pickClusterItem(cl);
                          const active = shownCluster?.key === cl.key;
                          const extra = cl.items.length;
                          return (
                            <Pressable
                              key={cl.key}
                              testID="uc-track-pin-dot"
                              onPress={() => {
                                // 仅展开/切换评论气泡，不自动开播抢焦点；点击时间标签再跳转播放
                                setActivePinId(rep.id);
                                setHeldPin(null);
                              }}
                              {...(web
                                ? ({
                                    onMouseEnter: () => setHoverPinId(rep.id),
                                    onMouseLeave: () => setHoverPinId((cur) => (cl.items.some((x) => x.id === cur) ? null : cur)),
                                  } as any)
                                : null)}
                              style={[
                                styles.pinDot,
                                { left: `${cl.pct}%` },
                                active && styles.pinDotActive,
                              ]}>
                              <View style={styles.pinDotAvatar}>
                                <Avatar name={rep.user.name} hue={rep.user.hue} avatar={rep.user.avatar} size={22} />
                              </View>
                              {extra > 1 ? (
                                <View style={styles.pinClusterBadge}>
                                  <Text style={styles.pinClusterBadgeText}>{extra > 99 ? '99+' : extra}</Text>
                                </View>
                              ) : null}
                            </Pressable>
                          );
                        })}
                      </View>
                      {/* 固定槽位高度 + 实测当前条宽度后纯纵向轻落显示（消除从右往左甩跳） */}
                      <View style={styles.pinBubbleSlot} pointerEvents="box-none">
                        <View
                          key={shownPin ? `pin-${shownPin.id}` : 'pin-empty'}
                          testID="uc-track-pin-bubble"
                          pointerEvents={shownPin ? 'auto' : 'none'}
                          onLayout={(e) => {
                            if (!shownPin) return;
                            const w = Math.round(e.nativeEvent.layout.width);
                            if (w > 0 && (measuredBubble?.id !== shownPin.id || Math.abs(w - measuredBubble.w) > 1)) {
                              setMeasuredBubble({ id: shownPin.id, w });
                            }
                          }}
                          {...(web
                            ? ({
                                dataSet: { ready: bubbleReady ? 'true' : 'false' },
                                onMouseEnter: () => {
                                  if (activePin) setHeldPin(activePin);
                                },
                                onMouseLeave: () => setHeldPin(null),
                              } as any)
                            : null)}
                          style={[
                            styles.pinBubble,
                            { left: bubbleLeft, maxWidth: waveWidth },
                            (!shownPin || !bubbleReady) && styles.pinBubbleEmpty,
                          ]}>
                          {shownPin ? (
                            <>
                              <View
                                pointerEvents="none"
                                style={[styles.pinCaret, { left: caretLeft - 4 }]}
                              />
                              <Pressable
                              testID="uc-pin-author-link"
                              hitSlop={4}
                              onPress={() => router.push(`/u/${shownPin.user.handle}`)}
                              style={styles.pinAuthorBtn}
                              accessibilityLabel={`查看 ${shownPin.user.name} 主页`}>
                              <Text style={styles.pinAuthor}>{shownPin.user.name}</Text>
                            </Pressable>
                            <Pressable
                              hitSlop={4}
                              onPress={() => {
                                if (shownPin.atSec != null) jumpToSec(shownPin.atSec);
                              }}
                              accessibilityLabel="跳转到该时间点播放">
                              <Text style={styles.pinTime}>@{formatDuration(shownPin.atSec ?? 0)}</Text>
                            </Pressable>
                            {shownCluster && shownCluster.items.length > 1 ? (
                              <View style={styles.pinPager}>
                                <Pressable
                                  hitSlop={6}
                                  onPress={() => {
                                    const nextIdx = (shownClusterIdx - 1 + shownCluster.items.length) % shownCluster.items.length;
                                    setClusterIdxMap((m) => ({ ...m, [shownCluster.key]: nextIdx }));
                                    const target = shownCluster.items[nextIdx];
                                    setActivePinId(target.id);
                                    setHeldPin(target);
                                  }}
                                  style={styles.pinPagerBtn}
                                  accessibilityLabel="上一条同段评论">
                                  <Text style={styles.pinPagerText}>‹</Text>
                                </Pressable>
                                <Text style={styles.pinPagerCount}>
                                  {shownClusterIdx + 1}/{shownCluster.items.length}
                                </Text>
                                <Pressable
                                  hitSlop={6}
                                  onPress={() => {
                                    const nextIdx = (shownClusterIdx + 1) % shownCluster.items.length;
                                    setClusterIdxMap((m) => ({ ...m, [shownCluster.key]: nextIdx }));
                                    const target = shownCluster.items[nextIdx];
                                    setActivePinId(target.id);
                                    setHeldPin(target);
                                  }}
                                  style={styles.pinPagerBtn}
                                  accessibilityLabel="下一条同段评论">
                                  <Text style={styles.pinPagerText}>›</Text>
                                </Pressable>
                              </View>
                            ) : null}
                            <Text style={styles.pinBody} numberOfLines={1}>{shownPin.body}</Text>
                            <View style={styles.pinActions}>
                              <Pressable
                                testID="uc-pin-action-reply"
                                hitSlop={6}
                                onPress={() => {
                                  const mention = `@${shownPin.user.name} `;
                                  setDraft((prev) => (prev.startsWith(mention) ? prev : `${mention}${prev}`));
                                  setAttachTs(true);
                                  setTimeout(() => commentInputRef.current?.focus(), 20);
                                }}
                                style={styles.pinActionBtn}
                                accessibilityLabel="回复这条评论">
                                <PinReplyIcon color="rgba(255,255,255,0.78)" />
                              </Pressable>
                              <Pressable
                                testID="uc-pin-action-like"
                                hitSlop={6}
                                onPress={() => toggleReaction(shownPin.id, 'like')}
                                style={styles.pinActionBtn}
                                accessibilityLabel="点赞这条评论">
                                <PinLikeIcon
                                  color={pinReactions[shownPin.id] === 'like' ? '#ff3b45' : 'rgba(255,255,255,0.78)'}
                                  filled={pinReactions[shownPin.id] === 'like'}
                                />
                              </Pressable>
                              <Pressable
                                testID="uc-pin-action-dislike"
                                hitSlop={6}
                                onPress={() => toggleReaction(shownPin.id, 'dislike')}
                                style={[
                                  styles.pinActionBtn,
                                  pinReactions[shownPin.id] === 'dislike' && styles.pinActionBtnOn,
                                ]}
                                accessibilityLabel="差评这条评论">
                                <MiddleFingerIcon
                                  color={pinReactions[shownPin.id] === 'dislike' ? '#ffffff' : 'rgba(255,255,255,0.78)'}
                                  filled={pinReactions[shownPin.id] === 'dislike'}
                                />
                              </Pressable>
                            </View>
                            </>
                          ) : null}
                        </View>
                      </View>
                    </>
                  ) : null}
                </View>
            </View>

            {/* 右：1:1 唱片封面 */}
            <View style={styles.heroCoverBox}>
              {coverUri ? (
                <Image source={{ uri: coverUri }} style={styles.heroCover} resizeMode="cover" />
              ) : (
                <View style={[styles.heroCover, { backgroundColor: hueColor(track.artist.hue, 32, 24) }]} />
              )}
            </View>
          </View>

          {/* 整合进 Hero 底沿的互动 + 评论输入坞（紧贴波形舞台，减少上下留白） */}
          <View style={styles.actionBar}>
            <Pressable
              testID="uc-track-like-btn"
              onPress={() => toggleLike(track)}
              style={[styles.actionBtn, like.liked && styles.actionBtnOn]}>
              <Heart
                size={15}
                color={like.liked ? '#ff3b45' : HERO_FG}
                fill={like.liked ? '#ff3b45' : 'none'}
                strokeWidth={2}
              />
              <Text style={styles.actionText}>{formatCount(like.likes)}</Text>
            </Pressable>

            <View style={styles.composerWrap}>
              {attachTs && isCurrent ? (
                <Pressable
                  onPress={() => setAttachTs(false)}
                  style={styles.tsToggle}
                  accessibilityLabel="取消附带时间点">
                  <Clock size={11} color={HERO_FG} strokeWidth={2.2} />
                  <Text style={styles.tsToggleText}>{formatDuration(curPos)}</Text>
                </Pressable>
              ) : null}
              <TextInput
                ref={commentInputRef}
                testID="uc-track-comment-input"
                value={draft}
                onChangeText={setDraft}
                onKeyPress={(e: any) => {
                  if (Platform.OS !== 'web') return;
                  const ne = e?.nativeEvent;
                  if (ne?.key === 'Enter') {
                    e.preventDefault?.();
                    if (ne.isComposing || ne.keyCode === 229) return;
                    submitComment();
                  }
                }}
                placeholder={
                  isCurrent && attachTs
                    ? `在 ${formatDuration(curPos)} 写下你的想法…`
                    : width < 520
                      ? '写评论…'
                      : '写一条评论或混音建议…'
                }
                placeholderTextColor={HERO_MUTED}
                style={styles.composerInput}
              />
              <Pressable
                testID="uc-track-comment-send"
                onPress={submitComment}
                disabled={!draft.trim() || sending}
                style={[styles.sendBtn, (!draft.trim() || sending) && { opacity: 0.4 }]}>
                <ArrowUp size={16} color={HERO_PLAY_FG} strokeWidth={2.4} />
              </Pressable>
            </View>

            <Pressable
              testID="uc-track-add-col-btn"
              onPress={() => (userId == null ? router.push('/login') : setAddColOpen(true))}
              style={styles.iconCircleBtn}
              accessibilityLabel="收进歌单">
              <ListPlus size={16} color={HERO_FG} strokeWidth={2} />
            </Pressable>

            <Pressable onPress={copyLink} style={styles.iconCircleBtn} accessibilityLabel="复制链接">
              {copied ? (
                <Check size={15} color={HERO_FG} strokeWidth={2.3} />
              ) : (
                <Copy size={15} color={HERO_FG} strokeWidth={2} />
              )}
            </Pressable>
          </View>
        </View>

        {/* ============ 2. 两栏主体：开放式评论流 | 右侧艺人卡与推荐 ============ */}
        <View style={[styles.bodyCols, isTwoCol && styles.bodyColsWide]}>
          <View style={styles.mainCol}>
            {/* -10 ~ +10 评分打分器（接入讨论区歌曲评分榜） */}
            <View style={{ marginBottom: 18 }}>
              <ScorePicker
                targetType="track"
                targetId={track.id}
                summary={ratingSummary}
                onChange={setRatingSummary}
              />
            </View>

            {/* 评论列表（去掉外框盒子，改用轻分割线排布提升透气感与首屏密度） */}
            <View testID="uc-track-comments-card" style={styles.commentsSection}>
              <View style={styles.commentsHead}>
                <View style={styles.inlineRow}>
                  <MessageCircle size={16} color={colors.strong} strokeWidth={2} />
                  <Text style={styles.panelTitle}>评论</Text>
                </View>
                <Text style={styles.panelMeta}>{formatCount(commentsCount)} 条</Text>
              </View>

              {commentsRes.loading && comments.length === 0 ? (
                <ActivityIndicator color={colors.mutedForeground} style={{ paddingVertical: 20 }} />
              ) : commentsRes.error && comments.length === 0 ? (
                <Text style={styles.emptyLyrics}>评论暂时无法加载（请确认后端已重启）</Text>
              ) : comments.length === 0 ? (
                <Text style={styles.emptyLyrics}>还没有评论，听完留一句反馈</Text>
              ) : (
                <View style={styles.commentList}>
                  {comments.map((c, idx) => {
                    const reaction = pinReactions[c.id];
                    const isReplying = replyToId === c.id;
                    return (
                      <View
                        key={c.id}
                        style={[styles.commentRow, idx === comments.length - 1 && styles.commentRowLast]}>
                        <Pressable onPress={() => router.push(`/u/${c.user.handle}`)}>
                          <Avatar name={c.user.name} hue={c.user.hue} avatar={c.user.avatar} size={34} />
                        </Pressable>
                        <View style={styles.commentMain}>
                          <View style={styles.commentHead}>
                            <Pressable
                              onPress={() => router.push(`/u/${c.user.handle}`)}
                              style={styles.inlineRow}>
                              <Text style={styles.commentAuthor}>{c.user.name}</Text>
                              {c.user.verified ? (
                                <BadgeCheck size={12} color="#3897f0" strokeWidth={2.2} />
                              ) : null}
                            </Pressable>
                            {c.atSec != null ? (
                              <Pressable
                                hitSlop={4}
                                onPress={() => jumpToSec(c.atSec!)}
                                style={styles.commentTsPill}
                                accessibilityLabel={`跳转到 ${formatDuration(c.atSec)}`}>
                                <Text style={styles.commentTsText}>{formatDuration(c.atSec)}</Text>
                              </Pressable>
                            ) : null}
                          </View>
                          <Text style={styles.commentBody}>{c.body}</Text>
                          <Pressable
                            testID="uc-comment-reply-btn"
                            hitSlop={6}
                            onPress={() => openInlineReply(c)}
                            style={styles.commentReplyTrigger}>
                            <Text style={[styles.commentReplyText, isReplying && { color: colors.strong }]}>
                              {isReplying ? '取消回复' : '回复'}
                            </Text>
                          </Pressable>

                          {isReplying ? (
                            <View>
                            <View testID="uc-comment-reply-row" style={styles.inlineReplyRow}>
                              <View style={styles.inlineReplyBox}>
                                <TextInput
                                  testID="uc-comment-reply-input"
                                  value={replyDraft}
                                  onChangeText={setReplyDraft}
                                  autoFocus
                                  placeholder={`回复 @${c.user.name}…`}
                                  placeholderTextColor={colors.mutedForeground}
                                  onKeyPress={(e: any) => {
                                    if (Platform.OS !== 'web') return;
                                    const ne = e?.nativeEvent;
                                    if (ne?.key === 'Enter') {
                                      e.preventDefault?.();
                                      if (ne.isComposing || ne.keyCode === 229) return;
                                      submitInlineReply(c);
                                    } else if (ne?.key === 'Escape') {
                                      setReplyToId(null);
                                      setReplyDraft('');
                                    }
                                  }}
                                  style={styles.inlineReplyInput}
                                />
                                <Pressable
                                  testID="uc-comment-reply-send"
                                  onPress={() => submitInlineReply(c)}
                                  disabled={!replyDraft.trim() || replySending}
                                  style={[styles.inlineReplySend, (!replyDraft.trim() || replySending) && { opacity: 0.35 }]}>
                                  <ArrowUp size={14} color={colors.primaryForeground} strokeWidth={2.5} />
                                </Pressable>
                              </View>
                              <Pressable
                                hitSlop={6}
                                onPress={() => {
                                  setReplyToId(null);
                                  setReplyDraft('');
                                }}
                                style={styles.commentIconBtn}
                                accessibilityLabel="关闭回复框">
                                <X size={15} color={colors.mutedForeground} strokeWidth={2} />
                              </Pressable>
                            </View>
                            {replyErr ? <Text style={{ fontSize: 12, color: colors.destructive, marginTop: 4 }}>{replyErr}</Text> : null}
                            </View>
                          ) : null}
                        </View>
                        <View style={styles.commentActions}>
                          <Pressable
                            testID="uc-comment-like"
                            hitSlop={6}
                            onPress={() => toggleReaction(c.id, 'like')}
                            style={[styles.commentLikeBtn, reaction === 'like' && styles.commentLikeBtnOn]}
                            accessibilityLabel={reaction === 'like' ? '取消点赞' : '点赞'}>
                            <PinLikeIcon
                              color={reaction === 'like' ? '#ff3b45' : colors.mutedForeground}
                              filled={reaction === 'like'}
                            />
                            {(c.likesCount ?? 0) > 0 ? (
                              <Text style={[styles.commentLikeCount, reaction === 'like' && { color: '#ff3b45' }]}>
                                {formatCount(c.likesCount)}
                              </Text>
                            ) : null}
                          </Pressable>
                          <Pressable
                            testID="uc-comment-dislike"
                            hitSlop={6}
                            onPress={() => toggleReaction(c.id, 'dislike')}
                            style={[
                              styles.commentLikeBtn,
                              reaction === 'dislike' && styles.commentIconBtnOn,
                            ]}
                            accessibilityLabel={reaction === 'dislike' ? '取消差评' : '差评'}>
                            <MiddleFingerIcon
                              color={reaction === 'dislike' ? colors.strong : colors.mutedForeground}
                              filled={reaction === 'dislike'}
                            />
                            {(c.dislikesCount ?? 0) > 0 ? (
                              <Text style={[styles.commentLikeCount, reaction === 'dislike' && { color: colors.strong }]}>
                                {formatCount(c.dislikesCount)}
                              </Text>
                            ) : null}
                          </Pressable>
                          {userId != null && c.user.id === userId ? (
                            <Pressable
                              onPress={() => removeComment(c.id)}
                              hitSlop={6}
                              style={styles.commentIconBtn}
                              accessibilityLabel="删除评论">
                              <Trash2 size={14} color={colors.mutedForeground} strokeWidth={1.9} />
                            </Pressable>
                          ) : null}
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </View>

          {/* 右侧：艺人信息卡 + 多元真实数据推荐模块（高过视口时贴底吸顶，确保底部卡片也可达） */}
          <View
            onLayout={(e) => {
              const h = Math.round(e.nativeEvent.layout.height);
              if (h > 0 && Math.abs(h - sideColH) > 4) setSideColH(h);
            }}
            style={[
              styles.sideCol,
              isTwoCol && web
                ? ({
                    position: 'sticky',
                    alignSelf: 'flex-start',
                    top: sideColH > height - 40 ? Math.round(height - sideColH - 24) : 20,
                  } as any)
                : null,
            ]}>
            <View style={styles.panel}>
              <Pressable
                onPress={() => router.push(`/u/${track.artist.handle}`)}
                style={styles.artistCardHead}>
                <Avatar name={track.artist.name} hue={track.artist.hue} avatar={track.artist.avatar} size={52} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <View style={styles.inlineRow}>
                    <Text style={styles.artistCardName} numberOfLines={1}>{track.artist.name}</Text>
                    {track.artist.verified ? (
                      <BadgeCheck size={14} color="#3897f0" strokeWidth={2.2} />
                    ) : null}
                  </View>
                  <Text style={styles.artistCardSub} numberOfLines={1}>
                    {[track.artist.role, track.artist.city].filter(Boolean).join(' · ') || `@${track.artist.handle}`}
                  </Text>
                  <Text style={styles.artistCardSub}>
                    {formatCount(artistData?.followers ?? track.artist.followers ?? 0)} 位粉丝
                  </Text>
                </View>
              </Pressable>

              {!isSelf ? (
                <Pressable
                  onPress={toggleFollow}
                  style={[styles.followBtn, isFollowed && styles.followBtnOn]}>
                  <Text style={[styles.followBtnText, isFollowed && styles.followBtnTextOn]}>
                    {isFollowed ? '已关注' : '关注'}
                  </Text>
                </Pressable>
              ) : null}
              <View ref={menuRef} style={{ position: 'relative', zIndex: menuOpen ? 50 : 0 }}>
                <Pressable
                  onPress={() => setMenuOpen((v) => !v)}
                  accessibilityLabel="更多操作"
                  style={[styles.followBtn, styles.followBtnOn, { flexDirection: 'row', gap: 6 }]}>
                  <MoreHorizontal size={16} color={colors.foreground} />
                  <Text style={[styles.followBtnText, styles.followBtnTextOn]}>{isSelf ? '管理作品' : '更多'}</Text>
                </Pressable>
                {menuOpen ? (
                  <View style={{ position: 'absolute', top: 42, right: 0, zIndex: 40, minWidth: 148, paddingVertical: 4, borderRadius: 12, backgroundColor: colors.menuBg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.menuBorder }}>
                    {isSelf ? (
                      <>
                        <Pressable style={{ paddingHorizontal: 14, paddingVertical: 9 }} onPress={() => { setMenuOpen(false); setEditOpen(true); }}>
                          <Text style={{ fontSize: 13, fontWeight: '500', color: colors.strong }}>编辑作品</Text>
                        </Pressable>
                        <Pressable
                          style={{ paddingHorizontal: 14, paddingVertical: 9 }}
                          onPress={() => {
                            setMenuOpen(false);
                            confirmDanger('删除作品', `确定删除「${track.title}」吗？删除后无法恢复。`, async () => {
                              await api.delete(`/api/tracks/${track.id}`);
                              bumpRefresh();
                              router.replace('/tracks');
                            });
                          }}>
                          <Text style={{ fontSize: 13, fontWeight: '500', color: colors.destructive }}>删除作品</Text>
                        </Pressable>
                      </>
                    ) : (
                      <>
                        <Pressable style={{ paddingHorizontal: 14, paddingVertical: 9 }} onPress={() => { setMenuOpen(false); setReportOpen(true); }}>
                          <Text style={{ fontSize: 13, fontWeight: '500', color: colors.strong }}>举报作品</Text>
                        </Pressable>
                        <Pressable
                          style={{ paddingHorizontal: 14, paddingVertical: 9 }}
                          onPress={() => {
                            setMenuOpen(false);
                            confirmDanger('拉黑作者', `拉黑 @${track.artist.handle} 后，双方将互相不可见。`, async () => {
                              await api.post(`/api/users/${track.artist.id}/block`);
                              bumpRefresh();
                              router.replace('/tracks');
                            });
                          }}>
                          <Text style={{ fontSize: 13, fontWeight: '500', color: colors.destructive }}>拉黑 @{track.artist.handle}</Text>
                        </Pressable>
                      </>
                    )}
                  </View>
                ) : null}
              </View>
              <EditTrackModal
                visible={editOpen}
                track={track}
                onClose={() => setEditOpen(false)}
                onSaved={() => {
                  bumpRefresh();
                  detail.reload(true);
                }}
              />
              <ReportModal visible={reportOpen} targetType="track" targetId={track.id} label="作品" onClose={() => setReportOpen(false)} />

              <View style={styles.statsRow}>
                <View style={styles.statCell}>
                  <Text style={styles.statNum}>{formatCount(track.plays)}</Text>
                  <Text style={styles.statLabel}>播放</Text>
                </View>
                <View style={styles.statCell}>
                  <Text style={styles.statNum}>{formatCount(like.likes)}</Text>
                  <Text style={styles.statLabel}>点赞</Text>
                </View>
                <View style={styles.statCell}>
                  <Text style={styles.statNum}>{formatCount(commentsCount)}</Text>
                  <Text style={styles.statLabel}>评论</Text>
                </View>
              </View>
            </View>

            {/* 参与讨论的活跃听众（对应 SoundCloud FANS 模块，源自真实评论） */}
            {topListeners.length > 0 ? (
              <View testID="uc-side-listeners" style={styles.panel}>
                <View style={styles.panelHead}>
                  <Text style={styles.sideModuleTitle}>互动听众</Text>
                  <Text style={styles.panelMeta}>{listenerMap.size} 人</Text>
                </View>
                <View style={styles.sideList}>
                  {topListeners.map((entry, idx) => (
                    <Pressable
                      key={entry.user.id}
                      onPress={() => router.push(`/u/${entry.user.handle}`)}
                      style={styles.listenerRow}>
                      <Text style={styles.listenerRank}>{idx + 1}</Text>
                      <Avatar name={entry.user.name} hue={entry.user.hue} avatar={entry.user.avatar} size={28} />
                      <View style={styles.sideRowMeta}>
                        <View style={styles.inlineRow}>
                          <Text style={styles.sideRowTitle} numberOfLines={1}>{entry.user.name}</Text>
                          {entry.user.verified ? (
                            <BadgeCheck size={12} color="#3897f0" strokeWidth={2.2} />
                          ) : null}
                        </View>
                        {entry.firstSec != null ? (
                          <Text style={styles.sideRowSub}>首发 @{formatDuration(entry.firstSec)}</Text>
                        ) : null}
                      </View>
                      <Text style={styles.listenerCount}>{entry.count} 条</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {/* 该艺人更多作品 */}
            {moreByArtist.length > 0 ? (
              <View testID="uc-side-more-artist" style={styles.panel}>
                <View style={styles.panelHead}>
                  <Text style={styles.sideModuleTitle}>更多 · {track.artist.name}</Text>
                  <Pressable onPress={() => router.push(`/u/${track.artist.handle}`)} hitSlop={6}>
                    <Text style={styles.sideMoreLink}>主页</Text>
                  </Pressable>
                </View>
                <View style={styles.sideList}>
                  {moreByArtist.map((item) => (
                    <SideTrackRow
                      key={item.id}
                      item={item}
                      active={current?.id === item.id}
                      playing={current?.id === item.id && playing}
                      onPlay={() => playTrack(item, [track, ...moreByArtist])}
                      onOpen={() => router.push(`/track/${item.id}`)}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            {/* 相似作品（同流派 / 近 BPM 优先） */}
            {relatedTracks.length > 0 ? (
              <View testID="uc-side-related" style={styles.panel}>
                <View style={styles.panelHead}>
                  <Text style={styles.sideModuleTitle}>相似作品</Text>
                  <Pressable onPress={() => router.push('/tracks')} hitSlop={6}>
                    <Text style={styles.sideMoreLink}>全部</Text>
                  </Pressable>
                </View>
                <View style={styles.sideList}>
                  {relatedTracks.map((item) => (
                    <SideTrackRow
                      key={item.id}
                      item={item}
                      active={current?.id === item.id}
                      playing={current?.id === item.id && playing}
                      onPlay={() => playTrack(item, relatedTracks)}
                      onOpen={() => router.push(`/track/${item.id}`)}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            {/* 流派合集（3 宫格 1:1 封面，对齐 SoundCloud IN PLAYLISTS） */}
            {genreCollections.length > 0 ? (
              <View testID="uc-side-genres" style={styles.panel}>
                <View style={styles.panelHead}>
                  <Text style={styles.sideModuleTitle}>流派探索</Text>
                  <Pressable onPress={() => router.push('/tracks')} hitSlop={6}>
                    <Text style={styles.sideMoreLink}>全部</Text>
                  </Pressable>
                </View>
                <View style={styles.collectionRow}>
                  {genreCollections.map((col) => {
                    const uri = mediaUri(col.cover);
                    return (
                      <Pressable
                        key={col.genre}
                        onPress={() => router.push(`/tracks?genre=${encodeURIComponent(col.genre)}` as any)}
                        style={styles.collectionCard}>
                        {uri ? (
                          <Image source={{ uri }} style={styles.collectionCover} resizeMode="cover" />
                        ) : (
                          <View style={[styles.collectionCover, { backgroundColor: hueColor(col.hue, 28, 22) }]} />
                        )}
                        <Text style={styles.collectionTitle} numberOfLines={1}>{col.genre}</Text>
                        <Text style={styles.collectionSub}>{col.count} 首</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {/* 相似艺人（同流派 / 近 BPM / 播放量优先，源自真实作品流） */}
            {similarArtists.length > 0 ? (
              <View testID="uc-side-similar-artists" style={styles.panel}>
                <View style={styles.panelHead}>
                  <Text style={styles.sideModuleTitle}>相似艺人</Text>
                  <Pressable onPress={() => router.push('/discover')} hitSlop={6}>
                    <Text style={styles.sideMoreLink}>发现</Text>
                  </Pressable>
                </View>
                <View style={styles.sideList}>
                  {similarArtists.map((entry) => (
                    <Pressable
                      key={entry.artist.id}
                      onPress={() => router.push(`/u/${entry.artist.handle}`)}
                      style={styles.listenerRow}>
                      <Avatar
                        name={entry.artist.name}
                        hue={entry.artist.hue}
                        avatar={entry.artist.avatar}
                        size={34}
                      />
                      <View style={styles.sideRowMeta}>
                        <View style={styles.inlineRow}>
                          <Text style={styles.sideRowTitle} numberOfLines={1}>{entry.artist.name}</Text>
                          {entry.artist.verified ? (
                            <BadgeCheck size={12} color="#3897f0" strokeWidth={2.2} />
                          ) : null}
                        </View>
                        <Text style={styles.sideRowSub} numberOfLines={1}>
                          {[entry.topGenre, `${entry.tracks} 首`, `${formatCount(entry.totalPlays)} 播放`]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        </View>
      </ScrollView>
      <AddToCollectionModal
        trackId={addColOpen ? track.id : null}
        trackTitle={track.title}
        onClose={() => setAddColOpen(false)}
      />
    </View>
  );
}

function SideTrackRow({
  item,
  active,
  playing,
  onPlay,
  onOpen,
}: {
  item: TrackItem;
  active: boolean;
  playing: boolean;
  onPlay: () => void;
  onOpen: () => void;
}) {
  const uri = mediaUri(item.cover);
  return (
    <View style={styles.sideTrackRow}>
      <Pressable onPress={onPlay} style={styles.sideCoverWrap} accessibilityLabel={playing ? '暂停' : '播放'}>
        {uri ? (
          <Image source={{ uri }} style={styles.sideTrackCover} resizeMode="cover" />
        ) : (
          <View style={[styles.sideTrackCover, { backgroundColor: hueColor(item.artist.hue, 28, 22) }]} />
        )}
        <View style={[styles.sideCoverOverlay, active && styles.sideCoverOverlayOn]}>
          {playing ? (
            <Pause size={13} color="#ffffff" fill="#ffffff" strokeWidth={2} />
          ) : (
            <Play size={13} color="#ffffff" fill="#ffffff" strokeWidth={2} style={{ marginLeft: 1 }} />
          )}
        </View>
      </Pressable>
      <Pressable onPress={onOpen} style={styles.sideRowMeta}>
        <Text style={styles.sideRowTitle} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.sideRowSub} numberOfLines={1}>
          {[item.artist.name, item.genre, formatCount(item.plays)].filter(Boolean).join(' · ')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  loadingScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  scrollContent: { paddingHorizontal: 20, gap: 16 },

  backBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 36,
    gap: 12,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
    paddingRight: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  backCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: { fontSize: 14, fontWeight: '600', color: colors.strong },

  /* Hero 波形展台（CSS 变量自动适配深浅主题） */
  hero: {
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: HERO_BG,
    borderWidth: 1,
    borderColor: HERO_BORDER,
  },
  heroAmbientWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  heroAmbientImg: {
    width: '100%',
    height: '100%',
    transform: [{ scale: 1.24 }],
  },
  heroAmbientScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: HERO_SCRIM,
  },
  heroInner: {
    padding: 18,
    gap: 18,
  },
  heroInnerWide: {
    flexDirection: 'row',
    alignItems: 'stretch',
    padding: 20,
    gap: 24,
  },
  heroLeft: { flex: 1, minWidth: 0, gap: 12 },
  heroLeftWide: { minHeight: 246, justifyContent: 'space-between' },
  heroHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroPlayBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: HERO_PLAY_BG,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  heroTitleCol: { flex: 1, minWidth: 0, gap: 4 },
  heroTitle: { fontSize: 25, lineHeight: 30, fontWeight: '800', letterSpacing: -0.4, color: HERO_FG },
  heroArtistRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heroArtist: { fontSize: 14, fontWeight: '600', color: HERO_FG2 },
  heroDot: { fontSize: 13, color: HERO_DIM },
  heroMeta: { fontSize: 13, color: HERO_MUTED },

  waveSection: { gap: 4 },
  lyricSlot: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    minHeight: 22,
    paddingVertical: 1,
  },
  lyricSlotTime: {
    fontSize: 12,
    fontWeight: '600',
    color: HERO_MUTED,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  lyricSlotTimePreview: { color: HERO_FG },
  lyricSlotText: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: HERO_FG,
  },
  lyricSlotTextMuted: { color: HERO_MUTED, fontWeight: '500' },
  waveRow: {
    height: 104,
    flexDirection: 'row',
    alignItems: 'stretch',
    position: 'relative',
    overflow: 'hidden',
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  nativeWaveRow: {
    height: '100%',
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 1.5,
  },
  nativeWaveMask: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  waveBaseline: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '72%',
    height: 1,
    backgroundColor: HERO_WAVE_LINE,
    zIndex: 2,
    ...(web ? ({ pointerEvents: 'none' } as any) : null),
  },
  waveHoverCursor: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: HERO_WAVE_CURSOR,
    zIndex: 5,
  },
  timeLeftPill: {
    position: 'absolute',
    left: 0,
    bottom: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: HERO_PILL_BG,
    zIndex: 5,
  },
  timeRightPill: {
    position: 'absolute',
    right: 0,
    bottom: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: HERO_PILL_BG,
    zIndex: 5,
  },
  timePillText: { fontSize: 11, fontWeight: '600', color: HERO_PILL_FG, fontVariant: ['tabular-nums'] },

  pinTrack: { height: 28, paddingTop: 4, marginTop: 2, position: 'relative', zIndex: 5 },
  pinDot: {
    position: 'absolute',
    top: 4,
    marginLeft: -11,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  pinDotAvatar: {
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: HERO_PIN_BORDER,
    overflow: 'hidden',
    ...(web ? ({ boxShadow: '0 1px 4px rgba(0,0,0,0.28)' } as any) : null),
  },
  pinDotActive: { transform: [{ scale: 1.16 }], zIndex: 8 },
  pinClusterBadge: {
    position: 'absolute',
    right: -6,
    top: -5,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    paddingHorizontal: 3.5,
    backgroundColor: '#0a0a0a',
    borderWidth: 1.2,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinClusterBadgeText: { fontSize: 10, lineHeight: 12, fontWeight: '700', color: '#ffffff', fontVariant: ['tabular-nums'] },
  pinPager: { flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: 2, flexShrink: 0 },
  pinPagerBtn: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  pinPagerText: { fontSize: 13, lineHeight: 15, fontWeight: '700', color: '#ffffff' },
  pinPagerCount: { fontSize: 11, fontWeight: '600', color: 'rgba(255,255,255,0.78)', fontVariant: ['tabular-nums'], paddingHorizontal: 2 },
  pinBubbleSlot: {
    position: 'relative',
    height: 42,
    paddingTop: 5,
  },
  pinBubble: {
    position: 'absolute',
    top: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 36,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(12,12,14,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  pinCaret: {
    position: 'absolute',
    top: -4.5,
    width: 8,
    height: 8,
    backgroundColor: 'rgba(12,12,14,0.92)',
    borderLeftWidth: 1,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    transform: [{ rotate: '45deg' }],
  },
  pinBubbleEmpty: { opacity: 0 },
  pinAuthorBtn: {
    flexShrink: 0,
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  pinAuthor: { fontSize: 12, fontWeight: '700', color: '#ffffff' },
  pinTime: { fontSize: 12, fontWeight: '600', color: 'rgba(255,255,255,0.68)', fontVariant: ['tabular-nums'], flexShrink: 0 },
  pinBody: { flexShrink: 1, minWidth: 0, fontSize: 12, color: 'rgba(255,255,255,0.9)' },
  pinActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
    marginLeft: 10,
  },
  pinActionBtn: {
    width: 26,
    height: 26,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    ...(web ? ({ cursor: 'pointer' } as any) : null),
  },
  pinActionBtnOn: {
    backgroundColor: 'rgba(255,255,255,0.14)',
  },

  heroCoverBox: {
    width: 246,
    height: 246,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: HERO_COVER_BORDER,
    alignSelf: 'center',
    flexShrink: 0,
    ...(web ? ({ boxShadow: HERO_COVER_SHADOW } as any) : null),
  },
  heroCover: { width: '100%', height: '100%' },

  /* 整合在 Hero 底沿的互动 + 评论输入坞 */
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: HERO_WAVE_LINE,
    backgroundColor: HERO_DOCK_BG,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    backgroundColor: HERO_DOCK_BG,
    borderWidth: 1,
    borderColor: HERO_DOCK_BORDER,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  actionBtnOn: { borderColor: HERO_FG },
  actionText: { fontSize: 13, fontWeight: '600', color: HERO_FG, fontVariant: ['tabular-nums'] },
  composerWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingLeft: 12,
    paddingRight: 5,
    borderRadius: radius.full,
    backgroundColor: HERO_DOCK_BG,
    borderWidth: 1,
    borderColor: HERO_DOCK_BORDER,
  },
  tsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    height: 22,
    borderRadius: radius.full,
    backgroundColor: HERO_DOCK_BG,
    borderWidth: 1,
    borderColor: HERO_DOCK_BORDER,
  },
  tsToggleText: { fontSize: 11, fontWeight: '700', color: HERO_FG, fontVariant: ['tabular-nums'] },
  composerInput: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    fontSize: 13,
    color: HERO_FG,
    outlineStyle: 'none' as any,
  },
  sendBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: HERO_PLAY_BG,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  iconCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: HERO_DOCK_BG,
    borderWidth: 1,
    borderColor: HERO_DOCK_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },

  /* 主体两栏 */
  bodyCols: { gap: 18 },
  bodyColsWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 28 },
  mainCol: { flex: 1, minWidth: 0, gap: 12 },
  sideCol: { width: 320, gap: 14, flexShrink: 0 },

  commentsSection: {
    paddingTop: 6,
    gap: 2,
  },
  commentsHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  panel: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    padding: 16,
    gap: 12,
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  panelTitle: { fontSize: 15, fontWeight: '700', color: colors.strong },
  panelMeta: { fontSize: 12, fontWeight: '500', color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  emptyLyrics: { fontSize: 13, color: colors.mutedForeground, paddingVertical: 18 },

  commentList: { gap: 0 },
  commentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  commentRowLast: {
    borderBottomWidth: 0,
  },
  commentMain: { flex: 1, minWidth: 0, gap: 4 },
  commentHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  commentAuthor: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.strong },
  commentTsPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  commentTsText: { fontSize: 11, fontWeight: '700', color: colors.strong, fontVariant: ['tabular-nums'] },
  commentBody: { fontSize: 14, lineHeight: 22, color: colors.foreground },
  commentReplyTrigger: {
    alignSelf: 'flex-start',
    paddingTop: 3,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  commentReplyText: { fontSize: 12, fontWeight: '600', color: colors.mutedForeground },
  inlineReplyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  inlineReplyBox: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 36,
    paddingLeft: 12,
    paddingRight: 4,
    borderRadius: radius.full,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  inlineReplyInput: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    fontSize: 13,
    color: colors.strong,
    outlineStyle: 'none' as any,
  },
  inlineReplySend: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  commentActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
    marginTop: 2,
  },
  commentLikeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 28,
    height: 28,
    paddingHorizontal: 7,
    borderRadius: 999,
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  commentLikeBtnOn: {
    backgroundColor: 'rgba(255, 59, 69, 0.08)',
  },
  commentLikeCount: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.mutedForeground,
    fontVariant: ['tabular-nums'],
  },
  commentIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  commentIconBtnOn: {
    backgroundColor: colors.elevated,
  },
  commentDel: {
    padding: 4,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },

  artistCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  artistCardName: { fontSize: 16, fontWeight: '700', color: colors.strong, flexShrink: 1 },
  artistCardSub: { fontSize: 12, color: colors.mutedForeground },
  followBtn: {
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  followBtnOn: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  followBtnText: { fontSize: 13, fontWeight: '700', color: colors.primaryForeground },
  followBtnTextOn: { color: colors.strong },

  statsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 12,
  },
  statCell: { flex: 1, alignItems: 'center', gap: 2 },
  statNum: { fontSize: 17, fontWeight: '800', color: colors.strong, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, color: colors.mutedForeground },

  sideModuleTitle: { fontSize: 13, fontWeight: '700', color: colors.strong },
  sideMoreLink: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.mutedForeground,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  sideList: { gap: 10 },
  sideTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  sideCoverWrap: {
    width: 44,
    height: 44,
    borderRadius: 6,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: colors.elevated,
    flexShrink: 0,
  },
  sideTrackCover: { width: '100%', height: '100%' },
  sideCoverOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.34)',
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.82,
  },
  sideCoverOverlayOn: { backgroundColor: 'rgba(0,0,0,0.52)', opacity: 1 },
  sideRowMeta: { flex: 1, minWidth: 0, gap: 2 },
  sideRowTitle: { fontSize: 13, fontWeight: '600', color: colors.strong },
  sideRowSub: { fontSize: 12, color: colors.mutedForeground },

  listenerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  listenerRank: {
    width: 14,
    fontSize: 12,
    fontWeight: '700',
    color: colors.mutedForeground,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  listenerCount: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.mutedForeground,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },

  collectionRow: { flexDirection: 'row', gap: 8 },
  collectionCard: {
    flex: 1,
    minWidth: 0,
    gap: 4,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  collectionCover: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 8,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  collectionTitle: { fontSize: 12, fontWeight: '700', color: colors.strong },
  collectionSub: { fontSize: 11, color: colors.mutedForeground },
});
