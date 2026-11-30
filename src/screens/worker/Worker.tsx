// 외국인 근로자 모바일 웹 — 언어 선택 → 이름 → 오늘의 교육 → 30초 영상 → 그림 퀴즈 → 전자서명 → 완료
// 관리자 기능은 노출하지 않는다.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LuCheck, LuX, LuGlobe, LuPlay, LuRotateCcw, LuCircleAlert, LuShieldCheck, LuEraser, LuLoaderCircle, LuClock } from 'react-icons/lu';
import { useDB, getSession, upsertRecord, addRemoteSession, getRecord } from '../../store';
import { Badge, DemoBar, Flag, Modal, StepIndicator, toast, useBusy, useRouter } from '../../ui/kit';
import { LANGS, UI, langInfo, lineText, t, workType } from '../../data/library';
import { sceneForAction, sortHazards } from '../../services/generator';
import { checkLink, decodeSnapshot } from '../../lib/link';
import { fetchRemoteSession, useSyncState } from '../../services/sync';
import { fmtDateTime, ymd, uid } from '../../lib/util';
import { VideoPlayer, type PlayerHandle } from '../../ui/VideoPlayer';
import { QuizArt } from '../../ui/Art';
import type { ForeignLang, Lang, QuizAttempt, TBMSession } from '../../types';
import { LogoMark } from '../../ui/Logo';

type Stage = 'lang' | 'who' | 'intro' | 'video' | 'quiz' | 'result' | 'sign' | 'done';
const ID_RE = /^(TBM-\d{6}-[A-Z0-9]{3,6})(?:-(v1-[0-9a-z-]*))?$/;
export const parseWorkerParam = (p?: string) => {
  const m = p?.match(ID_RE);
  return m ? { id: m[1], snap: m[2] } : null;
};

const STEP_OF: Record<Stage, number> = { lang: 0, who: 0, intro: 1, video: 1, quiz: 2, result: 2, sign: 3, done: 4 };
const KEY = (id: string) => `sitetalk:w:${id}`;
interface Saved {
  lang?: Lang;
  workerId?: string;
  stage?: Stage;
}
const loadSaved = (id: string): Saved => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY(id)) || '{}');
  } catch {
    return {};
  }
};
const save = (id: string, v: Saved) => {
  try {
    sessionStorage.setItem(KEY(id), JSON.stringify(v));
  } catch {
    /* 저장 실패 시 화면 상태로만 진행 */
  }
};

function Shell({ children, foot, lang, stage, onLang }: { children: React.ReactNode; foot?: React.ReactNode; lang: Lang; stage: Stage; onLang?: () => void }) {
  const steps = [UI.stepLang, UI.stepVideo, UI.stepQuiz, UI.stepSign, UI.stepDone].map((x) => t(x, lang));
  return (
    <div className="m-app worker">
      <DemoBar text="데모 · 본인 인증 없이 이름을 선택합니다" />
      <header className="m-head" style={{ paddingLeft: 16 }}>
        <span className="row gap-8 grow" style={{ minWidth: 0 }}>
          <LogoMark size={24} />
          <b style={{ letterSpacing: '-0.01em' }}>SITETALK</b>
        </span>
        {onLang && (
          <button className="btn btn-ghost btn-sm" onClick={onLang} aria-label="언어 변경 / Change language">
            <LuGlobe size={18} /> {langInfo(lang).native}
          </button>
        )}
      </header>
      {stage !== 'lang' && <StepIndicator steps={steps} current={STEP_OF[stage]} />}
      <div className="m-scroll">
        <div className="m-body">{children}</div>
      </div>
      {foot && <div className="m-foot">{foot}</div>}
    </div>
  );
}

