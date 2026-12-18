"""
Video generation and music generation model catalogs and validation helpers.
"""

# =====================================================================
# VIDEO GENERATION MODELS CAPABILITIES & REGISTRY
# =====================================================================
DURATIONS = ["2s", "3s", "4s", "5s", "6s", "10s"]
RATIOS = ["16:9", "9:16", "1:1"]
RESOLUTIONS = ["480p", "540p", "576p", "720p", "1080p"]

VIDEO_MODEL_CAPABILITIES = {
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
}

VIDEO_MODEL_ALIASES = {
    "ltx": "ltx-video",
    "ltx-2.5": "ltx-video",
    "cogvideox": "cogvideox-2b",
    "cogvideox-5b": "cogvideox-2b",
    "svd": "stable-video-diffusion",
    "stable-video-diffusion-xt": "stable-video-diffusion",
    "hailuo": "fal-ltx-video",
    "minimax": "fal-ltx-video",
    "replicate": "replicate-video",
}

VIDEO_MODELS_REGISTRY = [
    {
        "id": "ltx-video",
        "name": "LTX-Video",
        "provider": "Lightricks",
        "repo_id": "Lightricks/LTX-Video",
        "parameters": "2B",
        "badge": "Fast Video",
        "type": "video",
        "requires_gpu": True,
        "requiresGpu": True,
        "min_vram_gb": 12.0,
        "min_ram_gb": 16.0,
        "is_cloud": False,
        "isCloud": False,
        "supports_image_to_video": True,
        "description": "Lightricks LTX-Video latent diffusion transformer for fast text/image-to-video."
    },
    {
        "id": "cogvideox-2b",
        "name": "CogVideoX-2B",
        "provider": "THUDM",
        "repo_id": "THUDM/CogVideoX-2b",
        "parameters": "2B",
        "badge": "Accurate Motion",
        "type": "video",
        "requires_gpu": True,
        "requiresGpu": True,
        "min_vram_gb": 8.0,
        "min_ram_gb": 16.0,
        "is_cloud": False,
        "isCloud": False,
        "supports_image_to_video": False,
        "description": "3D causal VAE transformer for temporal text-to-video generation."
    },
    {
        "id": "stable-video-diffusion",
        "name": "Stable Video Diffusion",
        "provider": "Stability AI",
        "repo_id": "stabilityai/stable-video-diffusion-img2vid-xt",
        "parameters": "XT-1.1",
        "badge": "Image-to-Video",
        "type": "video",
        "requires_gpu": True,
        "requiresGpu": True,
        "min_vram_gb": 12.0,
        "min_ram_gb": 16.0,
        "is_cloud": False,
        "isCloud": False,
        "supports_image_to_video": True,
        "description": "Latent video diffusion model for temporal image animation."
    },
    {
        "id": "fal-ltx-video",
        "name": "LTX-Video (fal.ai Cloud)",
        "provider": "fal.ai",
        "repo_id": "fal-ai/ltx-video",
        "parameters": "Cloud",
        "badge": "Cloud API",
        "type": "video",
        "provider_key": "fal",
        "requires_gpu": False,
        "requiresGpu": False,
        "min_vram_gb": 0.0,
        "min_ram_gb": 0.0,
        "is_cloud": True,
        "isCloud": True,
        "supports_image_to_video": True,
        "description": "LTX-Video hosted on fal.ai. Requires a FAL_KEY API key."
    },
    {
        "id": "replicate-video",
        "name": "Replicate Video (Cloud)",
        "provider": "Replicate",
        "repo_id": "lightricks/ltx-video",
        "parameters": "Cloud",
        "badge": "Cloud API",
        "type": "video",
        "provider_key": "replicate",
        "requires_gpu": False,
        "requiresGpu": False,
        "min_vram_gb": 0.0,
        "min_ram_gb": 0.0,
        "is_cloud": True,
        "isCloud": True,
        "supports_image_to_video": True,
        "description": "Replicate-hosted LTX-Video. Requires a REPLICATE_API_TOKEN."
    }
]

# =====================================================================
# MUSIC GENERATION MODELS REGISTRY
# =====================================================================

MUSIC_MODEL_DURATIONS = [5, 10, 15, 30]
MUSIC_SAMPLE_RATE = 32000

