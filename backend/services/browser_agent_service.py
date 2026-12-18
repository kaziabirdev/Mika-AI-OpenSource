"""
Autonomous Browser Agent Engine (Phase 2) for Mika AI.
Thin orchestrator & compatibility facade re-exporting all browser_agent submodules.
"""

import os
import subprocess
import threading
import time
from typing import Any, Callable, Dict, List, Optional

import requests

import services.llm_service as llm_svc
import services.state_service as state_svc
from services.browser_agent.action_parser import (
    _CODE_FENCE_RE,
    _SENSITIVE_KEYWORDS,
    _THINK_BLOCK_RE,
    _VALID_ACTIONS,
    _try_extract_complete_json,
    is_sensitive_action,
    parse_agent_action,
)
from services.browser_agent.agent_llm_caller import (
    _AgentCloudError,
    _default_llm_caller,
    _detect_failover_status_code,
    _ensure_local_model_loaded,
    _is_429_quota_error,
    _is_transient_timeout_or_reset,
    _stream_single_cloud_agent,
    _stream_single_local_agent,
)
from services.browser_agent.cdp_driver import _DOM_OBSERVE_JS, _ObscuraCDPDriver
from services.browser_agent.dom_prompt import (
    _STOP_WORDS,
    _build_agent_messages,
    _normalize_cursor_geometry,
    select_relevant_elements,
)
from services.browser_agent.url_guard import (
    extract_start_url_from_goal,
    normalize_and_validate_url,
)
from services.browser_service import _CDPWebSocket, _find_free_port, browser_session
from services.cloud_client import (
    get_cloud_provider_info,
    is_auto_model,
    is_cloud_model,
    resolve_fallback_candidates,
    resolve_smart_auto_model,
)
from services.llm_service import (
    find_llm_model_path,
    get_or_load_llm,
    llm_inference_lock,
    stream_cloud_provider_chat,
)
from services.local_tools_service import is_safe_public_url
from services.model_health import (
    extract_http_status_code,
    format_clean_cloud_error,
    model_health_registry,
)
from services.obscura_manager import get_obscura_binary_path, get_obscura_status


