import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  X,
  Lock,
  Check,
  RefreshCw,
  AlertTriangle,
  Key
} from 'lucide-react';
import { isModelHardwareLocked, isModelSupported } from '../utils/modelCapabilities';
import UniversalModelHub from './UniversalModelHub';

export default function LlmSelectorModal({
  isOpen,
  onClose,
  llmFilter = 'all',
  hardwareProfile,
  llmLockWarning,
  setLlmLockWarning,
  llmNotification,
  setLlmNotification,
  activeLlmId,
  llmDownloadStates = {},
  modelHubFamilies = [],
  customHubModels = [],
  hubHardware = null,
  refreshLlmModels,
  handlePauseLlmDownload,
  handleCancelLlmDownload,
  handleRetryLlmDownload,
  handleDeleteLlmModel,
  handleStartHfDownload,
  handleImportLocalModel,
  setDeleteTargetModel,
  handleSelectLlmModel,
  handleDownloadLlm,
  activeLlmModel,
  isModelLoading,
  loadedLlmId,
  hasHfToken = false,
  onAddHfToken
}) {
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
            className="bg-white dark:bg-[#11151f] w-[980px] max-w-[calc(100vw-32px)] h-[86vh] max-h-[86vh] rounded-[22px] border border-slate-200 dark:border-slate-800 flex flex-col relative overflow-hidden shadow-[0_28px_90px_-20px_rgba(15,23,42,0.45)] text-gray-900 dark:text-[#e6edf3]"
          >
            {/* Modal Header */}
            <div className="p-4 px-6 border-b border-gray-200 dark:border-[#2a3038] flex items-center justify-between bg-white dark:bg-[#1a1f27] sticky top-0 z-20 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 border border-emerald-200 dark:border-emerald-800">
                  <Sparkles size={20} />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-gray-900 dark:text-[#e6edf3] flex items-center gap-2">
                    <span>Universal Model Hub</span>
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-[#8b949e] mt-0.5">
                    Vision (`@desktop`), Voice STT, Reasoning, Hugging Face GGUF & local imports — with automatic Hardware Fit scoring.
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

            {/* Hardware Lock Warning Banner if triggered */}
            {llmLockWarning && (
              <div className="px-6 py-2.5 bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 text-xs font-medium text-amber-900 dark:text-amber-200 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <Lock size={14} className="text-amber-600 shrink-0" />
                  <span>{llmLockWarning}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setLlmLockWarning(null)}
                  className="text-amber-700 dark:text-amber-300 hover:text-amber-950 p-1 text-xs font-semibold cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Download / Deletion / Import Notification Banner */}
            {llmNotification && (
              <div
                className={`px-6 py-2.5 border-b text-xs font-medium flex items-center justify-between shrink-0 ${
                  llmNotification.type === 'error'
                    ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                    : llmNotification.type === 'info'
                    ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200'
                    : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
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
                    className="p-1 text-xs font-semibold cursor-pointer shrink-0 opacity-80 hover:opacity-100"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {/* Universal Model Hub Body */}
            <div className="flex-1 min-h-0 flex flex-col">
              <UniversalModelHub
                variant="modal"
                initialCategory={llmFilter === 'vision' ? 'vision' : 'all'}
                families={modelHubFamilies}
                customModels={customHubModels}
                hubHardware={hubHardware}
                hardwareProfile={hardwareProfile}
                llmDownloadStates={llmDownloadStates}
                activeLlmId={activeLlmId}
                loadedLlmId={loadedLlmId}
                hasHfToken={hasHfToken}
                onAddHfToken={onAddHfToken}
                onRefreshModels={refreshLlmModels}
                handleDownloadLlm={handleDownloadLlm}
                handlePauseLlmDownload={handlePauseLlmDownload}
                handleCancelLlmDownload={handleCancelLlmDownload}
                handleRetryLlmDownload={handleRetryLlmDownload}
                handleDeleteLlmModel={handleDeleteLlmModel}
                handleSelectLlmModel={handleSelectLlmModel}
                handleStartHfDownload={handleStartHfDownload}
                handleImportLocalModel={handleImportLocalModel}
                setDeleteTargetModel={setDeleteTargetModel}
              />
            </div>

            {/* Modal Footer */}
            <div className="p-3.5 px-6 border-t border-gray-200 dark:border-[#2a3038] bg-gray-50 dark:bg-[#14181f] flex items-center justify-between shrink-0">
              <div className="text-xs text-gray-600 dark:text-[#8b949e] flex items-center gap-2 min-w-0">
                <span className={`w-2 h-2 rounded-full shrink-0 ${activeLlmReady ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                {activeLlmReady ? (
                  <span className="truncate">
                    Active Model: <span className="font-medium text-gray-900 dark:text-[#e6edf3]">{activeLlmModel?.name || activeLlmId}</span>
                    {isModelLoading ? (
                      <span className="text-amber-700 dark:text-amber-400 font-medium ml-1.5 animate-pulse">· Loading into RAM...</span>
                    ) : loadedLlmId === activeLlmId ? (
                      <span className="text-gray-500 font-normal ml-1.5">· Ready in RAM</span>
                    ) : (
                      <span className="text-gray-500 font-normal ml-1.5">· Ready</span>
                    )}
                  </span>
                ) : (
                  <span className="truncate">
                    Selected: <span className="font-medium text-amber-700 dark:text-amber-300">{activeLlmModel?.name || activeLlmId || 'None'}</span>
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
