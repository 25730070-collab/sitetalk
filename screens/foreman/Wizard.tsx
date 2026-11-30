import React, { useEffect, useRef, useState } from 'react';
import { LuCamera, LuImage, LuImagePlus, LuX, LuPencil, LuTrash2, LuPlus, LuCheck, LuRefreshCw, LuCrosshair, LuCircleAlert, LuSparkles, LuInfo } from 'react-icons/lu';
import { useDB, createDraft, updateSession, getDB } from '../../store';
import { Badge, Btn, DemoBar, MHead, Modal, StepIndicator, confirmDialog, toast, useBusy, useRouter, Empty } from '../../ui/kit';
import { PhotoView } from '../common';
import { ACTIONS, HAZARD_TYPES, SEVERITY, WORK_TYPES, genericTemplate, workType } from '../../data/library';
import { ANALYSIS_STEPS, analyzeClaude, analyzeDemo, claudeAvailable } from '../../services/ai';
import { sessionTitle, sortHazards } from '../../services/generator';
import { compressImage, MAX_PHOTO_BYTES, uid } from '../../lib/util';
import type { BBox, Hazard, HazardType, Severity, SitePhoto, TBMSession, WizardStep, WorkTypeId } from '../../types';

export const WIZ_STEPS = ['촬영', '분석', '생성', '승인', '완료'];
/** 위험 유형별 예상 피해 (일반적인 사고 양상 안내) */
export const HARM: Record<HazardType, string> = { FALL: '떨어져 골절 등 중상', ENTRAPMENT: '손·팔이 끼여 부상', CRUSHING: '자재·장비에 깔려 중상' };
/** 위험 요소 출처: AI 제안(데모/Claude) · 반장 직접 추가 · AI 제안을 반장이 수정 */
export function SourceBadge({ h }: { h: Hazard }) {
  if (h.source === 'MANUAL') return <Badge tone="line">반장 직접 추가</Badge>;
  const ai = h.source === 'DEMO_AI' ? 'AI 제안 (데모 예시)' : 'AI 제안';
  return (
    <span className="row gap-4">
      <Badge tone={h.edited ? 'line' : 'gray'}>{h.edited ? `${ai} → 반장 수정` : ai}</Badge>
      {h.source === 'CLAUDE' && h.confidence !== null && <span className="t-xs t-gray">AI 자체 추정 {Math.round(h.confidence * 100)}%</span>}
    </span>
  );
}
const STEP_IDX: Record<WizardStep, number> = { capture: 0, analysis: 1, script: 2, lang: 2, video: 2, approve: 3, share: 4 };
const ORDER: WizardStep[] = ['capture', 'analysis', 'script', 'lang', 'video', 'approve', 'share'];

export function WizardFrame({ s, step, title, children, foot, onBack }: { s?: TBMSession; step: WizardStep; title: string; children: React.ReactNode; foot?: React.ReactNode; onBack?: () => void }) {
  const { nav } = useRouter();
  const sub = step === 'script' ? '스크립트' : step === 'lang' ? '번역' : step === 'video' ? '영상' : '';
  return (
    <div className="m-app">
      <DemoBar />
      <MHead
        title={title}
        onBack={onBack}
        right={
          s?.status === 'DRAFT' ? (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                toast('임시 저장되었습니다. 홈에서 이어서 작성할 수 있습니다.', 'success');
                nav('f-home');
              }}
            >
              임시 저장
            </button>
          ) : undefined
        }
      />
      <StepIndicator steps={WIZ_STEPS.map((x, i) => (i === 2 && sub ? sub : x))} current={STEP_IDX[step]} />
      <div className="m-scroll">
        <div className="m-body">{children}</div>
      </div>
      {foot && <div className="m-foot">{foot}</div>}
    </div>
  );
}

