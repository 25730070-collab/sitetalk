// 교육 생성: 스크립트 → 번역 언어 → 30초 영상
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LuCheck, LuEye, LuPlus, LuRefreshCw, LuSparkles, LuTrash2, LuInfo, LuFilm, LuLanguages } from 'react-icons/lu';
import { updateSession, getDB } from '../../store';
import { Badge, Btn, Flag, Modal, confirmDialog, toast, useBusy, useRouter } from '../../ui/kit';
import { WizardFrame, goStep, useWizard } from './Wizard';
import { ACTIONS, HAZARD_TYPES, LANGS, UI, langInfo, lineText, t } from '../../data/library';
import { buildScript, buildVideo, sortHazards } from '../../services/generator';
import { claudeAvailable, translateMemo } from '../../services/ai';
import { sleep, uid } from '../../lib/util';
import { VideoPlayer } from '../../ui/VideoPlayer';
import type { EducationScript, ForeignLang, Lang, TBMSession } from '../../types';

const RESET_MEDIA = { video: { status: 'NONE' as const, durationSec: 30, scenes: [], simulated: true as const }, quiz: null };

function ScriptBody({ s, script, lang, showKo }: { s: TBMSession; script: EducationScript; lang: Lang; showKo?: boolean }) {
  const line = (ref: string, ko: string) => (
    <div className="sc-line">
      {lineText(ref, lang) || ko}
      {showKo && lang !== 'ko' && <div className="tr">{ko}</div>}
    </div>
  );
  return (
    <>
      <section className="sc-sec">
        <h4>
          <span className="n">1</span>
          {t(UI.work, lang)}
        </h4>
        {line(script.work.ref, script.work.ko)}
      </section>
      <section className="sc-sec">
        <h4>
          <span className="n">2</span>
          {t(UI.hazards, lang)}
        </h4>
        {script.hazards.map((l) => (
          <React.Fragment key={l.id}>{line(l.ref, l.ko)}</React.Fragment>
        ))}
      </section>
      <section className="sc-sec">
        <h4>
          <span className="n">3</span>
          {t(UI.actions, lang)}
        </h4>
        {script.actions.map((l) => (
          <React.Fragment key={l.id}>{line(l.ref, l.ko)}</React.Fragment>
        ))}
      </section>
      {script.memo.trim() && (
        <section className="sc-sec">
          <h4>현장 메모</h4>
          <div className="sc-line">
            {lang !== 'ko' && script.memoTr[lang] ? script.memoTr[lang] : script.memo}
            {lang !== 'ko' && (
              <div className="tr t-xs">{script.memoTr[lang] ? `Claude 번역(검수 필요) · 원문: ${script.memo}` : '반장 메모는 번역되지 않아 한국어 원문으로 표시됩니다.'}</div>
            )}
          </div>
        </section>
      )}
    </>
  );
}

