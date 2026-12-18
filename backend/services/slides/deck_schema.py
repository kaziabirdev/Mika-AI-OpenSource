"""Structured presentation deck schema validation and deterministic/LLM planner."""

import json
import re
from typing import Any, Callable, Dict, List, Optional

VALID_THEMES = ('midnight', 'editorial', 'corporate_light', 'emerald')
VALID_ASPECT_RATIOS = ('16:9', '4:3')
VALID_LAYOUTS = ('title', 'bullets', 'two_column', 'metrics', 'quote', 'closing')

_THINK_RE = re.compile(r'<think>.*?</think>', re.DOTALL | re.IGNORECASE)
_FENCE_RE = re.compile(r'^```(?:json)?\s*|\s*```$', re.IGNORECASE)


def _clean_str_list(val: Any, limit: int = 6) -> List[str]:
    if not isinstance(val, list):
        return []
    return [re.sub(r'\s+', ' ', str(x or '')).strip()[:180] for x in val if str(x or '').strip()][:limit]


def validate_deck_plan(raw: Dict[str, Any], theme: str = 'midnight', aspect_ratio: str = '16:9') -> Dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError('Deck plan must be a JSON object.')
    eff_theme = str(raw.get('theme') or theme).strip().lower()
    if eff_theme not in VALID_THEMES:
        eff_theme = 'midnight'
    eff_ratio = str(raw.get('aspect_ratio') or aspect_ratio).strip()
    if eff_ratio not in VALID_ASPECT_RATIOS:
        eff_ratio = '16:9'

    raw_slides = raw.get('slides')
    if not isinstance(raw_slides, list) or len(raw_slides) == 0:
        raise ValueError('Deck plan must include slides.')

    slides: List[Dict[str, Any]] = []
    for idx, s in enumerate(raw_slides[:20]):
        if not isinstance(s, dict):
            continue
        layout = str(s.get('layout') or ('title' if idx == 0 else 'bullets')).strip().lower()
        if layout not in VALID_LAYOUTS:
            layout = 'bullets'
        metrics_raw = s.get('metrics') if isinstance(s.get('metrics'), list) else []
        metrics = [
            {'label': str(m.get('label') or '').strip()[:40], 'value': str(m.get('value') or '').strip()[:30]}
            for m in metrics_raw[:4]
            if isinstance(m, dict) and str(m.get('label') or '').strip()
        ]
        slides.append({
            'layout': layout,
            'heading': str(s.get('heading') or f'Slide {idx + 1}').strip()[:120],
            'subheading': str(s.get('subheading') or '').strip()[:200],
            'bullets': _clean_str_list(s.get('bullets'), limit=6),
            'left_column': _clean_str_list(s.get('left_column'), limit=5),
            'right_column': _clean_str_list(s.get('right_column'), limit=5),
            'metrics': metrics,
            'speaker_notes': str(s.get('speaker_notes') or '').strip()[:500],
        })

    if not slides:
        raise ValueError('Deck plan has no valid slides.')

    return {
        'title': str(raw.get('title') or slides[0]['heading'] or 'Presentation').strip()[:120],
        'subtitle': str(raw.get('subtitle') or slides[0].get('subheading') or '').strip()[:200],
        'theme': eff_theme,
        'aspect_ratio': eff_ratio,
        'slides': slides,
    }


