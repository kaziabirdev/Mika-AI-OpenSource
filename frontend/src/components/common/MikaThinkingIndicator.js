import React, { useId } from 'react';

const MARK_STYLES = `
@keyframes mikaMStrokeDraw {
  0% { stroke-dashoffset: 1; opacity: 0.4; }
  38% { stroke-dashoffset: 0; opacity: 1; }
  68% { stroke-dashoffset: 0; opacity: 1; }
  100% { stroke-dashoffset: -1; opacity: 0.4; }
}
@keyframes mikaMBreath {
  0%, 100% { filter: drop-shadow(0 0 2px rgba(16, 185, 129, 0.22)); transform: scale(1); }
  50% { filter: drop-shadow(0 0 7px rgba(52, 211, 153, 0.55)); transform: scale(1.045); }
}
@keyframes mikaMTextShimmer {
  0% { background-position: 200% 50%; }
  100% { background-position: -200% 50%; }
}
.mika-m-mark { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
.mika-m-mark-inner { display: inline-flex; transform-origin: center; will-change: transform, filter; }
.mika-m-think-text { color: var(--mika-text-muted); }
@media (prefers-reduced-motion: no-preference) {
  .mika-m-mark-inner { animation: mikaMBreath 2.6s ease-in-out infinite; }
  .mika-m-stroke {
    stroke-dasharray: 1;
    animation: mikaMStrokeDraw 2.1s cubic-bezier(0.65, 0, 0.35, 1) infinite;
  }
  .mika-m-think-text {
    background-image: linear-gradient(100deg, var(--mika-text-muted) 0%, var(--mika-text-muted) 34%, #34d399 50%, var(--mika-text-muted) 66%, var(--mika-text-muted) 100%);
    background-size: 220% 100%;
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
    animation: mikaMTextShimmer 2.4s linear infinite;
  }
}
@media (prefers-reduced-motion: reduce) {
  .mika-m-stroke { stroke-dasharray: none; }
}
`;

const M_PATH = 'M4.5 18V6.5L12 13.5L19.5 6.5V18';

/**
 * Branded animated "M" monogram + shimmering status text for assistant turns.
 * Pure CSS keyframes; respects prefers-reduced-motion.
 */
export default function MikaThinkingIndicator({ statusText = 'Thinking...', size = 20, className = '' }) {
  const gradientId = `mika-m-grad-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <span
      className={`inline-flex items-center gap-2 select-none ${className}`}
      role="status"
      aria-live="polite"
    >
      <style>{MARK_STYLES}</style>
      <span
        className="mika-m-mark text-emerald-600 dark:text-emerald-400"
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        <span className="mika-m-mark-inner" style={{ width: size, height: size }}>
          <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id={gradientId} x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#10b981" />
                <stop offset="50%" stopColor="#2dd4bf" />
                <stop offset="100%" stopColor="#34d399" />
              </linearGradient>
            </defs>
            <path
              d={M_PATH}
              stroke="currentColor"
              strokeOpacity="0.16"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              className="mika-m-stroke"
              d={M_PATH}
              stroke={`url(#${gradientId})`}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength="1"
            />
            <circle cx="4.5" cy="18" r="1.15" fill="#34d399" />
          </svg>
        </span>
      </span>
      <span className="mika-m-think-text text-xs font-medium tracking-wide">{statusText}</span>
    </span>
  );
}
