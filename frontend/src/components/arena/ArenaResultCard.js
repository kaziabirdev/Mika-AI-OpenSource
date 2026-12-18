import React, { useState } from 'react';
import {
  Trophy,
  Copy,
  Check,
  MessageSquarePlus,
  Loader2,
  Clock,
  CheckCircle2,
  AlertCircle,
  Ban
} from 'lucide-react';

export default function ArenaResultCard({
  result,
  totalModels,
  isWinner,
  onPickWinner,
  onSendToChat
}) {
  const [copied, setCopied] = useState(false);
  const st = result.status || 'queued';

  const handleCopy = () => {
    if (!result.text) return;
    navigator.clipboard?.writeText(result.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className={`rounded-xl border p-3 flex flex-col min-h-[220px] max-h-[380px] transition-colors ${
        isWinner
          ? 'bg-amber-500/5 border-amber-500/50'
          : 'bg-[var(--mika-surface)] border-[var(--mika-border)]'
      }`}
    >
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[var(--mika-border)]">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[var(--mika-text)] truncate">
            {result.label || result.model_id}
          </div>
          <div className="text-[10px] text-[var(--mika-text-muted)] truncate">
            {result.model_id}
          </div>
        </div>

        <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border bg-[var(--mika-surface-2)] border-[var(--mika-border)] text-[var(--mika-text-muted)]">
          {st === 'streaming' && <Loader2 className="w-3 h-3 animate-spin text-amber-500" />}
          {st === 'done' && <CheckCircle2 className="w-3 h-3 text-emerald-500" />}
          {st === 'error' && <AlertCircle className="w-3 h-3 text-rose-500" />}
          {st === 'cancelled' && <Ban className="w-3 h-3 text-slate-400" />}
          {st === 'queued' && <Clock className="w-3 h-3" />}
          {st === 'queued' ? `Queued ${(result.index ?? 0) + 1}/${totalModels}` : st}
        </span>
      </div>

      {/* Response Body */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 text-xs text-[var(--mika-text)] whitespace-pre-wrap leading-relaxed">
        {result.error ? (
          <div className="text-rose-500">{result.error}</div>
        ) : result.text ? (
          result.text
        ) : (
          <span className="text-[var(--mika-text-muted)] italic">
            {st === 'streaming' ? 'Generating response...' : 'Waiting in sequential queue...'}
          </span>
        )}
      </div>

      {/* Benchmark Footer + Actions */}
      <div className="shrink-0 pt-2 mt-2 border-t border-[var(--mika-border)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-[var(--mika-text-muted)]">
          {typeof result.ttft_ms === 'number' && <span>TTFT {result.ttft_ms}ms</span>}
          {typeof result.tokens_per_sec === 'number' && <span>{result.tokens_per_sec} tok/s</span>}
          {typeof result.elapsed_ms === 'number' && <span>{(result.elapsed_ms / 1000).toFixed(2)}s</span>}
          {typeof result.token_count === 'number' && <span>{result.token_count} tok</span>}
        </div>

        <div className="flex items-center gap-1">
          {st === 'done' && onPickWinner && (
            <button
              type="button"
              onClick={() => onPickWinner(result.model_id)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                isWinner
                  ? 'bg-amber-500 text-white'
                  : 'bg-[var(--mika-surface-2)] text-[var(--mika-text)] hover:border-amber-500/40'
              }`}
            >
              <Trophy className="w-3 h-3" />
              {isWinner ? 'Winner' : 'Pick Winner'}
            </button>
          )}
          {result.text && (
            <button
              type="button"
              onClick={handleCopy}
              title="Copy response"
              className="p-1.5 rounded-lg bg-[var(--mika-surface-2)] text-[var(--mika-text)] hover:opacity-80"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            </button>
          )}
          {result.text && onSendToChat && (
            <button
              type="button"
              onClick={() => onSendToChat(result.text)}
              title="Send to Chat"
              className="p-1.5 rounded-lg bg-amber-600 text-white hover:bg-amber-500"
            >
              <MessageSquarePlus className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
