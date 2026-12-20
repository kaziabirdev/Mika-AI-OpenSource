"""100% offline OCR engine for scanned images and image-only PDF pages.

Resolution order (all optional, never fatal):
  1. ``rapidocr_onnxruntime``  - fast CPU ONNX OCR
  2. ``pytesseract``           - Python bridge to the Tesseract binary
  3. ``tesseract`` CLI         - located via ``shutil.which``
  4. Injectable ``ocr_fn`` hook (used by unit tests)
When nothing is installed the engine returns a structured ``unavailable``
notice with a one-line install hint instead of raising.
"""

import io
import inspect
import os
import subprocess
import sys

_CREATE_NO_WINDOW = 0x08000000 if sys.platform == 'win32' else 0
import tempfile
from typing import Any, Callable, Dict, List, Optional

from services.doc_parser.engine_detector import IMAGE_EXTENSIONS, detect_engines

OCR_INSTALL_HINT = (
    'Offline OCR backend missing. Run: pip install rapidocr-onnxruntime '
    '(fallback: pip install pytesseract + apt install tesseract-ocr)'
)


def get_ocr_status() -> Dict[str, Any]:
    """Structured OCR readiness (engine name + install hint, no heavy imports)."""
    ocr_engines = [e for e in detect_engines() if e.get('kind') == 'ocr']
    ready = next((e for e in ocr_engines if e.get('available')), None)
    return {
        'available': bool(ready),
        'engine': ready['name'] if ready else 'unavailable',
        'label': ready['label'] if ready else 'Unavailable',
        'hint': '' if ready else OCR_INSTALL_HINT,
        'engines': ocr_engines,
    }


def _call_hook(ocr_fn: Callable, raw_bytes: bytes, filename: str) -> str:
    """Calls an injected OCR hook with 1 or 2 positional args (auto-detected)."""
    try:
        params = [
            p for p in inspect.signature(ocr_fn).parameters.values()
            if p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD)
        ]
        positional = len(params)
    except (TypeError, ValueError):
        positional = 2
    result = ocr_fn(raw_bytes, filename) if positional >= 2 else ocr_fn(raw_bytes)
    return '' if result is None else str(result)


def _collect_texts(items: Any) -> str:
    """Normalizes the many RapidOCR result shapes into plain text lines."""
    if items is None:
        return ''
    if isinstance(items, str):
        return items
    txts = getattr(items, 'txts', None)
    if txts is not None:
        return '\n'.join(str(t) for t in txts if t)
    if isinstance(items, tuple) and items:
        items = items[0]
    if isinstance(items, dict):
        return str(items.get('text') or '')
    if not isinstance(items, (list, tuple)):
        return str(items)
    lines: List[str] = []
    for item in items:
        if isinstance(item, str):
            if item:
                lines.append(item)
        elif isinstance(item, dict):
            text = str(item.get('text') or '')
            if text:
                lines.append(text)
        elif isinstance(item, (list, tuple)):
            texts = [str(v) for v in item if isinstance(v, str)]
            if texts:
                # RapidOCR rows are [box, text, score]
                lines.append(texts[1] if len(texts) > 1 else texts[0])
    return '\n'.join(t for t in lines if t)


def _ocr_rapidocr(raw_bytes: bytes, filename: str) -> str:
    from rapidocr_onnxruntime import RapidOCR

    engine = RapidOCR()
    suffix = os.path.splitext(filename)[1].lower() or '.png'
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(raw_bytes)
        tmp_path = tmp.name
    try:
        result = engine(tmp_path)
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass
    return _collect_texts(result)


def _ocr_pytesseract(raw_bytes: bytes, filename: str) -> str:
    import pytesseract
    from PIL import Image

    image = Image.open(io.BytesIO(raw_bytes))
    return str(pytesseract.image_to_string(image) or '')


def _ocr_tesseract_cli(raw_bytes: bytes, filename: str) -> str:
    suffix = os.path.splitext(filename)[1].lower() or '.png'
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(raw_bytes)
        tmp_path = tmp.name
    try:
        proc = subprocess.run(
            ['tesseract', tmp_path, 'stdout'],
            capture_output=True,
            text=True,
            timeout=45,
            creationflags=_CREATE_NO_WINDOW,
        )
        return str(proc.stdout or '')
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass


