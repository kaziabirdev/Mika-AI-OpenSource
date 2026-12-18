"""
Cloud provider configuration, model identification, and alias mappers.
"""

from services.cloud import _facade

CLOUD_PROVIDERS_CONFIG = {
    'openai': {
        'name': 'OpenAI',
        'endpoint': 'https://api.openai.com/v1/chat/completions',
        'models_endpoint': 'https://api.openai.com/v1/models',
        'timeout': 45,
        'max_retries': 3,
    },
    'anthropic': {
        'name': 'Anthropic Claude',
        'endpoint': 'https://api.anthropic.com/v1/messages',
        'models_endpoint': 'https://api.anthropic.com/v1/models',
        'version': '2023-06-01',
        'timeout': 45,
        'max_retries': 3,
    },
    'grok': {
        'name': 'xAI Grok',
        'endpoint': 'https://api.x.ai/v1/chat/completions',
        'models_endpoint': 'https://api.x.ai/v1/models',
        'timeout': 45,
        'max_retries': 3,
    },
    'gemini': {
        'name': 'Google Gemini',
        'endpoint': 'https://generativelanguage.googleapis.com/v1beta/models/{model_id}:streamGenerateContent',
        'models_endpoint': 'https://generativelanguage.googleapis.com/v1beta/models',
        'timeout': 45,
        'max_retries': 3,
    },
    'openrouter': {
        'name': 'OpenRouter',
        'endpoint': 'https://openrouter.ai/api/v1/chat/completions',
        'models_endpoint': 'https://openrouter.ai/api/v1/models',
        'timeout': 45,
        'max_retries': 3,
    },
    'groq': {
        'name': 'Groq',
        'endpoint': 'https://api.groq.com/openai/v1/chat/completions',
        'models_endpoint': 'https://api.groq.com/openai/v1/models',
        'timeout': 45,
        'max_retries': 3,
    },
    'deepseek': {
        'name': 'DeepSeek',
        'endpoint': 'https://api.deepseek.com/chat/completions',
        'models_endpoint': 'https://api.deepseek.com/models',
        'timeout': 45,
        'max_retries': 3,
    }
}

CLOUD_PROVIDERS_MAP = {
    # OpenAI (Flagships + Legacy)
    'gpt-6.2-sol': {'provider': 'openai', 'model': 'gpt-6.2-sol', 'name': 'GPT-6.2 Sol'},
    'gpt-6.1-terra': {'provider': 'openai', 'model': 'gpt-6.1-terra', 'name': 'GPT-6.1 Terra'},
    'gpt-6-luna': {'provider': 'openai', 'model': 'gpt-6-luna', 'name': 'GPT-6 Luna'},
    'gpt-4o': {'provider': 'openai', 'model': 'gpt-4o', 'name': 'GPT-4o'},
    'gpt-4o-mini': {'provider': 'openai', 'model': 'gpt-4o-mini', 'name': 'GPT-4o Mini'},
    'o1-mini': {'provider': 'openai', 'model': 'o1-mini', 'name': 'o1-mini'},
    'o1-preview': {'provider': 'openai', 'model': 'o1-preview', 'name': 'o1-preview'},
    'o1': {'provider': 'openai', 'model': 'o1', 'name': 'o1'},
    'o3-mini': {'provider': 'openai', 'model': 'o3-mini', 'name': 'o3-mini'},
    'o4-mini': {'provider': 'openai', 'model': 'o4-mini', 'name': 'o4-mini'},
    'gpt-4-turbo': {'provider': 'openai', 'model': 'gpt-4-turbo', 'name': 'GPT-4 Turbo'},
    'gpt-3.5-turbo': {'provider': 'openai', 'model': 'gpt-3.5-turbo', 'name': 'GPT-3.5 Turbo'},

    # Anthropic Claude (Flagships + Legacy)
    'claude-fable-5-2': {'provider': 'anthropic', 'model': 'claude-fable-5-2', 'name': 'Claude Fable 5.2'},
    'claude-opus-5-5': {'provider': 'anthropic', 'model': 'claude-opus-5-5', 'name': 'Claude Opus 5.5'},
    'claude-sonnet-5-5': {'provider': 'anthropic', 'model': 'claude-sonnet-5-5', 'name': 'Claude Sonnet 5.5'},
    'claude-3-5-sonnet': {'provider': 'anthropic', 'model': 'claude-3-5-sonnet-20241022', 'name': 'Claude 3.5 Sonnet'},
    'claude-3-5-haiku': {'provider': 'anthropic', 'model': 'claude-3-5-haiku-20241022', 'name': 'Claude 3.5 Haiku'},
    'claude-3-opus': {'provider': 'anthropic', 'model': 'claude-3-opus-20240229', 'name': 'Claude 3 Opus'},

    # Google Gemini (Flagships + Legacy)
    'gemini-4-carbon': {'provider': 'gemini', 'model': 'gemini-4-carbon', 'name': 'Gemini 4 Carbon'},
    'gemini-4-neon': {'provider': 'gemini', 'model': 'gemini-4-neon', 'name': 'Gemini 4 Neon'},
    'gemini-3.8-flash': {'provider': 'gemini', 'model': 'gemini-3.8-flash', 'name': 'Gemini 3.8 Flash'},
    'gemini-3.6-flash': {'provider': 'gemini', 'model': 'gemini-3.6-flash', 'name': 'Gemini 3.6 Flash'},
    'gemini-3.5-flash': {'provider': 'gemini', 'model': 'gemini-3.8-flash', 'name': 'Gemini 3.8 Flash'},
    'gemini-3.5-pro': {'provider': 'gemini', 'model': 'gemini-3.8-flash', 'name': 'Gemini 3.8 Flash'},

    # xAI Grok
    'grok-3': {'provider': 'grok', 'model': 'grok-3-latest', 'name': 'Grok 3'},
    'grok-2': {'provider': 'grok', 'model': 'grok-2-latest', 'name': 'Grok 2'},
    'grok-2-mini': {'provider': 'grok', 'model': 'grok-2-mini-latest', 'name': 'Grok 2 Mini'},
    'grok-beta': {'provider': 'grok', 'model': 'grok-beta', 'name': 'Grok Beta'},

    # OpenRouter
    'openrouter/auto': {'provider': 'openrouter', 'model': 'openrouter/auto', 'name': 'OpenRouter Auto'},
}