/** 라우트 파라미터로 세션을 찾고, 단계 진입 조건을 검사한다. */
export function useWizard(param: string | undefined, step: WizardStep) {
  const db = useDB();
  const { nav } = useRouter();
  const s = param ? db.sessions.find((x) => x.id === param) : undefined;
  useEffect(() => {
    if (step === 'capture' && !param) {
      const d = getDB().draftId;
      const exists = d && getDB().sessions.some((x) => x.id === d);
      nav('f-capture', exists ? d! : createDraft().id, { replace: true });
    }
  }, [param, step]); // eslint-disable-line
  let block: React.ReactNode = null;
  if (param && !s)
    block = <Empty icon={<LuCircleAlert size={26} />} title="교육을 찾을 수 없습니다" desc="삭제되었거나 데모 데이터가 초기화되었습니다." action={<button className="btn btn-dark" onClick={() => nav('f-home')}>홈으로</button>} />;
  else if (s && s.status !== 'DRAFT' && step !== 'share')
    block = (
      <Empty
        icon={<LuCheck size={26} />}
        title="이미 승인·발송된 교육입니다"
        desc="발송된 교육은 수정할 수 없습니다. 진행 현황에서 확인하세요."
        action={<button className="btn btn-dark" onClick={() => nav('f-session', s.id)}>진행 현황 보기</button>}
      />
    );
  else if (s) {
    const need: Partial<Record<WizardStep, [boolean, WizardStep, string]>> = {
      analysis: [s.photos.length > 0 && !!s.workChosen, 'capture', '사진과 작업 유형을 먼저 등록해 주세요.'],
      script: [!!s.hazardsConfirmedAt, 'analysis', '위험 분석 결과를 먼저 확인해 주세요.'],
      lang: [!!s.script, 'script', '교육 스크립트를 먼저 생성해 주세요.'],
      video: [s.languages.length > 0, 'lang', '번역 언어를 먼저 선택해 주세요.'],
      approve: [s.video.status === 'READY', 'video', '교육 영상을 먼저 생성해 주세요.'],
      share: [s.status !== 'DRAFT', 'approve', '최종 승인 후에만 근로자 링크가 열립니다.'],
    };
    const n = need[step];
    if (n && !n[0])
      block = <Empty icon={<LuInfo size={26} />} title="이전 단계를 먼저 완료해 주세요" desc={n[2]} action={<button className="btn btn-dark" onClick={() => nav(`f-${n[1]}` as any, s.id)}>이전 단계로 이동</button>} />;
  }
  return { s, block, db };
}

export const goStep = (nav: ReturnType<typeof useRouter>['nav'], s: TBMSession, step: WizardStep) => {
  if (ORDER.indexOf(step) > ORDER.indexOf(s.step)) updateSession(s.id, { step });
  nav(`f-${step}` as any, s.id);
};

