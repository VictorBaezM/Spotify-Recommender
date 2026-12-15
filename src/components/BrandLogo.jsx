/**
 * Custom obsidian-and-emerald vinyl resonance emblem shared across the sidebar
 * header and login screen (matching public/favicon.svg).
 *
 * @param {{ size?: number, className?: string }} props
 */
export function BrandLogo({ size = 36, className = '' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <radialGradient id="brandDiscBg" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#1d252c" />
          <stop offset="65%" stopColor="#0e1116" />
          <stop offset="100%" stopColor="#090b0e" />
        </radialGradient>
        <linearGradient id="brandEmeraldArc" x1="12" y1="12" x2="52" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="55%" stopColor="#1ed760" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="url(#brandDiscBg)" stroke="url(#brandEmeraldArc)" strokeWidth="2.5" />
      <circle cx="32" cy="32" r="22" stroke="#ffffff" strokeOpacity="0.12" strokeWidth="1.25" />
      <path d="M16.5 23.5A18 18 0 0 1 41.5 16.5" stroke="url(#brandEmeraldArc)" strokeWidth="2.75" strokeLinecap="round" />
      <path d="M47.5 40.5A18 18 0 0 1 22.5 47.5" stroke="url(#brandEmeraldArc)" strokeWidth="2.75" strokeLinecap="round" strokeOpacity="0.8" />
      <path d="M22.2 26.2A11.5 11.5 0 0 1 38 22.2" stroke="#ffffff" strokeOpacity="0.3" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="32" cy="32" r="9.5" fill="#1ed760" />
      <path d="M29.6 27.6L36.8 32L29.6 36.4V27.6Z" fill="#090b0e" />
    </svg>
  );
}
