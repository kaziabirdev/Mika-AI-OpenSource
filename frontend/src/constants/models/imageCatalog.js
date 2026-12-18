// --- STYLE PROMPTS ---
export const STYLE_PROMPTS = {
  'Realistic': ', photorealistic, 8k resolution, highly detailed, realistic lighting, hyperrealistic, sharp focus, 85mm portrait photograph',
  'Anime': ', anime style, vibrant colors, studio anime aesthetic, makoto shinkai style, detailed illustration, celestial lighting',
  '3D Render': ', 3D render, Octane Render, Unreal Engine 5, ray tracing, volumetric lighting, Pixar 3D clay style',
  'Cinematic': ', cinematic lighting, movie still, 35mm film photograph, dramatic atmosphere, depth of field, 8k, anamorphic flare',
  'Digital Art': ', digital concept art, trending on Artstation, detailed digital painting, vibrant brushstrokes, fantasy illustration',
};

// --- DYNAMIC MODEL STEP PROFILES CONFIGURATION ---
export const MODEL_STEP_PROFILES = {
  // Fast / Schnell / Lightning Models
  'flux-1-schnell': { fast: 1, balanced: 2, ultra: 4, minCustom: 1, maxCustom: 4, stepIncrement: 1, type: 'Schnell', badge: 'Rectified Flow' },
  'sdxl-lightning-4step': { fast: 2, balanced: 4, ultra: 4, minCustom: 1, maxCustom: 4, stepIncrement: 1, type: 'Lightning', badge: '4-Step Distilled' },

  // Standard SDXL & SD 1.5 Models
  'sdxl-base-1-0': { fast: 15, balanced: 30, ultra: 45, minCustom: 10, maxCustom: 50, stepIncrement: 5, type: 'Standard', badge: 'SDXL 1.0' },
  'realvisxl-v4': { fast: 15, balanced: 25, ultra: 40, minCustom: 10, maxCustom: 50, stepIncrement: 5, type: 'Standard', badge: 'Photoreal SDXL' },
  'juggernaut-xl': { fast: 15, balanced: 28, ultra: 40, minCustom: 10, maxCustom: 50, stepIncrement: 5, type: 'Standard', badge: 'Flagship SDXL' },
  'dreamshaper-8': { fast: 15, balanced: 20, ultra: 35, minCustom: 10, maxCustom: 50, stepIncrement: 5, type: 'Standard', badge: 'CPU-Safe SD1.5' },
  'sd-1-5': { fast: 15, balanced: 25, ultra: 40, minCustom: 10, maxCustom: 50, stepIncrement: 5, type: 'Standard', badge: 'Classic SD1.5' },

  // Cloud Image APIs
  'dall-e-3': { fast: 1, balanced: 1, ultra: 1, minCustom: 1, maxCustom: 1, stepIncrement: 1, type: 'Cloud', badge: 'Cloud API' },
  'imagen-3': { fast: 1, balanced: 1, ultra: 1, minCustom: 1, maxCustom: 1, stepIncrement: 1, type: 'Cloud', badge: 'Cloud API' },
};

