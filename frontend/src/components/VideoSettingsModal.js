import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Bookmark,
  ChevronDown,
  Check,
  RotateCcw,
  Lock,
  Film,
  Maximize2,
  Monitor,
  Clock,
  Smartphone,
  Square,
  Zap
} from 'lucide-react';

export const VIDEO_SUB_NAV_ITEMS = [
  { id: 'sec-video-model', label: 'Model', icon: Film },
  { id: 'sec-video-canvas', label: 'Canvas', icon: Maximize2 },
  { id: 'sec-video-resolution', label: 'Resolution', icon: Monitor },
  { id: 'sec-video-duration', label: 'Duration', icon: Clock },
];

export const BUILTIN_VIDEO_PRESETS = [
  { id: 'cinematic', name: 'Cinematic Widescreen', desc: '16:9 · 720p · 5s for YouTube & films', icon: Film, ratio: '16:9', resolution: '720p', duration: '5s' },
  { id: 'social_reel', name: 'Social Reel / Shorts', desc: '9:16 · 720p · 5s for TikTok & Reels', icon: Smartphone, ratio: '9:16', resolution: '720p', duration: '5s' },
  { id: 'square_clip', name: 'Square Feed Clip', desc: '1:1 · 480p · 4s for Instagram feed', icon: Square, ratio: '1:1', resolution: '480p', duration: '4s' },
  { id: 'fast_preview', name: 'Quick Preview', desc: 'Fast generation with shorter duration', icon: Zap, ratio: '16:9', resolution: '480p', duration: '2s' },
];

export const VIDEO_RATIO_PREVIEWS = [
  { id: '16:9', name: '16:9', label: '16:9', iconW: 18, iconH: 10 },
  { id: '9:16', name: '9:16', label: '9:16', iconW: 10, iconH: 18 },
  { id: '1:1', name: '1:1', label: '1:1', iconW: 14, iconH: 14 },
];

export const VIDEO_RESOLUTION_DETAILS = [
  { id: '480p', name: '480p', dims: (r) => r === '9:16' ? '480×854' : r === '1:1' ? '480×480' : '854×480' },
  { id: '540p', name: '540p', dims: (r) => r === '9:16' ? '540×960' : r === '1:1' ? '540×540' : '960×540' },
  { id: '576p', name: '576p', dims: (r) => r === '9:16' ? '576×1024' : r === '1:1' ? '576×576' : '1024×576' },
  { id: '720p', name: '720p', dims: (r) => r === '9:16' ? '720×1280' : r === '1:1' ? '720×720' : '1280×720' },
  { id: '1080p', name: '1080p', dims: (r) => r === '9:16' ? '1080×1920' : r === '1:1' ? '1080×1080' : '1920×1080' },
];

export const VIDEO_DURATION_DETAILS = [
  { id: '2s', label: 'Preview' },
  { id: '4s', label: 'Standard' },
  { id: '5s', label: 'Cinematic' },
  { id: '6s', label: 'Smooth' },
  { id: '10s', label: 'Extended' },
];

