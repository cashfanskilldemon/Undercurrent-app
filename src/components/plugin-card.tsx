import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Check, ChevronLeft, ChevronRight, Copy, Download, Flag, Pencil, Star, Trash2, X } from 'lucide-react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { Avatar } from '@/components/avatar';
import { EditPluginModal } from '@/components/edit-modals';
import { confirmDanger, ReportModal } from '@/components/moderation-modals';
import { colors, hueColor, radius, space, type } from '@/constants/theme';
import { API_BASE, api } from '@/lib/api';
import { formatCount, formatPrice } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { PluginItem } from '@/lib/types';
import { useBreakpoint } from '@/lib/use-breakpoint';

const OS_LABEL: Record<string, string> = {
  Win: 'Windows',
  Mac: 'macOS',
  Linux: 'Linux',
};

let coverSeq = 0;

/** 插件模拟面板封面（16:10）：按流派类型生成硬件/波形/步进器矢量图，右上角系统胶囊 + 左下角分类胶囊 */
export function PluginCover({
  plugin,
  height,
  rounded = true,
  hideOverlays = false,
}: {
  plugin: PluginItem;
  height?: number;
  rounded?: boolean;
  hideOverlays?: boolean;
}) {
  const [gradId] = useState(() => `pc-g-${plugin.id}-${++coverSeq}`);
  const bgDark = hueColor(plugin.hue, 26, 12);
  const bgMid = hueColor(plugin.hue, 34, 22);
  const accent = hueColor(plugin.hue, 48, 58);
  const accentSoft = hueColor(plugin.hue, 38, 40);
  const knobCount = Math.min(Math.max(plugin.knobs || 3, 2), 6);
  const cat = plugin.category || '插件';

  return (
    <View
      testID="uc-plugin-cover"
      style={[
        styles.coverWrap,
        height ? { height } : styles.coverAspect,
        !rounded && { borderRadius: 0 },
      ]}>
      <View testID="uc-plugin-art" style={StyleSheet.absoluteFill}>
        {plugin.cover ? (
          <Image
            source={{ uri: plugin.cover.startsWith('http') ? plugin.cover : `${API_BASE}${plugin.cover}` }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
          />
        ) : (
        <Svg width="100%" height="100%" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={bgMid} />
              <Stop offset="1" stopColor={bgDark} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="320" height="200" fill={`url(#${gradId})`} />

          {/* 背景微网格 */}
          {[40, 80, 120, 160].map((y) => (
            <Line key={`hy-${y}`} x1="0" y1={y} x2="320" y2={y} stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
          ))}
          {[64, 128, 192, 256].map((x) => (
            <Line key={`vx-${x}`} x1={x} y1="0" x2={x} y2="200" stroke="rgba(255,255,255,0.04)" strokeWidth="1" />
          ))}

          {/* 按分类渲染专业音频视觉面板 */}
          {cat === '采样包' ? (
            <>
              {Array.from({ length: 28 }).map((_, i) => {
                const h = 18 + Math.abs(Math.sin(i * 0.65 + plugin.id)) * 78;
                return (
                  <Rect
                    key={i}
                    x={22 + i * 10}
                    y={100 - h / 2}
                    width="5"
                    height={h}
                    rx="2.5"
                    fill={i % 3 === 0 ? accent : accentSoft}
                    opacity={0.85}
                  />
                );
              })}
            </>
          ) : cat === '鼓机' ? (
            <>
              {Array.from({ length: 8 }).map((_, i) => {
                const col = i % 4;
                const row = Math.floor(i / 4);
                const lit = (i + plugin.id) % 3 === 0;
                return (
                  <Rect
                    key={i}
                    x={36 + col * 64}
                    y={48 + row * 52}
                    width="52"
                    height="40"
                    rx="6"
                    fill={lit ? accent : 'rgba(255,255,255,0.08)'}
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth="1"
                    opacity={lit ? 0.9 : 1}
                  />
                );
              })}
            </>
          ) : cat === '合成器' || cat === '预设包' ? (
            <>
              <Path
                d="M 16 112 Q 56 42 96 106 T 176 98 T 256 108 T 304 82"
                fill="none"
                stroke={accent}
                strokeWidth="2.5"
                opacity="0.92"
              />
              <Path
                d="M 16 124 Q 68 156 120 112 T 224 128 T 304 106"
                fill="none"
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="1.5"
              />
              {Array.from({ length: Math.min(knobCount, 5) }).map((_, i) => {
                const cx = 56 + i * 52;
                return (
                  <Circle
                    key={i}
                    cx={cx}
                    cy="150"
                    r="11"
                    fill="rgba(12,12,12,0.72)"
                    stroke={accentSoft}
                    strokeWidth="2"
                  />
                );
              })}
            </>
          ) : (
            <>
              <Path
                d="M 16 116 C 64 116, 82 54, 134 54 C 186 54, 212 126, 260 118 C 282 114, 294 98, 304 94"
                fill="none"
                stroke={accent}
                strokeWidth="2.6"
                opacity="0.92"
              />
              <Circle cx="134" cy="54" r="5" fill="#ffffff" opacity="0.9" />
              <Circle cx="242" cy="119" r="4" fill={accent} />
              {Array.from({ length: Math.min(knobCount, 4) }).map((_, i) => {
                const cx = 64 + i * 64;
                return (
                  <Circle
                    key={i}
                    cx={cx}
                    cy="152"
                    r="12"
                    fill="rgba(12,12,12,0.72)"
                    stroke={accentSoft}
                    strokeWidth="2"
                  />
                );
              })}
            </>
          )}
        </Svg>
        )}
      </View>

      {/* 右上角系统徽章 */}
      {!hideOverlays && plugin.os?.length ? (
        <View style={styles.osRow}>
          {plugin.os.slice(0, 3).map((os) => (
            <View key={os} style={styles.coverBadge}>
              <Text style={styles.coverBadgeText}>{OS_LABEL[os] ?? os}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* 左下角分类徽章 */}
      {!hideOverlays && plugin.category ? (
        <View style={styles.catBadgeWrap}>
          <View style={styles.coverBadge}>
            <Text style={styles.coverBadgeText}>{plugin.category}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** 参照 Plugin Vault 排布的四段式插件卡片（媒体 / 标题作者 / 描述标签 / 格式与规格底栏） */
export function PluginCard({
  plugin,
  onPress,
}: {
  plugin: PluginItem;
  onPress?: (plugin: PluginItem) => void;
}) {
  const formats = plugin.formats ?? [];
  const visibleFormats = formats.slice(0, 3);
  const extraFormats = Math.max(0, formats.length - visibleFormats.length);
  const free = plugin.price <= 0;

  return (
    <Pressable
      testID="uc-plugin-card"
      accessibilityRole="button"
      onPress={() => onPress?.(plugin)}
      style={({ pressed }) => [styles.card, pressed && Platform.OS !== 'web' && styles.pressed]}>
      {/* Region 1: Cover */}
      <View style={styles.regionMedia}>
        <PluginCover plugin={plugin} />
      </View>

      {/* Region 2: Header (Name + Maker) */}
      <View style={styles.regionHeader}>
        <Text style={styles.name} numberOfLines={1}>
          {plugin.name}
        </Text>
        <Text style={styles.maker} numberOfLines={1}>
          {plugin.maker.name}
        </Text>
      </View>

      {/* Region 3: Content (Tagline + Price/Category chip) */}
      <View style={styles.regionBody}>
        {plugin.tagline ? (
          <Text style={styles.tagline} numberOfLines={2}>
            {plugin.tagline}
          </Text>
        ) : null}
        <View style={styles.tagRow}>
          <View style={[styles.tagPill, free && styles.tagPillFree]}>
            <Text style={[styles.tagText, free && styles.tagTextFree]}>
              {formatPrice(plugin.price)}
            </Text>
          </View>
          <View style={styles.ratingInline}>
            <Star size={11} strokeWidth={2} color={colors.strong} fill={colors.strong} />
            <Text style={styles.ratingNum}>{plugin.rating.toFixed(1)}</Text>
            <Text style={styles.downloadNum}>· {formatCount(plugin.downloads)}</Text>
          </View>
        </View>
      </View>

      {/* Region 4: Footer (Formats + File Size) */}
      <View style={styles.regionFooter}>
        <View style={styles.formatRow}>
          {visibleFormats.map((fmt) => (
            <View key={fmt} style={styles.formatPill}>
              <Text style={styles.formatText}>{fmt}</Text>
            </View>
          ))}
          {extraFormats > 0 ? (
            <View style={styles.formatPill}>
              <Text style={styles.formatText}>+{extraFormats}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.sizeText} numberOfLines={1}>
          {plugin.size || ''}
        </Text>
      </View>
    </Pressable>
  );
}

const formatDate = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`;
};

/**
 * 插件详情分栏弹窗（参照 INS 详情分栏 + Plugin Vault 右侧资源信息栏）：
 * - 左侧：满幅插件主面板封面展示
 * - 右侧：作者顶栏 + 可滚动插件介绍与资源信息表 + 右下固定「下载」主按钮
 */
export function PluginDetailModal({
  plugin,
  onClose,
  onPrev,
  onNext,
  onDeleted,
  onUpdated,
}: {
  plugin: PluginItem | null;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onDeleted?: (id: number) => void;
  onUpdated?: (plugin: PluginItem) => void;
}) {
  const router = useRouter();
  const { userId } = useSession();
  const { width, height } = useBreakpoint();
  const isSplit = Platform.OS === 'web' ? width >= 780 : false;
  const [imgIdx, setImgIdx] = useState(0);
  const [imgMeta, setImgMeta] = useState<{ uri: string; ratio: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const gallery = plugin?.covers?.length ? plugin.covers : plugin?.cover ? [plugin.cover] : [];
  const safeIdx = Math.min(imgIdx, Math.max(0, gallery.length - 1));
  const activeCover = gallery[safeIdx] ?? null;
  const coverUri = activeCover
    ? activeCover.startsWith('http')
      ? activeCover
      : `${API_BASE}${activeCover}`
    : null;
  const rawRatio = coverUri && imgMeta?.uri === coverUri ? imgMeta.ratio : 16 / 10;
  const aspect = Math.min(3.2, Math.max(0.45, rawRatio));

  // 随图片真实比例计算弹窗宽高（右栏固定 390px，左栏在可视边界内贴合图片比例）
  const RIGHT_W = 390;
  const maxModalW = Math.min(width - 144, 1280);
  const maxModalH = Math.min(Math.round(height * 0.88), 760);
  const minSplitH = Math.min(480, maxModalH);
  const maxLeftW = Math.max(320, maxModalW - RIGHT_W);
  const fitByHeight = maxLeftW / maxModalH > aspect;
  const leftW = fitByHeight ? Math.round(maxModalH * aspect) : maxLeftW;
  const leftH = fitByHeight ? maxModalH : Math.round(maxLeftW / aspect);
  const modalH = Math.max(minSplitH, leftH);
  const modalW = leftW + RIGHT_W;

  useEffect(() => {
    setImgIdx(0);
    setCopied(false);
    setDownloaded(false);
  }, [plugin?.id]);

  useEffect(() => {
    if (!plugin || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && onPrev) onPrev();
      else if (e.key === 'ArrowRight' && onNext) onNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [plugin, onClose, onPrev, onNext]);

  if (!plugin) return null;

  const copyLink = () => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(`${window.location.origin}/plugins?id=${plugin.id}`).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const triggerDownload = () => {
    if (!plugin?.filePath) return;
    api.post(`/api/plugins/${plugin.id}/download`).catch(() => {});
    const isExternal = plugin.filePath.startsWith('http');
    const url = isExternal ? plugin.filePath : `${API_BASE}${plugin.filePath}`;
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const a = document.createElement('a');
      a.href = url;
      if (isExternal) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      } else {
        a.download = plugin.fileName || plugin.name;
      }
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } else {
      Linking.openURL(url).catch(() => {});
      return;
    }
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2600);
  };

  const infoRows: { label: string; value: string }[] = [
    { label: '厂商 / 作者', value: plugin.maker.name },
    { label: '分类', value: plugin.category || '—' },
    { label: '版本', value: plugin.version ? `v${plugin.version}` : '—' },
    { label: '文件大小', value: plugin.size || '—' },
    { label: '插件格式', value: plugin.formats?.join(' / ') || '—' },
    { label: '支持平台', value: plugin.os?.map((o) => OS_LABEL[o] ?? o).join(' / ') || '—' },
    { label: '评分与评价', value: `★ ${plugin.rating.toFixed(1)} · ${plugin.reviews} 条评价` },
    { label: '累计下载', value: `${formatCount(plugin.downloads)} 次` },
    { label: '更新日期', value: formatDate(plugin.updatedAt) },
  ];

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <Pressable
        testID="uc-plugin-modal-backdrop"
        style={[styles.modalBackdrop, isSplit && styles.modalBackdropSplit]}
        onPress={onClose}>
        {/* 弹窗外右上角关闭按钮（参照 INS） */}
        <Pressable
          testID="uc-plugin-modal-close"
          style={styles.modalOuterClose}
          onPress={onClose}
          accessibilityLabel="关闭详情">
          <X size={20} strokeWidth={2.2} color="#ffffff" />
        </Pressable>

        {/* 左右切插件箭头（可选，始终停在弹窗外侧留白区） */}
        {isSplit && onPrev ? (
          <Pressable
            testID="uc-plugin-modal-prev"
            style={[styles.modalSideArrow, styles.modalSideLeft]}
            onPress={(e) => {
              e.stopPropagation();
              onPrev();
            }}
            accessibilityLabel="上一个插件">
            <ChevronLeft size={22} strokeWidth={2.2} color="#ffffff" />
          </Pressable>
        ) : null}
        {isSplit && onNext ? (
          <Pressable
            testID="uc-plugin-modal-next"
            style={[styles.modalSideArrow, styles.modalSideRight]}
            onPress={(e) => {
              e.stopPropagation();
              onNext();
            }}
            accessibilityLabel="下一个插件">
            <ChevronRight size={22} strokeWidth={2.2} color="#ffffff" />
          </Pressable>
        ) : null}

        <Pressable
          testID="uc-plugin-modal"
          style={[
            styles.modalCard,
            isSplit ? [styles.modalSplit, { width: modalW, height: modalH }] : styles.modalStack,
          ]}
          onPress={(e) => e.stopPropagation()}>
          {/* 左侧：插件封面窗口随图片真实比例自适应 */}
          <View
            testID="uc-plugin-modal-media"
            style={[
              styles.modalLeft,
              isSplit ? { width: leftW, height: modalH } : [styles.modalLeftStack, { aspectRatio: aspect }],
            ]}>
            {coverUri ? (
              <Image
                source={{ uri: coverUri }}
                style={styles.fullBleedCover}
                resizeMode="contain"
                onLoad={(e: any) => {
                  const w = e?.nativeEvent?.source?.width || e?.nativeEvent?.target?.naturalWidth;
                  const h = e?.nativeEvent?.source?.height || e?.nativeEvent?.target?.naturalHeight;
                  if (w > 0 && h > 0) setImgMeta({ uri: coverUri, ratio: w / h });
                }}
              />
            ) : (
              <View style={styles.fullBleedSvg}>
                <PluginCover
                  plugin={plugin}
                  rounded={false}
                  hideOverlays
                  height={isSplit ? modalH : undefined}
                />
              </View>
            )}

            {/* 多图时才显示切换箭头与指示点 */}
            {gallery.length > 1 ? (
              <>
                <Pressable
                  testID="uc-plugin-modal-img-prev"
                  style={[styles.imgArrow, styles.imgArrowLeft]}
                  onPress={() => setImgIdx((i) => (i - 1 + gallery.length) % gallery.length)}
                  accessibilityLabel="上一张图片">
                  <ChevronLeft size={16} strokeWidth={2.2} color="#ffffff" />
                </Pressable>
                <Pressable
                  testID="uc-plugin-modal-img-next"
                  style={[styles.imgArrow, styles.imgArrowRight]}
                  onPress={() => setImgIdx((i) => (i + 1) % gallery.length)}
                  accessibilityLabel="下一张图片">
                  <ChevronRight size={16} strokeWidth={2.2} color="#ffffff" />
                </Pressable>
                <View style={styles.imgDots}>
                  {gallery.map((u, i) => (
                    <Pressable
                      key={`${u}-${i}`}
                      onPress={() => setImgIdx(i)}
                      style={[styles.imgDot, safeIdx === i && styles.imgDotActive]}
                    />
                  ))}
                </View>
              </>
            ) : null}
          </View>

          {/* 右侧：插件信息 + 右下下载操作栏 */}
          <View
            testID="uc-plugin-modal-info"
            style={[styles.modalRight, isSplit ? styles.modalRightSplit : styles.modalRightStack]}>
            {/* 右侧顶栏：作者头像 + 名字（可跳主页） + 删除（仅本人） + 复制链接 */}
            <View style={styles.modalRightHead}>
              <Pressable
                onPress={() => {
                  onClose();
                  router.push(`/u/${plugin.maker.handle}`);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                <Avatar
                  name={plugin.maker.name}
                  hue={plugin.maker.hue}
                  avatar={plugin.maker.avatar}
                  size={32}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.modalMakerName} numberOfLines={1}>
                    {plugin.maker.name}
                  </Text>
                  <Text style={styles.modalMakerHandle} numberOfLines={1}>
                    @{plugin.maker.handle}
                  </Text>
                </View>
              </Pressable>
              {userId != null && plugin.maker.id === userId ? (
                <>
                  <Pressable
                    onPress={() => setEditOpen(true)}
                    style={styles.headIconBtn}
                    accessibilityLabel="编辑插件">
                    <Pencil size={15} strokeWidth={2} color={colors.mutedForeground} />
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      confirmDanger('删除插件', `确定删除「${plugin.name}」吗？删除后无法恢复。`, async () => {
                        try {
                          await api.delete(`/api/plugins/${plugin.id}`);
                          onClose();
                          onDeleted?.(plugin.id);
                        } catch {
                          // 静默
                        }
                      })
                    }
                    style={styles.headIconBtn}
                    accessibilityLabel="删除插件">
                    <Trash2 size={15} strokeWidth={2} color={colors.mutedForeground} />
                  </Pressable>
                </>
              ) : (
                <Pressable
                  onPress={() => setReportOpen(true)}
                  style={styles.headIconBtn}
                  accessibilityLabel="举报插件">
                  <Flag size={15} strokeWidth={2} color={colors.mutedForeground} />
                </Pressable>
              )}
              <Pressable
                onPress={copyLink}
                style={styles.headIconBtn}
                accessibilityLabel="复制插件链接">
                {copied ? (
                  <Check size={15} strokeWidth={2.2} color={colors.strong} />
                ) : (
                  <Copy size={15} strokeWidth={2} color={colors.mutedForeground} />
                )}
              </Pressable>
              {!isSplit ? (
                <Pressable onPress={onClose} style={styles.headIconBtn} accessibilityLabel="关闭">
                  <X size={16} strokeWidth={2} color={colors.mutedForeground} />
                </Pressable>
              ) : null}
            </View>

            {/* 右侧滚动区：插件标题、介绍、资源信息表、格式标签 */}
            <ScrollView
              testID="uc-plugin-modal-scroll"
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              showsVerticalScrollIndicator={false}>
              <View style={styles.modalTitleRow}>
                <Text style={styles.modalTitle}>{plugin.name}</Text>
                <View style={[styles.tagPill, plugin.price <= 0 && styles.tagPillFree]}>
                  <Text style={[styles.tagText, plugin.price <= 0 && styles.tagTextFree]}>
                    {formatPrice(plugin.price)}
                  </Text>
                </View>
              </View>

              <Text style={styles.modalDesc}>
                {plugin.description || plugin.tagline || '暂无详细介绍'}
              </Text>

              {/* 资源信息表（参照 Plugin Vault 右栏） */}
              <View style={styles.infoBox}>
                <Text style={styles.infoBoxTitle}>资源信息</Text>
                {infoRows.map((row, idx) => (
                  <View
                    key={row.label}
                    style={[
                      styles.infoRow,
                      idx === infoRows.length - 1 && { borderBottomWidth: 0 },
                    ]}>
                    <Text style={styles.infoLabel}>{row.label}</Text>
                    <Text style={styles.infoValue} numberOfLines={1}>
                      {row.value}
                    </Text>
                  </View>
                ))}
              </View>

              {/* 标签与格式胶囊 */}
              <View style={styles.modalTagWrap}>
                {plugin.category ? (
                  <View style={styles.formatPill}>
                    <Text style={styles.formatText}>{plugin.category}</Text>
                  </View>
                ) : null}
                {(plugin.formats ?? []).map((f) => (
                  <View key={f} style={styles.formatPill}>
                    <Text style={styles.formatText}>{f}</Text>
                  </View>
                ))}
              </View>
            </ScrollView>

            {/* 右侧底栏：左侧价格/体积摘要 + 右下角「下载」按钮 */}
            <View style={styles.modalFooter}>
              <View style={{ flex: 1 }}>
                {downloaded ? (
                  <Text style={styles.downloadHint} numberOfLines={1}>
                    已开始下载 {plugin.name}
                    {plugin.size ? ` (${plugin.size})` : ''}
                  </Text>
                ) : copied ? (
                  <Text style={styles.downloadHint} numberOfLines={1}>
                    已复制插件链接
                  </Text>
                ) : !plugin.filePath ? (
                  <Text style={styles.footerMeta} numberOfLines={1}>
                    暂无下载资源
                  </Text>
                ) : (
                  <>
                    <Text style={styles.footerPrice}>{formatPrice(plugin.price)}</Text>
                    <Text style={styles.footerMeta} numberOfLines={1}>
                      {[plugin.version ? `v${plugin.version}` : null, plugin.size]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </>
                )}
              </View>

              <Pressable
                testID="uc-plugin-download-btn"
                accessibilityRole="button"
                disabled={!plugin.filePath}
                onPress={triggerDownload}
                style={({ pressed }) => [
                  styles.downloadBtn,
                  !plugin.filePath && { opacity: 0.4 },
                  pressed && Platform.OS !== 'web' && styles.pressed,
                ]}>
                {downloaded ? (
                  <Check size={15} strokeWidth={2.4} color={colors.primaryForeground} />
                ) : (
                  <Download size={15} strokeWidth={2.2} color={colors.primaryForeground} />
                )}
                <Text style={styles.downloadBtnText}>
                  {downloaded ? '已触发下载' : '下载'}
                </Text>
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Pressable>
      <EditPluginModal
        visible={editOpen}
        plugin={plugin}
        onClose={() => setEditOpen(false)}
        onSaved={(next) => onUpdated?.(next)}
      />
      <ReportModal
        visible={reportOpen}
        targetType="plugin"
        targetId={plugin.id}
        label="插件"
        onClose={() => setReportOpen(false)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  coverWrap: {
    width: '100%',
    borderRadius: radius.md,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: colors.elevated,
  },
  coverAspect: {
    aspectRatio: 16 / 10,
  },
  osRow: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    gap: 4,
  },
  catBadgeWrap: {
    position: 'absolute',
    bottom: 8,
    left: 8,
  },
  coverBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: 'rgba(10, 10, 10, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  coverBadgeText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    color: '#ffffff',
  },

  card: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    padding: 12,
    gap: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : { width: '100%' }),
  },
  pressed: { opacity: 0.78 },

  regionMedia: { width: '100%' },
  regionHeader: { gap: 2, paddingHorizontal: 2 },
  name: { fontSize: 15.5, lineHeight: 21, fontWeight: '700', color: colors.strong },
  maker: { fontSize: 13, lineHeight: 18, fontWeight: '500', color: colors.mutedForeground },

  regionBody: { gap: 10, paddingHorizontal: 2, justifyContent: 'space-between' },
  tagline: { fontSize: 13, lineHeight: 19, color: colors.foreground, opacity: 0.85 },
  tagRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  tagPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  tagPillFree: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  tagText: { fontSize: 11.5, lineHeight: 15, fontWeight: '600', color: colors.foreground },
  tagTextFree: { color: colors.primaryForeground },
  ratingInline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingNum: { ...type.num, fontSize: 12, fontWeight: '600', color: colors.strong },
  downloadNum: { ...type.num, fontSize: 12, color: colors.mutedForeground },

  regionFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 10,
    paddingHorizontal: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  formatRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap', flex: 1 },
  formatPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  formatText: { fontSize: 10.5, lineHeight: 14, fontWeight: '500', color: colors.mutedForeground },
  sizeText: { ...type.num, fontSize: 11.5, color: colors.mutedForeground },

  /* 分栏详情弹窗（参照 INS 帖子窗 + Plugin Vault 右栏信息 + 右下下载） */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
  },
  modalBackdropSplit: {
    paddingHorizontal: 72,
  },
  modalOuterClose: {
    position: 'absolute',
    top: 18,
    right: 22,
    width: 38,
    height: 38,
    borderRadius: 999,
    backgroundColor: 'rgba(28, 28, 30, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  modalSideArrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -20,
    width: 40,
    height: 40,
    borderRadius: 999,
    backgroundColor: 'rgba(28, 28, 30, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  modalSideLeft: { left: 16 },
  modalSideRight: { right: 16 },

  modalCard: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? ({ transition: 'width 180ms ease, height 180ms ease' } as any)
      : null),
  },
  modalSplit: {
    flexDirection: 'row',
  },
  modalStack: {
    flexDirection: 'column',
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
  },

  modalLeft: {
    backgroundColor: '#050505',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  modalLeftStack: {
    width: '100%',
  },
  fullBleedCover: {
    width: '100%',
    height: '100%',
  },
  fullBleedSvg: {
    width: '100%',
    height: '100%',
  },
  imgArrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -15,
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: 'rgba(18, 18, 20, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  imgArrowLeft: { left: 12 },
  imgArrowRight: { right: 12 },
  imgDots: {
    position: 'absolute',
    bottom: 12,
    flexDirection: 'row',
    gap: 6,
    zIndex: 3,
  },
  imgDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.36)',
  },
  imgDotActive: {
    backgroundColor: '#ffffff',
    width: 14,
  },

  modalRight: {
    backgroundColor: colors.card,
  },
  modalRightSplit: {
    width: 390,
    height: '100%',
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.border,
  },
  modalRightStack: {
    width: '100%',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },

  modalRightHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  modalMakerName: { fontSize: 14, fontWeight: '600', color: colors.strong },
  modalMakerHandle: { fontSize: 12, color: colors.mutedForeground },
  headIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.elevated,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },

  modalScroll: { flex: 1 },
  modalScrollContent: { padding: 16, gap: 11 },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  modalTitle: { fontSize: 19, lineHeight: 25, fontWeight: '700', color: colors.strong, flex: 1 },
  modalDesc: { fontSize: 13.5, lineHeight: 20, color: colors.foreground },

  infoBox: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.elevated,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  infoBoxTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.strong,
    marginBottom: 4,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6.5,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  infoLabel: { fontSize: 12.5, color: colors.mutedForeground },
  infoValue: { fontSize: 12.5, fontWeight: '600', color: colors.strong, flexShrink: 1, textAlign: 'right' },

  modalTagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },

  modalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.card,
  },
  footerPrice: { fontSize: 15, fontWeight: '700', color: colors.strong },
  footerMeta: { ...type.num, fontSize: 12, color: colors.mutedForeground, marginTop: 1 },
  downloadHint: { fontSize: 12.5, fontWeight: '600', color: colors.strong },
  downloadBtn: {
    height: 38,
    paddingHorizontal: 18,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  downloadBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.primaryForeground,
  },
});
