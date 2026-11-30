// 원청 안전관리자 PC 대시보드
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LuLayoutDashboard, LuBuilding2, LuUsers, LuTriangleAlert, LuFileText, LuSearch, LuArrowUpDown, LuArrowUp, LuArrowDown, LuBellRing, LuCheck, LuChevronRight, LuMonitor, LuWrench, LuDownload, LuBell } from 'react-icons/lu';
import { useDB, requestRetrain, updateHazardFix } from '../../store';
import { NoticeCenter, useNotices } from '../Notices';
import { SearchInput, SortSelect, matchQ } from '../../ui/ListTools';
import { EXPORTS, exportTable, mgmtStats, siteCompare, targetRows, type ExportKind } from '../../services/reports';
import { csvBlob, xlsxBlob } from '../../lib/csv';
import { saveFile } from '../../services/platform';
import { WorkerDetail } from '../foreman/WorkerDetail';
import { FIX_LABEL, FIX_TONE, fixRows, fixSummary, hazardLabel, sevLabel, type FixRow } from '../../services/fix';
import { FixPhoto } from '../foreman/Actions';
import { Badge, DemoBar, Empty, Flag, Modal, SyncDot, confirmDialog, toast, useRouter, type RouteName } from '../../ui/kit';
import { ChartPanel, HBars, LineChart } from '../../ui/Charts';
import { Meter, ReportModal, StatusBadge } from '../common';
import { HAZARD_TYPES, LANGS, QUIZ_BANK, langInfo } from '../../data/library';
import { fmtDateTime, fmtTime, pct, ymd } from '../../lib/util';
import { STATUS_LABEL } from '../../services/generator';
import type { DB, EducationRecord, RecordStatus, TBMSession } from '../../types';
import { LogoMark } from '../../ui/Logo';

type Period = 'today' | '7d' | '30d';
interface Filter {
  site: string;
  period: Period;
}
const FKEY = 'sitetalk:admin-filter';
const PERIOD_LABEL: Record<Period, string> = { today: '오늘', '7d': '최근 7일', '30d': '최근 30일' };
const daysAgo = (n: number) => ymd(Date.now() - n * 86400000);
const fromDate = (p: Period) => (p === 'today' ? ymd() : p === '7d' ? daysAgo(6) : daysAgo(29));
/** 기간 시작 시각 (현지 자정) */
const fromTs = (p: Period) => {
  const [y, m, d] = fromDate(p).split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
};

function useFilter(): [Filter, (f: Partial<Filter>) => void] {
  const [f, setF] = useState<Filter>(() => {
    try {
      return { site: 'all', period: '7d', ...JSON.parse(sessionStorage.getItem(FKEY) || '{}') };
    } catch {
      return { site: 'all', period: '7d' };
    }
  });
  const set = (p: Partial<Filter>) =>
    setF((cur) => {
      const n = { ...cur, ...p };
      try {
        sessionStorage.setItem(FKEY, JSON.stringify(n));
      } catch {
        /* ignore */
      }
      return n;
    });
  return [f, set];
}

export function scope(db: DB, f: Filter) {
  const from = fromDate(f.period);
  const sessions = db.sessions.filter((s) => s.status !== 'DRAFT' && (f.site === 'all' || s.siteId === f.site) && s.date >= from && s.date <= ymd());
  const ids = new Set(sessions.map((s) => s.id));
  const records = db.records.filter((r) => ids.has(r.sessionId));
  return { sessions, records };
}
const lastAttempt = (r: EducationRecord) => r.attempts[r.attempts.length - 1];
const quizAcc = (recs: EducationRecord[]) => {
  const at = recs.map(lastAttempt).filter(Boolean);
  const tot = at.reduce((a, x) => a + x!.correct.length, 0);
  return { pct: pct(at.reduce((a, x) => a + x!.score, 0), tot), n: at.length };
};

const NAV: { r: RouteName; label: string; icon: React.ReactNode }[] = [
  { r: 'admin', label: '대시보드', icon: <LuLayoutDashboard size={18} /> },
  { r: 'admin-sites', label: '현장 관리', icon: <LuBuilding2 size={18} /> },
  { r: 'admin-workers', label: '근로자 관리', icon: <LuUsers size={18} /> },
  { r: 'admin-risk', label: '미이해 근로자', icon: <LuTriangleAlert size={18} /> },
  { r: 'admin-fixes', label: '위험 조치 관리', icon: <LuWrench size={18} /> },
  { r: 'admin-reports', label: '리포트', icon: <LuFileText size={18} /> },
  { r: 'admin-notices', label: '알림', icon: <LuBell size={18} /> },
];
const TITLES: Record<string, string> = { admin: '안전교육 현황 대시보드', 'admin-sites': '현장 관리', 'admin-workers': '근로자 관리', 'admin-risk': '미이해 근로자 관리', 'admin-fixes': '위험 조치 관리', 'admin-reports': '교육 리포트', 'admin-notices': '알림함 (데모 · 실제 발송 안 됨)' };

