import {
  Image as ImageIcon,
  List,
  MapPin,
  MoreHorizontal,
  Music2,
  Smile,
  X,
} from 'lucide-react-native';
import { createElement, useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import type { PostItem, Sticker, TrackBrief, UserProfile } from '@/lib/types';
import { useResource } from '@/lib/use-paged';
import type { CreatePostPayload, CreateTrackPayload, Meta } from '@/lib/types';

const MAX_BODY = 280;
const COVERS = [null, 'cover-1.png', 'cover-2.png', 'cover-3.png', 'cover-4.png', 'cover-5.png', 'cover-6.png'];

/** 全局发帖 / 上传作品弹窗，由 useComposer().openComposer 唤起 */
export function ComposerDialog() {
  const { open, mode, preset, seq, closeComposer, openComposer } = useComposer();
  const { userId } = useSession();
  const meta = useResource<Meta>(open ? '/api/meta' : null);
  const me = useResource<UserProfile>(open && userId != null ? `/api/users/${userId}` : null);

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

  // 每次打开重置表单，并应用预设频道/标签
  useEffect(() => {
    if (!open) return;
    setBody('');
    setChannel(preset.channel ?? '闲聊');
    setTags(preset.tag ? [preset.tag] : []);
    setImages([]);
    setPoll(null);
    setQuoted(null);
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
  }, [open, seq, preset.channel, preset.tag]);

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
        body: text,
        tags,
        image: images[0] ?? undefined,
        images: images.length ? images : undefined,
        quotedPostId: quoted?.id,
        musicTrackId: music?.id,
        place: place ?? undefined,
        poll: poll ?? undefined,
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
        body: caption,
        tags,
        image: paths[0] ?? undefined,
        images: paths.length ? paths : undefined,
        quotedPostId: quoted?.id,
        musicTrackId: music?.id,
        place: extra?.place ?? place ?? undefined,
        poll: poll ?? undefined,
        visibility: extra?.visibility,
        collaborators: extra?.collaborators?.length ? extra.collaborators : undefined,
        aiLabel: extra?.aiLabel,
        scheduledAt: extra?.scheduledAt,
        hideCounts: extra?.hideCounts,
        commentsDisabled: extra?.commentsDisabled,
        shareThreads: extra?.shareThreads,
        autoThreads: extra?.autoThreads,
        altText: extra?.altText,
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
  const tagStats = meta.data?.tags ?? [];

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={closeComposer}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          {/* Threads 风格顶栏：取消 / 新建串文 / 右侧图标 */}
          <View style={styles.header}>
            <Pressable onPress={closeComposer} hitSlop={8}>
              <Text style={styles.cancel}>取消</Text>
            </Pressable>
            <Text style={styles.title}>{mode === 'post' ? '新建串文' : '上传作品'}</Text>
            <View style={styles.headerIcons}>
              <Pressable onPress={() => openComposer('upload', preset)} hitSlop={8} accessibilityLabel="上传作品">
                <ImageIcon size={20} color={colors.foreground} strokeWidth={1.9} />
              </Pressable>
              <Pressable onPress={closeComposer} hitSlop={8} accessibilityLabel="更多">
                <MoreHorizontal size={21} color={colors.foreground} strokeWidth={1.9} />
              </Pressable>
            </View>
          </View>

          {mode === 'post' ? (
            <>
              <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
                {/* 发帖人：头像 + 用户名 + 频道 */}
                <View style={styles.author}>
                  {me.data ? (
                    <Avatar name={me.data.name ?? ''} hue={me.data.hue ?? 0} avatar={me.data.avatar} size={40} />
                  ) : (
                    <View style={styles.authorPlaceholder} />
                  )}
                  <View style={styles.authorMeta}>
                    <Text style={styles.authorName}>{me.data?.name ?? '我'} <Text style={styles.authorHandle}>· @{me.data?.handle ?? ''}</Text></Text>
                    <Pressable onPress={() => {
                      const list = channels.length ? channels : ['闲聊', '作品反馈', '混音母带'];
                      const i = list.indexOf(channel);
                      setChannel(list[(i + 1) % list.length] ?? '闲聊');
                    }}>
                      <Text style={styles.authorChannel}>{channel} ›</Text>
                    </Pressable>
                  </View>
                </View>

                <TextInput
                  testID="composer-input"
                  style={styles.textarea}
                  value={body}
                  onChangeText={(t) => setBody(t.slice(0, MAX_BODY))}
                  placeholder="有什么新鲜事吗？"
                  placeholderTextColor={colors.mutedForeground}
                  multiline
                  maxLength={MAX_BODY}
                  autoFocus={Platform.OS === 'web'}
                />

                {/* 工具栏图标：图片 / 表情 / 列表 / 话题 / 音乐 / 位置 */}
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

                {/* 已选附件摘要：引用 / 音乐 / 地点 / 投票 */}
                {(images.length || quoted || music || place || poll) ? (
                  <View style={styles.attachSummary}>
                    {quoted ? <Text style={styles.attachTag}>引用 @{quoted.author.handle} <Text style={styles.attachX} onPress={() => setQuoted(null)}>✕</Text></Text> : null}
                    {music ? <Text style={styles.attachTag}>♪ {music.title} <Text style={styles.attachX} onPress={() => setMusic(null)}>✕</Text></Text> : null}
                    {place ? <Text style={styles.attachTag}>📍 {place} <Text style={styles.attachX} onPress={() => setPlace(null)}>✕</Text></Text> : null}
                    {poll ? <Text style={styles.attachTag}>投票 {poll.options.length} 项 <Text style={styles.attachX} onPress={() => setPoll(null)}>✕</Text></Text> : null}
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

                {/* 帖子选项：默认收起，点开才展开话题 / 频道 / 配图 */}
                <Pressable onPress={() => setShowOptions((v) => !v)} style={styles.postOptionsHead}>
                  <Text style={styles.postOptionsTitle}>帖子选项 {showOptions ? '⌃' : '⌄'}</Text>
                </Pressable>
                {showOptions ? (
                  <>
                    <ScrollView horizontal style={styles.chips} showsHorizontalScrollIndicator={false}>
                  {tagStats.slice(0, 10).map((t) => (
                    <Pressable
                      key={t.tag}
                      onPress={() => toggleTag(t.tag)}
                      style={[styles.chip, tags.includes(t.tag) && styles.chipActive]}>
                      <Text style={[styles.chipText, tags.includes(t.tag) && styles.chipTextActive]}>
                        #{t.tag}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <ScrollView horizontal style={[styles.chips, styles.chipsRow]} showsHorizontalScrollIndicator={false}>
                  {(channels.length ? channels : ['闲聊', '作品反馈', '混音母带']).map((c) => (
                    <Pressable key={c} onPress={() => setChannel(c)} style={[styles.chip, channel === c && styles.chipActive]}>
                      <Text style={[styles.chipText, channel === c && styles.chipTextActive]}>{c}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <ScrollView horizontal style={[styles.covers, styles.chipsRow]} showsHorizontalScrollIndicator={false}>
                  <Pressable onPress={() => setImages([])} style={[styles.coverItem, images.length === 0 && styles.coverActive]}>
                    <Text style={styles.coverNone}>无图</Text>
                  </Pressable>
                  {COVERS.filter(Boolean).map((c) => (
                    <Pressable key={c!} onPress={() => setImages([c!])} style={[styles.coverItem, images.includes(c!) && styles.coverActive]}>
                      <Text style={styles.coverEmoji}>▦</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                  </>
                ) : null}
                {error ? <Text style={styles.error}>{error}</Text> : null}
              </ScrollView>

              <View style={styles.footer}>
                <Text style={styles.footerHint}>{body.length}/{MAX_BODY}</Text>
                <Pressable
                  testID="composer-submit"
                  onPress={submitPost}
                  disabled={saving || !body.trim()}
                  style={[styles.submit, (saving || !body.trim()) && styles.submitDisabled]}>
                  {saving ? (
                    <ActivityIndicator color={colors.primaryForeground} />
                  ) : (
                    <Text style={styles.submitText}>发布</Text>
                  )}
                </Pressable>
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
    maxWidth: 540,
    maxHeight: '90%',
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  cancel: { fontSize: 15, color: colors.mutedForeground },
  title: { fontSize: 16, fontWeight: '700', color: colors.foreground },
  headerIcons: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 18 },
  authorPlaceholder: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent },
  authorMeta: { flex: 1, gap: 3 },
  authorName: { fontSize: 14.5, fontWeight: '700', color: colors.foreground },
  authorHandle: { fontSize: 13, fontWeight: '400', color: colors.mutedForeground },
  authorChannel: { fontSize: 12.5, color: colors.mutedForeground },
  body: { paddingHorizontal: 20, maxHeight: 460, marginTop: 14 },
  textarea: { minHeight: 120, fontSize: 16, lineHeight: 24, color: colors.foreground, textAlignVertical: 'top', padding: 0 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 20, paddingVertical: 14, marginTop: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  toolHash: { fontSize: 21, fontWeight: '600', color: colors.mutedForeground, lineHeight: 22 },
  attachSummary: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 10 },
  attachTag: { fontSize: 12, color: colors.mutedForeground, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.accent, overflow: 'hidden' },
  attachX: { color: colors.foreground, fontWeight: '700' },
  /* 已选图片缩略图：圆角小图 + 右上角移除 */
  attachImageWrap: { marginTop: 10, alignSelf: 'flex-start', width: 132, height: 132, borderRadius: 12, overflow: 'hidden', position: 'relative', backgroundColor: colors.accent },
  attachImage: { width: '100%', height: '100%' },
  attachImageX: { position: 'absolute', top: 6, right: 6, width: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
  postOptionsHead: { paddingTop: 16, paddingBottom: 6 },
  postOptionsTitle: { fontSize: 13, fontWeight: '600', color: colors.mutedForeground },
  chipsRow: { marginTop: 10 },
  section: { fontSize: 13, fontWeight: '600', color: colors.mutedForeground, marginTop: 14, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, height: 30, borderRadius: radius.full, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  chipActive: { backgroundColor: colors.elevated, borderColor: colors.borderStrong },
  chipText: { fontSize: 13, color: colors.mutedForeground },
  chipTextActive: { color: colors.foreground, fontWeight: '600' },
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
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  footerHint: { fontSize: 12.5, color: colors.mutedForeground },
  submit: { height: 36, paddingHorizontal: 24, borderRadius: 8, backgroundColor: colors.foreground, alignItems: 'center', justifyContent: 'center' },
  submitStandalone: { margin: 20, marginTop: 16, height: 46, alignSelf: 'stretch' },
  submitDisabled: { backgroundColor: colors.accent },
  submitText: { fontSize: 14, fontWeight: '600', color: colors.background },
});
