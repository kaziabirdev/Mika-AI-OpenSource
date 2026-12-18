import {
  MODEL_STEP_PROFILES,
  MODEL_CAPABILITY_MATRIX,
  ASPECT_RATIO_CONFIGS_512,
  ASPECT_RATIO_CONFIGS_1024,
  RESOLUTION_PIXEL_MATRIX,
  DEFAULT_VIDEO_MODEL_CAPABILITIES,
  VIDEO_MODEL_ALIASES
} from '../constants/models';

export const normalizeTierName = (val) => {
  const s = String(val || '').toLowerCase();
  if (s.includes('xl') || s.includes('2048') || s.includes('4k')) return 'XL';
  if (s.includes('large') || s.includes('1024') || s.includes('1080')) return 'Large';
  if (s.includes('medium') || s.includes('768') || s.includes('720')) return 'Medium';
  if (s.includes('small') || s.includes('512') || s.includes('480')) return 'Small';
  return 'Medium';
};

export const getTierFullName = (tierShortOrFull) => {
  const t = normalizeTierName(tierShortOrFull);
  if (t === 'XL') return 'XL (2048px)';
  if (t === 'Large') return 'Large (1024px)';
  if (t === 'Small') return 'Small (512px)';
  return 'Medium (768px)';
};

export const getModelCapabilities = (modelOrId) => {
  const modelId = typeof modelOrId === 'string' ? modelOrId : (modelOrId?.id || '');
  const modelObj = typeof modelOrId === 'object' ? modelOrId : null;

  if (modelObj?.allowedResolutions && modelObj?.allowedRatios && modelObj?.maxSteps) {
    return {
      allowedResolutions: modelObj.allowedResolutions,
      allowedRatios: modelObj.allowedRatios,
      maxSteps: modelObj.maxSteps,
      minSteps: modelObj.minSteps || (modelObj.maxSteps <= 8 ? 1 : 10),
      defaultSteps: modelObj.defaultSteps || modelObj.steps_recommended || (modelObj.maxSteps <= 4 ? 4 : 25)
    };
  }

  if (MODEL_CAPABILITY_MATRIX[modelId]) {
    return MODEL_CAPABILITY_MATRIX[modelId];
  }

  const name = String(modelObj?.name || modelId || '').toLowerCase();
  const cat = String(modelObj?.category || '').toLowerCase();
  const isTurbo = name.includes('turbo') || name.includes('sana') || name.includes('schnell') || cat === 'fast';
  const isLcm = name.includes('lcm') || name.includes('lightning') || name.includes('8step');
  const isXl = name.includes('xl') || name.includes('flux') || name.includes('hunyuan') || name.includes('3.5') || name.includes('ideogram') || name.includes('qwen') || cat.includes('flagship');

  const maxSteps = isTurbo ? 4 : isLcm ? 8 : 50;
  const allowedResolutions = (name.includes('flux') || name.includes('hunyuan'))
    ? ['Medium', 'Large', 'XL']
    : isXl
      ? ['Small', 'Medium', 'Large']
      : ['Small', 'Medium'];

  const allowedRatios = (modelId === 'sd-turbo' || name.includes('sd-turbo'))
    ? ['Square']
    : ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'];

  return {
    allowedResolutions,
    allowedRatios,
    maxSteps,
    minSteps: maxSteps <= 8 ? 1 : 10,
    defaultSteps: maxSteps <= 4 ? 4 : 25
  };
};

export const isResolutionOptionAllowed = (resVal, modelOrCaps) => {
  const caps = modelOrCaps?.allowedResolutions ? modelOrCaps : getModelCapabilities(modelOrCaps);
  const target = normalizeTierName(resVal);
  return caps.allowedResolutions.some(r => normalizeTierName(r) === target);
};

export const isRatioOptionAllowed = (ratioId, modelOrCaps) => {
  const caps = modelOrCaps?.allowedRatios ? modelOrCaps : getModelCapabilities(modelOrCaps);
  return caps.allowedRatios.includes(ratioId);
};

