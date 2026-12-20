import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { API_BASE_URL } from '../utils/apiConfig';
import { LLM_MODELS_CATALOG } from '../constants/models';
import {
  isCrashRisk,
  isModelHardwareLocked,
  isModelSupported,
  getModelUnsupportedReason,
  supportsBrowserAgent
} from '../utils/modelCapabilities';
import { useCloudKeysAndSync } from './models/useCloudKeysAndSync';
import { useLlmDownloads } from './models/useLlmDownloads';
import { useVideoModelState } from './models/useVideoModelState';
import { isBackendRouterModel, BACKEND_ROUTER_MODEL_ID } from '../utils/backendRouterModel';

const PRIMARY_CHAT_EXCLUDE_RE = /(tts|speech|audio|realtime|transcribe|whisper|embed|moderation|dall-e|imagen|veo|sora|lyria|aqa|babbage|davinci|computer-use|custom[- ]?tools?|antigravity|bison|gecko|robotics|image-preview|image-generation|nano-banana|nano banana|flux|sdxl)/i;

function pickBestWorkingModel({
  excludeModelId = null,
  requireAgentCapable = false,
  healthMap = {},
  backendKeyStatus = {},
  apiKeys = {},
  syncedCloudModels = {},
  downloadedCompatibleLocalModels = [],
  autoAgentSupported = false
}) {
  const exLow = String(excludeModelId || '').trim().toLowerCase();
  const nowSec = Date.now() / 1000;
  const isHealthyId = (mid) => {
    const entry = healthMap?.[mid] || healthMap?.[String(mid || '').toLowerCase()];
    if (!entry) return true;
    if (typeof entry.expires_at === 'number') return entry.expires_at <= nowSec;
    return false;
  };
  const isPrimaryChat = (m) => {
    if (!m || m.category === 'specialized' || m.isSpecialized) return false;
    const raw = `${m.id || ''} ${m.name || ''}`.toLowerCase();
    return !PRIMARY_CHAT_EXCLUDE_RE.test(raw);
  };
  const scoreCloud = (m) => {
    const low = `${m.id || ''} ${m.name || ''}`.toLowerCase();
    if (low.includes('gemma-')) return 60;
    if (low.includes('flash') && !low.includes('lite')) return 92;
    if (/flash-lite|neon|mini|haiku|chat|luna|8b-instant/.test(low)) return 86;
    if (/sonnet|4o|pro|carbon|reasoner|sol|grok-3|openrouter\/auto/.test(low)) return 76;
    return 70;
  };

  const provs = ['gemini', 'openai', 'anthropic', 'groq', 'deepseek', 'grok', 'openrouter'];
  const healthyCloud = [];
  for (const p of provs) {
    const hasKey = Boolean(backendKeyStatus?.[p] || (apiKeys?.[p] && String(apiKeys[p]).trim()));
    if (!hasKey) continue;
    const list = syncedCloudModels?.[p] || [];
    for (const m of list) {
      if (!m?.id) continue;
      if (String(m.id).toLowerCase() === exLow) continue;
      if (!isPrimaryChat(m)) continue;
      if (!isHealthyId(m.id)) continue;
      healthyCloud.push({ ...m, isCloud: true, _score: scoreCloud(m) });
    }
  }
  healthyCloud.sort((a, b) => b._score - a._score);
  if (healthyCloud.length > 0) {
    return healthyCloud[0];
  }

  const localPool = requireAgentCapable
    ? downloadedCompatibleLocalModels.filter(m => supportsBrowserAgent(m))
    : downloadedCompatibleLocalModels;
  // Backend-only Intent Router models are never preferred as the active chat
  // model — fall back to one only when it is the sole local candidate.
  const chatLocalPool = localPool.filter(m => !isBackendRouterModel(m));
  const effectiveLocalPool = chatLocalPool.length > 0 ? chatLocalPool : localPool;
  const localPick = effectiveLocalPool.find(m => String(m.id || '').toLowerCase() !== exLow) || effectiveLocalPool[0];
  if (localPick) {
    return { ...localPick, isLocal: true };
  }

  return {
    id: 'auto',
    name: 'Auto (Smart)',
    provider: 'Smart Router',
    providerKey: 'auto',
    badge: 'Self-Healing',
    isAuto: true,
    isCloud: false,
    autoAgentSupported
  };
}

