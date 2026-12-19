import React, { useState, useRef, useEffect, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import {
  Cloud,
  Cpu,
  Plus,
  X,
  Columns,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  RotateCcw,
  Award,
  Sparkles,
  Loader2,
  Clock,
  AlertCircle,
  Ban,
  Trash2,
  Search,
  ChevronDown
} from 'lucide-react';
import ThinkingAccordion, { parseReasoningContent } from './ThinkingAccordion';
import { normalizeLatexDelimiters } from './bubble/messageParsers';
import { stripMikaMarkers } from '../../hooks/useCompareMode';

function formatElapsed(ms) {
  if (typeof ms !== 'number' || ms <= 0) return '';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function CompareMarkdown({ content = '', isLive = false }) {
  const { cleaned } = useMemo(() => stripMikaMarkers(content || ''), [content]);
  const parsed = useMemo(() => parseReasoningContent(cleaned), [cleaned]);
  const isThinkingLive = Boolean(isLive && parsed.hasThink && !parsed.isClosed);
  const renderedAnswer = useMemo(
    () => normalizeLatexDelimiters(parsed.answer || ''),
    [parsed.answer]
  );

  return (
    <div className="min-w-0">
      {parsed.hasThink && (
        <ThinkingAccordion thinking={parsed.thinking} isLive={isThinkingLive} />
      )}
      {renderedAnswer ? (
        <div className="prose prose-sm dark:prose-invert max-w-none break-words text-[13.5px] leading-relaxed prose-p:my-2 prose-pre:my-2 prose-pre:bg-slate-900 prose-pre:text-slate-100 prose-pre:rounded-xl prose-pre:p-3 prose-pre:overflow-x-auto prose-code:text-[12px] prose-code:before:content-none prose-code:after:content-none prose-headings:my-2.5 prose-ul:my-1.5 prose-ol:my-1.5 prose-li:my-0.5 prose-table:text-xs">
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkMath]}
            rehypePlugins={[rehypeKatex]}
            components={{
              a: ({ href, children, ...props }) => (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-600 dark:text-emerald-400 underline decoration-emerald-500/40 hover:decoration-emerald-500"
                  {...props}
                >
                  {children}
                </a>
              )
            }}
          >
            {renderedAnswer}
          </ReactMarkdown>
        </div>
      ) : null}
    </div>
  );
}

function StatusPill({ status, statusText, elapsedMs }) {
  if (status === 'queued') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25 whitespace-nowrap">
        <Clock size={11} className="shrink-0" />
        <span className="truncate max-w-[140px]">Queued…</span>
      </span>
    );
  }
  if (status === 'loading') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25 whitespace-nowrap">
        <Loader2 size={11} className="shrink-0 animate-spin" />
        <span className="truncate max-w-[140px]">{statusText || 'Loading…'}</span>
      </span>
    );
  }
  if (status === 'streaming') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 whitespace-nowrap">
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-80" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
        </span>
        <span>Streaming…</span>
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/25 whitespace-nowrap">
        <AlertCircle size={11} className="shrink-0" />
        <span>Error</span>
      </span>
    );
  }
  if (status === 'stopped') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-400/25 whitespace-nowrap">
        <Ban size={11} className="shrink-0" />
        <span>Stopped</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-mono font-medium bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/70 whitespace-nowrap">
      {formatElapsed(elapsedMs) || 'Done'}
    </span>
  );
}

