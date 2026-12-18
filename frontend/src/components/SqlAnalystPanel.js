import React, { useState, useEffect, useRef } from 'react';
import {
  Database,
  Upload,
  Play,
  Trash2,
  Copy,
  Check,
  MessageSquarePlus,
  ShieldCheck,
  AlertCircle,
  Loader2,
  BarChart3,
  History,
  ChevronDown,
  ChevronRight
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';

function resultToMarkdown(res) {
  if (!res || !Array.isArray(res.columns) || res.columns.length === 0) return '';
  const header = `| ${res.columns.join(' | ')} |`;
  const sep = `| ${res.columns.map(() => '---').join(' | ')} |`;
  const rows = (res.rows || []).slice(0, 30).map((r) => `| ${r.map((c) => String(c ?? '')).join(' | ')} |`);
  return [
    res.sql ? `\`\`\`sql\n${res.sql}\n\`\`\`\n` : '',
    header,
    sep,
    ...rows
  ].filter(Boolean).join('\n');
}

export default function SqlAnalystPanel({
  hasWallpaper = false,
  onSendToChat = null
}) {
  const [datasets, setDatasets] = useState([]);
  const [history, setHistory] = useState([]);
  const [selectedDsId, setSelectedDsId] = useState('');
  const [queryMode, setQueryMode] = useState('nl'); // 'nl' | 'sql'
  const [questionInput, setQuestionInput] = useState('');
  const [sqlInput, setSqlInput] = useState('SELECT * FROM data LIMIT 20');
  const [isUploading, setIsUploading] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const fileRef = useRef(null);

  const fetchDatasets = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/sql-analyst/datasets`);
      if (res.ok) {
        const data = await res.json();
        const dsList = Array.isArray(data?.datasets) ? data.datasets : [];
        setDatasets(dsList);
        setHistory(Array.isArray(data?.history) ? data.history : []);
        if (dsList.length > 0 && !dsList.some((d) => d.id === selectedDsId)) {
          setSelectedDsId(dsList[0].id);
        }
      }
    } catch {}
  };

  useEffect(() => {
    fetchDatasets();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedDs = datasets.find((d) => d.id === selectedDsId) || null;

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setIsUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch(`${API_BASE_URL}/api/sql-analyst/datasets`, {
        method: 'POST',
        body: form
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Upload failed (${res.status})`);
      } else {
        setSelectedDsId(data.id);
        const firstTable = data?.tables?.[0]?.name || 'data';
        setSqlInput(`SELECT * FROM "${firstTable}" LIMIT 20`);
        fetchDatasets();
      }
    } catch (err) {
      setError(err?.message || 'Network error uploading dataset.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteDs = async (id, e) => {
    e.stopPropagation();
    try {
      const res = await fetch(`${API_BASE_URL}/api/sql-analyst/datasets/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        if (selectedDsId === id) setSelectedDsId('');
        setResult(null);
        fetchDatasets();
      }
    } catch {}
  };

  const handleRun = async (e) => {
    if (e) e.preventDefault();
    if (!selectedDsId) return;
    setError('');
    setIsRunning(true);
    try {
      const endpoint = queryMode === 'nl' ? '/api/sql-analyst/ask' : '/api/sql-analyst/query';
      const payload =
        queryMode === 'nl'
          ? { dataset_id: selectedDsId, question: questionInput.trim() }
          : { dataset_id: selectedDsId, sql: sqlInput.trim() };

      const res = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.blocked_reason || data?.error || `Query failed (${res.status})`);
      } else {
        setResult(data);
        if (data?.sql) setSqlInput(data.sql);
        fetchDatasets();
      }
    } catch (err) {
      setError(err?.message || 'Network error running SQL query.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleCopyMd = () => {
    const md = resultToMarkdown(result);
    if (!md) return;
    navigator.clipboard?.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // Auto-detected bar chart data
  const chartHint = result?.chart_hint;
  let chartBars = [];
  if (chartHint && Array.isArray(result?.columns) && Array.isArray(result?.rows)) {
    const li = result.columns.indexOf(chartHint.label_col);
    const vi = result.columns.indexOf(chartHint.value_col);
    if (li >= 0 && vi >= 0) {
      const maxVal = Math.max(1, ...result.rows.map((r) => Math.abs(Number(r[vi] || 0))));
      chartBars = result.rows.map((r) => ({
        label: String(r[li] ?? ''),
        value: Number(r[vi] || 0),
        pct: Math.round((Math.abs(Number(r[vi] || 0)) / maxVal) * 100)
      }));
    }
  }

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
          <div className="w-8 h-8 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
            <Database className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--mika-text)]">
              SQL & CSV Data Analyst (Offline)
            </h3>
            <p className="text-xs text-[var(--mika-text-muted)]">
              Ask questions or run Read-Only SQL on CSV, TSV, SQLite, or Parquet datasets
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
            <ShieldCheck className="w-3.5 h-3.5" />
            Read-Only SQL Guard
          </span>
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white disabled:opacity-50"
          >
            {isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            Upload Dataset
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.tsv,.sqlite,.db,.parquet"
            onChange={handleUpload}
            className="hidden"
          />
        </div>
      </div>

      {/* Dataset Chips + Schema Preview */}
      {datasets.length > 0 ? (
        <div className="space-y-2 mb-3">
          <div className="flex flex-wrap gap-1.5">
            {datasets.map((d) => {
              const active = d.id === selectedDsId;
              return (
                <div
                  key={d.id}
                  onClick={() => setSelectedDsId(d.id)}
                  className={`group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs border cursor-pointer transition-colors ${
                    active
                      ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/40'
                      : 'bg-[var(--mika-surface)] text-[var(--mika-text)] border-[var(--mika-border)]'
                  }`}
                >
                  <span className="font-medium truncate max-w-[160px]">{d.name}</span>
                  <span className="text-[10px] text-[var(--mika-text-muted)]">
                    ({d.row_count} rows)
                  </span>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteDs(d.id, e)}
                    title="Delete dataset"
                    aria-label={`Delete dataset ${d.name}`}
                    className="opacity-70 group-hover:opacity-100 hover:text-rose-500 transition-opacity"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>

          {selectedDs?.schema_summary && (
            <div className="px-3 py-1.5 rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[11px] font-mono text-[var(--mika-text-muted)] overflow-x-auto whitespace-pre-wrap">
              {selectedDs.schema_summary}
            </div>
          )}
        </div>
      ) : (
        <div className="mb-3 py-5 text-center text-xs text-[var(--mika-text-muted)] border border-dashed border-[var(--mika-border)] rounded-xl">
          Upload a .csv, .tsv, .sqlite, .db, or .parquet file to start querying.
        </div>
      )}

      {/* Query Controls */}
      {selectedDs && (
        <form onSubmit={handleRun} className="space-y-2 mb-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setQueryMode('nl')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium ${
                queryMode === 'nl'
                  ? 'bg-cyan-600 text-white'
                  : 'bg-[var(--mika-surface)] text-[var(--mika-text-muted)] border border-[var(--mika-border)]'
              }`}
            >
              Ask in English
            </button>
            <button
              type="button"
              onClick={() => setQueryMode('sql')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium ${
                queryMode === 'sql'
                  ? 'bg-cyan-600 text-white'
                  : 'bg-[var(--mika-surface)] text-[var(--mika-text-muted)] border border-[var(--mika-border)]'
              }`}
            >
              Write SQL
            </button>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            {queryMode === 'nl' ? (
              <input
                type="text"
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                placeholder="e.g., What is the average price by category?"
                className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)]"
              />
            ) : (
              <input
                type="text"
                value={sqlInput}
                onChange={(e) => setSqlInput(e.target.value)}
                placeholder="SELECT * FROM data LIMIT 20"
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)]"
              />
            )}

            <button
              type="submit"
              disabled={isRunning || (queryMode === 'nl' ? !questionInput.trim() : !sqlInput.trim())}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white disabled:opacity-50 shrink-0"
            >
              {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              Run
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Results Table + Auto Bar Chart */}
      {result && result.ok && (
        <div className="rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3 space-y-3 mb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-cyan-600 dark:text-cyan-400 truncate max-w-lg">
              {result.sql}
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-[var(--mika-text-muted)]">
                {result.row_count} rows · {result.elapsed_ms}ms
              </span>
              <button
                type="button"
                onClick={handleCopyMd}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)]"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Copied' : 'Copy Table'}
              </button>
              {onSendToChat && (
                <button
                  type="button"
                  onClick={() => onSendToChat(resultToMarkdown(result))}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-cyan-600 text-white hover:bg-cyan-500"
                >
                  <MessageSquarePlus className="w-3 h-3" />
                  Send to Chat
                </button>
              )}
            </div>
          </div>

          {chartBars.length > 0 && (
            <div className="p-2.5 rounded-xl bg-[var(--mika-surface-2)]/60 border border-[var(--mika-border)] space-y-1.5">
              <div className="text-[11px] font-medium text-[var(--mika-text)] flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-cyan-500" />
                {chartHint.value_col} by {chartHint.label_col}
              </div>
              <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                {chartBars.map((b, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-[11px]">
                    <span className="w-28 truncate text-[var(--mika-text-muted)]">{b.label}</span>
                    <div className="flex-1 h-3 rounded-full bg-[var(--mika-surface)] overflow-hidden">
                      <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${Math.max(3, b.pct)}%` }} />
                    </div>
                    <span className="w-14 text-right font-mono text-[var(--mika-text)]">{b.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="max-h-56 overflow-auto border border-[var(--mika-border)] rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[var(--mika-surface-2)] sticky top-0">
                <tr>
                  {(result.columns || []).map((c, i) => (
                    <th key={i} className="px-2.5 py-1.5 font-semibold text-[var(--mika-text)] border-b border-[var(--mika-border)] whitespace-nowrap">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(result.rows || []).map((row, ri) => (
                  <tr key={ri} className="border-b border-[var(--mika-border)]/50 hover:bg-[var(--mika-surface-2)]/40">
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-2.5 py-1 text-[var(--mika-text)] whitespace-nowrap">
                        {cell === null || cell === undefined ? <span className="text-[var(--mika-text-muted)] italic">null</span> : String(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Collapsible Query History */}
      {history.length > 0 && (
        <div className="pt-2 border-t border-[var(--mika-border)]">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]"
          >
            <History className="w-3.5 h-3.5" />
            Query History ({history.length})
            {showHistory ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>

          {showHistory && (
            <div className="mt-2 space-y-1 max-h-32 overflow-y-auto pr-1">
              {history.map((h) => (
                <div
                  key={h.id}
                  onClick={() => {
                    setSelectedDsId(h.dataset_id);
                    setSqlInput(h.sql);
                    setQueryMode('sql');
                  }}
                  className="p-1.5 rounded-lg bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[11px] font-mono text-[var(--mika-text)] cursor-pointer hover:border-cyan-500/30 truncate"
                >
                  {h.sql}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
