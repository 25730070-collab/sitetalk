import React, { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { LuChevronLeft, LuCircleCheck, LuCircleAlert, LuInfo, LuLoaderCircle, LuHouse, LuPlus, LuClipboardList, LuSettings, LuX } from 'react-icons/lu';
import type { Lang } from '../types';
import { useSyncState } from '../services/sync';

// ───────────────────────── 라우터 (해시 동기화 / 독립 인스턴스 지원) ─────────────────────────
export const ROUTES = ['start', 'split', 'f-home', 'f-records', 'f-settings', 'f-session', 'f-capture', 'f-analysis', 'f-script', 'f-lang', 'f-video', 'f-approve', 'f-share', 'f-fixes', 'f-notices', 'w', 'admin', 'admin-sites', 'admin-workers', 'admin-risk', 'admin-fixes', 'admin-reports', 'admin-notices'] as const;
export type RouteName = (typeof ROUTES)[number];
export interface Route {
  name: RouteName;
  param?: string;
}
const SORTED = [...ROUTES].sort((a, b) => b.length - a.length);
export function parseHash(h: string): Route | null {
  const s = h.replace(/^#/, '');
  if (!s) return null;
  for (const n of SORTED) {
    if (s === n) return { name: n };
    if (s.startsWith(n + '-')) return { name: n, param: s.slice(n.length + 1) };
  }
  return null;
}
export const toHash = (r: Route) => (r.param ? `${r.name}-${r.param}` : r.name);

interface RouterValue {
  route: Route;
  nav: (name: RouteName, param?: string, opts?: { replace?: boolean }) => void;
  back: (fallback?: Route) => void;
  scoped: boolean; // 동시 시연 화면처럼 해시와 분리된 인스턴스
  entry: RouteName; // 처음 열린 화면 (근로자 링크로 바로 들어왔는지 판단)
}
const RouterCtx = createContext<RouterValue>(null as any);
export const useRouter = () => useContext(RouterCtx);

const LAST_KEY = 'sitetalk:last-route';
export function RouterProvider({ initial, sync, children }: { initial: Route; sync: boolean; children: React.ReactNode }) {
  const [route, setRoute] = useState<Route>(() => {
    if (!sync) return initial;
    try {
      const fromHash = parseHash(location.hash);
      if (fromHash) return fromHash;
      const last = sessionStorage.getItem(LAST_KEY);
      if (last) return parseHash(last) ?? initial;
    } catch {
      /* ignore */
    }
    return initial;
  });
  const stack = useRef<Route[]>([]);
  const entry = useRef<RouteName>(route.name).current;
  useEffect(() => {
    if (!sync) return;
    const on = () => {
      const r = parseHash(location.hash);
      if (r) setRoute(r);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, [sync]);
  useEffect(() => {
    if (!sync) return;
    try {
      sessionStorage.setItem(LAST_KEY, toHash(route));
      if (location.hash.replace(/^#/, '') !== toHash(route)) history.replaceState(null, '', `#${toHash(route)}`);
    } catch {
      /* 샌드박스에서 실패해도 앱 내부 상태로 계속 동작 */
    }
  }, [route, sync]);
  const nav = useCallback((name: RouteName, param?: string, opts?: { replace?: boolean }) => {
    setRoute((cur) => {
      if (!opts?.replace) stack.current.push(cur);
      return { name, param };
    });
  }, []);
  const back = useCallback((fallback?: Route) => {
    const prev = stack.current.pop();
    setRoute(prev ?? fallback ?? { name: 'start' });
  }, []);
  return <RouterCtx.Provider value={{ route, nav, back, scoped: !sync, entry }}>{children}</RouterCtx.Provider>;
}

// ───────────────────────── 토스트 ─────────────────────────
type ToastT = { id: number; msg: string; kind: 'info' | 'success' | 'error' };
let toasts: ToastT[] = [];
const tl = new Set<() => void>();
let tid = 1;
export function toast(msg: string, kind: ToastT['kind'] = 'info', ms = 2600) {
  const t = { id: tid++, msg, kind };
  // 한 번에 하나만 표시 — 여러 개가 겹쳐 화면 제목을 가리던 문제 수정
  toasts = [t];
  tl.forEach((f) => f());
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    tl.forEach((f) => f());
  }, ms);
}
export function Toasts() {
  const list = useSyncExternalStore((f) => (tl.add(f), () => tl.delete(f)), () => toasts, () => toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <span className="ic">{t.kind === 'success' ? <LuCircleCheck size={18} /> : t.kind === 'error' ? <LuCircleAlert size={18} /> : <LuInfo size={18} />}</span>
          <span>{t.msg}</span>
        </div>
      ))}
    </div>
  );
}

// ───────────────────────── 모달 / 확인창 ─────────────────────────
export function Modal({ open, onClose, children, wide, label }: { open: boolean; onClose: () => void; children: React.ReactNode; wide?: boolean; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => {
      const el = ref.current?.querySelector<HTMLElement>('[data-autofocus], button, input, textarea, select');
      el?.focus();
    }, 30);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && ref.current) {
        const f = Array.from(ref.current.querySelectorAll<HTMLElement>('button:not(:disabled), input, textarea, select, [tabindex="0"]'));
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', key);
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={label} ref={ref}>
        {children}
      </div>
    </div>
  );
}

