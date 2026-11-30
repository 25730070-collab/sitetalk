// 최종 승인 → 발송(QR·링크)
import React, { useMemo, useState } from 'react';
import { LuCircleCheck, LuCopy, LuShare2, LuSmartphone, LuShieldCheck, LuInfo, LuPencil, LuQrCode, LuChevronRight, LuMaximize2, LuDownload, LuRefreshCw, LuClock } from 'react-icons/lu';
import { approveAndDistribute, updateSession, getDB, reissueLink } from '../../store';
import { Badge, Btn, Flag, Modal, confirmDialog, toast, useBusy, useRouter, SyncDot } from '../../ui/kit';
import { WizardFrame, useWizard } from './Wizard';
import { ACTIONS, HAZARD_TYPES, SEVERITY, langInfo, t, workType } from '../../data/library';
import { buildQuiz, sortHazards } from '../../services/generator';
import { fmtDate, fmtDateTime, fmtTime } from '../../lib/util';
import { qrPath } from '../../lib/qr';
import { linkExpiry, linkVersion, workerParam, workerUrl } from '../../lib/link';
import { copyText, saveFile } from '../../services/platform';
import { useSyncState } from '../../services/sync';
import { PhotoView, StatusBadge } from '../common';
import type { TBMSession } from '../../types';

