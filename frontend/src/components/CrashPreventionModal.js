import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Cpu, X, Sparkles, Key } from 'lucide-react';

export default function CrashPreventionModal({
  crashPreventionModal,
  onClose,
  recommendedModelObj,
  onConfigureCloudApi,
  handleSelectLlmModel
}) {
  return (
    <AnimatePresence>
      {crashPreventionModal && (
        <div 
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-[80] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && onClose) {
              onClose();
            }
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.15 }}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="hardware-limit-title"
            className="bg-white rounded-2xl border border-gray-200 shadow-xl max-w-md w-full p-6 text-left relative overflow-hidden select-none"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gray-100 text-gray-700 border border-gray-200/80 flex items-center justify-center shrink-0">
                  <Cpu size={20} className="text-gray-700" />
                </div>
                <div>
                  <h3 id="hardware-limit-title" className="text-base font-semibold text-gray-900 tracking-tight">
                    Hardware Limit Reached
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {crashPreventionModal.model?.name} ({crashPreventionModal.model?.parameters}) · RAM Allocation Guard
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={onClose}
                className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>

            {/* Primary Hardware Limit Explanation */}
            <div className="mt-4 p-4 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 text-xs text-gray-700 dark:text-gray-300 space-y-2.5 leading-relaxed">
              <div className="text-[13px] font-medium text-gray-900 dark:text-gray-100 leading-snug">
                {crashPreventionModal.reason || `Hardware Limit Reached: This model requires ~${crashPreventionModal.requiredRam}GB of RAM to run locally. Your system currently has ~${crashPreventionModal.userRam}GB available.`}
              </div>
              <div className="pt-2 border-t border-gray-200/80 dark:border-gray-700/80 flex items-center justify-between text-xs text-gray-600 dark:text-gray-400">
                <span>Safe Available RAM: <strong className="text-gray-900 dark:text-gray-100">{crashPreventionModal.safeRam ?? Math.max(0, crashPreventionModal.userRam - 6)} GB</strong> (6 GB OS Buffer)</span>
                <span>Required: <strong className="text-gray-900 dark:text-gray-100">{crashPreventionModal.requiredRam} GB</strong></span>
              </div>
            </div>

            {/* Recommendation Notice */}
            <div className="mt-3.5 space-y-2 text-xs text-gray-500 leading-relaxed">
              <p>
                Running local weights exceeding physical host memory causes severe operating system thrashing and out-of-memory termination.
              </p>
              {recommendedModelObj && (
                <div className="p-2.5 bg-emerald-50/70 border border-emerald-200/80 rounded-xl text-emerald-900 flex items-start gap-2">
                  <Sparkles size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-emerald-950">Recommended Alternative: </span>
                    <span>{recommendedModelObj.name} ({recommendedModelObj.parameters}) is fully optimized to run locally on your {crashPreventionModal.userRam}GB workstation.</span>
                  </div>
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="mt-6 flex flex-col sm:flex-row items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (onClose) onClose();
                  if (onConfigureCloudApi) onConfigureCloudApi();
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium text-gray-700 hover:text-gray-900 bg-white hover:bg-gray-50 border border-gray-300 transition-colors cursor-pointer shadow-2xs"
              >
                <Key size={13} className="text-gray-500" />
                <span>Configure Cloud API (BYOK)</span>
              </button>
              {recommendedModelObj && (
                <button
                  type="button"
                  onClick={() => {
                    if (onClose) onClose();
                    if (handleSelectLlmModel) {
                      handleSelectLlmModel(recommendedModelObj, { keepModalOpen: true });
                    }
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-xs cursor-pointer"
                >
                  <Sparkles size={13} />
                  <span>Use {recommendedModelObj.name}</span>
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
