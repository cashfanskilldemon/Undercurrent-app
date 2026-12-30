import { useFocusEffect, useRouter } from 'expo-router';
import {
  AlignLeft,
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  Disc3,
  Folder,
  FolderPlus,
  ImagePlus,
  LayoutGrid,
  Link2,
  Pencil,
  Settings,
  Share2,
  Trash2,
} from 'lucide-react-native';
import { createElement, useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { AddToCollectionModal, CreateCollectionModal } from '@/components/collection-card';
import { FollowListSheet } from '@/components/follow-list';
import { HighlightCircle } from '@/components/highlight-circle';
import { confirmDanger } from '@/components/moderation-modals';
import { PostCard } from '@/components/post-card';
import { PostGridTile, mediaUri } from '@/components/post-grid';
import { ProfileMusicSection } from '@/components/profile-music';
import { RegionPicker } from '@/components/region-picker';
import { FolderNameModal, showActionToast } from '@/components/save-folder-modal';
import { StoryCreatorModal } from '@/components/story-creator';
import { StoryViewerModal } from '@/components/story-viewer';
import { UploadTrackModal } from '@/components/upload-track-modal';
import { pickAndUploadAvatar, pickAndUploadBanner } from '@/lib/avatar-upload';
import { colors, radius, space, type } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatCount } from '@/lib/format';
import { useAudioPlayer } from '@/lib/player';
import { bumpRefresh } from '@/lib/refresh';
import { useSession } from '@/lib/session';
import type {
  CollectionItem,
  Meta,
  Paged,
  PostItem,
  SaveFoldersPayload,
  StoryItem,
  TrackItem,
  UserLink,
  UserProfile,
} from '@/lib/types';
import { useResource } from '@/lib/use-paged';
import { useBreakpoint } from '@/lib/use-breakpoint';

type ProfileTab = 'media' | 'text' | 'music' | 'saved';

function isMediaPost(p: PostItem): boolean {
  return Boolean(p.image || (p.images && p.images.length > 0) || (p.videos && p.videos.length > 0));
}

function Stat({
  num,
  label,
  onPress,
}: {
  num: number;
  label: string;
  onPress?: () => void;
}) {
  const body = (
    <>
      <Text style={styles.statNum}>{formatCount(num)}</Text>
      <Text style={styles.statLabel}>{' ' + label}</Text>
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} style={styles.stat} hitSlop={4}>
      {body}
    </Pressable>
  ) : (
    <View style={styles.stat}>{body}</View>
  );
}

