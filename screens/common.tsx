import React, { useEffect, useState } from 'react';
import { LuDownload, LuFileText, LuImageOff } from 'react-icons/lu';
import type { EducationRecord, RecordStatus, SitePhoto, TBMSession } from '../types';
import { useDB } from '../store';
import { reportPdf, type ReportVariant } from '../lib/report';
import { saveFile } from '../services/platform';
import { Badge, Btn, Modal, toast, useBusy } from '../ui/kit';
import { DemoSitePhoto } from '../ui/Art';
import { STATUS_LABEL, STATUS_TONE } from '../services/generator';
import { isSafeImageSrc } from '../lib/util';
import { drawSeedSignature } from '../lib/report';

export function PhotoView({ photo, className }: { photo?: SitePhoto; className?: string }) {
  if (!photo) return null;
  if (photo.src === 'demo:scaffold') return <DemoSitePhoto className={className ?? 'ph'} />;
  if (!isSafeImageSrc(photo.src))
    return (
      <div className="empty" style={{ aspectRatio: '4/3', background: '#2b2824', color: '#ccc', justifyContent: 'center' }}>
        <LuImageOff size={28} />
        <span className="t-sm">사진을 표시할 수 없습니다 (다른 기기 촬영 또는 저장공간 정리)</span>
      </div>
    );
  return <img src={photo.src} alt={photo.name} className={className} />;
}

export const StatusBadge = ({ status }: { status: RecordStatus }) => <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>;

export function Meter({ value, tone = 'safe' }: { value: number; tone?: 'safe' | 'orange' }) {
  return (
    <div className="meter" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={`${value}%`}>
      <i style={{ width: `${value}%`, background: tone === 'orange' ? 'var(--orange)' : undefined }} />
    </div>
  );
}

export function SignatureThumb({ rec, h = 36 }: { rec: EducationRecord; h?: number }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const src = rec.signature?.dataUrl;
  useEffect(() => {
    if (src?.startsWith('seed:') && ref.current) {
      const c = ref.current;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, c.width, c.height);
      drawSeedSignature(ctx, src, 0, 0, c.width, c.height);
    }
  }, [src]);
  if (!src) return <span className="t-xs t-gray">미서명</span>;
  if (src.startsWith('seed:')) return <canvas ref={ref} width={h * 3} height={h} style={{ height: h, width: h * 3 }} aria-label={`${rec.workerName} 서명`} />;
  if (!isSafeImageSrc(src)) return <span className="t-xs t-gray">서명</span>;
  return <img src={src} alt={`${rec.workerName} 서명`} style={{ height: h, width: 'auto', maxWidth: h * 4 }} />;
}

/** PDF 미리보기 + 다운로드 */
export function ReportModal({ session, variant, open, onClose }: { session: TBMSession | null; variant: ReportVariant; open: boolean; onClose: () => void }) {
  const db = useDB();
  const [state, setState] = useState<{ previews: string[]; blob: Blob; filename: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, run] = useBusy();
  const records = session ? db.records.filter((r) => r.sessionId === session.id) : [];
  const site = session ? db.sites.find((s) => s.id === session.siteId) : undefined;
  const sig = records.map((r) => `${r.id}:${r.updatedAt}`).join('|');

  useEffect(() => {
    if (!open || !session || !site) return;
    let alive = true;
    setState(null);
    setErr('');
    reportPdf({ session, records, workers: db.workers, site, variant })
      .then((r) => alive && setState(r))
      .catch(() => alive && setErr('문서를 만드는 중 오류가 발생했습니다. 다시 시도해 주세요.'));
    return () => {
      alive = false;
    };
  }, [open, session?.id, sig, variant]); // eslint-disable-line

  const save = () =>
    run(async () => {
      if (!state) return;
      const r = await saveFile(state.filename, state.blob);
      if (r.ok) toast('PDF를 저장했습니다.', 'success');
      else toast(r.reason, 'error', 5000);
    });

  return (
    <Modal open={open} onClose={onClose} wide label={variant === 'TBM' ? 'TBM 일지 PDF' : '리포트 PDF'}>
      <div className="row between">
        <div className="col gap-4">
          <h2 className="t-h2 row gap-8">
            <LuFileText size={22} /> {variant === 'TBM' ? 'TBM 일지' : '안전교육 결과 보고서'} PDF
          </h2>
          <p className="t-sm t-gray">
            {session?.id} · A4 {state ? `${state.previews.length}쪽` : ''} · 현재 이수 현황이 실시간으로 반영됩니다
          </p>
        </div>
      </div>
      {err && <div className="notice notice-danger">{err}</div>}
      <div className="pdf-prev" aria-busy={!state}>
        {!state && !err && <div className="skeleton" style={{ aspectRatio: '1240/1754', width: '100%' }} />}
        {state?.previews.map((p, i) => <img key={i} src={p} alt={`PDF ${i + 1}쪽 미리보기`} />)}
      </div>
      <div className="acts">
        <button className="btn btn-line btn-md" onClick={onClose}>
          닫기
        </button>
        <Btn className="btn-dark btn-md" onClick={save} busy={busy} disabled={!state}>
          <LuDownload size={18} /> PDF 다운로드
        </Btn>
      </div>
    </Modal>
  );
}

export const SessionStatusBadge = ({ s }: { s: TBMSession }) =>
  s.status === 'DRAFT' ? <Badge tone="warn">작성 중</Badge> : s.status === 'APPROVED' ? <Badge tone="info">승인됨</Badge> : <Badge tone="ink">발송됨</Badge>;
