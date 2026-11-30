// 데모 알림함 — 따로 지어낸 알림이 아니라, 저장된 기록(재교육 요청·조치 이력·발송·재발급·퀴즈 결과)에서 계산한다.
// 문자·카카오 알림톡·푸시는 연동되지 않았으므로 '앱 안 알림함 기록'으로만 보여 주고, 외부 발송은 하지 않는다.
import type { DB, FixLog, NoticeRole, TBMSession } from '../types';
import type { RouteName } from '../ui/kit';
import { hazardLabel } from './fix';
import { langInfo } from '../data/library';

export type NoticeKind = 'retrain' | 'fix-request' | 'fix-recheck' | 'fix-confirm' | 'fix-done' | 'quiz-fail' | 'sent' | 'reissue';

export interface Notice {
  id: string;
  at: number;
  kind: NoticeKind;
  title: string;
  body: string;
  siteId: string;
  siteName: string;
  /** 실제 서비스라면 쓰였을 외부 채널 — 데모에서는 발송하지 않는다 */
  external: string;
  to: { name: RouteName; param?: string };
}

export const NOTICE_KIND_LABEL: Record<NoticeKind, string> = {
  retrain: '재교육 요청',
  'fix-request': '조치 요청',
  'fix-recheck': '재확인 요청',
  'fix-confirm': '최종 확인',
  'fix-done': '조치 완료',
  'quiz-fail': '퀴즈 미통과',
  sent: '교육 발송',
  reissue: '링크 재발급',
};
export const NOTICE_TONE: Record<NoticeKind, 'danger' | 'warn' | 'info' | 'safe'> = {
  retrain: 'danger',
  'fix-request': 'warn',
  'fix-recheck': 'danger',
  'fix-confirm': 'safe',
  'fix-done': 'info',
  'quiz-fail': 'danger',
  sent: 'info',
  reissue: 'warn',
};

/** 예전 기록(종류 없음)은 문구로 종류를 추정한다 */
export function fixLogKind(l: FixLog): { kind: NonNullable<FixLog['kind']>; done: boolean } {
  if (l.kind) return { kind: l.kind, done: l.kind === 'save' && l.status === 'DONE' };
  if (l.text === '최종 확인') return { kind: 'confirm', done: false };
  if (l.text.startsWith('재확인 요청')) return { kind: 'recheck', done: false };
  if (l.text.includes('조치 요청')) return { kind: 'request', done: false };
  return { kind: 'save', done: l.text.startsWith('조치 완료') };
}

const DAY = 86_400_000;

/**
 * 역할별 알림 목록 (from 이후, 기본 최근 7일, 최신순).
 * foreman: 원청이 보낸 재교육 요청·조치 요청·재확인 요청·최종 확인, 우리 현장 근로자의 퀴즈 미통과
 * admin: 반장의 조치 완료(확인 요청)·교육 발송·링크 재발급, 근로자 퀴즈 미통과
 */
