import React, { useMemo, useState } from 'react';
import { LuArrowRight, LuCamera, LuChevronRight, LuClipboardList, LuFileText, LuQrCode, LuSearch, LuSmartphone, LuTrash2, LuUsers, LuShieldCheck, LuRotateCcw, LuSparkles, LuCircleCheck, LuBellRing } from 'react-icons/lu';
import { useDB, discardDraft, setSettings, resetDemo } from '../../store';
import { Badge, Btn, DemoBar, Empty, ForemanNav, MHead, confirmDialog, toast, useRouter, Flag } from '../../ui/kit';
import { Meter, ReportModal, SessionStatusBadge, SignatureThumb, StatusBadge } from '../common';
import { STATUS_LABEL } from '../../services/generator';
import { fmtDate, fmtDateTime, fmtTime, pct, ymd, dayOffset } from '../../lib/util';
import type { RecordStatus, TBMSession } from '../../types';
import { langInfo } from '../../data/library';
import { claudeAvailable } from '../../services/ai';
import { workerParam } from '../../lib/link';
import { HazardFixList } from './Actions';
import { NoticeBell } from '../Notices';
import { SearchInput, SortSelect, matchQ } from '../../ui/ListTools';
import { foremanTodos } from '../../services/todo';
import { WorkerDetail } from './WorkerDetail';

const SITE = 'site-seoul2';

export function ForemanShell({ children, nav, head }: { children: React.ReactNode; nav: 'home' | 'records' | 'settings'; head?: React.ReactNode }) {
  return (
    <div className="m-app">
      <DemoBar />
      {head}
      <div className="m-scroll">{children}</div>
      <ForemanNav active={nav} />
    </div>
  );
}

export function useSiteStats(sessions: TBMSession[], db: ReturnType<typeof useDB>) {
  const ids = new Set(sessions.map((s) => s.id));
  const recs = db.records.filter((r) => ids.has(r.sessionId));
  return {
    targets: sessions.reduce((a, s) => a + s.targets.length, 0),
    done: recs.filter((r) => r.status === 'DONE').length,
    progress: recs.filter((r) => ['WATCHING', 'QUIZ_PENDING', 'SIGN_PENDING'].includes(r.status)).length,
    retrain: recs.filter((r) => r.status === 'RETRAIN').length,
    recs,
  };
}

