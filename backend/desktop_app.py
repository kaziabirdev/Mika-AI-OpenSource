#!/usr/bin/env python3
"""Mika AI - Dedicated Desktop Application Entry Point.

Starts the Flask backend + bundled React production build on a free localhost
port, waits for the hardware health endpoint, then opens a native desktop
window using pywebview. Pass --web (or run on a headless system without a GUI
backend) to open Mika AI in the default browser instead.
"""

import argparse
import os
import socket
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser

APP_NAME = "Mika AI"
DEFAULT_PREFERRED_PORT = 5000

# Ensure backend modules resolve both in development and in a frozen build.
if getattr(sys, "frozen", False):
    os.environ.setdefault("MIKA_USE_USER_DATA", "1")
    RUNTIME_DIR = getattr(sys, "_MEIPASS", None) or os.path.dirname(os.path.abspath(sys.executable))
else:
    RUNTIME_DIR = os.path.dirname(os.path.abspath(__file__))

if RUNTIME_DIR not in sys.path:
    sys.path.insert(0, RUNTIME_DIR)


def find_free_port(preferred_port=DEFAULT_PREFERRED_PORT, host="127.0.0.1"):
    """Returns the preferred localhost port if free, otherwise any free port."""
    candidate_ports = [preferred_port, 0]
    for port in candidate_ports:
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
                sock.bind((host, port))
                return sock.getsockname()[1]
        except OSError:
            continue
    raise RuntimeError("Unable to find a free localhost port.")


def start_flask_server(host, port):
    """Imports and runs the Flask app in the current (daemon) thread."""
    os.environ.setdefault("MIKA_NO_BROWSER_POPUP", "1")
    import app as backend_app

    backend_app.app.run(
        host=host,
        port=port,
        debug=False,
        use_reloader=False,
        threaded=True,
    )


def wait_for_server(base_url, timeout=60.0):
    """Polls the hardware health endpoint until Flask is ready."""
    health_url = f"{base_url}/api/system/hardware"
    deadline = time.time() + timeout
    last_error = None
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(health_url, timeout=2) as response:
                if response.status == 200:
                    return True
        except (urllib.error.URLError, OSError, TimeoutError) as exc:
            last_error = exc
        time.sleep(0.25)
    raise RuntimeError(
        f"Mika AI server did not become ready at {health_url}: {last_error}"
    )


def _wait_for_server_thread(server_thread):
    """Keeps the process alive while the Flask thread runs (browser fallback)."""
    try:
        while server_thread.is_alive():
            server_thread.join(timeout=1.0)
    except KeyboardInterrupt:
        pass


def open_in_browser(url, server_thread):
    """Opens the default browser and keeps the local server alive."""
    print(f"🌐 Opening Mika AI in your browser: {url}")
    try:
        webbrowser.open(url)
    except Exception as exc:
        print(f"⚠️ Could not open default browser automatically: {exc}")
        print(f"   Open this URL manually: {url}")
    _wait_for_server_thread(server_thread)


def _can_use_native_window():
    if sys.platform.startswith("linux"):
        return bool(
            os.environ.get("DISPLAY")
            or os.environ.get("WAYLAND_DISPLAY")
            or os.environ.get("XDG_SESSION_TYPE") == "wayland"
        )
    return True


def launch_desktop_window(url, server_thread):
    """Opens a native pywebview window, falling back to the browser."""
    if not _can_use_native_window():
        print("ℹ️ No graphical display detected; using browser mode.")
        open_in_browser(url, server_thread)
        return

    try:
        import webview  # type: ignore
    except Exception as exc:
        print(f"⚠️ pywebview could not be imported ({exc}); using browser mode.")
        open_in_browser(url, server_thread)
        return

    try:
        print(f"🖥️ Opening {APP_NAME} desktop window: {url}")
        webview.create_window(
            "Mika AI",
            url,
            width=1280,
            height=820,
            min_size=(960, 640),
            background_color="#0f172a",
        )
        webview.start()
    except Exception as exc:
        print(f"⚠️ Native desktop window failed to initialize ({exc}); using browser mode.")
        open_in_browser(url, server_thread)


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        prog="desktop_app.py",
        description="Launch Mika AI as a dedicated desktop application.",
    )
    parser.add_argument(
        "--web",
        action="store_true",
        help="Open Mika AI in the default web browser instead of a native window.",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=None,
        help=f"Preferred localhost port (default: {DEFAULT_PREFERRED_PORT}, falls back to any free port).",
    )
    parser.add_argument(
        "--host",
        default="127.0.0.1",
        help="Host interface to bind (default: 127.0.0.1).",
    )
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)

    # Run with stable relative paths for models, vault, and generated outputs.
    os.chdir(RUNTIME_DIR)

    preferred_port = args.port or DEFAULT_PREFERRED_PORT
    port = find_free_port(preferred_port, args.host)
    if port != preferred_port:
        print(f"ℹ️ Port {preferred_port} is busy; using free port {port}.")

    connect_host = "127.0.0.1" if args.host in ("0.0.0.0", "::") else args.host
    url = f"http://{connect_host}:{port}"

    print("===================================================")
    print("              Starting Mika AI Desktop")
    print("===================================================")

    server_thread = threading.Thread(
        target=start_flask_server,
        args=(args.host, port),
        name="mika-flask-server",
        daemon=True,
    )
    server_thread.start()

    try:
        wait_for_server(url)
    except Exception as exc:
        print(f"❌ Failed to start Mika AI backend: {exc}")
        return 1

    print(f"✅ Mika AI server ready at {url}")

    if args.web:
        open_in_browser(url, server_thread)
    else:
        launch_desktop_window(url, server_thread)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
