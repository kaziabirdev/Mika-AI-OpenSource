import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  RefreshCw,
  Upload,
  Download,
  Loader2,
  AlertCircle,
  Terminal,
  BarChart3,
  X
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/apiConfig';

function buildIframeDoc(type, code) {
  const src = String(code || '');
  if (type === 'html') {
    return src;
  }
  if (type === 'svg') {
    return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; padding: 16px; min-height: 100vh; box-sizing: border-box;
    display: flex; align-items: center; justify-content: center;
    background: #f8fafc; font-family: system-ui, sans-serif; }
  svg { max-width: 100%; height: auto; }
</style>
</head>
<body>${src}</body>
</html>`;
  }
  if (type === 'mermaid') {
    const escaped = src.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; padding: 20px; background: #ffffff; color: #0f172a; font-family: system-ui, sans-serif; }
  .fallback { padding: 12px; border-radius: 8px; background: #f1f5f9; border: 1px solid #cbd5e1; font-size: 13px; white-space: pre-wrap; }
</style>
</head>
<body>
  <div id="diagram" class="mermaid">${escaped}</div>
  <div id="offline-note" class="fallback" style="display:none;">Offline Mermaid Preview (external mermaid.js unavailable):\n\n${escaped}</div>
  <script>
    (function() {
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js';
      s.onload = function() {
        try { window.mermaid.initialize({ startOnLoad: true, theme: 'default' }); window.mermaid.run(); }
        catch (e) { document.getElementById('diagram').style.display='none'; document.getElementById('offline-note').style.display='block'; }
      };
      s.onerror = function() {
        document.getElementById('diagram').style.display='none';
        document.getElementById('offline-note').style.display='block';
      };
      document.head.appendChild(s);
    })();
  </script>
</body>
</html>`;
  }
  // react / jsx preview with graceful offline fallback
  const safeCode = JSON.stringify(src);
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; padding: 16px; background: #ffffff; color: #0f172a; font-family: system-ui, sans-serif; }
  .err { padding: 12px; border-radius: 8px; background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; font-size: 13px; white-space: pre-wrap; }
</style>
</head>
<body>
  <div id="root"></div>
  <div id="fallback" class="err" style="display:none;"></div>
  <script>
    function showFallback(msg) {
      var el = document.getElementById('fallback');
      el.style.display = 'block';
      el.textContent = msg + '\\n\\nTip: Switch to the Code tab to inspect or copy the JSX.';
    }
    var src = ${safeCode};
    var s1 = document.createElement('script');
    s1.src = 'https://unpkg.com/react@18/umd/react.production.min.js';
    s1.onerror = function() { showFallback('Offline mode: React CDN preview is unavailable.'); };
    s1.onload = function() {
      var s2 = document.createElement('script');
      s2.src = 'https://unpkg.com/react-dom@18/umd/react-dom.production.min.js';
      s2.onload = function() {
        var s3 = document.createElement('script');
        s3.src = 'https://unpkg.com/@babel/standalone/babel.min.js';
        s3.onerror = function() { showFallback('Offline mode: Babel JSX compiler is unavailable.'); };
        s3.onload = function() {
          try {
            var cleaned = src.replace(/^\\s*import\\s+.*?;?\\s*$/gm, '').replace(/export\\s+default\\s+/g, 'window.__DefaultExport = ');
            var compiled = window.Babel.transform(cleaned, { presets: ['react'] }).code;
            eval(compiled);
            var Comp = window.__DefaultExport;
            if (Comp) window.ReactDOM.createRoot(document.getElementById('root')).render(window.React.createElement(Comp));
            else showFallback('No default exported component found in JSX snippet.');
          } catch (e) { showFallback('Preview error: ' + e.message); }
        };
        document.head.appendChild(s3);
      };
      document.head.appendChild(s2);
    };
    document.head.appendChild(s1);
  </script>
</body>
</html>`;
}

export default function ArtifactPreviewFrame({ type, code }) {
  const [reloadKey, setReloadKey] = useState(0);
  const [sandboxStatus, setSandboxStatus] = useState(null);
  const [dataFile, setDataFile] = useState(null);
  const [isRunning, setIsRunning] = useState(false);
  const [runResult, setRunResult] = useState(null);
  const [runError, setRunError] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    if (type !== 'python') return;
    fetch(`${API_BASE_URL}/api/sandbox/status`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setSandboxStatus(d); })
      .catch(() => {});
  }, [type]);

  const handleRunPython = async () => {
    setIsRunning(true);
    setRunError('');
    try {
      let res;
      if (dataFile) {
        const form = new FormData();
        form.append('code', code || '');
        form.append('timeout', '15');
        form.append('file', dataFile);
        res = await fetch(`${API_BASE_URL}/api/sandbox/run`, { method: 'POST', body: form });
      } else {
        res = await fetch(`${API_BASE_URL}/api/sandbox/run`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: code || '', timeout: 15 })
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRunError(data?.blocked_reason || data?.error || `Sandbox error (${res.status})`);
        setRunResult(data);
      } else {
        setRunResult(data);
      }
    } catch (err) {
      setRunError(err?.message || 'Failed to reach Python Sandbox.');
    } finally {
      setIsRunning(false);
    }
  };

  if (type === 'python') {
    const pkgs = sandboxStatus?.packages || {};
    return (
      <div className="flex flex-col gap-3 p-3">
        {/* Sandbox Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--mika-surface-2)] border border-[var(--mika-border)]">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--mika-text-muted)]">
            {Object.entries(pkgs).map(([name, avail]) => (
              <span
                key={name}
                className={`px-2 py-0.5 rounded-full border ${
                  avail
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                    : 'bg-slate-500/10 text-slate-500 border-slate-500/20'
                }`}
              >
                {name}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] hover:opacity-85"
            >
              <Upload className="w-3.5 h-3.5" />
              {dataFile ? dataFile.name : 'Mount CSV/JSON'}
            </button>
            {dataFile && (
              <button
                type="button"
                onClick={() => setDataFile(null)}
                title="Clear mounted file"
                className="p-1 text-[var(--mika-text-muted)] hover:text-rose-500"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.json,.xlsx,.xls,.txt,.tsv"
              onChange={(e) => setDataFile(e.target.files?.[0] || null)}
              className="hidden"
            />
            <button
              type="button"
              disabled={isRunning}
              onClick={handleRunPython}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
            >
              {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              {isRunning ? 'Running...' : 'Run Code'}
            </button>
          </div>
        </div>

        {runError && (
          <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{runError}</span>
          </div>
        )}

        {/* Output Terminal */}
        {runResult && (
          <div className="rounded-xl border border-[var(--mika-border)] bg-slate-950 text-slate-100 p-3 font-mono text-xs space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                {runResult.ok ? 'Execution succeeded' : 'Execution finished with errors'}
              </span>
              <span>{runResult.elapsed_ms ?? 0} ms</span>
            </div>
            {runResult.stdout && (
              <pre className="whitespace-pre-wrap break-words text-emerald-300 leading-relaxed">
                {runResult.stdout}
              </pre>
            )}
            {runResult.stderr && (
              <pre className="whitespace-pre-wrap break-words text-rose-300 leading-relaxed">
                {runResult.stderr}
              </pre>
            )}
            {!runResult.stdout && !runResult.stderr && !runError && (
              <div className="text-slate-400 italic">(No stdout output)</div>
            )}
          </div>
        )}

        {/* Chart Gallery */}
        {Array.isArray(runResult?.charts) && runResult.charts.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-medium text-[var(--mika-text)] flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-emerald-500" />
              Generated Charts ({runResult.charts.length})
            </div>
            {runResult.charts.map((c) => {
              const fullUrl = c.url.startsWith('http') ? c.url : `${API_BASE_URL}${c.url}`;
              return (
                <div
                  key={c.filename}
                  className="rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-2 space-y-2"
                >
                  <img
                    src={fullUrl}
                    alt={c.filename}
                    className="w-full rounded-lg bg-white"
                  />
                  <div className="flex justify-end">
                    <a
                      href={fullUrl}
                      download={c.filename}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)] hover:opacity-80"
                    >
                      <Download className="w-3 h-3" />
                      Download PNG
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-[420px]">
      <div className="flex items-center justify-end px-3 py-1.5 border-b border-[var(--mika-border)] bg-[var(--mika-surface-2)]/60">
        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]"
        >
          <RefreshCw className="w-3 h-3" />
          Reload
        </button>
      </div>
      <iframe
        key={`${type}-${reloadKey}`}
        title="Live Artifact Preview"
        sandbox="allow-scripts"
        srcDoc={buildIframeDoc(type, code)}
        className="w-full flex-1 min-h-[400px] border-0 bg-white"
      />
    </div>
  );
}