function Center({ icon, title, desc, children }: { icon: React.ReactNode; title: string; desc?: string; children?: React.ReactNode }) {
  return (
    <div className="m-app worker">
      <DemoBar text="데모 · 근로자 교육 화면" />
      <div className="m-scroll">
        <div className="m-body" style={{ minHeight: '70%', justifyContent: 'center' }}>
          <div className="empty">
            <span className="ic">{icon}</span>
            <h1 className="t-h2" style={{ color: 'var(--ink)' }}>
              {title}
            </h1>
            {desc && <p className="t-sm">{desc}</p>}
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export function WorkerApp({ param }: { param?: string }) {
  const parsed = useMemo(() => parseWorkerParam(param), [param]);
  const [state, setState] = useState<'loading' | 'ok' | 'invalid' | 'draft' | 'offline'>('loading');
  const db = useDB();
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!parsed) return setState('invalid');
      const local = getSession(parsed.id);
      if (local) return setState(local.status === 'DRAFT' ? 'draft' : 'ok');
      const remote = await fetchRemoteSession(parsed.id);
      if (!alive) return;
      if (remote) return setState(remote.status === 'DRAFT' ? 'draft' : 'ok');
      const snap = parsed.snap ? decodeSnapshot(parsed.id, parsed.snap) : null;
      if (snap) {
        addRemoteSession(snap);
        return setState('offline');
      }
      setState('invalid');
    })();
    return () => {
      alive = false;
    };
  }, [parsed?.id]); // eslint-disable-line

  const s = parsed ? db.sessions.find((x) => x.id === parsed.id) : undefined;
  if (state === 'loading') return <Center icon={<LuLoaderCircle size={26} className="spin" />} title="교육을 불러오는 중…" desc="Loading…" />;
  if (state === 'invalid' || !s)
    return (
      <Center icon={<LuCircleAlert size={26} />} title="유효하지 않은 교육 링크입니다" desc="링크가 잘못되었거나 만료되었습니다. 반장님께 QR 코드를 다시 요청해 주세요. · Invalid link">
        <Badge tone="line">{parsed?.id ?? '알 수 없는 링크'}</Badge>
      </Center>
    );
  if (state === 'draft' || s.status === 'DRAFT')
    return <Center icon={<LuClock size={26} />} title="아직 승인되지 않은 교육입니다" desc="안전관리 책임자의 최종 승인 후에 교육을 받을 수 있습니다. · Not approved yet" />;
  // 링크 유효기간 · 재발급 확인 (만료·재발급된 링크로는 교육을 진행할 수 없다)
  const lc = checkLink(s, parsed?.snap);
  if (!lc.ok)
    return (
      <Center
        icon={<LuClock size={26} />}
        title={lc.reason === 'expired' ? '교육 링크가 만료되었습니다' : '새 링크로 바뀐 교육입니다'}
        desc={
          lc.reason === 'expired'
            ? `이 링크는 ${fmtDateTime(lc.exp)}까지 사용할 수 있었습니다. 반장님께 새 QR 코드를 요청해 주세요. · This link has expired.`
            : '반장님이 링크를 다시 발급해 이전 링크는 사용할 수 없습니다. 새 QR 코드를 받아 주세요. · This link was replaced.'
        }
      >
        <Badge tone="line">{s.id}</Badge>
        <p className="t-xs t-gray" style={{ textAlign: 'center' }}>
          이미 이수를 마쳤다면 기록은 반장 앱에 그대로 남아 있습니다.
        </p>
      </Center>
    );
  return <WorkerFlow s={s} offline={state === 'offline'} />;
}

