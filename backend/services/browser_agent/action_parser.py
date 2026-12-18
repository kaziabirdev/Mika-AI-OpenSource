"""Action JSON parser and sensitive-action guardrail classifier."""

import json
import re
from typing import Any, Dict, Optional

_THINK_BLOCK_RE = re.compile(r'<think>.*?</think>', re.IGNORECASE | re.DOTALL)
_CODE_FENCE_RE = re.compile(r'^```(?:json)?\s*|\s*```$', re.IGNORECASE)
_VALID_ACTIONS = {'navigate', 'click', 'type', 'scroll', 'wait', 'save_note', 'done'}

_SENSITIVE_KEYWORDS = (
    'login',
    'sign in',
    'signin',
    'password',
    'pay',
    'checkout',
    'purchase',
    'buy now',
    'delete',
    'remove account',
    'confirm order',
)


def _try_extract_complete_json(raw_text: str) -> Optional[str]:
    """
    Returns the substring containing a complete valid JSON action object
    if one has closed outside any <think>...</think> block, else None.
    """
    text = str(raw_text or '')
    cleaned = _THINK_BLOCK_RE.sub('', text)
    if '<think>' in cleaned.lower():
        return None

    cleaned = _CODE_FENCE_RE.sub('', cleaned).strip()
    first_brace = cleaned.find('{')
    if first_brace == -1:
        return None

    decoder = json.JSONDecoder()
    try:
        obj, end_idx = decoder.raw_decode(cleaned[first_brace:])
        if isinstance(obj, dict) and str(obj.get('action') or '').strip().lower() in _VALID_ACTIONS:
            return cleaned[first_brace:first_brace + end_idx]
    except ValueError:
        return None
    return None


def parse_agent_action(raw_text: str) -> Dict[str, Any]:
    """
    Strips <think>...</think> reasoning blocks and markdown code fences,
    then extracts and validates a single JSON action object.
    """
    text = str(raw_text or '').strip()
    text = _THINK_BLOCK_RE.sub('', text).strip()

    # Strip unclosed <think> if model stopped mid-thought before JSON
    if '<think>' in text.lower() and '{' in text:
        think_idx = text.lower().find('<think>')
        brace_idx = text.find('{')
        if think_idx < brace_idx:
            text = text[brace_idx:]

    text = _CODE_FENCE_RE.sub('', text).strip()
    # Also handle inner fenced json block if preceded by prose
    fence_match = re.search(r'```(?:json)?\s*(\{.*?\})\s*```', text, re.IGNORECASE | re.DOTALL)
    if fence_match:
        text = fence_match.group(1).strip()

    first_brace = text.find('{')
    if first_brace == -1:
        raise ValueError('No JSON action object found in model output.')

    decoder = json.JSONDecoder()
    obj, _ = decoder.raw_decode(text[first_brace:])
    if not isinstance(obj, dict):
        raise ValueError('Parsed action must be a JSON object.')

    action = str(obj.get('action') or '').strip().lower()
    if action not in _VALID_ACTIONS:
        raise ValueError(f"Unsupported agent action '{action}'.")
    obj['action'] = action
    return obj


def is_sensitive_action(action_obj: Dict[str, Any], elements_by_id: Dict[int, Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """
    Checks whether a `click` or `type` action targets an element matching sensitive
    keywords (login, password, pay, checkout, purchase, delete, etc.).
    Returns approval metadata dict if confirmation is required, else None.
    """
    action = str(action_obj.get('action') or '').lower()
    if action not in ('click', 'type'):
        return None

    try:
        element_id = int(action_obj.get('element_id'))
    except (TypeError, ValueError):
        return None

    el = elements_by_id.get(element_id) or {}
    combined = ' '.join([
        str(el.get('label') or ''),
        str(el.get('aria_label') or ''),
        str(el.get('placeholder') or ''),
        str(el.get('input_type') or ''),
    ]).lower()

    matched_keyword = None
    for kw in _SENSITIVE_KEYWORDS:
        if kw in combined:
            matched_keyword = kw
            break

    if not matched_keyword:
        return None

    return {
        'action': action,
        'element_id': element_id,
        'element_text': el.get('label') or f"Element #{element_id}",
        'matched_keyword': matched_keyword,
        'thought': str(action_obj.get('thought') or ''),
    }
