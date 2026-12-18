import React, { useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Check,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  GitBranch,
  Headphones,
  Layers,
  Play,
  Presentation,
  Video,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/apiConfig';

const TOOL_CARD_RE = /<!--MIKA_TOOL_CARD:([\s\S]*?)-->/g;

export function parseToolCards(rawText = '') {
  const text = String(rawText || '');
  const cards = [];
  const cleanedText = text.replace(TOOL_CARD_RE, (_m, jsonStr) => {
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed && typeof parsed === 'object') cards.push(parsed);
    } catch {
      // Ignore malformed marker
    }
    return '';
  });
  return { cards, cleanedText };
}

function resolveUrl(u) {
  if (!u) return '';
  return u.startsWith('http') ? u : `${API_BASE_URL}${u}`;
}

export default function InlineToolCard({
  card,
  onOpenStudio = null,
  onOpenArtifact = null,
}) {
  const [copiedCommit, setCopiedCommit] = useState(false);
  if (!card || typeof card !== 'object') return null;

  const studioBtn = card.studio_id && onOpenStudio && (
    <button
      type="button"
      onClick={() => onOpenStudio(card.studio_id)}
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--mika-surface-2)] hover:bg-[var(--mika-accent-soft)] text-[var(--mika-text)] border border-[var(--mika-border)] cursor-pointer"
    >
      Open Full Studio
      <ArrowUpRight size={12} />
    </button>
  );

  if (card.type === 'slide_deck') {
    return (
      <div className="my-2.5 rounded-2xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Presentation size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="text-xs font-semibold text-[var(--mika-text)] truncate">{card.title}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px]">
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
              {card.slide_count} slides
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[var(--mika-surface-2)] text-[var(--mika-text-muted)] border border-[var(--mika-border)]">
              {card.theme}
            </span>
          </div>
        </div>

        {Array.isArray(card.slides_preview) && card.slides_preview.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            {card.slides_preview.map((s, idx) => (
              <div key={idx} className="rounded-lg border border-[var(--mika-border)] bg-[var(--mika-surface-2)]/60 px-2.5 py-1.5">
                <div className="text-[10px] text-[var(--mika-text-muted)]">Slide {idx + 1}</div>
                <div className="text-[11px] font-medium text-[var(--mika-text)] truncate">{s.heading}</div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {card.preview_html && onOpenArtifact && (
            <button
              type="button"
              onClick={() => onOpenArtifact({ title: card.title, language: 'html', code: card.preview_html })}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
            >
              <Play size={11} />
              Preview in Canvas
            </button>
          )}
          {card.pptx_url && (
            <a
              href={resolveUrl(card.pptx_url)}
              download
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--mika-surface-2)] hover:bg-[var(--mika-accent-soft)] text-[var(--mika-text)] border border-[var(--mika-border)]"
            >
              <Download size={11} />
              Download .PPTX
            </a>
          )}
          {studioBtn}
        </div>
      </div>
    );
  }

  if (card.type === 'sql_analyst') {
    const cols = Array.isArray(card.columns) ? card.columns : [];
    const rows = Array.isArray(card.rows) ? card.rows : [];
    return (
      <div className="my-2.5 rounded-2xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database size={15} className="text-sky-600 dark:text-sky-400" />
            <span className="text-xs font-semibold text-[var(--mika-text)]">SQL Query Result</span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-[var(--mika-text-muted)]">
            <span>{card.row_count} rows</span>
            <span>·</span>
            <span>{card.elapsed_ms} ms</span>
          </div>
        </div>
        {card.sql && (
          <pre className="text-[11px] font-mono bg-[var(--mika-surface-2)] border border-[var(--mika-border)] rounded-xl px-2.5 py-1.5 overflow-x-auto text-[var(--mika-text)]">
            {card.sql}
          </pre>
        )}
        {cols.length > 0 && rows.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-[var(--mika-border)]">
            <table className="w-full text-[11px] text-left">
              <thead className="bg-[var(--mika-surface-2)] text-[var(--mika-text-muted)]">
                <tr>
                  {cols.map((c) => (
                    <th key={c} className="px-2.5 py-1.5 font-semibold whitespace-nowrap">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--mika-border)]">
                {rows.map((r, idx) => (
                  <tr key={idx}>
                    {cols.map((c, ci) => (
                      <td key={c} className="px-2.5 py-1 text-[var(--mika-text)] whitespace-nowrap">
                        {String(Array.isArray(r) ? r[ci] ?? '' : r?.[c] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-end">{studioBtn}</div>
      </div>
    );
  }

  if (card.type === 'git_reviewer') {
    const riskColors = {
      high: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
      medium: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      low: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    };
    const riskCls = riskColors[card.risk_level] || riskColors.low;
    return (
      <div className="my-2.5 rounded-2xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitBranch size={15} className="text-violet-600 dark:text-violet-400" />
            <span className="text-xs font-semibold text-[var(--mika-text)]">Git Review ({card.branch})</span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px]">
            <span className={`px-2 py-0.5 rounded-full border font-semibold uppercase ${riskCls}`}>
              {card.risk_level} risk
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[var(--mika-surface-2)] border border-[var(--mika-border)] text-[var(--mika-text-muted)]">
              {card.findings_count} findings
            </span>
          </div>
        </div>
        {Array.isArray(card.findings_preview) && card.findings_preview.length > 0 && (
          <div className="space-y-1">
            {card.findings_preview.map((f, idx) => (
              <div key={idx} className="text-[11px] text-[var(--mika-text)] bg-[var(--mika-surface-2)]/60 rounded-lg px-2.5 py-1">
                <span className="font-semibold uppercase text-[10px] mr-1.5">[{f.severity}]</span>
                <span>{f.message}</span>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {card.commit_message && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(card.commit_message);
                setCopiedCommit(true);
                setTimeout(() => setCopiedCommit(false), 1600);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
            >
              {copiedCommit ? <Check size={11} /> : <Copy size={11} />}
              {copiedCommit ? 'Copied Commit' : 'Copy Commit'}
            </button>
          )}
          {studioBtn}
        </div>
      </div>
    );
  }

  if (card.type === 'podcast_overview' || card.type === 'video_studio') {
    const isPodcast = card.type === 'podcast_overview';
    const mediaUrl = resolveUrl(isPodcast ? card.audio_url : card.dubbed_url);
    return (
      <div className="my-2.5 rounded-2xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isPodcast ? <Headphones size={15} className="text-violet-500" /> : <Video size={15} className="text-rose-500" />}
            <span className="text-xs font-semibold text-[var(--mika-text)]">{card.title}</span>
          </div>
          {studioBtn}
        </div>
        {mediaUrl && (
          <audio controls src={mediaUrl} className="w-full h-9" />
        )}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {card.srt_url && (
            <a href={resolveUrl(card.srt_url)} download className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--mika-border)] bg-[var(--mika-surface-2)]">
              <Download size={11} /> .SRT
            </a>
          )}
          {card.vtt_url && (
            <a href={resolveUrl(card.vtt_url)} download className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--mika-border)] bg-[var(--mika-surface-2)]">
              <Download size={11} /> .VTT
            </a>
          )}
        </div>
      </div>
    );
  }

  if (card.type === 'python_sandbox') {
    const charts = Array.isArray(card.charts) ? card.charts : [];
    return (
      <div className="my-2.5 rounded-2xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Code2 size={15} className="text-emerald-600 dark:text-emerald-400" />
            <span className="text-xs font-semibold text-[var(--mika-text)]">Python Sandbox</span>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--mika-surface-2)] border border-[var(--mika-border)] text-[var(--mika-text-muted)]">
            {card.elapsed_ms} ms
          </span>
        </div>
        {card.stdout_preview && (
          <pre className="text-[11px] font-mono bg-[var(--mika-surface-2)] border border-[var(--mika-border)] rounded-xl px-2.5 py-1.5 overflow-x-auto text-[var(--mika-text)]">
            {card.stdout_preview}
          </pre>
        )}
        {charts.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {charts.map((c, idx) => (
              <img key={idx} src={resolveUrl(c)} alt={`Sandbox chart ${idx + 1}`} className="rounded-xl border border-[var(--mika-border)] max-h-48 object-contain bg-white" />
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {card.code && onOpenArtifact && (
            <button
              type="button"
              onClick={() => onOpenArtifact({ title: 'Python Sandbox', language: 'python', code: card.code })}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
            >
              <BarChart3 size={11} />
              Open in Canvas
            </button>
          )}
          {studioBtn}
        </div>
      </div>
    );
  }

  return (
    <div className="my-2.5 rounded-2xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3.5 flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--mika-text)]">
          <Layers size={14} className="text-emerald-600 dark:text-emerald-400" />
          <span>{card.title || 'Studio Result'}</span>
        </div>
        {card.summary && (
          <p className="text-[11px] text-[var(--mika-text-muted)] mt-0.5 line-clamp-2">{card.summary}</p>
        )}
      </div>
      <div className="flex items-center gap-2">
        {card.preview_url && (
          <a
            href={resolveUrl(card.preview_url)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] border border-[var(--mika-border)] bg-[var(--mika-surface-2)]"
          >
            <ExternalLink size={11} />
            Open
          </a>
        )}
        {studioBtn}
      </div>
    </div>
  );
}
