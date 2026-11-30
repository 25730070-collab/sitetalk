// 데모 데이터 — 화면 곳곳에 '데모 데이터'로 표시된다. 실제 현장·인물 정보가 아니다.
import type { DB, EducationRecord, Hazard, HazardFix, Site, TBMSession, User, Worker, WorkTypeId, ForeignLang, QuizAttempt } from '../types';
import { buildQuiz, buildScript, buildVideo, demoHazards, deriveStatus, sessionTitle } from '../services/generator';
import { dayOffset, rng, ymd, yymmdd } from '../lib/util';

export const DB_VERSION = 3;

export const USERS: User[] = [
  { id: 'u-foreman', name: '김정호', role: 'FOREMAN', title: '반장', siteId: 'site-seoul2', company: '한빛종합건설(데모)' },
  { id: 'u-admin', name: '최서연', role: 'ADMIN', title: '원청 안전관리자', company: '한빛종합건설(데모)' },
];

export const SITES: Site[] = [
  { id: 'site-seoul2', name: '서울 제2건설 현장', address: '서울특별시 (데모 주소)', company: '한빛종합건설(데모)', foremanName: '김정호', isDemoPrimary: true },
  { id: 'site-incheon', name: '인천 물류센터 신축 현장', address: '인천광역시 (데모 주소)', company: '한빛종합건설(데모)', foremanName: '박성민' },
  { id: 'site-suwon', name: '수원 주상복합 신축 현장', address: '경기도 수원시 (데모 주소)', company: '한빛종합건설(데모)', foremanName: '이도현' },
];

const w = (id: string, name: string, lang: ForeignLang, nationality: string, siteId: string, trade: string, phone: string): Worker => ({
  id,
  name,
  lang,
  nationality,
  siteId,
  trade,
  phone,
});

export const WORKERS: Worker[] = [
  w('wk-01', '팜 반 롱', 'vi', '베트남', 'site-seoul2', '비계공', '010-****-1021'),
  w('wk-02', '응우옌 반 안', 'vi', '베트남', 'site-seoul2', '비계공', '010-****-3307'),
  w('wk-03', '리웨이', 'zh', '중국', 'site-seoul2', '형틀목공', '010-****-5512'),
  w('wk-04', '소카', 'km', '캄보디아', 'site-seoul2', '보통인부', '010-****-7740'),
  w('wk-05', '람 바하두르', 'ne', '네팔', 'site-seoul2', '철근공', '010-****-2268'),
  w('wk-06', '알리', 'uz', '우즈베키스탄', 'site-seoul2', '보통인부', '010-****-9183'),
  w('wk-07', '쩐 반 뚜언', 'vi', '베트남', 'site-incheon', '보통인부', '010-****-4410'),
  w('wk-08', '왕펑', 'zh', '중국', 'site-incheon', '지게차 신호수', '010-****-6602'),
  w('wk-09', '비크람 타파', 'ne', '네팔', 'site-incheon', '보통인부', '010-****-1879'),
  w('wk-10', '다브론', 'uz', '우즈베키스탄', 'site-incheon', '자재 운반', '010-****-3021'),
  w('wk-11', '찬 다라', 'km', '캄보디아', 'site-incheon', '보통인부', '010-****-8854'),
  w('wk-12', '레 홍 퐁', 'vi', '베트남', 'site-incheon', '자재 운반', '010-****-2743'),
  w('wk-13', '응우옌 득 민', 'vi', '베트남', 'site-suwon', '철근공', '010-****-6190'),
  w('wk-14', '장레이', 'zh', '중국', 'site-suwon', '철근공', '010-****-0387'),
  w('wk-15', '수닐 구룽', 'ne', '네팔', 'site-suwon', '굴착 보조', '010-****-5526'),
  w('wk-16', '소피읍', 'km', '캄보디아', 'site-suwon', '보통인부', '010-****-7718'),
  w('wk-17', '자수르', 'uz', '우즈베키스탄', 'site-suwon', '굴착 보조', '010-****-4462'),
  w('wk-18', '천하오', 'zh', '중국', 'site-suwon', '철근공', '010-****-9935'),
];

const SITE_PLAN: Record<string, { work: WorkTypeId; floor: number | null }[]> = {
  'site-seoul2': [
    { work: 'SCAFFOLD', floor: 2 },
    { work: 'MATERIAL', floor: null },
    { work: 'HEIGHT', floor: 2 },
    { work: 'SCAFFOLD', floor: 2 },
    { work: 'REBAR', floor: 1 },
    { work: 'FORKLIFT', floor: null },
  ],
  'site-incheon': [
    { work: 'FORKLIFT', floor: null },
    { work: 'MATERIAL', floor: null },
    { work: 'FORKLIFT', floor: null },
    { work: 'HEIGHT', floor: 3 },
    { work: 'MATERIAL', floor: null },
    { work: 'FORKLIFT', floor: null },
    { work: 'MATERIAL', floor: null }, // 오늘
  ],
  'site-suwon': [
    { work: 'EXCAVATION', floor: null },
    { work: 'REBAR', floor: 1 },
    { work: 'EXCAVATION', floor: null },
    { work: 'REBAR', floor: 2 },
    { work: 'SCAFFOLD', floor: 4 },
    { work: 'REBAR', floor: 3 },
    { work: 'EXCAVATION', floor: null }, // 오늘
  ],
};

