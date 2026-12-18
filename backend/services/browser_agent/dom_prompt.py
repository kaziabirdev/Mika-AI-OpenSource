"""DOM relevance pruning, prompt builder, and cursor geometry normalization."""

import re
import sys
from typing import Any, Dict, List, Optional

from services.cloud_client import is_cloud_model

_STOP_WORDS = {
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'open',
    'find', 'page', 'site', 'web', 'then', 'about', 'what', 'which', 'your',
    'have', 'will', 'please', 'goto', 'search',
}


def _facade_attr(name: str, default: Any) -> Any:
    facade = sys.modules.get('services.browser_agent_service')
    if facade is not None and hasattr(facade, name):
        return getattr(facade, name)
    return default


def select_relevant_elements(
    elements: List[Dict[str, Any]],
    goal: str,
    max_elements: int = 16,
    max_label_len: int = 60,
) -> List[Dict[str, Any]]:
    """
    Ranks interactive DOM elements by relevance to the user's goal
    (prioritizing goal keyword matches, search/text inputs, and search/submit buttons)
    and truncates labels cleanly to stay fast on local CPUs.
    """
    if not elements:
        return []

    raw_tokens = re.findall(r'[a-z0-9]{3,}', str(goal or '').lower())
    keywords = [tok for tok in dict.fromkeys(raw_tokens) if tok not in _STOP_WORDS]

    scored = []
    for pos, el in enumerate(elements):
        if not isinstance(el, dict):
            continue
        tag = str(el.get('tag') or '').lower()
        input_type = str(el.get('input_type') or '').lower()
        label = str(el.get('label') or '').strip()
        aria = str(el.get('aria_label') or '').strip()
        placeholder = str(el.get('placeholder') or '').strip()
        href = str(el.get('href') or '').strip()
        haystack = f"{label} {aria} {placeholder} {href}".lower()

        score = 0
        if tag in ('input', 'textarea') and input_type not in ('hidden', 'checkbox', 'radio', 'file'):
            score += 10
            if input_type == 'search' or 'search' in haystack:
                score += 6
        elif tag in ('button', 'input') or el.get('tag') == 'button':
            score += 3
            if any(w in haystack for w in ('search', 'submit', 'go', 'find', 'next')):
                score += 8
        elif tag == 'select':
            score += 4
        elif tag == 'a':
            score += 1

        kw_hits = sum(1 for kw in keywords if kw in haystack)
        score += min(3, kw_hits) * 12

        trimmed = dict(el)
        if len(label) > max_label_len:
            trimmed['label'] = label[:max_label_len - 1].rstrip() + '…'
        scored.append((-score, pos, trimmed))

    scored.sort(key=lambda item: (item[0], item[1]))
    top = [item[2] for item in scored[:max_elements]]
    # Restore natural DOM reading order among selected elements for clearer LLM reasoning
    top.sort(key=lambda item: int(item.get('id') or 0))
    return top


