export const STATUS_META = {
  idle: {
    label: 'Idle',
    dot: 'bg-slate-400 dark:bg-slate-500',
    pill: 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300'
  },
  starting: {
    label: 'Starting',
    dot: 'bg-amber-500 animate-pulse',
    pill: 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
  },
  navigating: {
    label: 'Navigating',
    dot: 'bg-emerald-500 animate-pulse',
    pill: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
  },
  observing: {
    label: 'Observing',
    dot: 'bg-blue-500 animate-pulse',
    pill: 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
  },
  extracting: {
    label: 'Observing',
    dot: 'bg-blue-500 animate-pulse',
    pill: 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
  },
  thinking: {
    label: 'Deciding...',
    dot: 'bg-violet-500 animate-pulse',
    pill: 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
  },
  deciding: {
    label: 'Deciding...',
    dot: 'bg-violet-500 animate-pulse',
    pill: 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
  },
  awaiting_approval: {
    label: 'Approval',
    dot: 'bg-amber-500 animate-pulse',
    pill: 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
  },
  stopped: {
    label: 'Stopped',
    dot: 'bg-rose-500',
    pill: 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
  },
  error: {
    label: 'Error',
    dot: 'bg-rose-500',
    pill: 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
  }
};

export function normalizeInputUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('://')) return trimmed;
  if (/^(file|javascript|data|about):/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function formatElapsed(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}
