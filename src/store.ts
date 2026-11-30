// 전역 상태 + localStorage 영속화 + 같은 브라우저 탭 간 동기화.
// 다른 기기 간 실시간 동기화는 sync.ts(클로드 아티팩트 db 기능이 있을 때만)에서 담당한다.
import { useSyncExternalStore } from 'react';
import type { DB, EducationRecord, FixStatus, ForeignLang, HazardFix, NoticeRole, Settings, TBMSession } from './types';
import { buildSeed, DB_VERSION, migrateFixes } from './data/seed';
import { initialExpiry } from './lib/link';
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
        return migrateFixes(db);
      }
    } catch {
      /* 손상된 데이터는 무시하고 새로 시작 */
    }
  }
  return buildSeed();
}

let state: DB = load();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
// 이전 버전 데이터를 변환했다면 변환 결과를 바로 저장해 둔다
if (state.fixSeeded && !(safeGet() ?? '').includes('"fixSeeded"')) queueMicrotask(() => persist());

function prunePhotos(db: DB): DB {
  // 저장 공간 부족 시 오래된(배포 완료) 세션의 업로드 사진을 지운다(사진 자리에 안내 표시).
  const keep = new Set([db.draftId]);
  const sorted = [...db.sessions].sort((a, b) => b.updatedAt - a.updatedAt);
  sorted.slice(0, 2).forEach((s) => keep.add(s.id));
  return {
    ...db,
    sessions: db.sessions.map((s) =>
      keep.has(s.id)
        ? s
        : {
            ...s,
            photos: s.photos.map((p) => (p.src.startsWith('data:') ? { ...p, src: 'omitted', name: `${p.name} (저장공간 정리됨)` } : p)),
            hazards: s.hazards.map((h) => (h.fix?.photo?.startsWith('data:') ? { ...h, fix: { ...h.fix, photo: 'omitted' } } : h)),
          },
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
    linkExpiresAt: initialExpiry(now),
    linkVersion: 1,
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

/** 근로자 링크 재발급: 차수를 올려 이전 링크를 막고, 지금부터 24시간 유효한 새 링크를 만든다 */
export function reissueLink(id: string, hours = 24) {
  const s = getSession(id);
  if (!s) throw new Error('교육을 찾을 수 없습니다.');
  if (s.status !== 'DISTRIBUTED') throw new Error('승인·발송된 교육만 링크를 재발급할 수 있습니다.');
  const now = Date.now();
  const next: TBMSession = { ...s, linkVersion: (s.linkVersion ?? 1) + 1, linkExpiresAt: Math.ceil((now + hours * 3600_000) / 60000) * 60000, linkReissuedAt: now, updatedAt: now };
  setDB({ ...state, sessions: state.sessions.map((x) => (x.id === id ? next : x)) });
  remote.pushSession?.(next);
  return next;
}

// ───────────── 위험 조치 추적 ─────────────
export type FixAction =
  | { kind: 'save'; status: Exclude<FixStatus, 'RECHECK'>; assignee: string; note: string; photo?: string; by: string }
  | { kind: 'request'; by: string; text?: string }
  | { kind: 'confirm'; by: string }
  | { kind: 'recheck'; by: string; reason: string };

/** 위험 조치 상태 변경. 조건이 맞지 않으면 Error를 던지고 아무것도 바꾸지 않는다. */
export function updateHazardFix(sessionId: string, hazardId: string, a: FixAction): HazardFix {
  const s = getSession(sessionId);
  const h = s?.hazards.find((x) => x.id === hazardId);
  if (!s || !h) throw new Error('위험 요소를 찾을 수 없습니다.');
  if (s.status === 'DRAFT') throw new Error('승인 전 교육의 위험 요소는 조치를 기록할 수 없습니다.');
  const now = Date.now();
  const cur: HazardFix = h.fix ?? { status: 'TODO', log: [], updatedAt: 0 };
  let next: HazardFix;
  if (a.kind === 'save') {
    const assignee = a.assignee.trim();
    const note = a.note.trim();
    if (a.status === 'DONE') {
      if (!assignee) throw new Error('조치 담당자를 입력해 주세요.');
      if (!note) throw new Error('조치 내용을 입력해 주세요.');
      if (!a.photo) throw new Error('조치 완료 사진을 등록해 주세요.');
    }
    if (a.status === 'IN_PROGRESS' && !assignee) throw new Error('조치 담당자를 입력해 주세요.');
    const label = { TODO: '조치 전', IN_PROGRESS: '조치 진행 중', DONE: '조치 완료' }[a.status];
    next = {
      ...cur,
      status: a.status,
      assignee: assignee || undefined,
      note: note || undefined,
      photo: a.photo,
      doneAt: a.status === 'DONE' ? (cur.status === 'DONE' && cur.doneAt ? cur.doneAt : now) : undefined,
      // 내용이 바뀌면 원청 확인은 다시 받아야 한다
      reviewer: undefined,
      reviewedAt: undefined,
      recheckReason: a.status === 'DONE' ? undefined : cur.recheckReason,
      log: [...cur.log, { at: now, by: a.by, text: `${label}${assignee ? ` · 담당 ${assignee}` : ''}`, kind: 'save', status: a.status }],
      updatedAt: now,
    };
  } else if (a.kind === 'request') {
    if (cur.status === 'DONE') throw new Error('이미 조치가 완료된 항목입니다.');
    next = { ...cur, requestedAt: now, log: [...cur.log, { at: now, by: a.by, text: a.text || '조치 요청', kind: 'request' }], updatedAt: now };
  } else if (a.kind === 'confirm') {
    if (cur.status !== 'DONE') throw new Error('조치 완료된 항목만 확인할 수 있습니다.');
    if (cur.reviewedAt) throw new Error('이미 최종 확인된 항목입니다.');
    next = { ...cur, reviewer: a.by, reviewedAt: now, log: [...cur.log, { at: now, by: a.by, text: '최종 확인', kind: 'confirm', status: 'DONE' }], updatedAt: now };
  } else {
    if (!a.reason.trim()) throw new Error('재확인 사유를 입력해 주세요.');
    next = { ...cur, status: 'RECHECK', reviewer: undefined, reviewedAt: undefined, recheckReason: a.reason.trim(), log: [...cur.log, { at: now, by: a.by, text: `재확인 요청 · ${a.reason.trim()}`, kind: 'recheck', status: 'RECHECK' }], updatedAt: now };
  }
  const ns: TBMSession = { ...s, hazards: s.hazards.map((x) => (x.id === hazardId ? { ...x, fix: next } : x)), updatedAt: now };
  setDB({ ...state, sessions: state.sessions.map((x) => (x.id === sessionId ? ns : x)) });
  remote.pushSession?.(ns);
  return next;
}

// ───────────── 알림함 읽음 처리 (앱 안 기록만, 외부 발송 없음) ─────────────
/** ids를 주면 그 알림만 읽음, 없으면 지금까지의 알림을 모두 읽음 처리 */
export function markNoticesRead(role: NoticeRole, ids?: string[]) {
  if (ids) {
    const read = Array.from(new Set([...ids, ...(state.noticeRead ?? [])])).slice(0, 300);
    setDB({ ...state, noticeRead: read });
  } else {
    setDB({ ...state, noticeSeen: { ...(state.noticeSeen ?? {}), [role]: Date.now() } });
  }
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