// ───────────────────────── 1. 현장 촬영 ─────────────────────────
export function CaptureScreen({ param }: { param?: string }) {
  const { s, block } = useWizard(param, 'capture');
  const { nav } = useRouter();
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const rep = useRef<HTMLInputElement>(null);
  const [repIdx, setRepIdx] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const db = useDB();

  if (!param || !s) return <WizardFrame step="capture" title="현장 촬영" onBack={() => nav('f-home')}>{block ?? <div className="skeleton" style={{ height: 240 }} />}</WizardFrame>;
  if (block) return <WizardFrame s={s} step="capture" title="현장 촬영" onBack={() => nav('f-home')}>{block}</WizardFrame>;

  const analyzed = s.analysis.state === 'DONE';
  const invalidate = async () => {
    if (!analyzed) return true;
    const ok = await confirmDialog({ title: '분석 결과가 초기화됩니다', body: '사진이나 작업 유형을 바꾸면 위험 분석과 이후 단계를 다시 진행해야 합니다.', ok: '변경하기' });
    if (ok) updateSession(s.id, { analysis: { state: 'NONE', mode: 'DEMO' }, hazards: [], hazardsConfirmedAt: undefined, script: null, video: { status: 'NONE', durationSec: 30, scenes: [], simulated: true }, quiz: null, step: 'capture' });
    return ok;
  };

  const addFiles = async (files: FileList | null, replace: number | null) => {
    setErr('');
    if (!files || !files.length) return;
    const list = Array.from(files);
    const room = replace !== null ? 1 : 3 - s.photos.length;
    if (room <= 0) {
      setErr('사진은 최대 3장까지 등록할 수 있습니다. 기존 사진을 삭제하거나 교체해 주세요.');
      return;
    }
    if (!(await invalidate())) return;
    setLoading(true);
    const added: SitePhoto[] = [];
    const errors: string[] = [];
    for (const f of list.slice(0, room)) {
      if (!f.type.startsWith('image/')) {
        errors.push(`${f.name}: 이미지 파일(JPG, PNG)만 올릴 수 있습니다.`);
        continue;
      }
      if (f.size > MAX_PHOTO_BYTES) {
        errors.push(`${f.name}: 10MB 이하의 사진만 올릴 수 있습니다. (${(f.size / 1024 / 1024).toFixed(1)}MB)`);
        continue;
      }
      try {
        const c = await compressImage(f);
        added.push({ id: uid('ph'), src: c.src, name: f.name, size: f.size, width: c.width, height: c.height, createdAt: Date.now() });
      } catch {
        errors.push(`${f.name}: 이미지를 읽을 수 없습니다. HEIC 사진은 JPG로 변환해 주세요.`);
      }
    }
    if (list.length > room) errors.push(`최대 3장까지만 등록되어 ${list.length - room}장은 제외했습니다.`);
    setLoading(false);
    if (added.length) {
      const cur = getDB().sessions.find((x) => x.id === s.id)!;
      const photos = replace !== null ? cur.photos.map((p, i) => (i === replace ? added[0] : p)) : [...cur.photos, ...added];
      updateSession(s.id, { photos });
      toast(replace !== null ? '사진을 교체했습니다.' : `사진 ${added.length}장을 추가했습니다.`, 'success');
    }
    if (errors.length) {
      setErr(errors.join('\n'));
      toast(errors[0], 'error', 4500);
    }
  };

  const remove = async (i: number) => {
    const ok = await confirmDialog({ title: '사진을 삭제할까요?', body: '삭제한 사진은 되돌릴 수 없습니다.', ok: '삭제', danger: true });
    if (!ok || !(await invalidate())) return;
    updateSession(s.id, (x) => ({ photos: x.photos.filter((_, k) => k !== i) }));
  };

  const useDemo = async () => {
    setErr('');
    if (s.photos.length >= 3) return setErr('사진은 최대 3장까지 등록할 수 있습니다.');
    if (!(await invalidate())) return;
    updateSession(s.id, (x) => ({ photos: [...x.photos, { id: uid('ph'), src: 'demo:scaffold', name: '데모 현장 이미지', size: 0, createdAt: Date.now() }] }));
    toast('데모 현장 이미지를 추가했습니다.', 'success');
  };

  const pickWork = async (w: WorkTypeId) => {
    setErr('');
    if (w === s.workType && s.workChosen) return;
    if (!(await invalidate())) return;
    updateSession(s.id, { workType: w, workChosen: true, title: sessionTitle(w, s.floor) });
  };

  const start = () => {
    if (!s.photos.length) {
      setErr('현장 사진을 1장 이상 등록해 주세요.');
      toast('현장 사진을 1장 이상 등록해 주세요.', 'error');
      return;
    }
    if (!s.workChosen) {
      setErr('작업 유형을 선택해 주세요.');
      toast('작업 유형을 선택해 주세요.', 'error');
      return;
    }
    updateSession(s.id, { title: sessionTitle(s.workType, s.floor) });
    goStep(nav, s, 'analysis');
  };

  return (
    <WizardFrame
      s={s}
      step="capture"
      title="현장 촬영"
      onBack={() => nav('f-home')}
      foot={
        <button className="btn btn-primary btn-lg" onClick={start}>
          {analyzed ? '분석 결과 보기' : 'AI 위험 분석 시작'}
        </button>
      }
    >
      <div className="col gap-4">
        <h2 className="t-h2">작업 현장을 촬영해 주세요</h2>
        <p className="t-sm t-gray">위험 요소가 잘 보이도록 최대 3장까지 올릴 수 있어요. (JPG·PNG, 10MB 이하)</p>
      </div>

      <div className="photo-grid" aria-live="polite">
        {[0, 1, 2].map((i) => {
          const p = s.photos[i];
          return p ? (
            <div key={p.id} className="photo-slot" style={{ borderStyle: 'solid', borderColor: 'var(--line)' }}>
              <PhotoView photo={p} />
              <button className="x" onClick={() => remove(i)} aria-label={`사진 ${i + 1} 삭제`}>
                <LuX size={18} />
              </button>
              <button
                className="rep"
                onClick={() => {
                  setRepIdx(i);
                  rep.current?.click();
                }}
                aria-label={`사진 ${i + 1} 교체`}
              >
                교체
              </button>
            </div>
          ) : (
            <button key={i} className="photo-slot" onClick={() => gal.current?.click()} aria-label={`사진 ${i + 1} 추가`} disabled={loading}>
              <span className="col" style={{ alignItems: 'center', gap: 4 }}>
                <LuImagePlus size={24} />
                <span className="t-xs">{i === 0 ? '사진 추가' : `${i + 1}번째`}</span>
              </span>
            </button>
          );
        })}
      </div>
      {loading && <div className="t-sm t-gray">사진을 처리하는 중…</div>}
      <div className="row">
        <button className="btn btn-dark btn-md grow" onClick={() => cam.current?.click()} disabled={s.photos.length >= 3}>
          <LuCamera size={18} /> 카메라 촬영
        </button>
        <button className="btn btn-line btn-md grow" onClick={() => gal.current?.click()} disabled={s.photos.length >= 3}>
          <LuImage size={18} /> 갤러리
        </button>
      </div>
      <button className="btn btn-line btn-md" onClick={useDemo} disabled={s.photos.length >= 3}>
        데모 현장 이미지 사용
      </button>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (addFiles(e.target.files, null), (e.target.value = ''))} />
      <input ref={gal} type="file" accept="image/*" multiple hidden onChange={(e) => (addFiles(e.target.files, null), (e.target.value = ''))} />
      <input ref={rep} type="file" accept="image/*" hidden onChange={(e) => (addFiles(e.target.files, repIdx), (e.target.value = ''))} />
      {err && (
        <div className="notice notice-danger" role="alert" style={{ whiteSpace: 'pre-line' }}>
          <LuCircleAlert size={18} />
          <span>{err}</span>
        </div>
      )}

      <section className="col gap-8" aria-labelledby="wt">
        <h3 id="wt" className="t-h3">
          작업 유형
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }} role="radiogroup" aria-label="작업 유형">
          {WORK_TYPES.map((w) => (
            <button key={w.id} role="radio" aria-checked={s.workChosen && s.workType === w.id} className={`chip ${s.workChosen && s.workType === w.id ? 'on' : ''}`} style={{ justifyContent: 'center', borderRadius: 12 }} onClick={() => pickWork(w.id)}>
              {w.name.ko}
            </button>
          ))}
        </div>
      </section>
      <div className="field">
        <label htmlFor="floor">작업 위치 (층)</label>
        <select
          id="floor"
          className="select"
          value={s.floor ?? 0}
          onChange={(e) => {
            const f = Number(e.target.value) || null;
            updateSession(s.id, { floor: f, title: sessionTitle(s.workType, f) });
          }}
        >
          <option value={0}>층 정보 없음</option>
          {Array.from({ length: 30 }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {i + 1}층
            </option>
          ))}
        </select>
      </div>
      <div className="notice notice-info">
        <LuInfo size={18} />
        <span>
          분석 방식: <b>{db.settings.aiMode === 'CLAUDE' ? 'Claude 분석(베타)' : '데모 분석'}</b>
          {db.settings.aiMode === 'DEMO' && ' — 실제 AI 인식이 아닌 작업 유형별 예시 결과를 보여 줍니다.'} 사진은 이 브라우저에만 저장됩니다.
        </span>
      </div>
    </WizardFrame>
  );
}

