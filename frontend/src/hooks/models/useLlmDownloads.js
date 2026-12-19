import { useState, useRef, useEffect, useCallback } from 'react';
import { API_BASE_URL } from '../../utils/apiConfig';
import { LLM_MODELS_CATALOG } from '../../constants/models';
import {
  isCrashRisk,
  isModelHardwareLocked,
  isModelSupported,
  getModelUnsupportedReason
} from '../../utils/modelCapabilities';

export function useLlmDownloads({
  hardwareProfile,
  setSystemInfo,
  setCrashPreventionModal,
  setLlmNotification,
  loadedLlmId,
  setLoadedLlmId
}) {
  const [routerStatus, setRouterStatus] = useState({
    router_model_id: 'gemma-4-e2b-router',
    router_installed: false,
    has_cloud_key: false,
    offline_unlocked: false,
    app_unlocked: true
  });
  const [routerStatusLoaded, setRouterStatusLoaded] = useState(false);
  const [offlineRouterGuardModel, setOfflineRouterGuardModel] = useState(null);
  const llmPauseRequestedRef = useRef({});

  // --- LLM DOWNLOAD MANAGER STATE ---
  const [llmDownloadStates, setLlmDownloadStates] = useState(() => {
    try {
      const saved = localStorage.getItem('mika_llm_downloads');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const llmAbortControllersRef = useRef({});

  const refreshRouterStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/router/status`);
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      if (data && typeof data === 'object') {
        setRouterStatus(data);
        setRouterStatusLoaded(true);
        return data;
      }
    } catch {}
    return null;
  }, []);

  useEffect(() => {
    refreshRouterStatus();
  }, [refreshRouterStatus]);

  useEffect(() => {
    const fetchLlmStatuses = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/llm/models`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.models) {
            setLlmDownloadStates(prev => {
              const updated = { ...prev };
              Object.entries(data.models).forEach(([mId, info]) => {
                const isSupported = typeof info.compatible === 'boolean' ? info.compatible : Boolean(info.is_supported);
                const reason = info.incompatibility_reason || info.lock_reason || info.unsupported_reason || null;
                const runsOn = info.runs_on || (info.is_cloud ? 'cloud' : 'cpu');
                const minRam = info.min_ram_gb;
                const reqGpu = info.requires_gpu;
                const minVram = info.min_vram_gb;
                const speedBadge = info.speed_badge || null;
                const estimatedRamGb = info.estimated_ram_gb ?? null;
                const safeRamBudgetGb = info.safe_ram_budget_gb ?? null;

                const isCurrentlyActiveStream = Boolean(llmAbortControllersRef.current[mId]);
                const isServerDownloading = Boolean(info.is_downloading);
                const isServerQueued = Boolean(info.is_queued);
                const queuePosition = Number(info.queue_position || 0);
                const hasPartial = Boolean(info.has_partial || info.partial_bytes > 0);

                if (info.downloaded) {
                  const sizeLabel = `${info.size_gb || 9.0} GB`;
                  updated[mId] = { 
                    status: 'downloaded', 
                    percent: 100, 
                    speed: '', 
                    downloaded: sizeLabel,
                    total: sizeLabel,
                    error: null,
                    has_partial: false,
                    queue_position: 0,
                    compatible: isSupported,
                    lock_reason: reason,
                    incompatibility_reason: reason,
                    runs_on: runsOn,
                    speed_badge: speedBadge,
                    estimated_ram_gb: estimatedRamGb,
                    safe_ram_budget_gb: safeRamBudgetGb,
                    is_supported: isSupported,
                    unsupported_reason: reason,
                    min_ram_gb: minRam,
                    requires_gpu: reqGpu,
                    min_vram_gb: minVram
                  };
                } else if (isServerQueued) {
                  updated[mId] = {
                    ...(updated[mId] || {}),
                    status: 'queued',
                    queue_position: queuePosition || 1,
                    speed: `Queued (#${queuePosition || 1})`,
                    has_partial: hasPartial,
                    partial_bytes: info.partial_bytes || 0,
                    compatible: isSupported,
                    lock_reason: reason,
                    incompatibility_reason: reason,
                    runs_on: runsOn,
                    speed_badge: speedBadge,
                    estimated_ram_gb: estimatedRamGb,
                    safe_ram_budget_gb: safeRamBudgetGb,
                    is_supported: isSupported,
                    unsupported_reason: reason,
                    min_ram_gb: minRam,
                    requires_gpu: reqGpu,
                    min_vram_gb: minVram
                  };
                } else if (isCurrentlyActiveStream || isServerDownloading) {
                  updated[mId] = {
                    ...(updated[mId] || {}),
                    status: 'downloading',
                    queue_position: 0,
                    percent: info.download_percent ?? updated[mId]?.percent ?? 0,
                    speed: info.download_speed || updated[mId]?.speed || 'Downloading...',
                    downloaded: info.download_downloaded || updated[mId]?.downloaded || '',
                    total: info.download_total || updated[mId]?.total || '',
                    has_partial: hasPartial,
                    compatible: isSupported,
                    lock_reason: reason,
                    incompatibility_reason: reason,
                    runs_on: runsOn,
                    speed_badge: speedBadge,
                    estimated_ram_gb: estimatedRamGb,
                    safe_ram_budget_gb: safeRamBudgetGb,
                    is_supported: isSupported,
                    unsupported_reason: reason,
                    min_ram_gb: minRam,
                    requires_gpu: reqGpu,
                    min_vram_gb: minVram
                  };
                } else if (hasPartial) {
                  const totalBytesGuess = (Number(info.size_gb || 0) > 0 ? Number(info.size_gb) : 9.0) * (1024 ** 3);
                  const pct = Math.min(99, Math.round((info.partial_bytes / totalBytesGuess) * 100));
                  const dlMb = Math.round(info.partial_bytes / (1024 ** 2));
                  updated[mId] = {
                    ...(updated[mId] || {}),
                    status: 'paused',
                    percent: pct,
                    speed: '',
                    downloaded: `${dlMb} MB`,
                    total: `${info.size_gb || 3.1} GB`,
                    has_partial: true,
                    partial_bytes: info.partial_bytes,
                    queue_position: 0,
                    error: null,
                    compatible: isSupported,
                    lock_reason: reason,
                    incompatibility_reason: reason,
                    runs_on: runsOn,
                    speed_badge: speedBadge,
                    estimated_ram_gb: estimatedRamGb,
                    safe_ram_budget_gb: safeRamBudgetGb,
                    is_supported: isSupported,
                    unsupported_reason: reason,
                    min_ram_gb: minRam,
                    requires_gpu: reqGpu,
                    min_vram_gb: minVram
                  };
                } else if (!updated[mId] || updated[mId].status !== 'error') {
                  updated[mId] = { 
                    status: 'not_downloaded', 
                    percent: 0, 
                    speed: '', 
                    error: null,
                    compatible: isSupported,
                    lock_reason: reason,
                    incompatibility_reason: reason,
                    runs_on: runsOn,
                    speed_badge: speedBadge,
                    estimated_ram_gb: estimatedRamGb,
                    safe_ram_budget_gb: safeRamBudgetGb,
                    is_supported: isSupported,
                    unsupported_reason: reason,
                    min_ram_gb: minRam,
                    requires_gpu: reqGpu,
                    min_vram_gb: minVram
                  };
                } else {
                  updated[mId] = {
                    ...updated[mId],
                    compatible: isSupported,
                    lock_reason: reason,
                    incompatibility_reason: reason,
                    runs_on: runsOn,
                    speed_badge: speedBadge,
                    estimated_ram_gb: estimatedRamGb,
                    safe_ram_budget_gb: safeRamBudgetGb,
                    is_supported: isSupported,
                    unsupported_reason: reason,
                    min_ram_gb: minRam,
                    requires_gpu: reqGpu,
                    min_vram_gb: minVram
                  };
                }
              });
              try { localStorage.setItem('mika_llm_downloads', JSON.stringify(updated)); } catch (_) {}
              return updated;
            });
          }
          if (data && data.current_loaded_model) {
            setLoadedLlmId(data.current_loaded_model);
          }
          if (data && data.system_hardware && typeof setSystemInfo === 'function') {
            setSystemInfo(prev => ({ ...(prev || {}), ...data.system_hardware }));
          }
        }
      } catch (e) {
        console.warn("Could not fetch remote LLM download statuses:", e);
      }
    };
    fetchLlmStatuses();
  }, [setSystemInfo, setLoadedLlmId]);

  const handleDownloadLlm = async (modelId) => {
    const targetModel = LLM_MODELS_CATALOG.find(m => m.id === modelId) || { id: modelId, minRam: 64, sizeGb: 9.0 };
    const dlState = llmDownloadStates[modelId];

    // Hardware Compatibility Hard Lock — backend verdict (incl. CPU·Slower/Hybrid) is source of truth when known
    const backendKnown = typeof dlState?.compatible === 'boolean' || typeof dlState?.is_supported === 'boolean';
    const isSupported = backendKnown
      ? Boolean(dlState.compatible ?? dlState.is_supported)
      : isModelSupported(targetModel, hardwareProfile);

    if (!isSupported || (!backendKnown && (isCrashRisk(targetModel, hardwareProfile) || isModelHardwareLocked(targetModel, hardwareProfile)))) {
      const reason = dlState?.incompatibility_reason || dlState?.unsupported_reason || dlState?.lock_reason || getModelUnsupportedReason(targetModel, hardwareProfile);
      setCrashPreventionModal({
        model: targetModel,
        userRam: Math.round(hardwareProfile?.total_ram_gb || hardwareProfile?.ram_gb || 16),
        requiredRam: targetModel.min_ram_gb || targetModel.minRam || 64,
        reason
      });
      console.warn(`Download blocked for ${modelId}: Incompatible hardware (${reason})`);
      return;
    }

    if (llmAbortControllersRef.current[modelId]) {
      return;
    }
    const controller = new AbortController();
    llmAbortControllersRef.current[modelId] = controller;
    llmPauseRequestedRef.current[modelId] = false;

    const existingPct = dlState?.status === 'paused' ? (dlState?.percent || 0) : 0;
    const nominalTotal = `${targetModel.sizeGb || 9.0} GB`;

    setLlmDownloadStates(prev => {
      const next = {
        ...prev,
        [modelId]: {
          ...(prev[modelId] || {}),
          status: 'downloading',
          percent: existingPct,
          speed: 'Connecting...',
          downloaded: dlState?.status === 'paused' ? (dlState?.downloaded || '0 MB') : '0 MB',
          total: nominalTotal,
          error: null
        }
      };
      try { localStorage.setItem('mika_llm_downloads', JSON.stringify(next)); } catch (_) {}
      return next;
    });

    try {
      const res = await fetch(`${API_BASE_URL}/api/llm/download`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream'
        },
        body: JSON.stringify({ model_id: modelId, modelId: modelId, resume: true }),
        signal: controller.signal
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        if (errJson.status === 'hardware_blocked') {
          setCrashPreventionModal({
            model: targetModel,
            userRam: Math.round(errJson.user_ram || hardwareProfile?.ram_gb || 16),
            requiredRam: errJson.required_ram || targetModel.minRam || 64
          });
        }
        throw new Error(errJson.error || `Server responded with ${res.status}`);
      }

      if (!res.body || typeof res.body.getReader !== 'function') {
        throw new Error('Streaming response body unavailable in this browser.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completedReceived = false;

      const processSseLine = (line) => {
        if (!line.trim() || !line.startsWith('data:')) return false;
        try {
          const jsonStr = line.replace(/^data:\s*/, '').trim();
          if (!jsonStr) return false;
          const data = JSON.parse(jsonStr);

          if (data.status === 'completed' || data.percent >= 100) {
            completedReceived = true;
            setLlmDownloadStates(prev => {
              const next = {
                ...prev,
                [modelId]: {
                  ...(prev[modelId] || {}),
                  status: 'downloaded',
                  percent: 100,
                  speed: '',
                  downloaded: data.downloaded || nominalTotal,
                  total: data.total || nominalTotal,
                  error: null
                }
              };
              try { localStorage.setItem('mika_llm_downloads', JSON.stringify(next)); } catch (_) {}
              return next;
            });
            setLlmNotification({
              type: 'success',
              message: `${targetModel.name || modelId} download complete and ready to use!`
            });
            setTimeout(() => setLlmNotification(null), 4500);
            refreshRouterStatus();
            if (modelId === 'gemma-4-e2b-router') {
              setOfflineRouterGuardModel(null);
            }
            return true;
          }

          if (data.status === 'queued') {
            const qPos = Number(data.queue_position || 1);
            setLlmDownloadStates(prev => {
              const next = {
                ...prev,
                [modelId]: {
                  ...(prev[modelId] || {}),
                  status: 'queued',
                  queue_position: qPos,
                  percent: data.percent ?? prev[modelId]?.percent ?? 0,
                  speed: data.speed || `Queued (#${qPos})`,
                  total: data.total || nominalTotal,
                  partial_bytes: data.partial_bytes ?? prev[modelId]?.partial_bytes ?? 0,
                  error: null
                }
              };
              try { localStorage.setItem('mika_llm_downloads', JSON.stringify(next)); } catch (_) {}
              return next;
            });
            return false;
          }

          if (data.status === 'paused') {
            completedReceived = true;
            setLlmDownloadStates(prev => {
              const next = {
                ...prev,
                [modelId]: {
                  ...(prev[modelId] || {}),
                  status: 'paused',
                  percent: data.percent ?? prev[modelId]?.percent ?? 0,
                  speed: '',
                  downloaded: data.downloaded || prev[modelId]?.downloaded || '0 MB',
                  total: data.total || nominalTotal,
                  partial_bytes: data.partial_bytes ?? prev[modelId]?.partial_bytes ?? 0,
                  error: null
                }
              };
              try { localStorage.setItem('mika_llm_downloads', JSON.stringify(next)); } catch (_) {}
              return next;
            });
            return true;
          }

          if (data.status === 'canceled') {
            completedReceived = true;
            setLlmDownloadStates(prev => {
              const next = {
                ...prev,
                [modelId]: {
                  ...(prev[modelId] || {}),
                  status: 'not_downloaded',
                  percent: 0,
                  speed: '',
                  error: null
                }
              };
              try { localStorage.setItem('mika_llm_downloads', JSON.stringify(next)); } catch (_) {}
              return next;
            });
            setLlmNotification({
              type: 'info',
              message: `Download canceled for ${targetModel.name || modelId}.`
            });
            setTimeout(() => setLlmNotification(null), 3500);
            return true;
          }

          if (data.status === 'error') {
            throw new Error(data.error || 'Download failed on server.');
          }

          setLlmDownloadStates(prev => ({
            ...prev,
            [modelId]: {
              ...(prev[modelId] || {}),
              status: 'downloading',
              percent: data.percent ?? prev[modelId]?.percent ?? 0,
              speed: data.speed || prev[modelId]?.speed || '',
              downloaded: data.downloaded || prev[modelId]?.downloaded || '',
              total: data.total || prev[modelId]?.total || nominalTotal,
              error: null
            }
          }));
        } catch (pe) {
          if (pe.message && !pe.message.includes('JSON')) {
            throw pe;
          }
        }
        return false;
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (processSseLine(line)) {
            delete llmAbortControllersRef.current[modelId];
            return;
          }
        }
      }

      if (buffer.trim()) {
        for (const tailLine of buffer.split('\n')) {
          if (processSseLine(tailLine)) {
            delete llmAbortControllersRef.current[modelId];
            return;
          }
        }
      }

      if (!completedReceived) {
        // Confirm real disk status with backend before declaring success or failure
        const statusRes = await fetch(`${API_BASE_URL}/api/llm/models`).catch(() => null);
        const statusJson = statusRes && statusRes.ok ? await statusRes.json().catch(() => null) : null;
        if (statusJson?.models?.[modelId]?.downloaded) {
          setLlmDownloadStates(prev => {
            const next = {
              ...prev,
              [modelId]: {
                ...(prev[modelId] || {}),
                status: 'downloaded',
                percent: 100,
                speed: '',
                error: null
              }
            };
            try { localStorage.setItem('mika_llm_downloads', JSON.stringify(next)); } catch (_) {}
            return next;
          });
          refreshRouterStatus();
        } else {
          throw new Error('Download stream ended before completion. Please retry.');
        }
      }
      delete llmAbortControllersRef.current[modelId];
    } catch (err) {
      if (err.name === 'AbortError') {
        if (llmPauseRequestedRef.current[modelId]) {
          llmPauseRequestedRef.current[modelId] = false;
          setLlmDownloadStates(prev => {
            const next = {
              ...prev,
              [modelId]: {
                ...(prev[modelId] || {}),
                status: 'paused',
                speed: '',
                error: null
              }
            };
            try { localStorage.setItem('mika_llm_downloads', JSON.stringify(next)); } catch (_) {}
            return next;
          });
          delete llmAbortControllersRef.current[modelId];
          return;
        }
        console.log(`Download for ${modelId} aborted via AbortController.`);
        try {
          await fetch(`${API_BASE_URL}/api/models/cancel-download`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model_id: modelId, modelId: modelId })
          });
        } catch (_) {}

        setLlmDownloadStates(prev => {
          const next = {
            ...prev,
            [modelId]: {
              ...(prev[modelId] || {}),
              status: 'not_downloaded',
              percent: 0,
              speed: '',
              error: null
            }
          };
          try { localStorage.setItem('mika_llm_downloads', JSON.stringify(next)); } catch (_) {}
          return next;
        });
        setLlmNotification({
          type: 'info',
          message: `Download canceled for ${targetModel.name || modelId}.`
        });
        setTimeout(() => setLlmNotification(null), 3500);
      } else {
        console.error(`Download error for ${modelId}:`, err);
        const errMsg = err.message || 'Download failed. Click Retry to resume.';
        setLlmDownloadStates(prev => {
          const next = {
            ...prev,
            [modelId]: {
              ...(prev[modelId] || {}),
              status: 'error',
              percent: prev[modelId]?.percent || 0,
              speed: '',
              error: errMsg
            }
          };
          try { localStorage.setItem('mika_llm_downloads', JSON.stringify(next)); } catch (_) {}
          return next;
        });
        setLlmNotification({
          type: 'error',
          message: `Download failed: ${errMsg}`
        });
        setTimeout(() => setLlmNotification(null), 6000);
      }
      delete llmAbortControllersRef.current[modelId];
    }
  };

  const handlePauseLlmDownload = async (modelId) => {
    llmPauseRequestedRef.current[modelId] = true;
    try {
      const res = await fetch(`${API_BASE_URL}/api/llm/pause`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: modelId, modelId: modelId })
      });
      const data = await res.json().catch(() => ({}));
      setLlmDownloadStates(prev => {
        const next = {
          ...prev,
          [modelId]: {
            ...(prev[modelId] || {}),
            status: 'paused',
            speed: '',
            partial_bytes: data?.partial_bytes ?? prev[modelId]?.partial_bytes ?? 0,
            error: null
          }
        };
        try { localStorage.setItem('mika_llm_downloads', JSON.stringify(next)); } catch (_) {}
        return next;
      });
    } catch (_) {}
    if (llmAbortControllersRef.current[modelId]) {
      setTimeout(() => {
        if (llmAbortControllersRef.current[modelId]) {
          llmAbortControllersRef.current[modelId].abort();
        }
      }, 200);
    }
  };

  const handleCancelLlmDownload = async (modelId) => {
    llmPauseRequestedRef.current[modelId] = false;
    const targetModel = LLM_MODELS_CATALOG.find(m => m.id === modelId) || { name: modelId };
    if (llmAbortControllersRef.current[modelId]) {
      llmAbortControllersRef.current[modelId].abort();
    }
    try {
      await fetch(`${API_BASE_URL}/api/models/cancel-download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: modelId, modelId: modelId })
      });
    } catch (_) {}

    setLlmDownloadStates(prev => {
      const next = {
        ...prev,
        [modelId]: {
          ...(prev[modelId] || {}),
          status: 'not_downloaded',
          percent: 0,
          speed: '',
          error: null
        }
      };
      try { localStorage.setItem('mika_llm_downloads', JSON.stringify(next)); } catch (_) {}
      return next;
    });

    setLlmNotification({
      type: 'info',
      message: `Download canceled for ${targetModel.name || modelId}.`
    });
    setTimeout(() => setLlmNotification(null), 3500);
  };

  const handleDeleteLlmModel = async (modelId) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/llm/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: modelId, modelId: modelId })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Server error while deleting model');
      }

      setLlmDownloadStates(prev => {
        const next = {
          ...prev,
          [modelId]: {
            ...(prev[modelId] || {}),
            status: 'not_downloaded',
            percent: 0,
            speed: '',
            error: null
          }
        };
        try { localStorage.setItem('mika_llm_downloads', JSON.stringify(next)); } catch (_) {}
        return next;
      });
      if (loadedLlmId === modelId) {
        setLoadedLlmId(null);
      }

      const targetModel = LLM_MODELS_CATALOG.find(m => m.id === modelId);
      const freedGb = targetModel?.sizeGb || 9.0;
      setLlmNotification({
        type: 'success',
        message: `Deleted ${targetModel?.name || modelId}. Freed ~${freedGb} GB of local disk space.`
      });
      setTimeout(() => setLlmNotification(null), 4500);
      refreshRouterStatus();
    } catch (e) {
      console.error("Delete failed:", e);
      setLlmNotification({
        type: 'error',
        message: `Failed to delete ${modelId}: ${e.message}`
      });
      setTimeout(() => setLlmNotification(null), 4500);
    }
  };

  const handleRetryLlmDownload = (modelId) => {
    setLlmDownloadStates(prev => {
      const next = {
        ...prev,
        [modelId]: {
          ...(prev[modelId] || {}),
          status: 'downloading',
          percent: 0,
          speed: 'Reconnecting...',
          error: null
        }
      };
      return next;
    });
    handleDownloadLlm(modelId);
  };

  return {
    llmDownloadStates,
    setLlmDownloadStates,
    handleDownloadLlm,
    handlePauseLlmDownload,
    handleCancelLlmDownload,
    handleDeleteLlmModel,
    handleRetryLlmDownload,
    routerStatus,
    routerStatusLoaded,
    refreshRouterStatus,
    offlineRouterGuardModel,
    setOfflineRouterGuardModel
  };
}
