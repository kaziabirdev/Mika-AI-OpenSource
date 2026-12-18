"""Crash-proof sequential multi-agent workflow runner with SSE streaming & cancel support."""

import threading
import time
import uuid
from typing import Any, Callable, Dict, Iterator, List, Optional

from .tool_bridge import execute_step_tool_and_llm
from .workflow_schema import render_step_prompt
from .workflow_store import WorkflowStore


class WorkflowRunner:
    """Executes multi-agent crews strictly sequentially with live progress & cancellation."""

    def __init__(self, store: WorkflowStore) -> None:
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

    def run_workflow_stream(
        self,
        workflow: Dict[str, Any],
        user_input: str,
        internet_enabled: bool = True,
        model_id: Optional[str] = None,
        provider: Optional[str] = None,
        is_cloud: bool = False,
        llm_caller: Optional[Callable[[List[Dict[str, str]]], str]] = None,
        tool_caller: Optional[Callable[[str, str, Dict[str, Any], bool], Dict[str, Any]]] = None,
        run_id: Optional[str] = None,
    ) -> Iterator[Dict[str, Any]]:
        eff_run_id = run_id or f'run_{uuid.uuid4().hex[:12]}'
        cancel_ev = threading.Event()
        with self._cancel_lock:
            self._active_cancels[eff_run_id] = cancel_ev

        t0 = time.monotonic()
        steps = workflow.get('steps') or []
        step_results: List[Dict[str, Any]] = []
        step_outputs: Dict[str, str] = {}
        all_sources: List[Dict[str, Any]] = []
        all_media: List[Dict[str, Any]] = []
        prev_output = ''
        final_status = 'completed'

        yield {
            'event': 'workflow_started',
            'run_id': eff_run_id,
            'workflow_id': workflow.get('id'),
            'workflow_name': workflow.get('name'),
            'total_steps': len(steps),
        }

        try:
            for idx, step in enumerate(steps, start=1):
                if cancel_ev.is_set():
                    final_status = 'cancelled'
                    break

                step_id = str(step.get('id') or f'step_{idx}')
                yield {
                    'event': 'step_started',
                    'run_id': eff_run_id,
                    'step_index': idx,
                    'step_id': step_id,
                    'step_name': step.get('name'),
                    'role': step.get('role'),
                    'tool': step.get('tool'),
                }

                s_t0 = time.monotonic()
                rendered = render_step_prompt(
                    template=step.get('prompt_template', '{{input}}'),
                    user_input=user_input,
                    step_outputs=step_outputs,
                    prev_output=prev_output,
                )

                try:
                    res = execute_step_tool_and_llm(
                        step=step,
                        rendered_prompt=rendered,
                        internet_enabled=internet_enabled,
                        model_id=model_id,
                        provider=provider,
                        is_cloud=is_cloud,
                        llm_caller=llm_caller,
                        tool_caller=tool_caller,
                    )
                    s_ms = int((time.monotonic() - s_t0) * 1000)
                    out_text = str(res.get('output') or '')
                    sources = res.get('sources') or []
                    media = res.get('media') or []

                    all_sources.extend(sources)
                    all_media.extend(media)
                    prev_output = out_text
                    step_outputs[step_id] = out_text
                    step_outputs[f'step_{idx}'] = out_text

                    sr = {
                        'step_index': idx,
                        'step_id': step_id,
                        'step_name': step.get('name'),
                        'role': step.get('role'),
                        'tool': step.get('tool'),
                        'status': 'done',
                        'output': out_text,
                        'sources': sources,
                        'media': media,
                        'elapsed_ms': s_ms,
                    }
                    step_results.append(sr)
                    yield {'event': 'step_done', 'run_id': eff_run_id, **sr}
                except Exception as exc:
                    s_ms = int((time.monotonic() - s_t0) * 1000)
                    err_msg = str(exc)
                    final_status = 'error'
                    sr = {
                        'step_index': idx,
                        'step_id': step_id,
                        'step_name': step.get('name'),
                        'role': step.get('role'),
                        'tool': step.get('tool'),
                        'status': 'error',
                        'output': '',
                        'error': err_msg,
                        'sources': [],
                        'media': [],
                        'elapsed_ms': s_ms,
                    }
                    step_results.append(sr)
                    yield {'event': 'step_error', 'run_id': eff_run_id, **sr}
                    break

                if cancel_ev.is_set():
                    final_status = 'cancelled'
                    break

            total_ms = int((time.monotonic() - t0) * 1000)
            saved = self.store.save_run({
                'id': eff_run_id,
                'workflow_id': workflow.get('id') or 'custom',
                'workflow_name': workflow.get('name') or 'Custom Crew',
                'user_input': user_input,
                'status': final_status,
                'step_results': step_results,
                'final_output': prev_output,
                'elapsed_ms': total_ms,
            })

            yield {
                'event': 'workflow_done',
                'run_id': eff_run_id,
                'status': final_status,
                'final_output': prev_output,
                'step_results': step_results,
                'sources': all_sources,
                'media': all_media,
                'elapsed_ms': total_ms,
                'saved_run': saved,
            }
        finally:
            with self._cancel_lock:
                self._active_cancels.pop(eff_run_id, None)

    def run_workflow(self, *args: Any, **kwargs: Any) -> Dict[str, Any]:
        last_done: Dict[str, Any] = {}
        for ev in self.run_workflow_stream(*args, **kwargs):
            if ev.get('event') == 'workflow_done':
                last_done = ev
        return last_done
