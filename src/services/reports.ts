// 원청 관리 지표 · 현장 비교 · 내보내기 표 — 모두 저장된 기록에서 계산한다
import type { DB, EducationRecord, RecordStatus, TBMSession } from '../types';
import { STATUS_LABEL } from './generator';
import { FIX_LABEL, fixRows, fixSummary } from './fix';
import { HAZARD_TYPES, SEVERITY, langInfo } from '../data/library';
import { fmtDateTime, pct } from '../lib/util';
import type { Table } from '../lib/csv';

/** 교육 대상자 한 명 = 한 줄 (기록이 아직 없으면 '교육 전') */
export interface TargetRow {
  s: TBMSession;
  workerId: string;
  r?: EducationRecord;
  status: RecordStatus;
}
export function targetRows(db: DB, sessions: TBMSession[]): TargetRow[] {
  const byId = new Map(db.records.map((r) => [r.id, r]));
  return sessions.flatMap((s) =>
    s.targets.map((wid) => {
      const r = byId.get(`${s.id}~${wid}`) ?? db.records.find((x) => x.sessionId === s.id && x.workerId === wid);
      return { s, workerId: wid, r, status: r?.status ?? 'NOT_STARTED' };
    }),
  );
}

export function mgmtStats(db: DB, sessions: TBMSession[], siteFilter: string) {
  const t = targetRows(db, sessions);
  const fx = fixSummary(fixRows(db, sessions));
  const drafts = db.sessions.filter((s) => s.status === 'DRAFT' && (siteFilter === 'all' || s.siteId === siteFilter));
  return {
    targets: t.length,
    done: t.filter((x) => x.status === 'DONE').length,
    notStarted: t.filter((x) => x.status === 'NOT_STARTED').length,
    retrain: t.filter((x) => x.status === 'RETRAIN').length,
    retrainRequested: t.filter((x) => x.status === 'RETRAIN' && x.r?.retrainRequestedAt).length,
    retrainUnrequested: t.filter((x) => x.status === 'RETRAIN' && !x.r?.retrainRequestedAt).length,
    fixOpen: fx.open,
    fixRecheck: fx.recheck,
    fixWait: fixRows(db, sessions).filter((r) => r.fix.status === 'DONE' && !r.fix.reviewedAt).length,
    drafts,
  };
}

/** 현장 비교: 이수율 · 재교육 비율 · 조치 완료율 · 미참여 */
export function siteCompare(db: DB, sessions: TBMSession[]) {
  return db.sites.map((site) => {
    const ss = sessions.filter((s) => s.siteId === site.id);
    const t = targetRows(db, ss);
    const tested = t.filter((x) => x.r && x.r.attempts.length > 0).length;
    const retrain = t.filter((x) => x.status === 'RETRAIN').length;
    const fx = fixSummary(fixRows(db, ss));
    return {
      site,
      sessions: ss.length,
      targets: t.length,
      done: t.filter((x) => x.status === 'DONE').length,
      rate: t.length ? pct(t.filter((x) => x.status === 'DONE').length, t.length) : null,
      notStarted: t.filter((x) => x.status === 'NOT_STARTED').length,
      tested,
      retrain,
      retrainRate: tested ? pct(retrain, tested) : null, // 퀴즈 응시자 중 미통과 비율
      fixTotal: fx.total,
      fixDone: fx.done,
      fixRate: fx.total ? pct(fx.done, fx.total) : null,
      fixOpen: fx.open,
    };
  });
}

// ───────────── 내보내기 표 ─────────────
const t0 = (v?: number) => (v ? fmtDateTime(v) : '');
const siteName = (db: DB, id: string) => db.sites.find((s) => s.id === id)?.name ?? id;

