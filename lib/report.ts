// TBM 일지 / 안전교육 결과 보고서 렌더러 (Canvas → JPEG → PDF)
import type { EducationRecord, Site, TBMSession, Worker } from '../types';
import { ACTIONS, HAZARD_TYPES, SEVERITY, langInfo, workType, floorLabel } from '../data/library';
import { STATUS_LABEL, sortHazards } from '../services/generator';
import { fmtDate, fmtDateTime, fmtTime, pct, rng } from './util';
import { canvasToPage, makePdf } from './pdf';

const W = 1240;
const H = 1754;
const M = 80;
const FONT = '"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif';
const C = { orange: '#F5A623', deep: '#E99517', ink: '#25221E', ivory: '#F8F5EE', gray: '#8A877F', line: '#DDD8CC', danger: '#E24B3B', safe: '#249B69', info: '#3978C6' };

export type ReportVariant = 'TBM' | 'REPORT';

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = src;
  });
}

export function drawSeedSignature(ctx: CanvasRenderingContext2D, seed: string, x: number, y: number, w: number, h: number) {
  const r = rng(Number(seed.replace(/\D/g, '')) || 7);
  ctx.save();
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let px = x + w * 0.12;
  let py = y + h * (0.45 + r() * 0.2);
  ctx.moveTo(px, py);
  const n = 7 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const nx = x + w * (0.12 + ((i + 1) / n) * 0.72);
    const ny = y + h * (0.2 + r() * 0.6);
    ctx.quadraticCurveTo(px + (nx - px) * 0.5, y + h * (r() < 0.5 ? 0.1 : 0.9), nx, ny);
    px = nx;
    py = ny;
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + w * 0.2, y + h * 0.78);
  ctx.lineTo(x + w * 0.78, y + h * 0.7);
  ctx.stroke();
  ctx.restore();
}

export function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.fillStyle = C.orange;
  roundRect(ctx, x, y, s, s, s * 0.22);
  ctx.fill();
  ctx.fillStyle = '#fff';
  const bx = x + s * 0.2;
  const by = y + s * 0.24;
  const bw = s * 0.6;
  const bh = s * 0.4;
  roundRect(ctx, bx, by, bw, bh, s * 0.1);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(bx + bw * 0.2, by + bh - 1);
  ctx.lineTo(bx + bw * 0.18, by + bh + s * 0.16);
  ctx.lineTo(bx + bw * 0.45, by + bh - 1);
  ctx.fill();
  ctx.fillStyle = C.orange;
  [0.3, 0.5, 0.7].forEach((t) => {
    ctx.beginPath();
    ctx.arc(bx + bw * t, by + bh * 0.5, s * 0.045, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const ch of Array.from(text)) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxW && line) {
      // 공백 기준으로 줄바꿈을 시도
      const sp = line.lastIndexOf(' ');
      if (sp > line.length * 0.6) {
        out.push(line.slice(0, sp));
        line = line.slice(sp + 1) + ch;
      } else {
        out.push(line);
        line = ch;
      }
    } else line = test;
  }
  if (line) out.push(line);
  return out;
}

interface Ctx {
  pages: HTMLCanvasElement[];
  ctx: CanvasRenderingContext2D;
  y: number;
}

