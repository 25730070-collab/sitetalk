// AI 서비스 계층 — UI와 분리. 기본은 '데모(Mock)' 결과이며, 실제 AI로 속이지 않는다.
// 선택적으로 Claude 아티팩트 'sample' 기능이 있으면 반장이 설정에서 켠 경우에만 실제 Claude 분석을 사용한다.
import { ACTIONS, DEMO_ANALYSIS, HAZARD_TEMPLATES, LANGS, genericTemplate, hazardTemplate } from '../data/library';
import type { Hazard, HazardType, SitePhoto, WorkTypeId, Severity, ForeignLang } from '../types';
import { demoHazards } from './generator';
import { sleep, uid, clamp } from '../lib/util';
import { cap } from './platform';

export const ANALYSIS_STEPS = ['사진 품질 확인', '작업 유형 확인', '위험 요소 탐색', '위험도 평가', '안전조치 매칭'];

/** 마스터 프롬프트에 정의된 위험 분석 JSON 구조 */
export interface AnalysisJSON {
  work: string;
  hazards: {
    type: HazardType;
    where: string;
    severity: 'high' | 'medium' | 'low';
    confidence: number;
    evidence: string;
    bbox: { x: number; y: number; width: number; height: number };
    action_ids: string[];
  }[];
}

export interface AnalysisResult {
  json: AnalysisJSON;
  hazards: Hazard[];
  mode: 'DEMO' | 'CLAUDE';
  note?: string;
}

const toJSON = (work: WorkTypeId, hazards: Hazard[]): AnalysisJSON => ({
  work,
  hazards: hazards.map((h) => ({
    type: h.type,
    where: h.where,
    severity: h.severity.toLowerCase() as 'high',
    confidence: h.confidence ?? 0,
    evidence: h.evidence,
    bbox: h.bbox ?? { x: 0, y: 0, width: 0, height: 0 },
    action_ids: h.actionIds,
  })),
});

export async function analyzeDemo(photos: SitePhoto[], work: WorkTypeId, onStep: (i: number) => void): Promise<AnalysisResult> {
  if (!photos.length) throw new Error('분석할 사진이 없습니다.');
  for (let i = 0; i < ANALYSIS_STEPS.length; i++) {
    onStep(i);
    await sleep(i === 2 ? 1300 : 750);
  }
  onStep(ANALYSIS_STEPS.length);
  // 데모 예시 위치는 데모 현장 이미지 기준이므로, 데모 이미지가 있으면 그 사진에 표시한다
  const demoIdx = photos.findIndex((p) => p.src === 'demo:scaffold');
  const hazards = demoHazards(work).map((h) => ({ ...h, photoIndex: demoIdx >= 0 ? demoIdx : 0 }));
  return { json: toJSON(work, hazards), hazards, mode: 'DEMO' };
}

export async function claudeAvailable(): Promise<boolean> {
  const s = await cap<any>('sample');
  if (!s) return false;
  try {
    const lim = await s.limits?.();
    return !!lim?.images;
  } catch {
    return false;
  }
}

async function dataUrlToBlob(src: string): Promise<Blob> {
  const res = await fetch(src);
  return res.blob();
}

