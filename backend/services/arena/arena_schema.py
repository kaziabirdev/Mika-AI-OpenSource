"""Schema validation and RAM-safety enforcement for Model Arena."""

from typing import Any, Dict, List


def validate_arena_request(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Validate arena run payload (2..6 models, prompt, sampling params).
    Strictly forces execution_mode='sequential' whenever ANY local model is included.
    """
    if not isinstance(payload, dict):
        raise ValueError('Request payload must be a JSON object.')

    prompt = str(payload.get('prompt') or '').strip()
    if not prompt:
        raise ValueError('Prompt cannot be empty.')

    system_prompt = str(payload.get('system_prompt') or '').strip()

    raw_models = payload.get('models')
    if not isinstance(raw_models, list) or len(raw_models) < 2 or len(raw_models) > 6:
        raise ValueError('Select between 2 and 6 models to compare in the Arena.')

    models: List[Dict[str, Any]] = []
    has_local = False
    for idx, m in enumerate(raw_models, start=1):
        if not isinstance(m, dict):
            raise ValueError(f'Model entry #{idx} must be an object.')
        mid = str(m.get('id') or '').strip()
        if not mid:
            raise ValueError(f'Model entry #{idx} is missing an id.')
        is_cloud = bool(m.get('is_cloud', False))
        if not is_cloud:
            has_local = True
        models.append({
            'id': mid,
            'label': str(m.get('label') or mid).strip()[:80],
            'provider': str(m.get('provider') or ('cloud' if is_cloud else 'local')).strip(),
            'is_cloud': is_cloud,
        })

    try:
        temp = float(payload.get('temperature', 0.7))
    except (TypeError, ValueError):
        temp = 0.7
    temperature = max(0.0, min(1.5, temp))

    try:
        mtok = int(payload.get('max_tokens', 1024))
    except (TypeError, ValueError):
        mtok = 1024
    max_tokens = max(64, min(4096, mtok))

    internet_enabled = bool(payload.get('internet_enabled', True))
    req_mode = str(payload.get('execution_mode') or 'sequential').strip().lower()
    if req_mode not in ('sequential', 'parallel_cloud'):
        req_mode = 'sequential'

    # Crash-Proof Safety Rule: never run local GGUF models in parallel
    execution_mode = 'sequential' if has_local else req_mode

    return {
        'prompt': prompt,
        'system_prompt': system_prompt,
        'models': models,
        'temperature': temperature,
        'max_tokens': max_tokens,
        'internet_enabled': internet_enabled,
        'execution_mode': execution_mode,
    }
