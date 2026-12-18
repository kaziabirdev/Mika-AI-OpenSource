"""Local GGUF & Cloud LLM streaming callers with 35s retry and self-healing failover."""

import os
import sys
import threading
from typing import Any, Callable, Dict, List, Optional

import requests

import services.llm_service as llm_svc
from services.browser_agent.action_parser import _try_extract_complete_json
from services.browser_service import browser_session
from services.cloud_client import (
    get_cloud_provider_info,
    is_cloud_model,
    resolve_fallback_candidates,
)
from services.llm_service import (
    find_llm_model_path,
    get_or_load_llm,
    llm_inference_lock,
    stream_cloud_provider_chat,
)
from services.model_health import (
    extract_http_status_code,
    format_clean_cloud_error,
    model_health_registry,
)


def _facade_attr(name: str, default: Any) -> Any:
    facade = sys.modules.get('services.browser_agent_service')
    if facade is not None and hasattr(facade, name):
        return getattr(facade, name)
    return default


class _AgentCloudError(RuntimeError):
    """RuntimeError carrying both a clean 1-line summary and optional raw technical detail."""

    def __init__(self, summary: str, raw_detail: str = '') -> None:
        super().__init__(summary)
        self.raw_detail = str(raw_detail or summary or '')


def _is_429_quota_error(val: Any) -> bool:
    low = str(val or '').lower()
    return 'http 429' in low or ' 429' in low or '(429)' in low or 'rate limit' in low or 'quota' in low


def _detect_failover_status_code(val: Any) -> Optional[int]:
    code = extract_http_status_code(str(val or ''))
    if code in (403, 404, 429):
        return code
    low = str(val or '').lower()
    if 'quota' in low or 'rate limit' in low or 'resource_exhausted' in low or 'limit: 0' in low:
        return 429
    if 'not found' in low or 'deprecated' in low:
        return 404
    if 'permission denied' in low or 'billing/credit depleted' in low:
        return 403
    return None


def _is_transient_timeout_or_reset(val: Any) -> bool:
    if isinstance(
        val,
        (
            requests.exceptions.Timeout,
            requests.exceptions.ConnectionError,
            requests.exceptions.ChunkedEncodingError,
            TimeoutError,
            ConnectionResetError,
            ConnectionAbortedError,
        ),
    ):
        return True
    low = str(val or '').lower()
    return any(tok in low for tok in ('timed out', 'timeout', 'connection reset', 'connection aborted', 'remote end closed'))


def _ensure_local_model_loaded(
    model_id: str,
    provider: str = '',
    is_cloud: Optional[bool] = None,
) -> None:
    is_cloud_fn = _facade_attr('is_cloud_model', is_cloud_model)
    llm_mod = _facade_attr('llm_svc', llm_svc)
    find_path_fn = _facade_attr('find_llm_model_path', find_llm_model_path)
    load_fn = _facade_attr('get_or_load_llm', get_or_load_llm)
    inf_lock = _facade_attr('llm_inference_lock', llm_inference_lock)
    os_mod = _facade_attr('os', os)
    sess = _facade_attr('browser_session', browser_session)

    chosen_model = str(model_id or '').strip() or 'phi-4'
    if is_cloud_fn(chosen_model, provider=provider or None, is_cloud=is_cloud):
        return

    if llm_mod.llm_instance is not None and llm_mod.CURRENT_LOADED_MODEL_ID == chosen_model:
        return

    model_path = find_path_fn(chosen_model)
    if not model_path or not os_mod.path.exists(model_path):
        raise RuntimeError(f"Model '{chosen_model}' is not downloaded on disk. Please download it or switch models.")

    sess._set_state(
        status='starting',
        current_thought=f"Loading local model '{chosen_model}' into memory...",
    )
    sess.append_log('Loading local model...', chosen_model, status='info')

    with inf_lock:
        active_llm, load_err = load_fn(chosen_model)
        if active_llm is None:
            raise RuntimeError(load_err or f"Model '{chosen_model}' could not be loaded into memory.")


