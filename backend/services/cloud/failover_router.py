"""
Cloud failover candidate resolution, smart auto routing, and retry execution.
"""

import re
import time
import requests

from services.cloud import _facade

_PROVIDER_FAILOVER_ORDER = ('gemini', 'openai', 'anthropic', 'groq', 'deepseek', 'grok', 'openrouter')
_PARAM_BILLIONS_RE = re.compile(r'(\d+(?:\.\d+)?)\s*b\b', re.IGNORECASE)


def _fallback_priority_score(model_id, name=''):
    low = f"{model_id} {name}".lower()
    if 'gemma-' in low:
        return 60
    if 'flash' in low and 'thinking' not in low and 'lite' not in low:
        return 92
    if any(tok in low for tok in ('flash-lite', 'neon', 'mini', 'haiku', 'chat', 'luna', '8b-instant')):
        return 86
    if any(tok in low for tok in ('sonnet', 'gpt-4o', 'pro', 'carbon', 'reasoner', 'sol', 'grok-3', 'openrouter/auto')):
        return 76
    return 70


def _is_agent_capable_local_spec(model_id, spec):
    if not isinstance(spec, dict):
        return True
    if spec.get('is_router_model'):
        return False
    combined = f"{spec.get('parameters', '')} {spec.get('name', '')} {model_id}".lower()
    match = _PARAM_BILLIONS_RE.search(combined)
    if match:
        try:
            return float(match.group(1)) >= 7.0
        except (TypeError, ValueError):
            pass
    return True


def _collect_provider_chat_candidates(provider_key, exclude_low='', api_key=None):
    cc = _facade()
    prov = cc.normalize_provider_id(provider_key)
    if prov not in cc.VALID_CLOUD_PROVIDERS or not api_key:
        return []

    with cc._CLOUD_SYNC_CACHE_LOCK:
        cached = cc._CLOUD_SYNC_CACHE.get(prov)
        raw_items = list(cached.get('models') or []) if isinstance(cached, dict) else []

    if not raw_items:
        raw_items = cc.get_builtin_cloud_catalog(prov)

    candidates = []
    seen = set()
    for item in raw_items:
        if not isinstance(item, dict):
            continue
        mid = str(item.get('id') or '').strip()
        if not mid:
            continue
        low = mid.lower()
        if low == exclude_low or low in seen:
            continue
        seen.add(low)

        if item.get('isSpecialized') or cc.classify_cloud_model_category(mid, entry=item, provider_key=prov) != 'chat':
            continue
        if not cc.model_health_registry.is_healthy(mid):
            continue

        label = str(item.get('name') or mid).strip()
        candidates.append({
            'id': mid,
            'name': label,
            'provider': prov,
            'isCloud': True,
            '_score': cc._fallback_priority_score(mid, label),
        })

    candidates.sort(key=lambda c: (-c['_score'], c['name'].lower()))
    for c in candidates:
        c.pop('_score', None)
    return candidates


