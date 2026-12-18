"""
Configuration & Model Registries for Mika AI.
Consolidates path definitions, environment variable loaders, and re-exports
catalog specifications for local LLMs, image diffusion models, and video/music
generation checkpoints from the catalogs package.
Re-exports vault and cloud client components for full backwards compatibility.
"""

import os

# Re-export secure vault & token masking for backwards compatibility
from services.vault import (
    ENV_KEY_MAP,
    SecureKeyVault,
    vault,
    mask_api_key,
    get_secure_api_key,
)

# Re-export resilient cloud API client helpers for backwards compatibility
from services.cloud_client import (
    CLOUD_PROVIDERS_CONFIG,
    CLOUD_PROVIDERS_MAP,
    is_cloud_model,
    get_cloud_provider_info,
    is_openai_reasoning_model,
    map_anthropic_model,
    map_grok_model,
    map_gemini_model,
    extract_cloud_error_message,
    execute_cloud_request_with_retry,
)

# =====================================================================
# PATH CONFIGURATION
# =====================================================================
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.join(BACKEND_DIR, "models")
CUSTOM_MODELS_DIR = os.path.join(MODELS_DIR, "custom")
LLM_MODELS_DIR = os.path.join(BACKEND_DIR, "models", "llm")
DATA_DIR = os.path.join(BACKEND_DIR, "data")
VAULT_FILE = os.path.join(DATA_DIR, ".vault")

os.makedirs(MODELS_DIR, exist_ok=True)
os.makedirs(CUSTOM_MODELS_DIR, exist_ok=True)
os.makedirs(LLM_MODELS_DIR, exist_ok=True)
os.makedirs(DATA_DIR, exist_ok=True)


# =====================================================================
# ENVIRONMENT VARIABLE & .ENV LOADER
# =====================================================================
def load_env_file():
    """
    Loads environment variables from .env files located in backend/ or root directory.
    Safely injects variables into os.environ without overwriting existing environment settings.
    """
    env_paths = [
        os.path.join(BACKEND_DIR, ".env"),
        os.path.join(os.path.dirname(BACKEND_DIR), ".env"),
        os.path.join(os.path.dirname(os.path.dirname(BACKEND_DIR)), ".env"),
    ]
    loaded = 0
    for p in env_paths:
        if os.path.isfile(p):
            try:
                with open(p, "r", encoding="utf-8") as f:
                    for line in f:
                        line = line.strip()
                        if not line or line.startswith("#") or "=" not in line:
                            continue
                        k, v = line.split("=", 1)
                        k = k.strip()
                        v = v.strip().strip("'\"")
                        if k and k not in os.environ:
                            os.environ[k] = v
                            loaded += 1
            except Exception as e:
                print(f"⚠️ Error loading env file {p}: {e}")
    return loaded

# Proactively load environment variables upon module import
load_env_file()


# =====================================================================
# MODEL CATALOGS (RE-EXPORTED FOR BACKWARDS COMPATIBILITY)
# =====================================================================
from catalogs.llm_catalog import LLM_SPECS
from catalogs.image_catalog import MODEL_REGISTRY
from catalogs.video_music_catalog import (
    DURATIONS,
    RATIOS,
    RESOLUTIONS,
    VIDEO_MODEL_CAPABILITIES,
    VIDEO_MODEL_ALIASES,
    VIDEO_MODELS_REGISTRY,
    MUSIC_MODEL_DURATIONS,
    MUSIC_SAMPLE_RATE,
    MUSIC_MODELS_REGISTRY,
    validate_video_request,
)