// ───────────── 위험 조치 예시 상태 (데모) ─────────────
// 오래된 교육일수록 조치가 끝나 원청 확인까지 받은 상태, 최근 교육일수록 조치 전·진행 중이 섞인다.
// 사진은 실제 사진이 아니라 'demo:fix' 자리표시로 저장되어 화면에 '데모 조치 사진'으로 표시된다.
const FIX_NOTE: Record<string, string> = {
  FALL: '안전난간·개구부 덮개 설치 확인, 안전대 걸이 위치 표시',
  ENTRAPMENT: '회전부 방호덮개 부착, 정비 시 전원 차단 표지 설치',
  CRUSHING: '자재 적재 높이 제한 표시, 신호수 배치 및 작업 반경 통제',
};
export function seedFix(h: Hazard, i: number, dayIdx: number, siteId: string, foremanName: string, created: number): Hazard {
  const at = (min: number) => created + min * 60_000;
  const admin = USERS.find((u) => u.role === 'ADMIN')!.name;
  const who = foremanName;
  let fix: HazardFix | undefined;
  if (dayIdx <= -3 || (dayIdx === -2 && i === 0)) {
    const reviewed = !(dayIdx === -3 && i === 1);
    fix = {
      status: 'DONE',
      assignee: who,
      note: FIX_NOTE[h.type],
      photo: 'demo:fix',
      doneAt: at(150),
      reviewer: reviewed ? admin : undefined,
      reviewedAt: reviewed ? at(240) : undefined,
      log: [
        { at: at(40), by: who, text: `조치 진행 중 · 담당 ${who}` },
        { at: at(150), by: who, text: `조치 완료 · 담당 ${who}` },
        ...(reviewed ? [{ at: at(240), by: admin, text: '최종 확인' }] : []),
      ],
      updatedAt: reviewed ? at(240) : at(150),
    };
  } else if (dayIdx === -2 || (dayIdx === -1 && i === 0)) {
    fix = { status: 'IN_PROGRESS', assignee: who, note: FIX_NOTE[h.type], log: [{ at: at(40), by: who, text: `조치 진행 중 · 담당 ${who}` }], updatedAt: at(40) };
  } else if (dayIdx === -1 && i === 1 && siteId === 'site-incheon') {
    fix = {
      status: 'RECHECK',
      assignee: who,
      note: FIX_NOTE[h.type],
      photo: 'demo:fix',
      recheckReason: '완료 사진에 조치 부위가 보이지 않음',
      log: [
        { at: at(90), by: who, text: `조치 완료 · 담당 ${who}` },
        { at: at(200), by: admin, text: '재확인 요청 · 완료 사진에 조치 부위가 보이지 않음' },
      ],
      updatedAt: at(200),
    };
  }
  return fix ? { ...h, fix } : h;
}
/** 조치 기능 이전에 저장된 데모 데이터에 예시 조치 상태를 채운다 (사용자가 만든 교육은 건드리지 않음) */
export function migrateFixes(db: DB): DB {
  if (db.fixSeeded) return db;
  const base = Date.parse(ymd(db.seededAt));
  return {
    ...db,
    fixSeeded: true,
    sessions: db.sessions.map((s) => {
      if (!s.seeded || s.hazards.some((h) => h.fix)) return s;
      const dayIdx = Math.round((Date.parse(s.date) - base) / 86_400_000);
      return { ...s, hazards: s.hazards.map((h, i) => seedFix(h, i, dayIdx, s.siteId, s.foremanName, s.createdAt)) };
    }),
  };
}

