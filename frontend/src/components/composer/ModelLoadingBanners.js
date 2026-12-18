import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2, CheckCircle2, AlertTriangle, X } from 'lucide-react';

export default function ModelLoadingBanners({
  isModelLoading = false,
  modelLoadingTarget = null,
  activeLlmModel = null,
  modelLoadSuccess = false,
  setModelLoadSuccess,
  modelLoadingError = null,
  setModelLoadingError
}) {
  const targetName = modelLoadingTarget?.name || activeLlmModel?.name || 'Local LLM';

  return (
    <AnimatePresence>
      {isModelLoading && (
        <motion.div
          key="banner-loading"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.15 }}
          className="mb-2 px-3.5 py-2 rounded-xl bg-amber-50/95 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-700/60 text-amber-800 dark:text-amber-200 text-xs font-medium flex items-center gap-2 shadow-xs backdrop-blur-md"
        >
          <Loader2 size={14} className="animate-spin text-amber-600 dark:text-amber-400 shrink-0" />
          <span className="truncate">
            Loading <strong>{targetName}</strong> weights into memory... please wait
          </span>
        </motion.div>
      )}

      {!isModelLoading && modelLoadSuccess && (
        <motion.div
          key="banner-success"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.15 }}
          className="mb-2 px-3.5 py-2 rounded-xl bg-emerald-50/95 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-700/60 text-emerald-800 dark:text-emerald-200 text-xs font-medium flex items-center justify-between gap-2 shadow-xs backdrop-blur-md"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">
              <strong>{targetName}</strong> is loaded and ready.
            </span>
          </div>
          {setModelLoadSuccess && (
            <button
              type="button"
              onClick={() => setModelLoadSuccess(false)}
              className="p-0.5 rounded hover:bg-emerald-200/60 dark:hover:bg-emerald-800/40 cursor-pointer shrink-0"
              aria-label="Dismiss"
            >
              <X size={13} />
            </button>
          )}
        </motion.div>
      )}

      {!isModelLoading && modelLoadingError && (
        <motion.div
          key="banner-error"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.15 }}
          className="mb-2 px-3.5 py-2 rounded-xl bg-rose-50/95 dark:bg-rose-950/60 border border-rose-200/80 dark:border-rose-700/60 text-rose-800 dark:text-rose-200 text-xs font-medium flex items-center justify-between gap-2 shadow-xs backdrop-blur-md"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={14} className="text-rose-600 dark:text-rose-400 shrink-0" />
            <span className="truncate">{modelLoadingError}</span>
          </div>
          {setModelLoadingError && (
            <button
              type="button"
              onClick={() => setModelLoadingError(null)}
              className="p-0.5 rounded hover:bg-rose-200/60 dark:hover:bg-rose-800/40 cursor-pointer shrink-0"
              aria-label="Dismiss"
            >
              <X size={13} />
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
