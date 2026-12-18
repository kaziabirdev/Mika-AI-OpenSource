import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  X,
  Lock,
  Check,
  RefreshCw,
  AlertTriangle,
  RotateCcw,
  Trash2,
  Download,
  Key
} from 'lucide-react';
import { isModelHardwareLocked, isModelSupported, getModelUnsupportedReason } from '../utils/modelCapabilities';

export default function LlmSelectorModal({
  isOpen,
  onClose,
  llmFilter,
  setLlmFilter,
  hardwareProfile,
  llmLockWarning,
  setLlmLockWarning,
  llmNotification,
  setLlmNotification,
  llmModelsCatalog = [],
  recommendedModelId,
  activeLlmId,
  llmDownloadStates = {},
  handleCancelLlmDownload,
  handleRetryLlmDownload,
  setCrashPreventionModal,
  setDeleteTargetModel,
  handleSelectLlmModel,
  handleDownloadLlm,
  activeLlmModel,
  isModelLoading,
  loadedLlmId,
  hasHfToken = false,
  onAddHfToken
}) {
  const [gatedPromptId, setGatedPromptId] = React.useState(null);
  const activeLlmDownloadState = llmDownloadStates[activeLlmId];
  const activeLlmDownloaded = activeLlmDownloadState?.status === 'downloaded';
  const activeLlmIsCloud = Boolean(activeLlmModel?.isCloud || activeLlmModel?.is_cloud);
  const activeLlmSupported = activeLlmIsCloud
    ? true
    : typeof activeLlmDownloadState?.compatible === 'boolean'
    ? activeLlmDownloadState.compatible
    : typeof activeLlmDownloadState?.is_supported === 'boolean'
    ? activeLlmDownloadState.is_supported
    : isModelSupported(activeLlmModel, hardwareProfile);
  const activeLlmLocked = !activeLlmIsCloud && (!activeLlmSupported || isModelHardwareLocked(activeLlmModel, hardwareProfile));
  const activeLlmReady = activeLlmIsCloud || (activeLlmDownloaded && !activeLlmLocked);
  const notificationIsHfAuth = Boolean(
    llmNotification?.type === 'error' &&
    /401|403|token|gated|unauthorized|forbidden|auth|hugging face/i.test(llmNotification?.message || '')
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && onClose) {
              onClose();
            }
          }}
        >
          <motion.div 
            initial={{ opacity: 0, scale: 0.98 }} 
            animate={{ opacity: 1, scale: 1 }} 
            exit={{ opacity: 0, scale: 0.98 }} 
            transition={{ duration: 0.15 }}
            role="dialog"
            aria-modal="true"
            className="bg-white dark:bg-[#11151f] w-[920px] max-w-[calc(100vw-32px)] h-[82vh] max-h-[82vh] rounded-[22px] border border-slate-200/80 dark:border-slate-800 flex flex-col relative overflow-hidden shadow-[0_28px_90px_-20px_rgba(15,23,42,0.45)] text-gray-900 dark:text-[#e6edf3]"
          >
            {/* Modal Header */}
            <div className="p-4 px-6 border-b border-gray-200 dark:border-[#2a3038] flex items-center justify-between bg-white dark:bg-[#1a1f27] sticky top-0 z-20 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-100">
                  <Sparkles size={20} />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-gray-900 dark:text-[#e6edf3] flex items-center gap-2">
                    <span>Language Models</span>
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-[#8b949e] mt-0.5">
                    Models that run locally on your machine. Compatibility is checked automatically.
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={onClose}
                className="p-1.5 text-gray-400 dark:text-[#8b949e] hover:text-gray-700 dark:hover:text-[#e6edf3] hover:bg-gray-100 dark:hover:bg-[#232a33] rounded-lg transition-colors cursor-pointer"
                title="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Filter and Hardware Status Subheader */}
            <div className="px-6 py-2.5 bg-slate-50/90 dark:bg-[#0d121b] border-b border-gray-200 dark:border-[#2a3038] flex flex-col gap-2.5 shrink-0">
              <div className="flex flex-row items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'reasoning', label: 'Reasoning' },
                  { id: 'cpu', label: 'CPU Optimized' },
                  { id: 'local', label: 'Local Capable' },
                  { id: 'frontier', label: 'Frontier 70B+' }
                ].map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setLlmFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      llmFilter === f.id
                        ? 'bg-white dark:bg-[#232a33] text-gray-900 dark:text-[#e6edf3] shadow-xs border border-gray-200 dark:border-[#2e3640]'
                        : 'text-gray-600 dark:text-[#8b949e] hover:text-gray-900 dark:hover:text-[#e6edf3] hover:bg-gray-200/50 dark:hover:bg-[#1c2128]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-0">
                {hardwareProfile ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-white dark:bg-[#1a1f27] border border-gray-200 dark:border-[#2e3640] px-2 py-1 text-[11px] font-medium text-gray-700 dark:text-[#c9d1d9] whitespace-nowrap">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                      {hardwareProfile.has_gpu ? 'GPU Mode' : 'CPU Mode'} · {hardwareProfile.cpu_cores || 4} Cores
                    </span>
                    <span className="inline-flex items-center rounded-md bg-white dark:bg-[#1a1f27] border border-gray-200 dark:border-[#2e3640] px-2 py-1 text-[11px] font-medium text-gray-700 dark:text-[#c9d1d9] whitespace-nowrap">
                      {hardwareProfile.ram_gb} GB RAM
                    </span>
                    <span className="inline-flex items-center rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {hardwareProfile.tier_label || 'Optimal'}
                    </span>
                  </>
                ) : (
                  <span className="text-[11px] text-gray-500 dark:text-[#8b949e]">Scanning hardware profile...</span>
                )}
              </div>
              </div>
            </div>

            {/* Hardware Lock Warning Banner if triggered */}
            {llmLockWarning && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="px-6 py-2.5 bg-amber-50 border-b border-amber-200 text-xs font-medium text-amber-900 flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <Lock size={14} className="text-amber-600 shrink-0" />
                  <span>{llmLockWarning}</span>
                </div>
                <button 
                  type="button"
                  onClick={() => setLlmLockWarning(null)}
                  className="text-amber-700 hover:text-amber-950 p-1 text-xs font-semibold cursor-pointer"
                >
                  Dismiss
                </button>
              </motion.div>
            )}

            {/* Storage / Deletion / Download Notification Banner */}
            {llmNotification && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className={`px-6 py-2.5 border-b text-xs font-medium flex items-center justify-between ${
                  llmNotification.type === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : llmNotification.type === 'info'
                    ? 'bg-blue-50 border-blue-200 text-blue-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 pr-2">
                  {llmNotification.type === 'error' ? (
                    <AlertTriangle size={14} className="text-rose-600 shrink-0" />
                  ) : llmNotification.type === 'info' ? (
                    <RefreshCw size={13} className="text-blue-600 shrink-0" />
                  ) : (
                    <Check size={14} className="text-emerald-600 shrink-0" />
                  )}
                  <span className="truncate">{llmNotification.message}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {notificationIsHfAuth && onAddHfToken && (
                    <button
                      type="button"
                      onClick={onAddHfToken}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold transition-colors cursor-pointer"
                    >
                      <Key size={11} />
                      <span>Add HF Token</span>
                    </button>
                  )}
                  <button 
                    type="button"
                    onClick={() => setLlmNotification(null)}
                    className={`p-1 text-xs font-semibold cursor-pointer shrink-0 ${
                      llmNotification.type === 'error'
                        ? 'text-rose-700 hover:text-rose-950'
                        : llmNotification.type === 'info'
                        ? 'text-blue-700 hover:text-blue-950'
                        : 'text-emerald-700 hover:text-emerald-950'
                    }`}
                  >
                    Dismiss
                  </button>
                </div>
              </motion.div>
            )}

            {/* Model Cards Grid */}
            <div className="p-6 overflow-y-auto flex-1 grid grid-cols-1 md:grid-cols-2 gap-3.5 content-start">
              {llmModelsCatalog
                .filter(m => {
                  if (llmFilter === 'reasoning') {
                    return Boolean(m.isReasoning);
                  }
                  if (llmFilter === 'cpu') {
                    return (m.minRam || 0) <= 16 && !m.isCloud;
                  }
                  if (llmFilter === 'local') {
                    const userRam = Math.round(hardwareProfile?.ram_gb || 16);
                    return (m.minRam || 0) <= userRam + 2 && !m.isCloud;
                  }
                  if (llmFilter === 'frontier') {
                    const p = (m.parameters || '').toUpperCase();
                    return p.includes('70B') || p.includes('72B') || p.includes('100B') || p.includes('671B') || (m.minRam || 0) >= 40;
                  }
                  return true;
                })
                .map(model => {
                  const dl = llmDownloadStates[model.id] || { status: 'not_downloaded', percent: 0 };
                  const isSupported = typeof dl.compatible === 'boolean'
                    ? dl.compatible
                    : (dl.is_supported !== undefined)
                    ? dl.is_supported
                    : isModelSupported(model, hardwareProfile);
                  const isLocked = !isSupported || isModelHardwareLocked(model, hardwareProfile);
                  const reasonLabel = dl.lock_reason || dl.unsupported_reason || getModelUnsupportedReason(model, hardwareProfile);
                  const isRecommended = model.id === recommendedModelId;
                  const isSelected = activeLlmId === model.id;
                  const isDownloading = dl.status === 'downloading';
                  const isDownloaded = dl.status === 'downloaded';
                  const isError = dl.status === 'error';
                  const isActive = isSelected && isDownloaded && !isLocked;
                  const isGpuLocked = Boolean(model.requires_gpu || model.requiresGpu || (model.min_vram_gb || 0) > 0);
                  const lockLabel = isGpuLocked ? 'Requires GPU' : /ram|memory/i.test(reasonLabel || '') ? 'Needs More RAM' : 'Incompatible';
                  const needsHfToken = Boolean(model.requires_hf_token && !hasHfToken);
                  const hfAuthError = /401|403|token|gated|unauthorized|forbidden|auth/i.test(dl.error || '');

                  return (
                    <div
                      key={model.id}
                      onClick={() => {
                        if (isLocked) {
                          setCrashPreventionModal({
                            model,
                            userRam: Math.round(hardwareProfile?.total_ram_gb || hardwareProfile?.ram_gb || 16),
                            safeRam: Math.round(hardwareProfile?.safe_ram_gb ?? hardwareProfile?.safe_available_ram_gb ?? Math.max(0, (hardwareProfile?.total_ram_gb || hardwareProfile?.ram_gb || 16) - 6)),
                            requiredRam: model.min_ram_gb || model.minRam || 64,
                            reason: reasonLabel
                          });
                        }
                      }}
                      className={`flex flex-col justify-between h-full min-h-[220px] p-5 bg-white dark:bg-[#232a33] rounded-2xl border shadow-sm transition-all relative overflow-hidden select-none group text-left ${
                        isActive
                          ? 'border-emerald-600 bg-emerald-50/20 ring-1 ring-emerald-600'
                          : isSelected
                          ? 'border-amber-300 dark:border-amber-700 bg-amber-50/10'
                          : isRecommended
                          ? 'border-[1.5px] border-emerald-500 hover:border-emerald-600'
                          : isLocked
                          ? 'border-slate-200 dark:border-[#2e3640] opacity-40'
                          : isDownloading
                          ? 'border-blue-300 bg-blue-50/20'
                          : 'border-slate-200 dark:border-[#2e3640] hover:border-slate-300 dark:hover:border-[#3a4452] hover:shadow'
                      }`}
                    >
                      {/* Top Content Wrapper */}
                      <div className="flex-1 flex flex-col gap-2.5 mb-3">
                        {/* Card Top Row: Single-line Header with Name, Parameters, and Status */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-sm text-gray-900 dark:text-[#e6edf3] truncate">{model.name}</span>
                            <span className="text-[11px] font-medium text-gray-500 dark:text-[#8b949e] bg-gray-100 dark:bg-[#1a1f27] px-1.5 py-0.5 rounded shrink-0">
                              {model.parameters}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isRecommended && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 rounded-full">
                                Recommended
                              </span>
                            )}

                            {/* Single, clean status badge per card */}
                            {isActive ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Active
                              </span>
                            ) : isLocked ? (
                              <span
                                className="inline-flex items-center gap-1 text-[10px] font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200/80 dark:border-rose-800 px-1.5 py-0.5 rounded-full whitespace-nowrap"
                                title={reasonLabel || lockLabel}
                              >
                                <Lock size={10} className="text-rose-600 dark:text-rose-400 shrink-0" /> {lockLabel}
                              </span>
                            ) : isDownloading ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full animate-pulse">
                                <RefreshCw size={10} className="animate-spin text-blue-600" /> Downloading
                              </span>
                            ) : isDownloaded ? (
                              <span className="text-[11px] font-medium text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-[#1a1f27] px-2 py-0.5 rounded-full">
                                Downloaded
                              </span>
                            ) : isError ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                                <AlertTriangle size={10} className="text-amber-600" /> Failed
                              </span>
                            ) : isSelected ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800 px-2 py-0.5 rounded-full whitespace-nowrap">
                                <Download size={10} /> Download Required
                              </span>
                            ) : (
                              <span className="text-[11px] text-gray-400 font-medium whitespace-nowrap">
                                Not downloaded
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Description - Clean 2-line clamp */}
                        <p className="text-xs text-gray-600 dark:text-[#8b949e] font-normal leading-relaxed line-clamp-2">
                          {model.description}
                        </p>

                        {/* Single Metadata Row: at most ONE capability tag + quiet muted gray specs */}
                        <div className="flex items-center gap-2 text-[11px] text-gray-500 dark:text-[#8b949e] mt-auto">
                          {model.isReasoning ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200/60 shrink-0">
                              Reasoning
                            </span>
                          ) : model.id === 'deepseek-coder-v2' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200/60 shrink-0">
                              Coding
                            </span>
                          ) : null}
                          <span className="truncate">
                            {model.parameters} · Q4_K_M · {model.context} ctx · {model.sizeGb} GB · GGUF
                          </span>
                        </div>

                        {/* REAL-TIME DOWNLOADING STATE WITH PROGRESS BAR & CANCEL (AbortController) */}
                        {isDownloading && (
                          <div className="mt-2 p-2.5 bg-blue-50/80 border border-blue-200/80 rounded-xl space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-blue-900 font-medium">
                              <span className="flex items-center gap-1.5">
                                <RefreshCw size={11} className="animate-spin text-blue-600" />
                                <span>Downloading GGUF weights...</span>
                              </span>
                              <span>{dl.percent}%</span>
                            </div>
                            <div className="w-full bg-blue-100/90 h-1.5 rounded-full overflow-hidden">
                              <div 
                                className="bg-blue-600 h-full transition-all duration-200 rounded-full" 
                                style={{ width: `${dl.percent}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-blue-700 pt-0.5">
                              <span>{dl.downloaded || '0 MB'} / {dl.total || `${model.sizeGb || 9.0} GB`} · {dl.speed || 'Downloading...'}</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCancelLlmDownload(model.id);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white hover:bg-red-50 text-red-600 border border-red-200 hover:border-red-300 font-medium transition-colors cursor-pointer"
                                title="Cancel download and clear partial files"
                              >
                                <X size={10} /> Cancel
                              </button>
                            </div>
                          </div>
                        )}

                        {/* ERROR STATE WITH RETRY BUTTON */}
                        {isError && (
                          <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-[11px] text-amber-900">
                            <div className="flex items-center gap-1.5 overflow-hidden mr-2">
                              <AlertTriangle size={12} className="text-amber-600 shrink-0" />
                              <span className="truncate">{dl.error || 'Download failed.'}</span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {hfAuthError && onAddHfToken ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onAddHfToken();
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-medium transition-colors shrink-0 cursor-pointer shadow-2xs"
                                >
                                  <Key size={11} /> Add HF Token
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRetryLlmDownload(model.id);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-medium transition-colors shrink-0 cursor-pointer shadow-2xs"
                                >
                                  <RotateCcw size={11} /> Retry
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCancelLlmDownload(model.id);
                                }}
                                className="p-1 rounded text-amber-700 hover:text-amber-900 hover:bg-amber-100 transition-colors cursor-pointer"
                                title="Dismiss error"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Card Bottom: Anchored Bottom Footer Container */}
                      <div className="mt-auto pt-3 border-t border-slate-100/80 flex items-center justify-between gap-2 text-xs shrink-0">
                        {isLocked ? (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between w-full gap-2 text-xs">
                            <span className="flex items-center gap-1.5 text-[11px] text-rose-600 dark:text-rose-400 font-medium min-w-0">
                              <Lock size={12} className="shrink-0" />
                              <span className="truncate">{reasonLabel}</span>
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCrashPreventionModal({
                                    model,
                                    userRam: Math.round(hardwareProfile?.total_ram_gb || hardwareProfile?.ram_gb || 16),
                                    safeRam: Math.round(hardwareProfile?.safe_ram_gb ?? hardwareProfile?.safe_available_ram_gb ?? Math.max(0, (hardwareProfile?.total_ram_gb || hardwareProfile?.ram_gb || 16) - 6)),
                                    requiredRam: model.min_ram_gb || model.minRam || 64,
                                    reason: reasonLabel
                                  });
                                }}
                                className="px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white bg-white dark:bg-[#1c2128] hover:bg-gray-50 dark:hover:bg-[#2e3640] border border-gray-200 dark:border-[#2e3640] rounded-xl transition-colors cursor-pointer shadow-2xs"
                              >
                                Details
                              </button>
                            </div>
                          </div>
                        ) : isDownloading ? (
                          <div className="flex items-center justify-between w-full">
                            <span className="text-[11px] text-blue-700 font-medium animate-pulse">
                              Streaming GGUF weights to disk...
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCancelLlmDownload(model.id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer"
                              title="Cancel download"
                            >
                              <X size={11} /> Cancel
                            </button>
                          </div>
                        ) : isDownloaded ? (
                          <div className="flex items-center justify-between w-full">
                            <span className="text-[11px] text-gray-500 font-normal">
                              {model.sizeGb || 9.0} GB on disk
                            </span>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteTargetModel(model);
                                }}
                                className="p-1.5 text-gray-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-all cursor-pointer opacity-0 group-hover:opacity-100"
                                title={`Delete ${model.name} to free up ${model.sizeGb || 9.0} GB`}
                              >
                                <Trash2 size={13} />
                              </button>

                              {isActive ? (
                                <span className="text-xs font-semibold text-emerald-700 py-1.5 px-2 select-none">
                                  Active
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSelectLlmModel(model, { keepModalOpen: true });
                                  }}
                                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-700 dark:text-[#e6edf3] hover:text-gray-900 dark:hover:text-white bg-white dark:bg-[#1c2128] hover:bg-gray-50 dark:hover:bg-[#2e3640] border border-gray-300 dark:border-[#2e3640] transition-colors cursor-pointer shadow-2xs"
                                >
                                  Use Model
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          // Initial state: not downloaded yet (100% Local First - Download to run offline)
                          <div className="flex items-center justify-between w-full gap-2">
                            {needsHfToken && gatedPromptId === model.id ? (
                              <>
                                <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium leading-tight">
                                  Gated model · Hugging Face token required
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (onAddHfToken) onAddHfToken();
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 shadow-xs transition-colors cursor-pointer shrink-0"
                                  title="Open the Hugging Face token settings"
                                >
                                  <Key size={13} />
                                  <span>Add HF Token</span>
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (needsHfToken) {
                                    setGatedPromptId(model.id);
                                  } else {
                                    handleDownloadLlm(model.id);
                                  }
                                }}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs transition-colors cursor-pointer"
                                title={needsHfToken ? 'This gated repository requires a Hugging Face access token' : `Download ${model.name} GGUF weights for offline inference`}
                              >
                                <Download size={13} />
                                <span>Download ({model.sizeGb || 9.0} GB)</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>

            {/* Modal Footer */}
            <div className="p-3.5 px-6 border-t border-gray-200 dark:border-[#2a3038] bg-gray-50/80 dark:bg-[#14181f] flex items-center justify-between shrink-0">
              <div className="text-xs text-gray-600 dark:text-[#8b949e] flex items-center gap-2 min-w-0">
                <span className={`w-2 h-2 rounded-full shrink-0 ${activeLlmReady ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
                {activeLlmReady ? (
                  <span className="truncate">
                    Active Model: <span className="font-medium text-gray-900 dark:text-[#e6edf3]">{activeLlmModel?.name} ({activeLlmModel?.parameters})</span>
                    {isModelLoading ? (
                      <span className="text-amber-700 font-medium ml-1.5 animate-pulse">· Loading into RAM...</span>
                    ) : loadedLlmId === activeLlmId ? (
                      <span className="text-gray-500 font-normal ml-1.5">· Ready in RAM</span>
                    ) : (
                      <span className="text-gray-500 font-normal ml-1.5">· Ready</span>
                    )}
                  </span>
                ) : activeLlmLocked ? (
                  <span className="truncate">
                    No active model · <span className="font-medium text-rose-600 dark:text-rose-400">{activeLlmModel?.name}</span> is incompatible with this hardware
                  </span>
                ) : (
                  <span className="truncate">
                    No active model · <span className="font-medium text-amber-700 dark:text-amber-300">{activeLlmModel?.name}</span> requires download
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-gray-900 dark:bg-[#1c2128] hover:bg-black dark:hover:bg-[#232a33] text-white dark:text-[#e6edf3] border border-transparent dark:border-[#30363d] text-xs font-medium rounded-xl transition-colors cursor-pointer shadow-xs"
              >
                Done
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