/** 실제 Claude 분석(선택). 결과는 검증 라이브러리 범위로 강제 정규화한다. */
export async function analyzeClaude(photos: SitePhoto[], work: WorkTypeId, onStep: (i: number) => void): Promise<AnalysisResult> {
  const sample = await cap<any>('sample');
  if (!sample) throw new Error('Claude 연결을 사용할 수 없습니다.');
  const real = photos.filter((p) => p.src.startsWith('data:image'));
  if (!real.length) throw new Error('Claude 분석은 직접 촬영·업로드한 사진에서만 사용할 수 있습니다.');
  onStep(0);
  const images = await Promise.all(real.slice(0, 3).map((p) => dataUrlToBlob(p.src)));
  onStep(1);
  const templates = HAZARD_TEMPLATES.filter((t) => t.work === work || t.work === 'GENERIC').map((t) => `${t.id} (${t.type}): ${t.sentence.ko}`);
  const actions = ACTIONS.map((a) => `${a.id} (${a.hazardType}): ${a.text.ko}`);
  const prompt = `당신은 건설현장 TBM(작업 전 안전점검) 보조 도구입니다. 첨부된 현장 사진(${images.length}장)을 보고 위험 요소를 찾으세요.
작업 유형: ${work}
허용 위험 유형: FALL(추락), ENTRAPMENT(끼임), CRUSHING(깔림)만 사용합니다.
template_id는 다음 목록에서만 고릅니다:
${templates.join('\n')}
action_ids는 다음 검증 안전조치 목록의 ID에서만 고릅니다(새 조치를 만들지 마세요):
${actions.join('\n')}
규칙: 사진에서 실제로 보이는 근거만 evidence에 한국어 한 문장으로 적습니다. 보이지 않는 것을 추측하지 마세요. 최대 4개.
bbox는 첫 번째 사진 기준 0~1 정규화 좌표입니다. 건설현장 사진이 아니면 hazards를 빈 배열로 하고 note에 이유를 적습니다.
다음 JSON만 출력하세요:
{"work":"${work}","note":"","hazards":[{"type":"FALL","template_id":"...","where":"한국어 위치","severity":"high|medium|low","confidence":0.0,"evidence":"한국어 근거","bbox":{"x":0,"y":0,"width":0,"height":0},"action_ids":["FALL-01"]}]}`;
  onStep(2);
  let value: any;
  try {
    value = await sample.json(prompt, { images, modelTier: 'default' });
  } catch (e: any) {
    if (e?.code === 'not_granted') throw new Error('Claude 사용이 허용되지 않았습니다.');
    if (e?.code === 'rate_limited') throw new Error('Claude 요청이 많습니다. 잠시 후 다시 시도해 주세요.');
    throw new Error('Claude 분석에 실패했습니다.');
  }
  onStep(3);
  const list: any[] = Array.isArray(value?.hazards) ? value.hazards.slice(0, 4) : [];
  const sevMap: Record<string, Severity> = { high: 'HIGH', medium: 'MEDIUM', low: 'LOW' };
  const hazards: Hazard[] = [];
  for (const h of list) {
    const type: HazardType | undefined = ['FALL', 'ENTRAPMENT', 'CRUSHING'].includes(h?.type) ? h.type : undefined;
    if (!type) continue;
    const tp = hazardTemplate(h.template_id);
    const tpl = tp && tp.type === type && (tp.work === work || tp.work === 'GENERIC') ? tp : genericTemplate(type);
    const actionIds = (Array.isArray(h.action_ids) ? h.action_ids : []).filter((a: string) => ACTIONS.some((x) => x.id === a && x.hazardType === type));
    const b = h.bbox ?? {};
    const x = clamp(Number(b.x) || 0, 0, 1);
    const y = clamp(Number(b.y) || 0, 0, 1);
    hazards.push({
      id: uid('hz'),
      type,
      where: String(h.where ?? tpl.where).slice(0, 60),
      severity: sevMap[String(h.severity).toLowerCase()] ?? tpl.severity,
      confidence: clamp(Number(h.confidence) || 0, 0, 1),
      evidence: String(h.evidence ?? '').slice(0, 140),
      bbox: { x, y, width: clamp(Number(b.width) || 0.2, 0.02, 1 - x), height: clamp(Number(b.height) || 0.2, 0.02, 1 - y) },
      photoIndex: 0,
      actionIds: actionIds.length ? actionIds : [...tpl.actionIds],
      source: 'CLAUDE',
      templateId: tpl.id,
    });
  }
  onStep(4);
  await sleep(300);
  onStep(ANALYSIS_STEPS.length);
  return { json: toJSON(work, hazards), hazards, mode: 'CLAUDE', note: typeof value?.note === 'string' ? value.note.slice(0, 140) : undefined };
}

/** 반장 현장 메모 번역 — Claude 연결이 있을 때만. 없으면 한국어 원문 그대로 표시한다. */
export async function translateMemo(memo: string, langs: ForeignLang[]): Promise<Partial<Record<ForeignLang, string>> | null> {
  const sample = await cap<any>('sample');
  if (!sample || !memo.trim()) return null;
  const names = langs.map((l) => `${l}: ${LANGS.find((x) => x.code === l)!.name}`).join(', ');
  try {
    const v = await sample.json(
      `건설현장 외국인 근로자 안전교육 문장을 번역합니다. 의미를 더하거나 빼지 말고 쉬운 표현으로 옮기세요. 대상 언어: ${names}.\n원문: ${memo}\nJSON만 출력: {${langs.map((l) => `"${l}":"..."`).join(',')}}`,
      { modelTier: 'quick' },
    );
    const out: Partial<Record<ForeignLang, string>> = {};
    langs.forEach((l) => typeof v?.[l] === 'string' && (out[l] = v[l].slice(0, 300)));
    return out;
  } catch {
    return null;
  }
}

export const demoTemplatesFor = (w: WorkTypeId) => DEMO_ANALYSIS[w];
