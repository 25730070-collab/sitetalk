// 다른 기기 간 실시간 동기화 — Claude 아티팩트의 db 기능이 켜진 환경에서만 동작한다.
// 없으면 'off' 상태로 남고, 같은 브라우저 안(탭 간)에서만 데이터가 공유된다.
import { useSyncExternalStore } from 'react';
import { cap } from './platform';
import { addRemoteSession, mergeRemote, remote } from '../store';
import type { EducationRecord, TBMSession } from '../types';
import { isSafeImageSrc } from '../lib/util';

export type SyncState = 'off' | 'connecting' | 'on' | 'slow' | 'error';
let st: SyncState = 'connecting';
const ls = new Set<() => void>();
const set = (s: SyncState) => {
  st = s;
  ls.forEach((f) => f());
};
export const useSyncState = () => useSyncExternalStore((f) => (ls.add(f), () => ls.delete(f)), () => st, () => st);

let dbRef: any = null;
const pending = new Map<string, Record<string, unknown>>();
const running = new Set<string>();

async function flush(path: string) {
  if (running.has(path) || !dbRef) return;
  running.add(path);
  try {
    while (pending.has(path)) {
      const body = pending.get(path)!;
      pending.delete(path);
      try {
        await dbRef.doc(path).set(body);
      } catch (e: any) {
        if (e?.code === 'unavailable') {
          await new Promise((r) => setTimeout(r, 600 + Math.random() * 800));
          try {
            await dbRef.doc(path).set(body);
          } catch {
            set('error');
          }
        } else if (e?.code === 'invalid_argument' || e?.code === 'revoked' || e?.code === 'quota_exceeded') {
          set('error');
        }
      }
    }
  } finally {
    running.delete(path);
  }
}
function write(path: string, body: Record<string, unknown>) {
  pending.set(path, JSON.parse(JSON.stringify(body)));
  void flush(path);
}

const ID_RE = /^TBM-\d{6}-[A-Z0-9]{4}$/;

function slimSession(s: TBMSession): TBMSession {
  return {
    ...s,
    photos: s.photos.map((p) => ({ ...p, src: p.src === 'demo:scaffold' ? p.src : 'omitted' })),
    // 조치 사진은 용량이 커서 기기 간 동기화에서는 빼고 상태·내용만 보낸다
    hazards: s.hazards.map((h) => (h.fix?.photo && h.fix.photo.startsWith('data:') ? { ...h, fix: { ...h.fix, photo: 'omitted' } } : h)),
  };
}

function validSession(x: any): x is TBMSession {
  return x && typeof x.id === 'string' && ID_RE.test(x.id) && Array.isArray(x.hazards) && Array.isArray(x.targets) && typeof x.updatedAt === 'number' && x.status === 'DISTRIBUTED';
}
function validRecord(x: any): x is EducationRecord {
  if (!x || typeof x.id !== 'string' || typeof x.sessionId !== 'string' || typeof x.workerId !== 'string' || !Array.isArray(x.attempts)) return false;
  if (x.signature && !isSafeImageSrc(x.signature.dataUrl)) return false;
  return typeof x.updatedAt === 'number';
}

export async function initSync() {
  const db = await cap<any>('db');
  if (!db) {
    set('off');
    return;
  }
  dbRef = db;
  remote.pushSession = (s) => write(`sessions/${s.id}`, slimSession(s) as any);
  remote.pushRecord = (r) => write(`records/${r.id}`, r as any);
  remote.removeSessions = (ids) => ids.forEach((id) => db.doc(`sessions/${id}`).delete().catch(() => {}));
  let confirmed = false;
  const timer = setTimeout(() => !confirmed && set('slow'), 10_000);
  const ok = (snap: any) => {
    if (!snap.metadata?.fromCache && !confirmed) {
      confirmed = true;
      clearTimeout(timer);
      set('on');
    }
  };
  const fail = () => {
    clearTimeout(timer);
    set('error');
  };
  try {
    db.collection('sessions').onSnapshot((snap: any) => {
      const list = snap.docs.map((d: any) => d.data()).filter(validSession);
      mergeRemote(list, []);
      ok(snap);
    }, fail);
    db.collection('records').onSnapshot((snap: any) => {
      const list = snap.docs.map((d: any) => d.data()).filter(validRecord);
      mergeRemote([], list);
      ok(snap);
    }, fail);
  } catch {
    fail();
  }
}

/** 근로자 기기에 세션이 없을 때 공유 DB에서 가져온다. */
export async function fetchRemoteSession(id: string): Promise<TBMSession | null> {
  const db = await cap<any>('db');
  if (!db || !ID_RE.test(id)) return null;
  try {
    const snap = await Promise.race([db.doc(`sessions/${id}`).get(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000))]);
    const data = (snap as any)?.exists ? (snap as any).data() : null;
    if (validSession(data)) {
      addRemoteSession(data);
      return data;
    }
  } catch {
    /* ignore */
  }
  return null;
}