// ───────────────────────── 2. 위험 분석 ─────────────────────────
export function AnalysisScreen({ param }: { param?: string }) {
  const { s, block, db } = useWizard(param, 'analysis');
  const { nav } = useRouter();
  const [stepI, setStepI] = useState(-1);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [photoI, setPhotoI] = useState(() => (param ? getDB().sessions.find((x) => x.id === param)?.hazards[0]?.photoIndex ?? 0 : 0));
  const [edit, setEdit] = useState<Hazard | 'new' | null>(null);
  const [drawFor, setDrawFor] = useState<string | null>(null);
  const started = useRef(false);

  const run = async (force?: 'DEMO') => {
    if (!s) return;
    setError('');
    setRunning(true);
    setStepI(0);
    try {
      const useClaude = force !== 'DEMO' && db.settings.aiMode === 'CLAUDE' && (await claudeAvailable());
      const res = useClaude ? await analyzeClaude(s.photos, s.workType, setStepI) : await analyzeDemo(s.photos, s.workType, setStepI);
      updateSession(s.id, {
        analysis: { state: 'DONE', mode: res.mode, at: Date.now(), note: res.note },
        hazards: res.hazards,
        hazardsConfirmedAt: undefined,
        script: null,
        video: { status: 'NONE', durationSec: 30, scenes: [], simulated: true },
        quiz: null,
      });
      setSel(res.hazards[0]?.id ?? null);
      setPhotoI(res.hazards[0]?.photoIndex ?? 0);
      if (!res.hazards.length) toast('발견된 위험 요소가 없습니다. 필요한 경우 직접 추가해 주세요.', 'info', 4500);
      else toast(`위험 요소 ${res.hazards.length}건을 찾았습니다.`, 'success');
    } catch (e: any) {
      setError(e?.message || '분석 중 오류가 발생했습니다.');
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (s && !block && s.analysis.state === 'NONE' && !started.current) {
      started.current = true;
      run();
    }
  }, [s?.id, block]); // eslint-disable-line

  if (!s || block) return <WizardFrame s={s} step="analysis" title="위험 분석" onBack={() => nav('f-capture', param)}>{block}</WizardFrame>;

  const hazards = sortHazards(s.hazards);
  const done = s.analysis.state === 'DONE' && !running;
  const setHaz = (fn: (h: Hazard[]) => Hazard[]) => updateSession(s.id, (x) => ({ hazards: fn(x.hazards), hazardsConfirmedAt: undefined, script: null, video: { status: 'NONE', durationSec: 30, scenes: [], simulated: true }, quiz: null }));
  const del = async (h: Hazard) => {
    const ok = await confirmDialog({ title: '위험 요소를 삭제할까요?', body: `${HAZARD_TYPES[h.type].ko} · ${h.where}`, ok: '삭제', danger: true });
    if (ok) {
      setHaz((hs) => hs.filter((x) => x.id !== h.id));
      toast('위험 요소를 삭제했습니다.');
    }
  };
  const review = (h: Hazard) => {
    updateSession(s.id, (x) => ({ hazards: x.hazards.map((y) => (y.id === h.id ? { ...y, reviewedAt: y.reviewedAt ? undefined : Date.now(), reviewedBy: y.reviewedAt ? undefined : x.foremanName } : y)) }));
    toast(h.reviewedAt ? '확인을 취소했습니다.' : '현장 확인으로 표시했습니다.', h.reviewedAt ? 'info' : 'success');
  };
  const confirmAll = () => {
    if (!s.hazards.length) {
      toast('위험 요소를 1개 이상 등록해 주세요.', 'error');
      return;
    }
    // 최종 확인: 반장이 결과 전체를 확인했다는 기록 (따로 확인하지 않은 항목도 이 시점에 확인 처리)
    const now = Date.now();
    updateSession(s.id, (x) => ({ hazardsConfirmedAt: now, hazards: x.hazards.map((y) => (y.reviewedAt ? y : { ...y, reviewedAt: now, reviewedBy: x.foremanName })) }));
    goStep(nav, s, 'script');
  };
  const reanalyze = async () => {
    const ok = await confirmDialog({ title: '다시 분석할까요?', body: '직접 수정·추가한 위험 요소가 모두 사라집니다.', ok: '다시 분석' });
    if (ok) run();
  };

  return (
    <WizardFrame
      s={s}
      step="analysis"
      title="위험 분석"
      onBack={() => nav('f-capture', s.id)}
      foot={
        done && !error ? (
          <button className="btn btn-primary btn-lg" onClick={confirmAll}>
            <LuCheck size={20} /> 위험 분석 결과 확인 완료
          </button>
        ) : undefined
      }
    >
      {(running || (s.analysis.state === 'NONE' && !error)) && (
        <div className="card col gap-16" aria-live="polite" aria-busy="true">
          <div className="col gap-4">
            <h2 className="t-h2">{db.settings.aiMode === 'CLAUDE' ? 'Claude가 사진을 분석하고 있어요' : '데모 분석을 진행하고 있어요'}</h2>
            <p className="t-sm t-gray">{workType(s.workType).name.ko} · 사진 {s.photos.length}장</p>
          </div>
          <div className="pbar">
            <i style={{ width: `${(Math.max(0, stepI) / ANALYSIS_STEPS.length) * 100}%` }} />
          </div>
          <div className="prog">
            {ANALYSIS_STEPS.map((l, i) => (
              <div key={l} className={`it ${i < stepI ? 'ok' : i === stepI ? 'on' : ''}`}>
                <span className="ic">{i < stepI ? <LuCheck size={16} /> : i === stepI ? <LuRefreshCw size={14} className="spin" /> : i + 1}</span>
                {l}
              </div>
            ))}
          </div>
        </div>
      )}
      {error && !running && (
        <div className="card col gap-12" role="alert">
          <div className="notice notice-danger">
            <LuCircleAlert size={18} />
            <span>{error}</span>
          </div>
          <div className="row">
            <button className="btn btn-dark grow" onClick={() => run()}>
              다시 시도
            </button>
            <button className="btn btn-line grow" onClick={() => run('DEMO')}>
              데모 분석으로 진행
            </button>
          </div>
        </div>
      )}
      {done && !error && (
        <>
          {s.analysis.mode === 'DEMO' ? (
            <div className="notice notice-demo">
              <LuInfo size={18} />
              <span>
                <b>데모 분석 결과</b> — 실제 AI가 사진을 인식한 결과가 아니라 작업 유형({workType(s.workType).name.ko})별 예시 위험입니다. 반장님이 직접 확인·수정해 주세요.
              </span>
            </div>
          ) : (
            <div className="notice notice-info">
              <LuSparkles size={18} />
              <span>
                <b>Claude 분석 결과</b> — AI는 틀릴 수 있습니다. 위치·위험도를 반드시 확인해 주세요.{s.analysis.note ? ` (${s.analysis.note})` : ''}
              </span>
            </div>
          )}
          {s.photos.length > 1 && (
            <div className="seg" role="tablist" aria-label="사진 선택">
              {s.photos.map((p, i) => (
                <button key={p.id} role="tab" aria-pressed={photoI === i} aria-selected={photoI === i} onClick={() => setPhotoI(i)}>
                  사진 {i + 1}
                </button>
              ))}
            </div>
          )}
          <PhotoStage
            photo={s.photos[photoI] ?? s.photos[0]}
            hazards={hazards.filter((h) => h.photoIndex === photoI)}
            all={hazards}
            sel={sel}
            onSel={(id) => {
              setSel(id);
              document.getElementById(`hz-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }}
            drawFor={drawFor}
            onDraw={(bbox) => {
              if (!drawFor) return;
              setHaz((hs) => hs.map((h) => (h.id === drawFor ? { ...h, bbox, photoIndex: photoI, edited: true } : h)));
              setDrawFor(null);
              toast('위치를 지정했습니다.', 'success');
            }}
            onCancelDraw={() => setDrawFor(null)}
          />
          {s.analysis.mode === 'DEMO' && s.photos.some((p) => p.src !== 'demo:scaffold') && (
            <p className="t-xs t-gray">사진 위 박스는 예시 위치입니다. 실제 위치와 다르면 ‘위치 지정’으로 직접 표시하세요.</p>
          )}
          <div className="row between">
            <h3 className="t-h3">위험 요소 {hazards.length}건</h3>
            <button className="btn btn-ghost btn-sm" onClick={reanalyze}>
              <LuRefreshCw size={16} /> 다시 분석
            </button>
          </div>
          {hazards.length === 0 && <Empty icon={<LuCircleAlert size={26} />} title="등록된 위험 요소가 없습니다" desc="‘위험 요소 추가’로 직접 등록해 주세요." />}
          {hazards.map((h, i) => (
            <article key={h.id} id={`hz-${h.id}`} className={`hz ${sel === h.id ? 'sel' : ''}`} onClick={() => setSel(h.id)}>
              <div className="row between">
                <div className="row gap-8">
                  <span className="num">{i + 1}</span>
                  <Badge tone={h.type === 'FALL' ? 'danger' : h.type === 'ENTRAPMENT' ? 'info' : 'gray'}>
                    {HAZARD_TYPES[h.type].ko} · {h.type}
                  </Badge>
                  <Badge tone={h.severity === 'HIGH' ? 'danger' : h.severity === 'MEDIUM' ? 'warn' : 'safe'}>위험도 {SEVERITY[h.severity].ko}</Badge>
                </div>
                <SourceBadge h={h} />
              </div>
              <div className="t-h3">{h.where}</div>
              <dl className="hz-dl">
                {h.evidence && (
                  <>
                    <dt>위험 원인</dt>
                    <dd>{h.evidence}</dd>
                  </>
                )}
                <dt>예상 사고</dt>
                <dd>
                  {HAZARD_TYPES[h.type].ko} · {HARM[h.type]}
                </dd>
              </dl>
              <div className={`hz-review ${h.reviewedAt ? 'ok' : ''}`}>
                {h.reviewedAt ? (
                  <>
                    <LuCheck size={15} /> 반장 확인 완료 · {h.reviewedBy ?? s.foremanName}
                  </>
                ) : (
                  <>
                    <LuInfo size={15} /> 반장 검토 전 — 현장에서 위치와 위험도를 확인해 주세요
                  </>
                )}
              </div>
              <div className="col gap-4">
                <span className="t-xs t-gray t-bold">권장 확인 사항</span>
                {h.actionIds.map((a) => (
                  <div key={a} className="row-top gap-8 t-sm">
                    <span className="act-id">{a}</span>
                    <span>{ACTIONS.find((x) => x.id === a)?.label}</span>
                  </div>
                ))}
              </div>
              <div className="row">
                <button className="btn btn-line btn-sm" onClick={(e) => (e.stopPropagation(), setEdit(h))}>
                  <LuPencil size={14} /> 수정
                </button>
                <button className="btn btn-line btn-sm" onClick={(e) => (e.stopPropagation(), setDrawFor(h.id), setSel(h.id), window.scrollTo?.(0, 0))}>
                  <LuCrosshair size={14} /> 위치 지정
                </button>
                <button className={`btn btn-sm ${h.reviewedAt ? 'btn-line' : 'btn-dark'}`} aria-pressed={!!h.reviewedAt} onClick={(e) => (e.stopPropagation(), review(h))}>
                  <LuCheck size={14} /> {h.reviewedAt ? '확인 취소' : '현장 확인'}
                </button>
                <span className="grow" />
                <button className="btn btn-ghost btn-sm" onClick={(e) => (e.stopPropagation(), del(h))} aria-label={`위험 요소 ${i + 1} 삭제`} style={{ color: 'var(--danger)' }}>
                  <LuTrash2 size={16} /> 삭제
                </button>
              </div>
            </article>
          ))}
          <button className="btn btn-line btn-md" onClick={() => setEdit('new')}>
            <LuPlus size={18} /> 위험 요소 추가
          </button>
        </>
      )}
      <HazardEditor
        open={!!edit}
        initial={edit === 'new' ? null : edit}
        onClose={() => setEdit(null)}
        onSave={(h) => {
          if (edit === 'new') {
            setHaz((hs) => [...hs, { ...h, photoIndex: photoI }]);
            setSel(h.id);
            toast('위험 요소를 추가했습니다. ‘위치 지정’으로 사진에 표시할 수 있어요.', 'success');
          } else {
            setHaz((hs) => hs.map((x) => (x.id === h.id ? h : x)));
            toast('위험 요소를 수정했습니다.', 'success');
          }
          setEdit(null);
        }}
      />
    </WizardFrame>
  );
}

function PhotoStage({ photo, hazards, all, sel, onSel, drawFor, onDraw, onCancelDraw }: { photo?: SitePhoto; hazards: Hazard[]; all: Hazard[]; sel: string | null; onSel: (id: string) => void; drawFor: string | null; onDraw: (b: BBox) => void; onCancelDraw: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const rel = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  useEffect(() => {
    if (!drawFor) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onCancelDraw();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [drawFor, onCancelDraw]);
  return (
    <div className="col gap-8">
      {drawFor && (
        <div className="notice notice-warn row between">
          <span>사진 위를 드래그해 위험 위치를 표시하세요.</span>
          <button className="btn btn-sm btn-line" onClick={onCancelDraw}>
            취소
          </button>
        </div>
      )}
      <div
        className="stage"
        ref={ref}
        style={{ cursor: drawFor ? 'crosshair' : 'default', aspectRatio: photo?.width && photo.height ? `${photo.width}/${photo.height}` : '4/3' }}
        onPointerDown={(e) => {
          if (!drawFor) return;
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          const p = rel(e);
          setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
        }}
        onPointerMove={(e) => drag && setDrag({ ...drag, ...((p) => ({ x1: p.x, y1: p.y }))(rel(e)) })}
        onPointerUp={() => {
          if (!drag) return;
          const b = { x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), width: Math.abs(drag.x1 - drag.x0), height: Math.abs(drag.y1 - drag.y0) };
          setDrag(null);
          if (b.width < 0.03 || b.height < 0.03) return toast('조금 더 크게 드래그해 주세요.', 'error');
          onDraw(b);
        }}
      >
        <PhotoView photo={photo} className="ph" />
        {hazards.map((h) =>
          h.bbox ? (
            <button
              key={h.id}
              className={`bbox sev-${h.severity} ${sel === h.id ? 'sel' : ''}`}
              style={{ left: `${h.bbox.x * 100}%`, top: `${h.bbox.y * 100}%`, width: `${h.bbox.width * 100}%`, height: `${h.bbox.height * 100}%`, pointerEvents: drawFor ? 'none' : 'auto' }}
              onClick={() => onSel(h.id)}
              aria-label={`위험 ${all.indexOf(h) + 1}: ${HAZARD_TYPES[h.type].ko}, ${h.where}, 위험도 ${SEVERITY[h.severity].ko}`}
            >
              <span className="tag">
                {all.indexOf(h) + 1}. {HAZARD_TYPES[h.type].ko}
              </span>
            </button>
          ) : null,
        )}
        {drag && <div className="draw-rect" style={{ left: `${Math.min(drag.x0, drag.x1) * 100}%`, top: `${Math.min(drag.y0, drag.y1) * 100}%`, width: `${Math.abs(drag.x1 - drag.x0) * 100}%`, height: `${Math.abs(drag.y1 - drag.y0) * 100}%` }} />}
      </div>
    </div>
  );
}

function HazardEditor({ open, initial, onClose, onSave }: { open: boolean; initial: Hazard | null; onClose: () => void; onSave: (h: Hazard) => void }) {
  const [type, setType] = useState<HazardType>('FALL');
  const [where, setWhere] = useState('');
  const [sev, setSev] = useState<Severity>('MEDIUM');
  const [acts, setActs] = useState<string[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!open) return;
    setType(initial?.type ?? 'FALL');
    setWhere(initial?.where ?? '');
    setSev(initial?.severity ?? 'MEDIUM');
    setActs(initial?.actionIds ?? genericTemplate('FALL').actionIds);
    setErr('');
  }, [open, initial]);
  const changeType = (t: HazardType) => {
    setType(t);
    setActs((a) => {
      const keep = a.filter((x) => ACTIONS.find((y) => y.id === x)?.hazardType === t);
      return keep.length ? keep : genericTemplate(t).actionIds;
    });
  };
  const save = () => {
    if (!where.trim()) return setErr('위치를 입력해 주세요.');
    if (!acts.length) return setErr('안전조치를 1개 이상 선택해 주세요.');
    const base: Hazard = initial ?? { id: uid('hz'), type, where: '', severity: sev, confidence: null, evidence: '반장이 현장에서 직접 확인한 위험입니다.', bbox: null, photoIndex: 0, actionIds: [], source: 'MANUAL' };
    const typeChanged = !!initial && initial.type !== type;
    onSave({
      ...base,
      type,
      where: where.trim().slice(0, 60),
      severity: sev,
      actionIds: acts,
      templateId: !initial || typeChanged ? genericTemplate(type).id : base.templateId,
      edited: !!initial,
      // 반장이 직접 추가·수정한 내용은 반장이 확인한 것이므로 검토 완료로 기록
      reviewedAt: Date.now(),
      reviewedBy: getDB().users.find((u) => u.role === 'FOREMAN')?.name,
    });
  };
  return (
    <Modal open={open} onClose={onClose} label={initial ? '위험 요소 수정' : '위험 요소 추가'}>
      <h2 className="t-h2">{initial ? '위험 요소 수정' : '위험 요소 추가'}</h2>
      <div className="field">
        <span className="label">위험 유형</span>
        <div className="seg" role="group" aria-label="위험 유형">
          {(Object.keys(HAZARD_TYPES) as HazardType[]).map((t) => (
            <button key={t} aria-pressed={type === t} onClick={() => changeType(t)}>
              {HAZARD_TYPES[t].ko}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor="hz-where">위치</label>
        <input id="hz-where" className="input" value={where} maxLength={60} onChange={(e) => setWhere(e.target.value)} placeholder="예: 3층 계단 옆 개구부" />
      </div>
      <div className="field">
        <span className="label">위험도</span>
        <div className="seg" role="group" aria-label="위험도">
          {(['HIGH', 'MEDIUM', 'LOW'] as Severity[]).map((v) => (
            <button key={v} aria-pressed={sev === v} onClick={() => setSev(v)}>
              {SEVERITY[v].ko}
            </button>
          ))}
        </div>
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>
          안전조치 (검증 라이브러리)
        </legend>
        {ACTIONS.filter((a) => a.hazardType === type).map((a) => (
          <label key={a.id} className="row-top gap-8" style={{ minHeight: 44, alignItems: 'center', cursor: 'pointer' }}>
            <input type="checkbox" checked={acts.includes(a.id)} onChange={(e) => setActs((x) => (e.target.checked ? [...x, a.id] : x.filter((y) => y !== a.id)))} style={{ width: 20, height: 20, accentColor: '#25221E' }} />
            <span className="act-id">{a.id}</span>
            <span className="t-sm">{a.label}</span>
          </label>
        ))}
      </fieldset>
      {initial && initial.type !== type && <p className="t-xs t-gray">유형을 바꾸면 근로자에게는 해당 유형의 기본 안내 문장이 표시됩니다.</p>}
      {err && (
        <div className="notice notice-danger" role="alert">
          {err}
        </div>
      )}
      <div className="acts">
        <button className="btn btn-line btn-md" onClick={onClose}>
          취소
        </button>
        <button className="btn btn-dark btn-md" onClick={save}>
          저장
        </button>
      </div>
    </Modal>
  );
}

