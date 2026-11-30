// Claude 아티팩트 플랫폼 기능(있을 때만 켜짐): 다운로드, 공유 DB 동기화, Claude 호출.
// 로컬 실행(index.html 직접 열기)에서는 모두 null이 되고 브라우저 기본 기능으로 동작한다.
import { download } from '../lib/util';

const cache = new Map<string, Promise<any>>();
export function cap<T = any>(name: string): Promise<T | null> {
  if (!cache.has(name)) {
    const p = (async () => {
      try {
        const c = (window as any).claude;
        if (!c || typeof c.use !== 'function') return null;
        return (await c.use(name)) ?? null;
      } catch {
        return null;
      }
    })();
    cache.set(name, p);
  }
  return cache.get(name)!;
}

export const inFrame = () => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
};

export type SaveResult = { ok: true; how: 'capability' | 'browser' } | { ok: false; reason: string };

export async function saveFile(filename: string, blob: Blob): Promise<SaveResult> {
  const dl = await cap<any>('downloads');
  if (dl) {
    try {
      await dl.save({ filename, data: blob });
      return { ok: true, how: 'capability' };
    } catch (e: any) {
      const code = e?.code;
      if (code === 'declined') return { ok: false, reason: '다운로드를 취소했습니다.' };
      if (code === 'rate_limited') return { ok: false, reason: '이미 다운로드 확인 창이 열려 있습니다. 잠시 후 다시 시도해 주세요.' };
      if (code === 'host_unavailable') return { ok: false, reason: '이 앱에서는 파일 저장이 지원되지 않습니다. 브라우저나 PC에서 열어 주세요.' };
      return { ok: false, reason: `다운로드할 수 없습니다 (${code ?? 'unknown'}).` };
    }
  }
  if (inFrame()) {
    // 샌드박스 프레임에서는 브라우저 다운로드가 막힐 수 있다 — 성공으로 처리하지 않는다.
    try {
      download(filename, blob);
    } catch {
      /* ignore */
    }
    return { ok: false, reason: '이 미리보기 화면에서는 다운로드가 차단될 수 있습니다. 미리보기 이미지를 확인하거나 로컬 실행 버전을 사용해 주세요.' };
  }
  download(filename, blob);
  return { ok: true, how: 'browser' };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