class BrowserAgentService:
    """Thread-safe autonomous browser agent orchestrating multi-step CDP tasks."""

    def __init__(self) -> None:
        self._run_lock = threading.Lock()

    def is_running(self) -> bool:
        return self._run_lock.locked()

    def _ensure_local_model_loaded(
        self,
        model_id: str,
        provider: str = '',
        is_cloud: Optional[bool] = None,
    ) -> None:
        _ensure_local_model_loaded(model_id, provider=provider, is_cloud=is_cloud)

    def _capture_element_cursor(
        self,
        driver: Any,
        element_id: int,
        action: str,
        label: str,
    ) -> None:
        geo: Optional[Dict[str, Any]] = None
        if hasattr(driver, 'get_element_box'):
            try:
                raw_geo = driver.get_element_box(element_id)
                geo = _normalize_cursor_geometry(raw_geo)
            except Exception:
                geo = None

        if geo is not None:
            browser_session.set_cursor(
                visible=True,
                x_pct=geo['x_pct'],
                y_pct=geo['y_pct'],
                box=geo.get('box'),
                action=action,
                label=label,
            )
            # Refresh frame right after scrollIntoView so overlay matches element position
            if hasattr(driver, 'capture_screenshot'):
                try:
                    pre_shot = driver.capture_screenshot()
                    if pre_shot:
                        browser_session._set_state(screenshot_b64=pre_shot)
                except Exception:
                    pass
        else:
            browser_session.set_cursor(
                visible=True,
                x_pct=50.0,
                y_pct=50.0,
                box=None,
                action=action,
                label=label,
            )

    def _execute_step_action(
        self,
        driver: Any,
        action_obj: Dict[str, Any],
        elements_by_id: Dict[int, Dict[str, Any]],
    ) -> str:
        action = action_obj['action']
        if action == 'navigate':
            target_url = normalize_and_validate_url(action_obj.get('url') or '')
            browser_session.set_cursor(
                visible=True,
                x_pct=50.0,
                y_pct=50.0,
                box=None,
                action='move',
                label=f'Opening {target_url[:36]}...',
            )
            browser_session._set_state(
                status='navigating',
                current_url=target_url,
                current_thought=f'Opening {target_url}...',
            )
            browser_session.append_log('Agent navigating', target_url, status='info')
            driver.navigate(target_url)
            browser_session.add_source(target_url, '')
            return f"navigate({target_url})"

        if action == 'click':
            el_id = int(action_obj.get('element_id'))
            el_label = (elements_by_id.get(el_id) or {}).get('label') or f"#{el_id}"
            cursor_label = f'Clicking "{el_label[:26]}"'
            self._capture_element_cursor(driver, el_id, 'click', cursor_label)
            browser_session._set_state(
                status='navigating',
                current_thought=f'Clicking "{el_label[:60]}"...',
            )
            browser_session.append_log(f'Clicking [{el_id}]', el_label, status='info')
            ok = driver.click(el_id)
            if not ok:
                raise RuntimeError(f"Element [{el_id}] could not be clicked.")
            return f"click([{el_id}] {el_label})"

        if action == 'type':
            el_id = int(action_obj.get('element_id'))
            text_val = str(action_obj.get('text') or '')
            press_enter = bool(action_obj.get('press_enter', False))
            el_label = (elements_by_id.get(el_id) or {}).get('label') or f"#{el_id}"
            cursor_label = f'Typing "{text_val[:20]}"...' if text_val else f'Typing into "{el_label[:22]}"'
            self._capture_element_cursor(driver, el_id, 'type', cursor_label)
            browser_session._set_state(
                status='navigating',
                current_thought=f'Typing into "{el_label[:60]}"...',
            )
            browser_session.append_log(f'Typing into [{el_id}]', f"{el_label} ({len(text_val)} chars)", status='info')
            ok = driver.type_text(el_id, text_val, press_enter=press_enter)
            if not ok:
                raise RuntimeError(f"Element [{el_id}] could not be focused/typed.")
            return f"type([{el_id}] {el_label})"

        if action == 'scroll':
            direction = str(action_obj.get('direction') or 'down').lower()
            amount = int(action_obj.get('amount') or 600)
            scroll_label = 'Scrolling up...' if direction == 'up' else 'Scrolling down...'
            browser_session.set_cursor(
                visible=True,
                x_pct=50.0,
                y_pct=50.0,
                box=None,
                action='scroll',
                label=scroll_label,
            )
            browser_session.append_log(f'Scrolling {direction}', f'{amount}px', status='info')
            driver.scroll(direction=direction, amount=amount)
            return f"scroll({direction}, {amount})"

        if action == 'wait':
            secs = max(0.5, min(5.0, float(action_obj.get('seconds') or 2.0)))
            browser_session.append_log('Waiting', f'{secs:.1f}s', status='info')
            end_at = time.monotonic() + secs
            while time.monotonic() < end_at:
                if browser_session.cancel_event.is_set():
                    break
                time.sleep(0.2)
            return f"wait({secs:.1f}s)"

        return action

    def run_task(
        self,
        goal: str,
        start_url: str = '',
        model: str = '',
        max_steps: int = 10,
        llm_caller: Optional[Callable[[List[Dict[str, str]], str], str]] = None,
        cdp_driver: Optional[Any] = None,
        provider: str = '',
        is_cloud: Optional[bool] = None,
    ) -> Dict[str, Any]:
        goal_text = str(goal or '').strip()
        if not goal_text:
            raise ValueError('Agent goal is required.')

        capped_steps = max(1, min(15, int(max_steps or 10)))
        effective_model = str(model or '').strip()
        effective_provider = str(provider or '').strip()
        effective_is_cloud = is_cloud
        resolved_auto_name = ''

        if is_auto_model(effective_model):
            picked = resolve_smart_auto_model(require_agent_capable=True)
            if not picked:
                err_msg = 'Auto (Smart) found no connected Cloud model or downloaded 7B+ local model for Browser Agent.'
                browser_session._set_state(
                    active=False,
                    status='error',
                    agent_mode=True,
                    goal=goal_text,
                    error_message=err_msg,
                    error_detail=None,
                )
                browser_session.append_log('Agent unavailable', err_msg, status='error')
                return {'ok': False, 'error': err_msg, 'final_answer': None}
            effective_model = picked['id']
            effective_provider = picked['provider']
            effective_is_cloud = bool(picked['isCloud'])
            resolved_auto_name = picked['name']

        active_model_state = {
            'id': effective_model,
            'name': resolved_auto_name or effective_model or 'local model',
            'provider': effective_provider,
            'is_cloud': effective_is_cloud,
        }

        def _handle_agent_fallback(from_id: str, to_cand: Dict[str, Any], reason_tag: str) -> None:
            new_id = str(to_cand.get('id') or '').strip()
            new_label = str(to_cand.get('name') or new_id).strip()
            new_prov = str(to_cand.get('provider') or '').strip()
            new_cloud = bool(to_cand.get('isCloud'))
            active_model_state['id'] = new_id
            active_model_state['name'] = new_label
            active_model_state['provider'] = new_prov
            active_model_state['is_cloud'] = new_cloud
            fb_info = {
                'from_model': from_id,
                'to_model': new_id,
                'to_label': new_label,
                'reason': f'{from_id} {reason_tag}'.strip(),
            }
            browser_session._set_state(
                fallback_used=fb_info,
                active_model_used=new_label,
                current_thought=f'Switched to {new_label} ({reason_tag})',
            )
            browser_session.append_log('Auto-switched model', f'{from_id} -> {new_label} ({reason_tag})', status='warning')

        decide_fn = llm_caller or (
            lambda msgs, _mid: _default_llm_caller(
                msgs,
                active_model_state['id'],
                provider=active_model_state['provider'],
                is_cloud=active_model_state['is_cloud'],
                on_fallback=_handle_agent_fallback,
            )
        )

        if cdp_driver is None:
            binary_path = get_obscura_binary_path()
            obscura_info = get_obscura_status()
            if not binary_path or obscura_info.get('needs_reinstall'):
                err_msg = (
                    'Full-render Obscura binary is required for Browser Agent. '
                    'Please install or upgrade Obscura in Tools & Skills.'
                )
                browser_session._set_state(
                    active=False,
                    status='error',
                    agent_mode=True,
                    goal=goal_text,
                    error_message=err_msg,
                    error_detail=None,
                )
                browser_session.append_log('Agent unavailable', err_msg, status='error')
                return {'ok': False, 'error': err_msg, 'final_answer': None}

        if not self._run_lock.acquire(blocking=False):
            return {'ok': False, 'error': 'Another browser agent task is already running.', 'final_answer': None}

        driver = cdp_driver
        owns_driver = cdp_driver is None
        step_history: List[str] = []
        research_notes: List[Dict[str, str]] = []
        last_obs: Dict[str, Any] = {'url': '', 'title': '', 'excerpt': '', 'elements': []}

        try:
            effective_start_url = str(start_url or '').strip() or (extract_start_url_from_goal(goal_text) or '')
            display_model = active_model_state['name']

            browser_session.cancel_event.clear()
            browser_session.reset_cursor()
            browser_session.reset_research_memory()
            browser_session._set_state(
                active=True,
                status='starting',
                agent_mode=True,
                goal=goal_text,
                current_step=0,
                max_steps=capped_steps,
                current_thought='Starting Obscura Agent...',
                pending_approval=None,
                final_answer=None,
                error_message=None,
                error_detail=None,
                fallback_used=None,
                active_model_used=display_model,
                current_url=effective_start_url,
                page_title='',
                started_at=time.time(),
            )
            browser_session.append_log('Agent started', goal_text[:120], status='info')
            if resolved_auto_name:
                browser_session.append_log('Auto (Smart) router', f'Selected {resolved_auto_name}', status='info')

            if owns_driver:
                driver = _ObscuraCDPDriver(get_obscura_binary_path(), browser_session.cancel_event)
                driver.start()
            elif hasattr(driver, 'start'):
                driver.start()

            if effective_start_url:
                safe_start = normalize_and_validate_url(effective_start_url)
                browser_session.set_cursor(
                    visible=True,
                    x_pct=50.0,
                    y_pct=50.0,
                    box=None,
                    action='move',
                    label=f'Opening {safe_start[:36]}...',
                )
                browser_session._set_state(
                    status='navigating',
                    current_url=safe_start,
                    current_thought=f'Opening {safe_start}...',
                )
                browser_session.append_log('Opening start URL', safe_start, status='info')
                driver.navigate(safe_start)
                browser_session.add_source(safe_start, '')
                step_history.append(f"Step 0: navigate({safe_start})")
                start_shot = driver.capture_screenshot()
                if start_shot:
                    browser_session._set_state(screenshot_b64=start_shot)
                browser_session.reset_cursor()

            if llm_caller is None:
                self._ensure_local_model_loaded(
                    active_model_state['id'],
                    provider=active_model_state['provider'],
                    is_cloud=active_model_state['is_cloud'],
                )

            for step in range(1, capped_steps + 1):
                if browser_session.cancel_event.is_set():
                    browser_session.reset_cursor()
                    browser_session._set_state(active=False, status='stopped')
                    return {'ok': False, 'cancelled': True, 'final_answer': None}

                browser_session.reset_cursor()
                browser_session._set_state(
                    current_step=step,
                    status='observing',
                    current_thought='Capturing live viewport & DOM...',
                )

                # 1. Observe
                shot = driver.capture_screenshot()
                if shot:
                    browser_session._set_state(screenshot_b64=shot)

                obs = driver.observe_dom()
                last_obs = obs
                obs_url = obs.get('url') or browser_session.get_state().get('current_url', '')
                obs_title = obs.get('title') or ''
                if obs_url:
                    browser_session.add_source(obs_url, obs_title)

                elements_by_id = {
                    int(el['id']): el
                    for el in (obs.get('elements') or [])
                    if isinstance(el, dict) and el.get('id') is not None
                }
                browser_session._set_state(
                    current_url=obs_url,
                    page_title=obs_title,
                )

                # 2. Decide
                if browser_session.cancel_event.is_set():
                    browser_session.reset_cursor()
                    browser_session._set_state(active=False, status='stopped')
                    return {'ok': False, 'cancelled': True, 'final_answer': None}

                browser_session.reset_cursor()
                browser_session._set_state(
                    status='thinking',
                    current_thought=f"Deciding next action with {active_model_state['name']}...",
                )
                messages = _build_agent_messages(
                    goal_text,
                    obs,
                    step_history,
                    step,
                    capped_steps,
                    model_id=active_model_state['id'],
                    research_notes=research_notes,
                    provider=active_model_state['provider'],
                    is_cloud=active_model_state['is_cloud'],
                )
                raw_reply = decide_fn(messages, active_model_state['id'])
                if browser_session.cancel_event.is_set():
                    browser_session.reset_cursor()
                    browser_session._set_state(active=False, status='stopped')
                    return {'ok': False, 'cancelled': True, 'final_answer': None}
                try:
                    action_obj = parse_agent_action(raw_reply)
                except ValueError:
                    if browser_session.cancel_event.is_set():
                        browser_session.reset_cursor()
                        browser_session._set_state(active=False, status='stopped')
                        return {'ok': False, 'cancelled': True, 'final_answer': None}
                    retry_msgs = messages + [
                        {'role': 'assistant', 'content': raw_reply},
                        {'role': 'user', 'content': 'Invalid format. Reply with ONLY one valid JSON action object.'},
                    ]
                    raw_reply = decide_fn(retry_msgs, active_model_state['id'])
                    if browser_session.cancel_event.is_set():
                        browser_session.reset_cursor()
                        browser_session._set_state(active=False, status='stopped')
                        return {'ok': False, 'cancelled': True, 'final_answer': None}
                    action_obj = parse_agent_action(raw_reply)

                thought = str(action_obj.get('thought') or '').strip()
                if thought:
                    browser_session._set_state(current_thought=thought)
                    browser_session.append_log(f'Step {step}: Thought', thought[:160], status='info')

                if browser_session.cancel_event.is_set():
                    browser_session.reset_cursor()
                    browser_session._set_state(active=False, status='stopped')
                    return {'ok': False, 'cancelled': True, 'final_answer': None}

                # 3. Done check
                if action_obj['action'] == 'done':
                    final_ans = str(action_obj.get('answer') or '').strip() or (obs.get('excerpt') or '')[:800]
                    final_shot = driver.capture_screenshot()
                    if final_shot:
                        browser_session._set_state(screenshot_b64=final_shot)
                    browser_session.reset_cursor()
                    browser_session._set_state(
                        active=False,
                        status='idle',
                        final_answer=final_ans,
                        pending_approval=None,
                    )
                    browser_session.append_log('Agent finished', f'Completed in {step} step(s)', status='success')
                    final_state = browser_session.get_state()
                    return {
                        'ok': True,
                        'final_answer': final_ans,
                        'steps': step,
                        'sources': final_state.get('sources', []),
                        'research_notes': final_state.get('research_notes', []),
                    }

                # 3b. Save note action (multi-site research notepad)
                if action_obj['action'] == 'save_note':
                    note_text = str(action_obj.get('note') or '').strip()[:600]
                    note_url = obs_url or browser_session.get_state().get('current_url', '')
                    note_title = obs_title or note_url or 'Page'
                    if note_text:
                        browser_session.add_research_note(note_url, note_title, note_text)
                        research_notes.append({
                            'url': note_url,
                            'title': note_title,
                            'note': note_text,
                        })
                        browser_session._set_state(current_thought=f'Saved research note from {note_title[:45]}')
                        browser_session.append_log('Saved research note', f'{note_title}: {note_text[:100]}', status='info')
                        step_history.append(f"Step {step}: save_note({note_title}: {note_text[:80]})")
                    else:
                        step_history.append(f"Step {step}: save_note(empty)")
                    continue

                # 4. Sensitive Action Guardrail
                sensitive_meta = is_sensitive_action(action_obj, elements_by_id)
                if sensitive_meta is not None:
                    browser_session.approval_event.clear()
                    browser_session._set_state(status='awaiting_approval', pending_approval=sensitive_meta)
                    browser_session.append_log(
                        'Approval required',
                        f"{sensitive_meta['action']} on '{sensitive_meta['element_text']}'",
                        status='warning',
                    )
                    wait_deadline = time.monotonic() + 120.0
                    while not browser_session.approval_event.is_set():
                        if browser_session.cancel_event.is_set():
                            browser_session.reset_cursor()
                            browser_session._set_state(active=False, status='stopped', pending_approval=None)
                            return {'ok': False, 'cancelled': True, 'final_answer': None}
                        if time.monotonic() >= wait_deadline:
                            browser_session.reset_cursor()
                            browser_session._set_state(active=False, status='stopped', pending_approval=None)
                            browser_session.append_log('Approval timed out', 'Sensitive action cancelled', status='warning')
                            return {'ok': False, 'error': 'Sensitive action approval timed out.', 'final_answer': None}
                        browser_session.approval_event.wait(timeout=0.25)

                    if browser_session.cancel_event.is_set():
                        browser_session.reset_cursor()
                        browser_session._set_state(active=False, status='stopped', pending_approval=None)
                        return {'ok': False, 'cancelled': True, 'final_answer': None}

                    if not browser_session.get_approval_result():
                        browser_session.append_log('Action denied', sensitive_meta['element_text'], status='warning')
                        step_history.append(
                            f"Step {step}: DENIED by user -> {sensitive_meta['action']}({sensitive_meta['element_text']})"
                        )
                        continue

                    browser_session.append_log('Action approved', sensitive_meta['element_text'], status='success')

                # 5. Act
                summary = self._execute_step_action(driver, action_obj, elements_by_id)
                step_history.append(f"Step {step}: {summary}")

                post_shot = driver.capture_screenshot()
                if post_shot:
                    browser_session._set_state(screenshot_b64=post_shot)
                # Hide cursor/action badge immediately once the action completes so no stale badge lingers
                browser_session.reset_cursor()

            fallback_ans = (
                f"Reached max steps ({capped_steps}) on {last_obs.get('title') or last_obs.get('url') or 'page'}.\n\n"
                f"{(last_obs.get('excerpt') or '')[:800]}"
            ).strip()
            browser_session.reset_cursor()
            browser_session._set_state(active=False, status='idle', final_answer=fallback_ans, pending_approval=None)
            browser_session.append_log('Agent reached max steps', f'{capped_steps}/{capped_steps}', status='success')
            final_state = browser_session.get_state()
            return {
                'ok': True,
                'final_answer': fallback_ans,
                'steps': capped_steps,
                'sources': final_state.get('sources', []),
                'research_notes': final_state.get('research_notes', []),
            }

        except InterruptedError:
            browser_session.reset_cursor()
            browser_session._set_state(
                active=False,
                status='stopped',
                pending_approval=None,
            )
            return {'ok': False, 'cancelled': True, 'final_answer': None}
        except Exception as exc:
            raw_err = getattr(exc, 'raw_detail', str(exc))
            err_msg = format_clean_cloud_error(
                str(exc),
                model_id=active_model_state['id'],
                model_name=active_model_state['name'],
            ) if isinstance(exc, _AgentCloudError) else (str(exc).strip()[:240] or 'Browser agent failed')
            browser_session.reset_cursor()
            browser_session._set_state(
                active=False,
                status='error',
                error_message=err_msg,
                error_detail=raw_err if raw_err and raw_err != err_msg else None,
                pending_approval=None,
            )
            browser_session.append_log('Agent error', err_msg, status='error')
            return {'ok': False, 'error': err_msg, 'final_answer': None}
        finally:
            if driver is not None and hasattr(driver, 'close'):
                try:
                    driver.close()
                except Exception:
                    pass
            self._run_lock.release()


