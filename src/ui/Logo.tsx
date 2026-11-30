/** SITETALK 로고 마크 — 주황 바탕 + 말풍선 + 안전모 (파비콘과 같은 모양) */
export function LogoMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={'logo-mark' + (className ? ' ' + className : '')}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="64" height="64" rx="15" fill="#F5A623" />
      <path
        d="M17 12h30a8 8 0 0 1 8 8v17a8 8 0 0 1-8 8H30l-9.6 8.3a1.2 1.2 0 0 1-2-.9V45H17a8 8 0 0 1-8-8V20a8 8 0 0 1 8-8z"
        fill="#25221E"
      />
      <path d="M20 35.6a12 12 0 0 1 24 0z" fill="#F5A623" />
      <rect x="29.3" y="20.6" width="5.4" height="10" rx="2.7" fill="#FFD27A" />
      <rect x="15.5" y="34.6" width="33" height="5" rx="2.5" fill="#F5A623" />
    </svg>
  );
}
