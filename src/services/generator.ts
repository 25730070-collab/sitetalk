// 스크립트·영상·퀴즈 생성기 (결정적·검증 라이브러리 기반). UI와 분리된 순수 함수.
import {
  ACTIONS,
  DEMO_ANALYSIS,
  QUIZ_BANK,
  genericTemplate,
  hazardTemplate,
  HAZARD_TEMPLATES,
  workType,
  SEVERITY,
} from '../data/library';
import type {
  EducationRecord,
  EducationScript,
  EducationVideo,
  Hazard,
  Quiz,
  RecordStatus,
  TBMSession,
  VideoScene,
  WorkTypeId,
  HazardType,
} from '../types';
import { uid } from '../lib/util';

export function sortHazards(hs: Hazard[]): Hazard[] {
  return [...hs].sort((a, b) => SEVERITY[b.severity].rank - SEVERITY[a.severity].rank);
}

export function templateFor(h: Hazard) {
  return hazardTemplate(h.templateId) ?? genericTemplate(h.type);
}

export function hazardFromTemplate(id: string, source: Hazard['source'] = 'DEMO_AI'): Hazard {
  const tp = hazardTemplate(id)!;
  return {
    id: uid('hz'),
    type: tp.type,
    where: tp.where,
    severity: tp.severity,
    confidence: source === 'MANUAL' ? null : tp.confidence,
    evidence: tp.evidence,
    bbox: { ...tp.bbox },
    photoIndex: 0,
    actionIds: [...tp.actionIds],
    source,
    templateId: tp.id,
  };
}

export function demoHazards(work: WorkTypeId): Hazard[] {
  return DEMO_ANALYSIS[work].map((id) => hazardFromTemplate(id));
}

/** 선택된 안전조치(중복 제거, 위험도 순) */
export function orderedActions(hazards: Hazard[]): string[] {
  const out: string[] = [];
  for (const h of sortHazards(hazards)) for (const a of h.actionIds) if (!out.includes(a) && ACTIONS.some((x) => x.id === a)) out.push(a);
  return out;
}

export function buildScript(s: Pick<TBMSession, 'workType' | 'hazards'>, prev?: EducationScript | null): EducationScript {
  const hs = sortHazards(s.hazards);
  return {
    version: (prev?.version ?? 0) + 1,
    work: { id: uid('ln'), ref: `work:${s.workType}`, ko: workType(s.workType).sentence.ko },
    hazards: hs.map((h) => {
      const tp = templateFor(h);
      return { id: uid('ln'), ref: `hazard:${tp.id}`, ko: tp.sentence.ko };
    }),
    actions: orderedActions(hs).map((a) => ({ id: uid('ln'), ref: `action:${a}`, ko: ACTIONS.find((x) => x.id === a)!.text.ko })),
    memo: prev?.memo ?? '',
    memoTr: prev?.memoTr ?? {},
    memoTrSource: prev?.memoTrSource ?? 'NONE',
    generatedAt: Date.now(),
  };
}

/** 30초 영상 구성: 오프닝 3초 → 위험 8초 → 올바른 행동 8초 → 두 번째 위험 8초 → 마무리 3초 */
export function buildVideo(s: Pick<TBMSession, 'workType' | 'hazards'>, script: EducationScript): EducationVideo {
  const hs = sortHazards(s.hazards);
  const h1 = hs[0];
  const h2 = hs[1];
  const tp1 = h1 ? templateFor(h1) : null;
  const scenes: VideoScene[] = [];
  const push = (sc: Omit<VideoScene, 'id'>) => scenes.push({ id: `sc${scenes.length}`, ...sc });
  push({ kind: 'OPEN', start: 0, end: 3, art: 'open', ref: `work:${s.workType}` });
  push({ kind: 'HAZARD', start: 3, end: 11, art: tp1?.scene ?? 'hz-edge', ref: tp1 ? `hazard:${tp1.id}` : `work:${s.workType}` });
  const scriptActions = script.actions.map((l) => l.ref.split(':')[1]);
  const a1 = (h1?.actionIds ?? []).filter((a) => scriptActions.includes(a));
  const firstActs = (a1.length ? a1 : scriptActions).slice(0, 2);
  if (firstActs.length <= 1) {
    const a = firstActs[0] ?? 'FALL-01';
    push({ kind: 'ACTION', start: 11, end: 19, art: ACTIONS.find((x) => x.id === a)!.scene, ref: `action:${a}`, actionId: a });
  } else {
    firstActs.forEach((a, i) =>
      push({ kind: 'ACTION', start: 11 + i * 4, end: 15 + i * 4, art: ACTIONS.find((x) => x.id === a)!.scene, ref: `action:${a}`, actionId: a }),
    );
  }
  if (h2) {
    const tp2 = templateFor(h2);
    push({ kind: 'HAZARD', start: 19, end: 23, art: tp2.scene, ref: `hazard:${tp2.id}` });
    const a2 = h2.actionIds.find((a) => scriptActions.includes(a) && !firstActs.includes(a)) ?? h2.actionIds.find((a) => scriptActions.includes(a)) ?? firstActs[0];
    push({ kind: 'ACTION', start: 23, end: 27, art: ACTIONS.find((x) => x.id === a2)!.scene, ref: `action:${a2}`, actionId: a2 });
  } else {
    const a = firstActs[0] ?? 'FALL-01';
    push({ kind: 'ACTION', start: 19, end: 27, art: ACTIONS.find((x) => x.id === a)!.scene, ref: `action:${a}`, actionId: a });
  }
  push({ kind: 'CLOSE', start: 27, end: 30, art: 'close', ref: 'line:close' });
  return { status: 'READY', durationSec: 30, scenes, simulated: true, generatedAt: Date.now() };
}

