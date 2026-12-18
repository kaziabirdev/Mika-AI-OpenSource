import React from 'react';
import {
  ExternalLink,
  X,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  Check,
  Copy,
  MessageSquarePlus
} from 'lucide-react';
import { getSourceChipLabel, getSourceMarkdownTitle } from '../../utils/browserSources';

export function SensitiveApprovalCard({ pendingApproval, onApproveAgent }) {
  if (!pendingApproval) return null;

  return (
    <div className="p-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 space-y-2.5 shadow-sm">
      <div className="flex items-start gap-2">
        <ShieldAlert size={16} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
            Approval Required
          </p>
          <p className="text-[11px] text-[var(--mika-text-secondary)] break-words">
            Agent wants to <span className="font-semibold uppercase">{pendingApproval.action}</span> on{' '}
            <span className="font-semibold text-[var(--mika-text-primary)]">
              &ldquo;{pendingApproval.element_text}&rdquo;
            </span>
          </p>
          {pendingApproval.thought && (
            <p className="text-[10px] text-[var(--mika-text-muted)] italic">
              {pendingApproval.thought}
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onApproveAgent?.(true)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
        >
          <Check size={12} />
          <span>Approve</span>
        </button>
        <button
          type="button"
          onClick={() => onApproveAgent?.(false)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer"
        >
          <X size={12} />
          <span>Deny</span>
        </button>
      </div>
    </div>
  );
}

export default function LiveBrowserLogAndCards({
  finalAnswer,
  active,
  dismissedAnswerKey,
  resultKey,
  onDismissAnswer,
  copiedResult,
  onCopyFinalAnswer,
  onSendResultToChat,
  activeGoal,
  sources = [],
  logs = [],
  logsExpanded,
  onToggleLogs
}) {
  return (
    <>
      {/* Agent Final Answer Result Card (dismissible so Action Log stays easy to inspect) */}
      {finalAnswer && !active && dismissedAnswerKey !== resultKey && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 size={13} />
              <span>Agent Result</span>
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onCopyFinalAnswer}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-white/80 dark:bg-slate-800 hover:bg-white dark:hover:bg-slate-700 text-[var(--mika-text-primary)] border border-[var(--mika-border-subtle)] transition-colors cursor-pointer"
              >
                {copiedResult ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                <span>{copiedResult ? 'Copied' : 'Copy'}</span>
              </button>
              {onSendResultToChat && (
                <button
                  type="button"
                  onClick={() => onSendResultToChat(finalAnswer, activeGoal, sources)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                >
                  <MessageSquarePlus size={11} />
                  <span>Send to Chat</span>
                </button>
              )}
              <button
                type="button"
                onClick={onDismissAnswer}
                className="p-1 rounded-lg text-[var(--mika-text-muted)] hover:text-[var(--mika-text-primary)] hover:bg-white/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="Dismiss result card"
                aria-label="Dismiss agent result"
              >
                <X size={13} />
              </button>
            </div>
          </div>
          <p className="text-xs text-[var(--mika-text-primary)] whitespace-pre-wrap leading-relaxed">
            {finalAnswer}
          </p>

          {Array.isArray(sources) && sources.length > 0 && (
            <div className="pt-1.5 border-t border-emerald-500/20 flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--mika-text-muted)] mr-0.5">
                Sources
              </span>
              {sources.map((src, idx) => (
                <a
                  key={`${src.url}-${idx}`}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={getSourceMarkdownTitle(src)}
                  className="inline-flex items-center gap-1 max-w-[170px] px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--mika-bg-surface)] hover:bg-emerald-500/10 text-[var(--mika-text-secondary)] hover:text-emerald-700 dark:hover:text-emerald-300 border border-[var(--mika-border-subtle)] transition-colors"
                >
                  <span className="truncate">{getSourceChipLabel(src)}</span>
                  <ExternalLink size={9} className="shrink-0 opacity-75" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Action Log (shares the single middle scroll container — zero double scrollbars) */}
      <div className="rounded-2xl border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-elevated)] overflow-hidden">
        <button
          type="button"
          onClick={onToggleLogs}
          className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
        >
          <span className="text-xs font-semibold text-[var(--mika-text-primary)]">
            Action Log ({logs.length})
          </span>
          {logsExpanded ? (
            <ChevronUp size={14} className="text-[var(--mika-text-muted)]" />
          ) : (
            <ChevronDown size={14} className="text-[var(--mika-text-muted)]" />
          )}
        </button>

        {logsExpanded && (
          <div className="border-t border-[var(--mika-border-subtle)] divide-y divide-[var(--mika-border-subtle)]">
            {logs.length === 0 ? (
              <div className="px-3.5 py-4 text-center text-[11px] text-[var(--mika-text-muted)]">
                No browser activity recorded yet.
              </div>
            ) : (
              logs.map((entry) => {
                const isErr = entry.status === 'error';
                const isWarn = entry.status === 'warning';
                const isOk = entry.status === 'success';
                return (
                  <div key={entry.id} className="px-3.5 py-2 flex items-start gap-2 text-[11px]">
                    <span className="font-mono text-[10px] text-[var(--mika-text-muted)] shrink-0 mt-0.5">
                      {entry.timestamp}
                    </span>
                    <div className="mt-0.5 shrink-0">
                      {isErr ? (
                        <AlertCircle size={12} className="text-rose-500" />
                      ) : isWarn ? (
                        <ShieldAlert size={12} className="text-amber-500" />
                      ) : isOk ? (
                        <CheckCircle2 size={12} className="text-emerald-500" />
                      ) : (
                        <span className="block w-1.5 h-1.5 mt-1 rounded-full bg-emerald-500/80" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-[var(--mika-text-primary)] break-words">
                        {entry.action}
                      </p>
                      {entry.detail && (
                        <p className="text-[10px] text-[var(--mika-text-muted)] truncate">
                          {entry.detail}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </>
  );
}
