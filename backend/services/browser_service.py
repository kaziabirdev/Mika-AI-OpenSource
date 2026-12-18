"""
Live Browser Session Service & SSRF Guard for Mika AI.
Compatibility facade re-exporting all browser session symbols from services.browser.
"""

import subprocess
import requests

from services.local_tools_service import is_safe_public_url
import services.obscura_manager as obscura_manager
from services.obscura_manager import get_obscura_binary_path, get_obscura_status
from services.browser.cdp_websocket import _CDPWebSocket, _find_free_port
from services.browser.html_extractor import (
    _MAX_EXTRACTED_CHARS,
    _clean_html_to_text,
    _domain_fallback_title,
    _extract_html_title,
    _extract_markdown_title,
)
from services.browser.session_manager import (
    _MAX_LOGS,
    BrowserSessionManager,
    _clamp_pct,
    _copy_cursor_state,
    _default_cursor_state,
    browser_session,
)

__all__ = [
    'BrowserSessionManager',
    'browser_session',
    '_CDPWebSocket',
    '_find_free_port',
    '_extract_html_title',
    '_clean_html_to_text',
    '_extract_markdown_title',
    '_domain_fallback_title',
    '_default_cursor_state',
    '_copy_cursor_state',
    '_clamp_pct',
    '_MAX_LOGS',
    '_MAX_EXTRACTED_CHARS',
    'is_safe_public_url',
    'get_obscura_binary_path',
    'get_obscura_status',
    'obscura_manager',
    'requests',
    'subprocess',
]
