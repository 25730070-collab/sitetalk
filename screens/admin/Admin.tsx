// 원청 안전관리자 PC 대시보드
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LuLayoutDashboard, LuBuilding2, LuUsers, LuTriangleAlert, LuFileText, LuSearch, LuArrowUpDown, LuArrowUp, LuArrowDown, LuBellRing, LuCheck, LuChevronRight, LuMonitor } from 'react-icons/lu';
import { useDB, requestRetrain } from '../../store';
import { Badge, DemoBar, Empty, Flag, SyncDot, confirmDialog, toast, useRouter, type RouteName } from '../../ui/kit';
import { ChartPanel, HBars, LineChart } from '../../ui/Charts';
import { Meter, ReportModal, StatusBadge } from '../common';
import { HAZARD_TYPES, LANGS, QUIZ_BANK, langInfo } from '../../data/library';
import { fmtDateTime, fmtTime, pct, ymd } from '../../lib/util';
import { STATUS_LABEL } from '../../services/generator';
import type { DB, EducationRecord, RecordStatus, TBMSession } from '../../types';

type Period = 'today' | '7d' | '30d';
interface Filter {
  site: string;
  period: Period;
}
const FKEY = 'sitetalk:admin-filter';
const PERIOD_LABEL: Record<Period, string> = { today: '오늘', '7d': '최근 7일', '30d': '최근 30일' };
const daysAgo = (n: number) => ymd(Date.now() - n * 86400000);
const fromDate = (p: Period) => (p === 'today' ? ymd() : p === '7d' ? daysAgo(6) : daysAgo(29));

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
  { r: 'admin-reports', label: '리포트', icon: <LuFileText size={18} /> },
];
const TITLES: Record<string, string> = { admin: '안전교육 현황 대시보드', 'admin-sites': '현장 관리', 'admin-workers': '근로자 관리', 'admin-risk': '미이해 근로자 관리', 'admin-reports': '교육 리포트' };

