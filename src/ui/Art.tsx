// 영상 장면·퀴즈 그림·데모 현장 이미지 — 모두 코드로 그린 일러스트(실제 촬영 영상/사진 아님).
import React from 'react';

const K = {
  wall: '#E7E1D3', wall2: '#DDD5C4', floor: '#CBC3B2', floor2: '#B9B09D', steel: '#6F6A61', steel2: '#8E887D', wood: '#C99A5B', wood2: '#AD7F45',
  ink: '#25221E', orange: '#F5A623', deep: '#E99517', skin: '#E0B088', pants: '#3A3631', danger: '#E24B3B', safe: '#249B69', white: '#FFFFFF', ivory: '#F8F5EE', hole: '#2B2824',
};

type WP = { x: number; y: number; s?: number; flip?: boolean; harness?: boolean; pose?: 'down' | 'up' | 'reach' | 'lean' | 'hold' | 'thumb'; gloves?: boolean; vest?: string };
function Worker({ x, y, s = 1, flip, harness, pose = 'down', gloves, vest = K.orange }: WP) {
  const hand = gloves ? K.orange : K.skin;
  const arm = (x1: number, y1: number, x2: number, y2: number) => (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={K.pants} strokeWidth={8} strokeLinecap="round" />
      <circle cx={x2} cy={y2} r={4.6} fill={hand} />
    </g>
  );
  const arms = {
    down: [arm(-15, -78, -21, -50), arm(15, -78, 21, -50)],
    up: [arm(-15, -78, -24, -108), arm(15, -78, 24, -108)],
    reach: [arm(-15, -78, -20, -50), arm(15, -78, 38, -66)],
    lean: [arm(-15, -78, -12, -52), arm(15, -78, 40, -78)],
    hold: [arm(-15, -78, 26, -58), arm(15, -78, 30, -50)],
    thumb: [arm(-15, -78, -21, -50), arm(15, -78, 26, -100)],
  }[pose];
  const body = pose === 'lean' ? 'rotate(18 0 -44)' : undefined;
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <rect x={-11} y={-46} width={9} height={42} rx={3} fill={K.pants} />
      <rect x={2} y={-46} width={9} height={42} rx={3} fill={K.pants} />
      <rect x={-14} y={-7} width={13} height={7} rx={2} fill={K.ink} />
      <rect x={1} y={-7} width={13} height={7} rx={2} fill={K.ink} />
      <g transform={body}>
        <rect x={-16} y={-84} width={32} height={42} rx={7} fill={vest} />
        <rect x={-16} y={-64} width={32} height={4} fill={K.ivory} />
        {harness && (
          <g stroke={K.ink} strokeWidth={3} fill="none">
            <path d="M-12 -83 L10 -46 M12 -83 L-10 -46" />
            <path d="M-14 -46 H14" />
            <circle cx={0} cy={-80} r={3} fill={K.white} />
          </g>
        )}
        {arms}
        <circle cx={0} cy={-96} r={11} fill={K.skin} />
        <path d="M-13 -98 a13 12 0 0 1 26 0 z" fill={K.orange} />
        <rect x={-16} y={-99} width={32} height={3.5} rx={1.5} fill={K.deep} />
        <circle cx={4} cy={-94} r={1.5} fill={K.ink} />
      </g>
    </g>
  );
}

