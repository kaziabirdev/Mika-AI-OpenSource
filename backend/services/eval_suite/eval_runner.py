"""Crash-proof sequential matrix runner for Prompt-style model evaluations."""

import threading
import time
import uuid
from typing import Any, Callable, Dict, Iterator, List, Optional

from .assertions import evaluate_assertions
from .eval_store import EvalStore

_OFFLINE_REASON = 'Skipped: Offline Mode is enabled (cloud models require internet).'


def _default_model_caller(
    model_spec: Dict[str, Any],
    messages: List[Dict[str, str]],
    temperature: float,
    max_tokens: int,
    cancel_ev: threading.Event,
) -> str:
    """Reuse Mika's cloud streamer / local GGUF runtime to produce one output."""
    if model_spec['is_cloud']:
        from services.llm_service import stream_cloud_provider_chat

        chunks: List[str] = []
        for chunk in stream_cloud_provider_chat(
            model_spec['id'],
            messages,
            temperature=temperature,
            max_tokens=max_tokens,
            provider_hint=model_spec.get('provider'),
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
            chunks.append(chunk)
        return ''.join(chunks)

    from services.llm_service import find_llm_model_path, get_or_load_llm, llm_inference_lock

    mid = model_spec['id']
    if not find_llm_model_path(mid):
        raise FileNotFoundError(f"Local model '{mid}' is not downloaded.")
    with llm_inference_lock:
        if cancel_ev.is_set():
            return ''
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
        parts: List[str] = []
        try:
            for part in stream:
                if cancel_ev.is_set():
                    break
                delta = ((part.get('choices') or [{}])[0].get('delta') or {}).get('content')
                if delta:
                    parts.append(delta)
        finally:
            try:
                stream.close()
            except Exception:
                pass
        return ''.join(parts)


def _default_unload_fn() -> None:
    try:
        from services.llm_service import unload_current_llm
        unload_current_llm(reason='eval_suite_sequential_swap')
    except Exception:
        pass


def _mean(values: List[float]) -> float:
    return round(sum(values) / len(values), 4) if values else 0.0


def _summarize_model(cases: List[Dict[str, Any]]) -> Dict[str, Any]:
    passed = sum(1 for c in cases if c['passed'])
    total = len(cases)
    return {
        'pass_rate': round(passed / total, 4) if total else 0.0,
        'avg_score': _mean([float(c['score']) for c in cases]),
        'avg_latency_ms': round(_mean([float(c['elapsed_ms']) for c in cases]), 1),
        'avg_tokens_per_sec': _mean([float(c['tokens_per_sec']) for c in cases]),
        'passed_cases': passed,
        'total_cases': total,
    }


def _build_leaderboard(results: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    entries = [
        {
            'model_index': r['index'],
            'model_id': r['model_id'],
            'label': r['label'],
            'is_cloud': r['is_cloud'],
            **_summarize_model(r['cases']),
        }
        for r in results
        if r['status'] == 'done'
    ]
    entries.sort(key=lambda e: (-e['pass_rate'], -e['avg_score'], e['avg_latency_ms']))
    for rank, entry in enumerate(entries, start=1):
        entry['rank'] = rank
    return entries


class EvalRunner:
    """Runs all cases of one model before the next, unloading local GGUF RAM."""

    def __init__(self, store: EvalStore) -> None:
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

    def run_eval_stream(
        self,
        suite: Dict[str, Any],
        models: List[Dict[str, Any]],
        temperature: float,
        max_tokens: int,
        internet_enabled: bool,
        run_id: Optional[str] = None,
        model_caller: Optional[Callable[..., str]] = None,
        unload_fn: Optional[Callable[[], None]] = None,
    ) -> Iterator[Dict[str, Any]]:
        eff_run_id = run_id or f'eval_{uuid.uuid4().hex[:12]}'
        cancel_ev = threading.Event()
        with self._cancel_lock:
            self._active_cancels[eff_run_id] = cancel_ev

        caller = model_caller or _default_model_caller
        unloader = unload_fn or _default_unload_fn
        cases = suite.get('cases') or []
        results: List[Dict[str, Any]] = []
        t_all = time.monotonic()

        yield {
            'event': 'eval_started',
            'run_id': eff_run_id,
            'suite_id': suite.get('id', ''),
            'suite_name': suite.get('name', ''),
            'total_cases': len(cases),
            'total_models': len(models),
            'internet_enabled': internet_enabled,
            'models': models,
        }

        try:
            for idx, model in enumerate(models):
                if cancel_ev.is_set():
                    break
                yield {
                    'event': 'model_started',
                    'run_id': eff_run_id,
                    'index': idx,
                    'model_id': model['id'],
                    'label': model['label'],
                    'is_cloud': model['is_cloud'],
                    'queue_position': idx + 1,
                    'total': len(models),
                }

                if not internet_enabled and model['is_cloud']:
                    reason = _OFFLINE_REASON
                    results.append({
                        'index': idx,
                        'model_id': model['id'],
                        'label': model['label'],
                        'is_cloud': True,
                        'status': 'skipped',
                        'error': reason,
                        'cases': [],
                        **_summarize_model([]),
                    })
                    yield {
                        'event': 'model_error',
                        'run_id': eff_run_id,
                        'index': idx,
                        'model_id': model['id'],
                        'error': reason,
                        'reason': 'offline_mode',
                    }
                    continue

                case_results: List[Dict[str, Any]] = []
                for case_idx, case in enumerate(cases):
                    if cancel_ev.is_set():
                        break
                    messages: List[Dict[str, str]] = []
                    if suite.get('system_prompt'):
                        messages.append({'role': 'system', 'content': suite['system_prompt']})
                    messages.append({'role': 'user', 'content': case['prompt']})

                    t0 = time.monotonic()
                    error = ''
                    output = ''
                    try:
                        output = str(caller(model, messages, temperature, max_tokens, cancel_ev) or '')
                    except Exception as exc:
                        error = str(exc)
                    elapsed_ms = max(1, int((time.monotonic() - t0) * 1000))
                    tokens = max(1, len(output.split()))
                    tps = round(tokens / (elapsed_ms / 1000.0), 2)

                    if error:
                        grade = {
                            'passed': False,
                            'score': 0.0,
                            'passed_count': 0,
                            'total_count': len(case.get('assertions') or []),
                            'details': [{'type': 'model_error', 'value': None, 'passed': False, 'reason': error}],
                        }
                    else:
                        grade = evaluate_assertions(output, case.get('assertions') or [], elapsed_ms)

                    case_result = {
                        'case_index': case_idx,
                        'case_id': case.get('id', f'case_{case_idx + 1}'),
                        'case_name': case.get('name', f'Case {case_idx + 1}'),
                        'prompt': case.get('prompt', ''),
                        'output': output,
                        'elapsed_ms': elapsed_ms,
                        'tokens_per_sec': tps,
                        'error': error,
                        **grade,
                    }
                    case_results.append(case_result)
                    yield {
                        'event': 'case_done',
                        'run_id': eff_run_id,
                        'model_index': idx,
                        'index': case_idx,
                        'model_id': model['id'],
                        'label': model['label'],
                        'case_id': case_result['case_id'],
                        'case_name': case_result['case_name'],
                        'output': output,
                        'error': error,
                        'elapsed_ms': elapsed_ms,
                        'tokens_per_sec': tps,
                        **grade,
                    }

                if cancel_ev.is_set():
                    results.append({
                        'index': idx,
                        'model_id': model['id'],
                        'label': model['label'],
                        'is_cloud': model['is_cloud'],
                        'status': 'cancelled',
                        'error': '',
                        'cases': case_results,
                        **_summarize_model(case_results),
                    })
                    yield {
                        'event': 'model_cancelled',
                        'run_id': eff_run_id,
                        'index': idx,
                        'model_id': model['id'],
                    }
                    break

                model_summary = _summarize_model(case_results)
                results.append({
                    'index': idx,
                    'model_id': model['id'],
                    'label': model['label'],
                    'is_cloud': model['is_cloud'],
                    'status': 'done',
                    'error': '',
                    'cases': case_results,
                    **model_summary,
                })
                yield {
                    'event': 'model_done',
                    'run_id': eff_run_id,
                    'index': idx,
                    'model_id': model['id'],
                    'label': model['label'],
                    **model_summary,
                }

                has_more_local = any(not m['is_cloud'] for m in models[idx + 1:])
                if not model['is_cloud'] and has_more_local:
                    unloader()

            status = 'cancelled' if cancel_ev.is_set() else 'completed'
            total_ms = max(1, int((time.monotonic() - t_all) * 1000))
            leaderboard = _build_leaderboard(results)
            done = [r for r in results if r['status'] == 'done']
            evaluated_cases = sum(len(r['cases']) for r in done)
            passed_cases = sum(
                1 for r in done for c in r['cases'] if c['passed']
            )
            summary = {
                'total_models': len(models),
                'evaluated_models': len(done),
                'skipped_models': sum(1 for r in results if r['status'] == 'skipped'),
                'total_cases_per_model': len(cases),
                'total_evaluations': evaluated_cases,
                'passed_evaluations': passed_cases,
                'overall_pass_rate': round(passed_cases / evaluated_cases, 4) if evaluated_cases else 0.0,
                'avg_score': _mean([float(r['avg_score']) for r in done]),
                'avg_latency_ms': _mean([float(r['avg_latency_ms']) for r in done]),
                'avg_tokens_per_sec': _mean([float(r['avg_tokens_per_sec']) for r in done]),
                'elapsed_ms': total_ms,
            }

            if status == 'cancelled':
                yield {
                    'event': 'eval_cancelled',
                    'run_id': eff_run_id,
                    'reason': 'Evaluation cancelled by user.',
                }

            saved = self.store.save_run({
                'id': eff_run_id,
                'suite_id': suite.get('id', ''),
                'suite_name': suite.get('name', ''),
                'models': models,
                'summary': {**summary, 'leaderboard': leaderboard},
                'results': results,
                'status': status,
                'elapsed_ms': total_ms,
            })
            yield {
                'event': 'eval_done',
                'run_id': eff_run_id,
                'status': status,
                'elapsed_ms': total_ms,
                'summary': summary,
                'leaderboard': leaderboard,
                'results': results,
                'saved_run': saved,
            }
        finally:
            with self._cancel_lock:
                self._active_cancels.pop(eff_run_id, None)