// ───────────────────────── 3-1. 교육 스크립트 ─────────────────────────
export function ScriptScreen({ param }: { param?: string }) {
  const { s, block } = useWizard(param, 'script');
  const { nav } = useRouter();
  const [gen, setGen] = useState(false);
  const [preview, setPreview] = useState(false);
  const [adding, setAdding] = useState(false);
  const started = useRef(false);

  const generate = async (prev?: EducationScript | null) => {
    if (!s) return;
    setGen(true);
    await sleep(900);
    const cur = getDB().sessions.find((x) => x.id === s.id)!;
    updateSession(s.id, { script: buildScript(cur, prev), translations: [], ...RESET_MEDIA });
    setGen(false);
  };
  useEffect(() => {
    if (s && !block && !s.script && !started.current) {
      started.current = true;
      generate(null);
    }
  }, [s?.id, block]); // eslint-disable-line

  if (!s || block) return <WizardFrame s={s} step="script" title="교육 스크립트" onBack={() => nav('f-analysis', param)}>{block}</WizardFrame>;
  const sc = s.script;
  const types = Array.from(new Set(s.hazards.map((h) => h.type)));
  const used = new Set(sc?.actions.map((l) => l.ref.split(':')[1]));
  const candidates = ACTIONS.filter((a) => types.includes(a.hazardType) && !used.has(a.id));

  const patch = (fn: (x: EducationScript) => EducationScript) =>
    updateSession(s.id, (cur) => (cur.script ? { script: { ...fn(cur.script), editedAt: Date.now() }, ...RESET_MEDIA } : {}));
  const removeAction = async (id: string) => {
    if (!sc) return;
    if (sc.actions.length <= 1) return toast('안전 행동은 1개 이상 있어야 합니다.', 'error');
    const ok = await confirmDialog({ title: '이 안전 행동을 뺄까요?', body: sc.actions.find((l) => l.id === id)?.ko, ok: '빼기', danger: true });
    if (ok) patch((x) => ({ ...x, actions: x.actions.filter((l) => l.id !== id) }));
  };
  const move = (i: number, d: -1 | 1) =>
    patch((x) => {
      const a = [...x.actions];
      const j = i + d;
      if (j < 0 || j >= a.length) return x;
      [a[i], a[j]] = [a[j], a[i]];
      return { ...x, actions: a };
    });
  const regenerate = async () => {
    if (sc?.editedAt) {
      const ok = await confirmDialog({ title: '스크립트를 다시 생성할까요?', body: '직접 수정한 안전 행동 순서·구성이 위험 분석 결과 기준으로 되돌아갑니다. 현장 메모는 유지됩니다.', ok: '다시 생성' });
      if (!ok) return;
    }
    await generate(sc);
    toast('스크립트를 다시 생성했습니다.', 'success');
  };

  return (
    <WizardFrame
      s={s}
      step="script"
      title="교육 스크립트"
      onBack={() => nav('f-analysis', s.id)}
      foot={
        sc && !gen ? (
          <>
            <button className="btn btn-line btn-lg" style={{ flex: '0 0 auto', padding: '0 16px' }} onClick={() => setPreview(true)} aria-label="미리보기">
              <LuEye size={20} />
            </button>
            <button className="btn btn-primary btn-lg grow" onClick={() => goStep(nav, s, 'lang')}>
              다음: 번역 언어 선택
            </button>
          </>
        ) : undefined
      }
    >
      {gen || !sc ? (
        <div className="card col gap-12" aria-busy="true">
          <div className="row gap-8">
            <LuRefreshCw size={18} className="spin" />
            <b>검증된 안전조치 라이브러리에서 스크립트를 구성하는 중…</b>
          </div>
          <div className="skeleton" style={{ height: 48 }} />
          <div className="skeleton" style={{ height: 72 }} />
          <div className="skeleton" style={{ height: 96 }} />
        </div>
      ) : (
        <>
          <div className="row between">
            <h2 className="t-h2">교육 스크립트</h2>
            <div className="row gap-4">
              <Badge tone="line">v{sc.version}</Badge>
              {sc.editedAt && <Badge tone="warn">수정됨</Badge>}
            </div>
          </div>
          <div className="notice notice-info">
            <LuInfo size={18} />
            <span>모든 문장은 사전 검증된 안전조치 라이브러리 문장으로만 구성됩니다. 자유 문장은 ‘현장 메모’에만 쓸 수 있어요.</span>
          </div>
          <section className="sc-sec">
            <h4>
              <span className="n">1</span>오늘 작업
            </h4>
            <div className="sc-line">{sc.work.ko}</div>
          </section>
          <section className="sc-sec">
            <h4>
              <span className="n">2</span>위험 요소
            </h4>
            {sc.hazards.map((l, i) => (
              <div key={l.id} className="sc-line row-top gap-8">
                <Badge tone={sortHazards(s.hazards)[i]?.type === 'FALL' ? 'danger' : 'info'}>{HAZARD_TYPES[sortHazards(s.hazards)[i]?.type ?? 'FALL'].ko}</Badge>
                <span>{l.ko}</span>
              </div>
            ))}
            <button className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => nav('f-analysis', s.id)}>
              위험 요소는 분석 단계에서 수정
            </button>
          </section>
          <section className="sc-sec">
            <h4>
              <span className="n">3</span>올바른 안전 행동
            </h4>
            {sc.actions.map((l, i) => {
              const id = l.ref.split(':')[1];
              return (
                <div key={l.id} className="sc-line col gap-8">
                  <div className="row between">
                    <span className="act-id">{id}</span>
                    <div className="row gap-4">
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="위로">
                        ↑
                      </button>
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => move(i, 1)} disabled={i === sc.actions.length - 1} aria-label="아래로">
                        ↓
                      </button>
                      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => removeAction(l.id)} aria-label={`${id} 빼기`} style={{ color: 'var(--danger)' }}>
                        <LuTrash2 size={16} />
                      </button>
                    </div>
                  </div>
                  <span>{l.ko}</span>
                  <span className="t-xs t-gray">근거: {ACTIONS.find((a) => a.id === id)?.basis}</span>
                </div>
              );
            })}
            <button className="btn btn-line btn-md" onClick={() => setAdding(true)} disabled={!candidates.length}>
              <LuPlus size={18} /> 라이브러리에서 안전 행동 추가
            </button>
          </section>
          <div className="field">
            <label htmlFor="memo">현장 메모 (선택)</label>
            <textarea
              id="memo"
              className="textarea"
              maxLength={120}
              value={sc.memo}
              placeholder="예: 오후 3시 이후 강풍 예보 — 자재 결속 재확인"
              onChange={(e) => updateSession(s.id, (cur) => (cur.script ? { script: { ...cur.script, memo: e.target.value, memoTr: {}, memoTrSource: 'NONE' } } : {}))}
            />
            <span className="t-xs t-gray">
              {sc.memo.length}/120 · 메모는 자동 번역되지 않아 근로자에게 한국어 원문으로 표시됩니다.
            </span>
          </div>
          <button className="btn btn-ghost btn-md" onClick={regenerate}>
            <LuRefreshCw size={16} /> 스크립트 다시 생성
          </button>
        </>
      )}
      <Modal open={preview && !!sc} onClose={() => setPreview(false)} label="스크립트 미리보기">
        <h2 className="t-h2">근로자에게 보이는 내용 (한국어)</h2>
        <div className="col gap-12" style={{ maxHeight: '60vh', overflow: 'auto' }}>
          {sc && <ScriptBody s={s} script={sc} lang="ko" />}
        </div>
        <div className="acts">
          <button className="btn btn-dark btn-md" onClick={() => setPreview(false)}>
            닫기
          </button>
        </div>
      </Modal>
      <Modal open={adding} onClose={() => setAdding(false)} label="안전 행동 추가">
        <h2 className="t-h2">안전 행동 추가</h2>
        <p className="t-sm t-gray">현재 위험 유형({types.map((x) => HAZARD_TYPES[x].ko).join('·')})에 해당하는 검증 문장만 표시됩니다.</p>
        <div className="col gap-8" style={{ maxHeight: '55vh', overflow: 'auto' }}>
          {candidates.map((a) => (
            <button
              key={a.id}
              className="card card-btn col gap-4"
              onClick={() => {
                patch((x) => ({ ...x, actions: [...x.actions, { id: uid('ln'), ref: `action:${a.id}`, ko: a.text.ko }] }));
                setAdding(false);
                toast(`${a.id}를 추가했습니다.`, 'success');
              }}
            >
              <span className="act-id" style={{ alignSelf: 'flex-start' }}>
                {a.id}
              </span>
              <span className="t-sm">{a.text.ko}</span>
            </button>
          ))}
          {!candidates.length && <p className="t-sm t-gray">추가할 수 있는 안전 행동이 없습니다.</p>}
        </div>
        <div className="acts">
          <button className="btn btn-line btn-md" onClick={() => setAdding(false)}>
            닫기
          </button>
        </div>
      </Modal>
    </WizardFrame>
  );
}

