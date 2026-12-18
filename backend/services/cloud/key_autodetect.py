"""
Cloud provider API key auto-detection and live verification helpers.
"""

import time
import requests

from services.cloud import _facade

def _probe_provider_live_models(provider_key, api_key):
    """
    Calls the provider's /models endpoint to verify the API key and fetch live models.
    Returns: (ok: bool, models: list, error: str | None)
    """
    cc = _facade()
    prov = cc.normalize_provider_id(provider_key)
    key = str(api_key or '').strip()
    if prov not in cc.VALID_CLOUD_PROVIDERS:
        return False, [], f"Unsupported provider '{prov}'."
    if not key:
        return False, [], "API key is required."

    cfg = cc.CLOUD_PROVIDERS_CONFIG.get(prov, {})
    url = cfg.get('models_endpoint', '')
    headers = {'Accept': 'application/json'}
    params = {}

    if prov == 'anthropic':
        headers['x-api-key'] = key
        headers['anthropic-version'] = cfg.get('version', '2023-06-01')
    elif prov == 'gemini':
        params['key'] = key
    else:
        headers['Authorization'] = f"Bearer {key}"

    try:
        res = cc.requests.get(url, headers=headers, params=params, timeout=10)
        if res.status_code != 200:
            err_msg = cc.extract_cloud_error_message(res, f"HTTP {res.status_code}")
            return False, [], err_msg

        payload = res.json() if res.content else {}
        raw_list = payload.get('models', []) if prov == 'gemini' else payload.get('data', [])
        merged = cc._normalize_live_provider_models(prov, raw_list)
        return True, merged, None
    except Exception as exc:
        return False, [], str(exc)


def _detect_provider_candidates(api_key):
    """Returns candidate provider IDs in priority order based on key prefix."""
    k = str(api_key or '').strip()
    if k.startswith('AIza'):
        return ['gemini']
    if k.startswith('sk-ant-'):
        return ['anthropic']
    if k.startswith(('sk-or-v1-', 'sk-or-')):
        return ['openrouter']
    if k.startswith('gsk_'):
        return ['groq']
    if k.startswith('xai-'):
        return ['grok']
    if k.startswith(('sk-proj-', 'sk-')):
        return ['openai', 'deepseek']
    return []


def detect_and_connect_api_key(api_key, provider_override=None):
    """
    Auto-detects the cloud provider from API key prefix (or uses provider_override),
    validates via live /models fetch, saves into the persistent vault, and updates cache.
    """
    cc = _facade()
    key = str(api_key or '').strip()
    if not key:
        return {'ok': False, 'error': 'API key is required.', 'needs_manual_provider': False}
    if not cc.is_valid_api_key(key):
        return {'ok': False, 'error': 'Please enter a valid, non-placeholder API key.', 'needs_manual_provider': False}

    provider_labels = {
        'openai': 'OpenAI',
        'anthropic': 'Anthropic Claude',
        'gemini': 'Google Gemini',
        'grok': 'xAI Grok',
        'openrouter': 'OpenRouter',
        'groq': 'Groq',
        'deepseek': 'DeepSeek',
    }

    if provider_override:
        prov = cc.normalize_provider_id(provider_override)
        if prov not in cc.VALID_CLOUD_PROVIDERS:
            return {
                'ok': False,
                'error': f"Unsupported provider '{provider_override}'.",
                'needs_manual_provider': True,
            }
        ok, models, err = cc._probe_provider_live_models(prov, key)
        if not ok:
            return {
                'ok': False,
                'error': err or f"Invalid API key for {provider_labels.get(prov, prov)}.",
                'needs_manual_provider': True,
            }
        cc.vault.set_key(prov, key)
        with cc._CLOUD_SYNC_CACHE_LOCK:
            cc._CLOUD_SYNC_CACHE[prov] = {'ts': time.time(), 'models': models}
        return {
            'ok': True,
            'provider': prov,
            'provider_label': provider_labels.get(prov, prov.capitalize()),
            'models': models,
            'configured': cc.vault.get_all_configured(),
        }

    candidates = cc._detect_provider_candidates(key)
    if not candidates:
        return {
            'ok': False,
            'error': 'Unrecognized API key prefix. Please choose the provider manually.',
            'needs_manual_provider': True,
        }

    last_err = None
    for prov in candidates:
        ok, models, err = cc._probe_provider_live_models(prov, key)
        if ok:
            cc.vault.set_key(prov, key)
            with cc._CLOUD_SYNC_CACHE_LOCK:
                cc._CLOUD_SYNC_CACHE[prov] = {'ts': time.time(), 'models': models}
            return {
                'ok': True,
                'provider': prov,
                'provider_label': provider_labels.get(prov, prov.capitalize()),
                'models': models,
                'configured': cc.vault.get_all_configured(),
            }
        last_err = err

    tried_names = ' or '.join(provider_labels.get(p, p) for p in candidates)
    return {
        'ok': False,
        'error': last_err or f"API key validation failed for {tried_names}. Choose provider manually or check your key.",
        'needs_manual_provider': True,
    }
