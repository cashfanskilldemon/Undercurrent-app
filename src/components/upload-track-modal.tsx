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
import { ImagePlus, Music, RefreshCw, Trash2, X } from 'lucide-react-native';

import { colors, radius } from '@/constants/theme';
import { API_BASE, api, ApiError, getAuthToken } from '@/lib/api';
import { formatDuration } from '@/lib/format';
import { downscaleDataUrl, pickImageDataUrl } from '@/lib/image-upload';
import type { TrackItem } from '@/lib/types';

const DEFAULT_GENRES = ['Boom Bap', 'Jazz Rap', 'Trap', 'Drill', 'Phonk', 'Lo-fi', 'Breakcore', 'UK Bass', 'Dub', 'Techno'];
const MAX_AUDIO_BYTES = 50 * 1024 * 1024;

const formatBytes = (bytes: number) => {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/** 用临时 objectURL 读取本地音频时长，读取结束立即 revoke 防内存泄漏 */
function probeAudioDuration(file: File): Promise<number> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return Promise.resolve(0);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = new window.Audio();
    el.preload = 'metadata';
    const done = (sec: number) => {
      el.removeEventListener('loadedmetadata', onOk);
      el.removeEventListener('error', onErr);
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(sec) && sec > 0 ? Math.round(sec) : 0);
    };
    const onOk = () => done(el.duration);
    const onErr = () => done(0);
    el.addEventListener('loadedmetadata', onOk);
    el.addEventListener('error', onErr);
    el.src = url;
  });
}

/**
 * 上传作品弹窗（对齐 UploadPluginModal）：
 * - 封面图降采样至 ≤1200px JPEG 再上传，降低前端堆内存与带宽占用
 * - 音频走 FormData multipart 流式直传（绝不 readAsDataURL），支持删/重传与 AbortController 取消
 */
