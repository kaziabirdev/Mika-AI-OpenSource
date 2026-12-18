import React, { useMemo, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Images, X, Loader2 } from 'lucide-react';
import { extractMediaAssets } from './MediaLibrary';

export default function LibraryPickerModal({ isOpen, onClose, chats = [], onSelectImage }) {
  const [loadingId, setLoadingId] = useState(null);

  const imageAssets = useMemo(() => {
    return extractMediaAssets(chats).filter(item => item.type === 'image');
  }, [chats]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  const handlePick = async (item) => {
    if (loadingId) return;
    setLoadingId(item.id);
    try {
      const res = await fetch(item.url);
      const blob = await res.blob();
      const ext = (blob.type && blob.type.split('/')[1]) || 'png';
      const file = new File([blob], `library-${Date.now()}.${ext}`, { type: blob.type || 'image/png' });
      onSelectImage?.(file, item.url);
      onClose();
    } catch {
      onClose();
    } finally {
      setLoadingId(null);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="library-picker-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[130] bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.15 }}
            role="dialog"
            aria-modal="true"
            aria-label="Attach from Library"
            className="w-full max-w-xl rounded-2xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Images size={15} />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Attach from Library</h3>
                  <p className="text-[11px] text-slate-400">Select a generated image to attach</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-4 max-h-[380px] overflow-y-auto">
              {imageAssets.length === 0 ? (
                <div className="py-10 text-center">
                  <Images size={24} className="mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    No generated images in your library yet
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {imageAssets.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handlePick(item)}
                      className="group relative aspect-square rounded-xl overflow-hidden border border-slate-200/80 dark:border-slate-800 hover:border-emerald-500 transition-all cursor-pointer bg-slate-100 dark:bg-slate-900"
                      title={item.prompt || 'Attach image'}
                    >
                      <img
                        src={item.url}
                        alt={item.prompt || 'Library image'}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                      {loadingId === item.id && (
                        <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                          <Loader2 size={18} className="animate-spin text-white" />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