def _deterministic_deck(
    prompt: str,
    source_text: str,
    slide_count: int,
    theme: str,
    aspect_ratio: str,
) -> Dict[str, Any]:
    count = max(3, min(20, int(slide_count or 6)))
    title = re.sub(r'\s+', ' ', str(prompt or 'Presentation Overview')).strip()[:90]
    sentences = [
        re.sub(r'\s+', ' ', s).strip()
        for s in re.split(r'(?<=[.!?])\s+|\n+', str(source_text or prompt or ''))
        if len(s.strip()) >= 10
    ]
    if not sentences:
        sentences = [
            f'Core vision and strategic goals for {title}.',
            'Key architecture pillars, workflow, and offline capabilities.',
            'Measurable impact, performance benchmarks, and next steps.',
        ]

    slides: List[Dict[str, Any]] = [
        {
            'layout': 'title',
            'heading': title,
            'subheading': 'Generated Offline by Mika AI Slide Studio',
            'bullets': [],
            'left_column': [],
            'right_column': [],
            'metrics': [],
            'speaker_notes': f'Introduce {title} and outline the key takeaways.',
        }
    ]

    for i in range(1, count - 1):
        base = sentences[(i - 1) % len(sentences)]
        if i % 3 == 1:
            slides.append({
                'layout': 'bullets',
                'heading': f'Key Pillar {i}: {base[:42].rstrip(".")}',
                'subheading': 'Core Insights & Breakdown',
                'bullets': [
                    sentences[(i - 1) % len(sentences)][:140],
                    sentences[i % len(sentences)][:140],
                    sentences[(i + 1) % len(sentences)][:140],
                ],
                'left_column': [],
                'right_column': [],
                'metrics': [],
                'speaker_notes': f'Walk through the main points for section {i}.',
            })
        elif i % 3 == 2:
            slides.append({
                'layout': 'two_column',
                'heading': f'Comparison & Architecture ({i})',
                'subheading': 'Current State vs. Target Design',
                'bullets': [],
                'left_column': [sentences[(i - 1) % len(sentences)][:110], 'Streamlined execution path'],
                'right_column': [sentences[i % len(sentences)][:110], '100% offline-capable'],
                'metrics': [],
                'speaker_notes': 'Compare both approaches clearly.',
            })
        else:
            slides.append({
                'layout': 'metrics',
                'heading': 'Key Metrics & Impact',
                'subheading': 'Quantified Outcomes',
                'bullets': [],
                'left_column': [],
                'right_column': [],
                'metrics': [
                    {'label': 'Offline Ready', 'value': '100%'},
                    {'label': 'Latency', 'value': '< 50ms'},
                    {'label': 'Privacy', 'value': 'Local'},
                ],
                'speaker_notes': 'Highlight measurable performance and privacy.',
            })

    slides.append({
        'layout': 'closing',
        'heading': 'Summary & Next Steps',
        'subheading': f'Thank you · {title}',
        'bullets': ['Review action items', 'Iterate and export to PowerPoint (.pptx)'],
        'left_column': [],
        'right_column': [],
        'metrics': [],
        'speaker_notes': 'Wrap up and open for questions.',
    })

    return validate_deck_plan(
        {'title': title, 'subtitle': 'Mika AI Presentation', 'theme': theme, 'aspect_ratio': aspect_ratio, 'slides': slides},
        theme=theme,
        aspect_ratio=aspect_ratio,
    )


def generate_deck_plan(
    prompt: str,
    source_text: str = '',
    workspace_id: str = '',
    slide_count: int = 6,
    theme: str = 'midnight',
    aspect_ratio: str = '16:9',
    model_id: Optional[str] = None,
    provider: Optional[str] = None,
    is_cloud: bool = False,
    llm_fn: Optional[Callable[[List[Dict[str, str]]], str]] = None,
) -> Dict[str, Any]:
    eff_source = str(source_text or '').strip()
    if workspace_id and not eff_source:
        try:
            from services.graph_rag_service import graph_rag_service
            res = graph_rag_service.query(query=prompt or 'architecture overview', workspace_id=workspace_id, limit=8)
            eff_source = str(res.get('context_markdown') or '').strip()
        except Exception:
            pass

    fallback = _deterministic_deck(prompt, eff_source, slide_count, theme, aspect_ratio)
    if llm_fn is None and not model_id:
        return fallback

    count = max(3, min(20, int(slide_count or 6)))
    messages = [
        {
            'role': 'system',
            'content': (
                f'Create a {count}-slide presentation JSON with keys: "title", "subtitle", "slides": '
                '[{"layout":"title|bullets|two_column|metrics|quote|closing","heading":"...","subheading":"...",'
                '"bullets":["..."],"left_column":["..."],"right_column":["..."],"metrics":[{"label":"...","value":"..."}],"speaker_notes":"..."}]. '
                'Return ONLY valid JSON.'
            ),
        },
        {
            'role': 'user',
            'content': f'Topic: {prompt}\n\nSource:\n{eff_source[:7000]}',
        },
    ]

    try:
        if llm_fn is not None:
            raw = llm_fn(messages)
        elif is_cloud and model_id:
            from services.llm_service import stream_cloud_provider_chat
            chunks = [
                c for c in stream_cloud_provider_chat(
                    model_id, messages, temperature=0.3, provider_hint=provider,
                    request_timeout=30, max_retries=1, fail_fast_on_429=True, allow_fallback=True,
                )
                if c and not c.startswith(('event:', '<!--MIKA_'))
            ]
            raw = ''.join(chunks)
        else:
            return fallback

        cleaned = _THINK_RE.sub('', str(raw or '')).strip()
        cleaned = _FENCE_RE.sub('', cleaned).strip()
        s_idx, e_idx = cleaned.find('{'), cleaned.rfind('}')
        if s_idx != -1 and e_idx > s_idx:
            parsed = json.loads(cleaned[s_idx:e_idx + 1])
            return validate_deck_plan(parsed, theme=theme, aspect_ratio=aspect_ratio)
    except Exception:
        pass

    return fallback
