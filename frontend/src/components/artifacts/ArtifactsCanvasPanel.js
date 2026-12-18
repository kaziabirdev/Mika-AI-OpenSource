import React, { useState, useEffect } from 'react';
import {
  X,
  Copy,
  Check,
  Download,
  Code2,
  Eye,
  Sparkles,
  Terminal
} from 'lucide-react';
import ArtifactPreviewFrame from './ArtifactPreviewFrame';

const EXT_MAP = {
  html: 'html',
  svg: 'svg',
  react: 'jsx',
  mermaid: 'mmd',
  python: 'py',
};

export default function ArtifactsCanvasPanel({
  artifact,
  onClose,
  onUpdateCode,
  currentWallpaper = null,
  autoCanvas = true,
  onToggleAutoCanvas = null
}) {
  const [tab, setTab] = useState('preview'); // 'preview' | 'code'
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setTab('preview');
  }, [artifact?.id]);

  if (!artifact) return null;

  const { title, type, code } = artifact;

  const handleCopy = () => {
    navigator.clipboard?.writeText(code || '');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const ext = EXT_MAP[type] || 'txt';
    const blob = new Blob([code || ''], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || 'artifact').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside
      className={`fixed inset-0 z-[70] lg:static lg:z-auto w-full lg:w-[46%] lg:max-w-[46%] xl:max-w-[540px] min-w-0 shrink-0 h-full flex flex-col overflow-hidden border-l border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] text-gray-900 dark:text-[#e6edf3]`}
    >
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--mika-border)] min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            {type === 'python' ? <Terminal className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-[var(--mika-text)] truncate">
              {title || 'Live Artifact'}
            </h2>
            <span className="block text-[10px] uppercase tracking-wider font-medium text-[var(--mika-text-muted)] truncate">
              {type}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleAutoCanvas && (
            <button
              type="button"
              onClick={onToggleAutoCanvas}
              title={autoCanvas ? 'Auto-Canvas ON: automatically opens generated previews' : 'Auto-Canvas OFF'}
              className={`px-2 py-1 rounded-lg text-[10px] font-medium border cursor-pointer mr-1 shrink-0 whitespace-nowrap ${
                autoCanvas
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  : 'bg-[var(--mika-surface-2)] text-[var(--mika-text-muted)] border-[var(--mika-border)]'
              }`}
            >
              Auto-Canvas
            </button>
          )}
          <div className="flex items-center bg-[var(--mika-surface-2)] rounded-xl p-0.5 border border-[var(--mika-border)] mr-1">
            <button
              type="button"
              onClick={() => setTab('preview')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                tab === 'preview'
                  ? 'bg-[var(--mika-surface)] text-[var(--mika-text)] shadow-xs'
                  : 'text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Preview
            </button>
            <button
              type="button"
              onClick={() => setTab('code')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                tab === 'code'
                  ? 'bg-[var(--mika-surface)] text-[var(--mika-text)] shadow-xs'
                  : 'text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              Code
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            title="Copy code"
            className="p-1.5 rounded-lg text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] hover:bg-[var(--mika-surface-2)]"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            title="Download file"
            className="p-1.5 rounded-lg text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] hover:bg-[var(--mika-surface-2)]"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close Canvas"
            className="p-1.5 rounded-lg text-[var(--mika-text-muted)] hover:text-rose-500 hover:bg-[var(--mika-surface-2)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Single Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {tab === 'preview' ? (
          <ArtifactPreviewFrame type={type} code={code} />
        ) : (
          <div className="p-3 h-full flex flex-col">
            <textarea
              value={code || ''}
              onChange={(e) => onUpdateCode?.(e.target.value)}
              spellCheck={false}
              className="w-full flex-1 min-h-[380px] p-3 rounded-xl font-mono text-xs bg-slate-950 text-slate-100 border border-[var(--mika-border)] focus:outline-none focus:ring-1 focus:ring-[var(--mika-accent)] resize-none"
            />
          </div>
        )}
      </div>
    </aside>
  );
}
