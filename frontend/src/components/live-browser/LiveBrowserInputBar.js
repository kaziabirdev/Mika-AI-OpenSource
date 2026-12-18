import React from 'react';
import {
  Globe,
  AlertCircle,
  Play,
  Bot
} from 'lucide-react';

export default function LiveBrowserInputBar({
  internetEnabled,
  onEnableInternet,
  inputMode,
  onSelectInputMode,
  isAgentBlocked,
  isBrowserToolEnabled,
  active,
  agentGoal,
  onAgentGoalChange,
  agentStartUrl,
  onAgentStartUrlChange,
  onAgentSubmit,
  testUrl,
  onTestUrlChange,
  onTestNavigate,
  navError
}) {
  return (
    <div className="shrink-0 px-3.5 pb-3 pt-2 border-t border-[var(--mika-border-subtle)] bg-[var(--mika-bg-canvas)] space-y-2">
      {!internetEnabled && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs">
          <span className="truncate font-medium">
            Offline Mode is active — Live Browser is paused.
          </span>
          {onEnableInternet && (
            <button
              type="button"
              onClick={() => onEnableInternet()}
              className="shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
            >
              Go Online
            </button>
          )}
        </div>
      )}
      <div className="rounded-2xl border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-elevated)] p-2.5 space-y-2">
        <div className="inline-flex rounded-xl p-0.5 bg-[var(--mika-bg-surface)] border border-[var(--mika-border-subtle)] w-full">
          <button
            type="button"
            onClick={() => onSelectInputMode('agent')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              inputMode === 'agent'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-[var(--mika-text-secondary)] hover:text-[var(--mika-text-primary)]'
            }`}
          >
            <Bot size={12} />
            <span>Agent Task</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectInputMode('url')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              inputMode === 'url'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-[var(--mika-text-secondary)] hover:text-[var(--mika-text-primary)]'
            }`}
          >
            <Globe size={12} />
            <span>Open URL</span>
          </button>
        </div>

        {inputMode === 'agent' ? (
          <form onSubmit={onAgentSubmit} className="space-y-2">
            {isAgentBlocked && (
              <div className="flex items-start gap-2 px-2.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-300 text-[11px] leading-snug">
                <AlertCircle size={13} className="shrink-0 mt-0.5" />
                <span>
                  {!isBrowserToolEnabled
                    ? 'Live Browser is turned off in Tools & Skills.'
                    : 'Current model cannot run autonomous browser tasks. Switch to a 7B+ local or Cloud model.'}
                </span>
              </div>
            )}
            <textarea
              rows={2}
              value={agentGoal}
              onChange={(e) => onAgentGoalChange(e.target.value)}
              disabled={!internetEnabled || isAgentBlocked}
              placeholder="Describe a web task (e.g., Search Wikipedia for Alan Turing and summarize)..."
              aria-label="Browser agent task goal"
              className="w-full px-3 py-2 rounded-xl text-xs border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-surface)] text-[var(--mika-text-primary)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-2 focus:ring-emerald-500/40 resize-none disabled:opacity-50"
            />
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={agentStartUrl}
                onChange={(e) => onAgentStartUrlChange(e.target.value)}
                disabled={!internetEnabled || isAgentBlocked}
                placeholder="Start URL (optional, e.g. wikipedia.org)"
                aria-label="Optional start URL"
                className="flex-1 min-w-0 px-3 py-1.5 rounded-xl text-xs border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-surface)] text-[var(--mika-text-primary)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!internetEnabled || active || isAgentBlocked || !agentGoal.trim()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors cursor-pointer shrink-0"
              >
                <Bot size={12} />
                <span>Run Agent</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={onTestNavigate} className="flex items-center gap-1.5">
            <input
              type="text"
              value={testUrl}
              onChange={(e) => onTestUrlChange(e.target.value)}
              disabled={!internetEnabled}
              placeholder="example.com or https://..."
              aria-label="Open URL"
              className="flex-1 min-w-0 px-3 py-1.5 rounded-xl text-xs border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-surface)] text-[var(--mika-text-primary)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!internetEnabled || active || !testUrl.trim()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors cursor-pointer shrink-0"
            >
              <Play size={11} />
              <span>Open URL</span>
            </button>
          </form>
        )}

        {navError && (
          <p className="text-[11px] text-rose-500 px-1">{navError}</p>
        )}
      </div>
    </div>
  );
}
