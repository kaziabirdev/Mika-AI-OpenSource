import { useState, useRef, useEffect, useMemo } from 'react';
import { API_BASE_URL } from '../../utils/apiConfig';
import {
  DEFAULT_VIDEO_DURATIONS,
  DEFAULT_VIDEO_RATIOS,
  DEFAULT_VIDEO_RESOLUTIONS,
  DEFAULT_VIDEO_MODEL_CAPABILITIES,
  VIDEO_MODEL_ALIASES,
  VIDEO_MODELS_REGISTRY
} from '../../constants/models';
import { resolveVideoSettings } from '../../utils/modelCapabilities';

// A GPU-only local video model is never a valid default on a CPU-only machine.
const isVideoModelGpuLocked = (model, gpuAvailable) => {
  if (!model) return false;
  const isCloudModel = Boolean(model.isCloud || model.is_cloud);
  if (isCloudModel) return false;
  return Boolean((model.requiresGpu || model.requires_gpu) && !gpuAvailable);
};

export function useVideoModelState({ hardwareProfile, hasGpu }) {
  // Video Generation Model Registry State
  const [selectedVideoModel, setSelectedVideoModel] = useState(() => {
    try {
      const saved = localStorage.getItem('mika_video_model');
      const canon = VIDEO_MODEL_ALIASES[saved] || saved;
      return canon || 'ltx-video';
    } catch {
      return 'ltx-video';
    }
  });

  // A GPU-only local video model is never a valid default on a CPU-only machine.
  const [isVideoModelDropdownOpen, setIsVideoModelDropdownOpen] = useState(false);
  const videoModelDropdownRef = useRef(null);
  const activeVideoModel = VIDEO_MODELS_REGISTRY.find(m => m.id === (VIDEO_MODEL_ALIASES[selectedVideoModel] || selectedVideoModel)) || VIDEO_MODELS_REGISTRY[0];

  // Video Settings Modal & Parameters State
  const [isVideoSettingsOpen, setIsVideoSettingsOpen] = useState(false);
  const [videoCapabilities, setVideoCapabilities] = useState(DEFAULT_VIDEO_MODEL_CAPABILITIES);
  const [videoMasterDurations, setVideoMasterDurations] = useState(DEFAULT_VIDEO_DURATIONS);
  const [videoMasterRatios, setVideoMasterRatios] = useState(DEFAULT_VIDEO_RATIOS);
  const [videoMasterResolutions, setVideoMasterResolutions] = useState(DEFAULT_VIDEO_RESOLUTIONS);

  const [videoAspectRatio, setVideoAspectRatio] = useState(() => {
    try {
      return localStorage.getItem('mika_video_aspect_ratio') || '16:9';
    } catch {
      return '16:9';
    }
  });
  const [videoResolution, setVideoResolution] = useState(() => {
    try {
      return localStorage.getItem('mika_video_resolution') || '720p';
    } catch {
      return '720p';
    }
  });
  const [videoDuration, setVideoDuration] = useState(() => {
    try {
      const saved = localStorage.getItem('mika_video_duration');
      if (saved === '4s' || saved === 'Long') return '4s';
      if (saved === '2s' || saved === 'Short') return '2s';
      return saved || '4s';
    } catch {
      return '4s';
    }
  });

  const handleApplyVideoPreset = (preset) => {
    const resolved = resolveVideoSettings(
      selectedVideoModel,
      { ratio: preset.ratio, resolution: preset.resolution, duration: preset.duration },
      videoCapabilities
    );
    setVideoAspectRatio(resolved.ratio);
    setVideoResolution(resolved.resolution);
    setVideoDuration(resolved.duration);
    try {
      localStorage.setItem('mika_video_aspect_ratio', resolved.ratio);
      localStorage.setItem('mika_video_resolution', resolved.resolution);
      localStorage.setItem('mika_video_duration', resolved.duration);
    } catch (e) {}
  };

  const handleResetVideoDefaults = () => {
    // Smart default: GPU machines can use the local LTX model, CPU-only machines
    // default to a compatible cloud model instead of a locked GPU-only checkpoint.
    const cloudFallback = VIDEO_MODELS_REGISTRY.find(m => m.isCloud || m.is_cloud);
    const defaultModel = hasGpu ? 'ltx-video' : (cloudFallback?.id || 'ltx-video');
    const resolved = resolveVideoSettings(defaultModel, { ratio: '16:9', resolution: '720p', duration: '4s' }, videoCapabilities);
    setSelectedVideoModel(defaultModel);
    setVideoAspectRatio(resolved.ratio);
    setVideoResolution(resolved.resolution);
    setVideoDuration(resolved.duration);
    try {
      localStorage.setItem('mika_video_model', defaultModel);
      localStorage.setItem('mika_video_aspect_ratio', resolved.ratio);
      localStorage.setItem('mika_video_resolution', resolved.resolution);
      localStorage.setItem('mika_video_duration', resolved.duration);
    } catch (e) {}
  };

  const handleVideoModelChange = (newModelId) => {
    const canonicalId = VIDEO_MODEL_ALIASES[newModelId] || newModelId;
    const resolved = resolveVideoSettings(
      canonicalId,
      { ratio: videoAspectRatio, resolution: videoResolution, duration: videoDuration },
      videoCapabilities
    );
    setSelectedVideoModel(canonicalId);
    setVideoAspectRatio(resolved.ratio);
    setVideoResolution(resolved.resolution);
    setVideoDuration(resolved.duration);
    try {
      localStorage.setItem('mika_video_model', canonicalId);
      localStorage.setItem('mika_video_aspect_ratio', resolved.ratio);
      localStorage.setItem('mika_video_resolution', resolved.resolution);
      localStorage.setItem('mika_video_duration', resolved.duration);
    } catch (err) {}
  };

  const handleVideoRatioChange = (newRatio) => {
    const resolved = resolveVideoSettings(
      selectedVideoModel,
      { ratio: newRatio, resolution: videoResolution, duration: videoDuration },
      videoCapabilities
    );
    setVideoAspectRatio(resolved.ratio);
    setVideoResolution(resolved.resolution);
    setVideoDuration(resolved.duration);
    try {
      localStorage.setItem('mika_video_aspect_ratio', resolved.ratio);
      localStorage.setItem('mika_video_resolution', resolved.resolution);
      localStorage.setItem('mika_video_duration', resolved.duration);
    } catch (err) {}
  };

  const handleVideoResolutionChange = (newRes) => {
    const resolved = resolveVideoSettings(
      selectedVideoModel,
      { ratio: videoAspectRatio, resolution: newRes, duration: videoDuration },
      videoCapabilities
    );
    setVideoResolution(resolved.resolution);
    setVideoDuration(resolved.duration);
    try {
      localStorage.setItem('mika_video_resolution', resolved.resolution);
      localStorage.setItem('mika_video_duration', resolved.duration);
    } catch (err) {}
  };

  const handleVideoDurationChange = (newDur) => {
    setVideoDuration(newDur);
    try {
      localStorage.setItem('mika_video_duration', newDur);
    } catch (err) {}
  };

  const {
    allowedRatios,
    allowedResolutions,
    allowedDurations,
    modelSupportedRatios,
    modelSupportedResolutions,
    modelSupportedDurations,
    currentModelCap
  } = useMemo(() => {
    const canonicalId = VIDEO_MODEL_ALIASES[selectedVideoModel] || selectedVideoModel;
    const cap = videoCapabilities?.[canonicalId] || videoCapabilities?.['ltx-video'] || Object.values(videoCapabilities || {})[0];
    const combos = cap?.combos || {};

    const allRatios = Object.keys(combos);
    const ratiosSet = new Set(allRatios);

    const resMap = combos[videoAspectRatio] || {};
    const resolutionsSet = new Set(Object.keys(resMap));

    const durationsSet = new Set(resMap[videoResolution] || []);

    const allRes = new Set();
    const allDur = new Set();
    Object.values(combos).forEach((rMap) => {
      Object.entries(rMap).forEach(([res, durs]) => {
        allRes.add(res);
        if (Array.isArray(durs)) durs.forEach((d) => allDur.add(d));
      });
    });

    return {
      allowedRatios: ratiosSet,
      allowedResolutions: resolutionsSet,
      allowedDurations: durationsSet,
      modelSupportedRatios: Array.from(ratiosSet),
      modelSupportedResolutions: Array.from(allRes),
      modelSupportedDurations: Array.from(allDur),
      currentModelCap: cap
    };
  }, [selectedVideoModel, videoAspectRatio, videoResolution, videoCapabilities]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (videoModelDropdownRef.current && !videoModelDropdownRef.current.contains(e.target)) {
        setIsVideoModelDropdownOpen(false);
      }
    };
    if (isVideoModelDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isVideoModelDropdownOpen]);

  useEffect(() => {
    if (!isVideoSettingsOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsVideoSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVideoSettingsOpen]);

  // Smart video default: auto-migrate away from a GPU-only model on CPU-only machines.
  useEffect(() => {
    if (!hardwareProfile) return;
    const canonical = VIDEO_MODEL_ALIASES[selectedVideoModel] || selectedVideoModel;
    const current = VIDEO_MODELS_REGISTRY.find(m => m.id === canonical);
    if (!current || !isVideoModelGpuLocked(current, hardwareProfile.has_gpu)) return;

    const fallback = VIDEO_MODELS_REGISTRY.find(m => (m.isCloud || m.is_cloud) && !isVideoModelGpuLocked(m, hardwareProfile.has_gpu))
      || VIDEO_MODELS_REGISTRY.find(m => !isVideoModelGpuLocked(m, hardwareProfile.has_gpu));
    if (!fallback || fallback.id === canonical) return;

    const resolved = resolveVideoSettings(
      fallback.id,
      { ratio: videoAspectRatio, resolution: videoResolution, duration: videoDuration },
      videoCapabilities
    );
    setSelectedVideoModel(fallback.id);
    setVideoAspectRatio(resolved.ratio);
    setVideoResolution(resolved.resolution);
    setVideoDuration(resolved.duration);
    try {
      localStorage.setItem('mika_video_model', fallback.id);
      localStorage.setItem('mika_video_aspect_ratio', resolved.ratio);
      localStorage.setItem('mika_video_resolution', resolved.resolution);
      localStorage.setItem('mika_video_duration', resolved.duration);
    } catch (_) {}
  }, [hardwareProfile, selectedVideoModel, videoAspectRatio, videoResolution, videoDuration, videoCapabilities]);

  useEffect(() => {
    const fetchVideoCapabilities = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/video/capabilities`);
        if (res.ok) {
          const data = await res.json();
          if (data?.capabilities) setVideoCapabilities(data.capabilities);
          if (Array.isArray(data?.durations)) setVideoMasterDurations(data.durations);
          if (Array.isArray(data?.ratios)) setVideoMasterRatios(data.ratios);
          if (Array.isArray(data?.resolutions)) setVideoMasterResolutions(data.resolutions);
        }
      } catch (err) {
        console.warn("Could not fetch video capabilities:", err);
      }
    };
    fetchVideoCapabilities();
  }, []);

  return {
    selectedVideoModel,
    setSelectedVideoModel,
    isVideoModelDropdownOpen,
    setIsVideoModelDropdownOpen,
    videoModelDropdownRef,
    activeVideoModel,
    isVideoSettingsOpen,
    setIsVideoSettingsOpen,
    videoCapabilities,
    setVideoCapabilities,
    videoMasterDurations,
    setVideoMasterDurations,
    videoMasterRatios,
    setVideoMasterRatios,
    videoMasterResolutions,
    setVideoMasterResolutions,
    videoAspectRatio,
    setVideoAspectRatio,
    videoResolution,
    setVideoResolution,
    videoDuration,
    setVideoDuration,
    handleApplyVideoPreset,
    handleResetVideoDefaults,
    handleVideoModelChange,
    handleVideoRatioChange,
    handleVideoResolutionChange,
    handleVideoDurationChange,
    allowedRatios,
    allowedResolutions,
    allowedDurations,
    modelSupportedRatios,
    modelSupportedResolutions,
    modelSupportedDurations,
    currentModelCap
  };
}
