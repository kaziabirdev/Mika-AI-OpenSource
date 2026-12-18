import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Bookmark,
  ChevronDown,
  Check,
  RotateCcw,
  ArrowLeft,
  Search,
  Download,
  Lock,
  Cpu,
  Trash2,
  Sliders,
  Layers,
  Key,
  Sparkles
} from 'lucide-react';
import { BUILTIN_PRESETS, VERIFIED_MODEL_SPECS } from '../constants/models';
import {
  isRatioOptionAllowed,
  isResolutionOptionAllowed,
  getClosestSupportedResolution,
  getTierFullName
} from '../utils/modelCapabilities';

import ImageControlsTab from './image-settings/ImageControlsTab';
import ImageModelManagerTab from './image-settings/ImageModelManagerTab';
import LoraManagerTab from './image-settings/LoraManagerTab';
import HfTokenTab from './image-settings/HfTokenTab';

export { getModelLettermarkAvatar, getModelAvatar } from './image-settings/imageModelHelpers';

export default function ImageSettingsModal({
  // Modal visibility
  isOpen,
  isImageSettingsOpen: propIsImageSettingsOpen,
  onClose,
  setIsImageSettingsOpen: propSetIsImageSettingsOpen,
  initialSettingsTab = 'controls',

  // Settings & Setters
  aspectRatio = 'Square',
  setAspectRatio = () => {},
  outputResolution = 'Medium (768px)',
  setOutputResolution = () => {},
  imageStyle = 'Auto',
  setImageStyle = () => {},
  imageQuality = 'Balanced',
  setImageQuality = () => {},
  customSteps = 25,
  setCustomSteps = () => {},
  negativePrompt = '',
  setNegativePrompt = () => {},
  seed = -1,
  setSeed = () => {},
  activeLoraId = 'none',
  setActiveLoraId = () => {},
  loraScale = 0.75,
  setLoraScale = () => {},

  // Model & Capabilities
  availableModels = [],
  setAvailableModels = () => {},
  activeModelId = 'sd-1-5',
  setActiveModelId = () => {},
  activeModel: propActiveModel,
  activeCapabilities: propActiveCapabilities,
  activeStepProfile: propActiveStepProfile,
  supportedRatios: propSupportedRatios,
  supportsNegativePrompt: propSupportsNegativePrompt,
  modelSwitchNotice = null,
  setModelSwitchNotice = () => {},

  // Model Manager actions
  modelLoading = false,
  handleSelectModel = () => {},
  downloadState = { active: false, percent: 0, speed: '', status: 'idle' },
  handleDownloadModel = () => {},
  handleCancelDownload = () => {},
  handleDeleteModel = () => {},
  isDeletingModel = false,
  inlineDeleteId: propInlineDeleteId = null,
  setInlineDeleteId: propSetInlineDeleteId = () => {},
  modelToDelete = null,
  setModelToDelete = () => {},
  modelErrorAlert = null,
  setModelErrorAlert = () => {},
  failedLogos = new Set(),
  setFailedLogos = () => {},
  fetchModels = () => {},

  // Custom Local Models Folder
  customModelsFolder = '',
  totalStorageUsed = '0.00 GB',
  isUploadingCustom = false,
  customUploadProgress = 0,
  handleUploadCustomModel = () => {},
  handleOpenModelsFolder = () => {},

  // LoRA Adapters
  availableLoras = [],
  isUploadingLora = false,
  loraUploadProgress = 0,
  handleUploadLora = () => {},
  handleOpenLorasFolder = () => {},
  fetchLoras = () => {},

  // Hugging Face Token
  hfToken = '',
  setHfToken = () => {},
  hasHfToken = false,
  hfTokenMasked = '',
  isSavingHfToken = false,
  hfTokenVisibility = false,
  setHfTokenVisibility = () => {},
  hfTokenStatusMsg = null,
  handleSaveHfToken = () => {},
  handleClearHfToken = () => {},

  // System & Hardware Profile
  systemInfo = null,
  hasGpu = false,

  // User Presets
  savedUserPresets = [],
  setSavedUserPresets = () => {},

  // Toast Notifications & Trigger Ref
  setShowSettingsToast = () => {},
  triggerButtonRef
}) {
  const isImageSettingsOpen = Boolean(isOpen ?? propIsImageSettingsOpen);
  const setIsImageSettingsOpen = propSetIsImageSettingsOpen || onClose || (() => {});

  // Flow State: 'settings' | 'models' (Option A: Replace, don't stack)
  const [currentView, setCurrentView] = useState('settings');
  const [activeSettingsTab, setActiveSettingsTab] = useState('controls'); // 'controls' | 'models' | 'loras' | 'hf'

  // Open the requested tab (e.g. HF Token) when launched from a gated-model CTA.
  useEffect(() => {
    if (isImageSettingsOpen && initialSettingsTab) {
      setActiveSettingsTab(initialSettingsTab);
      if (initialSettingsTab === 'hf') setCurrentView('settings');
    }
  }, [isImageSettingsOpen, initialSettingsTab]);

  // Derive active model and capabilities
  const activeModel = propActiveModel || availableModels.find(m => m.id === activeModelId) || availableModels.find(m => m.is_active) || availableModels[0];
  const activeCapabilities = propActiveCapabilities || (activeModel?.capabilities || {
    allowedResolutions: ['Small', 'Medium', 'Large'],
    allowedRatios: ['Square', 'Wide', 'Portrait'],
    maxSteps: 50,
    minSteps: 1
  });
  const activeStepProfile = propActiveStepProfile || {
    fast: 15,
    balanced: 25,
    ultra: 40,
    minCustom: 10,
    maxCustom: 50,
    type: 'Standard',
    badge: 'Standard'
  };
  const supportedRatios = propSupportedRatios || activeCapabilities.allowedRatios || ['Square', 'Wide', 'Portrait'];
  const supportsNegativePrompt = propSupportsNegativePrompt !== undefined ? propSupportsNegativePrompt : (activeStepProfile?.type !== 'Turbo');

  // Local Modal UI States
  const [showPresetsMenu, setShowPresetsMenu] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [showUndoToast, setShowUndoToast] = useState(false);
  const [unsavedChangesCount, setUnsavedChangesCount] = useState(0);

  // Model Selector local states (search, filter, inline delete)
  const [modelSearchQuery, setModelSearchQuery] = useState('');
  const [modelFilterType, setModelFilterType] = useState('all'); // 'all' | 'installed' | 'compatible'
  const [localInlineDeleteId, setLocalInlineDeleteId] = useState(null);

  // Refs
  const modalSnapshotRef = useRef(null);
  const undoSettingsRef = useRef(null);
  const undoToastTimerRef = useRef(null);

  // Close modal helper
  const handleCloseModal = useCallback(() => {
    setShowUndoToast(false);
    if (undoToastTimerRef.current) {
      clearTimeout(undoToastTimerRef.current);
      undoToastTimerRef.current = null;
    }
    if (onClose) onClose();
    else if (propSetIsImageSettingsOpen) propSetIsImageSettingsOpen(false);
    setShowDiscardConfirm(false);
    if (triggerButtonRef?.current) {
      triggerButtonRef.current.focus();
    }
  }, [onClose, propSetIsImageSettingsOpen, triggerButtonRef]);

  // Reset view to 'settings' whenever modal opens
  useEffect(() => {
    if (isImageSettingsOpen) {
      setCurrentView('settings');
      setShowUndoToast(false);
      modalSnapshotRef.current = {
        aspectRatio,
        outputResolution,
        imageStyle,
        imageQuality,
        customSteps,
        negativePrompt,
        seed,
        activeLoraId,
        loraScale
      };
      setUnsavedChangesCount(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isImageSettingsOpen]);

  // Dismiss undo toast immediately when modal closes or navigates between views
  useEffect(() => {
    if (!isImageSettingsOpen || currentView !== 'settings') {
      setShowUndoToast(false);
      if (undoToastTimerRef.current) {
        clearTimeout(undoToastTimerRef.current);
        undoToastTimerRef.current = null;
      }
    }
  }, [isImageSettingsOpen, currentView]);

  // Cleanup undo toast timer on unmount
  useEffect(() => {
    return () => {
      if (undoToastTimerRef.current) clearTimeout(undoToastTimerRef.current);
    };
  }, []);

  // Compute number of unsaved changes
  useEffect(() => {
    if (!isImageSettingsOpen || !modalSnapshotRef.current) return;
    const snap = modalSnapshotRef.current;
    let count = 0;
    if (snap.aspectRatio !== aspectRatio) count++;
    if (snap.outputResolution !== outputResolution) count++;
    if (snap.imageStyle !== imageStyle) count++;
    if (snap.imageQuality !== imageQuality) count++;
    if (snap.customSteps !== customSteps) count++;
    if (snap.negativePrompt !== negativePrompt) count++;
    if (snap.seed !== seed) count++;
    if (snap.activeLoraId !== activeLoraId) count++;
    if (snap.loraScale !== loraScale) count++;
    setUnsavedChangesCount(count);
  }, [isImageSettingsOpen, aspectRatio, outputResolution, imageStyle, imageQuality, customSteps, negativePrompt, seed, activeLoraId, loraScale]);

  // Settings & preset actions
  const handleApplySettings = () => {
    modalSnapshotRef.current = {
      aspectRatio,
      outputResolution,
      imageStyle,
      imageQuality,
      customSteps,
      negativePrompt,
      seed,
      activeLoraId,
      loraScale
    };
    setUnsavedChangesCount(0);
    setIsImageSettingsOpen(false);
    setShowSettingsToast(true);
    setTimeout(() => setShowSettingsToast(false), 2500);
    if (triggerButtonRef?.current) {
      triggerButtonRef.current.focus();
    }
  };

  const requestCloseModal = () => {
    if (unsavedChangesCount > 0) {
      setShowDiscardConfirm(true);
    } else {
      handleCloseModal();
    }
  };

  const handleConfirmDiscard = () => {
    if (modalSnapshotRef.current) {
      const s = modalSnapshotRef.current;
      setAspectRatio(s.aspectRatio);
      setOutputResolution(s.outputResolution);
      setImageStyle(s.imageStyle);
      setImageQuality(s.imageQuality);
      setCustomSteps(s.customSteps);
      setNegativePrompt(s.negativePrompt);
      setSeed(s.seed);
      setActiveLoraId(s.activeLoraId);
      setLoraScale(s.loraScale);
    }
    setUnsavedChangesCount(0);
    setShowDiscardConfirm(false);
    handleCloseModal();
  };

  const handleCancelDiscard = () => {
    setShowDiscardConfirm(false);
  };

  const handleResetToDefault = () => {
    // 1. Store pre-reset snapshot BEFORE overwriting state
    undoSettingsRef.current = {
      aspectRatio,
      outputResolution,
      imageStyle,
      imageQuality,
      customSteps,
      negativePrompt,
      seed,
      activeLoraId,
      loraScale
    };

    // 2. Apply defaults
    const defaultRatio = activeCapabilities.allowedRatios?.includes('Square') ? 'Square' : activeCapabilities.allowedRatios?.[0] || 'Square';
    const defaultRes = getClosestSupportedResolution('Medium', activeCapabilities.allowedResolutions || ['Medium']);
    setAspectRatio(defaultRatio);
    setOutputResolution(defaultRes);
    setImageStyle('Auto');
    setImageQuality('Balanced');
    setCustomSteps(Math.min(activeStepProfile.balanced || 25, activeCapabilities.maxSteps || 50));
    setNegativePrompt('');
    setSeed(-1);
    setActiveLoraId('none');
    setLoraScale(0.75);

    // 3. Show inline toast with 5s auto-dismiss
    setShowUndoToast(true);
    if (undoToastTimerRef.current) clearTimeout(undoToastTimerRef.current);
    undoToastTimerRef.current = setTimeout(() => {
      setShowUndoToast(false);
    }, 5000);
  };

  const handleUndoReset = () => {
    if (undoSettingsRef.current) {
      const u = undoSettingsRef.current;
      setAspectRatio(u.aspectRatio);
      setOutputResolution(u.outputResolution);
      setImageStyle(u.imageStyle);
      setImageQuality(u.imageQuality);
      setCustomSteps(u.customSteps);
      setNegativePrompt(u.negativePrompt);
      setSeed(u.seed);
      setActiveLoraId(u.activeLoraId);
      setLoraScale(u.loraScale);

      // Dismiss toast immediately on undo
      setShowUndoToast(false);
      if (undoToastTimerRef.current) {
        clearTimeout(undoToastTimerRef.current);
        undoToastTimerRef.current = null;
      }
    }
  };

  const handleApplyPreset = (preset) => {
    if (!preset || !preset.settings) return;
    const s = preset.settings;
    if (s.aspectRatio) {
      if (isRatioOptionAllowed(s.aspectRatio, activeCapabilities)) {
        setAspectRatio(s.aspectRatio);
      } else {
        setAspectRatio(activeCapabilities.allowedRatios?.[0] || 'Square');
      }
    }
    if (s.outputResolution) {
      if (isResolutionOptionAllowed(s.outputResolution, activeCapabilities)) {
        setOutputResolution(getTierFullName(s.outputResolution));
      } else {
        setOutputResolution(getClosestSupportedResolution(s.outputResolution, activeCapabilities.allowedResolutions));
      }
    }
    if (s.imageStyle) setImageStyle(s.imageStyle);
    if (s.imageQuality) setImageQuality(s.imageQuality);
    if (s.customSteps !== undefined) {
      const clamped = Math.min(Math.max(activeCapabilities.minSteps || 1, s.customSteps), activeCapabilities.maxSteps || 50);
      setCustomSteps(clamped);
    }
    if (s.negativePrompt !== undefined) setNegativePrompt(s.negativePrompt);
    if (s.seed !== undefined) setSeed(s.seed);
    setShowPresetsMenu(false);
  };

  const deletePreset = (presetId) => {
    setSavedUserPresets(prev => {
      const updated = prev.filter(p => p.id !== presetId);
      try {
        localStorage.setItem('mika_user_image_presets', JSON.stringify(updated));
        if (updated.length > 0) {
          localStorage.setItem('mika_user_image_preset', JSON.stringify(updated[0]));
        } else {
          localStorage.removeItem('mika_user_image_preset');
          localStorage.removeItem('mika_user_image_presets');
        }
      } catch (err) {}
      return updated;
    });
  };

  const handleSaveCurrentAsPreset = () => {
    const timestamp = Date.now();
    const presetIndex = savedUserPresets.length + 1;
    const newPreset = {
      id: `custom-preset-${timestamp}`,
      name: savedUserPresets.length === 0 ? 'My Custom Preset' : `Custom Preset ${presetIndex}`,
      icon: 'bookmark',
      desc: `${aspectRatio} · ${outputResolution.split(' ')[0]} · ${imageStyle}`,
      settings: {
        aspectRatio,
        outputResolution,
        imageStyle,
        imageQuality,
        customSteps,
        negativePrompt,
        seed
      }
    };
    const updated = [newPreset, ...savedUserPresets];
    setSavedUserPresets(updated);
    try {
      localStorage.setItem('mika_user_image_presets', JSON.stringify(updated));
      localStorage.setItem('mika_user_image_preset', JSON.stringify(newPreset));
    } catch (e) {}
    setShowPresetsMenu(false);
  };

  // Model lock / hardware checking helper
  const isModelLocked = (m) => {
    if (!m) return false;
    if (m.is_cloud || m.isCloud) return false;
    if (typeof m.compatible === 'boolean') return !m.compatible;
    if (m.is_custom) return false;
    if (m.requires_gpu && (!systemInfo || !systemInfo.has_gpu)) return true;
    if (Boolean(m.min_vram_gb && m.min_vram_gb > 0) && systemInfo?.vram_gb !== undefined && systemInfo.vram_gb < m.min_vram_gb) return true;
    return false;
  };

  // Filtered models for Model Selector view
  const filteredModels = availableModels.filter(m => {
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
    return true;
  }).sort((a, b) => {
    const aLocked = isModelLocked(a);
    const bLocked = isModelLocked(b);
    if (aLocked !== bLocked) return aLocked ? 1 : -1;
    if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
    if (a.downloaded !== b.downloaded) return a.downloaded ? -1 : 1;
    return 0;
  });

  // Keyboard shortcut listener
  useEffect(() => {
    if (!isImageSettingsOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (showDiscardConfirm) {
          setShowDiscardConfirm(false);
        } else if (currentView === 'models') {
          // If in models view, Esc returns to settings
          setCurrentView('settings');
        } else if (unsavedChangesCount > 0) {
          setShowDiscardConfirm(true);
        } else {
          handleCloseModal();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (currentView === 'settings' && unsavedChangesCount > 0) {
          handleApplySettings();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isImageSettingsOpen, currentView, unsavedChangesCount, showDiscardConfirm, handleCloseModal]);

  return (
    <>
      <AnimatePresence>
        {isImageSettingsOpen && (
          /* SINGLE OVERLAY - NEVER STACK TWO OVERLAYS */
          <div 
            className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                if (currentView === 'models') {
                  setCurrentView('settings');
                } else {
                  requestCloseModal();
                }
              }
            }}
          >
            {/* CROSSFADE BETWEEN SETTINGS AND MODELS IN THE EXACT SAME SPOT */}
            <AnimatePresence mode="wait">
              {currentView === 'settings' ? (
                /* --- VIEW 1: IMAGE SETTINGS DIALOG --- */
                <motion.div 
                  key="settings-view"
                  initial={{ opacity: 0, scale: 0.98 }} 
                  animate={{ opacity: 1, scale: 1 }} 
                  exit={{ opacity: 0, scale: 0.98 }} 
                  transition={{ duration: 0.15 }}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="image-settings-modal-title"
                  style={{
                    boxShadow: '0 20px 50px rgba(0,0,0,0.12)',
                    boxSizing: 'border-box'
                  }}
                  className="bg-white dark:bg-[#1a1f27] w-[960px] max-w-[calc(100vw-32px)] h-[min(760px,85dvh)] max-h-[85dvh] rounded-2xl border border-gray-200 dark:border-[#2e3640] flex flex-col relative overflow-hidden text-gray-900 dark:text-[#e6edf3]"
                >
                  {/* Minimalist Header: Image settings · model pill · Presets · × */}
                  <div className="p-4 px-6 border-b border-gray-200 dark:border-[#2e3640] flex items-center justify-between bg-white dark:bg-[#1a1f27] sticky top-0 z-20 shrink-0">
                    <div className="flex items-center gap-3">
                      <h2 id="image-settings-modal-title" className="text-base font-semibold text-gray-900 dark:text-[#e6edf3] leading-tight">
                        Image settings
                      </h2>

                      {/* Clean Model Pill: Clicking replaces current dialog with Image Models */}
                      {activeModel && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowUndoToast(false);
                            setCurrentView('models');
                          }}
                          title="Active model — click to switch model"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-gray-200 dark:border-[#2e3640] transition-colors cursor-pointer select-none"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                          <span>{activeModel.name?.replace(/\s*\([^)]*\)/g, '').trim()}</span>
                          <span className="text-gray-400">·</span>
                          <span className="text-gray-500 dark:text-[#8b949e] hover:text-gray-900 dark:hover:text-[#e6edf3] font-normal">Switch</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Presets Dropdown */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setShowPresetsMenu(!showPresetsMenu)}
                          className="px-3 py-1.5 bg-gray-50 dark:bg-[#232a33] hover:bg-gray-100 dark:hover:bg-[#2e3640] border border-gray-200 dark:border-[#2e3640] rounded-lg text-xs font-medium text-gray-700 dark:text-[#e6edf3] flex items-center gap-1.5 transition-colors cursor-pointer select-none"
                        >
                          <Bookmark size={14} className="text-emerald-600" />
                          <span>Presets</span>
                          <ChevronDown size={14} className="text-gray-400" />
                        </button>

                        {showPresetsMenu && (
                          <>
                            <div 
                              className="fixed inset-0 z-40 presets-menu-backdrop" 
                              onClick={() => setShowPresetsMenu(false)}
                            />
                            <div className="absolute right-0 top-full mt-2 w-72 bg-white dark:bg-[#1a1f27] rounded-xl border border-gray-200 dark:border-[#2e3640] shadow-xl py-2 z-50 max-h-[min(520px,calc(85dvh-120px))] overflow-y-auto modal-custom-scroll">
                              <div className="px-3 py-1 text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                                Curated Presets
                              </div>
                              {BUILTIN_PRESETS.map(p => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => handleApplyPreset(p)}
                                  className="w-full px-3 py-2 text-left hover:bg-emerald-50/50 flex items-center gap-2.5 transition-colors cursor-pointer group"
                                >
                                  <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                                    <span className="material-symbols-rounded text-[16px]">{p.icon}</span>
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="text-xs font-medium text-gray-900 leading-tight">{p.name}</div>
                                    <div className="text-[11px] text-gray-500 truncate">{p.desc}</div>
                                  </div>
                                </button>
                              ))}
                              {savedUserPresets && savedUserPresets.length > 0 && (
                                <>
                                  <div className="border-t border-gray-100 my-1"></div>
                                  <div className="px-3 py-1 text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                                    Saved Presets
                                  </div>
                                  {savedUserPresets.map(preset => (
                                    <div
                                      key={preset.id}
                                      onClick={() => handleApplyPreset(preset)}
                                      className="w-full px-3 py-2 text-left hover:bg-emerald-50/50 flex items-center justify-between gap-2.5 transition-colors cursor-pointer group select-none"
                                      role="button"
                                      tabIndex={0}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          handleApplyPreset(preset);
                                        }
                                      }}
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                        <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                                          <span className="material-symbols-rounded text-[16px]">{preset.icon || 'bookmark'}</span>
                                        </div>
                                        <div className="flex-1 min-w-0">
                                          <div className="text-xs font-medium text-gray-900 leading-tight truncate">{preset.name}</div>
                                          <div className="text-[11px] text-gray-500 truncate">{preset.desc}</div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          deletePreset(preset.id);
                                        }}
                                        className="w-7 h-7 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                                        title="Delete preset"
                                        aria-label={`Delete ${preset.name}`}
                                      >
                                        <X size={14} />
                                      </button>
                                    </div>
                                  ))}
                                </>
                              )}
                              <div className="border-t border-gray-100 my-1"></div>
                              <button
                                type="button"
                                onClick={handleSaveCurrentAsPreset}
                                className="w-full px-3 py-2 text-left hover:bg-gray-50 flex items-center gap-2 text-xs font-medium text-emerald-600 hover:text-emerald-700 transition-colors cursor-pointer"
                              >
                                <span className="material-symbols-rounded text-[16px]">add_circle</span>
                                <span>Save Current as Preset</span>
                              </button>
                              <div className="border-t border-gray-100 my-1"></div>
                              <button
                                type="button"
                                onClick={() => {
                                  handleResetToDefault();
                                  setShowPresetsMenu(false);
                                }}
                                className="w-full px-3 py-2 text-left hover:bg-red-50/60 flex items-center gap-2 text-xs font-medium text-red-600 transition-colors cursor-pointer group"
                              >
                                <RotateCcw size={14} className="text-red-500 group-hover:text-red-600 transition-colors" />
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
                        className="w-8 h-8 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-[#e6edf3] hover:bg-gray-100 dark:hover:bg-[#232a33] transition-colors cursor-pointer flex items-center justify-center select-none"
                        title="Close (Esc)"
                        aria-label="Close"
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>

                  {/* Settings Sub-Tabs Bar: Controls · Models · LoRAs · HF & Storage */}
                  <div className="px-6 py-2 border-b border-gray-100 dark:border-[#2e3640] bg-gray-50/60 dark:bg-[#14181f] flex items-center gap-1.5 shrink-0 overflow-x-auto">
                    {[
                      { id: 'controls', label: 'Controls', icon: Sliders },
                      { id: 'models', label: 'Image Models', icon: Sparkles },
                      { id: 'loras', label: `LoRA Adapters (${availableLoras.length})`, icon: Layers },
                      { id: 'hf', label: 'HF Token & Custom', icon: Key }
                    ].map(tab => {
                      const Icon = tab.icon;
                      const isTabActive = activeSettingsTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveSettingsTab(tab.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                            isTabActive
                              ? 'bg-white dark:bg-[#232a33] text-gray-900 dark:text-[#e6edf3] shadow-xs border border-gray-200 dark:border-[#2e3640]'
                              : 'text-gray-500 dark:text-[#8b949e] hover:text-gray-800 dark:hover:text-[#e6edf3]'
                          }`}
                        >
                          <Icon size={13} />
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Modal Body: Controls, Models, LoRAs, or HF Token */}
                  <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative bg-white dark:bg-[#1a1f27]">
                    {activeSettingsTab === 'controls' && (
                      <ImageControlsTab
                        aspectRatio={aspectRatio}
                        setAspectRatio={setAspectRatio}
                        outputResolution={outputResolution}
                        setOutputResolution={setOutputResolution}
                        imageStyle={imageStyle}
                        setImageStyle={setImageStyle}
                        imageQuality={imageQuality}
                        setImageQuality={setImageQuality}
                        customSteps={customSteps}
                        setCustomSteps={setCustomSteps}
                        negativePrompt={negativePrompt}
                        setNegativePrompt={setNegativePrompt}
                        seed={seed}
                        setSeed={setSeed}
                        activeModel={activeModel}
                        activeCapabilities={activeCapabilities}
                        activeStepProfile={activeStepProfile}
                        supportedRatios={supportedRatios}
                        supportsNegativePrompt={supportsNegativePrompt}
                        modelSwitchNotice={modelSwitchNotice}
                        setModelSwitchNotice={setModelSwitchNotice}
                        systemInfo={systemInfo}
                        onOpenModelManager={() => {
                          setShowUndoToast(false);
                          setActiveSettingsTab('models');
                        }}
                      />
                    )}

                    {activeSettingsTab === 'models' && (
                      <div className="flex-1 overflow-y-auto p-6 modal-custom-scroll">
                        <ImageModelManagerTab
                          systemInfo={systemInfo}
                          hasHfToken={hasHfToken}
                          scrollToHfToken={() => setActiveSettingsTab('hf')}
                          availableModels={availableModels}
                          downloadState={downloadState}
                          handleDownloadModel={handleDownloadModel}
                          handleCancelDownload={handleCancelDownload}
                          modelErrorAlert={modelErrorAlert}
                          setModelErrorAlert={setModelErrorAlert}
                          modelLoading={modelLoading}
                          handleSelectModel={handleSelectModel}
                          handleDeleteModel={handleDeleteModel}
                          isDeletingModel={isDeletingModel}
                          failedLogos={failedLogos}
                          setFailedLogos={setFailedLogos}
                        />
                      </div>
                    )}

                    {activeSettingsTab === 'loras' && (
                      <div className="flex-1 overflow-y-auto p-6 modal-custom-scroll">
                        <LoraManagerTab
                          availableLoras={availableLoras}
                          activeLoraId={activeLoraId}
                          setActiveLoraId={setActiveLoraId}
                          loraScale={loraScale}
                          setLoraScale={setLoraScale}
                          isUploadingLora={isUploadingLora}
                          loraUploadProgress={loraUploadProgress}
                          handleUploadLora={handleUploadLora}
                          handleOpenLorasFolder={handleOpenLorasFolder}
                          fetchLoras={fetchLoras}
                        />
                      </div>
                    )}

                    {activeSettingsTab === 'hf' && (
                      <div className="flex-1 overflow-y-auto p-6 modal-custom-scroll">
                        <HfTokenTab
                          hfToken={hfToken}
                          setHfToken={setHfToken}
                          hasHfToken={hasHfToken}
                          hfTokenMasked={hfTokenMasked}
                          isSavingHfToken={isSavingHfToken}
                          hfTokenVisibility={hfTokenVisibility}
                          setHfTokenVisibility={setHfTokenVisibility}
                          hfTokenStatusMsg={hfTokenStatusMsg}
                          handleSaveHfToken={handleSaveHfToken}
                          handleClearHfToken={handleClearHfToken}
                          customModelsFolder={customModelsFolder}
                          totalStorageUsed={totalStorageUsed}
                          isUploadingCustom={isUploadingCustom}
                          customUploadProgress={customUploadProgress}
                          handleUploadCustomModel={handleUploadCustomModel}
                          handleOpenModelsFolder={handleOpenModelsFolder}
                          fetchModels={fetchModels}
                        />
                      </div>
                    )}
                  </div>

                  {/* Settings Footer: Reset (Left) · Inline Undo Toast / Shortcut (Center) · Primary Apply (Right) */}
                  <div className="sticky bottom-0 bg-white dark:bg-[#1a1f27] border-t border-gray-200 dark:border-[#2e3640] px-6 py-3 flex justify-between items-center z-20 shrink-0">
                    <div className="flex items-center gap-3">
                      <button 
                        type="button"
                        onClick={handleResetToDefault}
                        className="text-xs font-medium text-gray-500 dark:text-[#8b949e] hover:text-gray-800 dark:hover:text-[#e6edf3] transition-colors flex items-center gap-1.5 cursor-pointer select-none"
                      >
                        <RotateCcw size={13} />
                        <span>Reset</span>
                      </button>
                    </div>

                    {/* Anchored Inside Footer: Inline Undo Toast with Auto-dismiss */}
                    <div className="flex items-center justify-center">
                      {showUndoToast ? (
                        <div className="flex items-center gap-2 px-3 py-1 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg text-xs font-medium select-none animate-in fade-in duration-150">
                          <RotateCcw size={12} className="text-amber-600" />
                          <span>Settings reset to defaults</span>
                          <span className="text-amber-300">·</span>
                          <button
                            type="button"
                            onClick={handleUndoReset}
                            className="text-amber-800 hover:text-amber-950 font-semibold underline underline-offset-2 cursor-pointer"
                          >
                            Undo
                          </button>
                        </div>
                      ) : (
                        <span className="hidden sm:inline text-[11px] text-gray-400 select-none font-normal">
                          Esc to close · Ctrl+Enter to apply
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      {/* Single Primary Apply Button */}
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
                          className="px-4 py-2 rounded-xl text-xs font-medium border border-gray-200 bg-gray-50 text-gray-400 select-none flex items-center gap-1.5 cursor-not-allowed"
                        >
                          <span>Apply</span>
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              ) : (
                /* --- VIEW 2: IMAGE MODELS DIALOG (REPLACES VIEW 1 IN SAME OVERLAY) --- */
                <motion.div 
                  key="models-view"
                  initial={{ opacity: 0, scale: 0.98 }} 
                  animate={{ opacity: 1, scale: 1 }} 
                  exit={{ opacity: 0, scale: 0.98 }} 
                  transition={{ duration: 0.15 }}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="image-models-title"
                  style={{
                    boxShadow: '0 20px 50px rgba(0,0,0,0.12)',
                    boxSizing: 'border-box'
                  }}
                  className="bg-white dark:bg-[#1a1f27] w-[960px] max-w-[calc(100vw-32px)] h-[min(760px,85dvh)] max-h-[85dvh] rounded-2xl border border-gray-200 dark:border-[#2e3640] flex flex-col relative overflow-hidden text-gray-900 dark:text-[#e6edf3]"
                >
                  {/* Models Header: "← Back to settings" on Left · Title · "×" on Right */}
                  <div className="p-4 px-6 border-b border-gray-200 dark:border-[#2e3640] flex items-center justify-between bg-white dark:bg-[#1a1f27] sticky top-0 z-20 shrink-0">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setCurrentView('settings')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-600 dark:text-[#8b949e] hover:text-gray-900 dark:hover:text-[#e6edf3] hover:bg-gray-100 dark:hover:bg-[#232a33] transition-colors cursor-pointer select-none"
                        title="Return to image settings"
                      >
                        <ArrowLeft size={15} />
                        <span>Back to settings</span>
                      </button>

                      <div className="h-4 w-px bg-gray-200" />

                      <div>
                        <h2 id="image-models-title" className="text-base font-semibold text-gray-900 dark:text-[#e6edf3] leading-tight">
                          Image models
                        </h2>
                        <p className="text-xs text-gray-500 dark:text-[#8b949e] mt-0.5">
                          Local diffusion models. Compatibility is checked automatically.
                        </p>
                      </div>
                    </div>

                    <button 
                      type="button"
                      onClick={handleCloseModal}
                      className="w-8 h-8 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-[#e6edf3] hover:bg-gray-100 dark:hover:bg-[#232a33] transition-colors cursor-pointer flex items-center justify-center select-none"
                      title="Close"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  {/* Hardware Profile Banner with Plain Text + Dot for Status */}
                  <div className="px-6 py-2.5 bg-gray-50/80 dark:bg-[#14181f] border-b border-gray-100 dark:border-[#2e3640] flex items-center justify-between text-xs text-gray-600 dark:text-[#8b949e] shrink-0">
                    <div className="flex items-center gap-2">
                      <Cpu size={14} className="text-gray-500" />
                      <span className="font-medium text-gray-800 dark:text-[#e6edf3]">
                        {systemInfo?.has_gpu || hasGpu
                          ? `${systemInfo?.gpu_name || 'GPU Mode'} · ${systemInfo?.vram_gb || 8} GB VRAM`
                          : `CPU Mode · ${systemInfo?.ram_total_gb ? systemInfo.ram_total_gb.toFixed(1) : '31.8'} GB RAM`}
                      </span>
                    </div>

                    {/* Clean plain text status with dot */}
                    {hasHfToken ? (
                      <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                        <span>HF Token active</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-xs text-gray-500 font-normal">
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-400 shrink-0"></span>
                        <span>Standard open models</span>
                      </div>
                    )}
                  </div>

                  {/* Search & Filter Controls */}
                  <div className="p-4 px-6 border-b border-gray-100 dark:border-[#2e3640] flex items-center gap-3 shrink-0 flex-wrap sm:flex-nowrap bg-white dark:bg-[#1a1f27]">
                    <div className="relative flex-1 min-w-[220px]">
                      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                      <input
                        type="text"
                        value={modelSearchQuery}
                        onChange={(e) => setModelSearchQuery(e.target.value)}
                        placeholder="Search image models..."
                        className="w-full pl-9 pr-8 py-2 bg-gray-50/80 dark:bg-[#232a33] hover:bg-gray-100/60 dark:hover:bg-[#2a323d] focus:bg-white dark:focus:bg-[#232a33] border border-gray-200 dark:border-[#2e3640] rounded-xl text-xs text-gray-900 dark:text-[#e6edf3] placeholder-gray-400 dark:placeholder-gray-500 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all"
                      />
                      {modelSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setModelSearchQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 p-0.5"
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>

                    {/* Segmented Filter Pills */}
                    <div className="flex items-center gap-1 p-1 bg-gray-100 dark:bg-[#232a33] border border-transparent dark:border-[#2e3640] rounded-xl shrink-0 select-none">
                      {[
                        { id: 'all', label: 'All', count: availableModels.length },
                        { id: 'installed', label: 'Installed', count: availableModels.filter(m => m.downloaded).length },
                        { id: 'compatible', label: 'Compatible', count: availableModels.filter(m => !isModelLocked(m)).length }
                      ].map(tab => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setModelFilterType(tab.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                            modelFilterType === tab.id
                              ? 'bg-white dark:bg-[#1a1f27] text-gray-900 dark:text-[#e6edf3] shadow-xs font-semibold'
                              : 'text-gray-500 dark:text-[#8b949e] hover:text-gray-800 dark:hover:text-[#e6edf3]'
                          }`}
                        >
                          <span>{tab.label}</span>
                          <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                            modelFilterType === tab.id ? 'bg-gray-100 text-gray-900' : 'bg-gray-200/80 text-gray-600'
                          }`}>
                            {tab.count}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Model Cards List (Dropped duplicate placeholder icon tiles) */}
                  <div className="flex-1 overflow-y-auto p-6 space-y-3 bg-white dark:bg-[#1a1f27]">
                    {filteredModels.length === 0 ? (
                      <div className="p-12 text-center bg-gray-50 rounded-2xl border border-gray-200">
                        <p className="text-sm font-semibold text-gray-900">No matching image models found</p>
                        <p className="text-xs text-gray-500 mt-1">Try clearing your search query or switch to "All".</p>
                      </div>
                    ) : (
                      filteredModels.map(m => {
                        const verified = VERIFIED_MODEL_SPECS[m.id] || {};
                        const displayName = verified.name || m.name;
                        const displayDesc = verified.description || m.description;
                        const isLocked = isModelLocked(m);
                        const isActive = m.id === activeModel?.id || m.is_active;
                        const isDownloading = downloadState.active && (downloadState.model_id === m.id || (!downloadState.model_id && m.id === 'sd-turbo'));

                        return (
                          <div
                            key={m.id}
                            className={`p-4 rounded-2xl border transition-all ${
                              isActive
                                ? 'border-emerald-500 dark:border-emerald-500/50 bg-emerald-50/20 dark:bg-emerald-500/10 shadow-xs'
                                : 'border-gray-200 dark:border-[#2e3640] bg-white dark:bg-[#232a33] hover:border-gray-300 dark:hover:border-[#3a4450]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-4">
                              {/* Model Info: Flush typography without placeholder tile */}
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-sm text-gray-900 dark:text-[#e6edf3] truncate">
                                    {displayName}
                                  </span>
                                  {isActive && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full select-none">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                      <span>In use</span>
                                    </span>
                                  )}
                                  {m.downloaded && !isActive && (
                                    <span className="text-[11px] font-medium text-gray-600 dark:text-[#8b949e] bg-gray-100 dark:bg-[#1a1f27] border border-transparent dark:border-[#2e3640] px-2 py-0.5 rounded-full select-none">
                                      Installed
                                    </span>
                                  )}
                                </div>

                                <p className="text-xs text-gray-500 line-clamp-2 leading-relaxed mt-1">
                                  {displayDesc}
                                </p>

                                <div className="flex items-center gap-2 mt-2 text-xs text-gray-500 dark:text-[#8b949e] flex-wrap select-none">
                                  <span>{m.size || '3.97 GB'}</span>
                                  <span>·</span>
                                  <span>{verified.license || m.license || 'Open'}</span>
                                  <span>·</span>
                                  {isLocked ? (
                                    <span className="inline-flex items-center gap-1 text-xs text-rose-500 dark:text-rose-400 font-medium">
                                      <Lock size={12} />
                                      <span>{m.lock_reason || `Requires ${m.min_vram_gb || 8} GB VRAM`}</span>
                                    </span>
                                  ) : m.is_cloud || m.isCloud ? (
                                    <span className="text-xs text-sky-600 dark:text-sky-400 font-medium">
                                      Cloud API · Any Hardware
                                    </span>
                                  ) : (
                                    <span className="text-xs text-emerald-700 font-medium">
                                      {m.runs_on === 'cpu_slow' ? 'CPU Compatible (Slower)' : 'Hardware Compatible'}
                                    </span>
                                  )}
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
                                ) : localInlineDeleteId === m.id ? (
                                  <div className="flex items-center gap-1.5 bg-red-50 p-1.5 rounded-xl border border-red-200">
                                    <span className="text-xs font-semibold text-red-700 pl-1 select-none">Delete files?</span>
                                    <button 
                                      type="button" 
                                      onClick={() => {
                                        handleDeleteModel(m.id);
                                        setLocalInlineDeleteId(null);
                                      }} 
                                      disabled={isDeletingModel}
                                      className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white text-xs font-medium rounded-lg shadow-xs transition-colors cursor-pointer"
                                    >
                                      Delete
                                    </button>
                                    <button 
                                      type="button" 
                                      onClick={() => setLocalInlineDeleteId(null)} 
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
                                  // Activate option for downloaded non-locked models
                                  !isLocked && (
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          handleSelectModel(m.id);
                                        }}
                                        disabled={modelLoading}
                                        className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-700 dark:text-[#e6edf3] hover:text-gray-900 dark:hover:text-white bg-white dark:bg-[#1a1f27] hover:bg-gray-50 dark:hover:bg-[#202630] border border-gray-300 dark:border-[#2e3640] transition-colors cursor-pointer shadow-2xs"
                                      >
                                        {modelLoading ? 'Activating...' : 'Use Model'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setLocalInlineDeleteId(m.id)}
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
                                    // Locked: Clicking shows tailored hardware protection notice
                                    <button
                                      type="button"
                                      onClick={() => setModelErrorAlert(m.lock_reason || `${displayName} requires a dedicated GPU (${m.min_vram_gb || 8} GB VRAM). Switch to a CPU-safe SD 1.5 model or Cloud Image API.`)}
                                      className="px-3 py-1.5 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 flex items-center gap-1 cursor-pointer hover:bg-rose-100/70 transition-colors"
                                      title={m.lock_reason || 'Hardware locked'}
                                    >
                                      <Lock size={12} />
                                      <span>GPU Only</span>
                                    </button>
                                  )
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Models Footer: Done returns to settings with the new model applied */}
                  <div className="p-3.5 px-6 border-t border-gray-200 dark:border-[#2e3640] bg-gray-50/80 dark:bg-[#1a1f27] flex items-center justify-between shrink-0">
                    <div className="text-xs text-gray-600 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                      <span>
                        Active Model: <span className="font-semibold text-gray-900 dark:text-[#e6edf3]">{activeModel?.name?.replace(/\s*\([^)]*\)/g, '').trim()}</span>
                        <span className="text-gray-500 font-normal ml-1.5">· Ready for local generation</span>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setCurrentView('settings')}
                      className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer shadow-xs"
                    >
                      Done
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </AnimatePresence>

      {/* --- DISCARD CONFIRMATION DIALOG --- */}
      <AnimatePresence>
        {showDiscardConfirm && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-[70] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              className="bg-white rounded-2xl p-6 max-w-sm w-full border border-gray-200 shadow-xl text-left"
            >
              <div className="flex items-center gap-2 mb-2">
                <span className="material-symbols-rounded text-[20px] text-amber-500">warning</span>
                <h3 className="text-base font-semibold text-gray-900">Discard unsaved changes?</h3>
              </div>
              <p className="text-xs text-gray-500 leading-relaxed mb-5">
                You have {unsavedChangesCount} unsaved change{unsavedChangesCount > 1 ? 's' : ''}. Closing now will revert your draft settings.
              </p>
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleCancelDiscard}
                  className="px-3.5 py-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 text-xs font-medium transition-colors cursor-pointer"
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
    </>
  );
}
