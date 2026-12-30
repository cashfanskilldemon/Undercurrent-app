import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '@/constants/theme';
import { api } from '@/lib/api';
import type { PollDetail } from '@/lib/types';

/** 帖子内嵌投票卡片（纯黑白极简进度条，接 /api/composer/posts/{id}/poll & vote） */
export function PollCard({ postId }: { postId: number }) {
  const [poll, setPoll] = useState<PollDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [votingId, setVotingId] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    api
      .get<PollDetail | null>(`/api/composer/posts/${postId}/poll`)
      .then((d) => setPoll(d))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [postId]);

  if (loading && !poll) {
    return (
      <View style={styles.wrap}>
        <ActivityIndicator size="small" color={colors.mutedForeground} />
      </View>
    );
  }
  if (!poll || !poll.options?.length) return null;

  const expired = poll.hoursLeft <= 0 && new Date((poll.endsAt ?? '').replace(' ', 'T')).getTime() <= Date.now();
  const showResults = poll.voted || expired;
  const totalVotes = poll.options.reduce((s, o) => s + (o.votes || 0), 0);

  const castVote = async (optionId: number) => {
    if (showResults || votingId != null) return;
    setVotingId(optionId);
    setErr(null);
    try {
      await api.post(`/api/composer/posts/${postId}/vote`, { optionId });
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '投票失败');
    } finally {
      setVotingId(null);
    }
  };

  return (
    <View
      testID="uc-poll-card"
      style={styles.wrap}>
      {poll.options.map((opt) => {
        const pct = totalVotes > 0 ? Math.round(((opt.votes || 0) / totalVotes) * 100) : 0;
        return (
          <Pressable
            key={opt.id}
            testID="uc-poll-option"
            disabled={showResults || votingId != null}
            onPress={(e) => {
              e?.stopPropagation?.();
              castVote(opt.id);
            }}
            style={styles.option}>
            {showResults ? (
              <View style={[styles.barFill, { width: `${pct}%` as any }]} />
            ) : null}
            <View style={styles.optionRow}>
              <Text style={styles.optionLabel} numberOfLines={1}>
                {opt.label}
              </Text>
              {showResults ? <Text style={styles.optionPct}>{pct}%</Text> : null}
            </View>
          </Pressable>
        );
      })}
      <View style={styles.metaRow}>
        <Text style={styles.meta}>
          {totalVotes} 票 · {expired ? '已结束' : poll.hoursLeft > 0 ? `剩余 ${poll.hoursLeft} 小时` : '即将结束'}
        </Text>
        {err ? <Text style={styles.err}>{err}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 8,
    gap: 7,
    padding: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  option: {
    minHeight: 36,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
    justifyContent: 'center',
    position: 'relative',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  barFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: colors.elevated,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 10,
  },
  optionLabel: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '500', color: colors.strong },
  optionPct: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.strong, fontVariant: ['tabular-nums'] },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 },
  meta: { fontSize: 12, color: colors.mutedForeground },
  err: { fontSize: 12, color: colors.destructive },
});