def _stream_single_local_agent(
    chosen_model: str,
    messages: List[Dict[str, str]],
    ev: threading.Event,
) -> str:
    inf_lock = _facade_attr('llm_inference_lock', llm_inference_lock)
    load_fn = _facade_attr('get_or_load_llm', get_or_load_llm)

    with inf_lock:
        if ev.is_set():
            raise InterruptedError('Cancelled by user')
        active_llm, load_err = load_fn(chosen_model)
        if active_llm is None:
            raise RuntimeError(load_err or f"Model '{chosen_model}' could not be loaded.")
        try:
            active_llm.reset()
        except Exception:
            pass

        stream = None
        buf: List[str] = []
        try:
            if ev.is_set():
                raise InterruptedError('Cancelled by user')
            # Avoid heavy json_object grammar compilation overhead on CPU prefill;
            # rely on concise prompt + early-stop streaming once JSON closes.
            stream = active_llm.create_chat_completion(
                messages=messages,
                max_tokens=140,
                temperature=0.1,
                stream=True,
            )

            for output in stream:
                if ev.is_set():
                    raise InterruptedError('Cancelled by user')
                choices = output.get('choices', []) if isinstance(output, dict) else []
                if not choices:
                    continue
                delta = choices[0].get('delta') or {}
                token = delta.get('content', '')
                if not token:
                    continue
                buf.append(token)
                complete_json = _try_extract_complete_json(''.join(buf))
                if complete_json is not None:
                    return complete_json
        finally:
            if stream is not None and hasattr(stream, 'close'):
                try:
                    stream.close()
                except Exception:
                    pass
            try:
                active_llm.reset()
            except Exception:
                pass

        if ev.is_set():
            raise InterruptedError('Cancelled by user')
        return ''.join(buf).strip()


def _stream_single_cloud_agent(
    chosen_model: str,
    messages: List[Dict[str, str]],
    ev: threading.Event,
    provider: str = '',
    retry_backoff: float = 2.0,
) -> str:
    stream_fn = _facade_attr('stream_cloud_provider_chat', stream_cloud_provider_chat)
    sess = _facade_attr('browser_session', browser_session)

    for attempt in range(2):
        if ev.is_set():
            raise InterruptedError('Cancelled by user')
        buf: List[str] = []
        should_retry = False
        try:
            for chunk in stream_fn(
                chosen_model,
                messages,
                provider_hint=provider or None,
                request_timeout=35,
                max_retries=1,
                fail_fast_on_429=True,
                stop_check_fn=ev.is_set,
                allow_fallback=False,
            ):
                if ev.is_set():
                    raise InterruptedError('Cancelled by user')
                if not chunk or chunk.startswith(('event:', '<!--MIKA_')):
                    continue
                if chunk.startswith('Error:'):
                    if _is_429_quota_error(chunk):
                        raise _AgentCloudError(
                            f"API rate limit / free quota reached for {chosen_model}. Wait a moment or switch models.",
                            raw_detail=chunk,
                        )
                    if attempt == 0 and _is_transient_timeout_or_reset(chunk):
                        should_retry = True
                        break
                    raise _AgentCloudError(
                        format_clean_cloud_error(chunk, model_id=chosen_model, model_name=chosen_model),
                        raw_detail=chunk,
                    )
                buf.append(chunk)
                complete_json = _try_extract_complete_json(''.join(buf))
                if complete_json is not None:
                    return complete_json
        except InterruptedError:
            raise
        except _AgentCloudError:
            raise
        except Exception as exc:
            if _is_429_quota_error(exc):
                raise _AgentCloudError(
                    f"API rate limit / free quota reached for {chosen_model}. Wait a moment or switch models.",
                    raw_detail=str(exc),
                ) from exc
            if attempt == 0 and _is_transient_timeout_or_reset(exc):
                should_retry = True
            else:
                raise

        if should_retry and attempt == 0:
            sess.append_log(
                'Cloud step retry',
                f'Transient timeout/reset for {chosen_model}; retrying once in {retry_backoff:.0f}s...',
                status='warning',
            )
            if retry_backoff > 0 and ev.wait(timeout=retry_backoff):
                raise InterruptedError('Cancelled by user')
            continue

        if ev.is_set():
            raise InterruptedError('Cancelled by user')
        output_text = ''.join(buf).strip()
        if output_text.startswith('Error:'):
            if _is_429_quota_error(output_text):
                raise _AgentCloudError(
                    f"API rate limit / free quota reached for {chosen_model}. Wait a moment or switch models.",
                    raw_detail=output_text,
                )
            raise _AgentCloudError(
                format_clean_cloud_error(output_text, model_id=chosen_model, model_name=chosen_model),
                raw_detail=output_text,
            )
        return output_text

    raise RuntimeError(f"Cloud request failed for {chosen_model} after retry.")


