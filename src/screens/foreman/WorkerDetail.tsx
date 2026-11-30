// 근로자 상세 진행 현황 — 한 교육에서 근로자 한 명이 어디까지 했는지 기록 그대로 보여준다
import React from 'react';
import { LuBellRing, LuCheck, LuCircle, LuX } from 'react-icons/lu';
import { useDB } from '../../store';
import { Badge, Flag, Modal } from '../../ui/kit';
import { SignatureThumb, StatusBadge } from '../common';
import { langInfo } from '../../data/library';
import { fmtDateTime } from '../../lib/util';
import type { TBMSession } from '../../types';

export function WorkerDetail({ s, workerId, onClose }: { s: TBMSession; workerId: string; onClose: () => void }) {
  const db = useDB();
  const w = db.workers.find((x) => x.id === workerId);
  const r = db.records.find((x) => x.sessionId === s.id && x.workerId === workerId);
  if (!w) return null;
  const qs = s.quiz?.questions ?? [];
  const passMark = s.quiz?.passMark ?? db.settings.passMark;
  const steps: { label: string; at?: number; done: boolean; note?: string }[] = [
    { label: '교육 링크 열람', at: r?.openedAt, done: !!r?.openedAt },
    { label: '영상 시청 시작', at: r?.videoStartedAt, done: !!r?.videoStartedAt },
    { label: '영상 시청 완료', at: r?.watchedAt, done: !!r?.watched },
    {
      label: '이해도 퀴즈',
      at: r?.attempts.length ? r.attempts[r.attempts.length - 1].at : undefined,
      done: !!r?.attempts.some((a) => a.passed),
      note: r?.attempts.length ? `${r.attempts.length}회 응시 · 최근 ${r.attempts[r.attempts.length - 1].score}/${qs.length || 3}` : undefined,
    },
    { label: '전자서명', at: r?.signature?.signedAt, done: !!r?.signature },
    { label: '이수 완료', at: r?.completedAt, done: r?.status === 'DONE' },
  ];
  return (
    <Modal open onClose={onClose} label={`${w.name} 상세 진행 현황`}>
      <div className="row between gap-8">
        <div className="col gap-4" style={{ minWidth: 0 }}>
          <h2 className="t-h2 row gap-8">
            <Flag lang={r?.lang ?? w.lang} small /> {w.name}
          </h2>
          <span className="t-sm t-gray">
            {w.nationality} · {w.trade} · 교육 언어 {langInfo(r?.lang ?? w.lang).name}
          </span>
          <span className="t-xs t-gray">연락처 {w.phone} (데모 · 마스킹)</span>
        </div>
        <StatusBadge status={r?.status ?? 'NOT_STARTED'} />
      </div>
      <div className="t-xs t-gray mono">
        {s.id} · {s.title}
      </div>
      {r?.retrainRequestedAt && r.status === 'RETRAIN' && (
        <div className="notice notice-danger">
          <LuBellRing size={16} />
          <span>원청 안전관리자가 {fmtDateTime(r.retrainRequestedAt)}에 재교육을 요청했습니다. 근로자가 같은 링크로 퀴즈를 다시 풀면 기록이 갱신됩니다.</span>
        </div>
      )}
      {!r && <div className="notice notice-warn">아직 교육 링크를 열지 않았습니다. QR·링크를 다시 안내해 주세요.</div>}
      <ol className="wd-steps" aria-label="진행 단계">
        {steps.map((st) => (
          <li key={st.label} className={st.done ? 'done' : ''}>
            <span className="ic" aria-hidden>
              {st.done ? <LuCheck size={14} /> : <LuCircle size={10} />}
            </span>
            <span className="grow">
              {st.label}
              {st.note && <span className="t-xs t-gray"> · {st.note}</span>}
            </span>
            <span className="t-xs t-num t-gray">{st.at ? fmtDateTime(st.at) : st.done ? '' : '미진행'}</span>
          </li>
        ))}
      </ol>
      {r && r.attempts.length > 0 && (
        <section className="col gap-8" aria-label="퀴즈 응시 기록">
          <h3 className="t-h3">퀴즈 응시 기록</h3>
          {r.attempts.map((a, i) => (
            <div key={a.id} className="wd-attempt">
              <div className="row between">
                <span className="t-bold">
                  {i + 1}차 · {a.score}/{a.correct.length}
                </span>
                <span className="row gap-8">
                  <Badge tone={a.passed ? 'safe' : 'danger'}>{a.passed ? '통과' : `미통과 (기준 ${passMark})`}</Badge>
                  <span className="t-xs t-gray t-num">{fmtDateTime(a.at)}</span>
                </span>
              </div>
              <ul>
                {a.correct.map((c, k) => (
                  <li key={k} className={c ? 'ok' : 'ng'}>
                    {c ? <LuCheck size={13} aria-label="정답" /> : <LuX size={13} aria-label="오답" />} {qs[k]?.prompt.ko ?? `${k + 1}번 문항`}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
      {r?.signature && (
        <div className="row between">
          <span className="t-sm">서명 {fmtDateTime(r.signature.signedAt)}</span>
          <SignatureThumb rec={r} h={36} />
        </div>
      )}
      {r?.origin === 'remote' && <p className="t-xs t-gray">다른 기기(근로자 휴대폰)에서 기록되어 동기화된 결과입니다.</p>}
      <div className="acts">
        <button className="btn btn-dark btn-md" onClick={onClose}>
          닫기
        </button>
      </div>
    </Modal>
  );
}
