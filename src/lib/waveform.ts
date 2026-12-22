import { Platform } from 'react-native';

const MAX_CACHE = 24;
const MAX_DECODE_BYTES = 25_000_000;
const peakCache = new Map<string, number[]>();

/** 未解码前或无音频时的占位细波（180 根，随作品 ID 稳定变化） */
export function buildFallbackPeaks(seed: number, count = 180): number[] {
  const out: number[] = [];
  let x = (seed * 9301 + 49297) % 233280;
  for (let i = 0; i < count; i++) {
    x = (x * 9301 + 49297) % 233280;
    const rnd = x / 233280;
    const env = 0.35 + 0.65 * Math.sin((i / Math.max(1, count - 1)) * Math.PI);
    const section = 0.72 + 0.28 * Math.sin((i / count) * Math.PI * 5);
    out.push(Math.min(1, Math.max(0.14, env * section * (0.45 + 0.55 * rnd))));
  }
  return out;
}

/** 把已缓存的峰值重采样到指定柱数 */
function resample(src: number[], buckets: number): number[] {
  if (src.length === buckets) return src;
  const out = new Array<number>(buckets);
  const step = src.length / buckets;
  for (let i = 0; i < buckets; i++) {
    const a = Math.floor(i * step);
    const b = Math.min(src.length, Math.max(a + 1, Math.floor((i + 1) * step)));
    let maxV = 0;
    for (let j = a; j < b; j++) if (src[j] > maxV) maxV = src[j];
    out[i] = maxV;
  }
  return out;
}

/**
 * Web 端真实音频波形提取：
 * - 拉取音频 → AudioContext 解码 → 压缩成 240 桶 peak/RMS 混合值（<2KB）
 * - 解码后立刻 close() 并释放 PCM 大缓冲，仅 LRU 缓存 24 首轻量峰值数组
 */
export async function loadAudioPeaks(
  url: string,
  buckets: number,
  signal?: AbortSignal,
): Promise<number[] | null> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const cached = peakCache.get(url);
  if (cached) return resample(cached, buckets);

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const len = Number(res.headers.get('content-length') || '0');
  // shortcut: >25MB 文件跳过前端全量解码防占内存，后续可改后端预计算峰值 JSON
  if (len > MAX_DECODE_BYTES) return null;

  const buf = await res.arrayBuffer();
  if (signal?.aborted) return null;

  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(buf);
    if (signal?.aborted) return null;
    const ch0 = decoded.getChannelData(0);
    const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : null;
    const targetBuckets = 240;
    const block = Math.max(1, Math.floor(ch0.length / targetBuckets));
    const stride = Math.max(1, Math.floor(block / 256));
    const raw = new Array<number>(targetBuckets);

    for (let i = 0; i < targetBuckets; i++) {
      const start = i * block;
      const end = Math.min(ch0.length, start + block);
      let peak = 0;
      let sumSq = 0;
      let n = 0;
      for (let j = start; j < end; j += stride) {
        const s = ch1 ? (Math.abs(ch0[j]) + Math.abs(ch1[j])) * 0.5 : Math.abs(ch0[j]);
        if (s > peak) peak = s;
        sumSq += s * s;
        n++;
      }
      const rms = n > 0 ? Math.sqrt(sumSq / n) : 0;
      raw[i] = peak * 0.52 + rms * 0.48;
    }

    // 用 98 分位归一化，防止单次爆音把整首歌波形压扁
    const sorted = [...raw].sort((a, b) => a - b);
    const ref = Math.max(0.01, sorted[Math.floor(sorted.length * 0.98)] || 0.01);
    const normalized = raw.map((v) => Math.min(1, Math.max(0.1, v / ref)));

    if (peakCache.size >= MAX_CACHE) {
      const oldest = peakCache.keys().next().value;
      if (oldest) peakCache.delete(oldest);
    }
    peakCache.set(url, normalized);
    return resample(normalized, buckets);
  } finally {
    ctx.close().catch(() => {});
  }
}
