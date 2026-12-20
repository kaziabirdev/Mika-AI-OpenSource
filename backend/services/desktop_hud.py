"""Cross-platform Floating Desktop Voice HUD for Mika AI (`@desktop` DeskDive).

Dual-purpose module:
1. Imported by `backend/routes/desktop_routes.py` to manage the singleton HUD
   subprocess (`start_desktop_hud`, `stop_desktop_hud`, `get_hud_status`,
   `is_tkinter_available`) without ever crashing if `tkinter` is unavailable.
2. Executed directly as a detached subprocess (`python backend/services/desktop_hud.py`)
   to display a frameless, always-on-top, draggable compact pill bar (`560x58px`)
   at top-center of the primary screen with Mic toggle, inline command input,
   live status pill, Emergency Stop, and Return to Mika button.
"""

from __future__ import annotations

import importlib.util
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Dict, Optional

import requests

CREATE_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0
_DEFAULT_PORT = os.environ.get("MIKA_PORT", "5000").strip() or "5000"
HUD_API_BASE = os.environ.get("MIKA_HUD_API_BASE", f"http://127.0.0.1:{_DEFAULT_PORT}").rstrip("/")
_HUD_SCRIPT_PATH = Path(__file__).resolve()

_HUD_LOCK = threading.RLock()
_HUD_PROCESS: Optional[subprocess.Popen] = None


def _subprocess_creationflags() -> int:
    return CREATE_NO_WINDOW if sys.platform == "win32" else 0


def is_tkinter_available() -> bool:
    """Return True iff `tkinter` can be imported in this Python environment."""
    try:
        return importlib.util.find_spec("tkinter") is not None
    except Exception:
        return False


def _has_display_env() -> bool:
    if sys.platform == "win32" or sys.platform == "darwin":
        return True
    return bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))


def _is_hud_process_alive_locked() -> bool:
    global _HUD_PROCESS
    if _HUD_PROCESS is None:
        return False
    if _HUD_PROCESS.poll() is not None:
        _HUD_PROCESS = None
        return False
    return True


def get_hud_status() -> Dict[str, Any]:
    """Return current Floating HUD process status and tkinter availability."""
    with _HUD_LOCK:
        running = _is_hud_process_alive_locked()
        pid = _HUD_PROCESS.pid if running and _HUD_PROCESS else None
    tk_ok = is_tkinter_available()
    display_ok = _has_display_env()
    return {
        "running": running,
        "pid": pid,
        "tkinter_available": tk_ok,
        "display_available": display_ok,
        "setup_hint": (
            None
            if tk_ok
            else (
                "Install python3-tk (e.g. `sudo apt install python3-tk` on Ubuntu/Debian) to enable the Floating Desktop HUD."
                if sys.platform != "win32"
                else "Re-run the Python installer with the 'tcl/tk and IDLE' option checked to enable the Floating Desktop HUD."
            )
        ),
    }


def start_desktop_hud(api_base: str = HUD_API_BASE) -> Dict[str, Any]:
    """Launch `desktop_hud.py` as a detached singleton subprocess."""
    global _HUD_PROCESS
    with _HUD_LOCK:
        if _is_hud_process_alive_locked() and _HUD_PROCESS is not None:
            return {
                "ok": True,
                "running": True,
                "pid": _HUD_PROCESS.pid,
                "already_running": True,
                "tkinter_available": True,
            }

        if not is_tkinter_available():
            hint = (
                "tkinter is not installed in this Python environment. "
                + (
                    "Install it with `sudo apt install python3-tk` (Ubuntu/Debian) or your distro's python3-tk package."
                    if sys.platform != "win32"
                    else "Enable 'tcl/tk and IDLE' in your Python installation."
                )
            )
            return {
                "ok": False,
                "running": False,
                "tkinter_available": False,
                "error": hint,
            }

        if not _has_display_env():
            return {
                "ok": False,
                "running": False,
                "tkinter_available": True,
                "error": "No graphical display (DISPLAY/WAYLAND_DISPLAY) detected.",
            }

        env = dict(os.environ)
        resolved_base = (api_base or f"http://127.0.0.1:{os.environ.get('MIKA_PORT', '5000')}").rstrip("/")
        env["MIKA_HUD_API_BASE"] = resolved_base
        if getattr(sys, "frozen", False):
            from core.paths import get_app_data_dir

            cmd = [sys.executable, "--desktop-hud"]
            hud_cwd = str(get_app_data_dir(ensure=True))
        else:
            cmd = [sys.executable, str(_HUD_SCRIPT_PATH)]
            hud_cwd = str(_HUD_SCRIPT_PATH.parent)
        popen_kwargs: Dict[str, Any] = {
            "env": env,
            "stdin": subprocess.DEVNULL,
            "stdout": subprocess.DEVNULL,
            "stderr": subprocess.DEVNULL,
            "cwd": hud_cwd,
        }
        if sys.platform == "win32":
            popen_kwargs["creationflags"] = CREATE_NO_WINDOW | getattr(subprocess, "DETACHED_PROCESS", 0)
        else:
            popen_kwargs["start_new_session"] = True

        _HUD_PROCESS = subprocess.Popen(cmd, **popen_kwargs)
        return {
            "ok": True,
            "running": True,
            "pid": _HUD_PROCESS.pid,
            "tkinter_available": True,
        }


