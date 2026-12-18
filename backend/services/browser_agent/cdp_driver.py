"""Persistent Obscura CDP browser driver for multi-step autonomous agent sessions."""

import json
import os
import subprocess
import sys
import tempfile
import threading
import time
from typing import Any, Dict, Optional

import requests

from services.browser_agent.dom_prompt import _normalize_cursor_geometry
from services.browser_service import _CDPWebSocket, _find_free_port, browser_session

_DOM_OBSERVE_JS = r"""
(() => {
  const MAX_ELS = 45;
  const selector = 'a, button, input, textarea, select, [role="button"]';
  const nodes = Array.from(document.querySelectorAll(selector));
  const elements = [];
  let idx = 0;

  for (const el of nodes) {
    if (idx >= MAX_ELS) break;
    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (rect.bottom < 0 || rect.top > window.innerHeight * 2.5) continue;

    idx += 1;
    el.setAttribute('data-mika-id', String(idx));

    const tag = (el.tagName || '').toLowerCase();
    const inputType = (el.getAttribute('type') || '').toLowerCase();
    const text = (el.innerText || el.value || '').replace(/\s+/g, ' ').trim();
    const placeholder = (el.getAttribute('placeholder') || '').trim();
    const aria = (el.getAttribute('aria-label') || '').trim();
    const nameAttr = (el.getAttribute('name') || '').trim();
    const href = tag === 'a' ? (el.getAttribute('href') || '').trim() : '';

    const labelParts = [text, aria, placeholder, nameAttr].filter(Boolean);
    const label = (labelParts[0] || (href ? href.slice(0, 60) : tag)).slice(0, 120);

    elements.push({
      id: idx,
      tag,
      input_type: inputType,
      label,
      aria_label: aria.slice(0, 80),
      placeholder: placeholder.slice(0, 80),
      href: href.slice(0, 120)
    });
  }

  const bodyText = (document.body && document.body.innerText)
    ? document.body.innerText.replace(/\n{3,}/g, '\n\n').trim().slice(0, 2500)
    : '';

  return JSON.stringify({
    url: window.location.href || '',
    title: (document.title || '').trim().slice(0, 160),
    excerpt: bodyText,
    elements
  });
})()
"""


def _facade_attr(name: str, default: Any) -> Any:
    facade = sys.modules.get('services.browser_agent_service')
    if facade is not None and hasattr(facade, name):
        return getattr(facade, name)
    return default