function CompareModelCard({
  entry,
  isFocused,
  isBest,
  canClose,
  onToggleFocus,
  onCloseColumn,
  onRegenerate,
  onToggleBest,
  hasWallpaper
}) {
  const [copied, setCopied] = useState(false);
  const { model, status, statusText, text, error, elapsedMs } = entry;
  const isLive = status === 'loading' || status === 'streaming';

  const handleCopy = async () => {
    const { cleaned } = stripMikaMarkers(text || '');
    const parsed = parseReasoningContent(cleaned);
    const toCopy = (parsed.answer || cleaned || '').trim();
    if (!toCopy) return;
    try {
      await navigator.clipboard.writeText(toCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <div
      className={`group flex flex-col rounded-2xl border transition-all duration-200 min-w-[280px] md:min-w-0 ${
        isFocused ? 'min-h-[380px] max-h-[72vh]' : 'min-h-[280px] max-h-[540px]'
      } ${
        isBest
          ? 'border-emerald-500/70 ring-2 ring-emerald-500/20 shadow-md shadow-emerald-500/5'
          : 'border-[var(--color-border)] hover:border-slate-300 dark:hover:border-slate-700 shadow-xs'
      } ${
        hasWallpaper
          ? 'bg-white/85 dark:bg-[#0d1320]/85 backdrop-blur-md'
          : 'bg-white dark:bg-[#111827]'
      }`}
    >
      {/* Card Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--color-border)] rounded-t-2xl bg-slate-50/70 dark:bg-slate-900/50">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border ${
              model.isCloud
                ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25'
                : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
            }`}
          >
            {model.isCloud ? <Cloud size={13} /> : <Cpu size={13} />}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[12.5px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                {model.name}
              </span>
              <span
                className={`shrink-0 px-1.5 py-0.2 rounded-md text-[9.5px] font-semibold uppercase tracking-wide border ${
                  model.isCloud
                    ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70'
                }`}
              >
                {model.isCloud ? 'Cloud' : 'Local'}
              </span>
              {isBest && (
                <span className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-md text-[9.5px] font-semibold bg-emerald-600 text-white">
                  <Award size={9} />
                  Best
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <StatusPill status={status} statusText={statusText} elapsedMs={elapsedMs} />
          <button
            type="button"
            onClick={onToggleFocus}
            title={isFocused ? 'Back to Compare Grid' : 'Expand / Focus'}
            aria-label={isFocused ? 'Back to Compare Grid' : 'Expand model card'}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {isFocused ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
          {canClose && (
            <button
              type="button"
              onClick={onCloseColumn}
              title="Remove model column"
              aria-label={`Remove ${model.name}`}
              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Card Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 composer-scrollbar">
        {status === 'error' && error ? (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
            {error}
          </div>
        ) : text && text.trim().length > 0 ? (
          <CompareMarkdown content={text} isLive={isLive} />
        ) : status === 'queued' ? (
          <div className="flex flex-col items-start gap-1.5 py-6 text-xs text-amber-700 dark:text-amber-300/90">
            <div className="inline-flex items-center gap-2 font-medium">
              <Clock size={14} className="shrink-0" />
              <span>{statusText || 'Queued (waiting for local engine)...'}</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Local GGUF models run sequentially to protect CPU/RAM and avoid lock contention.
            </p>
          </div>
        ) : status === 'loading' ? (
          <div className="flex items-center gap-2 py-6 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 size={14} className="animate-spin text-emerald-500 shrink-0" />
            <span>{statusText || 'Waiting for first token…'}</span>
          </div>
        ) : status === 'stopped' ? (
          <div className="py-6 text-xs text-slate-400 italic">Generation stopped.</div>
        ) : (
          <div className="py-6 text-xs text-slate-400 italic">No response generated.</div>
        )}
      </div>

      {/* Card Footer */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-t border-[var(--color-border)] bg-slate-50/40 dark:bg-slate-900/30 rounded-b-2xl">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCopy}
            disabled={!text || !text.trim()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            title="Copy answer"
          >
            {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={onRegenerate}
            disabled={isLive || status === 'queued'}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            title="Regenerate only this model"
          >
            <RotateCcw size={12} />
            <span>Regenerate</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleBest}
          disabled={status !== 'done' || !text?.trim()}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer ${
            isBest
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-[var(--color-border)] hover:border-emerald-500/50 hover:text-emerald-700 dark:hover:text-emerald-300'
          }`}
          title={isBest ? 'Remove Best Answer highlight' : 'Mark as Best Answer'}
        >
          <Award size={12} />
          <span>{isBest ? 'Best Answer' : 'Best'}</span>
        </button>
      </div>
    </div>
  );
}

function ConsensusBlock({ turn, availableModels, onGenerateConsensus, hasWallpaper }) {
  const completedEntries = Object.values(turn.responses || {}).filter(
    (r) => r.status === 'done' && r.text && r.text.trim().length > 0
  );
  const canSynthesize = completedEntries.length >= 2;
  const defaultSynth = useMemo(() => {
    return [...completedEntries].sort((a, b) => {
      if (a.model.isCloud !== b.model.isCloud) return a.model.isCloud ? -1 : 1;
      return (a.elapsedMs || 999999) - (b.elapsedMs || 999999);
    })[0]?.model;
  }, [completedEntries]);

  const [selectedSynthKey, setSelectedSynthKey] = useState('');
  const [copied, setCopied] = useState(false);

  const effectiveSynth = useMemo(() => {
    if (selectedSynthKey) {
      const fromAll = availableModels.all.find((m) => m.key === selectedSynthKey);
      if (fromAll) return fromAll;
    }
    return defaultSynth || null;
  }, [selectedSynthKey, availableModels.all, defaultSynth]);

  if (!canSynthesize && !turn.consensus) return null;

  const isRunning =
    turn.consensus &&
    (turn.consensus.status === 'loading' || turn.consensus.status === 'streaming');

  const handleCopyConsensus = async () => {
    const { cleaned } = stripMikaMarkers(turn.consensus?.text || '');
    const parsed = parseReasoningContent(cleaned);
    const toCopy = (parsed.answer || cleaned || '').trim();
    if (!toCopy) return;
    try {
      await navigator.clipboard.writeText(toCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <div className="mt-3 space-y-2.5">
      {/* Compact Trigger Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-2xl border border-emerald-500/30 ${
          hasWallpaper
            ? 'bg-emerald-50/85 dark:bg-emerald-950/50 backdrop-blur-md'
            : 'bg-emerald-50/60 dark:bg-emerald-950/25'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="text-xs font-medium text-emerald-900 dark:text-emerald-200 truncate">
            {completedEntries.length} models finished — synthesize one best answer
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {availableModels.all.length > 0 && (
            <select
              value={selectedSynthKey || effectiveSynth?.key || ''}
              onChange={(e) => setSelectedSynthKey(e.target.value)}
              disabled={isRunning}
              aria-label="Consensus synthesizer model"
              className="h-8 px-2.5 rounded-xl text-[11.5px] font-medium bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-emerald-500/30 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 max-w-[190px]"
            >
              {availableModels.all.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.name} ({m.isCloud ? 'Cloud' : 'Local'})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => onGenerateConsensus(turn.id, effectiveSynth)}
            disabled={isRunning || !effectiveSynth}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl text-[11.5px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            {isRunning ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Sparkles size={13} />
            )}
            <span>{turn.consensus?.text ? 'Regenerate Consensus' : '✦ Generate Combined Answer (Consensus)'}</span>
          </button>
        </div>
      </div>

      {/* Rendered Consensus Card */}
      {turn.consensus && (
        <div
          className={`rounded-2xl border border-emerald-500/50 ring-1 ring-emerald-500/15 overflow-hidden shadow-sm ${
            hasWallpaper
              ? 'bg-white/90 dark:bg-[#0d1421]/90 backdrop-blur-md'
              : 'bg-white dark:bg-[#101827]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-emerald-500/20 bg-emerald-500/5">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-[12.5px] font-semibold text-slate-900 dark:text-slate-100">
                Combined Answer (Consensus)
              </span>
              {turn.consensus.model?.name && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  via {turn.consensus.model.name}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <StatusPill
                status={turn.consensus.status}
                statusText={turn.consensus.statusText}
                elapsedMs={turn.consensus.elapsedMs}
              />
              {turn.consensus.text && (
                <button
                  type="button"
                  onClick={handleCopyConsensus}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  title="Copy combined answer"
                >
                  {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="px-4 py-3.5 max-h-[520px] overflow-y-auto composer-scrollbar">
            {turn.consensus.status === 'error' && turn.consensus.error ? (
              <div className="text-xs text-rose-600 dark:text-rose-400">{turn.consensus.error}</div>
            ) : turn.consensus.text ? (
              <CompareMarkdown
                content={turn.consensus.text}
                isLive={isRunning}
              />
            ) : (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 size={14} className="animate-spin text-emerald-500" />
                <span>{turn.consensus.statusText || 'Synthesizing best answer…'}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function CompareView({
  compareViewMode,
  setCompareViewMode,
  focusedModelKey,
  setFocusedModelKey,
  selectedModels = [],
  availableModels = { local: [], cloud: [], all: [] },
  addCompareModel,
  removeCompareModel,
  replaceCompareModel,
  turns = [],
  isComparing = false,
  regenerateModel,
  selectBestAnswer,
  generateConsensus,
  clearCompareTurns,
  currentWallpaper = ''
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [swapTargetKey, setSwapTargetKey] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [swapSearchQuery, setSwapSearchQuery] = useState('');
  const pickerRef = useRef(null);
  const swapRef = useRef(null);
  const bottomRef = useRef(null);
  const hasWallpaper = Boolean(currentWallpaper);

  useEffect(() => {
    const handleOutside = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setPickerOpen(false);
      }
      if (swapRef.current && !swapRef.current.contains(e.target)) {
        setSwapTargetKey(null);
      }
    };
    if (pickerOpen || swapTargetKey) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [pickerOpen, swapTargetKey]);

  useEffect(() => {
    if (turns.length > 0 && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [turns.length]);

  const filteredCloud = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (availableModels.cloud || []).filter((m) =>
      !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || (m.providerLabel || '').toLowerCase().includes(q)
    );
  }, [availableModels.cloud, searchQuery]);

  const filteredLocal = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (availableModels.local || []).filter((m) =>
      !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q)
    );
  }, [availableModels.local, searchQuery]);

  const swapFilteredCloud = useMemo(() => {
    const q = swapSearchQuery.trim().toLowerCase();
    return (availableModels.cloud || []).filter((m) =>
      !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || (m.providerLabel || '').toLowerCase().includes(q)
    );
  }, [availableModels.cloud, swapSearchQuery]);

  const swapFilteredLocal = useMemo(() => {
    const q = swapSearchQuery.trim().toLowerCase();
    return (availableModels.local || []).filter((m) =>
      !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q)
    );
  }, [availableModels.local, swapSearchQuery]);

  const gridClassForCount = (count) => {
    if (count >= 4) return 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4';
    if (count === 3) return 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';
    return 'grid-cols-1 md:grid-cols-2';
  };

  return (
    <main
      className={`flex-1 flex flex-col px-3 sm:px-5 pt-2 pb-6 transition-colors duration-200 ${
        hasWallpaper ? 'bg-transparent' : 'bg-[var(--color-bg)]'
      }`}
    >
      {/* Compare Sub-Bar */}
      <div
        className={`sticky top-0 z-20 -mx-3 sm:-mx-5 px-3 sm:px-5 py-2 mb-3 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2 ${
          hasWallpaper
            ? 'bg-white/80 dark:bg-[#0B0F19]/80 backdrop-blur-md'
            : 'bg-[var(--color-bg)]/95 backdrop-blur-md'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {/* Compare / Focus Toggle */}
          <div className="inline-flex items-center p-0.5 rounded-xl border border-[var(--color-border)] bg-slate-100/90 dark:bg-slate-900/80 shrink-0">
            <button
              type="button"
              onClick={() => setCompareViewMode('compare')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[10px] text-[11.5px] font-medium transition-all cursor-pointer ${
                compareViewMode === 'compare'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Columns size={13} />
              <span>Compare</span>
            </button>
            <button
              type="button"
              onClick={() => setCompareViewMode('focus')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[10px] text-[11.5px] font-medium transition-all cursor-pointer ${
                compareViewMode === 'focus'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Maximize2 size={12} />
              <span>Focus</span>
            </button>
          </div>

          {/* Selected Model Chips */}
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {selectedModels.map((m) => {
              const isSwapOpen = swapTargetKey === m.key;
              return (
                <div
                  key={m.key}
                  ref={isSwapOpen ? swapRef : null}
                  className="relative"
                >
                  <span
                    className={`inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-xl text-[11.5px] font-medium border transition-colors ${
                      isSwapOpen || (compareViewMode === 'focus' && focusedModelKey === m.key)
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500/50 text-emerald-800 dark:text-emerald-200'
                        : 'bg-white dark:bg-slate-900/80 border-[var(--color-border)] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {m.isCloud ? (
                      <Cloud size={12} className="text-sky-500 shrink-0" />
                    ) : (
                      <Cpu size={12} className="text-emerald-500 shrink-0" />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedModelKey(m.key);
                        setPickerOpen(false);
                        setSwapSearchQuery('');
                        setSwapTargetKey((prev) => (prev === m.key ? null : m.key));
                      }}
                      className="max-w-[150px] truncate cursor-pointer hover:underline decoration-emerald-500/60"
                      title={`Click to swap ${m.name} (${m.isCloud ? 'Cloud' : 'Local'})`}
                    >
                      {m.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (swapTargetKey === m.key) setSwapTargetKey(null);
                        removeCompareModel(m.key);
                      }}
                      title={`Remove ${m.name}`}
                      aria-label={`Remove ${m.name}`}
                      className="p-0.5 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <X size={11} />
                    </button>
                  </span>

                  {isSwapOpen && replaceCompareModel && (
                    <div className="absolute left-0 top-full mt-1.5 w-72 rounded-2xl border border-[var(--color-border)] bg-white dark:bg-[#111827] shadow-xl z-50 overflow-hidden">
                      <div className="px-3 py-2 border-b border-[var(--color-border)] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Swap <span className="font-semibold text-slate-800 dark:text-slate-100">{m.name}</span> with:
                      </div>
                      <div className="p-2 border-b border-[var(--color-border)]">
                        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                          <Search size={13} className="text-slate-400 shrink-0" />
                          <input
                            type="text"
                            value={swapSearchQuery}
                            onChange={(e) => setSwapSearchQuery(e.target.value)}
                            placeholder="Search replacement model..."
                            autoFocus
                            className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="max-h-64 overflow-y-auto p-1.5 space-y-2 composer-scrollbar">
                        {swapFilteredCloud.length > 0 && (
                          <div>
                            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Cloud Models
                            </div>
                            {swapFilteredCloud.map((opt) => {
                              const isCurrent = opt.key === m.key;
                              const isTaken = !isCurrent && selectedModels.some((x) => x.key === opt.key);
                              return (
                                <button
                                  key={opt.key}
                                  type="button"
                                  disabled={isTaken}
                                  onClick={() => {
                                    if (!isCurrent) replaceCompareModel(m.key, opt);
                                    setSwapTargetKey(null);
                                  }}
                                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-left text-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                    isCurrent
                                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Cloud size={12} className="text-sky-500 shrink-0" />
                                    <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                                      {opt.name}
                                    </span>
                                  </div>
                                  <span className="text-[10px] text-slate-400 shrink-0">
                                    {isCurrent ? 'Current' : isTaken ? 'Selected' : opt.providerLabel}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {swapFilteredLocal.length > 0 && (
                          <div>
                            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Local GGUF
                            </div>
                            {swapFilteredLocal.map((opt) => {
                              const isCurrent = opt.key === m.key;
                              const isTaken = !isCurrent && selectedModels.some((x) => x.key === opt.key);
                              return (
                                <button
                                  key={opt.key}
                                  type="button"
                                  disabled={isTaken}
                                  onClick={() => {
                                    if (!isCurrent) replaceCompareModel(m.key, opt);
                                    setSwapTargetKey(null);
                                  }}
                                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-left text-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                    isCurrent
                                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Cpu size={12} className="text-emerald-500 shrink-0" />
                                    <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                                      {opt.name}
                                    </span>
                                  </div>
                                  <span className="text-[10px] text-slate-400 shrink-0">
                                    {isCurrent ? 'Current' : isTaken ? 'Selected' : 'Local'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {swapFilteredCloud.length === 0 && swapFilteredLocal.length === 0 && (
                          <div className="px-3 py-4 text-center text-xs text-slate-400">
                            No matching models found.
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* + Add Model Button & Dropdown */}
            {selectedModels.length < 4 && (
              <div className="relative" ref={pickerRef}>
                <button
                  type="button"
                  onClick={() => {
                    setPickerOpen((o) => !o);
                    setSearchQuery('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11.5px] font-medium border border-dashed border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500/60 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/25 transition-colors cursor-pointer"
                >
                  <Plus size={12} />
                  <span>Add Model</span>
                  <ChevronDown size={11} className="opacity-70" />
                </button>

                {pickerOpen && (
                  <div className="absolute left-0 top-full mt-1.5 w-72 rounded-2xl border border-[var(--color-border)] bg-white dark:bg-[#111827] shadow-xl z-50 overflow-hidden">
                    <div className="p-2 border-b border-[var(--color-border)]">
                      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                        <Search size={13} className="text-slate-400 shrink-0" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search local & cloud models..."
                          autoFocus
                          className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="max-h-72 overflow-y-auto p-1.5 space-y-2 composer-scrollbar">
                      {filteredCloud.length > 0 && (
                        <div>
                          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Cloud Models (Parallel)
                          </div>
                          {filteredCloud.map((m) => {
                            const alreadyAdded = selectedModels.some((x) => x.key === m.key);
                            return (
                              <button
                                key={m.key}
                                type="button"
                                disabled={alreadyAdded}
                                onClick={() => {
                                  addCompareModel(m);
                                  setPickerOpen(false);
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Cloud size={12} className="text-sky-500 shrink-0" />
                                  <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                                    {m.name}
                                  </span>
                                </div>
                                <span className="text-[10px] text-slate-400 shrink-0">
                                  {alreadyAdded ? 'Added' : m.providerLabel}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {filteredLocal.length > 0 && (
                        <div>
                          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Local GGUF (Sequential Queue)
                          </div>
                          {filteredLocal.map((m) => {
                            const alreadyAdded = selectedModels.some((x) => x.key === m.key);
                            return (
                              <button
                                key={m.key}
                                type="button"
                                disabled={alreadyAdded}
                                onClick={() => {
                                  addCompareModel(m);
                                  setPickerOpen(false);
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Cpu size={12} className="text-emerald-500 shrink-0" />
                                  <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                                    {m.name}
                                  </span>
                                </div>
                                <span className="text-[10px] text-slate-400 shrink-0">
                                  {alreadyAdded ? 'Added' : 'Local'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {filteredCloud.length === 0 && filteredLocal.length === 0 && (
                        <div className="px-3 py-4 text-center text-xs text-slate-400">
                          No matching models found.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Side Hint / Clear */}
        <div className="flex items-center gap-2 shrink-0">
          {selectedModels.length < 2 ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2.5 py-0.5 rounded-full">
              Select at least 2 models to compare
            </span>
          ) : (
            <span className="hidden sm:inline text-[11px] text-slate-400">
              {selectedModels.length}/4 models
            </span>
          )}
          {turns.length > 0 && (
            <button
              type="button"
              onClick={clearCompareTurns}
              disabled={isComparing}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-40 transition-colors cursor-pointer"
              title="Clear compare history"
            >
              <Trash2 size={12} />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {turns.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-10 px-4 text-center max-w-xl mx-auto">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center mb-4">
            <Columns size={22} className="text-emerald-600 dark:text-emerald-400" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
            Side-by-Side Compare Mode
          </h2>
          <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed mb-4">
            Send one prompt below to compare up to 4 models simultaneously. Cloud models stream in
            parallel, while local GGUF models run safely in a sequential queue.
          </p>
          {selectedModels.length < 2 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              {availableModels.all.length < 2
                ? 'Download at least 2 local models or connect a cloud API key to start comparing.'
                : 'Select at least 2 models to compare using the + Add Model button above.'}
            </div>
          )}
        </div>
      ) : (
        <div className="w-full max-w-[1600px] mx-auto space-y-8 flex-1">
          {turns.map((turn) => {
            const turnModels = turn.models || [];
            const activeFocusKey = turnModels.some((m) => m.key === focusedModelKey)
              ? focusedModelKey
              : turnModels[0]?.key;

            return (
              <section key={turn.id} className="space-y-3">
                {/* User Prompt Bubble (top right, consistent with Mika AI) */}
                <div className="flex justify-end">
                  <div className="max-w-[85%] sm:max-w-[70%] rounded-2xl rounded-tr-sm px-4 py-2.5 bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-[13.5px] leading-relaxed shadow-xs whitespace-pre-wrap break-words">
                    {turn.prompt}
                  </div>
                </div>

                {/* Focus Mode Quick Switcher Tabs */}
                {compareViewMode === 'focus' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {turnModels.map((m) => {
                      const entry = turn.responses[m.key];
                      const active = m.key === activeFocusKey;
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => setFocusedModelKey(m.key)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                            active
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-[var(--color-border)] hover:border-emerald-500/40'
                          }`}
                        >
                          {m.isCloud ? <Cloud size={12} /> : <Cpu size={12} />}
                          <span className="truncate max-w-[160px]">{m.name}</span>
                          {entry?.status === 'streaming' && (
                            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                          )}
                          {entry?.status === 'done' && entry?.elapsedMs && (
                            <span className={`text-[10px] font-mono ${active ? 'text-emerald-100' : 'text-slate-400'}`}>
                              {formatElapsed(entry.elapsedMs)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Response Cards Grid or Focused Card */}
                {compareViewMode === 'focus' ? (
                  turn.responses[activeFocusKey] ? (
                    <CompareModelCard
                      entry={turn.responses[activeFocusKey]}
                      isFocused
                      isBest={turn.bestKey === activeFocusKey}
                      canClose={selectedModels.length > 0}
                      onToggleFocus={() => setCompareViewMode('compare')}
                      onCloseColumn={() => removeCompareModel(activeFocusKey)}
                      onRegenerate={() => regenerateModel(turn.id, activeFocusKey)}
                      onToggleBest={() => selectBestAnswer(turn.id, activeFocusKey)}
                      hasWallpaper={hasWallpaper}
                    />
                  ) : null
                ) : (
                  <div className="overflow-x-auto pb-1 -mx-1 px-1">
                    <div className={`grid gap-3 ${gridClassForCount(turnModels.length)}`}>
                      {turnModels.map((m) => {
                        const entry = turn.responses[m.key];
                        if (!entry) return null;
                        return (
                          <CompareModelCard
                            key={`${turn.id}-${m.key}`}
                            entry={entry}
                            isFocused={false}
                            isBest={turn.bestKey === m.key}
                            canClose={selectedModels.length > 0}
                            onToggleFocus={() => {
                              setFocusedModelKey(m.key);
                              setCompareViewMode('focus');
                            }}
                            onCloseColumn={() => removeCompareModel(m.key)}
                            onRegenerate={() => regenerateModel(turn.id, m.key)}
                            onToggleBest={() => selectBestAnswer(turn.id, m.key)}
                            hasWallpaper={hasWallpaper}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* One-Click Consensus Bar & Output */}
                <ConsensusBlock
                  turn={turn}
                  availableModels={availableModels}
                  onGenerateConsensus={generateConsensus}
                  hasWallpaper={hasWallpaper}
                />
              </section>
            );
          })}
          <div ref={bottomRef} className="h-2" />
        </div>
      )}
    </main>
  );
}
