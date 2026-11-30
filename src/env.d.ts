// 오프라인 빌드 환경에 @types/react가 없어 최소 타입 선언으로 검사한다.
declare module '*.css';
declare module 'react' {
  const React: any;
  export default React;
  export type ReactNode = any;
  export type FC<P = {}> = (p: P) => any;
  export type ButtonHTMLAttributes<T> = any;
  export type PointerEvent<T = any> = any;
  export type KeyboardEvent<T = any> = any;
  export type MouseEvent<T = any> = any;
  export type CSSProperties = any;
  export function useState<S>(init: S | (() => S)): [S, (v: S | ((p: S) => S)) => void];
  export function useState<S = undefined>(): [S | undefined, (v: S | undefined | ((p: S | undefined) => S | undefined)) => void];
  export function useReducer(...a: any[]): any;
  export function useEffect(fn: () => any, deps?: any[]): void;
  export function useLayoutEffect(fn: () => any, deps?: any[]): void;
  export function useMemo<T>(fn: () => T, deps: any[]): T;
  export function useCallback<T>(fn: T, deps: any[]): T;
  export function useRef<T>(init: T): { current: T };
  export function useRef<T>(init: T | null): { current: T | null };
  export function useRef<T = undefined>(): { current: T | undefined };
  export function useContext<T = any>(c: any): T;
  export function createContext<T>(v: T): any;
  export function useSyncExternalStore<T>(sub: (cb: () => void) => () => void, get: () => T, server?: () => T): T;
  export function useImperativeHandle(ref: any, fn: () => any, deps?: any[]): void;
  export function forwardRef<R, P = {}>(fn: (p: P, ref: any) => any): (p: P & { ref?: any; key?: any }) => any;
  export const Fragment: any;
}
declare module 'react/jsx-runtime' {
  export const jsx: any;
  export const jsxs: any;
  export const Fragment: any;
}
declare module 'react-dom/client' {
  export function createRoot(el: Element): { render(n: any): void };
}
declare namespace JSX {
  interface IntrinsicElements {
    [k: string]: any;
  }
  interface IntrinsicAttributes {
    key?: any;
  }
  type Element = any;
}
declare namespace React {
  type ReactNode = any;
  type ButtonHTMLAttributes<T> = any;
  type PointerEvent<T = any> = any;
  type KeyboardEvent<T = any> = any;
  type MouseEvent<T = any> = any;
  type CSSProperties = any;
  type FC<P = {}> = (p: P) => any;
}
