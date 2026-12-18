import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Upload,
  Loader2,
  Copy,
  Check,
  Download,
  MessageSquarePlus,
  AlertCircle,
  ScanLine,
  Table2,
  WifiOff,
  Sparkles
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';
import EngineInstallBanner from './common/EngineInstallBanner';

const ACCEPT_EXT = '.pdf,.docx,.txt,.md,.html,.png,.jpg,.jpeg,.webp,.tiff,.bmp';
const EXT_LIST = ACCEPT_EXT.split(',');

const cardShell = (hasWallpaper) =>
  hasWallpaper
    ? 'bg-white/75 dark:bg-black/35 backdrop-blur-md border-gray-200/70 dark:border-white/15'
    : 'bg-[var(--mika-bg-elevated)] border-[var(--mika-border-subtle)]';

function StatPill({ label, value }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--mika-accent-soft)] border border-[var(--mika-border-subtle)] text-[10px] font-semibold text-[var(--mika-text-secondary)]">
      <span className="text-[var(--mika-text-muted)]">{label}</span>
      <span className="text-[var(--mika-text-primary)]">{value}</span>
    </span>
  );
}

function ToggleRow({ icon: Icon, label, hint, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 min-w-0">
        <Icon size={14} className="text-[var(--mika-accent)] shrink-0" />
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[var(--mika-text-primary)]">{label}</div>
          <div className="text-[10px] text-[var(--mika-text-muted)] leading-snug">{hint}</div>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={`Toggle ${label}`}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
          checked ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-xs ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export default function DocParserPanel({
  hasWallpaper = false,
  internetEnabled = true,
  onEnableInternet = null,
  onSendToChat = null
}) {
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [file, setFile] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [extractTables, setExtractTables] = useState(true);
  const [enableOcr, setEnableOcr] = useState(true);
  const [workspaceName, setWorkspaceName] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/doc-parser/status`);
        const data = await res.json().catch(() => ({}));
        if (alive) {
          setStatus(data);
          setStatusError(res.ok ? '' : data?.error || 'Status unavailable');
        }
      } catch (err) {
        if (alive) {
          setStatus(null);
          setStatusError(err?.message || 'Unable to reach backend server.');
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const pickFiles = (list) => {
    const picked = list && list[0];
    if (!picked) return;
    const ext = `.${(picked.name.split('.').pop() || '').toLowerCase()}`;
    const normalized = picked.name.toLowerCase().endsWith('.jpeg') ? '.jpeg' : ext;
    if (!EXT_LIST.includes(normalized)) {
      setError(`Unsupported file type "${normalized}". Supported: ${EXT_LIST.join(' ')}`);
      return;
    }
    setError('');
    setResult(null);
    setFile(picked);
  };

  const handleParse = async () => {
    if (!file || isParsing) return;
    setIsParsing(true);
    setError('');
    setCopied(false);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('enable_ocr', String(enableOcr));
      form.append('extract_tables', String(extractTables));
      const ws = workspaceName.trim();
      if (ws) form.append('index_workspace_name', ws);
      const res = await fetch(`${API_BASE_URL}/api/doc-parser/parse`, {
        method: 'POST',
        body: form
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Parsing failed (${res.status})`);
        setResult(null);
      } else {
        setResult(data);
      }
    } catch (err) {
      setError(err?.message || 'Unable to reach backend server.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleCopy = async () => {
    if (!result?.markdown) return;
    try {
      await navigator.clipboard.writeText(result.markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setError('Clipboard permission denied.');
    }
  };

  const handleDownload = () => {
    if (!result?.markdown) return;
    const blob = new Blob([result.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(result.filename || 'document').replace(/\.[^.]+$/, '')}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const engineReady = Boolean(status?.ready);
  const ocrReady = Boolean(status?.ocr_ready);

  return (
    <div className={`rounded-2xl border p-4 space-y-3 transition-colors ${cardShell(hasWallpaper)}`}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
            <ScanLine size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-[var(--mika-text-primary)]">
                Pro Doc Parser
              </h3>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--mika-accent-soft)] text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                <WifiOff size={9} />
                100% Offline
              </span>
            </div>
            <p className="text-xs text-[var(--mika-text-muted)] mt-0.5 leading-relaxed">
              Structured PDF/DOCX extraction, complex tables &amp; local OCR — no cloud, no uploads.
            </p>
          </div>
        </div>

        <span
          title={engineReady ? 'Local parsing engines detected' : 'Install optional engines for best results'}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold border shrink-0 ${
            engineReady
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
              : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/35'
          }`}
        >
          <Sparkles size={10} />
          {status ? status.ready_label || (engineReady ? 'Engines Ready' : 'Fallback Mode') : 'Detecting engines...'}
          <span className="text-[var(--mika-text-muted)] font-medium">
            · OCR {ocrReady ? (status?.ocr_label || 'Ready') : 'N/A'}
          </span>
        </span>
      </div>

      {statusError && (
        <div className="flex items-center gap-2 text-[11px] text-amber-700 dark:text-amber-300">
          <AlertCircle size={12} className="shrink-0" />
          {statusError}
        </div>
      )}

      {status && !ocrReady && (
        <EngineInstallBanner
          engineId="rapid_ocr"
          title="RapidOCR Offline Vision is not installed (needed for scanned PDFs & images)"
          internetEnabled={internetEnabled}
          onGoOnline={onEnableInternet}
          onInstalled={async () => {
            try {
              const res = await fetch(`${API_BASE_URL}/api/doc-parser/status`);
              if (res.ok) setStatus(await res.json());
            } catch {}
          }}
          hasWallpaper={hasWallpaper}
        />
      )}

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          pickFiles(e.dataTransfer?.files);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
        }}
        className={`rounded-xl border border-dashed p-4 text-center cursor-pointer transition-colors ${
          dragOver
            ? 'border-emerald-500 bg-emerald-500/10'
            : 'border-[var(--mika-border-strong)] hover:border-emerald-500/60 bg-[var(--mika-bg-surface)]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT_EXT}
          className="hidden"
          onChange={(e) => {
            pickFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <Upload size={16} className="mx-auto text-[var(--mika-text-muted)] mb-1.5" />
        {file ? (
          <div className="flex items-center justify-center gap-2 min-w-0">
            <FileText size={13} className="text-emerald-500 shrink-0" />
            <span className="text-xs font-semibold text-[var(--mika-text-primary)] truncate">
              {file.name}
            </span>
            <span className="text-[10px] text-[var(--mika-text-muted)] shrink-0">
              {(file.size / 1024).toFixed(1)} KB
            </span>
          </div>
        ) : (
          <div className="text-xs text-[var(--mika-text-secondary)]">
            Drop a document here or{' '}
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">browse</span>
          </div>
        )}
        <div className="text-[10px] text-[var(--mika-text-muted)] mt-1">
          {EXT_LIST.join(' ')} · max 50 MB
        </div>
      </div>

      {/* Options */}
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="space-y-2 rounded-xl border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-surface)] p-3">
          <ToggleRow
            icon={Table2}
            label="Extract Tables"
            hint="Render complex tables as aligned Markdown"
            checked={extractTables}
            onChange={setExtractTables}
          />
          <ToggleRow
            icon={ScanLine}
            label="Offline OCR"
            hint="Recognize text in scanned pages & images"
            checked={enableOcr}
            onChange={setEnableOcr}
          />
        </div>

        <div className="space-y-1.5 rounded-xl border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-surface)] p-3">
          <label
            htmlFor="doc-parser-workspace"
            className="text-xs font-semibold text-[var(--mika-text-primary)]"
          >
            Also Index into Knowledge Brain
          </label>
          <input
            id="doc-parser-workspace"
            type="text"
            value={workspaceName}
            onChange={(e) => setWorkspaceName(e.target.value)}
            placeholder="Workspace name (optional)"
            className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-[var(--mika-bg-elevated)] border border-[var(--mika-border-subtle)] text-[var(--mika-text-primary)] placeholder:text-[var(--mika-text-muted)] outline-none focus:border-emerald-500"
          />
          <p className="text-[10px] text-[var(--mika-text-muted)] leading-snug">
            Extracted Markdown is indexed locally into GraphRAG for chat retrieval.
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={handleParse}
        disabled={!file || isParsing}
        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
      >
        {isParsing ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />}
        {isParsing ? 'Parsing locally...' : 'Parse Document'}
      </button>

      {error && (
        <div className="flex items-start gap-2 text-[11px] text-rose-600 dark:text-rose-400">
          <AlertCircle size={12} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="space-y-2.5 pt-1 border-t border-[var(--mika-border-subtle)]">
          <div className="flex items-center gap-1.5 flex-wrap pt-2">
            <StatPill label="Pages" value={result.page_count ?? 0} />
            <StatPill label="Tables" value={result.table_count ?? 0} />
            <StatPill label="Words" value={result.word_count ?? 0} />
            <StatPill label="Engine" value={result.engine || 'unknown'} />
            <StatPill label="ms" value={result.elapsed_ms ?? 0} />
            {result.ocr_used && <StatPill label="OCR" value={(result.ocr_engines || []).join(', ') || 'on'} />}
            {result.workspace && (
              <StatPill label="Indexed" value={result.workspace.name || 'yes'} />
            )}
          </div>

          {(result.warnings || []).length > 0 && (
            <div className="text-[10px] text-amber-700 dark:text-amber-300 leading-snug">
              {result.warnings.slice(0, 3).join(' · ')}
            </div>
          )}

          <div
            className="max-h-72 overflow-y-auto rounded-xl border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-surface)] p-3 whitespace-pre-wrap break-words font-mono text-[11.5px] leading-relaxed text-[var(--mika-text-secondary)]"
            style={{ scrollbarWidth: 'thin' }}
          >
            {result.markdown || 'No extractable text found in this document.'}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-[var(--mika-bg-surface)] border border-[var(--mika-border-subtle)] text-[var(--mika-text-primary)] hover:border-emerald-500/60 transition-colors cursor-pointer"
            >
              {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
              {copied ? 'Copied' : 'Copy Markdown'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-[var(--mika-bg-surface)] border border-[var(--mika-border-subtle)] text-[var(--mika-text-primary)] hover:border-emerald-500/60 transition-colors cursor-pointer"
            >
              <Download size={12} />
              Download .md
            </button>
            {onSendToChat && (
              <button
                type="button"
                onClick={() => onSendToChat(result.markdown || '')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
              >
                <MessageSquarePlus size={12} />
                Send to Chat
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
