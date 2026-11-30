// 위험 조치 추적 — 반장 앱: 위험 요소별 조치 기록(담당자·내용·사진·완료 시각)과 현장 전체 조치 목록
import React, { useMemo, useRef, useState } from 'react';
import { LuCamera, LuCheck, LuClipboardCheck, LuHistory, LuImageOff, LuWrench } from 'react-icons/lu';
import { getDB, updateHazardFix, useDB } from '../../store';
import { Badge, Empty, MHead, Modal, toast, useRouter } from '../../ui/kit';
import { FIX_LABEL, FIX_ORDER, FIX_TONE, fixOf, fixRows, fixSummary, hazardLabel, sevLabel, type FixRow } from '../../services/fix';
import { compressImage, fmtDateTime, isSafeImageSrc, MAX_PHOTO_BYTES } from '../../lib/util';
import type { FixStatus, Hazard, TBMSession } from '../../types';
import { ForemanShell } from './Main';
import { SearchInput, SortSelect, matchQ } from '../../ui/ListTools';

const SITE = 'site-seoul2';
const foremanName = () => getDB().users.find((u) => u.role === 'FOREMAN')?.name ?? '반장';

export const FixBadge = ({ status }: { status: FixStatus }) => <Badge tone={FIX_TONE[status]}>{FIX_LABEL[status]}</Badge>;

/** 조치 사진: 직접 찍은 사진(dataURL) / 데모 예시 / 다른 기기에서 기록되어 사진이 동기화되지 않은 경우 */
export function FixPhoto({ src, h = 120 }: { src?: string; h?: number }) {
  if (!src) return null;
  if (src === 'demo:fix')
    return (
      <div className="fix-ph demo" style={{ height: h }} role="img" aria-label="데모 조치 사진 (예시 이미지)">
        <LuClipboardCheck size={22} />
        <span>데모 조치 사진</span>
      </div>
    );
  if (!isSafeImageSrc(src))
    return (
      <div className="fix-ph" style={{ height: h }} role="img" aria-label="사진을 표시할 수 없음">
        <LuImageOff size={20} />
        <span>다른 기기에서 등록한 사진 (동기화 제외)</span>
      </div>
    );
  return <img className="fix-ph" src={src} alt="조치 완료 사진" style={{ height: h }} />;
}