/** 그림 문제 2개 + O/X 1개. 선택된 안전조치와 위험 유형에서만 출제한다. */
export function buildQuiz(s: Pick<TBMSession, 'hazards'> & { script?: EducationScript | null }, passMark: number): Quiz {
  const hs = sortHazards(s.hazards);
  const acts = s.script ? s.script.actions.map((l) => l.ref.split(':')[1]) : orderedActions(hs);
  const types: HazardType[] = [];
  hs.forEach((h) => !types.includes(h.type) && types.push(h.type));
  if (!types.length) types.push('FALL');
  const pics = QUIZ_BANK.filter((q) => q.kind === 'PICTURE');
  const chosen: typeof QUIZ_BANK = [];
  // 1순위: 안전대(FALL-01) 문제를 먼저, 그다음 선택된 조치 순서대로
  const priority = [...acts].sort((a, b) => (a === 'FALL-01' ? -1 : b === 'FALL-01' ? 1 : 0));
  for (const a of priority) {
    const q = pics.find((p) => p.actionId === a && !chosen.includes(p));
    if (q && chosen.length < 2) chosen.push(q);
  }
  for (const a of priority) {
    const q = pics.find((p) => p.relatedActions.includes(a) && !chosen.includes(p));
    if (q && chosen.length < 2) chosen.push(q);
  }
  for (const ty of types) {
    const q = pics.find((p) => p.hazardType === ty && !chosen.includes(p));
    if (q && chosen.length < 2) chosen.push(q);
  }
  for (const q of pics) if (chosen.length < 2 && !chosen.includes(q)) chosen.push(q);
  const ox = QUIZ_BANK.find((q) => q.kind === 'OX' && q.hazardType === types[0])!;
  const questions = [...chosen, ox].map(({ hazardType: _h, relatedActions, ...q }) => ({
    ...q,
    // 오답 시 다시 볼 장면: 해당 조치가 영상에 없으면 관련 조치 장면으로 연결
    actionId: acts.includes(q.actionId) ? q.actionId : relatedActions.find((a) => acts.includes(a)) ?? q.actionId,
  }));
  return { questions, passMark };
}

export function sceneForAction(video: EducationVideo | undefined, actionId: string): VideoScene | undefined {
  if (!video) return undefined;
  return video.scenes.find((s) => s.actionId === actionId) ?? video.scenes.find((s) => s.kind === 'ACTION');
}

export function deriveStatus(r: EducationRecord): RecordStatus {
  if (r.signature) return 'DONE';
  const last = r.attempts[r.attempts.length - 1];
  if (last?.passed) return 'SIGN_PENDING';
  if (last && !last.passed) return 'RETRAIN';
  if (r.watched) return 'QUIZ_PENDING';
  if (r.videoStartedAt) return 'WATCHING';
  return 'NOT_STARTED';
}

export const STATUS_LABEL: Record<RecordStatus, string> = {
  NOT_STARTED: '교육 전',
  WATCHING: '시청 중',
  QUIZ_PENDING: '퀴즈 미완료',
  SIGN_PENDING: '서명 미완료',
  DONE: '완료',
  RETRAIN: '재교육 필요',
};
export const STATUS_TONE: Record<RecordStatus, 'gray' | 'info' | 'warn' | 'safe' | 'danger'> = {
  NOT_STARTED: 'gray',
  WATCHING: 'info',
  QUIZ_PENDING: 'warn',
  SIGN_PENDING: 'warn',
  DONE: 'safe',
  RETRAIN: 'danger',
};

export function sessionTitle(work: WorkTypeId, floor: number | null) {
  return `${floor ? `${floor}층 ` : ''}${workType(work).name.ko}`;
}

export const templateIndex = (id: string) => HAZARD_TEMPLATES.findIndex((h) => h.id === id);
