import { useEffect, useState, type RefObject } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { X } from 'lucide-react-native';

import { colors, radius } from '@/constants/theme';
import { api } from '@/lib/api';

export type ReportTargetType = 'post' | 'track' | 'plugin' | 'user' | 'reply' | 'track_comment';

const REASONS = ['垃圾广告', '辱骂攻击', '抄袭侵权', '色情低俗', '虚假信息', '其他'];

/** 跨端二次确认：Web 走原生 confirm，App 走 Alert.alert */
export function confirmDanger(title: string, message: string, onConfirm: () => void | Promise<void>) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    if (window.confirm(`${title}\n\n${message}`)) {
      void onConfirm();
    }
    return;
  }
  Alert.alert(title, message, [
    { text: '取消', style: 'cancel' },
    { text: '确认', style: 'destructive', onPress: () => void onConfirm() },
  ]);
}

/** Web 端点击菜单外或按 Esc 自动收起下拉浮层（不铺全屏遮罩，不阻挡悬停与滚动） */
export function useDismiss(open: boolean, onClose: () => void, ref: RefObject<any>) {
  useEffect(() => {
    if (Platform.OS !== 'web' || !open) return;
    const onPointerDown = (e: PointerEvent) => {
      const el = ref.current as HTMLElement | null;
      if (el && e.target instanceof Node && el.contains(e.target)) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, ref]);
}

export function ReportModal({
  visible,
  targetType,
  targetId,
  label,
  onClose,
}: {
  visible: boolean;
  targetType: ReportTargetType;
  targetId: number;
  label?: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState(REASONS[0]);
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const close = () => {
    setDone(false);
    setErr(null);
    setDetail('');
    setReason(REASONS[0]);
    onClose();
  };

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      await api.post('/api/reports', {
        targetType,
        targetId,
        reason,
        detail: detail.trim() || undefined,
      });
      setDone(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '提交失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation?.()}>
          <View style={styles.head}>
            <Text style={styles.title}>{label ? `举报${label}` : '举报'}</Text>
            <Pressable onPress={close} hitSlop={8} style={styles.iconBtn}>
              <X size={18} color={colors.mutedForeground} />
            </Pressable>
          </View>

          {done ? (
            <View style={styles.doneBox}>
              <Text style={styles.doneText}>已收到你的举报，我们会尽快核查。</Text>
              <Pressable onPress={close} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>知道了</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.body}>
              <Text style={styles.label}>选择原因</Text>
              <View style={styles.chips}>
                {REASONS.map((r) => {
                  const active = r === reason;
                  return (
                    <Pressable
                      key={r}
                      onPress={() => setReason(r)}
                      style={[styles.chip, active && styles.chipOn]}>
                      <Text style={[styles.chipText, active && styles.chipTextOn]}>{r}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>补充说明（可选）</Text>
              <TextInput
                value={detail}
                onChangeText={setDetail}
                placeholder="简要说明具体问题..."
                placeholderTextColor={colors.mutedForeground}
                multiline
                maxLength={500}
                style={styles.textarea}
              />

              {err ? <Text style={styles.err}>{err}</Text> : null}

              <View style={styles.actions}>
                <Pressable onPress={close} style={styles.ghostBtn}>
                  <Text style={styles.ghostBtnText}>取消</Text>
                </Pressable>
                <Pressable onPress={submit} disabled={busy} style={[styles.primaryBtn, busy && { opacity: 0.6 }]}>
                  {busy ? (
                    <ActivityIndicator size="small" color={colors.primaryForeground} />
                  ) : (
                    <Text style={styles.primaryBtnText}>提交举报</Text>
                  )}
                </Pressable>
              </View>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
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
    maxWidth: 420,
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
  body: { padding: 18, gap: 12 },
  label: { fontSize: 12.5, fontWeight: '600', color: colors.mutedForeground },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: 'transparent',
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, color: colors.foreground },
  chipTextOn: { color: colors.primaryForeground, fontWeight: '600' },
  textarea: {
    minHeight: 84,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.input,
    color: colors.strong,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    textAlignVertical: 'top',
    outlineStyle: 'none' as any,
  },
  err: { fontSize: 13, color: colors.destructive },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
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
  doneBox: { padding: 24, gap: 16, alignItems: 'center' },
  doneText: { fontSize: 14.5, color: colors.strong, textAlign: 'center', lineHeight: 21 },
});