def stop_desktop_hud() -> Dict[str, Any]:
    """Terminate the running Floating HUD subprocess cleanly if active."""
    with _HUD_LOCK:
        global _HUD_PROCESS
        if not _is_hud_process_alive_locked() or _HUD_PROCESS is None:
            return {"ok": True, "running": False, "stopped": False}
        proc = _HUD_PROCESS
        _HUD_PROCESS = None

    try:
        proc.terminate()
        proc.wait(timeout=2.5)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass
    return {"ok": True, "running": False, "stopped": True}


# =====================================================================
# BEST-EFFORT WINDOW MINIMIZE / RESTORE HELPERS (WINDOWS + LINUX)
# =====================================================================
class _WindowFocusHelper:
    def __init__(self) -> None:
        self._saved_hwnd: Optional[int] = None
        self._saved_xid: Optional[str] = None

    def minimize_mika_window(self) -> None:
        try:
            if sys.platform == "win32":
                import ctypes
                user32 = ctypes.windll.user32
                hwnd = user32.GetForegroundWindow()
                if hwnd:
                    self._saved_hwnd = int(hwnd)
                    user32.ShowWindow(hwnd, 6)  # SW_MINIMIZE
                return

            xdotool = shutil.which("xdotool")
            if xdotool:
                res = subprocess.run(
                    [xdotool, "getactivewindow"],
                    capture_output=True,
                    text=True,
                    timeout=1.5,
                    stdin=subprocess.DEVNULL,
                )
                wid = (res.stdout or "").strip()
                if wid:
                    self._saved_xid = wid
                    subprocess.run(
                        [xdotool, "windowminimize", wid],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        timeout=1.5,
                        stdin=subprocess.DEVNULL,
                    )
        except Exception:
            pass

    def restore_mika_window(self) -> None:
        try:
            if sys.platform == "win32" and self._saved_hwnd:
                import ctypes
                user32 = ctypes.windll.user32
                user32.ShowWindow(self._saved_hwnd, 9)  # SW_RESTORE
                user32.SetForegroundWindow(self._saved_hwnd)
                return

            xdotool = shutil.which("xdotool")
            if xdotool and self._saved_xid:
                subprocess.run(
                    [xdotool, "windowactivate", self._saved_xid],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=1.5,
                    stdin=subprocess.DEVNULL,
                )
                return

            wmctrl = shutil.which("wmctrl")
            if wmctrl:
                subprocess.run(
                    [wmctrl, "-a", "Mika"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=1.5,
                    stdin=subprocess.DEVNULL,
                )
        except Exception:
            pass


# =====================================================================
# STANDALONE FLOATING VOICE HUD UI (TKINTER)
# =====================================================================
def _record_short_wav(duration_sec: int = 4) -> Optional[Path]:
    """Capture a short WAV clip via `arecord` or `ffmpeg` (cross-platform fallback)."""
    tmp_dir = Path(tempfile.gettempdir())
    out_wav = tmp_dir / f"mika_hud_voice_{int(time.time())}.wav"

    if sys.platform != "win32":
        arecord = shutil.which("arecord")
        if arecord:
            proc = subprocess.run(
                [arecord, "-d", str(duration_sec), "-f", "cd", "-t", "wav", "-q", str(out_wav)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=duration_sec + 4,
                stdin=subprocess.DEVNULL,
            )
            if proc.returncode == 0 and out_wav.is_file() and out_wav.stat().st_size > 1000:
                return out_wav

    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        if sys.platform == "win32":
            cmd = [ffmpeg, "-y", "-f", "dshow", "-i", "audio=default", "-t", str(duration_sec), str(out_wav)]
        else:
            cmd = [ffmpeg, "-y", "-f", "pulse", "-i", "default", "-t", str(duration_sec), str(out_wav)]
        proc = subprocess.run(
            cmd,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=duration_sec + 5,
            stdin=subprocess.DEVNULL,
            creationflags=_subprocess_creationflags(),
        )
        if proc.returncode == 0 and out_wav.is_file() and out_wav.stat().st_size > 1000:
            return out_wav

    return None


def run_floating_hud() -> None:
    import tkinter as tk

    window_helper = _WindowFocusHelper()
    window_helper.minimize_mika_window()

    root = tk.Tk()
    root.title("Mika AI Desktop HUD")
    root.overrideredirect(True)
    root.attributes("-topmost", True)
    root.configure(bg="#141824")

    hud_w, hud_h = 580, 58
    screen_w = root.winfo_screenwidth()
    pos_x = max(20, (screen_w - hud_w) // 2)
    root.geometry(f"{hud_w}x{hud_h}+{pos_x}+18")

    # Outer pill frame with subtle border
    outer = tk.Frame(root, bg="#141824", highlightbackground="#334155", highlightthickness=1)
    outer.pack(fill="both", expand=True)

    # Draggable window behavior
    drag_state = {"x": 0, "y": 0}

    def on_drag_start(event):
        drag_state["x"] = event.x
        drag_state["y"] = event.y

    def on_drag_motion(event):
        nx = root.winfo_x() + (event.x - drag_state["x"])
        ny = root.winfo_y() + (event.y - drag_state["y"])
        root.geometry(f"+{nx}+{ny}")

    outer.bind("<ButtonPress-1>", on_drag_start)
    outer.bind("<B1-Motion>", on_drag_motion)

    # Left accent dot
    dot = tk.Canvas(outer, width=12, height=12, bg="#141824", highlightthickness=0)
    dot.create_oval(2, 2, 10, 10, fill="#10b981", outline="")
    dot.pack(side="left", padx=(12, 6))

    status_var = tk.StringVar(value="Ready")

    def set_status(text: str, color: str = "#94a3b8") -> None:
        root.after(0, lambda: (status_var.set(text), status_lbl.configure(fg=color)))

    def dispatch_command(cmd_text: str) -> None:
        cleaned = cmd_text.strip()
        if not cleaned:
            return
        set_status("Observing...", "#38bdf8")

        def _worker():
            try:
                resp = requests.post(
                    f"{HUD_API_BASE}/api/desktop/hud/command",
                    json={"command": cleaned},
                    timeout=30,
                )
                data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
                if not resp.ok or not data.get("ok", False):
                    msg = data.get("status_label") or data.get("error") or "Command failed"
                    set_status(str(msg)[:28], "#fbbf24")
                else:
                    set_status(str(data.get("status_label") or "Ready")[:24], "#34d399")
            except Exception:
                set_status("Backend offline", "#f87171")

        threading.Thread(target=_worker, daemon=True).start()

    # 1. Mic Button
    mic_busy = {"active": False}

    def on_mic_click():
        if mic_busy["active"]:
            return
        mic_busy["active"] = True
        set_status("Listening...", "#a78bfa")

        def _mic_worker():
            wav_path: Optional[Path] = None
            try:
                wav_path = _record_short_wav(duration_sec=4)
                if wav_path is None:
                    set_status("No mic tool found", "#fbbf24")
                    return
                set_status("Transcribing...", "#38bdf8")
                with open(wav_path, "rb") as fh:
                    resp = requests.post(
                        f"{HUD_API_BASE}/api/audio-notes/transcribe",
                        files={"audio": (wav_path.name, fh, "audio/wav")},
                        timeout=30,
                    )
                if not resp.ok:
                    set_status("STT not configured", "#fbbf24")
                    return
                payload = resp.json()
                transcript = (payload.get("transcript") or payload.get("text") or "").strip()
                if not transcript:
                    set_status("No speech heard", "#94a3b8")
                    return
                root.after(0, lambda: (entry.delete(0, tk.END), entry.insert(0, transcript)))
                dispatch_command(transcript)
            except Exception:
                set_status("STT unavailable", "#fbbf24")
            finally:
                mic_busy["active"] = False
                if wav_path and wav_path.is_file():
                    try:
                        wav_path.unlink(missing_ok=True)
                    except OSError:
                        pass

        threading.Thread(target=_mic_worker, daemon=True).start()

    mic_btn = tk.Button(
        outer,
        text="Mic",
        command=on_mic_click,
        bg="#1e293b",
        fg="#e2e8f0",
        activebackground="#334155",
        activeforeground="#ffffff",
        relief="flat",
        bd=0,
        padx=9,
        pady=5,
        font=("Segoe UI", 9, "bold"),
        cursor="hand2",
    )
    mic_btn.pack(side="left", padx=(0, 6))

    # 2. Inline Command Entry
    placeholder = "Tell Mika what to click or type..."
    entry = tk.Entry(
        outer,
        bg="#0f141e",
        fg="#94a3b8",
        insertbackground="#e2e8f0",
        relief="flat",
        highlightbackground="#2a3446",
        highlightthickness=1,
        font=("Segoe UI", 9),
    )
    entry.insert(0, placeholder)
    entry.pack(side="left", fill="x", expand=True, ipady=5, padx=(0, 6))

    def on_entry_focus_in(_ev):
        if entry.get() == placeholder:
            entry.delete(0, tk.END)
            entry.configure(fg="#f8fafc")

    def on_entry_focus_out(_ev):
        if not entry.get().strip():
            entry.insert(0, placeholder)
            entry.configure(fg="#94a3b8")

    def on_entry_return(_ev):
        txt = entry.get().strip()
        if txt and txt != placeholder:
            dispatch_command(txt)

    entry.bind("<FocusIn>", on_entry_focus_in)
    entry.bind("<FocusOut>", on_entry_focus_out)
    entry.bind("<Return>", on_entry_return)

    # 3. Live Status Pill
    status_lbl = tk.Label(
        outer,
        textvariable=status_var,
        bg="#1e2536",
        fg="#94a3b8",
        padx=8,
        pady=3,
        font=("Segoe UI", 8, "bold"),
    )
    status_lbl.pack(side="left", padx=(0, 6))

    # 4. Emergency Stop Button
    def on_stop_click():
        set_status("Stopped", "#f87171")
        threading.Thread(
            target=lambda: requests.post(f"{HUD_API_BASE}/api/desktop/stop", timeout=5),
            daemon=True,
        ).start()

    stop_btn = tk.Button(
        outer,
        text="Stop",
        command=on_stop_click,
        bg="#7f1d1d",
        fg="#fecaca",
        activebackground="#991b1b",
        activeforeground="#ffffff",
        relief="flat",
        bd=0,
        padx=9,
        pady=5,
        font=("Segoe UI", 9, "bold"),
        cursor="hand2",
    )
    stop_btn.pack(side="left", padx=(0, 6))

    # 5. Return to Mika Button
    def on_return_click():
        window_helper.restore_mika_window()
        root.destroy()

    ret_btn = tk.Button(
        outer,
        text="Return",
        command=on_return_click,
        bg="#065f46",
        fg="#ecfdf5",
        activebackground="#047857",
        activeforeground="#ffffff",
        relief="flat",
        bd=0,
        padx=10,
        pady=5,
        font=("Segoe UI", 9, "bold"),
        cursor="hand2",
    )
    ret_btn.pack(side="left", padx=(0, 10))

    root.protocol("WM_DELETE_WINDOW", on_return_click)
    root.mainloop()


if __name__ == "__main__":
    run_floating_hud()