export const getClosestSupportedResolution = (currentRes, allowedResolutions) => {
  const order = ['Small', 'Medium', 'Large', 'XL'];
  const allowedNorm = (allowedResolutions || ['Small', 'Medium']).map(normalizeTierName);
  const currentNorm = normalizeTierName(currentRes);

  if (allowedNorm.includes(currentNorm)) {
    return getTierFullName(currentNorm);
  }

  const currentIdx = order.indexOf(currentNorm);
  let bestTier = allowedNorm[0];
  let minDiff = 999;

  for (const tier of allowedNorm) {
    const idx = order.indexOf(tier);
    const diff = Math.abs(idx - currentIdx);
    if (diff < minDiff) {
      minDiff = diff;
      bestTier = tier;
    } else if (diff === minDiff && idx > order.indexOf(bestTier)) {
      bestTier = tier;
    }
  }

  return getTierFullName(bestTier);
};

export const getModelStepProfile = (modelOrId) => {
  const modelId = typeof modelOrId === 'string' ? modelOrId : (modelOrId?.id || '');
  if (MODEL_STEP_PROFILES[modelId]) {
    return MODEL_STEP_PROFILES[modelId];
  }
  const name = (typeof modelOrId === 'object' ? (modelOrId?.name || '') : String(modelOrId || '')).toLowerCase();
  const category = (typeof modelOrId === 'object' ? (modelOrId?.category || '') : '').toLowerCase();
  
  if (name.includes('turbo') || name.includes('lightning') || name.includes('schnell') || name.includes('sana') || category === 'fast') {
    return { fast: 1, balanced: 2, ultra: 4, minCustom: 1, maxCustom: 4, stepIncrement: 1, type: 'Turbo', badge: 'Turbo Profile' };
  }
  return { fast: 15, balanced: 25, ultra: 40, minCustom: 10, maxCustom: 50, stepIncrement: 5, type: 'Standard', badge: 'Standard Profile' };
};

export const getModelAspectRatios = (modelOrId) => {
  const caps = getModelCapabilities(modelOrId);
  const modelId = typeof modelOrId === 'string' ? modelOrId : (modelOrId?.id || '');
  const modelObj = typeof modelOrId === 'object' ? modelOrId : null;
  const name = (modelObj?.name || modelId || '').toLowerCase();
  const type = (modelObj?.type || '').toLowerCase();

  const is512 = 
    modelId === 'sd-1-5' || 
    modelId === 'sd-turbo' ||
    name.includes('sd-turbo') ||
    modelId === 'z-image-turbo' || 
    modelId === 'glm-image' || 
    type === 'sd15' || 
    (!name.includes('xl') && !name.includes('flux') && !name.includes('3.5') && !name.includes('ideogram') && !name.includes('hunyuan') && !name.includes('sana') && !name.includes('qwen') && !name.includes('design') && type !== 'sdxl');

  return {
    baseResolution: is512 ? 512 : 1024,
    ratios: is512 ? ASPECT_RATIO_CONFIGS_512 : ASPECT_RATIO_CONFIGS_1024,
    allowedRatioIds: caps.allowedRatios
  };
};

export const getTierKey = (resStr) => {
  const s = String(resStr || '').toLowerCase();
  if (s.includes('4k') || s.includes('2048') || s.includes('xl')) return '2048';
  if (s.includes('1080') || s.includes('1024') || s.includes('large') || s.includes('fhd')) return '1024';
  if (s.includes('480') || s.includes('512') || s.includes('small')) return '512';
  return '768';
};

export const calculateResolutionDimensions = (ratioId, resTier) => {
  const tierKey = getTierKey(resTier);
  const cleanRatioId = ratioId || 'Square';
  if (RESOLUTION_PIXEL_MATRIX[tierKey] && RESOLUTION_PIXEL_MATRIX[tierKey][cleanRatioId]) {
    return RESOLUTION_PIXEL_MATRIX[tierKey][cleanRatioId];
  }
  const baseH = tierKey === '2048' ? 2048 : tierKey === '1024' ? 1024 : tierKey === '512' ? 512 : 768;
  let wRatio = 1, hRatio = 1;
  if (cleanRatioId === 'Wide' || cleanRatioId.includes('16:9')) { wRatio = 16; hRatio = 9; }
  else if (cleanRatioId === 'Tall' || cleanRatioId.includes('9:16')) { wRatio = 9; hRatio = 16; }
  else if (cleanRatioId === 'Standard' || cleanRatioId.includes('4:3')) { wRatio = 4; hRatio = 3; }
  else if (cleanRatioId === 'Portrait' || cleanRatioId.includes('3:4')) { wRatio = 3; hRatio = 4; }
  else if (cleanRatioId === 'Social' || cleanRatioId.includes('4:5')) { wRatio = 4; hRatio = 5; }
  else if (cleanRatioId === 'Cinematic' || cleanRatioId.includes('21:9')) { wRatio = 21; hRatio = 9; }

  let w = Math.round((baseH * wRatio) / hRatio);
  let h = baseH;
  if (wRatio < hRatio) {
    w = baseH;
    h = Math.round((baseH * hRatio) / wRatio);
  }
  w = Math.round(w / 8) * 8;
  h = Math.round(h / 8) * 8;
  return { width: w, height: h };
};

