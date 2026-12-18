import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import MikaThinkingIndicator from './ThinkingIndicator';
import { parseReasoningContent } from './bubble/messageParsers';

export { parseReasoningContent };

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

  const durationLabel = elapsedSec > 0 ? `${elapsedSec}s` : 'a moment';

  return (
    <div className="mb-3">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] transition-colors cursor-pointer"
      >
        {isLive ? (
          <>
            <MikaThinkingIndicator size={16} />
            <span>Thinking... {elapsedSec > 0 ? `${elapsedSec}s` : ''}</span>
          </>
        ) : (
          <span>Thought for {durationLabel}</span>
        )}
        <ChevronDown
          size={13}
          className={`transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
        />
      </button>

      {expanded && (
        <div className="mt-2 border-l-2 border-[var(--mika-border)] pl-3 text-[12.5px] leading-relaxed text-[var(--mika-text-muted)] whitespace-pre-wrap break-words max-h-56 overflow-y-auto composer-scrollbar">
          {thinking || (isLive ? 'Reasoning...' : '')}
        </div>
      )}
    </div>
  );
}
