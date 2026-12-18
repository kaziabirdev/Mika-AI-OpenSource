"""Image validation, OCR reuse (doc_parser), and error signal detection."""

import io
import os
import re
from typing import Any, Callable, Dict, List, Optional, Tuple

from PIL import Image

from services.doc_parser.ocr_engine import ocr_image_bytes

MAX_SCREEN_IMAGE_BYTES = 20 * 1024 * 1024  # 20 MB
ALLOWED_SCREEN_EXTENSIONS = frozenset({'.png', '.jpg', '.jpeg', '.webp'})

_SIGNAL_RULES: List[Tuple[str, str, re.Pattern]] = [
    ('traceback', 'Python Traceback', re.compile(r'Traceback \(most recent call last\)|File "[^"]+", line \d+', re.IGNORECASE)),
    ('exception', 'Exception / Error', re.compile(r'\b(?:TypeError|SyntaxError|ReferenceError|ValueError|KeyError|AttributeError|ImportError|ModuleNotFoundError|RuntimeError|Error|Exception|FATAL|panic)\s*:', re.IGNORECASE)),
    ('http_error', 'HTTP 4xx/5xx', re.compile(r'\b(?:HTTP/\d(?:\.\d)?\s+[45]\d{2}|status(?:\s+code)?\s*[=:]?\s*[45]\d{2}|[45]\d{2}\s+(?:Bad Request|Unauthorized|Forbidden|Not Found|Internal Server Error|Bad Gateway|Service Unavailable))\b', re.IGNORECASE)),
    ('terminal_fail', 'Terminal Failure', re.compile(r'(?:Command exited with code [1-9]\d*|npm ERR!|\bFAILED\b|^fatal:)', re.IGNORECASE)),
]


def validate_and_inspect_image(raw_bytes: bytes, filename: str = 'capture.png') -> Tuple[int, int, str]:
    """Validate image size, extension, and decode dimensions via PIL."""
    if not raw_bytes:
        raise ValueError('Image payload is empty.')
    if len(raw_bytes) > MAX_SCREEN_IMAGE_BYTES:
        raise ValueError('Image exceeds the 20 MB size limit.')

    _, ext = os.path.splitext(str(filename or 'capture.png').strip())
    ext_lower = ext.lower() or '.png'
    if ext_lower not in ALLOWED_SCREEN_EXTENSIONS:
        raise ValueError(f'Unsupported image format "{ext_lower}". Allowed: .png, .jpg, .jpeg, .webp')

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            width, height = img.size
            fmt = (img.format or '').lower()
            if fmt == 'jpeg':
                ext_lower = '.jpg'
            elif fmt in ('png', 'webp'):
                ext_lower = f'.{fmt}'
    except Exception as exc:
        raise ValueError(f'Invalid or corrupted image file: {exc}') from exc

    return int(width), int(height), ext_lower


def detect_screen_signals(ocr_text: str) -> List[Dict[str, str]]:
    """Detect stack traces, exceptions, HTTP 4xx/5xx errors, and terminal failures."""
    text = str(ocr_text or '')
    if not text.strip():
        return []

    signals: List[Dict[str, str]] = []
    seen = set()
    for line in text.splitlines():
        clean = line.strip()
        if not clean:
            continue
        for kind, label, pattern in _SIGNAL_RULES:
            if pattern.search(clean):
                key = (kind, clean[:80].lower())
                if key not in seen:
                    seen.add(key)
                    signals.append({
                        'kind': kind,
                        'label': label,
                        'line': clean[:180],
                    })
                break
        if len(signals) >= 10:
            break
    return signals


def run_screen_ocr(
    raw_bytes: bytes,
    filename: str = 'capture.png',
    ocr_fn: Optional[Callable] = None,
) -> Dict[str, Any]:
    """Reuse Mika AI's doc_parser OCR engine cleanly."""
    return ocr_image_bytes(raw_bytes, filename=filename, ocr_fn=ocr_fn)
