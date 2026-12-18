"""Modular Live Browser package for Mika AI."""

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
]
