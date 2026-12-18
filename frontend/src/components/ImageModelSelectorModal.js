import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Search,
  Download,
  Lock,
  Layers,
  Check,
  Cpu,
  Trash2
} from 'lucide-react';
import { VERIFIED_MODEL_SPECS } from '../constants/models';

export default function ImageModelSelectorModal({
  isOpen,
  onClose,
  availableModels = [],
  activeModelId = 'sd-1-5',
  handleSelectModel = () => {},
  downloadState = { active: false, percent: 0, speed: '', status: 'idle' },
  handleDownloadModel = () => {},
  handleCancelDownload = () => {},
  handleDeleteModel = () => {},
  isDeletingModel = false,
  modelLoading = false,
  systemInfo = null,
  hasGpu = false,
  hasHfToken = false,
  scrollToHfToken
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('all'); // 'all' | 'installed' | 'compatible'
  const [inlineDeleteId, setInlineDeleteId] = useState(null);

  const activeModel = availableModels.find(m => m.id === activeModelId) || availableModels.find(m => m.is_active) || availableModels[0];

  const isModelLocked = (m) => {
    if (m.is_custom) return false;
    if (m.requires_gpu && (!systemInfo || !systemInfo.has_gpu)) return true;
    if (Boolean(m.min_vram_gb && m.min_vram_gb > 0) && systemInfo?.vram_gb !== undefined && systemInfo.vram_gb < m.min_vram_gb) return true;
    return false;
  };

  const filtered = availableModels.filter(m => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const spec = VERIFIED_MODEL_SPECS[m.id] || {};
      const name = (spec.name || m.name || '').toLowerCase();
      const desc = (spec.description || m.description || '').toLowerCase();
      const arch = (spec.architecture || m.architecture || '').toLowerCase();
      if (!name.includes(q) && !desc.includes(q) && !arch.includes(q)) {
        return false;
      }
    }

    if (filterType === 'installed' && !m.downloaded) return false;
    if (filterType === 'compatible' && isModelLocked(m)) return false;

    return true;
  }).sort((a, b) => {
    const aLocked = isModelLocked(a);
    const bLocked = isModelLocked(b);
    if (aLocked !== bLocked) return aLocked ? 1 : -1;
    if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
    if (a.downloaded !== b.downloaded) return a.downloaded ? -1 : 1;
    return 0;
  });

  return (
    <AnimatePresence>
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[60] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div 
            initial={{ opacity: 0, scale: 0.98 }} 
            animate={{ opacity: 1, scale: 1 }} 
            exit={{ opacity: 0, scale: 0.98 }} 
            transition={{ duration: 0.15 }}
            role="dialog"
            aria-modal="true"
            className="bg-white w-[920px] max-w-[calc(100vw-32px)] h-[82vh] max-h-[82vh] rounded-[20px] border border-gray-200 flex flex-col relative overflow-hidden shadow-2xl text-gray-900"
          >
            {/* Modal Header */}
            <div className="p-4 px-6 border-b border-gray-200 flex items-center justify-between bg-white sticky top-0 z-20 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-100">
                  <Layers size={20} />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                    <span>Image Models</span>
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Diffusion models that run locally on your machine. Compatibility is checked automatically.
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={onClose}
                className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                title="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Hardware Profile Banner */}
            <div className="px-6 py-2.5 bg-gray-50/80 border-b border-gray-100 flex items-center justify-between text-xs text-gray-600 shrink-0">
              <div className="flex items-center gap-2">
                <Cpu size={14} className="text-gray-500" />
                <span className="font-medium text-gray-800">
                  {systemInfo?.has_gpu || hasGpu
                    ? `${systemInfo?.gpu_name || 'GPU Mode'} · ${systemInfo?.vram_gb || 8} GB VRAM`
                    : `CPU Mode · ${systemInfo?.ram_total_gb ? systemInfo.ram_total_gb.toFixed(1) : '31.8'} GB RAM`}
                </span>
              </div>
              {hasHfToken ? (
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-medium border border-emerald-200">
                  <Check size={11} />
                  <span>HF Token Active</span>
                </div>
              ) : (
                <div className="text-[11px] text-gray-400">
                  Standard Open Models
                </div>
              )}
            </div>

            {/* Search & Filter Controls */}
            <div className="p-4 px-6 border-b border-gray-100 flex items-center gap-3 shrink-0 flex-wrap sm:flex-nowrap">
              <div className="relative flex-1 min-w-[220px]">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search image models..."
                  className="w-full pl-9 pr-8 py-2 bg-gray-50/80 hover:bg-gray-100/60 focus:bg-white border border-gray-200 rounded-xl text-xs text-gray-900 placeholder-gray-400 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 p-0.5"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Segmented Filter Pills */}
              <div className="flex items-center gap-1 p-1 bg-gray-100 rounded-xl shrink-0 select-none">
                {[
                  { id: 'all', label: 'All', count: availableModels.length },
                  { id: 'installed', label: 'Installed', count: availableModels.filter(m => m.downloaded).length },
                  { id: 'compatible', label: 'Compatible', count: availableModels.filter(m => !isModelLocked(m)).length }
                ].map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterType(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                      filterType === tab.id
                        ? 'bg-white text-gray-900 shadow-xs font-semibold'
                        : 'text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      filterType === tab.id ? 'bg-gray-100 text-gray-900' : 'bg-gray-200/80 text-gray-600'
                    }`}>
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Model Cards List */}
            <div className="flex-1 overflow-y-auto p-6 space-y-3">
              {filtered.length === 0 ? (
                <div className="p-12 text-center bg-gray-50 rounded-2xl border border-gray-200">
                  <Layers size={32} className="mx-auto text-gray-400 mb-2" />
                  <p className="text-sm font-semibold text-gray-900">No matching image models found</p>
                  <p className="text-xs text-gray-500 mt-1">Try clearing your search query or switch to "All".</p>
                </div>
              ) : (
                filtered.map(m => {
                  const verified = VERIFIED_MODEL_SPECS[m.id] || {};
                  const displayName = verified.name || m.name;
                  const displayDesc = verified.description || m.description;
                  const isLocked = isModelLocked(m);
                  const isActive = m.id === activeModelId || m.is_active;
                  const isDownloading = downloadState.active && (downloadState.model_id === m.id || (!downloadState.model_id && m.id === 'sd-turbo'));
                  const supportsImg2Img = (m.supports_img2img !== undefined ? m.supports_img2img : verified.supports_img2img) !== false;

                  return (
                    <div
                      key={m.id}
                      className={`p-4 rounded-2xl border transition-all ${
                        isActive
                          ? 'border-emerald-500 bg-emerald-50/20 shadow-xs'
                          : 'border-gray-200 bg-white hover:border-gray-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        {/* Model Info */}
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          {/* Uniform Monochrome Model Icon */}
                          <div className="w-10 h-10 rounded-xl bg-gray-100 border border-gray-200 flex items-center justify-center text-gray-600 shrink-0">
                            <Layers size={18} />
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm text-gray-900 truncate">
                                {displayName}
                              </span>
                              {isActive && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full select-none">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                  <span>In use</span>
                                </span>
                              )}
                              {m.downloaded && !isActive && (
                                <span className="text-[11px] font-medium text-gray-600 bg-gray-100 px-2 py-0.5 rounded-full select-none">
                                  Installed
                                </span>
                              )}
                              {!supportsImg2Img ? (
                                <span className="text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-full select-none">
                                  Text-to-Image only
                                </span>
                              ) : (
                                <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50/70 border border-emerald-200/70 px-2 py-0.5 rounded-full select-none">
                                  Img2Img supported
                                </span>
                              )}
                            </div>

                            <p className="text-xs text-gray-500 line-clamp-2 leading-relaxed mt-1">
                              {displayDesc}
                            </p>

                            <div className="flex items-center gap-2 mt-2 text-xs text-gray-500 flex-wrap select-none">
                              <span>{m.size || '3.97 GB'}</span>
                              <span>·</span>
                              <span>{verified.license || m.license || 'Open'}</span>
                              <span>·</span>
                              {isLocked ? (
                                <span className="inline-flex items-center gap-1 text-xs text-gray-400 font-medium">
                                  <Lock size={12} className="text-gray-400" />
                                  <span>Requires {m.min_vram_gb || 8} GB VRAM</span>
                                </span>
                              ) : (
                                <span className="text-xs text-emerald-700 font-medium">
                                  Hardware Compatible
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex items-center gap-2 shrink-0">
                          {isDownloading ? (
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-gray-600 font-medium animate-pulse">
                                {downloadState.percent || 0}%
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCancelDownload(m.id)}
                                className="px-2.5 py-1 text-xs text-gray-500 hover:text-red-600 bg-gray-100 hover:bg-red-50 rounded-lg border border-gray-200 transition-colors cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : inlineDeleteId === m.id ? (
                            <div className="flex items-center gap-1.5 bg-red-50 p-1.5 rounded-xl border border-red-200">
                              <span className="text-xs font-semibold text-red-700 pl-1 select-none">Delete files?</span>
                              <button 
                                type="button" 
                                onClick={() => {
                                  handleDeleteModel(m.id);
                                  setInlineDeleteId(null);
                                }} 
                                disabled={isDeletingModel}
                                className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white text-xs font-medium rounded-lg shadow-xs transition-colors cursor-pointer"
                              >
                                Delete
                              </button>
                              <button 
                                type="button" 
                                onClick={() => setInlineDeleteId(null)} 
                                className="px-2 py-1 bg-white hover:bg-gray-100 text-gray-700 text-xs font-medium border border-gray-200 rounded-lg transition-colors cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : isActive ? (
                            <span className="text-xs font-semibold text-emerald-700 py-1.5 px-2 select-none">
                              Active
                            </span>
                          ) : m.downloaded ? (
                            // Only show Activate if NOT locked!
                            !isLocked && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleSelectModel(m.id)}
                                  disabled={modelLoading}
                                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-700 hover:text-gray-900 bg-white hover:bg-gray-50 border border-gray-300 transition-colors cursor-pointer shadow-2xs"
                                >
                                  {modelLoading ? 'Activating...' : 'Use Model'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInlineDeleteId(m.id)}
                                  className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                  title="Delete model files"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            )
                          ) : (
                            // Not downloaded yet: Emerald Primary Download Button
                            !isLocked ? (
                              <button
                                type="button"
                                onClick={() => handleDownloadModel(m.id)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs transition-colors cursor-pointer"
                              >
                                <Download size={13} />
                                <span>Download ({m.size || '3.97 GB'})</span>
                              </button>
                            ) : (
                              // Locked: Muted lock indicator
                              <div className="px-3 py-1.5 rounded-xl text-xs font-medium text-gray-400 bg-gray-50 border border-gray-200 flex items-center gap-1 select-none">
                                <Lock size={12} />
                                <span>Locked</span>
                              </div>
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3.5 px-6 border-t border-gray-200 bg-gray-50/80 flex items-center justify-between shrink-0">
              <div className="text-xs text-gray-600 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                <span>
                  Active Model: <span className="font-semibold text-gray-900">{activeModel?.name?.replace(/\s*\([^)]*\)/g, '').trim()}</span>
                  <span className="text-gray-500 font-normal ml-1.5">· Ready for local generation</span>
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-gray-900 hover:bg-black text-white text-xs font-medium rounded-xl transition-colors cursor-pointer shadow-xs"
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