export function UploadTrackModal({
  visible,
  genres = DEFAULT_GENRES,
  onClose,
  onCreated,
}: {
  visible: boolean;
  genres?: string[];
  onClose: () => void;
  onCreated: (track: TrackItem) => void;
}) {
  const genreOptions = genres.filter((g) => g && g !== '全部');
  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState(genreOptions[0] ?? 'Boom Bap');
  const [bpm, setBpm] = useState('90');
  const [musicalKey, setMusicalKey] = useState('');
  const [blurb, setBlurb] = useState('');
  const [lyrics, setLyrics] = useState('');

  const [coverPath, setCoverPath] = useState('');
  const [coverPreview, setCoverPreview] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);

  const [audioPath, setAudioPath] = useState('');
  const [audioName, setAudioName] = useState('');
  const [audioSize, setAudioSize] = useState('');
  const [durationSec, setDurationSec] = useState(0);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [busy, setBusy] = useState(false);

  const fileInputRef = useRef<any>(null);
  const abortRef = useRef<AbortController | null>(null);

  const reset = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setTitle('');
    setGenre(genreOptions[0] ?? 'Boom Bap');
    setBpm('90');
    setMusicalKey('');
    setBlurb('');
    setLyrics('');
    setCoverPath('');
    setCoverPreview('');
    setAudioPath('');
    setAudioName('');
    setAudioSize('');
    setDurationSec(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setUploadingAudio(false);
    onClose();
  };

  const pickCover = async () => {
    const picked = await pickImageDataUrl();
    if (!picked.ok || !picked.dataUrl) {
      if (picked.error) Alert.alert('选图失败', picked.error);
      return;
    }
    setUploadingCover(true);
    try {
      const compact = await downscaleDataUrl(picked.dataUrl, 1200, 0.88);
      const r = await api.post<{ path: string }>('/api/tracks/upload-cover', { data: compact });
      setCoverPath(r.path);
      setCoverPreview(compact);
    } catch (e) {
      Alert.alert('封面上传失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setUploadingCover(false);
    }
  };

  const pickAudio = async () => {
    const input = fileInputRef.current;
    const file = input?.files?.[0] as File | undefined;
    if (!file) return;
    if (file.size > MAX_AUDIO_BYTES) {
      Alert.alert('文件过大', '单个音频文件不能超过 50MB');
      input.value = '';
      return;
    }
    const token = getAuthToken();
    if (!token) {
      Alert.alert('登录已失效，请重新登录');
      input.value = '';
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setUploadingAudio(true);

    try {
      const form = new FormData();
      form.append('file', file);
      const [dur, res] = await Promise.all([
        probeAudioDuration(file),
        fetch(`${API_BASE}/api/tracks/upload-audio`, {
          method: 'POST',
          headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
          body: form,
          signal: controller.signal,
        }),
      ]);
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.code !== 0) throw new Error(json?.message ?? '音频上传失败');
      setAudioPath(json.data.path);
      setAudioName(json.data.fileName || file.name);
      setAudioSize(formatBytes(file.size));
      setDurationSec(dur);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^/.]+$/, '').slice(0, 60));
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') {
        Alert.alert('音频上传失败', e instanceof Error ? e.message : '请稍后重试');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setUploadingAudio(false);
      if (input) input.value = '';
    }
  };

  const clearAudio = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setUploadingAudio(false);
    setAudioPath('');
    setAudioName('');
    setAudioSize('');
    setDurationSec(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const submit = async () => {
    const t = title.trim();
    if (!t) {
      Alert.alert('请填写作品名称');
      return;
    }
    if (!audioPath) {
      Alert.alert('请先上传音频文件');
      return;
    }
    const bpmNum = Number(bpm);
    if (bpm.trim() && (!Number.isFinite(bpmNum) || bpmNum < 40 || bpmNum > 220)) {
      Alert.alert('BPM 需在 40–220 之间');
      return;
    }
    setBusy(true);
    try {
      const created = await api.post<TrackItem>('/api/tracks', {
        title: t,
        genre: genre || undefined,
        bpm: bpm.trim() ? Math.round(bpmNum) : 90,
        musicalKey: musicalKey.trim() || undefined,
        durationSec: durationSec || undefined,
        blurb: blurb.trim() || undefined,
        lyrics: lyrics.trim() || undefined,
        cover: coverPath || undefined,
        audioPath,
        audioName: audioName || undefined,
      });
      reset();
      onCreated(created);
      onClose();
    } catch (e) {
      Alert.alert('发布失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  const isUploading = uploadingCover || uploadingAudio;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        <View style={styles.sheet}>
          <View style={styles.head}>
            <Text style={styles.title}>上传作品</Text>
            <Pressable onPress={handleClose} hitSlop={10} style={styles.close} accessibilityLabel="关闭">
              <X size={18} color={colors.foreground} strokeWidth={2} />
            </Pressable>
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
            {/* 音频上传（核心必填） */}
            <Field label="音频文件" required>
              {audioName ? (
                <View testID="uc-track-audio-card" style={styles.fileCard}>
                  <View style={styles.fileIconWrap}>
                    <Music size={18} color={colors.strong} strokeWidth={1.8} />
                  </View>
                  <View style={styles.fileMeta}>
                    <Text style={styles.fileName} numberOfLines={1}>{audioName}</Text>
                    <Text style={styles.fileSize}>
                      {[audioSize, durationSec > 0 ? formatDuration(durationSec) : null].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => fileInputRef.current?.click()}
                    disabled={uploadingAudio}
                    style={styles.fileActionBtn}>
                    <RefreshCw size={12} color={colors.strong} strokeWidth={2} />
                    <Text style={styles.fileActionText}>重传</Text>
                  </Pressable>
                  <Pressable
                    onPress={clearAudio}
                    style={[styles.fileActionBtn, styles.fileRemoveBtn]}
                    accessibilityLabel="删除音频">
                    <Trash2 size={13} color={colors.mutedForeground} strokeWidth={2} />
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  testID="uc-track-upload-audio"
                  onPress={() => fileInputRef.current?.click()}
                  disabled={uploadingAudio}
                  style={styles.uploadBox}>
                  {uploadingAudio ? (
                    <ActivityIndicator color={colors.mutedForeground} />
                  ) : (
                    <>
                      <Music size={22} color={colors.mutedForeground} strokeWidth={1.7} />
                      <Text style={styles.uploadTitle}>点击上传音频</Text>
                      <Text style={styles.uploadHint}>mp3 / wav / flac / m4a / ogg / aac，≤ 50MB</Text>
                    </>
                  )}
                </Pressable>
              )}

              {Platform.OS === 'web'
                ? createElement('input', {
                    ref: fileInputRef,
                    type: 'file',
                    accept: 'audio/*,.mp3,.wav,.flac,.m4a,.ogg,.aac',
                    onChange: pickAudio,
                    style: { display: 'none' },
                  })
                : null}
            </Field>

            {/* 封面 + 标题并排 */}
            <View style={styles.topRow}>
              <View style={styles.coverSlot}>
                {coverPreview ? (
                  <View style={styles.coverTile}>
                    <Image source={{ uri: coverPreview }} style={styles.coverImg} resizeMode="cover" />
                    <Pressable
                      onPress={() => { setCoverPath(''); setCoverPreview(''); }}
                      style={styles.coverRemove}
                      accessibilityLabel="删除封面">
                      <X size={13} color="#fff" strokeWidth={2.4} />
                    </Pressable>
                    <Pressable
                      onPress={pickCover}
                      disabled={uploadingCover}
                      style={styles.coverReplace}
                      accessibilityLabel="替换封面">
                      <RefreshCw size={11} color="#fff" strokeWidth={2.2} />
                      <Text style={styles.coverReplaceText}>替换</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    testID="uc-track-upload-cover"
                    onPress={pickCover}
                    disabled={uploadingCover}
                    style={[styles.coverTile, styles.coverEmpty]}>
                    {uploadingCover ? (
                      <ActivityIndicator size="small" color={colors.mutedForeground} />
                    ) : (
                      <>
                        <ImagePlus size={20} color={colors.mutedForeground} strokeWidth={1.7} />
                        <Text style={styles.coverEmptyText}>封面</Text>
                      </>
                    )}
                  </Pressable>
                )}
              </View>

              <View style={styles.topFields}>
                <Field label="作品名称" required style={{ marginBottom: 12 }}>
                  <TextInput
                    testID="uc-track-upload-title"
                    value={title}
                    onChangeText={setTitle}
                    placeholder="如 地铁末班 Demo"
                    placeholderTextColor={colors.mutedForeground}
                    style={styles.input}
                  />
                </Field>
                <View style={styles.row2}>
                  <Field label="BPM" style={styles.row2Field}>
                    <TextInput
                      value={bpm}
                      onChangeText={setBpm}
                      keyboardType="number-pad"
                      placeholder="90"
                      placeholderTextColor={colors.mutedForeground}
                      style={styles.input}
                    />
                  </Field>
                  <Field label="调性" style={styles.row2Field}>
                    <TextInput
                      value={musicalKey}
                      onChangeText={setMusicalKey}
                      placeholder="F 小调"
                      placeholderTextColor={colors.mutedForeground}
                      style={styles.input}
                    />
                  </Field>
                </View>
              </View>
            </View>

            <Field label="流派">
              <View style={styles.genreBox}>
                <ScrollView
                  showsVerticalScrollIndicator
                  nestedScrollEnabled
                  contentContainerStyle={styles.chipRow}>
                  {genreOptions.map((g) => (
                    <Pressable
                      key={g}
                      onPress={() => setGenre(g)}
                      style={[styles.chip, genre === g && styles.chipOn]}>
                      <Text style={[styles.chipText, genre === g && styles.chipTextOn]}>{g}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            </Field>

            <Field label="一句话简介">
              <TextInput
                value={blurb}
                onChangeText={setBlurb}
                placeholder="创作背景、用了什么音色、想听大家对哪段提建议…"
                placeholderTextColor={colors.mutedForeground}
                style={[styles.input, styles.textArea]}
                multiline
                numberOfLines={3}
              />
            </Field>

            <Field label="歌词（可选，支持 [mm:ss] 时间轴）">
              <TextInput
                value={lyrics}
                onChangeText={setLyrics}
                placeholder={'[00:00] 第一句歌词\n[00:18] 第二句歌词'}
                placeholderTextColor={colors.mutedForeground}
                style={[styles.input, styles.lyricsArea]}
                multiline
                numberOfLines={4}
              />
            </Field>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              testID="uc-track-upload-submit"
              onPress={submit}
              disabled={busy || isUploading}
              style={[styles.submit, (busy || isUploading) && { opacity: 0.55 }]}>
              <Text style={styles.submitText}>
                {busy ? '发布中…' : isUploading ? '资源上传中…' : '发布作品'}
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
    width: 540,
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
    borderBottomWidth: 1,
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
  field: { gap: 7, marginBottom: 15 },
  label: { fontSize: 12.5, fontWeight: '600', color: colors.mutedForeground },

  uploadBox: {
    minHeight: 82,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    backgroundColor: colors.input,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 14,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  uploadTitle: { fontSize: 13, fontWeight: '600', color: colors.strong },
  uploadHint: { fontSize: 11.5, color: colors.mutedForeground },

  fileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  fileIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileMeta: { flex: 1, minWidth: 0, gap: 2 },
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
    borderWidth: 1,
    borderColor: colors.borderStrong,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  fileRemoveBtn: { paddingHorizontal: 8 },
  fileActionText: { fontSize: 12, fontWeight: '600', color: colors.strong },

  topRow: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  coverSlot: { width: 128, marginTop: 22 },
  coverTile: {
    width: 128,
    height: 128,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  coverImg: { width: '100%', height: '100%' },
  coverEmpty: {
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    backgroundColor: colors.input,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  coverEmptyText: { fontSize: 12, fontWeight: '600', color: colors.mutedForeground },
  coverRemove: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 999,
    backgroundColor: 'rgba(16,16,18,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  coverReplace: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: 'rgba(16,16,18,0.78)',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  coverReplaceText: { fontSize: 10, fontWeight: '600', color: '#fff' },
  topFields: { flex: 1, minWidth: 0 },

  input: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.strong,
    fontSize: 14,
    outlineStyle: 'none' as any,
  },
  textArea: { height: 76, paddingTop: 10, textAlignVertical: 'top' },
  lyricsArea: { height: 96, paddingTop: 10, textAlignVertical: 'top' },
  genreBox: {
    maxHeight: 112,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.input,
    padding: 8,
    overflow: 'hidden',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 11,
    height: 28,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, color: colors.mutedForeground },
  chipTextOn: { fontSize: 12, fontWeight: '700', color: colors.primaryForeground },
  row2: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  row2Field: { flex: 1, marginBottom: 0 },
  footer: {
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderTopWidth: 1,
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