export type ExportKind = 'records' | 'retrain' | 'fixes' | 'sites';
export const EXPORTS: { kind: ExportKind; label: string; desc: string }[] = [
  { kind: 'records', label: '교육 이수 현황', desc: '교육 대상자별 열람·시청·퀴즈·서명·완료 기록' },
  { kind: 'retrain', label: '미이해(재교육) 근로자', desc: '퀴즈 미통과자와 틀린 문항, 원청 요청 여부' },
  { kind: 'fixes', label: '위험 조치 현황', desc: '위험 요소별 조치 상태·담당·내용·완료·최종 확인' },
  { kind: 'sites', label: '현장별 요약', desc: '현장별 이수율·재교육 비율·조치 완료율' },
];

export function exportTable(db: DB, sessions: TBMSession[], kind: ExportKind): Table {
  if (kind === 'records' || kind === 'retrain') {
    const rows = targetRows(db, sessions).filter((x) => kind === 'records' || x.status === 'RETRAIN');
    return {
      sheet: kind === 'records' ? '교육 이수 현황' : '미이해 근로자',
      headers:
        kind === 'records'
          ? ['교육ID', '교육일', '현장', '교육명', '근로자', '국적', '교육 언어', '상태', '링크 열람', '영상 시청 완료', '퀴즈 점수', '응시 횟수', '서명 시각', '이수 완료', '원청 재교육 요청']
          : ['교육ID', '교육일', '현장', '교육명', '근로자', '국적', '교육 언어', '최근 점수', '응시 횟수', '틀린 문항', '원청 재교육 요청'],
      rows: rows.map(({ s, workerId, r, status }) => {
        const w = db.workers.find((x) => x.id === workerId);
        const last = r?.attempts[r.attempts.length - 1];
        const base = [s.id, s.date, siteName(db, s.siteId), s.title, w?.name ?? r?.workerName ?? workerId, w?.nationality ?? '', langInfo(r?.lang ?? w?.lang ?? 'vi').name];
        if (kind === 'records') return [...base, STATUS_LABEL[status], t0(r?.openedAt), t0(r?.watchedAt), last ? `${last.score}/${last.correct.length}` : '', r?.attempts.length ?? 0, t0(r?.signature?.signedAt), t0(r?.completedAt), t0(r?.retrainRequestedAt)];
        const wrong = (s.quiz?.questions ?? []).filter((_, i) => last && !last.correct[i]).map((q) => q.prompt.ko).join(' / ');
        return [...base, last ? `${last.score}/${last.correct.length}` : '', r?.attempts.length ?? 0, wrong, t0(r?.retrainRequestedAt) || '미요청'];
      }),
    };
  }
  if (kind === 'fixes') {
    return {
      sheet: '위험 조치 현황',
      headers: ['현장', '교육ID', '교육일', '위험 번호', '위험 유형', '위치', '위험도', '조치 상태', '담당자', '조치 내용', '조치 완료', '완료 사진', '최종 확인자', '최종 확인', '원청 조치 요청', '재확인 사유'],
      rows: fixRows(db, sessions).map(({ s, h, no, fix, siteName: sn }) => [
        sn,
        s.id,
        s.date,
        no,
        HAZARD_TYPES[h.type].ko,
        h.where,
        SEVERITY[h.severity].ko,
        fix.status === 'DONE' && fix.reviewedAt ? '조치 완료(최종 확인)' : FIX_LABEL[fix.status],
        fix.assignee ?? '',
        fix.note ?? '',
        t0(fix.doneAt),
        !fix.photo ? '없음' : fix.photo === 'demo:fix' ? '데모 예시' : '있음',
        fix.reviewer ?? '',
        t0(fix.reviewedAt),
        t0(fix.requestedAt),
        fix.recheckReason ?? '',
      ]),
    };
  }
  return {
    sheet: '현장별 요약',
    headers: ['현장', '반장', '교육 건수', '교육 대상', '이수 완료', '이수율(%)', '교육 미참여', '퀴즈 응시', '재교육 필요', '재교육 비율(%)', '위험 조치', '조치 완료', '조치 완료율(%)'],
    rows: siteCompare(db, sessions).map((x) => [x.site.name, x.site.foremanName, x.sessions, x.targets, x.done, x.rate ?? '', x.notStarted, x.tested, x.retrain, x.retrainRate ?? '', x.fixTotal, x.fixDone, x.fixRate ?? '']),
  };
}