def resolve_fallback_candidates(
    failed_model_id=None,
    provider=None,
    require_agent_capable=False,
    api_keys_dict=None,
    single_api_key=None,
):
    """
    Resolves ordered healthy fallback candidates when a cloud model fails or when 'auto' selects:
    1. Healthy primary 'chat' models from the same connected provider
    2. Healthy primary 'chat' models from other connected cloud providers
    3. Downloaded local GGUF models on disk (>=7B if require_agent_capable=True)
    """
    cc = _facade()
    failed_low = str(failed_model_id or '').strip().lower()
    failed_prov = cc.normalize_provider_id(provider) if provider else ''
    if failed_model_id and not failed_prov and not cc.is_auto_model(failed_model_id):
        if cc.is_cloud_model(failed_model_id):
            failed_prov = cc.normalize_provider_id(cc.get_cloud_provider_info(failed_model_id).get('provider'))

    ordered_providers = []
    if failed_prov in cc.VALID_CLOUD_PROVIDERS:
        ordered_providers.append(failed_prov)
    for p in _PROVIDER_FAILOVER_ORDER:
        if p not in ordered_providers:
            ordered_providers.append(p)

    results = []
    seen_ids = set()

    for prov in ordered_providers:
        prov_key = cc.get_secure_api_key(
            prov,
            client_keys=api_keys_dict,
            single_key=single_api_key if prov == failed_prov else None,
        )
        if not prov_key:
            continue
        tier = 'same_provider' if (failed_prov and prov == failed_prov) else 'other_provider'
        for cand in cc._collect_provider_chat_candidates(prov, exclude_low=failed_low, api_key=prov_key):
            low = cand['id'].lower()
            if low in seen_ids:
                continue
            seen_ids.add(low)
            cand['tier'] = tier
            results.append(cand)

    # Local downloaded GGUF fallbacks
    try:
        import services.llm_service as llm_svc
        from services.hardware_service import check_model_compatibility, get_system_hardware_info
        specs = getattr(llm_svc, 'LLM_SPECS', {}) or {}
        hw = get_system_hardware_info()
        local_candidates = []
        for mid, spec in specs.items():
            low = str(mid).lower()
            if low == failed_low or low in seen_ids:
                continue
            path = llm_svc.find_llm_model_path(mid)
            if not path:
                continue
            if require_agent_capable and not cc._is_agent_capable_local_spec(mid, spec):
                continue
            compat = check_model_compatibility(spec, hw)
            if not compat.get('is_supported', True):
                continue
            score = 80 if mid == 'phi-4' else (75 if '7b' in low or '8b' in low else 65)
            local_candidates.append({
                'id': mid,
                'name': (spec or {}).get('name') or mid,
                'provider': 'local',
                'isCloud': False,
                'tier': 'local',
                '_score': score,
            })
        local_candidates.sort(key=lambda c: (-c['_score'], c['name'].lower()))
        for lc in local_candidates:
            lc.pop('_score', None)
            seen_ids.add(lc['id'].lower())
            results.append(lc)
    except Exception:
        pass

    return results


def resolve_smart_auto_model(require_agent_capable=False, api_keys_dict=None, single_api_key=None):
    """Picks the single best healthy Cloud or Local model for Auto (Smart) mode."""
    candidates = _facade().resolve_fallback_candidates(
        failed_model_id=None,
        provider=None,
        require_agent_capable=require_agent_capable,
        api_keys_dict=api_keys_dict,
        single_api_key=single_api_key,
    )
    return candidates[0] if candidates else None


def extract_cloud_error_message(res, default_text=""):
    """
    Extracts a clean, human-readable error string from various cloud provider error JSON structures.
    """
    msg = ""
    try:
        data = res.json()
        if isinstance(data, dict):
            err = data.get('error')
            if isinstance(err, dict):
                msg = err.get('message') or err.get('detail') or str(err)
            elif isinstance(err, str):
                msg = err
            elif 'detail' in data:
                msg = str(data['detail'])
            elif 'message' in data:
                msg = str(data['message'])
    except Exception:
        pass
    if not msg:
        msg = (res.text or "").strip()[:250]
    if not msg:
        msg = default_text or "Unknown error"
    return " ".join(msg.split())


