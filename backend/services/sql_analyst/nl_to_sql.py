"""Natural-language to Read-Only SQL generator with smart deterministic fallback."""

import re
from typing import Any, Callable, Dict, List, Optional

from .sql_guard import validate_readonly_sql

_THINK_RE = re.compile(r'<think>.*?</think>', re.DOTALL | re.IGNORECASE)
_FENCE_RE = re.compile(r'^```(?:sql)?\s*|\s*```$', re.IGNORECASE)


def _deterministic_nl_to_sql(question: str, dataset: Dict[str, Any]) -> str:
    tables = dataset.get('tables') or []
    t = tables[0] if tables else {'name': 'data', 'columns': []}
    tname = f'"{t["name"]}"'
    cols = t.get('columns') or []

    q_lower = str(question or '').lower()
    num_cols = [c['name'] for c in cols if str(c.get('type', '')).upper() in ('INTEGER', 'REAL', 'NUMERIC', 'INT', 'FLOAT', 'DOUBLE')]
    text_cols = [c['name'] for c in cols if c['name'] not in num_cols]

    # Pick mentioned columns if present in question
    mentioned_num = next((c for c in num_cols if c.lower() in q_lower), num_cols[0] if num_cols else None)
    mentioned_cat = next((c for c in text_cols if c.lower() in q_lower), text_cols[0] if text_cols else None)

    if re.search(r'\b(how many|count|number of)\b', q_lower):
        if mentioned_cat and any(w in q_lower for w in ('by ', 'per ', 'each ', 'group')):
            return f'SELECT "{mentioned_cat}", COUNT(*) AS count FROM {tname} GROUP BY "{mentioned_cat}" ORDER BY count DESC LIMIT 30'
        return f'SELECT COUNT(*) AS total_rows FROM {tname}'

    agg = None
    if re.search(r'\b(average|avg|mean)\b', q_lower):
        agg = 'AVG'
    elif re.search(r'\b(sum|total)\b', q_lower):
        agg = 'SUM'
    elif re.search(r'\b(max|highest|largest|maximum)\b', q_lower):
        agg = 'MAX'
    elif re.search(r'\b(min|lowest|smallest|minimum)\b', q_lower):
        agg = 'MIN'

    if agg and mentioned_num:
        if mentioned_cat and any(w in q_lower for w in ('by ', 'per ', 'each ', 'group')):
            return f'SELECT "{mentioned_cat}", ROUND({agg}("{mentioned_num}"), 2) AS value FROM {tname} GROUP BY "{mentioned_cat}" ORDER BY value DESC LIMIT 30'
        return f'SELECT ROUND({agg}("{mentioned_num}"), 2) AS {agg.lower()}_{mentioned_num} FROM {tname}'

    top_m = re.search(r'\btop\s+(\d{1,3})\b', q_lower)
    if top_m and mentioned_num:
        n = min(100, max(1, int(top_m.group(1))))
        return f'SELECT * FROM {tname} ORDER BY "{mentioned_num}" DESC LIMIT {n}'

    return f'SELECT * FROM {tname} LIMIT 25'


def _default_llm_sql_call(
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
            temperature=0.0,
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

    target = model_id if (model_id and find_llm_model_path(model_id)) else 'gemma-4-e2b-router'
    if not find_llm_model_path(target):
        raise FileNotFoundError('No local SQL model available.')

    with llm_inference_lock:
        llm_obj, load_err = get_or_load_llm(target)
        if llm_obj is None or load_err:
            raise RuntimeError(load_err or f'Failed to load {target}')
        try:
            llm_obj.reset()
        except Exception:
            pass
        res = llm_obj.create_chat_completion(
            messages=messages,
            temperature=0.0,
            max_tokens=220,
            stream=False,
        )
        return str((res.get('choices') or [{}])[0].get('message', {}).get('content') or '')


def generate_sql_from_question(
    question: str,
    dataset: Dict[str, Any],
    model_id: Optional[str] = None,
    provider: Optional[str] = None,
    is_cloud: bool = False,
    llm_fn: Optional[Callable[[List[Dict[str, str]]], str]] = None,
) -> str:
    """Translate a natural-language question into a validated read-only SQL query."""
    fallback_sql = _deterministic_nl_to_sql(question, dataset)
    schema = str(dataset.get('schema_summary') or '').strip()
    engine = str(dataset.get('engine') or 'sqlite').upper()

    if llm_fn is None and not model_id:
        return fallback_sql

    messages = [
        {
            'role': 'system',
            'content': (
                f'You are a {engine} SQL analyst. Return ONLY a single read-only SELECT query '
                'with no markdown fences or explanation.'
            ),
        },
        {
            'role': 'user',
            'content': f'Schema:\n{schema}\n\nQuestion: {question}',
        },
    ]

    try:
        if llm_fn is not None:
            raw = llm_fn(messages)
        else:
            raw = _default_llm_sql_call(messages, model_id, provider, is_cloud)
        cleaned = _THINK_RE.sub('', str(raw or '')).strip()
        cleaned = _FENCE_RE.sub('', cleaned).strip()
        check = validate_readonly_sql(cleaned)
        if check['allowed']:
            return check['sql']
    except Exception:
        pass

    return fallback_sql
