export const CLOUD_PROVIDERS_LIST = [
  { providerKey: 'openai', provider: 'OpenAI', placeholder: 'sk-...' },
  { providerKey: 'anthropic', provider: 'Anthropic Claude', placeholder: 'sk-ant-...' },
  { providerKey: 'gemini', provider: 'Google Gemini', placeholder: 'AIza...' },
  { providerKey: 'deepseek', provider: 'DeepSeek', placeholder: 'sk-...' },
  { providerKey: 'groq', provider: 'Groq', placeholder: 'gsk_...' },
  { providerKey: 'grok', provider: 'xAI Grok', placeholder: 'xai-...' },
  { providerKey: 'openrouter', provider: 'OpenRouter', placeholder: 'sk-or-v1-...' }
];

export const PROVIDER_KEY_ALIASES = {
  google: 'gemini',
  xai: 'grok',
  claude: 'anthropic'
};

export const normalizeProviderKey = (providerKey) => {
  const low = String(providerKey || '').trim().toLowerCase();
  return PROVIDER_KEY_ALIASES[low] || low;
};

export const SPECIALIZED_CLOUD_RE = /(?:tts|speech|audio|realtime|transcribe|whisper|embed|embedding|moderation|dall-e|imagen|veo|sora|lyria|aqa|babbage|davinci|computer-use|custom[- ]?tools?|antigravity|bison|gecko|robotics|gpt-image|flash-image|image-preview|image-generation|image-gen|-image|nano-banana|nano banana|flux|sdxl)/i;

export const isSpecializedCloudModel = (model) => {
  if (!model) return false;
  if (model.category === 'specialized' || model.isSpecialized) return true;
  const idStr = String(model.id || '');
  const nameStr = String(model.name || '');
  return SPECIALIZED_CLOUD_RE.test(idStr) || SPECIALIZED_CLOUD_RE.test(nameStr);
};

export const normalizeModelId = (id) => String(id || '').trim().toLowerCase().replace(/[\s_]+/g, '-');

export const FRIENDLY_LABELS = {
  'llama-3.2-1b': 'Fast & Light',
  'llama-3.2-3b': 'Fast & Light',
  'gemma-3-4b': 'Fast & Balanced',
  'deepseek-r1-distill-qwen-7b': 'Reasoning',
  'deepseek-r1-distill-qwen-14b': 'Reasoning',
  'qwq-32b-preview': 'Reasoning',
  'llama-3.1-8b': 'Balanced',
  'gemma-2-9b': 'Balanced',
  'mistral-nemo-12b': 'Multilingual',
  'phi-4': 'Math & Logic',
  'deepseek-coder-v2': 'Coding',
  'qwen-2.5-14b': 'Coding & Chat',
  'qwen-2.5-32b': 'High Accuracy',
  'gemma-2-27b': 'High Accuracy',
  'llama-3.3-70b': 'Frontier',
  'nemotron-70b': 'Frontier',
  'qwen-2.5-72b': 'Frontier'
};

export const getCleanModelName = (name) =>
  String(name || '')
    .replace(/\s*\((?:Fast Router|Semantic Router|Router)\)\s*/gi, '')
    .trim();

export const getDisplayModelName = (name, parameters) => {
  const cleaned = getCleanModelName(name);
  const param = String(parameters || '').trim();
  if (!param) return cleaned;
  const escapedParam = param.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return cleaned.replace(new RegExp(`\\s+${escapedParam}$`, 'i'), '').trim();
};

export const getFriendlyModelLabel = (model) => {
  const normId = normalizeModelId(model?.id);
  if (FRIENDLY_LABELS[normId]) return FRIENDLY_LABELS[normId];
  if (model?.isReasoning) return 'Reasoning';
  if (normId.includes('coder')) return 'Coding';
  if (model?.cpuOptimized) return 'Balanced';
  return 'High Accuracy';
};

// Helper: determine hardware tier label
export const getModelTier = (model) => {
  const requiresGpu = Boolean(model.requires_gpu ?? model.requiresGpu ?? (model.min_vram_gb && model.min_vram_gb > 0));
  const minRam = Number(model.min_ram_gb ?? model.minRam ?? 8);
  if (requiresGpu) {
    return { label: model.recommendedHardware || 'GPU Required', type: 'GPU' };
  }
  if (minRam >= 32) {
    return { label: model.recommendedHardware || 'High-End System', type: 'CPU' };
  }
  return { label: model.recommendedHardware || 'Standard CPU', type: 'CPU' };
};