export const getModelSupportedResolutions = (model) => {
  const caps = getModelCapabilities(model);
  if (caps && Array.isArray(caps.allowedResolutions) && caps.allowedResolutions.length > 0) {
    return caps.allowedResolutions.map(getTierFullName);
  }
  return ['Small (512px)', 'Medium (768px)'];
};

export const isResolutionSupported = (resStr, supportedList) => {
  if (!supportedList || !Array.isArray(supportedList) || supportedList.length === 0) return true;
  const targetKey = getTierKey(resStr);
  return supportedList.some(item => getTierKey(item) === targetKey || item === resStr);
};

export const getHighestSupportedResolution = (supportedList) => {
  const list = supportedList || ['Small (512px)', 'Medium (768px)'];
  const preferenceOrder = ['XL (2048px)', 'Large (1024px)', 'Medium (768px)', 'Small (512px)'];
  for (const tier of preferenceOrder) {
    if (isResolutionSupported(tier, list)) {
      return tier;
    }
  }
  return list[list.length - 1] || 'Medium (768px)';
};

export function resolveVideoSettings(modelId, currentSettings, capabilities = DEFAULT_VIDEO_MODEL_CAPABILITIES) {
  const canonicalId = VIDEO_MODEL_ALIASES[modelId] || modelId || 'ltx-video';
  const modelCap = capabilities?.[canonicalId] || capabilities?.['ltx-video'] || Object.values(capabilities || {})[0];
  const combos = modelCap?.combos || {};
  
  const validRatios = Object.keys(combos);
  if (validRatios.length === 0) {
    return {
      ratio: currentSettings?.ratio || '16:9',
      resolution: currentSettings?.resolution || '720p',
      duration: currentSettings?.duration || '4s'
    };
  }

  // 1. Ratio resolution
  let resolvedRatio = currentSettings?.ratio;
  if (resolvedRatio === 'Wide') resolvedRatio = '16:9';
  if (resolvedRatio === 'Tall' || resolvedRatio === 'Portrait') resolvedRatio = '9:16';
  if (resolvedRatio === 'Square') resolvedRatio = '1:1';

  if (!resolvedRatio || !combos[resolvedRatio]) {
    resolvedRatio = validRatios.includes('16:9') ? '16:9' : validRatios[0];
  }

  // 2. Resolution resolution
  const resCombos = combos[resolvedRatio] || {};
  const validResolutions = Object.keys(resCombos);
  let resolvedRes = currentSettings?.resolution;
  if (!resolvedRes || !resCombos[resolvedRes]) {
    const currentNum = parseInt(String(resolvedRes || '720p').replace(/\D/g, ''), 10) || 720;
    resolvedRes = validResolutions.reduce((closest, candidate) => {
      const candidateNum = parseInt(candidate.replace(/\D/g, ''), 10) || 0;
      const closestNum = parseInt(closest.replace(/\D/g, ''), 10) || 0;
      return Math.abs(candidateNum - currentNum) < Math.abs(closestNum - currentNum) ? candidate : closest;
    }, validResolutions[0]);
  }

  // 3. Duration resolution
  const validDurations = resCombos[resolvedRes] || [];
  let resolvedDur = currentSettings?.duration;
  if (resolvedDur === 'Short') resolvedDur = '2s';
  if (resolvedDur === 'Long') resolvedDur = '4s';

  if (!resolvedDur || !validDurations.includes(resolvedDur)) {
    const currentDurNum = parseInt(String(resolvedDur || '4s').replace(/\D/g, ''), 10) || 4;
    resolvedDur = validDurations.reduce((closest, candidate) => {
      const candidateNum = parseInt(candidate.replace(/\D/g, ''), 10) || 0;
      const closestNum = parseInt(closest.replace(/\D/g, ''), 10) || 0;
      return Math.abs(candidateNum - currentDurNum) < Math.abs(closestNum - currentDurNum) ? candidate : closest;
    }, validDurations[0]);
  }

  return {
    ratio: resolvedRatio,
    resolution: resolvedRes,
    duration: resolvedDur
  };
}

