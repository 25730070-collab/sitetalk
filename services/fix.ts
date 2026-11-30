// 위험 조치 추적: 상태 라벨·집계 도우미 (화면과 보고서가 같은 기준을 쓰도록 한 곳에 모음)
import type { DB, FixStatus, Hazard, HazardFix, TBMSession } from '../types';
import { HAZARD_TYPES, SEVERITY } from '../data/library';

export const FIX_LABEL: Record<FixStatus, string> = { TODO: '조치 전', IN_PROGRESS: '조치 진행 중', DONE: '조치 완료', RECHECK: '재확인 필요' };
export const FIX_TONE: Record<FixStatus, 'gray' | 'info' | 'warn' | 'safe' | 'danger'> = { TODO: 'danger', IN_PROGRESS: 'warn', DONE: 'safe', RECHECK: 'danger' };
export const FIX_ORDER: FixStatus[] = ['TODO', 'IN_PROGRESS', 'RECHECK', 'DONE'];

export const fixOf = (h: Hazard): HazardFix => h.fix ?? { status: 'TODO', log: [], updatedAt: 0 };
/** 조치가 끝나지 않은 항목 (조치 전 · 진행 중 · 재확인 필요) */
export const isOpenFix = (h: Hazard) => fixOf(h).status !== 'DONE';
/** 조치 완료됐지만 원청 최종 확인 전 */
export const awaitingReview = (h: Hazard) => fixOf(h).status === 'DONE' && !fixOf(h).reviewedAt;

export interface FixRow {
  s: TBMSession;
  h: Hazard;
  no: number; // 교육 안 위험 요소 번호
  fix: HazardFix;
  siteName: string;
}
/** 승인된 교육의 위험 요소를 한 줄씩 펼친다 (초안은 아직 현장 위험으로 확정되지 않았으므로 제외) */
export function fixRows(db: DB, sessions: TBMSession[]): FixRow[] {
  const rows: FixRow[] = [];
  for (const s of sessions) {
    if (s.status === 'DRAFT') continue;
    s.hazards.forEach((h, i) => rows.push({ s, h, no: i + 1, fix: fixOf(h), siteName: db.sites.find((x) => x.id === s.siteId)?.name ?? s.siteId }));
  }
  return rows;
}
export const fixSummary = (rows: FixRow[]) => ({
  total: rows.length,
  open: rows.filter((r) => r.fix.status !== 'DONE').length,
  todo: rows.filter((r) => r.fix.status === 'TODO').length,
  progress: rows.filter((r) => r.fix.status === 'IN_PROGRESS').length,
  recheck: rows.filter((r) => r.fix.status === 'RECHECK').length,
  done: rows.filter((r) => r.fix.status === 'DONE').length,
  confirmed: rows.filter((r) => r.fix.status === 'DONE' && r.fix.reviewedAt).length,
  high: rows.filter((r) => r.h.severity === 'HIGH').length,
  highOpen: rows.filter((r) => r.h.severity === 'HIGH' && r.fix.status !== 'DONE').length,
});
export const hazardLabel = (h: Hazard) => `${HAZARD_TYPES[h.type].ko} · ${h.where}`;
export const sevLabel = (h: Hazard) => SEVERITY[h.severity].ko;
