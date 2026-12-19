import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  ChevronRight,
  Check,
  Laptop,
  Key,
  Download,
  RotateCcw,
  Lock,
  Eye,
  EyeOff,
  Trash2
} from 'lucide-react';
import {
  normalizeModelId,
  getDisplayModelName,
  getFriendlyModelLabel
} from './modelDropdownConstants';
import { isBackendRouterModel } from '../../utils/backendRouterModel';

function LocalModelRow({
  model,
  selectedModelId,
  isLocalModelCompatible,
  isLocalModelReady,
  getLocalModelReason,
  llmDownloadStates,
  effectiveHasHfToken,
  editingHfModelId,
  setEditingHfModelId,
  hfTokenInput,
  setHfTokenInput,
  showHfToken,
  setShowHfToken,
  isSavingHfToken,
  hfTokenError,
  setHfTokenError,
  handleSaveInlineHfToken,
  onSelectModel,
  setIsOpen,
  onDeleteLocalModel,
  onCancelDownload,
  onRetryDownload,
  onDownloadLocalModel,
  triggerDownloadOrToken
}) {
  const m = model;
  const isSelected = normalizeModelId(selectedModelId) === normalizeModelId(m.id);
  const isSupported = isLocalModelCompatible(m);
  const isInstalled = isLocalModelReady(m) && isSupported;
  const isActive = isSelected && isInstalled;
  const reason = getLocalModelReason(m);
  const dlState = llmDownloadStates[m.id];
  const isQueued = dlState?.status === 'queued';
  const queuePos = Number(dlState?.queue_position || 1);
  const isPausedPartial = dlState?.status === 'paused' && Boolean(dlState?.has_partial || dlState?.partial_bytes > 0);
  const isDownloading = dlState?.status === 'downloading';
  const isError = dlState?.status === 'error';
  const needsHfToken = Boolean(m.requires_hf_token && !effectiveHasHfToken);
  const hfAuthError = /401|403|token|gated|unauthorized|forbidden|auth/i.test(dlState?.error || '');
  const isEditingHf = editingHfModelId === m.id;
  const displayName = getDisplayModelName(m.name, m.parameters);
  const friendlyLabel = getFriendlyModelLabel(m);
  const speedBadge = m.speed_badge || m.speedBadge || dlState?.speed_badge || null;
  const incompatibilityReason = m.incompatibility_reason || dlState?.incompatibility_reason || reason;

  return (
    <div key={m.id} className="space-y-1">
      <div
        onClick={() => {
          if (!isSupported) {
            if (onSelectModel) onSelectModel(m.id, m);
            setIsOpen(false);
            return;
          }
          if (isDownloading || isQueued) return;
          if (isInstalled) {
            if (onSelectModel) onSelectModel(m.id, m);
            setIsOpen(false);
            return;
          }
          triggerDownloadOrToken(m);
        }}
        className={`w-full flex items-center justify-between px-2.5 py-2 min-h-[46px] rounded-xl text-left transition-colors select-none group ${
          isActive
            ? 'bg-emerald-50/85 dark:bg-emerald-500/10 text-gray-950 dark:text-gray-100 ring-1 ring-emerald-500/25'
            : !isSupported
            ? 'opacity-65 hover:opacity-85 hover:bg-slate-100/60 dark:hover:bg-slate-800/40 cursor-not-allowed'
            : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-gray-800 dark:text-gray-200 cursor-pointer'
        }`}
      >
        {/* Left: Clean Name + Deduplicated Parameter Badge + Concise Subtext */}
        <div className="min-w-0 pr-2.5 flex-1">
          <div className="flex items-center gap-1.5 leading-tight">
            <span className="text-xs font-semibold text-gray-900 dark:text-[#e6edf3] truncate">
              {displayName}
            </span>
            {m.parameters && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 leading-none">
                {m.parameters}
              </span>
            )}
            {isBackendRouterModel(m) && (
              <span
                className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/30 shrink-0 leading-none"
                title="Backend-only Intent Router — never used as a chat model"
              >
                Backend Router
              </span>
            )}
            {isSupported && speedBadge === 'CPU · Slower' && (
              <span
                className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/30 shrink-0 leading-none"
                title="Fits safely in RAM on CPU, but generates slower than 7B/8B models"
              >
                CPU · Slower
              </span>
            )}
            {isSupported && speedBadge === 'Fast · GPU' && (
              <span
                className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 shrink-0 leading-none"
                title="Runs fast on your dedicated GPU"
              >
                Fast · GPU
              </span>
            )}
          </div>
          <div
            className={`text-[11px] text-slate-500 dark:text-slate-400 mt-1 ${!isSupported ? 'whitespace-normal break-words leading-snug' : 'truncate leading-tight'}`}
            title={!isSupported ? (incompatibilityReason || reason || undefined) : undefined}
          >
            {!isSupported
              ? (incompatibilityReason || reason || 'Hardware requirements not met')
              : needsHfToken
              ? `Requires HF Token · ${m.sizeGb || '9.0'} GB`
              : `${friendlyLabel} · ${m.sizeGb || '9.0'} GB`}
          </div>
        </div>

        {/* Right: Consistent Status / Action */}
        <div className="flex items-center gap-2 shrink-0">
          {!isSupported ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200/80 dark:border-slate-700 whitespace-nowrap" title={reason}>
              <Lock size={10} />
              <span>Not compatible</span>
            </span>
          ) : isActive ? (
            <div className="flex items-center gap-1.5">
              {onDeleteLocalModel && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsOpen(false);
                    onDeleteLocalModel(m);
                  }}
                  className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer"
                  title={`Delete ${displayName} (${m.sizeGb || '9.0'} GB)`}
                  aria-label={`Delete ${displayName}`}
                >
                  <Trash2 size={12} />
                </button>
              )}
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>Active</span>
                <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
              </span>
            </div>
          ) : isInstalled ? (
            <div className="flex items-center gap-1.5">
              {onDeleteLocalModel && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsOpen(false);
                    onDeleteLocalModel(m);
                  }}
                  className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer"
                  title={`Delete ${displayName} (${m.sizeGb || '9.0'} GB)`}
                  aria-label={`Delete ${displayName}`}
                >
                  <Trash2 size={12} />
                </button>
              )}
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700/90 dark:text-emerald-400/90 bg-emerald-50/60 dark:bg-emerald-950/35 border border-emerald-200/60 dark:border-emerald-800/60 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                <span>Installed</span>
              </span>
            </div>
          ) : isDownloading ? (
            <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
              <div className="flex flex-col items-end gap-1 w-28">
                <div className="flex items-center justify-between w-full text-[10px] text-blue-600 dark:text-blue-400 font-semibold leading-none">
                  <span>Downloading · {dlState.percent || 0}%</span>
                </div>
                <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-blue-600 dark:bg-blue-500 h-full rounded-full transition-all duration-200"
                    style={{ width: `${dlState.percent || 0}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onCancelDownload) onCancelDownload(m.id);
                }}
                className="px-2 py-1 rounded-lg text-[10px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800/60 transition-colors cursor-pointer"
                title="Cancel download"
              >
                Cancel
              </button>
            </div>
          ) : isQueued ? (
            <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap">
                Queued (#{queuePos})
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onCancelDownload) onCancelDownload(m.id);
                }}
                className="px-2 py-1 rounded-lg text-[10px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800/60 transition-colors cursor-pointer"
                title="Remove from download queue"
              >
                Remove
              </button>
            </div>
          ) : isPausedPartial ? (
            <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onDownloadLocalModel) onDownloadLocalModel(m);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer whitespace-nowrap"
                title={`Resume partial download (${dlState.percent || 0}%)`}
              >
                <RotateCcw size={10} />
                <span>Resume{dlState.percent > 0 ? ` (${dlState.percent}%)` : ''}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onCancelDownload) onCancelDownload(m.id);
                }}
                className="p-1 rounded-md text-gray-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                title="Cancel and delete partial file"
              >
                <X size={11} />
              </button>
            </div>
          ) : isError ? (
            <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
              <span className="text-[10px] text-rose-600 dark:text-rose-400 font-medium truncate max-w-[60px]" title={dlState?.error || 'Download failed'}>
                Failed
              </span>
              {hfAuthError ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingHfModelId(m.id);
                    setHfTokenInput('');
                    setShowHfToken(false);
                    setHfTokenError(null);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 transition-colors cursor-pointer whitespace-nowrap"
                  title={dlState?.error || 'Hugging Face token required'}
                >
                  <Key size={10} />
                  <span>Connect Hugging Face</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onRetryDownload) onRetryDownload(m.id);
                    else if (onDownloadLocalModel) onDownloadLocalModel(m);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer"
                  title={dlState?.error || 'Download failed. Click to retry.'}
                >
                  <RotateCcw size={10} />
                  <span>Retry</span>
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onCancelDownload) onCancelDownload(m.id);
                }}
                className="p-1 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors cursor-pointer"
                title="Dismiss error"
              >
                <X size={11} />
              </button>
            </div>
          ) : needsHfToken ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setEditingHfModelId(prev => prev === m.id ? null : m.id);
                setHfTokenInput('');
                setShowHfToken(false);
                setHfTokenError(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800 transition-colors cursor-pointer whitespace-nowrap"
              title="Gated model — connect your Hugging Face account"
            >
              <Key size={11} />
              <span>Connect Hugging Face</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (onDownloadLocalModel) onDownloadLocalModel(m);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-blue-50 hover:bg-blue-600 dark:bg-blue-950/50 dark:hover:bg-blue-600 text-blue-700 hover:text-white dark:text-blue-300 dark:hover:text-white border border-blue-200/80 dark:border-blue-800 hover:border-blue-600 transition-colors cursor-pointer whitespace-nowrap"
              title={`Download ${displayName} (${m.sizeGb || '9.0'} GB)`}
            >
              <Download size={11} className="shrink-0" />
              <span>Download</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline HF Token Entry Drawer */}
      {isEditingHf && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mx-1 p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/70 space-y-1.5"
        >
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <input
                type={showHfToken ? 'text' : 'password'}
                value={hfTokenInput}
                onChange={(e) => setHfTokenInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setEditingHfModelId(null);
                    setHfTokenInput('');
                    setShowHfToken(false);
                    setHfTokenError(null);
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveInlineHfToken(m);
                  }
                }}
                autoFocus
                placeholder="Paste your Hugging Face access token"
                autoComplete="new-password"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                className="w-full pl-2.5 pr-8 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#0d121b] border border-amber-300/80 dark:border-amber-700/80 text-gray-900 dark:text-white placeholder:text-gray-400 outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => setShowHfToken(prev => !prev)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                title={showHfToken ? 'Hide token' : 'Show token'}
              >
                {showHfToken ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>
            <button
              type="button"
              disabled={isSavingHfToken || !hfTokenInput.trim()}
              onClick={() => handleSaveInlineHfToken(m)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer shrink-0"
            >
              {isSavingHfToken ? 'Saving...' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingHfModelId(null);
                setHfTokenInput('');
                setShowHfToken(false);
                setHfTokenError(null);
              }}
              className="px-2 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer shrink-0"
            >
              Cancel
            </button>
          </div>
          {hfTokenError && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">{hfTokenError}</p>
          )}
        </div>
      )}
    </div>
  );
}

export function IncompatibleModelsFooter({
  incompatibleCount,
  showIncompatible,
  setShowIncompatible,
  canUseSideFlyout
}) {
  return (
    <div className="shrink-0 p-1.5 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
      <button
        type="button"
        onClick={() => setShowIncompatible(prev => !prev)}
        aria-expanded={showIncompatible}
        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[11px] font-medium transition-colors cursor-pointer select-none border ${
          showIncompatible
            ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-white border-slate-200/80 dark:border-slate-700/80'
            : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <Lock size={11} className={showIncompatible ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'} />
          <span>Incompatible for this PC ({incompatibleCount})</span>
        </span>
        <ChevronRight
          size={13}
          className={`transition-transform duration-150 ${
            showIncompatible && !canUseSideFlyout
              ? 'rotate-90 text-emerald-600 dark:text-emerald-400'
              : showIncompatible && canUseSideFlyout
              ? 'rotate-180 text-emerald-600 dark:text-emerald-400'
              : 'text-slate-400'
          }`}
        />
      </button>
    </div>
  );
}

export function IncompatibleSideFlyout({
  isSideFlyoutOpen,
  hasWallpaper,
  incompatibleLocalModels,
  setShowIncompatible,
  getLocalModelReason,
  onSelectModel,
  setIsOpen
}) {
  return (
    <AnimatePresence>
      {isSideFlyoutOpen && (
        <motion.div
          initial={{ opacity: 0, x: -6, scale: 0.98 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: -6, scale: 0.98 }}
          transition={{ duration: 0.14 }}
          className="flex flex-col absolute left-full ml-2 bottom-0 w-[340px] max-h-[min(460px,68vh)] overflow-hidden rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] text-gray-900 dark:text-[#e6edf3] z-[80]"
        >
          {/* Fixed Flyout Header */}
          <div className="px-3.5 py-2.5 border-b border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Lock size={12} className="text-rose-500 dark:text-rose-400 shrink-0" />
              <span className="text-xs font-semibold text-gray-900 dark:text-[#e6edf3] truncate">
                Incompatible for this PC
              </span>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 leading-none shrink-0">
                {incompatibleLocalModels.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowIncompatible(false)}
              aria-label="Close incompatible models flyout"
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              title="Close"
            >
              <X size={13} />
            </button>
          </div>

          {/* Scrollable Flyout List */}
          <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-300 dark:[&::-webkit-scrollbar-thumb]:bg-gray-700 [&::-webkit-scrollbar-track]:bg-transparent [scrollbar-width:thin]">
            {incompatibleLocalModels.map((m) => {
              const displayName = getDisplayModelName(m.name, m.parameters);
              const reason = getLocalModelReason(m) || 'Hardware requirements not met';

              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    if (onSelectModel) onSelectModel(m.id, m);
                    setShowIncompatible(false);
                    setIsOpen(false);
                  }}
                  className="w-full flex items-start justify-between gap-2.5 px-3 py-2.5 rounded-xl text-left hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-colors cursor-pointer group"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap leading-tight">
                      <span className="text-xs font-semibold text-gray-900 dark:text-[#e6edf3]">
                        {displayName}
                      </span>
                      {m.parameters && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 leading-none">
                          {m.parameters}
                        </span>
                      )}
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
                        · {m.sizeGb || '9.0'} GB
                      </span>
                    </div>
                    <p className="text-[11px] text-rose-600 dark:text-rose-400/90 mt-1 leading-snug">
                      {reason}
                    </p>
                  </div>
                  <span className="text-[10px] font-medium text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 shrink-0 mt-0.5">
                    Details →
                  </span>
                </button>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function LocalModelsTab({
  isSearching,
  filteredLocalModels,
  installedLocalModels,
  availableLocalModels,
  incompatibleLocalModels,
  showIncompatible,
  canUseSideFlyout,
  rowProps
}) {
  return (
    <div className="space-y-2">
      {isSearching && (
        <div className="px-2 pt-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 select-none">
          <span className="flex items-center gap-1.5">
            <Laptop size={11} />
            <span>Local (Offline)</span>
          </span>
          <span>{filteredLocalModels.length}</span>
        </div>
      )}

      {/* Tier 1: Installed / Active on this PC */}
      {installedLocalModels.length > 0 && (
        <div className="space-y-0.5">
          <div className="px-2 py-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 select-none">
            <span>Installed on This PC</span>
            <span>{installedLocalModels.length}</span>
          </div>
          {installedLocalModels.map(m => (
            <LocalModelRow key={m.id} model={m} {...rowProps} />
          ))}
        </div>
      )}

      {/* Tier 2: Available to Download (Compatible) */}
      {availableLocalModels.length > 0 && (
        <div className="space-y-0.5">
          <div className="px-2 py-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 select-none">
            <span>Available to Download</span>
            <span>{availableLocalModels.length}</span>
          </div>
          {availableLocalModels.map(m => (
            <LocalModelRow key={m.id} model={m} {...rowProps} />
          ))}
        </div>
      )}

      {/* Tier 3: Incompatible for this PC (inline when searching or expanded) */}
      {incompatibleLocalModels.length > 0 && (showIncompatible || isSearching) && (
        <div className="pt-1 border-t border-slate-100 dark:border-slate-800/80 space-y-0.5">
          <div className="px-2 py-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 select-none">
            <span className="inline-flex items-center gap-1.5">
              <Lock size={10} />
              <span>Incompatible for this PC</span>
            </span>
            <span>{incompatibleLocalModels.length}</span>
          </div>
          {incompatibleLocalModels.map(m => (
            <LocalModelRow key={m.id} model={m} {...rowProps} />
          ))}
        </div>
      )}
    </div>
  );
}
