import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Sparkles } from 'lucide-react';
import { parseReasoningContent } from './bubble/messageParsers';

export { parseReasoningContent };

export function formatThinkingDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return s === 0 ? `${m}m` : `${m}m ${s}s`;
  }
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m}m`;
}

export default function ThinkingAccordion({ thinking = '', isLive = false }) {
  const [expanded, setExpanded] = useState(Boolean(isLive));
  const [elapsedSec, setElapsedSec] = useState(0);
  const startRef = useRef(Date.now());
  const wasLiveRef = useRef(Boolean(isLive));

  useEffect(() => {
    if (isLive) {
      if (!wasLiveRef.current) {
        startRef.current = Date.now();
        setElapsedSec(0);
      }
      setExpanded(true);
      const timer = setInterval(() => {
        setElapsedSec(Math.max(1, Math.round((Date.now() - startRef.current) / 1000)));
      }, 1000);
      wasLiveRef.current = true;
      return () => clearInterval(timer);
    }

    if (wasLiveRef.current) {
      setElapsedSec((prev) => Math.max(1, prev || Math.round((Date.now() - startRef.current) / 1000)));
      setExpanded(false);
      wasLiveRef.current = false;
    }
    return undefined;
  }, [isLive]);

  if (!thinking && !isLive) return null;

  const durationLabel = elapsedSec > 0 ? formatThinkingDuration(elapsedSec) : 'a moment';

  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="py-0.5 px-1 -ml-1 rounded-md inline-flex items-center gap-1.5 text-[12.5px] font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/60 transition-colors cursor-pointer"
      >
        <Sparkles
          className={`w-3.5 h-3.5 shrink-0 ${
            isLive ? 'text-emerald-500 animate-pulse' : 'text-zinc-400 dark:text-zinc-500'
          }`}
        />
        <span>
          {isLive
            ? elapsedSec > 0
              ? `Thinking · ${formatThinkingDuration(elapsedSec)}`
              : 'Thinking…'
            : `Thought for ${durationLabel}`}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
        />
      </button>

      {expanded && (
        <div className="mt-1.5 ml-1.5 pl-3 border-l-2 border-zinc-200 dark:border-zinc-700/80 max-h-60 overflow-y-auto text-[12px] leading-relaxed text-zinc-500 dark:text-zinc-400 whitespace-pre-wrap break-words composer-scrollbar">
          {thinking || (isLive ? 'Reasoning...' : '')}
        </div>
      )}
    </div>
  );
}
