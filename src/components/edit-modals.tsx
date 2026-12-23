import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { X } from 'lucide-react-native';

import { colors, radius } from '@/constants/theme';
import { api } from '@/lib/api';
import type { PluginItem, PostItem, PostVisibility, TrackItem } from '@/lib/types';

const VIS_OPTIONS: { key: PostVisibility; label: string }[] = [
  { key: 'public', label: '公开' },
  { key: 'followers', label: '粉丝' },
  { key: 'mutual', label: '互关' },
  { key: 'private', label: '私密' },
];

const PLUGIN_CATS = ['合成器', '效果器', '鼓机', '采样包', '预设包'];
const FORMATS = ['VST3', 'AU', 'CLAP', 'VST2', 'AAX'];
const OS_LIST = ['Windows', 'macOS', 'Linux'];

function ModalShell({
  visible,
  title,
  busy,
  error,
  onClose,
  onSave,
  children,
}: {
  visible: boolean;
  title: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation?.()}>
          <View style={styles.head}>
            <Text style={styles.title}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={8} style={styles.iconBtn}>
              <X size={18} color={colors.mutedForeground} />
            </Pressable>
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {children}
            {error ? <Text style={styles.err}>{error}</Text> : null}
          </ScrollView>
          <View style={styles.foot}>
            <Pressable onPress={onClose} style={styles.ghostBtn}>
              <Text style={styles.ghostBtnText}>取消</Text>
            </Pressable>
            <Pressable onPress={onSave} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.6 }]}>
              {busy ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Text style={styles.primaryBtnText}>保存</Text>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function EditPostModal({
  visible,
  post,
  onClose,
  onSaved,
}: {
  visible: boolean;
  post: PostItem;
  onClose: () => void;
  onSaved: (next: PostItem) => void;
}) {
  const [body, setBody] = useState(post.body);
  const [place, setPlace] = useState(post.place ?? '');
  const [visibility, setVisibility] = useState<PostVisibility>(post.visibility ?? 'public');
  const [commentsDisabled, setCommentsDisabled] = useState(Boolean(post.commentsDisabled));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setBody(post.body);
    setPlace(post.place ?? '');
    setVisibility(post.visibility ?? 'public');
    setCommentsDisabled(Boolean(post.commentsDisabled));
    setErr(null);
  }, [visible, post]);

  const save = async () => {
    if (!body.trim()) {
      setErr('正文不能为空');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const updated = await api.put<PostItem>(`/api/posts/${post.id}`, {
        body: body.trim(),
        channel: post.channel,
        place: place.trim(),
        visibility,
        commentsDisabled: visibility === 'private' ? false : commentsDisabled,
      });
      onSaved(updated);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '保存失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell visible={visible} title="编辑帖子" busy={busy} error={err} onClose={onClose} onSave={save}>
      <Text style={styles.label}>正文</Text>
      <TextInput
        value={body}
        onChangeText={setBody}
        multiline
        style={[styles.input, styles.textarea]}
        placeholderTextColor={colors.mutedForeground}
      />
      <Text style={styles.label}>地点（可选）</Text>
      <TextInput
        value={place}
        onChangeText={setPlace}
        style={styles.input}
        placeholder="添加地点"
        placeholderTextColor={colors.mutedForeground}
      />
      <Text style={styles.label}>谁能看</Text>
      <View style={styles.chips}>
        {VIS_OPTIONS.map((o) => {
          const active = visibility === o.key;
          return (
            <Pressable key={o.key} onPress={() => setVisibility(o.key)} style={[styles.chip, active && styles.chipOn]}>
              <Text style={[styles.chipText, active && styles.chipTextOn]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {visibility !== 'private' ? (
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>关闭评论</Text>
          <Switch value={commentsDisabled} onValueChange={setCommentsDisabled} />
        </View>
      ) : null}
    </ModalShell>
  );
}

export function EditTrackModal({
  visible,
  track,
  onClose,
  onSaved,
}: {
  visible: boolean;
  track: TrackItem;
  onClose: () => void;
  onSaved: (next: TrackItem) => void;
}) {
  const [title, setTitle] = useState(track.title);
  const [genre, setGenre] = useState(track.genre ?? '');
  const [bpm, setBpm] = useState(String(track.bpm ?? 90));
  const [musicalKey, setMusicalKey] = useState(track.musicalKey ?? '');
  const [blurb, setBlurb] = useState(track.blurb ?? '');
  const [lyrics, setLyrics] = useState(track.lyrics ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setTitle(track.title);
    setGenre(track.genre ?? '');
    setBpm(String(track.bpm ?? 90));
    setMusicalKey(track.musicalKey ?? '');
    setBlurb(track.blurb ?? '');
    setLyrics(track.lyrics ?? '');
    setErr(null);
  }, [visible, track]);

  const save = async () => {
    if (!title.trim()) {
      setErr('作品名不能为空');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const updated = await api.put<TrackItem>(`/api/tracks/${track.id}`, {
        title: title.trim(),
        genre: genre.trim() || undefined,
        bpm: Number(bpm) || track.bpm || 90,
        musicalKey: musicalKey.trim(),
        blurb: blurb.trim(),
        lyrics: lyrics.trim(),
      });
      onSaved(updated);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '保存失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell visible={visible} title="编辑作品" busy={busy} error={err} onClose={onClose} onSave={save}>
      <Text style={styles.label}>作品名</Text>
      <TextInput value={title} onChangeText={setTitle} style={styles.input} placeholderTextColor={colors.mutedForeground} />
      <View style={styles.row2}>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.label}>BPM</Text>
          <TextInput value={bpm} onChangeText={setBpm} keyboardType="number-pad" style={styles.input} />
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.label}>调性</Text>
          <TextInput value={musicalKey} onChangeText={setMusicalKey} placeholder="如 F Minor" placeholderTextColor={colors.mutedForeground} style={styles.input} />
        </View>
      </View>
      <Text style={styles.label}>流派</Text>
      <TextInput value={genre} onChangeText={setGenre} placeholder="如 Boom Bap" placeholderTextColor={colors.mutedForeground} style={styles.input} />
      <Text style={styles.label}>简介</Text>
      <TextInput value={blurb} onChangeText={setBlurb} multiline style={[styles.input, { minHeight: 70, textAlignVertical: 'top' }]} />
      <Text style={styles.label}>歌词（可选，支持 [00:12] 时间轴）</Text>
      <TextInput value={lyrics} onChangeText={setLyrics} multiline style={[styles.input, { minHeight: 96, textAlignVertical: 'top' }]} />
    </ModalShell>
  );
}

export function EditPluginModal({
  visible,
  plugin,
  onClose,
  onSaved,
}: {
  visible: boolean;
  plugin: PluginItem;
  onClose: () => void;
  onSaved: (next: PluginItem) => void;
}) {
  const [name, setName] = useState(plugin.name);
  const [category, setCategory] = useState(plugin.category ?? '效果器');
  const [tagline, setTagline] = useState(plugin.tagline ?? '');
  const [version, setVersion] = useState(plugin.version ?? '1.0.0');
  const [description, setDescription] = useState(plugin.description ?? '');
  const [formats, setFormats] = useState<string[]>(plugin.formats ?? []);
  const [os, setOs] = useState<string[]>(plugin.os ?? []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setName(plugin.name);
    setCategory(plugin.category ?? '效果器');
    setTagline(plugin.tagline ?? '');
    setVersion(plugin.version ?? '1.0.0');
    setDescription(plugin.description ?? '');
    setFormats(plugin.formats ?? []);
    setOs(plugin.os ?? []);
    setErr(null);
  }, [visible, plugin]);

  const toggle = (arr: string[], set: (v: string[]) => void, v: string) =>
    set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const save = async () => {
    if (!name.trim()) {
      setErr('插件名不能为空');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const updated = await api.put<PluginItem>(`/api/plugins/${plugin.id}`, {
        name: name.trim(),
        category,
        tagline: tagline.trim(),
        version: version.trim(),
        description: description.trim(),
        formats,
        os,
      });
      onSaved(updated);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '保存失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell visible={visible} title="编辑插件" busy={busy} error={err} onClose={onClose} onSave={save}>
      <Text style={styles.label}>名称</Text>
      <TextInput value={name} onChangeText={setName} style={styles.input} />
      <Text style={styles.label}>一句话简介</Text>
      <TextInput value={tagline} onChangeText={setTagline} style={styles.input} />
      <Text style={styles.label}>分类</Text>
      <View style={styles.chips}>
        {PLUGIN_CATS.map((c) => {
          const active = c === category;
          return (
            <Pressable key={c} onPress={() => setCategory(c)} style={[styles.chip, active && styles.chipOn]}>
              <Text style={[styles.chipText, active && styles.chipTextOn]}>{c}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.label}>版本</Text>
      <TextInput value={version} onChangeText={setVersion} style={styles.input} />
      <Text style={styles.label}>格式</Text>
      <View style={styles.chips}>
        {FORMATS.map((f) => {
          const active = formats.includes(f);
          return (
            <Pressable key={f} onPress={() => toggle(formats, setFormats, f)} style={[styles.chip, active && styles.chipOn]}>
              <Text style={[styles.chipText, active && styles.chipTextOn]}>{f}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.label}>平台</Text>
      <View style={styles.chips}>
        {OS_LIST.map((o) => {
          const active = os.includes(o);
          return (
            <Pressable key={o} onPress={() => toggle(os, setOs, o)} style={[styles.chip, active && styles.chipOn]}>
              <Text style={[styles.chipText, active && styles.chipTextOn]}>{o}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.label}>详细说明</Text>
      <TextInput value={description} onChangeText={setDescription} multiline style={[styles.input, { minHeight: 84, textAlignVertical: 'top' }]} />
    </ModalShell>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '86%',
    borderRadius: 18,
    backgroundColor: colors.menuBg,
    borderWidth: 1,
    borderColor: colors.menuBorder,
    overflow: 'hidden',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.strong },
  iconBtn: { padding: 4 },
  scroll: { flexGrow: 0 },
  body: { padding: 18, gap: 10 },
  label: { fontSize: 12.5, fontWeight: '600', color: colors.mutedForeground, marginTop: 2 },
  input: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.input,
    color: colors.strong,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    outlineStyle: 'none' as any,
  },
  textarea: { minHeight: 110, textAlignVertical: 'top' },
  row2: { flexDirection: 'row', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, color: colors.foreground },
  chipTextOn: { color: colors.primaryForeground, fontWeight: '600' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  switchLabel: { fontSize: 14, color: colors.foreground },
  err: { fontSize: 13, color: colors.destructive },
  foot: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  ghostBtn: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostBtnText: { fontSize: 13.5, fontWeight: '500', color: colors.foreground },
  primaryBtn: {
    height: 36,
    paddingHorizontal: 18,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontSize: 13.5, fontWeight: '700', color: colors.primaryForeground },
});