VALID_CLOUD_PROVIDERS = {'openai', 'anthropic', 'gemini', 'grok', 'openrouter', 'groq', 'deepseek'}

def is_auto_model(model_id):
    """Returns True if the model selector is set to 'Auto (Smart)' mode."""
    return str(model_id or '').strip().lower() == 'auto'


def _has_local_gguf_model(model_id):
    """Checks safely whether model_id matches a downloaded local GGUF file on disk."""
    raw = str(model_id or '').strip()
    if not raw:
        return False
    try:
        import services.llm_service as llm_svc
        return bool(llm_svc.find_llm_model_path(raw))
    except Exception:
        return False


def _split_provider_prefix(model_id, provider_hint=None):
    cc = _facade()
    raw = str(model_id or '').strip()
    hint = cc.normalize_provider_id(provider_hint)
    if '::' in raw:
        prefix, rest = raw.split('::', 1)
        norm_prefix = cc.normalize_provider_id(prefix)
        if norm_prefix in VALID_CLOUD_PROVIDERS:
            return norm_prefix, rest.strip()
    if hint in VALID_CLOUD_PROVIDERS:
        return hint, raw
    return None, raw


def is_cloud_model(model_id, provider=None, is_cloud=None):
    """Determines whether a model identifier represents a cloud provider model."""
    cc = _facade()
    if not model_id:
        return False
    if is_cloud is False:
        return False
    raw_provider = str(provider or '').strip().lower()
    if raw_provider in ('local', 'gguf', 'llama') and is_cloud is not True:
        return False
    if is_cloud is True:
        return True

    explicit_provider, raw_id = cc._split_provider_prefix(model_id, provider)
    if explicit_provider:
        return True
    mid = raw_id.strip().lower()
    if mid in CLOUD_PROVIDERS_MAP:
        return True
    if mid in ('deepseek-chat', 'deepseek-reasoner'):
        return True
    if mid.startswith('openrouter/'):
        return True
    if any(mid.startswith(prefix) for prefix in ['gpt-', 'o1-', 'o3-', 'o4-', 'o1', 'o3', 'o4', 'chatgpt-', 'claude-', 'gemini-', 'grok-']):
        return True

    synced_prov, _ = cc.find_synced_cloud_model_entry(raw_id)
    if synced_prov:
        return True

    if mid.startswith('gemma-'):
        if not cc._has_local_gguf_model(raw_id) and bool(cc.get_secure_api_key('gemini')):
            return True

    return False


def get_cloud_provider_info(model_id, provider=None):
    """Resolves provider key, mapped target model, and display name without breaking custom IDs."""
    cc = _facade()
    explicit_provider, raw_id = cc._split_provider_prefix(model_id, provider)
    mid_lower = raw_id.strip().lower()

    if explicit_provider:
        if mid_lower in CLOUD_PROVIDERS_MAP and CLOUD_PROVIDERS_MAP[mid_lower]['provider'] == explicit_provider:
            return CLOUD_PROVIDERS_MAP[mid_lower]
        return {'provider': explicit_provider, 'model': raw_id.strip(), 'name': raw_id.strip()}

    if mid_lower in CLOUD_PROVIDERS_MAP:
        return CLOUD_PROVIDERS_MAP[mid_lower]
    if mid_lower in ('deepseek-chat', 'deepseek-reasoner'):
        return {'provider': 'deepseek', 'model': raw_id.strip(), 'name': raw_id.strip()}
    if mid_lower.startswith('openrouter/'):
        return {'provider': 'openrouter', 'model': raw_id.strip(), 'name': raw_id.strip()}
    if mid_lower.startswith('claude-'):
        return {'provider': 'anthropic', 'model': raw_id.strip(), 'name': raw_id.strip()}
    if mid_lower.startswith('gemini-'):
        return {'provider': 'gemini', 'model': raw_id.strip(), 'name': raw_id.strip()}
    if mid_lower.startswith('grok-'):
        return {'provider': 'grok', 'model': raw_id.strip(), 'name': raw_id.strip()}
    if mid_lower.startswith(('gpt-', 'o1', 'o3', 'o4', 'chatgpt-')):
        return {'provider': 'openai', 'model': raw_id.strip(), 'name': raw_id.strip()}

    synced_prov, synced_entry = cc.find_synced_cloud_model_entry(raw_id)
    if synced_prov:
        return {
            'provider': synced_prov,
            'model': raw_id.strip(),
            'name': (synced_entry or {}).get('name') or raw_id.strip(),
        }

    if mid_lower.startswith('gemma-'):
        return {'provider': 'gemini', 'model': raw_id.strip(), 'name': raw_id.strip()}

    return {'provider': 'openai', 'model': raw_id.strip(), 'name': raw_id.strip()}


