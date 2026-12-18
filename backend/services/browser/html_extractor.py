"""HTML and Markdown title/text extraction helpers for live browser sessions."""

import html
import re
from urllib.parse import urlparse

_STRIP_SCRIPT_STYLE_RE = re.compile(r'<(script|style|noscript)[^>]*>.*?</\1>', re.IGNORECASE | re.DOTALL)
_STRIP_TAGS_RE = re.compile(r'<[^>]+>')
_TITLE_RE = re.compile(r'<title[^>]*>(.*?)</title>', re.IGNORECASE | re.DOTALL)
_MAX_EXTRACTED_CHARS = 3500


def _extract_html_title(raw_html: str) -> str:
    match = _TITLE_RE.search(raw_html or '')
    if not match:
        return ''
    title = html.unescape(_STRIP_TAGS_RE.sub(' ', match.group(1)))
    return re.sub(r'\s+', ' ', title).strip()[:160]


def _clean_html_to_text(raw_html: str, max_chars: int = _MAX_EXTRACTED_CHARS) -> str:
    cleaned = _STRIP_SCRIPT_STYLE_RE.sub(' ', raw_html or '')
    cleaned = _STRIP_TAGS_RE.sub(' ', cleaned)
    cleaned = html.unescape(cleaned)
    cleaned = re.sub(r'\s+', ' ', cleaned).strip()
    return cleaned[:max_chars]


def _extract_markdown_title(text: str) -> str:
    for line in (text or '').splitlines():
        stripped = line.strip()
        if stripped.startswith('#'):
            return stripped.lstrip('#').strip()[:160]
    return ''


def _domain_fallback_title(url: str) -> str:
    try:
        host = urlparse(url).hostname or ''
        return host.removeprefix('www.') or url
    except Exception:
        return url