export function ForemanHome() {
  const db = useDB();
  const { nav } = useRouter();
  const foreman = db.users.find((u) => u.role === 'FOREMAN')!;
  const site = db.sites.find((s) => s.id === SITE)!;
  const today = ymd();
  const mine = db.sessions.filter((s) => s.siteId === SITE && s.status !== 'DRAFT').sort((a, b) => b.createdAt - a.createdAt);
  const todays = mine.filter((s) => s.date === today);
  const stats = useSiteStats(todays, db);
  const draft = db.draftId ? db.sessions.find((s) => s.id === db.draftId) : undefined;
  const workers = db.workers.filter((w) => w.siteId === SITE);
  const langs = Array.from(new Set(workers.map((w) => w.lang)));

  const discard = async () => {
    if (!draft) return;
    const ok = await confirmDialog({ title: '작성 중인 교육을 삭제할까요?', body: '촬영한 사진과 분석 결과가 모두 삭제되며 되돌릴 수 없습니다.', ok: '삭제', danger: true });
    if (ok) {
      discardDraft(draft.id);
      toast('작성 중인 교육을 삭제했습니다.');
    }
  };

  return (
    <ForemanShell nav="home">
      <div className="m-body" style={{ paddingTop: 16 }}>
        <div className="row gap-8" style={{ alignItems: 'flex-start' }}>
          <div className="col gap-4 grow" style={{ minWidth: 0 }}>
            <span className="t-sm t-gray">
              {fmtDate(Date.now())} · {site.name}
            </span>
            <h1 className="t-h1">안녕하세요, {foreman.name} {foreman.title}님.</h1>
          </div>
          <NoticeBell role="foreman" siteId={SITE} onClick={() => nav('f-notices')} />
        </div>

        <div className="t-sm t-gray" style={{ marginBottom: -4 }}>오늘 교육 현황</div>
        <div className="kpis" aria-label="오늘 교육 현황">
          <div className="kpi">
            <div className="k">오늘 교육 대상</div>
            <div className="v">
              {stats.targets}
              <small>명</small>
            </div>
          </div>
          <div className="kpi">
            <div className="k">이수 완료</div>
            <div className="v" style={{ color: stats.done ? 'var(--safe)' : undefined }}>
              {stats.done}
              <small>명</small>
            </div>
          </div>
          <div className="kpi">
            <div className="k">진행 중</div>
            <div className="v">
              {stats.progress}
              <small>명</small>
            </div>
          </div>
          <div className="kpi">
            <div className="k">재교육 필요</div>
            <div className="v" style={{ color: stats.retrain ? 'var(--danger)' : undefined }}>
              {stats.retrain}
              <small>명</small>
            </div>
          </div>
        </div>

        {draft ? (
          <div className="card col gap-12" style={{ borderColor: 'var(--orange)' }}>
            <div className="row between">
              <Badge tone="warn">작성 중인 교육</Badge>
              <span className="t-xs t-gray">{fmtDateTime(draft.updatedAt)} 저장</span>
            </div>
            <div className="t-h3">{draft.workChosen ? draft.title || '제목 없음' : '작업 유형 미선택'}</div>
            <div className="t-sm t-gray">사진 {draft.photos.length}장 · 위험 {draft.hazards.length}건 · {stepLabel(draft.step)} 단계</div>
            <div className="row">
              <button className="btn btn-line btn-icon" onClick={discard} aria-label="작성 중인 교육 삭제">
                <LuTrash2 size={18} />
              </button>
              <button className="btn btn-dark grow btn-md" onClick={() => nav(`f-${draft.step}` as any, draft.id)}>
                이어서 작성하기 <LuArrowRight size={18} />
              </button>
            </div>
          </div>
        ) : (
          <button className="btn btn-primary btn-lg" onClick={() => nav('f-capture')} style={{ minHeight: 64, fontSize: 18 }}>
            <LuCamera size={22} /> 오늘의 안전교육 시작하기
          </button>
        )}

        <TodayTodo />

        <section className="card col gap-12" aria-labelledby="work-h">
          <div className="row between">
            <h2 id="work-h" className="t-h3">
              오늘의 작업 현황
            </h2>
            <Badge tone="line">데모 작업계획</Badge>
          </div>
          <div className="row gap-12">
            <div className="kpi grow" style={{ background: 'var(--ivory)', border: 0 }}>
              <div className="k">작업</div>
              <div className="t-h3">3층 비계 설치</div>
            </div>
            <div className="kpi" style={{ background: 'var(--ivory)', border: 0, minWidth: 110 }}>
              <div className="k">출근 근로자</div>
              <div className="t-h3">{workers.length}명</div>
            </div>
          </div>
          <div className="row wrap gap-4">
            {langs.map((l) => (
              <span key={l} className="badge badge-line">
                <Flag lang={l} small /> {langInfo(l).name} {workers.filter((w) => w.lang === l).length}
              </span>
            ))}
          </div>
          {todays.length === 0 ? (
            <div className="notice notice-warn">
              <LuShieldCheck size={18} />
              <span>아직 오늘 TBM 안전교육이 발송되지 않았습니다.</span>
            </div>
          ) : (
            todays.map((s) => <SessionRow key={s.id} s={s} />)
          )}
        </section>

        <section className="col gap-8" aria-labelledby="recent-h">
          <div className="row between">
            <h2 id="recent-h" className="t-h3">
              최근 교육
            </h2>
            <button className="btn btn-ghost btn-sm" onClick={() => nav('f-records')}>
              전체 보기 <LuChevronRight size={16} />
            </button>
          </div>
          {mine.length === 0 ? (
            <Empty icon={<LuClipboardList size={26} />} title="교육 기록이 없습니다" />
          ) : (
            <div className="card list" style={{ padding: '4px 16px' }}>
              {mine.slice(0, 5).map((s) => (
                <SessionRow key={s.id} s={s} plain />
              ))}
            </div>
          )}
        </section>
      </div>
    </ForemanShell>
  );
}