export function AdminApp({ page }: { page: RouteName }) {
  const db = useDB();
  const { nav, scoped } = useRouter();
  const [f, setF] = useFilter();
  const admin = db.users.find((u) => u.role === 'ADMIN')!;
  const retrainCnt = scope(db, f).records.filter((r) => r.status === 'RETRAIN' && !r.retrainRequestedAt).length;
  const last = Math.max(0, ...db.records.map((r) => (r.origin === 'seed' ? 0 : r.updatedAt)));
  const [flash, setFlash] = useState(false);
  const prev = useRef(last);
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
          <span className="logo-dot" /> SITETALK
        </div>
        {NAV.map((n) => (
          <button key={n.r} className="nav" aria-current={page === n.r ? 'page' : undefined} onClick={() => nav(n.r)}>
            {n.icon}
            {n.label}
            {n.r === 'admin-risk' && retrainCnt > 0 && <span className="cnt">{retrainCnt}</span>}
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
          {page === 'admin' && <Overview f={f} />}
          {page === 'admin-sites' && <Sites f={f} onPick={(site) => (setF({ site }), nav('admin-workers'))} />}
          {page === 'admin-workers' && <Workers f={f} />}
          {page === 'admin-risk' && <Risk f={f} />}
          {page === 'admin-reports' && <Reports f={f} />}
        </main>
      </div>
    </div>
  );
}

// ───────────────────────── 대시보드 ─────────────────────────
function Overview({ f }: { f: Filter }) {
  const db = useDB();
  const { nav } = useRouter();
  const { sessions, records } = scope(db, f);
  const [report, setReport] = useState<TBMSession | null>(null);
  const done = records.filter((r) => r.status === 'DONE').length;
  const retrain = records.filter((r) => r.status === 'RETRAIN');
  const pending = records.filter((r) => !['DONE', 'RETRAIN'].includes(r.status));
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

  const kpis = [
    { k: '교육 건수', v: sessions.length, u: '건', d: `오늘 ${todayN}건` },
    { k: '교육 대상', v: records.length, u: '명', d: `${PERIOD_LABEL[f.period]} 누적` },
    { k: '이수 완료율', v: pct(done, records.length), u: '%', d: `완료 ${done}명` },
    { k: '퀴즈 정답률', v: acc.pct, u: '%', d: `응시 ${acc.n}명` },
    { k: '미이해 근로자', v: retrain.length, u: '명', d: `재교육 요청 ${retrain.filter((r) => r.retrainRequestedAt).length}명`, danger: retrain.length > 0 },
    { k: '미완료', v: pending.length, u: '명', d: `서명 대기 ${pending.filter((r) => r.status === 'SIGN_PENDING').length}명` },
  ];
  const recent = [...sessions].sort((a, b) => (b.distributedAt ?? b.createdAt) - (a.distributedAt ?? a.createdAt)).slice(0, 8);

  return (
    <>
      <div className="adm-kpis">
        {kpis.map((k) => (
          <div key={k.k} className="kpi">
            <div className="k">{k.k}</div>
            <div className="v" style={{ color: k.danger ? 'var(--danger)' : undefined }}>
              {k.v}
              <small>{k.u}</small>
            </div>
            <div className="d">{k.d}</div>
          </div>
        ))}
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
              <tr key={s.id} className={isNew ? 'live' : ''}>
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
function Workers({ f }: { f: Filter }) {
  const db = useDB();
  const { records } = scope(db, f);
  const [q, setQ] = useState('');
  const [lang, setLang] = useState('all');
  const [st, setSt] = useState<'all' | RecordStatus>('all');
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: 'last', dir: -1 });
  const rows = useMemo(
    () =>
      db.workers
        .filter((w) => f.site === 'all' || w.siteId === f.site)
        .map((w) => {
          const rs = records.filter((r) => r.workerId === w.id);
          const latest = [...rs].sort((a, b) => b.updatedAt - a.updatedAt)[0];
          const dn = rs.filter((r) => r.status === 'DONE').length;
          return { w, rs, latest, dn, rate: pct(dn, rs.length), acc: quizAcc(rs) };
        })
        .filter((r) => (!q || r.w.name.includes(q.trim()) || r.w.trade.includes(q.trim())) && (lang === 'all' || r.w.lang === lang) && (st === 'all' || r.latest?.status === st))
        .sort((a, b) => {
          const d = sort.dir;
          if (sort.k === 'name') return a.w.name.localeCompare(b.w.name, 'ko') * d;
          if (sort.k === 'rate') return (a.rate - b.rate) * d;
          if (sort.k === 'acc') return (a.acc.pct - b.acc.pct) * d;
          return ((a.latest?.updatedAt ?? 0) - (b.latest?.updatedAt ?? 0)) * d;
        }),
    [db, records, q, lang, st, sort, f.site],
  );
  const th = (k: SortKey, label: string) => (
    <th aria-sort={sort.k === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : k === 'name' ? 1 : -1 }))}>
        {label} {sort.k === k ? sort.dir === 1 ? <LuArrowUp size={12} /> : <LuArrowDown size={12} /> : <LuArrowUpDown size={12} />}
      </button>
    </th>
  );
  return (
    <section className="panel">
      <div className="panel-h">
        <h3>
          근로자 <span className="t-gray">{rows.length}명</span>
        </h3>
      </div>
      <div className="toolbar" style={{ marginBottom: 12 }}>
        <label className="row gap-4" style={{ position: 'relative' }}>
          <LuSearch size={16} style={{ position: 'absolute', left: 12, color: 'var(--gray)' }} aria-hidden />
          <input className="input" style={{ paddingLeft: 34, width: 220 }} placeholder="이름·직종 검색" value={q} onChange={(e) => setQ(e.target.value)} aria-label="근로자 검색" />
        </label>
        <select className="select" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="언어">
          <option value="all">전체 언어</option>
          {LANGS.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
        <select className="select" value={st} onChange={(e) => setSt(e.target.value as any)} aria-label="최근 상태">
          <option value="all">전체 상태</option>
          {(Object.keys(STATUS_LABEL) as RecordStatus[]).map((k) => (
            <option key={k} value={k}>
              {STATUS_LABEL[k]}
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
          <table className="tbl">
            <thead>
              <tr>
                {th('name', '이름')}
                <th>국적 · 언어</th>
                <th>현장 · 직종</th>
                <th>연락처</th>
                {th('rate', `이수율 (${PERIOD_LABEL[f.period]})`)}
                {th('acc', '정답률')}
                <th>최근 교육 상태</th>
                {th('last', '최근 활동')}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ w, rs, latest, dn, rate, acc }) => (
                <tr key={w.id} className={latest && latest.origin !== 'seed' ? 'live' : ''}>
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
                        {dn}/{rs.length}
                      </span>
                    </span>
                  </td>
                  <td className="t-num">{acc.n ? `${acc.pct}%` : '-'}</td>
                  <td>{latest ? <StatusBadge status={latest.status} /> : <span className="t-gray">교육 없음</span>}</td>
                  <td className="t-xs t-num">{latest ? fmtDateTime(latest.updatedAt) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty icon={<LuSearch size={24} />} title="조건에 맞는 근로자가 없습니다" desc="검색어나 필터를 바꿔 보세요." />
      )}
    </section>
  );
}

// ───────────────────────── 미이해 근로자 ─────────────────────────
function Risk({ f }: { f: Filter }) {
  const db = useDB();
  const { records, sessions } = scope(db, f);
  const list = records.filter((r) => r.status === 'RETRAIN').sort((a, b) => b.updatedAt - a.updatedAt);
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
                    <tr key={r.id} className={r.origin !== 'seed' ? 'live' : ''}>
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
          <Empty icon={<LuCheck size={24} />} title="미이해 근로자가 없습니다" desc="선택한 기간의 모든 응시자가 통과 기준을 넘었습니다." />
        )}
      </section>
    </>
  );
}

// ───────────────────────── 리포트 ─────────────────────────
function Reports({ f }: { f: Filter }) {
  const db = useDB();
  const { sessions } = scope(db, f);
  const [report, setReport] = useState<TBMSession | null>(null);
  const [q, setQ] = useState('');
  const list = [...sessions]
    .filter((s) => !q || s.id.includes(q.trim().toUpperCase()) || s.title.includes(q.trim()) || s.foremanName.includes(q.trim()))
    .sort((a, b) => (b.distributedAt ?? 0) - (a.distributedAt ?? 0));
  return (
    <section className="panel">
      <div className="panel-h">
        <h3>
          교육 결과 보고서 <span className="t-gray">{list.length}건</span>
        </h3>
        <input className="input" style={{ width: 240, minHeight: 40 }} placeholder="교육 ID·작업·반장 검색" value={q} onChange={(e) => setQ(e.target.value)} aria-label="리포트 검색" />
      </div>
      <p className="t-sm t-gray" style={{ marginBottom: 12 }}>
        보고서에는 현장·일시·작업·위험 요소·안전조치·대상자·시청/퀴즈/서명 결과·승인 정보가 들어가며, A4 PDF로 내려받을 수 있습니다.
      </p>
      {list.length ? <SessionTable sessions={list} records={db.records} onReport={setReport} /> : <Empty icon={<LuFileText size={24} />} title="보고서가 없습니다" desc="기간이나 검색어를 바꿔 보세요." />}
      <ReportModal session={report} variant="REPORT" open={!!report} onClose={() => setReport(null)} />
    </section>
  );
}
