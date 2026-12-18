import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Globe,
  X,
  Loader2,
  AlertCircle,
  RotateCcw,
  Maximize2,
  ArrowRightLeft,
  ChevronRight,
  Settings
} from 'lucide-react';
import ObscuraDownloadControls from '../ObscuraDownloadControls';
import { normalizeInputUrl } from './browserStatusMeta';

export default function LiveBrowserViewport({
  active,
  status,
  statusMeta,
  agentMode,
  installed,
  renderCapable,
  needsReinstall,
  showDownloadManager,
  browserStatus,
  screenshotB64,
  pageTitle,
  currentUrl,
  cursorState,
  formattedViewportError,
  canRetryAgent,
  activeGoal,
  agentGoal,
  agentStartUrl,
  testUrl,
  onSwitchAndRetryAgent,
  onRetryAgent,
  onNavigateTarget,
  onOpenSettings,
  onInstallObscura,
  onPauseInstall,
  onResumeInstall,
  onCancelInstall,
  onUninstallObscura
}) {
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [isErrorDetailsOpen, setIsErrorDetailsOpen] = useState(false);

  useEffect(() => {
    if (active) {
      setIsErrorDetailsOpen(false);
    }
  }, [active]);

  useEffect(() => {
    if (!isLightboxOpen) return undefined;
    const onEsc = (e) => {
      if (e.key === 'Escape') setIsLightboxOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isLightboxOpen]);

  return (
    <>
      <div className="relative min-h-[185px] max-h-[240px] aspect-video w-full rounded-2xl overflow-hidden border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-elevated)] shadow-sm flex items-center justify-center group">
        {active ? (
          screenshotB64 ? (
            <>
              {/* Tight wrapper matches rendered image frame bounds so % cursor & highlight align accurately */}
              <div className="relative max-w-full flex items-center justify-center">
                <img
                  src={screenshotB64}
                  alt={pageTitle || currentUrl || 'Live browser frame'}
                  onClick={() => setIsLightboxOpen(true)}
                  className="block max-w-full max-h-[236px] w-auto h-auto cursor-zoom-in select-none"
                />

                {/* Non-interactive Live AI Cursor, Target Highlight Box & Edge-Clamped Action Badge */}
                {cursorState?.visible && (
                  <div className="pointer-events-none absolute inset-0 overflow-hidden">
                    {cursorState.box &&
                      (cursorState.action === 'click' || cursorState.action === 'type') && (
                        <div
                          style={{
                            left: `${cursorState.box.x_pct}%`,
                            top: `${cursorState.box.y_pct}%`,
                            width: `${cursorState.box.w_pct}%`,
                            height: `${cursorState.box.h_pct}%`
                          }}
                          className="absolute rounded-md border-2 border-emerald-400 bg-emerald-400/15 shadow-[0_0_0_2px_rgba(16,185,129,0.22),0_0_14px_rgba(16,185,129,0.45)] transition-all duration-300 ease-out"
                        />
                      )}

                    <div
                      style={{
                        left: `${cursorState.x_pct ?? 50}%`,
                        top: `${cursorState.y_pct ?? 50}%`
                      }}
                      className="absolute transition-all duration-300 ease-out"
                    >
                      {cursorState.action === 'click' && (
                        <span
                          aria-hidden="true"
                          className="absolute -left-2.5 -top-2.5 w-5 h-5 rounded-full border-2 border-emerald-400 bg-emerald-400/20 animate-ping"
                        />
                      )}

                      <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                        className="w-5 h-5 -translate-x-0.5 -translate-y-0.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)]"
                      >
                        <path
                          d="M4.5 2.5L19.5 11.2L12.3 13.1L9.6 20.1L4.5 2.5Z"
                          fill="#10b981"
                          stroke="#ffffff"
                          strokeWidth="1.75"
                          strokeLinejoin="round"
                        />
                      </svg>

                      {cursorState.label && (
                        <div
                          className={`absolute whitespace-nowrap max-w-[185px] truncate px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-900/90 dark:bg-slate-950/90 text-white border border-emerald-400/45 shadow-lg ${
                            (cursorState.x_pct ?? 50) > 58 ? 'right-full mr-1.5' : 'left-4'
                          } ${(cursorState.y_pct ?? 50) > 76 ? 'bottom-full mb-1' : 'top-3.5'}`}
                        >
                          {cursorState.label}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="absolute top-2 right-2">
                <button
                  type="button"
                  onClick={() => setIsLightboxOpen(true)}
                  className="p-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-900 text-white backdrop-blur-xs transition-colors cursor-pointer"
                  title="Expand preview"
                >
                  <Maximize2 size={12} />
                </button>
              </div>
              <div className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/80 text-white text-[11px] font-medium shadow-md">
                <Loader2 size={11} className="animate-spin text-emerald-400" />
                <span>{statusMeta.label}...</span>
              </div>
            </>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2.5 p-4 animate-pulse bg-gradient-to-br from-slate-100 to-slate-200/70 dark:from-slate-900 dark:to-slate-800/60">
              <Loader2 size={24} className="animate-spin text-emerald-500" />
              <p className="text-xs font-medium text-[var(--mika-text-secondary)]">
                {statusMeta.label} {currentUrl ? 'page...' : '...'}
              </p>
            </div>
          )
        ) : status === 'error' ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-3.5 text-center bg-rose-500/[0.04] overflow-y-auto">
            <div className="w-8 h-8 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
              <AlertCircle size={17} />
            </div>
            <div className="space-y-1 max-w-sm">
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {agentMode ? 'Browser Agent Error' : 'Browser Error'}
              </p>
              <p className="text-[11px] text-[var(--mika-text-secondary)] leading-relaxed break-words">
                {formattedViewportError.summary}
              </p>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap justify-center">
              {onSwitchAndRetryAgent && (
                <button
                  type="button"
                  onClick={() => onSwitchAndRetryAgent({
                    goal: String(activeGoal || agentGoal || '').trim(),
                    startUrl: agentStartUrl.trim() ? normalizeInputUrl(agentStartUrl) : '',
                    retryAgent: canRetryAgent
                  })}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                >
                  <ArrowRightLeft size={11} />
                  <span>Switch to Working Model</span>
                </button>
              )}
              {canRetryAgent ? (
                <button
                  type="button"
                  onClick={onRetryAgent}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer"
                >
                  <RotateCcw size={11} />
                  <span>Retry Agent</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigateTarget(currentUrl || testUrl)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                >
                  <RotateCcw size={11} />
                  <span>Retry URL</span>
                </button>
              )}
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium bg-[var(--mika-bg-surface)] hover:bg-slate-100 dark:hover:bg-slate-800 text-[var(--mika-text-primary)] border border-[var(--mika-border-subtle)] transition-colors cursor-pointer"
                >
                  <Settings size={11} />
                  <span>Settings</span>
                </button>
              )}
              {(needsReinstall || !renderCapable) && installed && (
                <button
                  type="button"
                  onClick={() => onInstallObscura?.({ forceFresh: true })}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer"
                >
                  <RotateCcw size={11} />
                  <span>Upgrade to Full Build</span>
                </button>
              )}
            </div>
            {formattedViewportError.hasDetails && (
              <div className="w-full max-w-sm text-left">
                <button
                  type="button"
                  onClick={() => setIsErrorDetailsOpen(prev => !prev)}
                  className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--mika-text-muted)] hover:text-[var(--mika-text-primary)] transition-colors cursor-pointer"
                >
                  <ChevronRight
                    size={11}
                    className={`transition-transform duration-150 ${isErrorDetailsOpen ? 'rotate-90' : ''}`}
                  />
                  <span>Details</span>
                </button>
                {isErrorDetailsOpen && (
                  <pre className="mt-1 p-2 rounded-lg bg-[var(--mika-bg-surface)] border border-[var(--mika-border-subtle)] text-[10px] font-mono text-[var(--mika-text-secondary)] whitespace-pre-wrap break-words max-h-24 overflow-y-auto">
                    {formattedViewportError.raw}
                  </pre>
                )}
              </div>
            )}
          </div>
        ) : screenshotB64 ? (
          <>
            <img
              src={screenshotB64}
              alt={pageTitle || currentUrl || 'Live browser frame'}
              onClick={() => setIsLightboxOpen(true)}
              className="block max-w-full max-h-[236px] w-auto h-auto cursor-zoom-in"
            />
            <button
              type="button"
              onClick={() => setIsLightboxOpen(true)}
              className="opacity-0 group-hover:opacity-100 transition-opacity absolute top-2 right-2 p-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-900 text-white backdrop-blur-xs cursor-pointer"
              title="Expand screenshot preview"
              aria-label="Expand screenshot preview"
            >
              <Maximize2 size={12} />
            </button>
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-3.5 text-center">
            <div className="w-8 h-8 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Globe size={17} />
            </div>
            <div className="space-y-0.5 max-w-xs">
              <p className="text-xs font-semibold text-[var(--mika-text-primary)]">
                {installed && renderCapable
                  ? 'Obscura Engine Ready'
                  : installed
                  ? 'Obscura Upgrade Required'
                  : 'Obscura Engine Not Installed'}
              </p>
              <p className="text-[11px] text-[var(--mika-text-muted)] leading-relaxed">
                {installed && renderCapable
                  ? 'Run an autonomous task or open a public URL below to watch Obscura live.'
                  : 'Install the full-render Obscura build (~75 MB) for headless JS rendering and live screenshots.'}
              </p>
            </div>

            {showDownloadManager && (
              <div className="w-full max-w-xs text-left">
                <ObscuraDownloadControls
                  compact
                  browserStatus={browserStatus}
                  onInstallObscura={onInstallObscura}
                  onPauseInstall={onPauseInstall}
                  onResumeInstall={onResumeInstall}
                  onCancelInstall={onCancelInstall}
                  onUninstallObscura={onUninstallObscura}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lightbox Screenshot Preview */}
      {isLightboxOpen && screenshotB64 && typeof document !== 'undefined' && createPortal(
        <div
          onClick={() => setIsLightboxOpen(false)}
          className="fixed inset-0 z-[150] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-5xl w-full rounded-2xl overflow-hidden border border-white/15 bg-slate-900 shadow-2xl"
          >
            <div className="px-4 py-2.5 bg-slate-900/95 border-b border-white/10 flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-200 truncate">
                {pageTitle || currentUrl || 'Live Browser Screenshot'}
              </span>
              <button
                type="button"
                onClick={() => setIsLightboxOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Close preview"
              >
                <X size={16} />
              </button>
            </div>
            <img
              src={screenshotB64}
              alt={pageTitle || currentUrl || 'Live browser screenshot'}
              className="w-full max-h-[82vh] object-contain bg-black"
            />
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
