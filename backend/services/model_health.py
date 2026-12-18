"""
Model Health, Cooldown Registry & Clean Cloud Error Formatter for Mika AI.
Tracks rate-limited / failing cloud models in memory with parsed retry windows
and converts raw multi-line provider error dumps into 1-line summaries.
"""

import email.utils
import math
import re
import threading
import time
from typing import Any, Dict, Optional

_RETRY_DURATION_RE = re.compile(
    r'(?:please\s+retry\s+in|retry\s+in|try\s+again\s+in|wait(?:\s+for)?|retryDelay["\s:=]+)\s*'
    r'(?:(\d+(?:\.\d+)?)\s*h(?:ours?)?\s*)?'
    r'(?:(\d+(?:\.\d+)?)\s*m(?:in(?:ute)?s?)?\s*)?'
    r'(?:(\d+(?:\.\d+)?)\s*s(?:ec(?:ond)?s?)?)?',
    re.IGNORECASE,
)

_LIMIT_ZERO_RE = re.compile(r'\blimit\s*[:=]\s*0\b', re.IGNORECASE)
_URL_RE = re.compile(r'https?://\S+', re.IGNORECASE)
_DEFAULT_RETRY_CAP_SECONDS = 3600
_FREE_TIER_COOLDOWN_SECONDS = 15 * 60
_GENERIC_429_COOLDOWN_SECONDS = 60
_UNAVAILABLE_COOLDOWN_SECONDS = 30 * 60


def parse_retry_after_seconds(error_text: str = '', retry_after_header: Any = None) -> Optional[int]:
    """
    Parses a retry delay (in seconds) from an HTTP Retry-After header or
    provider error message (e.g., 'Please retry in 13m49s', 'retry in 45s').
    Returns None when no valid duration is present.
    """
    if retry_after_header is not None:
        hdr = str(retry_after_header).strip()
        if hdr:
            try:
                sec = float(hdr)
                if sec > 0:
                    return max(5, min(_DEFAULT_RETRY_CAP_SECONDS, int(round(sec))))
            except ValueError:
                try:
                    dt = email.utils.parsedate_to_datetime(hdr)
                    if dt is not None:
                        delta = dt.timestamp() - time.time()
                        if delta > 0:
                            return max(5, min(_DEFAULT_RETRY_CAP_SECONDS, int(round(delta))))
                except Exception:
                    pass

    text = str(error_text or '')
    if not text:
        return None

    for match in _RETRY_DURATION_RE.finditer(text):
        hours_str, mins_str, secs_str = match.group(1), match.group(2), match.group(3)
        if not (hours_str or mins_str or secs_str):
            continue
        total = 0.0
        if hours_str:
            total += float(hours_str) * 3600.0
        if mins_str:
            total += float(mins_str) * 60.0
        if secs_str:
            total += float(secs_str)
        if total > 0:
            return max(5, min(_DEFAULT_RETRY_CAP_SECONDS, int(round(total))))

    return None


def is_free_tier_limit_zero(error_text: str = '') -> bool:
    """Detects Free Tier exhaustion markers such as `limit: 0` in provider error messages."""
    low = str(error_text or '').lower()
    if not low:
        return False
    if _LIMIT_ZERO_RE.search(low):
        return True
    if 'free_tier' in low and ('0' in low or 'exceeded' in low or 'quota' in low):
        return True
    return 'free tier' in low and ('exhaust' in low or 'limit' in low)


def format_duration_compact(seconds: Optional[float]) -> str:
    """Formats seconds concisely for UI badges and 1-line errors (e.g., 14m, 45s)."""
    try:
        sec = max(1, int(round(float(seconds or 0))))
    except (TypeError, ValueError):
        return '60s'
    if sec < 60:
        return f'{sec}s'
    mins = math.ceil(sec / 60.0)
    if mins < 60:
        return f'{mins}m'
    hours = round(mins / 60.0, 1)
    return f'{int(hours) if hours.is_integer() else hours}h'


