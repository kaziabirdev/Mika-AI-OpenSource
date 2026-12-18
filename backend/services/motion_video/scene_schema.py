"""Motion Scene Plan schema, validation, LLM planner, and deterministic fallback."""

import json
import re
from typing import Any, Dict, List, Optional, Tuple

THEMES: Dict[str, Dict[str, str]] = {
    'midnight': {
        'bg_top': '#0B1120',
        'bg_bottom': '#111C33',
        'card': '#18243E',
        'accent': '#10B981',
        'accent_2': '#38BDF8',
        'text': '#F8FAFC',
        'muted': '#94A3B8',
    },
    'editorial': {
        'bg_top': '#1C1917',
        'bg_bottom': '#292524',
        'card': '#332E2A',
        'accent': '#F59E0B',
        'accent_2': '#FB7185',
        'text': '#FAFAF9',
        'muted': '#A8A29E',
    },
    'neon': {
        'bg_top': '#09090B',
        'bg_bottom': '#1E1035',
        'card': '#19142B',
        'accent': '#A855F7',
        'accent_2': '#22D3EE',
        'text': '#FAFAFA',
        'muted': '#A1A1AA',
    },
    'minimal_light': {
        'bg_top': '#F8FAFC',
        'bg_bottom': '#E2E8F0',
        'card': '#FFFFFF',
        'accent': '#059669',
        'accent_2': '#0284C7',
        'text': '#0F172A',
        'muted': '#475569',
    },
}

ASPECT_DIMENSIONS: Dict[str, Tuple[int, int]] = {
    '16:9': (960, 540),
    '9:16': (540, 960),
    '1:1': (640, 640),
}

VALID_SCENE_TYPES = ('hero', 'features', 'stats', 'code', 'outro')
_CODE_FENCE_RE = re.compile(r'^```(?:json)?\s*|\s*```$', re.IGNORECASE)


def normalize_theme(theme: Optional[str]) -> str:
    t = str(theme or 'midnight').strip().lower().replace(' ', '_')
    return t if t in THEMES else 'midnight'


def normalize_aspect_ratio(ratio: Optional[str]) -> str:
    r = str(ratio or '16:9').strip()
    return r if r in ASPECT_DIMENSIONS else '16:9'


def clamp_fps(fps: Any) -> int:
    try:
        val = int(fps)
    except (TypeError, ValueError):
        val = 24
    return max(15, min(30, val))


def clamp_duration(duration_sec: Any) -> float:
    try:
        val = float(duration_sec)
    except (TypeError, ValueError):
        val = 6.0
    return round(max(4.0, min(15.0, val)), 2)


def build_deterministic_scene_plan(
    prompt: str,
    theme: str = 'midnight',
    aspect_ratio: str = '16:9',
    duration_sec: float = 6.0,
    fps: int = 24,
) -> Dict[str, Any]:
    """Deterministic rule-based scene planner that always produces a crisp multi-scene plan."""
    clean_prompt = ' '.join(str(prompt or '').split()).strip() or 'Mika AI Motion Graphics'
    eff_theme = normalize_theme(theme)
    eff_ratio = normalize_aspect_ratio(aspect_ratio)
    eff_dur = clamp_duration(duration_sec)
    eff_fps = clamp_fps(fps)

    # Extract concise title and bullet points from prompt
    raw_clauses = [c.strip(' .,-•') for c in re.split(r'[.;\n]+|,\s+', clean_prompt) if c.strip(' .,-•')]
    title = (raw_clauses[0][:48] if raw_clauses else clean_prompt[:48]).strip()
    if len(title) < 4:
        title = 'Mika AI Studio'

    items = [c[:56] for c in raw_clauses[1:4]]
    if not items:
        items = [
            '100% Local Offline Rendering',
            'Kinetic Typography & Smooth Easing',
            'Export-Ready MP4 Motion Graphics',
        ]

    mid_type = 'code' if any(k in clean_prompt.lower() for k in ('code', 'python', 'api', 'cli', 'terminal', 'function')) else (
        'stats' if any(k in clean_prompt.lower() for k in ('%', 'stat', 'growth', 'metric', 'x ', '10x', 'speed')) else 'features'
    )

    d1 = round(eff_dur * 0.32, 2)
    d2 = round(eff_dur * 0.40, 2)
    d3 = round(max(0.5, eff_dur - d1 - d2), 2)

    scenes = [
        {
            'type': 'hero',
            'badge': 'INTRO',
            'heading': title,
            'subheading': clean_prompt[:96],
            'items': [],
            'duration_sec': d1,
            'transition': 'slide_up',
        },
        {
            'type': mid_type,
            'badge': 'HIGHLIGHTS' if mid_type == 'features' else ('METRICS' if mid_type == 'stats' else 'CODE'),
            'heading': 'Key Highlights' if mid_type != 'code' else 'Live Implementation',
            'subheading': '',
            'items': items,
            'duration_sec': d2,
            'transition': 'fade',
        },
        {
            'type': 'outro',
            'badge': 'MIKA AI',
            'heading': title,
            'subheading': 'Rendered locally with Mika Motion Engine',
            'items': [],
            'duration_sec': d3,
            'transition': 'scale',
        },
    ]

    return {
        'title': title,
        'theme': eff_theme,
        'aspect_ratio': eff_ratio,
        'fps': eff_fps,
        'duration_sec': round(sum(s['duration_sec'] for s in scenes), 2),
        'scenes': scenes,
    }