function TodayTodo() {
  const db = useDB();
  const { nav } = useRouter();
  const items = foremanTodos(db, SITE);
  return (
    <section className="card col gap-8" aria-labelledby="todo-h">
      <div className="row between">
        <h2 id="todo-h" className="t-h3">
          오늘의 할 일
        </h2>
        <span className="t-xs t-gray">저장된 기록 기준</span>
      </div>
      {items.length === 0 ? (
        <div className="notice notice-info">
          <LuCircleCheck size={18} />
          <span>지금 처리할 일이 없습니다.</span>
        </div>
      ) : (
        <ul className="todo-list">
          {items.map((it) => (
            <li key={it.key}>
              <button className="todo-item" data-todo={it.key} onClick={() => nav(it.to.name, it.to.param)}>
                <i className={`dot ${it.tone}`} aria-hidden />
                <span className="col grow" style={{ minWidth: 0 }}>
                  <span className="t-bold">{it.label}</span>
                  <span className="t-xs t-gray">{it.desc}</span>
                </span>
                <span className={`t-num t-bold cnt ${it.tone}`}>
                  {it.count}
                  {it.unit}
                </span>
                <LuChevronRight size={18} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const stepLabel = (s: string) => ({ capture: '촬영', analysis: '분석', script: '스크립트', lang: '언어', video: '영상', approve: '승인', share: '발송' } as any)[s] ?? s;

export function SessionRow({ s, plain }: { s: TBMSession; plain?: boolean }) {
  const db = useDB();
  const { nav } = useRouter();
  const recs = db.records.filter((r) => r.sessionId === s.id);
  const done = recs.filter((r) => r.status === 'DONE').length;
  const rate = pct(done, s.targets.length);
  return (
    <button className={`card-btn ${plain ? '' : 'card'}`} style={plain ? { background: 'transparent', border: 0, padding: '12px 0' } : { padding: 12 }} onClick={() => nav('f-session', s.id)}>
      <div className="row between">
        <span className="t-bold">{s.title}</span>
        <span className="t-sm t-gray">{s.date === ymd() ? `오늘 ${fmtTime(s.distributedAt)}` : s.date.slice(5).replace('-', '.')}</span>
      </div>
      <div className="row mt-8 gap-12">
        <Meter value={rate} />
        <span className="t-sm t-num" style={{ minWidth: 92, textAlign: 'right' }}>
          완료 {done}/{s.targets.length} ({rate}%)
        </span>
      </div>
    </button>
  );
}

// ───────────────────────── TBM 기록 ─────────────────────────
const FILTERS: ('ALL' | RecordStatus)[] = ['ALL', 'NOT_STARTED', 'WATCHING', 'QUIZ_PENDING', 'SIGN_PENDING', 'DONE', 'RETRAIN'];
export function ForemanRecords({ param }: { param?: string }) {
  const db = useDB();
  const [q, setQ] = useState('');
  const [period, setPeriod] = useState<'today' | '7d' | 'all'>('7d');
  const [st, setSt] = useState<'ALL' | RecordStatus>((FILTERS as string[]).includes(param ?? '') ? (param as RecordStatus) : 'ALL');
  const [detail, setDetail] = useState<{ s: TBMSession; wid: string } | null>(null);
  const [pdf, setPdf] = useState<TBMSession | null>(null);
  const [sort, setSort] = useState<'recent' | 'rate' | 'retrain'>('recent');
  const list = useMemo(() => {
    const from = period === 'today' ? ymd() : period === '7d' ? ymd(dayOffset(-6)) : '0000';
    const rate = (x: { s: TBMSession; recs: { status: RecordStatus }[] }) => (x.s.targets.length ? x.recs.filter((r) => r.status === 'DONE').length / x.s.targets.length : 0);
    const rt = (x: { recs: { status: RecordStatus }[] }) => x.recs.filter((r) => r.status === 'RETRAIN').length;
    return db.sessions
      .filter((s) => s.siteId === SITE && s.status !== 'DRAFT' && s.date >= from)
      .map((s) => {
        const recs = db.records.filter((r) => r.sessionId === s.id);
        // 교육명·ID가 맞으면 그 교육의 모든 근로자, 아니면 이름이 맞는 근로자만
        const sMatch = matchQ(q, s.title, s.id);
        const match = sMatch || recs.some((r) => matchQ(q, r.workerName));
        const rows = recs.filter((r) => (st === 'ALL' || r.status === st) && (sMatch || matchQ(q, r.workerName)));
        return { s, recs, rows, match };
      })
      .filter((x) => x.match && (st === 'ALL' || x.rows.length))
      .sort((a, b) => (sort === 'rate' ? rate(a) - rate(b) : sort === 'retrain' ? rt(b) - rt(a) : 0) || b.s.createdAt - a.s.createdAt);
  }, [db, q, period, st, sort]);

  return (
    <ForemanShell nav="records" head={<MHead title="TBM 기록" />}>
      <div className="m-body">
        <div className="list-tools" data-testid="records-tools">
          <SearchInput value={q} onChange={setQ} placeholder="교육명, 근로자 이름, 교육 ID 검색" label="TBM 기록 검색" />
          <SortSelect
            value={sort}
            onChange={setSort}
            options={[
              ['recent', '최신순'],
              ['rate', '이수율 낮은 순'],
              ['retrain', '재교육 많은 순'],
            ]}
          />
        </div>
        <div className="seg" role="group" aria-label="기간">
          {(
            [
              ['today', '오늘'],
              ['7d', '최근 7일'],
              ['all', '전체'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k)}>
              {l}
            </button>
          ))}
        </div>
        <div className="row wrap gap-4" role="group" aria-label="이수 상태 필터">
          {FILTERS.map((f) => (
            <button key={f} className={`chip ${st === f ? 'on' : ''}`} style={{ minHeight: 36, fontSize: 13 }} aria-pressed={st === f} onClick={() => setSt(f)}>
              {f === 'ALL' ? '전체' : STATUS_LABEL[f]}
            </button>
          ))}
        </div>
        {list.length === 0 ? (
          <Empty icon={<LuSearch size={26} />} title="조건에 맞는 기록이 없습니다" desc="기간이나 상태 필터를 바꿔 보세요." />
        ) : (
          list.map(({ s, recs, rows }) => (
            <div key={s.id} className="card col gap-12" data-rec-session={s.id}>
              <div className="row between">
                <div className="col gap-4 grow">
                  <span className="t-xs t-gray mono">{s.id}</span>
                  <span className="t-h3">{s.title}</span>
                  <span className="t-sm t-gray">
                    {fmtDate(s.date)} · 승인 {s.approval ? fmtTime(s.approval.approvedAt) : '-'}
                  </span>
                </div>
                <SessionStatusBadge s={s} />
              </div>
              <div className="row gap-12">
                <Meter value={pct(recs.filter((r) => r.status === 'DONE').length, s.targets.length)} />
                <span className="t-sm t-num">
                  {recs.filter((r) => r.status === 'DONE').length}/{s.targets.length}
                </span>
              </div>
              {st !== 'ALL' && (
                <div className="list">
                  {rows.map((r) => (
                    <button key={r.id} className="rec-row" data-rec={r.id} onClick={() => setDetail({ s, wid: r.workerId })} aria-label={`${r.workerName} 상세 진행 현황`}>
                      <span className="row gap-8">
                        <Flag lang={r.lang} small /> {r.workerName}
                      </span>
                      <span className="row gap-4">
                        {r.retrainRequestedAt && r.status === 'RETRAIN' && <Badge tone="danger">원청 요청</Badge>}
                        <StatusBadge status={r.status} />
                        <LuChevronRight size={16} aria-hidden />
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <div className="row">
                <SessionLink s={s} />
                <button className="btn btn-line btn-sm" onClick={() => setPdf(s)}>
                  <LuFileText size={16} /> TBM 일지 PDF
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      <ReportModal session={pdf} variant="TBM" open={!!pdf} onClose={() => setPdf(null)} />
      {detail && <WorkerDetail s={detail.s} workerId={detail.wid} onClose={() => setDetail(null)} />}
    </ForemanShell>
  );
}
const SessionLink = ({ s }: { s: TBMSession }) => {
  const { nav } = useRouter();
  return (
    <button className="btn btn-dark btn-sm grow" onClick={() => nav('f-session', s.id)}>
      상세 현황
    </button>
  );
};

// ───────────────────────── 세션 상세 ─────────────────────────
type DetailFilter = 'ALL' | 'PROGRESS' | RecordStatus;
const DETAIL_FILTERS: DetailFilter[] = ['ALL', 'NOT_STARTED', 'PROGRESS', 'WATCHING', 'QUIZ_PENDING', 'SIGN_PENDING', 'DONE', 'RETRAIN'];
const inFilter = (f: DetailFilter, st: RecordStatus) => f === 'ALL' || (f === 'PROGRESS' ? st === 'WATCHING' || st === 'QUIZ_PENDING' || st === 'SIGN_PENDING' : st === f);
export function SessionDetail({ id: param }: { id?: string }) {
  const db = useDB();
  const { nav, back } = useRouter();
  // 파라미터 형식: 교육ID 또는 교육ID~상태필터 (오늘의 할 일에서 바로 해당 근로자 목록으로 이동)
  const [id, preset] = (param ?? '').split('~');
  const s = db.sessions.find((x) => x.id === id);
  const [pdf, setPdf] = useState(false);
  const [st, setSt] = useState<DetailFilter>((DETAIL_FILTERS as string[]).includes(preset ?? '') ? (preset as DetailFilter) : 'ALL');
  const [who, setWho] = useState<string | null>(null);
  if (!s)
    return (
      <ForemanShell nav="records" head={<MHead title="교육 상세" onBack={() => back({ name: 'f-records' })} />}>
        <Empty icon={<LuClipboardList size={26} />} title="교육을 찾을 수 없습니다" desc="삭제되었거나 다른 기기에서 만든 교육입니다." action={<button className="btn btn-dark" onClick={() => nav('f-home')}>홈으로</button>} />
      </ForemanShell>
    );
  const recs = db.records.filter((r) => r.sessionId === s.id);
  const rows = s.targets.map((wid) => ({ w: db.workers.find((w) => w.id === wid)!, r: recs.find((r) => r.workerId === wid) })).filter((x) => x.w);
  const done = recs.filter((r) => r.status === 'DONE').length;
  const shown = rows.filter((x) => inFilter(st, x.r?.status ?? 'NOT_STARTED'));
  return (
    <ForemanShell nav="records" head={<MHead title="교육 진행 현황" onBack={() => back({ name: 'f-records' })} />}>
      <div className="m-body">
        <div className="col gap-4">
          <span className="t-xs t-gray mono">{s.id}</span>
          <h2 className="t-h2">{s.title}</h2>
          <span className="t-sm t-gray">
            {fmtDate(s.date)} · {s.approval ? `${s.approval.approverName} ${s.approval.approverTitle} 승인 ${fmtTime(s.approval.approvedAt)}` : '미승인'}
          </span>
        </div>
        {s.status === 'DRAFT' ? (
          <div className="notice notice-warn">아직 승인되지 않은 교육입니다. 승인 전에는 근로자에게 링크가 열리지 않습니다.</div>
        ) : (
          <>
            <div className="kpis">
              <div className="kpi">
                <div className="k">이수 완료</div>
                <div className="v" style={{ color: 'var(--safe)' }}>
                  {done}
                  <small>/ {s.targets.length}명</small>
                </div>
              </div>
              <div className="kpi">
                <div className="k">이수율</div>
                <div className="v">
                  {pct(done, s.targets.length)}
                  <small>%</small>
                </div>
              </div>
            </div>
            <div className="row">
              <button className="btn btn-line btn-md grow" onClick={() => nav('f-share', s.id)}>
                <LuQrCode size={18} /> QR·링크
              </button>
              <button className="btn btn-line btn-md grow" onClick={() => setPdf(true)}>
                <LuFileText size={18} /> TBM 일지 PDF
              </button>
            </div>
            <button className="btn btn-dark btn-md" onClick={() => nav('w', workerParam(s))}>
              <LuSmartphone size={18} /> 근로자 화면 열기 (시연)
            </button>
          </>
        )}
        <HazardFixList s={s} />
        <h3 className="t-h3">근로자 이수 현황</h3>
        <div className="row wrap gap-4" role="group" aria-label="상태 필터">
          {DETAIL_FILTERS.map((f) => (
            <button key={f} className={`chip ${st === f ? 'on' : ''}`} style={{ minHeight: 36, fontSize: 13 }} aria-pressed={st === f} onClick={() => setSt(f)}>
              {f === 'ALL' ? '전체' : f === 'PROGRESS' ? '진행 중(전체)' : STATUS_LABEL[f]} {rows.filter((x) => inFilter(f, x.r?.status ?? 'NOT_STARTED')).length}
            </button>
          ))}
        </div>
        <div className="card list" style={{ padding: '0 16px' }} aria-live="polite">
          {shown.length === 0 && <Empty icon={<LuUsers size={26} />} title="해당 상태의 근로자가 없습니다" />}
          {shown.map(({ w, r }) => (
            <button key={w.id} className="col gap-8 rec-item" data-worker={w.id} onClick={() => setWho(w.id)} aria-label={`${w.name} 상세 진행 현황`}>
              <div className="row between" style={{ width: '100%' }}>
                <span className="row gap-8 t-bold">
                  <Flag lang={r?.lang ?? w.lang} small /> {w.name}
                  <span className="t-xs t-gray" style={{ fontWeight: 400 }}>
                    {w.trade}
                  </span>
                </span>
                <StatusBadge status={r?.status ?? 'NOT_STARTED'} />
              </div>
              {r && (r.attempts.length > 0 || r.signature) && (
                <div className="row between t-sm t-gray">
                  <span>
                    퀴즈 {r.attempts.length ? `${r.attempts[r.attempts.length - 1].score}/3` : '-'} · 시도 {r.attempts.length}회{r.origin === 'remote' ? ' · 다른 기기' : ''}
                  </span>
                  <SignatureThumb rec={r} h={28} />
                </div>
              )}
              {r?.completedAt && <span className="t-xs t-gray">완료 {fmtDateTime(r.completedAt)}</span>}
              {r?.retrainRequestedAt && r.status === 'RETRAIN' && (
                <span className="row gap-4 t-xs t-danger">
                  <LuBellRing size={13} /> 원청 재교육 요청 {fmtDateTime(r.retrainRequestedAt)}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
      <ReportModal session={s} variant="TBM" open={pdf} onClose={() => setPdf(false)} />
      {who && <WorkerDetail s={s} workerId={who} onClose={() => setWho(null)} />}
    </ForemanShell>
  );
}

// ───────────────────────── 설정 ─────────────────────────
export function ForemanSettings() {
  const db = useDB();
  const { nav } = useRouter();
  const foreman = db.users.find((u) => u.role === 'FOREMAN')!;
  const site = db.sites.find((s) => s.id === SITE)!;
  const [claude, setClaude] = useState<boolean | null>(null);
  React.useEffect(() => {
    claudeAvailable().then(setClaude);
  }, []);
  const reset = async () => {
    const ok = await confirmDialog({ title: '데모 데이터를 초기화할까요?', body: '직접 만든 교육, 근로자 진행 기록, 서명이 모두 삭제되고 처음 상태의 데모 데이터로 돌아갑니다.', ok: '초기화', danger: true });
    if (ok) {
      resetDemo();
      toast('데모 데이터를 초기화했습니다.', 'success');
      nav('f-home');
    }
  };
  const integ: [string, string, 'gray' | 'warn' | 'safe' | 'info'][] = [
    ['위험 분석 AI', db.settings.aiMode === 'CLAUDE' && claude ? 'Claude 연결(베타)' : '데모 결과(Mock)', db.settings.aiMode === 'CLAUDE' && claude ? 'info' : 'warn'],
    ['다국어 번역', '샘플 번역 데이터', 'warn'],
    ['교육 영상', '시뮬레이션', 'warn'],
    ['문자·알림톡 발송', '미연결 (QR·링크 사용)', 'gray'],
    ['로그인·본인 인증', '미구현 (데모 계정)', 'gray'],
  ];
  return (
    <ForemanShell nav="settings" head={<MHead title="설정" />}>
      <div className="m-body">
        <div className="card row gap-12">
          <div style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--orange)', display: 'grid', placeItems: 'center', fontWeight: 800 }}>{foreman.name[0]}</div>
          <div className="grow col gap-4">
            <span className="t-h3">
              {foreman.name} {foreman.title}
            </span>
            <span className="t-sm t-gray">{site.name}</span>
          </div>
          <Badge tone="demo">데모 계정</Badge>
        </div>
        <div className="notice notice-info">로그인·본인 인증은 구현되지 않았습니다. 시연용 데모 계정으로 동작합니다.</div>

        <section className="card col gap-12">
          <h2 className="t-h3">퀴즈 통과 기준</h2>
          <div className="seg" role="group" aria-label="퀴즈 통과 기준">
            {[2, 3].map((n) => (
              <button key={n} aria-pressed={db.settings.passMark === n} onClick={() => setSettings({ passMark: n })}>
                3문제 중 {n}개 이상
              </button>
            ))}
          </div>
          <p className="t-xs t-gray">새로 만드는 교육부터 적용됩니다. 기본값은 3문제 중 2개입니다.</p>
        </section>

        <section className="card col gap-12">
          <h2 className="t-h3">위험 분석 방식</h2>
          <div className="seg" role="group" aria-label="위험 분석 방식">
            <button aria-pressed={db.settings.aiMode === 'DEMO'} onClick={() => setSettings({ aiMode: 'DEMO' })}>
              데모 분석
            </button>
            <button aria-pressed={db.settings.aiMode === 'CLAUDE'} disabled={!claude} onClick={() => setSettings({ aiMode: 'CLAUDE' })}>
              <LuSparkles size={14} /> Claude 분석
            </button>
          </div>
          <p className="t-xs t-gray">
            {claude === null
              ? 'Claude 연결 가능 여부를 확인하는 중…'
              : claude
                ? 'Claude 분석은 직접 촬영한 사진에서만 동작하며, 결과는 반드시 반장이 확인해야 합니다. 안전조치는 검증 라이브러리에서만 선택됩니다.'
                : '이 화면에서는 Claude 연결을 사용할 수 없어 데모 분석만 가능합니다.'}
          </p>
        </section>

        <section className="card col gap-12">
          <div className="row between">
            <h2 className="t-h3">영상 음성 안내</h2>
            <button className={`chip ${db.settings.tts ? 'on' : ''}`} style={{ minHeight: 36 }} aria-pressed={db.settings.tts} onClick={() => setSettings({ tts: !db.settings.tts })}>
              {db.settings.tts ? '켜짐' : '꺼짐'}
            </button>
          </div>
          <p className="t-xs t-gray">기기에 해당 언어 음성이 설치된 경우에만 읽어 줍니다. 없으면 자막으로 안내합니다.</p>
        </section>

        <section className="card col gap-8">
          <h2 className="t-h3">기능 연동 상태</h2>
          <div className="list">
            {integ.map(([k, v, tone]) => (
              <div key={k} className="row between" style={{ padding: '10px 0' }}>
                <span className="t-sm">{k}</span>
                <Badge tone={tone}>{v}</Badge>
              </div>
            ))}
          </div>
        </section>

        <button className="btn btn-line btn-md" onClick={reset} style={{ color: 'var(--danger)' }}>
          <LuRotateCcw size={18} /> 데모 데이터 초기화
        </button>
        <p className="t-xs t-gray" style={{ textAlign: 'center' }}>
          SITETALK 시연용 데모 v1.0 · 데이터는 이 브라우저에 저장됩니다
        </p>
      </div>
    </ForemanShell>
  );
}

export { Btn };
