import { Check, Pencil, Search, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import REGIONS from '@/constants/data/china-regions.json';
import { colors } from '@/constants/theme';

/**
 * 省→市两级选择（数据来自国家统计局，见 constants/data/china-regions.json）。
 * value 存「省 市」拼接，如「四川省 成都市」；只选到省也可以。
 * 选完市即回传；底部「其他城市」切到手动填写，适合列表里没有的城市名。
 */
const PROVINCES = Object.keys(REGIONS) as string[];

type Step = 0 | 1; // 省 / 市

export function RegionPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  // 从已有值反推已选路径；兼容旧的单城市值（如「成都」）和三级值，不匹配就从省开始选
  const initial = (value ?? '').split(/\s+/).filter(Boolean);
  const initialProvince = PROVINCES.includes(initial[0]) ? initial[0] : null;
  const initialCity = initialProvince && (REGIONS[initialProvince as keyof typeof REGIONS] as Record<string, string[]>)[initial[1]] ? initial[1] : null;
  const [province, setProvince] = useState<string | null>(initialProvince);
  const [city, setCity] = useState<string | null>(initialCity);
  const [step, setStep] = useState<Step>(0);
  const [query, setQuery] = useState('');
  const [manual, setManual] = useState(false);
  const [manualText, setManualText] = useState(value ?? '');

  const cities = useMemo(() => (province ? Object.keys(REGIONS[province as keyof typeof REGIONS]) : []), [province]);
  const options = step === 0 ? PROVINCES : cities;
  const keyword = query.trim();
  const list = keyword ? options.filter((o) => o.includes(keyword)) : options;

  const choose = (name: string) => {
    if (step === 0) {
      setProvince(name);
      setCity(null);
      onChange(name);
      setStep(1);
    } else {
      setCity(name);
      onChange(`${province ?? ''} ${name}`.trim());
    }
    setQuery('');
  };

  const crumb = (label: string, val: string | null, at: Step) => (
    <Pressable
      onPress={() => {
        setManual(false);
        setStep(at);
        setQuery('');
      }}
      style={(s: any) => [styles.crumb, step === at && !manual && styles.crumbOn, s.hovered && styles.crumbHover]}>
      <Text style={[styles.crumbText, step === at && !manual && styles.crumbTextOn]} numberOfLines={1}>
        {val ?? label}
      </Text>
    </Pressable>
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.crumbs}>
        {crumb('省', province, 0)}
        {crumb('市', city, 1)}
      </View>

      {manual ? (
        <>
          <View style={styles.searchRow}>
            <Pencil size={16} strokeWidth={2.2} color={colors.mutedForeground} />
            <TextInput
              value={manualText}
              onChangeText={setManualText}
              placeholder="输入城市名"
              placeholderTextColor={colors.mutedForeground}
              autoCorrect={false}
              autoFocus
              testID="region-manual-input"
              style={styles.search}
              onBlur={() => {
                if (manualText.trim()) onChange(manualText.trim());
              }}
            />
            {manualText ? (
              <Pressable onPress={() => setManualText('')} hitSlop={10}>
                <X size={15} color={colors.mutedForeground} />
              </Pressable>
            ) : null}
          </View>
        </>
      ) : (
        <>
          <View style={styles.searchRow}>
            <Search size={16} strokeWidth={2.2} color={colors.mutedForeground} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={step === 0 ? '搜索省份' : '搜索城市'}
              placeholderTextColor={colors.mutedForeground}
              autoCorrect={false}
              testID="region-search-input"
              style={styles.search}
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} hitSlop={10}>
                <X size={15} color={colors.mutedForeground} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false} testID="region-option-list">
            {list.map((name) => {
              const selected = step === 0 ? province === name : city === name;
              return (
                <Pressable
                  key={name}
                  onPress={() => choose(name)}
                  testID={`region-option-${name}`}
                  style={(s: any) => [styles.row, s.hovered && styles.rowHover, selected && styles.rowOn]}>
                  <Text style={[styles.rowText, selected && styles.rowTextOn]}>{name}</Text>
                  {selected ? <Check size={16} color={colors.foreground} strokeWidth={2.2} /> : null}
                </Pressable>
              );
            })}
            {list.length === 0 ? <Text style={styles.empty}>没有匹配项</Text> : null}
          </ScrollView>
        </>
      )}

      <Pressable
        onPress={() => setManual((v) => !v)}
        testID="region-other-city"
        style={styles.other}>
        <Text style={styles.otherText}>{manual ? '从列表选择' : '其他城市'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%' },
  crumbs: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  crumb: {
    flex: 1,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crumbHover: { backgroundColor: colors.input },
  crumbOn: { backgroundColor: colors.foreground },
  crumbText: { fontSize: 13.5, fontWeight: '600', color: colors.mutedForeground },
  crumbTextOn: { color: colors.background },
  searchRow: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  search: { flex: 1, fontSize: 14.5, color: colors.foreground },
  list: { maxHeight: 230, marginTop: 10 },
  row: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowHover: { backgroundColor: colors.accent },
  rowOn: { backgroundColor: colors.accent },
  rowText: { fontSize: 14.5, color: colors.foreground },
  rowTextOn: { fontWeight: '700' },
  empty: { paddingVertical: 24, textAlign: 'center', fontSize: 13, color: colors.mutedForeground },
  other: { alignSelf: 'center', paddingVertical: 14, paddingHorizontal: 20 },
  otherText: { fontSize: 13, color: colors.mutedForeground },
});
