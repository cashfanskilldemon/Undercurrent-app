import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Ban,
  Bookmark,
  Check,
  Eye,
  EyeOff,
  Flag,
  Link2,
  MoreHorizontal,
  Pencil,
  Repeat2,
  Trash2,
  TrendingDown,
} from 'lucide-react-native';

import { confirmDanger, useDismiss } from '@/components/moderation-modals';
import { showActionToast } from '@/components/save-folder-modal';
import { colors, radius } from '@/constants/theme';
import { api } from '@/lib/api';
import { useComposer } from '@/lib/composer';
import { bumpRefresh } from '@/lib/refresh';
import type { PostItem } from '@/lib/types';

function showFeedback(message: string, actionLabel?: string, onAction?: () => void) {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    showActionToast(message, actionLabel, onAction);
    return;
  }
  Alert.alert('', message);
}

/**
 * 帖子右上角「···」分组菜单（参照极简黑白分组菜单 + 右侧图标）
 * 非本人：复制链接 / 转发到动态 / 收藏 | 不看他 / 限制（降低投放权重） | 拉黑 / 举报
 * 本人：  复制链接 / 转发到动态 / 收藏 | 编辑帖子 / 删除帖子
 */
export function PostMenu({
  post,
  isMine,
  saved,
  onToggleSave,
  onChooseFolder,
  onEdit,
  onReport,
  onAfterDeleteOrBlock,
  onOpenChange,
}: {
  post: PostItem;
  isMine: boolean;
  saved: boolean;
  onToggleSave: () => void;
  onChooseFolder?: () => void;
  onEdit: () => void;
  onReport: () => void;
  onAfterDeleteOrBlock?: () => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const { openComposer } = useComposer();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [restricted, setRestricted] = useState(Boolean(post.restricted));
  const [muted, setMuted] = useState(Boolean(post.authorMuted));
  const [flipUp, setFlipUp] = useState(false);
  const wrapRef = useRef<any>(null);

  // 同一帖子依赖 authorMuted 变化同步，避免旧后端未返回该字段时 bumpRefresh 覆盖乐观状态
  useEffect(() => {
    setMuted(Boolean(post.authorMuted));
  }, [post.id, post.authorMuted]);

  const setMenu = (next: boolean) => {
    if (next && Platform.OS === 'web' && wrapRef.current?.getBoundingClientRect) {
      const rect = (wrapRef.current as HTMLElement).getBoundingClientRect();
      const below = window.innerHeight - rect.bottom;
      setFlipUp(below < 360 && rect.top > below);
    }
    setOpen(next);
    onOpenChange?.(next);
  };
  useDismiss(open, () => setMenu(false), wrapRef);

  const stop = (e?: { stopPropagation?: () => void }) => e?.stopPropagation?.();

  const copyLink = async (e?: { stopPropagation?: () => void }) => {
    stop(e);
    const url =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? `${window.location.origin}/post/${post.id}`
        : `https://undercurrent.app/post/${post.id}`;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        showFeedback('已复制帖子链接');
        setTimeout(() => {
          setCopied(false);
          setMenu(false);
        }, 420);
        return;
      } catch {
        // 降级到系统分享
      }
    }
    setMenu(false);
    try {
      await Share.share({ message: url });
    } catch {
      // 用户取消
    }
  };

  const repostToFeed = (e?: { stopPropagation?: () => void }) => {
    stop(e);
    setMenu(false);
    openComposer('post', { quotedPost: post, entryType: post.entryType ?? 'home' });
  };

  const handleSave = (e?: { stopPropagation?: () => void }) => {
    stop(e);
    setMenu(false);
    onToggleSave();
    if (saved) {
      showFeedback('已取消收藏');
    } else {
      showFeedback('已收藏到「收藏夹」', onChooseFolder ? '更改分类' : undefined, onChooseFolder);
    }
  };

  const handleMute = async (e?: { stopPropagation?: () => void }) => {
    stop(e);
    const next = !muted;
    try {
      if (next) {
        await api.post(`/api/users/${post.author.id}/mute`);
        setMuted(true);
        showFeedback(`已不再推荐 @${post.author.handle} 的内容`);
      } else {
        await api.delete(`/api/users/${post.author.id}/mute`);
        setMuted(false);
        showFeedback(`已恢复显示 @${post.author.handle} 的内容`);
      }
      bumpRefresh();
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleRestrict = async (e?: { stopPropagation?: () => void }) => {
    stop(e);
    try {
      const r = await api.post<{ restricted: boolean }>(`/api/posts/${post.id}/restrict`);
      setRestricted(Boolean(r.restricted));
      showFeedback(r.restricted ? '已限制该条内容（投放权重已降低）' : '已恢复该条内容正常权重');
      bumpRefresh();
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : '操作失败');
    }
  };

  const handleBlock = (e?: { stopPropagation?: () => void }) => {
    stop(e);
    setMenu(false);
    confirmDanger(
      '拉黑用户',
      `拉黑 @${post.author.handle} 后，双方将互相不可见、解除关注且无法私信。`,
      async () => {
        try {
          await api.post(`/api/users/${post.author.id}/block`);
          showFeedback(`已拉黑 @${post.author.handle}`);
          bumpRefresh();
          onAfterDeleteOrBlock?.();
        } catch (err) {
          showFeedback(err instanceof Error ? err.message : '拉黑失败');
        }
      },
    );
  };

  const handleDelete = (e?: { stopPropagation?: () => void }) => {
    stop(e);
    setMenu(false);
    confirmDanger('删除帖子', '删除后无法恢复，确定删除这条帖子？', async () => {
      try {
        await api.delete(`/api/posts/${post.id}`);
        showFeedback('已删除帖子');
        bumpRefresh();
        onAfterDeleteOrBlock?.();
      } catch (err) {
        showFeedback(err instanceof Error ? err.message : '删除失败');
      }
    });
  };

  return (
    <View ref={wrapRef} style={styles.wrap}>
      <Pressable
        testID="uc-post-more-btn"
        hitSlop={6}
        accessibilityLabel="更多操作"
        onPress={(e) => {
          stop(e);
          setMenu(!open);
        }}
        style={styles.trigger}>
        <MoreHorizontal size={20} strokeWidth={1.9} color={colors.mutedForeground} />
      </Pressable>

      {open ? (
        <View testID="uc-post-menu" style={[styles.menu, flipUp ? styles.menuUp : styles.menuDown]}>
          {/* 组 1：复制链接 / 转发到动态 / 收藏 */}
          <MenuRow
            label={copied ? '已复制' : '复制链接'}
            Icon={copied ? Check : Link2}
            onPress={copyLink}
          />
          <MenuRow label="转发到动态" Icon={Repeat2} onPress={repostToFeed} />
          <MenuRow
            label={saved ? '取消收藏' : '收藏'}
            Icon={Bookmark}
            filled={saved}
            onPress={handleSave}
          />

          <View style={styles.divider} />

          {isMine ? (
            <>
              <MenuRow
                label="编辑帖子"
                Icon={Pencil}
                onPress={(e) => {
                  stop(e);
                  setMenu(false);
                  onEdit();
                }}
              />
              <MenuRow label="删除帖子" Icon={Trash2} danger onPress={handleDelete} />
            </>
          ) : (
            <>
              {/* 组 2：不看他 / 限制（降低投放权重） */}
              <MenuRow
                label={muted ? '恢复看他' : '不看他'}
                Icon={muted ? Eye : EyeOff}
                color={muted ? colors.rust : undefined}
                onPress={handleMute}
              />
              <MenuRow
                label={restricted ? '取消限制' : '限制'}
                Icon={TrendingDown}
                color={restricted ? colors.rust : undefined}
                onPress={handleRestrict}
              />

              <View style={styles.divider} />

              {/* 组 3：拉黑 / 举报 */}
              <MenuRow label="拉黑" Icon={Ban} danger onPress={handleBlock} />
              <MenuRow
                label="举报"
                Icon={Flag}
                danger
                onPress={(e) => {
                  stop(e);
                  setMenu(false);
                  onReport();
                }}
              />
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

function MenuRow({
  label,
  Icon,
  danger = false,
  filled = false,
  color,
  onPress,
}: {
  label: string;
  Icon: typeof Link2;
  danger?: boolean;
  filled?: boolean;
  color?: string;
  onPress: (e?: { stopPropagation?: () => void }) => void;
}) {
  const tint = color ?? (danger ? colors.destructive : colors.strong);
  return (
    <Pressable testID="uc-post-menu-row" onPress={onPress} style={styles.row}>
      <Text style={[styles.rowLabel, { color: tint }]} numberOfLines={1}>
        {label}
      </Text>
      <Icon size={18} strokeWidth={1.85} color={tint} fill={filled && !danger ? tint : 'none'} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', zIndex: 50 },
  trigger: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  menu: {
    position: 'absolute',
    right: 0,
    zIndex: 60,
    width: 224,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.menuBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.menuBorder,
    ...(Platform.OS === 'web'
      ? ({
          boxShadow: '0 12px 32px rgba(0,0,0,0.42)',
        } as any)
      : null),
  },
  menuDown: {
    top: 34,
    ...(Platform.OS === 'web' ? ({ transformOrigin: 'top right' } as any) : null),
  },
  menuUp: {
    bottom: 34,
    ...(Platform.OS === 'web' ? ({ transformOrigin: 'bottom right' } as any) : null),
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.menuDivider,
    marginVertical: 6,
  },
  row: {
    minHeight: 42,
    marginHorizontal: 6,
    paddingHorizontal: 14,
    borderRadius: radius.md + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', userSelect: 'none' } as any) : null),
  },
  rowLabel: {
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '500',
  },
});
