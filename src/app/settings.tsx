import { useRouter } from 'expo-router';
import { ArrowLeft, Bell, Lock, ShieldBan, Trash2 } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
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
import { colors, radius, space } from '@/constants/theme';
import { api } from '@/lib/api';
import { signOut } from '@/lib/auth';
import { useAudioPlayer } from '@/lib/player';
import { bumpRefresh } from '@/lib/refresh';
import { useSession } from '@/lib/session';
import { SOUND_DYNAMIC_KEY, SOUND_MESSAGE_KEY } from '@/lib/sound';
import type { UserProfile } from '@/lib/types';
import { setDmUnreadCount, setUnreadCount } from '@/lib/unread';

type NotifyPrefs = { like: boolean; reply: boolean; follow: boolean };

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

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { userId, setUserId } = useSession();
  const { close: closePlayer } = useAudioPlayer();

  // ① 修改密码
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [cfmPwd, setCfmPwd] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // ② 通知与声音偏好
  const [prefs, setPrefs] = useState<NotifyPrefs>({ like: true, reply: true, follow: true });
  const [soundDynamic, setSoundDynamic] = useState(() => readSound(SOUND_DYNAMIC_KEY));
  const [soundMessage, setSoundMessage] = useState(() => readSound(SOUND_MESSAGE_KEY));
  const [prefsMsg, setPrefsMsg] = useState<string | null>(null);

  // ③ 黑名单管理
  const [blocks, setBlocks] = useState<UserProfile[]>([]);
  const [blocksLoading, setBlocksLoading] = useState(true);

  // ④ 注销账号
  const [delOpen, setDelOpen] = useState(false);
  const [delPwd, setDelPwd] = useState('');
  const [delBusy, setDelBusy] = useState(false);
  const [delErr, setDelErr] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!userId) return;
    setBlocksLoading(true);
    try {
      const [p, b] = await Promise.all([
        api.get<NotifyPrefs>('/api/users/me/preferences').catch(() => null),
        api.get<UserProfile[]>('/api/users/blocks').catch(() => []),
      ]);
      if (p) setPrefs({ like: p.like !== false, reply: p.reply !== false, follow: p.follow !== false });
      setBlocks(Array.isArray(b) ? b : []);
    } finally {
      setBlocksLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/home'));

  const submitPassword = async () => {
    setPwdMsg(null);
    if (!curPwd || newPwd.length < 6) {
      setPwdMsg({ ok: false, text: '请输入当前密码，且新密码至少 6 位' });
      return;
    }
    if (newPwd !== cfmPwd) {
      setPwdMsg({ ok: false, text: '两次输入的新密码不一致' });
      return;
    }
    setPwdBusy(true);
    try {
      await api.post('/api/auth/change-password', { currentPassword: curPwd, newPassword: newPwd });
      setCurPwd('');
      setNewPwd('');
      setCfmPwd('');
      setPwdMsg({ ok: true, text: '密码已更新' });
    } catch (e) {
      setPwdMsg({ ok: false, text: e instanceof Error ? e.message : '修改失败' });
    } finally {
      setPwdBusy(false);
    }
  };

  const togglePref = async (key: keyof NotifyPrefs) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    setPrefsMsg(null);
    try {
      await api.put('/api/users/me/preferences', next);
    } catch {
      setPrefs(prefs);
      setPrefsMsg('保存通知偏好失败');
    }
  };

  const toggleSound = (key: 'dynamic' | 'message') => {
    if (key === 'dynamic') {
      const next = !soundDynamic;
      setSoundDynamic(next);
      saveSound(SOUND_DYNAMIC_KEY, next);
    } else {
      const next = !soundMessage;
      setSoundMessage(next);
      saveSound(SOUND_MESSAGE_KEY, next);
    }
  };

  const unblock = async (u: UserProfile) => {
    try {
      await api.delete(`/api/users/${u.id}/block`);
      setBlocks((prev) => prev.filter((item) => item.id !== u.id));
      bumpRefresh();
    } catch {
      // 保留原状态
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top, 12) }]}>
      <View style={styles.header}>
        <Pressable onPress={goBack} hitSlop={10} style={styles.backBtn} accessibilityLabel="返回">
          <ArrowLeft size={20} color={colors.strong} strokeWidth={2} />
        </Pressable>
        <Text style={styles.heading}>设置</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 64 }]}>
        {/* ① 修改密码 */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Lock size={16} color={colors.strong} strokeWidth={2} />
            <Text style={styles.cardTitle}>修改密码</Text>
          </View>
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
            value={cfmPwd}
            onChangeText={setCfmPwd}
            placeholder="再次输入新密码"
            placeholderTextColor={colors.mutedForeground}
            secureTextEntry
            style={styles.input}
          />
          {pwdMsg ? (
            <Text style={[styles.hint, { color: pwdMsg.ok ? colors.strong : colors.destructive }]}>
              {pwdMsg.text}
            </Text>
          ) : null}
          <Pressable
            onPress={submitPassword}
            disabled={pwdBusy}
            style={[styles.primaryBtn, pwdBusy && { opacity: 0.6 }]}>
            {pwdBusy ? (
              <ActivityIndicator size="small" color={colors.primaryForeground} />
            ) : (
              <Text style={styles.primaryBtnText}>更新密码</Text>
            )}
          </Pressable>
        </View>

        {/* ② 通知与声音偏好 */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Bell size={16} color={colors.strong} strokeWidth={2} />
            <Text style={styles.cardTitle}>通知与声音</Text>
          </View>
          <SwitchRow label="点赞通知" desc="帖子或作品被点赞时提醒" on={prefs.like} onToggle={() => togglePref('like')} />
          <SwitchRow label="回复与评论" desc="收到帖子回复或作品评论时提醒" on={prefs.reply} onToggle={() => togglePref('reply')} />
          <SwitchRow label="新增关注" desc="有新用户关注你时提醒" on={prefs.follow} onToggle={() => togglePref('follow')} />
          <View style={styles.divider} />
          <SwitchRow label="动态提示音" desc="本地设备播放互动提醒音效" on={soundDynamic} onToggle={() => toggleSound('dynamic')} />
          <SwitchRow label="消息提示音" desc="本地设备播放私信提示音效" on={soundMessage} onToggle={() => toggleSound('message')} />
          {prefsMsg ? <Text style={[styles.hint, { color: colors.destructive }]}>{prefsMsg}</Text> : null}
        </View>

        {/* ③ 黑名单管理 */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <ShieldBan size={16} color={colors.strong} strokeWidth={2} />
            <Text style={styles.cardTitle}>黑名单（{blocks.length}）</Text>
          </View>
          {blocksLoading ? (
            <ActivityIndicator color={colors.mutedForeground} style={{ paddingVertical: 16 }} />
          ) : blocks.length === 0 ? (
            <Text style={styles.emptyText}>当前没有拉黑任何用户</Text>
          ) : (
            blocks.map((u) => (
              <View key={u.id} style={styles.blockRow}>
                <Pressable onPress={() => router.push(`/u/${u.handle}`)} style={styles.blockUser}>
                  <Avatar name={u.name} hue={u.hue} avatar={u.avatar} size={36} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.blockName} numberOfLines={1}>{u.name}</Text>
                    <Text style={styles.blockHandle} numberOfLines={1}>@{u.handle}</Text>
                  </View>
                </Pressable>
                <Pressable onPress={() => unblock(u)} style={styles.ghostBtn}>
                  <Text style={styles.ghostBtnText}>解除拉黑</Text>
                </Pressable>
              </View>
            ))
          )}
        </View>

        {/* ④ 注销账号 */}
        <View style={[styles.card, styles.dangerCard]}>
          <View style={styles.cardHead}>
            <Trash2 size={16} color={colors.destructive} strokeWidth={2} />
            <Text style={[styles.cardTitle, { color: colors.destructive }]}>注销账号</Text>
          </View>
          <Text style={styles.emptyText}>
            注销后账号将停用、个人资料脱敏，且无法再登录该账号。
          </Text>
          {!delOpen ? (
            <Pressable onPress={() => { setDelOpen(true); setDelErr(null); }} style={styles.dangerOutlineBtn}>
              <Text style={styles.dangerOutlineText}>申请注销</Text>
            </Pressable>
          ) : (
            <View style={{ gap: 10 }}>
              <TextInput
                value={delPwd}
                onChangeText={setDelPwd}
                placeholder="输入当前密码以确认注销"
                placeholderTextColor={colors.mutedForeground}
                secureTextEntry
                style={styles.input}
              />
              {delErr ? <Text style={[styles.hint, { color: colors.destructive }]}>{delErr}</Text> : null}
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable onPress={() => { setDelOpen(false); setDelPwd(''); setDelErr(null); }} style={styles.ghostBtn}>
                  <Text style={styles.ghostBtnText}>取消</Text>
                </Pressable>
                <Pressable
                  onPress={async () => {
                    if (!delPwd) {
                      setDelErr('请输入当前密码');
                      return;
                    }
                    confirmDanger('确认注销账号', '注销后账号将停用且无法恢复，确定继续？', async () => {
                      setDelBusy(true);
                      setDelErr(null);
                      try {
                        await api.deleteWithBody('/api/users/me', { password: delPwd });
                        signOut();
                        setUnreadCount(0);
                        setDmUnreadCount(0);
                        closePlayer();
                        setUserId(null);
                        router.replace('/login');
                      } catch (e) {
                        setDelErr(e instanceof Error ? e.message : '注销失败');
                      } finally {
                        setDelBusy(false);
                      }
                    });
                  }}
                  disabled={delBusy}
                  style={[styles.dangerFillBtn, delBusy && { opacity: 0.6 }]}>
                  <Text style={styles.dangerFillText}>{delBusy ? '处理中...' : '确认注销'}</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function SwitchRow({
  label,
  desc,
  on,
  onToggle,
}: {
  label: string;
  desc: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable onPress={onToggle} style={styles.switchRow}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={styles.switchLabel}>{label}</Text>
        <Text style={styles.switchDesc}>{desc}</Text>
      </View>
      <View style={[styles.switchTrack, on && styles.switchTrackOn]}>
        <View style={[styles.switchThumb, on && styles.switchThumbOn]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  heading: { fontSize: 18, fontWeight: '700', color: colors.strong },
  content: { padding: space.lg, gap: 16, width: '100%', maxWidth: 680, alignSelf: 'center' },
  card: {
    padding: 18,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 12,
  },
  dangerCard: { borderColor: colors.destructive },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15.5, fontWeight: '700', color: colors.strong },
  input: {
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.input,
    color: colors.strong,
    paddingHorizontal: 12,
    fontSize: 14,
    outlineStyle: 'none' as any,
  },
  hint: { fontSize: 13 },
  primaryBtn: {
    alignSelf: 'flex-start',
    height: 36,
    paddingHorizontal: 20,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  primaryBtnText: { fontSize: 13.5, fontWeight: '700', color: colors.primaryForeground },
  ghostBtn: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  ghostBtnText: { fontSize: 12.5, fontWeight: '500', color: colors.foreground },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 2 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  switchLabel: { fontSize: 14, fontWeight: '600', color: colors.strong },
  switchDesc: { fontSize: 12.5, color: colors.mutedForeground },
  switchTrack: {
    width: 38,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.switchTrack,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  switchTrackOn: { backgroundColor: colors.primary },
  switchThumb: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.switchThumb,
  },
  switchThumbOn: { alignSelf: 'flex-end' },
  emptyText: { fontSize: 13.5, lineHeight: 19, color: colors.mutedForeground },
  blockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
  },
  blockUser: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  blockName: { fontSize: 14, fontWeight: '600', color: colors.strong },
  blockHandle: { fontSize: 12.5, color: colors.mutedForeground },
  dangerOutlineBtn: {
    alignSelf: 'flex-start',
    height: 34,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.destructive,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerOutlineText: { fontSize: 13, fontWeight: '600', color: colors.destructive },
  dangerFillBtn: {
    height: 32,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    backgroundColor: colors.destructive,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerFillText: { fontSize: 12.5, fontWeight: '700', color: '#ffffff' },
});
