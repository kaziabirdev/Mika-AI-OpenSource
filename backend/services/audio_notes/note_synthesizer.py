"""Structured Meeting / Lecture Note Synthesizer with LLM + deterministic fallback."""

import json
import re
from typing import Any, Callable, Dict, List, Optional

_THINK_RE = re.compile(r'<think>.*?</think>', re.DOTALL | re.IGNORECASE)
_FENCE_RE = re.compile(r'^```(?:json)?\s*|\s*```$', re.IGNORECASE)

_ACTION_CUE_RE = re.compile(
    r'\b(will|need to|needs to|should|must|todo|to-do|action item|follow up|assign|assigned|'
    r'deadline|by monday|by tuesday|by wednesday|by thursday|by friday|next week|let\'s|prepare|send|ship|fix|update)\b',
    re.IGNORECASE,
)
_DECISION_CUE_RE = re.compile(
    r'\b(decided|agreed|approved|confirmed|finalized|concluded|settled|chosen|we\'ll go with|locked in)\b',
    re.IGNORECASE,
)


def _split_sentences(text: str) -> List[str]:
    raw = re.split(r'(?<=[.!?])\s+|\n+', str(text or '').strip())
    out: List[str] = []
    for item in raw:
        clean = re.sub(r'\s+', ' ', item).strip()
        if len(clean) >= 6:
            out.append(clean)
    return out


def _clean_str_list(val: Any, limit: int = 8) -> List[str]:
    if not isinstance(val, list):
        return []
    out: List[str] = []
    seen = set()
    for item in val:
        s = re.sub(r'\s+', ' ', str(item or '')).strip()
        if s and s.lower() not in seen:
            seen.add(s.lower())
            out.append(s)
        if len(out) >= limit:
            break
    return out


def build_deterministic_notes(transcript: str, title: Optional[str] = None) -> Dict[str, Any]:
    """Deterministic extractive fallback so meeting notes always succeed offline."""
    clean_text = re.sub(r'\s+', ' ', str(transcript or '')).strip()
    sentences = _split_sentences(transcript)

    if title and title.strip():
        resolved_title = title.strip()[:120]
    elif sentences:
        words = sentences[0].rstrip('.!?').split()
        resolved_title = ' '.join(words[:8]).strip() or 'Audio & Meeting Notes'
    else:
        resolved_title = 'Audio & Meeting Notes'

    if not clean_text:
        return {
            'title': resolved_title,
            'summary': 'No speech content was detected in this recording.',
            'key_points': [],
            'action_items': [],
            'decisions': [],
        }

    summary = ' '.join(sentences[:3]).strip() if sentences else clean_text[:400]
    if len(summary) > 480:
        summary = summary[:477].rstrip() + '...'

    action_items: List[str] = []
    decisions: List[str] = []
    key_points: List[str] = []

    for sent in sentences:
        if _ACTION_CUE_RE.search(sent) and len(action_items) < 8:
            action_items.append(sent)
        if _DECISION_CUE_RE.search(sent) and len(decisions) < 6:
            decisions.append(sent)

    for sent in sentences:
        if len(key_points) >= 6:
            break
        if sent not in key_points:
            key_points.append(sent)

    return {
        'title': resolved_title,
        'summary': summary,
        'key_points': key_points,
        'action_items': action_items,
        'decisions': decisions,
    }


def _parse_notes_json(raw_text: str) -> Optional[Dict[str, Any]]:
    cleaned = _THINK_RE.sub('', str(raw_text or '')).strip()
    cleaned = _FENCE_RE.sub('', cleaned).strip()
    start = cleaned.find('{')
    end = cleaned.rfind('}')
    if start == -1 or end <= start:
        return None
    try:
        data = json.loads(cleaned[start:end + 1])
        if not isinstance(data, dict):
            return None
        summary = str(data.get('summary') or '').strip()
        if not summary:
            return None
        return {
            'title': str(data.get('title') or '').strip(),
            'summary': summary,
            'key_points': _clean_str_list(data.get('key_points'), limit=8),
            'action_items': _clean_str_list(data.get('action_items'), limit=10),
            'decisions': _clean_str_list(data.get('decisions'), limit=8),
        }
    except Exception:
        return None


def _default_llm_notes_call(
    messages: List[Dict[str, str]],
    model_id: Optional[str],
    provider: Optional[str],
    is_cloud: bool,
) -> str:
    if is_cloud and model_id:
        from services.llm_service import stream_cloud_provider_chat

        chunks: List[str] = []
        for chunk in stream_cloud_provider_chat(
            model_id,
            messages,
            temperature=0.2,
            provider_hint=provider,
            request_timeout=25,
            max_retries=1,
            fail_fast_on_429=True,
            allow_fallback=True,
        ):
            if not chunk or chunk.startswith(('event:', '<!--MIKA_')):
                continue
            if chunk.strip().startswith('Error:') or '[Error:' in chunk:
                raise RuntimeError(chunk.strip())
            chunks.append(chunk)
        return ''.join(chunks)

    from services.llm_service import find_llm_model_path, get_or_load_llm, llm_inference_lock

    target_model = 'gemma-4-e2b-router'
    if not find_llm_model_path(target_model):
        if model_id and find_llm_model_path(model_id):
            target_model = model_id
        else:
            raise FileNotFoundError('No local synthesis model available.')

    with llm_inference_lock:
        llm_obj, load_err = get_or_load_llm(target_model)
        if llm_obj is None or load_err:
            raise RuntimeError(load_err or f'Failed to load {target_model}')
        try:
            llm_obj.reset()
        except Exception:
            pass
        res = llm_obj.create_chat_completion(
            messages=messages,
            temperature=0.2,
            max_tokens=500,
            stream=False,
        )
        return str((res.get('choices') or [{}])[0].get('message', {}).get('content') or '')


def synthesize_meeting_notes(
    transcript: str,
    title: Optional[str] = None,
    model_id: Optional[str] = None,
    provider: Optional[str] = None,
    is_cloud: bool = False,
    llm_caller: Optional[Callable[[List[Dict[str, str]]], str]] = None,
) -> Dict[str, Any]:
    """
    Synthesize structured meeting/lecture notes from a transcript.
    Uses LLM when available/configured and falls back deterministically on error or invalid JSON.
    """
    fallback = build_deterministic_notes(transcript, title=title)
    clean_transcript = str(transcript or '').strip()
    if len(clean_transcript) < 20:
        return fallback

    prompt_transcript = clean_transcript[:10000]
    messages = [
        {
            'role': 'system',
            'content': (
                'You are a precise meeting note taker. Return ONLY valid JSON with keys: '
                '"title" (string), "summary" (concise paragraph), "key_points" (array of strings), '
                '"action_items" (array of strings), "decisions" (array of strings). No markdown.'
            ),
        },
        {
            'role': 'user',
            'content': f'Transcript:\n{prompt_transcript}',
        },
    ]

    try:
        if llm_caller is not None:
            raw = llm_caller(messages)
        elif (is_cloud and model_id) or model_id:
            raw = _default_llm_notes_call(messages, model_id, provider, is_cloud)
        else:
            return fallback

        parsed = _parse_notes_json(raw)
        if parsed:
            if title and title.strip():
                parsed['title'] = title.strip()[:120]
            elif not parsed['title']:
                parsed['title'] = fallback['title']
            return parsed
    except Exception:
        pass

    return fallback
