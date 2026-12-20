"""
LLM Engine compatibility facade for Mika AI.
Re-exports the local GGUF runtime, cloud streaming, and web-search/grounding
helpers from the focused ``services.llm`` package.
"""

import os
import sys

if sys.stdout and hasattr(sys.stdout, 'reconfigure'):
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass
if sys.stderr and hasattr(sys.stderr, 'reconfigure'):
    try:
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass

import time
import threading
import json
import base64
import re
import datetime
import gc
from io import BytesIO
from urllib.parse import urlparse

import requests
import psutil
from PyPDF2 import PdfReader
try:
    from llama_cpp import Llama
    LLAMA_CPP_AVAILABLE = True
    LLAMA_CPP_IMPORT_ERROR = None
except (ImportError, OSError, FileNotFoundError, RuntimeError) as _llama_err:
    Llama = None
    LLAMA_CPP_AVAILABLE = False
    LLAMA_CPP_IMPORT_ERROR = str(_llama_err)
    print(f"⚠️ Local GGUF runtime (llama_cpp) unavailable at startup: {_llama_err}. Cloud APIs and Studio tools remain available.")
from huggingface_hub import hf_hub_url

try:
    from ddgs import DDGS
except ImportError:
    try:
        from duckduckgo_search import DDGS
    except ImportError:
        DDGS = None

from config import (
    BACKEND_DIR,
    LLM_MODELS_DIR,
    LLM_SPECS
)
from services.vault import (
    vault,
    mask_api_key,
    get_secure_api_key
)
from services.cloud_client import (
    is_auto_model,
    is_cloud_model,
    get_cloud_provider_info,
    is_openai_reasoning_model,
    is_anthropic_no_sampling_model,
    supports_toggleable_thinking,
    map_anthropic_model,
    map_grok_model,
    map_gemini_model,
    CLOUD_PROVIDERS_CONFIG,
    execute_cloud_request_with_retry,
    resolve_fallback_candidates,
    resolve_smart_auto_model,
)
from services.model_health import (
    extract_http_status_code,
    format_clean_cloud_error,
    model_health_registry,
)
import services.state_service as state_svc
from services.hardware_service import get_system_hardware_info

# =====================================================================
# COMPATIBILITY FACADE RE-EXPORTS
# =====================================================================
from services.llm import local_runtime as _local_runtime
from services.llm.local_runtime import (
    CURRENT_LOADED_MODEL_ID,
    CURRENT_LOADED_MODEL_PATH,
    llm_instance,
    llm_lock,
    llm_inference_lock,
    active_llm_downloads,
    active_llm_downloads_lock,
    get_current_llm,
    get_current_loaded_model_id,
    find_llm_model_path,
    is_llm_downloaded,
    unload_current_llm,
    unload_llm,
    get_or_load_llm,
)
from services.llm.cloud_streamer import (
    has_cloud_api_key,
    build_cloud_request_spec,
    _iter_cloud_sse_tokens,
    _fallback_reason_tag,
    stream_cloud_provider_chat,
)
from services.llm.rag_search import (
    extract_text_from_file_storage,
    extract_domain_from_url,
    fetch_web_search_snippets_and_sources,
    fetch_web_search_snippets,
    format_web_search_context,
    build_web_search_grounding_instruction,
    construct_grounded_messages,
    detect_realtime_intent,
    should_search_web,
    stream_deep_research,
)

from services.llm.reasoning_stream import (  # noqa: F401
    ReasoningTagNormalizer,
    normalize_reasoning_tags,
)
