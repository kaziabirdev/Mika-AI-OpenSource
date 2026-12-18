import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Music, Lock, Cpu, Cloud, Check, KeyRound } from 'lucide-react';
import { MUSIC_MODELS_CATALOG, MUSIC_DURATIONS } from '../constants/models';

export default function MusicSettingsModal({
  isOpen,
  onClose,
  models = MUSIC_MODELS_CATALOG,
  selectedModelId = 'musicgen-small',
  onModelChange,
  duration = 10,
  onDurationChange,
  temperature = 1.0,
  onTemperatureChange,
  guidanceScale = 3.0,
  onGuidanceScaleChange,
  hasGpu = false,
  onOpenApiKeys
}) {
  const selectedModel = models.find(m => m.id === selectedModelId) || models[0];
  const supportedDurations = selectedModel?.supportedDurations || MUSIC_DURATIONS;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[86vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#161b22] border border-gray-200 dark:border-[#2a3038] shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-[#2a3038] sticky top-0 bg-white/95 dark:bg-[#161b22]/95 backdrop-blur z-10">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Music size={16} />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-gray-900 dark:text-[#e6edf3]">Music Generation Settings</h2>
                  <p className="text-[11px] text-gray-500 dark:text-[#8b949e]">MusicGen local engine &amp; cloud APIs</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-[#232a33] cursor-pointer"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Model list */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-gray-700 dark:text-[#e6edf3]">Music Model</span>
                  <span className="text-[10px] text-gray-400">Hardware gated</span>
                </div>
                <div className="space-y-2">
                  {models.map((m) => {
                    const isCloud = Boolean(m.is_cloud || m.isCloud);
                    const requiresGpu = Boolean(m.requires_gpu || m.requiresGpu);
                    const isLocked = requiresGpu && !hasGpu;
                    const selected = m.id === selectedModelId;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onModelChange && onModelChange(m.id)}
                        className={`w-full text-left rounded-xl border p-3 transition-all cursor-pointer ${
                          selected
                            ? 'border-emerald-500/70 bg-emerald-50/70 dark:bg-emerald-500/10 dark:border-emerald-500/50'
                            : 'border-gray-200 dark:border-[#2a3038] hover:border-emerald-400/60 hover:bg-gray-50 dark:hover:bg-[#1c2128]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-semibold text-gray-900 dark:text-[#e6edf3]">{m.name}</span>
                              <span className="text-[10px] text-gray-400">{m.provider}</span>
                              {selected && <Check size={13} className="text-emerald-600 dark:text-emerald-400" />}
                            </div>
                            <p className="text-[11px] text-gray-500 dark:text-[#8b949e] mt-1 leading-relaxed">{m.description}</p>
                          </div>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            {isCloud ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200/80 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30">
                                <Cloud size={10} /> Cloud
                              </span>
                            ) : isLocked ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30">
                                <Lock size={10} /> GPU Only
                              </span>
                            ) : requiresGpu ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30">
                                <Cpu size={10} /> GPU
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-gray-100 text-gray-600 border border-gray-200/80 dark:bg-[#232a33] dark:text-[#8b949e] dark:border-[#2e3640]">
                                <Cpu size={10} /> CPU / GPU
                              </span>
                            )}
                            {requiresGpu && !m.is_cloud && (
                              <span className="text-[10px] text-gray-400">{m.min_vram_gb} GB VRAM</span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Duration */}
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-700 dark:text-[#e6edf3]">Duration</span>
                  <span className="text-[11px] text-gray-500 dark:text-gray-400">
                    Supported: {supportedDurations[0]}s – {supportedDurations[supportedDurations.length - 1]}s
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 mt-2">
                  {supportedDurations.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onDurationChange && onDurationChange(d)}
                      className={`h-9 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        Number(duration) === d
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-[#1c2128] text-gray-700 dark:text-[#e6edf3] border-gray-200 dark:border-[#2a3038] hover:border-emerald-400/60'
                      }`}
                    >
                      {d}s
                    </button>
                  ))}
                </div>
              </div>

              {/* Guidance & Temperature */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-gray-700 dark:text-[#e6edf3]">Guidance Scale</span>
                    <span className="text-[11px] text-gray-500">{Number(guidanceScale).toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="10"
                    step="0.5"
                    value={guidanceScale}
                    onChange={(e) => onGuidanceScaleChange && onGuidanceScaleChange(parseFloat(e.target.value))}
                    className="w-full mt-2 accent-emerald-600 cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-gray-700 dark:text-[#e6edf3]">Temperature</span>
                    <span className="text-[11px] text-gray-500">{Number(temperature).toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    min="0.1"
                    max="2"
                    step="0.1"
                    value={temperature}
                    onChange={(e) => onTemperatureChange && onTemperatureChange(parseFloat(e.target.value))}
                    className="w-full mt-2 accent-emerald-600 cursor-pointer"
                  />
                </div>
              </div>

              {/* Cloud model API key shortcut */}
              {selectedModel && (selectedModel.is_cloud || selectedModel.isCloud) && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-sky-200/80 dark:border-sky-500/30 bg-sky-50/70 dark:bg-sky-500/10 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-sky-800 dark:text-sky-200">
                      Cloud key required
                    </div>
                    <div className="text-[11px] text-sky-700/80 dark:text-sky-300/80">
                      {selectedModel.provider_key === 'fal' ? 'Add a FAL_KEY' : 'Add a REPLICATE_API_TOKEN'} in API Keys.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenApiKeys}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-sky-600 hover:bg-sky-700 text-white cursor-pointer shrink-0"
                  >
                    <KeyRound size={12} /> API Keys
                  </button>
                </div>
              )}

              <div className="text-[11px] text-gray-400 dark:text-[#8b949e] leading-relaxed">
                Local MusicGen loads via Transformers on CPU or GPU and unloads active LLM / Image / Video pipelines first. Cloud models use your server-side vault key.
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
