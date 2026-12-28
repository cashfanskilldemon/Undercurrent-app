import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronRight, ChevronUp, Crop, Image as ImageIcon, MapPin, Music2, Play, Plus, Search, Smile, Upload, UserPlus, X, ZoomIn } from 'lucide-react-native';
import { createElement, memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image as RNImage, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { RegionPicker } from '@/components/region-picker';
import { API_BASE, api } from '@/lib/api';
import { pickAndUpload, pickMediaFiles, cropImageDataUrl, readImageMeta, downscaleDataUrl, uploadDataUrl, uploadMediaFile } from '@/lib/image-upload';
import type { Paged, PostItem, Sticker, TrackBrief, UserProfile } from '@/lib/types';
import { colors, radius } from '@/constants/theme';

type SheetProps = { onClose: () => void };

/** 一次发帖最多上传的媒体数（图+视频混合共享） */
const MAX_IMAGES = 9;

type Photo = { key: string; kind: 'image' | 'video'; dataUrl: string; file?: File; fileName: string; path?: string };

/** 发布栏的附带设置（随发帖一起提交） */
export type PublishExtras = {
  place?: string;
  collaborators?: number[];
  aiLabel?: boolean;
  scheduledAt?: string;
  hideCounts?: boolean;
  /** 不可见名单（这些用户看不到这篇帖子） */
  hiddenFrom?: number[];
};

/** 路径是否视频（上传后按前缀判断，发布流与帖子卡共用） */
const isVideoPath = (p: string) => p.startsWith('/post-videos/');

/** Web 原生 <video>：RN 没有视频组件，Web 端直接 createElement；原生端勿用 */
const WebVideo = (props: any) => createElement('video', props);

/** 裁剪比例选项：null 表示原版不裁 */
const RATIOS: { label: string; value: number | null }[] = [
  { label: '原版', value: null },
  { label: '1:1', value: 1 },
  { label: '4:5', value: 4 / 5 },
  { label: '16:9', value: 16 / 9 },
];

/** 通用弹壳：默认底部抽屉；center=true 时居中大面板（图片上传用）。
 *  boxStyle：面板容器的动画样式（发布页从右滑入用）；modalAnim：Modal 自带动画，默认 fade */
function Sheet({ title, onClose, children, center = false, narrow = false, wide = false, topOffset, onBack, right, boxStyle, webBoxStyle, headStyle, titleWebStyle, modalAnim = 'fade', subAnimated = false, closing = false }: SheetProps & {
  title: string;
  children: React.ReactNode;
  center?: boolean;
  narrow?: boolean;
  wide?: boolean;
  /** 顶部固定偏移：设值后弹窗顶部锁死，底部伸缩时标题栏不上下抖动 */
  topOffset?: number;
  onBack?: () => void;
  right?: React.ReactNode;
  boxStyle?: any;
  /** Web 专用：原生 div style（clip-path / transform / transition 等合成器属性，RNW 的 View 会静默丢弃） */
  webBoxStyle?: any;
  /** header 宽度覆盖：容器被 clip 时把 header 钉在可视区内，避免右侧按钮被裁掉 */
  headStyle?: any;
  /** Web 专用：标题外层原生 div style（transform 平移，展开时从 720 布局移到 1060 布局） */
  titleWebStyle?: any;
  modalAnim?: 'none' | 'fade';
  /** 二级弹层：挂 data-testid 让 CSS 合成层动画接管进出（避免 RN Modal 硬切卡顿） */
  subAnimated?: boolean;
  closing?: boolean;
}) {
  const titleNode = <Text style={s.title}>{title}</Text>;
  const backdropTestID = subAnimated ? (closing ? 'uc-sub-sheet-backdrop-closing' : 'uc-sub-sheet-backdrop') : undefined;
  const panelTestID = subAnimated ? (closing ? 'uc-sub-sheet-closing' : 'uc-sub-sheet') : undefined;
  const head = (
    <View style={[s.head, headStyle]}>
      <Pressable onPress={onBack ?? onClose} hitSlop={8}><ArrowLeft size={20} color={colors.foreground} strokeWidth={2} /></Pressable>
      {Platform.OS === 'web' && titleWebStyle
        ? createElement('div', { style: titleWebStyle }, titleNode)
        : titleNode}
      <View style={s.headRight}>{right}</View>
    </View>
  );
  return (
    <Modal transparent animationType={modalAnim} onRequestClose={onClose}>
        <View style={[s.overlay, center && s.overlayCenter, topOffset != null && { justifyContent: 'flex-start', paddingTop: topOffset }]}>
          <Pressable style={s.backdrop} testID={backdropTestID} onPress={onClose} />
          {Platform.OS === 'web' && webBoxStyle
            ? createElement('div', {
                style: {
                  ...(StyleSheet.flatten([s.sheet, center && s.sheetCenter, narrow && s.sheetNarrow, wide && s.sheetWide]) as any),
                  ...webBoxStyle,
                },
              }, head, children)
            : (
              <Animated.View testID={panelTestID} style={[s.sheet, center && s.sheetCenter, narrow && s.sheetNarrow, wide && s.sheetWide, boxStyle]}>
                {head}
                {children}
              </Animated.View>
            )}
        </View>
    </Modal>
  );
}

/** 发布栏开关：Web 走原生 div + CSS transition（开启色/滑块位移都由合成器插值），原生端 View 兜底 */
function PubSwitch({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  if (Platform.OS === 'web') {
    return createElement('div', {
      role: 'switch',
      'aria-checked': on,
      onClick: (e: any) => { e.stopPropagation(); onChange(!on); },
      style: {
        width: 40, height: 23, borderRadius: 12, boxSizing: 'border-box', padding: 2,
        display: 'flex', alignItems: 'center', flexShrink: 0, cursor: 'pointer',
        backgroundColor: on ? colors.primary : colors.switchTrack,
        transition: 'background-color 160ms ease',
      },
    }, createElement('div', {
      style: {
        width: 19, height: 19, borderRadius: 10,
        backgroundColor: on ? colors.primaryForeground : colors.switchThumb,
        transform: `translateX(${on ? 17 : 0}px)`,
        transition: 'transform 160ms cubic-bezier(0.22,1,0.36,1), background-color 160ms ease',
        willChange: 'transform',
      },
    }));
  }
  return (
    <Pressable onPress={() => onChange(!on)} style={[s.pubSwTrack, on && s.pubSwTrackOn]}>
      <View style={[s.pubSwThumb, on && s.pubSwThumbOn]} />
    </Pressable>
  );
}

/** 常用表情（发布栏配文用） */
const PUB_EMOJIS = ['😀', '😁', '😂', '🤣', '😊', '😍', '🥰', '😎', '🤩', '😭', '😡', '🥺', '🤔', '🙃', '😴', '🤯', '🥳', '😇', '🫠', '😮‍💨', '👍', '✌️', '🤞', '👏', '🙏', '💪', '🔥', '✨', '💥', '🎧', '🎵', '🎸', '🌙', '⚡', '🖤', '💀', '👀', '🫶', '🧠', '🛸'];

/** 定时发布：未来 7 天（今天/明天 + 具体日期），按天为 key 便于和 datetime-local 字符串互转 */
const SCH_DAYS = () => Array.from({ length: 7 }, (_, i) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + i);
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    key: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
    label: i === 0 ? '今天' : i === 1 ? '明天' : `${d.getMonth() + 1}/${d.getDate()}`,
  };
});

/** 整点时段 00:00 ~ 23:00 */
const SCH_HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));

/** 缩放滑动条（INS 同款胶囊）：1~3 倍。Web 走原生 pointer 事件，拖动用 rAF 合帧保跟手；原生端 PanResponder 兜底 */
function ZoomSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const trackRef = useRef<any>(null);
  const dragging = useRef(false);
  const rafRef = useRef(0);
  const pendingX = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  /** 按压态：按住拖动时圆点放大、光标变抓取，松手回弹 */
  const [pressed, setPressed] = useState(false);

  /** 按指针屏幕 X 与胶囊实际矩形换算倍数（连续值，不量化） */
  const apply = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect?.();
    if (!rect || !rect.width) return;
    const pct = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onChangeRef.current(1 + pct * 2);
  };
  /** 拖动中 rAF 合帧：pointermove 每秒可触发上百次，每屏帧只渲染一次才跟手 */
  const scheduleApply = (clientX: number) => {
    pendingX.current = clientX;
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      apply(pendingX.current);
    });
  };

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = trackRef.current;
    if (!el || typeof el.addEventListener !== 'function') return;
    const down = (e: PointerEvent) => {
      e.stopPropagation();
      dragging.current = true;
      setPressed(true);
      try { el.setPointerCapture(e.pointerId); } catch (_err) { /* 忽略 */ }
      apply(e.clientX);
    };
    const move = (e: PointerEvent) => {
      if (!dragging.current) return;
      e.stopPropagation();
      scheduleApply(e.clientX);
    };
    const up = (e: PointerEvent) => {
      if (!dragging.current) return;
      dragging.current = false;
      setPressed(false);
      e.stopPropagation();
      try { el.releasePointerCapture(e.pointerId); } catch (_err) { /* 忽略 */ }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = 0; }
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, []);

  /** 原生端兜底：RN 手势 + measure */
  const nativeUpdate = (moveX: number) => {
    trackRef.current?.measure((_x: number, _y: number, w: number, _h: number, px: number) => {
      if (!w) return;
      const pct = Math.min(1, Math.max(0, (moveX - px) / w));
      onChangeRef.current(1 + pct * 2);
    });
  };
  const nativeResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => Platform.OS !== 'web',
    onMoveShouldSetPanResponder: () => Platform.OS !== 'web',
    onPanResponderGrant: (_e, g) => {
      if (Platform.OS === 'web') return;
      setPressed(true);
      nativeUpdate(g.moveX);
    },
    onPanResponderMove: (_e, g) => { if (Platform.OS !== 'web') nativeUpdate(g.moveX); },
    onPanResponderRelease: () => { if (Platform.OS !== 'web') setPressed(false); },
    onPanResponderTerminate: () => { if (Platform.OS !== 'web') setPressed(false); },
  })).current;

  /** 胶囊内轨道几何：左右各留 14px，中段为轨道 */
  const knobX = 14 + ((value - 1) / 2) * (112 - 28);
  return (
    <View
      ref={trackRef}
      style={[s.zoomSliderTrack, pressed && s.zoomSliderTrackPressed]}
      {...(Platform.OS === 'web' ? {} : nativeResponder.panHandlers)}>
      <View style={s.zoomSliderRail} />
      <View style={[s.zoomSliderFill, { width: knobX - 14 }]} />
      <View style={[s.zoomSliderKnob, { left: knobX }, pressed && s.zoomSliderKnobPressed]} />
    </View>
  );
}

/* ---------------- 1. 图片上传面板：拖拽区 + 从电脑中选择（多图 + 排序 + 发布栏） ---------------- */
type CollabItem = { id: number; name: string; hue: number; avatar?: string | null };