const Check = ({ x, y, r = 26 }: { x: number; y: number; r?: number }) => (
  <g className="pop">
    <circle cx={x} cy={y} r={r} fill={K.safe} stroke={K.white} strokeWidth={4} />
    <path d={`M${x - r * 0.42} ${y + 1} l${r * 0.3} ${r * 0.3} l${r * 0.55} -${r * 0.58}`} stroke={K.white} strokeWidth={r * 0.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </g>
);
const Xmark = ({ x, y, r = 26 }: { x: number; y: number; r?: number }) => (
  <g className="pop">
    <circle cx={x} cy={y} r={r} fill={K.danger} stroke={K.white} strokeWidth={4} />
    <path d={`M${x - r * 0.36} ${y - r * 0.36} L${x + r * 0.36} ${y + r * 0.36} M${x + r * 0.36} ${y - r * 0.36} L${x - r * 0.36} ${y + r * 0.36}`} stroke={K.white} strokeWidth={r * 0.2} strokeLinecap="round" />
  </g>
);
const Ring = ({ x, y, rx, ry }: { x: number; y: number; rx: number; ry: number }) => (
  <g className="pulse">
    <ellipse cx={x} cy={y} rx={rx} ry={ry} fill="none" stroke={K.danger} strokeWidth={5} strokeDasharray="12 8" />
  </g>
);
const Warn = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} className="pop">
    <path d="M0 -26 L24 16 H-24 Z" fill={K.danger} stroke={K.white} strokeWidth={4} strokeLinejoin="round" />
    <rect x={-2.5} y={-12} width={5} height={15} rx={2} fill={K.white} />
    <circle cx={0} cy={9} r={3} fill={K.white} />
  </g>
);
const Sign = ({ x, y }: { x: number; y: number }) => (
  <g>
    <rect x={x - 2} y={y - 60} width={4} height={60} fill={K.steel} />
    <path d={`M${x} ${y - 86} L${x + 20} ${y - 52} H${x - 20} Z`} fill={K.orange} stroke={K.ink} strokeWidth={3} strokeLinejoin="round" />
    <rect x={x - 1.8} y={y - 76} width={3.6} height={12} fill={K.ink} />
    <circle cx={x} cy={y - 59} r={2.2} fill={K.ink} />
  </g>
);
const Stripes = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => {
  const n = Math.ceil(w / 14);
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={K.orange} />
      <clipPath id={`cp${x}${y}`}>
        <rect x={x} y={y} width={w} height={h} />
      </clipPath>
      <g clipPath={`url(#cp${x}${y})`}>
        {Array.from({ length: n + 2 }, (_, i) => (
          <path key={i} d={`M${x + i * 14 - 14} ${y + h} l${h} -${h} h7 l-${h} ${h} z`} fill={K.ink} />
        ))}
      </g>
    </g>
  );
};
const Tape = ({ x1, x2, y }: { x1: number; x2: number; y: number }) => (
  <g>
    {[x1, x2].map((x) => (
      <g key={x}>
        <rect x={x - 3} y={y - 50} width={6} height={50} fill={K.orange} />
        <rect x={x - 3} y={y - 40} width={6} height={8} fill={K.white} />
        <rect x={x - 3} y={y - 22} width={6} height={8} fill={K.white} />
        <ellipse cx={x} cy={y} rx={10} ry={3} fill={K.ink} />
      </g>
    ))}
    <Stripes x={x1} y={y - 46} w={x2 - x1} h={7} />
  </g>
);

const Room = ({ floorY = 440 }: { floorY?: number }) => (
  <g>
    <rect width={360} height={640} fill={K.wall} />
    <rect y={0} width={360} height={60} fill={K.wall2} />
    <rect y={floorY} width={360} height={640 - floorY} fill={K.floor} />
    <rect y={floorY} width={360} height={6} fill={K.floor2} />
    {[40, 140, 240, 340].map((x) => (
      <rect key={x} x={x} y={60} width={2} height={floorY - 60} fill={K.wall2} />
    ))}
  </g>
);

const Deck = ({ x, y, w, rail, posts = true }: { x: number; y: number; w: number; rail?: boolean; posts?: boolean }) => (
  <g>
    {posts && [x + 6, x + w - 6].map((px) => <rect key={px} x={px - 3} y={y} width={6} height={440 - y} fill={K.steel} />)}
    {posts && <path d={`M${x + 6} ${y + 20} L${x + w - 6} ${440 - 10} M${x + w - 6} ${y + 20} L${x + 6} ${440 - 10}`} stroke={K.steel2} strokeWidth={3} />}
    <rect x={x} y={y} width={w} height={12} fill={K.wood} />
    <rect x={x} y={y + 12} width={w} height={4} fill={K.wood2} />
    {rail && (
      <g>
        {[x + 6, x + w / 2, x + w - 6].map((px) => (
          <rect key={px} x={px - 2.5} y={y - 70} width={5} height={70} fill={K.orange} />
        ))}
        <rect x={x} y={y - 72} width={w} height={6} rx={3} fill={K.orange} />
        <rect x={x} y={y - 38} width={w} height={5} rx={2.5} fill={K.orange} />
        <rect x={x} y={y - 10} width={w} height={8} fill={K.deep} />
      </g>
    )}
  </g>
);

