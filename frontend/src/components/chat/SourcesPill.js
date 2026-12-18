import React, { useMemo, useState } from 'react';
import { ExternalLink, Globe } from 'lucide-react';
import { extractDomain } from './bubble/messageParsers';

function FaviconBadge({ domain, internetEnabled }) {
  const [failed, setFailed] = useState(false);
  const initial = (domain || 'W').charAt(0).toUpperCase();

  if (!internetEnabled || failed || !domain || domain === 'web') {
    return (
      <span className="w-4 h-4 rounded-full bg-[var(--mika-surface-2)] border border-[var(--mika-border)] flex items-center justify-center text-[9px] font-semibold text-[var(--mika-text-muted)] shrink-0">
        {domain && domain !== 'web' ? initial : <Globe size={10} />}
      </span>
    );
  }

  return (
    <img
      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`}
      alt=""
      onError={() => setFailed(true)}
      className="w-4 h-4 rounded-full bg-white border border-[var(--mika-border)] object-cover shrink-0"
    />
  );
}

export default function SourcesPill({ sources = [], internetEnabled = true }) {
  const [open, setOpen] = useState(false);

  const uniqueSources = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const src of sources || []) {
      const url = String(src?.url || src?.href || '').trim();
      if (!url || seen.has(url)) continue;
      seen.add(url);
      const domain = src?.domain || extractDomain(url);
      out.push({
        url,
        domain,
        title: String(src?.title || domain || url).trim(),
      });
    }
    return out;
  }, [sources]);

  if (uniqueSources.length === 0) return null;

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] transition-colors cursor-pointer"
      >
        <span className="flex items-center -space-x-1.5">
          {uniqueSources.slice(0, 4).map((s) => (
            <FaviconBadge key={s.url} domain={s.domain} internetEnabled={internetEnabled} />
          ))}
        </span>
        <span>
          Sources{uniqueSources.length > 1 ? ` (${uniqueSources.length})` : ''}
        </span>
      </button>

      {open && (
        <div className="mt-2 rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-2 space-y-1 max-w-xl">
          {uniqueSources.map((s) => (
            <a
              key={s.url}
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--mika-surface-2)] transition-colors group"
            >
              <div className="flex items-center gap-2 min-w-0">
                <FaviconBadge domain={s.domain} internetEnabled={internetEnabled} />
                <span className="text-xs font-medium text-[var(--mika-text)] truncate">
                  {s.title}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--mika-surface-2)] text-[var(--mika-text-muted)] shrink-0">
                  {s.domain}
                </span>
              </div>
              <ExternalLink size={12} className="text-[var(--mika-text-muted)] group-hover:text-[var(--mika-text)] shrink-0" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