export function useModels({ setSystemInfo } = {}) {
  const [activeLlmId, setActiveLlmId] = useState(() => {
    const cached = localStorage.getItem('mika_active_llm');
    if (cached === 'gemini-2.0-flash' || cached === 'gemini-1.5-pro' || cached === 'gemini-1.5-flash' || cached === 'gemini-3.5-flash-lite') {
      localStorage.setItem('mika_active_llm', 'gemini-3.8-flash');
      return 'gemini-3.8-flash';
    }
    return cached || 'phi-4';
  });
  const [isLlmSelectorOpen, setIsLlmSelectorOpen] = useState(false);
  const [llmFilter, setLlmFilter] = useState('all');
  const [llmLockWarning, setLlmLockWarning] = useState(null);
  const [deleteTargetModel, setDeleteTargetModel] = useState(null);
  const [llmNotification, setLlmNotification] = useState(null);

  // Hardware Auto-Detection & Recommendation State
  const [hardwareProfile, setHardwareProfile] = useState(null);
  const [hasGpu, setHasGpu] = useState(false);
  const [crashPreventionModal, setCrashPreventionModal] = useState(null);

  // Proactive Model Loading Architecture State
  const [isModelLoading, setIsModelLoading] = useState(false);
  const [modelLoadingTarget, setModelLoadingTarget] = useState(null);
  const [modelLoadSuccess, setModelLoadSuccess] = useState(null);
  const [modelLoadingError, setModelLoadingError] = useState(null);
  const [loadedLlmId, setLoadedLlmId] = useState(null);

  useEffect(() => {
    const fetchHardwareProfile = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/system/hardware`);
        if (res.ok) {
          const data = await res.json();
          setHardwareProfile(data);
          if (typeof setSystemInfo === 'function') {
            setSystemInfo(data);
          }
          setHasGpu(Boolean(data?.has_gpu));
        }
      } catch (err) {
        console.warn("Could not fetch system hardware profile:", err);
      }
    };
    fetchHardwareProfile();
  }, [setSystemInfo]);

  const downloads = useLlmDownloads({
    hardwareProfile,
    setSystemInfo,
    setCrashPreventionModal,
    setLlmNotification,
    loadedLlmId,
    setLoadedLlmId
  });

  const {
    llmDownloadStates,
    routerStatus,
    routerStatusLoaded,
    refreshRouterStatus,
    setOfflineRouterGuardModel
  } = downloads;

  const cloud = useCloudKeysAndSync({
    activeLlmId,
    setActiveLlmId,
    hardwareProfile,
    llmDownloadStates,
    refreshRouterStatus
  });

  const video = useVideoModelState({ hardwareProfile, hasGpu });

  const {
    apiKeys,
    backendKeyStatus,
    cloudModelHealth,
    refreshCloudModelHealth,
    syncedCloudModels,
    allCloudModels,
    anyConnectedCloudProvider
  } = cloud;

  const normActiveLlmId = String(activeLlmId || '').trim().toLowerCase();

  const recommendedModelId = hardwareProfile?.recommended_model || ((hardwareProfile?.has_gpu && hardwareProfile?.ram_gb >= 28) ? 'qwq-32b-preview' : 'phi-4');
  const recommendedModelObj = LLM_MODELS_CATALOG.find(m => m.id === recommendedModelId) || LLM_MODELS_CATALOG.find(m => m.id === 'phi-4') || LLM_MODELS_CATALOG[0];

  const downloadedCompatibleLocalModels = useMemo(() => {
    return (LLM_MODELS_CATALOG || []).filter((m) => {
      const state = llmDownloadStates?.[m.id];
      if (state?.status !== 'downloaded') return false;
      const compatible = typeof state.compatible === 'boolean'
        ? state.compatible
        : typeof state.is_supported === 'boolean'
        ? state.is_supported
        : isModelSupported(m, hardwareProfile);
      return compatible;
    });
  }, [hardwareProfile, llmDownloadStates]);

  const hasAgentLocalModel = useMemo(
    () => downloadedCompatibleLocalModels.some(m => supportsBrowserAgent(m)),
    [downloadedCompatibleLocalModels]
  );

  const autoAgentSupported = Boolean(anyConnectedCloudProvider || hasAgentLocalModel);

  const activeLlmModel = useMemo(() => {
    if (normActiveLlmId === 'auto') {
      return {
        id: 'auto',
        name: 'Auto (Smart)',
        provider: 'Smart Router',
        providerKey: 'auto',
        badge: 'Self-Healing',
        description: 'Automatically picks the fastest healthy Cloud or Local model with automatic failover',
        isAuto: true,
        isCloud: false,
        autoAgentSupported
      };
    }
    return LLM_MODELS_CATALOG.find(m => String(m.id || '').toLowerCase() === normActiveLlmId)
      || allCloudModels.find(m => String(m.id || '').toLowerCase() === normActiveLlmId)
      || LLM_MODELS_CATALOG[0];
  }, [normActiveLlmId, autoAgentSupported, allCloudModels]);

  // --- ACTIVE MODEL READINESS (never claim "Ready" for a missing/incompatible model) ---
  const activeLlmDownloadState = llmDownloadStates[activeLlmId];
  const activeLlmIsAuto = Boolean(activeLlmModel?.isAuto || normActiveLlmId === 'auto');
  const activeLlmIsCloud = Boolean(activeLlmModel?.isCloud || activeLlmModel?.is_cloud);
  const activeLlmIsDownloaded = Boolean(activeLlmDownloadState?.status === 'downloaded');
  const activeLlmIsCompatible = (activeLlmIsCloud || activeLlmIsAuto)
    ? true
    : typeof activeLlmDownloadState?.compatible === 'boolean'
    ? activeLlmDownloadState.compatible
    : typeof activeLlmDownloadState?.is_supported === 'boolean'
    ? activeLlmDownloadState.is_supported
    : isModelSupported(activeLlmModel, hardwareProfile);
  const activeLlmIsReady = activeLlmIsAuto
    ? Boolean(anyConnectedCloudProvider || downloadedCompatibleLocalModels.length > 0)
    : activeLlmIsCloud
    ? true
    : (activeLlmIsDownloaded && activeLlmIsCompatible);

  // Smart hardware default: if the remembered local model is missing or locked,
  // switch once to the first downloaded + compatible local model.
  const autoSelectedLlmRef = useRef(false);
  useEffect(() => {
    if (!hardwareProfile) return;
    if (autoSelectedLlmRef.current) return;
    if (Object.keys(llmDownloadStates).length === 0) return; // wait for real statuses
    autoSelectedLlmRef.current = true;

    if (activeLlmIsCloud || activeLlmIsAuto || activeLlmIsReady) return;

    const downloadedCandidates = LLM_MODELS_CATALOG.filter((m) => {
      const state = llmDownloadStates[m.id];
      if (state?.status !== 'downloaded') return false;
      const compatible = typeof state.compatible === 'boolean'
        ? state.compatible
        : typeof state.is_supported === 'boolean'
        ? state.is_supported
        : isModelSupported(m, hardwareProfile);
      return compatible;
    });

    // Never auto-select a backend-only Intent Router as the chat model.
    const candidate = downloadedCandidates.find((m) => !isBackendRouterModel(m));
    if (!candidate) return;

    if (candidate.id !== activeLlmId) {
      setActiveLlmId(candidate.id);
      try { localStorage.setItem('mika_active_llm', candidate.id); } catch (_) {}
      setLlmLockWarning(null);
    }
  }, [activeLlmId, activeLlmIsAuto, activeLlmIsCloud, activeLlmIsReady, hardwareProfile, llmDownloadStates]);

  // If Cloud-Only unlocked and active model is a missing local model, switch cleanly to Auto (Smart)
  useEffect(() => {
    if (!routerStatusLoaded) return;
    if (!routerStatus.router_installed && routerStatus.has_cloud_key && !activeLlmIsCloud && !activeLlmIsAuto) {
      setActiveLlmId('auto');
      try { localStorage.setItem('mika_active_llm', 'auto'); } catch (_) {}
    }
  }, [routerStatusLoaded, routerStatus.router_installed, routerStatus.has_cloud_key, activeLlmIsCloud, activeLlmIsAuto]);

  const handleSelectLlmModel = useCallback(async (model, options = {}) => {
    if (!model) return;

    // Backend-only Intent Router can never become the active chat model while
    // any other local or cloud chat model is available.
    if (isBackendRouterModel(model)) {
      const hasOtherLocal = downloadedCompatibleLocalModels.some((m) => !isBackendRouterModel(m));
      const hasOtherCloud = Boolean(anyConnectedCloudProvider);
      if (hasOtherLocal || hasOtherCloud) {
        setLlmNotification({
          type: 'info',
          message: 'Gemma 4 E2B (Intent Router) runs in the backend — choose a chat model instead.'
        });
        setTimeout(() => setLlmNotification(null), 4500);
        return;
      }
    }

    if (model.id === 'auto' || model.isAuto) {
      setActiveLlmId('auto');
      localStorage.setItem('mika_active_llm', 'auto');
      if (!options.keepModalOpen) {
        setIsLlmSelectorOpen(false);
      }
      setLlmLockWarning(null);
      setModelLoadSuccess('Auto (Smart) router active');
      setTimeout(() => {
        setModelLoadSuccess(null);
      }, 3000);
      return;
    }

    if (model.isCloud) {
      setActiveLlmId(model.id);
      localStorage.setItem('mika_active_llm', model.id);
      if (!options.keepModalOpen) {
        setIsLlmSelectorOpen(false);
      }
      setLlmLockWarning(null);
      setModelLoadSuccess(`${model.name} (Cloud API) active`);
      setTimeout(() => {
        setModelLoadSuccess(null);
      }, 3000);
      return;
    }

    // Offline Switch Guard: require Gemma 4 E2B router before activating Local (Offline) models
    if (
      routerStatusLoaded &&
      !routerStatus.router_installed &&
      model.id !== 'gemma-4-e2b-router'
    ) {
      setOfflineRouterGuardModel(model);
      return;
    }

    // Strict Compatibility Enforcement: Actively block execution if model is unsupported by hardware
    const stateCompat = llmDownloadStates[model.id];
    const isSupported = (stateCompat?.compatible !== undefined)
      ? stateCompat.compatible
      : (stateCompat?.is_supported !== undefined)
      ? stateCompat.is_supported
      : isModelSupported(model, hardwareProfile);

    if (!isSupported || isCrashRisk(model, hardwareProfile) || isModelHardwareLocked(model, hardwareProfile)) {
      const reason = stateCompat?.lock_reason || stateCompat?.unsupported_reason || getModelUnsupportedReason(model, hardwareProfile);
      setCrashPreventionModal({
        model,
        userRam: Math.round(hardwareProfile?.total_ram_gb || hardwareProfile?.ram_gb || 16),
        requiredRam: model.min_ram_gb || model.minRam || 64,
        reason
      });
      return;
    }

    const isDownloaded = llmDownloadStates[model.id]?.status === 'downloaded';

    // Instant React State Toggling ("Use Model" -> "Active")
    setActiveLlmId(model.id);
    if (isDownloaded) {
      setLoadedLlmId(model.id);
    } else {
      setLoadedLlmId(null);
    }
    localStorage.setItem('mika_active_llm', model.id);
    if (!options.keepModalOpen) {
      setIsLlmSelectorOpen(false);
    }
    setLlmLockWarning(null);

    if (!isDownloaded) {
      // Selecting a model that is not on disk must never be presented as Ready.
      fetch(`${API_BASE_URL}/api/llm/select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: model.id, modelId: model.id })
      }).catch(() => {});
      return;
    }

    {
      // Async background RAM sync protected by 25-second watchdog
      const loadController = new AbortController();
      const loadTimeoutId = setTimeout(() => {
        loadController.abort();
        console.warn(`Watchdog: /api/llm/load for ${model.id} timed out after 25s.`);
      }, 25000);

      fetch(`${API_BASE_URL}/api/llm/load`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: model.id, modelId: model.id }),
        signal: loadController.signal
      })
      .then(res => {
        clearTimeout(loadTimeoutId);
        return res.json();
      })
      .catch(err => {
        clearTimeout(loadTimeoutId);
        console.warn("Background model load notice:", err);
      });
    }
  }, [hardwareProfile, llmDownloadStates, routerStatus.router_installed, routerStatusLoaded, setOfflineRouterGuardModel, downloadedCompatibleLocalModels, anyConnectedCloudProvider]);

  const findBestWorkingModel = useCallback((excludeModelId = null, requireAgentCapable = false, healthOverride = null) => {
    return pickBestWorkingModel({
      excludeModelId,
      requireAgentCapable,
      healthMap: healthOverride || cloudModelHealth || {},
      backendKeyStatus,
      apiKeys,
      syncedCloudModels,
      downloadedCompatibleLocalModels,
      autoAgentSupported
    });
  }, [cloudModelHealth, backendKeyStatus, apiKeys, syncedCloudModels, downloadedCompatibleLocalModels, autoAgentSupported]);

  const switchToWorkingModel = useCallback(async (excludeModelId = null, requireAgentCapable = false) => {
    const latestHealth = await refreshCloudModelHealth();
    const chosen = pickBestWorkingModel({
      excludeModelId,
      requireAgentCapable,
      healthMap: latestHealth || {},
      backendKeyStatus,
      apiKeys,
      syncedCloudModels,
      downloadedCompatibleLocalModels,
      autoAgentSupported
    });
    await handleSelectLlmModel(chosen, { keepModalOpen: true });
    return chosen;
  }, [refreshCloudModelHealth, backendKeyStatus, apiKeys, syncedCloudModels, downloadedCompatibleLocalModels, autoAgentSupported, handleSelectLlmModel]);

  // Active Model Guard: the backend-only Intent Router (gemma-4-e2b-router)
  // must never stay/become the active chat model while any other local or
  // cloud chat model is available.
  const routerActiveGuardRef = useRef(false);
  useEffect(() => {
    if (routerActiveGuardRef.current) return;
    if (String(activeLlmId || '').trim().toLowerCase() !== BACKEND_ROUTER_MODEL_ID) return;
    if (Object.keys(llmDownloadStates).length === 0) return; // wait for real statuses

    const hasOtherLocal = downloadedCompatibleLocalModels.some((m) => !isBackendRouterModel(m));
    const hasCloud = Boolean(anyConnectedCloudProvider);
    if (!hasOtherLocal && !hasCloud) return;

    routerActiveGuardRef.current = true;
    const chosen = findBestWorkingModel(activeLlmId);
    if (!chosen || !chosen.id || String(chosen.id).toLowerCase() === BACKEND_ROUTER_MODEL_ID) return;
    handleSelectLlmModel(chosen, { keepModalOpen: true });
  }, [
    activeLlmId,
    llmDownloadStates,
    downloadedCompatibleLocalModels,
    anyConnectedCloudProvider,
    findBestWorkingModel,
    handleSelectLlmModel
  ]);

  return {
    // LLM state
    activeLlmId,
    setActiveLlmId,
    isLlmSelectorOpen,
    setIsLlmSelectorOpen,
    llmFilter,
    setLlmFilter,
    llmLockWarning,
    setLlmLockWarning,
    deleteTargetModel,
    setDeleteTargetModel,
    llmNotification,
    setLlmNotification,
    hardwareProfile,
    setHardwareProfile,
    hasGpu,
    setHasGpu,
    crashPreventionModal,
    setCrashPreventionModal,
    isModelLoading,
    setIsModelLoading,
    modelLoadingTarget,
    setModelLoadingTarget,
    modelLoadSuccess,
    setModelLoadSuccess,
    modelLoadingError,
    setModelLoadingError,
    loadedLlmId,
    setLoadedLlmId,
    activeLlmModel,
    activeLlmIsAuto,
    activeLlmIsReady,
    activeLlmIsDownloaded,
    activeLlmIsCompatible,
    activeLlmIsCloud,
    autoAgentSupported,
    cloudModelHealth,
    refreshCloudModelHealth,
    findBestWorkingModel,
    switchToWorkingModel,
    recommendedModelId,
    recommendedModelObj,
    llmDownloadStates: downloads.llmDownloadStates,
    setLlmDownloadStates: downloads.setLlmDownloadStates,
    handleSelectLlmModel,
    handleDownloadLlm: downloads.handleDownloadLlm,
    handlePauseLlmDownload: downloads.handlePauseLlmDownload,
    handleCancelLlmDownload: downloads.handleCancelLlmDownload,
    handleDeleteLlmModel: downloads.handleDeleteLlmModel,
    handleRetryLlmDownload: downloads.handleRetryLlmDownload,
    routerStatus: downloads.routerStatus,
    routerStatusLoaded: downloads.routerStatusLoaded,
    refreshRouterStatus: downloads.refreshRouterStatus,
    offlineRouterGuardModel: downloads.offlineRouterGuardModel,
    setOfflineRouterGuardModel: downloads.setOfflineRouterGuardModel,

    // Universal Model Hub state & actions
    modelHubFamilies: downloads.modelHubFamilies,
    customHubModels: downloads.customHubModels,
    hubModelsMap: downloads.hubModelsMap,
    hubHardware: downloads.hubHardware,
    downloadQueueSnapshot: downloads.downloadQueueSnapshot,
    refreshLlmModels: downloads.refreshLlmModels,
    handleStartHfDownload: downloads.handleStartHfDownload,
    handleImportLocalModel: downloads.handleImportLocalModel,

    // Video state
    selectedVideoModel: video.selectedVideoModel,
    setSelectedVideoModel: video.setSelectedVideoModel,
    isVideoModelDropdownOpen: video.isVideoModelDropdownOpen,
    setIsVideoModelDropdownOpen: video.setIsVideoModelDropdownOpen,
    videoModelDropdownRef: video.videoModelDropdownRef,
    activeVideoModel: video.activeVideoModel,
    isVideoSettingsOpen: video.isVideoSettingsOpen,
    setIsVideoSettingsOpen: video.setIsVideoSettingsOpen,
    videoCapabilities: video.videoCapabilities,
    setVideoCapabilities: video.setVideoCapabilities,
    videoMasterDurations: video.videoMasterDurations,
    setVideoMasterDurations: video.setVideoMasterDurations,
    videoMasterRatios: video.videoMasterRatios,
    setVideoMasterRatios: video.setVideoMasterRatios,
    videoMasterResolutions: video.videoMasterResolutions,
    setVideoMasterResolutions: video.setVideoMasterResolutions,
    videoAspectRatio: video.videoAspectRatio,
    setVideoAspectRatio: video.setVideoAspectRatio,
    videoResolution: video.videoResolution,
    setVideoResolution: video.setVideoResolution,
    videoDuration: video.videoDuration,
    setVideoDuration: video.setVideoDuration,
    handleApplyVideoPreset: video.handleApplyVideoPreset,
    handleResetVideoDefaults: video.handleResetVideoDefaults,
    handleVideoModelChange: video.handleVideoModelChange,
    handleVideoRatioChange: video.handleVideoRatioChange,
    handleVideoResolutionChange: video.handleVideoResolutionChange,
    handleVideoDurationChange: video.handleVideoDurationChange,
    allowedRatios: video.allowedRatios,
    allowedResolutions: video.allowedResolutions,
    allowedDurations: video.allowedDurations,
    modelSupportedRatios: video.modelSupportedRatios,
    modelSupportedResolutions: video.modelSupportedResolutions,
    modelSupportedDurations: video.modelSupportedDurations,
    currentModelCap: video.currentModelCap,

    // API Keys & Cloud Sync state
    apiKeys: cloud.apiKeys,
    setApiKeys: cloud.setApiKeys,
    saveApiKeys: cloud.saveApiKeys,
    removeCloudApiKey: cloud.removeCloudApiKey,
    connectAutoApiKey: cloud.connectAutoApiKey,
    backendKeyStatus: cloud.backendKeyStatus,
    syncedCloudModels: cloud.syncedCloudModels,
    syncingProviders: cloud.syncingProviders,
    customCloudModels: cloud.customCloudModels,
    syncCloudModels: cloud.syncCloudModels,
    addCustomCloudModel: cloud.addCustomCloudModel
  };
}
