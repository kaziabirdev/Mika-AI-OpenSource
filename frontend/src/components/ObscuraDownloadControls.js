import React, { useState } from 'react';
import {
  Download,
  Pause,
  Play,
  X,
  RotateCcw,
  Trash2,
  Check,
  Loader2,
  AlertCircle,
  AlertTriangle
} from 'lucide-react';

function formatBytesMB(bytes) {
  if (!bytes || bytes <= 0) return '0.0';
  return (bytes / (1024 * 1024)).toFixed(1);
}

function formatSpeed(bps) {
  if (!bps || bps <= 0) return '';
  const mb = bps / (1024 * 1024);
  if (mb >= 0.1) return `${mb.toFixed(1)} MB/s`;
  const kb = bps / 1024;
  return `${Math.round(kb)} KB/s`;
}

export default function ObscuraDownloadControls({
  browserStatus = {},
  onInstallObscura,
  onPauseInstall,
  onResumeInstall,
  onCancelInstall,
  onUninstallObscura,
  compact = false
}) {
  const [confirmUninstall, setConfirmUninstall] = useState(false);

  const {
    installed = false,
    state = installed ? 'installed' : 'not_installed',
    downloaded_bytes: downloadedBytes = 0,
    total_bytes: totalBytes = 0,
    percent = 0,
    speed_bps: speedBps = 0,
    asset_name: assetName = null,
    install_progress: installProgress = null,
    install_error: installError = null,
    version = null,
    render_capable: renderCapable = true,
    needs_reinstall: needsReinstall = false
  } = browserStatus || {};

  const isDownloading = state === 'downloading' || state === 'extracting';
  const isPaused = state === 'paused';
  const isError = state === 'error' || Boolean(installError);

  if (isDownloading || isPaused) {
    const speedLabel = isDownloading ? formatSpeed(speedBps) : 'Paused';
    const sizeLabel = totalBytes > 0
      ? `${formatBytesMB(downloadedBytes)} / ${formatBytesMB(totalBytes)} MB`
      : downloadedBytes > 0
      ? `${formatBytesMB(downloadedBytes)} MB`
      : '';

    return (
      <div className="w-full space-y-2 mt-2">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-medium text-[var(--mika-text-primary)] truncate">
            {state === 'extracting'
              ? 'Extracting binaries...'
              : isPaused
              ? `Paused (${percent}%)`
              : `Downloading ${assetName || 'Obscura'} (${percent}%)`}
          </span>
          <span className="text-[var(--mika-text-muted)] shrink-0 font-mono text-[10px]">
            {[sizeLabel, speedLabel].filter(Boolean).join(' • ')}
          </span>
        </div>

        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              isPaused
                ? 'bg-amber-500'
                : state === 'extracting'
                ? 'bg-blue-500 animate-pulse'
                : 'bg-emerald-500'
            }`}
            style={{ width: `${Math.max(isDownloading ? 4 : 2, Math.min(100, percent || 0))}%` }}
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {isDownloading && state !== 'extracting' && (
            <button
              type="button"
              onClick={() => onPauseInstall?.()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 transition-colors cursor-pointer"
            >
              <Pause size={11} />
              <span>Pause</span>
            </button>
          )}
          {isPaused && (
            <button
              type="button"
              onClick={() => onResumeInstall?.()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
            >
              <Play size={11} />
              <span>Resume</span>
            </button>
          )}
          {state !== 'extracting' && (
            <button
              type="button"
              onClick={() => onCancelInstall?.()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/15 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
            >
              <X size={11} />
              <span>{isPaused ? 'Delete / Cancel' : 'Cancel'}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="w-full space-y-2 mt-2">
        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-[11px]">
          <AlertCircle size={13} className="shrink-0 mt-0.5" />
          <span className="break-words">{installError || installProgress || 'Download failed'}</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onInstallObscura?.({ forceFresh: false })}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
          >
            <RotateCcw size={11} />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={() => onCancelInstall?.()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/15 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
          >
            <X size={11} />
            <span>Cancel</span>
          </button>
        </div>
      </div>
    );
  }

  if (installed) {
    const showUpgrade = Boolean(needsReinstall || !renderCapable);
    return (
      <div className={`w-full space-y-2 ${compact ? 'mt-1' : 'mt-2.5'}`}>
        {showUpgrade && (
          <div className="flex items-start gap-2 p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px]">
            <AlertTriangle size={13} className="shrink-0 mt-0.5" />
            <span>
              Installed binary lacks rendering/screenshot support (no-render). Upgrade to the full-render build.
            </span>
          </div>
        )}

        <div className="flex items-center gap-1.5 flex-wrap">
          {!compact && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
              <Check size={10} />
              Installed{version ? ` (${version})` : ''}
            </span>
          )}

          {showUpgrade && (
            <button
              type="button"
              onClick={() => {
                setConfirmUninstall(false);
                onInstallObscura?.({ forceFresh: true });
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer"
              title="Download and install the latest full-render Obscura binary"
            >
              <RotateCcw size={11} />
              <span>Upgrade to Full Build</span>
            </button>
          )}

          {!confirmUninstall ? (
            <button
              type="button"
              onClick={() => setConfirmUninstall(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/15 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
              title="Uninstall Obscura binary"
            >
              <Trash2 size={11} />
              <span>Uninstall</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setConfirmUninstall(false);
                  onUninstallObscura?.();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer"
              >
                <Trash2 size={11} />
                <span>Confirm Uninstall</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmUninstall(false)}
                className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                Keep
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2 flex items-center gap-2 flex-wrap">
      <button
        type="button"
        disabled={isDownloading}
        onClick={() => onInstallObscura?.({ forceFresh: false })}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white transition-colors cursor-pointer"
      >
        {isDownloading ? (
          <>
            <Loader2 size={12} className="animate-spin" />
            <span>Installing...</span>
          </>
        ) : (
          <>
            <Download size={12} />
            <span>Install Browser Engine (~75 MB)</span>
          </>
        )}
      </button>
    </div>
  );
}
