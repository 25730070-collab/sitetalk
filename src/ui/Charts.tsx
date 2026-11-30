// 관리자 대시보드 차트 — 단일 계열(범례 없음), 호버 툴팁, 표 보기 전환.
// 마크 색 #C2700A: 브랜드 오렌지를 어둡게 한 단계(흰 배경 대비 3:1 이상, 팔레트 검증 통과).
import React, { useEffect, useRef, useState } from 'react';
import { LuTable2, LuChartColumn } from 'react-icons/lu';

export const MARK = '#C2700A';
export const MARK_HOVER = '#25221E';

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(560);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export interface ChartRow {
  label: string;
  value: number;
  display: string;
  tip?: string[];
  emphasis?: boolean;
}

export function ChartPanel({ title, desc, rows, unit, children, className = '', empty }: { title: string; desc?: string; rows: { label: string; display: string; tip?: string[] }[]; unit: string; children: React.ReactNode; className?: string; empty?: boolean }) {
  const [table, setTable] = useState(false);
  return (
    <section className={`panel ${className}`} aria-label={title}>
      <div className="panel-h">
        <h3>{title}</h3>
        <button className="btn btn-ghost btn-sm" onClick={() => setTable((v) => !v)} aria-pressed={table} aria-label={table ? '차트로 보기' : '표로 보기'}>
          {table ? <LuChartColumn size={16} /> : <LuTable2 size={16} />}
          {table ? '차트' : '표'}
        </button>
      </div>
      {desc && <p className="t-xs t-gray" style={{ marginTop: -6, marginBottom: 12 }}>{desc}</p>}
      {empty ? (
        <div className="empty" style={{ padding: 24 }}>
          <span className="t-sm">선택한 기간에 데이터가 없습니다.</span>
        </div>
      ) : table ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>항목</th>
                <th style={{ textAlign: 'right' }}>{unit}</th>
                <th>상세</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <td>{r.label}</td>
                  <td className="t-num" style={{ textAlign: 'right', fontWeight: 700 }}>
                    {r.display}
                  </td>
                  <td className="t-xs t-gray">{r.tip?.join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  );
}

/** 가로 막대 — 기준선(왼쪽)에 붙고 끝만 4px 라운드 */
export function HBars({ rows, max, labelW = 96 }: { rows: ChartRow[]; max?: number; labelW?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const box = useRef<HTMLDivElement>(null);
  const m = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <div ref={box} style={{ position: 'relative' }} onMouseLeave={() => setHover(null)}>
      <div className="col" style={{ gap: 10 }}>
        {rows.map((r, i) => (
          <div
            key={r.label}
            className="hb-row"
            style={{ gridTemplateColumns: `${labelW}px 1fr 52px` }}
            tabIndex={0}
            aria-label={`${r.label} ${r.display}`}
            onMouseMove={(e) => {
              const b = box.current!.getBoundingClientRect();
              setPos({ x: e.clientX - b.left, y: e.clientY - b.top });
              setHover(i);
            }}
            onFocus={(e) => {
              const b = box.current!.getBoundingClientRect();
              const t = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setPos({ x: t.left - b.left + t.width / 2, y: t.top - b.top });
              setHover(i);
            }}
            onBlur={() => setHover(null)}
          >
            <span className="hb-l ellipsis" title={r.label}>
              {r.label}
            </span>
            <span className="hb-track">
              <i style={{ width: `${Math.max(r.value > 0 ? 1.5 : 0, (r.value / m) * 100)}%`, background: hover === i ? MARK_HOVER : MARK }} />
            </span>
            <span className={`hb-v t-num ${r.emphasis ? 't-danger' : ''}`}>{r.display}</span>
          </div>
        ))}
      </div>
      {hover !== null && rows[hover] && (
        <div className="tip" style={{ left: pos.x, top: pos.y }}>
          <b>{rows[hover].label}</b> · {rows[hover].display}
          {rows[hover].tip?.map((t) => (
            <div key={t} style={{ opacity: 0.85 }}>
              {t}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** 꺾은선 — 0~100% 단일 축, 십자선 + 툴팁 */
export function LineChart({ points, height = 220 }: { points: { label: string; value: number | null; tip: string[] }[]; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 40, r: 16, t: 16, b: 28 };
  const iw = w - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const x = (i: number) => pad.l + (points.length <= 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const y = (v: number) => pad.t + ih - (v / 100) * ih;
  const segs: string[] = [];
  let cur = '';
  points.forEach((p, i) => {
    if (p.value === null) {
      if (cur) segs.push(cur);
      cur = '';
      return;
    }
    cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`;
  });
  if (cur) segs.push(cur);
  const step = points.length > 1 ? iw / (points.length - 1) : iw;
  return (
    <div ref={ref} style={{ position: 'relative' }} onMouseLeave={() => setHover(null)}>
      <svg className="chart" width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label="7일 이수율 추이">
        <g className="grid">
          {[0, 25, 50, 75, 100].map((v) => (
            <line key={v} x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} />
          ))}
        </g>
        <g className="axis">
          {[0, 50, 100].map((v) => (
            <text key={v} x={pad.l - 8} y={y(v) + 4} textAnchor="end">
              {v}%
            </text>
          ))}
          {points.map((p, i) => (
            <text key={p.label} x={x(i)} y={height - 8} textAnchor="middle" style={{ fontWeight: i === points.length - 1 ? 700 : 400 }}>
              {p.label}
            </text>
          ))}
        </g>
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="#b9b5ab" strokeDasharray="3 3" />}
        {segs.map((d, i) => (
          <path key={i} d={d} fill="none" stroke={MARK} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {points.map((p, i) =>
          p.value === null ? null : (
            <circle key={i} cx={x(i)} cy={y(p.value)} r={hover === i ? 6 : 4} fill={hover === i ? MARK_HOVER : MARK} stroke="#fff" strokeWidth={2} />
          ),
        )}
        {points.map((p, i) => (
          <rect
            key={`h${i}`}
            x={x(i) - step / 2}
            y={pad.t}
            width={step}
            height={ih}
            fill="transparent"
            tabIndex={0}
            aria-label={`${p.label} ${p.value === null ? '교육 없음' : `${p.value}%`}`}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
          />
        ))}
        {(() => {
          const li = points.map((p) => p.value !== null).lastIndexOf(true);
          if (li < 0 || hover !== null) return null;
          return (
            <text x={x(li)} y={y(points[li].value!) - 12} textAnchor="middle" style={{ fontSize: 12, fontWeight: 800, fill: '#25221E' }}>
              {points[li].value}%
            </text>
          );
        })()}
      </svg>
      {hover !== null && points[hover] && (
        <div className="tip" style={{ left: x(hover), top: points[hover].value === null ? pad.t + ih / 2 : y(points[hover].value!) }}>
          <b>{points[hover].label}</b> · {points[hover].value === null ? '교육 없음' : `이수율 ${points[hover].value}%`}
          {points[hover].tip.map((t) => (
            <div key={t} style={{ opacity: 0.85 }}>
              {t}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