const ImagePickerCore = memo(function ImagePickerCore({
  onPick, onClose, profile,
  place, setPlace, collaborators, setCollaborators, hiddenFrom, setHiddenFrom,
  placeOpen, setPlaceOpen, collabOpen, setCollabOpen, hiddenOpen, setHiddenOpen,
}: SheetProps & {
  onPick: (paths: string[], caption: string, extra?: PublishExtras) => void;
  profile?: { name: string; hue: number; avatar?: string | null } | null;
  place: string | null;
  setPlace: (v: string | null) => void;
  collaborators: CollabItem[];
  setCollaborators: (v: CollabItem[]) => void;
  hiddenFrom: CollabItem[];
  setHiddenFrom: (v: CollabItem[]) => void;
  placeOpen: boolean;
  setPlaceOpen: (v: boolean) => void;
  collabOpen: boolean;
  setCollabOpen: (v: boolean) => void;
  hiddenOpen: boolean;
  setHiddenOpen: (v: boolean) => void;
}) {
  /**
   * 所有图片的有序数组（顺序即发帖顺序，不因选图而变）。
   * dataUrl 用于预览/裁剪；上传成功后写回 path。
   */
  const { width: winW, height: winH } = useWindowDimensions();
  const pubPanelW = winW < 960 ? Math.max(250, Math.min(310, Math.round(winW * 0.36))) : 340;
  const maxHStage = Math.max(320, Math.round((winH - 48) * 0.92) - 62);
  const maxWStage = winW >= 640 ? Math.max(300, winW - 48 - pubPanelW) : Math.max(280, winW - 32);
  const stageSize = Math.min(680, maxHStage, maxWStage);
  const stageH = stageSize;
  const fullW = stageSize + pubPanelW;
  const halfPanel = pubPanelW / 2;
  const [photos, setPhotos] = useState<Photo[]>([]);
  /** 当前正在编辑的那张在 photos 中的索引；点缩略图只改它，不动数组顺序 */
  const [currentIdx, setCurrentIdx] = useState(0);
  /** add=选图 / crop 阶段；publish=右侧发布栏 */
  const [stage, setStage] = useState<'add' | 'publish'>('add');
  /** 发布栏当前预览的第几张 */
  const [activeIdx, setActiveIdx] = useState(0);
  const [caption, setCaption] = useState('');
  /* 发布栏设置项 */
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [aiLabel, setAiLabel] = useState(false);
  const [scheduleOn, setScheduleOn] = useState(false);
  const [scheduledAt, setScheduledAt] = useState('');
  const [showShare, setShowShare] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [hideCounts, setHideCounts] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** 由 photos 派生：当前编辑图与已上传路径列表 */
  const current = photos[currentIdx];
  const preview = current?.dataUrl ?? null;
  const fileName = current?.fileName ?? '';
  const picked = photos.filter((p) => p.path).map((p) => p.path!);
  /** 裁剪比例：null=原版 */
  const [ratio, setRatio] = useState<number | null>(null);
  /** 原图像素尺寸，拖拽边界与裁剪区域换算要用 */
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  /** 图片相对裁剪框的位移（负值向左上移） */
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  /** 画布可用尺寸，裁剪框按此内接 */
  const [canvas, setCanvas] = useState({ w: 0, h: 0 });
  /** 比例菜单是否展开（默认收起，点左下按钮才出） */
  const [showRatio, setShowRatio] = useState(false);
  /** 缩放面板是否展开 */
  const [showZoom, setShowZoom] = useState(false);
  /** 图片放大倍数（1 = cover 铺满基准，最大 3） */
  const [zoom, setZoom] = useState(1);
  /** 底部缩略图总览是否展开（点画布/比例按钮时自动收起） */
  const [showThumbs, setShowThumbs] = useState(true);

  const choose = async () => {
    setError('');
    const remain = MAX_IMAGES - photos.length;
    if (remain <= 0) { setError('最多上传 9 张图片或视频'); return; }
    const res = await pickMediaFiles();
    if (!res.ok) { setError(res.error ?? ''); return; }
    const all = res.items!;
    const items = all.slice(0, remain);
    if (all.length > remain) setError('最多上传 9 张图片或视频');
    const added = items.map((it, i) => ({
      key: `${Date.now()}-${i}`,
      kind: it.kind,
      dataUrl: it.previewUrl,
      file: it.file,
      fileName: it.fileName,
    }));
    setPhotos((prev) => {
      const next = [...prev, ...added];
      // 第一张选媒体时把当前索引指向新插入的第一张
      if (!prev.length) setCurrentIdx(0);
      return next;
    });
    setRatio(null);
    setShowRatio(false);
  };

  /** 换图时重新读尺寸（视频跳过，不走裁剪换算） */
  useEffect(() => {
    let alive = true;
    if (!preview || current?.kind === 'video') {
      setNatural(null);
      return;
    }
    readImageMeta(preview).then((m) => {
      if (alive && m) setNatural(m);
    });
    return () => { alive = false; };
  }, [preview, current?.kind]);

  /** 是否原版模式：保留图片原始宽高比完整适配显示，不切边 */
  const isRaw = ratio === null;
  /** 裁剪框宽高比：原版取图片自身比例，选定比例按指定值 */
  const frameRatio = ratio ?? (natural && natural.h > 0 ? natural.w / natural.h : 1);
  /** 裁剪框：画布内最大内接矩形，居中 */
  const fW = !canvas.w || !canvas.h ? canvas.w : Math.min(canvas.w, canvas.h * frameRatio);
  const fH = fW / frameRatio;
  const fX = (canvas.w - fW) / 2;
  const fY = (canvas.h - fH) / 2;
  /** 图片按 cover 铺满裁剪框（原版下 fW:fH 等于原图比例，即完整显示原图不裁切） */
  const baseScale = natural && fW > 0 ? Math.max(fW / natural.w, fH / natural.h) : 0;
  const scale = baseScale * zoom;
  const dispW = natural ? natural.w * scale : 0;
  const dispH = natural ? natural.h * scale : 0;
  /** cover 基准尺寸（zoom=1 时）；渲染固定此尺寸，缩放走 transform 避免 width/height 每帧重排重绘 */
  const coverW = natural ? natural.w * baseScale : 0;
  const coverH = natural ? natural.h * baseScale : 0;

  /** 把位移限制在图片仍盖住裁剪框的范围内（图片始终铺满裁剪框） */
  const clampOffset = (o: { x: number; y: number }) => {
    if (!fW || !dispW) return { x: 0, y: 0 };
    return {
      x: Math.min(fX, Math.max(fX + fW - dispW, o.x)),
      y: Math.min(fY, Math.max(fY + fH - dispH, o.y)),
    };
  };

  /** 尺寸变化（换图 / 切比例 / 画布缩放）后图片居中于裁剪框 */
  useEffect(() => {
    if (!fW || !dispW) return;
    setOffset({ x: fX - (dispW - fW) / 2, y: fY - (dispH - fH) / 2 });
  }, [natural, frameRatio, fW, fH, fX, fY, dispW, dispH, zoom]);

  /** 图片 200ms 渐显（INS 同款）：只在换图时播。
   *  不能跟 dataUrl 走——上传后 dataUrl 会换成降采样版，点「继续」时会重新淡入一次，
   *  与展开动画叠加，表现为"图片区闪一下"。key 只在真正换图时变。 */
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!preview) return;
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 200, useNativeDriver: true }).start();
  }, [current?.key, fade]);

  /** 切比例：只改比例，位置由上面的 effect 重置 */
  const pickRatio = (r: number | null) => {
    setRatio(r);
    setShowRatio(false);
    setZoom(1);
  };
  /** 菜单弹入弹出动画（0=收起，1=展开） */
  const ratioAnim = useRef(new Animated.Value(0)).current;
  const zoomAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(ratioAnim, { toValue: showRatio ? 1 : 0, duration: 160, useNativeDriver: true }).start();
  }, [showRatio, ratioAnim]);
  useEffect(() => {
    Animated.timing(zoomAnim, { toValue: showZoom ? 1 : 0, duration: 160, useNativeDriver: true }).start();
  }, [showZoom, zoomAnim]);

  /** 收起所有菜单（点按钮之外任何区域时调用） */
  const closeMenus = () => { setShowRatio(false); setShowZoom(false); };
  /** 左下工具区 DOM 节点，用于判断点击是否落在按钮/菜单内 */
  const toolDockRef = useRef<any>(null);

  /**
   * 菜单展开时，点工具区（按钮/菜单/滑动条）之外任何区域都收起菜单。
   * 判定不靠 contains/data 属性：document 捕获先记下待定关闭，事件传播经过 toolDock 时打标记，
   * 传播结束（setTimeout 0，同一事件循环）后检查标记——经过工具区就不收，否则收。
   */
  const insideToolRef = useRef(false);
  const closePendingRef = useRef(0);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (!showRatio && !showZoom) return;
    const dock = toolDockRef.current;
    const markInside = () => { insideToolRef.current = true; };
    if (dock && typeof dock.addEventListener === 'function') {
      dock.addEventListener('pointerdown', markInside, true);
    }
    const onDown = () => {
      insideToolRef.current = false;
      if (closePendingRef.current) clearTimeout(closePendingRef.current);
      closePendingRef.current = window.setTimeout(() => {
        closePendingRef.current = 0;
        if (!insideToolRef.current) { setShowRatio(false); setShowZoom(false); }
      }, 0);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      if (dock && typeof dock.removeEventListener === 'function') {
        dock.removeEventListener('pointerdown', markInside, true);
      }
      if (closePendingRef.current) { clearTimeout(closePendingRef.current); closePendingRef.current = 0; }
    };
  }, [showRatio, showZoom]);

  /** 缩放：连续值，范围 1~3（不量化，量化会在拖动时一顿一顿跳格） */
  const setZoomValue = (v: number) => {
    setZoom(Math.min(3, Math.max(1, v)));
  };

  // 拖动：PanResponder 处理手势，位移实时跟手。回调里读 ref，避免闭包拿到旧 state
  const startOffset = useRef({ x: 0, y: 0 });
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const clampOffsetRef = useRef<(o: { x: number; y: number }) => { x: number; y: number }>((o) => o);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => { startOffset.current = offsetRef.current; setShowThumbs(false); },
      onPanResponderMove: (_e, gesture) => {
        setOffset(clampOffsetRef.current({
          x: startOffset.current.x + gesture.dx,
          y: startOffset.current.y + gesture.dy,
        }));
      },
    }),
  ).current;

  clampOffsetRef.current = clampOffset;

  /** 发布页翻图轨道：Web 走浏览器 CSS transition（合成器插值，JS 零逐帧），原生走 Animated。
   *  RN Web 的 Animated 没有 native driver，实为 JS 逐帧 setState，每帧都要 reconcile
   *  整棵发布页子树（图片 + 表单），16ms 内跑不完就掉帧 —— 这是「不丝滑」的根因。 */
  const PUB_SLIDE_W = stageSize;
  const pubTrack = useRef(new Animated.Value(0)).current;
  const pubTracked = useRef(false);
  const trackEl = useRef<any>(null);
  const [trackAnim, setTrackAnim] = useState(false);
  const drag = useRef<{ startX: number; base: number } | null>(null);

  /** 翻到第 i 张 */
  const gotoIdx = (i: number) => {
    if (i === activeIdx) return;
    setActiveIdx(i);
  };

  /** 原生端翻页动画（Web 由 CSS transition 接管） */
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (stage !== 'publish') { pubTracked.current = false; return; }
    const target = -activeIdx * PUB_SLIDE_W;
    if (!pubTracked.current) {
      pubTracked.current = true;
      pubTrack.setValue(target);
      return;
    }
    Animated.timing(pubTrack, { toValue: target, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [activeIdx, stage, pubTrack]);

  /** Web：进发布页隔两帧再启用过渡，避免首帧从 0 滑到当前张 */
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (stage !== 'publish') { setTrackAnim(false); return; }
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => setTrackAnim(true)); });
    return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); };
  }, [stage]);

  /** Web 拖拽跟手：pointer 为主（覆盖鼠标/触摸/笔），mouse 兜底；
   *  拖动时直接写 DOM transform（零 React render），松手按阈值吸附 */
  const onTrackDown = (e: any) => {
    if (picked.length < 2 || drag.current || !trackEl.current) return;
    drag.current = { startX: e.clientX, base: -activeIdx * PUB_SLIDE_W };
    trackEl.current.style.transition = 'none';
    trackEl.current.style.cursor = 'grabbing';
    if (e.pointerId != null) trackEl.current.setPointerCapture?.(e.pointerId);
  };
  const onTrackMove = (e: any) => {
    const d = drag.current;
    if (!d || !trackEl.current) return;
    const min = -(picked.length - 1) * PUB_SLIDE_W;
    let x = d.base + (e.clientX - d.startX);
    if (x > 0) x *= 0.35;                       // 首尾阻尼
    else if (x < min) x = min + (x - min) * 0.35;
    trackEl.current.style.transform = `translate3d(${x}px, 0, 0)`;
  };
  const onTrackUp = (e: any) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const el = trackEl.current;
    if (!el) return;
    const dx = e.clientX - d.startX;
    const TH = PUB_SLIDE_W * 0.18;
    const next = dx < -TH ? Math.min(picked.length - 1, activeIdx + 1)
      : dx > TH ? Math.max(0, activeIdx - 1) : activeIdx;
    el.style.transition = 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)';
    el.style.cursor = picked.length > 1 ? 'grab' : 'default';
    if (next !== activeIdx) setActiveIdx(next);
    else el.style.transform = `translate3d(${-activeIdx * PUB_SLIDE_W}px, 0, 0)`;
  };

  /**
   * 展开动画：图片列固定 720 不动，发布栏从右缘单侧滑入（用户选定，INS 同款）。
   * Web：容器固定 1060 宽，用 clip-path 控制可见宽度（收起裁掉右侧 340）+ 发布栏 translateX，
   *      两者都是 GPU 合成属性，全程零 layout / 零 JS 逐帧。
   * 原生：无 clip-path，退化为 Animated width + translateX。
   */
  const PUB_OPEN_MS = 300;
  const PUB_CLOSE_MS = 240;
  const [pubOpen, setPubOpen] = useState(false);   // Web：发布栏是否展开
  const pubX = useRef(new Animated.Value(-pubPanelW)).current;   // 原生专用
  const pubLeaving = useRef(false);
  const pubAnim = useRef<Animated.CompositeAnimation | null>(null);
  const pubSheetW = pubX.interpolate({ inputRange: [-pubPanelW, 0], outputRange: [stageSize, fullW] });

  const enterPublish = (idx: number) => {
    pubAnim.current?.stop();
    pubAnim.current = null;
    pubLeaving.current = false;
    setActiveIdx(idx);
    if (Platform.OS === 'web') {
      /* 等两帧再切层：setPhotos 刚写入 path，发布层图片这一帧才首次挂载。
         先让它在隐藏态画一帧（纹理就绪），再同时展开容器 + 切换可见层，
         否则首帧图片还没栅格化，展开瞬间图片区会空一下。 */
      requestAnimationFrame(() => requestAnimationFrame(() => {
        setPubOpen(true);
        setStage('publish');
      }));
    } else {
      pubX.setValue(-pubPanelW);
      setStage('publish');
    }
  };
  useEffect(() => {
    if (Platform.OS === 'web') {
      if (stage !== 'publish') pubLeaving.current = false;
      return;
    }
    if (stage !== 'publish') { pubLeaving.current = false; return; }
    pubX.setValue(-pubPanelW);
    pubAnim.current = Animated.timing(pubX, { toValue: 0, duration: PUB_OPEN_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    pubAnim.current.start();
  }, [stage, pubX, pubPanelW]);
  /** 返回图片页：发布栏滑回图片右缘（Web 靠 CSS 过渡），结束后再切阶段 */
  const backFromPublish = () => {
    if (pubLeaving.current) return;
    pubLeaving.current = true;
    if (Platform.OS === 'web') {
      setPubOpen(false);
      window.setTimeout(() => { if (pubLeaving.current) { pubLeaving.current = false; setStage('add'); } }, PUB_CLOSE_MS);
      return;
    }
    pubAnim.current?.stop();
    pubAnim.current = Animated.timing(pubX, { toValue: -pubPanelW, duration: PUB_CLOSE_MS, easing: Easing.in(Easing.cubic), useNativeDriver: true });
    pubAnim.current.start(({ finished }) => { if (finished) setStage('add'); });
  };

  /** 上传单个媒体：视频走 multipart 直传，图片走 base64 接口 */
  const uploadOne = async (p: Photo): Promise<string> => {
    const res = p.kind === 'video'
      ? await uploadMediaFile('/api/composer/video', p.file!)
      : await uploadDataUrl('/api/composer/image', p.dataUrl, p.fileName);
    if (!(res.ok && res.path)) throw new Error(res.error ?? '上传失败');
    return res.path;
  };

  /**
   * 预热发布页图片到浏览器解码缓存：
   * 首次进发布页时要同时挂载 9 张 <img> + 解码大图 + 跑展开动画，三件重活挤在
   * 280ms 动画窗口里必掉帧；上传完先解码好，展开时只剩合成器动画。
   */
  const prefetchPublishedImages = async (paths: (string | undefined)[]) => {
    const urls = paths
      .filter((p): p is string => !!p && !isVideoPath(p))
      .map((p) => (p.startsWith('http') ? p : `${API_BASE}${p}`));
    if (!urls.length) return;
    if (typeof window === 'undefined') {
      await Promise.all(urls.map((u) => RNImage.prefetch(u).catch(() => {})));
      return;
    }
    await Promise.all(urls.map((u) => new Promise<void>((resolve) => {
      let done = false;
      let timer = 0;
      const finish = () => { if (!done) { done = true; clearTimeout(timer); resolve(); } };
      try {
        const img = new window.Image();
        img.onload = finish;
        img.onerror = finish;
        img.src = u;
        // decode() 才算真正解码完（onload 只保证下载完）
        if (typeof img.decode === 'function') img.decode().then(finish).catch(finish);
        timer = window.setTimeout(finish, 2500); // 兜底：慢图不无限阻塞
      } catch {
        finish();
      }
    })));
  };

  /**
   * 上传所有未上传的媒体，然后释放内存：
   * 图片读进来是整张原图的 base64（20MB 文件 ≈ 27MB 字符串，9 张就 240MB+），
   * 上传完只留 1600 长边的降采样版做预览，发布页一律用 http path 显示。
   */
  const uploadAll = async (base: Photo[], preset?: { idx: number; path: string }) => {
    const next = base.map((p, i) => (preset && i === preset.idx ? { ...p, path: preset.path } : p));
    for (let i = 0; i < next.length; i++) {
      if (!next[i].path) next[i] = { ...next[i], path: await uploadOne(next[i]) };
    }
    for (let i = 0; i < next.length; i++) {
      if (next[i].kind === 'image' && next[i].dataUrl.startsWith('data:')) {
        next[i] = { ...next[i], dataUrl: await downscaleDataUrl(next[i].dataUrl) };
      }
    }
    // 进发布页前先解码：首次展开动画不再和图片解码抢主线程
    await prefetchPublishedImages(next.map((p) => p.path));
    return next;
  };

  /** 继续：图片裁当前图；视频不裁剪直接上传。处理完进发布页 */
  const applyCropAndNext = async () => {
    if (!preview || (current?.kind === 'image' && (!natural || busy))) return;
    if (current?.kind === 'video' && busy) return;
    setBusy(true); setError('');
    try {
      if (current?.kind === 'video') {
        const path = await uploadOne(current);
        const next = await uploadAll(photos, { idx: currentIdx, path });
        setPhotos(next);
        // 从当前正在看的那张接着进入发布页，不要跳回第一张
        enterPublish(currentIdx);
        return;
      }
      const keepRaw = isRaw && zoom === 1;
      const area = keepRaw
        ? undefined
        : {
            sx: (fX - offset.x) / scale,
            sy: (fY - offset.y) / scale,
            sw: fW / scale,
            sh: fH / scale,
          };
      const cropped = keepRaw ? preview : await cropImageDataUrl(preview, ratio, area);
      const res = await uploadDataUrl('/api/composer/image', cropped, fileName);
      if (!(res.ok && res.path)) {
        setError(res.error ?? '上传失败');
        return;
      }
      const next = await uploadAll(photos, { idx: currentIdx, path: res.path });
      setPhotos(next);
      // 从当前正在看的那张接着进入发布页，不要跳回第一张
      enterPublish(currentIdx);
    } catch (e) {
      setError(e instanceof Error ? e.message : '上传失败');
    } finally {
      setBusy(false);
    }
  };

  /** 返回：清空所有图，回到拖放层 */
  const closeCrop = () => {
    setPhotos([]);
    setCurrentIdx(0);
    setRatio(null);
    setNatural(null);
    setShowRatio(false);
    setShowZoom(false);
    setZoom(1);
    setShowThumbs(true);
    setOffset({ x: 0, y: 0 });
  };

  /** 完成：所有媒体（含当前）逐个上传写回 path，进发布栏 */
  const confirm = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const next = await uploadAll(photos);
      setPhotos(next);
      enterPublish(currentIdx);
    } catch (e) {
      setError(e instanceof Error ? e.message : '上传失败');
    } finally {
      setBusy(false);
    }
  };

  /** 发布：把整组图和配文交回发帖框直接提交 */
  const publish = () => {
    if (!picked.length || busy) return;
    if (!caption.trim()) { setError('请填写配文'); return; }
    onPick(picked, caption.trim(), {
      place: place ?? undefined,
      collaborators: collaborators.map((c) => c.id),
      aiLabel,
      scheduledAt: scheduleOn ? scheduledAt : undefined,
      hideCounts,
      hiddenFrom: hiddenFrom.map((c) => c.id),
    });
  };

  const thumbUri = (src: string) => src.startsWith('http') || src.startsWith('data:') ? src : `${API_BASE}${src}`;
  /** 点缩略图：只把选择框移到那张（改索引），数组顺序不动 */
  const switchTo = (i: number) => {
    if (i < 0 || i >= photos.length || i === currentIdx || busy) return;
    setCurrentIdx(i);
    setRatio(null); setNatural(null); setShowRatio(false); setZoom(1);
    setOffset({ x: 0, y: 0 });
  };
  /** 移除第 i 张（缩略图右上角 ✕） */
  const removeAt = (i: number) => {
    if (busy) return;
    setPhotos((prev) => prev.filter((_, idx) => idx !== i));
    if (i < currentIdx) setCurrentIdx((v) => v - 1);
    else if (i === currentIdx) setCurrentIdx((v) => Math.min(v, photos.length - 2));
  };
  /** 拖动排序：拖起第 from 张，放到第 to 张位置；选择框跟着被拖的那张走 */
  const dragIdx = useRef<number | null>(null);
  const reorder = (from: number, to: number) => {
    setPhotos((prev) => {
      const next = [...prev];
      const [m] = next.splice(from, 1);
      next.splice(to, 0, m);
      return next;
    });
    if (currentIdx === from) setCurrentIdx(to);
    else if (from < currentIdx && to >= currentIdx) setCurrentIdx((v) => v - 1);
    else if (from > currentIdx && to <= currentIdx) setCurrentIdx((v) => v + 1);
  };
  /** 缩略图的 web 拖拽属性（原生端忽略） */
  const dragProps = (i: number) => (Platform.OS === 'web'
    ? {
        draggable: true,
        onDragStart: () => { dragIdx.current = i; },
        onDragOver: (e: any) => e.preventDefault(),
        onDrop: () => {
          if (dragIdx.current !== null && dragIdx.current !== i) reorder(dragIdx.current, i);
          dragIdx.current = null;
        },
      } as any
    : {});

  // 发布阶段内容：左侧大图预览 + 右侧发布栏（INS 同款）
  // 无条件预构建，配合下方双面板 display 切换，避免首次展开时重建子树/重新解码
  const trackWidth = PUB_SLIDE_W * picked.length;
    // 图片全部预渲染：翻页时目标图已在合成层里，不会「先滑到黑再出图」；视频仍只在当前页挂载
    const slides = picked.map((p, i) => (
      <View key={`${p}-${i}`} style={[s.publishSlide, { width: stageSize }]}>
        {isVideoPath(p) ? (
          i === activeIdx ? (
            <WebVideo
              src={p.startsWith('http') ? p : `${API_BASE}${p}`}
              controls
              playsInline
              preload="metadata"
              style={s.publishImage as any}
            />
          ) : null
        ) : (
          <RNImage
            source={{ uri: p.startsWith('http') ? p : `${API_BASE}${p}` }}
            style={s.publishImage}
            resizeMode="contain"
          />
        )}
      </View>
    ));
    // Web：纯 CSS transition，浏览器合成器插值，JS 不参与逐帧；原生：Animated + native driver
    const trackNode = Platform.OS === 'web'
      ? createElement('div', {
          ref: trackEl,
          key: 'track',
          onPointerDown: onTrackDown,
          onMouseDown: onTrackDown,
          onPointerMove: onTrackMove,
          onMouseMove: onTrackMove,
          onPointerUp: onTrackUp,
          onMouseUp: onTrackUp,
          onMouseLeave: onTrackUp,
          onPointerCancel: onTrackUp,
          onDragStart: (e: any) => e.preventDefault(),
          style: {
            display: 'flex',
            flexDirection: 'row',
            alignSelf: 'flex-start',
            height: '100%',
            width: trackWidth,
            transform: `translate3d(${-activeIdx * PUB_SLIDE_W}px, 0, 0)`,
            transition: trackAnim ? 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
            willChange: 'transform',
            backfaceVisibility: 'hidden',
            touchAction: 'pan-y',
            userSelect: 'none',
            cursor: picked.length > 1 ? 'grab' : 'default',
          },
        }, slides)
      : (
        <Animated.View style={[s.publishTrack, { width: trackWidth, transform: [{ translateX: pubTrack }] }]}>
          {slides}
        </Animated.View>
      );
    /** 定时发布默认值：明天 10:00（datetime-local 需要 T 分隔） */
    const defaultSchedule = () => {
      const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
      d.setHours(10, 0, 0, 0);
      const p = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
    };
    /** 发布栏内容：配文区 + 设置项。Web 由外层 div 滚动，原生由 ScrollView 滚动 */
    const panelContent = (
      <View style={[s.pubPanelInner, Platform.OS === 'web' && ({ userSelect: 'none' } as any)]}>
        <View style={s.pubComposer}>
          <View style={s.publishUser}>
            <Avatar name={profile?.name ?? ''} hue={profile?.hue ?? 0} avatar={profile?.avatar} size={30} />
            <Text style={s.publishUserName}>{profile?.name ?? ''}</Text>
          </View>
          <TextInput
            multiline
            value={caption}
            onChangeText={setCaption}
            placeholder="添加配文…"
            placeholderTextColor={colors.mutedForeground}
            maxLength={280}
            style={s.publishInput}
          />
          <View style={s.pubFoot}>
            <Pressable onPress={() => setEmojiOpen((v) => !v)} style={s.pubIconBtn} hitSlop={6}>
              <Smile size={20} color={emojiOpen ? colors.foreground : colors.mutedForeground} strokeWidth={1.9} />
            </Pressable>
            <Text style={s.publishCountInline}>{caption.length}/280</Text>
          </View>
          {emojiOpen ? (
            <View style={s.emojiPanel}>
              {PUB_EMOJIS.map((e) => (
                <Pressable key={e} onPress={() => setCaption((c) => (c + e).slice(0, 280))} style={s.emojiCell}>
                  <Text style={s.emojiText}>{e}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        <View style={s.pubList}>
          <Pressable onPress={() => setPlaceOpen(true)} style={s.pubRow}>
            <Text selectable={false} style={[s.pubRowText, !place && s.pubRowMuted]} numberOfLines={1}>{place || '添加地点'}</Text>
            <MapPin size={18} color={place ? colors.foreground : colors.mutedForeground} strokeWidth={1.9} />
          </Pressable>
          <Pressable onPress={() => setCollabOpen(true)} style={s.pubRow}>
            <Text selectable={false} style={[s.pubRowText, !collaborators.length && s.pubRowMuted]} numberOfLines={1}>
              {collaborators.length ? `${collaborators.length} 位合作者` : '添加合作者'}
            </Text>
            <UserPlus size={18} color={collaborators.length ? colors.foreground : colors.mutedForeground} strokeWidth={1.9} />
          </Pressable>

          <View style={s.pubBlock}>
            <View style={s.pubRow}>
              <Text style={s.pubRowStrong}>添加 AI 标签</Text>
              <PubSwitch on={aiLabel} onChange={(v) => setAiLabel(v)} />
            </View>
            <Text style={s.pubHint}>
              使用 AI 制作的逼真照片和视频必须添加这个标签。用户会在你的内容中看到它。 <Text style={s.pubLink}>详细了解</Text>
            </Text>
          </View>

          <View style={s.pubBlock}>
            <View style={s.pubRow}>
              <Text style={s.pubRowStrong}>定时发布内容</Text>
              <PubSwitch
                on={scheduleOn}
                onChange={(v) => { setScheduleOn(v); if (v && !scheduledAt) setScheduledAt(defaultSchedule()); }}
              />
            </View>
            {scheduleOn ? (
              <View style={s.schBox}>
                <Text style={s.schLabel}>发布日期</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.schDays}>
                  {SCH_DAYS().map((d) => {
                    const on = scheduledAt.slice(0, 10) === d.key;
                    return (
                      <Pressable
                        key={d.key}
                        onPress={() => setScheduledAt(`${d.key}T${scheduledAt.slice(11, 16) || '10:00'}`)}
                        style={[s.schChip, on && s.schChipOn]}>
                        <Text style={[s.schChipText, on && s.schChipTextOn]}>{d.label}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                <Text style={s.schLabel}>发布时间</Text>
                <View style={s.schHours}>
                  {SCH_HOURS.map((h) => {
                    const on = scheduledAt.slice(11, 13) === h;
                    return (
                      <Pressable
                        key={h}
                        onPress={() => setScheduledAt(`${scheduledAt.slice(0, 10)}T${h}:00`)}
                        style={[s.schHour, on && s.schHourOn]}>
                        <Text style={[s.schHourText, on && s.schHourTextOn]}>{h}:00</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>

          <Pressable onPress={() => setShowShare((v) => !v)} style={s.pubSectionHead}>
            <Text style={s.pubSectionTitle}>不给谁看</Text>
            {showShare
              ? <ChevronUp size={16} color={colors.mutedForeground} strokeWidth={2} />
              : <ChevronDown size={16} color={colors.mutedForeground} strokeWidth={2} />}
          </Pressable>
          {showShare ? (
            <View>
              <Pressable onPress={() => setHiddenOpen(true)} style={s.pubRow}>
                <Text style={s.pubRowStrong}>不可见名单</Text>
                <View style={s.visMenuRight}>
                  {hiddenFrom.length ? <Text style={s.visCount}>{hiddenFrom.length} 人</Text> : null}
                  <ChevronRight size={16} color={colors.mutedForeground} strokeWidth={2} />
                </View>
              </Pressable>
            </View>
          ) : null}

          <Pressable onPress={() => setShowAdvanced((v) => !v)} style={s.pubSectionHead}>
            <Text style={s.pubSectionTitle}>高级设置</Text>
            {showAdvanced
              ? <ChevronUp size={16} color={colors.mutedForeground} strokeWidth={2} />
              : <ChevronDown size={16} color={colors.mutedForeground} strokeWidth={2} />}
          </Pressable>
          {showAdvanced ? (
            <>
              <View style={s.pubBlock}>
                <View style={s.pubRow}>
                  <Text style={s.pubRowStrong}>隐藏这篇帖子的获赞数和浏览量</Text>
                  <PubSwitch on={hideCounts} onChange={(v) => setHideCounts(v)} />
                </View>
                <Text style={s.pubHint}>
                  只有你能看到这篇帖子的获赞数和浏览量。你可以稍后在帖子顶部的 ⋯ 菜单中更改这项设置。如需隐藏其他用户帖子的获赞数，请前往你的账户设置。 <Text style={s.pubLink}>详细了解</Text>
                </Text>
              </View>
            </>
          ) : null}

          {error ? <Text style={s.publishError}>{error}</Text> : null}
        </View>
      </View>
    );

    const publishLayer = (
        <View style={[s.publishBody, { height: stageH, width: fullW }]}>
          <View style={[s.publishPreview, { width: stageSize }]}>
            {picked.length ? trackNode : null}
            {picked.length > 1 ? (
              <View style={s.publishPager}>
                <Pressable
                  onPress={() => gotoIdx(Math.max(0, activeIdx - 1))}
                  disabled={activeIdx === 0}
                  style={[s.pagerBtn, activeIdx === 0 && s.pagerBtnOff]}>
                  <ArrowLeft size={15} color="#ffffff" strokeWidth={2.2} />
                </Pressable>
                <Text style={s.pagerText}>{activeIdx + 1}/{picked.length}</Text>
                <Pressable
                  onPress={() => gotoIdx(Math.min(picked.length - 1, activeIdx + 1))}
                  disabled={activeIdx === picked.length - 1}
                  style={[s.pagerBtn, activeIdx === picked.length - 1 && s.pagerBtnOff]}>
                  <ArrowRight size={15} color="#ffffff" strokeWidth={2.2} />
                </Pressable>
              </View>
            ) : null}
          </View>
          <View style={[s.publishPanelClip, { width: pubPanelW }]}>
            {Platform.OS === 'web' ? (
              <div style={{
                /* 原生 div 不吃 RN 的 paddingHorizontal / borderLeftStyle，必须写成显式 CSS；
                   高度锁 100% 并 overflow-y:auto——设置项比可视区高，右栏自己滚 */
                display: 'flex',
                flexDirection: 'column',
                boxSizing: 'border-box',
                height: '100%',
                width: pubPanelW,
                borderLeftWidth: 1,
                borderLeftStyle: 'solid',
                borderLeftColor: colors.border,
                overflowY: 'auto',
                overflowX: 'hidden',
                scrollbarWidth: 'thin',
                scrollbarColor: 'rgba(255,255,255,0.16) transparent',
                transform: `translateX(${pubOpen ? 0 : pubPanelW}px)`,
                transition: `transform ${pubOpen ? PUB_OPEN_MS : PUB_CLOSE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
                willChange: 'transform',
              }}>
                {panelContent}
              </div>
            ) : (
              <Animated.View style={[s.publishPanel, { width: pubPanelW, transform: [{ translateX: pubX }] }]}>
                <ScrollView showsVerticalScrollIndicator={false}>{panelContent}</ScrollView>
              </Animated.View>
            )}
          </View>
        </View>
  );

  // 已选图但尺寸未读到 → 转圈，避免先按 1:1 渲染出一个超大框（视频不走裁剪，直接进播放页）
  // 发布页不受此拦截：发布页走常驻双面板，不能被 loading 的独立 Modal 顶掉
  if (stage !== 'publish' && preview && current?.kind === 'image' && !natural) {
    return (
      <Sheet title="裁剪" onClose={onClose} center boxStyle={{ width: stageSize }} onBack={closeCrop}>
        <View style={[s.cropLoading, { height: stageH }]}>
          <ActivityIndicator color={colors.foreground} />
        </View>
      </Sheet>
    );
  }

  // 未选图 → 拖放层（已有成图时右下显示缩略图 + 完成）
  if (!preview) {
    return (
      <Sheet title="创建新帖子" onClose={onClose} center boxStyle={{ width: stageSize }}>
        <View style={[s.imagePanel, { height: stageH }]}>
          <View style={s.imageDropWrap}>
            <Pressable onPress={choose} style={s.dropZone}>
              <View style={s.dropIcons}>
                <View style={s.dropIconBox}><ImageIcon size={26} color={colors.mutedForeground} strokeWidth={1.7} /></View>
              </View>
              <Text style={s.dropText}>把照片和视频拖放到这里</Text>
              <View style={s.pickBtn}><Text style={s.pickBtnText}>从电脑中选择</Text></View>
            </Pressable>
          </View>
          {error ? <Text style={s.error}>{error}</Text> : null}
          {picked.length > 0 ? (
            <View style={s.dockBar}>
              <View style={s.thumbRow}>
                {picked.map((p, i) => (
                  <View key={`${p}-${i}`} style={s.thumbBox} {...dragProps(i)}>
                    {isVideoPath(p) ? (
                      <View style={[s.thumbImg, s.videoThumb]}>
                        <WebVideo src={p.startsWith('http') ? p : `${API_BASE}${p}`} muted playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <View pointerEvents="none" style={s.videoBadge}><Play size={11} color="#ffffff" strokeWidth={2.4} fill="#ffffff" /></View>
                      </View>
                    ) : (
                      <RNImage source={{ uri: p.startsWith('http') ? p : `${API_BASE}${p}` }} style={s.thumbImg} resizeMode="cover" />
                    )}
                  </View>
                ))}
                <Pressable onPress={choose} style={s.thumbAdd} accessibilityLabel="添加图片">
                  <Plus size={20} color={colors.foreground} strokeWidth={2} />
                </Pressable>
              </View>
              <Pressable onPress={confirm} disabled={busy} style={[s.smallBtn, busy && s.smallBtnOff]}>
                {busy ? <ActivityIndicator color={colors.background} /> : <Text style={s.smallBtnText}>完成</Text>}
              </Pressable>
            </View>
          ) : null}
        </View>
      </Sheet>
    );
  }

  // 已选图 → 裁剪页：深色画布 + 可拖动图片，左下按钮展开比例菜单
  const cropLayer = (
      <View style={[s.imagePanel, { height: stageH }]}>
        <View
          style={[s.cropCanvas, { height: stageH }]}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            setCanvas({ w: Math.max(120, width), h: Math.max(120, height) });
          }}
          {...(current?.kind === 'video' ? {} : responder.panHandlers)}>
          {/* 图片全出血铺满画布（圆角处也占满），200ms 渐显；缩放用 transform 走 GPU 合成保流畅 */}
          {current?.kind === 'video' ? (
            /* 视频不参与裁剪：整块画布直接播放预览 */
            <WebVideo
              src={preview}
              controls
              playsInline
              preload="metadata"
              style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', objectFit: 'contain', backgroundColor: '#000' }}
            />
          ) : (
          <Animated.Image
            source={{ uri: preview }}
            style={{
              position: 'absolute',
              width: coverW || '100%',
              height: coverH || '100%',
              left: offset.x,
              top: offset.y,
              opacity: fade,
              transform: [{ scale: zoom }],
              transformOrigin: '0 0',
            }}
            resizeMode="cover"
          />
          )}

          {/* 裁剪框外压暗（INS 同款）；原版模式无框不压暗 */}
          {!isRaw && fW > 0 ? (
            <>
              <View pointerEvents="none" style={[s.cropDim, { left: 0, top: 0, width: canvas.w, height: Math.max(0, fY) }]} />
              <View pointerEvents="none" style={[s.cropDim, { left: 0, top: fY + fH, width: canvas.w, height: Math.max(0, canvas.h - fY - fH) }]} />
              <View pointerEvents="none" style={[s.cropDim, { left: 0, top: fY, width: Math.max(0, fX), height: fH }]} />
              <View pointerEvents="none" style={[s.cropDim, { left: fX + fW, top: fY, width: Math.max(0, canvas.w - fX - fW), height: fH }]} />
              {/* 裁剪框细白描边 */}
              <View pointerEvents="none" style={[s.cropFrameLine, { left: fX, top: fY, width: fW, height: fH }]} />
            </>
          ) : null}


          {/* 左下角：比例按钮 + 缩放按钮（同一水平线），菜单弹入弹出；视频不裁剪，工具组隐藏 */}
          {current?.kind === 'video' ? null : (
          <View style={s.toolDock} ref={toolDockRef} {...({ 'data-uc-tool': '1' } as any)}>
            <Animated.View style={[s.menuPop, {
              opacity: ratioAnim,
              transform: [{ scale: ratioAnim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
              pointerEvents: showRatio ? 'auto' : 'none',
            }]}>
              <View style={s.ratioMenu}>
                {RATIOS.map((r) => {
                  const on = ratio === r.value;
                  return (
                    <Pressable key={r.label} onPress={() => pickRatio(r.value)} style={[s.ratioItem, on && s.ratioItemOn]}>
                      <Text style={[s.ratioLabel, on && s.ratioLabelOn]}>{r.label}</Text>
                      <View style={[s.ratioGlyph, r.value ? { aspectRatio: r.value } : s.ratioGlyphRaw, on && s.ratioGlyphOn]} />
                    </Pressable>
                  );
                })}
              </View>
            </Animated.View>
            <Animated.View style={[s.menuPop, {
              opacity: zoomAnim,
              transform: [{ scale: zoomAnim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
              pointerEvents: showZoom ? 'auto' : 'none',
            }]}>
              <View style={s.zoomMenu}>
                <ZoomSlider value={zoom} onChange={setZoomValue} />
              </View>
            </Animated.View>
            <View style={s.toolRow}>
              <Pressable onPress={() => { setShowRatio((v) => !v); setShowZoom(false); setShowThumbs(false); }} style={s.ratioBtn} accessibilityLabel="裁剪比例">
                <Crop size={17} color={colors.foreground} strokeWidth={1.9} />
              </Pressable>
              <Pressable onPress={() => { setShowZoom((v) => !v); setShowRatio(false); setShowThumbs(false); }} style={s.ratioBtn} accessibilityLabel="缩放">
                <ZoomIn size={17} color={colors.foreground} strokeWidth={1.9} />
              </Pressable>
            </View>
          </View>
          )}

          {/* 右下角缩略图条（INS 同款）：顺序固定，点哪张只移选择框 */}
          {error ? <Text style={s.cropError}>{error}</Text> : null}
          <View style={s.cropDockWrap} pointerEvents="box-none">
            {showThumbs ? (
              <View style={s.cropDock}>
                {photos.map((p, i) => (
                  <Pressable
                    key={p.key}
                    onPress={() => { switchTo(i); closeMenus(); }}
                    style={[s.thumbBox, i === currentIdx && s.thumbActive]}
                    {...dragProps(i)}>
                    {p.kind === 'video' ? (
                      <View style={[s.thumbImg, s.videoThumb]}>
                        <WebVideo src={thumbUri(p.path ?? p.dataUrl)} muted playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <View pointerEvents="none" style={s.videoBadge}><Play size={11} color="#ffffff" strokeWidth={2.4} fill="#ffffff" /></View>
                      </View>
                    ) : (
                      <RNImage source={{ uri: thumbUri(p.path ?? p.dataUrl) }} style={s.thumbImg} resizeMode="cover" />
                    )}
                    {i !== currentIdx ? <View pointerEvents="none" style={s.thumbDim} /> : null}
                    {p.path ? (
                      <Pressable onPress={() => removeAt(i)} style={s.thumbX} hitSlop={4} accessibilityLabel="移除图片">
                        <X size={11} color="#ffffff" strokeWidth={2.6} />
                      </Pressable>
                    ) : null}
                  </Pressable>
                ))}
              <Pressable onPress={() => { choose(); closeMenus(); }} style={s.thumbAdd} accessibilityLabel="添加图片">
                <Plus size={22} color={colors.foreground} strokeWidth={2.2} />
              </Pressable>
            </View>
            ) : (
              <Pressable onPress={() => { setShowThumbs(true); closeMenus(); }} style={s.thumbsOpenBtn} hitSlop={8} accessibilityLabel="展开图片总览">
                <ImageIcon size={18} color="#ffffff" strokeWidth={2} />
              </Pressable>
            )}
          </View>
        </View>
      </View>
  );

  /**
   * 统一常驻 Modal：裁剪层与发布层同时挂载，只切 opacity——消除切换时的子树重建。
   * Web 展开：容器固定 1060 宽，收起态 translateX(170) 让它视觉上等于 720 居中，
   *   展开时 translateX→0（整体左移 165 回到 1060 居中 = 图片列往左滑）+ clip-path inset(0 340 0 0)→inset(0) 揭示右栏，
   *   发布栏同时 translateX(340→0) 滑入——对称展开、整体居中，全程 transform/clip-path 合成器插值，零 layout / 零 JS 逐帧。
   */
  const publishing = stage === 'publish';
  const webBox = Platform.OS === 'web' ? {
    width: fullW,
    transform: `translateX(${pubOpen ? 0 : halfPanel}px)`,
    clipPath: pubOpen ? 'inset(0 0 0 0 round 12px)' : `inset(0 ${pubPanelW}px 0 0 round 12px)`,
    transition: `transform ${pubOpen ? PUB_OPEN_MS : PUB_CLOSE_MS}ms cubic-bezier(0.22, 1, 0.36, 1), clip-path ${pubOpen ? PUB_OPEN_MS : PUB_CLOSE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
    willChange: 'transform, clip-path',
  } : undefined;
  const headShift = Platform.OS === 'web' ? {
    transition: `transform ${pubOpen ? PUB_OPEN_MS : PUB_CLOSE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
    willChange: 'transform',
  } : undefined;
  const titleWebStyle = Platform.OS === 'web' ? {
    ...headShift,
    transform: `translateX(${pubOpen ? 0 : -halfPanel}px)`,
  } : undefined;
  const headAction = publishing ? (
    <Pressable onPress={publish} disabled={busy} hitSlop={8}>
      {busy ? <ActivityIndicator color={colors.foreground} /> : <Text style={s.headAction}>分享</Text>}
    </Pressable>
  ) : (
    <Pressable onPress={applyCropAndNext} disabled={busy} hitSlop={8}>
      {busy ? <ActivityIndicator color={colors.foreground} /> : <Text style={s.headAction}>继续</Text>}
    </Pressable>
  );
  const rightNode = Platform.OS === 'web'
    ? createElement('div', { style: { ...headShift, transform: `translateX(${pubOpen ? 0 : -pubPanelW}px)` } }, headAction)
    : headAction;
  return (
    <>
    <Sheet
      title={publishing ? '创建新帖子' : '裁剪'}
      onClose={onClose}
      center
      wide
      modalAnim="none"
      boxStyle={Platform.OS === 'web' ? undefined : { width: pubSheetW } as any}
      webBoxStyle={webBox}
      headStyle={Platform.OS === 'web' ? { width: fullW } : undefined}
      titleWebStyle={titleWebStyle}
      onBack={publishing ? backFromPublish : closeCrop}
      right={rightNode}>
      <View style={[s.persistStack, { height: stageH, width: fullW }]}>
        <View style={[s.persistLayer, s.persistCropLayer, { width: stageSize }, publishing && s.persistHidden]}>{cropLayer}</View>
        {photos.length > 0 ? (
          <View style={[s.persistLayer, s.persistPublishLayer, { width: fullW }, !publishing && s.persistHidden]}>{publishLayer}</View>
        ) : null}
      </View>
      </Sheet>
    </>
  );
});

/**
 * 外壳只持有二级弹层（地点 / 合作者 / 不可见名单）的开关与选中值。
 * 点「添加合作者」时只有本壳重渲染，memo 化的 ImagePickerCore（大图预览/裁剪/发布栏）完全不动，
 * 消除展开瞬间的卡顿；二级弹层自身由 CSS 合成层动画接管进出。
 */
export function ImagePicker(props: SheetProps & {
  onPick: (paths: string[], caption: string, extra?: PublishExtras) => void;
  profile?: { name: string; hue: number; avatar?: string | null } | null;
}) {
  const [place, setPlace] = useState<string | null>(null);
  const [collaborators, setCollaborators] = useState<CollabItem[]>([]);
  const [hiddenFrom, setHiddenFrom] = useState<CollabItem[]>([]);
  const [placeOpen, setPlaceOpen] = useState(false);
  const [collabOpen, setCollabOpen] = useState(false);
  const [hiddenOpen, setHiddenOpen] = useState(false);

  return (
    <>
      <ImagePickerCore
        {...props}
        place={place} setPlace={setPlace}
        collaborators={collaborators} setCollaborators={setCollaborators}
        hiddenFrom={hiddenFrom} setHiddenFrom={setHiddenFrom}
        placeOpen={placeOpen} setPlaceOpen={setPlaceOpen}
        collabOpen={collabOpen} setCollabOpen={setCollabOpen}
        hiddenOpen={hiddenOpen} setHiddenOpen={setHiddenOpen}
      />
      {placeOpen ? (
        <PlacePicker
          value={place}
          onChange={(v) => { setPlace(v); setPlaceOpen(false); }}
          onClose={() => setPlaceOpen(false)}
        />
      ) : null}
      {collabOpen ? (
        <UserPickerSheet
          title="添加合作者"
          value={collaborators}
          onChange={(v) => { setCollaborators(v); setCollabOpen(false); }}
          onClose={() => setCollabOpen(false)}
        />
      ) : null}
      {hiddenOpen ? (
        <UserPickerSheet
          title="选择不可见的人"
          value={hiddenFrom}
          onChange={(v) => { setHiddenFrom(v); setHiddenOpen(false); }}
          onClose={() => setHiddenOpen(false)}
        />
      ) : null}
    </>
  );
}

/* ---------------- 2. 表情包库（公共，可上传共享） ---------------- */
export function StickerPicker({ onPick, onClose }: SheetProps & { onPick: (path: string) => void }) {
  const [items, setItems] = useState<Sticker[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = () => api.get<Sticker[]>('/api/composer/stickers?limit=100')
    .then(setItems).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const upload = async () => {
    setBusy(true); setError('');
    const res = await pickAndUpload('/api/composer/stickers');
    if (res.ok) await load(); else setError(res.error ?? '上传失败');
    setBusy(false);
  };

  return (
    <Sheet title="表情" onClose={onClose}>
      <ScrollView style={s.body} contentContainerStyle={s.grid}>
        {busy ? <ActivityIndicator color={colors.foreground} /> : null}
        {items.map((st) => (
          <Pressable key={st.id} onPress={() => onPick(st.image)} style={s.stickerCell}>
            <RNImage source={{ uri: st.image.startsWith('http') ? st.image : `${API_BASE}${st.image}` }} style={s.stickerImg} />
          </Pressable>
        ))}
        {items.length === 0 && !busy ? <Text style={s.empty}>还没有表情，传一个吧</Text> : null}
      </ScrollView>
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Pressable onPress={upload} style={s.bottomBtn}>
        <Upload size={18} color={colors.foreground} strokeWidth={1.9} />
        <Text style={s.bottomText}>上传表情</Text>
      </Pressable>
    </Sheet>
  );
}

/* ---------------- 3. 投票编辑器 ---------------- */
export function PollEditor({ value, onChange, onClose }: SheetProps & {
  value: { durationH: number; options: string[] } | null;
  onChange: (v: { durationH: number; options: string[] } | null) => void;
}) {
  const [options, setOptions] = useState<string[]>(value?.options ?? ['', '']);
  const [durationH, setDurationH] = useState(value?.durationH ?? 24);
  const canSave = options.filter((o) => o.trim()).length >= 2;

  return (
    <Sheet title="创建投票" onClose={onClose}>
      <ScrollView style={s.body}>
        {options.map((o, i) => (
          <View key={i} style={s.pollRow}>
            <TextInput
              value={o}
              onChangeText={(t) => setOptions((prev) => prev.map((x, j) => j === i ? t : x))}
              placeholder={`选项 ${i + 1}`}
              placeholderTextColor={colors.mutedForeground}
              style={s.pollInput}
            />
            {options.length > 2 ? (
              <Pressable onPress={() => setOptions((prev) => prev.filter((_, j) => j !== i))} hitSlop={8}>
                <X size={18} color={colors.mutedForeground} />
              </Pressable>
            ) : null}
          </View>
        ))}
        <Pressable onPress={() => setOptions((prev) => [...prev, ''])} style={s.addRow}>
          <Text style={s.addText}>+ 添加选项</Text>
        </Pressable>
        <Text style={s.section}>时长</Text>
        <View style={s.durations}>
          {[1, 24, 72, 168].map((h) => (
            <Pressable key={h} onPress={() => setDurationH(h)} style={[s.chip, durationH === h && s.chipOn]}>
              <Text style={[s.chipText, durationH === h && s.chipTextOn]}>{h === 1 ? '1 小时' : h === 24 ? '1 天' : h === 72 ? '3 天' : '7 天'}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
      <View style={s.footer}>
        {value ? <Pressable onPress={() => onChange(null)}><Text style={s.footerMuted}>移除投票</Text></Pressable> : <View />}
        <Pressable
          disabled={!canSave}
          onPress={() => onChange({ durationH, options: options.map((o) => o.trim()).filter(Boolean) })}
          style={[s.smallBtn, !canSave && s.smallBtnOff]}>
          <Text style={s.smallBtnText}>完成</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

/* ---------------- 4. 引用帖子 ---------------- */
export function QuotePicker({ onPick, onClose }: SheetProps & { onPick: (post: PostItem) => void }) {
  const { height: winH } = useWindowDimensions();
  const [tab, setTab] = useState<'saved' | 'liked' | 'mine'>('saved');
  const [items, setItems] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [bodyH, setBodyH] = useState<number>(320);
  const cacheRef = useRef<Partial<Record<'saved' | 'liked' | 'mine', PostItem[]>>>({});
  const contentRef = useRef<any>(null);
  const contentAnim = useRef(new Animated.Value(1)).current;
  const reduceMotion =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    const cached = cacheRef.current[tab];
    if (cached) {
      setItems(cached);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    api.get<PostItem[]>(`/api/posts/candidates?tab=${tab}&limit=50`)
      .then((r) => {
        const list = r ?? [];
        cacheRef.current[tab] = list;
        if (alive) setItems(list);
      })
      .catch(() => {
        if (alive) setItems([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [tab]);

  // 内容就绪后同步测真实高度 + 轻淡入微位移，配合顶部锁死避免整个弹窗上下抖动
  useLayoutEffect(() => {
    if (loading) return;
    if (Platform.OS === 'web') {
      const el = contentRef.current as HTMLElement | null;
      if (el && typeof el.scrollHeight === 'number') {
        const next = Math.min(440, Math.max(140, Math.ceil(el.scrollHeight)));
        setBodyH((prev) => (prev === next ? prev : next));
      }
    }
    contentAnim.stopAnimation();
    if (reduceMotion) {
      contentAnim.setValue(1);
    } else {
      contentAnim.setValue(0);
      Animated.timing(contentAnim, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
  }, [items, loading, tab, contentAnim, reduceMotion]);

  const scrollBody = (
    <ScrollView style={s.quoteScroll} contentContainerStyle={s.quoteScrollContent}>
      <Animated.View
        style={{
          opacity: loading ? 0.5 : contentAnim,
          transform: reduceMotion
            ? undefined
            : [{ translateY: contentAnim.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }],
        }}>
        <View
          ref={contentRef}
          style={!loading && items.length === 0 ? s.bodyEmpty : s.quoteInner}>
          {loading && items.length === 0 ? <ActivityIndicator color={colors.foreground} /> : null}
          {items.map((p) => (
            <Pressable key={p.id} onPress={() => onPick(p)} style={s.postRow}>
              <Text style={s.postAuthor}>{p.author.name} <Text style={s.postHandle}>@{p.author.handle}</Text></Text>
              <Text style={s.postBody} numberOfLines={2}>{p.body}</Text>
            </Pressable>
          ))}
          {!loading && items.length === 0 ? (
            <Text style={s.empty}>
              {tab === 'saved' ? '你收藏的帖子会显示在这里。' : tab === 'liked' ? '你点赞的帖子会显示在这里。' : '你还没有发过帖子。'}
            </Text>
          ) : null}
        </View>
      </Animated.View>
    </ScrollView>
  );

  return (
    <Sheet
      title="选择要引用的帖子"
      onClose={onClose}
      center
      narrow
      topOffset={Math.max(48, Math.round(winH * 0.22))}>
      <View style={s.tabs}>
        {([['saved', '已收藏'], ['liked', '已点赞'], ['mine', '你的帖子']] as const).map(([k, label]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={[s.tab, tab === k && s.tabOn]}>
            <Text style={[s.tabText, tab === k && s.tabTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {Platform.OS === 'web'
        ? createElement('div', {
            style: {
              height: `${bodyH}px`,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              contain: 'layout paint',
              willChange: reduceMotion ? 'auto' : 'height',
              transition: reduceMotion ? 'none' : 'height 260ms cubic-bezier(0.2, 0.9, 0.25, 1)',
            },
          }, scrollBody)
        : (
          <View style={s.quoteBodyWrap}>{scrollBody}</View>
        )}
    </Sheet>
  );
}

/* ---------------- 5. 音乐选择器 ---------------- */
export function MusicPicker({ onPick, onClose }: SheetProps & { onPick: (track: TrackBrief) => void }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<TrackBrief[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(() => {
      api.get<Paged<TrackBrief>>(`/api/tracks?size=50${q.trim() ? `&keyword=${encodeURIComponent(q.trim())}` : ''}`)
        .then((r) => setItems(r.list ?? []))
        .catch(() => setItems([]))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  return (
    <Sheet title="添加音乐" onClose={onClose}>
      <View style={s.searchRow}>
        <Search size={17} color={colors.mutedForeground} />
        <TextInput value={q} onChangeText={setQ} placeholder="搜索歌曲" placeholderTextColor={colors.mutedForeground} style={s.search} />
      </View>
      <Text style={s.section}>{q.trim() ? '搜索结果' : '热门'}</Text>
      <ScrollView style={s.body}>
        {loading ? <ActivityIndicator color={colors.foreground} /> : null}
        {items.map((t) => (
          <Pressable key={t.id} onPress={() => onPick(t)} style={s.trackRow}>
            <View style={s.cover} />
            <View style={s.trackMeta}>
              <Text style={s.trackTitle}>{t.title}</Text>
              <Text style={s.trackSub}>{t.durationSec ?? 0}s · {t.bpm ?? '-'} BPM</Text>
            </View>
            <Music2 size={18} color={colors.mutedForeground} />
          </Pressable>
        ))}
        {!loading && items.length === 0 ? <Text style={s.empty}>没有找到歌曲</Text> : null}
      </ScrollView>
    </Sheet>
  );
}

/* ---------------- 6. 地点：省/市选择 + 浏览器精确定位 ---------------- */
export function PlacePicker({ value, onChange, onClose }: SheetProps & {
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  const [mode, setMode] = useState<'region' | 'gps'>('region');
  const [gps, setGps] = useState('');

  const locate = () => {
    if (!navigator.geolocation) { setGps('浏览器不支持定位'); return; }
    setGps('定位中…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const text = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;
        setGps(text);
        onChange(text);
      },
      () => setGps('定位失败，请检查权限'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <Sheet
      title="添加地点"
      onClose={onClose}
      center
      right={<Pressable onPress={onClose} hitSlop={8}><Text style={s.headAction}>完成</Text></Pressable>}>
      <View style={s.tabs}>
        <Pressable onPress={() => setMode('region')} style={[s.tab, mode === 'region' && s.tabOn]}>
          <Text style={[s.tabText, mode === 'region' && s.tabTextOn]}>选择城市</Text>
        </Pressable>
        <Pressable onPress={() => setMode('gps')} style={[s.tab, mode === 'gps' && s.tabOn]}>
          <Text style={[s.tabText, mode === 'gps' && s.tabTextOn]}>精确定位</Text>
        </Pressable>
      </View>
      <ScrollView style={[s.body, { height: 440, maxHeight: 440 }]}>
        {mode === 'region' ? (
          <RegionPicker value={value} onChange={onChange} />
        ) : (
          <>
            <Pressable onPress={locate} style={s.locateBtn}>
              <MapPin size={18} color={colors.foreground} />
              <Text style={s.bottomText}>获取当前位置</Text>
            </Pressable>
            <Text style={s.gpsText}>{gps || '用设备 GPS 获取当前经纬度'}</Text>
          </>
        )}
      </ScrollView>
    </Sheet>
  );
}

/** 用户多选弹层：合作者 / 不可见名单共用，搜索 + 多选，点「完成」一次性回写 */
function UserPickerSheet({ title, value, onChange, onClose }: SheetProps & {
  title: string;
  value: { id: number; name: string; hue: number; avatar?: string | null }[];
  onChange: (v: { id: number; name: string; hue: number; avatar?: string | null }[]) => void;
}) {
  const [q, setQ] = useState('');
  const [list, setList] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState(value);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => {
      setLoading(true);
      // 合作者 / 不可见名单：最近聊天优先，其次我关注的人，再按粉丝数
      api.get<UserProfile[]>('/api/users/collaborators', { q, limit: 24 })
        .then((r) => { if (alive) setList(Array.isArray(r) ? r : []); })
        .catch(() => { if (alive) setList([]); })
        .finally(() => { if (alive) setLoading(false); });
    };
    /* 首次打开（q 为空）立刻请求，不白等 200ms 才出列表；只有输入搜索关键字才防抖 */
    const timer = q ? setTimeout(load, 200) : null;
    if (!timer) load();
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [q]);

  /* 进出动画：先播 180ms 收起，再真正卸载，避免硬切 */
  const closeWith = (commit?: () => void) => {
    if (closing) return;
    setClosing(true);
    setTimeout(() => { commit?.(); onClose(); }, 180);
  };

  const toggle = (u: UserProfile) => {
    setSel((prev) => (
      prev.some((p) => p.id === u.id)
        ? prev.filter((p) => p.id !== u.id)
        : [...prev, { id: u.id, name: u.name, hue: u.hue ?? 0, avatar: u.avatar }]
    ));
  };

  return (
    <Sheet
      title={title}
      onClose={() => closeWith()}
      center
      narrow
      subAnimated
      closing={closing}
      modalAnim="none"
      right={<Pressable onPress={() => closeWith(() => onChange(sel))} hitSlop={8}><Text style={s.headAction}>完成</Text></Pressable>}>
      <View style={s.collabSearch}>
        <Search size={15} color={colors.mutedForeground} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="搜索用户"
          placeholderTextColor={colors.mutedForeground}
          style={s.collabInput}
        />
      </View>
      <ScrollView style={s.collabList} keyboardShouldPersistTaps="handled">
        {loading ? (
          <View style={s.collabLoading}><ActivityIndicator color={colors.mutedForeground} /></View>
        ) : (
          list.map((u) => {
            const on = sel.some((p) => p.id === u.id);
            return (
              <Pressable key={u.id} onPress={() => toggle(u)} style={s.collabRow}>
                <Avatar name={u.name} hue={u.hue ?? 0} avatar={u.avatar} size={32} />
                <Text style={s.collabName} numberOfLines={1}>{u.name}</Text>
                <View style={[s.collabCheck, on && s.collabCheckOn]}>
                  {on ? <Check size={13} color={colors.background} strokeWidth={3} /> : null}
                </View>
              </Pressable>
            );
          })
        )}
        {!loading && !list.length ? <Text style={s.empty}>没有找到用户</Text> : null}
      </ScrollView>
    </Sheet>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  overlayCenter: { justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.35)' },
  backdrop: { position: 'absolute', inset: 0 },
  sheet: { maxHeight: '82%', backgroundColor: colors.card, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingBottom: 10 },
  /* 居中面板：参照 INS 创建新帖子，720 宽适配全高度 + 小圆角 + 淡描边 */
  sheetCenter: { width: 720, maxWidth: '100%', maxHeight: '92%', borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, paddingBottom: 0, overflow: 'hidden' },
  sheetNarrow: { width: 420, maxHeight: 560 },
  sheetWide: { width: 1060 },
  /* 发布栏：左侧大图固定 720（sheet 宽度动画时图片列恒定不重排）+ 右侧表单（内容 translateX 滑入） */
  /* 发布/裁剪双面板常驻同一 Modal：两层绝对定位叠放、高度随视口适配，切换只改 opacity（不触发 layout、不丢合成层）。 */
  persistStack: { position: 'relative', width: 1060 },
  persistLayer: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  /* 裁剪层与发布层图片列同宽 720：切层时图片尺寸/裁切位置完全一致，不会跳一下 */
  persistCropLayer: { width: 720 },
  persistPublishLayer: { width: 1060 },
  /* 隐藏层用 0.001 而不是 0：opacity:0 会被浏览器跳过绘制，切到可见那一帧才首次栅格化图片
     （表现为展开瞬间图片区白/黑一下）；0.001 肉眼不可见但保持绘制，纹理始终就绪。
     只改 opacity（GPU 合成）+ pointerEvents 屏蔽交互，不用 display/visibility（触发 layout/paint）。 */
  persistHidden: { opacity: 0.001, pointerEvents: 'none' as any },
  publishBody: { flexDirection: 'row', height: 680 },
  publishPreview: { width: 720, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' },
  /* 横向轨道：所有图并排，翻页只改 translateX（合成层，不重排不解码）；宽度由内联样式按张数给。
     alignSelf flex-start 必须：父容器 alignItems center 会把超宽轨道居中，导致整体偏移半张图 */
  publishTrack: { flexDirection: 'row', height: '100%', alignSelf: 'flex-start' },
  publishSlide: { width: 720, height: '100%', overflow: 'hidden' },
  publishImageWrap: { width: '100%', height: '100%' },
  publishImage: { width: '100%', height: '100%' },
  publishPager: { position: 'absolute', bottom: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  pagerBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
  pagerBtnOff: { opacity: 0.35 },
  pagerText: { color: '#ffffff', fontSize: 12.5 },
  /* 发布栏裁剪容器：宽度恒定 340，flex 布局稳定（图片列不会被挤压）；内容用 translateX 滑入滑出 */
  publishPanelClip: { width: 340, overflow: 'hidden' },
  publishPanel: { width: 340, borderLeftWidth: 1, borderLeftColor: colors.border },
  pubPanelInner: { paddingBottom: 28 },
  pubComposer: { paddingTop: 16, paddingHorizontal: 18, position: 'relative' },
  publishUser: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  publishUserName: { color: colors.foreground, fontSize: 14, fontWeight: '600' },
  publishInput: { minHeight: 140, marginTop: 14, color: colors.foreground, fontSize: 14, textAlignVertical: 'top', outlineStyle: 'none' as any },
  pubFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  pubIconBtn: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  publishCountInline: { color: colors.mutedForeground, fontSize: 12 },
  emojiPanel: {
    position: 'absolute', left: 18, right: 18, bottom: 62, padding: 8, borderRadius: 14,
    backgroundColor: colors.elevated, flexDirection: 'row', flexWrap: 'wrap', zIndex: 30,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 16px 40px rgba(0,0,0,0.55)' } as any) : { elevation: 10 }),
  },
  emojiCell: { width: '12.5%', height: 36, alignItems: 'center', justifyContent: 'center' },
  emojiText: { fontSize: 21 },
  pubList: { paddingHorizontal: 18 },
  pubRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  pubRowText: { flex: 1, fontSize: 14, color: colors.foreground },
  pubRowMuted: { color: colors.mutedForeground },
  pubRowStrong: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.foreground },
  pubBlock: { paddingVertical: 8 },
  pubHint: { marginTop: 3, fontSize: 12, lineHeight: 17, color: colors.mutedForeground },
  pubLink: { color: colors.foreground, textDecorationLine: 'underline' },
  pubSectionHead: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pubSectionTitle: { fontSize: 14, fontWeight: '600', color: colors.foreground },
  schBox: { paddingTop: 4, paddingBottom: 12, gap: 8 },
  schLabel: { fontSize: 12, color: colors.mutedForeground },
  schDays: { flexDirection: 'row', gap: 8, paddingRight: 6 },
  schChip: {
    height: 32, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.accent,
    alignItems: 'center', justifyContent: 'center',
  },
  schChipOn: { backgroundColor: colors.foreground },
  schChipText: { fontSize: 12.5, fontWeight: '600', color: colors.mutedForeground },
  schChipTextOn: { color: colors.background },
  schHours: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  schHour: {
    /* 每行 5 个（17.5% + 6 gap ≈ 290 < 304），整行对齐、不会出现半截胶囊 */
    width: '17.5%', height: 32, borderRadius: 999, backgroundColor: colors.accent,
    alignItems: 'center', justifyContent: 'center',
  },
  schHourOn: { backgroundColor: colors.foreground },
  schHourText: { fontSize: 12.5, fontWeight: '600', color: colors.mutedForeground },
  schHourTextOn: { color: colors.background },
  visMenuRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  visCount: { color: colors.mutedForeground, fontSize: 12.5 },
  pubSwTrack: { width: 40, height: 23, borderRadius: 12, backgroundColor: colors.switchTrack, justifyContent: 'center', padding: 2 },
  pubSwTrackOn: { backgroundColor: colors.primary },
  pubSwThumb: { width: 19, height: 19, borderRadius: 10, backgroundColor: colors.switchThumb },
  pubSwThumbOn: { alignSelf: 'flex-end', backgroundColor: colors.primaryForeground },
  collabSearch: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 20, marginTop: 12, marginBottom: 6,
    height: 38, borderRadius: 10, backgroundColor: colors.input, paddingHorizontal: 12,
  },
  collabInput: { flex: 1, color: colors.foreground, fontSize: 13.5, outlineStyle: 'none' as any },
  collabList: { maxHeight: 340, flexGrow: 0 },
  collabLoading: { height: 160, alignItems: 'center', justifyContent: 'center' },
  collabRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 9 },
  collabName: { flex: 1, color: colors.foreground, fontSize: 14 },
  collabCheck: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  collabCheckOn: { backgroundColor: colors.foreground, borderColor: colors.foreground },
  publishError: { marginTop: 14, marginBottom: 8, color: colors.destructive, fontSize: 12.5 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border },
  headRight: { minWidth: 20, alignItems: 'flex-end' },
  headAction: { fontSize: 14.5, fontWeight: '600', color: colors.foreground },
  title: { fontSize: 16, fontWeight: '700', color: colors.foreground },
  body: { paddingHorizontal: 20, minHeight: 120, maxHeight: 440 },
  bodyEmpty: { minHeight: 320, justifyContent: 'center' },
  quoteBodyWrap: { overflow: 'hidden', minHeight: 140, maxHeight: 440 },
  quoteScroll: { flex: 1, paddingHorizontal: 20 },
  quoteScrollContent: { flexGrow: 1 },
  quoteInner: { paddingBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingVertical: 14 },
  stickerCell: { width: 72, height: 72, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  stickerImg: { width: 60, height: 60, resizeMode: 'contain' },
  empty: { paddingVertical: 40, textAlign: 'center', color: colors.mutedForeground, fontSize: 13 },
  error: { color: colors.destructive, fontSize: 12, paddingHorizontal: 20, paddingBottom: 8 },
  bottomBtn: { marginHorizontal: 20, height: 46, borderRadius: radius.full, backgroundColor: colors.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  bottomText: { fontSize: 14, fontWeight: '600', color: colors.foreground },
  pollRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 6 },
  pollInput: { flex: 1, height: 46, borderRadius: 12, backgroundColor: colors.accent, paddingHorizontal: 14, color: colors.foreground, fontSize: 14.5, borderWidth: 1, borderColor: colors.border },
  addRow: { paddingVertical: 14, alignItems: 'center' },
  addText: { fontSize: 13.5, color: colors.mutedForeground },
  section: { fontSize: 13, fontWeight: '600', color: colors.mutedForeground, marginTop: 16, marginBottom: 10 },
  durations: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { height: 34, paddingHorizontal: 16, borderRadius: 999, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.foreground },
  chipText: { fontSize: 13, color: colors.mutedForeground },
  chipTextOn: { color: colors.background, fontWeight: '700' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 12 },
  footerMuted: { fontSize: 13, color: colors.mutedForeground },
  smallBtn: { height: 34, paddingHorizontal: 20, borderRadius: 8, backgroundColor: colors.foreground, alignItems: 'center', justifyContent: 'center' },
  smallBtnOff: { backgroundColor: colors.accent },
  smallBtnText: { fontSize: 13.5, fontWeight: '600', color: colors.background },
  tabs: { flexDirection: 'row', marginHorizontal: 20, marginBottom: 8, backgroundColor: colors.accent, borderRadius: radius.lg, padding: 3 },
  tab: {
    flex: 1,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    ...(Platform.OS === 'web' ? ({ userSelect: 'none', cursor: 'pointer', transition: 'background-color 160ms ease' } as any) : null),
  },
  tabOn: { backgroundColor: colors.foreground },
  tabText: { fontSize: 13.5, fontWeight: '600', color: colors.mutedForeground },
  tabTextOn: { color: colors.background, fontWeight: '700' },
  postRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  postAuthor: { fontSize: 13.5, fontWeight: '700', color: colors.foreground },
  postHandle: { fontWeight: '400', color: colors.mutedForeground },
  postBody: { marginTop: 4, fontSize: 13, color: colors.mutedForeground },
  searchRow: { height: 44, marginHorizontal: 20, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.accent, flexDirection: 'row', alignItems: 'center', gap: 10 },
  search: { flex: 1, fontSize: 14, color: colors.foreground },
  trackRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  cover: { width: 46, height: 46, borderRadius: 8, backgroundColor: colors.accent },
  trackMeta: { flex: 1 },
  trackTitle: { fontSize: 14, fontWeight: '600', color: colors.foreground },
  trackSub: { fontSize: 12, color: colors.mutedForeground, marginTop: 3 },
  locateBtn: { height: 48, borderRadius: 14, backgroundColor: colors.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  gpsText: { marginTop: 16, fontSize: 13, color: colors.mutedForeground, textAlign: 'center' },
  /* 图片上传面板：高度随 stageH 自适应（不用 flex:1 避免 flexBasis:0% 折叠高度），内部留白四边完整 */
  imagePanel: { width: '100%' },
  imageDropWrap: { flex: 1, padding: 14 },
  dropZone: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: 10, backgroundColor: colors.accent },
  dropIcons: { flexDirection: 'row', alignItems: 'center' },
  dropIconBox: { width: 46, height: 46, borderRadius: 10, borderWidth: 1.5, borderColor: colors.mutedForeground, alignItems: 'center', justifyContent: 'center' },
  dropText: { fontSize: 14, fontWeight: '600', color: colors.foreground },
  /* 裁剪页：深色画布，图片可拖动，左下按钮展开比例菜单 */
  cropCanvas: { width: '100%', height: '100%', position: 'relative', overflow: 'hidden', backgroundColor: '#121212' },
  cropLoading: { height: 540, alignItems: 'center', justifyContent: 'center' },
  cropDim: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.55)' },
  cropFrameLine: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(255,255,255,0.95)' },
  ratioDock: { position: 'absolute', left: 14, bottom: 14, alignItems: 'flex-start', zIndex: 10 },
  toolDock: { position: 'absolute', left: 14, bottom: 14, alignItems: 'flex-start', zIndex: 20 },
  toolRow: { flexDirection: 'row', gap: 8 },
  menuPop: { position: 'absolute', bottom: 42, left: 0, transformOrigin: 'bottom left' as any, zIndex: 22 },
  zoomMenu: { alignItems: 'center' },
  videoThumb: { overflow: 'hidden', backgroundColor: '#000' },
  videoBadge: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  zoomSliderTrack: { width: 112, height: 24, borderRadius: 12, backgroundColor: 'rgba(28,28,28,0.92)', position: 'relative', cursor: 'pointer', userSelect: 'none', touchAction: 'none' } as any,
  zoomSliderTrackPressed: { backgroundColor: 'rgba(44,44,44,0.95)', cursor: 'grabbing' } as any,
  zoomSliderRail: { position: 'absolute', left: 14, right: 14, top: 11, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.35)' },
  zoomSliderFill: { position: 'absolute', left: 14, top: 11, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.95)' },
  zoomSliderKnob: { position: 'absolute', top: 6, width: 12, height: 12, borderRadius: 6, backgroundColor: '#ffffff', marginLeft: -6, transform: [{ scale: 1 }], transition: 'transform 120ms ease' } as any,
  zoomSliderKnobPressed: { transform: [{ scale: 1.45 }], shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 3 } as any,
  /* 右下角缩略图条（INS 同款） */
  cropDockWrap: { position: 'absolute', right: 14, bottom: 14, alignItems: 'flex-end', zIndex: 10 },
  thumbsOpenBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(20,20,20,0.88)', alignItems: 'center', justifyContent: 'center' },
  cropDock: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(20,20,20,0.88)', borderRadius: 16, padding: 10 },
  thumbRow: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(20,20,20,0.85)', borderRadius: 10, padding: 6 },
  thumbBox: { width: 56, height: 56, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.accent },
  thumbActive: { borderWidth: 2, borderColor: '#ffffff' },
  thumbDim: { position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.55)' },
  thumbImg: { width: '100%', height: '100%' },
  thumbX: { position: 'absolute', right: 3, top: 3, width: 16, height: 16, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.72)', alignItems: 'center', justifyContent: 'center' },
  thumbAdd: { width: 56, height: 56, borderRadius: 10, backgroundColor: 'rgba(60,60,60,0.88)', alignItems: 'center', justifyContent: 'center' },
  dockBar: { position: 'absolute', right: 14, bottom: 14, left: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', zIndex: 10 },
  cropError: { position: 'absolute', left: 14, bottom: 96, fontSize: 12.5, color: '#ff8b8b', zIndex: 10 },
  ratioBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  ratioMenu: { borderRadius: 10, backgroundColor: 'rgba(28,28,28,0.96)', borderWidth: 1, borderColor: colors.border, paddingVertical: 4, width: 96 },
  ratioItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 7, marginHorizontal: 4, borderRadius: 7 },
  ratioItemOn: { backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.foreground },
  ratioLabel: { fontSize: 12.5, color: colors.mutedForeground },
  ratioLabelOn: { color: colors.foreground, fontWeight: '700' },
  ratioGlyph: { width: 16, borderWidth: 1.5, borderColor: colors.mutedForeground, borderRadius: 2 },
  ratioGlyphRaw: { height: 16, width: 16 },
  ratioGlyphOn: { borderColor: colors.foreground },
  /* 主按钮：米白底深色字，不用酸性绿 */
  pickBtn: { height: 32, paddingHorizontal: 16, borderRadius: 7, backgroundColor: colors.foreground, alignItems: 'center', justifyContent: 'center' },
  pickBtnText: { fontSize: 13, fontWeight: '600', color: colors.background },
});