// --- ENTERPRISE MODEL CAPABILITY MATRIX (Boundary Enforcement) ---
export const MODEL_CAPABILITY_MATRIX = {
  'flux-1-schnell': {
    allowedResolutions: ['Small', 'Medium', 'Large', 'XL'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 4,
    minSteps: 1,
    defaultSteps: 4
  },
  'sdxl-base-1-0': {
    allowedResolutions: ['Small', 'Medium', 'Large'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 50,
    minSteps: 10,
    defaultSteps: 30
  },
  'realvisxl-v4': {
    allowedResolutions: ['Small', 'Medium', 'Large'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 50,
    minSteps: 10,
    defaultSteps: 25
  },
  'juggernaut-xl': {
    allowedResolutions: ['Small', 'Medium', 'Large'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 50,
    minSteps: 10,
    defaultSteps: 28
  },
  'sdxl-lightning-4step': {
    allowedResolutions: ['Small', 'Medium', 'Large'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 4,
    minSteps: 1,
    defaultSteps: 4
  },
  'dreamshaper-8': {
    allowedResolutions: ['Small', 'Medium'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 50,
    minSteps: 10,
    defaultSteps: 20
  },
  'sd-1-5': {
    allowedResolutions: ['Small', 'Medium'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 50,
    minSteps: 10,
    defaultSteps: 25
  },
  'dall-e-3': {
    allowedResolutions: ['Large'],
    allowedRatios: ['Square', 'Wide', 'Tall'],
    maxSteps: 1,
    minSteps: 1,
    defaultSteps: 1
  },
  'imagen-3': {
    allowedResolutions: ['Large'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 1,
    minSteps: 1,
    defaultSteps: 1
  }
};

// --- DYNAMIC MODEL ASPECT RATIOS & BASE RESOLUTIONS (True Proportions) ---
export const ASPECT_RATIO_CONFIGS_512 = [
  { id: 'Square', ratio: '1:1', label: '1:1 · Square', width: 512, height: 512, w: 26, h: 26, radius: 4 },
  { id: 'Wide', ratio: '16:9', label: '16:9 · Wide', width: 768, height: 432, w: 42, h: 24, radius: 4 },
  { id: 'Tall', ratio: '9:16', label: '9:16 · Tall', width: 432, height: 768, w: 24, h: 42, radius: 4 },
  { id: 'Standard', ratio: '4:3', label: '4:3 · Standard', width: 640, height: 480, w: 34, h: 26, radius: 4 },
  { id: 'Portrait', ratio: '3:4', label: '3:4 · Portrait', width: 480, height: 640, w: 26, h: 34, radius: 4 },
];

export const ASPECT_RATIO_CONFIGS_1024 = [
  { id: 'Square', ratio: '1:1', label: '1:1 · Square', width: 1024, height: 1024, w: 26, h: 26, radius: 4 },
  { id: 'Wide', ratio: '16:9', label: '16:9 · Wide', width: 1024, height: 576, w: 42, h: 24, radius: 4 },
  { id: 'Tall', ratio: '9:16', label: '9:16 · Tall', width: 576, height: 1024, w: 24, h: 42, radius: 4 },
  { id: 'Standard', ratio: '4:3', label: '4:3 · Standard', width: 1024, height: 768, w: 34, h: 26, radius: 4 },
  { id: 'Portrait', ratio: '3:4', label: '3:4 · Portrait', width: 768, height: 1024, w: 26, h: 34, radius: 4 },
  { id: 'Social', ratio: '4:5', label: '4:5 · Social', width: 816, height: 1024, w: 26, h: 32, radius: 4 },
  { id: 'Cinematic', ratio: '21:9', label: '21:9 · Cinematic', width: 1536, height: 640, w: 46, h: 20, radius: 4 },
];

// --- DYNAMIC OUTPUT RESOLUTION CONFIGURATIONS & MATRICES (Image-Centric Tiers) ---
export const RESOLUTION_PIXEL_MATRIX = {
  '512': {
    'Square': { width: 512, height: 512 },
    'Standard': { width: 640, height: 480 },
    'Portrait': { width: 480, height: 640 },
    'Wide': { width: 856, height: 480 },
    'Tall': { width: 480, height: 856 },
    'Social': { width: 480, height: 600 },
    'Cinematic': { width: 1120, height: 480 },
  },
  '768': {
    'Square': { width: 768, height: 768 },
    'Standard': { width: 960, height: 720 },
    'Portrait': { width: 720, height: 960 },
    'Wide': { width: 1280, height: 720 },
    'Tall': { width: 720, height: 1280 },
    'Social': { width: 720, height: 904 },
    'Cinematic': { width: 1680, height: 720 },
  },
  '1024': {
    'Square': { width: 1024, height: 1024 },
    'Standard': { width: 1440, height: 1080 },
    'Portrait': { width: 1080, height: 1440 },
    'Wide': { width: 1920, height: 1080 },
    'Tall': { width: 1080, height: 1920 },
    'Social': { width: 1080, height: 1352 },
    'Cinematic': { width: 2560, height: 1080 },
  },
  '2048': {
    'Square': { width: 2048, height: 2048 },
    'Standard': { width: 2880, height: 2160 },
    'Portrait': { width: 2160, height: 2880 },
    'Wide': { width: 3840, height: 2160 },
    'Tall': { width: 2160, height: 3840 },
    'Social': { width: 2160, height: 2704 },
    'Cinematic': { width: 5120, height: 2160 },
  }
};
RESOLUTION_PIXEL_MATRIX['480p'] = RESOLUTION_PIXEL_MATRIX['512'];
RESOLUTION_PIXEL_MATRIX['720p'] = RESOLUTION_PIXEL_MATRIX['768'];
RESOLUTION_PIXEL_MATRIX['1080p'] = RESOLUTION_PIXEL_MATRIX['1024'];
RESOLUTION_PIXEL_MATRIX['4k'] = RESOLUTION_PIXEL_MATRIX['2048'];

export const INITIAL_IMAGE_MODELS_CATALOG = [
  {
    id: "flux-1-schnell",
    name: "FLUX.1 [schnell]",
    category: "Next-Gen",
    architecture: "12B Rectified Flow Transformer",
    description: "Black Forest Labs 12B rectified flow transformer with rapid 4-step generation and crisp typography.",
    size: "23.8 GB",
    runtimeMemory: "12 GB+ VRAM (Dedicated GPU Required)",
    license: "Apache-2.0",
    sourceUrl: "https://huggingface.co/black-forest-labs/FLUX.1-schnell",
    steps_recommended: 4,
    requires_gpu: true,
    min_vram_gb: 12.0,
    min_ram_gb: 16.0,
    is_cloud: false,
    supports_img2img: false,
    downloaded: false,
    allowedResolutions: ['Small', 'Medium', 'Large', 'XL'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 4,
    supportedResolutions: ['Small', 'Medium', 'Large', 'XL']
  },
  {
    id: "sdxl-base-1-0",
    name: "Stable Diffusion XL Base 1.0",
    category: "Flagship",
    architecture: "3.5B Stable Diffusion XL Base",
    description: "Stability AI's flagship 1024px base diffusion model for high-detail photorealistic and artistic images.",
    size: "6.62 GB",
    runtimeMemory: "8 GB+ VRAM (Dedicated GPU Required)",
    license: "CreativeML OpenRAIL++-M",
    sourceUrl: "https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0",
    steps_recommended: 30,
    requires_gpu: true,
    min_vram_gb: 8.0,
    min_ram_gb: 16.0,
    is_cloud: false,
    supports_img2img: true,
    downloaded: false,
    allowedResolutions: ['Small', 'Medium', 'Large'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 50,
    supportedResolutions: ['Small', 'Medium', 'Large']
  },
  {
    id: "realvisxl-v4",
    name: "RealVisXL V4.0",
    category: "Photorealism",
    architecture: "SDXL Fine-Tune (Photorealism)",
    description: "SDXL photorealism fine-tune delivering natural lighting, skin texture, and cinematic depth.",
    size: "6.62 GB",
    runtimeMemory: "8 GB+ VRAM (Dedicated GPU Required)",
    license: "CreativeML OpenRAIL++-M",
    sourceUrl: "https://huggingface.co/SG161222/RealVisXL_V4.0",
    steps_recommended: 25,
    requires_gpu: true,
    min_vram_gb: 8.0,
    min_ram_gb: 16.0,
    is_cloud: false,
    supports_img2img: true,
    downloaded: false,
    allowedResolutions: ['Small', 'Medium', 'Large'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 50,
    supportedResolutions: ['Small', 'Medium', 'Large']
  },
  {
    id: "juggernaut-xl",
    name: "Juggernaut XL",
    category: "Flagship",
    architecture: "SDXL Fine-Tune (Generalist)",
    description: "Versatile SDXL checkpoint renowned for realistic portraits, scenes, and balanced prompt adherence.",
    size: "6.62 GB",
    runtimeMemory: "8 GB+ VRAM (Dedicated GPU Required)",
    license: "CreativeML OpenRAIL++-M",
    sourceUrl: "https://huggingface.co/RunDiffusion/Juggernaut-XL-v9",
    steps_recommended: 28,
    requires_gpu: true,
    min_vram_gb: 8.0,
    min_ram_gb: 16.0,
    is_cloud: false,
    supports_img2img: true,
    downloaded: false,
    allowedResolutions: ['Small', 'Medium', 'Large'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 50,
    supportedResolutions: ['Small', 'Medium', 'Large']
  },
  {
    id: "sdxl-lightning-4step",
    name: "SDXL-Lightning 4-Step",
    category: "Fast",
    architecture: "Distilled 4-Step SDXL",
    description: "ByteDance distilled SDXL checkpoint generating crisp 1024px images in just 4 inference steps.",
    size: "6.62 GB",
    runtimeMemory: "8 GB+ VRAM (Dedicated GPU Required)",
    license: "Apache-2.0",
    sourceUrl: "https://huggingface.co/ByteDance/SDXL-Lightning",
    steps_recommended: 4,
    requires_gpu: true,
    min_vram_gb: 8.0,
    min_ram_gb: 16.0,
    is_cloud: false,
    supports_img2img: true,
    downloaded: false,
    allowedResolutions: ['Small', 'Medium', 'Large'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 4,
    supportedResolutions: ['Small', 'Medium', 'Large']
  },
  {
    id: "dreamshaper-8",
    name: "DreamShaper 8",
    category: "Artistic",
    architecture: "SD 1.5 Fine-Tune",
    description: "Compact, versatile SD 1.5 checkpoint optimized for low VRAM and CPU-capable systems (16 GB+ RAM).",
    size: "2.13 GB",
    runtimeMemory: "4 GB+ VRAM (or 16 GB+ RAM on CPU, slower)",
    license: "CreativeML OpenRAIL-M",
    sourceUrl: "https://huggingface.co/Lykon/DreamShaper",
    steps_recommended: 20,
    requires_gpu: false,
    min_vram_gb: 0.0,
    min_ram_gb: 16.0,
    is_cloud: false,
    supports_img2img: true,
    downloaded: false,
    allowedResolutions: ['Small', 'Medium'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 50,
    supportedResolutions: ['Small', 'Medium']
  },
  {
    id: "sd-1-5",
    name: "Stable Diffusion v1.5",
    category: "General",
    architecture: "SD 1.5 Foundation Model",
    description: "Classic lightweight foundation model. Reliable general-purpose balance and CPU-compatible (16 GB+ RAM).",
    size: "4.27 GB",
    runtimeMemory: "4 GB+ VRAM (or 16 GB+ RAM on CPU, slower)",
    license: "CreativeML OpenRAIL-M",
    sourceUrl: "https://huggingface.co/runwayml/stable-diffusion-v1-5",
    steps_recommended: 25,
    requires_gpu: false,
    min_vram_gb: 0.0,
    min_ram_gb: 16.0,
    is_cloud: false,
    supports_img2img: true,
    downloaded: false,
    allowedResolutions: ['Small', 'Medium'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 50,
    supportedResolutions: ['Small', 'Medium']
  },
  {
    id: "dall-e-3",
    name: "DALL·E 3 (Cloud)",
    category: "Cloud API",
    architecture: "OpenAI Cloud API",
    description: "OpenAI cloud image generation via BYOK OpenAI API key. Runs on any hardware.",
    size: "Cloud",
    runtimeMemory: "Cloud API (No local VRAM/RAM required)",
    license: "OpenAI API",
    sourceUrl: "",
    steps_recommended: 1,
    requires_gpu: false,
    min_vram_gb: 0.0,
    min_ram_gb: 0.0,
    is_cloud: true,
    isCloud: true,
    provider: "openai",
    supports_img2img: false,
    downloaded: true,
    allowedResolutions: ['Large'],
    allowedRatios: ['Square', 'Wide', 'Tall'],
    maxSteps: 1,
    supportedResolutions: ['Large']
  },
  {
    id: "imagen-3",
    name: "Google Imagen 3 (Cloud)",
    category: "Cloud API",
    architecture: "Google Gemini Cloud API",
    description: "Google Gemini cloud image generation via BYOK Gemini API key. Runs on any hardware.",
    size: "Cloud",
    runtimeMemory: "Cloud API (No local VRAM/RAM required)",
    license: "Google Gemini API",
    sourceUrl: "",
    steps_recommended: 1,
    requires_gpu: false,
    min_vram_gb: 0.0,
    min_ram_gb: 0.0,
    is_cloud: true,
    isCloud: true,
    provider: "google",
    supports_img2img: false,
    downloaded: true,
    allowedResolutions: ['Large'],
    allowedRatios: ['Square', 'Wide', 'Tall', 'Standard', 'Portrait'],
    maxSteps: 1,
    supportedResolutions: ['Large']
  }
];

export const INITIAL_MODELS_CATALOG = INITIAL_IMAGE_MODELS_CATALOG;

// --- ARTISTIC STYLES CONFIGURATION ---
export const ARTISTIC_STYLES = [
  { 
    id: 'Auto', 
    label: 'Auto', 
    icon: 'auto_awesome', 
    desc: 'Direct prompt execution with natural contrast and balanced detail.',
    image: '/assets/styles/style_auto.png'
  },
  { 
    id: 'Realistic', 
    label: 'Photorealistic', 
    icon: 'photo_camera', 
    desc: 'Authentic textures, natural lighting, and photographic depth of field.',
    image: '/assets/styles/style_realistic.png'
  },
  { 
    id: 'Anime', 
    label: 'Anime & Manga', 
    icon: 'brush', 
    desc: 'Clean cel-shaded lines, expressive color palettes, and illustrated skies.',
    image: '/assets/styles/style_anime.png'
  },
  { 
    id: 'Cinematic', 
    label: 'Cinematic', 
    icon: 'movie', 
    desc: 'Widescreen composition with dramatic lighting and film-grade contrast.',
    image: '/assets/styles/style_cinematic.png'
  },
  { 
    id: 'Digital Art', 
    label: 'Digital Art', 
    icon: 'draw', 
    desc: 'Rich concept art brushwork, vibrant saturation, and styled highlights.',
    image: '/assets/styles/style_digital.png'
  },
  { 
    id: '3D Render', 
    label: '3D Render', 
    icon: 'view_in_ar', 
    desc: 'Smooth dimensional surfaces with realistic ray tracing and studio shading.',
    image: '/assets/styles/style_3d.png'
  }
];

export const styleOptions = ARTISTIC_STYLES;

// --- CURATED IMAGE PRESETS ---
export const BUILTIN_PRESETS = [
  {
    id: 'photoreal',
    name: 'Photoreal Portrait',
    icon: 'photo_camera',
    desc: '1:1 Square, Large, Realistic',
    settings: {
      aspectRatio: 'Square',
      outputResolution: 'Large (1024px)',
      imageStyle: 'Realistic',
      imageQuality: 'Balanced',
      negativePrompt: 'blurry, low quality, bad anatomy, deformed fingers, watermark',
      seed: -1
    }
  },
  {
    id: 'cinematic',
    name: 'Cinematic 16:9',
    icon: 'movie',
    desc: '16:9 Wide, Medium, Cinematic',
    settings: {
      aspectRatio: 'Wide',
      outputResolution: 'Medium (768px)',
      imageStyle: 'Cinematic',
      imageQuality: 'Balanced',
      negativePrompt: 'low quality, oversaturated, amateur photograph, watermark',
      seed: -1
    }
  },
  {
    id: 'anime',
    name: 'Anime Character',
    icon: 'brush',
    desc: '3:4 Portrait, Medium, Anime',
    settings: {
      aspectRatio: 'Portrait',
      outputResolution: 'Medium (768px)',
      imageStyle: 'Anime',
      imageQuality: 'Balanced',
      negativePrompt: 'low quality, western comic, photo realistic, blurry, watermark',
      seed: -1
    }
  },
  {
    id: 'product',
    name: 'Product Shot 3D',
    icon: 'view_in_ar',
    desc: '1:1 Square, Medium, 3D Render',
    settings: {
      aspectRatio: 'Square',
      outputResolution: 'Medium (768px)',
      imageStyle: '3D Render',
      imageQuality: 'Ultra',
      negativePrompt: 'noisy, low poly, bad texture, pixelated, watermark',
      seed: -1
    }
  },
  {
    id: 'draft',
    name: 'Fast Concept Draft',
    icon: 'bolt',
    desc: '1:1 Square, Small, Auto, Fast',
    settings: {
      aspectRatio: 'Square',
      outputResolution: 'Small (512px)',
      imageStyle: 'Auto',
      imageQuality: 'Fast',
      negativePrompt: '',
      seed: -1
    }
  }
];

// --- DYNAMIC RESOLUTION TIERS ---
export const RESOLUTION_TIERS = [
  { id: '512', key: '512', label: 'Small', name: 'Small (512px)', badge: '512', desc: 'Fast draft & preview' },
  { id: '768', key: '768', label: 'Medium', name: 'Medium (768px)', badge: '768', desc: 'Balanced detail' },
  { id: '1024', key: '1024', label: 'Large', name: 'Large (1024px)', badge: '1024', desc: 'High resolution' },
  { id: '2048', key: '2048', label: 'XL', name: 'XL (2048px)', badge: '2048', desc: 'Maximum fidelity' },
];

// --- VERIFIED MODEL SPECIFICATIONS ---
export const VERIFIED_MODEL_SPECS = {
  'flux-1-schnell': {
    name: "FLUX.1 [schnell]",
    architecture: "12B Rectified Flow Transformer",
    description: "Black Forest Labs 12B rectified flow transformer with rapid 4-step generation and crisp typography.",
    runtimeMemory: "12 GB+ VRAM (Dedicated GPU Required)",
    sourceUrl: "https://huggingface.co/black-forest-labs/FLUX.1-schnell",
    license: "Apache-2.0"
  },
  'sdxl-base-1-0': {
    name: "Stable Diffusion XL Base 1.0",
    architecture: "3.5B Stable Diffusion XL Base",
    description: "Stability AI's flagship 1024px base diffusion model for high-detail photorealistic and artistic images.",
    runtimeMemory: "8 GB+ VRAM (Dedicated GPU Required)",
    sourceUrl: "https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0",
    license: "CreativeML OpenRAIL++-M"
  },
  'realvisxl-v4': {
    name: "RealVisXL V4.0",
    architecture: "SDXL Fine-Tune (Photorealism)",
    description: "SDXL photorealism fine-tune delivering natural lighting, skin texture, and cinematic depth.",
    runtimeMemory: "8 GB+ VRAM (Dedicated GPU Required)",
    sourceUrl: "https://huggingface.co/SG161222/RealVisXL_V4.0",
    license: "CreativeML OpenRAIL++-M"
  },
  'juggernaut-xl': {
    name: "Juggernaut XL",
    architecture: "SDXL Fine-Tune (Generalist)",
    description: "Versatile SDXL checkpoint renowned for realistic portraits, scenes, and balanced prompt adherence.",
    runtimeMemory: "8 GB+ VRAM (Dedicated GPU Required)",
    sourceUrl: "https://huggingface.co/RunDiffusion/Juggernaut-XL-v9",
    license: "CreativeML OpenRAIL++-M"
  },
  'sdxl-lightning-4step': {
    name: "SDXL-Lightning 4-Step",
    architecture: "Distilled 4-Step SDXL",
    description: "ByteDance distilled SDXL checkpoint generating crisp 1024px images in just 4 inference steps.",
    runtimeMemory: "8 GB+ VRAM (Dedicated GPU Required)",
    sourceUrl: "https://huggingface.co/ByteDance/SDXL-Lightning",
    license: "Apache-2.0"
  },
  'dreamshaper-8': {
    name: "DreamShaper 8",
    architecture: "SD 1.5 Fine-Tune",
    description: "Compact, versatile SD 1.5 checkpoint optimized for low VRAM and CPU-capable systems (16 GB+ RAM).",
    runtimeMemory: "4 GB+ VRAM (or 16 GB+ RAM on CPU)",
    sourceUrl: "https://huggingface.co/Lykon/DreamShaper",
    license: "CreativeML OpenRAIL-M"
  },
  'sd-1-5': {
    name: "Stable Diffusion v1.5",
    architecture: "SD 1.5 Foundation Model",
    description: "Classic lightweight foundation model. Reliable general-purpose balance and CPU-compatible (16 GB+ RAM).",
    runtimeMemory: "4 GB+ VRAM (or 16 GB+ RAM on CPU)",
    sourceUrl: "https://huggingface.co/runwayml/stable-diffusion-v1-5",
    license: "CreativeML OpenRAIL-M"
  },
  'dall-e-3': {
    name: "DALL·E 3 (Cloud)",
    architecture: "OpenAI Cloud API",
    description: "OpenAI cloud image generation via BYOK OpenAI API key. Runs on any hardware.",
    runtimeMemory: "Cloud API",
    sourceUrl: "",
    license: "OpenAI API"
  },
  'imagen-3': {
    name: "Google Imagen 3 (Cloud)",
    architecture: "Google Gemini Cloud API",
    description: "Google Gemini cloud image generation via BYOK Gemini API key. Runs on any hardware.",
    runtimeMemory: "Cloud API",
    sourceUrl: "",
    license: "Google Gemini API"
  }
};
