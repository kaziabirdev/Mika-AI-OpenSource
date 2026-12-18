import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { SlidersHorizontal, X, Check } from 'lucide-react';

const TONE_CHIPS = [
  { label: 'Concise', hint: 'Keep responses concise and to the point.' },
  { label: 'Detailed', hint: 'Provide thorough, step-by-step explanations.' },
  { label: 'Friendly', hint: 'Use a warm, friendly, conversational tone.' },
  { label: 'Technical', hint: 'Prioritize technical precision and code examples.' },
  { label: 'Bengali + English', hint: 'Feel free to mix Bengali and English naturally when helpful.' }
];

export function loadPersonalizationSettings() {
  try {
    const raw = localStorage.getItem('mika_personalization');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        enabled: parsed.enabled !== false,
        aboutYou: String(parsed.aboutYou || ''),
        responseStyle: String(parsed.responseStyle || '')
      };
    }
  } catch {}
  return { enabled: true, aboutYou: '', responseStyle: '' };
}

export default function PersonalizationModal({ isOpen, onClose, triggerToast }) {
  const [enabled, setEnabled] = useState(true);
  const [aboutYou, setAboutYou] = useState('');
  const [responseStyle, setResponseStyle] = useState('');

  useEffect(() => {
    if (isOpen) {
      const saved = loadPersonalizationSettings();
      setEnabled(saved.enabled);
      setAboutYou(saved.aboutYou);
      setResponseStyle(saved.responseStyle);
    }
  }, [isOpen]);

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

  const handleToggleChip = (hint) => {
    setResponseStyle(prev => {
      const trimmed = prev.trim();
      if (trimmed.includes(hint)) {
        return trimmed
          .replace(hint, '')
          .replace(/\n{2,}/g, '\n')
          .trim();
      }
      return trimmed ? `${trimmed}\n${hint}` : hint;
    });
  };

  const handleSave = (e) => {
    if (e) e.preventDefault();
    try {
      localStorage.setItem('mika_personalization', JSON.stringify({
        enabled,
        aboutYou: aboutYou.trim(),
        responseStyle: responseStyle.trim()
      }));
    } catch {}
    if (triggerToast) {
      triggerToast('Personalization saved');
    } else {
      window.dispatchEvent(new CustomEvent('mika_toast', { detail: { message: 'Personalization saved' } }));
    }
    onClose();
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="personalization-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[130] bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.form
            onSubmit={handleSave}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.15 }}
            role="dialog"
            aria-modal="true"
            aria-label="Personalization"
            className="w-full max-w-lg rounded-2xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <SlidersHorizontal size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Personalization</h3>
                  <p className="text-[11px] text-slate-400">Customize how Mika AI understands and responds to you</p>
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

            <div className="p-5 space-y-4 overflow-y-auto max-h-[70vh]">
              {/* Enable toggle */}
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Enable custom instructions
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Apply these preferences to new messages
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => setEnabled(prev => !prev)}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      enabled ? 'translate-x-[18px]' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* About You */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  What would you like Mika to know about you?
                </label>
                <textarea
                  rows={3}
                  value={aboutYou}
                  onChange={(e) => setAboutYou(e.target.value)}
                  disabled={!enabled}
                  placeholder="e.g. I'm a full-stack developer working with React and Python. I prefer practical examples."
                  className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:border-emerald-500 outline-none text-slate-900 dark:text-white resize-none disabled:opacity-50"
                />
              </div>

              {/* How to respond */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  How would you like Mika to respond?
                </label>
                <textarea
                  rows={3}
                  value={responseStyle}
                  onChange={(e) => setResponseStyle(e.target.value)}
                  disabled={!enabled}
                  placeholder="e.g. Be concise, explain step-by-step, and highlight edge cases."
                  className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:border-emerald-500 outline-none text-slate-900 dark:text-white resize-none disabled:opacity-50"
                />

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {TONE_CHIPS.map(chip => {
                    const active = responseStyle.includes(chip.hint);
                    return (
                      <button
                        key={chip.label}
                        type="button"
                        disabled={!enabled}
                        onClick={() => handleToggleChip(chip.hint)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer disabled:opacity-50 ${
                          active
                            ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                            : 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                        }`}
                      >
                        {active && <Check size={10} />}
                        <span>{chip.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-sm cursor-pointer"
              >
                Save
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