browser_agent_service = BrowserAgentService()

__all__ = [
    'BrowserAgentService',
    'browser_agent_service',
    'normalize_and_validate_url',
    'extract_start_url_from_goal',
    '_try_extract_complete_json',
    'parse_agent_action',
    'is_sensitive_action',
    'select_relevant_elements',
    '_build_agent_messages',
    '_normalize_cursor_geometry',
    '_AgentCloudError',
    '_ensure_local_model_loaded',
    '_stream_single_local_agent',
    '_stream_single_cloud_agent',
    '_default_llm_caller',
    '_is_429_quota_error',
    '_detect_failover_status_code',
    '_is_transient_timeout_or_reset',
    '_ObscuraCDPDriver',
    '_DOM_OBSERVE_JS',
    '_THINK_BLOCK_RE',
    '_CODE_FENCE_RE',
    '_VALID_ACTIONS',
    '_SENSITIVE_KEYWORDS',
    '_STOP_WORDS',
    'browser_session',
    'is_cloud_model',
    'get_cloud_provider_info',
    'is_auto_model',
    'resolve_fallback_candidates',
    'resolve_smart_auto_model',
    'find_llm_model_path',
    'get_or_load_llm',
    'llm_inference_lock',
    'stream_cloud_provider_chat',
    'is_safe_public_url',
    'extract_http_status_code',
    'format_clean_cloud_error',
    'model_health_registry',
    'get_obscura_binary_path',
    'get_obscura_status',
    '_CDPWebSocket',
    '_find_free_port',
    'llm_svc',
    'state_svc',
    'os',
    'requests',
    'subprocess',
]