export function noticesFor(db: DB, role: NoticeRole, opts: { siteId?: string; days?: number; from?: number; now?: number } = {}): Notice[] {
  const now = opts.now ?? Date.now();
  const from = opts.from ?? now - (opts.days ?? 7) * DAY;
  const siteName = (id: string) => db.sites.find((x) => x.id === id)?.name ?? id;
  const inSite = (id: string) => !opts.siteId || opts.siteId === 'all' || opts.siteId === id;
  const sessions = db.sessions.filter((s) => s.status !== 'DRAFT' && inSite(s.siteId));
  const byId = new Map<string, TBMSession>(sessions.map((s) => [s.id, s]));
  const out: Notice[] = [];
  const push = (n: Omit<Notice, 'siteName'>) => n.at >= from && n.at <= now + 60_000 && out.push({ ...n, siteName: siteName(n.siteId) });

  // 1) 근로자 기록: 재교육 요청(원청→반장), 퀴즈 미통과(→양쪽)
  for (const r of db.records) {
    const s = byId.get(r.sessionId);
    if (!s) continue;
    if (role === 'foreman' && r.retrainRequestedAt)
      push({
        id: `rt:${r.id}:${r.retrainRequestedAt}`,
        at: r.retrainRequestedAt,
        kind: 'retrain',
        title: `${r.workerName} 재교육 요청`,
        body: `${s.title} (${s.id}) · 원청 안전관리자가 재교육을 요청했습니다.`,
        siteId: s.siteId,
        external: '반장 휴대폰 문자·푸시',
        to: { name: 'f-session', param: `${s.id}~RETRAIN` },
      });
    r.attempts
      .filter((a) => !a.passed)
      .forEach((a) =>
        push({
          id: `qf:${r.id}:${a.id}`,
          at: a.at,
          kind: 'quiz-fail',
          title: `${r.workerName} 퀴즈 미통과 (${a.score}/${a.correct.length})`,
          body: `${s.title} · ${langInfo(r.lang).name} · 다시 풀거나 재교육이 필요합니다.`,
          siteId: s.siteId,
          external: role === 'foreman' ? '반장 휴대폰 푸시' : '관리자 이메일·푸시',
          to: role === 'foreman' ? { name: 'f-session', param: `${s.id}~RETRAIN` } : { name: 'admin-risk' },
        }),
      );
  }

  // 2) 위험 조치 이력
  for (const s of sessions) {
    s.hazards.forEach((h, i) => {
      (h.fix?.log ?? []).forEach((l, k) => {
        const { kind, done } = fixLogKind(l);
        const base = { at: l.at, siteId: s.siteId, id: `fx:${s.id}:${h.id}:${k}:${l.at}` };
        const what = `${hazardLabel(h)} (${s.id} · #${i + 1})`;
        if (role === 'foreman') {
          if (kind === 'request') push({ ...base, kind: 'fix-request', title: `원청 조치 요청 · ${hazardLabel(h)}`, body: `${what} · ${l.by} 요청`, external: '반장 휴대폰 문자·푸시', to: { name: 'f-fixes', param: 'open' } });
          if (kind === 'recheck') push({ ...base, kind: 'fix-recheck', title: `재확인 요청 · ${hazardLabel(h)}`, body: `${what} · ${l.text.replace(/^재확인 요청 · /, '사유: ')}`, external: '반장 휴대폰 문자·푸시', to: { name: 'f-fixes', param: 'RECHECK' } });
          if (kind === 'confirm') push({ ...base, kind: 'fix-confirm', title: `조치 최종 확인 · ${hazardLabel(h)}`, body: `${what} · ${l.by} 확인 완료`, external: '반장 휴대폰 푸시', to: { name: 'f-fixes', param: 'DONE' } });
        } else if (done) {
          push({ ...base, kind: 'fix-done', title: `조치 완료 · 확인 요청 · ${hazardLabel(h)}`, body: `${what} · ${l.by} 반장이 완료 사진을 올렸습니다.`, external: '관리자 이메일·푸시', to: { name: 'admin-fixes', param: h.fix?.status === 'DONE' && !h.fix.reviewedAt ? 'WAIT' : 'ALL' } });
        }
      });
    });
  }

  // 3) 발송·재발급 (관리자에게) — 근로자에게 보내는 문자·알림톡은 연동되지 않았음을 함께 적는다
  if (role === 'admin')
    for (const s of sessions) {
      if (s.distributedAt)
        push({
          id: `st:${s.id}`,
          at: s.distributedAt,
          kind: 'sent',
          title: `교육 발송 · ${s.title}`,
          body: `${s.id} · 대상 ${s.targets.length}명 · ${s.languages.map((l) => langInfo(l).name).join('·')} · 근로자 문자·알림톡은 보내지 않았고 반장이 QR·링크로 전달합니다.`,
          siteId: s.siteId,
          external: '근로자 문자·카카오 알림톡',
          to: { name: 'admin-reports' },
        });
      if (s.linkReissuedAt && (s.linkVersion ?? 1) > 1)
        push({
          id: `ri:${s.id}:${s.linkVersion}`,
          at: s.linkReissuedAt,
          kind: 'reissue',
          title: `링크 재발급 ${(s.linkVersion ?? 1) - 1}회 · ${s.title}`,
          body: `${s.id} · 이전 링크는 막히고 새 링크는 ${new Date(s.linkExpiresAt ?? 0).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}까지 유효합니다.`,
          siteId: s.siteId,
          external: '근로자 문자·카카오 알림톡',
          to: { name: 'admin-reports' },
        });
    }

  return out.sort((a, b) => b.at - a.at).slice(0, 80);
}

/** 기준 시각: '모두 읽음'을 누른 적이 없으면 데모 데이터를 만든 시각 (그 이전 예시 기록은 읽은 것으로 본다) */
export const noticeSeenAt = (db: DB, role: NoticeRole) => db.noticeSeen?.[role] ?? db.seededAt;
export const isUnread = (db: DB, role: NoticeRole, n: Notice) => n.at > noticeSeenAt(db, role) && !(db.noticeRead ?? []).includes(n.id);
export const unreadCount = (db: DB, role: NoticeRole, list: Notice[]) => list.filter((n) => isUnread(db, role, n)).length;