const Lifeline = ({ x1, x2, y }: { x1: number; x2: number; y: number }) => (
  <g>
    <rect x={x1 - 3} y={y - 4} width={6} height={240} fill={K.steel} />
    <rect x={x2 - 3} y={y - 4} width={6} height={240} fill={K.steel} />
    <path d={`M${x1} ${y} Q${(x1 + x2) / 2} ${y + 10} ${x2} ${y}`} stroke={K.ink} strokeWidth={3} fill="none" />
  </g>
);
const Lanyard = ({ fx, fy, tx, ty, hooked }: { fx: number; fy: number; tx: number; ty: number; hooked: boolean }) =>
  hooked ? (
    <g>
      <path d={`M${fx} ${fy} Q${(fx + tx) / 2 - 10} ${(fy + ty) / 2} ${tx} ${ty}`} stroke={K.deep} strokeWidth={4} fill="none" />
      <circle cx={tx} cy={ty} r={6} fill="none" stroke={K.ink} strokeWidth={3} />
    </g>
  ) : (
    <g>
      <path d={`M${fx} ${fy} Q${fx - 22} ${fy + 30} ${fx - 6} ${fy + 62}`} stroke={K.deep} strokeWidth={4} fill="none" />
      <circle cx={fx - 6} cy={fy + 66} r={6} fill="none" stroke={K.ink} strokeWidth={3} />
    </g>
  );

const Hole = ({ x, y, w, covered }: { x: number; y: number; w: number; covered?: boolean }) => (
  <g>
    <path d={`M${x + 16} ${y} H${x + w - 16} L${x + w} ${y + 44} H${x} Z`} fill={K.hole} />
    <path d={`M${x + 16} ${y} H${x + w - 16} L${x + w - 22} ${y + 18} H${x + 22} Z`} fill="#45403a" />
    {covered && (
      <g>
        <path d={`M${x + 8} ${y - 6} H${x + w - 8} L${x + w + 8} ${y + 50} H${x - 8} Z`} fill="#9C968A" stroke={K.ink} strokeWidth={2} />
        <path d={`M${x + 8} ${y - 6} H${x + w - 8} L${x + w - 6} ${y + 2} H${x + 6} Z`} fill={K.orange} />
        {[0.2, 0.8].map((t) => [0.25, 0.8].map((u) => <circle key={`${t}${u}`} cx={x + w * t} cy={y - 4 + 52 * u} r={3} fill={K.ink} />))}
        <text x={x + w / 2} y={y + 32} textAnchor="middle" fontSize={13} fontWeight={800} fill={K.ink}>
          ! 개구부
        </text>
      </g>
    )}
  </g>
);

const Load = ({ x, y, ropeTop = 60 }: { x: number; y: number; ropeTop?: number }) => (
  <g>
    <line x1={x} y1={ropeTop} x2={x} y2={y - 30} stroke={K.ink} strokeWidth={3} />
    <path d={`M${x} ${y - 30} L${x - 34} ${y} M${x} ${y - 30} L${x + 34} ${y}`} stroke={K.ink} strokeWidth={2.5} />
    <path d={`M${x - 6} ${y - 40} q6 -10 12 0 q0 8 -6 10`} stroke={K.ink} strokeWidth={4} fill="none" />
    <rect x={x - 44} y={y} width={88} height={46} rx={4} fill={K.wood} stroke={K.wood2} strokeWidth={3} />
    <path d={`M${x - 44} ${y + 15} H${x + 44} M${x - 44} ${y + 31} H${x + 44}`} stroke={K.wood2} strokeWidth={2} />
  </g>
);