def extract_http_status_code(raw_error: str = '') -> Optional[int]:
    """Extracts common HTTP error status codes from formatted error strings."""
    text = str(raw_error or '')
    match = re.search(r'\bHTTP\s+(401|403|404|429|500|502|503|529)\b', text, re.IGNORECASE)
    if match:
        return int(match.group(1))
    match2 = re.search(r'\((\d{3})\)', text)
    if match2 and match2.group(1) in ('401', '403', '404', '429', '503', '529'):
        return int(match2.group(1))
    return None


def format_clean_cloud_error(
    raw_error: Any,
    model_id: str = '',
    model_name: str = '',
    status_code: Optional[int] = None,
    retry_after_sec: Optional[int] = None,
) -> str:
    """
    Converts noisy, multi-line Cloud API error dumps into a clean, single-line
    user-facing summary suitable for chat error cards and Live Browser banners.
    """
    raw_text = str(raw_error or '').strip()
    label = str(model_name or model_id or 'Cloud model').strip()
    low = raw_text.lower()
    inferred_code = status_code or extract_http_status_code(raw_text)

    if (
        inferred_code == 429
        or 'quota' in low
        or 'rate limit' in low
        or 'resource_exhausted' in low
        or 'too many requests' in low
        or is_free_tier_limit_zero(raw_text)
    ):
        wait_sec = retry_after_sec or parse_retry_after_seconds(raw_text)
        if is_free_tier_limit_zero(raw_text):
            wait_str = format_duration_compact(wait_sec or _FREE_TIER_COOLDOWN_SECONDS)
            return f"{label} reached its Free Tier limit. Switch models or retry in ~{wait_str}."
        if wait_sec:
            return f"{label} is temporarily rate-limited. Switch models or retry in ~{format_duration_compact(wait_sec)}."
        return f"{label} reached its rate limit. Switch models or retry shortly."

    if (
        inferred_code in (401, 403)
        or 'api_key_invalid' in low
        or 'api key invalid' in low
        or 'api key not valid' in low
        or 'credit depleted' in low
        or 'permission' in low
        or 'unauthorized' in low
    ):
        return f"{label} API key was rejected or lacks permission. Check API Keys in Settings."

    if inferred_code == 404 or 'not found' in low or 'does not exist' in low or 'deprecated' in low:
        return f"{label} is unavailable or deprecated. Try switching models."

    if any(tok in low for tok in ('timed out', 'timeout', 'connection', 'remote end closed', 'reset by peer')):
        return f"{label} timed out or lost connection. Retry or switch models."

    if inferred_code in (500, 502, 503, 529) or 'overloaded' in low:
        return f"{label} server is temporarily overloaded. Retry shortly or switch models."

    cleaned = _URL_RE.sub('', raw_text)
    cleaned = re.sub(r'^(?:Error:\s*)+', '', cleaned, flags=re.IGNORECASE).strip()
    first_line = ''
    for ln in cleaned.splitlines():
        candidate = ' '.join(ln.lstrip('*-• ').split()).strip()
        if candidate:
            first_line = candidate
            break
    if not first_line:
        first_line = f"{label} request failed."
    if len(first_line) > 155:
        first_line = first_line[:152].rstrip(' ,;:') + '...'
    return first_line


