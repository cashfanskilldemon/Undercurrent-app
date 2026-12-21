import { useState } from 'react';
import { Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { X } from 'lucide-react-native';

import { colors, radius, space, type } from '@/constants/theme';
import { api, ApiError } from '@/lib/api';
import type { PluginItem } from '@/lib/types';

const CATEGORIES = ['合成器', '效果器', '鼓机', '采样包', '预设包'];
const FORMATS = ['VST3', 'AU', 'CLAP', 'VST2', 'AAX'];
const OS_LIST = ['Windows', 'macOS', 'Linux'];

/** 上传插件弹窗：字段对齐后端 CreatePluginRequest，提交后回调刷新列表 */
export function UploadPluginModal({
  visible,
  onClose,
  onCreated,
}: {
  visible: boolean;
  onClose: () => void;
  onCreated: (plugin: PluginItem) => void;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('效果器');
  const [price, setPrice] = useState('0');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [formats, setFormats] = useState<string[]>(['VST3', 'AU']);
  const [os, setOs] = useState<string[]>(['Windows', 'macOS']);
  const [version, setVersion] = useState('1.0.0');
  const [fileSize, setFileSize] = useState('');
  const [hue, setHue] = useState('122');
  const [knobs, setKnobs] = useState('4');
  const [busy, setBusy] = useState(false);

  const toggle = (list: string[], set: (v: string[]) => void, item: string) =>
    set(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  const reset = () => {
    setName(''); setCategory('效果器'); setPrice('0'); setTagline(''); setDescription('');
    setFormats(['VST3', 'AU']); setOs(['Windows', 'macOS']);
    setVersion('1.0.0'); setFileSize(''); setHue('122'); setKnobs('4');
  };

  const submit = async () => {
    const n = name.trim();
    if (!n) { Alert.alert('请填写插件名称'); return; }
    const priceNum = Number(price);
    if (!Number.isFinite(priceNum) || priceNum < 0) { Alert.alert('价格不能为负'); return; }
    setBusy(true);
    try {
      const created = await api.post<PluginItem>('/api/plugins', {
        name: n,
        category,
        price: priceNum,
        tagline: tagline.trim() || undefined,
        description: description.trim() || undefined,
        formats,
        os,
        version: version.trim() || undefined,
        fileSize: fileSize.trim() || undefined,
        hue: Number(hue) || 0,
        knobs: Number(knobs) || 0,
      });
      reset();
      onCreated(created);
      onClose();
      Alert.alert('上传成功', `「${created.name}」已加入插件库`);
    } catch (e) {
      Alert.alert('上传失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.head}>
            <Text style={styles.title}>上传插件</Text>
            <Pressable onPress={onClose} hitSlop={10} style={styles.close}>
              <X size={19} color={colors.foreground} strokeWidth={2} />
            </Pressable>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            <Field label="插件名称" required>
              <TextInput
                testID="uc-plugin-upload-name"
                value={name}
                onChangeText={setName}
                placeholder="如 Soul 灰烬"
                placeholderTextColor={colors.mutedForeground}
                style={styles.input}
              />
            </Field>

            <Field label="分类">
              <View style={styles.chipRow}>
                {CATEGORIES.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => setCategory(c)}
                    style={[styles.chip, category === c && styles.chipOn]}>
                    <Text style={[styles.chipText, category === c && styles.chipTextOn]}>{c}</Text>
                  </Pressable>
                ))}
              </View>
            </Field>

            <Field label="价格（0 = 免费）">
              <TextInput
                testID="uc-plugin-upload-price"
                value={price}
                onChangeText={setPrice}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.mutedForeground}
                style={styles.input}
              />
            </Field>

            <Field label="一句话简介">
              <TextInput
                testID="uc-plugin-upload-tagline"
                value={tagline}
                onChangeText={setTagline}
                placeholder="插件能做什么"
                placeholderTextColor={colors.mutedForeground}
                style={styles.input}
              />
            </Field>

            <Field label="详细描述">
              <TextInput
                testID="uc-plugin-upload-description"
                value={description}
                onChangeText={setDescription}
                placeholder="声音特色、使用场景…"
                placeholderTextColor={colors.mutedForeground}
                style={[styles.input, styles.textArea]}
                multiline
                numberOfLines={3}
              />
            </Field>

            <Field label="支持格式">
              <View style={styles.chipRow}>
                {FORMATS.map((f) => (
                  <Pressable
                    key={f}
                    onPress={() => toggle(formats, setFormats, f)}
                    style={[styles.chip, formats.includes(f) && styles.chipOn]}>
                    <Text style={[styles.chipText, formats.includes(f) && styles.chipTextOn]}>{f}</Text>
                  </Pressable>
                ))}
              </View>
            </Field>

            <Field label="支持系统">
              <View style={styles.chipRow}>
                {OS_LIST.map((o) => (
                  <Pressable
                    key={o}
                    onPress={() => toggle(os, setOs, o)}
                    style={[styles.chip, os.includes(o) && styles.chipOn]}>
                    <Text style={[styles.chipText, os.includes(o) && styles.chipTextOn]}>{o}</Text>
                  </Pressable>
                ))}
              </View>
            </Field>

            <View style={styles.row2}>
              <Field label="版本" style={styles.row2Field}>
                <TextInput
                  testID="uc-plugin-upload-version"
                  value={version}
                  onChangeText={setVersion}
                  placeholder="1.0.0"
                  placeholderTextColor={colors.mutedForeground}
                  style={styles.input}
                />
              </Field>
              <Field label="文件大小" style={styles.row2Field}>
                <TextInput
                  testID="uc-plugin-upload-size"
                  value={fileSize}
                  onChangeText={setFileSize}
                  placeholder="18.6 MB"
                  placeholderTextColor={colors.mutedForeground}
                  style={styles.input}
                />
              </Field>
            </View>

            <View style={styles.row2}>
              <Field label="封面色相 0-360" style={styles.row2Field}>
                <TextInput
                  testID="uc-plugin-upload-hue"
                  value={hue}
                  onChangeText={setHue}
                  keyboardType="number-pad"
                  placeholder="122"
                  placeholderTextColor={colors.mutedForeground}
                  style={styles.input}
                />
              </Field>
              <Field label="旋钮数量 0-8" style={styles.row2Field}>
                <TextInput
                  testID="uc-plugin-upload-knobs"
                  value={knobs}
                  onChangeText={setKnobs}
                  keyboardType="number-pad"
                  placeholder="4"
                  placeholderTextColor={colors.mutedForeground}
                  style={styles.input}
                />
              </Field>
            </View>
          </ScrollView>

          <Pressable
            testID="uc-plugin-upload-submit"
            onPress={submit}
            disabled={busy}
            style={[styles.submit, busy && { opacity: 0.6 }]}>
            <Text style={styles.submitText}>{busy ? '上传中…' : '确认上传'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function Field({ label, required, style, children }: { label: string; required?: boolean; style?: any; children: React.ReactNode }) {
  return (
    <View style={[styles.field, style]}>
      <Text style={styles.label}>{label}{required ? ' *' : ''}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.62)', padding: 20,
  },
  sheet: {
    width: 520, maxWidth: '100%', maxHeight: '88%',
    borderRadius: 20, backgroundColor: colors.elevated, overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 24px 64px rgba(0,0,0,0.55)' } as any) : null),
  },
  head: {
    height: 54, alignItems: 'center', justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.foreground },
  close: { position: 'absolute', right: 18, top: 17 },
  body: { paddingHorizontal: 22, paddingTop: 16 },
  field: { gap: 8, marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '600', color: colors.mutedForeground },
  input: {
    height: 40, paddingHorizontal: 12, borderRadius: 10,
    backgroundColor: colors.input, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, color: colors.foreground, fontSize: 14,
    outlineStyle: 'none' as any,
  },
  textArea: { height: 76, paddingTop: 10, textAlignVertical: 'top' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12, height: 32, borderRadius: radius.full,
    backgroundColor: colors.accent, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  chipOn: { backgroundColor: colors.foreground, borderColor: colors.foreground },
  chipText: { fontSize: 13, color: colors.mutedForeground },
  chipTextOn: { fontSize: 13, fontWeight: '700', color: colors.background },
  row2: { flexDirection: 'row', gap: 12 },
  row2Field: { flex: 1 },
  submit: {
    margin: 18, height: 42, borderRadius: 10,
    backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  submitText: { fontSize: 14, fontWeight: '700', color: colors.primaryForeground },
});
