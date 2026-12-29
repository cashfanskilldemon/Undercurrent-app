import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Bell,
  EyeOff,
  Home,
  Search,
  Shield,
  UserCog,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { confirmDanger } from '@/components/moderation-modals';
import { showActionToast } from '@/components/save-folder-modal';
import {
  ChipGroup,
  Divider,
  LinkItem,
  SectionCard,
  SegmentedControl,
  SETTINGS_MODULES,
  SwitchItem,
  type SettingsModuleKey,
} from '@/components/settings-sections';
import { colors, radius, space } from '@/constants/theme';
import { api } from '@/lib/api';
import { signOut } from '@/lib/auth';
import { useAudioPlayer } from '@/lib/player';
import { bumpRefresh } from '@/lib/refresh';
import { useSession } from '@/lib/session';
import {
  clearLocalRecentTracks,
  clearLocalSearchHistory,
  DEFAULT_SERVER_SETTINGS,
  readLocalPrefs,
  saveLocalPrefs,
  saveServerSettingsCache,
  type LocalPrefs,
  type ServerSettings,
} from '@/lib/settings';
import { SOUND_DYNAMIC_KEY, SOUND_MESSAGE_KEY } from '@/lib/sound';
import { readThemeChoice, saveTheme, type ThemeChoice } from '@/lib/theme-mode';
import type { PostItem, UserProfile } from '@/lib/types';
import { setDmUnreadCount, setUnreadCount } from '@/lib/unread';
import { useBreakpoint } from '@/lib/use-breakpoint';

type NotifyPrefs = { like: boolean; reply: boolean; follow: boolean };
type SessionRow = {
  id: number;
  browser: string;
  os: string;
  ip?: string | null;
  lastActiveAt?: string;
  current?: boolean;
};
type FollowRequestRow = {
  id: number;
  name: string;
  handle: string;
  hue: number;
  avatar?: string | null;
  createdAt?: string;
};
type ReportRow = {
  id: number;
  targetType: string;
  targetId: number;
  reason: string;
  detail?: string | null;
  status: string;
  createdAt?: string;
};

const MODULE_ICONS: Record<SettingsModuleKey, typeof Shield> = {
  account: UserCog,
  dashboard: Home,
  notifications: Bell,
  privacy: Shield,
};

const TARGET_LABEL: Record<string, string> = {
  post: '帖子',
  track: '作品',
  plugin: '插件',
  user: '用户',
  reply: '回复',
  track_comment: '评论',
};

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function readSound(key: string): boolean {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return true;
  try {
    return localStorage.getItem(key) !== 'off';
  } catch {
    return true;
  }
}

function saveSound(key: string, on: boolean) {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    // 隐私模式忽略
  }
}

function notifyToast(msg: string) {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    showActionToast(msg);
  }
}

function currentSessionLabel(): { browser: string; os: string } {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') {
    return { browser: 'Undercurrent App', os: Platform.OS };
  }
  const ua = navigator.userAgent || '';
  const browser = ua.includes('Edg/')
    ? 'Microsoft Edge'
    : ua.includes('Chrome/')
      ? 'Chrome'
      : ua.includes('Firefox/')
        ? 'Firefox'
        : ua.includes('Safari/')
          ? 'Safari'
          : 'Web 浏览器';
  const os = ua.includes('Windows')
    ? 'Windows'
    : ua.includes('Mac OS')
      ? 'macOS'
      : ua.includes('Android')
        ? 'Android'
        : ua.includes('iPhone') || ua.includes('iPad')
          ? 'iOS'
          : ua.includes('Linux')
            ? 'Linux'
            : '未知系统';
  return { browser, os };
}

