import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Square,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  Trash2,
  Pencil,
  Plus,
  History,
  Layers3
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/apiConfig';
import MikaSelect from '../common/MikaSelect';
import EvalSuiteEditor from './EvalSuiteEditor';
import EvalMatrixViewer from './EvalMatrixViewer';
import EvalModelPicker from './EvalModelPicker';
import { streamEvalRun, summarizeEvalResults } from './evalStream';

export default function EvalSuitePanel({ hasWallpaper = false, internetEnabled = true, onSendToChat = null }) {
  const [catalog, setCatalog] = useState({ templates: [], custom: [], recent_runs: [] });
  const [source, setSource] = useState('template');
  const [selectedSuiteId, setSelectedSuiteId] = useState('json_reliability_suite');
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingSuite, setEditingSuite] = useState(null);
  const [selectedModels, setSelectedModels] = useState([]);
  const [temperature, setTemperature] = useState(0.2);
  const [maxTokens, setMaxTokens] = useState(1024);
  const [isRunning, setIsRunning] = useState(false);
  const [liveRun, setLiveRun] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [error, setError] = useState('');
  const runIdRef = useRef(null);

  const fetchSuites = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/evals/suites`);
      if (res.ok) setCatalog(await res.json());
    } catch {}
  };

  useEffect(() => {
    fetchSuites();
  }, []);

  const activeSuite =
    (source === 'custom' ? catalog.custom : catalog.templates).find((s) => s.id === selectedSuiteId) || null;

  const saveSuite = async (payload) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/evals/suites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error || `Could not save suite (${res.status})`);
        return;
      }
      setError('');
      setShowBuilder(false);
      setEditingSuite(null);
      await fetchSuites();
      setSource('custom');
      setSelectedSuiteId(payload.id);
    } catch (err) {
      setError(err?.message || 'Network error saving suite.');
    }
  };

  const deleteSuite = async (id) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/evals/suites/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) return;
      await fetchSuites();
      if (selectedSuiteId === id) {
        setSource('template');
        setSelectedSuiteId('json_reliability_suite');
      }
    } catch {}
  };

  const handleEvent = (ev) => {
    if (ev.run_id && !runIdRef.current) {
      runIdRef.current = ev.run_id;
      setLiveRun((prev) => ({ ...prev, id: ev.run_id }));
    }
    if (ev.event === 'case_done') {
      setLiveRun((prev) => {
        const results = [...(prev.results || [])];
        let r = results.find((x) => x.index === ev.model_index);
        if (!r) {
          r = { index: ev.model_index, model_id: ev.model_id, label: ev.label, status: 'running', cases: [] };
          results.push(r);
        }
        const cases = [...(r.cases || [])];
        cases[ev.index] = {
          case_index: ev.index,
          case_id: ev.case_id,
          case_name: ev.case_name,
          prompt: '',
          output: ev.output,
          error: ev.error,
          elapsed_ms: ev.elapsed_ms,
          tokens_per_sec: ev.tokens_per_sec,
          passed: ev.passed,
          score: ev.score,
          passed_count: ev.passed_count,
          total_count: ev.total_count,
          details: ev.details
        };
        results[results.indexOf(r)] = { ...r, status: 'running', cases };
        return { ...prev, results, summary: summarizeEvalResults(results) };
      });
    } else if (ev.event === 'model_done' || ev.event === 'model_error') {
      setLiveRun((prev) => {
        const results = [...(prev.results || [])];
        const idx = results.findIndex((x) => x.index === ev.index);
        if (idx >= 0) {
          results[idx] = {
            ...results[idx],
            status: ev.event === 'model_error' ? 'skipped' : 'done',
            error: ev.error || '',
            pass_rate: ev.pass_rate || 0,
            avg_score: ev.avg_score || 0,
            avg_latency_ms: ev.avg_latency_ms || 0,
            avg_tokens_per_sec: ev.avg_tokens_per_sec || 0
          };
        }
        return { ...prev, results, summary: summarizeEvalResults(results) };
      });
    } else if (ev.event === 'eval_done') {
      setLiveRun(ev.saved_run || ev);
      fetchSuites();
    } else if (ev.event === 'eval_cancelled') {
      setError('Evaluation stopped by user.');
    }
  };

  const handleRun = async () => {
    if (!activeSuite || !selectedModels.length) return;
    setError('');
    setIsRunning(true);
    runIdRef.current = null;
    setLiveRun({
      id: 'pending',
      suite_id: activeSuite.id,
      suite_name: activeSuite.name,
      models: selectedModels,
      summary: { overall_pass_rate: 0, avg_score: 0, avg_latency_ms: 0, avg_tokens_per_sec: 0 },
      results: [],
      status: 'running'
    });
    try {
      await streamEvalRun(
        {
          suite_id: activeSuite.id,
          models: selectedModels,
          temperature: Number(temperature),
          max_tokens: Number(maxTokens),
          internet_enabled: internetEnabled
        },
        handleEvent
      );
    } catch (err) {
      setError(err?.message || 'Network error running evaluation.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleStop = async () => {
    if (!runIdRef.current) return;
    try {
      await fetch(`${API_BASE_URL}/api/evals/runs/${encodeURIComponent(runIdRef.current)}/cancel`, {
        method: 'POST'
      });
    } catch {}
  };

  const deleteRun = async (id, e) => {
    e.stopPropagation();
    try {
      const res = await fetch(`${API_BASE_URL}/api/evals/runs/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) fetchSuites();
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
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <Layers3 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--mika-text)]">Prompt &amp; Model Eval Suite</h3>
            <p className="text-xs text-[var(--mika-text-muted)]">
              Benchmark 1–5 models across deterministic assertion test cases
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
          <ShieldCheck className="w-3.5 h-3.5" />
          Safe Sequential Queue
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-3">
        <div className="space-y-2">
          <label className="text-[11px] font-medium text-[var(--mika-text-muted)]">Starter suite</label>
          <MikaSelect
            value={source === 'template' ? selectedSuiteId : ''}
            onChange={(val) => {
              setSource('template');
              setSelectedSuiteId(val);
              setShowBuilder(false);
            }}
            options={catalog.templates.map((s) => ({ value: s.id, label: s.name }))}
          />
          {activeSuite && <p className="text-[11px] text-[var(--mika-text-muted)]">{activeSuite.description}</p>}
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-medium text-[var(--mika-text-muted)]">Custom suites</label>
            <button
              type="button"
              onClick={() => {
                setEditingSuite(null);
                setShowBuilder((v) => !v);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Build custom suite
            </button>
          </div>
          <div className="max-h-24 overflow-y-auto space-y-1 pr-1 composer-scrollbar">
            {catalog.custom.length === 0 ? (
              <p className="text-[11px] text-[var(--mika-text-muted)]">No custom suites yet.</p>
            ) : (
              catalog.custom.map((s) => (
                <div
                  key={s.id}
                  onClick={() => {
                    setSource('custom');
                    setSelectedSuiteId(s.id);
                    setShowBuilder(false);
                  }}
                  className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl border cursor-pointer text-[11px] ${
                    source === 'custom' && selectedSuiteId === s.id
                      ? 'border-sky-500/50 bg-sky-500/10 text-[var(--mika-text)]'
                      : 'border-[var(--mika-border)] text-[var(--mika-text-muted)] hover:border-sky-500/30'
                  }`}
                >
                  <span className="truncate">{s.name}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" title="Edit suite" className="p-0.5 hover:text-sky-500 cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingSuite(s);
                        setShowBuilder(true);
                      }}>
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button type="button" title="Delete suite" className="p-0.5 hover:text-rose-500 cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteSuite(s.id);
                      }}>
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {showBuilder && (
        <EvalSuiteEditor
          suite={editingSuite}
          onSave={saveSuite}
          onCancel={() => {
            setShowBuilder(false);
            setEditingSuite(null);
          }}
        />
      )}

      <EvalModelPicker
        selectedModels={selectedModels}
        onChangeSelected={setSelectedModels}
        internetEnabled={internetEnabled}
      />

      <div className="flex flex-wrap items-end gap-3 mb-3">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-[var(--mika-text-muted)]">Temp</span>
          <input type="number" min="0" max="1.5" step="0.1" value={temperature}
            onChange={(e) => setTemperature(e.target.value)}
            className="w-16 px-2 py-1 text-[11px] rounded-lg bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)]" />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-[var(--mika-text-muted)]">Max tokens</span>
          <input type="number" min="64" max="4096" step="64" value={maxTokens}
            onChange={(e) => setMaxTokens(e.target.value)}
            className="w-20 px-2 py-1 text-[11px] rounded-lg bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)]" />
        </div>
        <div className="flex-1" />
        {!isRunning ? (
          <button
            type="button"
            disabled={!activeSuite || !selectedModels.length}
            onClick={handleRun}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-40 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" /> Run Evaluation
          </button>
        ) : (
          <button
            type="button"
            onClick={handleStop}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" /> Stop Run
          </button>
        )}
      </div>

      {error && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      <EvalMatrixViewer run={liveRun} isLive={isRunning} onSendToChat={onSendToChat} />

      {catalog.recent_runs.length > 0 && (
        <div className="pt-3 mt-3 border-t border-[var(--mika-border)]">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            Recent Eval Runs ({catalog.recent_runs.length})
            {showHistory ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
          {showHistory && (
            <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto pr-1 composer-scrollbar">
              {catalog.recent_runs.map((run) => (
                <div
                  key={run.id}
                  onClick={() => {
                    setLiveRun(run);
                    setShowHistory(false);
                  }}
                  className="group flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] cursor-pointer hover:border-sky-500/30 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[var(--mika-text)] truncate">{run.suite_name}</span>
                    <span className="text-[10px] text-[var(--mika-text-muted)] ml-2">
                      {(run.models || []).length} models · {run.status} ·{' '}
                      {Math.round((run.summary?.overall_pass_rate || 0) * 100)}% pass
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => deleteRun(run.id, e)}
                    className="opacity-0 group-hover:opacity-100 p-0.5 text-[var(--mika-text-muted)] hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
