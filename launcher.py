#!/usr/bin/env python3
"""Cross-platform Native Desktop App Launcher for Mika AI (Linux, Windows, macOS).

Launches Mika AI in its own dedicated desktop window (no browser address bar or tabs):
1. Starts the local Flask backend on `127.0.0.1` (default port 5000, auto-picking
   a free loopback port if 5000 is busy) in a managed background thread.
2. Waits until `GET /api/llm/models` responds healthy (`HTTP 200`).
3. Opens a native `1280x840` (min `960x640`, resizable) window titled "Mika AI"
   via `pywebview`, falling back gracefully to Chromium/Chrome/Brave/Edge `--app=`
   mode (or system browser as last resort) if native WebView bindings are missing.
4. On window close, cleanly shuts down the backend server, DeskDive, and any
   running Floating Desktop HUD subprocess so zero orphan processes remain.

Pass `--headless-check` to run a fast self-test (boot Flask, verify `/api/llm/models`
returns HTTP 200 and `get_app_data_dir()` resolves cleanly, then exit 0).
"""

from __future__ import annotations

import argparse
import os
import runpy
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path
from typing import Optional

# Ensure `backend/` is importable whether launched from repo root or PyInstaller bundle
if getattr(sys, "frozen", False):
    os.environ.setdefault("MIKA_USE_USER_DATA", "1")
    _BASE_DIR = Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
    _BACKEND_DIR = _BASE_DIR / "backend" if (_BASE_DIR / "backend").is_dir() else _BASE_DIR
else:
    _BASE_DIR = Path(__file__).resolve().parent
    _BACKEND_DIR = _BASE_DIR / "backend"

if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))


def _configure_frozen_environment() -> None:
    """Configure SSL CA bundle and writable library cache dirs for frozen desktop builds."""
    if not getattr(sys, "frozen", False):
        return

    os.environ.setdefault("MIKA_USE_USER_DATA", "1")

    # 1. Point OpenSSL / requests / huggingface_hub at bundled certifi CA certificates
    #    so HTTPS never fails with CERTIFICATE_VERIFY_FAILED on fresh OS installs.
    try:
        import certifi

        ca_bundle = certifi.where()
        if ca_bundle and Path(ca_bundle).is_file():
            cur_ssl = os.environ.get("SSL_CERT_FILE", "")
            if not cur_ssl or not Path(cur_ssl).is_file():
                os.environ["SSL_CERT_FILE"] = ca_bundle
            cur_req = os.environ.get("REQUESTS_CA_BUNDLE", "")
            if not cur_req or not Path(cur_req).is_file():
                os.environ["REQUESTS_CA_BUNDLE"] = ca_bundle
            cur_curl = os.environ.get("CURL_CA_BUNDLE", "")
            if not cur_curl or not Path(cur_curl).is_file():
                os.environ["CURL_CA_BUNDLE"] = ca_bundle
    except Exception:
        pass

    # 2. Route third-party runtime caches (matplotlib font cache, HF cache) to the
    #    writable MikaAI user data directory so libraries never write into read-only paths.
    try:
        from core.paths import get_app_data_dir

        cache_root = get_app_data_dir(ensure=True) / "cache"
        mpl_dir = cache_root / "matplotlib"
        hf_dir = cache_root / "huggingface"
        mpl_dir.mkdir(parents=True, exist_ok=True)
        hf_dir.mkdir(parents=True, exist_ok=True)
        os.environ.setdefault("MPLCONFIGDIR", str(mpl_dir))
        os.environ.setdefault("HF_HOME", str(hf_dir))
    except Exception:
        pass


_configure_frozen_environment()

CREATE_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0


