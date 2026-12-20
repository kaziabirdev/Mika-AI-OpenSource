"""
Live cloud model synchronization, classification, and sync cache.
"""

import threading
import time
import requests

from services.cloud import _facade

CLOUD_BUILTIN_CATALOG = [
    # OpenAI
    {'id': 'gpt-6.2-sol', 'name': 'GPT-6.2 Sol', 'provider': 'OpenAI', 'providerKey': 'openai', 'badge': 'Flagship', 'isCloud': True},
    {'id': 'gpt-6.1-terra', 'name': 'GPT-6.1 Terra', 'provider': 'OpenAI', 'providerKey': 'openai', 'badge': 'Low Cost', 'isCloud': True},
    {'id': 'gpt-6-luna', 'name': 'GPT-6 Luna', 'provider': 'OpenAI', 'providerKey': 'openai', 'badge': 'Fast Responses', 'isCloud': True},

    # Anthropic
    {'id': 'claude-fable-5-2', 'name': 'Claude Fable 5.2', 'provider': 'Anthropic', 'providerKey': 'anthropic', 'badge': 'Frontier Reasoning', 'isCloud': True},
    {'id': 'claude-opus-5-5', 'name': 'Claude Opus 5.5', 'provider': 'Anthropic', 'providerKey': 'anthropic', 'badge': 'Flagship', 'isCloud': True},
    {'id': 'claude-sonnet-5-5', 'name': 'Claude Sonnet 5.5', 'provider': 'Anthropic', 'providerKey': 'anthropic', 'badge': 'Best for Coding', 'isCloud': True},

    # Google
    {'id': 'gemini-4-carbon', 'name': 'Gemini 4 Carbon', 'provider': 'Google', 'providerKey': 'gemini', 'badge': 'Flagship', 'isCloud': True},
    {'id': 'gemini-4-neon', 'name': 'Gemini 4 Neon', 'provider': 'Google', 'providerKey': 'gemini', 'badge': 'Fast Responses', 'isCloud': True},
    {'id': 'gemini-3.8-flash', 'name': 'Gemini 3.8 Flash', 'provider': 'Google', 'providerKey': 'gemini', 'badge': 'Ultra Fast', 'isCloud': True},

    # xAI
    {'id': 'grok-3', 'name': 'Grok 3', 'provider': 'xAI', 'providerKey': 'grok', 'badge': 'Frontier', 'isCloud': True},
    {'id': 'grok-2', 'name': 'Grok 2', 'provider': 'xAI', 'providerKey': 'grok', 'badge': 'Real-Time', 'isCloud': True},

    # OpenRouter
    {'id': 'openrouter/auto', 'name': 'OpenRouter Auto', 'provider': 'OpenRouter', 'providerKey': 'openrouter', 'badge': 'Unified BYOK', 'isCloud': True},
]

_CLOUD_SYNC_CACHE = {}
_CLOUD_SYNC_CACHE_LOCK = threading.Lock()
CLOUD_SYNC_TTL_SECONDS = 300

def find_synced_cloud_model_entry(model_id):
    """Looks up a dynamically synced cloud model across _CLOUD_SYNC_CACHE."""
    cc = _facade()
    mid = str(model_id or '').strip().lower()
    if not mid:
        return None, None
    with cc._CLOUD_SYNC_CACHE_LOCK:
        for prov_key, entry in cc._CLOUD_SYNC_CACHE.items():
            if not isinstance(entry, dict):
                continue
            for item in entry.get('models') or []:
                if not isinstance(item, dict):
                    continue
                item_id = str(item.get('id') or '').strip().lower()
                if item_id == mid:
                    return cc.normalize_provider_id(prov_key), item
    return None, None

def clear_cloud_sync_cache(provider=None):
    """Clears cached live model lists for one provider or all providers."""
    cc = _facade()
    with cc._CLOUD_SYNC_CACHE_LOCK:
        if provider:
            cc._CLOUD_SYNC_CACHE.pop(str(provider).strip().lower(), None)
        else:
            cc._CLOUD_SYNC_CACHE.clear()

