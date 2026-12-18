"""Thread-safe Live Browser Session Manager, cursor geometry, logs, and Obscura CDP runner."""

import datetime
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from typing import Any, Dict, List, Optional

import requests

from services.browser.cdp_websocket import _CDPWebSocket, _find_free_port
from services.browser.html_extractor import (
    _MAX_EXTRACTED_CHARS,
    _clean_html_to_text,
    _domain_fallback_title,
    _extract_html_title,
    _extract_markdown_title,
)
from services.local_tools_service import is_safe_public_url
from services.obscura_manager import get_obscura_binary_path, get_obscura_status

_MAX_LOGS = 50


def _facade_attr(name: str, default: Any) -> Any:
    facade = sys.modules.get('services.browser_service')
    if facade is not None and hasattr(facade, name):
        return getattr(facade, name)
    return default


def _default_cursor_state() -> Dict[str, Any]:
    return {
        'visible': False,
        'x_pct': 50.0,
        'y_pct': 50.0,
        'box': None,
        'action': 'idle',
        'label': '',
        'updated_at': 0.0,
    }


def _copy_cursor_state(state: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    base = _default_cursor_state()
    if isinstance(state, dict):
        base.update(state)
        if isinstance(state.get('box'), dict):
            base['box'] = dict(state['box'])
        else:
            base['box'] = None
    return base


def _clamp_pct(val: Any, default: float = 50.0) -> float:
    try:
        num = float(val)
    except (TypeError, ValueError):
        return default
    return max(0.0, min(100.0, round(num, 2)))


class BrowserSessionManager:
    """Thread-safe manager for live Obscura browser state, logs, cursor, research memory, and cancellation."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._active: bool = False
        self._status: str = 'idle'  # 'idle' | 'starting' | 'navigating' | 'observing' | 'extracting' | 'thinking' | 'awaiting_approval' | 'error' | 'stopped'
        self._current_url: str = ''
        self._page_title: str = ''
        self._screenshot_b64: Optional[str] = None
        self._error_message: Optional[str] = None
        self._logs: List[Dict[str, Any]] = []
        self._active_proc: Optional[subprocess.Popen] = None
        self.cancel_event = threading.Event()

        # Autonomous Browser Agent state
        self._agent_mode: bool = False
        self._goal: str = ''
        self._current_step: int = 0
        self._max_steps: int = 10
        self._current_thought: str = ''
        self._pending_approval: Optional[Dict[str, Any]] = None
        self._final_answer: Optional[str] = None
        self._started_at: Optional[float] = None
        self._error_detail: Optional[str] = None
        self._fallback_used: Optional[Dict[str, Any]] = None
        self._active_model_used: Optional[str] = None
        self._cursor_state: Dict[str, Any] = _default_cursor_state()
        self._research_notes: List[Dict[str, str]] = []
        self._sources: List[Dict[str, str]] = []
        self.approval_event = threading.Event()
        self._approval_result: Optional[bool] = None

    def get_state(self) -> Dict[str, Any]:
        with self._lock:
            return {
                'active': self._active,
                'status': self._status,
                'current_url': self._current_url,
                'page_title': self._page_title,
                'screenshot_b64': self._screenshot_b64,
                'error_message': self._error_message,
                'error_detail': self._error_detail,
                'fallback_used': dict(self._fallback_used) if self._fallback_used else None,
                'active_model_used': self._active_model_used,
                'logs': list(self._logs),
                'agent_mode': self._agent_mode,
                'goal': self._goal,
                'current_step': self._current_step,
                'max_steps': self._max_steps,
                'current_thought': self._current_thought,
                'pending_approval': dict(self._pending_approval) if self._pending_approval else None,
                'final_answer': self._final_answer,
                'started_at': self._started_at,
                'cursor_state': _copy_cursor_state(self._cursor_state),
                'research_notes': [dict(n) for n in self._research_notes],
                'sources': [dict(s) for s in self._sources],
            }

    def append_log(self, action: str, detail: str = '', status: str = 'info') -> Dict[str, Any]:
        entry = {
            'id': uuid.uuid4().hex[:10],
            'timestamp': datetime.datetime.now().strftime('%H:%M:%S'),
            'action': str(action),
            'detail': str(detail),
            'status': str(status),
        }
        with self._lock:
            self._logs.append(entry)
            if len(self._logs) > _MAX_LOGS:
                self._logs = self._logs[-_MAX_LOGS:]
        return entry

    def _set_state(
        self,
        *,
        active: Optional[bool] = None,
        status: Optional[str] = None,
        current_url: Optional[str] = None,
        page_title: Optional[str] = None,
        screenshot_b64: Any = ...,
        error_message: Any = ...,
        error_detail: Any = ...,
        fallback_used: Any = ...,
        active_model_used: Any = ...,
        agent_mode: Optional[bool] = None,
        goal: Optional[str] = None,
        current_step: Optional[int] = None,
        max_steps: Optional[int] = None,
        current_thought: Optional[str] = None,
        pending_approval: Any = ...,
        final_answer: Any = ...,
        started_at: Any = ...,
    ) -> None:
        with self._lock:
            if active is not None:
                self._active = active
            if status is not None:
                self._status = status
            if current_url is not None:
                self._current_url = current_url
            if page_title is not None:
                self._page_title = page_title
            if screenshot_b64 is not ...:
                self._screenshot_b64 = screenshot_b64
            if error_message is not ...:
                self._error_message = error_message
            if error_detail is not ...:
                self._error_detail = error_detail
            if fallback_used is not ...:
                self._fallback_used = fallback_used
            if active_model_used is not ...:
                self._active_model_used = active_model_used
            if agent_mode is not None:
                self._agent_mode = agent_mode
            if goal is not None:
                self._goal = goal
            if current_step is not None:
                self._current_step = current_step
            if max_steps is not None:
                self._max_steps = max_steps
            if current_thought is not None:
                self._current_thought = current_thought
            if pending_approval is not ...:
                self._pending_approval = pending_approval
            if final_answer is not ...:
                self._final_answer = final_answer
            if started_at is not ...:
                self._started_at = started_at

    def set_cursor(
        self,
        *,
        visible: bool = True,
        x_pct: float = 50.0,
        y_pct: float = 50.0,
        box: Optional[Dict[str, Any]] = None,
        action: str = 'move',
        label: str = '',
    ) -> None:
        valid_actions = {'idle', 'move', 'click', 'type', 'scroll'}
        norm_action = str(action or 'move').strip().lower()
        if norm_action not in valid_actions:
            norm_action = 'move'

        norm_box: Optional[Dict[str, float]] = None
        if isinstance(box, dict):
            bx = _clamp_pct(box.get('x_pct'), 0.0)
            by = _clamp_pct(box.get('y_pct'), 0.0)
            bw = max(0.0, min(100.0 - bx, _clamp_pct(box.get('w_pct'), 0.0)))
            bh = max(0.0, min(100.0 - by, _clamp_pct(box.get('h_pct'), 0.0)))
            if bw > 0.0 and bh > 0.0:
                norm_box = {
                    'x_pct': bx,
                    'y_pct': by,
                    'w_pct': bw,
                    'h_pct': bh,
                }

        with self._lock:
            self._cursor_state = {
                'visible': bool(visible),
                'x_pct': _clamp_pct(x_pct, 50.0),
                'y_pct': _clamp_pct(y_pct, 50.0),
                'box': norm_box,
                'action': norm_action,
                'label': str(label or '').strip()[:80],
                'updated_at': time.time(),
            }

    def reset_cursor(self) -> None:
        with self._lock:
            self._cursor_state = _default_cursor_state()

    def _add_source_unlocked(self, url: str, title: str = '') -> None:
        clean_url = str(url or '').strip()
        if not clean_url.lower().startswith(('http://', 'https://')):
            return
        clean_title = str(title or '').strip()[:160]
        norm_key = clean_url.rstrip('/')
        for existing in self._sources:
            if existing.get('url', '').rstrip('/') == norm_key:
                if clean_title and (not existing.get('title') or existing.get('title') == _domain_fallback_title(existing['url'])):
                    existing['title'] = clean_title
                return
        self._sources.append({
            'url': clean_url,
            'title': clean_title or _domain_fallback_title(clean_url),
        })

    def add_source(self, url: str, title: str = '') -> None:
        with self._lock:
            self._add_source_unlocked(url, title)

    def add_research_note(self, url: str, title: str, note: str) -> None:
        clean_note = str(note or '').strip()[:600]
        if not clean_note:
            return
        clean_url = str(url or '').strip()
        clean_title = str(title or '').strip()[:160]
        with self._lock:
            self._add_source_unlocked(clean_url, clean_title)
            self._research_notes.append({
                'url': clean_url,
                'title': clean_title or _domain_fallback_title(clean_url),
                'note': clean_note,
            })
            if len(self._research_notes) > 20:
                self._research_notes = self._research_notes[-20:]

    def reset_research_memory(self) -> None:
        with self._lock:
            self._research_notes = []
            self._sources = []

    def resolve_approval(self, approved: bool) -> Dict[str, Any]:
        """Resolves a pending sensitive-action approval request from the user."""
        with self._lock:
            self._approval_result = bool(approved)
            self._pending_approval = None
            if self._status == 'awaiting_approval':
                self._status = 'navigating'
        self.approval_event.set()
        return self.get_state()

    def get_approval_result(self) -> Optional[bool]:
        with self._lock:
            return self._approval_result

    def set_active_proc(self, proc: Optional[subprocess.Popen]) -> None:
        with self._lock:
            self._active_proc = proc

    def _terminate_active_proc(self) -> None:
        subproc_mod = _facade_attr('subprocess', subprocess)
        with self._lock:
            proc = self._active_proc
            self._active_proc = None
        if proc is not None:
            try:
                if proc.poll() is None:
                    proc.terminate()
                    try:
                        proc.wait(timeout=2)
                    except subproc_mod.TimeoutExpired:
                        proc.kill()
            except Exception:
                pass

    def stop(self) -> Dict[str, Any]:
        """Immediately aborts active navigation and terminates any running subprocess."""
        self.cancel_event.set()
        with self._lock:
            self._approval_result = False
            self._pending_approval = None
        self.approval_event.set()
        self._terminate_active_proc()
        self.reset_cursor()
        self._set_state(active=False, status='stopped', pending_approval=None)
        self.append_log('Session stopped', 'Navigation aborted by user', status='warning')
        return self.get_state()

    def clear(self) -> Dict[str, Any]:
        """Resets logs and clears the live browser viewport."""
        self.cancel_event.set()
        with self._lock:
            self._approval_result = False
        self.approval_event.set()
        self._terminate_active_proc()
        with self._lock:
            self._active = False
            self._status = 'idle'
            self._current_url = ''
            self._page_title = ''
            self._screenshot_b64 = None
            self._error_message = None
            self._error_detail = None
            self._fallback_used = None
            self._active_model_used = None
            self._logs = []
            self._agent_mode = False
            self._goal = ''
            self._current_step = 0
            self._max_steps = 10
            self._current_thought = ''
            self._pending_approval = None
            self._final_answer = None
            self._started_at = None
            self._cursor_state = _default_cursor_state()
            self._research_notes = []
            self._sources = []
        return self.get_state()

    def _read_tail(self, log_path: str, max_chars: int = 240) -> str:
        try:
            if os.path.isfile(log_path):
                with open(log_path, 'r', encoding='utf-8', errors='replace') as f:
                    text = f.read().strip()
                if text:
                    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
                    return ' | '.join(lines[-3:])[:max_chars]
        except Exception:
            pass
        return ''

    def _run_obscura_fetch_markdown(self, binary_path: str, url: str, timeout: int) -> str:
        """Runs `obscura fetch --dump markdown <url>` with DEVNULL stdin and strict timeout."""
        subproc_mod = _facade_attr('subprocess', subprocess)
        try:
            proc = subproc_mod.Popen(
                [binary_path, 'fetch', '--dump', 'markdown', url],
                stdin=subproc_mod.DEVNULL,
                stdout=subproc_mod.PIPE,
                stderr=subproc_mod.PIPE,
                text=True,
                cwd=os.path.dirname(binary_path) or None,
            )
            with self._lock:
                self._active_proc = proc
            try:
                stdout_data, _ = proc.communicate(timeout=max(5, int(timeout)))
            except subproc_mod.TimeoutExpired:
                proc.kill()
                proc.communicate()
                return ''
            finally:
                with self._lock:
                    if self._active_proc is proc:
                        self._active_proc = None
            if proc.returncode == 0 and stdout_data:
                return re.sub(r'\n{3,}', '\n\n', stdout_data).strip()[:_MAX_EXTRACTED_CHARS]
        except Exception:
            pass
        return ''

    def _run_obscura_cdp(self, binary_path: str, url: str, timeout: int) -> Dict[str, Any]:
        subproc_mod = _facade_attr('subprocess', subprocess)
        req_mod = _facade_attr('requests', requests)
        cdp_cls = _facade_attr('_CDPWebSocket', _CDPWebSocket)
        port_fn = _facade_attr('_find_free_port', _find_free_port)

        self.append_log('Launching Obscura...', os.path.basename(binary_path), status='info')
        if self.cancel_event.is_set():
            return {'ok': False, 'cancelled': True, 'engine': 'obscura', 'url': url, 'title': '', 'text': ''}

        port = port_fn()
        bin_dir = os.path.dirname(binary_path) or None

        with tempfile.TemporaryDirectory(prefix='mika_obscura_cdp_') as tmp_dir:
            log_path = os.path.join(tmp_dir, 'obscura_serve.log')
            with open(log_path, 'w+b') as log_f:
                proc = subproc_mod.Popen(
                    [binary_path, 'serve', '--port', str(port)],
                    stdin=subproc_mod.DEVNULL,
                    stdout=log_f,
                    stderr=subproc_mod.STDOUT,
                    cwd=bin_dir,
                )
                with self._lock:
                    self._active_proc = proc

                cdp: Optional[_CDPWebSocket] = None
                try:
                    deadline = time.monotonic() + max(8, int(timeout))
                    startup_deadline = min(deadline, time.monotonic() + 7.0)
                    ws_url: Optional[str] = None
                    base_http = f"http://127.0.0.1:{port}"

                    while time.monotonic() < startup_deadline:
                        if self.cancel_event.is_set():
                            return {'ok': False, 'cancelled': True, 'engine': 'obscura', 'url': url, 'title': '', 'text': ''}
                        if proc.poll() is not None:
                            detail = self._read_tail(log_path) or f"Obscura exited with code {proc.returncode}"
                            raise RuntimeError(detail)
                        try:
                            r = req_mod.get(f"{base_http}/json/version", timeout=0.6)
                            if r.status_code == 200:
                                info = r.json() or {}
                                ws_url = info.get('webSocketDebuggerUrl') or f"ws://127.0.0.1:{port}/devtools/browser"
                                break
                        except Exception:
                            pass
                        time.sleep(0.15)

                    if not ws_url:
                        detail = self._read_tail(log_path) or "Obscura CDP server did not respond on /json/version"
                        raise RuntimeError(detail)

                    self._set_state(status='navigating')
                    self.append_log(f'Navigating to {url}', f'CDP port {port}', status='info')

                    rem = max(3.0, deadline - time.monotonic())
                    cdp = cdp_cls(ws_url, timeout=rem)
                    session_id: Optional[str] = None

                    created = cdp.call('Target.createTarget', {'url': 'about:blank'}, timeout=min(4.0, rem))
                    target_id = created.get('targetId')
                    if target_id:
                        attached = cdp.call(
                            'Target.attachToTarget',
                            {'targetId': target_id, 'flatten': True},
                            timeout=min(4.0, rem),
                        )
                        session_id = attached.get('sessionId')

                    try:
                        cdp.call('Page.enable', {}, session_id=session_id, timeout=min(3.0, rem))
                    except Exception:
                        pass

                    if self.cancel_event.is_set():
                        return {'ok': False, 'cancelled': True, 'engine': 'obscura', 'url': url, 'title': '', 'text': ''}

                    self.append_log('Rendering JavaScript...', 'Loading DOM and executing page scripts', status='info')
                    cdp.call('Page.navigate', {'url': url}, session_id=session_id, timeout=max(4.0, deadline - time.monotonic()))

                    ready_deadline = min(deadline - 1.5, time.monotonic() + 5.0)
                    while time.monotonic() < ready_deadline:
                        if self.cancel_event.is_set():
                            return {'ok': False, 'cancelled': True, 'engine': 'obscura', 'url': url, 'title': '', 'text': ''}
                        try:
                            ev = cdp.call(
                                'Runtime.evaluate',
                                {'expression': 'document.readyState', 'returnByValue': True},
                                session_id=session_id,
                                timeout=2.0,
                            )
                            val = ((ev.get('result') or {}).get('value') or '').lower()
                            if val in ('complete', 'interactive'):
                                break
                        except Exception:
                            pass
                        time.sleep(0.25)

                    time.sleep(0.35)
                    if self.cancel_event.is_set():
                        return {'ok': False, 'cancelled': True, 'engine': 'obscura', 'url': url, 'title': '', 'text': ''}

                    self._set_state(status='extracting')
                    self.append_log('Capturing live frame...', 'Encoding viewport screenshot', status='info')

                    screenshot_b64: Optional[str] = None
                    try:
                        shot = cdp.call(
                            'Page.captureScreenshot',
                            {'format': 'png'},
                            session_id=session_id,
                            timeout=max(3.0, deadline - time.monotonic()),
                        )
                        raw_b64 = shot.get('data')
                        if raw_b64:
                            screenshot_b64 = f"data:image/png;base64,{raw_b64}"
                            self._set_state(screenshot_b64=screenshot_b64)
                    except Exception as shot_exc:
                        self.append_log('Screenshot notice', str(shot_exc)[:120], status='warning')

                    self.append_log('Extracting readable content...', 'Reading rendered page text', status='info')
                    title = ''
                    extracted_text = ''
                    try:
                        eval_res = cdp.call(
                            'Runtime.evaluate',
                            {
                                'expression': (
                                    "JSON.stringify({"
                                    "title: document.title || '', "
                                    "text: (document.body && document.body.innerText) ? document.body.innerText : ''"
                                    "})"
                                ),
                                'returnByValue': True,
                            },
                            session_id=session_id,
                            timeout=3.0,
                        )
                        payload_str = (eval_res.get('result') or {}).get('value')
                        if isinstance(payload_str, str) and payload_str:
                            parsed = json.loads(payload_str)
                            title = str(parsed.get('title') or '').strip()[:160]
                            extracted_text = re.sub(r'\n{3,}', '\n\n', str(parsed.get('text') or '')).strip()[:_MAX_EXTRACTED_CHARS]
                    except Exception:
                        pass

                    if not extracted_text:
                        extracted_text = self._run_obscura_fetch_markdown(binary_path, url, timeout=8)
                        if not title:
                            title = _extract_markdown_title(extracted_text)

                    self._set_state(active=False, status='idle', page_title=title, error_message=None)
                    self.append_log('Extraction complete', title or url, status='success')
                    return {
                        'ok': True,
                        'engine': 'obscura',
                        'url': url,
                        'title': title,
                        'text': extracted_text,
                        'screenshot_b64': screenshot_b64,
                    }
                except Exception as exc:
                    err_msg = str(exc).strip()[:240] or 'Obscura navigation failed'
                    self._set_state(active=False, status='error', error_message=err_msg)
                    self.append_log('Obscura error', err_msg, status='error')
                    return {
                        'ok': False,
                        'error': err_msg,
                        'engine': 'obscura',
                        'url': url,
                        'title': '',
                        'text': '',
                    }
                finally:
                    if cdp is not None:
                        cdp.close()
                    self._terminate_active_proc()

    def _run_http_fallback(self, url: str, timeout: int) -> Dict[str, Any]:
        req_mod = _facade_attr('requests', requests)
        self.append_log('Obscura not installed', 'Using lightweight HTTP fallback', status='info')
        if self.cancel_event.is_set():
            return {'ok': False, 'cancelled': True, 'engine': 'http_fallback', 'url': url, 'title': '', 'text': ''}

        self._set_state(status='navigating')
        self.append_log(f'Navigating to {url}', 'Fetching via HTTP', status='info')

        try:
            res = req_mod.get(
                url,
                timeout=min(int(timeout), 8),
                allow_redirects=False,
                stream=True,
                headers={'User-Agent': 'MikaAI-URLReader/1.0'},
            )
            if res.status_code >= 400 or res.status_code in (301, 302, 303, 307, 308):
                err_msg = f'HTTP {res.status_code}'
                self._set_state(active=False, status='error', error_message=err_msg)
                self.append_log('HTTP fetch failed', err_msg, status='error')
                return {'ok': False, 'error': err_msg, 'engine': 'http_fallback', 'url': url, 'title': '', 'text': ''}

            content_type = (res.headers.get('Content-Type') or '').lower()
            if content_type and not any(t in content_type for t in ('text/', 'application/json', 'application/xml')):
                err_msg = f'Unsupported content type: {content_type}'
                self._set_state(active=False, status='error', error_message=err_msg)
                self.append_log('Skipped non-text content', content_type, status='warning')
                return {'ok': False, 'error': err_msg, 'engine': 'http_fallback', 'url': url, 'title': '', 'text': ''}

            self._set_state(status='extracting')
            self.append_log('Extracting readable content...', 'Reading response stream', status='info')

            chunks = []
            total_bytes = 0
            max_bytes = 150 * 1024
            for chunk in res.iter_content(chunk_size=8192):
                if self.cancel_event.is_set():
                    return {'ok': False, 'cancelled': True, 'engine': 'http_fallback', 'url': url, 'title': '', 'text': ''}
                if not chunk:
                    break
                chunks.append(chunk)
                total_bytes += len(chunk)
                if total_bytes >= max_bytes:
                    break

            raw_html = b''.join(chunks).decode('utf-8', errors='replace')
            title = _extract_html_title(raw_html)
            cleaned = _clean_html_to_text(raw_html, 2000)

            self._set_state(active=False, status='idle', page_title=title, error_message=None)
            self.append_log('Extraction complete', title or url, status='success')
            return {
                'ok': True,
                'engine': 'http_fallback',
                'url': url,
                'title': title,
                'text': cleaned,
                'screenshot_b64': None,
            }
        except Exception as exc:
            err_msg = str(exc)[:180]
            self._set_state(active=False, status='error', error_message=err_msg)
            self.append_log('Fetch failed', err_msg, status='error')
            return {'ok': False, 'error': err_msg, 'engine': 'http_fallback', 'url': url, 'title': '', 'text': ''}

    def open_and_extract(self, url: str, timeout: int = 15) -> Dict[str, Any]:
        """
        Validates URL against SSRF rules, then runs Obscura headless CDP (or HTTP fallback)
        while updating observable live session state, logs, and exact error messages.
        """
        safe_url_fn = _facade_attr('is_safe_public_url', is_safe_public_url)
        bin_path_fn = _facade_attr('get_obscura_binary_path', get_obscura_binary_path)
        status_fn = _facade_attr('get_obscura_status', get_obscura_status)

        target_url = str(url or '').strip()
        if not safe_url_fn(target_url):
            err_msg = 'Blocked unsafe or non-public URL.'
            self._set_state(active=False, status='error', current_url=target_url, error_message=err_msg)
            self.append_log('Blocked unsafe URL', target_url or '(empty)', status='error')
            raise ValueError(err_msg)

        self.cancel_event.clear()
        self._set_state(
            active=True,
            status='starting',
            current_url=target_url,
            page_title='',
            error_message=None,
        )

        binary_path = bin_path_fn()
        if binary_path:
            obscura_info = status_fn()
            if obscura_info.get('needs_reinstall'):
                err_msg = (
                    'Installed Obscura build does not support rendering/screenshots (no-render or missing obscura-worker). '
                    'Please click Reinstall to download the full-render build.'
                )
                self._set_state(active=False, status='error', error_message=err_msg)
                self.append_log('Unsupported Obscura build', err_msg, status='error')
                return {'ok': False, 'error': err_msg, 'engine': 'obscura', 'url': target_url, 'title': '', 'text': ''}
            return self._run_obscura_cdp(binary_path, target_url, timeout)

        return self._run_http_fallback(target_url, timeout)


browser_session = BrowserSessionManager()
