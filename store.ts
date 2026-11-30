// 전역 상태 + localStorage 영속화 + 같은 브라우저 탭 간 동기화.
// 다른 기기 간 실시간 동기화는 sync.ts(클로드 아티팩트 db 기능이 있을 때만)에서 담당한다.
import { useSyncExternalStore } from 'react';
import type { DB, EducationRecord, ForeignLang, Settings, TBMSession } from './types';
import { buildSeed, DB_VERSION } from './data/seed';
import { buildQuiz, deriveStatus } from './services/generator';
import { newSessionId, uid, ymd } from './lib/util';

const KEY = 'sitetalk:db:v3';
type Listener = () => void;

let storageOk = true;
let storageWarned = false;
const listeners = new Set<Listener>();
const warnListeners = new Set<(msg: string) => void>();
export const onStorageWarning = (fn: (msg: string) => void) => (warnListeners.add(fn), () => warnListeners.delete(fn));

function safeGet(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    storageOk = false;
    return null;
  }
}

function load(): DB {
  const raw = safeGet();
  if (raw) {
    try {
      const db = JSON.parse(raw) as DB;
      if (db.version === DB_VERSION) {
        // 날짜가 바뀌었고 사용자가 만든 세션이 없으면 데모 데이터를 오늘 기준으로 새로 만든다.
        const userMade = db.sessions.some((s) => !s.seeded);
        if (!userMade && ymd(db.seededAt) !== ymd()) return buildSeed();
        return db;
      }
    } catch {
      /* 손상된 데이터는 무시하고 새로 시작 */
    }
  }
  return buildSeed();
}

let state: DB = load();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function prunePhotos(db: DB): DB {
  // 저장 공간 부족 시 오래된(배포 완료) 세션의 업로드 사진을 지운다(사진 자리에 안내 표시).
  const keep = new Set([db.draftId]);
  const sorted = [...db.sessions].sort((a, b) => b.updatedAt - a.updatedAt);
  sorted.slice(0, 2).forEach((s) => keep.add(s.id));
  return {
    ...db,
    sessions: db.sessions.map((s) =>
      keep.has(s.id) ? s : { ...s, photos: s.photos.map((p) => (p.src.startsWith('data:') ? { ...p, src: 'omitted', name: `${p.name} (저장공간 정리됨)` } : p)) },
    ),
  };
}

function persist() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      storageOk = true;
    } catch (e: any) {
      if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
        try {
          state = prunePhotos(state);
          localStorage.setItem(KEY, JSON.stringify(state));
          warnListeners.forEach((f) => f('저장 공간이 부족해 오래된 교육의 사진을 정리했습니다.'));
          notify();
          return;
        } catch {
          /* fallthrough */
        }
      }
      storageOk = false;
      if (!storageWarned) {
        storageWarned = true;
        warnListeners.forEach((f) => f('이 브라우저에서는 저장이 되지 않습니다. 새로고침하면 진행 내용이 사라질 수 있습니다.'));
      }
    }
  }, 120);
}

function notify() {
  listeners.forEach((l) => l());
}

export function setDB(next: DB, opts: { persist?: boolean } = {}) {
  state = next;
  if (opts.persist !== false) persist();
  notify();
}

export const getDB = () => state;
export const isStorageOk = () => storageOk;
const subscribe = (l: Listener) => (listeners.add(l), () => listeners.delete(l));
export function useDB(): DB {
  return useSyncExternalStore(subscribe, getDB, getDB);
}

// 같은 브라우저의 다른 탭(예: 근로자 화면을 새 탭으로 연 경우) 변경 사항을 즉시 반영
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY || !e.newValue) return;
    try {
      const db = JSON.parse(e.newValue) as DB;
      if (db.version === DB_VERSION) setDB(db, { persist: false });
    } catch {
      /* ignore */
    }
  });
}

// ───────────── 원격 동기화 훅 (sync.ts가 등록) ─────────────
type RemoteHooks = { pushSession?: (s: TBMSession) => void; pushRecord?: (r: EducationRecord) => void; removeSessions?: (ids: string[]) => void };
export const remote: RemoteHooks = {};

// ───────────── 세션(반장) ─────────────
export function getSession(id?: string | null) {
  return id ? state.sessions.find((s) => s.id === id) : undefined;
}

export function updateSession(id: string, patch: Partial<TBMSession> | ((s: TBMSession) => Partial<TBMSession>)) {
  setDB({
    ...state,
    sessions: state.sessions.map((s) => (s.id === id ? { ...s, ...(typeof patch === 'function' ? patch(s) : patch), updatedAt: Date.now() } : s)),
  });
}

export function createDraft(): TBMSession {
  const site = state.sites.find((s) => s.isDemoPrimary)!;
  const foreman = state.users.find((u) => u.role === 'FOREMAN')!;
  const now = Date.now();
  const s: TBMSession = {
    id: newSessionId(),
    siteId: site.id,
    foremanId: foreman.id,
    foremanName: foreman.name,
    date: ymd(),
    workType: 'SCAFFOLD',
    workChosen: false,
    floor: 3,
    title: '',
    status: 'DRAFT',
    step: 'capture',
    photos: [],
    analysis: { state: 'NONE', mode: 'DEMO' },
    hazards: [],
    script: null,
    languages: [],
    translations: [],
    video: { status: 'NONE', durationSec: 30, scenes: [], simulated: true },
    quiz: null,
    targets: [],
    createdAt: now,
    updatedAt: now,
  };
  setDB({ ...state, sessions: [s, ...state.sessions], draftId: s.id });
  return s;
}

