export const DEFAULT_VIDEO_DURATIONS = ["2s", "3s", "4s", "5s", "6s", "10s"];
export const DEFAULT_VIDEO_RATIOS = ["16:9", "9:16", "1:1"];
export const DEFAULT_VIDEO_RESOLUTIONS = ["480p", "540p", "576p", "720p", "1080p"];

export const DEFAULT_VIDEO_MODEL_CAPABILITIES = {
  "ltx-video": {
    "label": "LTX-Video",
    "combos": {
      "16:9": {"480p": ["2s","3s","4s","5s","6s","10s"], "720p": ["2s","3s","4s","5s","6s"]},
      "9:16": {"480p": ["2s","3s","4s","5s","6s","10s"], "720p": ["2s","3s","4s","5s","6s"]},
      "1:1":  {"480p": ["2s","3s","4s","5s"]},
    },
  },
  "cogvideox-2b": {
    "label": "CogVideoX-2B",
    "combos": {
      "16:9": {"480p": ["6s"]},
      "9:16": {"480p": ["6s"]},
    },
  },
  "stable-video-diffusion": {
    "label": "Stable Video Diffusion",
    "combos": {
      "16:9": {"576p": ["2s","3s","4s"]},
      "9:16": {"576p": ["2s","3s","4s"]},
    },
  },
  "fal-ltx-video": {
    "label": "LTX-Video (fal.ai Cloud)",
    "combos": {
      "16:9": {"720p": ["2s","3s","4s","5s"], "1080p": ["2s","3s","4s"]},
      "9:16": {"720p": ["2s","3s","4s","5s"], "1080p": ["2s","3s","4s"]},
      "1:1":  {"720p": ["2s","3s","4s"]},
    },
  },
  "replicate-video": {
    "label": "Replicate Video (Cloud)",
    "combos": {
      "16:9": {"720p": ["2s","3s","4s","5s"], "1080p": ["2s","3s","4s"]},
      "9:16": {"720p": ["2s","3s","4s","5s"], "1080p": ["2s","3s","4s"]},
      "1:1":  {"720p": ["2s","3s","4s"]},
    },
  },
};

export const VIDEO_MODEL_ALIASES = {
  "ltx": "ltx-video",
  "ltx-2.5": "ltx-video",
  "cogvideox": "cogvideox-2b",
  "cogvideox-5b": "cogvideox-2b",
  "svd": "stable-video-diffusion",
  "stable-video-diffusion-xt": "stable-video-diffusion",
  "hailuo": "fal-ltx-video",
  "minimax": "fal-ltx-video",
  "replicate": "replicate-video",
};

export const VIDEO_MODELS_REGISTRY = [
  {
    id: 'ltx-video',
    name: 'LTX-Video',
    provider: 'Lightricks',
    repo_id: 'Lightricks/LTX-Video',
    parameters: '2B',
    badge: 'Fast Video',
    requiresGpu: true,
    min_vram_gb: 12.0,
    min_ram_gb: 16.0,
    isCloud: false,
    supports_image_to_video: true,
    description: 'High-efficiency real-time video foundation model.'
  },
  {
    id: 'cogvideox-2b',
    name: 'CogVideoX-2B',
    provider: 'THUDM',
    repo_id: 'THUDM/CogVideoX-2b',
    parameters: '2B',
    badge: 'Accurate Motion',
    requiresGpu: true,
    min_vram_gb: 8.0,
    min_ram_gb: 16.0,
    isCloud: false,
    supports_image_to_video: false,
    description: '3D VAE Transformer model for temporal text-to-video.'
  },
  {
    id: 'stable-video-diffusion',
    name: 'Stable Video Diffusion',
    provider: 'Stability AI',
    repo_id: 'stabilityai/stable-video-diffusion-img2vid-xt',
    parameters: 'XT-1.1',
    badge: 'Image-to-Video',
    requiresGpu: true,
    min_vram_gb: 12.0,
    min_ram_gb: 16.0,
    isCloud: false,
    supports_image_to_video: true,
    description: 'Latent video diffusion model for temporal image animation.'
  },
  {
    id: 'fal-ltx-video',
    name: 'LTX-Video (fal.ai Cloud)',
    provider: 'fal.ai',
    parameters: 'Cloud',
    badge: 'Cloud API',
    requiresGpu: false,
    min_vram_gb: 0.0,
    min_ram_gb: 0.0,
    isCloud: true,
    provider_key: 'fal',
    supports_image_to_video: true,
    description: 'LTX-Video hosted on fal.ai. Requires a FAL_KEY API key.'
  },
  {
    id: 'replicate-video',
    name: 'Replicate Video (Cloud)',
    provider: 'Replicate',
    parameters: 'Cloud',
    badge: 'Cloud API',
    requiresGpu: false,
    min_vram_gb: 0.0,
    min_ram_gb: 0.0,
    isCloud: true,
    provider_key: 'replicate',
    supports_image_to_video: true,
    description: 'Replicate-hosted LTX-Video. Requires a REPLICATE_API_TOKEN.'
  }
];

