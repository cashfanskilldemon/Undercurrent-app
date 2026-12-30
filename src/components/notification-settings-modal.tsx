import { X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { showActionToast } from '@/components/save-folder-modal';
import { Divider, SectionCard, SwitchItem } from '@/components/settings-sections';
import { colors, radius } from '@/constants/theme';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import {
  DEFAULT_SERVER_SETTINGS,
  saveServerSettingsCache,
  type ServerSettings,
} from '@/lib/settings';
import { readSound, saveSound, SOUND_DYNAMIC_KEY, SOUND_MESSAGE_KEY } from '@/lib/sound';

export { readSound, saveSound };

export type NotifyPrefs = { like: boolean; reply: boolean; follow: boolean };

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function notifyToast(msg: string) {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    showActionToast(msg);
  }
}

function mergeServerSettings(
  base: ServerSettings,
  incoming: Partial<ServerSettings>,
): ServerSettings {
  return {
    accountEmail: incoming.accountEmail ?? base.accountEmail,
    privacy: { ...DEFAULT_SERVER_SETTINGS.privacy, ...incoming.privacy },
    moderation: { ...DEFAULT_SERVER_SETTINGS.moderation, ...incoming.moderation },
    notifications: { ...DEFAULT_SERVER_SETTINGS.notifications, ...incoming.notifications },
    creator: { ...DEFAULT_SERVER_SETTINGS.creator, ...incoming.creator },
  };
}

/** 通知设置板块主体（供设置页与通知偏好弹窗共用，避免重复维护） */
export function NotificationSettingsFields({
  prefs,
  notifications,
  soundDynamic,
  soundMessage,
  quietStartDraft,
  quietEndDraft,
  onTogglePref,
  onPatchNotifications,
  onToggleSound,
  onToggleDesktopNotify,
  onChangeQuietStart,
  onChangeQuietEnd,
  onSaveQuietWindow,
}: {
  prefs: NotifyPrefs;
  notifications: ServerSettings['notifications'];
  soundDynamic: boolean;
  soundMessage: boolean;
  quietStartDraft: string;
  quietEndDraft: string;
  onTogglePref: (key: keyof NotifyPrefs) => void;
  onPatchNotifications: (patch: Partial<ServerSettings['notifications']>) => void;
  onToggleSound: (kind: 'dynamic' | 'message') => void;
  onToggleDesktopNotify: () => void;
  onChangeQuietStart: (v: string) => void;
  onChangeQuietEnd: (v: string) => void;
  onSaveQuietWindow: () => void;
}) {
  const soundAvailable = Platform.OS === 'web';
  return (
    <>
      <SectionCard title="互动提醒" desc="点赞 / 回复 / 关注实时生效，其余偏好同步云端">
        <SwitchItem label="点赞" desc="帖子或作品被点赞时提醒" on={prefs.like} onToggle={() => onTogglePref('like')} />
        <SwitchItem label="回复与评论" desc="收到帖子回复或作品评论时提醒" on={prefs.reply} onToggle={() => onTogglePref('reply')} />
        <SwitchItem label="新增关注" desc="有新用户关注你时提醒" on={prefs.follow} onToggle={() => onTogglePref('follow')} />
        <Divider />
        <SwitchItem label="转发与引用" desc="有人转发或引用你的帖子时提醒" on={notifications.repost} onToggle={() => onPatchNotifications({ repost: !notifications.repost })} />
        <SwitchItem label="@提及我" desc="有人在内容中 @你的用户名时提醒" on={notifications.mention} onToggle={() => onPatchNotifications({ mention: !notifications.mention })} />
        <SwitchItem label="私信" desc="收到新私信时显示红点角标" on={notifications.dm} onToggle={() => onPatchNotifications({ dm: !notifications.dm })} />
        <SwitchItem label="投票更新" desc="参与的投票有新进展时提醒" on={notifications.poll} onToggle={() => onPatchNotifications({ poll: !notifications.poll })} />
        <SwitchItem label="合集收藏" desc="专辑或歌单被收藏时提醒" on={notifications.collection} onToggle={() => onPatchNotifications({ collection: !notifications.collection })} />
        <SwitchItem label="系统公告" desc="平台维护与功能更新通知" on={notifications.system} onToggle={() => onPatchNotifications({ system: !notifications.system })} />
      </SectionCard>

      <SectionCard title="声音与免打扰">
        <SwitchItem
          label="动态提示音"
          desc={soundAvailable ? '本地设备播放互动提醒音效' : '仅 Web 端支持提示音效'}
          on={soundDynamic}
          disabled={!soundAvailable}
          onToggle={() => onToggleSound('dynamic')}
        />
        <SwitchItem
          label="消息提示音"
          desc={soundAvailable ? '本地设备播放私信提示音效' : '仅 Web 端支持提示音效'}
          on={soundMessage}
          disabled={!soundAvailable}
          onToggle={() => onToggleSound('message')}
        />
        <Divider />
        <SwitchItem
          label="定时免打扰"
          desc="在指定时段内静音提醒音效"
          on={notifications.quietEnabled}
          onToggle={() => onPatchNotifications({ quietEnabled: !notifications.quietEnabled })}
        />
        {notifications.quietEnabled ? (
          <View style={styles.inlineInputRow}>
            <TextInput
              value={quietStartDraft}
              onChangeText={onChangeQuietStart}
              placeholder="23:00"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { flex: 1 }]}
            />
            <Text style={styles.subText}>至</Text>
            <TextInput
              value={quietEndDraft}
              onChangeText={onChangeQuietEnd}
              placeholder="08:00"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { flex: 1 }]}
            />
            <Pressable onPress={onSaveQuietWindow} style={styles.outlineBtn}>
              <Text style={styles.outlineBtnText}>保存</Text>
            </Pressable>
          </View>
        ) : null}
      </SectionCard>

      <SectionCard title="桌面推送">
        <SwitchItem
          label="浏览器桌面通知"
          desc="开启后未读通知/私信增加时弹出系统桌面提醒"
          on={notifications.desktopNotify}
          onToggle={onToggleDesktopNotify}
        />
      </SectionCard>
    </>
  );
}

