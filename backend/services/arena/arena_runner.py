"""Crash-proof sequential queue runner for Side-by-Side Model Arena."""

import queue
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable, Dict, Iterator, List, Optional

from .arena_store import ArenaStore


def _default_model_streamer(
    model_spec: Dict[str, Any],
    messages: List[Dict[str, str]],
    temperature: float,
    max_tokens: int,
    cancel_ev: threading.Event,
) -> Iterator[str]:
    mid = model_spec['id']
    provider = model_spec.get('provider')
    is_cloud = bool(model_spec.get('is_cloud', False))

    if is_cloud:
        from services.llm_service import stream_cloud_provider_chat

        for chunk in stream_cloud_provider_chat(
            mid,
            messages,
            temperature=temperature,
            max_tokens=max_tokens,
            provider_hint=provider,
            request_timeout=45,
            max_retries=1,
            fail_fast_on_429=True,
            allow_fallback=False,
        ):
            if cancel_ev.is_set():
                break
            if not chunk or chunk.startswith(('event:', '<!--MIKA_')):
                continue
            if chunk.strip().startswith('Error:') or '[Error:' in chunk:
                raise RuntimeError(chunk.strip())
            yield chunk
        return

    from services.llm_service import find_llm_model_path, get_or_load_llm, llm_inference_lock

    if not find_llm_model_path(mid):
        raise FileNotFoundError(f"Local model '{mid}' is not downloaded.")

    with llm_inference_lock:
        if cancel_ev.is_set():
            return
        llm_obj, load_err = get_or_load_llm(mid)
        if llm_obj is None or load_err:
            raise RuntimeError(load_err or f"Failed to load local model '{mid}'.")
        try:
            llm_obj.reset()
        except Exception:
            pass
        stream = llm_obj.create_chat_completion(
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
            stream=True,
        )
        try:
            for part in stream:
                if cancel_ev.is_set():
                    break
                delta = ((part.get('choices') or [{}])[0].get('delta') or {}).get('content')
                if delta:
                    yield delta
        finally:
            try:
                stream.close()
            except Exception:
                pass


def _default_unload_fn() -> None:
    try:
        from services.llm_service import unload_current_llm
        unload_current_llm(reason='arena_sequential_swap')
    except Exception:
        pass


