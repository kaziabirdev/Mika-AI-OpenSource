import React, { useState } from 'react';
import {
  AlertTriangle,
  RotateCcw,
  Settings,
  ChevronRight,
  ArrowRightLeft
} from 'lucide-react';

export default function MessageErrorCard({
  msg,
  index,
  messageText,
  cleanError,
  activeLlmModel,
  isLoading = false,
  regenerateResponse,
  setSettingsTab,
  setIsSettingsOpen,
  onSwitchModelAndRetry = null
}) {
  const [isErrorDetailsOpen, setIsErrorDetailsOpen] = useState(false);
  const [isSwitchingModel, setIsSwitchingModel] = useState(false);

  return (
    <div className="w-full min-w-[280px] sm:min-w-[420px] max-w-full bg-red-50/90 dark:bg-red-950/35 border border-red-200/90 dark:border-red-900/60 rounded-2xl p-3.5 shadow-xs">
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-xl bg-red-100 dark:bg-red-900/50 border border-red-200 dark:border-red-800 flex items-center justify-center flex-shrink-0 text-red-600 dark:text-red-400 mt-0.5">
          <AlertTriangle size={17} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[13px] font-semibold text-red-900 dark:text-red-200 tracking-tight">API Request Failed</span>
            {(msg.modelUsed || msg.model || activeLlmModel?.name) && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-900/60 text-red-700 dark:text-red-200 border border-red-200/80 dark:border-red-800/70 select-none">
                {msg.modelUsed || msg.model || activeLlmModel?.name}
              </span>
            )}
          </div>

          {/* Clean 1-line summary (raw multi-line dumps hidden inside Details) */}
          <p className="text-[13px] text-red-800 dark:text-red-200 mt-1.5 leading-relaxed font-normal select-text break-words">
            {cleanError?.summary || messageText}
          </p>

          <div className="mt-3.5 pt-3 border-t border-red-200/70 dark:border-red-800/70 flex flex-wrap items-center gap-2">
            {onSwitchModelAndRetry && (
              <button
                type="button"
                disabled={isLoading || isSwitchingModel}
                onClick={async () => {
                  setIsSwitchingModel(true);
                  try {
                    await onSwitchModelAndRetry(index, msg.modelId || msg.modelUsed, msg.mode === 'browser_agent');
                  } finally {
                    setIsSwitchingModel(false);
                  }
                }}
                className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 transition-all shadow-xs hover:shadow cursor-pointer select-none disabled:opacity-50"
              >
                <ArrowRightLeft size={13} />
                <span>{isSwitchingModel ? 'Switching...' : 'Switch to Working Model'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={isLoading}
              onClick={() => regenerateResponse && regenerateResponse(index)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white bg-red-600 hover:bg-red-700 active:bg-red-800 transition-all shadow-xs hover:shadow cursor-pointer select-none disabled:opacity-50"
            >
              <RotateCcw size={13} />
              <span>Retry</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (setSettingsTab && setIsSettingsOpen) {
                  setSettingsTab('API keys');
                  setIsSettingsOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-red-800 dark:text-red-200 bg-white dark:bg-gray-900 border border-red-200 dark:border-red-800 hover:bg-red-50 dark:hover:bg-red-950/40 transition-all shadow-2xs hover:shadow-xs cursor-pointer select-none"
            >
              <Settings size={13} className="text-red-700 dark:text-red-300" />
              <span>Open Settings</span>
            </button>
          </div>

          {cleanError?.hasDetails && (
            <div className="mt-2.5">
              <button
                type="button"
                onClick={() => setIsErrorDetailsOpen(prev => !prev)}
                aria-expanded={isErrorDetailsOpen}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700/80 dark:text-red-300/80 hover:text-red-900 dark:hover:text-red-200 transition-colors cursor-pointer select-none"
              >
                <ChevronRight
                  size={12}
                  className={`transition-transform duration-150 ${isErrorDetailsOpen ? 'rotate-90' : ''}`}
                />
                <span>Details</span>
              </button>
              {isErrorDetailsOpen && (
                <pre className="mt-1.5 p-2.5 rounded-xl bg-white/80 dark:bg-black/30 border border-red-200/70 dark:border-red-900/60 text-[11px] font-mono text-red-900/90 dark:text-red-200/85 whitespace-pre-wrap break-words max-h-36 overflow-y-auto select-text">
                  {cleanError.raw}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
