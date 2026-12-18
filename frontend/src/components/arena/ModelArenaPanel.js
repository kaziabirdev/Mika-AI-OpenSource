import React, { useState, useEffect, useRef } from 'react';
import {
  Swords,
  Play,
  Square,
  History,
  ChevronDown,
  ChevronRight,
  Trash2,
  Trophy
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/apiConfig';
import ArenaModelPicker from './ArenaModelPicker';
import ArenaResultCard from './ArenaResultCard';

export default function ModelArenaPanel({
  hasWallpaper = false,
  internetEnabled = true,
  onSendToChat = null
}) {
  const [selectedModels, setSelectedModels] = useState([]);
  const [executionMode, setExecutionMode] = useState('sequential');
  const [prompt, setPrompt] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [showSystem, setShowSystem] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [activeRunId, setActiveRunId] = useState(null);
  const [results, setResults] = useState([]);
  const [winnerId, setWinnerId] = useState(null);
  const [recentRuns, setRecentRuns] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [error, setError] = useState('');
  const runIdRef = useRef(null);

  const fetchRuns = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/arena/runs`);
      if (res.ok) {
        const data = await res.json();
        setRecentRuns(Array.isArray(data?.runs) ? data.runs : []);
      }
    } catch {}
  };

  useEffect(() => {
    fetchRuns();
  }, []);

  const handleRunArena = async (e) => {
    if (e) e.preventDefault();
    if (!prompt.trim() || selectedModels.length < 2) return;
    setError('');
    setIsRunning(true);
    setWinnerId(null);
    setActiveRunId(null);
    runIdRef.current = null;

    setResults(
      selectedModels.map((m, idx) => ({
        index: idx,
        model_id: m.id,
        label: m.label,
        status: 'queued',
        text: ''
      }))
    );

    try {
      const res = await fetch(`${API_BASE_URL}/api/arena/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          system_prompt: systemPrompt.trim(),
          models: selectedModels,
          execution_mode: executionMode,
          internet_enabled: internetEnabled
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setError(errData?.error || `Arena run failed (${res.status})`);
        setIsRunning(false);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        setIsRunning(false);
        return;
      }
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const chunk of parts) {
          const line = chunk.trim();
          if (!line.startsWith('data:')) continue;
          try {
            const ev = JSON.parse(line.slice(5).trim());
            if (ev.run_id && !runIdRef.current) {
              runIdRef.current = ev.run_id;
              setActiveRunId(ev.run_id);
            }
            if (ev.event === 'model_started') {
              setResults((prev) =>
                prev.map((r, i) => (i === ev.index ? { ...r, status: 'streaming' } : r))
              );
            } else if (ev.event === 'model_token') {
              setResults((prev) =>
                prev.map((r, i) =>
                  i === ev.index ? { ...r, status: 'streaming', text: (r.text || '') + ev.token } : r
                )
              );
            } else if (ev.event === 'model_done') {
              setResults((prev) =>
                prev.map((r, i) =>
                  i === ev.index
                    ? {
                        ...r,
                        status: 'done',
                        text: ev.text,
                        ttft_ms: ev.ttft_ms,
                        elapsed_ms: ev.elapsed_ms,
                        token_count: ev.token_count,
                        tokens_per_sec: ev.tokens_per_sec
                      }
                    : r
                )
              );
            } else if (ev.event === 'model_error') {
              setResults((prev) =>
                prev.map((r, i) => (i === ev.index ? { ...r, status: 'error', error: ev.error } : r))
              );
            } else if (ev.event === 'model_cancelled') {
              setResults((prev) =>
                prev.map((r, i) => (i === ev.index ? { ...r, status: 'cancelled' } : r))
              );
            } else if (ev.event === 'arena_done') {
              if (ev.saved_run?.id) setActiveRunId(ev.saved_run.id);
              fetchRuns();
            }
          } catch {}
        }
      }
    } catch (err) {
      setError(err?.message || 'Network error running Model Arena.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleStopQueue = async () => {
    const rid = runIdRef.current || activeRunId;
    if (!rid) return;
    try {
      await fetch(`${API_BASE_URL}/api/arena/runs/${encodeURIComponent(rid)}/cancel`, {
        method: 'POST'
      });
    } catch {}
  };

  const handlePickWinner = async (modelId) => {
    setWinnerId(modelId);
    const rid = activeRunId || runIdRef.current;
    if (!rid) return;
    try {
      await fetch(`${API_BASE_URL}/api/arena/runs/${encodeURIComponent(rid)}/winner`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ winner_model_id: modelId })
      });
      fetchRuns();
    } catch {}
  };

  const handleDeleteRun = async (id, e) => {
    e.stopPropagation();
    try {
      const res = await fetch(`${API_BASE_URL}/api/arena/runs/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) fetchRuns();
    } catch {}
  };

  return (
    <div
      className={`mt-5 rounded-2xl border p-4 transition-colors ${
        hasWallpaper
          ? 'bg-[var(--mika-surface)]/80 backdrop-blur-md border-[var(--mika-border)]'
          : 'bg-[var(--mika-surface-2)]/70 border-[var(--mika-border)]'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Swords className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--mika-text)]">
              Side-by-Side Model Arena & Benchmark
            </h3>
            <p className="text-xs text-[var(--mika-text-muted)]">
              Compare 2–6 Local & Cloud models sequentially with automatic RAM unloading
            </p>
          </div>
        </div>
      </div>

      {/* Model Picker */}
      <div className="mb-3">
        <ArenaModelPicker
          selectedModels={selectedModels}
          onChangeSelected={setSelectedModels}
          executionMode={executionMode}
          onChangeExecutionMode={setExecutionMode}
          internetEnabled={internetEnabled}
        />
      </div>

      {/* Prompt Form */}
      <form onSubmit={handleRunArena} className="space-y-2 mb-3">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Enter a prompt to benchmark across selected models..."
            className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-1 focus:ring-amber-500"
          />
          {!isRunning ? (
            <button
              type="submit"
              disabled={!prompt.trim() || selectedModels.length < 2}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-amber-600 hover:bg-amber-500 text-white disabled:opacity-50 shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Run Arena
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStopQueue}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white shrink-0"
            >
              <Square className="w-3.5 h-3.5" />
              Stop Queue
            </button>
          )}
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowSystem((v) => !v)}
            className="text-[11px] text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]"
          >
            {showSystem ? '− Hide system prompt' : '+ Optional system prompt'}
          </button>
          {showSystem && (
            <input
              type="text"
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Optional shared system instruction..."
              className="mt-1.5 w-full px-3 py-1.5 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)]"
            />
          )}
        </div>
      </form>

      {error && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Side-by-Side Comparison Grid */}
      {results.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-3">
          {results.map((r) => (
            <ArenaResultCard
              key={r.model_id}
              result={r}
              totalModels={results.length}
              isWinner={winnerId === r.model_id}
              onPickWinner={handlePickWinner}
              onSendToChat={onSendToChat}
            />
          ))}
        </div>
      )}

      {/* Recent Benchmarks History */}
      {recentRuns.length > 0 && (
        <div className="pt-2 border-t border-[var(--mika-border)]">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]"
          >
            <History className="w-3.5 h-3.5" />
            Recent Benchmarks ({recentRuns.length})
            {showHistory ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>

          {showHistory && (
            <div className="mt-2 space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {recentRuns.map((run) => (
                <div
                  key={run.id}
                  onClick={() => {
                    setActiveRunId(run.id);
                    setPrompt(run.prompt || '');
                    setWinnerId(run.winner_model_id || null);
                    setResults(run.results || []);
                  }}
                  className="group flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] cursor-pointer hover:border-amber-500/30 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[var(--mika-text)] truncate">
                      {(run.prompt || '').slice(0, 64)}
                    </span>
                    <span className="text-[10px] text-[var(--mika-text-muted)] ml-2">
                      ({(run.models || []).length} models)
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {run.winner_model_id && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px]">
                        <Trophy className="w-2.5 h-2.5" />
                        {run.winner_model_id}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => handleDeleteRun(run.id, e)}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-[var(--mika-text-muted)] hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
