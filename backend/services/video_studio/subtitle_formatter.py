"""SRT/WebVTT subtitle formatting and timestamped video chapter summarizer."""

import json
import re
from typing import Any, Callable, Dict, List, Optional

_THINK_RE = re.compile(r'<think>.*?</think>', re.DOTALL | re.IGNORECASE)
_FENCE_RE = re.compile(r'^```(?:json)?\s*|\s*```$', re.IGNORECASE)


def normalize_segments(raw_segments: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Clamp negative/inverted timestamps and drop empty fragments."""
    cleaned: List[Dict[str, Any]] = []
    for seg in raw_segments or []:
        text = re.sub(r'\s+', ' ', str(seg.get('text') or '')).strip()
        if not text:
            continue
        try:
            start = max(0.0, float(seg.get('start', 0.0)))
        except (TypeError, ValueError):
            start = 0.0
        try:
            end = float(seg.get('end', start + 1.0))
        except (TypeError, ValueError):
            end = start + 1.0
        if end <= start:
            end = start + 0.5
        cleaned.append({'start': round(start, 3), 'end': round(end, 3), 'text': text})
    return cleaned


def _fmt_ts(seconds: float, sep: str = ',') -> str:
    ms_total = max(0, int(round(float(seconds) * 1000)))
    hrs, rem = divmod(ms_total, 3600000)
    mins, rem = divmod(rem, 60000)
    secs, ms = divmod(rem, 1000)
    return f'{hrs:02d}:{mins:02d}:{secs:02d}{sep}{ms:03d}'


def _fmt_short_ts(seconds: float) -> str:
    total = max(0, int(round(float(seconds))))
    mins, secs = divmod(total, 60)
    hrs, mins = divmod(mins, 60)
    if hrs > 0:
        return f'{hrs:02d}:{mins:02d}:{secs:02d}'
    return f'{mins:02d}:{secs:02d}'


def format_srt(segments: List[Dict[str, Any]]) -> str:
    """Format normalized segments as standard SubRip (.srt)."""
    norm = normalize_segments(segments)
    blocks: List[str] = []
    for idx, seg in enumerate(norm, start=1):
        blocks.append(f"{idx}\n{_fmt_ts(seg['start'], ',')} --> {_fmt_ts(seg['end'], ',')}\n{seg['text']}")
    return '\n\n'.join(blocks) + ('\n' if blocks else '')


def format_vtt(segments: List[Dict[str, Any]]) -> str:
    """Format normalized segments as standard WebVTT (.vtt)."""
    norm = normalize_segments(segments)
    blocks: List[str] = ['WEBVTT']
    for seg in norm:
        blocks.append(f"{_fmt_ts(seg['start'], '.')} --> {_fmt_ts(seg['end'], '.')}\n{seg['text']}")
    return '\n\n'.join(blocks) + '\n'


def _deterministic_chapters(segments: List[Dict[str, Any]], transcript: str) -> Dict[str, Any]:
    norm = normalize_segments(segments)
    clean_tx = re.sub(r'\s+', ' ', str(transcript or '')).strip()
    if not norm:
        return {
            'summary': clean_tx[:360] or 'No spoken dialogue detected.',
            'chapters': [],
        }

    bucket_size = max(1, (len(norm) + 3) // 4)
    chapters: List[Dict[str, Any]] = []
    for idx in range(0, len(norm), bucket_size):
        chunk = norm[idx:idx + bucket_size]
        c_start = chunk[0]['start']
        c_end = chunk[-1]['end']
        first_words = chunk[0]['text'].rstrip('.!?').split()[:6]
        title = ' '.join(first_words).strip() or f'Section {len(chapters) + 1}'
        highlights = [s['text'] for s in chunk[:3]]
        chapters.append({
            'start': round(c_start, 2),
            'end': round(c_end, 2),
            'timestamp': _fmt_short_ts(c_start),
            'title': title,
            'highlights': highlights,
        })

    summary_parts = [s['text'] for s in norm[:3]]
    summary = ' '.join(summary_parts).strip()
    if len(summary) > 420:
        summary = summary[:417].rstrip() + '...'

    return {'summary': summary, 'chapters': chapters}


def _parse_chapters_json(raw: str) -> Optional[Dict[str, Any]]:
    cleaned = _THINK_RE.sub('', str(raw or '')).strip()
    cleaned = _FENCE_RE.sub('', cleaned).strip()
    s_idx = cleaned.find('{')
    e_idx = cleaned.rfind('}')
    if s_idx == -1 or e_idx <= s_idx:
        return None
    try:
        data = json.loads(cleaned[s_idx:e_idx + 1])
        if not isinstance(data, dict):
            return None
        summary = str(data.get('summary') or '').strip()
        chapters_raw = data.get('chapters')
        if not summary or not isinstance(chapters_raw, list):
            return None
        chapters: List[Dict[str, Any]] = []
        for ch in chapters_raw[:8]:
            if not isinstance(ch, dict):
                continue
            start = max(0.0, float(ch.get('start', 0.0)))
            end = max(start, float(ch.get('end', start)))
            chapters.append({
                'start': round(start, 2),
                'end': round(end, 2),
                'timestamp': str(ch.get('timestamp') or _fmt_short_ts(start)),
                'title': str(ch.get('title') or 'Chapter').strip()[:80],
                'highlights': [str(h).strip() for h in (ch.get('highlights') or []) if str(h).strip()][:4],
            })
        return {'summary': summary, 'chapters': chapters}
    except Exception:
        return None


def build_video_chapters(
    segments: List[Dict[str, Any]],
    transcript: str,
    model_id: Optional[str] = None,
    provider: Optional[str] = None,
    is_cloud: bool = False,
    llm_fn: Optional[Callable[[List[Dict[str, str]]], str]] = None,
) -> Dict[str, Any]:
    """Generate executive summary and timestamped chapters with deterministic offline fallback."""
    fallback = _deterministic_chapters(segments, transcript)
    if llm_fn is None and not model_id:
        return fallback

    norm = normalize_segments(segments)
    timeline = '\n'.join(f"[{_fmt_short_ts(s['start'])}] {s['text']}" for s in norm[:40])
    messages = [
        {
            'role': 'system',
            'content': (
                'Summarize this video transcript into JSON: '
                '{"summary": "...", "chapters": [{"start": 0.0, "end": 30.0, "timestamp": "00:00", "title": "...", "highlights": ["..."]}]}. '
                'Return ONLY valid JSON.'
            ),
        },
        {'role': 'user', 'content': timeline[:8000] or str(transcript or '')[:8000]},
    ]

    try:
        if llm_fn is not None:
            raw = llm_fn(messages)
        elif is_cloud and model_id:
            from services.llm_service import stream_cloud_provider_chat

            chunks = [
                c for c in stream_cloud_provider_chat(
                    model_id, messages, temperature=0.2, provider_hint=provider,
                    request_timeout=25, max_retries=1, fail_fast_on_429=True, allow_fallback=True,
                )
                if c and not c.startswith(('event:', '<!--MIKA_'))
            ]
            raw = ''.join(chunks)
        else:
            return fallback

        parsed = _parse_chapters_json(raw)
        if parsed and parsed.get('chapters'):
            return parsed
    except Exception:
        pass

    return fallback
