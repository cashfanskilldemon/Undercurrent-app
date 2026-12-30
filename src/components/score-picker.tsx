import { useRouter } from 'expo-router';
import { BadgeCheck, Heart, MessageCircle, Trash2, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Avatar } from '@/components/avatar';
import { colors, radius } from '@/constants/theme';
import { api } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { UserBrief } from '@/lib/types';

export type RatingTargetType = 'artist' | 'track' | 'song';

export type RatingDistributionBucket = {
  label: string;
  count: number;
};

export type RatingSummary = {
  weightedScore: number | null;
  avgScore: number | null;
  voteCount: number;
  commentCount: number;
  globalAvg: number;
  smoothing: number;
  myScore: number | null;
  distribution?: RatingDistributionBucket[];
};

export type RatingBoardItem = {
  targetType: RatingTargetType;
  source?: 'local' | 'netease' | 'spotify';
  id: number;
  name?: string;
  title?: string;
  alias?: string | null;
  artistName?: string;
  albumName?: string | null;
  avatar?: string | null;
  cover?: string | null;
  bio?: string | null;
  durationSec?: number;
  externalUrl?: string | null;
  weightedScore: number | null;
  avgScore: number | null;
  voteCount: number;
  commentCount: number;
  myScore: number | null;
};

export type ExternalSearchMeta = {
  neteaseStatus: 'ok' | 'error' | 'skipped';
  spotifyStatus: 'ok' | 'unconfigured' | 'error' | 'skipped';
  ingestedCount: number;
};

export type RatingBoardPage = {
  list: RatingBoardItem[];
  suggested?: RatingBoardItem[];
  total: number;
  page: number;
  size: number;
  hasMore: boolean;
  globalAvg: number;
  smoothing: number;
  external?: ExternalSearchMeta;
};

export type RatingComment = {
  id: number;
  parentId: number | null;
  body: string;
  likes: number;
  liked: boolean;
  createdAt: string | null;
  user: UserBrief;
};

const ALL_SCORES = Array.from({ length: 21 }, (_, i) => i - 10);
const REEL_COUNT = ALL_SCORES.length;
const REEL_STEP = 30;
const modReel = (v: number) => ((v % REEL_COUNT) + REEL_COUNT) % REEL_COUNT;
const fmtSigned = (n: number) => (n > 0 ? `+${n}` : String(n));

export function formatScore(val: number | null | undefined): string {
  if (val == null || Number.isNaN(val)) return '--';
  return val.toFixed(1);
}

export type TopCommentPreview = {
  body: string;
  author: string;
  likes: number;
};