// ───────────────────────── 조치 기록 모달 ─────────────────────────
export function FixModal({ session, hazard, open, onClose }: { session: TBMSession; hazard: Hazard; open: boolean; onClose: () => void }) {
  const cur = fixOf(hazard);
  const db = useDB();
  const [status, setStatus] = useState<Exclude<FixStatus, 'RECHECK'>>(cur.status === 'RECHECK' ? 'IN_PROGRESS' : cur.status);
  const [assignee, setAssignee] = useState(cur.assignee ?? '');
  const [note, setNote] = useState(cur.note ?? '');
  const [photo, setPhoto] = useState<string | undefined>(cur.photo);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const names = useMemo(() => [foremanName(), ...db.workers.filter((w) => w.siteId === session.siteId).map((w) => w.name)], [db.workers, session.siteId]);

  const pick = async (e: { target: HTMLInputElement }) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/')) return setErr('이미지 파일(JPG, PNG)만 올릴 수 있습니다.');
    if (f.size > MAX_PHOTO_BYTES) return setErr(`10MB 이하의 사진만 올릴 수 있습니다. (${(f.size / 1024 / 1024).toFixed(1)}MB)`);
    setLoading(true);
    try {
      const c = await compressImage(f, 960, 0.7);
      setPhoto(c.src);
      setErr('');
    } catch {
      setErr('이미지를 읽을 수 없습니다. HEIC 사진은 JPG로 변환해 주세요.');
    }
    setLoading(false);
  };

  const save = () => {
    try {
      updateHazardFix(session.id, hazard.id, { kind: 'save', status, assignee, note, photo, by: foremanName() });
      toast(status === 'DONE' ? '조치 완료로 기록했습니다. 원청 확인을 기다립니다.' : `${FIX_LABEL[status]}(으)로 저장했습니다.`, 'success');
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const need = status === 'DONE';
  return (
    <Modal open={open} onClose={onClose} label="위험 조치 기록">
      <div className="col gap-4">
        <h2 className="t-h2 row gap-8">
          <LuWrench size={20} /> 위험 조치 기록
        </h2>
        <p className="t-sm t-gray">
          {hazardLabel(hazard)} · 위험도 {sevLabel(hazard)}
        </p>
      </div>
      {cur.status === 'RECHECK' && cur.recheckReason && (
        <div className="notice notice-danger" role="note">
          원청 재확인 요청: {cur.recheckReason}
        </div>
      )}
      {cur.requestedAt && cur.status !== 'DONE' && <div className="notice notice-warn">원청이 {fmtDateTime(cur.requestedAt)}에 조치를 요청했습니다.</div>}
      <div className="field">
        <span className="label">조치 상태</span>
        <div className="seg" role="group" aria-label="조치 상태">
          {(['TODO', 'IN_PROGRESS', 'DONE'] as const).map((v) => (
            <button key={v} aria-pressed={status === v} onClick={() => (setStatus(v), setErr(''))}>
              {FIX_LABEL[v]}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor="fx-who">조치 담당자{status !== 'TODO' && <em className="req"> *필수</em>}</label>
        <input id="fx-who" className="input" list="fx-names" value={assignee} maxLength={30} onChange={(e) => setAssignee(e.target.value)} placeholder="예: 김정호 반장" />
        <datalist id="fx-names">
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </div>
      <div className="field">
        <label htmlFor="fx-note">조치 내용{need && <em className="req"> *필수</em>}</label>
        <textarea id="fx-note" className="input" rows={3} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="예: 개구부 덮개 설치 및 안전난간 보강" />
      </div>
      <div className="field">
        <span className="label">조치 완료 사진{need && <em className="req"> *필수</em>}</span>
        {photo ? (
          <div className="col gap-8">
            <FixPhoto src={photo} h={150} />
            <div className="row">
              <button className="btn btn-line btn-sm grow" onClick={() => fileRef.current?.click()}>
                사진 바꾸기
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => setPhoto(undefined)}>
                사진 지우기
              </button>
            </div>
          </div>
        ) : (
          <button className="btn btn-line btn-md" onClick={() => fileRef.current?.click()} disabled={loading} aria-busy={loading || undefined}>
            <LuCamera size={18} /> {loading ? '사진 처리 중…' : '사진 촬영 · 업로드'}
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={pick} aria-label="조치 사진 파일" data-testid="fix-file" />
      </div>
      {cur.log.length > 0 && (
        <details className="fix-log">
          <summary>
            <LuHistory size={14} /> 변경 이력 {cur.log.length}건
          </summary>
          <ol>
            {[...cur.log].reverse().map((l, i) => (
              <li key={i}>
                <span className="t-num">{fmtDateTime(l.at)}</span> · {l.by} · {l.text}
              </li>
            ))}
          </ol>
        </details>
      )}
      {err && (
        <div className="notice notice-danger" role="alert">
          {err}
        </div>
      )}
      <div className="acts">
        <button className="btn btn-line btn-md" onClick={onClose}>
          취소
        </button>
        <button className="btn btn-dark btn-md" onClick={save} disabled={loading}>
          {status === 'DONE' ? '조치 완료 저장' : '저장'}
        </button>
      </div>
    </Modal>
  );
}

// ───────────────────────── 한 줄 카드 ─────────────────────────
function FixItem({ row, showSession, onOpen }: { row: FixRow; showSession?: boolean; onOpen: () => void }) {
  const { fix, h, s } = row;
  return (
    <button className="fix-item" data-fix={`${row.s.id}#${row.no}`} onClick={onOpen} aria-label={`${hazardLabel(h)} 조치 기록 열기, 현재 ${FIX_LABEL[fix.status]}`}>
      <div className="row between gap-8">
        <span className="t-bold" style={{ minWidth: 0 }}>
          {hazardLabel(h)}
        </span>
        <FixBadge status={fix.status} />
      </div>
      <div className="t-xs t-gray">
        위험도 {sevLabel(h)}
        {showSession ? ` · ${s.title} · ${s.date.slice(5).replace('-', '.')}` : ''}
        {fix.assignee ? ` · 담당 ${fix.assignee}` : ''}
      </div>
      {fix.status === 'DONE' && (
        <div className="t-xs" style={{ color: fix.reviewedAt ? 'var(--safe)' : 'var(--ink2)' }}>
          {fix.doneAt ? `완료 ${fmtDateTime(fix.doneAt)}` : ''}
          {fix.reviewedAt ? ` · 원청 최종 확인 (${fix.reviewer})` : ' · 원청 확인 대기'}
        </div>
      )}
      {fix.status === 'RECHECK' && fix.recheckReason && <div className="t-xs t-danger">재확인 사유: {fix.recheckReason}</div>}
      {fix.status !== 'DONE' && fix.requestedAt && <div className="t-xs" style={{ color: 'var(--orange-d, #b34d00)' }}>원청 조치 요청 {fmtDateTime(fix.requestedAt)}</div>}
    </button>
  );
}

/** 교육 상세 화면에 들어가는 위험 요소별 조치 목록 */
export function HazardFixList({ s }: { s: TBMSession }) {
  const db = useDB();
  const [open, setOpen] = useState<string | null>(null);
  if (s.status === 'DRAFT' || !s.hazards.length) return null;
  const rows = fixRows(db, [s]);
  const sum = fixSummary(rows);
  const target = s.hazards.find((h) => h.id === open);
  return (
    <section className="card col gap-8" aria-labelledby="fix-h">
      <div className="row between">
        <h3 id="fix-h" className="t-h3">
          위험 조치
        </h3>
        <span className="t-sm t-gray">
          완료 {sum.done}/{sum.total}
        </span>
      </div>
      <div className="col gap-8">
        {rows.map((r) => (
          <FixItem key={r.h.id} row={r} onOpen={() => setOpen(r.h.id)} />
        ))}
      </div>
      {target && <FixModal key={target.id + (target.fix?.updatedAt ?? 0)} session={s} hazard={target} open onClose={() => setOpen(null)} />}
    </section>
  );
}

// ───────────────────────── 현장 전체 조치 목록 (f-fixes) ─────────────────────────
export function FixesScreen({ param }: { param?: string }) {
  const db = useDB();
  const { back } = useRouter();
  const initial = (FIX_ORDER as string[]).includes(param ?? '') ? (param as FixStatus) : param === 'open' ? 'OPEN' : 'OPEN';
  const [st, setSt] = useState<FixStatus | 'OPEN' | 'ALL'>(initial);
  const [open, setOpen] = useState<{ s: string; h: string } | null>(null);
  const sessions = db.sessions.filter((s) => s.siteId === SITE && s.status !== 'DRAFT').sort((a, b) => b.createdAt - a.createdAt);
  const rows = fixRows(db, sessions);
  const sum = fixSummary(rows);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'status' | 'sev' | 'recent'>('status');
  const byStatus = (a: FixRow, b: FixRow) => FIX_ORDER.indexOf(a.fix.status === 'RECHECK' ? 'TODO' : a.fix.status) - FIX_ORDER.indexOf(b.fix.status === 'RECHECK' ? 'TODO' : b.fix.status) || (b.fix.status === 'RECHECK' ? 1 : 0) - (a.fix.status === 'RECHECK' ? 1 : 0);
  const shown = rows
    .filter((r) => (st === 'ALL' || (st === 'OPEN' ? r.fix.status !== 'DONE' : r.fix.status === st)) && matchQ(q, r.s.id, `${r.s.id}#${r.no}`, r.s.title, hazardLabel(r.h), r.fix.assignee, r.fix.note))
    // 기본: 재확인 필요 → 조치 전 → 진행 중 → 완료, 같은 상태는 위험도 높은 순
    .sort((a, b) => (sort === 'sev' ? sevRank(a.h) - sevRank(b.h) || byStatus(a, b) : sort === 'recent' ? (b.fix.updatedAt || b.s.createdAt) - (a.fix.updatedAt || a.s.createdAt) : byStatus(a, b) || sevRank(a.h) - sevRank(b.h)));
  const target = open ? db.sessions.find((x) => x.id === open.s) : undefined;
  const hz = target?.hazards.find((x) => x.id === open?.h);
  const chips: [typeof st, string, number][] = [
    ['OPEN', '미완료', sum.open],
    ['RECHECK', FIX_LABEL.RECHECK, sum.recheck],
    ['TODO', FIX_LABEL.TODO, sum.todo],
    ['IN_PROGRESS', FIX_LABEL.IN_PROGRESS, sum.progress],
    ['DONE', FIX_LABEL.DONE, sum.done],
    ['ALL', '전체', sum.total],
  ];
  return (
    <ForemanShell nav="home" head={<MHead title="위험 조치 현황" onBack={() => back({ name: 'f-home' })} />}>
      <div className="m-body">
        <p className="t-sm t-gray">승인된 교육의 위험 요소마다 조치 담당자·내용·완료 사진을 기록합니다. 조치 완료 후 원청 안전관리자가 최종 확인합니다.</p>
        <div className="row wrap gap-4" role="group" aria-label="조치 상태 필터">
          {chips.map(([k, l, n]) => (
            <button key={k} className={`chip ${st === k ? 'on' : ''}`} style={{ minHeight: 36, fontSize: 13 }} aria-pressed={st === k} onClick={() => setSt(k)}>
              {l} {n}
            </button>
          ))}
        </div>
        <div className="list-tools" data-testid="ffix-tools">
          <SearchInput value={q} onChange={setQ} placeholder="위험 요소·교육 ID·담당자 검색" label="위험 조치 검색" />
          <SortSelect
            value={sort}
            onChange={setSort}
            options={[
              ['status', '처리 필요 순'],
              ['sev', '위험도 높은 순'],
              ['recent', '최근 변경순'],
            ]}
          />
        </div>
        {shown.length === 0 ? (
          <Empty icon={<LuCheck size={26} />} title={q ? '검색 결과가 없습니다' : '해당 상태의 위험 조치가 없습니다'} />
        ) : (
          <div className="col gap-8">
            {shown.map((r) => (
              <FixItem key={r.s.id + r.h.id} row={r} showSession onOpen={() => setOpen({ s: r.s.id, h: r.h.id })} />
            ))}
          </div>
        )}
      </div>
      {target && hz && <FixModal key={hz.id + (hz.fix?.updatedAt ?? 0)} session={target} hazard={hz} open onClose={() => setOpen(null)} />}
    </ForemanShell>
  );
}
const sevRank = (h: Hazard) => ({ HIGH: 0, MEDIUM: 1, LOW: 2 })[h.severity];
