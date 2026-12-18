import React, { useCallback, useEffect, useState } from 'react';
import {
  Plug,
  KeyRound,
  CloudOff,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  Terminal,
  FileCode,
  Boxes,
  X,
  Globe
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';

const GATEWAY_BASE_URL = 'http://localhost:5000/v1';

const SNIPPETS = {
  curl: [
    'curl ' + GATEWAY_BASE_URL + '/chat/completions \\',
    '  -H "Content-Type: application/json" \\',
    '  -H "Authorization: Bearer $MIKA_API_KEY" \\',
    '  -d \'{"model":"mika-auto","messages":[{"role":"user","content":"Hello from the gateway!"}]}\''
  ].join('\n'),
  python: [
    'from openai import OpenAI',
    '',
    'client = OpenAI(',
    '    base_url="http://localhost:5000/v1",',
    '    api_key="mika-sk-...",',
    ')',
    'completion = client.chat.completions.create(',
    '    model="mika-auto",',
    '    messages=[{"role": "user", "content": "Hello from the gateway!"}],',
    ')',
    'print(completion.choices[0].message.content)'
  ].join('\n'),
  vscode: [
    '{',
    '  "models": [',
    '    {',
    '      "name": "mika-local",',
    '      "baseUrl": "http://localhost:5000/v1",',
    '      "apiKey": "mika-sk-..."',
    '    }',
    '  ]',
    '}'
  ].join('\n')
};

const SNIPPET_TABS = [
  { id: 'curl', label: 'cURL', icon: Terminal },
  { id: 'python', label: 'Python (openai)', icon: FileCode },
  { id: 'vscode', label: 'VS Code (Continue / Cline)', icon: Boxes }
];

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
        aria-label={'Toggle ' + label}
        onClick={() => onChange(!checked)}
        className={'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ' + (checked ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700')}
      >
        <span
          className={'inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-xs ' + (checked ? 'translate-x-6' : 'translate-x-1')}
        />
      </button>
    </div>
  );
}

function CopyPill({ text }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch (err) {
      setCopied(false);
    }
  };
  return (
    <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full bg-[var(--mika-bg-canvas)] border border-[var(--mika-border-subtle)] text-[10px] font-medium text-[var(--mika-text-secondary)]">
      <Globe size={11} className="text-[var(--mika-text-muted)]" />
      <span className="truncate max-w-[180px]">{text}</span>
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy base URL"
        className="p-1 rounded-md text-[var(--mika-text-muted)] hover:text-[var(--mika-text-primary)] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
      >
        {copied ? <Check size={11} /> : <Copy size={11} />}
      </button>
    </span>
  );
}

function SnippetBlock({ code, copied, onCopy }) {
  return (
    <div className="relative">
      <pre className="m-0 px-3 py-2 rounded-lg bg-[var(--mika-bg-canvas)] border border-[var(--mika-border-subtle)] text-[11px] leading-relaxed text-[var(--mika-text-secondary)] overflow-x-auto max-h-36">
        <code>{code}</code>
      </pre>
      <button
        type="button"
        onClick={onCopy}
        aria-label="Copy snippet"
        className="absolute top-1.5 right-1.5 p-1 rounded-md bg-[var(--mika-bg-elevated)] border border-[var(--mika-border-subtle)] text-[var(--mika-text-muted)] hover:text-[var(--mika-text-primary)] transition-colors cursor-pointer"
      >
        {copied ? <Check size={12} /> : <Copy size={12} />}
      </button>
    </div>
  );
}

