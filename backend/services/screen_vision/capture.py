"""Strictly on-demand single-frame desktop capture (zero background recording)."""

import importlib.util
import io
import os
import re
import shutil
import subprocess
import tempfile
import uuid
from typing import Any, Callable, Dict, List, Optional

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SCREEN_CAPTURES_DIR = os.path.join(_BACKEND_DIR, 'generated_outputs', 'screen_captures')
MAX_STORED_CAPTURES = 30
_SAFE_IMG_RE = re.compile(r'^[A-Za-z0-9._-]+$')
_ALLOWED_IMG_EXTS = frozenset({'.png', '.jpg', '.jpeg', '.webp'})


class DesktopCaptureUnavailableError(RuntimeError):
    """Raised when no desktop display/capture backend can grab a frame."""


def sanitize_capture_filename(filename: str) -> str:
    raw = str(filename or '').strip()
    if not raw or '/' in raw or '\\' in raw or '..' in raw or '\x00' in raw:
        raise ValueError(f'Invalid capture filename: {filename}')
    clean = os.path.basename(raw)
    _, ext = os.path.splitext(clean)
    if not clean or clean in ('.', '..') or not _SAFE_IMG_RE.match(clean) or ext.lower() not in _ALLOWED_IMG_EXTS:
        raise ValueError(f'Invalid capture filename: {filename}')
    return clean


def detect_capture_backends() -> List[str]:
    found: List[str] = []
    if importlib.util.find_spec('mss') is not None:
        found.append('mss')
    if importlib.util.find_spec('PIL.ImageGrab') is not None:
        found.append('pil_grab')
    for cli in ('grim', 'gnome-screenshot', 'scrot', 'screencapture'):
        if shutil.which(cli):
            found.append(cli)
    return found


def _capture_with_mss() -> Optional[bytes]:
    import mss  # type: ignore
    from PIL import Image  # type: ignore

    with mss.mss() as sct:
        mon = sct.monitors[1] if len(sct.monitors) > 1 else sct.monitors[0]
        raw = sct.grab(mon)
        img = Image.frombytes('RGB', raw.size, raw.bgra, 'raw', 'BGRX')
        buf = io.BytesIO()
        img.save(buf, format='PNG')
        return buf.getvalue()


def _capture_with_pil() -> Optional[bytes]:
    from PIL import ImageGrab  # type: ignore

    img = ImageGrab.grab()
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    return buf.getvalue()


def _capture_with_cli(cli_name: str) -> Optional[bytes]:
    bin_path = shutil.which(cli_name)
    if not bin_path:
        return None
    tmp_dir = tempfile.mkdtemp(prefix='mika_sv_cap_')
    out_png = os.path.join(tmp_dir, 'frame.png')
    try:
        if cli_name == 'grim':
            cmd = [bin_path, out_png]
        elif cli_name == 'gnome-screenshot':
            cmd = [bin_path, '-f', out_png]
        elif cli_name == 'scrot':
            cmd = [bin_path, out_png]
        elif cli_name == 'screencapture':
            cmd = [bin_path, '-x', out_png]
        else:
            return None

        proc = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, timeout=8)
        if proc.returncode == 0 and os.path.isfile(out_png) and os.path.getsize(out_png) > 0:
            with open(out_png, 'rb') as f:
                return f.read()
        return None
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def capture_desktop_frame(capture_fn: Optional[Callable[[], Any]] = None) -> Dict[str, Any]:
    """Capture a single desktop frame on demand; never runs a background loop."""
    if capture_fn is not None:
        res = capture_fn()
        if isinstance(res, tuple):
            raw_bytes, engine = res[0], str(res[1] or 'custom')
        else:
            raw_bytes, engine = res, 'custom'
        if not raw_bytes:
            raise DesktopCaptureUnavailableError('Custom capture hook returned empty bytes.')
        return {'bytes': raw_bytes, 'capture_engine': engine}

    backends = detect_capture_backends()
    for backend in backends:
        try:
            data: Optional[bytes] = None
            if backend == 'mss':
                data = _capture_with_mss()
            elif backend == 'pil_grab':
                data = _capture_with_pil()
            else:
                data = _capture_with_cli(backend)
            if data:
                return {'bytes': data, 'capture_engine': backend}
        except Exception:
            continue

    raise DesktopCaptureUnavailableError(
        'Desktop capture is unavailable on this display (headless or permission denied). '
        'Use "Pick Window / Tab" or "Upload Screenshot" instead.'
    )


def save_capture_image(
    raw_bytes: bytes,
    ext: str = '.png',
    captures_dir: Optional[str] = None,
) -> str:
    """Save capture image with UUID filename and prune oldest beyond MAX_STORED_CAPTURES."""
    target_dir = captures_dir or SCREEN_CAPTURES_DIR
    os.makedirs(target_dir, exist_ok=True)
    eff_ext = ext.lower() if ext.lower() in _ALLOWED_IMG_EXTS else '.png'
    fname = sanitize_capture_filename(f'sv_{uuid.uuid4().hex[:12]}{eff_ext}')
    full_path = os.path.join(target_dir, fname)
    with open(full_path, 'wb') as f:
        f.write(raw_bytes)

    # Prune oldest captures beyond MAX_STORED_CAPTURES
    try:
        entries = []
        for name in os.listdir(target_dir):
            fp = os.path.join(target_dir, name)
            if os.path.isfile(fp):
                entries.append((os.path.getmtime(fp), fp))
        entries.sort(key=lambda x: x[0], reverse=True)
        for _mtime, old_fp in entries[MAX_STORED_CAPTURES:]:
            try:
                os.remove(old_fp)
            except OSError:
                pass
    except Exception:
        pass

    return fname