const Forklift = ({ x, y, flip }: { x: number; y: number; flip?: boolean }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
    <rect x={-60} y={-70} width={90} height={50} rx={8} fill={K.orange} />
    <path d="M-40 -70 V-130 H10 V-70" stroke={K.ink} strokeWidth={6} fill="none" />
    <rect x={-40} y={-134} width={56} height={8} rx={2} fill={K.ink} />
    <circle cx={-12} cy={-98} r={10} fill={K.skin} />
    <path d="M-24 -102 a12 11 0 0 1 24 0z" fill={K.white} />
    <rect x={30} y={-140} width={8} height={130} fill={K.steel} />
    <rect x={36} y={-22} width={60} height={7} fill={K.steel} />
    <circle cx={-36} cy={-14} r={16} fill={K.ink} />
    <circle cx={14} cy={-14} r={16} fill={K.ink} />
    <circle cx={-36} cy={-14} r={6} fill={K.steel2} />
    <circle cx={14} cy={-14} r={6} fill={K.steel2} />
    <rect x={-66} y={-52} width={8} height={18} rx={2} fill={K.danger} />
  </g>
);

const Ladder = ({ x, y, h, tilt = 0 }: { x: number; y: number; h: number; tilt?: number }) => (
  <g transform={`rotate(${tilt} ${x} ${y})`}>
    <rect x={x - 22} y={y - h} width={6} height={h} fill={K.steel} />
    <rect x={x + 16} y={y - h} width={6} height={h} fill={K.steel} />
    {Array.from({ length: Math.floor(h / 30) }, (_, i) => (
      <rect key={i} x={x - 18} y={y - 20 - i * 30} width={36} height={4} fill={K.steel2} />
    ))}
  </g>
);

const Machine = ({ x, y, guard, on }: { x: number; y: number; guard: boolean; on: boolean }) => (
  <g>
    <rect x={x - 70} y={y - 70} width={140} height={70} rx={6} fill="#5E6B73" />
    <rect x={x - 76} y={y - 82} width={152} height={14} rx={4} fill="#7A878F" />
    <circle cx={x} cy={y - 96} r={22} fill="#9AA6AD" stroke={K.ink} strokeWidth={3} />
    <circle cx={x} cy={y - 96} r={6} fill={K.ink} />
    {on && <path d={`M${x + 28} ${y - 116} a32 32 0 0 1 0 40`} stroke={K.danger} strokeWidth={4} fill="none" className="pulse" />}
    {guard ? (
      <path d={`M${x - 34} ${y - 82} V${y - 128} H${x + 34} V${y - 82}`} fill="rgba(245,166,35,0.35)" stroke={K.orange} strokeWidth={4} />
    ) : (
      <path d={`M${x + 40} ${y - 82} L${x + 70} ${y - 120}`} stroke={K.orange} strokeWidth={4} strokeDasharray="6 5" />
    )}
    <circle cx={x - 46} cy={y - 40} r={10} fill={on ? K.safe : K.danger} stroke={K.white} strokeWidth={3} />
    {!on && (
      <g>
        <rect x={x + 24} y={y - 52} width={30} height={22} rx={3} fill={K.danger} />
        <text x={x + 39} y={y - 37} textAnchor="middle" fontSize={11} fontWeight={800} fill={K.white}>
          OFF
        </text>
      </g>
    )}
  </g>
);

const Pallet = ({ x, y, n = 3, tall }: { x: number; y: number; n?: number; tall?: boolean }) => (
  <g>
    {Array.from({ length: n }, (_, i) => (
      <rect key={i} x={x + (tall ? (i % 2 ? 6 : -4) * (i / 2) : 0)} y={y - (i + 1) * 34} width={84} height={32} rx={3} fill={i % 2 ? K.wood : '#D9B27A'} stroke={K.wood2} strokeWidth={2} />
    ))}
    <rect x={x - 4} y={y - 6} width={92} height={6} fill={K.wood2} />
  </g>
);

