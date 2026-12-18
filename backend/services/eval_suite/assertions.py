"""Pure-Python deterministic assertion grading for evaluation test cases."""

import json
import re
from typing import Any, Dict, List, Optional, Tuple

_FENCE_RE = re.compile(r'```(?:json)?\s*(.*?)```', re.IGNORECASE | re.DOTALL)
_MAX_PATTERN_LEN = 500


def _parse_json_output(text: str) -> Tuple[bool, Optional[Any]]:
    """Parse raw JSON or the first (fenced) JSON block in an LLM response."""
    stripped = (text or '').strip()
    if not stripped:
        return False, None
    try:
        return True, json.loads(stripped)
    except (ValueError, TypeError):
        pass
    for match in _FENCE_RE.finditer(stripped):
        block = match.group(1).strip()
        if not block:
            continue
        try:
            return True, json.loads(block)
        except (ValueError, TypeError):
            continue
    return False, None


def _as_number(value: Any) -> Optional[float]:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _keys_list(value: Any) -> List[str]:
    if isinstance(value, dict):
        value = value.get('keys') or value.get('required') or []
    if isinstance(value, str):
        return [p.strip() for p in value.split(',') if p.strip()]
    if isinstance(value, (list, tuple)):
        return [str(k) for k in value if str(k)]
    return []


def _grade(atype: str, value: Any, text: str, elapsed_ms: float) -> Tuple[bool, str]:
    lowered = text.lower()

    if atype == 'contains':
        needle = str(value)
        if not needle:
            return False, 'contains value is empty'
        return (needle.lower() in lowered), f"expected substring '{needle}'"

    if atype == 'not_contains':
        needle = str(value)
        if not needle:
            return False, 'not_contains value is empty'
        return (needle.lower() not in lowered), f"forbidden substring '{needle}'"

    if atype == 'regex':
        pattern = str(value)
        if not pattern or len(pattern) > _MAX_PATTERN_LEN:
            return False, 'regex pattern is empty or too long'
        try:
            found = re.search(pattern, text, re.IGNORECASE | re.DOTALL) is not None
        except re.error as exc:
            return False, f'invalid regex: {exc}'
        return found, f'expected regex /{pattern}/'

    if atype == 'is_json':
        ok, _ = _parse_json_output(text)
        return ok, 'output must be raw JSON or a fenced json block'

    if atype == 'json_keys':
        ok, parsed = _parse_json_output(text)
        if not ok:
            return False, 'output is not parseable JSON'
        if not isinstance(parsed, dict):
            return False, 'parsed JSON is not an object'
        keys = _keys_list(value)
        if not keys:
            return False, 'json_keys requires at least one key'
        missing = [k for k in keys if k not in parsed]
        if missing:
            return False, 'missing keys: ' + ', '.join(missing)
        return True, 'all required keys present: ' + ', '.join(keys)

    if atype == 'max_words':
        limit = _as_number(value)
        if limit is None:
            return False, 'max_words value must be numeric'
        count = len(text.split())
        return count <= limit, f'{count} words (limit {int(limit)})'

    if atype == 'max_latency_ms':
        limit = _as_number(value)
        if limit is None:
            return False, 'max_latency_ms value must be numeric'
        return elapsed_ms <= limit, f'{int(elapsed_ms)} ms (limit {int(limit)} ms)'

    return False, f'unsupported assertion type: {atype}'


def evaluate_assertions(
    output_text: str,
    assertions: List[Dict[str, Any]],
    elapsed_ms: float,
) -> Dict[str, Any]:
    """Deterministically grade a model output against a list of assertions."""
    text = output_text or ''
    details: List[Dict[str, Any]] = []
    for idx, assertion in enumerate(assertions or []):
        assertion = assertion if isinstance(assertion, dict) else {}
        atype = str(assertion.get('type') or 'unknown').strip().lower()
        value = assertion.get('value')
        try:
            passed, reason = _grade(atype, value, text, float(elapsed_ms or 0))
        except Exception as exc:  # never let one bad assertion crash a run
            passed, reason = False, f'assertion error: {exc}'
        details.append({
            'type': atype,
            'value': value,
            'passed': bool(passed),
            'reason': reason,
        })

    total = len(details)
    passed_count = sum(1 for d in details if d['passed'])
    score = round(passed_count / total, 4) if total else 0.0
    return {
        'passed': total > 0 and passed_count == total,
        'score': score,
        'passed_count': passed_count,
        'total_count': total,
        'details': details,
    }