// ───────────────────────── 3-2. 번역 언어 ─────────────────────────
export function LangScreen({ param }: { param?: string }) {
  const { s, block, db } = useWizard(param, 'lang');
  const { nav } = useRouter();
  const [tab, setTab] = useState<ForeignLang | null>(null);
  const [claude, setClaude] = useState(false);
  const [busy, run] = useBusy();
  useEffect(() => {
    claudeAvailable().then(setClaude);
  }, []);
  if (!s || block) return <WizardFrame s={s} step="lang" title="번역 언어" onBack={() => nav('f-script', param)}>{block}</WizardFrame>;
  const workers = db.workers.filter((w) => w.siteId === s.siteId);
  const count = (l: ForeignLang) => workers.filter((w) => w.lang === l).length;
  const sel = s.languages;
  const cur = tab && sel.includes(tab) ? tab : sel[0];
  const toggle = (l: ForeignLang) => {
    const next = sel.includes(l) ? sel.filter((x) => x !== l) : [...sel, l];
    updateSession(s.id, { languages: LANGS.map((x) => x.code).filter((c) => next.includes(c)), translations: [], ...RESET_MEDIA });
    if (!sel.includes(l)) setTab(l);
  };
  const siteLangs = LANGS.filter((l) => count(l.code) > 0).map((l) => l.code);
  const memo = s.script?.memo.trim();
  const translateMemoNow = () =>
    run(async () => {
      const r = await translateMemo(memo!, sel);
      if (!r || !Object.keys(r).length) return toast('메모 번역에 실패했습니다. 원문으로 표시됩니다.', 'error');
      updateSession(s.id, (x) => (x.script ? { script: { ...x.script, memoTr: r, memoTrSource: 'CLAUDE' } } : {}));
      toast('Claude로 메모를 번역했습니다. 원어민 검수가 필요합니다.', 'success');
    });
  const next = () => {
    if (!sel.length) return toast('번역할 언어를 1개 이상 선택해 주세요.', 'error');
    updateSession(s.id, { translations: sel.map((l) => ({ lang: l, status: 'SAMPLE', needsReview: true, generatedAt: Date.now() })) });
    goStep(nav, s, 'video');
  };
  return (
    <WizardFrame
      s={s}
      step="lang"
      title="번역 언어"
      onBack={() => nav('f-script', s.id)}
      foot={
        <button className="btn btn-primary btn-lg" onClick={next} disabled={!sel.length}>
          {sel.length ? `다음: 교육 영상 생성 (${sel.length}개 언어)` : '언어를 선택해 주세요'}
        </button>
      }
    >
      <div className="col gap-4">
        <h2 className="t-h2">어떤 언어로 교육할까요?</h2>
        <p className="t-sm t-gray">오늘 작업 근로자의 모국어를 선택하세요. 여러 언어를 함께 고를 수 있어요.</p>
      </div>
      <div className="lang-grid" role="group" aria-label="번역 언어">
        {LANGS.map((l) => (
          <button key={l.code} className="lang-btn" aria-pressed={sel.includes(l.code)} onClick={() => toggle(l.code)}>
            <Flag lang={l.code} />
            <span className="col gap-4 grow" style={{ alignItems: 'flex-start' }}>
              <span className="nat">{l.name}</span>
              <span className="t-xs t-gray">
                {l.native} · {l.country}
              </span>
            </span>
            {count(l.code) > 0 && <Badge tone="line">현장 {count(l.code)}명</Badge>}
            <span className="ck" aria-hidden style={{ minHeight: 0 }}>
              {sel.includes(l.code) ? <LuCheck size={22} /> : null}
            </span>
          </button>
        ))}
      </div>
      {siteLangs.some((c) => !sel.includes(c)) && (
        <button className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => updateSession(s.id, { languages: LANGS.map((x) => x.code).filter((c) => siteLangs.includes(c) || sel.includes(c)), translations: [], ...RESET_MEDIA })}>
          현장 근로자 언어 모두 선택
        </button>
      )}
      {cur && s.script && (
        <section className="card col gap-12" aria-label="번역 미리보기">
          <div className="row between">
            <h3 className="t-h3 row gap-8">
              <LuLanguages size={18} /> 번역 미리보기
            </h3>
            <Badge tone="warn">샘플 번역 · 원어민 검수 필요</Badge>
          </div>
          {sel.length > 1 && (
            <div className="seg" role="tablist">
              {sel.map((l) => (
                <button key={l} role="tab" aria-selected={cur === l} aria-pressed={cur === l} onClick={() => setTab(l)}>
                  {langInfo(l).name}
                </button>
              ))}
            </div>
          )}
          <ScriptBody s={s} script={s.script} lang={cur} showKo />
          {memo && s.script.memoTrSource === 'NONE' && claude && (
            <Btn className="btn-line btn-md" busy={busy} onClick={translateMemoNow}>
              <LuSparkles size={16} /> Claude로 현장 메모 번역 (베타)
            </Btn>
          )}
          <p className="t-xs t-gray">문장은 시연용으로 미리 준비된 샘플 번역입니다. 실제 서비스 전 언어별 원어민 검수를 거쳐야 합니다.</p>
        </section>
      )}
    </WizardFrame>
  );
}

