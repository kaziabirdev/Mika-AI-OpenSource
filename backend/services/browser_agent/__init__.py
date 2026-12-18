"""Modular Autonomous Browser Agent subcomponents."""

from services.browser_agent.action_parser import (
    _CODE_FENCE_RE,
    _SENSITIVE_KEYWORDS,
    _THINK_BLOCK_RE,
    _VALID_ACTIONS,
    _try_extract_complete_json,
    is_sensitive_action,
    parse_agent_action,
)
from services.browser_agent.agent_llm_caller import (
    _AgentCloudError,
    _default_llm_caller,
    _detect_failover_status_code,
    _ensure_local_model_loaded,
    _is_429_quota_error,
    _is_transient_timeout_or_reset,
    _stream_single_cloud_agent,
    _stream_single_local_agent,
)
from services.browser_agent.cdp_driver import _DOM_OBSERVE_JS, _ObscuraCDPDriver
from services.browser_agent.dom_prompt import (
    _STOP_WORDS,
    _build_agent_messages,
    _normalize_cursor_geometry,
    select_relevant_elements,
)
from services.browser_agent.url_guard import (
    extract_start_url_from_goal,
    normalize_and_validate_url,
)

__all__ = [
    'normalize_and_validate_url',
    'extract_start_url_from_goal',
    '_try_extract_complete_json',
    'parse_agent_action',
    'is_sensitive_action',
    'select_relevant_elements',
    '_build_agent_messages',
    '_normalize_cursor_geometry',
    '_AgentCloudError',
    '_ensure_local_model_loaded',
    '_stream_single_local_agent',
    '_stream_single_cloud_agent',
    '_default_llm_caller',
    '_is_429_quota_error',
    '_detect_failover_status_code',
    '_is_transient_timeout_or_reset',
    '_ObscuraCDPDriver',
    '_DOM_OBSERVE_JS',
    '_THINK_BLOCK_RE',
    '_CODE_FENCE_RE',
    '_VALID_ACTIONS',
    '_SENSITIVE_KEYWORDS',
    '_STOP_WORDS',
]
