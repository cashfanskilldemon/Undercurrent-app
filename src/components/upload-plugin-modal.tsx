import { createElement, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FileArchive, ImagePlus, Plus, RefreshCw, Trash2, X } from 'lucide-react-native';

import { colors, radius } from '@/constants/theme';
import { API_BASE, api, ApiError, getAuthToken } from '@/lib/api';
import { pickImageDataUrl, pickImageDataUrls } from '@/lib/image-upload';
import type { PluginItem } from '@/lib/types';

const CATEGORIES = ['合成器', '效果器', '鼓机', '采样包', '预设包'];
const FORMATS = ['VST3', 'AU', 'CLAP', 'VST2', 'AAX'];
const OS_LIST = ['Windows', 'macOS', 'Linux'];
const MAX_IMAGES = 9;

type UploadedImg = { path: string; preview: string };

const formatBytes = (bytes: number) => {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/** 上传插件弹窗：支持多图封面管理（删/换/设封面）、安装包删/重传、无价格栏 */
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
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [formats, setFormats] = useState<string[]>(['VST3', 'AU']);
  const [os, setOs] = useState<string[]>(['Windows', 'macOS']);
  const [version, setVersion] = useState('1.0.0');
  const [fileSize, setFileSize] = useState('');
  const [hue, setHue] = useState('122');
  const [knobs, setKnobs] = useState('4');
  const [images, setImages] = useState<UploadedImg[]>([]);
  const [filePath, setFilePath] = useState('');
  const [packageName, setPackageName] = useState('');
  const [packageSize, setPackageSize] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [replacingIdx, setReplacingIdx] = useState<number | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const fileInputRef = useRef<any>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (list: string[], set: (v: string[]) => void, item: string) =>
    set(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  const reset = () => {
    setName(''); setCategory('效果器'); setTagline(''); setDescription('');
    setFormats(['VST3', 'AU']); setOs(['Windows', 'macOS']);
    setVersion('1.0.0'); setFileSize(''); setHue('122'); setKnobs('4');
    setImages([]); setFilePath(''); setPackageName(''); setPackageSize('');
  };

  /** 多选添加图片 → 逐张上传 /api/plugins/upload-cover，首张自动作为封面 */
  const addImages = async () => {
    const remain = MAX_IMAGES - images.length;
    if (remain <= 0) return;
    const picked = await pickImageDataUrls();
    if (!picked.ok || !picked.items?.length) {
      if (picked.error) Alert.alert('选图失败', picked.error);
      return;
    }
    const batch = picked.items.slice(0, remain);
    if (picked.items.length > remain) {
      Alert.alert('提示', `最多上传 ${MAX_IMAGES} 张图片，已选取前 ${remain} 张`);
    }
    setUploadingCover(true);
    try {
      const added: UploadedImg[] = [];
      for (const item of batch) {
        const r = await api.post<{ path: string }>('/api/plugins/upload-cover', { data: item.dataUrl });
        added.push({ path: r.path, preview: item.dataUrl });
      }
      setImages((prev) => [...prev, ...added]);
    } catch (e) {
      Alert.alert('图片上传失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setUploadingCover(false);
    }
  };

  /** 替换指定槽位的单张图片 */
  const replaceImage = async (index: number) => {
    const picked = await pickImageDataUrl();
    if (!picked.ok || !picked.dataUrl) {
      if (picked.error) Alert.alert('选图失败', picked.error);
      return;
    }
    setReplacingIdx(index);
    try {
      const r = await api.post<{ path: string }>('/api/plugins/upload-cover', { data: picked.dataUrl });
      setImages((prev) => prev.map((it, i) => (i === index ? { path: r.path, preview: picked.dataUrl! } : it)));
    } catch (e) {
      Alert.alert('图片替换失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setReplacingIdx(null);
    }
  };

  const removeImage = (index: number) =>
    setImages((prev) => prev.filter((_, i) => i !== index));

  const setAsCover = (index: number) => {
    if (index <= 0) return;
    setImages((prev) => {
      const target = prev[index];
      if (!target) return prev;
      return [target, ...prev.filter((_, i) => i !== index)];
    });
  };

  /** 选插件包/安装包 → multipart 直传 → 存 path + 原始文件名 + 自动回填体积 */
  const pickPackage = async () => {
    const input = fileInputRef.current;
    if (!input) return;
    const file = input.files?.[0] as File | undefined;
    if (!file) return;
    const token = getAuthToken();
    if (!token) { Alert.alert('登录已失效，请重新登录'); return; }
    setUploadingFile(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch(`${API_BASE}/api/plugins/upload-file`, {
        method: 'POST',
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
        body: form,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.code !== 0) throw new Error(json?.message ?? '上传失败');
      const sizeStr = formatBytes(file.size);
      setFilePath(json.data.path);
      setPackageName(json.data.fileName || file.name);
      setPackageSize(sizeStr);
      if (sizeStr && !fileSize.trim()) setFileSize(sizeStr);
    } catch (e) {
      Alert.alert('文件上传失败', e instanceof Error ? e.message : '请稍后重试');
    } finally {
      setUploadingFile(false);
      input.value = '';
    }
  };

  const clearPackage = () => {
    setFilePath('');
    setPackageName('');
    setPackageSize('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const submit = async () => {
    const n = name.trim();
    if (!n) { Alert.alert('请填写插件名称'); return; }
    setBusy(true);
    try {
      const paths = images.map((i) => i.path);
      const created = await api.post<PluginItem>('/api/plugins', {
        name: n,
        category,
        price: 0,
        tagline: tagline.trim() || undefined,
        description: description.trim() || undefined,
        formats,
        os,
        version: version.trim() || undefined,
        fileSize: fileSize.trim() || undefined,
        cover: paths[0] || undefined,
        covers: paths.length ? paths : undefined,
        filePath: filePath || undefined,
        fileName: packageName || undefined,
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

  const isUploading = uploadingCover || uploadingFile || replacingIdx !== null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.head}>
            <Text style={styles.title}>上传插件</Text>
            <Pressable onPress={onClose} hitSlop={10} style={styles.close} accessibilityLabel="关闭">
              <X size={18} color={colors.foreground} strokeWidth={2} />
            </Pressable>
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
            {/* 多图封面与预览 */}
            <Field label={`封面与预览图（${images.length}/${MAX_IMAGES}）`}>
              {images.length === 0 ? (
                <Pressable
                  testID="uc-plugin-upload-cover"
                  onPress={addImages}
                  disabled={uploadingCover}
                  style={styles.uploadBox}>
                  {uploadingCover ? (
                    <ActivityIndicator color={colors.mutedForeground} />
                  ) : (
                    <>
                      <ImagePlus size={22} color={colors.mutedForeground} strokeWidth={1.7} />
                      <Text style={styles.uploadTitle}>点击添加图片（可多选，首张为封面）</Text>
                      <Text style={styles.uploadHint}>jpg / png / webp / gif，单张 ≤ 20MB</Text>
                    </>
                  )}
                </Pressable>
              ) : (
                <View style={styles.imgGrid}>
                  {images.map((item, idx) => (
                    <View key={`${item.path}-${idx}`} style={styles.imgTile}>
                      <Image source={{ uri: item.preview }} style={styles.imgThumb} resizeMode="cover" />
                      {replacingIdx === idx ? (
                        <View style={styles.imgLoading}>
                          <ActivityIndicator size="small" color="#ffffff" />
                        </View>
                      ) : null}

                      {idx === 0 ? (
                        <View style={styles.coverBadge}>
                          <Text style={styles.coverBadgeText}>封面</Text>
                        </View>
                      ) : (
                        <Pressable
                          onPress={() => setAsCover(idx)}
                          style={styles.setCoverBadge}
                          accessibilityLabel="设为封面">
                          <Text style={styles.setCoverBadgeText}>设为封面</Text>
                        </Pressable>
                      )}

                      <Pressable
                        testID={`uc-plugin-img-remove-${idx}`}
                        onPress={() => removeImage(idx)}
                        style={styles.imgRemoveBtn}
                        accessibilityLabel="删除图片">
                        <X size={13} color="#ffffff" strokeWidth={2.4} />
                      </Pressable>

                      <Pressable
                        testID={`uc-plugin-img-replace-${idx}`}
                        onPress={() => replaceImage(idx)}
                        disabled={replacingIdx !== null}
                        style={styles.imgReplaceBtn}
                        accessibilityLabel="重新上传">
                        <RefreshCw size={11} color="#ffffff" strokeWidth={2.2} />
                        <Text style={styles.imgReplaceText}>替换</Text>
                      </Pressable>
                    </View>
                  ))}

                  {images.length < MAX_IMAGES ? (
                    <Pressable
                      testID="uc-plugin-upload-cover"
                      onPress={addImages}
                      disabled={uploadingCover}
                      style={[styles.imgTile, styles.imgAddTile]}>
                      {uploadingCover ? (
                        <ActivityIndicator size="small" color={colors.mutedForeground} />
                      ) : (
                        <>
                          <Plus size={18} color={colors.mutedForeground} strokeWidth={2} />
                          <Text style={styles.imgAddText}>继续添加</Text>
                        </>
                      )}
                    </Pressable>
                  ) : null}
                </View>
              )}
            </Field>

            {/* 插件包 / 安装包 */}
            <Field label="插件包 / 安装包">
              {packageName ? (
                <View testID="uc-plugin-file-card" style={styles.fileCard}>
                  <View style={styles.fileIconWrap}>
                    <FileArchive size={18} color={colors.strong} strokeWidth={1.8} />
                  </View>
                  <View style={styles.fileMeta}>
                    <Text style={styles.fileName} numberOfLines={1}>{packageName}</Text>
                    {packageSize ? <Text style={styles.fileSize}>{packageSize}</Text> : null}
                  </View>
                  <Pressable
                    testID="uc-plugin-file-replace"
                    onPress={() => fileInputRef.current?.click()}
                    disabled={uploadingFile}
                    style={styles.fileActionBtn}>
                    {uploadingFile ? (
                      <ActivityIndicator size="small" color={colors.strong} />
                    ) : (
                      <>
                        <RefreshCw size={12} color={colors.strong} strokeWidth={2} />
                        <Text style={styles.fileActionText}>重传</Text>
                      </>
                    )}
                  </Pressable>
                  <Pressable
                    testID="uc-plugin-file-remove"
                    onPress={clearPackage}
                    disabled={uploadingFile}
                    style={[styles.fileActionBtn, styles.fileRemoveBtn]}
                    accessibilityLabel="删除安装包">
                    <Trash2 size={13} color={colors.mutedForeground} strokeWidth={2} />
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  testID="uc-plugin-upload-file"
                  onPress={() => fileInputRef.current?.click()}
                  disabled={uploadingFile}
                  style={styles.uploadBox}>
                  {uploadingFile ? (
                    <ActivityIndicator color={colors.mutedForeground} />
                  ) : (
                    <>
                      <FileArchive size={22} color={colors.mutedForeground} strokeWidth={1.7} />
                      <Text style={styles.uploadTitle}>点击上传压缩包或安装包</Text>
                      <Text style={styles.uploadHint}>zip / rar / 7z / tar / gz / exe / msi / dmg / pkg，≤ 100MB</Text>
                    </>
                  )}
                </Pressable>
              )}

              {Platform.OS === 'web'
                ? createElement('input', {
                    ref: fileInputRef,
                    type: 'file',
                    accept: '.zip,.rar,.7z,.tar,.gz,.exe,.msi,.dmg,.pkg,.AppImage',
                    onChange: pickPackage,
                    style: { display: 'none' },
                  })
                : null}
            </Field>

            <Field label="插件名称" required>
              <TextInput
                testID="uc-plugin-upload-name"
                value={name}
                onChangeText={setName}
                placeholder="如 Soot 煤灰"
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
                  placeholder="如 18.6 MB"
                  placeholderTextColor={colors.mutedForeground}
                  style={styles.input}
                />
              </Field>
            </View>

            {/* 无封面图时才需要默认 SVG 面板参数 */}
            {images.length === 0 ? (
              <View style={styles.row2}>
                <Field label="默认封面色相 0-360" style={styles.row2Field}>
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
            ) : null}
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              testID="uc-plugin-upload-submit"
              onPress={submit}
              disabled={busy || isUploading}
              style={[styles.submit, (busy || isUploading) && { opacity: 0.55 }]}>
              <Text style={styles.submitText}>
                {busy ? '提交中…' : isUploading ? '资源上传中…' : '确认上传'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Field({
  label,
  required,
  style,
  children,
}: {
  label: string;
  required?: boolean;
  style?: any;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.field, style]}>
      <Text style={styles.label}>
        {label}
        {required ? ' *' : ''}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.62)',
    padding: 20,
  },
  sheet: {
    width: 560,
    maxWidth: '100%',
    maxHeight: '88%',
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 24px 64px rgba(0,0,0,0.5)' } as any) : null),
  },
  head: {
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.strong },
  close: {
    position: 'absolute',
    right: 14,
    top: 11,
    width: 32,
    height: 32,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.elevated,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  body: { flex: 1 },
  bodyContent: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 8 },
  field: { gap: 8, marginBottom: 15 },
  label: { fontSize: 12.5, fontWeight: '600', color: colors.mutedForeground },

  uploadBox: {
    minHeight: 84,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderStyle: 'dashed',
    backgroundColor: colors.input,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 14,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  uploadTitle: { fontSize: 13, fontWeight: '600', color: colors.strong, textAlign: 'center' },
  uploadHint: { fontSize: 11.5, color: colors.mutedForeground, textAlign: 'center' },

  imgGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  imgTile: {
    width: '31.5%',
    aspectRatio: 16 / 10,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  imgThumb: { width: '100%', height: '100%' },
  imgLoading: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.48)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
  coverBadgeText: { fontSize: 10, fontWeight: '700', color: colors.primaryForeground },
  setCoverBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: 'rgba(16,16,18,0.72)',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  setCoverBadgeText: { fontSize: 10, fontWeight: '600', color: '#ffffff' },
  imgRemoveBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 999,
    backgroundColor: 'rgba(16,16,18,0.76)',
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  imgReplaceBtn: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: 'rgba(16,16,18,0.76)',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  imgReplaceText: { fontSize: 10, fontWeight: '600', color: '#ffffff' },
  imgAddTile: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    backgroundColor: colors.input,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  imgAddText: { fontSize: 11.5, fontWeight: '600', color: colors.mutedForeground },

  fileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.input,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  fileIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileMeta: { flex: 1, gap: 2 },
  fileName: { fontSize: 13, fontWeight: '600', color: colors.strong },
  fileSize: { fontSize: 11.5, color: colors.mutedForeground },
  fileActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  fileRemoveBtn: { paddingHorizontal: 8 },
  fileActionText: { fontSize: 12, fontWeight: '600', color: colors.strong },

  input: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.input,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    color: colors.foreground,
    fontSize: 14,
    outlineStyle: 'none' as any,
  },
  textArea: { height: 76, paddingTop: 10, textAlignVertical: 'top' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12.5, color: colors.mutedForeground },
  chipTextOn: { fontSize: 12.5, fontWeight: '700', color: colors.primaryForeground },
  row2: { flexDirection: 'row', gap: 12 },
  row2Field: { flex: 1 },
  footer: {
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.card,
  },
  submit: {
    height: 42,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  submitText: { fontSize: 14, fontWeight: '700', color: colors.primaryForeground },
});