def _is_port_free(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind((host, port))
            return True
        except OSError:
            return False


def _pick_loopback_port(preferred: int = 5000, host: str = "127.0.0.1") -> int:
    if _is_port_free(host, preferred):
        return preferred
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind((host, 0))
        return int(s.getsockname()[1])


def _wait_for_backend(url: str, timeout_sec: float = 25.0) -> bool:
    deadline = time.monotonic() + timeout_sec
    health_url = f"{url.rstrip('/')}/api/llm/models"
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(health_url, timeout=2.5) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            pass
        time.sleep(0.25)
    return False


def _find_chromium_app_browser() -> Optional[str]:
    candidates = [
        "google-chrome",
        "google-chrome-stable",
        "chromium",
        "chromium-browser",
        "brave-browser",
        "microsoft-edge",
        "msedge",
    ]
    for name in candidates:
        found = shutil.which(name)
        if found:
            return found

    if sys.platform == "win32":
        win_paths = [
            Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
            Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
            Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / "Google" / "Chrome" / "Application" / "chrome.exe",
            Path(os.environ.get("LOCALAPPDATA", "")) / "Google" / "Chrome" / "Application" / "chrome.exe",
            Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / "BraveSoftware" / "Brave-Browser" / "Application" / "brave.exe",
        ]
        for p in win_paths:
            if p.is_file():
                return str(p)
    elif sys.platform == "darwin":
        mac_paths = [
            Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
            Path("/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"),
            Path("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
        ]
        for p in mac_paths:
            if p.is_file():
                return str(p)
    return None


def _resolve_browser_profile_dir(app_data_dir: Path) -> tuple[Path, bool]:
    """Return `(profile_dir, is_temp)` for isolated Chromium `--app=` mode.

    Prefers `<app_data_dir>/browser_profile` so frontend localStorage (accent
    themes, mascots, preferences) persists cleanly across restarts. If that
    profile is currently locked by another Mika AI instance, falls back to a
    temporary profile directory cleaned up on exit.
    """
    persistent_dir = app_data_dir / "browser_profile"
    try:
        persistent_dir.mkdir(parents=True, exist_ok=True)
        lock_markers = (
            persistent_dir / "SingletonLock",
            persistent_dir / "SingletonSocket",
            persistent_dir / "lockfile",
        )
        is_locked = any(m.exists() or m.is_symlink() for m in lock_markers)
        if not is_locked:
            return persistent_dir, False
    except OSError:
        pass

    tmp_dir = Path(tempfile.mkdtemp(prefix="mika_browser_"))
    return tmp_dir, True


def _wait_until_terminated(url: str) -> None:
    """Keep Flask alive until Ctrl+C or SIGTERM if a browser handed off early."""
    stop_ev = threading.Event()

    def _on_signal(_signum, _frame):
        stop_ev.set()

    prev_term = None
    try:
        prev_term = signal.signal(signal.SIGTERM, _on_signal)
    except Exception:
        pass

    print(f"Mika AI running at {url}. Press Ctrl+C to quit.")
    try:
        while not stop_ev.is_set():
            stop_ev.wait(timeout=1.0)
    except KeyboardInterrupt:
        pass
    finally:
        if prev_term is not None:
            try:
                signal.signal(signal.SIGTERM, prev_term)
            except Exception:
                pass


def _can_attempt_pywebview() -> bool:
    """Return False on headless Linux or Linux without PyGObject/Qt bindings to avoid noisy tracebacks."""
    if sys.platform.startswith("linux"):
        if not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")):
            return False
        import importlib.util

        if importlib.util.find_spec("gi") is None and importlib.util.find_spec("qtpy") is None:
            return False
    return True


def _launch_desktop_window(url: str, app_data_dir: Path) -> None:
    """Open Mika AI in a native pywebview window, with isolated `--app=` browser fallback."""
    if _can_attempt_pywebview():
        try:
            import webview  # type: ignore

            webview.create_window(
                title="Mika AI",
                url=url,
                width=1280,
                height=840,
                min_size=(960, 640),
                resizable=True,
            )
            webview.start(debug=False)
            return
        except Exception as exc:
            print(f"Notice: pywebview native window unavailable ({exc}); using standalone app-window fallback.")

    browser_exe = _find_chromium_app_browser()
    if browser_exe:
        profile_dir, is_temp_profile = _resolve_browser_profile_dir(app_data_dir)
        cmd = [
            browser_exe,
            f"--user-data-dir={profile_dir}",
            f"--app={url}",
            "--window-size=1280,840",
            "--no-first-run",
            "--no-default-browser-check",
            "--new-window",
            "--class=MikaAI",
        ]
        popen_kw = {
            "stdin": subprocess.DEVNULL,
            "stdout": subprocess.DEVNULL,
            "stderr": subprocess.DEVNULL,
        }
        if sys.platform == "win32":
            popen_kw["creationflags"] = CREATE_NO_WINDOW

        started_at = time.monotonic()
        proc = subprocess.Popen(cmd, **popen_kw)
        try:
            proc.wait()
            elapsed = time.monotonic() - started_at
            if elapsed < 2.0:
                print(
                    f"Notice: Browser launcher returned after {elapsed:.2f}s (likely handed off to an existing window). "
                    "Keeping Mika AI backend alive until Ctrl+C / SIGTERM."
                )
                _wait_until_terminated(url)
        except KeyboardInterrupt:
            try:
                proc.terminate()
            except Exception:
                pass
        finally:
            if is_temp_profile:
                shutil.rmtree(profile_dir, ignore_errors=True)
        return

    webbrowser.open(url)
    _wait_until_terminated(url)


def _cleanup_subprocesses() -> None:
    try:
        from services.desktop_hud import stop_desktop_hud
        stop_desktop_hud()
    except Exception:
        pass
    try:
        from services.deskdive_manager import deskdive_client
        deskdive_client.stop_session()
    except Exception:
        pass


def main() -> int:
    parser = argparse.ArgumentParser(description="Mika AI Native Desktop Launcher")
    parser.add_argument("--port", type=int, default=int(os.environ.get("MIKA_PORT", "5000")), help="Preferred loopback port (default: 5000)")
    parser.add_argument("--headless-check", action="store_true", help="Boot Flask, verify /api/llm/models HTTP 200 and paths, then exit cleanly")
    parser.add_argument("--desktop-hud", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--sandbox-bootstrap", type=str, default=None, help=argparse.SUPPRESS)
    args = parser.parse_args()

    # Internal child-process entry points when running as a frozen executable
    if args.desktop_hud:
        from services.desktop_hud import run_floating_hud

        run_floating_hud()
        return 0

    if args.sandbox_bootstrap:
        script_path = Path(args.sandbox_bootstrap)
        if not script_path.is_file():
            print(f"Sandbox bootstrap script not found: {script_path}", file=sys.stderr)
            return 2
        runpy.run_path(str(script_path), run_name="__main__")
        return 0

    os.environ["MIKA_NO_BROWSER_POPUP"] = "1"
    host = "127.0.0.1"
    port = _pick_loopback_port(preferred=args.port, host=host)
    os.environ["MIKA_HOST"] = host
    os.environ["MIKA_PORT"] = str(port)
    url = f"http://{host}:{port}"

    from core.paths import get_app_data_dir, get_data_dir, get_models_root_dir, is_packaged_mode
    from werkzeug.serving import make_server
    import app as mika_app_module

    app_data_dir = get_app_data_dir(ensure=True)
    server = make_server(host, port, mika_app_module.app, threaded=True)
    server_thread = threading.Thread(target=server.serve_forever, daemon=True, name="mika-flask-server")
    server_thread.start()

    try:
        ready = _wait_for_backend(url, timeout_sec=25.0)
        if not ready:
            print(f"❌ Mika AI backend failed to respond on {url}/api/llm/models", file=sys.stderr)
            return 1

        if args.headless_check:
            print(f"OK headless-check: {url}/api/llm/models -> HTTP 200")
            print(f"  packaged_mode: {is_packaged_mode()}")
            print(f"  app_data_dir:  {app_data_dir}")
            print(f"  data_dir:      {get_data_dir(ensure=False)}")
            print(f"  models_dir:    {get_models_root_dir(ensure=False)}")
            return 0

        _launch_desktop_window(url, app_data_dir)
        return 0
    finally:
        _cleanup_subprocesses()
        try:
            server.shutdown()
            server.server_close()
        except Exception:
            pass


if __name__ == "__main__":
    raise SystemExit(main())