/** 仅包含「通知」板块的圆角边框弹窗，避免从通知页跳转到完整设置中心 */
export function NotificationSettingsModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { userId } = useSession();
  const [loaded, setLoaded] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [saveBadge, setSaveBadge] = useState('');
  const [srv, setSrv] = useState<ServerSettings>(DEFAULT_SERVER_SETTINGS);
  const [prefs, setPrefs] = useState<NotifyPrefs>({ like: true, reply: true, follow: true });
  const [soundDynamic, setSoundDynamic] = useState(() => readSound(SOUND_DYNAMIC_KEY));
  const [soundMessage, setSoundMessage] = useState(() => readSound(SOUND_MESSAGE_KEY));
  const [quietStartDraft, setQuietStartDraft] = useState(DEFAULT_SERVER_SETTINGS.notifications.quietStart);
  const [quietEndDraft, setQuietEndDraft] = useState(DEFAULT_SERVER_SETTINGS.notifications.quietEnd);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const genRef = useRef(0);
  const srvRef = useRef(srv);
  srvRef.current = srv;

  const flashSaved = useCallback((label = '已保存') => {
    setSaveBadge(label);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => setSaveBadge(''), 1800);
  }, []);

  useEffect(() => () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
  }, []);

  const load = useCallback(async () => {
    if (userId == null) return;
    const seq = ++genRef.current;
    setErrMsg('');
    setSoundDynamic(readSound(SOUND_DYNAMIC_KEY));
    setSoundMessage(readSound(SOUND_MESSAGE_KEY));

    const [prefRes, srvRes] = await Promise.allSettled([
      api.get<NotifyPrefs>('/api/users/me/preferences'),
      api.get<ServerSettings>('/api/users/me/settings'),
    ]);
    if (genRef.current !== seq) return;

    const errs: string[] = [];
    if (prefRes.status === 'fulfilled' && prefRes.value) {
      setPrefs({
        like: Boolean(prefRes.value.like),
        reply: Boolean(prefRes.value.reply),
        follow: Boolean(prefRes.value.follow),
      });
    } else if (prefRes.status === 'rejected') {
      errs.push(prefRes.reason instanceof Error ? prefRes.reason.message : '互动通知偏好加载失败');
    }

    if (srvRes.status === 'fulfilled' && srvRes.value) {
      const merged = mergeServerSettings(DEFAULT_SERVER_SETTINGS, srvRes.value);
      setSrv(merged);
      saveServerSettingsCache(merged);
      setQuietStartDraft(merged.notifications.quietStart);
      setQuietEndDraft(merged.notifications.quietEnd);
    } else if (srvRes.status === 'rejected') {
      errs.push(srvRes.reason instanceof Error ? srvRes.reason.message : '扩展设置加载失败');
    }

    if (errs.length > 0) setErrMsg(errs[0]);
    setLoaded(true);
  }, [userId]);

  useEffect(() => {
    if (!visible) return;
    load();
  }, [visible, load]);

  const patchNotifications = async (patch: Partial<ServerSettings['notifications']>) => {
    genRef.current += 1;
    const prev = srvRef.current;
    const optimistic: ServerSettings = {
      ...prev,
      notifications: { ...prev.notifications, ...patch },
    };
    setSrv(optimistic);
    setErrMsg('');
    try {
      const saved = await api.put<ServerSettings>('/api/users/me/settings', { notifications: patch });
      const merged = saved ? mergeServerSettings(prev, saved) : optimistic;
      setSrv(merged);
      saveServerSettingsCache(merged);
      flashSaved();
    } catch (err) {
      setSrv(prev);
      const msg = err instanceof Error ? err.message : '保存失败';
      setErrMsg(msg);
      notifyToast(msg);
    }
  };

  const toggleNotifyPref = async (key: keyof NotifyPrefs) => {
    genRef.current += 1;
    const prev = prefs;
    const next = { ...prev, [key]: !prev[key] };
    setPrefs(next);
    setErrMsg('');
    try {
      const r = await api.put<NotifyPrefs>('/api/users/me/preferences', next);
      setPrefs({ like: Boolean(r.like), reply: Boolean(r.reply), follow: Boolean(r.follow) });
      flashSaved();
    } catch (err) {
      setPrefs(prev);
      const msg = err instanceof Error ? err.message : '保存失败';
      setErrMsg(msg);
      notifyToast(msg);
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
    const next = !srvRef.current.notifications.desktopNotify;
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
    await patchNotifications({ desktopNotify: next });
  };

  const saveQuietWindow = async () => {
    if (!TIME_RE.test(quietStartDraft) || !TIME_RE.test(quietEndDraft)) {
      notifyToast('时间格式需为 HH:mm（例如 23:00）');
      return;
    }
    await patchNotifications({ quietStart: quietStartDraft, quietEnd: quietEndDraft });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          testID="uc-notif-pref-modal"
          style={styles.card}
          onPress={(e) => e.stopPropagation()}>
          <View style={styles.head}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={styles.title}>通知</Text>
              <Text style={styles.desc}>站内提醒、声音与推送</Text>
            </View>
            {saveBadge ? (
              <View style={styles.savedPill}>
                <Text style={styles.savedPillText}>{saveBadge}</Text>
              </View>
            ) : null}
            <Pressable
              onPress={onClose}
              hitSlop={8}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="关闭通知设置">
              <X size={18} color={colors.mutedForeground} strokeWidth={2} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            style={styles.scroll}
            contentContainerStyle={styles.body}>
            {errMsg ? (
              <View style={styles.warnBanner}>
                <Text style={[styles.warnText, { flex: 1 }]}>{errMsg}</Text>
                <Pressable onPress={load} style={styles.retryBtn}>
                  <Text style={styles.retryBtnText}>重试</Text>
                </Pressable>
              </View>
            ) : null}

            {!loaded ? (
              <View style={styles.loadingWrap}>
                <ActivityIndicator color={colors.mutedForeground} />
              </View>
            ) : (
              <NotificationSettingsFields
                prefs={prefs}
                notifications={srv.notifications}
                soundDynamic={soundDynamic}
                soundMessage={soundMessage}
                quietStartDraft={quietStartDraft}
                quietEndDraft={quietEndDraft}
                onTogglePref={toggleNotifyPref}
                onPatchNotifications={patchNotifications}
                onToggleSound={toggleSound}
                onToggleDesktopNotify={toggleDesktopNotify}
                onChangeQuietStart={setQuietStartDraft}
                onChangeQuietEnd={setQuietEndDraft}
                onSaveQuietWindow={saveQuietWindow}
              />
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 620,
    maxHeight: '86%',
    borderRadius: 20,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 20px 60px rgba(0,0,0,0.22)' } as any) : null),
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: colors.strong },
  desc: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  savedPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  savedPillText: { fontSize: 12, fontWeight: '600', color: colors.strong },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  scroll: { flexGrow: 0 },
  body: { padding: 16, gap: 14 },
  loadingWrap: { paddingVertical: 48, alignItems: 'center', justifyContent: 'center' },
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
  warnText: { fontSize: 13, color: colors.rust, lineHeight: 18 },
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
  inlineInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    height: 38,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.input,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    color: colors.foreground,
    fontSize: 14,
    outlineStyle: 'none' as any,
  },
  subText: { fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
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
  outlineBtnText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.strong },
});
