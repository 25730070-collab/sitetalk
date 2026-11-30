export const uid = (p = 'id') => `${p}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;

export const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date | number = new Date()) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
};
export const yymmdd = (d: Date | number = new Date()) => ymd(d).slice(2).replace(/-/g, '');
export const fmtDate = (d: number | string) => {
  const x = new Date(d);
  const w = '일월화수목금토'[x.getDay()];
  return `${x.getFullYear()}.${pad(x.getMonth() + 1)}.${pad(x.getDate())} (${w})`;
};
export const fmtTime = (d?: number) => (d ? `${pad(new Date(d).getHours())}:${pad(new Date(d).getMinutes())}` : '-');
export const fmtDateTime = (d?: number) => (d ? `${ymd(d).replace(/-/g, '.')} ${fmtTime(d)}` : '-');
export const dayOffset = (days: number, h = 7, m = 30) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const newSessionId = (d: Date | number = new Date()) => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let r = '';
  for (let i = 0; i < 4; i++) r += chars[Math.floor(Math.random() * chars.length)];
  return `TBM-${yymmdd(d)}-${r}`;
};

/** 그날 23:59:59 */
export function endOfDay(t: number) {
  const d = new Date(t);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const ACCEPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

/** 업로드 이미지를 최대 1280px JPEG로 줄인다(저장 용량 보호). */
export function compressImage(file: File, max = 1280, quality = 0.72): Promise<{ src: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.round(img.naturalWidth * scale);
        const h = Math.round(img.naturalHeight * scale);
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve({ src: c.toDataURL('image/jpeg', quality), width: w, height: h });
      } catch (e) {
        reject(e);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode'));
    };
    img.src = url;
  });
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms / ((globalThis as any).__ST_SPEED || 1)));

export const isSafeImageSrc = (s: unknown): s is string =>
  typeof s === 'string' && (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s) || s.startsWith('seed:') || s === 'demo:scaffold');

export function download(filename: string, blob: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1500);
}