class ModelHealthRegistry:
    """Thread-safe in-memory cooldown tracker for cloud LLM models."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._entries: Dict[str, Dict[str, Any]] = {}

    def _prune_expired_unlocked(self, now: Optional[float] = None) -> None:
        ts = now if now is not None else time.time()
        expired = [k for k, entry in self._entries.items() if entry.get('expires_at', 0.0) <= ts]
        for k in expired:
            self._entries.pop(k, None)

    def record_failure(
        self,
        model_id: str,
        status_code: int,
        error_text: str = '',
        retry_after_header: Any = None,
        provider: str = '',
        model_name: str = '',
        now: Optional[float] = None,
    ) -> Optional[Dict[str, Any]]:
        raw_id = str(model_id or '').strip()
        norm_id = raw_id.lower()
        if not norm_id:
            return None

        ts = now if now is not None else time.time()
        try:
            code = int(status_code)
        except (TypeError, ValueError):
            code = 500

        parsed_retry = parse_retry_after_seconds(error_text, retry_after_header)
        free_tier_zero = is_free_tier_limit_zero(error_text)

        if code == 429:
            if parsed_retry is not None:
                cooldown_sec = parsed_retry
            elif free_tier_zero:
                cooldown_sec = _FREE_TIER_COOLDOWN_SECONDS
            else:
                cooldown_sec = _GENERIC_429_COOLDOWN_SECONDS
            status = 'quota_limit' if free_tier_zero else 'cooldown'
            reason = 'Free Tier exhausted' if free_tier_zero else 'Rate limit exceeded (429)'
        elif code in (403, 404):
            cooldown_sec = _UNAVAILABLE_COOLDOWN_SECONDS
            status = 'unavailable'
            reason = 'Permission denied (403)' if code == 403 else 'Model unavailable (404)'
        else:
            cooldown_sec = parsed_retry if parsed_retry is not None else 30
            status = 'cooldown'
            reason = f'Temporary error ({code})'

        expires_at = ts + cooldown_sec
        short_summary = format_clean_cloud_error(
            error_text or reason,
            model_id=raw_id,
            model_name=model_name or raw_id,
            status_code=code,
            retry_after_sec=cooldown_sec,
        )
        entry = {
            'model_id': raw_id,
            'provider': str(provider or '').strip().lower(),
            'status': status,
            'reason': reason,
            'short_summary': short_summary,
            'retry_after_sec': int(cooldown_sec),
            'expires_at': expires_at,
            'status_code': code,
        }
        with self._lock:
            self._prune_expired_unlocked(ts)
            self._entries[norm_id] = entry
            return dict(entry)

    def record_success(self, model_id: str) -> None:
        norm_id = str(model_id or '').strip().lower()
        if not norm_id:
            return
        with self._lock:
            self._entries.pop(norm_id, None)

    def is_healthy(self, model_id: str, now: Optional[float] = None) -> bool:
        norm_id = str(model_id or '').strip().lower()
        if not norm_id:
            return True
        ts = now if now is not None else time.time()
        with self._lock:
            self._prune_expired_unlocked(ts)
            return norm_id not in self._entries

    def get_model_status(self, model_id: str, now: Optional[float] = None) -> Optional[Dict[str, Any]]:
        norm_id = str(model_id or '').strip().lower()
        if not norm_id:
            return None
        ts = now if now is not None else time.time()
        with self._lock:
            self._prune_expired_unlocked(ts)
            entry = self._entries.get(norm_id)
            if not entry:
                return None
            remaining = max(1, int(math.ceil(entry['expires_at'] - ts)))
            return {
                'status': entry['status'],
                'reason': entry['reason'],
                'short_summary': entry.get('short_summary', entry['reason']),
                'retry_after_sec': remaining,
                'expires_at': entry['expires_at'],
                'status_code': entry.get('status_code'),
            }

    def get_all_health(self, now: Optional[float] = None) -> Dict[str, Dict[str, Any]]:
        ts = now if now is not None else time.time()
        with self._lock:
            self._prune_expired_unlocked(ts)
            out: Dict[str, Dict[str, Any]] = {}
            for norm_id, entry in self._entries.items():
                remaining = max(1, int(math.ceil(entry['expires_at'] - ts)))
                key = entry.get('model_id') or norm_id
                out[key] = {
                    'status': entry['status'],
                    'reason': entry['reason'],
                    'short_summary': entry.get('short_summary', entry['reason']),
                    'retry_after_sec': remaining,
                    'expires_at': entry['expires_at'],
                }
            return out

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()


model_health_registry = ModelHealthRegistry()
