"""OpenAI-compatible model catalog for the Gateway.

Builds the `/v1/models` list (local GGUF models + connected Cloud models)
and resolves requested model IDs to provider metadata.
"""

import os
import time

OFFLINE_ENV_VAR = 'MIKA_OFFLINE_MODE'
DEFAULT_LOCAL_MODEL_ID = 'mika-auto'


def _env_flag(name):
    value = os.environ.get(name)
    if value is None:
        return None
    return str(value).strip().lower() in ('1', 'true', 'yes')


def is_offline_mode():
    """Offline Mode: explicit env flag or unreachable network."""
    if _env_flag(OFFLINE_ENV_VAR):
        return True
    if os.environ.get(OFFLINE_ENV_VAR, '').strip().lower() in ('0', 'false', 'no'):
        return False
    try:
        import socket
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(0.75)
        try:
            sock.connect(('api.openai.com', 443))
        finally:
            sock.close()
        return False
    except Exception:
        return True


def _local_model_candidates():
    ids = [DEFAULT_LOCAL_MODEL_ID]
    try:
        from config import LLM_SPECS
        for model_id in LLM_SPECS:
            if model_id not in ids:
                ids.append(model_id)
    except Exception:
        pass
    try:
        from config import BACKEND_DIR, LLM_MODELS_DIR
        search_dirs = [d for d in (LLM_MODELS_DIR, BACKEND_DIR) if d and os.path.isdir(d)]
        for directory in search_dirs:
            try:
                for entry in os.listdir(directory):
                    if entry.endswith('.gguf') and entry[:-5] not in ids:
                        ids.append(entry[:-5])
            except Exception:
                pass
    except Exception:
        pass
    return ids


def available_local_model_ids():
    """Local GGUF model ids that are actually available (downloaded / spec)."""
    available = []
    try:
        from services.llm_service import find_llm_model_path
    except Exception:
        find_llm_model_path = None
    for model_id in _local_model_candidates():
        if model_id == DEFAULT_LOCAL_MODEL_ID:
            available.append(model_id)
            continue
        if find_llm_model_path is not None:
            try:
                if find_llm_model_path(model_id) is not None:
                    available.append(model_id)
            except Exception:
                continue
        else:
            available.append(model_id)
    return available


def cloud_model_entries():
    """Connected Cloud model catalog entries (no network access)."""
    try:
        from services.cloud_client import get_builtin_cloud_catalog
        return list(get_builtin_cloud_catalog())
    except Exception:
        return []


def find_cloud_model_entry(model_id):
    """Returns the cloud catalog entry for a model id, or None."""
    target = str(model_id or '').strip().lower()
    for entry in cloud_model_entries():
        if str(entry.get('id') or '').strip().lower() == target:
            return entry
    return None


def allowed_cloud_model_entries(config=None):
    if config is not None and not config.get('allow_cloud_models', 1):
        return []
    if is_offline_mode():
        return []
    return cloud_model_entries()


def build_model_list(config=None):
    """Builds the OpenAI-compatible GET /v1/models payload."""
    if config is None:
        try:
            from services.openai_gateway.gateway_store import get_gateway_config
            config = get_gateway_config()
        except Exception:
            config = None
    now = int(time.time())
    data = []
    for model_id in available_local_model_ids():
        data.append({
            'id': model_id,
            'object': 'model',
            'created': now,
            'owned_by': 'mika',
        })
    for entry in allowed_cloud_model_entries(config):
        model_id = str(entry.get('id') or '')
        if any(m['id'] == model_id for m in data):
            continue
        data.append({
            'id': model_id,
            'object': 'model',
            'created': now,
            'owned_by': entry.get('provider') or entry.get('providerKey') or 'cloud',
        })
    return {'object': 'list', 'data': data}


def resolve_gateway_model(requested_model, allow_cloud=True):
    """Maps a requested model id to { id, provider, is_cloud }."""
    requested = requested_model if isinstance(requested_model, str) else str(requested_model or '')
    requested = requested.strip()
    local_ids = available_local_model_ids()
    if requested in local_ids:
        return {'id': requested, 'provider': 'local', 'is_cloud': False}
    if requested in ('', 'auto'):
        return {'id': DEFAULT_LOCAL_MODEL_ID, 'provider': 'local', 'is_cloud': False}
    entry = find_cloud_model_entry(requested)
    if entry is not None:
        return {
            'id': requested,
            'provider': entry.get('provider') or entry.get('providerKey') or 'cloud',
            'is_cloud': True,
        }
    return {'id': requested, 'provider': None, 'is_cloud': False, 'found': False}