// OS Safety Buffer: Reserve 6 GB of RAM strictly for host OS and background services
// to prevent severe freezing, thrashing, and pagefile swapping during local model inference.
export const OS_RAM_BUFFER_GB = 6;

export const isModelSupported = (model, hwProfile = null) => {
  if (!model) return false;
  if (model.isCloud || model.is_cloud) return true;
  if (typeof model.compatible === 'boolean') {
    return model.compatible;
  }
  if (typeof model.is_supported === 'boolean') {
    return model.is_supported;
  }
  const rawTotalRam = Number(hwProfile?.total_ram_gb ?? hwProfile?.ram_gb ?? 16.0);
  const nominalTotalRam = Math.abs(Math.round(rawTotalRam) - rawTotalRam) <= 0.6 ? Math.round(rawTotalRam) : rawTotalRam;
  const safeAvailableRam = Number(
    hwProfile?.safe_ram_gb ??
    hwProfile?.safe_available_ram_gb ??
    Math.max(0, nominalTotalRam - OS_RAM_BUFFER_GB)
  );

  const hasGpu = Boolean(hwProfile?.has_gpu);
  const gpuVram = Number(hwProfile?.gpu_vram_gb ?? hwProfile?.vram_gb ?? 0.0);
  const minRam = Number(model.min_ram_gb ?? model.minRam ?? 8);
  const requiresGpu = Boolean(model.requires_gpu ?? model.requiresGpu);
  const minVram = Number(model.min_vram_gb ?? model.minVram ?? 0);

  // Strict check: safe available RAM (total - 6GB) must be >= model's min_ram_gb
  const ramOk = safeAvailableRam >= minRam;
  const gpuOk = !requiresGpu || (hasGpu && gpuVram >= minVram);
  return Boolean(ramOk && gpuOk);
};

export const getModelUnsupportedReason = (model, hwProfile = null) => {
  if (!model) return 'Hardware requirements not met';
  if (model.lock_reason) return model.lock_reason;
  if (model.unsupported_reason) return model.unsupported_reason;

  const rawTotalRam = Number(hwProfile?.total_ram_gb ?? hwProfile?.ram_gb ?? 16.0);
  const nominalTotalRam = Math.abs(Math.round(rawTotalRam) - rawTotalRam) <= 0.6 ? Math.round(rawTotalRam) : rawTotalRam;
  const safeAvailableRam = Number(
    hwProfile?.safe_ram_gb ??
    hwProfile?.safe_available_ram_gb ??
    Math.max(0, nominalTotalRam - OS_RAM_BUFFER_GB)
  );

  const hasGpu = Boolean(hwProfile?.has_gpu);
  const minRam = Number(model.min_ram_gb ?? model.minRam ?? 8);
  const requiresGpu = Boolean(model.requires_gpu ?? model.requiresGpu);
  const minVram = Number(model.min_vram_gb ?? model.minVram ?? 0);

  const ramOk = safeAvailableRam >= minRam;
  const gpuOk = !requiresGpu || (hasGpu && (Number(hwProfile?.gpu_vram_gb ?? hwProfile?.vram_gb ?? 0.0) >= minVram));
  const safeRamDisplay = Math.round(safeAvailableRam);

  if (!ramOk && !gpuOk) {
    return `Requires ~${minRam} GB RAM (Safe available: ~${safeRamDisplay} GB) & Dedicated GPU`;
  }
  if (!ramOk) {
    return `Requires ~${minRam} GB RAM (Safe available: ~${safeRamDisplay} GB)`;
  }
  if (!gpuOk) {
    return `Requires ${minVram > 0 ? minVram + ' GB ' : ''}Dedicated GPU (No compatible GPU found)`;
  }
  return 'Hardware requirements not met';
};

export const isCrashRisk = (model, hwProfile = null) => {
  if (!model || model.isCloud || model.is_cloud) return false;
  return !isModelSupported(model, hwProfile);
};

export const isModelHardwareLocked = (model, hwProfile = null) => {
  if (!model) return false;
  if (model.isCloud || model.is_cloud) return false;
  return !isModelSupported(model, hwProfile);
};

/**
 * Returns true ONLY for models that genuinely support toggleable reasoning.
 * Excludes always-thinking models (e.g., deepseek-r1, claude-fable, claude-mythos, qwq)
 * and small/non-reasoning local models (llama-3.2, llama-3.1, gemma, mistral, phi, etc.).
 */
