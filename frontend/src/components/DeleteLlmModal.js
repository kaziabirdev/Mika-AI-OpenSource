import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Trash2, X } from 'lucide-react';

export default function DeleteLlmModal({
  deleteTargetModel,
  onClose,
  handleDeleteLlmModel
}) {
  return (
    <AnimatePresence>
      {deleteTargetModel && (
        <div 
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-[70] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && onClose) {
              onClose();
            }
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.15 }}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-dialog-title"
            aria-describedby="delete-dialog-description"
            className="bg-white rounded-2xl border border-gray-200 shadow-2xl max-w-md w-full p-6 text-left relative overflow-hidden select-none"
          >
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 border border-red-100 flex items-center justify-center shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="flex-1">
                <h3 id="delete-dialog-title" className="text-base font-semibold text-gray-900 tracking-tight">
                  Delete {deleteTargetModel.name}?
                </h3>
                <p id="delete-dialog-description" className="text-xs text-gray-500 mt-0.5">
                  {deleteTargetModel.provider} · {deleteTargetModel.parameters}
                </p>
              </div>
              <button 
                type="button"
                onClick={onClose}
                className="p-1 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                title="Cancel"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mt-4 p-3.5 bg-gray-50 rounded-xl border border-gray-100 text-xs text-gray-600 leading-relaxed">
              Are you sure you want to delete <span className="font-semibold text-gray-900">{deleteTargetModel.name}</span>? This will free up <span className="font-semibold text-emerald-700 font-mono">~{deleteTargetModel.sizeGb || 9.0} GB</span> of disk space. You will need to re-download it to use it locally again.
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-medium text-gray-700 hover:text-gray-900 bg-gray-100 hover:bg-gray-200/70 border border-gray-200 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const m = deleteTargetModel;
                  if (onClose) onClose();
                  if (handleDeleteLlmModel) {
                    await handleDeleteLlmModel(m.id);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium text-white bg-red-600 hover:bg-red-700 transition-colors shadow-xs cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Delete Model</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
