import React, { useState, useEffect } from 'react';
import {
  Cpu,
  Cloud,
  Download,
  Pause,
  Play,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  KeyRound,
  Sparkles,
  ShieldCheck
} from 'lucide-react';

const MANUAL_PROVIDER_OPTIONS = [
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic Claude' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'groq', label: 'Groq' },
  { id: 'openrouter', label: 'OpenRouter' },
  { id: 'grok', label: 'xAI Grok' }
];

export default function RouterSetupGate({
  isOpen = false,
  canDismiss = false,
  onClose,
  routerModel,
  routerDownloadState = {},
  onDownloadRouter,
  onPauseRouterDownload,
  onCancelRouterDownload,
  onAutoConnectCloudKey,
  pendingLocalModelName = '',
  hasCloudKey = false
}) {
  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [keyError, setKeyError] = useState(null);
  const [keySuccess, setKeySuccess] = useState(null);
  const [needsManualProvider, setNeedsManualProvider] = useState(false);
  const [manualProvider, setManualProvider] = useState('gemini');

  useEffect(() => {
    if (!isOpen) return;
    setKeyError(null);
    setKeySuccess(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !canDismiss) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, canDismiss, onClose]);

  if (!isOpen) return null;

  const dlStatus = routerDownloadState?.status || 'not_downloaded';
  const isDownloading = dlStatus === 'downloading';
  const isPaused = dlStatus === 'paused';
  const isDownloaded = dlStatus === 'downloaded';
  const isDlError = dlStatus === 'error';
  const hasPartial = isPaused || Number(routerDownloadState?.partial_bytes || 0) > 0;
  const percent = Math.max(0, Math.min(100, Number(routerDownloadState?.percent || 0)));
  const sizeLabel = routerModel?.sizeGb ? `~${routerModel.sizeGb} GB` : '~3.1 GB';

  const handleConnectKey = async (e) => {
    if (e) e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed || isConnecting || typeof onAutoConnectCloudKey !== 'function') return;

    setIsConnecting(true);
    setKeyError(null);
    setKeySuccess(null);

    try {
      const res = await onAutoConnectCloudKey(trimmed, needsManualProvider ? manualProvider : null);
      if (!res?.ok) {
        setKeyError(res?.error || 'Failed to validate API key.');
        if (res?.needs_manual_provider) {
          setNeedsManualProvider(true);
        }
        return;
      }

      const count = (res.models || []).length;
      setKeySuccess(`Connected ${res.provider_label || res.provider} (${count} models detected)`);
      setKeyInput('');
      setNeedsManualProvider(false);
    } catch (err) {
      setKeyError(err?.message || 'Unable to verify API key.');
    } finally {
      setIsConnecting(false);
    }
  };

  const isOfflineGuardMode = Boolean(canDismiss && pendingLocalModelName);

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mika-setup-gate-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111622] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800/90 flex items-start justify-between gap-4 bg-slate-50/70 dark:bg-[#0D121C]">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <Sparkles size={20} />
            </div>
            <div>
              <h2 id="mika-setup-gate-title" className="text-base sm:text-lg font-bold tracking-tight">
                {isOfflineGuardMode
                  ? 'Offline Intent Router Required'
                  : 'Welcome to Mika AI — Choose Your Engine'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {isOfflineGuardMode
                  ? `To run "${pendingLocalModelName}" and local tools offline, download Gemma 4 E2B (~3.1 GB) once.`
                  : 'To power autonomous tool orchestration and chat, download the local Gemma 4 E2B router or connect a Cloud API key.'}
              </p>
            </div>
          </div>

          {canDismiss && (
            <button
              type="button"
              onClick={onClose}
              title="Close and keep using Cloud mode"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Options Grid */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Option 1: Offline & Full Mode (Recommended) */}
          <div className="rounded-xl border border-emerald-500/35 dark:border-emerald-500/30 bg-emerald-500/[0.04] dark:bg-emerald-500/[0.06] p-4 flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                  <ShieldCheck size={12} />
                  <span>Recommended</span>
                </span>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  GGUF • {sizeLabel}
                </span>
              </div>

              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Cpu size={16} className="text-emerald-500 shrink-0" />
                <span>Offline &amp; Full Mode</span>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Installs <strong>Gemma 4 E2B (Intent Router)</strong> locally so Mika can run offline models and autonomously orchestrate Math, URL Reader, Web Search, and Live Browser.
              </p>
            </div>

            <div className="space-y-2.5">
              {isDownloaded ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 size={15} />
                    <span>Gemma 4 E2B Installed</span>
                  </span>
                  {canDismiss && (
                    <button
                      type="button"
                      onClick={onClose}
                      className="underline hover:opacity-80"
                    >
                      Continue
                    </button>
                  )}
                </div>
              ) : (isDownloading || isPaused) ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    <span>{isPaused ? 'Paused' : 'Downloading Gemma 4 E2B...'}</span>
                    <span>{percent}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isPaused ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.max(3, percent)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      {routerDownloadState?.downloaded || '0 MB'} / {routerDownloadState?.total || sizeLabel}
                    </span>
                    <span>{isPaused ? 'Paused cleanly' : (routerDownloadState?.speed || 'Connecting...')}</span>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    {isDownloading ? (
                      <button
                        type="button"
                        onClick={() => onPauseRouterDownload?.('gemma-4-e2b-router')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 transition-colors"
                      >
                        <Pause size={13} />
                        <span>Pause</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onDownloadRouter?.('gemma-4-e2b-router')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                      >
                        <Play size={13} />
                        <span>Resume</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onCancelRouterDownload?.('gemma-4-e2b-router')}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-200/70 dark:bg-slate-800 hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 text-slate-700 dark:text-slate-300 transition-colors"
                    >
                      <X size={13} />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {isDlError && routerDownloadState?.error && (
                    <div className="flex items-start gap-1.5 p-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[11px] text-rose-600 dark:text-rose-400">
                      <AlertCircle size={13} className="shrink-0 mt-0.5" />
                      <span>{routerDownloadState.error}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => onDownloadRouter?.('gemma-4-e2b-router')}
                    className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors cursor-pointer"
                  >
                    <Download size={15} />
                    <span>
                      {hasPartial
                        ? `Resume Gemma 4 E2B (${percent}%)`
                        : `Download Gemma 4 E2B (${sizeLabel})`}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Option 2: Cloud-Only Quick Start */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/25">
                  <Cloud size={12} />
                  <span>Instant Start</span>
                </span>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  0 MB Download
                </span>
              </div>

              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <KeyRound size={16} className="text-sky-500 shrink-0" />
                <span>Cloud-Only Quick Start</span>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Paste any API key (Gemini, OpenAI, Claude, DeepSeek, Groq, or OpenRouter). Online mode routes tool calls directly through your active cloud model.
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="relative flex items-center">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={keyInput}
                  onChange={(e) => {
                    setKeyInput(e.target.value);
                    if (keyError) setKeyError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleConnectKey();
                    }
                  }}
                  placeholder="Paste API key (AIza..., sk-...)"
                  autoComplete="new-password"
                  spellCheck={false}
                  data-lpignore="true"
                  data-1p-ignore="true"
                  className="w-full pr-9 pl-3 py-2 rounded-lg text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500 text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={() => setShowKey(prev => !prev)}
                  title={showKey ? 'Hide API key' : 'Show API key'}
                  className="absolute right-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                >
                  {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>

              {needsManualProvider && (
                <div className="flex items-center gap-2">
                  <label className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                    Provider:
                  </label>
                  <select
                    value={manualProvider}
                    onChange={(e) => setManualProvider(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                  >
                    {MANUAL_PROVIDER_OPTIONS.map(opt => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {keyError && (
                <div className="flex items-start gap-1.5 p-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[11px] text-rose-600 dark:text-rose-400">
                  <AlertCircle size={13} className="shrink-0 mt-0.5" />
                  <span>{keyError}</span>
                </div>
              )}

              {keySuccess && (
                <div className="flex items-start gap-1.5 p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 size={13} className="shrink-0 mt-0.5" />
                  <span>{keySuccess}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleConnectKey}
                disabled={!keyInput.trim() || isConnecting}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer"
              >
                {isConnecting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Validating &amp; Connecting...</span>
                  </>
                ) : (
                  <span>{hasCloudKey ? 'Connect Another Key' : 'Connect & Unlock Online Mode'}</span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-100 dark:border-slate-800/90 flex items-center justify-between gap-3 bg-slate-50/50 dark:bg-[#0D121C] text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {canDismiss
              ? 'Your existing Cloud API models remain ready to use.'
              : 'Mika AI requires at least one mode configured before starting.'}
          </span>
          {canDismiss && (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1 rounded-lg font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
            >
              Stay in Cloud Mode
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
