import { Platform } from 'react-native';

import { api, getAuthToken } from './api';

export type PickResult = { ok: boolean; path?: string; error?: string };
/** 只选文件、不立即上传，拿 base64 data URL 给预览层用 */
export type PickFileResult = { ok: boolean; dataUrl?: string; fileName?: string; error?: string };

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif';

/** 建一个隐藏 input[type=file]，触发系统选择器，返回选中的文件（multiple=true 可多选） */
function openFileDialog(multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = ACCEPT;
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
export async function pickImageDataUrl(): Promise<PickFileResult> {
  if (Platform.OS !== 'web') {
    return { ok: false, error: '原生端暂不支持，请在 Web 端操作' };
  }
  const files = await openFileDialog();
  if (!files.length) return { ok: false, error: '' }; // 用户取消，静默
  try {
    const item = await readFileAsDataUrl(files[0]);
    return { ok: true, dataUrl: item.dataUrl, fileName: item.fileName };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '读取图片失败' };
  }
}

/** 多选图片并全部读成 data URL（不上传），按选择顺序返回 */
export async function pickImageDataUrls(): Promise<{ ok: boolean; items?: { dataUrl: string; fileName: string }[]; error?: string }> {
  if (Platform.OS !== 'web') {
    return { ok: false, error: '原生端暂不支持，请在 Web 端操作' };
  }
  const files = await openFileDialog(true);
  if (!files.length) return { ok: false }; // 用户取消，静默
  try {
    const items = await Promise.all(files.map((f) => readFileAsDataUrl(f)));
    return { ok: true, items };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '读取图片失败' };
  }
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
      if (sw <= 0 || sh <= 0) return resolve(dataUrl);
      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      try {
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