export function ApproveScreen({ param }: { param?: string }) {
  const { s, block, db } = useWizard(param, 'approve');
  const { nav } = useRouter();
  const [agree, setAgree] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [busy, run] = useBusy();
  const workers = s ? db.workers.filter((w) => w.siteId === s.siteId) : [];
  const quiz = useMemo(() => (s ? buildQuiz(s, db.settings.passMark) : null), [s?.hazards, s?.script, db.settings.passMark]); // eslint-disable-line

  // 대상 근로자 기본값: 선택 언어를 쓰는 근로자
  React.useEffect(() => {
    if (s && !block && s.status === 'DRAFT' && !s.targets.length) {
      const def = workers.filter((w) => s.languages.includes(w.lang)).map((w) => w.id);
      if (def.length) updateSession(s.id, { targets: def });
    }
  }, [s?.id, block]); // eslint-disable-line

  if (!s || block) return <WizardFrame s={s} step="approve" title="최종 확인" onBack={() => nav('f-video', param)}>{block}</WizardFrame>;
  const site = db.sites.find((x) => x.id === s.siteId)!;
  const foreman = db.users.find((u) => u.id === s.foremanId)!;
  const hz = sortHazards(s.hazards);
  const acts = s.script?.actions.map((l) => l.ref.split(':')[1]) ?? [];
  const toggleT = (id: string) => updateSession(s.id, (x) => ({ targets: x.targets.includes(id) ? x.targets.filter((y) => y !== id) : [...x.targets, id] }));
  const allOn = workers.every((w) => s.targets.includes(w.id));

  const approve = () =>
    run(async () => {
      if (!s.targets.length) return toast('교육 대상 근로자를 1명 이상 선택해 주세요.', 'error');
      if (!agree) return toast('승인 확인란에 체크해 주세요.', 'error');
      const ok = await confirmDialog({
        title: '최종 승인하고 발송할까요?',
        body: (
          <>
            근로자 {s.targets.length}명에게 교육 링크(QR)가 열립니다.
            <br />
            승인 후에는 교육 내용을 수정할 수 없습니다.
          </>
        ),
        ok: '승인 및 발송',
      });
      if (!ok) return;
      try {
        updateSession(s.id, { quiz: buildQuiz(getDB().sessions.find((x) => x.id === s.id)!, getDB().settings.passMark) });
        approveAndDistribute(s.id);
        toast('최종 승인되었습니다. 근로자 링크가 생성되었습니다.', 'success');
        nav('f-share', s.id, { replace: true });
      } catch (e: any) {
        toast(e?.message || '승인 처리 중 오류가 발생했습니다.', 'error', 5000);
      }
    });

  const editLinks: [string, any][] = [
    ['사진 · 작업 유형', 'f-capture'],
    ['위험 분석 결과', 'f-analysis'],
    ['교육 스크립트', 'f-script'],
    ['번역 언어', 'f-lang'],
    ['교육 영상', 'f-video'],
  ];

  return (
    <WizardFrame
      s={s}
      step="approve"
      title="최종 확인"
      onBack={() => nav('f-video', s.id)}
      foot={
        <div className="col grow gap-8">
          <div className="row">
            <button className="btn btn-line btn-md grow" onClick={() => setEditOpen(true)}>
              <LuPencil size={16} /> 수정하기
            </button>
            <button
              className="btn btn-line btn-md grow"
              onClick={() => {
                toast('임시 저장되었습니다. 아직 근로자에게 발송되지 않았습니다.', 'success');
                nav('f-home');
              }}
            >
              임시 저장
            </button>
          </div>
          <Btn className="btn-primary btn-lg" busy={busy} onClick={approve} disabled={!agree || !s.targets.length}>
            <LuShieldCheck size={20} /> 최종 승인 및 발송
          </Btn>
        </div>
      }
    >
      <div className="col gap-4">
        <h2 className="t-h2">교육 내용을 최종 확인해 주세요.</h2>
        <p className="t-sm t-gray">승인 전에는 근로자 링크와 QR이 만들어지지 않습니다.</p>
      </div>

      <section className="card list" style={{ padding: '4px 16px' }} aria-label="교육 정보">
        <div className="sum-row">
          <span className="k">교육 ID</span>
          <span className="v mono t-num">{s.id}</span>
        </div>
        <div className="sum-row">
          <span className="k">현장</span>
          <span className="v">{site.name}</span>
        </div>
        <div className="sum-row">
          <span className="k">작업</span>
          <span className="v">
            {s.title || workType(s.workType).name.ko} · {fmtDate(s.date)}
          </span>
        </div>
        <div className="sum-row">
          <span className="k">사진</span>
          <span className="v row gap-8">
            {s.photos.map((p) => (
              <span key={p.id} style={{ width: 56, height: 42, borderRadius: 6, overflow: 'hidden', display: 'block', background: '#222' }}>
                <PhotoView photo={p} className="ph" />
              </span>
            ))}
          </span>
        </div>
        <div className="sum-row">
          <span className="k">위험 요소</span>
          <span className="v col gap-4">
            {hz.map((h) => (
              <span key={h.id} className="row gap-8 wrap">
                <Badge tone={h.severity === 'HIGH' ? 'danger' : h.severity === 'MEDIUM' ? 'warn' : 'safe'}>
                  {HAZARD_TYPES[h.type].ko} · {SEVERITY[h.severity].ko}
                </Badge>
                <span>{h.where}</span>
              </span>
            ))}
            <span className="t-xs t-gray">{s.analysis.mode === 'DEMO' ? '데모 분석 결과 + 반장 확인' : 'Claude 분석 + 반장 확인'}</span>
          </span>
        </div>
        <div className="sum-row">
          <span className="k">안전조치</span>
          <span className="v col gap-4">
            {acts.map((a) => (
              <span key={a} className="row-top gap-8">
                <span className="act-id">{a}</span>
                <span className="t-sm">{ACTIONS.find((x) => x.id === a)?.label}</span>
              </span>
            ))}
          </span>
        </div>
        <div className="sum-row">
          <span className="k">언어</span>
          <span className="v row gap-8 wrap">
            {s.languages.map((l) => (
              <span key={l} className="row gap-4">
                <Flag lang={l} small /> {langInfo(l).name}
              </span>
            ))}
            <Badge tone="warn">샘플 번역</Badge>
          </span>
        </div>
        <div className="sum-row">
          <span className="k">영상</span>
          <span className="v">
            30초 · 장면 {s.video.scenes.length}개 <Badge tone="line">시뮬레이션</Badge>
          </span>
        </div>
        <div className="sum-row">
          <span className="k">퀴즈</span>
          <span className="v col gap-4">
            {quiz?.questions.map((q, i) => (
              <span key={q.id} className="t-sm">
                {i + 1}. {q.kind === 'OX' ? '[O/X] ' : '[그림] '}
                {q.prompt.ko}
              </span>
            ))}
            <span className="t-xs t-gray">통과 기준 {db.settings.passMark}/3 이상 · 설정에서 변경</span>
          </span>
        </div>
      </section>

      <section className="col gap-8" aria-labelledby="tg">
        <div className="row between">
          <h3 id="tg" className="t-h3">
            교육 대상 근로자 <span className="t-gray">{s.targets.length}명</span>
          </h3>
          <button className="btn btn-ghost btn-sm" onClick={() => updateSession(s.id, { targets: allOn ? [] : workers.map((w) => w.id) })}>
            {allOn ? '전체 해제' : '전체 선택'}
          </button>
        </div>
        <div className="card list" style={{ padding: '0 14px' }}>
          {workers.map((w) => {
            const fallback = !s.languages.includes(w.lang);
            return (
              <label key={w.id} className="ck" style={{ padding: '6px 0' }}>
                <input type="checkbox" checked={s.targets.includes(w.id)} onChange={() => toggleT(w.id)} />
                <Flag lang={w.lang} small />
                <span className="grow col gap-4" style={{ gap: 0 }}>
                  <span className="t-bold">{w.name}</span>
                  <span className="t-xs t-gray">
                    {w.trade} · {langInfo(w.lang).name}
                    {fallback && ` → ${langInfo(s.languages[0]).name}로 수신`}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </section>

      <label className="ck card" style={{ padding: '8px 14px' }}>
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span className="t-sm">
          위험 요소·안전조치·번역(샘플)을 확인했으며, <b>{foreman.name} {foreman.title}</b> 명의로 교육을 승인합니다.
        </span>
      </label>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} label="수정할 단계 선택">
        <h2 className="t-h2">어느 단계를 수정할까요?</h2>
        <div className="list card" style={{ padding: 0 }}>
          {editLinks.map(([label, r]) => (
            <button
              key={r}
              className="row between"
              style={{ minHeight: 52, padding: '0 16px', border: 0, background: 'transparent', width: '100%' }}
              onClick={() => {
                setEditOpen(false);
                nav(r, s.id);
              }}
            >
              <span className="t-bold">{label}</span>
              <LuChevronRight size={18} />
            </button>
          ))}
        </div>
        <p className="t-xs t-gray">앞 단계를 바꾸면 이후 단계(스크립트·영상)를 다시 확인해야 할 수 있습니다.</p>
        <div className="acts">
          <button className="btn btn-line btn-md" onClick={() => setEditOpen(false)}>
            닫기
          </button>
        </div>
      </Modal>
    </WizardFrame>
  );
}

// ───────────────────────── 5. 발송 (QR · 링크) ─────────────────────────
/** QR을 PNG로 그린다 (교육 ID · 유효기간 표기 포함, 인쇄·단체방 공유용) */
async function qrPng(text: string, s: TBMSession): Promise<Blob> {
  const q = qrPath(text);
  const px = 12; // 모듈당 픽셀
  const qs = q.size * px;
  const pad = 48;
  const W = qs + pad * 2;
  const H = qs + pad * 2 + 120;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  g.save();
  g.translate(pad, pad);
  g.scale(px, px);
  g.fillStyle = '#25221E';
  g.fill(new Path2D(q.d));
  g.restore();
  g.fillStyle = '#25221E';
  g.textAlign = 'center';
  g.font = '700 30px system-ui, sans-serif';
  g.fillText(`SITETALK · ${s.id}`, W / 2, qs + pad * 2 + 24);
  g.font = '500 24px system-ui, sans-serif';
  g.fillText(s.title, W / 2, qs + pad * 2 + 62);
  g.fillStyle = '#6b655d';
  g.font = '400 20px system-ui, sans-serif';
  g.fillText(`유효기간 ${fmtDateTime(linkExpiry(s))}까지`, W / 2, qs + pad * 2 + 96);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG 변환 실패'))), 'image/png'));
}
export function QrCode({ text, size = 220, label }: { text: string; size?: number; label: string }) {
  const q = useMemo(() => {
    try {
      return qrPath(text);
    } catch {
      return null;
    }
  }, [text]);
  if (!q) return <div className="notice notice-danger">QR 코드를 만들 수 없습니다. 링크를 복사해 전달해 주세요.</div>;
  return (
    <svg viewBox={`0 0 ${q.size} ${q.size}`} width={size} height={size} role="img" aria-label={label} shapeRendering="crispEdges" data-qr={text}>
      <rect width={q.size} height={q.size} fill="#fff" />
      <path d={q.d} fill="#25221E" />
    </svg>
  );
}

export function ShareScreen({ param }: { param?: string }) {
  const { s, block, db } = useWizard(param, 'share');
  const { nav } = useRouter();
  const sync = useSyncState();
  const [bigQr, setBigQr] = useState(false);
  if (!s || block) return <WizardFrame s={s} step="share" title="발송" onBack={() => nav('f-home')}>{block}</WizardFrame>;
  const url = workerUrl(s);
  const recs = db.records.filter((r) => r.sessionId === s.id);
  const exp = linkExpiry(s);
  const expired = Date.now() > exp;
  const left = exp - Date.now();
  const leftLabel = expired ? '만료됨' : left >= 3600_000 ? `${Math.floor(left / 3600_000)}시간 ${Math.floor((left % 3600_000) / 60000)}분 남음` : `${Math.max(1, Math.floor(left / 60000))}분 남음`;
  const reissue = async () => {
    const ok = await confirmDialog({
      title: '근로자 링크를 다시 발급할까요?',
      body: '새 QR·링크는 지금부터 24시간 동안 열립니다. 이전 링크는 이 기기와 동기화 서버 기준으로 사용할 수 없게 됩니다. 이미 남은 교육 기록은 그대로 유지됩니다.',
      ok: '재발급',
    });
    if (!ok) return;
    try {
      reissueLink(s.id);
      toast('링크를 재발급했습니다. 새 QR을 다시 공유해 주세요.', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };
  const savePng = async () => {
    try {
      const r = await saveFile(`SITETALK_QR_${s.id}_v${linkVersion(s)}.png`, await qrPng(url, s));
      toast(r.ok ? 'QR 이미지를 저장했습니다.' : r.reason, r.ok ? 'success' : 'error', r.ok ? 2600 : 5000);
    } catch {
      toast('QR 이미지를 만들지 못했습니다. 링크를 복사해 전달해 주세요.', 'error');
    }
  };
  const done = recs.filter((r) => r.status === 'DONE').length;
  const copy = async () => {
    const ok = await copyText(url);
    toast(ok ? '근로자 링크를 복사했습니다.' : '복사하지 못했습니다. 링크를 길게 눌러 직접 복사해 주세요.', ok ? 'success' : 'error');
  };
  const share = async () => {
    const nv: any = navigator;
    if (nv.share) {
      try {
        await nv.share({ title: 'SITETALK 오늘의 안전교육', text: `${s.title} 안전교육`, url });
        toast('공유 창을 열었습니다.', 'success');
        return;
      } catch (e: any) {
        if (e?.name === 'AbortError') return;
      }
    }
    await copy();
  };
  return (
    <WizardFrame s={s} step="share" title="교육 발송" onBack={() => nav('f-home')} foot={
      <div className="row grow">
        <button className="btn btn-line btn-lg grow" onClick={() => nav('f-home')}>
          홈으로
        </button>
        <button className="btn btn-dark btn-lg grow" onClick={() => nav('f-session', s.id)}>
          진행 현황
        </button>
      </div>
    }>
      <div className="notice notice-safe" role="status">
        <LuCircleCheck size={20} />
        <span>
          <b>최종 승인 완료</b> · {s.approval?.approverName} {s.approval?.approverTitle} · {fmtDateTime(s.approval?.approvedAt)}
          <br />
          근로자 교육 링크가 열렸습니다.
        </span>
      </div>
      <div className={`qr-box ${expired ? 'expired' : ''}`}>
        <button className="qr-btn" onClick={() => setBigQr(true)} aria-label="QR 크게 보기" disabled={expired}>
          <QrCode text={url} label={`${s.id} 근로자 교육 QR 코드`} />
        </button>
        <div className="mono t-sm t-bold">{s.id}</div>
        <div className={`row gap-4 t-sm ${expired ? 't-danger' : ''}`} data-link-exp>
          <LuClock size={14} /> 유효기간 {fmtDateTime(exp)}까지 · {leftLabel}
          {linkVersion(s) > 1 && <Badge tone="line">재발급 {linkVersion(s) - 1}회</Badge>}
        </div>
        <p className="t-xs t-gray" style={{ textAlign: 'center' }}>
          {expired ? '링크가 만료되어 근로자가 교육을 열 수 없습니다. 재발급해 주세요.' : '근로자가 휴대폰 카메라로 QR을 스캔하면 교육이 시작됩니다.'}
        </p>
        <div className="row" style={{ width: '100%' }}>
          <button className="btn btn-line btn-sm grow" onClick={() => setBigQr(true)} disabled={expired}>
            <LuMaximize2 size={14} /> 크게 보기
          </button>
          <button className="btn btn-line btn-sm grow" onClick={savePng} disabled={expired}>
            <LuDownload size={14} /> PNG 저장
          </button>
          <button className={`btn btn-sm grow ${expired ? 'btn-dark' : 'btn-line'}`} onClick={reissue}>
            <LuRefreshCw size={14} /> 링크 재발급
          </button>
        </div>
      </div>
      <Modal open={bigQr} onClose={() => setBigQr(false)} wide label="QR 크게 보기">
        <div className="col gap-8" style={{ alignItems: 'center' }}>
          <h2 className="t-h2">{s.title}</h2>
          <div className="qr-big">
            <QrCode text={url} size={420} label={`${s.id} 근로자 교육 QR 코드 (크게)`} />
          </div>
          <div className="mono t-body t-bold">{s.id}</div>
          <p className="t-sm t-gray">휴대폰 카메라로 스캔하세요 · 유효기간 {fmtDateTime(exp)}까지</p>
        </div>
        <div className="acts">
          <button className="btn btn-line btn-md" onClick={savePng}>
            <LuDownload size={16} /> PNG 저장
          </button>
          <button className="btn btn-dark btn-md" onClick={() => setBigQr(false)}>
            닫기
          </button>
        </div>
      </Modal>
      <div className="linkbox">
        <code title={url}>{url}</code>
        <button className="btn btn-dark btn-sm" onClick={copy}>
          <LuCopy size={14} /> 복사
        </button>
      </div>
      <div className="row">
        <button className="btn btn-line btn-md grow" onClick={share}>
          <LuShare2 size={16} /> 공유
        </button>
        <button className="btn btn-primary btn-md grow" onClick={() => nav('w', workerParam(s))}>
          <LuSmartphone size={16} /> 근로자 화면 (시연)
        </button>
      </div>
      <div className="notice notice-info">
        <LuInfo size={18} />
        <span>
          문자·카카오톡 자동 발송은 데모에 연결되어 있지 않습니다. QR을 보여 주거나 링크를 단체방에 공유해 전달하세요. 링크 유효기간은 링크 안에 담겨 어느 기기에서나 지켜지지만, 재발급 이전 링크 차단은 이 기기와 동기화 서버를 거칠 때만 적용됩니다(서버 없이 다른 기기에서 열면 만료 시각까지는 열림).
          {sync === 'on' ? ' 다른 기기에서 완료한 결과도 실시간으로 반영됩니다.' : ' 현재는 이 브라우저 안에서 진행한 결과만 반영됩니다.'}
        </span>
      </div>
      <section className="col gap-8">
        <div className="row between">
          <h3 className="t-h3">
            대상 근로자 <span className="t-gray">{recs.length}명</span>
          </h3>
          <span className="row gap-8 t-sm">
            <SyncDot /> 완료 {done}/{recs.length}
          </span>
        </div>
        <div className="card list" style={{ padding: '0 14px' }}>
          {recs.map((r) => (
            <div key={r.id} className="row" style={{ minHeight: 52 }}>
              <Flag lang={r.lang} small />
              <span className="grow t-bold">{r.workerName}</span>
              <span className="t-xs t-gray">{r.openedAt ? `열람 ${fmtTime(r.openedAt)}` : '미열람'}</span>
              <StatusBadge status={r.status} />
            </div>
          ))}
        </div>
      </section>
    </WizardFrame>
  );
}
