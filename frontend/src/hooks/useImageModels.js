import { useState, useRef, useEffect } from 'react';
import { API_BASE_URL } from '../utils/apiConfig';
import { INITIAL_IMAGE_MODELS_CATALOG } from '../constants/models';
import {
  getModelCapabilities,
  getModelStepProfile,
  getModelAspectRatios,
  isRatioOptionAllowed,
  isResolutionOptionAllowed,
  getClosestSupportedResolution,
  getTierKey
} from '../utils/modelCapabilities';

export function useImageModels({ setHasGpu } = {}) {
  const [aspectRatio, setAspectRatio] = useState('Square');
  const [outputResolution, setOutputResolution] = useState(() => {
    const saved = localStorage.getItem('mika_output_resolution');
    if (!saved) return 'Medium (768px)';
    const k = getTierKey(saved);
    if (k === '2048') return 'XL (2048px)';
    if (k === '1024') return 'Large (1024px)';
    if (k === '512') return 'Small (512px)';
    return 'Medium (768px)';
  });
  const [imageQuality, setImageQuality] = useState('Balanced');
  
  // Custom steps, style & negative prompt states
  const [customSteps, setCustomSteps] = useState(25);
  const [imageStyle, setImageStyle] = useState('Auto');
  const [negativePrompt, setNegativePrompt] = useState('');

  // Seed control
  const [seed, setSeed] = useState(-1);

  // Image presets & notices
  const [modelSwitchNotice, setModelSwitchNotice] = useState(null);
  const triggerButtonRef = useRef(null);
  const [savedUserPresets, setSavedUserPresets] = useState(() => {
    try {
      const plural = localStorage.getItem('mika_user_image_presets');
      if (plural) {
        const parsed = JSON.parse(plural);
        if (Array.isArray(parsed)) {
          return parsed.map((p, idx) => ({
            ...p,
            id: p.id || `custom-preset-${idx}-${Date.now()}`
          }));
        }
      }
      const single = localStorage.getItem('mika_user_image_preset');
      if (single) {
        const parsed = JSON.parse(single);
        if (parsed) {
          return [{
            ...parsed,
            id: parsed.id || 'custom-preset-1'
          }];
        }
      }
      return [];
    } catch (e) {
      return [];
    }
  });

  // LoRA management states
  const [availableLoras, setAvailableLoras] = useState([]);
  const [activeLoraId, setActiveLoraId] = useState('none');
  const [loraScale, setLoraScale] = useState(0.75);
  const [isUploadingLora, setIsUploadingLora] = useState(false);
  const [loraUploadProgress, setLoraUploadProgress] = useState(0);

  // Image settings modal & model manager states
  const [isImageSettingsOpen, setIsImageSettingsOpen] = useState(false);
  const [availableModels, setAvailableModels] = useState(INITIAL_IMAGE_MODELS_CATALOG);
  const [activeModelId, setActiveModelId] = useState('sd-1-5');
  const [failedLogos, setFailedLogos] = useState(() => new Set());

  // Derive active model and its dynamic step & aspect ratio & output resolution profiles
  const activeModel = availableModels.find(m => m.id === activeModelId) || availableModels.find(m => m.is_active) || availableModels[0];
  const activeCapabilities = getModelCapabilities(activeModel);
  const activeStepProfile = getModelStepProfile(activeModel);
  const activeModelRatioConfig = getModelAspectRatios(activeModel);
  const supportedRatios = activeModelRatioConfig.ratios;
  const supportsNegativePrompt = activeStepProfile?.type !== 'Turbo';

  // Sync outputResolution to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('mika_output_resolution', outputResolution);
    } catch (e) {}
  }, [outputResolution]);

  // Forceful Auto-Correction State Logic: validate current resolution, aspectRatio, and steps against active model capabilities
  const prevActiveModelIdRef = useRef(activeModelId);
  useEffect(() => {
    if (prevActiveModelIdRef.current !== activeModelId) {
      prevActiveModelIdRef.current = activeModelId;
      const targetModel = availableModels.find(m => m.id === activeModelId) || { id: activeModelId };
      const targetCaps = getModelCapabilities(targetModel);
      const newProfile = getModelStepProfile(targetModel);
      
      // Auto fallback if previously selected ratio is not allowed for the new model
      if (!isRatioOptionAllowed(aspectRatio, targetCaps)) {
        setAspectRatio(targetCaps.allowedRatios[0] || 'Square');
      }

      // Auto-fallback: If switching to a model that does not support current outputResolution, forcefully reset to closest/highest supported fallback
      if (!isResolutionOptionAllowed(outputResolution, targetCaps)) {
        const fallbackTier = getClosestSupportedResolution(outputResolution, targetCaps.allowedResolutions);
        setOutputResolution(fallbackTier);
      }

      // Auto-Reset Quality to Balanced and clamp steps to maxSteps
      setImageQuality('Balanced');
      setCustomSteps(Math.min(newProfile.balanced, targetCaps.maxSteps));
    }
  }, [activeModelId, availableModels, aspectRatio, outputResolution]);

  // Reactive fallback if activeCapabilities change and settings violate capabilities
  useEffect(() => {
    if (!isRatioOptionAllowed(aspectRatio, activeCapabilities)) {
      setAspectRatio(activeCapabilities.allowedRatios[0] || 'Square');
    }
  }, [activeCapabilities, aspectRatio]);

  useEffect(() => {
    if (!isResolutionOptionAllowed(outputResolution, activeCapabilities)) {
      const fallbackTier = getClosestSupportedResolution(outputResolution, activeCapabilities.allowedResolutions);
      setOutputResolution(fallbackTier);
    }
  }, [activeCapabilities, outputResolution]);

  useEffect(() => {
    if (customSteps > activeCapabilities.maxSteps) {
      setCustomSteps(activeCapabilities.maxSteps);
    } else if (customSteps < (activeCapabilities.minSteps || 1)) {
      setCustomSteps(activeCapabilities.minSteps || 1);
    }
  }, [activeCapabilities, customSteps]);

  const [downloadState, setDownloadState] = useState({ active: false, percent: 0, speed: '', status: 'idle' });
  const [modelLoading, setModelLoading] = useState(false);
  const [modelToDelete, setModelToDelete] = useState(null);
  const [isDeletingModel, setIsDeletingModel] = useState(false);
  const [inlineDeleteId, setInlineDeleteId] = useState(null);
  const [showSettingsToast, setShowSettingsToast] = useState(false);
  const [modelErrorAlert, setModelErrorAlert] = useState(null);

  // Hardware profile & custom local models states
  const [systemInfo, setSystemInfo] = useState(null);
  const [customModelsFolder, setCustomModelsFolder] = useState('');
  const [totalStorageUsed, setTotalStorageUsed] = useState('0.00 GB');
  const [isUploadingCustom, setIsUploadingCustom] = useState(false);
  const [customUploadProgress, setCustomUploadProgress] = useState(0);

  // Hugging Face authentication states
  const [hfToken, setHfToken] = useState('');
  const [hasHfToken, setHasHfToken] = useState(false);
  const [hfTokenMasked, setHfTokenMasked] = useState('');
  const [isSavingHfToken, setIsSavingHfToken] = useState(false);
  const [hfTokenVisibility, setHfTokenVisibility] = useState(false);
  const [hfTokenStatusMsg, setHfTokenStatusMsg] = useState(null);

  const downloadTimeoutRef = useRef(null);
  const downloadStartTimeRef = useRef(null);
  const hasFetchedCompletedRef = useRef(false);

  const fetchModels = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/models`);
      const data = await res.json();
      if (data && data.models) {
        setAvailableModels(data.models);
        if (data.active_model_id) setActiveModelId(data.active_model_id);
        if (data.download_state) setDownloadState(data.download_state);
        if (data.system_info) setSystemInfo(data.system_info);
        if (data.storage_used) setTotalStorageUsed(data.storage_used);
        if (data.custom_folder) setCustomModelsFolder(data.custom_folder);
        if (data.has_hf_token !== undefined) setHasHfToken(Boolean(data.has_hf_token));
        if (data.hf_token_masked !== undefined) setHfTokenMasked(data.hf_token_masked);
      }
    } catch (e) {}
  };

  const fetchHfToken = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/get-token`);
      const data = await res.json();
      if (data) {
        setHasHfToken(Boolean(data.has_token));
        setHfTokenMasked(data.token_masked || '');
      }
    } catch (e) {
      console.error("Failed to fetch HF token:", e);
    }
  };

  const handleSaveHfToken = async (tokenValue = hfToken) => {
    try {
      setIsSavingHfToken(true);
      setHfTokenStatusMsg(null);
      const res = await fetch(`${API_BASE_URL}/api/save-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tokenValue })
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setHasHfToken(Boolean(data.has_token));
        setHfTokenMasked(data.token_masked || '');
        setHfTokenStatusMsg({ 
          type: 'success', 
          text: data.has_token ? "Token saved to .env securely!" : "Token removed." 
        });
        if (data.has_token) {
          setHfToken('');
        }
        setTimeout(() => setHfTokenStatusMsg(null), 3500);
      } else {
        setHfTokenStatusMsg({ type: 'error', text: data.error || 'Failed to save token.' });
      }
    } catch (err) {
      setHfTokenStatusMsg({ type: 'error', text: 'Network error connecting to backend.' });
    } finally {
      setIsSavingHfToken(false);
    }
  };

  const handleClearHfToken = async () => {
    await handleSaveHfToken('');
  };

  const fetchSystemInfo = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/system-profile`);
      const data = await res.json();
      if (data) {
        setSystemInfo(data);
        if (typeof data.has_gpu !== 'undefined' && typeof setHasGpu === 'function') {
          setHasGpu(Boolean(data.has_gpu));
        }
      }
    } catch (e) {
      try {
        const fallbackRes = await fetch(`${API_BASE_URL}/system-info`);
        const fallbackData = await fallbackRes.json();
        if (fallbackData) {
          setSystemInfo(fallbackData);
          if (typeof fallbackData.has_gpu !== 'undefined' && typeof setHasGpu === 'function') {
            setHasGpu(Boolean(fallbackData.has_gpu));
          }
        }
      } catch (err) {}
    }
  };

  const handleOpenModelsFolder = async () => {
    try {
      await fetch(`${API_BASE_URL}/open-models-folder`, { method: 'POST' });
    } catch (e) {
      console.error("Failed to open folder:", e);
    }
  };

  const handleUploadCustomModel = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!name.endsWith('.safetensors') && !name.endsWith('.ckpt')) {
      alert("Please select a .safetensors or .ckpt model file.");
      return;
    }
    try {
      setIsUploadingCustom(true);
      setCustomUploadProgress(10);
      const formData = new FormData();
      formData.append('file', file);
      
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE_URL}/upload-custom-model`, true);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const pct = Math.round((event.loaded / event.total) * 100);
          setCustomUploadProgress(pct);
        }
      };
      xhr.onload = async () => {
        setIsUploadingCustom(false);
        setCustomUploadProgress(0);
        if (xhr.status === 200) {
          await fetchModels();
          setShowSettingsToast(true);
          setTimeout(() => setShowSettingsToast(false), 2500);
        } else {
          try {
            const errData = JSON.parse(xhr.responseText);
            alert(errData.error || "Failed to upload model.");
          } catch (_) {
            alert("Failed to upload model.");
          }
        }
      };
      xhr.onerror = () => {
        setIsUploadingCustom(false);
        setCustomUploadProgress(0);
        alert("Network error while uploading model.");
      };
      xhr.send(formData);
    } catch (err) {
      setIsUploadingCustom(false);
      console.error(err);
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const fetchLoras = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/loras`);
      const data = await res.json();
      if (data && data.loras) {
        setAvailableLoras(data.loras);
      }
    } catch (e) {
      console.error("Failed to fetch LoRAs:", e);
    }
  };

  const handleOpenLorasFolder = async () => {
    try {
      await fetch(`${API_BASE_URL}/api/open-loras-folder`, { method: 'POST' });
    } catch (e) {
      console.error("Failed to open LoRA folder:", e);
    }
  };

  const handleUploadLora = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!name.endsWith('.safetensors') && !name.endsWith('.bin')) {
      alert("Please select a .safetensors or .bin LoRA file.");
      return;
    }
    try {
      setIsUploadingLora(true);
      setLoraUploadProgress(15);
      const formData = new FormData();
      formData.append('file', file);
      
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE_URL}/api/upload-lora`, true);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const pct = Math.round((event.loaded / event.total) * 100);
          setLoraUploadProgress(pct);
        }
      };
      xhr.onload = async () => {
        setIsUploadingLora(false);
        setLoraUploadProgress(0);
        if (xhr.status === 200) {
          await fetchLoras();
          setActiveLoraId(file.name);
          setShowSettingsToast(true);
          setTimeout(() => setShowSettingsToast(false), 2500);
        } else {
          try {
            const errData = JSON.parse(xhr.responseText);
            alert(errData.error || "Failed to upload LoRA.");
          } catch (_) {
            alert("Failed to upload LoRA.");
          }
        }
      };
      xhr.onerror = () => {
        setIsUploadingLora(false);
        setLoraUploadProgress(0);
        alert("Network error while uploading LoRA.");
      };
      xhr.send(formData);
    } catch (err) {
      setIsUploadingLora(false);
      console.error(err);
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  useEffect(() => {
    fetchModels();
    fetchSystemInfo();
    fetchLoras();
    fetchHfToken();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (modelErrorAlert) {
      const timer = setTimeout(() => {
        setModelErrorAlert(null);
      }, 7500);
      return () => clearTimeout(timer);
    }
  }, [modelErrorAlert]);

  const handleDownloadModel = async (modelId) => {
    try {
      const targetModel = availableModels.find(m => m.id === modelId);
      const modelName = targetModel ? targetModel.name : modelId;

      if (targetModel && (targetModel.is_cloud || targetModel.isCloud)) {
        setModelErrorAlert(`${modelName} is a Cloud API model and does not require downloading.`);
        return;
      }
      if (targetModel && targetModel.compatible === false) {
        setModelErrorAlert(targetModel.lock_reason || `${modelName} is locked on this machine's hardware.`);
        return;
      }

      if (downloadTimeoutRef.current) {
        clearTimeout(downloadTimeoutRef.current);
        downloadTimeoutRef.current = null;
      }

      setDownloadState({
        active: true,
        percent: 0,
        speed: 'Connecting...',
        model_id: modelId,
        model_name: modelName,
        status: 'downloading',
        error: null
      });
      setModelErrorAlert(null);

      downloadStartTimeRef.current = Date.now();
      downloadTimeoutRef.current = setTimeout(async () => {
        console.warn(`Watchdog: Download for ${modelId} remained at 0% for >15s. Triggering cancel & retry.`);
        try {
          await fetch(`${API_BASE_URL}/cancel-download`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model_id: modelId })
          });
        } catch (err) {}
        setDownloadState({
          active: false,
          percent: 0,
          speed: 'Timed out',
          model_id: modelId,
          model_name: modelName,
          status: 'error',
          error: 'Download Failed: Connection timed out at 0% after 15 seconds. Please click Retry.'
        });
        setModelErrorAlert(`Download Failed for ${modelName}: Connection timed out after 15 seconds.`);
      }, 15000);

      const response = await fetch(`${API_BASE_URL}/download-model`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: modelId })
      });

      const data = await response.json();
      if (!response.ok || data.status === 'busy' || data.error) {
        if (downloadTimeoutRef.current) {
          clearTimeout(downloadTimeoutRef.current);
          downloadTimeoutRef.current = null;
        }
        const errMsg = data.message || data.error || 'Failed to start download';
        setDownloadState({
          active: false,
          percent: 0,
          speed: 'Failed',
          model_id: modelId,
          model_name: modelName,
          status: 'error',
          error: errMsg
        });
        setModelErrorAlert(`Download error: ${errMsg}`);
      } else {
        fetchModels();
      }
    } catch (e) {
      console.error("Error starting download:", e);
      if (downloadTimeoutRef.current) {
        clearTimeout(downloadTimeoutRef.current);
        downloadTimeoutRef.current = null;
      }
      setDownloadState({
        active: false,
        percent: 0,
        speed: 'Network Error',
        model_id: modelId,
        status: 'error',
        error: e.message || 'Network error'
      });
      setModelErrorAlert(`Network error starting download: ${e.message}`);
    }
  };

  const handleCancelDownload = async (modelId) => {
    const targetId = modelId || downloadState.model_id;
    try {
      if (downloadTimeoutRef.current) {
        clearTimeout(downloadTimeoutRef.current);
        downloadTimeoutRef.current = null;
      }

      setDownloadState(prev => ({
        ...prev,
        speed: 'Canceling...',
        status: 'canceling'
      }));

      const response = await fetch(`${API_BASE_URL}/cancel-download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: targetId })
      });

      if (response.ok) {
        await response.json();
        setDownloadState({
          active: false,
          percent: 0,
          speed: 'Canceled',
          model_id: targetId,
          model_name: downloadState.model_name,
          status: 'canceled',
          error: 'Download canceled'
        });
      } else {
        throw new Error(`Failed to cancel: ${response.status}`);
      }
      fetchModels();
    } catch (e) {
      console.error("Failed to cancel download:", e);
      setDownloadState({
        active: false,
        percent: 0,
        speed: 'Canceled',
        model_id: targetId,
        status: 'canceled',
        error: 'Download canceled'
      });
    }
  };

  const handleSelectModel = async (modelId) => {
    try {
      const preTarget = availableModels.find(m => m.id === modelId);
      if (preTarget && preTarget.compatible === false) {
        setModelErrorAlert(preTarget.lock_reason || `${preTarget.name} is locked on this machine's hardware.`);
        return;
      }
      setModelLoading(true);
      setModelErrorAlert(null);
      const res = await fetch(`${API_BASE_URL}/select-model`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: modelId })
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        const newActiveId = data.active_model_id || modelId;
        setActiveModelId(newActiveId);

        const targetModel = availableModels.find(m => m.id === newActiveId) || INITIAL_IMAGE_MODELS_CATALOG.find(m => m.id === newActiveId) || { id: newActiveId, name: modelId };
        const targetCaps = getModelCapabilities(targetModel);
        const newProfile = getModelStepProfile(targetModel);
        const adjustments = [];
        if (!isRatioOptionAllowed(aspectRatio, targetCaps)) {
          const fallbackRatio = targetCaps.allowedRatios[0] || 'Square';
          setAspectRatio(fallbackRatio);
          adjustments.push(`aspect ratio to ${fallbackRatio}`);
        }
        if (!isResolutionOptionAllowed(outputResolution, targetCaps)) {
          const fallback = getClosestSupportedResolution(outputResolution, targetCaps.allowedResolutions);
          setOutputResolution(fallback);
          adjustments.push(`resolution to ${fallback.split(' ')[0]}`);
        }
        setImageQuality('Balanced');
        setCustomSteps(Math.min(newProfile.balanced, targetCaps.maxSteps));

        if (adjustments.length > 0) {
          setModelSwitchNotice(`Switched to ${targetModel.name}. Settings were adjusted (${adjustments.join(', ')}) to match the model's supported capabilities.`);
        } else {
          setModelSwitchNotice(null);
        }

        fetchModels();
      } else {
        const errorMsg = data?.error || "Failed to load custom model: Insufficient hardware memory.";
        setModelErrorAlert(errorMsg);
      }
    } catch (e) {
      console.error("Failed to select model:", e);
      setModelErrorAlert("Failed to load model: Insufficient hardware memory or server error.");
    } finally {
      setModelLoading(false);
    }
  };

  const handleDeleteModel = async (modelId) => {
    try {
      setIsDeletingModel(true);
      setModelErrorAlert(null);
      const res = await fetch(`${API_BASE_URL}/delete-model`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: modelId })
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setModelToDelete(null);
        setInlineDeleteId(null);
        if (downloadState && downloadState.model_id === modelId) {
          setDownloadState({ active: false, percent: 0, speed: '', model_id: null, status: 'idle', error: null });
        }
        if (data.active_model_id) {
          setActiveModelId(data.active_model_id);
        }
        await fetchModels();
      } else {
        const errorMsg = data?.error || 'Failed to delete model';
        setModelErrorAlert(errorMsg);
        alert(errorMsg);
      }
    } catch (e) {
      setModelErrorAlert('Failed to connect to backend.');
      alert('Failed to connect to backend.');
    } finally {
      setIsDeletingModel(false);
      setInlineDeleteId(null);
    }
  };

  return {
    aspectRatio,
    setAspectRatio,
    outputResolution,
    setOutputResolution,
    imageQuality,
    setImageQuality,
    customSteps,
    setCustomSteps,
    imageStyle,
    setImageStyle,
    negativePrompt,
    setNegativePrompt,
    seed,
    setSeed,
    modelSwitchNotice,
    setModelSwitchNotice,
    triggerButtonRef,
    savedUserPresets,
    setSavedUserPresets,
    availableLoras,
    setAvailableLoras,
    activeLoraId,
    setActiveLoraId,
    loraScale,
    setLoraScale,
    isUploadingLora,
    setIsUploadingLora,
    loraUploadProgress,
    setLoraUploadProgress,
    isImageSettingsOpen,
    setIsImageSettingsOpen,
    availableModels,
    setAvailableModels,
    activeModelId,
    setActiveModelId,
    failedLogos,
    setFailedLogos,
    activeModel,
    activeCapabilities,
    activeStepProfile,
    supportedRatios,
    supportsNegativePrompt,
    downloadState,
    setDownloadState,
    modelLoading,
    setModelLoading,
    modelToDelete,
    setModelToDelete,
    isDeletingModel,
    setIsDeletingModel,
    inlineDeleteId,
    setInlineDeleteId,
    showSettingsToast,
    setShowSettingsToast,
    modelErrorAlert,
    setModelErrorAlert,
    systemInfo,
    setSystemInfo,
    customModelsFolder,
    setCustomModelsFolder,
    totalStorageUsed,
    setTotalStorageUsed,
    isUploadingCustom,
    setIsUploadingCustom,
    customUploadProgress,
    setCustomUploadProgress,
    hfToken,
    setHfToken,
    hasHfToken,
    setHasHfToken,
    hfTokenMasked,
    setHfTokenMasked,
    isSavingHfToken,
    setIsSavingHfToken,
    hfTokenVisibility,
    setHfTokenVisibility,
    hfTokenStatusMsg,
    setHfTokenStatusMsg,
    fetchModels,
    fetchHfToken,
    handleSaveHfToken,
    handleClearHfToken,
    fetchSystemInfo,
    handleOpenModelsFolder,
    handleUploadCustomModel,
    fetchLoras,
    handleOpenLorasFolder,
    handleUploadLora,
    handleDownloadModel,
    handleCancelDownload,
    handleSelectModel,
    handleDeleteModel,
    downloadTimeoutRef,
    hasFetchedCompletedRef
  };
}