export async function renderReport(opts: {
  session: TBMSession;
  records: EducationRecord[];
  workers: Worker[];
  site: Site;
  variant: ReportVariant;
}): Promise<HTMLCanvasElement[]> {
  const { session: s, records, workers, site, variant } = opts;
  try {
    await (document as any).fonts?.load?.(`500 16px "Noto Sans KR"`);
    await (document as any).fonts?.load?.(`700 16px "Noto Sans KR"`);
  } catch {
    /* 시스템 글꼴 사용 */
  }
  const sigImgs = new Map<string, HTMLImageElement | null>();
  for (const r of records) if (r.signature?.dataUrl.startsWith('data:')) sigImgs.set(r.id, await loadImg(r.signature.dataUrl));

  const title = variant === 'TBM' ? 'TBM 일지' : '안전교육 결과 보고서';
  const subtitle = variant === 'TBM' ? '작업 전 안전점검 회의(Tool Box Meeting) 기록' : '외국인 근로자 다국어 TBM 안전교육 이수 결과';
  const st: Ctx = { pages: [], ctx: null as any, y: 0 };

  const font = (size: number, weight = 400) => (st.ctx.font = `${weight} ${size}px ${FONT}`);
  const text = (t: string, x: number, y: number, size = 16, weight = 400, color = C.ink, align: CanvasTextAlign = 'left') => {
    font(size, weight);
    st.ctx.fillStyle = color;
    st.ctx.textAlign = align;
    st.ctx.textBaseline = 'alphabetic';
    st.ctx.fillText(t, x, y);
  };
  const newPage = (first: boolean) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    st.pages.push(c);
    st.ctx = c.getContext('2d')!;
    st.ctx.fillStyle = '#fff';
    st.ctx.fillRect(0, 0, W, H);
    drawLogo(st.ctx, M, 58, 52);
    text('SITETALK', M + 68, 92, 28, 800);
    text('현장 사진 한 장으로 시작하는 AI 안전교육', M + 68, 112, 13, 400, C.gray);
    text(`문서번호  ST-${s.id}`, W - M, 84, 14, 500, C.ink, 'right');
    text(`발행  ${fmtDateTime(Date.now())}`, W - M, 106, 14, 400, C.gray, 'right');
    st.ctx.fillStyle = C.ink;
    st.ctx.fillRect(M, 134, W - M * 2, 3);
    if (first) {
      text(title, M, 202, 40, 800);
      text(subtitle, M, 236, 17, 400, C.gray);
      // 데모 표시
      font(14, 700);
      const tag = '데모 모드에서 생성된 문서';
      const tw = st.ctx.measureText(tag).width + 28;
      st.ctx.strokeStyle = C.deep;
      st.ctx.lineWidth = 2;
      roundRect(st.ctx, W - M - tw, 176, tw, 34, 17);
      st.ctx.stroke();
      text(tag, W - M - tw / 2, 198, 14, 700, C.deep, 'center');
      st.y = 270;
    } else {
      text(`${title} (계속)`, M, 182, 22, 700);
      st.y = 210;
    }
  };
  const ensure = (h: number) => {
    if (st.y + h > H - 130) newPage(false);
  };
  const section = (label: string) => {
    ensure(70);
    st.y += 26;
    st.ctx.fillStyle = C.orange;
    st.ctx.fillRect(M, st.y - 22, 6, 28);
    text(label, M + 18, st.y, 22, 800);
    st.y += 20;
  };

  newPage(true);

  // ── 기본 정보
  const approval = s.approval;
  const langs = s.languages.map((l) => langInfo(l).name).join(', ');
  const info: [string, string][] = [
    ['현장명', site.name],
    [variant === 'TBM' ? 'TBM 일자' : '교육일자', `${fmtDate(s.date)} ${fmtTime(s.distributedAt)}`],
    ['교육명', `${s.title} TBM 안전교육`],
    ['작업 유형', `${workType(s.workType).name.ko}${s.floor ? ` · ${floorLabel(s.floor, 'ko')}` : ''}`],
    ['교육 ID', s.id],
    ['사용 언어', langs || '-'],
    ['승인자', approval ? `${approval.approverName} ${approval.approverTitle}` : '미승인'],
    ['승인 시각', approval ? fmtDateTime(approval.approvedAt) : '-'],
  ];
  const cw = (W - M * 2) / 2;
  const rh = 50;
  info.forEach(([k, v], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = M + col * cw;
    const y = st.y + row * rh;
    st.ctx.fillStyle = C.ivory;
    st.ctx.fillRect(x, y, 140, rh);
    st.ctx.strokeStyle = C.line;
    st.ctx.lineWidth = 1;
    st.ctx.strokeRect(x, y, cw, rh);
    st.ctx.beginPath();
    st.ctx.moveTo(x + 140, y);
    st.ctx.lineTo(x + 140, y + rh);
    st.ctx.stroke();
    text(k, x + 18, y + 32, 16, 700, C.gray);
    font(17, 500);
    let vv = v;
    while (st.ctx.measureText(vv).width > cw - 170 && vv.length > 4) vv = vv.slice(0, -2) + '…';
    text(vv, x + 158, y + 32, 17, 500);
  });
  st.y += rh * 4 + 10;

  // ── 위험 요인
  section(variant === 'TBM' ? '1. 위험요인 (사진 분석 · 반장 확인)' : '1. 위험 요인');
  const hz = sortHazards(s.hazards);
  const cols = [
    { k: 'No', w: 60 },
    { k: '유형', w: 110 },
    { k: '위치', w: 280 },
    { k: '위험도', w: 100 },
    { k: '근거', w: W - M * 2 - 550 },
  ];
  const header = (cs: { k: string; w: number }[]) => {
    ensure(48);
    let x = M;
    st.ctx.fillStyle = C.ink;
    st.ctx.fillRect(M, st.y, W - M * 2, 40);
    cs.forEach((c) => {
      text(c.k, x + 14, st.y + 27, 15, 700, '#fff');
      x += c.w;
    });
    st.y += 40;
  };
  header(cols);
  hz.forEach((h, i) => {
    font(15, 400);
    const ev = wrap(st.ctx, `${h.evidence || '-'}${h.source === 'MANUAL' ? ' (반장 직접 추가)' : h.source === 'DEMO_AI' ? ' (데모 분석)' : ' (Claude 분석)'}`, cols[4].w - 24);
    const where = wrap(st.ctx, h.where, cols[2].w - 24);
    const lines = Math.max(ev.length, where.length, 1);
    const rh2 = 22 + lines * 22;
    ensure(rh2);
    let x = M;
    st.ctx.fillStyle = i % 2 ? '#fff' : '#FCFAF5';
    st.ctx.fillRect(M, st.y, W - M * 2, rh2);
    text(String(i + 1), x + 14, st.y + 30, 15, 700);
    x += cols[0].w;
    text(`${HAZARD_TYPES[h.type].ko}`, x + 14, st.y + 30, 15, 700, h.type === 'FALL' ? C.danger : C.ink);
    x += cols[1].w;
    where.forEach((l, k) => text(l, x + 14, st.y + 30 + k * 22, 15));
    x += cols[2].w;
    const sev = SEVERITY[h.severity].ko;
    text(sev, x + 14, st.y + 30, 15, 700, h.severity === 'HIGH' ? C.danger : h.severity === 'MEDIUM' ? C.deep : C.safe);
    x += cols[3].w;
    ev.forEach((l, k) => text(l, x + 14, st.y + 30 + k * 22, 15, 400, '#4A463F'));
    st.ctx.strokeStyle = C.line;
    st.ctx.beginPath();
    st.ctx.moveTo(M, st.y + rh2);
    st.ctx.lineTo(W - M, st.y + rh2);
    st.ctx.stroke();
    st.y += rh2;
  });

  // ── 안전 대책
  section(variant === 'TBM' ? '2. 안전대책 (검증 안전조치 라이브러리)' : '2. 안전 대책');
  const actIds = s.script?.actions.map((a) => a.ref.split(':')[1]) ?? [];
  actIds.forEach((id) => {
    const a = ACTIONS.find((x) => x.id === id);
    if (!a) return;
    font(16, 400);
    const ls = wrap(st.ctx, a.text.ko, W - M * 2 - 150);
    const hh = 18 + ls.length * 24 + 22;
    ensure(hh);
    st.ctx.fillStyle = C.ivory;
    roundRect(st.ctx, M, st.y + 6, 110, 30, 6);
    st.ctx.fill();
    text(a.id, M + 55, st.y + 27, 14, 700, C.ink, 'center');
    ls.forEach((l, k) => text(l, M + 130, st.y + 28 + k * 24, 16, 500));
    text(`근거: ${a.basis}`, M + 130, st.y + 28 + ls.length * 24, 13, 400, C.gray);
    st.y += hh;
  });
  if (s.script?.memo) {
    font(15, 400);
    const ls = wrap(st.ctx, `현장 메모: ${s.script.memo}`, W - M * 2 - 20);
    ensure(ls.length * 22 + 20);
    ls.forEach((l, k) => text(l, M + 10, st.y + 24 + k * 22, 15, 400, '#4A463F'));
    st.y += ls.length * 22 + 16;
  }

  // ── 이수 요약
  section(variant === 'TBM' ? '3. 참석·이수 현황' : '3. 교육 대상 및 이수 현황');
  const targetsN = s.targets.length;
  const done = records.filter((r) => r.status === 'DONE').length;
  const watched = records.filter((r) => r.watched).length;
  const attempts = records.filter((r) => r.attempts.length);
  const avg = attempts.length ? attempts.reduce((a, r) => a + (r.attempts[r.attempts.length - 1].score / 3) * 100, 0) / attempts.length : 0;
  const retrain = records.filter((r) => r.status === 'RETRAIN').length;
  const stats: [string, string][] = [
    ['교육 대상', `${targetsN}명`],
    ['영상 시청', `${watched}명`],
    ['이수 완료', `${done}명`],
    ['이수율', `${pct(done, targetsN)}%`],
    ['퀴즈 평균', attempts.length ? `${Math.round(avg)}점` : '-'],
    ['재교육 필요', `${retrain}명`],
  ];
  ensure(110);
  const bw = (W - M * 2 - 5 * 12) / 6;
  stats.forEach(([k, v], i) => {
    const x = M + i * (bw + 12);
    st.ctx.fillStyle = C.ivory;
    roundRect(st.ctx, x, st.y + 8, bw, 92, 10);
    st.ctx.fill();
    text(k, x + 16, st.y + 38, 14, 500, C.gray);
    text(v, x + 16, st.y + 80, 28, 800, k === '재교육 필요' && retrain ? C.danger : C.ink);
  });
  st.y += 112;

  // ── 근로자별 결과
  section(variant === 'TBM' ? '4. 참석자 확인 (전자서명)' : '4. 근로자별 결과');
  const wc = [
    { k: '이름', w: 170 },
    { k: '언어', w: 110 },
    { k: '시청', w: 80 },
    { k: '퀴즈', w: 100 },
    { k: '상태', w: 130 },
    { k: '완료 시각', w: 150 },
    { k: '서명', w: W - M * 2 - 740 },
  ];
  header(wc);
  const rows = s.targets.map((wid) => ({ w: workers.find((x) => x.id === wid), r: records.find((x) => x.workerId === wid) }));
  rows.forEach(({ w, r }, i) => {
    const rh3 = 64;
    if (st.y + rh3 > H - 130) {
      newPage(false);
      header(wc);
    }
    let x = M;
    st.ctx.fillStyle = i % 2 ? '#fff' : '#FCFAF5';
    st.ctx.fillRect(M, st.y, W - M * 2, rh3);
    const cy = st.y + 39;
    text(w?.name ?? r?.workerName ?? '-', x + 14, cy, 16, 700);
    x += wc[0].w;
    text(r ? langInfo(r.lang).name : w ? langInfo(w.lang).name : '-', x + 14, cy, 15);
    x += wc[1].w;
    text(r?.watched ? '완료' : '미시청', x + 14, cy, 15, 500, r?.watched ? C.safe : C.gray);
    x += wc[2].w;
    const last = r?.attempts[r.attempts.length - 1];
    text(last ? `${last.score}/3 ${last.passed ? '통과' : '미통과'}` : '-', x + 14, cy, 15, 500, last && !last.passed ? C.danger : C.ink);
    x += wc[3].w;
    const stLabel = r ? STATUS_LABEL[r.status] : '교육 전';
    text(stLabel, x + 14, cy, 15, 700, r?.status === 'DONE' ? C.safe : r?.status === 'RETRAIN' ? C.danger : C.ink);
    x += wc[4].w;
    text(r?.completedAt ? fmtDateTime(r.completedAt).slice(5) : '-', x + 14, cy, 15);
    x += wc[5].w;
    if (r?.signature) {
      const img = sigImgs.get(r.id);
      if (img) {
        const ratio = img.width / img.height;
        const hh = 52;
        const ww = Math.min(wc[6].w - 28, hh * ratio);
        st.ctx.drawImage(img, x + 14, st.y + 6, ww, hh);
      } else if (r.signature.dataUrl.startsWith('seed:')) drawSeedSignature(st.ctx, r.signature.dataUrl, x + 14, st.y + 8, 180, 48);
    } else text('미서명', x + 14, cy, 15, 400, C.gray);
    st.ctx.strokeStyle = C.line;
    st.ctx.beginPath();
    st.ctx.moveTo(M, st.y + rh3);
    st.ctx.lineTo(W - M, st.y + rh3);
    st.ctx.stroke();
    st.y += rh3;
  });

  // ── 결재란
  ensure(170);
  st.y += 30;
  const boxes = [
    ['작성 (반장)', s.foremanName],
    ['확인 (안전관리자)', ''],
    ['승인 (현장소장)', ''],
  ];
  const bxw = 230;
  boxes.forEach(([k, v], i) => {
    const x = W - M - (boxes.length - i) * bxw;
    st.ctx.strokeStyle = C.ink;
    st.ctx.lineWidth = 1.5;
    st.ctx.strokeRect(x, st.y, bxw, 120);
    st.ctx.fillStyle = C.ivory;
    st.ctx.fillRect(x + 1, st.y + 1, bxw - 2, 36);
    st.ctx.beginPath();
    st.ctx.moveTo(x, st.y + 37);
    st.ctx.lineTo(x + bxw, st.y + 37);
    st.ctx.stroke();
    text(k, x + bxw / 2, st.y + 25, 15, 700, C.ink, 'center');
    if (v) text(`${v} (전자 승인)`, x + bxw / 2, st.y + 90, 16, 500, C.ink, 'center');
  });
  text('위 내용과 같이 작업 전 안전교육을 실시하였음을 확인합니다.', M, st.y + 70, 15, 400, '#4A463F');
  st.y += 140;

  // ── 페이지 꼬리말
  st.pages.forEach((c, i) => {
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = C.line;
    ctx.fillRect(M, H - 100, W - M * 2, 1);
    ctx.font = `400 13px ${FONT}`;
    ctx.fillStyle = C.gray;
    ctx.textAlign = 'left';
    ctx.fillText('본 문서는 SITETALK 데모 버전에서 자동 생성되었습니다. 위험 분석·번역·영상은 데모 기능이며, 근로자 정보는 데모 데이터입니다.', M, H - 72);
    ctx.fillText('실제 제출 전 안전관리자의 검토와 확인이 필요합니다.', M, H - 52);
    ctx.textAlign = 'right';
    ctx.font = `700 14px ${FONT}`;
    ctx.fillStyle = C.ink;
    ctx.fillText(`${i + 1} / ${st.pages.length}`, W - M, H - 62);
  });
  return st.pages;
}

export async function reportPdf(opts: Parameters<typeof renderReport>[0]): Promise<{ blob: Blob; previews: string[]; filename: string }> {
  const pages = await renderReport(opts);
  const blob = makePdf(pages.map((p) => canvasToPage(p)), `SITETALK ${opts.session.id}`);
  const previews = pages.map((p) => p.toDataURL('image/jpeg', 0.8));
  // 파일명은 ASCII로 — 일부 브라우저·기기에서 한글 파일명이 'download'로 바뀌는 문제 방지
  const filename = `SITETALK_${opts.variant === 'TBM' ? 'TBM-Log' : 'Training-Report'}_${opts.session.date}_${opts.session.id}.pdf`;
  return { blob, previews, filename };
}
