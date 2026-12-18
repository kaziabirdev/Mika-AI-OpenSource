import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, Lock, Shuffle, Copy } from 'lucide-react';
import { ARTISTIC_STYLES, RESOLUTION_TIERS } from '../../constants/models';
import {
  calculateResolutionDimensions,
  isRatioOptionAllowed,
  isResolutionOptionAllowed,
  isResolutionSupported,
  normalizeTierName
} from '../../utils/modelCapabilities';

const CANVAS_RATIOS = [
  { id: 'Square', ratio: '1:1', iconW: 14, iconH: 14 },
  { id: 'Wide', ratio: '16:9', iconW: 18, iconH: 10 },
  { id: 'Portrait', ratio: '9:16', iconW: 10, iconH: 18 },
  { id: 'Landscape', ratio: '4:3', iconW: 16, iconH: 12 },
  { id: 'Tall', ratio: '3:4', iconW: 12, iconH: 16 }
];

export default function ImageControlsTab({
  aspectRatio,
  setAspectRatio,
  outputResolution,
  setOutputResolution,
  imageStyle,
  setImageStyle,
  imageQuality,
  setImageQuality,
  customSteps,
  setCustomSteps,
  negativePrompt,
  setNegativePrompt,
  seed,
  setSeed,
  activeModel,
  activeCapabilities,
  activeStepProfile,
  supportedRatios,
  supportsNegativePrompt,
  modelSwitchNotice,
  setModelSwitchNotice,
  systemInfo,
  setImageSettingsTab,
  onOpenModelManager
}) {
  const [activeSubNavSection, setActiveSubNavSection] = useState('sec-canvas');
  const [copiedSeed, setCopiedSeed] = useState(false);
  const [seedError, setSeedError] = useState(null);

  const isClickScrollingRef = useRef(false);
  const clickScrollTimeoutRef = useRef(null);

  const SUB_NAV_ITEMS = [
    { id: 'sec-canvas', label: 'Canvas', icon: 'aspect_ratio', getMeta: () => aspectRatio },
    { id: 'sec-resolution', label: 'Resolution', icon: 'photo_size_select_actual', getMeta: () => outputResolution?.split(' ')[0] },
    { id: 'sec-style', label: 'Style', icon: 'palette', getMeta: () => imageStyle },
    { id: 'sec-quality', label: 'Quality', icon: 'speed', getMeta: () => imageQuality },
    { id: 'sec-seed', label: 'Seed', icon: 'casino', getMeta: () => (seed === -1 || seed === '-1' || seed === '' ? 'Random' : seed) },
    { id: 'sec-negative', label: 'Negative', icon: 'block', getMeta: () => (negativePrompt ? 'Set' : 'None') },
  ];

  const getEstimatedStepTime = (steps) => {
    const isGpu = systemInfo?.has_gpu;
    const s = parseInt(steps, 10) || 20;
    if (isGpu) {
      if (s <= 4) return '~1–2s';
      if (s <= 10) return '~2–4s';
      if (s <= 25) return '~4–7s';
      return '~8–15s';
    } else {
      if (s <= 4) return '~3–6s';
      if (s <= 10) return '~8–15s';
      if (s <= 25) return '~20–35s';
      return '~40–70s';
    }
  };

  const jumpToSection = (sectionId) => {
    setActiveSubNavSection(sectionId);
    isClickScrollingRef.current = true;
    if (clickScrollTimeoutRef.current) clearTimeout(clickScrollTimeoutRef.current);
    clickScrollTimeoutRef.current = setTimeout(() => {
      isClickScrollingRef.current = false;
    }, 800);
    const el = document.getElementById(sectionId);
    const container = document.getElementById('controls-scroll-pane');
    if (el && container) {
      const topOffset = el.offsetTop - container.offsetTop - 12;
      container.scrollTo({ top: Math.max(0, topOffset), behavior: 'smooth' });
    }
  };

  const activeNegativeTags = (negativePrompt || "")
    .split(",")
    .map(t => t.trim())
    .filter(Boolean);

  const handleAddNegativeTag = (tag) => {
    const currentTags = (negativePrompt || "")
      .split(",")
      .map(t => t.trim())
      .filter(Boolean);
    if (!currentTags.some(t => t.toLowerCase() === tag.toLowerCase())) {
      const nextTags = [...currentTags, tag];
      setNegativePrompt(nextTags.join(", "));
    }
  };

  const handleRemoveNegativeTag = (tagToRemove) => {
    const currentTags = (negativePrompt || "")
      .split(",")
      .map(t => t.trim())
      .filter(Boolean);
    const nextTags = currentTags.filter(t => t.toLowerCase() !== tagToRemove.toLowerCase());
    setNegativePrompt(nextTags.join(", "));
  };

  return (
    <motion.div
      key="controls"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      className="flex-1 flex overflow-hidden min-h-0"
    >
      {/* Left Vertical Sub-Nav (210px wide, zero truncation, emerald accent, no monospace) */}
      <div className="w-[210px] shrink-0 border-r border-[#E4E4E7] dark:border-[#2e3640] p-3 bg-[#FAFAFA] dark:bg-[#14181f] flex flex-col justify-between hidden sm:flex select-none">
        <div className="space-y-1">
          <div className="text-[12px] font-semibold text-[#52525B] dark:text-[#9aa3af] uppercase tracking-wider px-2.5 py-1">
            Sections
          </div>
          {SUB_NAV_ITEMS.map((item) => {
            const isActive = activeSubNavSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => jumpToSection(item.id)}
                className={`w-full px-2.5 py-2 rounded-[8px] text-left text-[14px] font-medium transition-colors cursor-pointer flex items-center justify-between box-border ${
                  isActive
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 font-semibold'
                    : 'text-[#52525B] dark:text-[#8b949e] hover:bg-[#F4F4F5] dark:hover:bg-[#232a33] hover:text-[#18181B] dark:hover:text-[#e6edf3] border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className={`material-symbols-rounded text-[18px] ${isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#71717A] dark:text-[#8b949e]'}`}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </div>
                <span className={`text-[12px] font-medium ${
                  isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#71717A] dark:text-[#8b949e]'
                }`}>
                  {item.getMeta ? item.getMeta() : ''}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Settings Scroll Pane */}
      <div 
        id="controls-scroll-pane"
        onScroll={(e) => {
          if (isClickScrollingRef.current) return;
          const container = e.currentTarget;
          const scrollPos = container.scrollTop + 60;
          for (let i = SUB_NAV_ITEMS.length - 1; i >= 0; i--) {
            const sec = document.getElementById(SUB_NAV_ITEMS[i].id);
            if (sec && sec.offsetTop <= scrollPos) {
              setActiveSubNavSection(SUB_NAV_ITEMS[i].id);
              break;
            }
          }
        }}
        className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 modal-custom-scroll min-h-0 bg-white dark:bg-[#1a1f27]"
      >
        {/* Incompatible Settings Changed Banner */}
        {modelSwitchNotice && (
          <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-[12px] flex items-start justify-between gap-3 text-[13px] text-amber-900 leading-[1.5]">
            <div className="flex items-start gap-2">
              <span className="material-symbols-rounded text-[18px] text-amber-600 shrink-0 mt-0.5">warning</span>
              <span>{modelSwitchNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setModelSwitchNotice(null)}
              className="text-amber-700 hover:text-amber-900 cursor-pointer shrink-0"
              aria-label="Dismiss notice"
            >
              <span className="material-symbols-rounded text-[16px]">close</span>
            </button>
          </div>
        )}

        {/* Mobile Horizontal Sub-Nav */}
        <div className="flex sm:hidden overflow-x-auto gap-1.5 pb-2 border-b border-gray-100 modal-custom-scroll select-none shrink-0">
          {SUB_NAV_ITEMS.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => jumpToSection(item.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap flex items-center gap-1.5 transition-all ${
                activeSubNavSection === item.id
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              <span className="material-symbols-rounded text-[14px]">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        {/* Section 1: Canvas (Simplified Single Compact Row) */}
        <div 
          id="sec-canvas" 
          className="space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-[#18181B] dark:text-[#9aa3af] uppercase tracking-wider flex items-center gap-2">
              <span className="material-symbols-rounded text-[16px] text-emerald-600">aspect_ratio</span>
              <span>Canvas</span>
            </h3>
            <span className="text-[12px] font-medium text-gray-500 dark:text-[#8b949e]">
              {aspectRatio}
            </span>
          </div>

          {/* Compact Segmented Buttons: 1:1 · 16:9 · 9:16 · 4:3 · 3:4 */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 select-none">
            {CANVAS_RATIOS.map(r => {
              const isSelected = aspectRatio === r.id || aspectRatio === r.ratio;
              const isLocked = !isRatioOptionAllowed(r.id, activeCapabilities);

              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => !isLocked && setAspectRatio(r.id)}
                  disabled={isLocked}
                  title={isLocked ? `${activeModel?.name || 'This model'} only supports ${activeCapabilities.allowedRatios?.join(', ')}` : `${r.id} (${r.ratio})`}
                  className={`h-10 px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 font-semibold shadow-xs ring-1 ring-emerald-500/20'
                      : isLocked
                        ? 'border-gray-200 dark:border-[#2e3640] bg-white dark:bg-[#232a33] text-gray-400 dark:text-gray-500 cursor-not-allowed opacity-40'
                        : 'border-gray-200 dark:border-[#2e3640] bg-white dark:bg-[#232a33] text-gray-700 dark:text-[#e6edf3] hover:border-gray-300 dark:hover:border-[#3a4450] hover:bg-gray-50 dark:hover:bg-[#2a323d]'
                  }`}
                >
                  <div 
                    style={{ width: `${r.iconW}px`, height: `${r.iconH}px` }} 
                    className={`border rounded-[2px] transition-colors shrink-0 ${
                      isSelected && !isLocked
                        ? 'border-emerald-600 bg-emerald-200/60 dark:bg-emerald-500/20'
                        : 'border-gray-400 dark:border-gray-600 bg-gray-100 dark:bg-[#1a1f27]'
                    }`} 
                  />
                  <span>{r.ratio}</span>
                  {isSelected && !isLocked && <Check size={12} className="text-emerald-600 stroke-[2.5]" />}
                  {isLocked && <Lock size={11} className="text-gray-400" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Section 2: Resolution (All same height, lock + "SDXL+" single line) */}
        <div 
          id="sec-resolution"
          className="space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-[#18181B] dark:text-[#9aa3af] uppercase tracking-wider flex items-center gap-2">
              <span className="material-symbols-rounded text-[16px] text-emerald-600">photo_size_select_actual</span>
              <span>Resolution</span>
            </h3>
            <span className="text-[12px] font-medium text-[#52525B] dark:text-[#8b949e] bg-[#F4F4F5] dark:bg-[#232a33] px-2.5 py-1 rounded-[8px] border border-[#E4E4E7] dark:border-[#2e3640]">
              Output: {calculateResolutionDimensions(aspectRatio, outputResolution).width} × {calculateResolutionDimensions(aspectRatio, outputResolution).height} px
            </span>
          </div>

          <div 
            className="grid grid-cols-2 sm:grid-cols-4 gap-3"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '12px' }}
          >
            {RESOLUTION_TIERS.map(tier => {
              const isSupported = isResolutionOptionAllowed(tier.label, activeCapabilities);
              const isSelected = isSupported && (isResolutionSupported(outputResolution, [tier.name]) || outputResolution === tier.name || outputResolution === tier.id || normalizeTierName(outputResolution) === tier.label);
              const currentTierDims = calculateResolutionDimensions(aspectRatio, tier.id);

              return (
                <button
                  key={tier.id}
                  type="button"
                  disabled={!isSupported}
                  title={!isSupported ? `${tier.label} is not supported by ${activeModel?.name || 'this model'}. Requires SDXL or FLUX.` : undefined}
                  className={`relative p-3 rounded-xl border flex flex-col items-center justify-center text-center transition-all h-[78px] box-border ${
                    isSelected 
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-400 shadow-xs ring-1 ring-emerald-500/20' 
                      : !isSupported
                        ? 'border-gray-200 dark:border-[#2e3640] bg-white dark:bg-[#232a33] text-gray-400 dark:text-gray-500 opacity-40 cursor-not-allowed'
                        : 'border-gray-200 dark:border-[#2e3640] bg-white dark:bg-[#232a33] text-gray-800 dark:text-[#e6edf3] hover:border-gray-300 dark:hover:border-[#3a4450] hover:bg-gray-50 dark:hover:bg-[#2a323d] cursor-pointer'
                  }`}
                  onClick={() => {
                    if (isSupported) {
                      setOutputResolution(tier.name);
                    }
                  }}
                >
                  {isSelected && isSupported && (
                    <div className="absolute top-2 right-2 text-emerald-600">
                      <Check size={13} className="stroke-[2.5]" />
                    </div>
                  )}

                  <div className="flex flex-col items-center w-full">
                    <span className={`font-semibold text-sm ${isSelected ? 'text-emerald-900 dark:text-emerald-400' : !isSupported ? 'text-gray-400 dark:text-gray-500' : 'text-gray-900 dark:text-[#e6edf3]'}`}>
                      {tier.label}
                    </span>
                    <span className={`mt-0.5 text-xs ${isSelected ? 'text-emerald-700 dark:text-emerald-400/80 font-medium' : 'text-gray-500 dark:text-[#8b949e]'}`}>
                      {currentTierDims.width} × {currentTierDims.height} px
                    </span>
                    {!isSupported && (
                      <span 
                        className="inline-flex items-center gap-1 text-[11px] text-gray-400 mt-0.5" 
                        title={`${tier.label} requires SDXL or FLUX. Click model badge to switch.`}
                      >
                        <Lock size={10} />
                        <span>SDXL+</span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Section 3: Artistic Style */}
        <div 
          id="sec-style"
          className="space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-[#18181B] dark:text-[#9aa3af] uppercase tracking-wider flex items-center gap-2">
              <span className="material-symbols-rounded text-[16px] text-emerald-600">palette</span>
              <span>Artistic Style</span>
            </h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {ARTISTIC_STYLES.map(s => {
              const isSelected = imageStyle === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setImageStyle(s.id)}
                  title={s.desc}
                  className={`relative p-3 rounded-xl border text-left transition-all cursor-pointer group box-border ${
                    isSelected 
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 shadow-xs ring-1 ring-emerald-500/20' 
                      : 'border-gray-200 dark:border-[#2e3640] bg-white dark:bg-[#232a33] hover:border-gray-300 dark:hover:border-[#3a4450]'
                  }`}
                >
                  {isSelected && (
                    <div className="absolute top-2 right-2 text-emerald-600 z-10">
                      <Check size={14} className="stroke-[2.5]" />
                    </div>
                  )}
                  
                  <div className="w-full aspect-[16/9] rounded-lg mb-2 overflow-hidden bg-gray-100 dark:bg-[#1a1f27] border border-gray-200 dark:border-[#2e3640] relative select-none">
                    <img 
                      src={s.image} 
                      alt={`${s.label} preview`} 
                      className="w-full h-full object-cover rounded-lg select-none"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  </div>

                  <div className="text-sm font-semibold text-gray-900 dark:text-[#e6edf3] leading-tight">{s.label}</div>
                  <div 
                    title={s.desc}
                    className="text-xs font-normal text-gray-500 dark:text-[#8b949e] leading-relaxed line-clamp-2 mt-1 min-h-[34px]"
                  >
                    {s.desc}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-gray-500 dark:text-[#8b949e] mt-1">Previews illustrate the stylistic effect on a sample subject.</p>
        </div>

        {/* Section 4: Quality (Cut clutter: name + steps + muted time, no info/bottom icon, no classic diffusion badge) */}
        <div 
          id="sec-quality"
          className="space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-[#18181B] dark:text-[#9aa3af] uppercase tracking-wider flex items-center gap-2">
              <span className="material-symbols-rounded text-[16px] text-emerald-600">speed</span>
              <span>Quality</span>
            </h3>
            <span className="text-xs font-medium text-gray-500 dark:text-[#8b949e]">
              {customSteps} steps
            </span>
          </div>

          <div 
            className="grid grid-cols-2 sm:grid-cols-4 gap-3"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '12px' }}
          >
            {[
              { id: 'Fast', steps: activeStepProfile.fast, label: 'Fast', sub: `${activeStepProfile.fast} steps`, time: getEstimatedStepTime(activeStepProfile.fast) },
              { id: 'Balanced', steps: activeStepProfile.balanced, label: 'Balanced', sub: `${activeStepProfile.balanced} steps`, time: getEstimatedStepTime(activeStepProfile.balanced) },
              { id: 'High', steps: activeStepProfile.ultra, label: 'High', sub: `${activeStepProfile.ultra} steps`, time: getEstimatedStepTime(activeStepProfile.ultra) },
              { 
                id: 'Custom', 
                steps: customSteps, 
                label: 'Custom', 
                sub: imageQuality === 'Custom' ? `${customSteps} steps` : 'Manual steps', 
                time: imageQuality === 'Custom' ? getEstimatedStepTime(customSteps) : 'Slider' 
              }
            ].map(q => {
              const isQualityLocked = q.id !== 'Custom' && q.steps > activeCapabilities.maxSteps;
              const isSelected = !isQualityLocked && (imageQuality === q.id || (q.id === 'Balanced' && imageQuality === 'Medium') || (q.id === 'High' && imageQuality === 'Ultra'));
              return (
                <button
                  key={q.id}
                  type="button"
                  disabled={isQualityLocked}
                  onClick={() => {
                    if (isQualityLocked) return;
                    setImageQuality(q.id);
                    if (q.id !== 'Custom') {
                      setCustomSteps(Math.min(q.steps, activeCapabilities.maxSteps));
                    } else {
                      const min = activeCapabilities.minSteps || activeStepProfile.minCustom || 1;
                      const max = activeCapabilities.maxSteps;
                      setCustomSteps(prev => Math.min(Math.max(min, prev), max));
                    }
                  }}
                  className={`relative p-3 rounded-xl border flex flex-col items-center justify-center text-center transition-all h-[80px] box-border ${
                    isSelected 
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-400 shadow-xs ring-1 ring-emerald-500/20' 
                      : isQualityLocked
                        ? 'border-gray-200 dark:border-[#2e3640] bg-white dark:bg-[#232a33] text-gray-400 dark:text-gray-500 opacity-40 cursor-not-allowed'
                        : 'border-gray-200 dark:border-[#2e3640] bg-white dark:bg-[#232a33] text-gray-800 dark:text-[#e6edf3] hover:border-gray-300 dark:hover:border-[#3a4450] hover:bg-gray-50 dark:hover:bg-[#2a323d] cursor-pointer'
                  }`}
                >
                  {isSelected && !isQualityLocked && (
                    <div className="absolute top-2 right-2 text-emerald-600">
                      <Check size={13} className="stroke-[2.5]" />
                    </div>
                  )}
                  {isQualityLocked && (
                    <div className="absolute top-2 right-2 text-gray-400">
                      <Lock size={12} />
                    </div>
                  )}
                  <span className={`font-semibold text-sm leading-tight ${isSelected ? 'text-emerald-900 dark:text-emerald-400' : isQualityLocked ? 'text-gray-400 dark:text-gray-500' : 'text-gray-900 dark:text-[#e6edf3]'}`}>
                    {q.label}
                  </span>
                  <span className="text-xs text-gray-500 dark:text-[#8b949e] mt-0.5 whitespace-nowrap">
                    {isQualityLocked ? 'Locked' : q.sub}
                  </span>
                  <span className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
                    {q.time}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Custom Step Range Slider */}
          <AnimatePresence>
            {imageQuality === 'Custom' && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="p-4 bg-gray-50 dark:bg-[#232a33] border border-gray-200 dark:border-[#2e3640] rounded-xl space-y-2 mt-2"
              >
                <div className="flex items-center justify-between text-xs font-medium text-gray-700 dark:text-[#e6edf3]">
                  <span>Custom Steps Slider</span>
                  <span className="font-semibold text-emerald-700">{customSteps} steps</span>
                </div>
                <input 
                  type="range"
                  min={activeCapabilities.minSteps || activeStepProfile.minCustom || 1}
                  max={activeCapabilities.maxSteps || 50}
                  value={customSteps}
                  onChange={(e) => setCustomSteps(parseInt(e.target.value, 10))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
                <div className="flex justify-between text-[11px] text-gray-400">
                  <span>{activeCapabilities.minSteps || activeStepProfile.minCustom || 1} (Faster)</span>
                  <span>{activeCapabilities.maxSteps || 50} (Higher Quality)</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Section 5: Seed */}
        <div 
          id="sec-seed"
          className="space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-[#18181B] dark:text-[#9aa3af] uppercase tracking-wider flex items-center gap-2">
              <span className="material-symbols-rounded text-[16px] text-emerald-600">casino</span>
              <span>Generation Seed</span>
            </h3>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center p-1 bg-gray-100 dark:bg-[#232a33] border border-transparent dark:border-[#2e3640] rounded-lg shrink-0 select-none">
              <button
                type="button"
                onClick={() => {
                  setSeed(-1);
                  setSeedError(null);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                  seed === -1 || seed === '-1' || seed === ''
                    ? 'bg-white dark:bg-[#1a1f27] text-gray-900 dark:text-[#e6edf3] shadow-xs font-semibold'
                    : 'text-gray-500 dark:text-[#8b949e] hover:text-gray-900 dark:hover:text-[#e6edf3]'
                }`}
              >
                <Shuffle size={13} />
                <span>Random</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (seed === -1 || seed === '-1' || seed === '') {
                    setSeed(Math.floor(Math.random() * 2147483647));
                    setSeedError(null);
                  }
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                  seed !== -1 && seed !== '-1' && seed !== ''
                    ? 'bg-white dark:bg-[#1a1f27] text-gray-900 dark:text-[#e6edf3] shadow-xs font-semibold'
                    : 'text-gray-500 dark:text-[#8b949e] hover:text-gray-900 dark:hover:text-[#e6edf3]'
                }`}
              >
                <Lock size={13} />
                <span>Fixed Seed</span>
              </button>
            </div>

            {seed !== -1 && seed !== '-1' && seed !== '' && (
              <div className="flex-1 flex items-center gap-2">
                <div className="relative flex-1">
                  <input 
                    type="number"
                    value={seed}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '') {
                        setSeed('');
                        setSeedError('Please enter a valid seed number.');
                      } else {
                        const parsed = parseInt(val, 10);
                        if (isNaN(parsed) || parsed < 0 || parsed > 2147483647) {
                          setSeedError('Seed must be an integer between 0 and 2,147,483,647.');
                        } else {
                          setSeedError(null);
                          setSeed(parsed);
                        }
                      }
                    }}
                    placeholder="Enter integer seed"
                    className="w-full pl-3 pr-16 py-2 bg-white dark:bg-[#232a33] border border-gray-200 dark:border-[#2e3640] rounded-lg text-xs outline-none focus:border-emerald-500 text-gray-900 dark:text-[#e6edf3] placeholder-gray-400 dark:placeholder-gray-500 transition-colors"
                  />
                  <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSeed(Math.floor(Math.random() * 2147483647));
                        setSeedError(null);
                      }}
                      className="p-1.5 hover:bg-gray-100 text-gray-500 hover:text-emerald-600 rounded-md cursor-pointer transition-colors"
                      title="Roll new seed"
                    >
                      <Shuffle size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(String(seed));
                        setCopiedSeed(true);
                        setTimeout(() => setCopiedSeed(false), 2000);
                      }}
                      className="p-1.5 hover:bg-gray-100 text-gray-500 hover:text-emerald-600 rounded-md cursor-pointer transition-colors"
                      title="Copy seed"
                    >
                      {copiedSeed ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
          {seedError && (
            <p className="text-xs text-red-600 font-medium">{seedError}</p>
          )}
          <p className="text-xs text-gray-500 dark:text-[#8b949e] leading-relaxed">
            {seed === -1 || seed === '-1' || seed === '' 
              ? 'Generates diverse outputs on each generation using a unique random seed.'
              : 'A fixed seed locks initial noise, producing reproducible compositions across identical prompts.'}
          </p>
        </div>

        {/* Section 6: Negative Prompt (Plain chips without '+', no 'QUICK ADD:' label) */}
        <div 
          id="sec-negative"
          className="space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-[#18181B] dark:text-[#9aa3af] uppercase tracking-wider flex items-center gap-2">
              <span className="material-symbols-rounded text-[16px] text-emerald-600">block</span>
              <span>Negative</span>
            </h3>
            {negativePrompt && (
              <button 
                type="button" 
                onClick={() => setNegativePrompt("")} 
                className="text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer transition-colors"
              >
                Clear all
              </button>
            )}
          </div>

          {!supportsNegativePrompt && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 leading-relaxed">
              The active model does not support negative prompts. Prompts entered here will be ignored during generation.
            </div>
          )}

          {activeNegativeTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {activeNegativeTags.map(tag => (
                <span 
                  key={tag}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 text-xs font-medium border border-emerald-200 dark:border-emerald-500/30 select-none"
                >
                  <span>{tag}</span>
                  <button 
                    type="button" 
                    onClick={() => handleRemoveNegativeTag(tag)}
                    className="w-3.5 h-3.5 flex items-center justify-center rounded-full hover:bg-emerald-200/80 text-emerald-700 cursor-pointer"
                    title={`Remove "${tag}"`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="relative">
            <textarea
              value={negativePrompt}
              maxLength={300}
              onChange={(e) => setNegativePrompt(e.target.value)}
              placeholder="Describe what to avoid…"
              className="w-full p-3 pb-6 bg-white dark:bg-[#232a33] border border-gray-200 dark:border-[#2e3640] rounded-xl text-xs outline-none focus:border-emerald-500 text-gray-900 dark:text-[#e6edf3] placeholder-gray-400 dark:placeholder-gray-500 transition-colors resize-none h-20 leading-relaxed"
            />
            <span 
              style={{ position: 'absolute', bottom: '8px', right: '12px', pointerEvents: 'none' }}
              className="text-xs font-normal text-gray-400 dark:text-[#8b949e] select-none"
            >
              {negativePrompt.length} / 300
            </span>
          </div>

          {/* Plain chips without '+' and without 'QUICK ADD:' label */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {["blurry", "watermark", "extra fingers", "low quality", "deformed", "bad anatomy"].map(tag => {
              const isAdded = activeNegativeTags.some(t => t.toLowerCase() === tag.toLowerCase());
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    if (isAdded) {
                      handleRemoveNegativeTag(tag);
                    } else {
                      handleAddNegativeTag(tag);
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer select-none ${
                    isAdded
                      ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 border-emerald-300 dark:border-emerald-500/40 font-semibold'
                      : 'bg-gray-100 dark:bg-[#232a33] hover:bg-emerald-50 dark:hover:bg-emerald-500/10 hover:text-emerald-700 dark:hover:text-emerald-400 text-gray-600 dark:text-[#8b949e] border-gray-200 dark:border-[#2e3640]'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
