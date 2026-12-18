import React, { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  AlertCircle,
  Clock,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  MessageSquarePlus,
  Square,
  ExternalLink
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/apiConfig';

const STATUS_BADGE = {
  queued: 'bg-slate-500/10 text-slate-500 border-slate-500/20',
  running: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
  done: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  error: 'bg-rose-500/10 text-rose-600 dark:text-rose-300 border-rose-500/30'
};

export default function WorkflowRunViewer({
  runState,
  isRunning,
  onStopRun,
  onSendToChat
}) {
  const [expandedSteps, setExpandedSteps] = useState({});
  const [copied, setCopied] = useState(false);

  if (!runState) return null;

  const steps = runState.steps || [];
  const finalOutput = runState.final_output || '';
  const media = runState.media || [];
  const sources = runState.sources || [];

  const toggleExpand = (idx) => {
    setExpandedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleCopyReport = () => {
    if (!finalOutput) return;
    navigator.clipboard?.writeText(finalOutput);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--mika-border)]">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[var(--mika-text)]">
            {runState.workflow_name || 'Crew Execution'}
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--mika-surface-2)] text-[var(--mika-text-muted)] border border-[var(--mika-border)]">
            {runState.status || (isRunning ? 'running' : 'done')}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {isRunning && onStopRun && (
            <button
              type="button"
              onClick={onStopRun}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-rose-600 text-white hover:bg-rose-500"
            >
              <Square className="w-3 h-3" />
              Stop Run
            </button>
          )}
          {finalOutput && (
            <>
              <button
                type="button"
                onClick={handleCopyReport}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)] hover:opacity-80"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Copied' : 'Copy Final Report'}
              </button>
              {onSendToChat && (
                <button
                  type="button"
                  onClick={() => onSendToChat(finalOutput)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-indigo-600 text-white hover:bg-indigo-500"
                >
                  <MessageSquarePlus className="w-3 h-3" />
                  Send to Chat
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Step Cards */}
      <div className="space-y-1.5">
        {steps.map((s, idx) => {
          const st = s.status || 'queued';
          const isOpen = !!expandedSteps[idx] || st === 'error';
          return (
            <div key={s.step_id || idx} className="rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface-2)]/50 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleExpand(idx)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {st === 'running' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500 shrink-0" />
                  ) : st === 'done' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : st === 'error' ? (
                    <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-[var(--mika-text-muted)] shrink-0" />
                  )}
                  <span className="font-medium text-[var(--mika-text)] truncate">
                    {s.step_name || `Agent ${idx + 1}`}
                  </span>
                  <span className="text-[10px] text-[var(--mika-text-muted)]">
                    ({s.role} · {s.tool})
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {typeof s.elapsed_ms === 'number' && (
                    <span className="text-[10px] text-[var(--mika-text-muted)]">{s.elapsed_ms}ms</span>
                  )}
                  <span className={`px-2 py-0.5 rounded-full text-[10px] border ${STATUS_BADGE[st] || STATUS_BADGE.queued}`}>
                    {st}
                  </span>
                  {isOpen ? <ChevronDown className="w-3.5 h-3.5 text-[var(--mika-text-muted)]" /> : <ChevronRight className="w-3.5 h-3.5 text-[var(--mika-text-muted)]" />}
                </div>
              </button>

              {isOpen && (s.output || s.error) && (
                <div className="px-3 pb-2.5 pt-1 border-t border-[var(--mika-border)] text-xs">
                  {s.error ? (
                    <div className="text-rose-500 whitespace-pre-wrap">{s.error}</div>
                  ) : (
                    <div className="text-[var(--mika-text)] whitespace-pre-wrap max-h-48 overflow-y-auto leading-relaxed">
                      {s.output}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Media & Sources */}
      {media.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {media.map((m, i) => {
            const url = m.url?.startsWith('http') ? m.url : `${API_BASE_URL}${m.url}`;
            return (
              <a
                key={i}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 hover:opacity-85"
              >
                <ExternalLink className="w-3 h-3" />
                {m.label || m.type}
              </a>
            );
          })}
        </div>
      )}

      {sources.length > 0 && (
        <div className="text-[11px] text-[var(--mika-text-muted)]">
          Sources: {sources.map((s) => s.title || s.file_path || s.url).filter(Boolean).join(', ')}
        </div>
      )}

      {finalOutput && (
        <div className="rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface-2)]/40 p-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--mika-text-muted)] mb-1">
            Final Synthesized Output
          </div>
          <div className="text-xs text-[var(--mika-text)] whitespace-pre-wrap max-h-56 overflow-y-auto leading-relaxed">
            {finalOutput}
          </div>
        </div>
      )}
    </div>
  );
}
