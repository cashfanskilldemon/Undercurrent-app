import { Image as ImageIcon } from 'lucide-react-native';
import { createElement, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { colors, radius } from '@/constants/theme';
import { api } from '@/lib/api';
import { pickMediaFiles, uploadDataUrl, uploadMediaFile } from '@/lib/image-upload';
import { bumpRefresh } from '@/lib/refresh';

/**
 * 新建日常弹窗（个人主页点「+」触发）：
 * 选择图片或视频、填可选标签与配文，上传后调用 POST /api/stories 并触发实时刷新。
 */
export function StoryCreatorModal({
  visible,
  onClose,
  onCreated,
}: {
  visible: boolean;
  onClose: () => void;
  onCreated?: () => void;
}) {
  const [kind, setKind] = useState<'image' | 'video'>('image');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [file, setFile] = useState<File | undefined>(undefined);
  const [fileName, setFileName] = useState('');
  const [title, setTitle] = useState('日常');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setKind('image');
      setPreviewUrl(null);
      setFile(undefined);
      setFileName('');
      setTitle('日常');
      setCaption('');
      setError('');
    }
  }, [visible]);

  const choose = async () => {
    setError('');
    const res = await pickMediaFiles();
    if (!res.ok || !res.items?.length) {
      if (res.error) setError(res.error);
      return;
    }
    const first = res.items[0];
    setKind(first.kind);
    setPreviewUrl(first.previewUrl);
    setFile(first.file);
    setFileName(first.fileName);
  };

  const submit = async () => {
    if (!previewUrl || busy) return;
    setBusy(true);
    setError('');
    try {
      const up =
        kind === 'video' && file
          ? await uploadMediaFile('/api/composer/video', file)
          : await uploadDataUrl('/api/composer/image', previewUrl, fileName);
      if (!up.ok || !up.path) {
        setError(up.error ?? '上传失败');
        return;
      }
      await api.post('/api/stories', {
        title: title.trim() || '日常',
        mediaUrl: up.path,
        mediaKind: kind,
        caption: caption.trim() || undefined,
      });
      bumpRefresh();
      onCreated?.();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : '发布失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View testID="story-creator-modal" style={styles.card}>
          <View style={styles.head}>
            <Pressable onPress={onClose} hitSlop={8}>
              <Text style={styles.cancel}>取消</Text>
            </Pressable>
            <Text style={styles.title}>新建日常</Text>
            <Pressable
              testID="story-submit-btn"
              onPress={submit}
              disabled={!previewUrl || busy}
              hitSlop={8}>
              {busy ? (
                <ActivityIndicator size="small" color={colors.strong} />
              ) : (
                <Text style={[styles.submit, !previewUrl && styles.submitDisabled]}>发布</Text>
              )}
            </Pressable>
          </View>

          <Pressable onPress={choose} style={styles.previewBox} testID="story-pick-btn">
            {previewUrl ? (
              kind === 'video' && Platform.OS === 'web' ? (
                createElement('video', {
                  src: previewUrl,
                  controls: true,
                  playsInline: true,
                  style: { width: '100%', height: '100%', objectFit: 'contain', backgroundColor: '#000' },
                })
              ) : (
                <Image source={{ uri: previewUrl }} style={styles.previewImg} resizeMode="contain" />
              )
            ) : (
              <View style={styles.pickEmpty}>
                <ImageIcon size={32} color={colors.mutedForeground} strokeWidth={1.6} />
                <Text style={styles.pickText}>选择照片或视频</Text>
              </View>
            )}
          </Pressable>

          <View style={styles.fields}>
            <TextInput
              testID="story-title-input"
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              placeholder="合集名（如：日常）"
              placeholderTextColor={colors.mutedForeground}
              maxLength={20}
            />
            <TextInput
              testID="story-caption-input"
              style={styles.input}
              value={caption}
              onChangeText={setCaption}
              placeholder="配文（选填）"
              placeholderTextColor={colors.mutedForeground}
              maxLength={280}
            />
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  head: {
    height: 52,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  cancel: { fontSize: 14.5, color: colors.foreground },
  title: { fontSize: 15.5, fontWeight: '700', color: colors.strong },
  submit: { fontSize: 14.5, fontWeight: '700', color: colors.strong },
  submitDisabled: { color: colors.mutedForeground, opacity: 0.5 },
  previewBox: {
    height: 360,
    margin: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.accent,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImg: { width: '100%', height: '100%' },
  pickEmpty: { alignItems: 'center', gap: 10 },
  pickText: { fontSize: 13.5, fontWeight: '600', color: colors.foreground },
  fields: {
    paddingHorizontal: 14,
    paddingBottom: 16,
    gap: 10,
  },
  input: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.input,
    color: colors.foreground,
    fontSize: 13.5,
  },
  error: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    fontSize: 12.5,
    color: colors.destructive,
  },
});