MUSIC_MODELS_REGISTRY = [
    {
        "id": "musicgen-small",
        "name": "MusicGen Small",
        "provider": "Meta AudioCraft",
        "repo_id": "facebook/musicgen-small",
        "parameters": "300M",
        "badge": "CPU Friendly",
        "type": "music",
        "requires_gpu": False,
        "requiresGpu": False,
        "min_vram_gb": 0.0,
        "min_ram_gb": 8.0,
        "is_cloud": False,
        "isCloud": False,
        "description": "Compact MusicGen checkpoint that runs on CPU (slow) or any GPU."
    },
    {
        "id": "musicgen-medium",
        "name": "MusicGen Medium",
        "provider": "Meta AudioCraft",
        "repo_id": "facebook/musicgen-medium",
        "parameters": "1.5B",
        "badge": "High Quality",
        "type": "music",
        "requires_gpu": True,
        "requiresGpu": True,
        "min_vram_gb": 8.0,
        "min_ram_gb": 16.0,
        "is_cloud": False,
        "isCloud": False,
        "description": "Higher-fidelity MusicGen checkpoint requiring a dedicated GPU."
    },
    {
        "id": "musicgen-stereo-medium",
        "name": "MusicGen Stereo Medium",
        "provider": "Meta AudioCraft",
        "repo_id": "facebook/musicgen-stereo-medium",
        "parameters": "1.5B",
        "badge": "Stereo",
        "type": "music",
        "requires_gpu": True,
        "requiresGpu": True,
        "min_vram_gb": 10.0,
        "min_ram_gb": 16.0,
        "is_cloud": False,
        "isCloud": False,
        "description": "Stereo MusicGen checkpoint with spatial audio, requires a dedicated GPU."
    },
    {
        "id": "replicate-musicgen",
        "name": "MusicGen (Replicate Cloud)",
        "provider": "Replicate",
        "repo_id": "meta/musicgen",
        "parameters": "Cloud",
        "badge": "Cloud API",
        "type": "music",
        "provider_key": "replicate",
        "requires_gpu": False,
        "requiresGpu": False,
        "min_vram_gb": 0.0,
        "min_ram_gb": 0.0,
        "is_cloud": True,
        "isCloud": True,
        "description": "Meta MusicGen hosted on Replicate. Requires a REPLICATE_API_TOKEN."
    },
    {
        "id": "fal-music",
        "name": "Music Generation (fal.ai Cloud)",
        "provider": "fal.ai",
        "repo_id": "fal-ai/musicgen",
        "parameters": "Cloud",
        "badge": "Cloud API",
        "type": "music",
        "provider_key": "fal",
        "requires_gpu": False,
        "requiresGpu": False,
        "min_vram_gb": 0.0,
        "min_ram_gb": 0.0,
        "is_cloud": True,
        "isCloud": True,
        "description": "MusicGen hosted on fal.ai. Requires a FAL_KEY API key."
    }
]

def validate_video_request(model_id, ratio, resolution, duration):
    """
    Validates (model_id, ratio, resolution, duration) against VIDEO_MODEL_CAPABILITIES.
    Returns (is_valid: bool, error_message: str | None).
    """
    if not model_id:
        return False, "Missing video model parameter."
    canonical_id = VIDEO_MODEL_ALIASES.get(model_id, model_id)
    if canonical_id not in VIDEO_MODEL_CAPABILITIES:
        return False, f"Unknown video model '{model_id}'. Supported models: {', '.join(VIDEO_MODEL_CAPABILITIES.keys())}"
    
    cap = VIDEO_MODEL_CAPABILITIES[canonical_id]
    combos = cap.get("combos", {})
    
    # Normalize legacy/alternate ratio representations
    ratio_norm = {"Square": "1:1", "Wide": "16:9", "Tall": "9:16", "Portrait": "9:16"}.get(ratio, ratio)
    if ratio_norm not in combos:
        supported_ratios = list(combos.keys())
        return False, f"Invalid aspect ratio '{ratio}' for {cap['label']}. Supported ratios: {', '.join(supported_ratios)}"
        
    res_combos = combos[ratio_norm]
    if resolution not in res_combos:
        supported_res = list(res_combos.keys())
        return False, f"Invalid resolution '{resolution}' for {cap['label']} at ratio {ratio_norm}. Supported resolutions: {', '.join(supported_res)}"
        
    dur_norm = {"Short": "2s", "Long": "4s"}.get(duration, duration)
    valid_durs = res_combos[resolution]
    if dur_norm not in valid_durs:
        return False, f"Invalid duration '{duration}' for {cap['label']} at {ratio_norm} {resolution}. Supported durations: {', '.join(valid_durs)}"
        
    return True, None