// --- MUSIC GENERATION MODALITY ---
export const MUSIC_DURATIONS = [5, 10, 15, 30];

export const MUSIC_MODELS_CATALOG = [
  {
    id: 'musicgen-small',
    name: 'MusicGen Small',
    provider: 'Meta AudioCraft',
    repo_id: 'facebook/musicgen-small',
    parameters: '300M',
    badge: 'CPU Friendly',
    requires_gpu: false,
    requiresGpu: false,
    min_vram_gb: 0.0,
    min_ram_gb: 8.0,
    is_cloud: false,
    isCloud: false,
    supportedDurations: [5, 10, 15],
    defaultDuration: 10,
    description: 'Compact MusicGen checkpoint that runs on CPU (slow) or any GPU.'
  },
  {
    id: 'musicgen-medium',
    name: 'MusicGen Medium',
    provider: 'Meta AudioCraft',
    repo_id: 'facebook/musicgen-medium',
    parameters: '1.5B',
    badge: 'High Quality',
    requires_gpu: true,
    requiresGpu: true,
    min_vram_gb: 8.0,
    min_ram_gb: 16.0,
    is_cloud: false,
    isCloud: false,
    supportedDurations: [5, 10, 15, 30],
    defaultDuration: 10,
    description: 'Higher-fidelity MusicGen checkpoint requiring a dedicated GPU.'
  },
  {
    id: 'musicgen-stereo-medium',
    name: 'MusicGen Stereo Medium',
    provider: 'Meta AudioCraft',
    repo_id: 'facebook/musicgen-stereo-medium',
    parameters: '1.5B',
    badge: 'Stereo',
    requires_gpu: true,
    requiresGpu: true,
    min_vram_gb: 10.0,
    min_ram_gb: 16.0,
    is_cloud: false,
    isCloud: false,
    supportedDurations: [5, 10, 15, 30],
    defaultDuration: 10,
    description: 'Stereo MusicGen checkpoint with spatial audio, requires a dedicated GPU.'
  },
  {
    id: 'replicate-musicgen',
    name: 'MusicGen (Replicate Cloud)',
    provider: 'Replicate',
    parameters: 'Cloud',
    badge: 'Cloud API',
    requires_gpu: false,
    requiresGpu: false,
    min_vram_gb: 0.0,
    min_ram_gb: 0.0,
    is_cloud: true,
    isCloud: true,
    provider_key: 'replicate',
    description: 'Meta MusicGen hosted on Replicate. Requires a REPLICATE_API_TOKEN.'
  },
  {
    id: 'fal-music',
    name: 'Music Generation (fal.ai Cloud)',
    provider: 'fal.ai',
    parameters: 'Cloud',
    badge: 'Cloud API',
    requires_gpu: false,
    requiresGpu: false,
    min_vram_gb: 0.0,
    min_ram_gb: 0.0,
    is_cloud: true,
    isCloud: true,
    provider_key: 'fal',
    description: 'MusicGen hosted on fal.ai. Requires a FAL_KEY API key.'
  }
];