export function AdminApp({ page }: { page: RouteName }) {
  const db = useDB();
  const { nav, scoped, route } = useRouter();
  const param = route.param;
  const [f, setF] = useFilter();
  const admin = db.users.find((u) => u.role === 'ADMIN')!;
  const retrainCnt = scope(db, f).records.filter((r) => r.status === 'RETRAIN' && !r.retrainRequestedAt).length;
  const fixWait = fixRows(db, scope(db, f).sessions).filter((r) => r.fix.status === 'DONE' && !r.fix.reviewedAt).length;
  const noticeUnread = useNotices('admin', f.site, fromTs(f.period)).unread;
  const last = Math.max(0, ...db.records.map((r) => (r.origin === 'seed' ? 0 : r.updatedAt)));
  const [flash, setFlash] = useState(false);
  const prev = useRef(last);
  // 메뉴를 바꾸면 맨 위부터 보이게 한다 (승인 대기 바로가기는 해당 위치로 스크롤)
  useEffect(() => {
    if (!scoped && param !== 'DRAFT') window.scrollTo(0, 0);
  }, [page, param, scoped]);
  useEffect(() => {
    if (last > prev.current) {
      setFlash(true);
      const t = setTimeout(() => setFlash(false), 1600);
      prev.current = last;
      return () => clearTimeout(t);
    }
  }, [last]);

  return (
    <div className="adm">
      <aside className="adm-side" aria-label="관리자 메뉴">
        <div className="brand">
          <LogoMark size={26} /> SITETALK
        </div>
        {NAV.map((n) => (
          <button key={n.r} className="nav" aria-current={page === n.r ? 'page' : undefined} onClick={() => nav(n.r)}>
            {n.icon}
            {n.label}
            {n.r === 'admin-risk' && retrainCnt > 0 && <span className="cnt">{retrainCnt}</span>}
            {n.r === 'admin-notices' && noticeUnread > 0 && (
              <span className="cnt" title="안 읽은 알림" data-admin-unread={noticeUnread}>
                {noticeUnread}
              </span>
            )}
            {n.r === 'admin-fixes' && fixWait > 0 && (
              <span className="cnt" title="원청 확인 대기">
                {fixWait}
              </span>
            )}
          </button>
        ))}
        <div className="foot" style={{ marginTop: 'auto', padding: '12px 8px', fontSize: 12, lineHeight: 1.5 }}>
          <div style={{ color: '#fff', fontWeight: 700 }}>{admin.name}</div>
          <div>{admin.title}</div>
          <div style={{ opacity: 0.7 }}>{admin.company}</div>
          <div style={{ marginTop: 6, color: 'var(--orange)' }}>데모 계정 · 로그인 미연동</div>
        </div>
      </aside>
      <div className="adm-main">
        {!scoped && <DemoBar />}
        <header className="adm-top">
          <h1 className="t-h3" style={{ flex: 1, minWidth: 0 }}>
            {TITLES[page]}
          </h1>
          <div className="toolbar" role="group" aria-label="조회 조건">
            <select className="select" value={f.site} onChange={(e) => setF({ site: e.target.value })} aria-label="현장">
              <option value="all">전체 현장</option>
              {db.sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <div className="seg" style={{ minWidth: 220 }}>
              {(['today', '7d', '30d'] as Period[]).map((p) => (
                <button key={p} aria-pressed={f.period === p} onClick={() => setF({ period: p })} style={{ minHeight: 32 }}>
                  {PERIOD_LABEL[p]}
                </button>
              ))}
            </div>
          </div>
          <span className={`row gap-8 t-xs t-gray ${flash ? 'live' : ''}`} style={{ padding: '4px 8px', borderRadius: 8 }} aria-live="polite">
            {last > 0 ? `최근 반영 ${fmtTime(last)}` : '실시간 반영'}
          </span>
        </header>
        <main className="adm-body">
          {page === 'admin' && <Overview f={f} onPickSite={(site) => setF({ site })} />}
          {page === 'admin-sites' && <Sites f={f} onPick={(site) => (setF({ site }), nav('admin-workers'))} />}
          {page === 'admin-workers' && <Workers key={param ?? 'all'} f={f} param={param} />}
          {page === 'admin-risk' && <Risk f={f} />}
          {page === 'admin-fixes' && <Fixes key={param ?? 'OPEN'} f={f} initial={(['OPEN', 'WAIT', 'RECHECK', 'CONFIRMED', 'ALL'] as string[]).includes(param ?? '') ? (param as FixFilter) : 'OPEN'} />}
          {page === 'admin-reports' && <Reports f={f} param={param} />}
          {page === 'admin-notices' && <NoticeCenter key={f.site + f.period} role="admin" siteId={f.site} from={fromTs(f.period)} periodLabel={PERIOD_LABEL[f.period]} />}
        </main>
      </div>
    </div>
  );
}

// ───────────────────────── 대시보드 ─────────────────────────
function Overview({ f, onPickSite }: { f: Filter; onPickSite: (site: string) => void }) {
  const db = useDB();
  const { nav } = useRouter();
  const { sessions, records } = scope(db, f);
  const [report, setReport] = useState<TBMSession | null>(null);
  // 교육 대상은 '발송된 교육의 대상자' 기준 (아직 링크를 열지 않은 사람도 포함)
  const targets = targetRows(db, sessions);
  const m = mgmtStats(db, sessions, f.site);
  const done = targets.filter((t) => t.status === 'DONE').length;
  const retrain = records.filter((r) => r.status === 'RETRAIN');
  const pending = targets.filter((t) => !['DONE', 'RETRAIN'].includes(t.status));
  const notStartedWorkers = new Set(targets.filter((t) => t.status === 'NOT_STARTED').map((t) => t.workerId)).size;
  const compare = siteCompare(db, sessions).filter((x) => f.site === 'all' || x.site.id === f.site);
  const acc = quizAcc(records);
  const todayN = sessions.filter((s) => s.date === ymd()).length;

  // 7일 추이 (기간 필터와 무관, 현장 필터 적용)
  const trend = Array.from({ length: 7 }, (_, i) => {
    const d = daysAgo(6 - i);
    const ss = db.sessions.filter((s) => s.status !== 'DRAFT' && s.date === d && (f.site === 'all' || s.siteId === f.site));
    const ids = new Set(ss.map((s) => s.id));
    const rs = db.records.filter((r) => ids.has(r.sessionId));
    const dn = rs.filter((r) => r.status === 'DONE').length;
    return { label: `${Number(d.slice(5, 7))}/${Number(d.slice(8))}${i === 6 ? ' 오늘' : ''}`, value: rs.length ? pct(dn, rs.length) : null, tip: [`교육 ${ss.length}건`, `완료 ${dn}/${rs.length}명`] };
  });
  const sitesRows = db.sites
    .filter((s) => f.site === 'all' || s.id === f.site)
    .map((s) => {
      const rs = records.filter((r) => r.siteId === s.id);
      const dn = rs.filter((r) => r.status === 'DONE').length;
      return { label: s.name.replace(' 현장', '').replace(' 신축', ''), value: pct(dn, rs.length), display: `${pct(dn, rs.length)}%`, tip: [`완료 ${dn}/${rs.length}명`, `반장 ${s.foremanName}`] };
    });
  const langRows = LANGS.map((l) => {
    const rs = records.filter((r) => r.lang === l.code);
    const dn = rs.filter((r) => r.status === 'DONE').length;
    return { label: l.name, value: rs.length, display: `${rs.length}명`, tip: [`이수율 ${pct(dn, rs.length)}%`, `완료 ${dn}명`] };
  }).filter((r) => r.value > 0);
  const hzRows = (Object.keys(HAZARD_TYPES) as (keyof typeof HAZARD_TYPES)[]).map((ty) => {
    const n = sessions.reduce((a, s) => a + s.hazards.filter((h) => h.type === ty).length, 0);
    const hi = sessions.reduce((a, s) => a + s.hazards.filter((h) => h.type === ty && h.severity === 'HIGH').length, 0);
    return { label: `${HAZARD_TYPES[ty].ko} (${ty})`, value: n, display: `${n}건`, tip: [`위험도 높음 ${hi}건`] };
  });
  // 문항별 정답률
  const qStat = new Map<string, { ok: number; n: number }>();
  for (const r of records) {
    const a = lastAttempt(r);
    if (!a) continue;
    const s = sessions.find((x) => x.id === r.sessionId);
    s?.quiz?.questions.forEach((q, i) => {
      if (a.correct[i] === undefined) return;
      const st = qStat.get(q.id) ?? { ok: 0, n: 0 };
      st.n++;
      if (a.correct[i]) st.ok++;
      qStat.set(q.id, st);
    });
  }
  const qRows = Array.from(qStat.entries())
    .map(([id, st]) => {
      const q = QUIZ_BANK.find((x) => x.id === id);
      return { label: q ? shortQ(q.prompt.ko) : id, value: pct(st.ok, st.n), display: `${pct(st.ok, st.n)}%`, tip: [id, `정답 ${st.ok}/${st.n}명`] };
    })
    .sort((a, b) => a.value - b.value)
    .slice(0, 6);
  if (qRows[0]) (qRows[0] as any).emphasis = qRows[0].value < 70;

  type K = { k: string; v: number | string; u: string; d: string; danger?: boolean; to: [RouteName, string?]; hint: string };
  const kpis: K[] = [
    { k: '교육 건수', v: sessions.length, u: '건', d: `오늘 ${todayN}건`, to: ['admin-reports'], hint: '교육 결과 보고서 목록' },
    { k: '교육 대상', v: targets.length, u: '명', d: `${PERIOD_LABEL[f.period]} 누적`, to: ['admin-workers'], hint: '근로자 관리' },
    { k: '이수 완료율', v: targets.length ? pct(done, targets.length) : '-', u: targets.length ? '%' : '', d: `완료 ${done}명`, to: ['admin-workers', 'DONE'], hint: '이수 완료 근로자' },
    { k: '퀴즈 정답률', v: acc.n ? acc.pct : '-', u: acc.n ? '%' : '', d: `응시 ${acc.n}명`, to: ['admin-risk'], hint: '미이해 근로자' },
    { k: '미이해 근로자', v: retrain.length, u: '명', d: `재교육 요청 ${retrain.filter((r) => r.retrainRequestedAt).length}명`, danger: retrain.length > 0, to: ['admin-risk'], hint: '미이해 근로자' },
    { k: '미완료', v: pending.length, u: '명', d: `서명 대기 ${pending.filter((r) => r.status === 'SIGN_PENDING').length}명`, to: ['admin-workers', 'PENDING'], hint: '교육 미완료 근로자' },
  ];
  // 관리 지표: 원청이 바로 처리하거나 독려해야 하는 항목
  const mgmt: K[] = [
    { k: '위험 조치 미완료', v: m.fixOpen, u: '건', d: `재확인 ${m.fixRecheck}건 · 확인 대기 ${m.fixWait}건`, danger: m.fixOpen > 0, to: ['admin-fixes', 'OPEN'], hint: '위험 조치 관리' },
    { k: '승인 대기', v: m.drafts.length, u: '건', d: '반장 최종 승인 전 교육', danger: false, to: ['admin-reports', 'DRAFT'], hint: '승인 대기 교육' },
    { k: '재교육 요청', v: m.retrainRequested, u: '명', d: `요청 전 ${m.retrainUnrequested}명`, danger: m.retrainUnrequested > 0, to: ['admin-risk'], hint: '미이해 근로자' },
    { k: '교육 미참여', v: notStartedWorkers, u: '명', d: `미참여 교육 ${m.notStarted}건`, danger: notStartedWorkers > 0, to: ['admin-workers', 'NOT_STARTED'], hint: '교육 전 근로자' },
  ];
  const tile = (k: K) => (
    <button key={k.k} className="kpi kpi-btn" data-kpi={k.k} onClick={() => nav(k.to[0], k.to[1])} aria-label={`${k.k} ${k.v}${k.u} — ${k.hint} 보기`}>
      <div className="k row between">
        {k.k} <LuChevronRight size={14} aria-hidden />
      </div>
      <div className="v" style={{ color: k.danger ? 'var(--danger)' : undefined }}>
        {k.v}
        <small>{k.u}</small>
      </div>
      <div className="d">{k.d}</div>
    </button>
  );
  const recent = [...sessions].sort((a, b) => (b.distributedAt ?? b.createdAt) - (a.distributedAt ?? a.createdAt)).slice(0, 8);

  return (
    <>
      <div className="adm-kpis">{kpis.map(tile)}</div>
      <div className="adm-kpis mgmt-kpis" role="group" aria-label="관리 지표">
        {mgmt.map(tile)}
      </div>
      <div className="adm-grid">
        <ChartPanel className="span-8" title="일별 이수율 추이 (최근 7일)" desc="그날 발송된 교육 대상 중 서명까지 완료한 비율" unit="이수율" rows={trend.map((p) => ({ label: p.label, display: p.value === null ? '교육 없음' : `${p.value}%`, tip: p.tip }))}>
          <LineChart points={trend} />
        </ChartPanel>
        <ChartPanel className="span-4" title="현장별 이수율" unit="이수율" rows={sitesRows} empty={!records.length}>
          <HBars rows={sitesRows} max={100} labelW={100} />
        </ChartPanel>
        <ChartPanel className="span-4" title="언어별 교육 인원" unit="인원" rows={langRows} empty={!langRows.length}>
          <HBars rows={langRows} labelW={72} />
        </ChartPanel>
        <ChartPanel className="span-4" title="위험 유형별 발생" desc="교육에 포함된 위험 요소 수" unit="건수" rows={hzRows} empty={!sessions.length}>
          <HBars rows={hzRows} labelW={124} />
        </ChartPanel>
        <ChartPanel className="span-4" title="문항별 퀴즈 정답률" desc="정답률이 낮은 순 · 이해가 부족한 내용" unit="정답률" rows={qRows} empty={!qRows.length}>
          <HBars rows={qRows} max={100} labelW={150} />
        </ChartPanel>
        <section className="panel span-12" aria-label="현장 비교">
          <div className="panel-h">
            <h3>현장 비교</h3>
            <span className="t-xs t-gray">{PERIOD_LABEL[f.period]} · 행을 누르면 해당 현장만 봅니다 · 재교육 비율 = 퀴즈 응시자 중 미통과</span>
          </div>
          <div className="tbl-wrap">
            <table className="tbl" data-testid="site-compare">
              <thead>
                <tr>
                  <th>현장</th>
                  <th>교육</th>
                  <th style={{ width: 150 }}>이수율</th>
                  <th>교육 미참여</th>
                  <th>재교육 비율</th>
                  <th style={{ width: 150 }}>조치 완료율</th>
                  <th>미완료 조치</th>
                </tr>
              </thead>
              <tbody>
                {compare.map((x) => (
                  <tr key={x.site.id} className="click" tabIndex={0} onClick={() => onPickSite(x.site.id)} onKeyDown={(e) => e.key === 'Enter' && onPickSite(x.site.id)}>
                    <td>
                      <div className="t-bold">{x.site.name}</div>
                      <div className="t-xs t-gray">반장 {x.site.foremanName}</div>
                    </td>
                    <td className="t-num">{x.sessions}건</td>
                    <td>
                      {x.rate === null ? (
                        <span className="t-gray">교육 없음</span>
                      ) : (
                        <span className="row gap-8">
                          <Meter value={x.rate} />
                          <span className="t-xs t-num">{x.rate}%</span>
                        </span>
                      )}
                    </td>
                    <td className="t-num">{x.notStarted}명</td>
                    <td className="t-num">{x.retrainRate === null ? '-' : <span style={{ color: x.retrainRate >= 20 ? 'var(--danger)' : undefined }}>{x.retrainRate}% ({x.retrain}/{x.tested})</span>}</td>
                    <td>
                      {x.fixRate === null ? (
                        <span className="t-gray">-</span>
                      ) : (
                        <span className="row gap-8">
                          <Meter value={x.fixRate} />
                          <span className="t-xs t-num">
                            {x.fixRate}% ({x.fixDone}/{x.fixTotal})
                          </span>
                        </span>
                      )}
                    </td>
                    <td>{x.fixOpen ? <Badge tone="danger">{x.fixOpen}건</Badge> : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel span-12" aria-label="최근 교육">
          <div className="panel-h">
            <h3>최근 교육</h3>
            <button className="btn btn-ghost btn-sm" onClick={() => nav('admin-reports')}>
              전체 보기 <LuChevronRight size={16} />
            </button>
          </div>
          {recent.length ? <SessionTable sessions={recent} records={db.records} onReport={setReport} /> : <Empty icon={<LuFileText size={24} />} title="선택한 기간에 발송된 교육이 없습니다" />}
        </section>
      </div>
      <ReportModal session={report} variant="REPORT" open={!!report} onClose={() => setReport(null)} />
    </>
  );
}
const shortQ = (s: string) => (s.length > 18 ? s.slice(0, 17) + '…' : s);

function SessionTable({ sessions, records, onReport }: { sessions: TBMSession[]; records: EducationRecord[]; onReport: (s: TBMSession) => void }) {
  const db = useDB();
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <th>교육 ID</th>
            <th>현장 · 작업</th>
            <th>반장</th>
            <th>언어</th>
            <th>이수</th>
            <th style={{ width: 120 }}>진행률</th>
            <th>미이해</th>
            <th>승인</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {sessions.map((s) => {
            const rs = records.filter((r) => r.sessionId === s.id);
            const dn = rs.filter((r) => r.status === 'DONE').length;
            const rt = rs.filter((r) => r.status === 'RETRAIN').length;
            const isNew = !s.seeded;
            return (
              <tr key={s.id} className={isNew ? 'live' : ''} data-session-row={s.id}>
                <td className="mono t-num t-sm">
                  {s.id}
                  {isNew && (
                    <span style={{ marginLeft: 6 }}>
                      <Badge tone="demo">NEW</Badge>
                    </span>
                  )}
                </td>
                <td>
                  <div className="t-bold">{s.title}</div>
                  <div className="t-xs t-gray">{db.sites.find((x) => x.id === s.siteId)?.name}</div>
                </td>
                <td className="nw">{s.foremanName}</td>
                <td>
                  <span className="row gap-4">
                    {s.languages.map((l) => (
                      <Flag key={l} lang={l} small />
                    ))}
                  </span>
                </td>
                <td className="t-num">
                  {dn}/{rs.length}
                </td>
                <td>
                  <span className="row gap-8">
                    <Meter value={pct(dn, rs.length)} />
                    <span className="t-xs t-num">{pct(dn, rs.length)}%</span>
                  </span>
                </td>
                <td>{rt ? <Badge tone="danger">{rt}명</Badge> : <span className="t-gray">-</span>}</td>
                <td className="t-xs t-num">{fmtDateTime(s.approval?.approvedAt)}</td>
                <td>
                  <button className="btn btn-line btn-sm" onClick={() => onReport(s)}>
                    <LuFileText size={14} /> 리포트
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ───────────────────────── 현장 관리 ─────────────────────────
function Sites({ f, onPick }: { f: Filter; onPick: (site: string) => void }) {
  const db = useDB();
  const { records, sessions } = scope(db, { ...f, site: 'all' });
  return (
    <section className="panel">
      <div className="panel-h">
        <h3>현장 {db.sites.length}곳</h3>
        <span className="t-xs t-gray">{PERIOD_LABEL[f.period]} 기준 · 행을 누르면 해당 현장 근로자를 봅니다</span>
      </div>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>현장</th>
              <th>주소</th>
              <th>반장</th>
              <th>근로자</th>
              <th>교육</th>
              <th style={{ width: 160 }}>이수율</th>
              <th>퀴즈 정답률</th>
              <th>미이해</th>
              <th>오늘 교육</th>
            </tr>
          </thead>
          <tbody>
            {db.sites.map((s) => {
              const rs = records.filter((r) => r.siteId === s.id);
              const ss = sessions.filter((x) => x.siteId === s.id);
              const dn = rs.filter((r) => r.status === 'DONE').length;
              const today = ss.filter((x) => x.date === ymd());
              return (
                <tr key={s.id} className="click" onClick={() => onPick(s.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onPick(s.id)}>
                  <td>
                    <div className="t-bold">{s.name}</div>
                    {s.isDemoPrimary && <Badge tone="demo">시연 현장</Badge>}
                  </td>
                  <td className="t-sm t-gray">{s.address}</td>
                  <td className="nw">{s.foremanName}</td>
                  <td className="t-num">{db.workers.filter((w) => w.siteId === s.id).length}명</td>
                  <td className="t-num">{ss.length}건</td>
                  <td>
                    <span className="row gap-8">
                      <Meter value={pct(dn, rs.length)} />
                      <span className="t-xs t-num">{pct(dn, rs.length)}%</span>
                    </span>
                  </td>
                  <td className="t-num">{quizAcc(rs).pct}%</td>
                  <td>{rs.filter((r) => r.status === 'RETRAIN').length ? <Badge tone="danger">{rs.filter((r) => r.status === 'RETRAIN').length}명</Badge> : '-'}</td>
                  <td>{today.length ? <Badge tone="safe">진행 {today.length}건</Badge> : <Badge tone="warn">미실시</Badge>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ───────────────────────── 근로자 관리 ─────────────────────────
type SortKey = 'name' | 'rate' | 'acc' | 'last';
type WStatus = 'all' | 'PENDING' | RecordStatus;
const W_STATUS: [WStatus, string][] = [
  ['all', '전체 상태'],
  ['PENDING', '미완료(전체)'],
  ...(Object.keys(STATUS_LABEL) as RecordStatus[]).map((k) => [k, STATUS_LABEL[k]] as [WStatus, string]),
];
const wMatch = (st: WStatus, x: RecordStatus) => st === 'all' || (st === 'PENDING' ? x !== 'DONE' && x !== 'RETRAIN' : x === st);
function Workers({ f, param }: { f: Filter; param?: string }) {
  const db = useDB();
  const { sessions } = scope(db, f);
  const targets = useMemo(() => targetRows(db, sessions), [db, f.site, f.period]); // eslint-disable-line
  const [q, setQ] = useState('');
  const [lang, setLang] = useState('all');
  const [st, setSt] = useState<WStatus>(W_STATUS.some(([k]) => k === param) ? (param as WStatus) : 'all');
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: 'last', dir: -1 });
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(
    () =>
      db.workers
        .filter((w) => f.site === 'all' || w.siteId === f.site)
        .map((w) => {
          const ts = targets.filter((t) => t.workerId === w.id).sort((a, b) => b.s.createdAt - a.s.createdAt);
          const latest = ts[0];
          const rs = ts.map((t) => t.r).filter(Boolean) as EducationRecord[];
          const dn = ts.filter((t) => t.status === 'DONE').length;
          const lastAt = latest ? latest.r?.updatedAt ?? latest.s.distributedAt ?? latest.s.createdAt : 0;
          return { w, ts, latest, dn, rate: pct(dn, ts.length), acc: quizAcc(rs), lastAt, hit: ts.filter((t) => wMatch(st, t.status)).length };
        })
        // 상태 필터: 선택한 기간에 해당 상태인 교육이 하나라도 있는 근로자
        .filter((r) => matchQ(q, r.w.name, r.w.trade) && (lang === 'all' || r.w.lang === lang) && (st === 'all' || r.hit > 0))
        .sort((a, b) => {
          const d = sort.dir;
          if (sort.k === 'name') return a.w.name.localeCompare(b.w.name, 'ko') * d;
          if (sort.k === 'rate') return (a.rate - b.rate) * d;
          if (sort.k === 'acc') return (a.acc.pct - b.acc.pct) * d;
          return (a.lastAt - b.lastAt) * d;
        }),
    [db, targets, q, lang, st, sort, f.site],
  );
  const th = (k: SortKey, label: string) => (
    <th aria-sort={sort.k === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : k === 'name' ? 1 : -1 }))}>
        {label} {sort.k === k ? sort.dir === 1 ? <LuArrowUp size={12} /> : <LuArrowDown size={12} /> : <LuArrowUpDown size={12} />}
      </button>
    </th>
  );
  const sel = rows.find((r) => r.w.id === open) ?? null;
  return (
    <section className="panel">
      <div className="panel-h">
        <h3>
          근로자 <span className="t-gray">{rows.length}명</span>
        </h3>
        <span className="t-xs t-gray">{PERIOD_LABEL[f.period]} 교육 대상 기준 · 행을 누르면 근로자 상세를 봅니다</span>
      </div>
      <div className="toolbar" style={{ marginBottom: 12 }}>
        <SearchInput value={q} onChange={setQ} placeholder="이름·직종 검색" label="근로자 검색" width={240} />
        <select className="select" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="언어">
          <option value="all">전체 언어</option>
          {LANGS.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
        <select className="select" value={st} onChange={(e) => setSt(e.target.value as WStatus)} aria-label="교육 상태 (기간 내)">
          {W_STATUS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        {(q || lang !== 'all' || st !== 'all') && (
          <button className="btn btn-ghost btn-sm" onClick={() => (setQ(''), setLang('all'), setSt('all'))}>
            필터 초기화
          </button>
        )}
      </div>
      {rows.length ? (
        <div className="tbl-wrap">
          <table className="tbl" data-testid="worker-table">
            <thead>
              <tr>
                {th('name', '이름')}
                <th>국적 · 언어</th>
                <th>현장 · 직종</th>
                <th>연락처</th>
                {th('rate', `이수율 (${PERIOD_LABEL[f.period]})`)}
                {th('acc', '정답률')}
                <th>{st === 'all' ? '최근 교육 상태' : `최근 상태 · ${W_STATUS.find(([k]) => k === st)?.[1]}`}</th>
                {th('last', '최근 활동')}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ w, ts, latest, dn, rate, acc, lastAt, hit }) => (
                <tr key={w.id} className={`click ${latest?.r && latest.r.origin !== 'seed' ? 'live' : ''}`} tabIndex={0} data-worker={w.id} onClick={() => setOpen(w.id)} onKeyDown={(e) => e.key === 'Enter' && setOpen(w.id)}>
                  <td className="t-bold nw">{w.name}</td>
                  <td>
                    <span className="row gap-8">
                      <Flag lang={w.lang} small /> {w.nationality} · {langInfo(w.lang).name}
                    </span>
                  </td>
                  <td>
                    <div>{db.sites.find((s) => s.id === w.siteId)?.name}</div>
                    <div className="t-xs t-gray">{w.trade}</div>
                  </td>
                  <td className="t-sm t-gray t-num nw">{w.phone}</td>
                  <td>
                    <span className="row gap-8">
                      <Meter value={rate} />
                      <span className="t-xs t-num">
                        {dn}/{ts.length}
                      </span>
                    </span>
                  </td>
                  <td className="t-num">{acc.n ? `${acc.pct}%` : '-'}</td>
                  <td>
                    {latest ? <StatusBadge status={latest.status} /> : <span className="t-gray">교육 없음</span>}
                    {st !== 'all' && <div className="t-xs t-gray">해당 {hit}건</div>}
                  </td>
                  <td className="t-xs t-num">{lastAt ? fmtDateTime(lastAt) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty icon={<LuSearch size={24} />} title="조건에 맞는 근로자가 없습니다" desc="검색어나 필터를 바꿔 보세요." />
      )}
      {sel && <AdminWorkerModal w={sel.w} ts={sel.ts} onClose={() => setOpen(null)} />}
    </section>
  );
}

function AdminWorkerModal({ w, ts, onClose }: { w: DB['workers'][number]; ts: ReturnType<typeof targetRows>; onClose: () => void }) {
  const db = useDB();
  const [detail, setDetail] = useState<TBMSession | null>(null);
  const ask = async (r: EducationRecord) => {
    const ok = await confirmDialog({ title: `${r.workerName} 님 재교육을 요청할까요?`, body: '해당 현장 반장 앱의 오늘의 할 일과 TBM 기록에 표시됩니다. (데모: 문자·푸시 알림은 실제로 발송되지 않습니다)', ok: '재교육 요청' });
    if (!ok) return;
    requestRetrain(r.id);
    toast(`${r.workerName} 님 재교육을 요청했습니다.`, 'success');
  };
  if (detail) return <WorkerDetail s={detail} workerId={w.id} onClose={() => setDetail(null)} />;
  const dn = ts.filter((t) => t.status === 'DONE').length;
  return (
    <Modal open onClose={onClose} wide label={`${w.name} 근로자 상세`}>
      <div className="row between gap-8">
        <div className="col gap-4">
          <h2 className="t-h2 row gap-8">
            <Flag lang={w.lang} small /> {w.name}
          </h2>
          <span className="t-sm t-gray">
            {w.nationality} · {langInfo(w.lang).name} · {db.sites.find((s) => s.id === w.siteId)?.name} · {w.trade} · {w.phone} (데모 · 마스킹)
          </span>
        </div>
        <span className="t-sm t-num">
          이수 {dn}/{ts.length}
        </span>
      </div>
      {ts.length ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>교육</th>
                <th>상태</th>
                <th>퀴즈</th>
                <th>서명 · 완료</th>
                <th>처리</th>
              </tr>
            </thead>
            <tbody>
              {ts.map(({ s, r, status }) => {
                const a = r?.attempts[r.attempts.length - 1];
                return (
                  <tr key={s.id}>
                    <td>
                      <div>{s.title}</div>
                      <div className="t-xs t-gray mono">
                        {s.id} · {s.date}
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={status} />
                    </td>
                    <td className="t-num t-sm">{a ? `${a.score}/${a.correct.length} · ${r!.attempts.length}회` : '-'}</td>
                    <td className="t-xs t-num">{r?.completedAt ? fmtDateTime(r.completedAt) : r?.signature ? fmtDateTime(r.signature.signedAt) : '-'}</td>
                    <td>
                      <div className="row gap-4">
                        <button className="btn btn-line btn-sm" onClick={() => setDetail(s)}>
                          진행 상세
                        </button>
                        {status === 'RETRAIN' && r && !r.retrainRequestedAt && (
                          <button className="btn btn-dark btn-sm" onClick={() => ask(r)}>
                            <LuBellRing size={14} /> 재교육 요청
                          </button>
                        )}
                        {status === 'RETRAIN' && r?.retrainRequestedAt && <span className="t-xs t-safe">요청됨 {fmtTime(r.retrainRequestedAt)}</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty icon={<LuUsers size={24} />} title="선택한 기간에 교육 대상이 아닙니다" />
      )}
      <div className="acts">
        <button className="btn btn-dark btn-md" onClick={onClose}>
          닫기
        </button>
      </div>
    </Modal>
  );
}

// ───────────────────────── 미이해 근로자 ─────────────────────────
function Risk({ f }: { f: Filter }) {
  const db = useDB();
  const { records, sessions } = scope(db, f);
  const [q, setQ] = useState('');
  const [req, setReq] = useState<'all' | 'todo' | 'done'>('all');
  const [sort, setSort] = useState<'recent' | 'score' | 'name'>('recent');
  const all = records.filter((r) => r.status === 'RETRAIN');
  const sName = (r: EducationRecord) => sessions.find((x) => x.id === r.sessionId)?.title;
  const siteN = (r: EducationRecord) => db.sites.find((x) => x.id === r.siteId)?.name;
  const list = all
    .filter((r) => (req === 'all' || (req === 'todo' ? !r.retrainRequestedAt : !!r.retrainRequestedAt)) && matchQ(q, r.workerName, r.sessionId, sName(r), siteN(r)))
    .sort((a, b) => (sort === 'score' ? (a.score ?? 0) - (b.score ?? 0) || b.updatedAt - a.updatedAt : sort === 'name' ? a.workerName.localeCompare(b.workerName, 'ko') : b.updatedAt - a.updatedAt));
  const reqCnt = { all: all.length, todo: all.filter((r) => !r.retrainRequestedAt).length, done: all.filter((r) => r.retrainRequestedAt).length };
  const ask = async (r: EducationRecord) => {
    const ok = await confirmDialog({ title: `${r.workerName} 님 재교육을 요청할까요?`, body: '해당 현장 반장 앱의 TBM 기록에 재교육 대상으로 표시됩니다. (데모: 문자·푸시 알림은 연동되지 않았습니다)', ok: '재교육 요청' });
    if (!ok) return;
    requestRetrain(r.id);
    toast(`${r.workerName} 님 재교육을 요청했습니다.`, 'success');
  };
  return (
    <>
      <div className="notice notice-info">
        <LuTriangleAlert size={18} />
        <span>퀴즈 통과 기준({db.settings.passMark}/3)에 못 미친 근로자입니다. 틀린 문항을 확인하고 반장에게 재교육을 요청하세요.</span>
      </div>
      <section className="panel">
        <div className="panel-h">
          <h3>
            미이해 근로자 <span className="t-gray">{list.length}명</span>
          </h3>
          <span className="t-xs t-gray">{PERIOD_LABEL[f.period]}</span>
        </div>
        <div className="list-tools" style={{ marginBottom: 12 }} data-testid="risk-tools">
          <div className="row gap-4" role="group" aria-label="재교육 요청 여부">
            {(
              [
                ['all', '전체'],
                ['todo', '요청 전'],
                ['done', '요청함'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} className={`chip ${req === k ? 'on' : ''}`} style={{ minHeight: 36, fontSize: 13 }} aria-pressed={req === k} onClick={() => setReq(k)}>
                {l} {reqCnt[k]}
              </button>
            ))}
          </div>
          <SearchInput value={q} onChange={setQ} placeholder="이름·교육 ID·현장 검색" label="미이해 근로자 검색" />
          <SortSelect
            value={sort}
            onChange={setSort}
            options={[
              ['recent', '최근 응시순'],
              ['score', '점수 낮은 순'],
              ['name', '이름순'],
            ]}
          />
        </div>
        {list.length ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>근로자</th>
                  <th>교육</th>
                  <th>점수</th>
                  <th>틀린 문항</th>
                  <th>응시</th>
                  <th>재교육</th>
                </tr>
              </thead>
              <tbody>
                {list.map((r) => {
                  const s = sessions.find((x) => x.id === r.sessionId);
                  const a = lastAttempt(r);
                  const wrong = s?.quiz?.questions.filter((_, i) => a && !a.correct[i]) ?? [];
                  return (
                    <tr key={r.id} className={r.origin !== 'seed' ? 'live' : ''} data-risk-row={r.id} data-score={r.score ?? 0}>
                      <td>
                        <span className="row gap-8">
                          <Flag lang={r.lang} small />
                          <span>
                            <div className="t-bold">{r.workerName}</div>
                            <div className="t-xs t-gray">{langInfo(r.lang).name}</div>
                          </span>
                        </span>
                      </td>
                      <td>
                        <div>{s?.title}</div>
                        <div className="t-xs t-gray mono">
                          {r.sessionId} · {db.sites.find((x) => x.id === r.siteId)?.name}
                        </div>
                      </td>
                      <td>
                        <Badge tone="danger">{a?.score ?? 0}/3</Badge>
                      </td>
                      <td className="t-sm">
                        {wrong.map((q) => (
                          <div key={q.id}>· {q.prompt.ko}</div>
                        ))}
                      </td>
                      <td className="t-num">{r.attempts.length}회</td>
                      <td>
                        {r.retrainRequestedAt ? (
                          <span className="row gap-4 t-sm t-safe">
                            <LuCheck size={14} /> 요청됨 {fmtTime(r.retrainRequestedAt)}
                          </span>
                        ) : (
                          <button className="btn btn-dark btn-sm" onClick={() => ask(r)}>
                            <LuBellRing size={14} /> 재교육 요청
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          all.length ? (
            <Empty icon={<LuSearch size={24} />} title="조건에 맞는 근로자가 없습니다" desc="검색어나 요청 여부 필터를 바꿔 보세요." />
          ) : (
            <Empty icon={<LuCheck size={24} />} title="미이해 근로자가 없습니다" desc="선택한 기간의 모든 응시자가 통과 기준을 넘었습니다." />
          )
        )}
      </section>
    </>
  );
}

// ───────────────────────── 위험 조치 관리 ─────────────────────────
type FixFilter = 'OPEN' | 'WAIT' | 'RECHECK' | 'CONFIRMED' | 'ALL';
const FIX_FILTERS: [FixFilter, string][] = [
  ['OPEN', '조치 미완료'],
  ['WAIT', '확인 대기'],
  ['RECHECK', '재확인 필요'],
  ['CONFIRMED', '최종 확인'],
  ['ALL', '전체'],
];
const fixMatch = (r: FixRow, k: FixFilter) =>
  k === 'ALL' ||
  (k === 'OPEN' && r.fix.status !== 'DONE') ||
  (k === 'WAIT' && r.fix.status === 'DONE' && !r.fix.reviewedAt) ||
  (k === 'RECHECK' && r.fix.status === 'RECHECK') ||
  (k === 'CONFIRMED' && r.fix.status === 'DONE' && !!r.fix.reviewedAt);

export function Fixes({ f, initial = 'OPEN' }: { f: Filter; initial?: FixFilter }) {
  const db = useDB();
  const admin = db.users.find((u) => u.role === 'ADMIN')!;
  const [k, setK] = useState<FixFilter>(initial);
  const [recheck, setRecheck] = useState<FixRow | null>(null);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const { sessions } = scope(db, f);
  const rows = fixRows(db, sessions);
  const sum = fixSummary(rows);
  const wait = rows.filter((r) => fixMatch(r, 'WAIT')).length;
  const counts: Record<FixFilter, number> = { OPEN: sum.open, WAIT: wait, RECHECK: sum.recheck, CONFIRMED: sum.confirmed, ALL: sum.total };
  const sevR = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'sev' | 'recent' | 'old'>('sev');
  const list = rows
    .filter((r) => fixMatch(r, k) && matchQ(q, r.siteName, r.s.id, `${r.s.id}#${r.no}`, r.s.title, hazardLabel(r.h), r.fix.assignee, r.fix.note))
    .sort((a, b) =>
      sort === 'recent'
        ? (b.fix.updatedAt || b.s.createdAt) - (a.fix.updatedAt || a.s.createdAt)
        : sort === 'old'
          ? a.s.createdAt - b.s.createdAt || sevR[a.h.severity] - sevR[b.h.severity]
          : sevR[a.h.severity] - sevR[b.h.severity] || b.s.createdAt - a.s.createdAt,
    );
  const act = (r: FixRow, a: Parameters<typeof updateHazardFix>[2], msg: string) => {
    try {
      updateHazardFix(r.s.id, r.h.id, a);
      toast(msg, 'success');
      return true;
    } catch (e) {
      toast((e as Error).message, 'error', 4000);
      return false;
    }
  };
  const request = async (r: FixRow) => {
    const ok = await confirmDialog({
      title: `${r.siteName} 반장에게 조치를 요청할까요?`,
      body: `${hazardLabel(r.h)} (위험도 ${sevLabel(r.h)}) 항목에 '원청 조치 요청'이 표시됩니다. (데모: 문자·푸시 알림은 실제로 발송되지 않습니다)`,
      ok: '조치 요청',
    });
    if (ok) act(r, { kind: 'request', by: admin.name, text: '원청 조치 요청' }, '조치를 요청했습니다.');
  };
  const confirm = async (r: FixRow) => {
    const ok = await confirmDialog({ title: '조치 완료를 최종 확인할까요?', body: `${hazardLabel(r.h)} · 담당 ${r.fix.assignee} · ${r.fix.note}`, ok: '최종 확인' });
    if (ok) act(r, { kind: 'confirm', by: admin.name }, '최종 확인했습니다.');
  };
  const sendRecheck = () => {
    if (!recheck) return;
    if (!reason.trim()) return setErr('재확인 사유를 입력해 주세요.');
    if (act(recheck, { kind: 'recheck', by: admin.name, reason }, '재확인을 요청했습니다.')) {
      setRecheck(null);
      setReason('');
      setErr('');
    }
  };
  const pctDone = rows.length ? Math.round((sum.done / rows.length) * 100) : null;
  return (
    <>
      <div className="adm-kpis fix-kpis" role="group" aria-label="위험 조치 요약">
        {FIX_FILTERS.slice(0, 4).map(([key, label]) => (
          <button key={key} className={`kpi kpi-btn ${k === key ? 'on' : ''}`} aria-pressed={k === key} onClick={() => setK(key)}>
            <div className="k">{label}</div>
            <div className="v" style={{ color: key === 'CONFIRMED' ? 'var(--safe)' : counts[key] ? 'var(--danger)' : undefined }}>
              {counts[key]}
              <small>건</small>
            </div>
          </button>
        ))}
      </div>
      <section className="panel">
        <div className="panel-h">
          <h3>
            위험 조치 <span className="t-gray">{list.length}건</span>
          </h3>
          <span className="t-xs t-gray">
            {PERIOD_LABEL[f.period]} · 조치 완료율 {pctDone === null ? '-' : `${pctDone}% (${sum.done}/${rows.length})`}
          </span>
        </div>
        <div className="row wrap gap-4" role="group" aria-label="조치 상태 필터" style={{ padding: '0 0 12px' }}>
          {FIX_FILTERS.map(([key, label]) => (
            <button key={key} className={`chip ${k === key ? 'on' : ''}`} style={{ minHeight: 32, fontSize: 13 }} aria-pressed={k === key} onClick={() => setK(key)}>
              {label} {counts[key]}
            </button>
          ))}
        </div>
        <div className="list-tools" style={{ marginBottom: 12 }} data-testid="fix-tools">
          <SearchInput value={q} onChange={setQ} placeholder="현장·교육 ID·위험 요소·담당자 검색" label="위험 조치 검색" />
          <SortSelect
            value={sort}
            onChange={setSort}
            options={[
              ['sev', '위험도 높은 순'],
              ['recent', '최근 변경순'],
              ['old', '오래된 교육순'],
            ]}
          />
        </div>
        {list.length ? (
          <div className="tbl-wrap">
            <table className="tbl" data-testid="fix-table">
              <thead>
                <tr>
                  <th>현장 · 교육</th>
                  <th>위험 요소</th>
                  <th>위험도</th>
                  <th>상태</th>
                  <th>담당 · 조치 내용</th>
                  <th>완료 시각</th>
                  <th>사진</th>
                  <th>처리</th>
                </tr>
              </thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.s.id + r.h.id} className={r.s.seeded ? '' : 'live'} data-fix-row={`${r.s.id}#${r.no}`}>
                    <td>
                      <div>{r.siteName}</div>
                      <div className="t-xs t-gray mono">
                        {r.s.id} · #{r.no}
                      </div>
                    </td>
                    <td>{hazardLabel(r.h)}</td>
                    <td>
                      <Badge tone={r.h.severity === 'HIGH' ? 'danger' : r.h.severity === 'MEDIUM' ? 'warn' : 'gray'}>{sevLabel(r.h)}</Badge>
                    </td>
                    <td>
                      <div className="col gap-4">
                        <Badge tone={FIX_TONE[r.fix.status]}>{FIX_LABEL[r.fix.status]}</Badge>
                        {r.fix.status === 'DONE' && <span className="t-xs" style={{ color: r.fix.reviewedAt ? 'var(--safe)' : 'var(--ink2)' }}>{r.fix.reviewedAt ? `최종 확인 · ${r.fix.reviewer}` : '확인 대기'}</span>}
                        {r.fix.status !== 'DONE' && r.fix.requestedAt && <span className="t-xs t-gray">요청 {fmtDateTime(r.fix.requestedAt)}</span>}
                      </div>
                    </td>
                    <td className="t-sm" style={{ maxWidth: 260 }}>
                      {r.fix.assignee ? <div className="t-bold">{r.fix.assignee}</div> : <span className="t-gray">미지정</span>}
                      {r.fix.note && <div>{r.fix.note}</div>}
                      {r.fix.status === 'RECHECK' && r.fix.recheckReason && <div className="t-danger">재확인 사유: {r.fix.recheckReason}</div>}
                    </td>
                    <td className="t-num t-sm">{r.fix.doneAt ? fmtDateTime(r.fix.doneAt) : '-'}</td>
                    <td style={{ width: 84 }}>{r.fix.photo ? <FixPhoto src={r.fix.photo} h={52} /> : <span className="t-xs t-gray">없음</span>}</td>
                    <td>
                      <div className="col gap-4">
                        {r.fix.status === 'DONE' && !r.fix.reviewedAt && (
                          <button className="btn btn-dark btn-sm" onClick={() => confirm(r)}>
                            <LuCheck size={14} /> 완료 확인
                          </button>
                        )}
                        {r.fix.status === 'DONE' && (
                          <button className="btn btn-line btn-sm" onClick={() => (setRecheck(r), setReason(''), setErr(''))}>
                            재확인 요청
                          </button>
                        )}
                        {r.fix.status !== 'DONE' &&
                          (r.fix.requestedAt ? (
                            <button className="btn btn-line btn-sm" onClick={() => request(r)}>
                              <LuBellRing size={14} /> 다시 요청
                            </button>
                          ) : (
                            <button className="btn btn-dark btn-sm" onClick={() => request(r)}>
                              <LuBellRing size={14} /> 조치 요청
                            </button>
                          ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon={<LuCheck size={24} />} title="해당 상태의 위험 조치가 없습니다" desc="현장·기간 조건을 바꿔 보세요." />
        )}
      </section>
      <Modal open={!!recheck} onClose={() => setRecheck(null)} label="재확인 요청">
        <h2 className="t-h2">재확인 요청</h2>
        {recheck && (
          <p className="t-sm t-gray">
            {recheck.siteName} · {hazardLabel(recheck.h)} · 담당 {recheck.fix.assignee}
          </p>
        )}
        <div className="field">
          <label htmlFor="rc-reason">재확인 사유 *필수</label>
          <textarea id="rc-reason" className="input" rows={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 완료 사진에 조치 부위가 보이지 않음" />
        </div>
        {err && (
          <div className="notice notice-danger" role="alert">
            {err}
          </div>
        )}
        <div className="acts">
          <button className="btn btn-line btn-md" onClick={() => setRecheck(null)}>
            취소
          </button>
          <button className="btn btn-dark btn-md" onClick={sendRecheck}>
            재확인 요청
          </button>
        </div>
      </Modal>
    </>
  );
}

// ───────────────────────── 리포트 ─────────────────────────
const STEP_KO: Record<string, string> = { capture: '촬영', analysis: '위험 분석', script: '스크립트', lang: '언어', video: '영상', approve: '최종 승인', share: '발송' };
function Reports({ f, param }: { f: Filter; param?: string }) {
  const db = useDB();
  const { sessions } = scope(db, f);
  const [report, setReport] = useState<TBMSession | null>(null);
  const [q, setQ] = useState('');
  const [fmt, setFmt] = useState<'xlsx' | 'csv'>('xlsx');
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const draftRef = useRef<HTMLElement>(null);
  const drafts = db.sessions.filter((s) => s.status === 'DRAFT' && (f.site === 'all' || s.siteId === f.site)).sort((a, b) => b.updatedAt - a.updatedAt);
  useEffect(() => {
    if (param === 'DRAFT') draftRef.current?.scrollIntoView({ block: 'start' });
  }, [param]);
  const [sort, setSort] = useState<'recent' | 'rate' | 'site'>('recent');
  const rateOf = (s: TBMSession) => {
    const dn = db.records.filter((r) => r.sessionId === s.id && r.status === 'DONE').length;
    return s.targets.length ? dn / s.targets.length : 0;
  };
  const siteNameOf = (s: TBMSession) => db.sites.find((x) => x.id === s.siteId)?.name ?? '';
  const list = [...sessions]
    .filter((s) => matchQ(q, s.id, s.title, s.foremanName, siteNameOf(s)))
    .sort((a, b) => (sort === 'rate' ? rateOf(a) - rateOf(b) || (b.distributedAt ?? 0) - (a.distributedAt ?? 0) : sort === 'site' ? siteNameOf(a).localeCompare(siteNameOf(b), 'ko') || (b.distributedAt ?? 0) - (a.distributedAt ?? 0) : (b.distributedAt ?? 0) - (a.distributedAt ?? 0)));
  // 파일명은 영문으로 (일부 환경에서 한글 파일명이 'download'로 바뀌는 문제 방지 · PDF 파일명과 같은 규칙)
  const SLUG: Record<ExportKind, string> = { records: 'Training-Records', retrain: 'Retrain-Workers', fixes: 'Risk-Actions', sites: 'Site-Summary' };
  const exportIt = async (kind: ExportKind) => {
    const t = exportTable(db, sessions, kind);
    const name = `SITETALK_${SLUG[kind]}_${f.site === 'all' ? 'all-sites' : f.site}_${f.period}_${ymd()}.${fmt}`;
    setBusy(kind);
    const r = await saveFile(name, fmt === 'csv' ? csvBlob(t) : xlsxBlob(t));
    setBusy(null);
    if (r.ok) toast(`${t.rows.length}행을 ${fmt.toUpperCase()}로 저장했습니다.`, 'success');
    else toast(r.reason, 'error', 5000);
  };
  return (
    <>
      <section className="panel" aria-labelledby="exp-h" style={{ marginBottom: 16 }}>
        <div className="panel-h">
          <h3 id="exp-h">데이터 내보내기</h3>
          <div className="seg" role="group" aria-label="파일 형식" style={{ minWidth: 200 }}>
            {(['xlsx', 'csv'] as const).map((k) => (
              <button key={k} aria-pressed={fmt === k} onClick={() => setFmt(k)} style={{ minHeight: 32 }}>
                {k === 'xlsx' ? 'Excel (XLSX)' : 'CSV'}
              </button>
            ))}
          </div>
        </div>
        <p className="t-sm t-gray" style={{ marginBottom: 12 }}>
          현재 조회 조건({f.site === 'all' ? '전체 현장' : db.sites.find((x) => x.id === f.site)?.name} · {PERIOD_LABEL[f.period]})의 저장된 기록을 그대로 내보냅니다. CSV는 엑셀에서 한글이 깨지지 않도록 UTF-8 BOM으로 저장합니다.
        </p>
        <div className="exp-grid">
          {EXPORTS.map((e) => (
            <button key={e.kind} className="exp-btn" data-export={e.kind} onClick={() => exportIt(e.kind)} disabled={!!busy} aria-busy={busy === e.kind || undefined}>
              <span className="t-bold row gap-8">
                <LuDownload size={16} /> {e.label}
              </span>
              <span className="t-xs t-gray">{e.desc}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="panel" ref={draftRef} aria-labelledby="draft-h" style={{ marginBottom: 16, borderColor: param === 'DRAFT' ? 'var(--orange)' : undefined }} data-testid="drafts">
        <div className="panel-h">
          <h3 id="draft-h">
            승인 대기 교육 <span className="t-gray">{drafts.length}건</span>
          </h3>
          <span className="t-xs t-gray">반장이 최종 승인해야 근로자에게 발송됩니다</span>
        </div>
        {drafts.length ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>교육 ID</th>
                  <th>현장 · 반장</th>
                  <th>작업</th>
                  <th>진행 단계</th>
                  <th>위험 요소</th>
                  <th>마지막 저장</th>
                </tr>
              </thead>
              <tbody>
                {drafts.map((d) => (
                  <tr key={d.id}>
                    <td className="mono t-sm">{d.id}</td>
                    <td>
                      <div>{db.sites.find((x) => x.id === d.siteId)?.name}</div>
                      <div className="t-xs t-gray">{d.foremanName}</div>
                    </td>
                    <td>{d.workChosen ? d.title || '제목 없음' : '작업 유형 미선택'}</td>
                    <td>
                      <Badge tone="warn">{STEP_KO[d.step] ?? d.step}</Badge>
                    </td>
                    <td className="t-num">{d.hazards.length}건</td>
                    <td className="t-xs t-num">{fmtDateTime(d.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon={<LuCheck size={24} />} title="승인 대기 중인 교육이 없습니다" />
        )}
      </section>
      <section className="panel">
        <div className="panel-h">
          <h3>
            교육 결과 보고서 <span className="t-gray">{list.length}건</span>
          </h3>
        </div>
        <div className="list-tools" style={{ marginBottom: 12 }} data-testid="report-tools">
          <SearchInput value={q} onChange={setQ} placeholder="교육 ID·작업·반장·현장 검색" label="리포트 검색" />
          <SortSelect
            value={sort}
            onChange={setSort}
            options={[
              ['recent', '최근 발송순'],
              ['rate', '이수율 낮은 순'],
              ['site', '현장명순'],
            ]}
          />
        </div>
        <p className="t-sm t-gray" style={{ marginBottom: 12 }}>
          보고서에는 현장·일시·작업·위험 요소·안전조치·대상자·시청/퀴즈/서명 결과·승인 정보가 들어가며, A4 PDF로 내려받을 수 있습니다.
        </p>
        {list.length ? <SessionTable sessions={list} records={db.records} onReport={setReport} /> : <Empty icon={<LuFileText size={24} />} title="보고서가 없습니다" desc="기간이나 검색어를 바꿔 보세요." />}
        <ReportModal session={report} variant="REPORT" open={!!report} onClose={() => setReport(null)} />
      </section>
    </>
  );
}