function EditProfileModal({
  profile,
  onClose,
  onSaved,
  onAvatarChanged,
}: {
  profile: UserProfile;
  onClose: () => void;
  onSaved: () => void;
  onAvatarChanged: () => void;
}) {
  const { height: winH } = useWindowDimensions();
  const [nickname, setNickname] = useState(profile.name ?? '');
  const [handle, setHandle] = useState(profile.handle ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  const [city, setCity] = useState(profile.city ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avatarMenu, setAvatarMenu] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [bannerBusy, setBannerBusy] = useState(false);
  // 二级填写层：点某一行弹出「编辑 XX」（参照 Threads 编辑页）
  const [field, setField] = useState<'name' | 'handle' | 'bio' | 'city' | null>(null);
  // 链接三级菜单：编辑主页 → 链接列表 → 添加链接
  const [links, setLinks] = useState<UserLink[]>(profile.links ?? []);
  const [linkView, setLinkView] = useState<'list' | 'add' | null>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);

  const openLinks = async () => {
    setError(null);
    setLinkView('list');
    try {
      setLinks(await api.get<UserLink[]>(`/api/users/${profile.id}/links`));
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载链接失败');
    }
  };

  const addLink = async () => {
    if (!linkUrl.trim()) {
      setError('请输入网址');
      return;
    }
    setLinkBusy(true);
    setError(null);
    try {
      const created = await api.post<UserLink>(`/api/users/${profile.id}/links`, {
        url: linkUrl.trim(),
        title: linkTitle.trim() || null,
      });
      setLinks([...links, created]);
      setLinkUrl('');
      setLinkTitle('');
      setLinkView('list');
      onAvatarChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : '添加失败');
    } finally {
      setLinkBusy(false);
    }
  };

  const removeLink = async (id: number) => {
    setError(null);
    try {
      await api.delete(`/api/users/${profile.id}/links/${id}`);
      setLinks(links.filter((l) => l.id !== id));
      onAvatarChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败');
    }
  };
  // 四页横向滑动（照侧边菜单「外观」面板）：0 资料列表 / 1 字段填写 / 2 链接列表 / 3 添加链接
  const [page1H, setPage1H] = useState(0);
  const [page2H, setPage2H] = useState(0);
  const [page3H, setPage3H] = useState(0);
  const [page4H, setPage4H] = useState(0);
  const pageIndex = linkView === 'add' ? 3 : linkView === 'list' ? 2 : field ? 1 : 0;
  const pageH = [page1H, page2H, page3H, page4H][pageIndex];


  const uploadAvatar = async () => {
    setAvatarMenu(false);
    setAvatarBusy(true);
    setError(null);
    try {
      const result = await pickAndUploadAvatar(profile.id);
      if (result.ok) onAvatarChanged();
      else setError(`头像上传失败：${result.error ?? '未知错误'}`);
    } finally {
      setAvatarBusy(false);
    }
  };

  const removeAvatar = async () => {
    setAvatarMenu(false);
    setAvatarBusy(true);
    setError(null);
    try {
      await api.delete(`/api/users/${profile.id}/avatar`);
      onAvatarChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : '移除失败');
    } finally {
      setAvatarBusy(false);
    }
  };

  const uploadBanner = async () => {
    setBannerBusy(true);
    setError(null);
    try {
      const result = await pickAndUploadBanner(profile.id);
      if (result.ok) onAvatarChanged();
      else setError(`背景图上传失败：${result.error ?? '未知错误'}`);
    } finally {
      setBannerBusy(false);
    }
  };

  const removeBanner = async () => {
    setBannerBusy(true);
    setError(null);
    try {
      await api.delete(`/api/users/${profile.id}/banner`);
      onAvatarChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : '移除背景图失败');
    } finally {
      setBannerBusy(false);
    }
  };

  const bannerUri = mediaUri(profile.banner);

  const submit = async (close = true) => {
    if (!nickname.trim()) {
      setError('昵称不能为空');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.put(`/api/users/${profile.id}`, {
        handle: handle.trim() && handle.trim().toLowerCase() !== (profile.handle ?? '').toLowerCase() ? handle.trim() : undefined,
        nickname: nickname.trim(),
        bio: bio.trim() || null,
        city: city.trim() || null,
      });
      if (close) {
        onSaved();
      } else {
        // 二级弹层保存：回列表并刷新主页，主弹窗保持打开
        setField(null);
        onAvatarChanged();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  // 二级弹层的字段元数据
  const fieldMeta = field
    ? {
        name: { title: '编辑名字', value: nickname, set: setNickname, max: 40, multi: false, placeholder: '你的名字', hint: '14 天内可以更改名字两次。' },
        handle: { title: '编辑账号', value: handle, set: setHandle, max: 20, multi: false, placeholder: '3-20 位字母、数字、下划线或点', hint: '账号 30 天内只能修改一次，修改可能导致你的链接和提及失效。' },
        bio: { title: '编辑个性签名', value: bio, set: setBio, max: 200, multi: true, placeholder: '介绍一下自己', hint: '个性签名设为公开。' },
        city: { title: '编辑城市', value: city, set: setCity, max: 40, multi: false, placeholder: '所在的城市', hint: '' },
      }[field]
    : null;

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          testID="profile-edit-modal"
          style={[styles.modal, pageH ? { height: pageH } : null]}>
        <View testID="profile-edit-pages" style={styles.pages}>
          {/* 第一页：资料列表 */}
          <View
            testID="profile-edit-page-0"
            style={[styles.page, pageIndex !== 0 && styles.pageHidden]}
            onLayout={(e) => setPage1H(e.nativeEvent.layout.height)}>
            <View style={styles.editHeadWrap}>
              <View style={styles.editHead}>
                <Pressable onPress={onClose} hitSlop={8}>
                  <Text style={styles.editCancel}>取消</Text>
                </Pressable>
                <View style={styles.avatarPicker}>
                  <Pressable
                    testID="profile-avatar-trigger"
                    onPress={() => setAvatarMenu((v) => !v)}
                    disabled={avatarBusy}>
                    <Avatar name={profile.name} hue={profile.hue} avatar={profile.avatar} size={44} />
                  </Pressable>
                  {avatarBusy ? <ActivityIndicator style={styles.avatarBusy} color={colors.primary} /> : null}
                </View>
              </View>

              {avatarMenu ? (
                <View testID="profile-avatar-menu" style={styles.avatarMenu}>
                  <Pressable onPress={uploadAvatar} style={styles.avatarMenuItem}>
                    <Text style={styles.avatarMenuText}>上传图片</Text>
                  </Pressable>
                  {profile.avatar ? (
                    <Pressable onPress={removeAvatar} style={[styles.avatarMenuItem, styles.avatarMenuRemoveItem]}>
                      <Text style={styles.avatarMenuRemove}>移除当前头像</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>

            <View style={styles.bannerEditWrap}>
              <View style={[styles.bannerEditBox, !bannerUri && styles.bannerEditEmpty]}>
                {bannerUri ? (
                  Platform.OS === 'web'
                    ? createElement('img', {
                        src: bannerUri,
                        alt: '',
                        style: {
                          position: 'absolute',
                          inset: 0,
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          objectPosition: 'center',
                          display: 'block',
                        },
                      })
                    : <Image source={{ uri: bannerUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                ) : null}
                {bannerUri ? <View pointerEvents="none" style={styles.bannerEditScrim} /> : null}
                <Pressable
                  testID="profile-banner-trigger"
                  onPress={uploadBanner}
                  disabled={bannerBusy}
                  style={styles.bannerEditHit}>
                  {bannerBusy ? (
                    <ActivityIndicator size="small" color={bannerUri ? '#fff' : colors.foreground} />
                  ) : !bannerUri ? (
                    <View style={styles.bannerEditPlaceholder}>
                      <ImagePlus size={16} color={colors.mutedForeground} strokeWidth={1.9} />
                      <Text style={styles.bannerEditPlaceholderText}>添加背景图片</Text>
                    </View>
                  ) : null}
                </Pressable>
                {bannerUri && !bannerBusy ? (
                  <View style={styles.bannerEditActions}>
                    <Pressable onPress={uploadBanner} hitSlop={6} style={styles.bannerEditPill}>
                      <Text style={styles.bannerEditPillText}>更换背景</Text>
                    </Pressable>
                    <Pressable
                      testID="profile-banner-remove"
                      onPress={removeBanner}
                      hitSlop={6}
                      style={[styles.bannerEditPill, styles.bannerEditRemovePill]}>
                      <Text style={styles.bannerEditPillText}>移除</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: Math.max(180, Math.round(winH * 0.88) - 268) }}>
              <Pressable testID="profile-edit-name" style={styles.editRow} onPress={() => setField('name')}>
                <Text style={styles.editLabel}>名字</Text>
                <Text style={styles.editValue}>{nickname || '未设置'}</Text>
              </Pressable>
              <Pressable testID="profile-edit-handle" style={styles.editRow} onPress={() => setField('handle')}>
                <Text style={styles.editLabel}>账号</Text>
                <Text style={styles.editValue}>@{handle}</Text>
              </Pressable>
              <Pressable testID="profile-edit-bio" style={styles.editRow} onPress={() => setField('bio')}>
                <Text style={styles.editLabel}>个性签名</Text>
                <Text style={styles.editValue}>{bio || '未设置'}</Text>
              </Pressable>
              <View style={styles.editRow}>
                <Text style={styles.editLabel}>兴趣</Text>
                <Text style={styles.editReadonly}>{profile.role ?? '未设置'}</Text>
              </View>
              <Pressable testID="profile-edit-links" style={styles.editRow} onPress={openLinks}>
                <Text style={styles.editLabel}>链接</Text>
                <Text style={styles.editValue} numberOfLines={1}>
                  {links.length ? (links[0].title || links[0].url) : '未设置'}
                </Text>
              </Pressable>
              <Pressable testID="profile-edit-city" style={[styles.editRow, styles.editRowLast]} onPress={() => setField('city')}>
                <Text style={styles.editLabel}>城市</Text>
                <Text style={styles.editValue}>{city || '未设置'}</Text>
              </Pressable>
              {error ? <Text style={styles.modalError}>{error}</Text> : null}
            </ScrollView>

            <Pressable
              testID="profile-edit-save"
              onPress={() => submit()}
              disabled={saving}
              style={({ pressed }) => [styles.doneBtn, (pressed || saving) && styles.pressed]}>
              {saving ? (
                <ActivityIndicator size="small" color={colors.background} />
              ) : (
                <Text style={styles.doneText}>完成</Text>
              )}
            </Pressable>
          </View>

          {/* 第二页：单个字段填写层 */}
          <View
            testID="profile-edit-page-1"
            style={[styles.page, pageIndex !== 1 && styles.pageHidden]}
            onLayout={(e) => setPage2H(e.nativeEvent.layout.height)}>
            {fieldMeta ? (
              <>
                <View style={styles.fieldHead}>
                  <Pressable onPress={() => setField(null)} hitSlop={8} testID="field-back">
                    <ArrowLeft size={20} color={colors.foreground} strokeWidth={2} />
                  </Pressable>
                  <Text style={styles.fieldTitle}>{fieldMeta.title}</Text>
                  <Pressable onPress={() => submit(false)} hitSlop={8} disabled={saving} testID="field-done">
                    {saving ? (
                      <ActivityIndicator size="small" color={colors.foreground} />
                    ) : (
                      <Text style={styles.fieldDone}>完成</Text>
                    )}
                  </Pressable>
                </View>
                {field === 'city' ? (
                  <RegionPicker value={city || null} onChange={(v) => setCity(v ?? '')} />
                ) : (
                  <TextInput
                    testID="field-input"
                    autoFocus
                    autoCapitalize={field === 'handle' ? 'none' : 'sentences'}
                    autoCorrect={field === 'handle' ? false : undefined}
                    multiline={fieldMeta.multi}
                    style={[styles.fieldInput, fieldMeta.multi && styles.fieldInputMulti]}
                    value={fieldMeta.value}
                    onChangeText={fieldMeta.set}
                    placeholder={fieldMeta.placeholder}
                    placeholderTextColor={colors.mutedForeground}
                    maxLength={fieldMeta.max}
                  />
                )}
                {fieldMeta.hint ? <Text style={styles.fieldHint}>{fieldMeta.hint}</Text> : null}
                {error ? <Text style={styles.modalError}>{error}</Text> : null}
              </>
            ) : null}
          </View>

          {/* 第三页：链接列表 */}
          <View
            testID="profile-edit-page-2"
            style={[styles.page, pageIndex !== 2 && styles.pageHidden]}
            onLayout={(e) => setPage3H(e.nativeEvent.layout.height)}>
            <View style={styles.fieldHead}>
              <Pressable onPress={() => setLinkView(null)} hitSlop={8} testID="link-list-back">
                <ArrowLeft size={20} color={colors.foreground} strokeWidth={2} />
              </Pressable>
              <Text style={styles.fieldTitle}>链接</Text>
              <View style={styles.fieldHeadSpacer} />
            </View>
            <Pressable
              testID="link-add-entry"
              onPress={() => {
                setLinkUrl('');
                setLinkTitle('');
                setError(null);
                setLinkView('add');
              }}
              style={styles.linkAddRow}>
              <Text style={styles.linkAddText}>添加链接</Text>
              <Link2 size={18} color={colors.foreground} strokeWidth={1.9} />
            </Pressable>
            <ScrollView style={styles.linkList} showsVerticalScrollIndicator={false}>
              {links.map((link) => (
                <View key={link.id} style={styles.linkItem}>
                  <View style={styles.linkItemText}>
                    <Text style={styles.linkItemTitle} numberOfLines={1}>
                      {link.title || link.url}
                    </Text>
                    <Text style={styles.linkItemUrl} numberOfLines={1}>
                      {link.url}
                    </Text>
                  </View>
                  <Pressable onPress={() => removeLink(link.id)} hitSlop={8}>
                    <Trash2 size={16} color={colors.destructive} strokeWidth={1.9} />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
            <Text style={styles.fieldHint}>最多可以添加 8 个链接。</Text>
            {error ? <Text style={styles.modalError}>{error}</Text> : null}
          </View>

          {/* 第四页：添加链接 */}
          <View
            testID="profile-edit-page-3"
            style={[styles.page, pageIndex !== 3 && styles.pageHidden]}
            onLayout={(e) => setPage4H(e.nativeEvent.layout.height)}>
            <View style={styles.fieldHead}>
              <Pressable onPress={() => setLinkView('list')} hitSlop={8} testID="link-add-back">
                <ArrowLeft size={20} color={colors.foreground} strokeWidth={2} />
              </Pressable>
              <Text style={styles.fieldTitle}>添加链接</Text>
              <Pressable onPress={addLink} hitSlop={8} disabled={linkBusy} testID="link-add-done">
                {linkBusy ? (
                  <ActivityIndicator size="small" color={colors.foreground} />
                ) : (
                  <Text style={styles.fieldDone}>完成</Text>
                )}
              </Pressable>
            </View>
            <TextInput
              testID="link-url"
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={styles.fieldInput}
              value={linkUrl}
              onChangeText={setLinkUrl}
              placeholder="网址"
              placeholderTextColor={colors.mutedForeground}
            />
            <TextInput
              testID="link-title"
              style={styles.fieldInput}
              value={linkTitle}
              onChangeText={setLinkTitle}
              placeholder="标题（选填）"
              placeholderTextColor={colors.mutedForeground}
              maxLength={40}
            />
            <Text style={styles.fieldHint}>链接会显示在你的主页上。</Text>
            {error ? <Text style={styles.modalError}>{error}</Text> : null}
          </View>
        </View>
      </View>
      </View>
    </Modal>
  );
}

export default function MeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { wide } = useBreakpoint();
  const { userId } = useSession();
  const { current: playingTrack } = useAudioPlayer();

  const [tab, setTab] = useState<ProfileTab>('media');
  const [editing, setEditing] = useState(false);
  /** 粉丝 / 关注弹窗 */
  const [followSheet, setFollowSheet] = useState<'followers' | 'following' | null>(null);
  /** 日常浏览与新建弹层 */
  const [storyViewer, setStoryViewer] = useState<{ stories: StoryItem[]; title: string } | null>(null);
  const [creatingStory, setCreatingStory] = useState(false);
  /** 音乐 Tab 弹窗 */
  const [createColKind, setCreateColKind] = useState<'playlist' | 'album' | null>(null);
  const [uploadTrackOpen, setUploadTrackOpen] = useState(false);
  const [addTrackTarget, setAddTrackTarget] = useState<TrackItem | null>(null);
  /** 收藏 Tab 分类状态（0 = 默认「收藏夹」） */
  const [activeFolderId, setActiveFolderId] = useState<number>(0);
  const [folderModal, setFolderModal] = useState<
    { mode: 'create' | 'rename'; folderId?: number; initialName?: string } | null
  >(null);

  const profile = useResource<UserProfile>(userId == null ? null : `/api/users/${userId}`, { refreshOnBump: true });
  const posts = useResource<Paged<PostItem>>(userId == null ? null : `/api/posts?author=${userId}&size=100`, { refreshOnBump: true });
  const tracks = useResource<Paged<TrackItem>>(userId == null ? null : `/api/tracks?artistId=${userId}&size=50`, { refreshOnBump: true });
  const likedTracksRes = useResource<TrackItem[]>(userId == null ? null : '/api/tracks/liked?limit=50', { refreshOnBump: true });
  const myColsRes = useResource<CollectionItem[]>(userId == null ? null : '/api/collections?mine=true&limit=50', { refreshOnBump: true });
  const savedColsRes = useResource<CollectionItem[]>(userId == null ? null : '/api/collections?saved=true&limit=50', { refreshOnBump: true });
  const foldersRes = useResource<SaveFoldersPayload>(userId == null ? null : '/api/saves/folders', { refreshOnBump: true });
  const savedPostsRes = useResource<PostItem[]>(
    userId == null ? null : `/api/saves/posts?folderId=${activeFolderId}&limit=100`,
    { refreshOnBump: true },
  );
  const meta = useResource<Meta>('/api/meta');
  const stories = useResource<StoryItem[]>(userId == null ? null : `/api/stories?userId=${userId}`, { refreshOnBump: true });

  const mounted = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!mounted.current) {
        mounted.current = true;
        return;
      }
      profile.reload(true);
      posts.reload(true);
      tracks.reload(true);
      likedTracksRes.reload(true);
      myColsRes.reload(true);
      savedColsRes.reload(true);
      foldersRes.reload(true);
      savedPostsRes.reload(true);
      stories.reload(true);
    }, [
      profile.reload,
      posts.reload,
      tracks.reload,
      likedTracksRes.reload,
      myColsRes.reload,
      savedColsRes.reload,
      foldersRes.reload,
      savedPostsRes.reload,
      stories.reload,
    ]),
  );

  const myPosts = posts.data?.list ?? [];
  const mediaPosts = useMemo(() => myPosts.filter(isMediaPost), [myPosts]);
  const textPosts = useMemo(() => myPosts.filter((p) => !isMediaPost(p)), [myPosts]);
  const myTracks = tracks.data?.list ?? [];
  const likedTracks = likedTracksRes.data ?? [];
  const myCols = myColsRes.data ?? [];
  const myAlbums = useMemo(() => myCols.filter((c) => c.kind === 'album'), [myCols]);
  const myPlaylists = useMemo(() => myCols.filter((c) => c.kind === 'playlist'), [myCols]);
  const savedCols = savedColsRes.data ?? [];
  const genres = useMemo(
    () => ['全部', ...(meta.data?.genres ?? []).filter((g) => g !== '全部')],
    [meta.data?.genres],
  );

  const defaultCount = foldersRes.data?.defaultCount ?? 0;
  const customFolders = foldersRes.data?.folders ?? [];
  const activeFolder = activeFolderId > 0 ? customFolders.find((f) => f.id === activeFolderId) ?? null : null;
  const activeFolderLabel = activeFolder ? activeFolder.name : '收藏夹';
  const savedPosts = savedPostsRes.data ?? [];

  if (userId == null) {
    return (
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: wide ? 20 : insets.top + 10 }]}>
          <Text style={styles.title}>我的</Text>
        </View>
        <View style={styles.guest}>
          <Text style={styles.guestTitle}>还没有登录</Text>
          <Text style={styles.guestHint}>
            登录后可以发帖、上传作品、点赞收藏，并收到回复和关注通知。
          </Text>
          <Pressable
            onPress={() => router.push('/login')}
            style={({ pressed }) => [styles.loginBtn, pressed && styles.pressed]}>
            <Text style={styles.loginText}>登录 / 注册</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const me = profile.data;
  const myStories = stories.data ?? [];
  const groupMap = new Map<string, StoryItem[]>();
  for (const s of myStories) {
    const key = s.title || '日常';
    const list = groupMap.get(key) ?? [];
    list.push(s);
    groupMap.set(key, list);
  }
  const storyGroups = groupMap.size
    ? Array.from(groupMap.entries()).map(([title, items]) => ({ title, items }))
    : [{ title: '日常', items: [] as StoryItem[] }];

  const share = () => {
    const url =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? `${window.location.origin}/u/${me?.handle ?? ''}`
        : `https://undercurrent.local/u/${me?.handle ?? ''}`;
    Share.share({
      message: `${me?.name ?? '我'} 的主页 · @${me?.handle ?? ''} — ${url}`,
    }).catch(() => {});
  };

  const deleteActiveFolder = () => {
    if (!activeFolder) return;
    confirmDanger(
      '删除收藏分类',
      `确定删除分类「${activeFolder.name}」吗？里面的内容不会丢失，会自动归回默认「收藏夹」。`,
      async () => {
        try {
          await api.delete(`/api/saves/folders/${activeFolder.id}`);
          setActiveFolderId(0);
          bumpRefresh();
          foldersRes.reload(true);
          savedPostsRes.reload(true);
          showActionToast('已删除分类，内容已归回「收藏夹」');
        } catch (e) {
          showActionToast(e instanceof Error ? e.message : '删除失败');
        }
      },
    );
  };

  const tabItems: { key: ProfileTab; label: string; Icon: typeof LayoutGrid }[] = [
    { key: 'media', label: '图视频', Icon: LayoutGrid },
    { key: 'text', label: '文字', Icon: AlignLeft },
    { key: 'music', label: '音乐', Icon: Disc3 },
    { key: 'saved', label: '收藏', Icon: Bookmark },
  ];

  // 非 Web 端图视频三列补齐行
  const mediaRows: (PostItem | null)[][] = [];
  if (Platform.OS !== 'web') {
    for (let i = 0; i < mediaPosts.length; i += 3) {
      const row: (PostItem | null)[] = mediaPosts.slice(i, i + 3);
      while (row.length < 3) row.push(null);
      mediaRows.push(row);
    }
  }

  const bannerUri = mediaUri(me?.banner);

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + (playingTrack ? 104 : 44) }}>
        <View
          style={[
            styles.profile,
            bannerUri && styles.profileWithBanner,
            { paddingTop: wide ? 40 : insets.top + 16 },
          ]}>
          {bannerUri ? (
            <>
              {Platform.OS === 'web'
                ? createElement('img', {
                    src: bannerUri,
                    alt: '',
                    style: {
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      objectPosition: 'center',
                      display: 'block',
                      pointerEvents: 'none',
                    },
                  })
                : <Image source={{ uri: bannerUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
              <View pointerEvents="none" style={styles.bannerScrim} />
            </>
          ) : null}
          <View style={[styles.identity, !wide && styles.identityCompact]}>
            <Avatar name={me?.name ?? '我'} hue={me?.hue ?? 122} avatar={me?.avatar} size={wide ? 160 : 96} />
            <View style={[styles.identityMain, !wide && styles.identityMainCompact]}>
              <View style={styles.nameRow}>
                <Text style={styles.name} numberOfLines={1}>
                  {me?.name ?? `用户 #${userId}`}
                </Text>
                {me?.verified ? <BadgeCheck size={22} color="#3897f0" strokeWidth={2} /> : null}
              </View>
              <Text style={styles.handle}>@{me?.handle ?? ''}</Text>
              <View style={styles.stats}>
                <Stat num={me?.posts ?? 0} label="帖子" onPress={() => setTab('media')} />
                <Stat num={me?.followers ?? 0} label="粉丝" onPress={() => setFollowSheet('followers')} />
                <Stat num={me?.following ?? 0} label="关注" onPress={() => setFollowSheet('following')} />
              </View>
              {me?.bio ? <Text style={styles.bio}>{me.bio}</Text> : null}
              {me?.role || me?.city ? (
                <Text style={styles.roleCity}>{[me?.role, me?.city].filter(Boolean).join(' · ')}</Text>
              ) : null}
              {me?.links?.map((link) => (
                <Pressable
                  key={link.id}
                  onPress={() => Linking.openURL(link.url)}
                  style={styles.linkRow}
                  hitSlop={4}>
                  <Link2 size={14} color={colors.mutedForeground} />
                  <Text style={styles.linkText} numberOfLines={1}>
                    {link.title || link.url}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.actions}>
            <Pressable
              testID="profile-edit"
              onPress={() => setEditing(true)}
              disabled={!me}
              style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}>
              <Pencil size={16} color={colors.foreground} strokeWidth={1.9} />
              <Text style={styles.actionText}>编辑主页</Text>
            </Pressable>
            <Pressable
              testID="profile-share"
              onPress={share}
              style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}>
              <Share2 size={16} color={colors.foreground} strokeWidth={1.9} />
              <Text style={styles.actionText}>分享主页</Text>
            </Pressable>
            {!wide ? (
              <Pressable
                testID="profile-settings"
                onPress={() => router.push('/settings')}
                accessibilityLabel="设置与外观"
                style={({ pressed }) => [styles.actionIconBtn, pressed && styles.pressed]}>
                <Settings size={18} color={colors.foreground} strokeWidth={1.9} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.highlights}
            contentContainerStyle={styles.highlightsContent}>
            {storyGroups.map((g) => {
              const latest = g.items[g.items.length - 1];
              const cover = latest?.mediaKind === 'image' ? latest.mediaUrl : me?.avatar;
              return (
                <HighlightCircle
                  key={g.title}
                  testID={`profile-story-${g.title}`}
                  label={g.title}
                  name={me?.name ?? '我'}
                  hue={me?.hue ?? 122}
                  cover={cover}
                  onPress={() =>
                    g.items.length > 0
                      ? setStoryViewer({ stories: g.items, title: g.title })
                      : setCreatingStory(true)
                  }
                />
              );
            })}
            <HighlightCircle
              testID="profile-story-add"
              variant="add"
              label="新建"
              onPress={() => setCreatingStory(true)}
            />
          </ScrollView>
        </View>

        {/* 从左到右纯图标：图视频 | 文字 | 音乐 | 收藏 */}
        <View style={[styles.tabsOuter, bannerUri && styles.tabsOuterFlush]}>
          <View style={styles.tabs} accessibilityRole="tablist" accessibilityLabel="主页栏目">
            {tabItems.map(({ key, label, Icon }) => {
              const active = tab === key;
              return (
                <Pressable
                  key={key}
                  testID={`profile-tab-${key}`}
                  accessibilityRole="tab"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: active }}
                  {...(Platform.OS === 'web' ? ({ title: label } as any) : null)}
                  onPress={() => setTab(key)}
                  style={styles.tab}>
                  <Icon
                    size={18}
                    strokeWidth={active ? 2.2 : 1.75}
                    color={active ? colors.strong : colors.mutedForeground}
                  />
                  <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
                  {active ? <View style={styles.tabBar} /> : null}
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* 1. 图视频：参照探索页 5 列竖版网格（窄屏自动降列） */}
        {tab === 'media' ? (
          mediaPosts.length === 0 ? (
            <View style={styles.empty}>
              {posts.loading ? (
                <ActivityIndicator color={colors.mutedForeground} />
              ) : posts.error ? (
                <Text style={styles.emptyText}>{posts.error}</Text>
              ) : (
                <Text style={styles.emptyText}>还没有发布过图片或视频动态</Text>
              )}
            </View>
          ) : Platform.OS === 'web' ? (
            <View testID="uc-profile-media-grid" style={styles.mediaGridWeb}>
              {mediaPosts.map((p, i) => (
                <PostGridTile
                  key={p.id}
                  post={p}
                  index={i}
                  aspectRatio={5 / 7}
                  onPress={() => router.push(`/post/${p.id}`)}
                />
              ))}
            </View>
          ) : (
            <View style={{ paddingTop: 8 }}>
              {mediaRows.map((row, ri) => (
                <View key={ri} style={styles.tileRow}>
                  {row.map((p, ci) =>
                    p ? (
                      <PostGridTile
                        key={p.id}
                        post={p}
                        index={ri * 3 + ci}
                        aspectRatio={5 / 7}
                        onPress={() => router.push(`/post/${p.id}`)}
                      />
                    ) : (
                      <View key={`sp-${ci}`} style={styles.tileSpacer} />
                    ),
                  )}
                </View>
              ))}
            </View>
          )
        ) : null}

        {/* 2. 文字：可读单列帖子流 */}
        {tab === 'text' ? (
          <View style={styles.feedCol}>
            {textPosts.length === 0 ? (
              <View style={styles.empty}>
                {posts.loading ? (
                  <ActivityIndicator color={colors.mutedForeground} />
                ) : posts.error ? (
                  <Text style={styles.emptyText}>{posts.error}</Text>
                ) : (
                  <Text style={styles.emptyText}>还没有发布过纯文字动态</Text>
                )}
              </View>
            ) : (
              textPosts.map((p) => <PostCard key={p.id} post={p} editorial />)
            )}
          </View>
        ) : null}

        {/* 3. 音乐：自己的作品/专辑 + 自建歌单 + 收藏的专辑/歌单 + 喜欢的单曲 */}
        {tab === 'music' ? (
          <ProfileMusicSection
            isSelf
            wide={wide}
            tracks={myTracks}
            albums={myAlbums}
            playlists={myPlaylists}
            savedCollections={savedCols}
            likedTracks={likedTracks}
            loading={tracks.loading || myColsRes.loading || savedColsRes.loading}
            onCreateCollection={(kind) => setCreateColKind(kind)}
            onUploadTrack={() => setUploadTrackOpen(true)}
            onAddTrackToCollection={(t) => setAddTrackTarget(t)}
          />
        ) : null}

        {/* 4. 收藏：默认「收藏夹」，支持自定义创建 / 重命名 / 删除分类 */}
        {tab === 'saved' ? (
          <View style={styles.savedWrap}>
            <View style={styles.folderBar}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.folderChipRow}
                accessibilityRole="tablist"
                accessibilityLabel="收藏分类">
                <Pressable
                  testID="profile-save-folder-0"
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeFolderId === 0 }}
                  onPress={() => setActiveFolderId(0)}
                  style={[styles.folderChip, activeFolderId === 0 && styles.folderChipActive]}>
                  <Folder
                    size={13}
                    strokeWidth={2}
                    color={activeFolderId === 0 ? colors.primaryForeground : colors.foreground}
                  />
                  <Text
                    style={[
                      styles.folderChipText,
                      activeFolderId === 0 && styles.folderChipTextActive,
                    ]}>
                    收藏夹 {defaultCount > 0 ? defaultCount : ''}
                  </Text>
                </Pressable>

                {customFolders.map((f) => {
                  const active = activeFolderId === f.id;
                  return (
                    <Pressable
                      key={f.id}
                      testID={`profile-save-folder-${f.id}`}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      onPress={() => setActiveFolderId(f.id)}
                      style={[styles.folderChip, active && styles.folderChipActive]}>
                      <Text
                        style={[styles.folderChipText, active && styles.folderChipTextActive]}
                        numberOfLines={1}>
                        {f.name}
                        {f.count > 0 ? ` ${f.count}` : ''}
                      </Text>
                    </Pressable>
                  );
                })}

                <Pressable
                  testID="profile-save-folder-add"
                  onPress={() => setFolderModal({ mode: 'create' })}
                  style={styles.folderAddChip}
                  accessibilityLabel="新建收藏分类">
                  <FolderPlus size={14} strokeWidth={2} color={colors.strong} />
                  <Text style={styles.folderAddText}>新建分类</Text>
                </Pressable>
              </ScrollView>
            </View>

            {activeFolder ? (
              <View style={styles.folderMetaBar}>
                <View style={styles.folderMetaLeft}>
                  <Folder size={14} strokeWidth={2} color={colors.mutedForeground} />
                  <Text style={styles.folderMetaTitle} numberOfLines={1}>{activeFolder.name}</Text>
                  <Text style={styles.folderMetaCount}>{activeFolder.count} 条</Text>
                </View>
                <View style={styles.folderMetaBtns}>
                  <Pressable
                    testID="profile-save-folder-rename"
                    onPress={() =>
                      setFolderModal({
                        mode: 'rename',
                        folderId: activeFolder.id,
                        initialName: activeFolder.name,
                      })
                    }
                    style={styles.folderMetaBtn}>
                    <Pencil size={13} strokeWidth={2} color={colors.foreground} />
                    <Text style={styles.folderMetaBtnText}>重命名</Text>
                  </Pressable>
                  <Pressable
                    testID="profile-save-folder-delete"
                    onPress={deleteActiveFolder}
                    style={styles.folderMetaBtn}>
                    <Trash2 size={13} strokeWidth={2} color={colors.destructive} />
                    <Text style={[styles.folderMetaBtnText, { color: colors.destructive }]}>删除</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            <View style={styles.feedCol}>
              {foldersRes.error || savedPostsRes.error ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyText}>
                    {foldersRes.error ?? savedPostsRes.error ?? '加载失败'}
                  </Text>
                </View>
              ) : savedPostsRes.loading && savedPosts.length === 0 ? (
                <View style={styles.empty}>
                  <ActivityIndicator color={colors.mutedForeground} />
                </View>
              ) : savedPosts.length === 0 ? (
                <View style={styles.empty}>
                  <Bookmark size={24} strokeWidth={1.6} color={colors.mutedForeground} />
                  <Text style={styles.emptyText}>
                    「{activeFolderLabel}」里还没有收藏内容
                  </Text>
                </View>
              ) : (
                savedPosts.map((p) => (
                  <PostCard
                    key={p.id}
                    post={p}
                    editorial
                    folderLabel={activeFolderLabel}
                    currentFolderId={activeFolderId}
                    onFolderChanged={() => {
                      foldersRes.reload(true);
                      savedPostsRes.reload(true);
                    }}
                    onSavedChange={() => {
                      foldersRes.reload(true);
                      savedPostsRes.reload(true);
                    }}
                  />
                ))
              )}
            </View>
          </View>
        ) : null}
      </ScrollView>

      {editing && me ? (
        <EditProfileModal
          profile={me}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            profile.reload();
          }}
          onAvatarChanged={profile.reload}
        />
      ) : null}

      {followSheet ? (
        <FollowListSheet
          mode={followSheet}
          userId={(userId ?? me?.id ?? 0) as number}
          onClose={() => setFollowSheet(null)}
        />
      ) : null}

      <StoryViewerModal
        visible={Boolean(storyViewer)}
        stories={storyViewer?.stories ?? []}
        isOwner
        onClose={() => setStoryViewer(null)}
        onAdd={() => setCreatingStory(true)}
        onDeleted={(deletedId) => {
          setStoryViewer((prev) =>
            prev ? { ...prev, stories: prev.stories.filter((s) => s.id !== deletedId) } : null,
          );
          stories.reload(true);
        }}
      />

      <StoryCreatorModal
        visible={creatingStory}
        onClose={() => setCreatingStory(false)}
        onCreated={() => stories.reload(true)}
      />

      <CreateCollectionModal
        visible={createColKind != null}
        defaultKind={createColKind ?? 'playlist'}
        onClose={() => setCreateColKind(null)}
        onCreated={(created) => {
          myColsRes.reload(true);
          router.push(`/collection/${created.id}` as any);
        }}
      />

      <UploadTrackModal
        visible={uploadTrackOpen}
        genres={genres}
        onClose={() => setUploadTrackOpen(false)}
        onCreated={() => {
          tracks.reload(true);
          bumpRefresh();
        }}
      />

      <AddToCollectionModal
        trackId={addTrackTarget?.id ?? null}
        trackTitle={addTrackTarget?.title}
        onClose={() => setAddTrackTarget(null)}
        onChanged={() => myColsRes.reload(true)}
      />

      <FolderNameModal
        visible={folderModal != null}
        mode={folderModal?.mode ?? 'create'}
        folderId={folderModal?.folderId ?? null}
        initialName={folderModal?.initialName ?? ''}
        onClose={() => setFolderModal(null)}
        onDone={(savedFolder) => {
          foldersRes.reload(true);
          if (folderModal?.mode === 'create') {
            setActiveFolderId(savedFolder.id);
            showActionToast(`已创建分类「${savedFolder.name}」`);
          } else {
            showActionToast(`已重命名为「${savedFolder.name}」`);
          }
          savedPostsRes.reload(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: { ...type.title, color: colors.foreground, fontSize: 16, fontWeight: '700' },
  profile: { paddingHorizontal: space.lg, paddingTop: 28, alignItems: 'center', position: 'relative', overflow: 'hidden', width: '100%' },
  profileWithBanner: { paddingBottom: 24 },
  bannerScrim: {
    ...StyleSheet.absoluteFill,
    ...(Platform.OS === 'web'
      ? ({ backgroundImage: 'var(--uc-banner-scrim)' } as any)
      : { backgroundColor: 'rgba(0,0,0,0.45)' }),
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 40, justifyContent: 'center', width: '100%', maxWidth: 660 },
  identityCompact: { gap: 18 },
  identityMain: { flex: 1, minWidth: 0, maxWidth: 360, gap: 4 },
  identityMainCompact: { maxWidth: '100%' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 26, lineHeight: 32, fontWeight: '700', color: colors.strong },
  handle: { fontSize: 15, color: colors.mutedForeground },
  stats: { flexDirection: 'row', gap: 22, marginTop: 12 },
  stat: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  statNum: { fontSize: 17, fontWeight: '700', color: colors.strong, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 15, color: colors.mutedForeground },
  bio: { marginTop: 14, fontSize: 16, lineHeight: 24, color: colors.strong },
  roleCity: { marginTop: 6, fontSize: 14, color: colors.mutedForeground },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  linkText: { fontSize: 14, color: colors.foreground },
  actions: { flexDirection: 'row', gap: 10, marginTop: 22, width: '100%', maxWidth: 520 },
  actionBtn: {
    flex: 1,
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  actionText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.strong },
  actionIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
  highlights: { marginTop: 26, width: '100%', maxWidth: 660 },
  highlightsContent: { paddingHorizontal: 4 },
  tabsOuter: {
    width: '100%',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    marginTop: 24,
  },
  tabsOuterFlush: { marginTop: 0 },
  tabs: {
    width: '100%',
    flexDirection: 'row',
    gap: 24,
    paddingHorizontal: space.lg,
  },
  tab: {
    flex: 1,
    height: 48,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tabLabel: { fontSize: 13, lineHeight: 18, fontWeight: '500', color: colors.mutedForeground },
  tabLabelActive: { fontWeight: '700', color: colors.strong },
  tabBar: {
    position: 'absolute',
    bottom: -1,
    width: 48,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.strong,
  },
  tileRow: { gap: 2, paddingHorizontal: 8 },
  tile: { flex: 1, aspectRatio: 5 / 7, marginBottom: 2, backgroundColor: colors.accent, overflow: 'hidden' },
  tileSpacer: { flex: 1, aspectRatio: 5 / 7, marginBottom: 2 },
  tilePressed: { opacity: 0.75 },
  tileFallback: { alignItems: 'center', justifyContent: 'center' },
  tileGlyph: { fontSize: 42, fontWeight: '700' },
  tileText: {
    fontSize: 13, lineHeight: 19, paddingHorizontal: 14, textAlign: 'center',
    color: 'rgba(255,255,255,0.92)',
  },
  videoBox: { backgroundColor: '#000', overflow: 'hidden' },
  videoBadge: {
    position: 'absolute', right: 8, top: 8, width: 22, height: 22, borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.68)', alignItems: 'center', justifyContent: 'center',
  },
  tileOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.42)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    opacity: 0,
  },
  tileStat: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  tileStatText: { fontSize: 14, fontWeight: '700', color: '#fff', fontVariant: ['tabular-nums'] },
  empty: { paddingVertical: 52, alignItems: 'center', gap: 10 },
  emptyText: { fontSize: 13, color: colors.mutedForeground },
  mediaGridWeb: { width: '100%' },
  feedCol: {
    width: '100%',
    maxWidth: 660 + space.lg * 2,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
  },
  savedWrap: {
    width: '100%',
    gap: 8,
  },
  folderBar: {
    width: '100%',
    maxWidth: 660 + space.lg * 2,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    paddingTop: 16,
    paddingBottom: 6,
  },
  folderChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 8,
  },
  folderChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.background,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', flexShrink: 0 } as any) : null),
  },
  folderChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  folderChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.foreground,
    fontVariant: ['tabular-nums'],
  },
  folderChipTextActive: {
    color: colors.primaryForeground,
    fontWeight: '700',
  },
  folderAddChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: radius.full,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', flexShrink: 0 } as any) : null),
  },
  folderAddText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.strong,
  },
  folderMetaBar: {
    width: '100%',
    maxWidth: 660,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: space.lg,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  folderMetaLeft: { flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1, minWidth: 0 },
  folderMetaTitle: { fontSize: 13, fontWeight: '700', color: colors.strong },
  folderMetaCount: { fontSize: 12, color: colors.mutedForeground, fontVariant: ['tabular-nums'] },
  folderMetaBtns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  folderMetaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  folderMetaBtnText: { fontSize: 12, fontWeight: '600', color: colors.foreground },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: 20,
  },
  modal: {
    width: '100%',
    maxWidth: 600,
    maxHeight: '88%',
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  /** 两页横向排列，靠 translateX 滑动切换（同侧边菜单「外观」面板） */
  pages: { flexDirection: 'row', alignItems: 'flex-start' },
  page: { width: '100%', paddingHorizontal: 24, paddingTop: 18, paddingBottom: 20 },
  pageHidden: { display: 'none' },
  editHeadWrap: {
    position: 'relative',
    zIndex: 30,
  },
  editHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
  },
  editCancel: { fontSize: 15, fontWeight: '600', color: colors.foreground },
  avatarPicker: { position: 'relative' },
  avatarBusy: { position: 'absolute', top: 12, left: 12 },
  /** 悬浮在右上角头像下方：不挤占表单高度，避免触发 6 项表单或底部「完成」按钮被裁切 */
  avatarMenu: {
    position: 'absolute',
    top: 50,
    right: 0,
    zIndex: 40,
    minWidth: 150,
    backgroundColor: colors.menuBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.menuBorder,
    paddingVertical: 4,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 10px 28px rgba(0,0,0,0.22)' } as any) : { elevation: 8 }),
  },
  avatarMenuItem: { paddingHorizontal: 14, paddingVertical: 10 },
  avatarMenuRemoveItem: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  avatarMenuText: { fontSize: 13, color: colors.foreground },
  avatarMenuRemove: { fontSize: 13, color: colors.destructive },
  bannerEditWrap: { paddingBottom: 12 },
  bannerEditBox: {
    height: 86,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: colors.elevated,
  },
  bannerEditEmpty: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
  },
  bannerEditScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  bannerEditHit: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  bannerEditPlaceholder: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bannerEditPlaceholderText: { fontSize: 13, fontWeight: '500', color: colors.mutedForeground },
  bannerEditActions: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bannerEditPill: {
    height: 26,
    paddingHorizontal: 10,
    borderRadius: radius.full,
    backgroundColor: 'rgba(0,0,0,0.58)',
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  bannerEditRemovePill: { backgroundColor: 'rgba(217,45,58,0.82)' },
  bannerEditPillText: { fontSize: 12, fontWeight: '600', color: '#ffffff' },
  /** 每行：上标签、下值，底部分隔线（参照 Threads 编辑页） */
  editRow: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 4,
  },
  editRowLast: { borderBottomWidth: 0 },
  editLabel: { fontSize: 13, fontWeight: '700', color: colors.foreground },
  editValue: { fontSize: 16, lineHeight: 22, color: colors.foreground },
  editReadonly: { fontSize: 16, lineHeight: 22, color: colors.foreground },
  /** 二级填写层（参照 Threads「编辑个性签名」） */
  fieldHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  fieldTitle: { fontSize: 15, fontWeight: '700', color: colors.foreground },
  fieldDone: { fontSize: 15, fontWeight: '600', color: colors.foreground },
  fieldInput: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.foreground,
    padding: 0,
    marginTop: 16,
    minHeight: 40,
  },
  fieldInputMulti: { minHeight: 150, textAlignVertical: 'top' },
  fieldHint: { fontSize: 13, color: colors.mutedForeground, marginTop: 18, textAlign: 'center' },
  fieldHeadSpacer: { width: 20 },
  linkAddRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 56,
    marginTop: 6,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.elevated,
  },
  linkAddText: { fontSize: 15, fontWeight: '700', color: colors.foreground },
  linkList: { marginTop: 12, maxHeight: 260 },
  linkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  linkItemText: { flex: 1 },
  linkItemTitle: { fontSize: 15, fontWeight: '700', color: colors.foreground },
  linkItemUrl: { fontSize: 12, color: colors.mutedForeground, marginTop: 3 },
  modalError: { fontSize: 12, color: colors.destructive, paddingTop: 10 },
  doneBtn: {
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.foreground,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  doneText: { fontSize: 14, fontWeight: '700', color: colors.background },
  guest: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: 10 },
  guestTitle: { fontSize: 17, fontWeight: '700', color: colors.foreground },
  guestHint: { fontSize: 12, color: colors.mutedForeground, textAlign: 'center', lineHeight: 20, maxWidth: 320 },
  loginBtn: {
    marginTop: space.sm,
    height: 40,
    paddingHorizontal: 22,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginText: { fontSize: 14, fontWeight: '700', color: colors.primaryForeground },
});