export default function OpenAIGatewayPanel({ hasWallpaper = false }) {
  const [status, setStatus] = useState(null);
  const [enabled, setEnabled] = useState(true);
  const [requireApiKey, setRequireApiKey] = useState(false);
  const [allowCloud, setAllowCloud] = useState(true);
  const [rotatedKey, setRotatedKey] = useState(null);
  const [snippetTab, setSnippetTab] = useState('curl');
  const [copiedSnippet, setCopiedSnippet] = useState(null);
  const [logs, setLogs] = useState([]);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(API_BASE_URL + '/api/gateway/status');
      if (!res.ok) {
        return null;
      }
      const data = await res.json();
      setStatus(data);
      if (typeof data.enabled === 'boolean') { setEnabled(data.enabled); }
      if (typeof data.require_api_key === 'boolean') { setRequireApiKey(data.require_api_key); }
      if (typeof data.allow_cloud_models === 'boolean') { setAllowCloud(data.allow_cloud_models); }
      if (Array.isArray(data.logs)) { setLogs(data.logs); }
      return data;
    } catch (err) {
      return null;
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const updateConfig = async (patch) => {
    try {
      const res = await fetch(API_BASE_URL + '/api/gateway/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setStatus(data);
        if (typeof data.enabled === 'boolean') { setEnabled(data.enabled); }
        if (typeof data.require_api_key === 'boolean') { setRequireApiKey(data.require_api_key); }
        if (typeof data.allow_cloud_models === 'boolean') { setAllowCloud(data.allow_cloud_models); }
      }
    } catch (err) {
      return null;
    }
  };

  const handleRotateKey = async () => {
    try {
      const res = await fetch(API_BASE_URL + '/api/gateway/key/rotate', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data && data.api_key) {
        setRotatedKey(data.api_key);
        await fetchStatus();
      }
    } catch (err) {
      return null;
    }
  };

  const handleClearLogs = async () => {
    try {
      await fetch(API_BASE_URL + '/api/gateway/logs', { method: 'DELETE' });
    } catch (err) {
      return null;
    }
    await fetchStatus();
  };

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      return false;
    }
  };

  const handleSnippetCopy = async (tab) => {
    const ok = await copyText(SNIPPETS[tab]);
    if (ok) {
      setCopiedSnippet(tab);
      setTimeout(() => { setCopiedSnippet(null); }, 1600);
    }
  };

  const tokenTotal = (entry) => ((entry.prompt_tokens || 0) + (entry.completion_tokens || 0));

  const cardShell = hasWallpaper
    ? 'bg-white/75 dark:bg-black/35 backdrop-blur-md border-gray-200/70 dark:border-white/15'
    : 'bg-[var(--mika-bg-elevated)] border-[var(--mika-border-subtle)]';

  return (
    <div className={'rounded-2xl border p-4 transition-colors ' + cardShell}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Plug size={15} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[var(--mika-text-primary)]">
              OpenAI-Compatible API Gateway
            </h3>
            <p className="text-[11px] text-[var(--mika-text-muted)] leading-snug">
              OpenAI-compatible /v1 endpoints for local GGUF models, connected Cloud models, and GraphRAG workspaces.
            </p>
            {status ? (
              <p className="text-[10px] text-[var(--mika-text-muted)] leading-snug mt-0.5">
                {status.model_count || (status.models || []).length} model(s) available · base {GATEWAY_BASE_URL}
              </p>
            ) : null}
          </div>
        </div>
        <CopyPill text={GATEWAY_BASE_URL} />
      </div>

      <div className="mt-3 space-y-2 rounded-xl border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-canvas)]/60 p-2.5">
        <ToggleRow
          icon={Plug}
          label="Enable Gateway"
          hint="Master switch for /v1/models and /v1/chat/completions"
          checked={enabled}
          onChange={(v) => updateConfig({ enabled: v })}
        />
        <ToggleRow
          icon={KeyRound}
          label="Require Local API Key"
          hint="Enforce Bearer mika-sk-... auth"
          checked={requireApiKey}
          onChange={(v) => updateConfig({ require_api_key: v })}
        />
        <ToggleRow
          icon={CloudOff}
          label="Allow Cloud Routing"
          hint="Expose connected Cloud models (respects Offline Mode)"
          checked={allowCloud}
          onChange={(v) => updateConfig({ allow_cloud_models: v })}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleRotateKey}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
        >
          <KeyRound size={13} />
          <span>Rotate API Key</span>
        </button>
        {rotatedKey ? (
          <span className="inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1 rounded-full bg-[var(--mika-accent-soft)] border border-[var(--mika-border-subtle)] text-[10px] text-[var(--mika-text-secondary)] max-w-full">
            <span className="truncate">{rotatedKey}</span>
            <button
              type="button"
              onClick={async () => { await copyText(rotatedKey); }}
              aria-label="Copy API key"
              className="p-1 rounded-md text-[var(--mika-text-muted)] hover:text-[var(--mika-text-primary)] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Copy size={11} />
            </button>
            <button
              type="button"
              onClick={() => { setRotatedKey(null); }}
              aria-label="Dismiss rotated key"
              className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X size={11} />
            </button>
          </span>
        ) : null}
      </div>

      <div className="mt-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--mika-bg-surface)] border border-[var(--mika-border-subtle)]">
          {SNIPPET_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = snippetTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => { setSnippetTab(tab.id); }}
                className={'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ' + (isActive ? 'bg-white dark:bg-[#1a2232] text-slate-900 dark:text-white shadow-2xs' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200')}
              >
                <Icon size={12} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <SnippetBlock
          code={SNIPPETS[snippetTab]}
          copied={copiedSnippet === snippetTab}
          onCopy={() => { handleSnippetCopy(snippetTab); }}
        />
      </div>

      <div className="mt-3">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-xs font-semibold text-[var(--mika-text-primary)]">Live Request Telemetry</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={fetchStatus}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium text-[var(--mika-text-secondary)] border border-[var(--mika-border-subtle)] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <RefreshCw size={11} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleClearLogs}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium text-[var(--mika-text-secondary)] border border-[var(--mika-border-subtle)] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Trash2 size={11} />
              <span>Clear Logs</span>
            </button>
          </div>
        </div>
        <div className="max-h-44 overflow-y-auto rounded-xl border border-[var(--mika-border-subtle)]">
          <table className="w-full text-[10px]">
            <thead>
              <tr className="text-[var(--mika-text-muted)] border-b border-[var(--mika-border-subtle)]">
                <th className="text-left font-semibold px-2.5 py-1.5">Model</th>
                <th className="text-left font-semibold px-2.5 py-1.5">Mode</th>
                <th className="text-left font-semibold px-2.5 py-1.5">Status</th>
                <th className="text-left font-semibold px-2.5 py-1.5">Tokens</th>
                <th className="text-right font-semibold px-2.5 py-1.5">Latency ms</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-2.5 py-3 text-center text-[var(--mika-text-muted)]">
                    No gateway requests yet.
                  </td>
                </tr>
              ) : null}
              {logs.map((entry, idx) => (
                <tr key={entry.id || idx} className="border-b border-[var(--mika-border-subtle)]">
                  <td className="px-2.5 py-1.5 text-[var(--mika-text-primary)] truncate max-w-[120px]">{entry.model || '—'}</td>
                  <td className="px-2.5 py-1.5 text-[var(--mika-text-secondary)]">{entry.stream ? 'stream' : 'completion'}</td>
                  <td className="px-2.5 py-1.5 text-[var(--mika-text-secondary)]">{entry.status_code || '—'}</td>
                  <td className="px-2.5 py-1.5 text-[var(--mika-text-secondary)]">{tokenTotal(entry)}</td>
                  <td className="px-2.5 py-1.5 text-right text-[var(--mika-text-secondary)]">{entry.elapsed_ms || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
