"""Two-host conversational podcast script generator with deterministic offline fallback."""

import json
import re
from typing import Any, Callable, Dict, List, Optional

VALID_STYLES = ('deep_dive', 'quick_brief', 'debate', 'study_guide')

_THINK_RE = re.compile(r'<think>.*?</think>', re.DOTALL | re.IGNORECASE)
_FENCE_RE = re.compile(r'^```(?:json)?\s*|\s*```$', re.IGNORECASE)


def _split_sentences(text: str) -> List[str]:
    raw = re.split(r'(?<=[.!?])\s+|\n+', str(text or '').strip())
    out: List[str] = []
    for item in raw:
        clean = re.sub(r'\s+', ' ', item).strip()
        if len(clean) >= 12:
            out.append(clean)
    return out


def build_deterministic_podcast_script(
    source_text: str,
    title: Optional[str] = None,
    style: str = 'deep_dive',
    length: str = 'short',
) -> Dict[str, Any]:
    """Deterministic two-host dialogue builder so podcast generation never fails offline."""
    eff_style = style if style in VALID_STYLES else 'deep_dive'
    target_turns = 12 if str(length).lower() == 'medium' else 6
    sentences = _split_sentences(source_text)

    if title and title.strip():
        resolved_title = title.strip()[:100]
    elif sentences:
        words = sentences[0].rstrip('.!?').split()
        resolved_title = ' '.join(words[:7]).strip() or 'AI Audio Overview'
    else:
        resolved_title = 'AI Audio Overview'

    if not sentences:
        sentences = [
            f'Today we are exploring {resolved_title}.',
            'This overview breaks down the core ideas into clear takeaways.',
        ]

    style_intro = {
        'deep_dive': f'Welcome back! Today we are doing a deep dive into {resolved_title}.',
        'quick_brief': f'Here is your quick brief on {resolved_title}. Let us hit the highlights.',
        'debate': f'Today we are debating the key angles and trade-offs behind {resolved_title}.',
        'study_guide': f'Welcome to this study guide session on {resolved_title}. Let us break it down.',
    }[eff_style]

    dialogue: List[Dict[str, str]] = [
        {'speaker': 'host_a', 'name': 'Alex', 'text': style_intro},
        {
            'speaker': 'host_b',
            'name': 'Maya',
            'text': f'Great topic, Alex. Right off the bat, here is a key point: {sentences[0]}',
        },
    ]

    idx = 1
    while len(dialogue) < target_turns - 1:
        is_a = (len(dialogue) % 2 == 0)
        speaker = 'host_a' if is_a else 'host_b'
        name = 'Alex' if is_a else 'Maya'
        fact = sentences[idx % len(sentences)]
        if idx < len(sentences):
            if eff_style == 'debate' and not is_a:
                line = f'On the flip side, it is worth considering this angle: {fact}'
            elif eff_style == 'study_guide' and is_a:
                line = f'Make sure to remember this concept: {fact}'
            else:
                line = f'Building on that, {fact[0].lower() + fact[1:] if len(fact) > 1 else fact}'
        else:
            line = (
                'That connects directly back to the core theme we started with.'
                if is_a
                else 'Exactly—and that practical takeaway makes it much easier to apply.'
            )
        dialogue.append({'speaker': speaker, 'name': name, 'text': line})
        idx += 1

    last_speaker = 'host_b' if dialogue[-1]['speaker'] == 'host_a' else 'host_a'
    last_name = 'Maya' if last_speaker == 'host_b' else 'Alex'
    dialogue.append({
        'speaker': last_speaker,
        'name': last_name,
        'text': f'That wraps up our {eff_style.replace("_", " ")} on {resolved_title}. Thanks for listening!',
    })

    return {
        'title': resolved_title,
        'dialogue': dialogue,
    }


def _parse_script_json(raw_text: str) -> Optional[Dict[str, Any]]:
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
        raw_dialogue = data.get('dialogue')
        if not isinstance(raw_dialogue, list) or len(raw_dialogue) < 2:
            return None
        normalized: List[Dict[str, str]] = []
        for idx, turn in enumerate(raw_dialogue[:20]):
            if not isinstance(turn, dict):
                continue
            text = re.sub(r'\s+', ' ', str(turn.get('text') or '')).strip()
            if not text:
                continue
            spk = str(turn.get('speaker') or '').strip().lower()
            if spk not in ('host_a', 'host_b'):
                spk = 'host_a' if idx % 2 == 0 else 'host_b'
            name = 'Alex' if spk == 'host_a' else 'Maya'
            normalized.append({'speaker': spk, 'name': name, 'text': text[:600]})
        if len(normalized) < 2:
            return None
        return {
            'title': str(data.get('title') or '').strip()[:100],
            'dialogue': normalized,
        }
    except Exception:
        return None


def _default_llm_script_call(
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
            temperature=0.4,
            provider_hint=provider,
            request_timeout=30,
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
            raise FileNotFoundError('No local script model available.')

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
            temperature=0.4,
            max_tokens=900,
            stream=False,
        )
        return str((res.get('choices') or [{}])[0].get('message', {}).get('content') or '')


def generate_podcast_script(
    source_text: str,
    title: Optional[str] = None,
    style: str = 'deep_dive',
    length: str = 'short',
    model_id: Optional[str] = None,
    provider: Optional[str] = None,
    is_cloud: bool = False,
    llm_caller: Optional[Callable[[List[Dict[str, str]]], str]] = None,
) -> Dict[str, Any]:
    """Generate a two-host podcast script with LLM and deterministic fallback."""
    eff_style = style if style in VALID_STYLES else 'deep_dive'
    fallback = build_deterministic_podcast_script(
        source_text=source_text,
        title=title,
        style=eff_style,
        length=length,
    )
    clean_src = str(source_text or '').strip()
    if len(clean_src) < 30:
        return fallback

    turn_hint = '12 to 16' if str(length).lower() == 'medium' else '6 to 8'
    messages = [
        {
            'role': 'system',
            'content': (
                'You write engaging two-host NotebookLM-style podcast scripts (Alex = host_a, Maya = host_b). '
                f'Style: {eff_style}. Length: {turn_hint} alternating turns. '
                'Return ONLY valid JSON: {"title": "...", "dialogue": [{"speaker": "host_a", "name": "Alex", "text": "..."}]}.'
            ),
        },
        {
            'role': 'user',
            'content': f'Source material:\n{clean_src[:9000]}',
        },
    ]

    try:
        if llm_caller is not None:
            raw = llm_caller(messages)
        elif (is_cloud and model_id) or model_id:
            raw = _default_llm_script_call(messages, model_id, provider, is_cloud)
        else:
            return fallback

        parsed = _parse_script_json(raw)
        if parsed:
            if title and title.strip():
                parsed['title'] = title.strip()[:100]
            elif not parsed['title']:
                parsed['title'] = fallback['title']
            return parsed
    except Exception:
        pass

    return fallback
