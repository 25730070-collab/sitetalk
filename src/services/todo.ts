// 반장 홈 '오늘의 할 일' — 저장된 데이터에서만 계산한다 (임의 숫자 없음)
import type { DB, RecordStatus, TBMSession } from '../types';
import type { RouteName } from '../ui/kit';
import { fixRows, fixSummary } from './fix';
import { dayOffset, ymd } from '../lib/util';

export interface TodoItem {
  key: string;
  label: string;
  count: number;
  unit: string;
  desc: string;
  tone: 'danger' | 'warn' | 'info';
  to: { name: RouteName; param?: string };
}

const statusOf = (db: DB, s: TBMSession, wid: string): RecordStatus => db.records.find((r) => r.sessionId === s.id && r.workerId === wid)?.status ?? 'NOT_STARTED';

export function foremanTodos(db: DB, siteId: string): TodoItem[] {
  const today = ymd();
  const from7 = ymd(dayOffset(-6));
  const sessions = db.sessions.filter((s) => s.siteId === siteId && s.status !== 'DRAFT');
  const todays = sessions.filter((s) => s.date === today).sort((a, b) => b.createdAt - a.createdAt);
  const recent = sessions.filter((s) => s.date >= from7);
  const recentIds = new Set(recent.map((s) => s.id));
  const draft = db.draftId ? db.sessions.find((s) => s.id === db.draftId && s.siteId === siteId) : undefined;
  const items: TodoItem[] = [];

  // 1) 교육 준비: 승인 대기 초안 / 오늘 교육 미발송
  if (draft) {
    const atApprove = draft.step === 'approve' || draft.step === 'share';
    items.push({
      key: 'approve',
      label: atApprove ? '승인 대기 교육' : '작성 중인 교육',
      count: 1,
      unit: '건',
      desc: atApprove ? '최종 확인 후 승인하면 근로자에게 링크가 열립니다' : '작성을 마치고 승인해야 근로자에게 발송됩니다',
      tone: 'warn',
      to: { name: `f-${draft.step}` as RouteName, param: draft.id },
    });
  } else if (!todays.length) {
    items.push({ key: 'nosession', label: '오늘 교육 미발송', count: 1, unit: '건', desc: '오늘 TBM 안전교육을 만들어 발송해 주세요', tone: 'warn', to: { name: 'f-capture' } });
  }

  // 2) 오늘 교육 대상자의 상태별 인원 (상태가 가장 많이 남은 교육으로 이동)
  const byStatus = (pred: (st: RecordStatus) => boolean) => {
    let total = 0;
    let best: { id: string; n: number } | null = null;
    for (const s of todays) {
      const n = s.targets.filter((w) => pred(statusOf(db, s, w))).length;
      total += n;
      if (n && (!best || n > best.n)) best = { id: s.id, n };
    }
    return { total, best };
  };
  const notStarted = byStatus((st) => st === 'NOT_STARTED');
  if (notStarted.total)
    items.push({ key: 'notstarted', label: '교육 미참여', count: notStarted.total, unit: '명', desc: '아직 교육 링크를 열지 않았습니다', tone: 'danger', to: { name: 'f-session', param: `${notStarted.best!.id}~NOT_STARTED` } });
  const doing = byStatus((st) => st === 'WATCHING' || st === 'QUIZ_PENDING' || st === 'SIGN_PENDING');
  if (doing.total)
    items.push({ key: 'doing', label: '교육 진행 중', count: doing.total, unit: '명', desc: '영상·퀴즈·서명 중 남은 단계가 있습니다', tone: 'info', to: { name: 'f-session', param: `${doing.best!.id}~PROGRESS` } });

  // 3) 퀴즈 미통과(재교육 필요) — 최근 7일, 원청 요청분은 따로
  const retrain = db.records.filter((r) => recentIds.has(r.sessionId) && r.status === 'RETRAIN');
  const requested = retrain.filter((r) => r.retrainRequestedAt).length;
  if (retrain.length)
    items.push({
      key: 'retrain',
      label: '재교육 필요',
      count: retrain.length,
      unit: '명',
      desc: `퀴즈 통과 기준 미달 (최근 7일)${requested ? ` · 원청 요청 ${requested}명 포함` : ''}`,
      tone: requested ? 'danger' : 'warn',
      to: { name: 'f-records', param: 'RETRAIN' },
    });

  // 4) 위험 조치 미완료 (조치 전 · 진행 중 · 재확인 필요)
  const fx = fixSummary(fixRows(db, sessions));
  if (fx.open)
    items.push({
      key: 'fixopen',
      label: '위험 조치 미완료',
      count: fx.open,
      unit: '건',
      desc: fx.recheck ? `원청 재확인 요청 ${fx.recheck}건 포함` : '조치 전·진행 중인 위험 요소입니다',
      tone: fx.recheck ? 'danger' : 'warn',
      to: { name: 'f-fixes', param: 'open' },
    });

  return items;
}
