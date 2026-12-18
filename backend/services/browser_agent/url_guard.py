"""SSRF & URL validation helpers for the Autonomous Browser Agent."""

import re
import sys
from typing import Any, Optional

from services.local_tools_service import is_safe_public_url

_EXPLICIT_URL_RE = re.compile(r'https?://[^\s<>"\'\)\]]+', re.IGNORECASE)
_BARE_DOMAIN_RE = re.compile(
    r'(?<![\w@/.])([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,10}(?:/[^\s<>"\'\)\],;!?]*)?)',
    re.IGNORECASE,
)
_IGNORED_FILE_EXTS = {
    'py', 'js', 'ts', 'jsx', 'tsx', 'json', 'css', 'html', 'htm', 'md', 'txt',
    'pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'mp3', 'mp4', 'wav',
    'zip', 'gz', 'tar', 'csv', 'xml', 'yaml', 'yml', 'gguf', 'exe', 'sh',
}


def _facade_attr(name: str, default: Any) -> Any:
    facade = sys.modules.get('services.browser_agent_service')
    if facade is not None and hasattr(facade, name):
        return getattr(facade, name)
    return default


def normalize_and_validate_url(raw_url: str) -> str:
    """
    Auto-prepends https:// if scheme is missing, then strictly validates against SSRF rules.
    Raises ValueError if the URL is empty or unsafe/private.
    """
    cleaned = str(raw_url or '').strip()
    if not cleaned:
        raise ValueError('URL is empty.')
    if '://' not in cleaned and not cleaned.lower().startswith(('file:', 'javascript:', 'data:', 'about:')):
        cleaned = f'https://{cleaned}'
    safe_url_fn = _facade_attr('is_safe_public_url', is_safe_public_url)
    if not safe_url_fn(cleaned):
        raise ValueError(f'Blocked unsafe or non-public URL: {cleaned}')
    return cleaned


def extract_start_url_from_goal(goal: str) -> Optional[str]:
    """
    Deterministically extracts the first safe public URL or bare domain
    (e.g., wikipedia.org, github.com) from a natural-language goal.
    Strictly ignores local/private/metadata domains.
    """
    text = str(goal or '').strip()
    if not text:
        return None

    for match in _EXPLICIT_URL_RE.finditer(text):
        candidate = match.group(0).rstrip('.,;:!?')
        try:
            return normalize_and_validate_url(candidate)
        except ValueError:
            continue

    for match in _BARE_DOMAIN_RE.finditer(text):
        candidate = match.group(1).rstrip('.,;:!?')
        host_part = candidate.split('/', 1)[0].lower()
        tld = host_part.rsplit('.', 1)[-1]
        if tld in _IGNORED_FILE_EXTS:
            continue
        try:
            return normalize_and_validate_url(candidate)
        except ValueError:
            continue

    return None