export default function VideoSettingsModal({
  isOpen,
  isVideoSettingsOpen,
  onClose,
  setIsVideoSettingsOpen,
  hasGpu = false,
  models = [],
  selectedModel,
  selectedVideoModel,
  onModelChange,
  handleVideoModelChange,
  aspectRatio = '16:9',
  videoAspectRatio,
  onRatioChange,
  handleVideoRatioChange,
  resolution = '720p',
  videoResolution,
  onResolutionChange,
  handleVideoResolutionChange,
  duration = '4s',
  videoDuration,
  onDurationChange,
  handleVideoDurationChange,
  capabilities = {},
  allowedRatios: propAllowedRatios,
  allowedResolutions: propAllowedResolutions,
  allowedDurations: propAllowedDurations,
  modelSupportedRatios: propModelSupportedRatios = [],
  modelSupportedResolutions: propModelSupportedResolutions = [],
  modelSupportedDurations: propModelSupportedDurations = [],
  activeVideoModel: propActiveVideoModel,
  onResetDefaults,
  handleResetVideoDefaults,
  onApplyPreset,
  handleApplyVideoPreset
}) {
  const visible = Boolean(isOpen ?? isVideoSettingsOpen);
  const handleClose = useCallback(() => {
    if (onClose) onClose();
    else if (setIsVideoSettingsOpen) setIsVideoSettingsOpen(false);
  }, [onClose, setIsVideoSettingsOpen]);

  const cloudFallbackModel = models.find(m => m.isCloud || m.is_cloud) || models.find(m => !(m.requiresGpu || m.requires_gpu));
  const activeModelId = selectedModel || selectedVideoModel || (hasGpu ? 'ltx-video' : (cloudFallbackModel?.id || 'ltx-video'));
  const activeRatio = aspectRatio || videoAspectRatio || '16:9';
  const activeRes = resolution || videoResolution || '720p';
  const activeDur = duration || videoDuration || '4s';

  const changeModel = onModelChange || handleVideoModelChange || (() => {});
  const changeRatio = onRatioChange || handleVideoRatioChange || (() => {});
  const changeResolution = onResolutionChange || handleVideoResolutionChange || (() => {});
  const changeDuration = onDurationChange || handleVideoDurationChange || (() => {});
  const resetDefaults = onResetDefaults || handleResetVideoDefaults || (() => {});
  const applyPreset = onApplyPreset || handleApplyVideoPreset || (() => {});

  const activeModel = propActiveVideoModel || models.find(m => m.id === activeModelId) || models[0];
  const activeModelIsCloud = Boolean(activeModel?.isCloud || activeModel?.is_cloud);
  const activeModelIsLocked = Boolean(
    activeModel && !activeModelIsCloud && (activeModel.requiresGpu || activeModel.requires_gpu) && !hasGpu
  );

  const allowedRatios = propAllowedRatios || new Set(['16:9', '9:16', '1:1']);
  const allowedResolutions = propAllowedResolutions || new Set(['480p', '720p', '1080p']);
  const allowedDurations = propAllowedDurations || new Set(['2s', '4s', '5s']);

  const [activeVideoSubNavSection, setActiveVideoSubNavSection] = useState('sec-video-model');
  const [showVideoPresetsMenu, setShowVideoPresetsMenu] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [showUndoToast, setShowUndoToast] = useState(false);
  const [unsavedChangesCount, setUnsavedChangesCount] = useState(0);

  // Refs for tracking changes and undo
  const modalSnapshotRef = useRef(null);
  const undoSettingsRef = useRef(null);
  const undoToastTimerRef = useRef(null);

  // Track initial snapshot on open
  useEffect(() => {
    if (visible) {
      modalSnapshotRef.current = {
        modelId: activeModelId,
        aspectRatio: activeRatio,
        resolution: activeRes,
        duration: activeDur
      };
      setUnsavedChangesCount(0);
      setShowUndoToast(false);
      setShowDiscardConfirm(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Compute unsaved changes count
  useEffect(() => {
    if (!visible || !modalSnapshotRef.current) return;
    const snap = modalSnapshotRef.current;
    let count = 0;
    if (snap.modelId !== activeModelId) count++;
    if (snap.aspectRatio !== activeRatio) count++;
    if (snap.resolution !== activeRes) count++;
    if (snap.duration !== activeDur) count++;
    setUnsavedChangesCount(count);
  }, [visible, activeModelId, activeRatio, activeRes, activeDur]);

  // Cleanup undo timer
  useEffect(() => {
    return () => {
      if (undoToastTimerRef.current) clearTimeout(undoToastTimerRef.current);
    };
  }, []);

  const handleApplySettings = () => {
    modalSnapshotRef.current = {
      modelId: activeModelId,
      aspectRatio: activeRatio,
      resolution: activeRes,
      duration: activeDur
    };
    setUnsavedChangesCount(0);
    handleClose();
  };

  const requestCloseModal = () => {
    if (unsavedChangesCount > 0) {
      setShowDiscardConfirm(true);
    } else {
      handleClose();
    }
  };

  const handleConfirmDiscard = () => {
    if (modalSnapshotRef.current) {
      const s = modalSnapshotRef.current;
      changeModel(s.modelId);
      changeRatio(s.aspectRatio);
      changeResolution(s.resolution);
      changeDuration(s.duration);
    }
    setUnsavedChangesCount(0);
    setShowDiscardConfirm(false);
    handleClose();
  };

  const handleResetToDefault = () => {
    // 1. Store snapshot for undo
    undoSettingsRef.current = {
      modelId: activeModelId,
      aspectRatio: activeRatio,
      resolution: activeRes,
      duration: activeDur
    };

    // 2. Apply defaults
    resetDefaults();

    // 3. Trigger 5-second auto-dismissing toast
    setShowUndoToast(true);
    if (undoToastTimerRef.current) clearTimeout(undoToastTimerRef.current);
    undoToastTimerRef.current = setTimeout(() => {
      setShowUndoToast(false);
    }, 5000);
  };

  const handleUndoReset = () => {
    if (undoSettingsRef.current) {
      const u = undoSettingsRef.current;
      changeModel(u.modelId);
      changeRatio(u.aspectRatio);
      changeResolution(u.resolution);
      changeDuration(u.duration);
      setShowUndoToast(false);
      if (undoToastTimerRef.current) {
        clearTimeout(undoToastTimerRef.current);
        undoToastTimerRef.current = null;
      }
    }
  };

  // Keyboard shortcut listener: Close on Esc, Apply on Ctrl+Enter
  useEffect(() => {
    if (!visible) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (showDiscardConfirm) {
          setShowDiscardConfirm(false);
        } else if (unsavedChangesCount > 0) {
          setShowDiscardConfirm(true);
        } else {
          handleClose();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (unsavedChangesCount > 0) {
          handleApplySettings();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, unsavedChangesCount, showDiscardConfirm, handleClose]);

  const jumpToVideoSection = (sectionId) => {
    setActiveVideoSubNavSection(sectionId);
    const el = document.getElementById(sectionId);
    const container = document.getElementById('video-controls-scroll-pane');
    if (el && container) {
      const topOffset = el.offsetTop - container.offsetTop - 12;
      container.scrollTo({ top: Math.max(0, topOffset), behavior: 'smooth' });
    }
  };

  return (
    <AnimatePresence>
      {visible && (
        <div 
          className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              requestCloseModal();
            }
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="video-settings-dialog-title"
            className="bg-white dark:bg-[#11151f] w-[960px] max-w-[calc(100vw-32px)] h-[min(760px,85dvh)] max-h-[85dvh] rounded-[22px] border border-slate-200/80 dark:border-slate-800 flex flex-col relative overflow-hidden text-gray-900 dark:text-[#e6edf3] shadow-[0_28px_90px_-20px_rgba(15,23,42,0.45)]"
          >
            {/* Minimalist Header: Video settings · model pill · Presets · × */}
            <div className="p-4 px-6 border-b border-gray-200 dark:border-[#2a3038] flex items-center justify-between bg-white dark:bg-[#1a1f27] sticky top-0 z-20 shrink-0">
              <div className="flex items-center gap-3">
                <h2 id="video-settings-dialog-title" className="text-base font-semibold text-gray-900 dark:text-[#e6edf3] leading-tight">
                  Video settings
                </h2>

                {activeModel && (
                  <button
                    type="button"
                    onClick={() => jumpToVideoSection('sec-video-model')}
                    title="Active video model — click to jump to Model Selector"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-gray-200 dark:border-[#2e3640] transition-colors cursor-pointer select-none"
                  >
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${activeModelIsLocked ? 'bg-amber-500' : 'bg-emerald-500'}`}></span>
                    <span>{activeModel.name?.replace(/\s*\([^)]*\)/g, '').trim()}</span>
                    {activeModelIsLocked && (
                      <span className="text-[10px] font-medium text-amber-700 dark:text-amber-300">· GPU Required</span>
                    )}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {/* Presets Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowVideoPresetsMenu(!showVideoPresetsMenu)}
                    className="px-3 py-1.5 bg-gray-50 dark:bg-[#232a33] hover:bg-gray-100 dark:hover:bg-[#2e3640] border border-gray-200 dark:border-[#2e3640] rounded-lg text-xs font-medium text-gray-700 dark:text-[#e6edf3] flex items-center gap-1.5 transition-colors cursor-pointer select-none"
                  >
                    <Bookmark size={14} className="text-emerald-600" />
                    <span>Presets</span>
                    <ChevronDown size={14} className="text-gray-400" />
                  </button>

                  {showVideoPresetsMenu && (
                    <>
                      <div 
                        className="fixed inset-0 z-40" 
                        onClick={() => setShowVideoPresetsMenu(false)}
                      />
                      <div className="absolute right-0 top-full mt-2 w-72 bg-white dark:bg-[#1a1f27] rounded-xl border border-gray-200 dark:border-[#2e3640] shadow-xl py-2 z-50 max-h-[min(520px,calc(85dvh-120px))] overflow-y-auto modal-custom-scroll">
                        <div className="px-3 py-1 text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                          Video Presets
                        </div>
                        {BUILTIN_VIDEO_PRESETS.map(p => {
                          const IconComponent = p.icon || Film;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                applyPreset(p);
                                setShowVideoPresetsMenu(false);
                              }}
                              className="w-full px-3 py-2 text-left hover:bg-emerald-50/50 dark:hover:bg-emerald-500/10 flex items-center gap-2.5 transition-colors cursor-pointer group"
                            >
                              <div className="w-7 h-7 rounded-lg bg-gray-50 dark:bg-[#232a33] text-gray-500 dark:text-gray-400 flex items-center justify-center shrink-0 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 group-hover:bg-emerald-50 dark:group-hover:bg-emerald-500/15 transition-colors">
                                <IconComponent size={15} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="text-xs font-medium text-gray-900 dark:text-[#e6edf3] leading-tight">{p.name}</div>
                                <div className="text-[11px] text-gray-500 dark:text-[#8b949e] truncate">{p.desc}</div>
                              </div>
                            </button>
                          );
                        })}
                        <div className="border-t border-gray-100 dark:border-[#2e3640] my-1"></div>
                        {/* Neutral gray non-destructive reset */}
                        <button
                          type="button"
                          onClick={() => {
                            handleResetToDefault();
                            setShowVideoPresetsMenu(false);
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-gray-100 dark:hover:bg-[#232a33] flex items-center gap-2 text-xs font-medium text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer"
                        >
                          <RotateCcw size={14} className="text-gray-400" />
                          <span>Reset to Default</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* Close Button */}
                <button 
                  type="button" 
                  onClick={requestCloseModal} 
                  className="w-8 h-8 rounded-lg text-gray-400 dark:text-[#8b949e] hover:text-gray-700 dark:hover:text-[#e6edf3] hover:bg-gray-100 dark:hover:bg-[#232a33] transition-colors cursor-pointer flex items-center justify-center select-none"
                  title="Close (Esc)"
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Body: Two-Column Layout */}
            <div className="flex-1 flex overflow-hidden min-h-0">
              {/* Left Vertical Sub-Nav (210px wide, matching image settings) */}
              <div className="w-[210px] shrink-0 border-r border-gray-200 dark:border-[#2e3640] p-3 bg-gray-50/60 dark:bg-[#14181f] flex flex-col justify-between hidden sm:flex select-none">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-gray-400 dark:text-[#9aa3af] uppercase tracking-wider px-2.5 py-1">
                    Sections
                  </div>
                  {VIDEO_SUB_NAV_ITEMS.map((item) => {
                    const isActive = activeVideoSubNavSection === item.id;
                    const IconComponent = item.icon;
                    const metaVal = item.id === 'sec-video-model'
                      ? activeModel?.name?.replace(/\s*\([^)]*\)/g, '').trim()
                      : item.id === 'sec-video-canvas'
                        ? activeRatio
                        : item.id === 'sec-video-resolution'
                          ? activeRes
                          : activeDur;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => jumpToVideoSection(item.id)}
                        className={`w-full px-2.5 py-2 rounded-xl text-left text-xs font-medium transition-colors cursor-pointer flex items-center justify-between box-border ${
                          isActive
                            ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30 font-semibold'
                            : 'text-gray-600 dark:text-[#8b949e] hover:bg-gray-100 dark:hover:bg-[#232a33] hover:text-gray-900 dark:hover:text-[#e6edf3] border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <IconComponent size={15} className={isActive ? 'text-emerald-700' : 'text-gray-400'} />
                          <span>{item.label}</span>
                        </div>
                        <span className={`text-[11px] font-normal truncate max-w-[70px] ${
                          isActive ? 'text-emerald-700' : 'text-gray-400'
                        }`}>
                          {metaVal || ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Scrollable Content Pane */}
              <div 
                id="video-controls-scroll-pane"
                className="flex-1 overflow-y-auto p-6 pb-8 space-y-6 modal-custom-scroll min-h-0 bg-white dark:bg-[#1a1f27]"
                style={{ boxSizing: 'border-box' }}
              >
                {/* Mobile Horizontal Sub-Nav */}
                <div className="flex sm:hidden overflow-x-auto gap-1.5 pb-2 border-b border-gray-100 modal-custom-scroll select-none shrink-0">
                  {VIDEO_SUB_NAV_ITEMS.map(item => {
                    const IconComponent = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => jumpToVideoSection(item.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap flex items-center gap-1.5 transition-all ${
                          activeVideoSubNavSection === item.id
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                      >
                        <IconComponent size={13} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Section 1: Model Selector */}
                <div id="sec-video-model" className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-gray-900 dark:text-[#9aa3af] uppercase tracking-wider">
                      Model Selector
                    </h3>
                  </div>

                  {/* Spacious 2-column model cards: full titles, provider tag, 2-line descriptions */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {models.map((model) => {
                      const isSelected = activeModelId === model.id;
                      const isCloudModel = Boolean(model.isCloud || model.is_cloud);
                      const isLocked = typeof model.compatible === 'boolean'
                        ? !model.compatible
                        : !isCloudModel && Boolean((model.requiresGpu || model.requires_gpu) && !hasGpu);
                      const lockReason = model.lock_reason || 'Requires a dedicated GPU (CUDA / MPS)';

                      return (
                        <button
                          key={model.id}
                          type="button"
                          disabled={isLocked}
                          title={isLocked ? lockReason : model.name}
                          onClick={() => {
                            if (!isLocked) {
                              changeModel(model.id);
                            }
                          }}
                          className={`relative p-3.5 rounded-xl border text-left flex flex-col gap-2 transition-colors duration-150 box-border min-h-[118px] ${
                            isSelected
                              ? 'border-emerald-500 bg-emerald-50/30 shadow-xs'
                              : isLocked
                                ? 'border-gray-200 dark:border-[#2e3640] bg-gray-50/60 dark:bg-[#171c24] opacity-55 cursor-not-allowed'
                                : 'border-gray-200 dark:border-[#2e3640] bg-white dark:bg-[#1c222b] hover:border-gray-300 dark:hover:border-[#3a4452] cursor-pointer'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 w-full">
                            <span className={`font-semibold text-[13px] leading-snug text-left ${
                              isSelected ? 'text-emerald-900 dark:text-emerald-300' : 'text-gray-900 dark:text-[#e6edf3]'
                            }`}>
                              {model.name}
                            </span>
                            {isSelected ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800 px-1.5 py-0.5 rounded-full shrink-0">
                                <Check size={10} strokeWidth={3} /> Selected
                              </span>
                            ) : isLocked ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200/80 dark:border-rose-800 px-1.5 py-0.5 rounded-full shrink-0 whitespace-nowrap">
                                <Lock size={10} /> GPU Required
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800 px-1.5 py-0.5 rounded-full shrink-0">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Ready
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 text-[11px] min-w-0">
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border font-medium shrink-0 ${
                              isCloudModel
                                ? 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 border-sky-200/80 dark:border-sky-800'
                                : 'text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/50 border-violet-200/80 dark:border-violet-800'
                            }`}>
                              {isCloudModel ? 'Cloud API' : 'Local GPU'}
                            </span>
                            <span className="text-gray-400">·</span>
                            <span className="text-gray-500 dark:text-[#8b949e] truncate">{model.provider} · {model.parameters}</span>
                          </div>

                          <p className="text-xs text-gray-500 dark:text-[#8b949e] line-clamp-2 leading-relaxed text-left">
                            {model.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Section 2: Canvas Aspect Ratio (Compact Segmented Buttons) */}
                <div id="sec-video-canvas" className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-gray-900 dark:text-[#9aa3af] uppercase tracking-wider">
                      Canvas Ratio
                    </h3>
                  </div>

                  {/* Segmented Row of 16:9 · 9:16 · 1:1 Buttons */}
                  <div className="flex items-center gap-1.5 p-1 bg-gray-100/80 dark:bg-[#14181f] border border-transparent dark:border-[#2e3640] rounded-xl select-none">
                    {VIDEO_RATIO_PREVIEWS.map((r) => {
                      const isSelected = activeRatio === r.id;
                      const isAllowed = allowedRatios.has(r.id);

                      return (
                        <button
                          key={r.id}
                          type="button"
                          disabled={!isAllowed}
                          title={!isAllowed ? `Not supported by ${activeModel?.name}` : r.label}
                          onClick={() => {
                            if (isAllowed) changeRatio(r.id);
                          }}
                          className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium transition-all flex items-center justify-center gap-2 cursor-pointer select-none ${
                            isSelected
                              ? 'bg-white dark:bg-[#232a33] text-gray-900 dark:text-[#e6edf3] shadow-xs font-semibold'
                              : !isAllowed
                                ? 'opacity-40 cursor-not-allowed text-gray-400 dark:text-gray-500'
                                : 'text-gray-600 dark:text-[#8b949e] hover:text-gray-900 dark:hover:text-[#e6edf3]'
                          }`}
                        >
                          <svg width={r.iconW} height={r.iconH} viewBox={`0 0 ${r.iconW} ${r.iconH}`} className="shrink-0 pointer-events-none">
                            <rect
                              x="0.5"
                              y="0.5"
                              width={r.iconW - 1}
                              height={r.iconH - 1}
                              rx="2"
                              fill={isSelected ? '#10b981' : 'none'}
                              fillOpacity={isSelected ? '0.15' : '0'}
                              stroke={isSelected ? '#059669' : '#9ca3af'}
                              strokeWidth="1.2"
                            />
                          </svg>
                          <span>{r.label}</span>
                          {!isAllowed && <Lock size={11} className="text-gray-400" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Section 3: Resolution (Clean Cards: Value + Dimensions line) */}
                <div id="sec-video-resolution" className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-gray-900 dark:text-[#9aa3af] uppercase tracking-wider">
                      Resolution
                    </h3>
                  </div>

                  {/* Resolution Cards Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {VIDEO_RESOLUTION_DETAILS.map((resItem) => {
                      const isSelected = activeRes === resItem.id;
                      const isAllowed = allowedResolutions.has(resItem.id);

                      return (
                        <button
                          key={resItem.id}
                          type="button"
                          disabled={!isAllowed}
                          title={!isAllowed ? `Not supported by ${activeModel?.name} at ${activeRatio}` : resItem.name}
                          onClick={() => {
                            if (isAllowed) changeResolution(resItem.id);
                          }}
                          className={`relative p-3 rounded-xl border text-center flex flex-col items-center justify-center transition-colors duration-150 min-h-[70px] box-border ${
                            isSelected
                              ? 'border-emerald-500 bg-emerald-50/20 dark:bg-emerald-500/10 shadow-xs'
                              : !isAllowed
                                ? 'border-gray-200 dark:border-[#2e3640] bg-gray-50/60 dark:bg-[#14181f] opacity-40 cursor-not-allowed'
                                : 'border-gray-200 dark:border-[#2e3640] bg-white dark:bg-[#1c222b] hover:border-gray-300 dark:hover:border-[#3a4452] cursor-pointer'
                          }`}
                        >
                          {isSelected && isAllowed && (
                            <div className="absolute top-2 right-2 w-3.5 h-3.5 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                              <Check size={9} strokeWidth={3} />
                            </div>
                          )}
                          {!isAllowed && (
                            <div className="absolute top-2 right-2 text-gray-400">
                              <Lock size={12} />
                            </div>
                          )}

                          <span className={`font-semibold text-sm leading-tight ${isSelected ? 'text-emerald-900 dark:text-emerald-300' : 'text-gray-900 dark:text-[#e6edf3]'}`}>
                            {resItem.name}
                          </span>
                          <span className="text-[11px] text-gray-400 dark:text-[#8b949e] mt-1 select-none">
                            {resItem.dims(activeRatio)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Section 4: Duration (Clean Cards: Value + Subtitle line) */}
                <div id="sec-video-duration" className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-gray-900 dark:text-[#9aa3af] uppercase tracking-wider">
                      Duration
                    </h3>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400">
                      Supported: {Array.from(allowedDurations).join(', ')}
                    </span>
                  </div>

                  {/* Duration Cards Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {VIDEO_DURATION_DETAILS.filter((d) => allowedDurations.has(d.id)).map((durItem) => {
                      const isSelected = activeDur === durItem.id;
                      const isAllowed = allowedDurations.has(durItem.id);

                      return (
                        <button
                          key={durItem.id}
                          type="button"
                          disabled={!isAllowed}
                          title={!isAllowed ? `Not supported by ${activeModel?.name} at ${activeRatio}` : durItem.id}
                          onClick={() => {
                            if (isAllowed) changeDuration(durItem.id);
                          }}
                          className={`relative p-3 rounded-xl border text-center flex flex-col items-center justify-center transition-colors duration-150 min-h-[70px] box-border ${
                            isSelected
                              ? 'border-emerald-500 bg-emerald-50/20 dark:bg-emerald-500/10 shadow-xs'
                              : !isAllowed
                                ? 'border-gray-200 dark:border-[#2e3640] bg-gray-50/60 dark:bg-[#14181f] opacity-40 cursor-not-allowed'
                                : 'border-gray-200 dark:border-[#2e3640] bg-white dark:bg-[#1c222b] hover:border-gray-300 dark:hover:border-[#3a4452] cursor-pointer'
                          }`}
                        >
                          {isSelected && isAllowed && (
                            <div className="absolute top-2 right-2 w-3.5 h-3.5 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                              <Check size={9} strokeWidth={3} />
                            </div>
                          )}
                          {!isAllowed && (
                            <div className="absolute top-2 right-2 text-gray-400">
                              <Lock size={12} />
                            </div>
                          )}

                          <span className={`font-semibold text-base leading-tight ${isSelected ? 'text-emerald-900 dark:text-emerald-300' : 'text-gray-900 dark:text-[#e6edf3]'}`}>
                            {durItem.id}
                          </span>
                          <span className="text-[11px] text-gray-400 dark:text-[#8b949e] mt-1 select-none">
                            {durItem.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Sticky Footer: Reset (Left) · Shortcut Hint / Undo Toast (Center) · Primary Apply (Right) */}
            <div className="sticky bottom-0 bg-white dark:bg-[#14181f] border-t border-gray-200 dark:border-[#2a3038] px-6 py-3 flex justify-between items-center z-20 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={handleResetToDefault}
                  className="text-xs font-medium text-gray-500 dark:text-[#8b949e] hover:text-gray-800 dark:hover:text-[#e6edf3] transition-colors flex items-center gap-1.5 cursor-pointer select-none shrink-0"
                >
                  <RotateCcw size={13} />
                  <span>Reset</span>
                </button>
                {activeModelIsLocked && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800 whitespace-nowrap">
                    <Lock size={11} />
                    GPU Required — choose a Cloud model
                  </span>
                )}
              </div>

              {/* Anchored Inside Footer: Inline Undo Toast or Shortcut Hint */}
              <div className="flex items-center justify-center">
                {showUndoToast ? (
                  <div className="flex items-center gap-2 px-3 py-1 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 rounded-lg text-xs font-medium select-none animate-in fade-in duration-150">
                    <RotateCcw size={12} className="text-amber-600 dark:text-amber-400" />
                    <span>Settings reset to defaults</span>
                    <span className="text-amber-300 dark:text-amber-700">·</span>
                    <button
                      type="button"
                      onClick={handleUndoReset}
                      className="text-amber-800 dark:text-amber-200 hover:text-amber-950 dark:hover:text-white font-semibold underline underline-offset-2 cursor-pointer"
                    >
                      Undo
                    </button>
                  </div>
                ) : (
                  <span className="hidden sm:inline text-[11px] text-gray-400 dark:text-[#8b949e] select-none font-normal">
                    Esc to close · Ctrl+Enter to apply
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                {/* Single Primary Apply Button (Disabled when unchanged) */}
                {unsavedChangesCount > 0 ? (
                  <button 
                    type="button"
                    onClick={handleApplySettings} 
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors flex items-center gap-1.5 select-none shrink-0 cursor-pointer shadow-xs"
                  >
                    <Check size={14} />
                    <span>Apply ({unsavedChangesCount})</span>
                  </button>
                ) : (
                  <button 
                    type="button" 
                    disabled={true}
                    className="px-4 py-2 rounded-xl text-xs font-medium border border-gray-200 dark:border-[#2e3640] bg-gray-50 dark:bg-[#1c2128] text-gray-400 dark:text-gray-500 select-none flex items-center gap-1.5 cursor-not-allowed"
                  >
                    <span>Apply</span>
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* --- DISCARD CONFIRMATION DIALOG --- */}
      <AnimatePresence>
        {showDiscardConfirm && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-[70] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              className="bg-white dark:bg-[#1a1f27] rounded-2xl p-6 max-w-sm w-full border border-gray-200 dark:border-[#2e3640] shadow-xl text-left"
            >
              <div className="flex items-center gap-2 mb-2">
                <span className="material-symbols-rounded text-[20px] text-amber-500">warning</span>
                <h3 className="text-base font-semibold text-gray-900 dark:text-[#e6edf3]">Discard unsaved changes?</h3>
              </div>
              <p className="text-xs text-gray-500 dark:text-[#8b949e] leading-relaxed mb-5">
                You have {unsavedChangesCount} unsaved change{unsavedChangesCount > 1 ? 's' : ''}. Closing now will revert your draft settings.
              </p>
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowDiscardConfirm(false)}
                  className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-[#2e3640] text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#232a33] text-xs font-medium transition-colors cursor-pointer"
                >
                  Keep editing
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDiscard}
                  className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium transition-colors cursor-pointer shadow-xs"
                >
                  Discard changes
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AnimatePresence>
  );
}
