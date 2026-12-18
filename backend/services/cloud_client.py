"""
Resilient Cloud API Request Layer for Mika AI.
Compatibility facade re-exporting provider metadata/helpers, API key
auto-detection, live model sync, failover routing, and retry execution
from the focused ``services.cloud`` package.
"""

import re
import time
import threading
import requests

from services.model_health import (
    extract_http_status_code,
    format_clean_cloud_error,
    is_free_tier_limit_zero,
    model_health_registry,
    parse_retry_after_seconds,
)
from services.vault import vault, normalize_provider_id, get_secure_api_key, is_valid_api_key

from services.cloud.providers import (
    CLOUD_PROVIDERS_CONFIG,
    CLOUD_PROVIDERS_MAP,
    VALID_CLOUD_PROVIDERS,
    is_auto_model,
    _has_local_gguf_model,
    _split_provider_prefix,
    is_cloud_model,
    get_cloud_provider_info,
    is_openai_reasoning_model,
    is_anthropic_no_sampling_model,
    map_anthropic_model,
    map_grok_model,
    map_gemini_model,
    supports_toggleable_thinking,
)
from services.cloud.key_autodetect import (
    _detect_provider_candidates,
    _probe_provider_live_models,
    detect_and_connect_api_key,
)
from services.cloud.model_sync import (
    CLOUD_BUILTIN_CATALOG,
    _CLOUD_SYNC_CACHE,
    _CLOUD_SYNC_CACHE_LOCK,
    CLOUD_SYNC_TTL_SECONDS,
    find_synced_cloud_model_entry,
    clear_cloud_sync_cache,
    get_builtin_cloud_catalog,
    _SPECIALIZED_MODEL_TOKENS,
    classify_cloud_model_category,
    _normalize_live_provider_models,
    fetch_live_cloud_models,
)
from services.cloud.failover_router import (
    _PROVIDER_FAILOVER_ORDER,
    _PARAM_BILLIONS_RE,
    _fallback_priority_score,
    _is_agent_capable_local_spec,
    _collect_provider_chat_candidates,
    resolve_fallback_candidates,
    resolve_smart_auto_model,
    extract_cloud_error_message,
    execute_cloud_request_with_retry,
)