function makeSession(siteId: string, foremanName: string, dayIdx: number, plan: { work: WorkTypeId; floor: number | null }, n: number): TBMSession {
  const created = dayOffset(dayIdx, 7, 10 + n);
  const hazards = demoHazards(plan.work).map((h, i) => seedFix(h, i, dayIdx, siteId, foremanName, created));
  const script = buildScript({ workType: plan.work, hazards });
  const video = buildVideo({ workType: plan.work, hazards }, script);
  const quiz = buildQuiz({ hazards }, 2);
  const siteWorkers = WORKERS.filter((x) => x.siteId === siteId);
  const langs = Array.from(new Set(siteWorkers.map((x) => x.lang)));
  return {
    id: `TBM-${yymmdd(created)}-${siteId === 'site-seoul2' ? 'S' : siteId === 'site-incheon' ? 'I' : 'W'}${String(n).padStart(3, '0')}`,
    siteId,
    foremanId: siteId === 'site-seoul2' ? 'u-foreman' : `u-${siteId}`,
    foremanName,
    date: ymd(created),
    workType: plan.work,
    floor: plan.floor,
    title: sessionTitle(plan.work, plan.floor),
    status: 'DISTRIBUTED',
    step: 'share',
    photos: [{ id: `ph-${n}`, src: 'demo:scaffold', name: '데모 현장 이미지', size: 0, createdAt: created }],
    analysis: { state: 'DONE', mode: 'DEMO', at: created + 60_000 },
    hazards,
    hazardsConfirmedAt: created + 120_000,
    script,
    languages: langs,
    translations: langs.map((l) => ({ lang: l, status: 'SAMPLE', needsReview: true, generatedAt: created + 180_000 })),
    video,
    quiz,
    targets: siteWorkers.map((x) => x.id),
    approval: { approverId: 'u-x', approverName: foremanName, approverTitle: '반장', approvedAt: created + 300_000, status: 'APPROVED' },
    distributedAt: created + 310_000,
    createdAt: created,
    updatedAt: created + 310_000,
    seeded: true,
  };
}

function makeRecords(s: TBMSession, dayIdx: number, r: () => number): EducationRecord[] {
  const today = dayIdx === 0;
  return s.targets.map((wid, i) => {
    const wk = WORKERS.find((x) => x.id === wid)!;
    const base = (s.distributedAt ?? s.createdAt) + 60_000 * (2 + i * 2);
    const roll = r();
    // 과거 세션은 대부분 완료, 오늘 세션은 진행 중 상태가 섞여 있다.
    const stage = today
      ? roll < 0.45 ? 5 : roll < 0.6 ? 4 : roll < 0.72 ? 3 : roll < 0.84 ? 2 : roll < 0.92 ? 1 : 0
      : roll < 0.82 ? 5 : roll < 0.9 ? 6 : roll < 0.96 ? 3 : 0;
    const rec: EducationRecord = {
      id: `${s.id}~${wid}`,
      sessionId: s.id,
      workerId: wid,
      workerName: wk.name,
      siteId: s.siteId,
      lang: wk.lang,
      status: 'NOT_STARTED',
      watched: false,
      attempts: [],
      updatedAt: base,
      origin: 'seed',
    };
    if (stage >= 1) {
      rec.openedAt = base;
      rec.videoStartedAt = base + 20_000;
    }
    if (stage >= 2 || stage === 6) {
      rec.watched = true;
      rec.watchedAt = base + 52_000;
    }
    const quiz = s.quiz!;
    const mkAttempt = (pass: boolean, at: number): QuizAttempt => {
      const correct = quiz.questions.map((_, qi) => (pass ? !(qi === 2 && r() < 0.25) : qi === 0 ? r() < 0.4 : false));
      const answers = quiz.questions.map((q, qi) => (correct[qi] ? q.answer : 1 - q.answer));
      const score = correct.filter(Boolean).length;
      return { id: `${rec.id}-a${at}`, at, answers, correct, score, passed: score >= quiz.passMark };
    };
    if (stage === 6) rec.attempts.push(mkAttempt(false, base + 95_000));
    if (stage >= 3 && stage !== 6) {
      if (r() < 0.15) rec.attempts.push(mkAttempt(false, base + 90_000));
      rec.attempts.push(mkAttempt(true, base + 110_000));
    }
    if (stage === 5) {
      rec.signature = { dataUrl: `seed:${Math.floor(r() * 1e6)}`, signedAt: base + 140_000, strokes: 3 };
      rec.completedAt = base + 140_000;
    }
    const last = rec.attempts[rec.attempts.length - 1];
    if (last) {
      rec.score = last.score;
      rec.passed = last.passed;
    }
    rec.status = deriveStatus(rec);
    rec.updatedAt = rec.completedAt ?? last?.at ?? rec.watchedAt ?? rec.videoStartedAt ?? base;
    return rec;
  });
}

export function buildSeed(): DB {
  const sessions: TBMSession[] = [];
  const records: EducationRecord[] = [];
  const r = rng(20261201);
  let n = 1;
  for (const site of SITES) {
    const plan = SITE_PLAN[site.id];
    plan.forEach((p, i) => {
      // 서울 제2현장은 오늘 세션이 없다(시연에서 직접 생성). 다른 현장은 오늘 세션 포함.
      const dayIdx = site.id === 'site-seoul2' ? -(plan.length - i) : -(plan.length - 1 - i);
      const s = makeSession(site.id, site.foremanName, dayIdx, p, n++);
      sessions.push(s);
      records.push(...makeRecords(s, dayIdx, r));
    });
  }
  return {
    version: DB_VERSION,
    users: USERS,
    sites: SITES,
    workers: WORKERS,
    sessions,
    records,
    settings: { passMark: 2, tts: true, aiMode: 'DEMO' },
    draftId: null,
    seededAt: Date.now(),
    fixSeeded: true,
  };
}