class ArenaRunner:
    """Executes Arena model comparisons safely with live SSE metrics and RAM unloading."""

    def __init__(self, store: ArenaStore) -> None:
        self.store = store
        self._cancel_lock = threading.Lock()
        self._active_cancels: Dict[str, threading.Event] = {}

    def cancel_run(self, run_id: str) -> bool:
        with self._cancel_lock:
            ev = self._active_cancels.get(run_id)
            if ev is not None:
                ev.set()
                return True
        return False

    def _run_single_model(
        self,
        idx: int,
        model_spec: Dict[str, Any],
        total: int,
        messages: List[Dict[str, str]],
        req: Dict[str, Any],
        cancel_ev: threading.Event,
        streamer: Callable[..., Iterator[str]],
    ) -> Iterator[Dict[str, Any]]:
        mid = model_spec['id']
        yield {
            'event': 'model_started',
            'index': idx,
            'model_id': mid,
            'label': model_spec['label'],
            'queue_position': idx + 1,
            'total': total,
        }

        if cancel_ev.is_set():
            yield {'event': 'model_cancelled', 'index': idx, 'model_id': mid}
            return

        if not req['internet_enabled'] and model_spec['is_cloud']:
            yield {
                'event': 'model_error',
                'index': idx,
                'model_id': mid,
                'error': 'Skipped: Offline Mode is enabled',
            }
            return

        t0 = time.monotonic()
        ttft_ms: Optional[int] = None
        chunks: List[str] = []
        token_count = 0

        try:
            for tok in streamer(
                model_spec,
                messages,
                req['temperature'],
                req['max_tokens'],
                cancel_ev,
            ):
                if cancel_ev.is_set():
                    yield {'event': 'model_cancelled', 'index': idx, 'model_id': mid}
                    return
                if not tok:
                    continue
                if ttft_ms is None:
                    ttft_ms = int((time.monotonic() - t0) * 1000)
                chunks.append(tok)
                token_count += max(1, len(tok.split()))
                yield {'event': 'model_token', 'index': idx, 'model_id': mid, 'token': tok}

            if cancel_ev.is_set():
                yield {'event': 'model_cancelled', 'index': idx, 'model_id': mid}
                return

            elapsed_ms = max(1, int((time.monotonic() - t0) * 1000))
            full_text = ''.join(chunks)
            tps = round(token_count / (elapsed_ms / 1000.0), 2)
            yield {
                'event': 'model_done',
                'index': idx,
                'model_id': mid,
                'text': full_text,
                'ttft_ms': ttft_ms if ttft_ms is not None else elapsed_ms,
                'elapsed_ms': elapsed_ms,
                'token_count': token_count,
                'tokens_per_sec': tps,
            }
        except Exception as exc:
            yield {
                'event': 'model_error',
                'index': idx,
                'model_id': mid,
                'error': str(exc),
            }

    def run_arena_stream(
        self,
        req: Dict[str, Any],
        model_streamer: Optional[Callable[..., Iterator[str]]] = None,
        unload_fn: Optional[Callable[[], None]] = None,
        run_id: Optional[str] = None,
    ) -> Iterator[Dict[str, Any]]:
        eff_run_id = run_id or f'arena_{uuid.uuid4().hex[:12]}'
        cancel_ev = threading.Event()
        with self._cancel_lock:
            self._active_cancels[eff_run_id] = cancel_ev

        streamer = model_streamer or _default_model_streamer
        unloader = unload_fn or _default_unload_fn
        models = req['models']
        total = len(models)
        messages: List[Dict[str, str]] = []
        if req['system_prompt']:
            messages.append({'role': 'system', 'content': req['system_prompt']})
        messages.append({'role': 'user', 'content': req['prompt']})

        results: List[Dict[str, Any]] = [
            {'index': i, 'model_id': m['id'], 'label': m['label'], 'status': 'queued', 'text': ''}
            for i, m in enumerate(models)
        ]
        t_all = time.monotonic()

        yield {
            'event': 'arena_started',
            'run_id': eff_run_id,
            'execution_mode': req['execution_mode'],
            'models': models,
        }

        try:
            if req['execution_mode'] == 'parallel_cloud' and all(m['is_cloud'] for m in models):
                ev_q: queue.Queue = queue.Queue()

                def _worker(idx: int, spec: Dict[str, Any]) -> None:
                    for ev in self._run_single_model(idx, spec, total, messages, req, cancel_ev, streamer):
                        ev_q.put(ev)
                    ev_q.put({'_worker_done': True})

                done_workers = 0
                with ThreadPoolExecutor(max_workers=min(6, total)) as pool:
                    for i, m in enumerate(models):
                        pool.submit(_worker, i, m)
                    while done_workers < total:
                        item = ev_q.get()
                        if item.get('_worker_done'):
                            done_workers += 1
                            continue
                        self._record_event(results, item)
                        yield {'run_id': eff_run_id, **item}
            else:
                for i, m in enumerate(models):
                    if cancel_ev.is_set():
                        ev_c = {'event': 'model_cancelled', 'index': i, 'model_id': m['id']}
                        self._record_event(results, ev_c)
                        yield {'run_id': eff_run_id, **ev_c}
                        continue

                    for ev in self._run_single_model(i, m, total, messages, req, cancel_ev, streamer):
                        self._record_event(results, ev)
                        yield {'run_id': eff_run_id, **ev}

                    has_more_local = any(not rem['is_cloud'] for rem in models[i + 1:])
                    if not m['is_cloud'] and has_more_local:
                        unloader()

            total_ms = int((time.monotonic() - t_all) * 1000)
            saved = self.store.save_arena_run({
                'id': eff_run_id,
                'prompt': req['prompt'],
                'system_prompt': req['system_prompt'],
                'execution_mode': req['execution_mode'],
                'models': models,
                'results': results,
                'winner_model_id': None,
                'total_elapsed_ms': total_ms,
            })

            yield {
                'event': 'arena_done',
                'run_id': eff_run_id,
                'total_elapsed_ms': total_ms,
                'results': results,
                'saved_run': saved,
            }
        finally:
            with self._cancel_lock:
                self._active_cancels.pop(eff_run_id, None)

    @staticmethod
    def _record_event(results: List[Dict[str, Any]], ev: Dict[str, Any]) -> None:
        idx = ev.get('index')
        if idx is None or not (0 <= idx < len(results)):
            return
        etype = ev.get('event')
        if etype == 'model_started':
            results[idx]['status'] = 'streaming'
        elif etype == 'model_done':
            results[idx].update({
                'status': 'done',
                'text': ev.get('text', ''),
                'ttft_ms': ev.get('ttft_ms', 0),
                'elapsed_ms': ev.get('elapsed_ms', 0),
                'token_count': ev.get('token_count', 0),
                'tokens_per_sec': ev.get('tokens_per_sec', 0.0),
            })
        elif etype == 'model_error':
            results[idx].update({'status': 'error', 'error': ev.get('error', '')})
        elif etype == 'model_cancelled':
            results[idx]['status'] = 'cancelled'