// ───────────────────────── 장면 ─────────────────────────
const SCENES: Record<string, () => React.ReactNode> = {
  open: () => (
    <g>
      <rect width={360} height={640} fill={K.ink} />
      <circle cx={300} cy={110} r={140} fill="#2f2b26" />
      <circle cx={40} cy={560} r={110} fill="#2f2b26" />
      <g transform="translate(130 170)">
        <rect width={100} height={100} rx={22} fill={K.orange} />
        <rect x={20} y={24} width={60} height={40} rx={10} fill={K.white} />
        <path d="M32 63 L30 80 L47 63Z" fill={K.white} />
        {[35, 50, 65].map((cx) => (
          <circle key={cx} cx={cx} cy={44} r={4.5} fill={K.orange} />
        ))}
      </g>
      <Worker x={110} y={470} s={1.15} />
      <Worker x={180} y={480} s={1.25} harness />
      <Worker x={250} y={470} s={1.15} flip />
    </g>
  ),
  close: () => (
    <g>
      <rect width={360} height={640} fill={K.ivory} />
      <circle cx={180} cy={300} r={130} fill="#F3E3C2" />
      <Worker x={180} y={430} s={1.6} pose="thumb" harness />
      <Check x={268} y={210} r={30} />
    </g>
  ),
  'hz-opening': () => (
    <g>
      <Room />
      <Deck x={-10} y={250} w={120} />
      <Hole x={180} y={438} w={150} />
      <Worker x={150} y={452} s={1.3} pose="down" />
      <Ring x={255} y={462} rx={100} ry={42} />
      <Warn x={300} y={360} />
    </g>
  ),
  'act-cover': () => (
    <g>
      <Room />
      <Hole x={180} y={438} w={150} covered />
      <Sign x={330} y={440} />
      <Worker x={120} y={452} s={1.3} harness />
      <Check x={60} y={250} />
    </g>
  ),
  'act-harness': () => (
    <g>
      <Room />
      <Lifeline x1={40} x2={320} y={190} />
      <Deck x={20} y={340} w={320} posts={false} />
      <rect x={30} y={356} width={6} height={84} fill={K.steel} />
      <rect x={324} y={356} width={6} height={84} fill={K.steel} />
      <Worker x={180} y={340} s={1.25} harness pose="up" />
      <Lanyard fx={180} fy={240} tx={210} ty={194} hooked />
      <Check x={290} y={260} />
    </g>
  ),
  'hz-unhooked': () => (
    <g>
      <Room />
      <Lifeline x1={40} x2={320} y={190} />
      <Deck x={20} y={340} w={320} posts={false} />
      <rect x={30} y={356} width={6} height={84} fill={K.steel} />
      <rect x={324} y={356} width={6} height={84} fill={K.steel} />
      <Worker x={180} y={340} s={1.25} harness pose="down" />
      <Lanyard fx={180} fy={240} tx={0} ty={0} hooked={false} />
      <Ring x={180} y={262} rx={44} ry={62} />
    </g>
  ),
  'hz-edge': () => (
    <g>
      <Room />
      <Deck x={40} y={330} w={300} />
      <Worker x={290} y={330} s={1.2} pose="reach" />
      <Ring x={320} y={290} rx={46} ry={70} />
      <Warn x={110} y={250} />
    </g>
  ),
  'act-guardrail': () => (
    <g>
      <Room />
      <Deck x={40} y={330} w={300} rail />
      <Worker x={200} y={330} s={1.2} harness />
      <Check x={90} y={200} />
    </g>
  ),
  'hz-lift': () => (
    <g>
      <Room />
      <rect x={140} y={60} width={160} height={10} fill={K.steel} />
      <Load x={200} y={240} ropeTop={70} />
      <Worker x={205} y={452} s={1.3} />
      <Ring x={200} y={380} rx={70} ry={100} />
      <Warn x={70} y={300} />
    </g>
  ),
  'act-zone': () => (
    <g>
      <Room />
      <rect x={140} y={60} width={160} height={10} fill={K.steel} />
      <Load x={220} y={240} ropeTop={70} />
      <Tape x1={150} x2={300} y={452} />
      <Worker x={80} y={452} s={1.3} pose="up" />
      <Check x={80} y={240} />
    </g>
  ),
  'hz-platform': () => (
    <g>
      <Room />
      <rect x={110} y={300} width={140} height={10} fill={K.steel} />
      <path d="M120 310 L240 380 M240 310 L120 380 M120 380 L240 440 M240 380 L120 440" stroke={K.steel} strokeWidth={6} />
      <rect x={100} y={440} width={160} height={16} rx={4} fill={K.orange} />
      <rect x={110} y={230} width={140} height={70} fill="none" stroke={K.orange} strokeWidth={5} />
      <Worker x={210} y={300} s={1.05} pose="lean" />
      <Ring x={270} y={215} rx={50} ry={50} />
    </g>
  ),
  'act-platform': () => (
    <g>
      <Room />
      <rect x={110} y={300} width={140} height={10} fill={K.steel} />
      <path d="M120 310 L240 380 M240 310 L120 380 M120 380 L240 440 M240 380 L120 440" stroke={K.steel} strokeWidth={6} />
      <rect x={100} y={440} width={160} height={16} rx={4} fill={K.orange} />
      <Worker x={180} y={300} s={1.05} harness pose="up" />
      <rect x={110} y={230} width={140} height={70} fill="none" stroke={K.orange} strokeWidth={5} />
      <Lanyard fx={180} fy={216} tx={128} ty={232} hooked />
      <Check x={300} y={230} />
    </g>
  ),
  'hz-ladder': () => (
    <g>
      <Room />
      <Ladder x={200} y={452} h={300} tilt={8} />
      <Worker x={222} y={330} s={1.05} pose="up" />
      <Ring x={196} y={448} rx={60} ry={22} />
      <Warn x={90} y={330} />
    </g>
  ),
  'act-ladder': () => (
    <g>
      <Room />
      <Ladder x={200} y={452} h={300} />
      <Worker x={200} y={330} s={1.05} pose="up" />
      <Worker x={150} y={460} s={1.2} pose="hold" />
      <Check x={300} y={260} />
    </g>
  ),
  'hz-stack': () => (
    <g>
      <Room />
      <g transform="rotate(-6 120 452)">
        <Pallet x={70} y={452} n={6} tall />
      </g>
      <Worker x={240} y={452} s={1.3} />
      <Ring x={120} y={340} rx={75} ry={120} />
    </g>
  ),
  'act-stack': () => (
    <g>
      <Room />
      <Pallet x={50} y={452} n={2} />
      <Pallet x={150} y={452} n={2} />
      <path d="M50 452 l-12 0 l12 -12z M134 452 l12 0 l-12 -12z" fill={K.ink} />
      <Worker x={290} y={452} s={1.3} />
      <Check x={290} y={240} />
    </g>
  ),
  'hz-hand': () => (
    <g>
      <Room />
      <rect x={70} y={390} width={170} height={20} fill={K.steel} />
      <circle cx={95} cy={430} r={16} fill={K.ink} />
      <circle cx={215} cy={430} r={16} fill={K.ink} />
      <rect x={90} y={340} width={110} height={50} fill={K.wood} stroke={K.wood2} strokeWidth={3} />
      <Worker x={270} y={452} s={1.3} flip pose="reach" />
      <Ring x={215} y={372} rx={40} ry={32} />
    </g>
  ),
  'act-gloves': () => (
    <g>
      <Room />
      <rect x={70} y={390} width={170} height={20} fill={K.steel} />
      <circle cx={95} cy={430} r={16} fill={K.ink} />
      <circle cx={215} cy={430} r={16} fill={K.ink} />
      <rect x={80} y={340} width={110} height={50} fill={K.wood} stroke={K.wood2} strokeWidth={3} />
      <Worker x={275} y={452} s={1.3} flip pose="down" gloves />
      <Check x={300} y={240} />
    </g>
  ),
  'hz-forklift': () => (
    <g>
      <Room />
      <Forklift x={150} y={452} />
      <path d="M40 380 h30 M30 400 h40 M40 420 h30" stroke={K.ink} strokeWidth={4} strokeLinecap="round" />
      <Worker x={300} y={452} s={1.25} flip />
      <Ring x={250} y={400} rx={80} ry={70} />
      <Warn x={290} y={250} />
    </g>
  ),
  'act-forklift': () => (
    <g>
      <Room />
      <Forklift x={130} y={452} />
      <Tape x1={20} x2={240} y={470} />
      <Worker x={300} y={452} s={1.25} flip pose="up" />
      <Check x={300} y={240} />
    </g>
  ),
  'act-eye': () => (
    <g>
      <Room />
      <Forklift x={130} y={452} />
      <path d="M128 352 Q220 300 290 318" stroke={K.safe} strokeWidth={4} strokeDasharray="8 7" fill="none" />
      <Worker x={300} y={452} s={1.25} flip pose="up" />
      <Check x={210} y={240} />
    </g>
  ),
  'hz-fork': () => (
    <g>
      <Room />
      <Forklift x={110} y={452} />
      <Pallet x={150} y={430} n={1} />
      <Worker x={290} y={452} s={1.25} flip pose="reach" />
      <Ring x={232} y={420} rx={50} ry={34} />
    </g>
  ),
  'hz-trench': () => (
    <g>
      <rect width={360} height={640} fill={K.wall} />
      <rect y={300} width={360} height={340} fill="#A98B62" />
      <path d="M0 300 H90 L120 470 H250 L270 300 H360 V640 H0Z" fill="#8F7350" />
      <path d="M120 470 H250" stroke={K.ink} strokeWidth={3} />
      {[[100, 330], [110, 370], [96, 400]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={9} fill="#6E583C" />
      ))}
      <Worker x={190} y={470} s={1.15} />
      <Ring x={110} y={380} rx={44} ry={90} />
      <Warn x={300} y={240} />
    </g>
  ),
  'act-trench': () => (
    <g>
      <rect width={360} height={640} fill={K.wall} />
      <rect y={300} width={360} height={340} fill="#A98B62" />
      <path d="M0 300 H70 L120 470 H250 L300 300 H360 V640 H0Z" fill="#8F7350" />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={104 + i * 6} y={330 + i * 2} width={10} height={140} fill={K.wood} />
      ))}
      <rect x={122} y={380} width={120} height={8} fill={K.steel} />
      <rect x={122} y={430} width={120} height={8} fill={K.steel} />
      <Tape x1={260} x2={350} y={300} />
      <Worker x={190} y={470} s={1.15} harness />
      <Check x={60} y={230} />
    </g>
  ),
  'hz-machine': () => (
    <g>
      <Room />
      <Machine x={160} y={452} guard={false} on />
      <Worker x={275} y={452} s={1.3} flip pose="reach" />
      <Ring x={180} y={356} rx={50} ry={40} />
      <Warn x={60} y={260} />
    </g>
  ),
  'act-machine': () => (
    <g>
      <Room />
      <Machine x={160} y={452} guard on={false} />
      <Worker x={285} y={452} s={1.3} flip pose="down" gloves />
      <Check x={290} y={240} />
    </g>
  ),
};