def is_openai_reasoning_model(model_id):
    """Identifies OpenAI reasoning models (o1, o3, o4 series) that reject sampling params and require max_completion_tokens."""
    m = str(model_id or '').lower().strip()
    return (
        m == 'o1' or m.startswith('o1-')
        or m == 'o3' or m.startswith('o3-')
        or m == 'o4' or m.startswith('o4-')
        or 'reasoning' in m
    )


def is_anthropic_no_sampling_model(model_id):
    """Identifies Anthropic Fable/Mythos reasoning models that reject temperature/top_p/top_k (HTTP 400)."""
    m = str(model_id or '').lower().strip()
    return 'claude-fable' in m or 'claude-mythos' in m


def map_anthropic_model(model_id):
    """Maps legacy Anthropic aliases while passing unknown/custom model IDs through untouched."""
    claude_map = {
        'claude-3-5-sonnet': 'claude-3-5-sonnet-20241022',
        'claude-3-5-sonnet-20241022': 'claude-3-5-sonnet-20241022',
        'claude-3-5-haiku': 'claude-3-5-haiku-20241022',
        'claude-3-5-haiku-20241022': 'claude-3-5-haiku-20241022',
        'claude-3-opus': 'claude-3-opus-20240229'
    }
    raw = str(model_id or '').strip()
    return claude_map.get(raw.lower(), raw)


def map_grok_model(model_id):
    """Maps xAI Grok aliases while passing unknown/custom model IDs through untouched."""
    grok_map = {
        'grok-3': 'grok-3-latest',
        'grok-2': 'grok-2-latest',
        'grok-2-latest': 'grok-2-latest',
        'grok-2-mini': 'grok-2-mini-latest',
        'grok-2-mini-latest': 'grok-2-mini-latest',
        'grok-beta': 'grok-beta'
    }
    raw = str(model_id or '').strip()
    return grok_map.get(raw.lower(), raw)


def map_gemini_model(model_id):
    """Maps legacy Gemini aliases while passing known flagships and custom model IDs through untouched."""
    raw = str(model_id or '').strip()
    if raw.lower().startswith('models/'):
        raw = raw[7:]
    legacy_map = {
        'gemini-3.5-flash': 'gemini-3.8-flash',
        'gemini-3.5-pro': 'gemini-3.8-flash',
        'gemini-2.0-flash': 'gemini-3.8-flash',
    }
    return legacy_map.get(raw.lower(), raw)

def supports_toggleable_thinking(model_id: str) -> bool:
    """
    Returns True ONLY for models that genuinely support toggleable reasoning.
    Excludes always-thinking models (claude-fable, claude-mythos, deepseek-r1, qwq)
    and small/non-reasoning local models (llama-3.2, llama-3.1, gemma, mistral, phi, etc.).
    """
    mid = str(model_id or '').strip().lower()
    if not mid:
        return False

    # Strictly exclude always-thinking models
    if (
        mid.startswith('claude-fable-')
        or mid.startswith('claude-mythos-')
        or mid.startswith('deepseek-r1')
        or mid.startswith('qwq')
    ):
        return False

    # Strictly exclude small / non-reasoning local models
    if (
        mid.startswith('llama-3.2')
        or mid.startswith('llama-3.1')
        or mid.startswith('gemma')
        or mid.startswith('mistral')
        or mid.startswith('phi')
        or mid.startswith('qwen2')
        or mid.startswith('codellama')
        or mid.startswith('tinyllama')
    ):
        return False

    # Anthropic hybrid models
    if (
        mid.startswith('claude-sonnet-')
        or mid.startswith('claude-opus-')
        or mid.startswith('claude-3-7-')
        or mid.startswith('claude-3.7-')
    ):
        return True

    # Google Gemini flagship/hybrid models
    if mid.startswith('gemini-4-') or mid.startswith('gemini-3') or mid.startswith('gemini-2.5-'):
        return True

    # OpenAI reasoning/flagship models
    if (
        mid.startswith('gpt-6')
        or mid.startswith('gpt-5')
        or mid.startswith('o1')
        or mid.startswith('o3')
        or mid.startswith('o4')
    ):
        return True

    # xAI Grok 3 & local hybrid Qwen3
    if mid.startswith('grok-3') or mid.startswith('qwen3'):
        return True

    return False
