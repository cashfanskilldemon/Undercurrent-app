import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react-native';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyView, ErrorView } from '@/components/feedback';
import { PluginCard, PluginDetailModal } from '@/components/plugin-card';
import { UploadPluginModal } from '@/components/upload-plugin-modal';
import { colors, radius, space, type } from '@/constants/theme';
import type { Meta, Paged, PluginItem } from '@/lib/types';
import { useBreakpoint } from '@/lib/use-breakpoint';
import { useResource } from '@/lib/use-paged';

type SortKey = 'downloads' | 'rating' | 'free';

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'downloads', label: '热门下载' },
  { key: 'rating', label: '评分最高' },
  { key: 'free', label: '免费优先' },
];

/**
 * 插件库（参照 Plugin Vault 宽屏多列卡片排布 + Undercurrent 纯黑白设计系统）：
 * - 顶部标题栏 + 统计胶囊 + 搜索框 + 快捷回到「全部资源」
 * - 精选推荐（默认展开，4 张高分热门）
 * - 分类合集折叠区（音频插件 / 采样与预设，默认收起）
 * - 全部资源（分类胶囊 + 排序切换 + 自适应 4 列 CSS Grid + Subgrid 行对齐）
 */
export default function PluginsScreen() {
  const insets = useSafeAreaInsets();
  const { id: paramId } = useLocalSearchParams<{ id?: string }>();
  const { wide, width } = useBreakpoint();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const openedParamRef = useRef<string | null>(null);

  const [category, setCategory] = useState('全部');
  const [sort, setSort] = useState<SortKey>('downloads');
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<PluginItem | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  const [openFeatured, setOpenFeatured] = useState(true);
  const [openInstruments, setOpenInstruments] = useState(false);
  const [openPacks, setOpenPacks] = useState(false);
  const [allSectionY, setAllSectionY] = useState(0);

  const meta = useResource<Meta>('/api/meta');
  const res = useResource<Paged<PluginItem>>('/api/plugins?page=1&size=100');

  const items = res.data?.list ?? [];

  useEffect(() => {
    const pid = Number(paramId ?? 0);
    if (!pid || !items.length || openedParamRef.current === String(pid)) return;
    const hit = items.find((p) => p.id === pid);
    if (hit) {
      openedParamRef.current = String(pid);
      setSelected(hit);
    }
  }, [paramId, items]);
  const categories = useMemo(
    () => ['全部', ...(meta.data?.categories ?? []).filter((c) => c !== '全部')],
    [meta.data?.categories],
  );

  // 精选推荐：按评分与下载综合排序取前 4 个
  const featured = useMemo(() => {
    return [...items]
      .sort((a, b) => b.rating * 10000 + b.downloads - (a.rating * 10000 + a.downloads))
      .slice(0, 4);
  }, [items]);

  // 分类折叠组：效果/合成/鼓机 vs 采样/预设
  const instrumentPlugins = useMemo(
    () => items.filter((p) => p.category === '效果器' || p.category === '合成器' || p.category === '鼓机'),
    [items],
  );
  const packPlugins = useMemo(
    () => items.filter((p) => p.category === '采样包' || p.category === '预设包'),
    [items],
  );

  // 全部资源过滤 + 排序
  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const base = items.filter((p) => {
      if (category !== '全部' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.maker.name.toLowerCase().includes(q) ||
        (p.tagline ?? '').toLowerCase().includes(q) ||
        p.formats.some((f) => f.toLowerCase().includes(q))
      );
    });
    return [...base].sort((a, b) => {
      if (sort === 'rating') return b.rating - a.rating || b.downloads - a.downloads;
      if (sort === 'free') {
        const af = a.price <= 0 ? 0 : 1;
        const bf = b.price <= 0 ? 0 : 1;
        return af - bf || a.price - b.price || b.downloads - a.downloads;
      }
      return b.downloads - a.downloads;
    });
  }, [items, category, keyword, sort]);

  const jumpToAll = () => {
    setCategory('全部');
    setKeyword('');
    scrollRef.current?.scrollTo({ y: Math.max(0, allSectionY - 12), animated: true });
  };

  if (res.error && !items.length) {
    return <ErrorView message={res.error} onRetry={res.reload} />;
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={res.loading && items.length > 0}
            onRefresh={res.reload}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.elevated}
          />
        }
        contentContainerStyle={[
          styles.content,
          { paddingTop: wide ? (width < 1700 ? 60 : 22) : insets.top + 12, paddingBottom: insets.bottom + 40 },
        ]}>
        {/* 顶栏 */}
        <View style={styles.topBar}>
          <View style={styles.titleGroup}>
            <Text style={styles.pageTitle}>插件库</Text>
            {items.length > 0 ? (
              <View style={styles.metaPill}>
                <Text style={styles.metaPillText}>
                  {items.length} 个资源 · {Math.max(1, categories.length - 1)} 个分类
                </Text>
              </View>
            ) : null}
          </View>

          <View style={[styles.topActions, !wide && styles.topActionsCompact]}>
            <View style={[styles.searchBox, !wide && styles.searchBoxCompact]}>
              <Search size={14} strokeWidth={2} color={colors.mutedForeground} />
              <TextInput
                testID="uc-plugin-search"
                value={keyword}
                onChangeText={setKeyword}
                placeholder="搜索插件、作者或格式…"
                placeholderTextColor={colors.mutedForeground}
                style={styles.searchInput}
              />
              {keyword ? (
                <Pressable onPress={() => setKeyword('')} hitSlop={6}>
                  <X size={14} strokeWidth={2} color={colors.mutedForeground} />
                </Pressable>
              ) : null}
            </View>
            <Pressable
              testID="uc-plugin-upload-btn"
              onPress={() => setUploadOpen(true)}
              style={({ pressed }) => [styles.topBtn, styles.topBtnPrimary, pressed && styles.pressed]}>
              <Text style={[styles.topBtnText, styles.topBtnTextPrimary]}>上传插件</Text>
            </Pressable>
            <Pressable
              testID="uc-plugin-all-btn"
              onPress={jumpToAll}
              style={({ pressed }) => [styles.topBtn, pressed && styles.pressed]}>
              <Text style={styles.topBtnText}>全部资源</Text>
            </Pressable>
          </View>
        </View>

        {/* Section 1: 精选推荐（仅无搜索关键字时展示） */}
        {!keyword.trim() && featured.length > 0 ? (
          <CollapsiblePanel
            title="精选推荐"
            count={featured.length}
            open={openFeatured}
            onToggle={() => setOpenFeatured((v) => !v)}
            testID="uc-plugin-sec-featured">
            <PluginGrid plugins={featured} onSelect={setSelected} />
          </CollapsiblePanel>
        ) : null}

        {/* Section 2: 分类合集折叠条 */}
        {!keyword.trim() && instrumentPlugins.length > 0 ? (
          <CollapsiblePanel
            title="音频插件"
            count={instrumentPlugins.length}
            open={openInstruments}
            onToggle={() => setOpenInstruments((v) => !v)}
            testID="uc-plugin-sec-instruments">
            <PluginGrid plugins={instrumentPlugins} onSelect={setSelected} />
          </CollapsiblePanel>
        ) : null}

        {!keyword.trim() && packPlugins.length > 0 ? (
          <CollapsiblePanel
            title="采样 / 预设包"
            count={packPlugins.length}
            open={openPacks}
            onToggle={() => setOpenPacks((v) => !v)}
            testID="uc-plugin-sec-packs">
            <PluginGrid plugins={packPlugins} onSelect={setSelected} />
          </CollapsiblePanel>
        ) : null}

        {/* Section 3: 全部资源 + 筛选与排序 */}
        <View
          onLayout={(e) => setAllSectionY(e.nativeEvent.layout.y)}
          style={styles.allSection}>
          <View style={styles.allHeader}>
            <View style={styles.secTitleRow}>
              <View style={styles.secDot} />
              <Text style={styles.secTitle}>全部资源</Text>
              <Text style={styles.secCount}>{filtered.length} 个</Text>
            </View>

            <View style={styles.sortRow}>
              {SORTS.map((s) => {
                const active = sort === s.key;
                return (
                  <Pressable
                    key={s.key}
                    testID={`uc-plugin-sort-${s.key}`}
                    onPress={() => setSort(s.key)}
                    style={[styles.sortPill, active && styles.sortPillActive]}>
                    <Text style={[styles.sortText, active && styles.sortTextActive]}>
                      {s.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.catFilterRow}>
            {categories.map((cat) => {
              const active = cat === category;
              return (
                <Pressable
                  key={cat}
                  testID={`uc-plugin-cat-${cat}`}
                  onPress={() => setCategory(cat)}
                  style={[styles.catPill, active && styles.catPillActive]}>
                  <Text style={[styles.catText, active && styles.catTextActive]}>{cat}</Text>
                </Pressable>
              );
            })}
          </View>

          {filtered.length > 0 ? (
            <PluginGrid plugins={filtered} onSelect={setSelected} />
          ) : res.loading ? null : (
            <EmptyView text="没有找到匹配的插件" />
          )}
        </View>
      </ScrollView>

      <UploadPluginModal
        visible={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onCreated={(plugin) => {
          setCategory('全部');
          setKeyword('');
          res.reload();
          setSelected(plugin);
        }}
      />

      <PluginDetailModal
        plugin={selected}
        onClose={() => setSelected(null)}
        onDeleted={() => res.reload()}
        onUpdated={(next) => {
          setSelected(next);
          res.reload();
        }}
        onPrev={
          selected && filtered.length > 1
            ? () => {
                const idx = filtered.findIndex((p) => p.id === selected.id);
                const list = idx >= 0 ? filtered : items;
                const cur = list.findIndex((p) => p.id === selected.id);
                if (cur >= 0) setSelected(list[(cur - 1 + list.length) % list.length]);
              }
            : undefined
        }
        onNext={
          selected && filtered.length > 1
            ? () => {
                const idx = filtered.findIndex((p) => p.id === selected.id);
                const list = idx >= 0 ? filtered : items;
                const cur = list.findIndex((p) => p.id === selected.id);
                if (cur >= 0) setSelected(list[(cur + 1) % list.length]);
              }
            : undefined
        }
      />
    </View>
  );
}

/** 可折叠面板容器（参照 Plugin Vault 分组框） */
function CollapsiblePanel({
  title,
  count,
  open,
  onToggle,
  testID,
  children,
}: {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  testID: string;
  children: React.ReactNode;
}) {
  return (
    <View testID={testID} style={styles.panel}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={styles.panelHead}>
        <View style={styles.secTitleRow}>
          <View style={styles.secDot} />
          <Text style={styles.secTitle}>{title}</Text>
          <Text style={styles.secCount}>{count} 个</Text>
        </View>

        <View style={styles.toggleBadge}>
          <Text style={styles.toggleBadgeText}>{open ? '收起' : '展开'}</Text>
          <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
            <ChevronDown size={13} strokeWidth={2.2} color={colors.mutedForeground} />
          </View>
        </View>
      </Pressable>

      {open ? <View style={styles.panelBody}>{children}</View> : null}
    </View>
  );
}

/** Web 走 CSS Grid + Subgrid 4 列自适应；原生端走两列弹性换行 */
function PluginGrid({
  plugins,
  onSelect,
}: {
  plugins: PluginItem[];
  onSelect: (p: PluginItem) => void;
}) {
  return (
    <View testID="uc-plugin-grid" style={styles.grid}>
      {plugins.map((item) => (
        <PluginCard key={item.id} plugin={item} onPress={onSelect} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: space.lg, gap: space.lg },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  titleGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pageTitle: { ...type.display, fontSize: 22, color: colors.strong, letterSpacing: 1 },
  metaPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  metaPillText: { fontSize: 12, color: colors.mutedForeground, fontWeight: '500' },

  topActions: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', maxWidth: '100%' },
  topActionsCompact: { width: '100%', justifyContent: 'flex-start' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 36,
    minWidth: 220,
    maxWidth: '100%',
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchBoxCompact: { width: '100%', minWidth: 0 },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: colors.foreground,
    paddingVertical: 0,
  },
  topBtn: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  topBtnText: { fontSize: 13, fontWeight: '600', color: colors.strong },
  /* 上传插件：纯黑白主按钮（白底黑字），和「全部资源」次级描边按钮区分 */
  topBtnPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  topBtnTextPrimary: { color: colors.primaryForeground },
  pressed: { opacity: 0.72 },

  panel: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    padding: 16,
    gap: 14,
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  panelBody: { width: '100%' },
  secTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  secDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  secTitle: { fontSize: 15.5, fontWeight: '700', color: colors.strong },
  secCount: { fontSize: 13, color: colors.mutedForeground, fontWeight: '500' },
  toggleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  toggleBadgeText: { fontSize: 12, fontWeight: '600', color: colors.mutedForeground },

  allSection: { gap: 14, paddingTop: 4 },
  allHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  sortRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sortPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: 'transparent',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  sortPillActive: { backgroundColor: colors.elevated, borderColor: colors.borderStrong },
  sortText: { fontSize: 12, color: colors.mutedForeground, fontWeight: '500' },
  sortTextActive: { color: colors.strong, fontWeight: '600' },

  catFilterRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  catPill: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  catPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  catText: { fontSize: 13, fontWeight: '500', color: colors.mutedForeground },
  catTextActive: { color: colors.primaryForeground, fontWeight: '600' },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
});
