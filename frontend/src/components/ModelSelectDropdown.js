import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  X,
  ChevronDown,
  Check,
  Laptop,
  Cloud,
  Key,
  Download,
  Loader2,
  Lock,
  Sparkles
} from 'lucide-react';
import { LLM_MODELS_CATALOG, CLOUD_MODELS_REGISTRY } from '../constants/models';
import {
  CLOUD_PROVIDERS_LIST,
  normalizeProviderKey,
  isSpecializedCloudModel,
  normalizeModelId,
  getDisplayModelName,
  getFriendlyModelLabel,
  getModelTier
} from './model-dropdown/modelDropdownConstants';
import { useDropdownKeysAndFlyout } from './model-dropdown/useDropdownKeysAndFlyout';
import { isBackendRouterModel } from '../utils/backendRouterModel';
import CloudModelsTab, { SpecializedFlyoutPortal } from './model-dropdown/CloudModelsTab';
import LocalModelsTab, {
  IncompatibleModelsFooter
} from './model-dropdown/LocalModelsTab';

export default function ModelSelectDropdown({
  selectedModelId,
  onSelectModel,
  llmModelsCatalog = LLM_MODELS_CATALOG,
  cloudModelsRegistry = CLOUD_MODELS_REGISTRY,
  llmDownloadStates = {},
  hardwareProfile = null,
  apiKeys = {},
  saveApiKeys,
  onRemoveCloudKey,
  onAutoConnectCloudKey,
  onShowToast,
  backendKeyStatus = {},
  onOpenSettings = null,
  cloudModelHealth = {},
  onRefreshCloudHealth = null,
  autoAgentSupported = true,
  syncedCloudModels = {},
  syncingProviders = {},
  customCloudModels = [],
  onSyncCloudModels,
  onAddCustomCloudModel,
  hasHfToken = false,
  onSaveHfToken,
  onAddHfToken,
  loadedLlmId = null,
  isModelLoading = false,
  modelLoadingTarget = null,
  modelLoadingError = null,
  onConfigureApiKeys,
  onOpenAllSettings,
  onDownloadLocalModel,
  onCancelDownload,
  onRetryDownload,
  onDeleteLocalModel,
  setIsLlmSelectorOpen,
  variant = 'settings', // 'settings' | 'header'
  hasWallpaper = false,
  className = ''
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('local'); // 'local' | 'cloud'
  const [searchQuery, setSearchQuery] = useState('');
  const [showIncompatible, setShowIncompatible] = useState(false);

  const dd = useDropdownKeysAndFlyout({
    isOpen,
    setIsOpen,
    activeTab,
    setActiveTab,
    showIncompatible,
    setShowIncompatible,
    setSearchQuery,
    selectedModelId,
    onSelectModel,
    llmModelsCatalog,
    cloudModelsRegistry,
    llmDownloadStates,
    hardwareProfile,
    apiKeys,
    saveApiKeys,
    onRemoveCloudKey,
    onAutoConnectCloudKey,
    onShowToast,
    backendKeyStatus,
    onRefreshCloudHealth,
    autoAgentSupported,
    syncedCloudModels,
    syncingProviders,
    customCloudModels,
    onSyncCloudModels,
    onAddCustomCloudModel,
    hasHfToken,
    onSaveHfToken,
    onDownloadLocalModel
  });

  const {
    isWideViewport,
    editingProvider,
    setEditingProvider,
    providerKeyInput,
    setProviderKeyInput,
    showProviderKey,
    setShowProviderKey,
    isSavingProviderKey,
    providerKeyError,
    setProviderKeyError,
    confirmRemoveProvider,
    setConfirmRemoveProvider,
    removingProvider,
    expandedSpecialized,
    specializedFlyout,
    setSpecializedFlyout,
    universalKeyInput,
    setUniversalKeyInput,
    showUniversalKey,
    setShowUniversalKey,
    isConnectingUniversalKey,
    universalKeyError,
    setUniversalKeyError,
    needsManualProvider,
    manualProviderChoice,
    setManualProviderChoice,
    addingCustomProvider,
    setAddingCustomProvider,
    customModelIdInput,
    setCustomModelIdInput,
    editingHfModelId,
    setEditingHfModelId,
    hfTokenInput,
    setHfTokenInput,
    showHfToken,
    setShowHfToken,
    isSavingHfToken,
    hfTokenError,
    setHfTokenError,
    effectiveHasHfToken,
    dropdownRef,
    dropdownPanelRef,
    specializedFlyoutRef,
    searchInputRef,
    clearSpecializedCloseTimer,
    scheduleCloseSpecializedFlyout,
    openSpecializedFlyoutForGroup,
    isLocalModelReady,
    isLocalModelCompatible,
    getLocalModelReason,
    isProviderConnected,
    isCloudModelReady,
    deduplicatedLocalModels,
    deduplicatedCloudModels,
    autoSmartModel,
    activeModelObj,
    handleConnectUniversalKey,
    handleSaveInlineProviderKey,
    handleRemoveInlineProviderKey,
    handleSaveInlineHfToken,
    handleAddInlineCustomModel
  } = dd;

  // Filtered model lists
  const query = searchQuery.trim().toLowerCase();
  const isSearching = query.length > 0;

  // Backend-only Intent Router models are hidden from the main chat picker
  // (Header variant) whenever any other local or cloud chat model exists.
  // Settings → Models (settings variant) keeps them visible for management.
  const hideBackendRouterModels = useMemo(() => {
    if (variant === 'settings') return false;
    const hasOtherLocal = deduplicatedLocalModels.some(m => !isBackendRouterModel(m));
    const hasOtherCloud = deduplicatedCloudModels.length > 0;
    return hasOtherLocal || hasOtherCloud;
  }, [variant, deduplicatedLocalModels, deduplicatedCloudModels]);

  const chatLocalModels = useMemo(() => {
    if (!hideBackendRouterModels) return deduplicatedLocalModels;
    return deduplicatedLocalModels.filter(m => !isBackendRouterModel(m));
  }, [deduplicatedLocalModels, hideBackendRouterModels]);

  const filteredLocalModels = useMemo(() => {
    return chatLocalModels.filter(m => {
      if (!query) return true;
      const cleanName = getDisplayModelName(m.name, m.parameters).toLowerCase();
      const friendly = getFriendlyModelLabel(m).toLowerCase();
      return (
        cleanName.includes(query) ||
        m.name.toLowerCase().includes(query) ||
        friendly.includes(query) ||
        (m.id && m.id.toLowerCase().includes(query)) ||
        (m.parameters && m.parameters.toLowerCase().includes(query)) ||
        (m.provider && m.provider.toLowerCase().includes(query))
      );
    });
  }, [chatLocalModels, query]);

  const { installedLocalModels, availableLocalModels, incompatibleLocalModels } = useMemo(() => {
    const installed = [];
    const available = [];
    const incompatible = [];
    const includedIds = new Set();
    const includedSignatures = new Set();

    for (const m of filteredLocalModels) {
      const compatible = isLocalModelCompatible(m);
      const downloaded = isLocalModelReady(m);
      const normId = normalizeModelId(m.id);
      const sig = `${getDisplayModelName(m.name, m.parameters).toLowerCase()}::${String(m.parameters || '').trim().toLowerCase()}`;

      if (compatible || downloaded) {
        if (includedIds.has(normId) || includedSignatures.has(sig)) continue;
        includedIds.add(normId);
        includedSignatures.add(sig);
        if (downloaded) {
          installed.push(m);
        } else {
          available.push(m);
        }
      }
    }

    for (const m of filteredLocalModels) {
      const compatible = isLocalModelCompatible(m);
      const downloaded = isLocalModelReady(m);
      const normId = normalizeModelId(m.id);
      const sig = `${getDisplayModelName(m.name, m.parameters).toLowerCase()}::${String(m.parameters || '').trim().toLowerCase()}`;

      if (!compatible && !downloaded && !includedIds.has(normId) && !includedSignatures.has(sig)) {
        includedIds.add(normId);
        includedSignatures.add(sig);
        incompatible.push(m);
      }
    }

    installed.sort((a, b) => {
      const aScore = (normalizeModelId(a.id) === normalizeModelId(selectedModelId) ? 2 : 0) + (loadedLlmId === a.id ? 1 : 0);
      const bScore = (normalizeModelId(b.id) === normalizeModelId(selectedModelId) ? 2 : 0) + (loadedLlmId === b.id ? 1 : 0);
      return bScore - aScore;
    });

    return {
      installedLocalModels: installed,
      availableLocalModels: available,
      incompatibleLocalModels: incompatible
    };
  }, [filteredLocalModels, isLocalModelCompatible, isLocalModelReady, selectedModelId, loadedLlmId]);

  const filteredCloudModels = useMemo(() => {
    return deduplicatedCloudModels.filter(m => {
      if (!query) return true;
      return (
        m.name.toLowerCase().includes(query) ||
        (m.id && m.id.toLowerCase().includes(query)) ||
        (m.provider && m.provider.toLowerCase().includes(query)) ||
        (m.badge && m.badge.toLowerCase().includes(query)) ||
        (m.description && m.description.toLowerCase().includes(query))
      );
    });
  }, [deduplicatedCloudModels, query]);

  const { connectedCloudGroups, primaryCloudModelCount } = useMemo(() => {
    const connected = [];
    let primaryTotal = 0;

    for (const p of CLOUD_PROVIDERS_LIST) {
      if (!isProviderConnected(p.providerKey)) {
        continue;
      }

      const providerModels = filteredCloudModels.filter(m => normalizeProviderKey(m.providerKey) === p.providerKey);
      const primaryModels = providerModels.filter(m => !isSpecializedCloudModel(m));
      const specializedModels = providerModels.filter(m => isSpecializedCloudModel(m));

      primaryTotal += primaryModels.length;

      if (query && providerModels.length === 0 && !p.provider.toLowerCase().includes(query)) {
        continue;
      }

      connected.push({
        provider: p.provider,
        providerKey: p.providerKey,
        placeholder: p.placeholder,
        primaryModels,
        specializedModels
      });
    }

    return {
      connectedCloudGroups: connected,
      primaryCloudModelCount: primaryTotal
    };
  }, [filteredCloudModels, isProviderConnected, query]);

  const activeIsAuto = Boolean(activeModelObj?.isAuto || normalizeModelId(activeModelObj?.id) === 'auto');
  const activeIsCompatible = (activeModelObj.isCloud || activeIsAuto) ? true : isLocalModelCompatible(activeModelObj);
  const activeIsUsable = activeIsAuto
    ? true
    : activeModelObj.isCloud
    ? isCloudModelReady(activeModelObj)
    : (isLocalModelReady(activeModelObj) && activeIsCompatible);

  const activeDlState = llmDownloadStates[activeModelObj.id];
  const activeIsDownloading = activeDlState?.status === 'downloading';
  const activeTier = getModelTier(activeModelObj);

  const showLocalSection = isSearching ? filteredLocalModels.length > 0 : activeTab === 'local';
  const showCloudSection = isSearching ? filteredCloudModels.length > 0 : activeTab === 'cloud';
  const canUseSideFlyout = variant === 'header' && isWideViewport;
  const triggerDownloadOrToken = (model) => {
    const needsToken = Boolean(model.requires_hf_token && !effectiveHasHfToken);
    if (needsToken) {
      setEditingHfModelId(prev => prev === model.id ? null : model.id);
      setHfTokenInput('');
      setShowHfToken(false);
      setHfTokenError(null);
      return;
    }
    if (onDownloadLocalModel) {
      onDownloadLocalModel(model);
    }
  };

  const cloudRowProps = {
    selectedModelId,
    isCloudModelReady,
    cloudModelHealth,
    onSelectModel,
    setIsOpen,
    setEditingProvider,
    setProviderKeyInput,
    setShowProviderKey,
    setProviderKeyError
  };

  const localRowProps = {
    selectedModelId,
    isLocalModelCompatible,
    isLocalModelReady,
    getLocalModelReason,
    llmDownloadStates,
    effectiveHasHfToken,
    editingHfModelId,
    setEditingHfModelId,
    hfTokenInput,
    setHfTokenInput,
    showHfToken,
    setShowHfToken,
    isSavingHfToken,
    hfTokenError,
    setHfTokenError,
    handleSaveInlineHfToken,
    onSelectModel,
    setIsOpen,
    onDeleteLocalModel,
    onCancelDownload,
    onRetryDownload,
    onDownloadLocalModel,
    triggerDownloadOrToken
  };

  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      {/* TRIGGER BUTTON: VARIANT SETTINGS */}
      {variant === 'settings' && (
        <button
          type="button"
          onClick={() => setIsOpen(prev => !prev)}
          className={`w-full p-2.5 rounded-xl text-xs font-medium flex items-center justify-between transition-all cursor-pointer shadow-xs border ${
            hasWallpaper
              ? 'bg-white/90 dark:bg-black/40 hover:bg-white dark:hover:bg-black/50 text-gray-900 dark:text-white border-gray-200/80 dark:border-white/20 backdrop-blur-md'
              : 'bg-white dark:bg-gray-800 hover:bg-gray-50/80 dark:hover:bg-gray-750 text-gray-800 dark:text-gray-100 border-gray-200 dark:border-gray-700'
          } ${
            isOpen
              ? 'border-gray-300 dark:border-gray-600 ring-2 ring-black/5 dark:ring-white/10'
              : 'focus:border-gray-300 dark:focus:border-gray-600 focus:ring-1 focus:ring-black/5 dark:focus:ring-white/10'
          }`}
          title="Change default AI model"
        >
          <div className="flex items-center gap-2.5 min-w-0 pr-2">
            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${
              activeIsAuto
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-300'
                : activeModelObj.isCloud
                ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800 text-sky-600 dark:text-sky-300'
                : 'bg-gray-100 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300'
            }`}>
              {activeIsAuto ? <Sparkles size={14} /> : activeModelObj.isCloud ? <Cloud size={14} /> : <Laptop size={14} />}
            </div>

            <div className="flex flex-col text-left min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold text-gray-900 dark:text-[#e6edf3] text-xs truncate">
                  {activeIsAuto ? 'Auto (Smart)' : getDisplayModelName(activeModelObj.name, activeModelObj.parameters)}
                </span>
                {activeModelObj.parameters && (
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-gray-100 dark:bg-gray-700/80 text-gray-600 dark:text-gray-300 shrink-0">
                    {activeModelObj.parameters}
                  </span>
                )}
                <span className="text-[10px] font-mono font-medium px-1.5 py-0.2 rounded bg-gray-100 dark:bg-gray-700/80 text-gray-500 dark:text-gray-400 shrink-0">
                  {activeIsAuto ? 'AUTO' : activeModelObj.isCloud ? 'API' : 'GGUF'}
                </span>
              </div>
              <span className="text-[11px] text-gray-400 dark:text-[#8b949e] truncate mt-0.5">
                {activeIsAuto
                  ? 'Smart Router · Self-Healing Failover'
                  : activeModelObj.isCloud
                  ? `${activeModelObj.provider} · Cloud API`
                  : `${getFriendlyModelLabel(activeModelObj)} · ${activeModelObj.sizeGb || '9.1'} GB`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeIsAuto ? (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800 px-2 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                Smart
              </span>
            ) : activeIsDownloading ? (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800 px-2 py-0.5 rounded-full animate-pulse">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-ping"></span>
                Downloading · {activeDlState?.percent || 0}%
              </span>
            ) : activeIsUsable ? (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800 px-2 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                {activeModelObj.isCloud ? 'Connected' : 'Active'}
              </span>
            ) : !activeIsCompatible ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800 px-2 py-0.5 rounded-full">
                <Lock size={10} />
                Not compatible
              </span>
            ) : activeModelObj.isCloud ? (
              <span className="inline-flex items-center gap-1 text-[10px] text-gray-400 dark:text-gray-500 font-medium">
                <Key size={11} className="text-gray-400" />
                <span>Key Required</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800 px-2 py-0.5 rounded-full">
                <Download size={10} />
                <span>Download Required</span>
              </span>
            )}
            <ChevronDown
              size={15}
              className={`text-gray-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
            />
          </div>
        </button>
      )}

      {/* TRIGGER BUTTON: VARIANT HEADER */}
      {variant === 'header' && (
        <>
          {isModelLoading ? (
            <div
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-800 dark:text-gray-200 select-none shadow-xs backdrop-blur-md cursor-wait"
              title={`Loading ${modelLoadingTarget?.name || activeModelObj?.name} weights into RAM...`}
            >
              <Loader2 size={14} className="animate-spin text-gray-600 dark:text-gray-300 shrink-0" />
              <span className="font-medium text-xs text-gray-700 dark:text-gray-200 tracking-tight leading-none animate-pulse">
                Loading {getDisplayModelName(modelLoadingTarget?.name || activeModelObj?.name, modelLoadingTarget?.parameters || activeModelObj?.parameters)} into RAM...
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsOpen(prev => !prev)}
              aria-expanded={isOpen}
              aria-haspopup="listbox"
              className={`inline-flex items-center gap-1.5 sm:gap-2 h-9 px-2 sm:px-3 max-w-full min-w-0 rounded-xl text-sm font-semibold transition-all cursor-pointer select-none group border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                hasWallpaper
                  ? isOpen
                    ? 'border-gray-300/80 dark:border-white/30 bg-white/90 dark:bg-black/40 text-gray-900 dark:text-white shadow-xs backdrop-blur-md'
                    : 'border-transparent hover:border-gray-200/80 dark:hover:border-white/20 bg-white/80 dark:bg-black/30 hover:bg-white dark:hover:bg-black/40 text-gray-900 dark:text-white/90 shadow-2xs backdrop-blur-md'
                  : isOpen
                    ? 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-[#e6edf3] shadow-xs'
                    : 'border-transparent hover:border-slate-200/90 dark:hover:border-slate-800 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 text-slate-900 dark:text-[#e6edf3]'
              }`}
              title={`Select active model (${activeTier.label})`}
            >
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                <span className={`font-semibold text-[14px] sm:text-[15px] tracking-tight leading-none truncate min-w-0 max-w-[200px] sm:max-w-[260px] ${hasWallpaper ? "text-gray-900 dark:text-white drop-shadow-xs" : "text-slate-900 dark:text-[#e6edf3]"}`}>
                  {getDisplayModelName(activeModelObj.name, activeModelObj.parameters)}
                </span>
                {activeModelObj.parameters && (
                  <span className={`hidden md:inline text-xs font-normal leading-none shrink-0 ${hasWallpaper ? "text-gray-600 dark:text-gray-300" : "text-slate-500 dark:text-slate-400"}`}>
                    {activeModelObj.parameters}
                  </span>
                )}

                {modelLoadingError ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800 px-1.5 py-0.5 rounded-full leading-none shrink-0" title={modelLoadingError}>
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                    <span className="hidden sm:inline">Error</span>
                  </span>
                ) : activeIsAuto ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800 px-1.5 py-0.5 rounded-full leading-none shrink-0" title="Auto (Smart) self-healing router active">
                    <Sparkles size={10} className="text-emerald-500" />
                    <span className="hidden sm:inline">Smart</span>
                  </span>
                ) : activeModelObj.isCloud ? (
                  activeIsUsable ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium leading-none shrink-0" title="Cloud API key configured">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                      <span className="hidden sm:inline">Active</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300 font-medium leading-none shrink-0" title="API key required">
                      <Key size={11} />
                      <span className="hidden sm:inline">Unavailable</span>
                    </span>
                  )
                ) : activeIsDownloading ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800 px-1.5 py-0.5 rounded-full leading-none animate-pulse shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-ping"></span>
                    <span className="hidden sm:inline">Loading · {activeDlState?.percent || 0}%</span>
                  </span>
                ) : loadedLlmId === activeModelObj.id && activeIsUsable ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800 px-1.5 py-0.5 rounded-full leading-none shrink-0" title="Loaded in RAM">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                    <span className="hidden sm:inline">Active</span>
                  </span>
                ) : activeIsUsable ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium leading-none shrink-0" title="Downloaded and compatible — ready to load">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500/70"></span>
                    <span className="hidden sm:inline">Available</span>
                  </span>
                ) : !activeIsCompatible ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800 px-1.5 py-0.5 rounded-full leading-none shrink-0" title="Hardware incompatible">
                    <Lock size={10} />
                    <span className="hidden sm:inline">Unavailable</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800 px-1.5 py-0.5 rounded-full leading-none shrink-0" title="Download required before running locally">
                    <Download size={10} />
                    <span className="hidden sm:inline">Unavailable</span>
                  </span>
                )}
              </div>
              <ChevronDown size={14} className={`text-slate-400 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-transform duration-150 shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
            </button>
          )}
        </>
      )}

      {/* POPOVER DROPDOWN MENU */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className={`absolute z-[70] text-left overflow-visible ${
              variant === 'settings'
                ? 'top-full left-0 right-0 mt-2'
                : 'top-full left-0 mt-2 w-[380px] max-w-[calc(100vw-24px)]'
            }`}
          >
            <div className="relative">
              {/* MAIN DROPDOWN PANEL */}
              <div
                ref={dropdownPanelRef}
                role="dialog"
                aria-label="Model selector"
                className={`flex flex-col overflow-hidden rounded-[16px] border border-[var(--color-border)] shadow-[0_12px_40px_rgba(0,0,0,0.12)] bg-white dark:bg-[#181c26] text-[var(--color-text)] ${
                  variant === 'settings'
                    ? 'w-full max-h-[min(480px,70vh)]'
                    : 'w-full max-h-[min(470px,66vh)]'
                }`}
              >
                {/* 1. FIXED HEADER (shrink-0): Search bar + Segmented tabs */}
                <div className="p-3 space-y-2.5 border-b border-[var(--color-border)] shrink-0">
                  <div className="relative flex items-center">
                    <Search size={14} className="absolute left-3 text-[var(--color-text-muted)] pointer-events-none" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setShowIncompatible(false);
                        setSpecializedFlyout(null);
                      }}
                      placeholder="Search models…"
                      aria-label="Search models"
                      className="w-full h-8 pl-9 pr-8 text-[13px] rounded-[var(--radius-control)] bg-[var(--color-surface)] border border-[var(--color-border)] text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] outline-none focus:ring-0 focus:border-zinc-300 dark:focus:border-zinc-700 transition-colors duration-150"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setShowIncompatible(false);
                        }}
                        aria-label="Clear search"
                        className="absolute right-2 p-0.5 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="relative grid grid-cols-2 p-0.5 rounded-[var(--radius-control)] bg-[var(--color-surface)] border border-[var(--color-border)] select-none flex-1">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('local');
                          setShowIncompatible(false);
                          setSpecializedFlyout(null);
                        }}
                        className={`relative z-10 flex items-center justify-center gap-1.5 py-1 px-2.5 rounded-[6px] text-xs font-medium transition-colors duration-150 cursor-pointer ${
                          activeTab === 'local'
                            ? 'text-[var(--color-text)]'
                            : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                        }`}
                      >
                        {activeTab === 'local' && (
                          <motion.div
                            layoutId="model-tab-indicator"
                            transition={{ duration: 0.15, ease: 'easeOut' }}
                            className="absolute inset-0 rounded-[6px] bg-[var(--color-elevated)] shadow-[var(--shadow-sm)] border border-[var(--color-border)] -z-10"
                          />
                        )}
                        <Laptop size={13} />
                        <span>Local · {installedLocalModels.length + availableLocalModels.length}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('cloud');
                          setShowIncompatible(false);
                          setSpecializedFlyout(null);
                        }}
                        className={`relative z-10 flex items-center justify-center gap-1.5 py-1 px-2.5 rounded-[6px] text-xs font-medium transition-colors duration-150 cursor-pointer ${
                          activeTab === 'cloud'
                            ? 'text-[var(--color-text)]'
                            : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
                        }`}
                      >
                        {activeTab === 'cloud' && (
                          <motion.div
                            layoutId="model-tab-indicator"
                            transition={{ duration: 0.15, ease: 'easeOut' }}
                            className="absolute inset-0 rounded-[6px] bg-[var(--color-elevated)] shadow-[var(--shadow-sm)] border border-[var(--color-border)] -z-10"
                          />
                        )}
                        <Cloud size={13} />
                        <span>Cloud · {primaryCloudModelCount}</span>
                      </button>
                    </div>

                    {/* ⓘ Your PC chip */}
                    <div
                      className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-control)] bg-[var(--color-surface)] border border-[var(--color-border)] text-[11px] text-[var(--color-text-muted)] cursor-help"
                      title={`Detected hardware: ${hardwareProfile?.ramGb ? `${hardwareProfile.ramGb} GB RAM` : '16 GB RAM'} · ${hardwareProfile?.hasGpu ? (hardwareProfile.gpuName || 'GPU') : 'CPU'}. Models are filtered for compatibility.`}
                    >
                      <span aria-hidden="true">ⓘ</span>
                      <span>
                        {hardwareProfile?.ramGb ? `${hardwareProfile.ramGb} GB` : '16 GB'} · {hardwareProfile?.hasGpu ? 'GPU' : 'CPU'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2. SCROLLABLE MODEL LIST (flex-1 min-h-0 overflow-y-auto) */}
                <div
                  onScroll={() => {
                    if (specializedFlyout) setSpecializedFlyout(null);
                  }}
                  className="flex-1 min-h-0 overflow-y-auto p-1.5 pb-3 space-y-2 [mask-image:linear-gradient(to_bottom,black_92%,transparent_100%)] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-300 dark:[&::-webkit-scrollbar-thumb]:bg-gray-700 hover:[&::-webkit-scrollbar-thumb]:bg-gray-400 dark:hover:[&::-webkit-scrollbar-thumb]:bg-gray-600 [&::-webkit-scrollbar-track]:bg-transparent [scrollbar-width:thin]"
                >
                  {/* Pinned Auto (Smart) Self-Healing Model Router Option */}
                  {(!isSearching || 'auto smart router self healing'.includes(query)) && (
                    <div className="pb-1.5 mb-1 border-b border-slate-200/70 dark:border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => {
                          if (onSelectModel) onSelectModel('auto', autoSmartModel);
                          setIsOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer select-none ${
                          normalizeModelId(selectedModelId) === 'auto'
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 text-gray-950 dark:text-emerald-100'
                            : 'hover:bg-slate-100 dark:hover:bg-zinc-800/80 text-gray-800 dark:text-gray-200 border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 pr-2">
                          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 flex items-center justify-center shrink-0">
                            <Sparkles size={14} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-gray-900 dark:text-[#e6edf3]">
                                Auto (Smart)
                              </span>
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 leading-none shrink-0">
                                Self-Healing
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              Best healthy Cloud or Local model · automatic failover
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0">
                          {normalizeModelId(selectedModelId) === 'auto' ? (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800 px-2.5 py-0.5 rounded-full">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                              <span>Active</span>
                              <Check size={12} />
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              Select
                            </span>
                          )}
                        </div>
                      </button>
                    </div>
                  )}

                  {isSearching && filteredLocalModels.length === 0 && filteredCloudModels.length === 0 && !'auto smart router self healing'.includes(query) && (
                    <div className="px-3 py-8 text-center text-xs text-slate-400 dark:text-slate-500">
                      No models match &quot;{searchQuery}&quot;
                    </div>
                  )}

                  {/* LOCAL (OFFLINE) TAB OR SEARCH SECTION */}
                  {showLocalSection && (
                    <LocalModelsTab
                      isSearching={isSearching}
                      filteredLocalModels={filteredLocalModels}
                      installedLocalModels={installedLocalModels}
                      availableLocalModels={availableLocalModels}
                      incompatibleLocalModels={incompatibleLocalModels}
                      showIncompatible={showIncompatible}
                      canUseSideFlyout={canUseSideFlyout}
                      rowProps={localRowProps}
                    />
                  )}

                  {/* CLOUD API TAB OR SEARCH SECTION */}
                  {showCloudSection && (
                    <CloudModelsTab
                      isSearching={isSearching}
                      primaryCloudModelCount={primaryCloudModelCount}
                      connectedCloudGroups={connectedCloudGroups}
                      universalKeyInput={universalKeyInput}
                      setUniversalKeyInput={setUniversalKeyInput}
                      showUniversalKey={showUniversalKey}
                      setShowUniversalKey={setShowUniversalKey}
                      isConnectingUniversalKey={isConnectingUniversalKey}
                      universalKeyError={universalKeyError}
                      setUniversalKeyError={setUniversalKeyError}
                      needsManualProvider={needsManualProvider}
                      manualProviderChoice={manualProviderChoice}
                      setManualProviderChoice={setManualProviderChoice}
                      handleConnectUniversalKey={handleConnectUniversalKey}
                      editingProvider={editingProvider}
                      setEditingProvider={setEditingProvider}
                      providerKeyInput={providerKeyInput}
                      setProviderKeyInput={setProviderKeyInput}
                      showProviderKey={showProviderKey}
                      setShowProviderKey={setShowProviderKey}
                      isSavingProviderKey={isSavingProviderKey}
                      providerKeyError={providerKeyError}
                      setProviderKeyError={setProviderKeyError}
                      confirmRemoveProvider={confirmRemoveProvider}
                      setConfirmRemoveProvider={setConfirmRemoveProvider}
                      removingProvider={removingProvider}
                      handleSaveInlineProviderKey={handleSaveInlineProviderKey}
                      handleRemoveInlineProviderKey={handleRemoveInlineProviderKey}
                      syncingProviders={syncingProviders}
                      onSyncCloudModels={onSyncCloudModels}
                      specializedFlyout={specializedFlyout}
                      expandedSpecialized={expandedSpecialized}
                      openSpecializedFlyoutForGroup={openSpecializedFlyoutForGroup}
                      scheduleCloseSpecializedFlyout={scheduleCloseSpecializedFlyout}
                      addingCustomProvider={addingCustomProvider}
                      setAddingCustomProvider={setAddingCustomProvider}
                      customModelIdInput={customModelIdInput}
                      setCustomModelIdInput={setCustomModelIdInput}
                      handleAddInlineCustomModel={handleAddInlineCustomModel}
                      rowProps={cloudRowProps}
                    />
                  )}
                </div>

                {/* 3. DOCKED BOTTOM STRIP (Local tab only): Incompatible for this PC */}
                {!isSearching && activeTab === 'local' && incompatibleLocalModels.length > 0 && (
                  <IncompatibleModelsFooter
                    incompatibleCount={incompatibleLocalModels.length}
                    showIncompatible={showIncompatible}
                    setShowIncompatible={setShowIncompatible}
                    canUseSideFlyout={canUseSideFlyout}
                  />
                )}

                {/* 4. FOOTER: Manage models -> */}
                {typeof onOpenSettings === 'function' && (
                  <div className="px-3 py-2 border-t border-[var(--color-border)] flex items-center justify-end bg-white dark:bg-[#181c26] shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onOpenSettings('models');
                      }}
                      className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                    >
                      Manage models →
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* PORTAL SIDE FLYOUT PANEL: Specialized / Audio / Other Cloud Models */}
      <SpecializedFlyoutPortal
        isOpen={isOpen}
        isSearching={isSearching}
        activeTab={activeTab}
        specializedFlyout={specializedFlyout}
        specializedFlyoutRef={specializedFlyoutRef}
        clearSpecializedCloseTimer={clearSpecializedCloseTimer}
        scheduleCloseSpecializedFlyout={scheduleCloseSpecializedFlyout}
        setSpecializedFlyout={setSpecializedFlyout}
        rowProps={cloudRowProps}
      />
    </div>
  );
}