// ───────────────────────── 3-3. 30초 영상 ─────────────────────────
const VIDEO_STEPS = ['장면 구성 (30초 · 9:16)', '위험·안전 행동 일러스트 배치', '언어별 자막 합성', '음성 안내 준비'];
export function VideoScreen({ param }: { param?: string }) {
  const { s, block, db } = useWizard(param, 'video');
  const { nav } = useRouter();
  const [stepI, setStepI] = useState(-1);
  const [lang, setLang] = useState<ForeignLang | null>(null);
  const started = useRef(false);

  const make = async () => {
    if (!s) return;
    updateSession(s.id, { video: { status: 'GENERATING', durationSec: 30, scenes: [], simulated: true }, quiz: null });
    for (let i = 0; i < VIDEO_STEPS.length; i++) {
      setStepI(i);
      await sleep(650);
    }
    setStepI(VIDEO_STEPS.length);
    const cur = getDB().sessions.find((x) => x.id === s.id)!;
    if (!cur.script) return;
    updateSession(s.id, { video: buildVideo(cur, cur.script) });
    toast('교육 영상을 생성했습니다.', 'success');
  };
  useEffect(() => {
    if (s && !block && s.video.status !== 'READY' && !started.current) {
      started.current = true;
      make();
    }
  }, [s?.id, block]); // eslint-disable-line

  if (!s || block) return <WizardFrame s={s} step="video" title="교육 영상" onBack={() => nav('f-lang', param)}>{block}</WizardFrame>;
  const ready = s.video.status === 'READY';
  const l = lang && s.languages.includes(lang) ? lang : s.languages[0];
  const regen = async () => {
    const ok = await confirmDialog({ title: '영상을 다시 생성할까요?', body: '현재 스크립트 기준으로 장면을 다시 구성합니다.', ok: '다시 생성' });
    if (ok) {
      started.current = true;
      make();
    }
  };
  return (
    <WizardFrame
      s={s}
      step="video"
      title="교육 영상"
      onBack={() => nav('f-lang', s.id)}
      foot={
        ready ? (
          <button className="btn btn-primary btn-lg" onClick={() => goStep(nav, s, 'approve')}>
            다음: 최종 확인
          </button>
        ) : undefined
      }
    >
      {!ready ? (
        <div className="card col gap-16" aria-busy="true" aria-live="polite">
          <div className="col gap-4">
            <h2 className="t-h2 row gap-8">
              <LuFilm size={20} /> 30초 교육 영상을 만드는 중
            </h2>
            <p className="t-sm t-gray">일러스트 장면과 자막으로 구성되는 시뮬레이션 영상입니다.</p>
          </div>
          <div className="pbar">
            <i style={{ width: `${(Math.max(0, stepI) / VIDEO_STEPS.length) * 100}%` }} />
          </div>
          <div className="prog">
            {VIDEO_STEPS.map((x, i) => (
              <div key={x} className={`it ${i < stepI ? 'ok' : i === stepI ? 'on' : ''}`}>
                <span className="ic">{i < stepI ? <LuCheck size={16} /> : i === stepI ? <LuRefreshCw size={14} className="spin" /> : i + 1}</span>
                {x}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="notice notice-demo">
            <LuInfo size={18} />
            <span>
              <b>AI 생성 영상 · 시뮬레이션</b> — 실제 촬영·생성된 동영상 파일이 아니라, 검증된 장면 일러스트와 번역 자막으로 재생되는 시연용 영상입니다.
            </span>
          </div>
          {s.languages.length > 1 && (
            <div className="seg" role="tablist" aria-label="미리보기 언어">
              {s.languages.map((x) => (
                <button key={x} role="tab" aria-pressed={l === x} aria-selected={l === x} onClick={() => setLang(x)}>
                  {langInfo(x).name}
                </button>
              ))}
            </div>
          )}
          <VideoPlayer key={`${l}-${s.video.generatedAt}`} session={s} lang={l} langs={s.languages} onLangChange={setLang} tts={db.settings.tts} compact />
          <section className="col gap-8" aria-label="장면 구성">
            <h3 className="t-h3">장면 구성</h3>
            <div className="timeline" aria-hidden>
              {s.video.scenes.map((sc) => (
                <div key={sc.id} className={`tl-${sc.kind}`} style={{ flex: sc.end - sc.start }}>
                  {sc.end - sc.start}s
                </div>
              ))}
            </div>
            <div className="list card" style={{ padding: '0 14px' }}>
              {s.video.scenes.map((sc) => (
                <div key={sc.id} className="sum-row">
                  <span className="k t-num">
                    {sc.start}–{sc.end}초
                  </span>
                  <span className="v">
                    <Badge tone={sc.kind === 'HAZARD' ? 'danger' : sc.kind === 'ACTION' ? 'safe' : 'gray'}>{sc.kind === 'OPEN' ? '오프닝' : sc.kind === 'HAZARD' ? '위험 장면' : sc.kind === 'ACTION' ? '올바른 행동' : '마무리'}</Badge>{' '}
                    <span className="t-sm">{lineText(sc.ref, 'ko')}</span>
                  </span>
                </div>
              ))}
            </div>
          </section>
          <button className="btn btn-ghost btn-md" onClick={regen}>
            <LuRefreshCw size={16} /> 영상 다시 생성
          </button>
        </>
      )}
    </WizardFrame>
  );
}
