import { createElement, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';

import { hueColor, hueText } from '@/constants/theme';
import { API_BASE } from '@/lib/api';

const web = Platform.OS === 'web';

/**
 * 有 avatar 就显示图片，加载失败自动回退到色相色块 + 首字。
 * avatar 存的是相对路径 /avatars/{id}.png?t=xxx，Web/原生都拼 API_BASE 访问后端静态目录。
 * Web 端直接用 <img> + 顶层 1px 半透明内环（无底层色块渗边），消除圆形裁切锯齿与白底头像发虚。
 */
export function Avatar({
  name,
  hue,
  avatar,
  size = 40,
}: {
  name: string;
  hue: number;
  avatar?: string | null;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(avatar) && !failed;
  const r = size / 2;

  if (showImage) {
    const uri = avatar!.startsWith('http') ? avatar! : `${API_BASE}${avatar!}`;
    if (web) {
      return (
        <View
          data-uc-avatar="true"
          style={[styles.webWrap, { width: size, height: size, borderRadius: r }]}>
          {createElement('img', {
            src: uri,
            alt: name,
            draggable: false,
            onError: () => setFailed(true),
            style: {
              width: '100%',
              height: '100%',
              display: 'block',
              objectFit: 'cover',
              borderRadius: '50%',
            },
          })}
          <View
            pointerEvents="none"
            data-uc-avatar-ring="true"
            style={[styles.ring, { borderRadius: r }]}
          />
        </View>
      );
    }
    return (
      <View style={[styles.webWrap, { width: size, height: size, borderRadius: r }]}>
        <Image
          source={{ uri }}
          style={{ width: size, height: size, borderRadius: r }}
          onError={() => setFailed(true)}
        />
        <View pointerEvents="none" style={[styles.ringNative, { borderRadius: r }]} />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.box,
        { width: size, height: size, borderRadius: r, backgroundColor: hueColor(hue) },
      ]}>
      <Text
        numberOfLines={1}
        style={[styles.text, { fontSize: Math.round(size * 0.42), color: hueText(hue) }]}>
        {name.slice(0, 1)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  webWrap: { position: 'relative', flexShrink: 0, overflow: 'hidden' },
  ring: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    ...(web ? ({ boxShadow: 'inset 0 0 0 1px var(--uc-avatar-ring, rgba(255,255,255,0.12))' } as any) : null),
  },
  ringNative: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  box: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  text: { fontWeight: '600' },
});