type ConfirmOpts = { title: string; body?: React.ReactNode; ok?: string; cancel?: string; danger?: boolean };
let confirmState: (ConfirmOpts & { resolve: (v: boolean) => void }) | null = null;
const cl = new Set<() => void>();
export function confirmDialog(o: ConfirmOpts): Promise<boolean> {
  return new Promise((resolve) => {
    confirmState = { ...o, resolve };
    cl.forEach((f) => f());
  });
}
export function ConfirmHost() {
  const st = useSyncExternalStore((f) => (cl.add(f), () => cl.delete(f)), () => confirmState, () => confirmState);
  const close = (v: boolean) => {
    st?.resolve(v);
    confirmState = null;
    cl.forEach((f) => f());
  };
  return (
    <Modal open={!!st} onClose={() => close(false)} label={st?.title ?? ''}>
      {st && (
        <>
          <div className="col gap-8">
            <h2 className="t-h2">{st.title}</h2>
            {st.body && <div className="t-body t-ink2">{st.body}</div>}
          </div>
          <div className="acts">
            <button className="btn btn-line btn-md" onClick={() => close(false)}>
              {st.cancel ?? '취소'}
            </button>
            <button className={`btn btn-md ${st.danger ? 'btn-danger' : 'btn-dark'}`} onClick={() => close(true)} data-autofocus>
              {st.ok ?? '확인'}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

// ───────────────────────── 작은 컴포넌트 ─────────────────────────
export function Btn({ busy, children, className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return (
    <button {...p} className={`btn ${className}`} disabled={p.disabled || busy} aria-busy={busy || undefined}>
      {busy && <LuLoaderCircle className="spin" size={18} aria-hidden />}
      {children}
    </button>
  );
}

export const Badge = ({ tone = 'gray', children }: { tone?: 'gray' | 'info' | 'warn' | 'safe' | 'danger' | 'ink' | 'demo' | 'line'; children: React.ReactNode }) => (
  <span className={`badge badge-${tone}`}>{children}</span>
);

export function Empty({ icon, title, desc, action }: { icon: React.ReactNode; title: string; desc?: string; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="ic">{icon}</div>
      <div className="t-h3" style={{ color: 'var(--ink)' }}>
        {title}
      </div>
      {desc && <div className="t-sm">{desc}</div>}
      {action}
    </div>
  );
}

export function StepIndicator({ steps, current }: { steps: string[]; current: number }) {
  return (
    <div className="steps" aria-label={`진행 단계 ${current + 1}/${steps.length}: ${steps[current]}`}>
      {steps.map((s, i) => (
        <div key={s} className={`s ${i < current ? 'done' : i === current ? 'now' : ''}`} aria-current={i === current ? 'step' : undefined}>
          <div className="bar" />
          <div className="lbl">{s}</div>
        </div>
      ))}
    </div>
  );
}

const SHORT_SYNC = { on: '실시간 동기화', off: '동기화', connecting: '연결 중', slow: '지연', error: '동기화 오류' } as const;

export function SyncDot({ short }: { short?: boolean }) {
  const s = useSyncState();
  const map = { on: ['#55d08f', '기기 간 실시간 동기화'], off: ['#8a877f', '같은 브라우저 내 동기화'], connecting: ['#f5a623', '동기화 연결 중'], slow: ['#f5a623', '동기화 응답 지연'], error: ['#e24b3b', '동기화 오류 · 이 기기에만 저장'] } as const;
  const [c, l] = map[s];
  return (
    <span className="row gap-4" title={l}>
      <span className="sync-dot" style={{ background: c }} />
      <span>{short ? SHORT_SYNC[s] : l}</span>
    </span>
  );
}

export function DemoBar({ compact, text }: { compact?: boolean; text?: string }) {
  const { nav, scoped, route, entry } = useRouter();
  // 근로자가 QR 링크로 바로 들어온 경우에는 시연 메뉴(관리자 화면 진입점)를 숨긴다
  const hideMenu = scoped || (route.name === 'w' && entry === 'w');
  return (
    <div className="demo-bar" role="note">
      <span className="tag">DEMO</span>
      <span className="grow demo-txt">{text ?? (compact ? '데모 모드' : '데모 모드 · 인증·발송 미연동')}</span>
      {!compact && !text && <SyncDot short />}
      {!hideMenu && (
        <button onClick={() => nav('start')} aria-label="시연 메뉴로 이동">
          시연 메뉴
        </button>
      )}
    </div>
  );
}

export function MHead({ title, onBack, right }: { title: React.ReactNode; onBack?: () => void; right?: React.ReactNode }) {
  return (
    <header className="m-head">
      {onBack ? (
        <button className="btn btn-ghost btn-icon" onClick={onBack} aria-label="뒤로 가기">
          <LuChevronLeft size={24} />
        </button>
      ) : (
        <span style={{ width: 8 }} />
      )}
      <h1 className="title ellipsis">{title}</h1>
      {right}
    </header>
  );
}

export function ForemanNav({ active }: { active: 'home' | 'new' | 'records' | 'settings' }) {
  const { nav } = useRouter();
  const items = [
    { k: 'home', label: '홈', icon: <LuHouse size={22} />, go: () => nav('f-home') },
    { k: 'new', label: '교육 만들기', icon: <span className="fab"><LuPlus size={20} /></span>, go: () => nav('f-capture') },
    { k: 'records', label: 'TBM 기록', icon: <LuClipboardList size={22} />, go: () => nav('f-records') },
    { k: 'settings', label: '설정', icon: <LuSettings size={22} />, go: () => nav('f-settings') },
  ] as const;
  return (
    <nav className="m-nav" aria-label="반장 앱 메뉴">
      {items.map((it) => (
        <button key={it.k} onClick={it.go} aria-current={active === it.k ? 'page' : undefined}>
          {it.icon}
          {it.label}
        </button>
      ))}
    </nav>
  );
}

export function CloseBtn({ onClick, label = '닫기' }: { onClick: () => void; label?: string }) {
  return (
    <button className="btn btn-ghost btn-icon" onClick={onClick} aria-label={label}>
      <LuX size={22} />
    </button>
  );
}

// ───────────────────────── 국기 (SVG) ─────────────────────────
const star = (cx: number, cy: number, r: number, rot = -90) => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.4 : r;
    const a = ((rot + i * 36) * Math.PI) / 180;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(2)},${(cy + rr * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
};
export function Flag({ lang, small }: { lang: Lang; small?: boolean }) {
  const cls = `flag ${small ? 'flag-sm' : ''}`;
  const body = (() => {
    switch (lang) {
      case 'vi':
        return (
          <>
            <rect width="36" height="24" fill="#DA251D" />
            <polygon points={star(18, 12.5, 7)} fill="#FFDD00" />
          </>
        );
      case 'zh':
        return (
          <>
            <rect width="36" height="24" fill="#DE2910" />
            <polygon points={star(6, 6, 3.6)} fill="#FFDE00" />
            {[
              [12, 2.4],
              [14.4, 4.8],
              [14.4, 8.4],
              [12, 10.8],
            ].map(([x, y], i) => (
              <polygon key={i} points={star(x, y, 1.2, -60)} fill="#FFDE00" />
            ))}
          </>
        );
      case 'km':
        return (
          <>
            <rect width="36" height="24" fill="#032EA1" />
            <rect y="6" width="36" height="12" fill="#E00025" />
            <path d="M11 16h14v1.4H11z M12.5 13h11v3h-11z M14 10.5h8V13h-8z M17 7.5h2v3h-2z M14.6 9h1.2v1.5h-1.2z M20.2 9h1.2v1.5h-1.2z" fill="#fff" />
          </>
        );
      case 'ne':
        return (
          <>
            <rect width="36" height="24" fill="#fff" />
            <path d="M11 1 L24 11.5 H15 L24 23 H11 Z" fill="#DC143C" stroke="#003893" strokeWidth="1.2" strokeLinejoin="round" />
            <circle cx="15" cy="8.2" r="1.6" fill="#fff" />
            <circle cx="15" cy="18" r="2" fill="#fff" />
          </>
        );
      case 'uz':
        return (
          <>
            <rect width="36" height="24" fill="#1EB53A" />
            <rect width="36" height="16" fill="#fff" />
            <rect width="36" height="8" fill="#0099B5" />
            <rect y="7.6" width="36" height="0.8" fill="#CE1126" />
            <rect y="15.6" width="36" height="0.8" fill="#CE1126" />
            <circle cx="6" cy="4" r="2.6" fill="#fff" />
            <circle cx="7" cy="4" r="2.3" fill="#0099B5" />
            {[10, 12, 14].map((x) => (
              <circle key={x} cx={x} cy={2.6} r="0.5" fill="#fff" />
            ))}
            {[10, 12, 14].map((x) => (
              <circle key={x} cx={x} cy={4.4} r="0.5" fill="#fff" />
            ))}
          </>
        );
      default:
        return (
          <>
            <rect width="36" height="24" fill="#fff" />
            <circle cx="18" cy="12" r="5.4" fill="#0047A0" />
            <path d="M12.6 12 a5.4 5.4 0 0 1 10.8 0 a2.7 2.7 0 0 1 -5.4 0 a2.7 2.7 0 0 0 -5.4 0z" fill="#CD2E3A" />
            <g fill="#000">
              <rect x="5" y="4" width="5" height="0.8" transform="rotate(33 7.5 4.4)" />
              <rect x="26" y="4" width="5" height="0.8" transform="rotate(-33 28.5 4.4)" />
              <rect x="5" y="19" width="5" height="0.8" transform="rotate(-33 7.5 19.4)" />
              <rect x="26" y="19" width="5" height="0.8" transform="rotate(33 28.5 19.4)" />
            </g>
          </>
        );
    }
  })();
  return (
    <svg className={cls} viewBox="0 0 36 24" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      {body}
    </svg>
  );
}

export function useBusy() {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false); // 중복 제출 방지
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (lock.current) return undefined;
    lock.current = true;
    setBusy(true);
    try {
      return await fn();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, []);
  return [busy, run] as const;
}