def validate_scene_plan(
    raw_plan: Any,
    fallback_prompt: str = 'Mika AI Motion Graphics',
    theme: str = 'midnight',
    aspect_ratio: str = '16:9',
    duration_sec: float = 6.0,
    fps: int = 24,
) -> Dict[str, Any]:
    """Validates and normalizes a scene plan dict, falling back deterministically if invalid."""
    if not isinstance(raw_plan, dict) or not isinstance(raw_plan.get('scenes'), list) or not raw_plan['scenes']:
        return build_deterministic_scene_plan(
            fallback_prompt,
            theme=theme,
            aspect_ratio=aspect_ratio,
            duration_sec=duration_sec,
            fps=fps,
        )

    eff_theme = normalize_theme(raw_plan.get('theme') or theme)
    eff_ratio = normalize_aspect_ratio(raw_plan.get('aspect_ratio') or aspect_ratio)
    eff_fps = clamp_fps(raw_plan.get('fps') or fps)
    eff_dur = clamp_duration(raw_plan.get('duration_sec') or duration_sec)
    title = str(raw_plan.get('title') or fallback_prompt or 'Motion Video').strip()[:64]

    cleaned_scenes: List[Dict[str, Any]] = []
    for idx, sc in enumerate(raw_plan['scenes'][:5]):
        if not isinstance(sc, dict):
            continue
        s_type = str(sc.get('type') or ('hero' if idx == 0 else 'features')).strip().lower()
        if s_type not in VALID_SCENE_TYPES:
            s_type = 'features'
        heading = str(sc.get('heading') or title).strip()[:64]
        subheading = str(sc.get('subheading') or '').strip()[:120]
        badge = str(sc.get('badge') or s_type.upper()).strip()[:20]
        raw_items = sc.get('items') if isinstance(sc.get('items'), list) else []
        items = [str(it).strip()[:64] for it in raw_items[:4] if str(it).strip()]
        try:
            s_dur = max(1.0, float(sc.get('duration_sec') or (eff_dur / max(1, len(raw_plan['scenes'])))))
        except (TypeError, ValueError):
            s_dur = eff_dur / max(1, len(raw_plan['scenes']))
        transition = str(sc.get('transition') or 'slide_up').strip().lower()
        cleaned_scenes.append({
            'type': s_type,
            'badge': badge,
            'heading': heading,
            'subheading': subheading,
            'items': items,
            'duration_sec': s_dur,
            'transition': transition,
        })

    if not cleaned_scenes:
        return build_deterministic_scene_plan(
            fallback_prompt,
            theme=eff_theme,
            aspect_ratio=eff_ratio,
            duration_sec=eff_dur,
            fps=eff_fps,
        )

    # Normalize scene durations to match eff_dur cleanly
    total_raw = sum(s['duration_sec'] for s in cleaned_scenes) or 1.0
    scale = eff_dur / total_raw
    for s in cleaned_scenes:
        s['duration_sec'] = round(max(1.0, s['duration_sec'] * scale), 2)

    return {
        'title': title,
        'theme': eff_theme,
        'aspect_ratio': eff_ratio,
        'fps': eff_fps,
        'duration_sec': round(sum(s['duration_sec'] for s in cleaned_scenes), 2),
        'scenes': cleaned_scenes,
    }


def generate_scene_plan(
    prompt: str,
    theme: str = 'midnight',
    aspect_ratio: str = '16:9',
    duration_sec: float = 6.0,
    fps: int = 24,
    model_id: Optional[str] = None,
    provider: Optional[str] = None,
    is_cloud: bool = False,
) -> Dict[str, Any]:
    """
    Generates a validated Motion Scene Plan. Optionally queries an LLM when
    model_id is supplied, and always falls back safely to the deterministic planner.
    """
    if is_cloud and model_id:
        try:
            from services.llm_service import stream_cloud_provider_chat

            sys_prompt = (
                "Generate a compact JSON motion-graphics scene plan.\n"
                "Schema: {\"title\":\"...\",\"scenes\":[{\"type\":\"hero|features|stats|code|outro\","
                "\"badge\":\"...\",\"heading\":\"...\",\"subheading\":\"...\",\"items\":[\"...\"],\"duration_sec\":2.0}]}\n"
                "Return ONLY raw JSON with 3 concise scenes."
            )
            messages = [
                {'role': 'system', 'content': sys_prompt},
                {'role': 'user', 'content': f"Prompt: {prompt}\nDuration: {duration_sec}s"},
            ]
            chunks: List[str] = []
            for ch in stream_cloud_provider_chat(
                model_id,
                messages,
                temperature=0.3,
                provider_hint=provider,
                request_timeout=15,
                max_retries=1,
                fail_fast_on_429=True,
                allow_fallback=False,
            ):
                if ch and not ch.startswith(('event:', '<!--MIKA_', 'Error:', '[Error:')):
                    chunks.append(ch)
            raw_text = _CODE_FENCE_RE.sub('', ''.join(chunks).strip()).strip()
            if raw_text:
                parsed = json.loads(raw_text)
                return validate_scene_plan(
                    parsed,
                    fallback_prompt=prompt,
                    theme=theme,
                    aspect_ratio=aspect_ratio,
                    duration_sec=duration_sec,
                    fps=fps,
                )
        except Exception:
            pass

    return build_deterministic_scene_plan(
        prompt,
        theme=theme,
        aspect_ratio=aspect_ratio,
        duration_sec=duration_sec,
        fps=fps,
    )
