import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const DeleteImageModelModal = ({
  modelToDelete,
  setModelToDelete,
  isDeletingModel,
  handleDeleteModel
}) => {
  return (
    <AnimatePresence>
      {modelToDelete && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[60] flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 10 }}
            className="bg-white rounded-3xl p-6 shadow-2xl max-w-sm w-full border border-gray-100 text-center relative overflow-hidden"
          >
            <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-3.5 shadow-inner">
              <span className="material-symbols-rounded text-3xl text-red-500">delete</span>
            </div>
            
            <h4 className="text-base font-bold text-gray-900 mb-1">Delete Model?</h4>
            <p className="text-xs text-gray-500 mb-4 leading-relaxed">
              Are you sure you want to delete <strong className="text-gray-800 font-semibold">{modelToDelete.name}</strong> from your local storage ({modelToDelete.size})? You will have to download it again to use it.
            </p>

            {modelToDelete.is_active && (
              <div className="mb-4 p-2.5 bg-amber-50 border border-amber-200/80 rounded-xl text-[11px] text-amber-800 font-medium text-left flex items-start gap-2">
                <span className="material-symbols-rounded text-base text-amber-600 shrink-0">warning</span>
                <span>This model is currently loaded in memory. Deleting it will release system RAM.</span>
              </div>
            )}

            <div className="flex items-center gap-2.5">
              <button 
                onClick={() => setModelToDelete(null)}
                disabled={isDeletingModel}
                className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button 
                onClick={() => handleDeleteModel(modelToDelete.id)}
                disabled={isDeletingModel}
                className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-red-600 hover:bg-red-700 transition-colors shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isDeletingModel ? <span className="material-symbols-rounded text-[14px] animate-spin">refresh</span> : <span className="material-symbols-rounded text-[14px]">delete</span>}
                <span>{isDeletingModel ? "Deleting..." : "Yes, Delete"}</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default DeleteImageModelModal;