_BACKEND_RUNNERS = (
    ('rapidocr', _ocr_rapidocr),
    ('pytesseract', _ocr_pytesseract),
    ('tesseract_cli', _ocr_tesseract_cli),
)


def ocr_image_bytes(
    raw_bytes: bytes,
    filename: str = '',
    ocr_fn: Optional[Callable] = None,
) -> Dict[str, Any]:
    """Runs offline OCR over image bytes and returns a structured result dict."""
    data = bytes(raw_bytes or b'')
    if not data:
        return {
            'ok': False,
            'used': False,
            'ocr_engine': 'unavailable',
            'engine': 'unavailable',
            'text': '',
            'available': get_ocr_status()['available'],
            'hint': OCR_INSTALL_HINT,
            'error': 'Empty image data.',
        }

    if ocr_fn is not None:
        try:
            text = _call_hook(ocr_fn, data, filename)
            return {
                'ok': True,
                'used': True,
                'ocr_engine': 'injected',
                'engine': 'injected',
                'text': text,
                'available': True,
                'hint': '',
                'error': None,
            }
        except Exception as exc:  # hooks must never crash the pipeline
            return {
                'ok': False,
                'used': False,
                'ocr_engine': 'injected',
                'engine': 'injected',
                'text': '',
                'available': True,
                'hint': '',
                'error': f'Injected OCR hook failed: {exc}',
            }

    available = {e['name'] for e in detect_engines() if e.get('available')}
    last_error = ''
    for name, runner in _BACKEND_RUNNERS:
        if name not in available:
            continue
        try:
            text = runner(data, filename)
            return {
                'ok': True,
                'used': True,
                'ocr_engine': name,
                'engine': name,
                'text': str(text or ''),
                'available': True,
                'hint': '',
                'error': None,
            }
        except Exception as exc:
            last_error = f'{name}: {exc}'

    if not any(name in available for name, _ in _BACKEND_RUNNERS):
        return {
            'ok': False,
            'used': False,
            'ocr_engine': 'unavailable',
            'engine': 'unavailable',
            'text': '',
            'available': False,
            'hint': OCR_INSTALL_HINT,
            'error': 'No offline OCR backend installed.',
        }
    return {
        'ok': False,
        'used': False,
        'ocr_engine': 'failed',
        'engine': 'failed',
        'text': '',
        'available': True,
        'hint': OCR_INSTALL_HINT,
        'error': last_error or 'OCR backend failed.',
    }


def supports_image_extension(ext: str) -> bool:
    return str(ext or '').lower() in IMAGE_EXTENSIONS


def parse_image_document(
    data: bytes,
    filename: str,
    enable_ocr: bool = True,
    ocr_fn: Optional[Callable] = None,
    warnings: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """OCR-first parsing for image inputs (.png/.jpg/.jpeg/.webp/.tiff/.bmp)."""
    warns = warnings if warnings is not None else []
    if not enable_ocr:
        warns.append('Image file requires OCR; enable the Offline OCR toggle to extract text.')
        return {
            'pages': [],
            'tables': [],
            'engine': 'image',
            'ocr_used': False,
            'ocr_engines': [],
            'failure': 'OCR disabled for image input.',
        }
    result = ocr_image_bytes(data, filename=filename, ocr_fn=ocr_fn)
    text = str(result.get('text') or '').strip()
    if not text and result.get('hint'):
        warns.append(result['hint'])
    elif result.get('error') and not result.get('used') and result.get('ocr_engine') != 'unavailable':
        warns.append(str(result['error']))
    return {
        'pages': [text] if text else [],
        'tables': [],
        'engine': result.get('ocr_engine') or 'image',
        'ocr_used': bool(result.get('used')),
        'ocr_engines': [result.get('ocr_engine')] if result.get('used') else [],
        'failure': None if text else 'No text could be recognized in this image.',
    }