class _ObscuraCDPDriver:
    """Manages a persistent Obscura CDP browser process across an entire agent task."""

    def __init__(self, binary_path: str, cancel_event: threading.Event) -> None:
        self.binary_path = binary_path
        self.cancel_event = cancel_event
        self._tmp_dir: Optional[tempfile.TemporaryDirectory] = None
        self._log_file = None
        self._proc: Optional[subprocess.Popen] = None
        self._cdp: Optional[_CDPWebSocket] = None
        self._session_id: Optional[str] = None

    def start(self, startup_timeout: float = 8.0) -> None:
        port_fn = _facade_attr('_find_free_port', _find_free_port)
        subproc_mod = _facade_attr('subprocess', subprocess)
        req_mod = _facade_attr('requests', requests)
        cdp_cls = _facade_attr('_CDPWebSocket', _CDPWebSocket)
        sess = _facade_attr('browser_session', browser_session)

        port = port_fn()
        bin_dir = os.path.dirname(self.binary_path) or None
        self._tmp_dir = tempfile.TemporaryDirectory(prefix='mika_obscura_agent_')
        log_path = os.path.join(self._tmp_dir.name, 'agent_serve.log')
        self._log_file = open(log_path, 'w+b')

        self._proc = subproc_mod.Popen(
            [self.binary_path, 'serve', '--port', str(port)],
            stdin=subproc_mod.DEVNULL,
            stdout=self._log_file,
            stderr=subproc_mod.STDOUT,
            cwd=bin_dir,
        )
        sess.set_active_proc(self._proc)

        deadline = time.monotonic() + startup_timeout
        ws_url: Optional[str] = None
        base_http = f"http://127.0.0.1:{port}"

        while time.monotonic() < deadline:
            if self.cancel_event.is_set():
                raise InterruptedError('Cancelled by user')
            if self._proc.poll() is not None:
                raise RuntimeError(f"Obscura exited prematurely with code {self._proc.returncode}")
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
            raise RuntimeError("Obscura CDP server did not become ready in time.")

        self._cdp = cdp_cls(ws_url, timeout=12.0)
        created = self._cdp.call('Target.createTarget', {'url': 'about:blank'}, timeout=5.0)
        target_id = created.get('targetId')
        if target_id:
            attached = self._cdp.call(
                'Target.attachToTarget',
                {'targetId': target_id, 'flatten': True},
                timeout=5.0,
            )
            self._session_id = attached.get('sessionId')
        try:
            self._cdp.call('Page.enable', {}, session_id=self._session_id, timeout=4.0)
        except Exception:
            pass

    def close(self) -> None:
        subproc_mod = _facade_attr('subprocess', subprocess)
        sess = _facade_attr('browser_session', browser_session)

        if self._cdp is not None:
            self._cdp.close()
            self._cdp = None
        if self._proc is not None:
            try:
                if self._proc.poll() is None:
                    self._proc.terminate()
                    try:
                        self._proc.wait(timeout=2)
                    except subproc_mod.TimeoutExpired:
                        self._proc.kill()
            except Exception:
                pass
            sess.set_active_proc(None)
            self._proc = None
        if self._log_file is not None:
            try:
                self._log_file.close()
            except Exception:
                pass
            self._log_file = None
        if self._tmp_dir is not None:
            try:
                self._tmp_dir.cleanup()
            except Exception:
                pass
            self._tmp_dir = None

    def capture_screenshot(self) -> Optional[str]:
        if not self._cdp:
            return None
        shot = self._cdp.call(
            'Page.captureScreenshot',
            {'format': 'png'},
            session_id=self._session_id,
            timeout=8.0,
        )
        raw = shot.get('data')
        return f"data:image/png;base64,{raw}" if raw else None

    def observe_dom(self) -> Dict[str, Any]:
        if not self._cdp:
            return {'url': '', 'title': '', 'excerpt': '', 'elements': []}
        ev = self._cdp.call(
            'Runtime.evaluate',
            {'expression': _DOM_OBSERVE_JS, 'returnByValue': True},
            session_id=self._session_id,
            timeout=6.0,
        )
        val = (ev.get('result') or {}).get('value')
        if isinstance(val, str) and val:
            return json.loads(val)
        return {'url': '', 'title': '', 'excerpt': '', 'elements': []}

    def navigate(self, url: str) -> None:
        if not self._cdp:
            return
        self._cdp.call('Page.navigate', {'url': url}, session_id=self._session_id, timeout=12.0)
        ready_deadline = time.monotonic() + 5.0
        while time.monotonic() < ready_deadline:
            if self.cancel_event.is_set():
                return
            try:
                ev = self._cdp.call(
                    'Runtime.evaluate',
                    {'expression': 'document.readyState', 'returnByValue': True},
                    session_id=self._session_id,
                    timeout=2.0,
                )
                state = ((ev.get('result') or {}).get('value') or '').lower()
                if state in ('complete', 'interactive'):
                    break
            except Exception:
                pass
            time.sleep(0.25)
        time.sleep(0.8)

    def get_element_box(self, element_id: int) -> Optional[Dict[str, Any]]:
        if not self._cdp:
            return None
        js = f"""
        (() => {{
          const el = document.querySelector('[data-mika-id="{int(element_id)}"]');
          if (!el) return null;
          el.scrollIntoView({{ block: 'center', behavior: 'instant' }});
          const r = el.getBoundingClientRect();
          const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
          const vh = window.innerHeight || document.documentElement.clientHeight || 720;
          if (!vw || !vh || r.width <= 0 || r.height <= 0) return null;
          return JSON.stringify({{
            left: r.left,
            top: r.top,
            width: r.width,
            height: r.height,
            viewport_width: vw,
            viewport_height: vh
          }});
        }})()
        """
        try:
            ev = self._cdp.call(
                'Runtime.evaluate',
                {'expression': js, 'returnByValue': True},
                session_id=self._session_id,
                timeout=4.0,
            )
            val = (ev.get('result') or {}).get('value')
            if isinstance(val, str) and val:
                return _normalize_cursor_geometry(json.loads(val))
        except Exception:
            pass
        return None

    def click(self, element_id: int) -> bool:
        if not self._cdp:
            return False
        js = f"""
        (() => {{
          const el = document.querySelector('[data-mika-id="{int(element_id)}"]');
          if (!el) return false;
          el.scrollIntoView({{ block: 'center', behavior: 'instant' }});
          el.click();
          return true;
        }})()
        """
        ev = self._cdp.call(
            'Runtime.evaluate',
            {'expression': js, 'returnByValue': True},
            session_id=self._session_id,
            timeout=5.0,
        )
        time.sleep(0.8)
        return bool((ev.get('result') or {}).get('value'))

    def type_text(self, element_id: int, text: str, press_enter: bool = False) -> bool:
        if not self._cdp:
            return False
        text_json = json.dumps(str(text or ''))
        enter_flag = 'true' if press_enter else 'false'
        js = f"""
        (() => {{
          const el = document.querySelector('[data-mika-id="{int(element_id)}"]');
          if (!el) return false;
          el.scrollIntoView({{ block: 'center', behavior: 'instant' }});
          el.focus();
          const val = {text_json};
          const proto = el.tagName === 'TEXTAREA'
            ? window.HTMLTextAreaElement.prototype
            : window.HTMLInputElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
          if (setter) setter.call(el, val);
          else el.value = val;
          el.dispatchEvent(new Event('input', {{ bubbles: true }}));
          el.dispatchEvent(new Event('change', {{ bubbles: true }}));
          if ({enter_flag}) {{
            el.dispatchEvent(new KeyboardEvent('keydown', {{ key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }}));
            el.dispatchEvent(new KeyboardEvent('keypress', {{ key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }}));
            el.dispatchEvent(new KeyboardEvent('keyup', {{ key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }}));
            if (el.form) {{
              if (typeof el.form.requestSubmit === 'function') el.form.requestSubmit();
              else el.form.submit();
            }}
          }}
          return true;
        }})()
        """
        ev = self._cdp.call(
            'Runtime.evaluate',
            {'expression': js, 'returnByValue': True},
            session_id=self._session_id,
            timeout=5.0,
        )
        time.sleep(0.8 if press_enter else 0.35)
        return bool((ev.get('result') or {}).get('value'))

    def scroll(self, direction: str = 'down', amount: int = 600) -> None:
        if not self._cdp:
            return
        delta = abs(int(amount or 600))
        if str(direction).lower() == 'up':
            delta = -delta
        self._cdp.call(
            'Runtime.evaluate',
            {'expression': f"window.scrollBy(0, {delta}); true;", 'returnByValue': True},
            session_id=self._session_id,
            timeout=4.0,
        )
        time.sleep(0.4)