// 퀴즈 그림: 장면을 정사각형으로 잘라 사용
const QUIZ: Record<string, string> = {
  'q-hooked': 'act-harness',
  'q-unhooked': 'hz-unhooked',
  'q-covered': 'act-cover',
  'q-open': 'hz-opening',
  'q-rail': 'act-guardrail',
  'q-norail': 'hz-edge',
  'q-underload': 'hz-lift',
  'q-outside': 'act-zone',
  'q-stopped': 'act-machine',
  'q-handin': 'hz-machine',
};
const QUIZ_CROP: Record<string, string> = {
  'act-harness': '0 150 360 340',
  'hz-unhooked': '0 150 360 340',
  'act-cover': '0 220 360 300',
  'hz-opening': '0 220 360 300',
  'act-guardrail': '0 160 360 320',
  'hz-edge': '0 160 360 320',
  'hz-lift': '0 120 360 360',
  'act-zone': '0 120 360 360',
  'act-machine': '0 190 360 300',
  'hz-machine': '0 190 360 300',
};

export function Scene({ id, className, label }: { id: string; className?: string; label?: string }) {
  const draw = SCENES[id] ?? SCENES['hz-edge'];
  return (
    <svg viewBox="0 0 360 640" className={className} role="img" aria-label={label ?? '안전교육 장면 일러스트'} preserveAspectRatio="xMidYMid slice">
      <g className="drift">{draw()}</g>
    </svg>
  );
}

