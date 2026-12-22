import { Platform } from 'react-native';

import { API_BASE, api, getAuthToken } from './api';

export type PickResult = { ok: boolean; path?: string; error?: string };
/** 只选文件、不立即上传，拿 base64 data URL 给预览层用 */
export type PickFileResult = { ok: boolean; dataUrl?: string; fileName?: string; error?: string };

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime';
const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif';

/** 发帖媒体选择结果：图走 dataUrl（预览/裁剪），视频保留 File 走 multipart 直传 */
export type MediaPick = {
  kind: 'image' | 'video';
  /** 图片的 base64 data URL（视频没有） */
  dataUrl?: string;
  /** 视频原始 File（图片没有） */
  file?: File;
  /** 预览地址：图片=dataUrl，视频=blob objectURL */
  previewUrl: string;
  fileName: string;
};

/** 建一个隐藏 input[type=file]，触发系统选择器，返回选中的文件（multiple=true 可多选） */
function openFileDialog(multiple = false, accept = ACCEPT): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    // display:none 的 input 在部分浏览器里 click() 不弹选择器，改成移出视口
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.top = '-9999px';
    input.style.opacity = '0';

    const cleanup = () => {
      if (input.parentNode) input.parentNode.removeChild(input);
    };
    input.onchange = () => {
      const files = Array.from(input.files ?? []);
      cleanup();
      resolve(files);
    };
    // 用户取消时不会触发 onchange，靠 focus 回来兜底释放
    window.addEventListener(
      'focus',
      () => setTimeout(() => {
        if (!input.files?.length) {
          cleanup();
          resolve([]);
        }
      }, 400),
      { once: true },
    );
    document.body.appendChild(input);
    input.click();
  });
}

/** 选图并读成 data URL（不上传） */
export async function pickImageDataUrl(accept = IMAGE_ACCEPT): Promise<PickFileResult> {
  if (Platform.OS !== 'web') {
    return { ok: false, error: '原生端暂不支持，请在 Web 端操作' };
  }
  const files = await openFileDialog(false, accept);
  if (!files.length) return { ok: false, error: '' }; // 用户取消，静默
  try {
    const item = await readFileAsDataUrl(files[0]);
    return { ok: true, dataUrl: item.dataUrl, fileName: item.fileName };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '读取图片失败' };
  }
}

/** 多选图片并全部读成 data URL（不上传），按选择顺序返回 */
export async function pickImageDataUrls(accept = IMAGE_ACCEPT): Promise<{ ok: boolean; items?: { dataUrl: string; fileName: string }[]; error?: string }> {
  if (Platform.OS !== 'web') {
    return { ok: false, error: '原生端暂不支持，请在 Web 端操作' };
  }
  const files = await openFileDialog(true, accept);
  if (!files.length) return { ok: false }; // 用户取消，静默
  try {
    const items = await Promise.all(files.map((f) => readFileAsDataUrl(f)));
    return { ok: true, items };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '读取图片失败' };
  }
}

/** 多选媒体（图+视频混合）并按选择顺序返回；图片读成 data URL，视频保留 File + blob 预览地址 */
export async function pickMediaFiles(): Promise<{ ok: boolean; items?: MediaPick[]; error?: string }> {
  if (Platform.OS !== 'web') {
    return { ok: false, error: '原生端暂不支持，请在 Web 端操作' };
  }
  const files = await openFileDialog(true);
  if (!files.length) return { ok: false }; // 用户取消，静默
  try {
    const items: MediaPick[] = [];
    for (const f of files) {
      if (f.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(f.name)) {
        items.push({ kind: 'video', file: f, previewUrl: URL.createObjectURL(f), fileName: f.name });
      } else {
        const img = await readFileAsDataUrl(f);
        items.push({ kind: 'image', dataUrl: img.dataUrl, previewUrl: img.dataUrl, fileName: img.fileName });
      }
    }
    return { ok: true, items };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '读取文件失败' };
  }
}

