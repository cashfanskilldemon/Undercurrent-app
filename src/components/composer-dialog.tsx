import {
  Check,
  ChevronRight,
  Clock,
  FilePlus2,
  Image as ImageIcon,
  List,
  Lock,
  MapPin,
  MoreHorizontal,
  Music2,
  SlidersHorizontal,
  Smile,
  Sparkles,
  X,
} from 'lucide-react-native';
import { createElement, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image as RNImage,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Avatar } from '@/components/avatar';
import { UploadTrackModal } from '@/components/upload-track-modal';
import {
  ImagePicker,
  MusicPicker,
  PlacePicker,
  PollEditor,
  QuotePicker,
  StickerPicker,
} from '@/components/composer-tools';
import type { PublishExtras } from '@/components/composer-tools';
import { colors, radius, space } from '@/constants/theme';
import { api, API_BASE } from '@/lib/api';
import { useComposer } from '@/lib/composer';
import { bumpRefresh } from '@/lib/refresh';
import { useSession } from '@/lib/session';
import { readServerSettingsCache } from '@/lib/settings';
import type { PostItem, Sticker, TrackBrief, UserProfile } from '@/lib/types';
import { useResource } from '@/lib/use-paged';
import type { CreatePostPayload, CreateTrackPayload, Meta } from '@/lib/types';

type VisibilityOption = 'public' | 'followers' | 'mutual' | 'private';
type ReplyOption = 'anyone' | 'followers' | 'mutual' | 'closed';

const MAX_BODY = 280;
const COVERS = [null, 'cover-1.png', 'cover-2.png', 'cover-3.png', 'cover-4.png', 'cover-5.png', 'cover-6.png'];
const VIS_OPTIONS: { key: VisibilityOption; label: string }[] = [
  { key: 'public', label: '公开' },
  { key: 'followers', label: '粉丝' },
  { key: 'mutual', label: '互关' },
  { key: 'private', label: '私密' },
];
const REPLY_OPTIONS: { key: ReplyOption; label: string }[] = [
  { key: 'anyone', label: '所有人' },
  { key: 'followers', label: '你的粉丝' },
  { key: 'mutual', label: '互关好友' },
  { key: 'closed', label: '关闭评论' },
];

function allowedReplyOptions(vis: VisibilityOption) {
  if (vis === 'private') return [];
  if (vis === 'mutual') return REPLY_OPTIONS.filter((o) => o.key === 'mutual' || o.key === 'closed');
  if (vis === 'followers') return REPLY_OPTIONS.filter((o) => o.key !== 'anyone');
  return REPLY_OPTIONS;
}

function scopeSummary(vis: VisibilityOption, opt: ReplyOption) {
  if (vis === 'private') return '仅自己可见';
  const visLabel = vis === 'public' ? '公开' : vis === 'followers' ? '粉丝' : '互关';
  const replyLabel = opt === 'anyone' ? '所有人' : opt === 'followers' ? '粉丝' : opt === 'mutual' ? '互关' : '关评';
  if (vis !== 'public' && opt === vis) return `${visLabel}可见`;
  return `${visLabel} · ${replyLabel}`;
}

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function quickScheduleOptions() {
  const now = new Date();
  const fmt = (d: Date, h: number) =>
    `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(h)}:00`;
  const todayEvening = new Date(now);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const inTwoDays = new Date(now);
  inTwoDays.setDate(now.getDate() + 2);
  return [
    { label: '今天 20:00', value: fmt(todayEvening, 20) },
    { label: '明天 10:00', value: fmt(tomorrow, 10) },
    { label: '明天 20:00', value: fmt(tomorrow, 20) },
    { label: '后天 10:00', value: fmt(inTwoDays, 10) },
  ];
}

