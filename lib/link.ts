// 근로자 링크(QR) — #w-<세션ID>-<스냅샷> 형식.
// 스냅샷에는 검증 라이브러리 ID만 담겨, 서버가 없어도 다른 기기에서 같은 교육 내용을 복원할 수 있다.
import { ACTIONS, HAZARD_TEMPLATES, LANGS, genericTemplate, hazardTemplate } from '../data/library';
import { WORKERS, SITES } from '../data/seed';
import { buildQuiz, buildScript, buildVideo, sessionTitle } from '../services/generator';
import type { Hazard, Severity, TBMSession, WorkTypeId } from '../types';
import { ymd } from './util';
import { inFrame } from '../services/platform';

declare const __ARTIFACT_URL__: string;
const WT: WorkTypeId[] = ['SCAFFOLD', 'HEIGHT', 'MATERIAL', 'FORKLIFT', 'EXCAVATION', 'REBAR', 'OTHER'];
const SEV: Severity[] = ['HIGH', 'MEDIUM', 'LOW'];
const b36 = (n: number, len = 0) => n.toString(36).padStart(len, '0');

export function encodeSnapshot(s: TBMSession): string {
  const hz = s.hazards
    .map((h) => {
      const tp = hazardTemplate(h.templateId) ?? genericTemplate(h.type);
      const ti = HAZARD_TEMPLATES.indexOf(tp);
      let mask = 0;
      h.actionIds.forEach((a) => {
        const i = ACTIONS.findIndex((x) => x.id === a);
        if (i >= 0) mask |= 1 << i;
      });
      return b36(ti, 2) + 'hml'[SEV.indexOf(h.severity)] + b36(mask, 3);
    })
    .join('');
  let lm = 0;
  s.languages.forEach((l) => (lm |= 1 << LANGS.findIndex((x) => x.code === l)));
  let tm = 0;
  s.targets.forEach((w) => {
    const i = WORKERS.findIndex((x) => x.id === w);
    if (i >= 0) tm |= 1 << i;
  });
  const ap = Math.floor((s.approval?.approvedAt ?? Date.now()) / 60000);
  // 반장이 편집한 안전 행동 순서(라이브러리 인덱스 1자리씩)
  const acts = (s.script?.actions ?? []).map((l) => ACTIONS.findIndex((a) => a.id === l.ref.split(':')[1])).filter((i) => i >= 0).map((i) => b36(i)).join('');
  return ['v1', b36(WT.indexOf(s.workType)), b36(s.floor ?? 0), hz || '0', b36(lm), b36(tm), b36(ap), String(s.quiz?.passMark ?? 2), acts].join('-');
}

export function decodeSnapshot(id: string, snap: string): TBMSession | null {
  try {
    const [v, wt, fl, hz, lm, tm, ap, pm, ac] = snap.split('-');
    if (v !== 'v1') return null;
    const workType = WT[parseInt(wt, 36)];
    if (!workType) return null;
    const hazards: Hazard[] = [];
    for (let i = 0; i + 6 <= hz.length; i += 6) {
      const tp = HAZARD_TEMPLATES[parseInt(hz.slice(i, i + 2), 36)];
      const sev = SEV['hml'.indexOf(hz[i + 2])];
      const mask = parseInt(hz.slice(i + 3, i + 6), 36);
      if (!tp || !sev) return null;
      const actionIds = ACTIONS.filter((_, k) => mask & (1 << k)).map((a) => a.id);
      hazards.push({ id: `hz${i}`, type: tp.type, where: tp.where, severity: sev, confidence: null, evidence: '', bbox: null, photoIndex: 0, actionIds, source: 'DEMO_AI', templateId: tp.id });
    }
    if (!hazards.length) return null;
    const langs = LANGS.filter((_, k) => parseInt(lm, 36) & (1 << k)).map((l) => l.code);
    const targets = WORKERS.filter((_, k) => parseInt(tm, 36) & (1 << k)).map((w) => w.id);
    const approvedAt = parseInt(ap, 36) * 60000;
    const site = SITES.find((x) => x.id === WORKERS.find((w) => w.id === targets[0])?.siteId) ?? SITES[0];
    const floor = parseInt(fl, 36) || null;
    const script = buildScript({ workType, hazards });
    if (ac) {
      const order = ac.split('').map((c) => ACTIONS[parseInt(c, 36)]).filter(Boolean);
      if (order.length) script.actions = order.map((a, i) => ({ id: `ln${i}`, ref: `action:${a.id}`, ko: a.text.ko }));
    }
    const s: TBMSession = {
      id,
      siteId: site.id,
      foremanId: 'u-foreman',
      foremanName: site.foremanName,
      date: ymd(approvedAt),
      workType,
      workChosen: true,
      floor,
      title: sessionTitle(workType, floor),
      status: 'DISTRIBUTED',
      step: 'share',
      photos: [],
      analysis: { state: 'DONE', mode: 'DEMO' },
      hazards,
      script,
      languages: langs,
      translations: langs.map((l) => ({ lang: l, status: 'SAMPLE', needsReview: true, generatedAt: approvedAt })),
      video: buildVideo({ workType, hazards }, script),
      quiz: buildQuiz({ hazards, script }, Number(pm) || 2),
      targets,
      approval: { approverId: 'u-foreman', approverName: site.foremanName, approverTitle: '반장', approvedAt, status: 'APPROVED' },
      distributedAt: approvedAt,
      createdAt: approvedAt,
      updatedAt: approvedAt,
      remote: true,
    };
    return s;
  } catch {
    return null;
  }
}

export function baseUrl(): string {
  const art = typeof __ARTIFACT_URL__ === 'string' ? __ARTIFACT_URL__ : '';
  if (inFrame() && art) return art;
  try {
    return location.href.split('#')[0];
  } catch {
    return art;
  }
}

/** 라우터 파라미터(근로자 화면): <세션ID>-<스냅샷> */
export const workerParam = (s: TBMSession) => `${s.id}-${encodeSnapshot(s)}`;
export const workerHash = (s: TBMSession) => `w-${workerParam(s)}`;
export const workerUrl = (s: TBMSession) => `${baseUrl()}#${workerHash(s)}`;
