import React, { useState } from 'react';
import { VERIFIED_MODEL_SPECS } from '../../constants/models';
import { getModelLettermarkAvatar } from './imageModelHelpers';
import { getHighestSupportedResolution } from '../../utils/modelCapabilities';

export default function ImageModelManagerTab({
  systemInfo,
  hasHfToken,
  scrollToHfToken,
  availableModels = [],
  downloadState = { active: false, percent: 0, speed: '', status: 'idle' },
  handleDownloadModel = () => {},
  handleCancelDownload = () => {},
  modelErrorAlert = null,
  setModelErrorAlert = () => {},
  modelLoading = false,
  handleSelectModel = () => {},
  handleDeleteModel = () => {},
  isDeletingModel = false,
  failedLogos = new Set(),
  setFailedLogos = () => {}
}) {
  const [modelSearchQuery, setModelSearchQuery] = useState('');
  const [modelFilterType, setModelFilterType] = useState('all'); // 'all' | 'installed' | 'compatible'
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [expandedModelId, setExpandedModelId] = useState(null);
  const [openModelMenuId, setOpenModelMenuId] = useState(null);
  const [inlineDeleteId, setInlineDeleteId] = useState(null);

  const isModelLocked = (m) => {
    if (!m) return false;
    if (m.is_cloud || m.isCloud) return false;
    if (typeof m.compatible === 'boolean') return !m.compatible;
    if (m.is_custom) return false;
    if (m.requires_gpu && (!systemInfo || !systemInfo.has_gpu)) return true;
    if (Boolean(m.min_vram_gb && m.min_vram_gb > 0) && systemInfo?.vram_gb !== undefined && systemInfo.vram_gb < m.min_vram_gb) return true;
    return false;
  };

  const filtered = availableModels.filter(m => {
    if (modelSearchQuery.trim()) {
      const q = modelSearchQuery.toLowerCase();
      const spec = VERIFIED_MODEL_SPECS[m.id] || {};
      const name = (spec.name || m.name || '').toLowerCase();
      const desc = (spec.description || m.description || '').toLowerCase();
      const arch = (spec.architecture || m.architecture || '').toLowerCase();
      if (!name.includes(q) && !desc.includes(q) && !arch.includes(q)) {
        return false;
      }
    }

    if (modelFilterType === 'installed' && !m.downloaded) return false;
    if (modelFilterType === 'compatible' && isModelLocked(m)) return false;

    if (selectedCategory !== 'All') {
      if (selectedCategory === 'Custom Local') {
        if (!m.is_custom) return false;
      } else {
        if (m.category !== selectedCategory) return false;
      }
    }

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
    <div className="space-y-4">
      {/* Consolidated Hardware Profile Bar */}
      <div className="flex items-center justify-between p-3 bg-[#F4F4F5] border border-[#E4E4E7] rounded-[10px] text-[13px] text-[#52525B]">
        <div className="flex items-center gap-2">
          <span className="material-symbols-rounded text-[18px] text-[#71717A]">
            {systemInfo?.has_gpu ? 'speed' : 'memory'}
          </span>
          <span className="font-medium text-[#18181B]">
            {systemInfo?.has_gpu 
              ? `${systemInfo.gpu_name || 'GPU Mode'} · ${systemInfo.vram_gb || 0} GB VRAM`
              : `CPU mode · ${systemInfo?.ram_total_gb ? systemInfo.ram_total_gb.toFixed(1) : '31.8'} GB RAM · No supported GPU detected`}
          </span>
        </div>
        {hasHfToken ? (
          <div className="flex items-center gap-1.5 text-[12px] text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full font-medium border border-emerald-200">
            <span className="material-symbols-rounded text-[14px]">check_circle</span>
            <span>Token configured</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={scrollToHfToken}
            className="flex items-center gap-1 text-[12px] text-[#6D5EF5] hover:text-[#5B4EE0] bg-[#F5F3FF] hover:bg-[#EDE9FE] px-2.5 py-0.5 rounded-full font-medium border border-[#DDD6FE] transition-colors cursor-pointer"
          >
            <span className="material-symbols-rounded text-[14px]">key</span>
            <span>Add HF Token</span>
          </button>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <div className="relative flex-1 min-w-[200px]">
            <span className="material-symbols-rounded absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-[#71717A] pointer-events-none">
              search
            </span>
            <input
              type="text"
              value={modelSearchQuery}
              onChange={(e) => setModelSearchQuery(e.target.value)}
              placeholder="Search models..."
              className="w-full pl-9 pr-8 py-2 bg-white border border-[#E4E4E7] rounded-[8px] text-[13px] text-[#18181B] placeholder-[#A1A1AA] outline-none focus:border-[#6D5EF5] focus:ring-1 focus:ring-[#6D5EF5] transition-all"
            />
            {modelSearchQuery && (
              <button
                type="button"
                onClick={() => setModelSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-[#18181B] p-0.5"
              >
                <span className="material-symbols-rounded text-[16px]">close</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F4F4F5] rounded-[8px] shrink-0 select-none">
            {[
              { id: 'all', label: 'All', count: availableModels.length },
              { id: 'installed', label: 'Installed', count: availableModels.filter(m => m.downloaded).length },
              { id: 'compatible', label: 'Compatible', count: availableModels.filter(m => !isModelLocked(m)).length }
            ].map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => setModelFilterType(f.id)}
                className={`px-3 py-1 rounded-[6px] text-[12px] font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                  modelFilterType === f.id
                    ? 'bg-white text-[#18181B] shadow-2xs font-semibold'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                <span>{f.label}</span>
                <span className={`text-[11px] px-1.5 py-0.2 rounded-full ${modelFilterType === f.id ? 'bg-[#F4F4F5] text-[#18181B]' : 'bg-[#E4E4E7] text-[#71717A]'}`}>
                  {f.count}
                </span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowMoreFilters(!showMoreFilters)}
            className={`px-3 py-2 rounded-[8px] text-[12px] font-medium border transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer ${
              showMoreFilters || selectedCategory !== 'All'
                ? 'bg-[#F5F3FF] border-[#DDD6FE] text-[#6D5EF5]'
                : 'bg-white border-[#E4E4E7] text-[#52525B] hover:bg-[#F4F4F5]'
            }`}
          >
            <span className="material-symbols-rounded text-[16px]">tune</span>
            <span>{selectedCategory === 'All' ? 'Categories' : selectedCategory}</span>
            <span className="material-symbols-rounded text-[14px]">
              {showMoreFilters ? 'expand_less' : 'expand_more'}
            </span>
          </button>
        </div>

        {showMoreFilters && (
          <div className="flex items-center gap-1.5 overflow-x-auto p-2 bg-[#F4F4F5] border border-[#E4E4E7] rounded-[8px] no-scrollbar select-none">
            {['All', 'Next-Gen', 'Flagship', 'Fast', 'Photoreal', 'Artistic', 'Anime', 'General', 'Custom Local'].map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-2.5 py-1 rounded-[6px] text-[12px] font-medium transition-colors shrink-0 cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[#6D5EF5] text-white font-semibold'
                    : 'bg-white hover:bg-[#E4E4E7] text-[#52525B] border border-[#E4E4E7]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Active Global Download Bar */}
      {downloadState.active && (
        <div className="p-3 bg-white border border-[#E4E4E7] rounded-[10px] space-y-2 shadow-2xs">
          <div className="flex items-center justify-between text-[13px] font-medium text-[#18181B]">
            <span className="flex items-center gap-2">
              <span className="material-symbols-rounded text-[16px] text-[#6D5EF5] animate-spin">sync</span>
              <span>Downloading {downloadState.model_name}...</span>
            </span>
            <div className="flex items-center gap-3">
              <span className="text-[12px] text-[#52525B] font-mono">{downloadState.percent}% · {downloadState.speed}</span>
              <button 
                type="button"
                onClick={() => handleCancelDownload(downloadState.model_id)}
                className="px-2.5 py-1 text-[11px] bg-[#F4F4F5] hover:bg-red-50 text-[#52525B] hover:text-red-600 font-medium rounded-[6px] cursor-pointer transition-colors border border-[#E4E4E7]"
              >
                Cancel
              </button>
            </div>
          </div>
          <div className="w-full h-1.5 bg-[#F4F4F5] rounded-full overflow-hidden">
            <div className="h-full bg-[#6D5EF5] transition-all duration-300 rounded-full" style={{ width: `${downloadState.percent}%` }}></div>
          </div>
        </div>
      )}

      {/* Download Error Banner with Retry */}
      {downloadState.status === 'error' && !downloadState.active && downloadState.model_id && (
        <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-[10px] flex items-center justify-between text-[12px] text-amber-900">
          <div className="flex items-center gap-2 overflow-hidden mr-2">
            <span className="material-symbols-rounded text-amber-600 text-[18px] shrink-0">warning</span>
            <span className="truncate">Download failed: {downloadState.error || 'Connection error.'}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleDownloadModel(downloadState.model_id)}
              className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-medium rounded-[6px] text-[12px] transition-colors cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Model Alert Banner */}
      {modelErrorAlert && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-[10px] flex items-start justify-between gap-3 text-red-800 text-[12px]">
          <div className="flex items-start gap-2">
            <span className="material-symbols-rounded text-[18px] text-red-600 shrink-0 mt-0.5">error</span>
            <div>
              <span className="font-semibold">{modelErrorAlert}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setModelErrorAlert(null)}
            className="text-red-500 hover:text-red-700 p-0.5 cursor-pointer"
          >
            <span className="material-symbols-rounded text-[16px]">close</span>
          </button>
        </div>
      )}

      {/* Click-away backdrop for active overflow menu */}
      {openModelMenuId && (
        <div 
          className="fixed inset-0 z-20 cursor-default" 
          onClick={() => setOpenModelMenuId(null)} 
        />
      )}

      {/* Models List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="p-8 text-center bg-[#F4F4F5] rounded-[12px] border border-[#E4E4E7]">
            <span className="material-symbols-rounded text-3xl text-[#A1A1AA] mb-1.5 block">folder_off</span>
            <p className="text-[13px] font-medium text-[#18181B]">No matching models found</p>
            <p className="text-[12px] text-[#71717A] mt-1">Try clearing search filters or switch to "All".</p>
          </div>
        ) : (
          filtered.map(m => {
            const isDownloading = downloadState.active && (downloadState.model_id === m.id || (!downloadState.model_id && m.id === 'sd-turbo'));
            const isLocked = isModelLocked(m);
            const verified = VERIFIED_MODEL_SPECS[m.id] || {};
            const displayName = verified.name || m.name;
            const displayDesc = verified.description || m.description;
            const displayArch = verified.architecture || m.architecture || 'Diffusion Transformer';
            const displayRuntimeMem = verified.runtimeMemory || (m.requires_gpu ? `${m.min_vram_gb || 8} GB VRAM` : '8 GB RAM');

            return (
              <div 
                key={m.id}
                className="p-4 bg-white border border-[#E4E4E7] rounded-[12px] transition-all hover:border-[#D4D4D8] relative"
              >
                <div className="flex items-start justify-between gap-3.5">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    {failedLogos.has(m.id) || !m.id || m.is_custom || m.id === 'sana' || m.id?.includes('sana') ? (
                      getModelLettermarkAvatar(displayName)
                    ) : (
                      <div className="w-10 h-10 min-w-10 min-h-10 rounded-[8px] bg-white border border-[#E4E4E7] shadow-2xs shrink-0 select-none overflow-hidden flex items-center justify-center">
                        <img 
                          src={`/assets/logos/${m.id}.png`}
                          alt={`${displayName} logo`}
                          onError={() => {
                            setFailedLogos(prev => new Set(prev).add(m.id));
                          }}
                          className={
                            m.id === 'ming-image-0-1' || m.id?.includes('ming')
                              ? 'w-full h-full object-cover scale-150 select-none'
                              : 'w-full h-full object-contain p-1 select-none'
                          }
                        />
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-[14px] text-[#18181B] truncate">
                          {displayName}
                        </span>
                        {m.is_active && (
                          <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 text-[12px] font-semibold rounded-[6px] flex items-center gap-1 select-none">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            <span>In use</span>
                          </span>
                        )}
                        {m.is_custom && (
                          <span className="px-2 py-0.5 bg-[#F4F4F5] text-[#52525B] text-[11px] font-medium rounded-[6px]">
                            Custom
                          </span>
                        )}
                      </div>

                      <p className="text-[13px] text-[#52525B] line-clamp-2 leading-relaxed mt-1">
                        {displayDesc}
                      </p>

                      <div className="flex items-center gap-2 mt-2 text-[12px] text-[#71717A] flex-wrap select-none">
                        <span>{m.size}</span>
                        <span>·</span>
                        <span>{verified.license || m.license}</span>
                        <span>·</span>
                        <span className={isLocked ? "text-amber-700 font-medium" : "text-emerald-700 font-medium"}>
                          {isLocked ? (m.min_vram_gb ? `Requires ${m.min_vram_gb} GB VRAM` : 'Requires GPU') : 'CPU Compatible'}
                        </span>
                        <span>·</span>
                        <button 
                          type="button" 
                          onClick={() => setExpandedModelId(expandedModelId === m.id ? null : m.id)}
                          className="text-[#6D5EF5] hover:underline cursor-pointer font-medium flex items-center gap-0.5"
                        >
                          <span>{expandedModelId === m.id ? 'Hide details' : 'Model details'}</span>
                          <span className="material-symbols-rounded text-[14px]">{expandedModelId === m.id ? 'expand_less' : 'expand_more'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isDownloading ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled
                          className="px-3 py-1.5 bg-[#F4F4F5] border border-[#E4E4E7] text-[#18181B] rounded-[8px] text-[13px] font-medium shadow-2xs flex items-center gap-1.5 cursor-wait"
                        >
                          <span className="material-symbols-rounded text-[15px] animate-spin text-[#6D5EF5]">sync</span>
                          <span>{downloadState.percent || 0}%</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelDownload(m.id)}
                          className="p-1.5 text-[#71717A] hover:text-red-600 hover:bg-red-50 rounded-[8px] transition-colors cursor-pointer"
                          title="Cancel download"
                          aria-label="Cancel download"
                        >
                          <span className="material-symbols-rounded text-[16px]">close</span>
                        </button>
                      </div>
                    ) : inlineDeleteId === m.id ? (
                      <div className="flex items-center gap-1.5 bg-red-50 p-1.5 rounded-[8px] border border-red-200 shrink-0">
                        <span className="text-[11px] font-semibold text-red-700 pl-1 select-none">Delete files?</span>
                        <button 
                          type="button" 
                          onClick={() => handleDeleteModel(m.id)} 
                          disabled={isDeletingModel}
                          className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white text-[11px] font-medium rounded-[6px] shadow-2xs transition-all cursor-pointer flex items-center gap-1"
                        >
                          {isDeletingModel ? <span className="material-symbols-rounded text-[12px] animate-spin">refresh</span> : null}
                          <span>Confirm</span>
                        </button>
                        <button 
                          type="button" 
                          onClick={() => setInlineDeleteId(null)} 
                          disabled={isDeletingModel}
                          className="px-2 py-1 bg-white hover:bg-gray-100 text-gray-700 text-[11px] font-medium border border-gray-200 rounded-[6px] transition-all cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : m.is_active ? (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setOpenModelMenuId(openModelMenuId === m.id ? null : m.id)}
                          className="p-1.5 text-[#71717A] hover:text-[#18181B] hover:bg-[#F4F4F5] rounded-[8px] transition-colors cursor-pointer"
                          title="More options"
                          aria-label="More options"
                        >
                          <span className="material-symbols-rounded text-[18px]">more_vert</span>
                        </button>
                        {openModelMenuId === m.id && (
                          <div className="absolute right-0 top-full mt-1 w-48 bg-white border border-[#E4E4E7] rounded-[8px] shadow-lg py-1 z-30 text-[12px]">
                            <button
                              type="button"
                              disabled
                              className="w-full px-3 py-1.5 text-left text-[#A1A1AA] flex items-center gap-2 cursor-not-allowed select-none"
                              title="Select another model before deleting active model"
                            >
                              <span className="material-symbols-rounded text-[15px]">delete</span>
                              <span>Delete (In use)</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ) : m.downloaded ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSelectModel(m.id)}
                          disabled={modelLoading}
                          className="px-3.5 py-1.5 bg-[#18181B] hover:bg-black text-white rounded-[8px] text-[13px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs select-none"
                        >
                          {modelLoading && <span className="material-symbols-rounded text-[13px] animate-spin">refresh</span>}
                          <span>Activate</span>
                        </button>
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setOpenModelMenuId(openModelMenuId === m.id ? null : m.id)}
                            className="p-1.5 text-[#71717A] hover:text-[#18181B] hover:bg-[#F4F4F5] rounded-[8px] transition-colors cursor-pointer"
                            title="More options"
                            aria-label="More options"
                          >
                            <span className="material-symbols-rounded text-[18px]">more_vert</span>
                          </button>
                          {openModelMenuId === m.id && (
                            <div className="absolute right-0 top-full mt-1 w-44 bg-white border border-[#E4E4E7] rounded-[8px] shadow-lg py-1 z-30 text-[12px]">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenModelMenuId(null);
                                  setInlineDeleteId(m.id);
                                }}
                                className="w-full px-3 py-1.5 text-left text-red-600 hover:bg-red-50 flex items-center gap-2 cursor-pointer transition-colors"
                              >
                                <span className="material-symbols-rounded text-[15px]">delete</span>
                                <span>Delete model files</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSelectModel(m.id)}
                          disabled={modelLoading}
                          className="px-3 py-1.5 bg-white hover:bg-[#F4F4F5] text-[#18181B] border border-[#E4E4E7] rounded-[8px] text-[12.5px] font-medium transition-colors cursor-pointer flex items-center gap-1 shadow-2xs select-none"
                          title="Activate this model to configure settings and test capabilities"
                        >
                          {modelLoading && <span className="material-symbols-rounded text-[13px] animate-spin">refresh</span>}
                          <span>Activate</span>
                        </button>
                        {isLocked ? (
                          <button
                            type="button"
                            disabled
                            className="px-3 py-1.5 bg-[#F4F4F5] text-[#71717A] border border-[#E4E4E7] rounded-[8px] text-[12px] font-medium cursor-not-allowed select-none flex items-center gap-1.5"
                            title={`This model requires ${m.min_vram_gb ? `${m.min_vram_gb} GB VRAM` : 'a dedicated GPU'} to prevent system crashes.`}
                          >
                            <span className="material-symbols-rounded text-[14px]">lock</span>
                            <span>Requires {m.min_vram_gb ? `${m.min_vram_gb} GB VRAM` : 'GPU'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleDownloadModel(m.id)}
                            disabled={downloadState.active}
                            style={{ backgroundColor: '#6D5EF5', color: '#ffffff' }}
                            className="px-3.5 py-1.5 rounded-[8px] text-[13px] font-medium transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 hover:bg-[#5B4EE0] select-none"
                          >
                            <span className="material-symbols-rounded text-[16px]">download</span>
                            <span>Download</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {expandedModelId === m.id && (
                  <div className="mt-3 pt-3 border-t border-[#E4E4E7] text-[13px] space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px]">
                      <div>
                        <span className="text-[#71717A]">Architecture: </span>
                        <span className="text-[#18181B] font-medium">{displayArch}</span>
                      </div>
                      <div>
                        <span className="text-[#71717A]">Runtime Memory: </span>
                        <span className="text-[#18181B] font-medium">{displayRuntimeMem}</span>
                      </div>
                      <div>
                        <span className="text-[#71717A]">Recommended Steps: </span>
                        <span className="text-[#18181B] font-medium">{m.steps_recommended} steps</span>
                      </div>
                      <div>
                        <span className="text-[#71717A]">Max Resolution: </span>
                        <span className="text-[#18181B] font-medium">{getHighestSupportedResolution(m.supportedResolutions || m.supported_resolutions)}</span>
                      </div>
                    </div>
                    {verified.sourceUrl && (
                      <div className="pt-1 text-[12px] flex items-center justify-between">
                        <a 
                          href={verified.sourceUrl} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="text-[#6D5EF5] hover:underline flex items-center gap-1 font-medium"
                        >
                          <span>View official repository on Hugging Face</span>
                          <span className="material-symbols-rounded text-[14px]">open_in_new</span>
                        </a>
                        {isLocked && (
                          <span className="text-amber-700 text-[11px] font-medium">
                            Requires dedicated GPU acceleration to execute safely.
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