export function QuizArt({ id, label }: { id: string; label: string }) {
  const scene = QUIZ[id] ?? 'hz-edge';
  const raw = SCENES[scene];
  // 퀴즈 그림에는 정답 표시(✓/!)를 넣지 않는다
  return (
    <svg viewBox={QUIZ_CROP[scene] ?? '0 150 360 360'} className="art" role="img" aria-label={label} preserveAspectRatio="xMidYMid slice">
      <g data-noanswer>{stripMarks(raw())}</g>
    </svg>
  );
}

function stripMarks(node: React.ReactNode): React.ReactNode {
  return React.Children.map(node, (child) => {
    if (!React.isValidElement(child)) return child;
    if (child.type === Check || child.type === Xmark || child.type === Ring || child.type === Warn) return null;
    const props: any = child.props;
    if (props && props.children) return React.cloneElement(child as React.ReactElement<any>, {}, stripMarks(props.children));
    return child;
  });
}

/** 데모 현장 이미지(일러스트) — 4:3. 위험 템플릿의 bbox 위치와 맞춰 그렸다. */
export function DemoSitePhoto({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 800 600" className={className ?? 'ph'} role="img" aria-label="데모 현장 이미지(일러스트): 3층 비계 설치 구역" preserveAspectRatio="xMidYMid slice">
      <rect width={800} height={600} fill="#D9D1C0" />
      <rect width={800} height={90} fill="#C9DCE6" />
      <rect y={90} width={800} height={20} fill="#B7AE9C" />
      {[120, 330, 560].map((x) => (
        <rect key={x} x={x} y={110} width={26} height={300} fill="#BDB4A2" />
      ))}
      <rect y={400} width={800} height={200} fill="#B4AA96" />
      <rect y={400} width={800} height={8} fill="#9E947F" />
      {/* 비계 */}
      {[70, 190, 310].map((x) => (
        <rect key={x} x={x} y={120} width={9} height={290} fill="#5F5A52" />
      ))}
      {[200, 300].map((y) => (
        <rect key={y} x={60} y={y} width={270} height={14} fill="#C99A5B" />
      ))}
      <rect x={60} y={200} width={270} height={4} fill="#E99517" />
      <rect x={60} y={160} width={140} height={6} fill="#F5A623" />
      {[70, 190].map((x) => (
        <rect key={x} x={x} y={150} width={6} height={50} fill="#F5A623" />
      ))}
      <path d="M79 214 L190 300 M190 214 L79 300 M199 214 L310 300 M310 214 L199 300" stroke="#8E887D" strokeWidth={4} />
      {/* 인양 로프·자재 */}
      <rect x={360} y={20} width={140} height={12} fill="#5F5A52" />
      <line x1={405} y1={32} x2={405} y2={210} stroke="#25221E" strokeWidth={3} />
      <rect x={370} y={210} width={72} height={40} fill="#C99A5B" stroke="#AD7F45" strokeWidth={3} />
      {/* 개구부 */}
      <path d="M470 420 H670 L700 500 H450 Z" fill="#2B2824" />
      <path d="M470 420 H670 L660 446 H480 Z" fill="#45403a" />
      {/* 작업자 */}
      <g transform="translate(250 200) scale(0.9)">
        <Worker x={0} y={0} />
      </g>
      <g transform="translate(410 520) scale(1.15)">
        <Worker x={0} y={0} />
      </g>
      <g transform="translate(740 520) scale(1.15)">
        <Worker x={0} y={0} flip />
      </g>
      <rect x={14} y={556} width={232} height={30} rx={6} fill="rgba(37,34,30,.8)" />
      <text x={130} y={576} textAnchor="middle" fontSize={15} fontWeight={700} fill="#fff">
        데모 현장 이미지 (일러스트)
      </text>
    </svg>
  );
}

export const SCENE_KEYS = Object.keys(SCENES);