function WorkerFlow({ s, offline }: { s: TBMSession; offline: boolean }) {
  const db = useDB();
  const sync = useSyncState();
  const init = useMemo(() => loadSaved(s.id), [s.id]);
  const [lang, setLangState] = useState<Lang>(init.lang ?? s.languages[0] ?? 'ko');
  const [workerId, setWorkerId] = useState<string | undefined>(init.workerId);
  const rec = workerId ? db.records.find((r) => r.id === `${s.id}~${workerId}`) : undefined;
  const initialStage: Stage = (() => {
    if (!init.lang) return 'lang';
    if (!init.workerId) return 'who';
    const r = getRecord(s.id, init.workerId);
    if (r?.status === 'DONE') return 'done';
    return init.stage ?? 'intro';
  })();
  const [stage, setStageState] = useState<Stage>(initialStage);
  const scroller = useRef<HTMLDivElement>(null);
  const setStage = (st: Stage) => {
    setStageState(st);
    save(s.id, { lang, workerId, stage: st });
    requestAnimationFrame(() => document.querySelector('.worker .m-scroll')?.scrollTo?.(0, 0));
  };
  const setLang = (l: Lang) => {
    setLangState(l);
    save(s.id, { lang: l, workerId, stage });
    if (workerId && l !== 'ko') upsertRecord(s.id, workerId, () => ({ lang: l as ForeignLang }));
  };
  const langs: Lang[] = [...s.languages, 'ko'];
  const [langOpen, setLangOpen] = useState(false);
  const site = db.sites.find((x) => x.id === s.siteId);
  const ko = lang !== 'ko';

  // ── 언어 선택
  if (stage === 'lang')
    return (
      <Shell lang={lang} stage={stage}>
        <div className="col gap-4" style={{ paddingTop: 8 }}>
          <h1 className="t-h1">{s.languages.map((l) => t(UI.chooseLang, l)).slice(0, 2).join(' / ')}</h1>
          <p className="t-sm t-gray">언어를 선택하세요</p>
        </div>
        <div className="lang-grid" role="radiogroup" aria-label="언어 선택">
          {langs.map((l) => (
            <button
              key={l}
              role="radio"
              aria-checked={lang === l}
              className="lang-btn"
              aria-pressed={lang === l}
              onClick={() => {
                setLang(l);
                setStageState('who');
                save(s.id, { lang: l, workerId, stage: 'who' });
              }}
            >
              <Flag lang={l} />
              <span className="col grow" style={{ gap: 0, alignItems: 'flex-start' }}>
                <span className="nat">{langInfo(l).native}</span>
                <span className="t-xs t-gray">{langInfo(l).name}</span>
              </span>
            </button>
          ))}
        </div>
        <p className="t-xs t-gray">번역은 시연용 샘플이며 원어민 검수가 필요합니다. · Sample translation</p>
      </Shell>
    );

  // ── 이름 선택 (데모: 인증 없음)
  if (stage === 'who') {
    const ws = s.targets.map((id) => db.workers.find((w) => w.id === id)).filter(Boolean) as typeof db.workers;
    return (
      <Shell lang={lang} stage={stage} onLang={() => setStage('lang')}>
        <div className="col gap-4">
          <h1 className="t-h1">{t(UI.whoAreYou, lang)}</h1>
          {ko && <p className="t-sm t-gray">{UI.whoAreYou.ko}</p>}
        </div>
        <div className="list card" style={{ padding: 0 }}>
          {ws.map((w) => {
            const r = db.records.find((x) => x.id === `${s.id}~${w.id}`);
            return (
              <button
                key={w.id}
                className="row"
                style={{ minHeight: 60, padding: '0 16px', width: '100%', border: 0, background: 'transparent', textAlign: 'left' }}
                onClick={() => {
                  setWorkerId(w.id);
                  const now = Date.now();
                  const r2 = upsertRecord(s.id, w.id, (x) => ({ openedAt: x.openedAt ?? now, lang: lang === 'ko' ? x.lang : (lang as ForeignLang) }), lang === 'ko' ? undefined : (lang as ForeignLang));
                  const next: Stage = r2?.status === 'DONE' ? 'done' : 'intro';
                  setStageState(next);
                  save(s.id, { lang, workerId: w.id, stage: next });
                }}
              >
                <Flag lang={w.lang} small />
                <span className="grow t-bold" style={{ fontSize: 17 }}>
                  {w.name}
                </span>
                {r?.status === 'DONE' && <Badge tone="safe">✓</Badge>}
              </button>
            );
          })}
        </div>
        <p className="t-xs t-gray">데모에서는 본인 인증 없이 이름을 선택합니다. 실제 서비스에서는 휴대폰 인증이 필요합니다.</p>
      </Shell>
    );
  }

  const worker = db.workers.find((w) => w.id === workerId);
  if (!worker || !rec) {
    return (
      <Shell lang={lang} stage="who">
        <button className="btn btn-dark btn-lg" onClick={() => setStage('who')}>
          {t(UI.whoAreYou, lang)}
        </button>
      </Shell>
    );
  }
  const changeLang = () => setLangOpen(true);
  const langModal = (
    <Modal open={langOpen} onClose={() => setLangOpen(false)} label="언어 변경">
      <h2 className="t-h2">{t(UI.chooseLang, lang)}</h2>
      <div className="lang-grid">
        {langs.map((l) => (
          <button
            key={l}
            className="lang-btn"
            aria-pressed={lang === l}
            onClick={() => {
              setLang(l);
              setLangOpen(false);
            }}
          >
            <Flag lang={l} />
            <span className="nat grow">{langInfo(l).native}</span>
          </button>
        ))}
      </div>
    </Modal>
  );

  // ── 오늘의 교육
  if (stage === 'intro') {
    const hz = sortHazards(s.hazards);
    return (
      <Shell
        lang={lang}
        stage={stage}
        onLang={changeLang}
        foot={
          <button className="btn btn-primary btn-lg" onClick={() => setStage('video')}>
            <LuPlay size={20} /> {rec.videoStartedAt ? t(UI.continue, lang) : t(UI.start, lang)}
          </button>
        }
      >
        {langModal}
        <div className="col gap-4">
          <span className="t-sm t-gray">
            {worker.name} · {s.date.replace(/-/g, '.')}
          </span>
          <h1 className="t-h1">{t(UI.todayEdu, lang)}</h1>
          {ko && <span className="t-sm t-gray">오늘의 안전교육</span>}
        </div>
        <section className="card col gap-12">
          <div className="col gap-4">
            <span className="t-xs t-gray t-bold">{t(UI.work, lang)}</span>
            <span className="t-h3">{s.script ? lineText(s.script.work.ref, lang) : workType(s.workType).name.ko}</span>
            <span className="t-xs t-gray">
              {site?.name} · {s.title}
            </span>
          </div>
          <div className="col gap-8">
            <span className="t-xs t-gray t-bold">{t(UI.hazards, lang)}</span>
            {(s.script?.hazards ?? []).map((l, i) => (
              <div key={l.id} className="row-top gap-8">
                <span className="hz-ic" data-type={hz[i]?.type}>
                  !
                </span>
                <span className="t-body">{lineText(l.ref, lang)}</span>
              </div>
            ))}
          </div>
        </section>
        <div className="card-ivory row gap-8 t-sm t-bold" style={{ background: '#fff', border: '1px solid var(--line)' }}>
          <LuShieldCheck size={18} /> {t(UI.flow, lang)}
        </div>
        {(offline || sync !== 'on') && (
          <p className="t-xs t-gray">
            {offline ? '이 기기에서 진행한 결과는 이 기기에 저장됩니다. (데모: 서버 미연결)' : '진행 결과는 이 브라우저에 저장됩니다.'}
          </p>
        )}
      </Shell>
    );
  }

  // ── 30초 영상
  if (stage === 'video')
    return (
      <Shell
        lang={lang}
        stage={stage}
        onLang={changeLang}
        foot={
          <button className="btn btn-primary btn-lg" disabled={!rec.watched} onClick={() => setStage('quiz')}>
            {rec.watched ? t(UI.toQuiz, lang) : t(UI.watchAll, lang)}
          </button>
        }
      >
        {langModal}
        <VideoPlayer
          key={lang}
          session={s}
          lang={lang}
          langs={s.languages}
          onLangChange={(l) => setLang(l)}
          restrictSeek={!rec.watched}
          tts={db.settings.tts}
          prefs
          onStart={() => !rec.videoStartedAt && upsertRecord(s.id, worker.id, () => ({ videoStartedAt: Date.now() }))}
          onComplete={() => upsertRecord(s.id, worker.id, (r) => ({ watched: true, watchedAt: r.watchedAt ?? Date.now(), videoStartedAt: r.videoStartedAt ?? Date.now() }))}
        />
        {rec.watched && (
          <div className="notice notice-safe">
            <LuCheck size={18} /> {t(UI.watched, lang)}
          </div>
        )}
      </Shell>
    );

  // ── 퀴즈
  if (stage === 'quiz') return <QuizStage s={s} lang={lang} workerId={worker.id} onLang={changeLang} langModal={langModal} onDone={() => setStage('result')} />;

  // ── 결과
  if (stage === 'result') {
    const last = rec.attempts[rec.attempts.length - 1];
    if (!last) {
      setTimeout(() => setStage('quiz'));
      return null;
    }
    return (
      <Shell
        lang={lang}
        stage={stage}
        onLang={changeLang}
        foot={
          last.passed ? (
            <button className="btn btn-primary btn-lg" onClick={() => setStage('sign')}>
              {t(UI.toSign, lang)}
            </button>
          ) : (
            <div className="row grow">
              <button className="btn btn-line btn-lg grow" onClick={() => setStage('video')}>
                {t(UI.rewatch, lang)}
              </button>
              <button className="btn btn-dark btn-lg grow" onClick={() => setStage('quiz')}>
                <LuRotateCcw size={18} /> {t(UI.retry, lang)}
              </button>
            </div>
          )
        }
      >
        {langModal}
        <div className="col gap-16" style={{ alignItems: 'center', textAlign: 'center', paddingTop: 16 }}>
          <span className={`result-ic ${last.passed ? 'ok' : 'bad'}`}>{last.passed ? <LuCheck size={40} /> : <LuX size={40} />}</span>
          <div className="t-sm t-gray">{t(UI.result, lang)}</div>
          <div className="t-num" style={{ fontSize: 48, fontWeight: 800, lineHeight: 1 }}>
            {last.score}
            <span style={{ fontSize: 24, color: 'var(--gray)' }}>/{last.correct.length}</span>
          </div>
          <h1 className="t-h2">{t(last.passed ? UI.passed : UI.failed, lang)}</h1>
          {ko && <p className="t-sm t-gray">{last.passed ? UI.passed.ko : UI.failed.ko}</p>}
          <div className="row gap-8">
            {last.correct.map((c, i) => (
              <span key={i} className={`badge ${c ? 'badge-safe' : 'badge-danger'}`}>
                {i + 1}. {c ? 'O' : 'X'}
              </span>
            ))}
          </div>
          <p className="t-xs t-gray">통과 기준 {s.quiz?.passMark ?? 2}/3</p>
          <section className="col gap-8" style={{ width: '100%' }} aria-label="문항별 해설">
            <h2 className="t-h3" style={{ textAlign: 'left' }}>
              {t(UI.review, lang)}
              {ko && <span className="t-sm t-gray"> · {UI.review.ko}</span>}
            </h2>
            <ol className="q-review">
              {(s.quiz?.questions ?? []).map((q, i) => (
                <li key={q.id} className={last.correct[i] ? 'ok' : 'ng'}>
                  <span className="hd">
                    <span className={`badge ${last.correct[i] ? 'badge-safe' : 'badge-danger'}`}>
                      {i + 1}. {last.correct[i] ? 'O' : 'X'}
                    </span>
                    <span>{t(q.prompt, lang)}</span>
                  </span>
                  <span className="t-sm">{t(q.explain, lang)}</span>
                  {ko && <span className="t-xs t-gray">{q.explain.ko}</span>}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </Shell>
    );
  }

  // ── 서명
  if (stage === 'sign')
    return (
      <SignStage
        s={s}
        lang={lang}
        workerName={worker.name}
        onLang={changeLang}
        langModal={langModal}
        onSubmit={(dataUrl, strokes) => {
          const last = rec.attempts[rec.attempts.length - 1];
          if (!rec.watched || !last?.passed) {
            toast('영상 시청과 퀴즈 통과 후 서명할 수 있습니다.', 'error');
            setStage(rec.watched ? 'quiz' : 'video');
            return;
          }
          upsertRecord(s.id, worker.id, () => ({ signature: { dataUrl, signedAt: Date.now(), strokes } }));
          setStage('done');
        }}
      />
    );

  // ── 완료
  return (
    <Shell lang={lang} stage="done" onLang={changeLang}>
      {langModal}
      <div className="col gap-16" style={{ alignItems: 'center', textAlign: 'center', paddingTop: 24 }}>
        <span className="result-ic ok big">
          <LuCheck size={48} />
        </span>
        <h1 className="t-h1">{t(UI.done, lang)}</h1>
        {ko && <p className="t-body t-ink2">{UI.done.ko}</p>}
        <p className="t-body t-gray">{t(UI.doneSub, lang)}</p>
      </div>
      <section className="card list" style={{ padding: '4px 16px' }} aria-label="교육 이수 내역">
        <div className="sum-row">
          <span className="k">이름</span>
          <span className="v t-bold">{worker.name}</span>
        </div>
        <div className="sum-row">
          <span className="k">교육</span>
          <span className="v">
            {s.title} · {site?.name}
          </span>
        </div>
        <div className="sum-row">
          <span className="k">{t(UI.score, 'ko')}</span>
          <span className="v">
            {rec.score ?? '-'}/{s.quiz?.questions.length ?? 3} · 통과
          </span>
        </div>
        <div className="sum-row">
          <span className="k">영상 시청 완료</span>
          <span className="v t-num">{rec.watchedAt ? fmtDateTime(rec.watchedAt) : '-'}</span>
        </div>
        <div className="sum-row">
          <span className="k">퀴즈 응시</span>
          <span className="v t-num">{rec.attempts.length}회</span>
        </div>
        <div className="sum-row">
          <span className="k">서명 시각</span>
          <span className="v t-num">{rec.signature ? fmtDateTime(rec.signature.signedAt) : '-'}</span>
        </div>
        <div className="sum-row">
          <span className="k">완료 시각</span>
          <span className="v t-num">{fmtDateTime(rec.completedAt)}</span>
        </div>
        <div className="sum-row">
          <span className="k">교육 ID</span>
          <span className="v mono t-num">{s.id}</span>
        </div>
      </section>
      <p className="t-xs t-gray" style={{ textAlign: 'center' }}>
        {offline ? '데모: 이 기기에 저장되었습니다. 서버 연결 시 반장 앱에 자동 반영됩니다.' : sync === 'on' ? '반장 앱과 관리자 대시보드에 반영되었습니다.' : '같은 브라우저의 반장 앱·관리자 화면에 반영되었습니다.'}
      </p>
    </Shell>
  );
}

// ───────────────────────── 퀴즈 ─────────────────────────
function QuizStage({ s, lang, workerId, onLang, langModal, onDone }: { s: TBMSession; lang: Lang; workerId: string; onLang: () => void; langModal: React.ReactNode; onDone: () => void }) {
  const qs = s.quiz?.questions ?? [];
  const [qi, setQi] = useState(0);
  const [picks, setPicks] = useState<(number | null)[]>(() => qs.map(() => null));
  const [checked, setChecked] = useState<boolean[]>(() => qs.map(() => false));
  const [replay, setReplay] = useState<{ start: number; end: number } | null>(null);
  const [busy, run] = useBusy();
  const ko = lang !== 'ko';
  if (!qs.length)
    return (
      <Shell lang={lang} stage="quiz">
        <div className="notice notice-danger">퀴즈 정보를 불러오지 못했습니다. 반장님께 문의해 주세요.</div>
      </Shell>
    );
  const q = qs[qi];
  const pick = picks[qi];
  const isChecked = checked[qi];
  const correct = pick === q.answer;
  const last = qi === qs.length - 1;
  const doCheck = () => {
    if (pick === null) return;
    setChecked((c) => c.map((v, i) => (i === qi ? true : v)));
  };
  const finish = () =>
    run(async () => {
      const corr = qs.map((x, i) => picks[i] === x.answer);
      const score = corr.filter(Boolean).length;
      const passMark = s.quiz?.passMark ?? 2;
      const attempt: QuizAttempt = { id: uid('qa'), at: Date.now(), answers: picks.map((p) => p ?? -1), correct: corr, score, passed: score >= passMark };
      upsertRecord(s.id, workerId, (r) => ({ attempts: [...r.attempts, attempt], score, passed: attempt.passed }));
      onDone();
    });
  const scene = sceneForAction(s.video, q.actionId);
  return (
    <Shell
      lang={lang}
      stage="quiz"
      onLang={onLang}
      foot={
        !isChecked ? (
          <button className="btn btn-dark btn-lg" disabled={pick === null} onClick={doCheck}>
            {t(UI.check, lang)}
          </button>
        ) : (
          <button className="btn btn-primary btn-lg" disabled={busy} onClick={() => (last ? finish() : setQi(qi + 1))}>
            {last ? t(UI.result, lang) : t(UI.next, lang)}
          </button>
        )
      }
    >
      {langModal}
      <div className="row between">
        <span className="t-sm t-bold">
          {t(UI.question, lang)} {qi + 1}/{qs.length}
        </span>
        <span className="row gap-4" aria-hidden>
          {qs.map((_, i) => (
            <span key={i} className="qdot" data-on={i <= qi} />
          ))}
        </span>
      </div>
      <div className="col gap-4">
        <h1 className="t-h2">{t(q.prompt, lang)}</h1>
        {ko && <p className="t-sm t-gray">{q.prompt.ko}</p>}
      </div>
      <div className={q.kind === 'OX' ? 'ox' : 'q-opts'} role="radiogroup" aria-label={t(q.prompt, lang)}>
        {q.options.map((o, i) => {
          const state = isChecked ? (i === q.answer ? 'ok' : i === pick ? 'bad' : '') : '';
          return (
            <button
              key={i}
              role="radio"
              aria-checked={pick === i}
              aria-pressed={pick === i}
              className={`q-opt ${state}`}
              disabled={isChecked}
              onClick={() => setPicks((p) => p.map((v, k) => (k === qi ? i : v)))}
            >
              {q.kind === 'OX' ? <span className="sym">{i === 0 ? 'O' : 'X'}</span> : o.art && <QuizArt id={o.art} label={`${String.fromCharCode(65 + i)}`} />}
              <span className="lt">{q.kind === 'OX' ? t(o.label, lang) : String.fromCharCode(65 + i)}</span>
              {state && <span className="mark" style={{ background: state === 'ok' ? 'var(--safe)' : 'var(--danger)' }}>{state === 'ok' ? <LuCheck size={18} /> : <LuX size={18} />}</span>}
            </button>
          );
        })}
      </div>
      {isChecked && (
        <div className={`fb ${correct ? 'ok' : 'bad'}`} role="alert">
          <b>{correct ? `${t(UI.correct, lang)} ${t(q.explain, lang)}` : t(UI.wrong, lang)}</b>
          {ko && <span className="ko">{correct ? `${UI.correct.ko} ${q.explain.ko}` : UI.wrong.ko}</span>}
          {!correct && (
            <>
              <span className="t-sm t-bold" data-answer>
                {t(UI.answerIs, lang)}: {q.kind === 'OX' ? `${q.answer === 0 ? 'O' : 'X'} (${t(q.options[q.answer].label!, lang)})` : String.fromCharCode(65 + q.answer)}
                {ko && ` · ${UI.answerIs.ko}`}
              </span>
              <span className="t-sm">{t(q.explain, lang)}</span>
              {ko && <span className="t-xs t-gray">{q.explain.ko}</span>}
              {scene && (
                <button className="btn btn-line btn-md" style={{ background: '#fff' }} onClick={() => setReplay({ start: scene.start, end: scene.end })}>
                  <LuPlay size={16} /> {t(UI.replayScene, lang)}
                </button>
              )}
            </>
          )}
        </div>
      )}
      <Modal open={!!replay} onClose={() => setReplay(null)} label={t(UI.replayScene, lang)}>
        <h2 className="t-h3">{t(UI.replayScene, lang)}</h2>
        {replay && <VideoPlayer session={s} lang={lang} startAt={replay.start} stopAt={replay.end} autoPlay compact tts={false} />}
        <div className="acts">
          <button className="btn btn-dark btn-md" onClick={() => setReplay(null)}>
            OK
          </button>
        </div>
      </Modal>
    </Shell>
  );
}

// ───────────────────────── 서명 ─────────────────────────
function SignStage({ s, lang, workerName, onLang, langModal, onSubmit }: { s: TBMSession; lang: Lang; workerName: string; onLang: () => void; langModal: React.ReactNode; onSubmit: (dataUrl: string, strokes: number) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [strokes, setStrokes] = useState(0);
  const len = useRef(0);
  const drawing = useRef(false);
  const lastP = useRef<{ x: number; y: number } | null>(null);
  const [err, setErr] = useState('');
  const [busy, run] = useBusy();
  const [preview, setPreview] = useState<{ url: string; strokes: number } | null>(null);
  const ko = lang !== 'ko';

  useEffect(() => {
    const c = cv.current!;
    const fit = () => {
      const r = c.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
      const ctx = c.getContext('2d')!;
      ctx.scale(dpr, dpr);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#25221E';
      setStrokes(0);
      len.current = 0;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  const pos = (e: React.PointerEvent) => {
    const r = cv.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const clear = () => {
    const c = cv.current!;
    const ctx = c.getContext('2d')!;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.restore();
    setStrokes(0);
    len.current = 0;
    setErr('');
  };
  const submit = () =>
    run(async () => {
      if (!strokes || len.current < 40) {
        setErr(t(UI.needSign, lang));
        return;
      }
      // 저장 크기를 줄이기 위해 축소본(PNG)으로 저장
      const src = cv.current!;
      const out = document.createElement('canvas');
      out.width = 480;
      out.height = Math.round((480 * src.height) / src.width);
      const o = out.getContext('2d')!;
      o.fillStyle = '#fff';
      o.fillRect(0, 0, out.width, out.height);
      o.drawImage(src, 0, 0, out.width, out.height);
      // 바로 제출하지 않고 서명의 의미와 함께 한 번 더 확인받는다
      setPreview({ url: out.toDataURL('image/png'), strokes });
    });

  return (
    <Shell
      lang={lang}
      stage="sign"
      onLang={onLang}
      foot={
        <button className="btn btn-primary btn-lg" onClick={submit} disabled={busy}>
          {t(UI.submit, lang)}
        </button>
      }
    >
      {langModal}
      <div className="col gap-4">
        <h1 className="t-h2">{t(UI.signTitle, lang)}</h1>
        {ko && <p className="t-sm t-gray">{UI.signTitle.ko}</p>}
      </div>
      <div className="sign-mean" role="note" data-sign-meaning>
        <span className="t-sm t-bold">{t(UI.signMeaning, lang)}</span>
        {ko && <span className="t-xs t-gray">{UI.signMeaning.ko}</span>}
        <ul>
          <li>서명과 시각은 교육 이수 기록(TBM 일지·결과 보고서)에 남습니다.</li>
          <li>데모: 본인 인증·공인 전자서명은 연동되지 않았습니다.</li>
        </ul>
      </div>
      <div className="card-ivory col gap-4" style={{ background: '#fff', border: '1px solid var(--line)' }}>
        <span className="t-sm">
          <b>{workerName}</b> · {s.title}
        </span>
        <span className="t-xs t-gray">
          {s.id} · {ymd().replace(/-/g, '.')}
        </span>
      </div>
      <div className="sig-wrap">
        <canvas
          ref={cv}
          aria-label="서명 입력 영역"
          role="img"
          onPointerDown={(e) => {
            e.preventDefault();
            (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
            drawing.current = true;
            lastP.current = pos(e);
            setErr('');
          }}
          onPointerMove={(e) => {
            if (!drawing.current || !lastP.current) return;
            const p = pos(e);
            const ctx = cv.current!.getContext('2d')!;
            ctx.beginPath();
            ctx.moveTo(lastP.current.x, lastP.current.y);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
            len.current += Math.hypot(p.x - lastP.current.x, p.y - lastP.current.y);
            lastP.current = p;
          }}
          onPointerUp={() => {
            if (drawing.current) setStrokes((n) => n + 1);
            drawing.current = false;
            lastP.current = null;
          }}
          onPointerLeave={() => {
            if (drawing.current) setStrokes((n) => n + 1);
            drawing.current = false;
            lastP.current = null;
          }}
        />
        {!strokes && <span className="ph">{t(UI.signHere, lang)}</span>}
        <span className="base" />
      </div>
      <div className="row between">
        <span className="t-xs t-gray">손가락 또는 마우스로 서명</span>
        <button className="btn btn-ghost btn-sm" onClick={clear}>
          <LuEraser size={16} /> {t(UI.clear, lang)}
        </button>
      </div>
      {err && (
        <div className="notice notice-danger" role="alert">
          <LuCircleAlert size={18} /> {err}
        </div>
      )}
      <Modal open={!!preview} onClose={() => setPreview(null)} label={t(UI.signConfirm, lang)}>
        <h2 className="t-h2">{t(UI.signConfirm, lang)}</h2>
        {ko && <p className="t-sm t-gray">{UI.signConfirm.ko}</p>}
        {preview && <img className="sign-preview" src={preview.url} alt="제출할 서명" />}
        <p className="t-sm">
          <b>{workerName}</b> · {s.title} · {ymd().replace(/-/g, '.')}
        </p>
        <p className="t-xs t-gray">{t(UI.signMeaning, lang)}</p>
        <div className="acts">
          <button
            className="btn btn-line btn-md"
            onClick={() => {
              setPreview(null);
              clear();
            }}
          >
            {t(UI.rewrite, lang)}
          </button>
          <button
            className="btn btn-primary btn-md"
            data-sign-confirm
            onClick={() => {
              const p = preview!;
              setPreview(null);
              onSubmit(p.url, p.strokes);
            }}
          >
            {t(UI.submit, lang)}
          </button>
        </div>
      </Modal>
    </Shell>
  );
}
