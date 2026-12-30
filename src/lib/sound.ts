import { Platform } from 'react-native';

import { isInQuietWindow, readServerSettingsCache } from '@/lib/settings';

export const SOUND_DYNAMIC_KEY = 'undercurrent.sound.dynamic';
export const SOUND_MESSAGE_KEY = 'undercurrent.sound.message';

export function readSound(key: string): boolean {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(key) !== 'off';
  } catch {
    return false;
  }
}

export function saveSound(key: string, on: boolean) {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    // 隐私模式忽略
  }
}

let audioCtx: AudioContext | null = null;

/** 轻量 Web Audio 提示音（零静态音频文件），读取菜单里的「声音」开关 */
export function playCue(kind: 'dynamic' | 'message') {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const key = kind === 'message' ? SOUND_MESSAGE_KEY : SOUND_DYNAMIC_KEY;
  if (!readSound(key)) return;
  if (isInQuietWindow(readServerSettingsCache().notifications)) return;
  try {
    const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return;
    if (!audioCtx) audioCtx = new Ctor();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    const base = kind === 'message' ? 660 : 520;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.18, now + 0.06);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.035, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  } catch {
    // 浏览器未授权自动播放时静默忽略
  }
}