def get_builtin_cloud_catalog(provider=None):
    """Returns built-in cloud models, optionally filtered to a single provider, with resolved capabilities."""
    from services.llm.capabilities import resolve_model_capabilities
    items = _facade().CLOUD_BUILTIN_CATALOG
    prov = str(provider or '').strip().lower()
    result = []
    for item in items:
        if prov and prov != 'all' and item.get('providerKey') != prov:
            continue
        copy = dict(item, category='chat', isSpecialized=False)
        copy['capabilities'] = resolve_model_capabilities(copy['id'], spec=copy, provider=copy.get('providerKey'))
        result.append(copy)
    return result


_SPECIALIZED_MODEL_TOKENS = (
    'tts',
    'speech',
    'audio',
    'realtime',
    'transcribe',
    'whisper',
    'embed',
    'embedding',
    'moderation',
    'dall-e',
    'imagen',
    'veo',
    'sora',
    'lyria',
    'aqa',
    'babbage',
    'davinci',
    'computer-use',
    'customtools',
    'custom-tools',
    'custom tools',
    'antigravity',
    'bison',
    'gecko',
    'robotics',
    'gpt-image',
    'flash-image',
    'image-preview',
    'image-generation',
    'image-gen',
    '-image',
    'nano-banana',
    'nano banana',
    'flux',
    'sdxl',
)


def classify_cloud_model_category(model_id, entry=None, provider_key=''):
    """
    Classifies a live cloud model as 'chat' (standard chat, multimodal, reasoning)
    or 'specialized' (TTS, embeddings, moderation, whisper/transcription, image/video-only).
    """
    cc = _facade()
    low = str(model_id or '').strip().lower()
    prov = cc.normalize_provider_id(provider_key)
    display_low = ''
    if isinstance(entry, dict):
        display_low = str(entry.get('display_name') or entry.get('displayName') or entry.get('name') or '').strip().lower()
    combined = f"{low} {display_low}"

    if not low:
        return 'specialized'

    if any(tok in combined for tok in cc._SPECIALIZED_MODEL_TOKENS):
        return 'specialized'

    if isinstance(entry, dict):
        methods = entry.get('supportedGenerationMethods') or []
        if prov == 'gemini' and methods and 'generateContent' not in methods:
            return 'specialized'
        arch = entry.get('architecture')
        if isinstance(arch, dict):
            mod = str(arch.get('modality') or '').lower()
            if mod and 'text' not in mod:
                return 'specialized'

    if prov == 'openai':
        if not low.startswith(('gpt-', 'o1', 'o3', 'o4', 'chatgpt-')):
            return 'specialized'

    return 'chat'


def _normalize_live_provider_models(provider_key, raw_items):
    from services.llm.capabilities import record_provider_api_capabilities, resolve_model_capabilities
    cc = _facade()
    try:
        record_provider_api_capabilities(provider_key, raw_items or [])
    except Exception:
        pass
    prov_labels = {
        'openai': 'OpenAI',
        'anthropic': 'Anthropic',
        'gemini': 'Google',
        'grok': 'xAI',
        'openrouter': 'OpenRouter',
        'groq': 'Groq',
        'deepseek': 'DeepSeek',
    }
    provider_label = prov_labels.get(provider_key, provider_key.capitalize())
    builtin_by_id = {m['id'].lower(): m for m in cc.get_builtin_cloud_catalog(provider_key)}

    chat_models = []
    specialized_models = []
    seen = set()

    if provider_key == 'openrouter':
        auto_item = builtin_by_id.get('openrouter/auto')
        if auto_item:
            seen.add('openrouter/auto')
            chat_models.append(dict(auto_item))

    for entry in raw_items or []:
        if not isinstance(entry, dict):
            continue
        raw_id = str(entry.get('id') or entry.get('name') or '').strip()
        if not raw_id:
            continue
        if provider_key == 'gemini' and raw_id.startswith('models/'):
            raw_id = raw_id[7:]

        low = raw_id.lower()
        if low in seen:
            continue
        seen.add(low)

        category = cc.classify_cloud_model_category(raw_id, entry=entry, provider_key=provider_key)
        is_specialized = category == 'specialized'

        if low in builtin_by_id and not is_specialized:
            item = dict(builtin_by_id[low])
            item['category'] = 'chat'
            item['isSpecialized'] = False
            item['source'] = 'live'
            item['capabilities'] = resolve_model_capabilities(raw_id, spec=item, provider=provider_key, api_entry=entry)
            chat_models.append(item)
            continue

        display_name = str(entry.get('display_name') or entry.get('displayName') or entry.get('name') or raw_id).strip()
        if provider_key == 'gemini' and display_name.startswith('models/'):
            display_name = display_name[7:]
        if not display_name:
            display_name = raw_id

        item = {
            'id': raw_id,
            'name': display_name,
            'provider': provider_label,
            'providerKey': provider_key,
            'badge': 'Specialized' if is_specialized else 'Live',
            'isCloud': True,
            'source': 'live',
            'category': category,
            'isSpecialized': is_specialized,
        }
        item['capabilities'] = resolve_model_capabilities(raw_id, spec=item, provider=provider_key, api_entry=entry)
        if is_specialized:
            specialized_models.append(item)
        else:
            chat_models.append(item)

    if provider_key == 'openrouter':
        chat_models = chat_models[:45]
        specialized_models = specialized_models[:20]

    normalized = chat_models + specialized_models
    if not normalized:
        return cc.get_builtin_cloud_catalog(provider_key)
    return normalized