/** 通用 -10 ~ +10 录音棚计数器评分条（Stitch 方案 B）：左侧凹陷卷筒选分，右侧下拉弹簧拉杆即刻确定 */
export function ScorePicker({
  targetType,
  targetId,
  summary,
  onChange,
  topComment,
  compact = false,
}: {
  targetType: RatingTargetType;
  targetId: number;
  summary: RatingSummary | null;
  onChange: (next: RatingSummary) => void;
  topComment?: TopCommentPreview | null;
  compact?: boolean;
}) {
  const router = useRouter();
  const { userId } = useSession();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [stripW, setStripW] = useState(700);
  const narrow = stripW < 520;

  const voteCount = summary?.voteCount ?? 0;
  const myScore = summary?.myScore ?? null;
  const avg = summary?.avgScore ?? null;

  const step = compact ? 26 : REEL_STEP;
  const maxPull = compact ? 32 : 34;
  const initialIdx = (myScore ?? 0) + 10;
  const [dialIdx, setDialIdx] = useState(initialIdx);
  const [draggingReel, setDraggingReel] = useState(false);
  const [leverY, setLeverY] = useState(0);
  const [draggingLever, setDraggingLever] = useState(false);
  const [lockedFlash, setLockedFlash] = useState(false);

  const dialIdxRef = useRef(initialIdx);
  dialIdxRef.current = dialIdx;
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leverSnapRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reelDragRef = useRef<{
    active: boolean;
    startY: number;
    startIdx: number;
    moved: boolean;
    pointerId: number | null;
  }>({ active: false, startY: 0, startIdx: initialIdx, moved: false, pointerId: null });
  const leverDragRef = useRef<{
    active: boolean;
    startY: number;
    moved: boolean;
    pointerId: number | null;
    pull: number;
  }>({ active: false, startY: 0, moved: false, pointerId: null, pull: 0 });
  const reelElRef = useRef<View | null>(null);
  const nativeScrollRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (leverSnapRef.current) clearTimeout(leverSnapRef.current);
    };
  }, []);

  useEffect(() => {
    const nextIdx = (myScore ?? 0) + 10;
    setDialIdx(nextIdx);
    dialIdxRef.current = nextIdx;
    if (Platform.OS !== 'web') {
      nativeScrollRef.current?.scrollTo({ y: nextIdx * step, animated: false });
    }
  }, [myScore, targetType, targetId, step]);

  // Web 端滚轮直接竖向拨动卷筒，阻止整页跟着滚
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = reelElRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;
    let snapTimer: ReturnType<typeof setTimeout> | null = null;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const next = modReel(dialIdxRef.current + e.deltaY / 75);
      setDialIdx(next);
      dialIdxRef.current = next;
      if (snapTimer) clearTimeout(snapTimer);
      snapTimer = setTimeout(() => {
        const snapped = ((Math.round(dialIdxRef.current) % REEL_COUNT) + REEL_COUNT) % REEL_COUNT;
        setDialIdx(snapped);
        dialIdxRef.current = snapped;
      }, 110);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      node.removeEventListener('wheel', onWheel);
      if (snapTimer) clearTimeout(snapTimer);
    };
  }, []);

  const activeIdx = ((Math.round(dialIdx) % REEL_COUNT) + REEL_COUNT) % REEL_COUNT;
  const selectedScore = activeIdx - 10;
  const isLockedCurrent = myScore != null && myScore === selectedScore;
  // 未确认或正在拨动时显示当前拨盘值；确认后显示该条目的真实平均分（与其他条目独立）
  const showCombined = isLockedCurrent && avg != null;
  const displayVal = showCombined ? avg : selectedScore;
  const isNegSel = displayVal < 0;
  const isZeroSel = displayVal === 0;
  const displayText = showCombined ? formatScore(displayVal) : fmtSigned(selectedScore);

  const pulseLocked = () => {
    setLockedFlash(true);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setLockedFlash(false), 450);
  };

  const submitScore = async (score: number, remove = false) => {
    if (userId == null) {
      router.push('/login');
      return;
    }
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      const next = remove
        ? await api.delete<RatingSummary>(`/api/ratings/${targetType}/${targetId}`)
        : await api.put<RatingSummary>(`/api/ratings/${targetType}/${targetId}`, { score });
      onChange(next);
      if (!remove) pulseLocked();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '评分失败');
    } finally {
      setBusy(false);
    }
  };

  /** 拉下右侧摇杆 = 确定提交当前卷筒上的分数（支持点击或拖拽下拉） */
  const triggerLeverConfirm = () => {
    if (busy) return;
    setLeverY(maxPull);
    if (leverSnapRef.current) clearTimeout(leverSnapRef.current);
    leverSnapRef.current = setTimeout(() => setLeverY(0), 220);
    if (isLockedCurrent) {
      pulseLocked();
      return;
    }
    void submitScore(selectedScore, false);
  };

  const reelDragProps =
    Platform.OS === 'web'
      ? ({
          onPointerDown: (e: any) => {
            if (e.button !== undefined && e.button !== 0) return;
            reelDragRef.current = {
              active: true,
              startY: e.clientY,
              startIdx: dialIdxRef.current,
              moved: false,
              pointerId: e.pointerId ?? null,
            };
          },
          onPointerMove: (e: any) => {
            if (!reelDragRef.current.active) return;
            const dy = e.clientY - reelDragRef.current.startY;
            if (!reelDragRef.current.moved && Math.abs(dy) > 4) {
              reelDragRef.current.moved = true;
              setDraggingReel(true);
              try {
                if (reelDragRef.current.pointerId != null) {
                  e.currentTarget?.setPointerCapture?.(reelDragRef.current.pointerId);
                }
              } catch {}
            }
            if (!reelDragRef.current.moved) return;
            const next = modReel(reelDragRef.current.startIdx - dy / step);
            setDialIdx(next);
            dialIdxRef.current = next;
          },
          onPointerUp: () => {
            if (!reelDragRef.current.active) return;
            reelDragRef.current.active = false;
            setDraggingReel(false);
            const snapped = ((Math.round(dialIdxRef.current) % REEL_COUNT) + REEL_COUNT) % REEL_COUNT;
            setDialIdx(snapped);
            dialIdxRef.current = snapped;
          },
          onPointerCancel: () => {
            if (!reelDragRef.current.active) return;
            reelDragRef.current.active = false;
            setDraggingReel(false);
            const snapped = ((Math.round(dialIdxRef.current) % REEL_COUNT) + REEL_COUNT) % REEL_COUNT;
            setDialIdx(snapped);
            dialIdxRef.current = snapped;
          },
        } as any)
      : {};

  const leverDragProps =
    Platform.OS === 'web'
      ? ({
          onPointerDown: (e: any) => {
            if (e.button !== undefined && e.button !== 0) return;
            leverDragRef.current = {
              active: true,
              startY: e.clientY,
              moved: false,
              pointerId: e.pointerId ?? null,
              pull: 0,
            };
          },
          onPointerMove: (e: any) => {
            if (!leverDragRef.current.active) return;
            const dy = Math.max(0, Math.min(maxPull, e.clientY - leverDragRef.current.startY));
            if (!leverDragRef.current.moved && dy > 4) {
              leverDragRef.current.moved = true;
              setDraggingLever(true);
              try {
                if (leverDragRef.current.pointerId != null) {
                  e.currentTarget?.setPointerCapture?.(leverDragRef.current.pointerId);
                }
              } catch {}
            }
            if (!leverDragRef.current.moved) return;
            leverDragRef.current.pull = dy;
            setLeverY(dy);
          },
          onPointerUp: () => {
            if (!leverDragRef.current.active) return;
            const { moved, pull } = leverDragRef.current;
            leverDragRef.current.active = false;
            leverDragRef.current.pull = 0;
            setDraggingLever(false);
            if (!moved || pull >= maxPull * 0.52) {
              triggerLeverConfirm();
            } else {
              setLeverY(0);
            }
          },
          onPointerCancel: () => {
            leverDragRef.current.active = false;
            leverDragRef.current.pull = 0;
            setDraggingLever(false);
            setLeverY(0);
          },
        } as any)
      : {};

  // 双极极性进度条计算：-10 -> left:0%, right:50%；+10 -> left:50%, right:0%
  const fillPct = (Math.abs(Math.max(-10, Math.min(10, displayVal))) / 10) * 50;
  const meterFillStyle = isNegSel
    ? { left: `${50 - fillPct}%` as any, right: '50%' as any }
    : { left: '50%' as any, right: `${50 - fillPct}%` as any };

  return (
    <View testID="uc-score-picker" style={[styles.section, compact && styles.sectionCompact]}>
      {voteCount > 0 || (!compact && topComment) ? (
        <View style={styles.heroScoreWrap}>
          {voteCount > 0 ? (
            <Text
              style={[
                styles.bigScore,
                compact && styles.bigScoreCompact,
                avg != null && avg < 0 && styles.scoreNeg,
              ]}>
              {formatScore(avg)}
            </Text>
          ) : null}
          {!compact && topComment ? (
            <View style={styles.hotQuoteWrap}>
              <Text style={styles.hotQuoteBody} numberOfLines={2}>
                “{topComment.body}”
              </Text>
              <View style={styles.hotQuoteMeta}>
                <Text style={styles.hotQuoteAuthor}>— {topComment.author}</Text>
                {topComment.likes > 0 ? (
                  <View style={styles.hotQuoteLikes}>
                    <Heart size={11} color={colors.mutedForeground} strokeWidth={2} />
                    <Text style={styles.hotQuoteAuthor}>{topComment.likes}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Stitch 方案 B：单带式录音棚计数器（左凹陷深色卷筒 | 中极性读数条 | 右下拉确定拉杆） */}
      <View
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - stripW) > 4) setStripW(w);
        }}
        style={[
          styles.studioStrip,
          compact && styles.studioStripCompact,
          lockedFlash && (isNegSel ? styles.studioStripFlashNeg : styles.studioStripFlash),
          busy && { opacity: 0.72 },
        ]}>
        {/* 左侧：微刻度 + 深色凹陷卷筒视窗 */}
        <View style={styles.drumGroup}>
          {!narrow ? (
            <View style={styles.microScale}>
              <Text style={styles.microTick}>-10</Text>
              <Text style={styles.microTick}>0</Text>
              <Text style={styles.microTick}>+10</Text>
            </View>
          ) : null}
          {Platform.OS === 'web' ? (
            <View
              ref={reelElRef}
              {...reelDragProps}
              style={[
                styles.drumWindow,
                compact && styles.drumWindowCompact,
                draggingReel && styles.drumWindowDragging,
              ]}>
              <View
                pointerEvents="none"
                style={[styles.drumNotch, styles.drumNotchL, isNegSel && styles.drumNotchNeg]}
              />
              <View
                pointerEvents="none"
                style={[styles.drumNotch, styles.drumNotchR, isNegSel && styles.drumNotchNeg]}
              />
              {ALL_SCORES.map((score, idx) => {
                let dist = idx - dialIdx;
                if (dist > REEL_COUNT / 2) dist -= REEL_COUNT;
                if (dist < -REEL_COUNT / 2) dist += REEL_COUNT;
                const abs = Math.abs(dist);
                if (abs > 2.2) return null;
                const isCenter = activeIdx === idx;
                const isNeg = score < 0;
                const ty = dist * step * (1 - Math.min(0.14, abs * 0.05));
                const rotX = Math.max(-56, Math.min(56, -dist * 26));
                const scale = Math.max(0.72, 1 - abs * 0.14);
                const opacity = Math.max(0.24, 1 - abs * 0.42);
                return (
                  <Pressable
                    key={score}
                    testID={`uc-score-btn-${score}`}
                    onPress={() => {
                      if (reelDragRef.current.moved) return;
                      setDialIdx(idx);
                      dialIdxRef.current = idx;
                    }}
                    style={[
                      styles.drumSlot,
                      { height: step },
                      {
                        opacity,
                        transform: [
                          { perspective: 420 },
                          { translateY: ty },
                          { rotateX: `${rotX}deg` },
                          { scale },
                        ] as any,
                        ...(draggingReel
                          ? null
                          : ({
                              transition:
                                'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease',
                            } as any)),
                      },
                    ]}>
                    <Text
                      style={[
                        styles.drumNum,
                        isCenter && styles.drumNumActive,
                        isCenter && compact && styles.drumNumActiveCompact,
                        isCenter && isNeg && styles.scoreNeg,
                      ]}>
                      {fmtSigned(score)}
                    </Text>
                  </Pressable>
                );
              })}
              <View pointerEvents="none" style={[styles.drumFade, styles.drumFadeTop]} />
              <View pointerEvents="none" style={[styles.drumFade, styles.drumFadeBottom]} />
            </View>
          ) : (
            <ScrollView
              ref={nativeScrollRef}
              showsVerticalScrollIndicator={false}
              snapToInterval={step}
              decelerationRate="fast"
              contentContainerStyle={{ paddingVertical: compact ? 28 : 34 }}
              onMomentumScrollEnd={(e) => {
                const idx = Math.max(
                  0,
                  Math.min(REEL_COUNT - 1, Math.round(e.nativeEvent.contentOffset.y / step)),
                );
                setDialIdx(idx);
              }}
              style={[styles.drumWindow, compact && styles.drumWindowCompact]}>
              {ALL_SCORES.map((score, idx) => (
                <Pressable
                  key={score}
                  onPress={() => {
                    setDialIdx(idx);
                    nativeScrollRef.current?.scrollTo({ y: idx * step, animated: true });
                  }}
                  style={[styles.drumNativeSlot, { height: step }]}>
                  <Text
                    style={[
                      styles.drumNum,
                      activeIdx === idx && styles.drumNumActive,
                      activeIdx === idx && score < 0 && styles.scoreNeg,
                    ]}>
                    {fmtSigned(score)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>

        {/* 中部：实时极性指示点 + 大字读数（确认后切为全站综合分） + -10..0..+10 刻度条 */}
        <View style={[styles.midPane, narrow && styles.midPaneNarrow]}>
          <View style={styles.readoutRow}>
            <View
              style={[
                styles.polarityDot,
                isNegSel && styles.polarityDotNeg,
                isZeroSel && styles.polarityDotZero,
              ]}
            />
            <Text
              style={[
                styles.readoutNum,
                compact && styles.readoutNumCompact,
                isNegSel && styles.scoreNeg,
                isZeroSel && styles.scoreMuted,
              ]}>
              {displayText}
            </Text>
          </View>

          {!narrow ? (
            <View style={styles.meterWrap}>
              <View style={styles.meterTrack}>
                {displayVal !== 0 ? (
                  <View
                    style={[
                      styles.meterFill,
                      meterFillStyle,
                      isNegSel && styles.meterFillNeg,
                    ]}
                  />
                ) : null}
                <View style={styles.meterCenterTick} />
              </View>
              <View style={styles.meterLabels}>
                <Text style={styles.meterLabel}>-10</Text>
                <Text style={styles.meterLabel}>0</Text>
                <Text style={styles.meterLabel}>+10</Text>
              </View>
            </View>
          ) : null}
        </View>

        {/* 右端：机械下拉弹簧摇杆（下拉即提交当前分） */}
        <View style={styles.leverZone}>
          <Pressable
            testID="uc-score-lever"
            accessibilityLabel="拉下拉杆确定评分"
            disabled={busy}
            {...(Platform.OS === 'web' ? leverDragProps : { onPress: triggerLeverConfirm })}
            style={[styles.leverSlot, compact && styles.leverSlotCompact]}>
            <View
              style={[
                styles.leverCarriage,
                { transform: [{ translateY: leverY }] },
                !draggingLever &&
                  (Platform.OS === 'web'
                    ? ({ transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)' } as any)
                    : null),
              ]}>
              <View
                style={[
                  styles.leverCap,
                  compact && styles.leverCapCompact,
                  isNegSel && styles.leverCapNeg,
                ]}>
                <View style={styles.leverGrip} />
              </View>
              <View style={[styles.leverStem, compact && styles.leverStemCompact]} />
            </View>
          </Pressable>
        </View>
      </View>

      {err ? <Text style={styles.errText}>{err}</Text> : null}
    </View>
  );
}

/** 歌手 / 站外歌曲共用评论区：默认按赞数排序，支持发表、点赞、回复与删除自己的评论 */
export function RatingComments({
  targetType,
  targetId,
  placeholder,
  onCountChange,
  onTopCommentChange,
}: {
  targetType: 'artist' | 'song';
  targetId: number;
  placeholder: string;
  onCountChange?: (count: number) => void;
  onTopCommentChange?: (top: TopCommentPreview | null) => void;
}) {
  const router = useRouter();
  const { userId } = useSession();
  const [sort, setSort] = useState<'hot' | 'latest'>('hot');
  const [comments, setComments] = useState<RatingComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<RatingComment | null>(null);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  const onCountChangeRef = useRef(onCountChange);
  onCountChangeRef.current = onCountChange;
  const onTopChangeRef = useRef(onTopCommentChange);
  onTopChangeRef.current = onTopCommentChange;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.get<RatingComment[]>(
        `/api/ratings/${targetType}/${targetId}/comments`,
        { sort },
      );
      const rows = list ?? [];
      setComments(rows);
      onCountChangeRef.current?.(rows.length);
      setErr('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : '评论加载失败');
    } finally {
      setLoading(false);
    }
  }, [targetType, targetId, sort]);

  useEffect(() => {
    load();
  }, [load]);

  // 实时从当前评论挑点赞最高的根评论（点赞或切最新排序都不会掉）
  useEffect(() => {
    const rootRows = comments.filter((c) => c.parentId == null || c.parentId === 0);
    const best = rootRows.reduce<RatingComment | null>(
      (cur, c) => (!cur || c.likes > cur.likes ? c : cur),
      null,
    );
    onTopChangeRef.current?.(
      best ? { body: best.body, author: best.user.name, likes: best.likes } : null,
    );
  }, [comments]);

  const submit = async () => {
    if (userId == null) {
      router.push('/login');
      return;
    }
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setErr('');
    try {
      await api.post<RatingComment>(`/api/ratings/${targetType}/${targetId}/comments`, {
        body: text,
        ...(replyTo ? { parentId: replyTo.id } : {}),
      });
      setDraft('');
      setReplyTo(null);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '发表失败');
    } finally {
      setSending(false);
    }
  };

  const toggleLike = async (commentId: number) => {
    if (userId == null) {
      router.push('/login');
      return;
    }
    try {
      const res = await api.post<{ liked: boolean; likes: number }>(
        `/api/ratings/comments/${commentId}/like`,
      );
      setComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, liked: res.liked, likes: res.likes } : c)),
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : '操作失败');
    }
  };

  const remove = async (commentId: number) => {
    try {
      await api.delete(`/api/ratings/comments/${commentId}`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '删除失败');
    }
  };

  const roots = comments.filter((c) => c.parentId == null || c.parentId === 0);
  const childMap = new Map<number, RatingComment[]>();
  for (const c of comments) {
    if (c.parentId != null && c.parentId !== 0) {
      const arr = childMap.get(c.parentId) ?? [];
      arr.push(c);
      childMap.set(c.parentId, arr);
    }
  }

  const renderComment = (c: RatingComment, isChild = false) => {
    const mine = userId != null && c.user.id === userId;
    return (
      <View key={c.id} style={[styles.commentRow, isChild && styles.commentChild]}>
        <Pressable onPress={() => router.push(`/u/${c.user.handle}` as any)}>
          <Avatar name={c.user.name} hue={c.user.hue} avatar={c.user.avatar} size={isChild ? 26 : 34} />
        </Pressable>
        <View style={styles.commentMain}>
          <View style={styles.commentTop}>
            <Pressable
              onPress={() => router.push(`/u/${c.user.handle}` as any)}
              style={styles.userInline}>
              <Text style={styles.commentAuthor}>{c.user.name}</Text>
              {c.user.verified ? <BadgeCheck size={12} color="#3897f0" strokeWidth={2.2} /> : null}
            </Pressable>
            <Text style={styles.commentTime}>{c.createdAt ? relativeTime(c.createdAt) : ''}</Text>
          </View>
          <Text style={styles.commentBody}>{c.body}</Text>
          <View style={styles.commentActions}>
            <Pressable onPress={() => toggleLike(c.id)} hitSlop={6} style={styles.actionBtn}>
              <Heart
                size={13}
                color={c.liked ? colors.destructive : colors.mutedForeground}
                fill={c.liked ? colors.destructive : 'transparent'}
                strokeWidth={2}
              />
              <Text style={[styles.actionText, c.liked && { color: colors.destructive }]}>
                {c.likes}
              </Text>
            </Pressable>
            {!isChild ? (
              <Pressable onPress={() => setReplyTo(c)} hitSlop={6} style={styles.actionBtn}>
                <MessageCircle size={13} color={colors.mutedForeground} strokeWidth={2} />
                <Text style={styles.actionText}>回复</Text>
              </Pressable>
            ) : null}
            {mine ? (
              <Pressable onPress={() => remove(c.id)} hitSlop={6} style={styles.actionBtn}>
                <Trash2 size={13} color={colors.mutedForeground} strokeWidth={2} />
                <Text style={styles.actionText}>删除</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.commentsSection}>
      <View style={styles.commentHead}>
        <View style={styles.commentTitleRow}>
          <Text style={styles.sectionTitle}>评论</Text>
          {comments.length > 0 ? (
            <Text style={styles.sectionCount}>{comments.length}</Text>
          ) : null}
        </View>
        <View style={styles.sortSwitch}>
          <Pressable
            onPress={() => setSort('hot')}
            style={[styles.sortPill, sort === 'hot' && styles.sortPillOn]}>
            <Text style={[styles.sortPillText, sort === 'hot' && styles.sortPillTextOn]}>最热</Text>
          </Pressable>
          <Pressable
            onPress={() => setSort('latest')}
            style={[styles.sortPill, sort === 'latest' && styles.sortPillOn]}>
            <Text style={[styles.sortPillText, sort === 'latest' && styles.sortPillTextOn]}>最新</Text>
          </Pressable>
        </View>
      </View>

      {replyTo ? (
        <View style={styles.replyingBar}>
          <Text style={styles.replyingText} numberOfLines={1}>
            回复 @{replyTo.user.name}：{replyTo.body}
          </Text>
          <Pressable onPress={() => setReplyTo(null)} hitSlop={6}>
            <X size={14} color={colors.mutedForeground} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.inputRow}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={replyTo ? `回复 ${replyTo.user.name}` : placeholder}
          placeholderTextColor={colors.mutedForeground}
          maxLength={500}
          style={styles.input}
          onSubmitEditing={submit}
        />
        <Pressable
          onPress={submit}
          disabled={sending || !draft.trim()}
          style={[styles.sendBtn, (sending || !draft.trim()) && { opacity: 0.4 }]}>
          <Text style={styles.sendBtnText}>{sending ? '发送中' : '发表'}</Text>
        </Pressable>
      </View>

      {err ? <Text style={styles.errText}>{err}</Text> : null}

      {loading && comments.length === 0 ? (
        <ActivityIndicator color={colors.mutedForeground} style={{ paddingVertical: 20 }} />
      ) : comments.length === 0 ? null : (
        <View style={styles.commentList}>
          {roots.map((root, idx) => (
            <View
              key={root.id}
              style={[styles.threadBlock, idx === roots.length - 1 && styles.threadBlockLast]}>
              {renderComment(root, false)}
              {(childMap.get(root.id) ?? []).map((child) => renderComment(child, true))}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    paddingVertical: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 14,
  },
  sectionCompact: { paddingVertical: 14, gap: 10 },
  heroScoreWrap: {
    alignItems: 'center',
    gap: 10,
    paddingTop: 4,
    paddingBottom: 8,
    paddingHorizontal: 16,
  },
  bigScore: {
    fontSize: 48,
    lineHeight: 52,
    fontWeight: '800',
    color: colors.strong,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
    letterSpacing: -1,
  },
  bigScoreCompact: { fontSize: 32, lineHeight: 36 },
  scoreNeg: { color: colors.destructive },
  scoreMuted: { color: colors.mutedForeground },
  hotQuoteWrap: {
    alignItems: 'center',
    gap: 6,
    maxWidth: 520,
  },
  hotQuoteBody: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
    color: colors.foreground,
    textAlign: 'center',
  },
  hotQuoteMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  hotQuoteAuthor: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.mutedForeground,
    fontVariant: ['tabular-nums'],
  },
  hotQuoteLikes: { flexDirection: 'row', alignItems: 'center', gap: 4 },

  studioStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 122,
    paddingHorizontal: 22,
    gap: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    ...(Platform.OS === 'web'
      ? ({
          backgroundImage: 'var(--uc-strip-bg)',
          boxShadow: 'var(--uc-strip-shadow)',
          transition: 'border-color 220ms ease',
        } as any)
      : null),
  },
  studioStripCompact: { height: 108, paddingHorizontal: 16, gap: 14, borderRadius: 14 },
  studioStripFlash: { borderColor: colors.strong },
  studioStripFlashNeg: { borderColor: colors.destructive },

  drumGroup: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 },
  microScale: { height: 92, justifyContent: 'space-between', alignItems: 'flex-end', paddingVertical: 2 },
  microTick: { fontSize: 11, lineHeight: 14, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  drumWindow: {
    position: 'relative',
    width: 110,
    height: 92,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#3a3a3a',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0a0a0a',
    ...(Platform.OS === 'web'
      ? ({
          backgroundImage:
            'linear-gradient(180deg, #1f1f1f 0%, #121212 20%, #0a0a0a 50%, #121212 80%, #1f1f1f 100%)',
          boxShadow:
            'inset 0 4px 10px rgba(0,0,0,0.68), inset 0 -4px 10px rgba(0,0,0,0.68)',
          cursor: 'grab',
          userSelect: 'none',
          touchAction: 'none',
        } as any)
      : null),
  },
  drumWindowCompact: { width: 96, height: 82 },
  drumWindowDragging: Platform.OS === 'web' ? ({ cursor: 'grabbing' } as any) : {},
  drumNotch: {
    position: 'absolute',
    width: 6,
    height: 2,
    backgroundColor: '#ffffff',
    zIndex: 4,
  },
  drumNotchL: { left: 6 },
  drumNotchR: { right: 6 },
  drumNotchNeg: { backgroundColor: colors.destructive },
  drumSlot: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  drumNum: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '500',
    color: '#a3a3a3',
    fontVariant: ['tabular-nums'],
  },
  drumNumActive: { fontSize: 28, lineHeight: 32, fontWeight: '800', color: '#ffffff' },
  drumNumActiveCompact: { fontSize: 24, lineHeight: 28 },
  drumFade: { position: 'absolute', left: 0, right: 0, height: '24%', zIndex: 3 },
  drumFadeTop:
    Platform.OS === 'web'
      ? ({ top: 0, backgroundImage: 'linear-gradient(180deg, rgba(16,16,16,0.92) 0%, transparent 100%)' } as any)
      : { top: 0 },
  drumFadeBottom:
    Platform.OS === 'web'
      ? ({ bottom: 0, backgroundImage: 'linear-gradient(0deg, rgba(16,16,16,0.92) 0%, transparent 100%)' } as any)
      : { bottom: 0 },
  drumNativeSlot: { alignItems: 'center', justifyContent: 'center' },

  midPane: {
    flex: 1,
    minWidth: 0,
    height: 76,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    paddingHorizontal: 22,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.border,
    borderRightColor: colors.border,
  },
  midPaneNarrow: { paddingHorizontal: 10, gap: 10 },
  readoutRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  polarityDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.strong },
  polarityDotNeg: { backgroundColor: colors.destructive },
  polarityDotZero: { backgroundColor: colors.mutedForeground },
  readoutNum: {
    minWidth: 56,
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '800',
    color: colors.strong,
    fontVariant: ['tabular-nums'],
  },
  readoutNumCompact: { minWidth: 46, fontSize: 30, lineHeight: 34 },
  meterWrap: { flex: 1, maxWidth: 220, gap: 6 },
  meterTrack: {
    position: 'relative',
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  meterFill: { position: 'absolute', top: 0, bottom: 0, backgroundColor: colors.strong },
  meterFillNeg: { backgroundColor: colors.destructive },
  meterCenterTick: {
    position: 'absolute',
    left: '50%' as any,
    top: 0,
    bottom: 0,
    width: 2,
    marginLeft: -1,
    backgroundColor: colors.strong,
  },
  meterLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  meterLabel: { fontSize: 11, lineHeight: 14, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },

  leverZone: { width: 42, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  leverSlot: {
    position: 'relative',
    width: 20,
    height: 92,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    backgroundColor: colors.elevated,
    ...(Platform.OS === 'web'
      ? ({
          backgroundImage: 'var(--uc-lever-slot)',
          boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.22)',
          cursor: 'grab',
          userSelect: 'none',
          touchAction: 'none',
        } as any)
      : null),
  },
  leverSlotCompact: { width: 18, height: 80 },
  leverCarriage: {
    position: 'absolute',
    top: 6,
    alignItems: 'center',
  },
  leverCap: {
    width: 36,
    height: 26,
    borderRadius: 7,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.strong,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web'
      ? ({
          backgroundImage: 'var(--uc-lever-cap)',
          boxShadow: '0 3px 6px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.22)',
        } as any)
      : null),
  },
  leverCapCompact: { width: 32, height: 22, borderRadius: 6 },
  leverCapNeg: { borderColor: colors.destructive },
  leverGrip: {
    width: 16,
    height: 2,
    borderRadius: 1,
    backgroundColor:
      Platform.OS === 'web' ? ('var(--uc-lever-cap-grip)' as any) : colors.primaryForeground,
  },
  leverStem: {
    width: 6,
    height: 18,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: colors.mutedForeground,
  },
  leverStemCompact: { width: 5, height: 14 },

  commentsSection: { paddingTop: 20, gap: 14 },
  commentHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  commentTitleRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  sectionTitle: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.strong },
  sectionCount: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedForeground,
    fontVariant: ['tabular-nums'],
  },
  sortSwitch: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    gap: 2,
  },
  sortPill: {
    paddingHorizontal: 11,
    height: 26,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  sortPillOn: { backgroundColor: colors.card },
  sortPillText: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: colors.mutedForeground },
  sortPillTextOn: { color: colors.strong },

  replyingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: colors.elevated,
  },
  replyingText: { flex: 1, fontSize: 12, lineHeight: 16, color: colors.mutedForeground },

  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: {
    flex: 1,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.foreground,
    fontSize: 14,
    outlineStyle: 'none' as any,
  },
  sendBtn: {
    height: 40,
    paddingHorizontal: 20,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  sendBtnText: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.primaryForeground },
  errText: { fontSize: 12, lineHeight: 16, color: colors.destructive },

  commentList: { gap: 14, paddingTop: 4 },
  threadBlock: {
    gap: 10,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  threadBlockLast: { borderBottomWidth: 0 },
  commentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  commentChild: { marginLeft: 46 },
  commentMain: { flex: 1, minWidth: 0, gap: 4 },
  commentTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  userInline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  commentAuthor: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.strong },
  commentTime: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground },
  commentBody: { fontSize: 14, lineHeight: 21, color: colors.foreground },
  commentActions: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 2 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  actionText: { fontSize: 12, lineHeight: 16, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
});