def _build_agent_messages(
    goal: str,
    observation: Dict[str, Any],
    history: List[str],
    step: int,
    max_steps: int,
    model_id: str = '',
    research_notes: Optional[List[Dict[str, str]]] = None,
    provider: str = '',
    is_cloud: Optional[bool] = None,
) -> List[Dict[str, str]]:
    is_cloud_fn = _facade_attr('is_cloud_model', is_cloud_model)
    resolved_cloud = is_cloud_fn(
        str(model_id or '').strip(),
        provider=provider or None,
        is_cloud=is_cloud,
    )
    max_elements = 35 if resolved_cloud else 16
    max_label_len = 100 if resolved_cloud else 60
    max_excerpt_chars = 1800 if resolved_cloud else 450
    max_history = 6 if resolved_cloud else 3
    max_notes = 10 if resolved_cloud else 4
    max_note_chars = 300 if resolved_cloud else 140

    selected_elements = select_relevant_elements(
        observation.get('elements') or [],
        goal,
        max_elements=max_elements,
        max_label_len=max_label_len,
    )

    element_lines = []
    for el in selected_elements:
        tag = el.get('tag', 'el')
        itype = f" type={el['input_type']}" if el.get('input_type') else ''
        label = el.get('label') or ''
        element_lines.append(f"[{el['id']}] <{tag}{itype}> {label}")

    elements_block = '\n'.join(element_lines) if element_lines else '(none)'
    history_block = '\n'.join(history[-max_history:]) if history else '(none)'
    excerpt = (observation.get('excerpt') or '').strip()[:max_excerpt_chars]

    notes_section = ''
    if research_notes:
        note_lines = []
        for entry in research_notes[-max_notes:]:
            if not isinstance(entry, dict):
                continue
            src_label = (entry.get('title') or entry.get('url') or 'Source').strip()[:40]
            note_txt = str(entry.get('note') or '').strip()[:max_note_chars]
            if note_txt:
                note_lines.append(f"- [{src_label}]: {note_txt}")
        if note_lines:
            notes_section = "Notes:\n" + '\n'.join(note_lines) + "\n"

    system_prompt = (
        "Browser agent. Reply with ONLY ONE JSON object (no <think>, no markdown).\n"
        "Rule: Before navigating away from a website that has useful information for the goal, call save_note first so you never need to revisit the same site.\n"
        '{"action":"navigate","url":"https://...","thought":"why"}\n'
        '{"action":"click","element_id":1,"thought":"why"}\n'
        '{"action":"type","element_id":1,"text":"...","press_enter":true,"thought":"why"}\n'
        '{"action":"scroll","direction":"down","amount":600,"thought":"why"}\n'
        '{"action":"save_note","note":"key facts from page","thought":"why"}\n'
        '{"action":"done","answer":"final answer","thought":"why"}'
    )

    user_prompt = (
        f"Goal: {goal}\n"
        f"Step {step}/{max_steps} | URL: {observation.get('url') or 'about:blank'} | Title: {observation.get('title') or '(none)'}\n"
        f"{notes_section}"
        f"History:\n{history_block}\n"
        f"Elements:\n{elements_block}\n"
        f"Text:\n{excerpt}\n"
        "JSON:"
    )

    return [
        {'role': 'system', 'content': system_prompt},
        {'role': 'user', 'content': user_prompt},
    ]


def _normalize_cursor_geometry(raw_geo: Any) -> Optional[Dict[str, Any]]:
    """
    Normalizes either pre-computed percentage cursor coordinates or raw pixel
    bounding rects into viewport percentages clamped strictly to [0, 100].
    """
    if not isinstance(raw_geo, dict):
        return None

    clamp = lambda v: max(0.0, min(100.0, round(float(v), 2)))

    if 'x_pct' in raw_geo and 'y_pct' in raw_geo:
        x_pct = clamp(raw_geo['x_pct'])
        y_pct = clamp(raw_geo['y_pct'])
        raw_box = raw_geo.get('box')
        box = None
        if isinstance(raw_box, dict):
            bx = clamp(raw_box.get('x_pct', 0.0))
            by = clamp(raw_box.get('y_pct', 0.0))
            bw = max(0.5, min(100.0 - bx, clamp(raw_box.get('w_pct', 0.0))))
            bh = max(0.5, min(100.0 - by, clamp(raw_box.get('h_pct', 0.0))))
            box = {'x_pct': bx, 'y_pct': by, 'w_pct': bw, 'h_pct': bh}
        return {'x_pct': x_pct, 'y_pct': y_pct, 'box': box}

    if all(k in raw_geo for k in ('left', 'top', 'width', 'height')):
        vw = float(raw_geo.get('viewport_width') or raw_geo.get('vw') or 1280.0)
        vh = float(raw_geo.get('viewport_height') or raw_geo.get('vh') or 720.0)
        if vw <= 0 or vh <= 0:
            return None
        left = float(raw_geo['left'])
        top = float(raw_geo['top'])
        width = float(raw_geo['width'])
        height = float(raw_geo['height'])
        if width <= 0 or height <= 0:
            return None
        bx = clamp((left / vw) * 100.0)
        by = clamp((top / vh) * 100.0)
        bw = max(0.5, min(100.0 - bx, clamp((width / vw) * 100.0)))
        bh = max(0.5, min(100.0 - by, clamp((height / vh) * 100.0)))
        cx = clamp(((left + width / 2.0) / vw) * 100.0)
        cy = clamp(((top + height / 2.0) / vh) * 100.0)
        return {
            'x_pct': cx,
            'y_pct': cy,
            'box': {'x_pct': bx, 'y_pct': by, 'w_pct': bw, 'h_pct': bh},
        }

    return None