/** 全局发帖 / 上传作品弹窗，由 useComposer().openComposer 唤起 */
export function ComposerDialog() {
  const { open, mode, preset, seq, closeComposer, openComposer } = useComposer();
  const { userId } = useSession();
  const meta = useResource<Meta>(open ? '/api/meta' : null);
  const me = useResource<UserProfile>(open && userId != null ? `/api/users/${userId}` : null);

  const entryType = preset.entryType ?? 'home';
  const isDiscussion = entryType === 'discussion';
  const [body, setBody] = useState('');
  const [channel, setChannel] = useState('闲聊');
  const [tags, setTags] = useState<string[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [poll, setPoll] = useState<{ durationH: number; options: string[] } | null>(null);
  const [quoted, setQuoted] = useState<PostItem | null>(null);
  const [music, setMusic] = useState<TrackBrief | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const [tool, setTool] = useState<'image' | 'sticker' | 'poll' | 'quote' | 'music' | 'place' | null>(null);

  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('Boom Bap');
  const [bpm, setBpm] = useState('90');
  const [musicalKey, setMusicalKey] = useState('F 小调');
  const [blurb, setBlurb] = useState('');
  const [cover, setCover] = useState<string | null>('cover-1.png');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showOptions, setShowOptions] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);
  const [showChannelRow, setShowChannelRow] = useState(false);
  const [visibility, setVisibility] = useState<VisibilityOption>('public');
  const [replyOption, setReplyOption] = useState<ReplyOption>('anyone');
  const [optionsMounted, setOptionsMounted] = useState(false);
  const [replySectionH, setReplySectionH] = useState<number | undefined>(undefined);
  const optionsMountedRef = useRef(false);
  optionsMountedRef.current = optionsMounted;
  const optionsAnim = useRef(new Animated.Value(0)).current;
  const reduceMotion =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [aiLabel, setAiLabel] = useState(false);
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);
  const [inputH, setInputH] = useState(34);

  const optionsPopoverRef = useRef<any>(null);
  const optionsBtnRef = useRef<any>(null);
  const replyInnerRef = useRef<any>(null);
  const morePopoverRef = useRef<any>(null);
  const moreBtnRef = useRef<any>(null);

  // 同步测量下方回复区真实高度，切换 公开/粉丝/互关/私密 时避免异步 onLayout 滞后
  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || !optionsMounted) return;
    const el = replyInnerRef.current as HTMLElement | null;
    if (!el || typeof el.scrollHeight !== 'number') return;
    const h = Math.ceil(el.scrollHeight);
    if (h > 0) setReplySectionH((prev) => (prev === h ? prev : h));
  }, [optionsMounted, visibility]);

  // 左下角浮层弹入/收起动画（从触发按钮锚点放大回弹；尊重系统减少动态效果）
  useEffect(() => {
    if (!open) {
      optionsAnim.stopAnimation();
      optionsAnim.setValue(0);
      setOptionsMounted(false);
      setReplySectionH(undefined);
      return;
    }
    optionsAnim.stopAnimation();
    if (showOptions) {
      setOptionsMounted(true);
      if (reduceMotion) {
        Animated.timing(optionsAnim, { toValue: 1, duration: 100, useNativeDriver: true }).start();
      } else {
        Animated.spring(optionsAnim, { toValue: 1, speed: 26, bounciness: 6, useNativeDriver: true }).start();
      }
    } else if (optionsMountedRef.current) {
      Animated.timing(optionsAnim, {
        toValue: 0,
        duration: reduceMotion ? 90 : 130,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setOptionsMounted(false);
          setReplySectionH(undefined);
        }
      });
    }
  }, [open, showOptions, optionsAnim, reduceMotion]);

  // 点击浮层以外的任何区域（含发帖弹窗内部输入框/空白区）立即收起浮层
  useEffect(() => {
    if (Platform.OS !== 'web' || !open || (!showOptions && !showMore)) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const inOpt =
        (optionsPopoverRef.current as HTMLElement | null)?.contains(target) ||
        (optionsBtnRef.current as HTMLElement | null)?.contains(target);
      const inMore =
        (morePopoverRef.current as HTMLElement | null)?.contains(target) ||
        (moreBtnRef.current as HTMLElement | null)?.contains(target);
      if (showOptions && !inOpt) setShowOptions(false);
      if (showMore && !inMore) setShowMore(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // 捕获阶段先吞掉 Esc，避免连带关掉外层 Modal
      e.preventDefault();
      e.stopPropagation();
      setShowOptions(false);
      setShowMore(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, showOptions, showMore]);

  // 每次打开重置表单，并应用预设频道/标签
  useEffect(() => {
    if (!open) return;
    setBody('');
    setChannel(preset.channel ?? (preset.entryType === 'discussion' ? '作品反馈' : '闲聊'));
    setTags(preset.tag ? [preset.tag] : []);
    setImages([]);
    setPoll(null);
    setQuoted(preset.quotedPost ?? null);
    setMusic(null);
    setPlace(null);
    setTool(null);
    setTitle('');
    setGenre('Boom Bap');
    setBpm('90');
    setMusicalKey('F 小调');
    setBlurb('');
    setCover('cover-1.png');
    setError('');
    setShowOptions(false);
    setShowMore(false);
    setShowSchedulePicker(false);
    setShowChannelRow(false);
    const priv = readServerSettingsCache().privacy;
    setVisibility(priv.defaultVisibility);
    setReplyOption(
      priv.defaultReplyScope === 'followers' || priv.defaultReplyScope === 'mutual'
        ? priv.defaultReplyScope
        : 'anyone',
    );
    setAiLabel(false);
    setScheduledAt(null);
    setInputH(34);
  }, [open, seq, preset.channel, preset.tag, preset.quotedPost, preset.entryType]);

  function toggleTag(tag: string) {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : prev.length >= 3 ? prev : [...prev, tag],
    );
  }

  async function submitPost() {
    const text = body.trim();
    if (!text || saving) return;
    setSaving(true);
    setError('');
    try {
      const payload: CreatePostPayload = {
        channel,
        entryType,
        body: text,
        tags,
        image: images[0] ?? undefined,
        images: images.length ? images : undefined,
        quotedPostId: quoted?.id,
        musicTrackId: music?.id,
        place: place ?? undefined,
        poll: poll ?? undefined,
        visibility,
        aiLabel: aiLabel || undefined,
        scheduledAt: scheduledAt ?? undefined,
        hideCounts: readServerSettingsCache().privacy.defaultHideCounts || undefined,
        commentsDisabled: visibility !== 'private' && replyOption === 'closed' ? true : undefined,
        replyScope: visibility === 'private' || replyOption === 'closed' ? 'anyone' : replyOption,
      };
      await api.post('/api/posts', payload);
      bumpRefresh();
      closeComposer();
    } catch (e) {
      setError(e instanceof Error ? e.message : '发布失败');
    } finally {
      setSaving(false);
    }
  }

  /** 图片发布栏点「分享」：带上多图、配文与发布设置直接提交 */
  async function submitWithImages(paths: string[], caption: string, extra?: PublishExtras) {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const payload: CreatePostPayload = {
        channel,
        entryType,
        body: caption,
        tags,
        image: paths[0] ?? undefined,
        images: paths.length ? paths : undefined,
        quotedPostId: quoted?.id,
        musicTrackId: music?.id,
        place: extra?.place ?? place ?? undefined,
        poll: poll ?? undefined,
        visibility,
        collaborators: extra?.collaborators?.length ? extra.collaborators : undefined,
        hiddenFrom: extra?.hiddenFrom?.length ? extra.hiddenFrom : undefined,
        aiLabel: extra?.aiLabel ?? (aiLabel || undefined),
        scheduledAt: extra?.scheduledAt ?? (scheduledAt ?? undefined),
        hideCounts: extra?.hideCounts ?? (readServerSettingsCache().privacy.defaultHideCounts || undefined),
        commentsDisabled: visibility !== 'private' && replyOption === 'closed' ? true : undefined,
        replyScope: visibility === 'private' || replyOption === 'closed' ? 'anyone' : replyOption,
      };
      await api.post('/api/posts', payload);
      bumpRefresh();
      closeComposer();
    } catch (e) {
      setError(e instanceof Error ? e.message : '发布失败');
      setTool(null);
    } finally {
      setSaving(false);
    }
  }

  async function submitTrack() {
    const name = title.trim();
    if (!name || saving) return;
    setSaving(true);
    setError('');
    try {
      const payload: CreateTrackPayload = {
        title: name,
        genre: genre === '全部' ? undefined : genre,
        bpm: Number(bpm) || 90,
        musicalKey: musicalKey.trim() || undefined,
        blurb: blurb.trim() || undefined,
        cover: cover ?? undefined,
        tags,
      };
      await api.post('/api/tracks', payload);
      bumpRefresh();
      closeComposer();
    } catch (e) {
      setError(e instanceof Error ? e.message : '上传失败');
    } finally {
      setSaving(false);
    }
  }

  const channels = (meta.data?.channels ?? []).map((c) => c.name).filter((n) => n !== '全部');
  const genres = meta.data?.genres ?? [];

  if (open && mode === 'upload') {
    return (
      <UploadTrackModal
        visible
        genres={genres}
        onClose={closeComposer}
        onCreated={() => {
          bumpRefresh();
          closeComposer();
        }}
      />
    );
  }

  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (showOptions || showMore) {
          setShowOptions(false);
          setShowMore(false);
        } else {
          closeComposer();
        }
      }}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (showOptions || showMore) {
              setShowOptions(false);
              setShowMore(false);
            } else {
              closeComposer();
            }
          }}
        />
        <View testID="composer-sheet" style={styles.sheet}>
          {/* Threads 风格顶栏：取消 / 新建 / 右侧图标 */}
          <View style={styles.header}>
            <Pressable onPress={closeComposer} hitSlop={8}>
              <Text style={styles.cancel}>取消</Text>
            </Pressable>
            <Text style={styles.title}>{mode === 'post' ? (isDiscussion ? '发起讨论' : '新建') : '上传作品'}</Text>
            <View style={styles.headerIcons}>
              <Pressable
                onPress={() => openComposer(mode === 'post' ? 'upload' : 'post', preset)}
                hitSlop={8}
                accessibilityLabel={mode === 'post' ? '上传作品' : '新建'}>
                <FilePlus2 size={19} color={colors.foreground} strokeWidth={1.9} />
              </Pressable>
              {mode === 'post' ? (
                <Pressable
                  ref={moreBtnRef}
                  testID="composer-more-btn"
                  onPress={() => {
                    setShowOptions(false);
                    setShowMore((v) => !v);
                  }}
                  hitSlop={8}
                  style={[styles.moreCircle, showMore && styles.moreCircleActive]}
                  accessibilityLabel="更多选项">
                  <MoreHorizontal size={18} color={colors.foreground} strokeWidth={1.9} />
                </Pressable>
              ) : null}
            </View>
          </View>

          {/* 右上角 ••• 浮层（参照 Threads：添加 AI 标签 / 预设发布时间） */}
          {mode === 'post' && showMore ? (
            <View ref={morePopoverRef} testID="composer-more-popover" style={styles.morePopover}>
              <Pressable
                onPress={() => {
                  setAiLabel((v) => !v);
                  setShowMore(false);
                }}
                style={({ pressed }) => [styles.popRow, pressed && styles.popRowPressed]}>
                <Sparkles size={16} color={aiLabel ? colors.strong : colors.mutedForeground} strokeWidth={1.8} />
                <Text style={styles.popRowText}>添加 AI 标签</Text>
                {aiLabel ? <Check size={16} color={colors.strong} strokeWidth={2.4} /> : null}
              </Pressable>
              <View style={styles.popDivider} />
              <Pressable
                onPress={() => {
                  setShowMore(false);
                  setShowSchedulePicker((v) => !v);
                }}
                style={({ pressed }) => [styles.popRow, pressed && styles.popRowPressed]}>
                <Text style={styles.popRowText}>预设发布时间...</Text>
                <Clock size={16} color={scheduledAt ? colors.strong : colors.mutedForeground} strokeWidth={1.8} />
              </Pressable>
            </View>
          ) : null}

          {mode === 'post' ? (
            <>
              <ScrollView
                style={styles.body}
                contentContainerStyle={styles.bodyContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}>
                {/* 发帖主体：左侧头像 + 竖线，右侧 昵称 > 频道 + 输入框 + 确认的一排工具栏 */}
                <View style={styles.threadRow}>
                  <View style={styles.spineCol}>
                    {me.data ? (
                      <Avatar name={me.data.name ?? ''} hue={me.data.hue ?? 0} avatar={me.data.avatar} size={36} />
                    ) : (
                      <View style={styles.authorPlaceholder} />
                    )}
                    <View style={styles.spineLine} />
                  </View>

                  <View style={styles.mainCol}>
                    <View style={styles.authorInline}>
                      <Text style={styles.authorName}>{me.data?.name ?? me.data?.handle ?? '我'}</Text>
                      {isDiscussion ? (
                        <>
                          <ChevronRight size={14} color={colors.mutedForeground} strokeWidth={2} />
                          <Pressable onPress={() => setShowChannelRow((v) => !v)} hitSlop={6}>
                            <Text style={styles.authorChannel}>{channel}</Text>
                          </Pressable>
                        </>
                      ) : null}
                    </View>

                    {isDiscussion && showChannelRow ? (
                      <ScrollView horizontal style={styles.inlineChips} showsHorizontalScrollIndicator={false}>
                        {(channels.length ? channels : ['闲聊', '作品反馈', '混音母带']).map((c) => (
                          <Pressable
                            key={c}
                            onPress={() => {
                              setChannel(c);
                              setShowChannelRow(false);
                            }}
                            style={[styles.chip, channel === c && styles.chipActive]}>
                            <Text style={[styles.chipText, channel === c && styles.chipTextActive]}>{c}</Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    ) : null}

                    <TextInput
                      testID="composer-input"
                      style={[styles.textarea, { height: Math.max(34, Math.min(200, inputH)) }]}
                      value={body}
                      onChangeText={(t) => setBody(t.slice(0, MAX_BODY))}
                      onContentSizeChange={(e) => setInputH(e.nativeEvent.contentSize.height)}
                      placeholder={isDiscussion ? '抛出你的话题、问题或求反馈内容…' : '有什么新鲜事吗？'}
                      placeholderTextColor={colors.mutedForeground}
                      multiline
                      maxLength={MAX_BODY}
                      autoFocus={Platform.OS === 'web'}
                    />

                    {/* 工具栏图标（已确认的一排功能保持不变）：图片 / 表情 / 投票 / 引用 / 音乐 / 位置 */}
                    <View style={styles.toolbar}>
                      {/* 1 图片上传 */}
                      <Pressable
                        onPress={() => setTool('image')}
                        hitSlop={8} accessibilityLabel="图片"><ImageIcon size={20} color={colors.mutedForeground} strokeWidth={1.8} /></Pressable>
                      {/* 2 表情包（公共库，可上传共享） */}
                      <Pressable onPress={() => setTool('sticker')} hitSlop={8} accessibilityLabel="表情"><Smile size={20} color={colors.mutedForeground} strokeWidth={1.8} /></Pressable>
                      {/* 3 投票 */}
                      <Pressable onPress={() => setTool('poll')} hitSlop={8} accessibilityLabel="投票"><List size={20} color={colors.mutedForeground} strokeWidth={1.8} /></Pressable>
                      {/* 4 引用帖子 */}
                      <Pressable onPress={() => setTool('quote')} hitSlop={8} accessibilityLabel="引用"><Text style={styles.toolHash}>❝</Text></Pressable>
                      {/* 5 音乐 */}
                      <Pressable onPress={() => setTool('music')} hitSlop={8} accessibilityLabel="音乐"><Music2 size={20} color={colors.mutedForeground} strokeWidth={1.8} /></Pressable>
                      {/* 6 地点 */}
                      <Pressable onPress={() => setTool('place')} hitSlop={8} accessibilityLabel="位置"><MapPin size={20} color={colors.mutedForeground} strokeWidth={1.8} /></Pressable>
                    </View>

                    {/* 已选附件/标签/预设时间摘要 */}
                    {(images.length || quoted || music || place || poll || tags.length || aiLabel || scheduledAt) ? (
                      <View style={styles.attachSummary}>
                        {tags.map((t) => (
                          <Text key={t} style={styles.attachTag}>#{t} <Text style={styles.attachX} onPress={() => toggleTag(t)}>✕</Text></Text>
                        ))}
                        {aiLabel ? <Text style={styles.attachTag}>AI 标签 <Text style={styles.attachX} onPress={() => setAiLabel(false)}>✕</Text></Text> : null}
                        {scheduledAt ? <Text style={styles.attachTag}>定时 {scheduledAt.replace('T', ' ')} <Text style={styles.attachX} onPress={() => setScheduledAt(null)}>✕</Text></Text> : null}
                        {quoted ? <Text style={styles.attachTag}>引用 @{quoted.author.handle} <Text style={styles.attachX} onPress={() => setQuoted(null)}>✕</Text></Text> : null}
                        {music ? <Text style={styles.attachTag}>♪ {music.title} <Text style={styles.attachX} onPress={() => setMusic(null)}>✕</Text></Text> : null}
                        {place ? <Text style={styles.attachTag}>📍 {place} <Text style={styles.attachX} onPress={() => setPlace(null)}>✕</Text></Text> : null}
                        {poll ? <Text style={styles.attachTag}>投票 {poll.options.length} 项 <Text style={styles.attachX} onPress={() => setPoll(null)}>✕</Text></Text> : null}
                      </View>
                    ) : null}

                    {/* 预设发布时间快速条（从右上角 ••• 菜单打开，支持快捷时间与自定义时间） */}
                    {showSchedulePicker ? (
                      <View style={styles.scheduleBar}>
                        {quickScheduleOptions().map((opt) => (
                          <Pressable
                            key={opt.value}
                            onPress={() => {
                              setScheduledAt(opt.value);
                              setShowSchedulePicker(false);
                            }}
                            style={[styles.chip, scheduledAt === opt.value && styles.chipActive]}>
                            <Text style={[styles.chipText, scheduledAt === opt.value && styles.chipTextActive]}>
                              {opt.label}
                            </Text>
                          </Pressable>
                        ))}
                        {Platform.OS === 'web'
                          ? createElement('input', {
                              type: 'datetime-local',
                              value: scheduledAt ?? '',
                              onChange: (e: any) => setScheduledAt(e.target?.value || null),
                              style: {
                                height: 30,
                                borderRadius: 999,
                                border: '1px solid var(--uc-border-strong)',
                                backgroundColor: 'var(--uc-input)',
                                color: 'var(--uc-fg)',
                                paddingInline: 10,
                                fontSize: 12.5,
                                colorScheme: 'dark',
                              },
                            })
                          : null}
                        {scheduledAt ? (
                          <Pressable
                            onPress={() => {
                              setScheduledAt(null);
                              setShowSchedulePicker(false);
                            }}
                            style={styles.chip}>
                            <Text style={styles.chipText}>清除</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ) : null}

                    {/* 已选图片：缩略图预览，点 ✕ 移除 */}
                    {images.length ? (
                      <View style={styles.attachSummary}>
                        {images.map((img) => (
                          <View key={img} style={styles.attachImageWrap}>
                            {img.startsWith('/post-videos/') ? (
                              createElement('video', {
                                src: img.startsWith('http') ? img : `${API_BASE}${img}`,
                                muted: true,
                                playsInline: true,
                                preload: 'metadata',
                                style: { width: '100%', height: '100%', objectFit: 'cover', borderRadius: 6, backgroundColor: '#000' },
                              })
                            ) : (
                              <RNImage source={{ uri: img.startsWith('http') ? img : `${API_BASE}${img}` }} style={styles.attachImage} resizeMode="cover" />
                            )}
                            <Pressable onPress={() => setImages((prev) => prev.filter((p) => p !== img))} style={styles.attachImageX} hitSlop={6} accessibilityLabel="移除图片">
                              <X size={13} color="#ffffff" strokeWidth={2.6} />
                            </Pressable>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                </View>
                {error ? <Text style={styles.error}>{error}</Text> : null}
              </ScrollView>

              {/* 左下角 可见范围 + 回复权限 浮层（弹层缩放淡入 + 高度过渡） */}
              {optionsMounted ? (
                <Animated.View
                  pointerEvents={showOptions ? 'auto' : 'none'}
                  style={[
                    styles.optionsPopoverWrap,
                    {
                      opacity: optionsAnim,
                      transform: reduceMotion
                        ? undefined
                        : [
                            { translateY: optionsAnim.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) },
                            { scale: optionsAnim.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
                          ],
                    },
                  ]}>
                  <View ref={optionsPopoverRef} testID="composer-options-popover" style={styles.optionsPopover}>
                    <Text style={styles.popSectionTitle}>谁能看</Text>
                    <View style={styles.visRow}>
                      {VIS_OPTIONS.map((v) => {
                        const active = visibility === v.key;
                        return (
                          <Pressable
                            key={v.key}
                            testID={`composer-vis-option-${v.key}`}
                            onPress={() => {
                              const nextAllowed = allowedReplyOptions(v.key);
                              setVisibility(v.key);
                              if (nextAllowed.length && !nextAllowed.some((o) => o.key === replyOption)) {
                                setReplyOption(nextAllowed[0].key);
                              }
                            }}
                            style={({ pressed }) => [
                              styles.visPill,
                              active && styles.visPillActive,
                              pressed && styles.pillPressed,
                            ]}>
                            <Text style={[styles.visPillText, active && styles.visPillTextActive]}>{v.label}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <View style={styles.popDivider} />
                    <View
                      style={[
                        styles.replyAnimWrap,
                        !reduceMotion && Platform.OS === 'web' && styles.replyAnimTransition,
                        replySectionH != null ? { height: replySectionH } : null,
                      ]}>
                      <View ref={replyInnerRef}>
                        {visibility === 'private' ? (
                          <Text style={styles.popHint}>仅自己可见，他人无法查看或回复</Text>
                        ) : (
                          <>
                            <Text style={styles.popSectionTitle}>谁能回复和引用</Text>
                            {allowedReplyOptions(visibility).map((s) => {
                              const active = replyOption === s.key;
                              return (
                                <Pressable
                                  key={s.key}
                                  testID={`composer-reply-option-${s.key}`}
                                  onPress={() => {
                                    setReplyOption(s.key);
                                    setShowOptions(false);
                                  }}
                                  style={({ pressed }) => [styles.popRow, pressed && styles.popRowPressed]}>
                                  <Text style={styles.popRowText}>{s.label}</Text>
                                  {active ? <Check size={16} color={colors.strong} strokeWidth={2.4} /> : null}
                                </Pressable>
                              );
                            })}
                          </>
                        )}
                      </View>
                    </View>
                  </View>
                </Animated.View>
              ) : null}

              {/* 底栏：左侧动态摘要（可见范围 + 回复权限），右侧字数与「发布」按钮 */}
              <View style={styles.footer}>
                <Pressable
                  ref={optionsBtnRef}
                  testID="composer-options-btn"
                  onPress={() => {
                    setShowMore(false);
                    setShowOptions((v) => !v);
                  }}
                  hitSlop={6}
                  style={({ pressed }) => [styles.optionsTrigger, pressed && styles.triggerPressed]}>
                  {visibility === 'private' ? (
                    <Lock size={14} color={showOptions ? colors.strong : colors.mutedForeground} strokeWidth={1.9} />
                  ) : (
                    <SlidersHorizontal size={15} color={showOptions ? colors.strong : colors.mutedForeground} strokeWidth={1.9} />
                  )}
                  <Text style={[styles.optionsTriggerText, showOptions && styles.optionsTriggerTextActive]}>
                    {scopeSummary(visibility, replyOption)}
                  </Text>
                </Pressable>

                <View style={styles.footerRight}>
                  {body.length > 0 ? (
                    <Text style={styles.footerHint}>{body.length}/{MAX_BODY}</Text>
                  ) : null}
                  <Pressable
                    testID="composer-submit"
                    onPress={submitPost}
                    disabled={saving || !body.trim()}
                    style={[styles.submit, (saving || !body.trim()) && styles.submitDisabled]}>
                    {saving ? (
                      <ActivityIndicator color={colors.primaryForeground} />
                    ) : (
                      <Text style={[styles.submitText, (saving || !body.trim()) && styles.submitTextDisabled]}>
                        发布
                      </Text>
                    )}
                  </Pressable>
                </View>
              </View>
            </>
          ) : (
            <>
              <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
                <Text style={styles.section}>作品名</Text>
                <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="给作品起个名字" placeholderTextColor={colors.mutedForeground} />

                <Text style={styles.section}>流派</Text>
                <ScrollView horizontal style={styles.chips} showsHorizontalScrollIndicator={false}>
                  {(genres.length ? genres : ['Boom Bap', 'Trap', 'Phonk']).map((g) => (
                    <Pressable key={g} onPress={() => setGenre(g)} style={[styles.chip, genre === g && styles.chipActive]}>
                      <Text style={[styles.chipText, genre === g && styles.chipTextActive]}>{g}</Text>
                    </Pressable>
                  ))}
                </ScrollView>

                <View style={styles.row}>
                  <View style={styles.col}>
                    <Text style={styles.section}>BPM</Text>
                    <TextInput style={styles.input} value={bpm} onChangeText={setBpm} keyboardType="number-pad" placeholder="90" placeholderTextColor={colors.mutedForeground} />
                  </View>
                  <View style={styles.col}>
                    <Text style={styles.section}>调性</Text>
                    <TextInput style={styles.input} value={musicalKey} onChangeText={setMusicalKey} placeholder="F 小调" placeholderTextColor={colors.mutedForeground} />
                  </View>
                </View>

                <Text style={styles.section}>一句话简介</Text>
                <TextInput style={[styles.input, styles.blurb]} value={blurb} onChangeText={setBlurb} placeholder="说说这段作品的来历" placeholderTextColor={colors.mutedForeground} multiline />

                <Text style={styles.section}>封面</Text>
                <ScrollView horizontal style={styles.covers} showsHorizontalScrollIndicator={false}>
                  {COVERS.map((c, i) => (
                    <Pressable key={i} onPress={() => setCover(c)} style={[styles.coverItem, cover === c && styles.coverActive]}>
                      <Text style={c ? styles.coverEmoji : styles.coverNone}>{c ? '▦' : '无'}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                {error ? <Text style={styles.error}>{error}</Text> : null}
              </ScrollView>

              <Pressable
                onPress={submitTrack}
                disabled={saving || !title.trim()}
                style={[styles.submit, styles.submitStandalone, (saving || !title.trim()) && styles.submitDisabled]}>
                {saving ? (
                  <ActivityIndicator color={colors.primaryForeground} />
                ) : (
                  <Text style={styles.submitText}>提交</Text>
                )}
              </Pressable>
            </>
          )}
        </View>
      </View>

      {/* 工具栏二级弹层 */}
      {tool === 'image' ? (
        <ImagePicker
          onClose={() => setTool(null)}
          profile={me.data}
          onPick={(paths, caption, extra) => {
            setImages(paths);
            setBody(caption);
            void submitWithImages(paths, caption, extra);
          }}
        />
      ) : null}
      {tool === 'sticker' ? (
        <StickerPicker
          onClose={() => setTool(null)}
          onPick={(path) => {
            setBody((prev) => `${prev}${prev ? ' ' : ''}[表情](${path})`);
            setTool(null);
          }}
        />
      ) : null}
      {tool === 'poll' ? (
        <PollEditor value={poll} onChange={(v) => { setPoll(v); setTool(null); }} onClose={() => setTool(null)} />
      ) : null}
      {tool === 'quote' ? (
        <QuotePicker
          onClose={() => setTool(null)}
          onPick={(p) => { setQuoted(p); setTool(null); }}
        />
      ) : null}
      {tool === 'music' ? (
        <MusicPicker
          onClose={() => setTool(null)}
          onPick={(t) => { setMusic(t); setTool(null); }}
        />
      ) : null}
      {tool === 'place' ? (
        <PlacePicker value={place} onChange={setPlace} onClose={() => setTool(null)} />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 620,
    maxHeight: '88%',
    backgroundColor: colors.menuBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.menuBorder,
    position: 'relative',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    height: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.menuDivider,
  },
  cancel: { fontSize: 15, color: colors.foreground },
  title: { fontSize: 16, fontWeight: '700', color: colors.strong },
  headerIcons: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  moreCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreCircleActive: {
    backgroundColor: colors.menuPressed,
  },
  body: { paddingHorizontal: 22, maxHeight: 420 },
  bodyContent: { paddingTop: 16, paddingBottom: 8 },
  threadRow: { flexDirection: 'row', gap: 12, alignItems: 'stretch' },
  spineCol: { width: 36, alignItems: 'center' },
  authorPlaceholder: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accent },
  spineLine: {
    width: 2,
    flex: 1,
    minHeight: 24,
    marginTop: 8,
    marginBottom: 4,
    borderRadius: 1,
    backgroundColor: colors.borderStrong,
  },
  mainCol: { flex: 1, minWidth: 0 },
  authorInline: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 2 },
  authorName: { fontSize: 15, fontWeight: '600', color: colors.strong },
  authorChannel: { fontSize: 14, color: colors.mutedForeground },
  inlineChips: { marginTop: 8, marginBottom: 4 },
  textarea: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.foreground,
    textAlignVertical: 'top',
    padding: 0,
    marginTop: 2,
  },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingTop: 12, paddingBottom: 4 },
  toolHash: { fontSize: 21, fontWeight: '600', color: colors.mutedForeground, lineHeight: 22 },
  attachSummary: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 10 },
  attachTag: { fontSize: 12, color: colors.mutedForeground, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors.elevated, overflow: 'hidden' },
  attachX: { color: colors.foreground, fontWeight: '700' },
  scheduleBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 10 },
  /* 已选图片缩略图：圆角小图 + 右上角移除 */
  attachImageWrap: { marginTop: 8, alignSelf: 'flex-start', width: 124, height: 124, borderRadius: 12, overflow: 'hidden', position: 'relative', backgroundColor: colors.accent },
  attachImage: { width: '100%', height: '100%' },
  attachImageX: { position: 'absolute', top: 6, right: 6, width: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
  chipsRow: { marginTop: 10 },
  section: { fontSize: 13, fontWeight: '600', color: colors.mutedForeground, marginTop: 14, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, height: 30, borderRadius: radius.full, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  chipActive: { backgroundColor: colors.elevated, borderColor: colors.foreground },
  chipText: { fontSize: 13, color: colors.mutedForeground },
  chipTextActive: { color: colors.strong, fontWeight: '600' },
  covers: { flexDirection: 'row', gap: 8 },
  coverItem: { width: 56, height: 56, borderRadius: radius.md, borderWidth: 2, borderColor: 'transparent', backgroundColor: colors.input, alignItems: 'center', justifyContent: 'center' },
  coverActive: { borderColor: colors.foreground },
  coverNone: { fontSize: 12, color: colors.mutedForeground },
  coverEmoji: { fontSize: 26, color: colors.mutedForeground },
  input: { height: 42, backgroundColor: colors.input, borderRadius: radius.md, paddingHorizontal: 12, fontSize: 14, color: colors.foreground },
  blurb: { height: 70, textAlignVertical: 'top', paddingTop: 10 },
  row: { flexDirection: 'row', gap: 12 },
  col: { flex: 1 },
  error: { color: colors.destructive, fontSize: 13, marginTop: 12 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 16,
  },
  footerRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footerHint: { fontSize: 12.5, color: colors.mutedForeground },
  optionsTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 6,
    ...(Platform.OS === 'web'
      ? ({ userSelect: 'none', cursor: 'pointer', transition: 'transform 120ms ease-out, opacity 120ms ease-out' } as any)
      : null),
  },
  triggerPressed: { opacity: 0.75, transform: [{ scale: 0.97 }] },
  optionsTriggerText: { fontSize: 14, fontWeight: '500', color: colors.mutedForeground },
  optionsTriggerTextActive: { color: colors.strong },
  submit: {
    height: 36,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitStandalone: { margin: 20, marginTop: 16, height: 46, alignSelf: 'stretch' },
  submitDisabled: { backgroundColor: colors.menuPressed },
  submitText: { fontSize: 14, fontWeight: '700', color: colors.primaryForeground },
  submitTextDisabled: { color: colors.mutedForeground },

  /* 浮层菜单（回复权限 / 右上角 •••） */
  optionsPopoverWrap: {
    position: 'absolute',
    left: 16,
    bottom: 58,
    zIndex: 80,
    ...(Platform.OS === 'web' ? ({ transformOrigin: 'bottom left' } as any) : null),
  },
  optionsPopover: {
    width: 272,
    backgroundColor: colors.menuBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.menuBorder,
    paddingVertical: 8,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 10px 30px rgba(0,0,0,0.22)' } as any) : null),
  },
  replyAnimWrap: { overflow: 'hidden' },
  replyAnimTransition: {
    ...(Platform.OS === 'web'
      ? ({
          contain: 'layout paint',
          willChange: 'height',
          transition: 'height 240ms cubic-bezier(0.2, 0.9, 0.25, 1)',
        } as any)
      : null),
  },
  morePopover: {
    position: 'absolute',
    right: 16,
    top: 48,
    width: 220,
    backgroundColor: colors.menuBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.menuBorder,
    paddingVertical: 6,
    zIndex: 80,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 10px 30px rgba(0,0,0,0.22)' } as any) : null),
  },
  popSectionTitle: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.mutedForeground,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 4,
  },
  popRow: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 16,
    ...(Platform.OS === 'web' ? ({ userSelect: 'none', cursor: 'pointer' } as any) : null),
  },
  popRowPressed: { backgroundColor: colors.menuPressed },
  popRowText: { flex: 1, fontSize: 14.5, fontWeight: '600', color: colors.foreground },
  popDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.menuDivider, marginVertical: 4 },
  visRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 14, paddingTop: 4, paddingBottom: 8 },
  visPill: {
    flex: 1,
    height: 30,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web'
      ? ({ userSelect: 'none', cursor: 'pointer', transition: 'background-color 140ms ease, border-color 140ms ease, transform 120ms ease-out' } as any)
      : null),
  },
  pillPressed: { transform: [{ scale: 0.96 }] },
  visPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  visPillText: { fontSize: 12.5, fontWeight: '600', color: colors.mutedForeground },
  visPillTextActive: { color: colors.primaryForeground },
  popHint: { fontSize: 12.5, color: colors.mutedForeground, paddingHorizontal: 16, paddingVertical: 10 },
  popTagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 14, paddingTop: 4, paddingBottom: 6 },
});