def execute_cloud_request_with_retry(
    provider_name,
    url,
    payload=None,
    headers=None,
    stream=True,
    timeout=45,
    max_retries=3,
    stop_check_fn=None,
    fail_fast_on_429=False,
    model_id=None,
    provider_key=None,
    meta_out=None
):
    """
    Executes an HTTP request to a Cloud API with intelligent error interception and fail-fast cooldown tracking:
    - 200: Marks model healthy and returns (response, None)
    - 401/403/404: Fails immediately without retrying and records 30m cooldown on 403/404
    - 429: Fails fast immediately (never wastes 3 attempts on quota/rate-limit) and records parsed/smart cooldown
    - 503/529 & transient network exceptions: Exponential backoff retry block up to max_retries
    """
    cc = _facade()
    eff_model_id = model_id or (payload.get('model') if isinstance(payload, dict) else '') or ''
    if isinstance(meta_out, dict):
        meta_out.clear()

    def _record_and_populate(status_code, detail_text, retry_hdr=None):
        entry = None
        if eff_model_id and status_code in (403, 404, 429):
            entry = cc.model_health_registry.record_failure(
                eff_model_id,
                status_code,
                detail_text,
                retry_after_header=retry_hdr,
                provider=provider_key or '',
                model_name=eff_model_id,
            )
        summary = (
            entry.get('short_summary')
            if entry and entry.get('short_summary')
            else cc.format_clean_cloud_error(
                detail_text,
                model_id=eff_model_id,
                model_name=eff_model_id or provider_name,
                status_code=status_code,
                retry_after_sec=entry.get('retry_after_sec') if entry else None,
            )
        )
        if isinstance(meta_out, dict):
            meta_out.update({
                'status_code': status_code,
                'raw_error': detail_text,
                'short_summary': summary,
                'retry_after_sec': entry.get('retry_after_sec') if entry else cc.parse_retry_after_seconds(detail_text, retry_hdr),
                'model_id': eff_model_id,
                'provider': provider_key or '',
            })
        return entry, summary

    for attempt in range(max_retries):
        if stop_check_fn and stop_check_fn():
            return None, "Generation cancelled by user."

        try:
            res = cc.requests.post(
                url,
                json=payload,
                headers=headers,
                stream=stream,
                timeout=timeout
            )
            status = res.status_code

            if status == 200:
                if eff_model_id:
                    cc.model_health_registry.record_success(eff_model_id)
                return res, None

            res_headers = getattr(res, 'headers', None)
            retry_hdr = res_headers.get('Retry-After') if res_headers is not None and hasattr(res_headers, 'get') else None

            if status in (401, 403):
                detail = cc.extract_cloud_error_message(res)
                _record_and_populate(status, detail, retry_hdr=retry_hdr)
                return None, f"Error: {provider_name} - API Key invalid or billing/credit depleted (HTTP {status}). Details: {detail}".strip()

            if status == 404:
                detail = cc.extract_cloud_error_message(res)
                _record_and_populate(status, detail, retry_hdr=retry_hdr)
                return None, f"Error: {provider_name} - Model not found or URL incorrect. Please check provider catalog (HTTP 404). Details: {detail}".strip()

            if status == 429:
                detail = cc.extract_cloud_error_message(res)
                _record_and_populate(status, detail, retry_hdr=retry_hdr)
                return None, f"Error: {provider_name} HTTP 429 - Rate limit or quota depleted. {detail}".strip()

            if status in (503, 529):
                if attempt < max_retries - 1:
                    backoff = 2 ** (attempt + 1)
                    status_desc = f"Server overloaded ({status})"
                    print(f"⏳ {provider_name} {status_desc}. Retrying with exponential backoff in {backoff}s (Attempt {attempt + 1}/{max_retries})...")

                    for _ in range(int(backoff * 4)):
                        if stop_check_fn and stop_check_fn():
                            return None, "Generation cancelled by user."
                        cc.time.sleep(0.25)
                    continue
                else:
                    detail = cc.extract_cloud_error_message(res)
                    _record_and_populate(status, detail, retry_hdr=retry_hdr)
                    return None, f"Error: {provider_name} - Server overloaded (HTTP {status}) after {max_retries} attempts. Please try again shortly. Details: {detail}".strip()

            detail = cc.extract_cloud_error_message(res)
            _record_and_populate(status, detail, retry_hdr=retry_hdr)
            return None, f"Error: {provider_name} API returned HTTP {status} - {detail}".strip()

        except cc.requests.exceptions.RequestException as req_err:
            if attempt < max_retries - 1:
                backoff = 2 ** (attempt + 1)
                print(f"⏳ {provider_name} connection issue ({req_err}). Retrying in {backoff}s (Attempt {attempt + 1}/{max_retries})...")
                for _ in range(int(backoff * 4)):
                    if stop_check_fn and stop_check_fn():
                        return None, "Generation cancelled by user."
                    cc.time.sleep(0.25)
                continue
            else:
                if isinstance(meta_out, dict):
                    meta_out.update({
                        'status_code': None,
                        'raw_error': str(req_err),
                        'short_summary': cc.format_clean_cloud_error(str(req_err), model_id=eff_model_id, model_name=eff_model_id or provider_name),
                        'model_id': eff_model_id,
                    })
                return None, f"Error: {provider_name} connection failed after {max_retries} attempts - {str(req_err)}"

    return None, f"Error: {provider_name} request failed after {max_retries} attempts."