def _default_llm_caller(
    messages: List[Dict[str, str]],
    model_id: str,
    cancel_event: Optional[threading.Event] = None,
    provider: str = '',
    is_cloud: Optional[bool] = None,
    retry_backoff: float = 2.0,
    max_fallback_hops: int = 2,
    on_fallback: Optional[Callable[[str, Dict[str, Any], str], None]] = None,
) -> str:
    """
    Streams tokens from the configured cloud or local GGUF model, aborting immediately
    if cancel_event is set and stopping early as soon as a complete JSON action closes.
    Cloud calls use a 35s request timeout with 1 automatic retry on transient timeout/reset
    and self-healing auto-fallback across healthy Cloud / Local (>=7B) models on 429/403/404.
    """
    sess = _facade_attr('browser_session', browser_session)
    is_cloud_fn = _facade_attr('is_cloud_model', is_cloud_model)
    health_reg = _facade_attr('model_health_registry', model_health_registry)
    prov_info_fn = _facade_attr('get_cloud_provider_info', get_cloud_provider_info)
    fallback_fn = _facade_attr('resolve_fallback_candidates', resolve_fallback_candidates)

    chosen_model = str(model_id or '').strip() or 'phi-4'
    ev = cancel_event or sess.cancel_event

    if ev.is_set():
        raise InterruptedError('Cancelled by user')

    if is_cloud_fn(chosen_model, provider=provider or None, is_cloud=is_cloud):
        try:
            res = _stream_single_cloud_agent(
                chosen_model,
                messages,
                ev,
                provider=provider,
                retry_backoff=retry_backoff,
            )
            health_reg.record_success(chosen_model)
            return res
        except InterruptedError:
            raise
        except Exception as primary_exc:
            raw_detail = getattr(primary_exc, 'raw_detail', str(primary_exc))
            fail_code = _detect_failover_status_code(raw_detail) or _detect_failover_status_code(primary_exc)
            if fail_code in (403, 404, 429) and health_reg.is_healthy(chosen_model):
                resolved_prov = provider or prov_info_fn(chosen_model).get('provider', '')
                health_reg.record_failure(
                    chosen_model,
                    fail_code,
                    raw_detail,
                    provider=resolved_prov,
                    model_name=chosen_model,
                )

            if fail_code in (403, 404, 429) and max_fallback_hops > 0 and not ev.is_set():
                candidates = fallback_fn(
                    failed_model_id=chosen_model,
                    provider=provider or None,
                    require_agent_capable=True,
                )
                tried = {chosen_model.lower()}
                hops = 0
                reason_tag = 'Quota limit' if fail_code == 429 else ('Model unavailable' if fail_code == 404 else 'Access denied')

                for cand in candidates:
                    if ev.is_set() or hops >= max_fallback_hops:
                        break
                    cand_id = str(cand.get('id') or '').strip()
                    if not cand_id or cand_id.lower() in tried:
                        continue
                    tried.add(cand_id.lower())
                    hops += 1

                    try:
                        if cand.get('isCloud'):
                            out = _stream_single_cloud_agent(
                                cand_id,
                                messages,
                                ev,
                                provider=cand.get('provider') or '',
                                retry_backoff=retry_backoff,
                            )
                            health_reg.record_success(cand_id)
                        else:
                            out = _stream_single_local_agent(cand_id, messages, ev)
                        if on_fallback:
                            on_fallback(chosen_model, cand, reason_tag)
                        return out
                    except InterruptedError:
                        raise
                    except Exception:
                        continue

            raise

    return _stream_single_local_agent(chosen_model, messages, ev)