def fetch_live_cloud_models(provider_key, api_key=None, force_refresh=False):
    """
    Fetches live available chat models from a cloud provider's official /models endpoint,
    with in-memory caching and graceful fallback to the built-in catalog.
    Returns: { provider, models, source: 'live' | 'cache' | 'fallback', error: str | None }
    """
    cc = _facade()
    prov = cc.normalize_provider_id(provider_key)
    if prov not in cc.VALID_CLOUD_PROVIDERS:
        return {
            'provider': prov,
            'models': [],
            'source': 'fallback',
            'error': f"Unsupported provider '{prov}'"
        }

    now = time.time()
    if not force_refresh:
        with cc._CLOUD_SYNC_CACHE_LOCK:
            cached = cc._CLOUD_SYNC_CACHE.get(prov)
            if cached and (now - cached['ts']) < CLOUD_SYNC_TTL_SECONDS:
                return {
                    'provider': prov,
                    'models': list(cached['models']),
                    'source': 'cache',
                    'error': None
                }

    fallback_models = cc.get_builtin_cloud_catalog(prov)
    key = (api_key or '').strip()

    # OpenRouter's /models list is public, others require a key
    if not key and prov != 'openrouter':
        return {
            'provider': prov,
            'models': fallback_models,
            'source': 'fallback',
            'error': 'No API key configured for live sync; showing built-in catalog.'
        }

    cfg = cc.CLOUD_PROVIDERS_CONFIG.get(prov, {})
    url = cfg.get('models_endpoint', '')
    headers = {'Accept': 'application/json'}
    params = {}

    if prov == 'anthropic':
        headers['x-api-key'] = key
        headers['anthropic-version'] = cfg.get('version', '2023-06-01')
    elif prov == 'gemini':
        params['key'] = key
    elif prov == 'openrouter':
        if key:
            headers['Authorization'] = f"Bearer {key}"
    else:
        headers['Authorization'] = f"Bearer {key}"

    try:
        res = cc.requests.get(url, headers=headers, params=params, timeout=10)
        if res.status_code != 200:
            err_msg = cc.extract_cloud_error_message(res, f"HTTP {res.status_code}")
            return {
                'provider': prov,
                'models': fallback_models,
                'source': 'fallback',
                'error': err_msg
            }

        payload = res.json() if res.content else {}
        if prov == 'gemini':
            raw_list = payload.get('models', [])
        else:
            raw_list = payload.get('data', [])

        merged = cc._normalize_live_provider_models(prov, raw_list)
        if prov == 'openrouter' and len(merged) > 40:
            # Keep curated OpenRouter Auto plus top live entries so dropdown remains snappy
            merged = merged[:40]

        with cc._CLOUD_SYNC_CACHE_LOCK:
            cc._CLOUD_SYNC_CACHE[prov] = {'ts': now, 'models': merged}

        return {
            'provider': prov,
            'models': merged,
            'source': 'live',
            'error': None
        }
    except Exception as exc:
        return {
            'provider': prov,
            'models': fallback_models,
            'source': 'fallback',
            'error': str(exc)
        }