export const supportsToggleableThinking = (modelOrId) => {
  const raw = typeof modelOrId === 'string' ? modelOrId : (modelOrId?.id || '');
  const id = String(raw || '').trim().toLowerCase();
  if (!id) return false;

  // Strictly exclude always-thinking models
  if (
    id.startsWith('claude-fable-') ||
    id.startsWith('claude-mythos-') ||
    id.startsWith('deepseek-r1') ||
    id.startsWith('qwq')
  ) {
    return false;
  }

  // Strictly exclude small / non-reasoning local models
  if (
    id.startsWith('llama-3.2') ||
    id.startsWith('llama-3.1') ||
    id.startsWith('gemma') ||
    id.startsWith('mistral') ||
    id.startsWith('phi') ||
    id.startsWith('qwen2') ||
    id.startsWith('codellama') ||
    id.startsWith('tinyllama')
  ) {
    return false;
  }

  // Anthropic hybrid models
  if (
    id.startsWith('claude-sonnet-') ||
    id.startsWith('claude-opus-') ||
    id.startsWith('claude-3-7-') ||
    id.startsWith('claude-3.7-')
  ) {
    return true;
  }

  // Google Gemini flagship/hybrid models
  if (
    id.startsWith('gemini-4-') ||
    id.startsWith('gemini-3') ||
    id.startsWith('gemini-2.5-')
  ) {
    return true;
  }

  // OpenAI reasoning/flagship models
  if (
    id.startsWith('gpt-6') ||
    id.startsWith('gpt-5') ||
    id.startsWith('o1') ||
    id.startsWith('o3') ||
    id.startsWith('o4')
  ) {
    return true;
  }

  // xAI Grok 3 & local hybrid Qwen3
  if (id.startsWith('grok-3') || id.startsWith('qwen3')) {
    return true;
  }

  return false;
};

/**
 * Smart Model Capability Gating for the Autonomous Browser Agent.
 * Returns true for Cloud LLM models and Local LLM models with >= 7B parameters
 * (or general chat/reasoning models without <7B tags), and false for tiny
 * (<7B / router) local models, media-only models, or missing models.
 */
export const supportsBrowserAgent = (model, options = {}) => {
  if (!model) return false;
  if (typeof model === 'string') {
    const id = model.trim().toLowerCase();
    if (!id) return false;
    if (id === 'auto') {
      if (typeof options?.canUseAuto === 'boolean') return options.canUseAuto;
      if (typeof options?.hasConnectedCloud === 'boolean' || typeof options?.hasAgentLocalModel === 'boolean') {
        return Boolean(options.hasConnectedCloud || options.hasAgentLocalModel);
      }
      try {
        const saved = JSON.parse(localStorage.getItem('mika_api_keys') || '{}');
        return Object.values(saved).some(v => Boolean(v && String(v).trim()));
      } catch {
        return false;
      }
    }
    if (/(?:^|[-_])(0\.5|1|1\.5|2|3|4|5|6)b(?:$|[-_])/i.test(id)) return false;
    return true;
  }

  if (model.id === 'auto' || model.isAuto) {
    if (typeof options?.canUseAuto === 'boolean') return options.canUseAuto;
    if (typeof options?.hasConnectedCloud === 'boolean' || typeof options?.hasAgentLocalModel === 'boolean') {
      return Boolean(options.hasConnectedCloud || options.hasAgentLocalModel);
    }
    if (typeof model.autoAgentSupported === 'boolean') return model.autoAgentSupported;
    try {
      const saved = JSON.parse(localStorage.getItem('mika_api_keys') || '{}');
      return Object.values(saved).some(v => Boolean(v && String(v).trim()));
    } catch {
      return false;
    }
  }

  const type = String(model.type || '').toLowerCase();
  if (['image', 'video', 'music', 'audio', 'sd15', 'sdxl', 'diffusion'].includes(type)) {
    return false;
  }
  if (model.allowedResolutions || model.allowedRatios) {
    return false;
  }
  if (model.isCloud || model.is_cloud) {
    return true;
  }
  if (model.is_router_model) {
    return false;
  }

  const paramStr = String(model.parameters || model.name || model.id || '').toLowerCase();
  const match = paramStr.match(/(\d+(?:\.\d+)?)\s*b\b/i);
  if (match) {
    const billions = parseFloat(match[1]);
    if (!Number.isNaN(billions)) {
      return billions >= 7;
    }
  }

  return true;
};