/** 设置中心：桌面左分类栏 + 右侧卡片详情；移动端一级列表 → 二级详情；内容参照 Tumblr 精简实用项 */
export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { wide, width } = useBreakpoint();
  const isTwoCol = wide && width >= 960;
  const { userId, setUserId } = useSession();
  const { close: closePlayer } = useAudioPlayer();

  const [activeKey, setActiveKey] = useState<SettingsModuleKey>('account');
  const [mobileDetail, setMobileDetail] = useState(false);
  const [search, setSearch] = useState('');
  const [saveBadge, setSaveBadge] = useState('');
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [me, setMe] = useState<UserProfile | null>(null);
  const [srv, setSrv] = useState<ServerSettings>(DEFAULT_SERVER_SETTINGS);
  const [srvError, setSrvError] = useState('');
  const [prefs, setPrefs] = useState<NotifyPrefs>({ like: true, reply: true, follow: true });
  const [local, setLocal] = useState<LocalPrefs>(() => readLocalPrefs());
  const [theme, setTheme] = useState<ThemeChoice>(() => readThemeChoice());
  const [soundDynamic, setSoundDynamic] = useState(() => readSound(SOUND_DYNAMIC_KEY));
  const [soundMessage, setSoundMessage] = useState(() => readSound(SOUND_MESSAGE_KEY));

  // 内联展开编辑（密码 / 已过滤标签 / 已过滤内容 / 删除账户）
  const [pwdOpen, setPwdOpen] = useState(false);
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdMsg, setPwdMsg] = useState('');
  const [pwdOk, setPwdOk] = useState(false);

  const [tagEditOpen, setTagEditOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [kwEditOpen, setKwEditOpen] = useState(false);
  const [kwDraft, setKwDraft] = useState('');

  const [delOpen, setDelOpen] = useState(false);
  const [delPwd, setDelPwd] = useState('');
  const [delBusy, setDelBusy] = useState(false);
  const [delMsg, setDelMsg] = useState('');

  const [quietStartDraft, setQuietStartDraft] = useState(DEFAULT_SERVER_SETTINGS.notifications.quietStart);
  const [quietEndDraft, setQuietEndDraft] = useState(DEFAULT_SERVER_SETTINGS.notifications.quietEnd);

  // 管理列表（黑名单 / 不看他 / 限制 / 举报 / 活跃会话 / 关注申请）
  const [blocks, setBlocks] = useState<UserProfile[]>([]);
  const [mutes, setMutes] = useState<UserProfile[]>([]);
  const [restrictions, setRestrictions] = useState<PostItem[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [followReqs, setFollowReqs] = useState<FollowRequestRow[]>([]);
  const [modLoading, setModLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const sessionInfo = useMemo(() => currentSessionLabel(), []);

  const flashSaved = useCallback((label = '已保存') => {
    setSaveBadge(label);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => setSaveBadge(''), 1800);
  }, []);

  useEffect(() => () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
  }, []);

  const [reloadTick, setReloadTick] = useState(0);

  const loadModeration = useCallback(async () => {
    if (userId == null) return;
    setModLoading(true);
    try {
      const [b, m, r, rp, ss, fr] = await Promise.all([
        api.get<UserProfile[]>('/api/users/blocks').catch(() => []),
        api.get<UserProfile[]>('/api/users/me/mutes').catch(() => []),
        api.get<PostItem[]>('/api/users/me/restrictions').catch(() => []),
        api.get<ReportRow[]>('/api/users/me/reports').catch(() => []),
        api.get<SessionRow[]>('/api/users/me/sessions').catch(() => []),
        api.get<FollowRequestRow[]>('/api/users/me/follow-requests').catch(() => []),
      ]);
      setBlocks(b ?? []);
      setMutes(m ?? []);
      setRestrictions(r ?? []);
      setReports(rp ?? []);
      setSessions(ss ?? []);
      setFollowReqs(fr ?? []);
    } finally {
      setModLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (userId == null) return;
    let alive = true;
    api.get<UserProfile>(`/api/users/${userId}`).then((u) => alive && setMe(u)).catch(() => {});
    api.get<NotifyPrefs>('/api/users/me/preferences').then((p) => {
      if (alive && p) setPrefs({ like: Boolean(p.like), reply: Boolean(p.reply), follow: Boolean(p.follow) });
    }).catch(() => {});
    api.get<ServerSettings>('/api/users/me/settings').then((s) => {
      if (!alive || !s) return;
      const merged: ServerSettings = {
        accountEmail: s.accountEmail ?? null,
        privacy: { ...DEFAULT_SERVER_SETTINGS.privacy, ...s.privacy },
        moderation: { ...DEFAULT_SERVER_SETTINGS.moderation, ...s.moderation },
        notifications: { ...DEFAULT_SERVER_SETTINGS.notifications, ...s.notifications },
        creator: { ...DEFAULT_SERVER_SETTINGS.creator, ...s.creator },
      };
      setSrv(merged);
      saveServerSettingsCache(merged);
      setQuietStartDraft(merged.notifications.quietStart);
      setQuietEndDraft(merged.notifications.quietEnd);
      setSrvError('');
    }).catch((err) => {
      if (!alive) return;
      setSrvError(err instanceof Error ? err.message : '扩展设置加载失败（请重启后端后刷新）');
    });
    loadModeration();
    return () => { alive = false; };
  }, [userId, loadModeration, reloadTick]);

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return SETTINGS_MODULES;
    return SETTINGS_MODULES.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.desc.toLowerCase().includes(q) ||
        m.keywords.toLowerCase().includes(q),
    );
  }, [search]);

  useEffect(() => {
    if (isTwoCol && filteredModules.length > 0 && !filteredModules.some((m) => m.key === activeKey)) {
      setActiveKey(filteredModules[0].key);
    }
  }, [isTwoCol, filteredModules, activeKey]);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/me'));

  const patchServer = async <K extends keyof ServerSettings>(
    section: K,
    patch: Partial<NonNullable<ServerSettings[K]>>,
  ) => {
    const prev = srv;
    setSrv({
      ...srv,
      [section]: { ...(srv[section] as object), ...(patch as object) },
    });
    setSrvError('');
    try {
      const saved = await api.put<ServerSettings>('/api/users/me/settings', { [section]: patch });
      if (saved) {
        const merged: ServerSettings = {
          accountEmail: saved.accountEmail ?? srv.accountEmail,
          privacy: { ...DEFAULT_SERVER_SETTINGS.privacy, ...saved.privacy },
          moderation: { ...DEFAULT_SERVER_SETTINGS.moderation, ...saved.moderation },
          notifications: { ...DEFAULT_SERVER_SETTINGS.notifications, ...saved.notifications },
          creator: { ...DEFAULT_SERVER_SETTINGS.creator, ...saved.creator },
        };
        setSrv(merged);
        saveServerSettingsCache(merged);
      } else {
        saveServerSettingsCache(srv);
      }
      if (section === 'moderation') bumpRefresh();
      flashSaved();
    } catch (err) {
      setSrv(prev);
      const msg = err instanceof Error ? err.message : '保存失败';
      setSrvError(msg);
      notifyToast(msg);
    }
  };

  const patchLocal = (patch: Partial<LocalPrefs>) => {
    setLocal(saveLocalPrefs(patch));
    flashSaved();
  };

  const toggleNotifyPref = async (key: keyof NotifyPrefs) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try {
      const r = await api.put<NotifyPrefs>('/api/users/me/preferences', next);
      setPrefs({ like: Boolean(r.like), reply: Boolean(r.reply), follow: Boolean(r.follow) });
      flashSaved();
    } catch (err) {
      setPrefs(prefs);
      notifyToast(err instanceof Error ? err.message : '保存失败');
    }
  };

  const toggleSound = (kind: 'dynamic' | 'message') => {
    if (kind === 'dynamic') {
      const v = !soundDynamic;
      setSoundDynamic(v);
      saveSound(SOUND_DYNAMIC_KEY, v);
    } else {
      const v = !soundMessage;
      setSoundMessage(v);
      saveSound(SOUND_MESSAGE_KEY, v);
    }
    flashSaved();
  };

  const toggleDesktopNotify = async () => {
    const next = !srv.notifications.desktopNotify;
    if (next && Platform.OS === 'web' && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') {
          notifyToast('浏览器未授予通知权限');
          return;
        }
      } catch {
        // 忽略权限异常
      }
    }
    await patchServer('notifications', { desktopNotify: next });
  };

  const saveQuietWindow = async () => {
    if (!TIME_RE.test(quietStartDraft) || !TIME_RE.test(quietEndDraft)) {
      notifyToast('时间格式需为 HH:mm（例如 23:00）');
      return;
    }
    await patchServer('notifications', { quietStart: quietStartDraft, quietEnd: quietEndDraft });
  };

  const addFilterItem = async (field: 'mutedTags' | 'mutedKeywords') => {
    const raw = (field === 'mutedTags' ? tagDraft : kwDraft).trim();
    const cleaned = field === 'mutedTags' ? raw.replace(/^#+/, '').trim() : raw;
    if (!cleaned) return;
    if (cleaned.length > 32) {
      notifyToast('单项最多 32 字');
      return;
    }
    const list = srv.moderation[field];
    if (list.length >= 50) {
      notifyToast('最多添加 50 项');
      return;
    }
    if (list.includes(cleaned)) {
      if (field === 'mutedTags') setTagDraft('');
      else setKwDraft('');
      return;
    }
    if (field === 'mutedTags') setTagDraft('');
    else setKwDraft('');
    await patchServer('moderation', { [field]: [...list, cleaned] });
  };

  const removeFilterItem = async (field: 'mutedTags' | 'mutedKeywords', item: string) => {
    await patchServer('moderation', {
      [field]: srv.moderation[field].filter((v) => v !== item),
    });
  };

  const unblock = async (u: UserProfile) => {
    try {
      await api.delete(`/api/users/${u.id}/block`);
      setBlocks((prev) => prev.filter((item) => item.id !== u.id));
      bumpRefresh();
      flashSaved('已解除拉黑');
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : '操作失败');
    }
  };

  const unmute = async (u: UserProfile) => {
    try {
      await api.delete(`/api/users/${u.id}/mute`);
      setMutes((prev) => prev.filter((item) => item.id !== u.id));
      bumpRefresh();
      flashSaved('已恢复看他');
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : '操作失败');
    }
  };

  const unrestrict = async (p: PostItem) => {
    try {
      await api.post(`/api/posts/${p.id}/restrict`);
      setRestrictions((prev) => prev.filter((item) => item.id !== p.id));
      bumpRefresh();
      flashSaved('已恢复正常权重');
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : '操作失败');
    }
  };

  const submitPassword = async () => {
    setPwdMsg('');
    setPwdOk(false);
    if (!curPwd || !newPwd) {
      setPwdMsg('请填写当前密码与新密码');
      return;
    }
    if (newPwd.length < 6) {
      setPwdMsg('新密码至少 6 位');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdMsg('两次输入的新密码不一致');
      return;
    }
    setPwdBusy(true);
    try {
      await api.post('/api/auth/change-password', { currentPassword: curPwd, newPassword: newPwd });
      setCurPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setPwdOk(true);
      setPwdMsg('密码已更新');
      flashSaved('密码已更新');
    } catch (err) {
      setPwdMsg(err instanceof Error ? err.message : '修改失败');
    } finally {
      setPwdBusy(false);
    }
  };

  const revokeSession = async (s: SessionRow) => {
    try {
      await api.delete(`/api/users/me/sessions/${s.id}`);
      setSessions((prev) => prev.filter((item) => item.id !== s.id));
      flashSaved('已移除设备');
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleFollowReq = async (req: FollowRequestRow, approve: boolean) => {
    try {
      await api.post(`/api/users/me/follow-requests/${req.id}/${approve ? 'approve' : 'reject'}`);
      setFollowReqs((prev) => prev.filter((item) => item.id !== req.id));
      bumpRefresh();
      flashSaved(approve ? '已通过关注' : '已拒绝申请');
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleLogout = () => {
    confirmDanger('退出登录', '确定要退出当前账号吗？', () => {
      api.post('/api/auth/logout').catch(() => {});
      closePlayer();
      signOut();
      setUnreadCount(0);
      setDmUnreadCount(0);
      setUserId(null);
      router.replace('/login');
    });
  };

  const submitDeactivate = async () => {
    setDelMsg('');
    if (!delPwd) {
      setDelMsg('请输入当前密码以确认注销');
      return;
    }
    setDelBusy(true);
    try {
      await api.deleteWithBody('/api/users/me', { password: delPwd });
      closePlayer();
      signOut();
      setUnreadCount(0);
      setDmUnreadCount(0);
      setUserId(null);
      router.replace('/login');
    } catch (err) {
      setDelMsg(err instanceof Error ? err.message : '注销失败');
    } finally {
      setDelBusy(false);
    }
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const payload = await api.get<Record<string, unknown>>('/api/users/me/export');
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `undercurrent-export-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }
      flashSaved('已导出 JSON');
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : '导出失败');
    } finally {
      setExporting(false);
    }
  };

  const activeMeta = SETTINGS_MODULES.find((m) => m.key === activeKey) ?? SETTINGS_MODULES[0];

  const renderContent = () => {
    switch (activeKey) {
      case 'account':
        return (
          <>
            <SectionCard title="电子邮件与账号" desc="当前登录账号与绑定邮箱">
              <View style={styles.inlineBetween}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={styles.plainValue}>{srv.accountEmail ?? '未绑定邮箱'}</Text>
                  {me?.handle ? <Text style={styles.subText}>@{me.handle}</Text> : null}
                </View>
                <Pressable onPress={() => router.push('/me')} style={styles.outlineBtn}>
                  <Text style={styles.outlineBtnText}>编辑资料</Text>
                </Pressable>
              </View>
            </SectionCard>

            <SectionCard
              title="密码"
              desc="点击右侧按钮修改登录密码"
              right={
                <Pressable
                  onPress={() => { setPwdOpen((v) => !v); setPwdMsg(''); }}
                  style={styles.outlineBtn}
                  accessibilityLabel={pwdOpen ? '收起修改密码' : '修改密码'}>
                  <Text style={styles.outlineBtnText}>{pwdOpen ? '收起' : '修改密码'}</Text>
                </Pressable>
              }>
              {!pwdOpen ? (
                <Text style={styles.plainValue}>••••••••••</Text>
              ) : (
                <View style={{ gap: 10 }}>
                  <TextInput
                    value={curPwd}
                    onChangeText={setCurPwd}
                    placeholder="当前密码"
                    placeholderTextColor={colors.mutedForeground}
                    secureTextEntry
                    style={styles.input}
                  />
                  <TextInput
                    value={newPwd}
                    onChangeText={setNewPwd}
                    placeholder="新密码（至少 6 位）"
                    placeholderTextColor={colors.mutedForeground}
                    secureTextEntry
                    style={styles.input}
                  />
                  <TextInput
                    value={confirmPwd}
                    onChangeText={setConfirmPwd}
                    placeholder="再次输入新密码"
                    placeholderTextColor={colors.mutedForeground}
                    secureTextEntry
                    style={styles.input}
                  />
                  {pwdMsg ? (
                    <Text style={[styles.subText, { color: pwdOk ? colors.strong : colors.destructive }]}>{pwdMsg}</Text>
                  ) : null}
                  <View style={styles.btnRow}>
                    <Pressable onPress={submitPassword} disabled={pwdBusy} style={[styles.primaryBtn, pwdBusy && { opacity: 0.6 }]}>
                      {pwdBusy ? <ActivityIndicator size="small" color={colors.primaryForeground} /> : <Text style={styles.primaryBtnText}>更新密码</Text>}
                    </Pressable>
                    <Pressable onPress={() => { setPwdOpen(false); setPwdMsg(''); }} style={styles.outlineBtn}>
                      <Text style={styles.outlineBtnText}>取消</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </SectionCard>

            <SectionCard title="你看到的内容" desc="控制你在 Undercurrent 上看到的内容（已接通信息流过滤）">
              <View style={styles.subBlock}>
                <View style={styles.inlineBetween}>
                  <Text style={styles.subHeading}>已过滤的标签</Text>
                  <Pressable
                    onPress={() => setTagEditOpen((v) => !v)}
                    style={styles.outlineBtn}
                    accessibilityLabel="编辑已过滤的标签">
                    <Text style={styles.outlineBtnText}>{tagEditOpen ? '收起' : '管理'}</Text>
                  </Pressable>
                </View>
                {srv.moderation.mutedTags.length > 0 ? (
                  <View style={styles.chipWrap}>
                    {srv.moderation.mutedTags.map((tag) => (
                      <Pressable key={tag} onPress={() => removeFilterItem('mutedTags', tag)} style={styles.filterChip}>
                        <Text style={styles.filterChipText}>#{tag}</Text>
                        <X size={12} color={colors.mutedForeground} />
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.subText}>你尚未过滤任何标签</Text>
                )}
                {tagEditOpen ? (
                  <View style={styles.inlineInputRow}>
                    <TextInput
                      value={tagDraft}
                      onChangeText={setTagDraft}
                      onSubmitEditing={() => addFilterItem('mutedTags')}
                      placeholder="输入标签名（如 boombap）"
                      placeholderTextColor={colors.mutedForeground}
                      style={[styles.input, { flex: 1 }]}
                    />
                    <Pressable onPress={() => addFilterItem('mutedTags')} style={styles.primaryBtn}>
                      <Text style={styles.primaryBtnText}>添加</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>

              <Divider />

              <View style={styles.subBlock}>
                <View style={styles.inlineBetween}>
                  <Text style={styles.subHeading}>已过滤的帖子内容</Text>
                  <Pressable
                    onPress={() => setKwEditOpen((v) => !v)}
                    style={styles.outlineBtn}
                    accessibilityLabel="编辑已过滤的帖子内容">
                    <Text style={styles.outlineBtnText}>{kwEditOpen ? '收起' : '管理'}</Text>
                  </Pressable>
                </View>
                {srv.moderation.mutedKeywords.length > 0 ? (
                  <View style={styles.chipWrap}>
                    {srv.moderation.mutedKeywords.map((kw) => (
                      <Pressable key={kw} onPress={() => removeFilterItem('mutedKeywords', kw)} style={styles.filterChip}>
                        <Text style={styles.filterChipText}>{kw}</Text>
                        <X size={12} color={colors.mutedForeground} />
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.subText}>你尚未过滤任何帖子内容</Text>
                )}
                {kwEditOpen ? (
                  <View style={styles.inlineInputRow}>
                    <TextInput
                      value={kwDraft}
                      onChangeText={setKwDraft}
                      onSubmitEditing={() => addFilterItem('mutedKeywords')}
                      placeholder="输入要屏蔽的关键词"
                      placeholderTextColor={colors.mutedForeground}
                      style={[styles.input, { flex: 1 }]}
                    />
                    <Pressable onPress={() => addFilterItem('mutedKeywords')} style={styles.primaryBtn}>
                      <Text style={styles.primaryBtnText}>添加</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            </SectionCard>

            <SectionCard title="活跃会话" desc="已登录设备与会话管理（点击 × 可踢出其他设备）">
              <View style={styles.sessionHead}>
                <Text style={[styles.sessionHeadText, { flex: 1.3 }]}>浏览器</Text>
                <Text style={[styles.sessionHeadText, { flex: 1 }]}>系统 / IP</Text>
                <Text style={[styles.sessionHeadText, { flex: 1, textAlign: 'right' }]}>状态</Text>
              </View>
              {sessions.length === 0 ? (
                <View style={styles.sessionRow}>
                  <Text style={[styles.sessionCellStrong, { flex: 1.3 }]} numberOfLines={1}>{sessionInfo.browser}</Text>
                  <Text style={[styles.sessionCell, { flex: 1 }]} numberOfLines={1}>{sessionInfo.os}</Text>
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
                    <View style={styles.sessionDot} />
                    <Text style={styles.sessionActive}>当前会话</Text>
                  </View>
                </View>
              ) : (
                sessions.map((s) => (
                  <View key={s.id} style={styles.sessionRow}>
                    <Text style={[styles.sessionCellStrong, { flex: 1.3 }]} numberOfLines={1}>{s.browser}</Text>
                    <Text style={[styles.sessionCell, { flex: 1 }]} numberOfLines={1}>
                      {s.os}{s.ip ? ` · ${s.ip}` : ''}
                    </Text>
                    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
                      {s.current ? (
                        <>
                          <View style={styles.sessionDot} />
                          <Text style={styles.sessionActive}>当前会话</Text>
                        </>
                      ) : (
                        <>
                          <Text style={styles.sessionCell} numberOfLines={1}>{s.lastActiveAt?.slice(5, 16) ?? ''}</Text>
                          <Pressable onPress={() => revokeSession(s)} hitSlop={8} accessibilityLabel="踢出设备">
                            <X size={14} color={colors.mutedForeground} />
                          </Pressable>
                        </>
                      )}
                    </View>
                  </View>
                ))
              )}
            </SectionCard>

            <SectionCard
              title="屏蔽与记录"
              desc="黑名单、不看他、降权限制与举报历史"
              right={
                <Pressable onPress={loadModeration} hitSlop={6}>
                  <Text style={styles.linkText}>刷新</Text>
                </Pressable>
              }>
              <View style={styles.subBlock}>
                <Text style={styles.subHeading}>已拉黑（{blocks.length}）</Text>
                {modLoading && blocks.length === 0 && mutes.length === 0 ? (
                  <ActivityIndicator size="small" color={colors.mutedForeground} style={{ alignSelf: 'flex-start' }} />
                ) : blocks.length === 0 ? (
                  <Text style={styles.subText}>暂无拉黑用户</Text>
                ) : (
                  blocks.map((u) => (
                    <View key={u.id} style={styles.userRow}>
                      <Pressable onPress={() => router.push(`/u/${u.handle}`)} style={styles.userMain}>
                        <Avatar name={u.name} hue={u.hue} avatar={u.avatar} size={32} />
                        <Text style={styles.itemTitle} numberOfLines={1}>{u.name} <Text style={styles.subText}>@{u.handle}</Text></Text>
                      </Pressable>
                      <Pressable onPress={() => unblock(u)} style={styles.outlineBtn}>
                        <Text style={styles.outlineBtnText}>解除</Text>
                      </Pressable>
                    </View>
                  ))
                )}
              </View>

              <Divider />

              <View style={styles.subBlock}>
                <Text style={styles.subHeading}>不看他（{mutes.length}）</Text>
                {mutes.length === 0 ? (
                  <Text style={styles.subText}>暂无屏蔽动态的用户</Text>
                ) : (
                  mutes.map((u) => (
                    <View key={u.id} style={styles.userRow}>
                      <Pressable onPress={() => router.push(`/u/${u.handle}`)} style={styles.userMain}>
                        <Avatar name={u.name} hue={u.hue} avatar={u.avatar} size={32} />
                        <Text style={styles.itemTitle} numberOfLines={1}>{u.name} <Text style={styles.subText}>@{u.handle}</Text></Text>
                      </Pressable>
                      <Pressable onPress={() => unmute(u)} style={styles.rustBtn}>
                        <EyeOff size={13} color={colors.rust} strokeWidth={2} />
                        <Text style={styles.rustBtnText}>恢复看他</Text>
                      </Pressable>
                    </View>
                  ))
                )}
              </View>

              <Divider />

              <View style={styles.subBlock}>
                <Text style={styles.subHeading}>限制记录（{restrictions.length}）</Text>
                {restrictions.length === 0 ? (
                  <Text style={styles.subText}>暂无降权限制的内容</Text>
                ) : (
                  restrictions.map((p) => (
                    <View key={p.id} style={styles.userRow}>
                      <Pressable onPress={() => router.push(`/post/${p.id}`)} style={styles.userMain}>
                        <Text style={styles.itemTitle} numberOfLines={1}>@{p.author.handle} · {p.body || '（媒体帖子）'}</Text>
                      </Pressable>
                      <Pressable onPress={() => unrestrict(p)} style={styles.outlineBtn}>
                        <Text style={styles.outlineBtnText}>取消限制</Text>
                      </Pressable>
                    </View>
                  ))
                )}
              </View>

              <Divider />

              <View style={styles.subBlock}>
                <Text style={styles.subHeading}>举报记录（{reports.length}）</Text>
                {reports.length === 0 ? (
                  <Text style={styles.subText}>暂无举报记录</Text>
                ) : (
                  reports.map((rp) => (
                    <View key={rp.id} style={styles.userRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.itemTitle} numberOfLines={1}>
                          {TARGET_LABEL[rp.targetType] ?? rp.targetType} #{rp.targetId} · {rp.reason}
                        </Text>
                        {rp.createdAt ? <Text style={styles.subText}>{rp.createdAt}</Text> : null}
                      </View>
                      <Text style={[styles.subText, rp.status !== 'closed' && { color: colors.rust }]}>
                        {rp.status === 'closed' ? '已处理' : '待审核'}
                      </Text>
                    </View>
                  ))
                )}
              </View>
            </SectionCard>

            <SectionCard title="账号控制">
              <View style={styles.btnRow}>
                <Pressable onPress={handleLogout} style={styles.outlineBtn}>
                  <Text style={styles.outlineBtnText}>退出登录</Text>
                </Pressable>
                {!delOpen ? (
                  <Pressable onPress={() => setDelOpen(true)} style={styles.dangerFillBtn}>
                    <Text style={styles.dangerFillText}>删除账户</Text>
                  </Pressable>
                ) : null}
              </View>
              {delOpen ? (
                <View style={{ gap: 10 }}>
                  <Text style={styles.subText}>注销后账号将被停用且资料脱敏，无法继续登录。请输入当前密码确认：</Text>
                  <TextInput
                    value={delPwd}
                    onChangeText={setDelPwd}
                    placeholder="当前密码"
                    placeholderTextColor={colors.mutedForeground}
                    secureTextEntry
                    style={styles.input}
                  />
                  {delMsg ? <Text style={[styles.subText, { color: colors.destructive }]}>{delMsg}</Text> : null}
                  <View style={styles.btnRow}>
                    <Pressable onPress={submitDeactivate} disabled={delBusy} style={[styles.dangerFillBtn, delBusy && { opacity: 0.6 }]}>
                      <Text style={styles.dangerFillText}>{delBusy ? '处理中...' : '确认删除'}</Text>
                    </Pressable>
                    <Pressable onPress={() => { setDelOpen(false); setDelPwd(''); setDelMsg(''); }} style={styles.outlineBtn}>
                      <Text style={styles.outlineBtnText}>取消</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </SectionCard>
          </>
        );

      case 'dashboard':
        return (
          <>
            <SectionCard title="外观" desc="立即应用到当前设备">
              <SegmentedControl
                label="外观主题"
                value={theme}
                options={[
                  { key: 'light', label: '浅色' },
                  { key: 'dark', label: '深色' },
                  { key: 'auto', label: '自动' },
                ]}
                onChange={(v) => {
                  setTheme(v);
                  saveTheme(v);
                  flashSaved();
                }}
              />
              <Divider />
              <SwitchItem
                label="减少动态效果"
                desc="降低弹窗缩放与页面过渡动画"
                on={local.reduceMotion}
                onToggle={() => patchLocal({ reduceMotion: !local.reduceMotion })}
              />
            </SectionCard>

            <SectionCard title="信息流与视频">
              <View style={styles.subBlock}>
                <Text style={styles.subHeading}>默认首页栏目</Text>
                <SegmentedControl
                  label="默认首页栏目"
                  value={local.defaultHomeTab}
                  options={[
                    { key: 'forYou', label: '推荐' },
                    { key: 'following', label: '关注' },
                  ]}
                  onChange={(v) => patchLocal({ defaultHomeTab: v })}
                />
              </View>
              <Divider />
              <SwitchItem
                label="视频默认静音自动播放"
                desc="在信息流中自动预览视频时保持静音"
                on={local.autoplayMutedVideo}
                onToggle={() => patchLocal({ autoplayMutedVideo: !local.autoplayMutedVideo })}
              />
            </SectionCard>

            <SectionCard title="播放体验">
              <View style={styles.subBlock}>
                <Text style={styles.subHeading}>默认音量</Text>
                <ChipGroup
                  value={String(Math.round(local.defaultVolume * 100))}
                  options={[
                    { key: '50', label: '50%' },
                    { key: '75', label: '75%' },
                    { key: '85', label: '85%' },
                    { key: '100', label: '100%' },
                  ]}
                  onChange={(v) => patchLocal({ defaultVolume: Number(v) / 100 })}
                />
              </View>
              <Divider />
              <SwitchItem
                label="关闭播放器时重置静音"
                desc="关闭底栏后下次播放新曲目自动取消静音"
                on={local.resetMuteOnClose}
                onToggle={() => patchLocal({ resetMuteOnClose: !local.resetMuteOnClose })}
              />
              <SwitchItem
                label="播放完自动连播"
                desc="曲目播完后自动进入队列下一首"
                on={local.autoplayNext}
                onToggle={() => patchLocal({ autoplayNext: !local.autoplayNext })}
              />
              <SwitchItem
                label="评论默认附带时间点"
                desc="在歌曲详情页评论时默认标记当前播放秒数"
                on={srv.creator.defaultAttachTime}
                onToggle={() => patchServer('creator', { defaultAttachTime: !srv.creator.defaultAttachTime })}
              />
            </SectionCard>

            <SectionCard title="记录清理" desc="仅清理本机缓存记录，不影响云端内容">
              <LinkItem
                label="清空最近试听记录"
                desc="清除本机保存的最近播放曲目"
                trailing="清理"
                onPress={() => {
                  clearLocalRecentTracks();
                  flashSaved('已清空试听记录');
                }}
              />
              <Divider />
              <LinkItem
                label="清空本地搜索历史"
                desc="清除本机探索页搜索词记录"
                trailing="清理"
                onPress={() => {
                  clearLocalSearchHistory();
                  flashSaved('已清空搜索历史');
                }}
              />
            </SectionCard>
          </>
        );

      case 'notifications':
        return (
          <>
            <SectionCard title="互动提醒" desc="点赞 / 回复 / 关注实时生效，其余偏好同步云端">
              <SwitchItem label="点赞" desc="帖子或作品被点赞时提醒" on={prefs.like} onToggle={() => toggleNotifyPref('like')} />
              <SwitchItem label="回复与评论" desc="收到帖子回复或作品评论时提醒" on={prefs.reply} onToggle={() => toggleNotifyPref('reply')} />
              <SwitchItem label="新增关注" desc="有新用户关注你时提醒" on={prefs.follow} onToggle={() => toggleNotifyPref('follow')} />
              <Divider />
              <SwitchItem label="转发与引用" desc="有人转发或引用你的帖子时提醒" on={srv.notifications.repost} onToggle={() => patchServer('notifications', { repost: !srv.notifications.repost })} />
              <SwitchItem label="@提及我" desc="有人在内容中 @你的用户名时提醒" on={srv.notifications.mention} onToggle={() => patchServer('notifications', { mention: !srv.notifications.mention })} />
              <SwitchItem label="私信" desc="收到新私信时显示红点角标" on={srv.notifications.dm} onToggle={() => patchServer('notifications', { dm: !srv.notifications.dm })} />
              <SwitchItem label="投票更新" desc="参与的投票有新进展时提醒" on={srv.notifications.poll} onToggle={() => patchServer('notifications', { poll: !srv.notifications.poll })} />
              <SwitchItem label="合集收藏" desc="专辑或歌单被收藏时提醒" on={srv.notifications.collection} onToggle={() => patchServer('notifications', { collection: !srv.notifications.collection })} />
              <SwitchItem label="系统公告" desc="平台维护与功能更新通知" on={srv.notifications.system} onToggle={() => patchServer('notifications', { system: !srv.notifications.system })} />
            </SectionCard>

            <SectionCard title="声音与免打扰">
              <SwitchItem label="动态提示音" desc="本地设备播放互动提醒音效" on={soundDynamic} onToggle={() => toggleSound('dynamic')} />
              <SwitchItem label="消息提示音" desc="本地设备播放私信提示音效" on={soundMessage} onToggle={() => toggleSound('message')} />
              <Divider />
              <SwitchItem
                label="定时免打扰"
                desc="在指定时段内静音提醒音效"
                on={srv.notifications.quietEnabled}
                onToggle={() => patchServer('notifications', { quietEnabled: !srv.notifications.quietEnabled })}
              />
              {srv.notifications.quietEnabled ? (
                <View style={styles.inlineInputRow}>
                  <TextInput value={quietStartDraft} onChangeText={setQuietStartDraft} placeholder="23:00" placeholderTextColor={colors.mutedForeground} style={[styles.input, { flex: 1 }]} />
                  <Text style={styles.subText}>至</Text>
                  <TextInput value={quietEndDraft} onChangeText={setQuietEndDraft} placeholder="08:00" placeholderTextColor={colors.mutedForeground} style={[styles.input, { flex: 1 }]} />
                  <Pressable onPress={saveQuietWindow} style={styles.outlineBtn}>
                    <Text style={styles.outlineBtnText}>保存</Text>
                  </Pressable>
                </View>
              ) : null}
            </SectionCard>

            <SectionCard title="桌面推送">
              <SwitchItem
                label="浏览器桌面通知"
                desc="开启后未读通知/私信增加时弹出系统桌面提醒"
                on={srv.notifications.desktopNotify}
                onToggle={toggleDesktopNotify}
              />
            </SectionCard>
          </>
        );

      case 'privacy':
        return (
          <>
            <SectionCard title="账号可见性">
              <SwitchItem
                label="私密账号"
                desc="开启后他人关注需要你同意"
                on={srv.privacy.privateAccount}
                onToggle={() => patchServer('privacy', { privateAccount: !srv.privacy.privateAccount })}
              />
              {followReqs.length > 0 || srv.privacy.privateAccount ? (
                <View style={styles.subBlock}>
                  <Text style={styles.subHeading}>关注申请（{followReqs.length}）</Text>
                  {followReqs.length === 0 ? (
                    <Text style={styles.subText}>暂无待审核的关注申请</Text>
                  ) : (
                    followReqs.map((fr) => (
                      <View key={fr.id} style={styles.userRow}>
                        <Pressable onPress={() => router.push(`/u/${fr.handle}`)} style={styles.userMain}>
                          <Avatar name={fr.name} hue={fr.hue} avatar={fr.avatar} size={32} />
                          <Text style={styles.itemTitle} numberOfLines={1}>{fr.name} <Text style={styles.subText}>@{fr.handle}</Text></Text>
                        </Pressable>
                        <View style={styles.btnRow}>
                          <Pressable onPress={() => handleFollowReq(fr, true)} style={styles.primaryBtn}>
                            <Text style={styles.primaryBtnText}>同意</Text>
                          </Pressable>
                          <Pressable onPress={() => handleFollowReq(fr, false)} style={styles.outlineBtn}>
                            <Text style={styles.outlineBtnText}>拒绝</Text>
                          </Pressable>
                        </View>
                      </View>
                    ))
                  )}
                </View>
              ) : null}
              <Divider />
              <SwitchItem
                label="允许出现在搜索与推荐"
                desc="控制你的主页是否出现在推荐关注与搜索目录"
                on={srv.privacy.allowDiscovery}
                onToggle={() => patchServer('privacy', { allowDiscovery: !srv.privacy.allowDiscovery })}
              />
              <Divider />
              <SwitchItem
                label="隐藏粉丝与关注列表"
                desc="仅自己可查看完整社交关系链"
                on={srv.privacy.hideFollowLists}
                onToggle={() => patchServer('privacy', { hideFollowLists: !srv.privacy.hideFollowLists })}
              />
              <Divider />
              <SwitchItem
                label="显示在线状态"
                desc="让私信联系人看到你最近是否在线"
                on={srv.privacy.showOnlineStatus}
                onToggle={() => patchServer('privacy', { showOnlineStatus: !srv.privacy.showOnlineStatus })}
              />
              <Divider />
              <SwitchItem
                label="发送已读回执"
                desc="关闭后对方看不到你是否已读（同时你也看不到对方的）"
                on={srv.privacy.showReadReceipts}
                onToggle={() => patchServer('privacy', { showReadReceipts: !srv.privacy.showReadReceipts })}
              />
            </SectionCard>

            <SectionCard title="发帖与互动默认">
              <View style={styles.subBlock}>
                <Text style={styles.subHeading}>默认谁能看</Text>
                <ChipGroup
                  value={srv.privacy.defaultVisibility}
                  options={[
                    { key: 'public', label: '公开' },
                    { key: 'followers', label: '仅粉丝' },
                    { key: 'mutual', label: '互关好友' },
                    { key: 'private', label: '仅自己' },
                  ]}
                  onChange={(v) => patchServer('privacy', { defaultVisibility: v })}
                />
              </View>
              <Divider />
              <View style={styles.subBlock}>
                <Text style={styles.subHeading}>默认谁能回复与引用</Text>
                <ChipGroup
                  value={srv.privacy.defaultReplyScope}
                  options={[
                    { key: 'anyone', label: '所有人' },
                    { key: 'followers', label: '粉丝' },
                    { key: 'mutual', label: '互关' },
                    { key: 'following', label: '我关注的' },
                    { key: 'mentioned', label: '仅提及' },
                  ]}
                  onChange={(v) => patchServer('privacy', { defaultReplyScope: v })}
                />
              </View>
              <Divider />
              <View style={styles.subBlock}>
                <Text style={styles.subHeading}>谁能给我发私信</Text>
                <SegmentedControl
                  label="谁能给我发私信"
                  value={srv.privacy.dmScope}
                  options={[
                    { key: 'anyone', label: '所有人' },
                    { key: 'mutual', label: '仅互关' },
                    { key: 'none', label: '关闭' },
                  ]}
                  onChange={(v) => patchServer('privacy', { dmScope: v })}
                />
              </View>
              <Divider />
              <SwitchItem
                label="默认隐藏点赞数"
                on={srv.privacy.defaultHideCounts}
                onToggle={() => patchServer('privacy', { defaultHideCounts: !srv.privacy.defaultHideCounts })}
              />
              <SwitchItem
                label="允许他人转发与引用"
                on={srv.privacy.allowRepost}
                onToggle={() => patchServer('privacy', { allowRepost: !srv.privacy.allowRepost })}
              />
            </SectionCard>

            <SectionCard title="你的数据">
              <LinkItem
                label="管理收藏夹分类"
                desc="前往个人主页「收藏」整理分类"
                onPress={() => router.push('/me')}
              />
              <Divider />
              <LinkItem
                label="导出我的个人数据"
                desc="下载资料、帖子、合集、收藏分类、关注、屏蔽与设置（不含密码）"
                trailing={exporting ? '导出中…' : 'JSON'}
                onPress={handleExport}
              />
            </SectionCard>

            <SectionCard title="反馈与版本">
              <LinkItem label="问题反馈" onPress={() => router.push('/messages')} />
              <Divider />
              <Text style={styles.subText}>UNDERCURRENT · v1.0.0</Text>
            </SectionCard>
          </>
        );
    }
  };

  const renderRailList = () => (
    <View style={styles.railList}>
      {filteredModules.length === 0 ? (
        <Text style={styles.subText}>没有匹配的设置项</Text>
      ) : (
        filteredModules.map((m) => {
          const Icon = MODULE_ICONS[m.key];
          const active = isTwoCol && activeKey === m.key;
          return (
            <Pressable
              key={m.key}
              testID={`settings-tab-${m.key}`}
              onPress={() => {
                setActiveKey(m.key);
                if (!isTwoCol) setMobileDetail(true);
              }}
              style={[styles.railItem, active && styles.railItemActive]}>
              <View style={[styles.railIconBox, active && styles.railIconBoxActive]}>
                <Icon size={17} strokeWidth={1.9} color={active ? colors.primaryForeground : colors.strong} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                <Text style={[styles.railTitle, active && styles.railTitleActive]} numberOfLines={1}>{m.title}</Text>
                <Text style={styles.railDesc} numberOfLines={1}>{m.desc}</Text>
              </View>
            </Pressable>
          );
        })
      )}
    </View>
  );

  // 宽屏 >=1440px 时避让左上角 global SideMenu（≡ 底边约 y=59px）
  const topPad = wide ? (width >= 1440 ? 72 : 18) : Math.max(insets.top, 12);

  return (
    <View style={[styles.screen, { paddingTop: topPad }]}>
      {isTwoCol ? (
        <View style={styles.twoCol}>
          {/* 左侧设置分类栏 */}
          <View style={styles.rail}>
            <View style={styles.railHead}>
              <Pressable onPress={goBack} hitSlop={10} style={styles.backBtn} accessibilityLabel="返回">
                <ArrowLeft size={19} color={colors.strong} strokeWidth={2} />
              </Pressable>
              <Text style={styles.heading}>设置</Text>
            </View>

            <View style={styles.searchBox}>
              <Search size={14} color={colors.mutedForeground} strokeWidth={2} />
              <TextInput
                testID="settings-search"
                value={search}
                onChangeText={setSearch}
                placeholder="搜索设置…"
                placeholderTextColor={colors.mutedForeground}
                style={styles.searchInput}
              />
              {search ? (
                <Pressable onPress={() => setSearch('')} hitSlop={6} accessibilityLabel="清除搜索">
                  <X size={13} color={colors.mutedForeground} />
                </Pressable>
              ) : null}
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }}>
              {renderRailList()}
            </ScrollView>
          </View>

          {/* 右侧卡片详情面板 */}
          <ScrollView
            style={styles.paneScroll}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.paneContent, { paddingBottom: insets.bottom + 72 }]}>
            <View style={styles.paneHead}>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text style={styles.paneTitle}>{activeMeta.title}</Text>
                <Text style={styles.paneDesc}>{activeMeta.desc}</Text>
              </View>
              {saveBadge ? (
                <View style={styles.savedPill}>
                  <Text style={styles.savedPillText}>{saveBadge}</Text>
                </View>
              ) : null}
            </View>
            {srvError ? (
              <View style={styles.warnBanner}>
                <Text style={[styles.warnText, { flex: 1 }]}>{srvError}</Text>
                <Pressable onPress={() => { setSrvError(''); setReloadTick((n) => n + 1); }} style={styles.retryBtn}>
                  <Text style={styles.retryBtnText}>重试</Text>
                </Pressable>
              </View>
            ) : null}
            {renderContent()}
          </ScrollView>
        </View>
      ) : (
        <>
          <View style={styles.mobileHeader}>
            <Pressable
              onPress={() => (mobileDetail ? setMobileDetail(false) : goBack())}
              hitSlop={10}
              style={styles.backBtn}
              accessibilityLabel="返回">
              <ArrowLeft size={20} color={colors.strong} strokeWidth={2} />
            </Pressable>
            <Text style={styles.heading} numberOfLines={1}>
              {mobileDetail ? activeMeta.title : '设置'}
            </Text>
            <View style={{ width: 52, alignItems: 'flex-end' }}>
              {saveBadge ? <Text style={styles.mobileSavedText}>{saveBadge}</Text> : null}
            </View>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.mobileContent, { paddingBottom: insets.bottom + 72 }]}>
            {!mobileDetail ? (
              <>
                <View style={styles.searchBox}>
                  <Search size={14} color={colors.mutedForeground} strokeWidth={2} />
                  <TextInput
                    testID="settings-search"
                    value={search}
                    onChangeText={setSearch}
                    placeholder="搜索设置…"
                    placeholderTextColor={colors.mutedForeground}
                    style={styles.searchInput}
                  />
                  {search ? (
                    <Pressable onPress={() => setSearch('')} hitSlop={6} accessibilityLabel="清除搜索">
                      <X size={13} color={colors.mutedForeground} />
                    </Pressable>
                  ) : null}
                </View>
                {renderRailList()}
              </>
            ) : (
              <>
                {srvError ? (
                  <View style={styles.warnBanner}>
                    <Text style={[styles.warnText, { flex: 1 }]}>{srvError}</Text>
                    <Pressable onPress={() => { setSrvError(''); setReloadTick((n) => n + 1); }} style={styles.retryBtn}>
                      <Text style={styles.retryBtnText}>重试</Text>
                    </Pressable>
                  </View>
                ) : null}
                {renderContent()}
              </>
            )}
          </ScrollView>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  twoCol: {
    flex: 1,
    flexDirection: 'row',
    width: '100%',
    maxWidth: 1080,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    gap: 28,
  },
  rail: { width: 264, flexShrink: 0, gap: 14 },
  railHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2 },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  heading: { fontSize: 19, fontWeight: '700', color: colors.strong },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: colors.foreground,
    paddingVertical: 0,
    outlineStyle: 'none' as any,
  },
  railList: { gap: 4 },
  railItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 12,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  railItemActive: { backgroundColor: colors.elevated },
  railIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  railIconBoxActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  railTitle: { fontSize: 14, fontWeight: '600', color: colors.foreground },
  railTitleActive: { color: colors.strong },
  railDesc: { fontSize: 12, color: colors.mutedForeground },

  paneScroll: { flex: 1, minWidth: 0 },
  paneContent: { maxWidth: 680, width: '100%', gap: 14, paddingTop: 2 },
  paneHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  paneTitle: { fontSize: 21, fontWeight: '700', color: colors.strong },
  paneDesc: { fontSize: 13, color: colors.mutedForeground },
  savedPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  savedPillText: { fontSize: 12, fontWeight: '600', color: colors.strong },

  mobileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  mobileSavedText: { fontSize: 12, fontWeight: '600', color: colors.strong },
  mobileContent: { padding: space.lg, gap: 14 },

  warnBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.rust,
  },
  warnText: { fontSize: 12.5, color: colors.rust, lineHeight: 18 },
  retryBtn: {
    height: 28,
    paddingHorizontal: 11,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.rust,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  retryBtnText: { fontSize: 12, fontWeight: '600', color: colors.rust },

  plainValue: { fontSize: 14, color: colors.strong, lineHeight: 20 },
  subHeading: { fontSize: 13.5, fontWeight: '600', color: colors.strong },
  subText: { fontSize: 12.5, lineHeight: 18, color: colors.mutedForeground },
  itemTitle: { fontSize: 13.5, fontWeight: '500', color: colors.strong },
  subBlock: { gap: 8 },
  inlineBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  inlineInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pencilBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  input: {
    height: 38,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.input,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    color: colors.foreground,
    fontSize: 13.5,
    outlineStyle: 'none' as any,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 29,
    paddingHorizontal: 10,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  filterChipText: { fontSize: 12.5, color: colors.strong },

  sessionHead: {
    flexDirection: 'row',
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  sessionHeadText: { fontSize: 12, color: colors.mutedForeground, fontWeight: '600' },
  sessionRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  sessionCellStrong: { fontSize: 13.5, fontWeight: '600', color: colors.strong },
  sessionCell: { fontSize: 13, color: colors.mutedForeground },
  sessionDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  sessionActive: { fontSize: 12.5, fontWeight: '700', color: colors.strong },

  userRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  userMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  linkText: { fontSize: 12.5, color: colors.mutedForeground },

  btnRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  primaryBtn: {
    height: 34,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  primaryBtnText: { fontSize: 13, fontWeight: '700', color: colors.primaryForeground },
  outlineBtn: {
    height: 32,
    paddingHorizontal: 13,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  outlineBtnText: { fontSize: 12.5, fontWeight: '600', color: colors.strong },
  rustBtn: {
    height: 30,
    paddingHorizontal: 11,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.rust,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  rustBtnText: { fontSize: 12, fontWeight: '600', color: colors.rust },
  dangerFillBtn: {
    height: 34,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    backgroundColor: colors.destructive,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  dangerFillText: { fontSize: 13, fontWeight: '700', color: '#fff' },
});