export function discardDraft(id: string) {
  setDB({ ...state, sessions: state.sessions.filter((s) => s.id !== id), draftId: state.draftId === id ? null : state.draftId });
}

export function approveAndDistribute(id: string) {
  const s = getSession(id);
  if (!s) throw new Error('세션을 찾을 수 없습니다.');
  if (s.status !== 'DRAFT') throw new Error('이미 승인된 교육입니다.');
  if (!s.hazards.length || !s.script || s.video.status !== 'READY' || !s.languages.length || !s.targets.length) throw new Error('승인 전 필수 항목이 비어 있습니다.');
  const foreman = state.users.find((u) => u.id === s.foremanId) ?? state.users[0];
  const now = Date.now();
  const quiz = s.quiz ?? buildQuiz(s, state.settings.passMark);
  const next: TBMSession = {
    ...s,
    quiz,
    status: 'DISTRIBUTED',
    step: 'share',
    approval: { approverId: foreman.id, approverName: foreman.name, approverTitle: foreman.title, approvedAt: now, status: 'APPROVED' },
    distributedAt: now,
    updatedAt: now,
  };
  const workers = state.workers;
  const newRecords: EducationRecord[] = s.targets
    .filter((wid) => !state.records.some((r) => r.id === `${s.id}~${wid}`))
    .map((wid) => {
      const w = workers.find((x) => x.id === wid)!;
      return {
        id: `${s.id}~${wid}`,
        sessionId: s.id,
        workerId: wid,
        workerName: w.name,
        siteId: s.siteId,
        lang: s.languages.includes(w.lang) ? w.lang : s.languages[0],
        status: 'NOT_STARTED',
        watched: false,
        attempts: [],
        updatedAt: now,
        origin: 'local',
      };
    });
  setDB({
    ...state,
    sessions: state.sessions.map((x) => (x.id === id ? next : x)),
    records: [...newRecords, ...state.records],
    draftId: state.draftId === id ? null : state.draftId,
  });
  remote.pushSession?.(next);
  newRecords.forEach((r) => remote.pushRecord?.(r));
  return next;
}

// ───────────── 교육 기록(근로자) ─────────────
export function getRecord(sessionId: string, workerId: string) {
  return state.records.find((r) => r.id === `${sessionId}~${workerId}`);
}

export function upsertRecord(sessionId: string, workerId: string, fn: (r: EducationRecord) => Partial<EducationRecord>, langHint?: ForeignLang) {
  const s = getSession(sessionId);
  const w = state.workers.find((x) => x.id === workerId);
  if (!s || !w) return;
  const existing = getRecord(sessionId, workerId);
  const base: EducationRecord = existing ?? {
    id: `${sessionId}~${workerId}`,
    sessionId,
    workerId,
    workerName: w.name,
    siteId: s.siteId,
    lang: langHint ?? w.lang,
    status: 'NOT_STARTED',
    watched: false,
    attempts: [],
    updatedAt: Date.now(),
    origin: 'local',
  };
  const merged: EducationRecord = { ...base, ...fn(base), updatedAt: Date.now() };
  merged.status = deriveStatus(merged);
  if (merged.status === 'DONE' && !merged.completedAt) merged.completedAt = merged.signature?.signedAt ?? Date.now();
  setDB({
    ...state,
    records: existing ? state.records.map((r) => (r.id === merged.id ? merged : r)) : [merged, ...state.records],
  });
  remote.pushRecord?.(merged);
  return merged;
}

export function requestRetrain(recordId: string) {
  const r = state.records.find((x) => x.id === recordId);
  if (!r) return;
  const next = { ...r, retrainRequestedAt: Date.now(), updatedAt: Date.now() };
  setDB({ ...state, records: state.records.map((x) => (x.id === recordId ? next : x)) });
  remote.pushRecord?.(next);
}

export function setSettings(patch: Partial<Settings>) {
  setDB({ ...state, settings: { ...state.settings, ...patch } });
}

export function resetDemo() {
  const ids = state.sessions.filter((s) => !s.seeded).map((s) => s.id);
  remote.removeSessions?.(ids);
  setDB(buildSeed());
}

/** 원격(다른 기기) 데이터 병합 — 더 최신 updatedAt만 반영 */
export function mergeRemote(sessions: TBMSession[], records: EducationRecord[]) {
  let changed = false;
  const ss = [...state.sessions];
  for (const rs of sessions) {
    const i = ss.findIndex((x) => x.id === rs.id);
    if (i < 0) {
      ss.unshift({ ...rs, remote: true });
      changed = true;
    } else if ((rs.updatedAt ?? 0) > ss[i].updatedAt && ss[i].remote) {
      ss[i] = { ...rs, remote: true };
      changed = true;
    }
  }
  const rr = [...state.records];
  for (const rec of records) {
    const i = rr.findIndex((x) => x.id === rec.id);
    if (i < 0) {
      rr.unshift({ ...rec, origin: 'remote' });
      changed = true;
    } else if ((rec.updatedAt ?? 0) > rr[i].updatedAt) {
      rr[i] = { ...rec, origin: 'remote' };
      changed = true;
    }
  }
  if (changed) setDB({ ...state, sessions: ss, records: rr });
}

export function addRemoteSession(s: TBMSession) {
  if (getSession(s.id)) return;
  setDB({ ...state, sessions: [{ ...s, remote: true }, ...state.sessions] });
}

export const newId = uid;