/** 视频文件 multipart 直传到指定接口（5 分钟超时，视频大不能沿用 api 的 30s），成功回调相对路径 */
export async function uploadMediaFile(path: string, file: File): Promise<PickResult> {
  const token = getAuthToken();
  if (!token) {
    return { ok: false, error: '登录已失效，请重新登录' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5 * 60 * 1000);
  try {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      body: form,
      signal: controller.signal,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: json?.message ?? `上传失败（${res.status}）` };
    }
    const p = json?.data?.path ?? json?.path;
    if (!p) return { ok: false, error: '上传响应缺少路径' };
    return { ok: true, path: p };
  } catch (e) {
    return { ok: false, error: e instanceof Error && e.name === 'AbortError' ? '上传超时' : '视频上传失败' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 预览用降采样：把 data URL 缩到最长边 max 并转 JPEG。
 * 上传一律用原始数据，这里只为把 JS 堆里常驻的大 base64 压下去
 * （20MB 图读成 data URL 是 ~27MB 字符串，9 张就是 240MB+，滑动必卡）。
 */
export function downscaleDataUrl(dataUrl: string, max = 1600, quality = 0.85): Promise<string> {
  if (Platform.OS !== 'web' || !dataUrl.startsWith('data:')) return Promise.resolve(dataUrl);
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const k = Math.min(1, max / Math.max(w, h));
      if (!w || !h || k >= 1) return resolve(dataUrl);
      const cw = Math.max(1, Math.round(w * k));
      const ch = Math.max(1, Math.round(h * k));
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(img, 0, 0, cw, ch);
      try {
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/** 把单个 File 读成 data URL */
function readFileAsDataUrl(file: File): Promise<{ dataUrl: string; fileName: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => resolve({ dataUrl: String(reader.result ?? ''), fileName: file.name });
    reader.readAsDataURL(file);
  });
}

/** 把 data URL 上传到指定接口，成功后回调相对路径 */
export async function uploadDataUrl(path: string, dataUrl: string, name?: string): Promise<PickResult> {
  if (!getAuthToken()) {
    return { ok: false, error: '登录已失效，请重新登录' };
  }
  try {
    const res = await api.post<{ path: string } | { image: string }>(path, { data: dataUrl, name });
    const uploaded = 'path' in (res as any) ? (res as any).path : (res as any).image;
    return { ok: true, path: uploaded };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '上传失败' };
  }
}

/** 选图 → 立即上传，一步到位（表情库这种不需要预览的场景用） */
export async function pickAndUpload(path: string, name?: string): Promise<PickResult> {
  const picked = await pickImageDataUrl();
  if (!picked.ok) return { ok: false, error: picked.error };
  return uploadDataUrl(path, picked.dataUrl!, picked.fileName ?? name);
}

/** 读图片原始宽高比（宽/高） */
export function readImageRatio(dataUrl: string): Promise<number | null> {
  return readImageMeta(dataUrl).then((m) => (m ? m.w / m.h : null));
}

/** 读图片原始像素尺寸 */
export function readImageMeta(dataUrl: string): Promise<{ w: number; h: number } | null> {
  if (Platform.OS !== 'web') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/**
 * 按指定原图区域裁剪。
 * 不传区域时按 ratio 居中裁；ratio 为 null 表示原图原样返回。
 */
export function cropImageDataUrl(
  dataUrl: string,
  ratio: number | null,
  area?: { sx: number; sy: number; sw: number; sh: number },
): Promise<string> {
  if (Platform.OS !== 'web') return Promise.resolve(dataUrl);
  if (!area && !ratio) return Promise.resolve(dataUrl);
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        let sx: number;
        let sy: number;
        let sw: number;
        let sh: number;
        if (area) {
          sx = Math.max(0, Math.round(area.sx));
          sy = Math.max(0, Math.round(area.sy));
          sw = Math.min(w - sx, Math.round(area.sw));
          sh = Math.min(h - sy, Math.round(area.sh));
        } else {
          sw = w;
          sh = h;
          if (w / h > ratio!) {
            sw = Math.round(h * ratio!); // 图太宽，左右各切一点
          } else {
            sh = Math.round(w / ratio!); // 图太高，上下各切一点
          }
          sx = Math.round((w - sw) / 2);
          sy = Math.round((h - sh) / 2);
        }
        // 只要有一个非有限值（canvas 未测量时 scale=0/Infinity 会算出 NaN），
        // drawImage 会抛异常，Promise 永不 resolve → 「继续」永远转圈。必须挡住。
        const ok = [sx, sy, sw, sh].every((n) => Number.isFinite(n)) && sw >= 1 && sh >= 1;
        if (!ok) return resolve(dataUrl);
        const canvas = document.createElement('canvas');
        canvas.width = sw;
        canvas.height = sh;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(dataUrl);
        // JPEG 不支持透明，先铺底色防止透明 PNG 变黑块
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, sw, sh);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        try {
          // 照片用 PNG 无损导出体积会暴涨（噪点图 20MB+），改 JPEG 0.92
          resolve(canvas.toDataURL('image/jpeg', 0.92));
        } catch {
          resolve(dataUrl);
        }
      } catch {
        // 任何绘制异常都退回原图，绝不能让调用方永久挂起
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
