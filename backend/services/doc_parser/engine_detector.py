"""Offline parsing & OCR backend detection for Mika AI's Pro Doc Parser.

Detection is intentionally lazy and crash-proof: it only probes module
availability (``importlib.util.find_spec``) plus ``shutil.which`` for the
Tesseract CLI, so it never imports heavy engines or touches the network.
"""

import importlib
import importlib.metadata
import importlib.util
import shutil
from typing import Any, Dict, List, Optional

SUPPORTED_EXTENSIONS = (
    '.pdf', '.docx', '.txt', '.md', '.html',
    '.png', '.jpg', '.jpeg', '.webp', '.tiff', '.bmp',
)
IMAGE_EXTENSIONS = ('.png', '.jpg', '.jpeg', '.webp', '.tiff', '.bmp')
DOCUMENT_EXTENSIONS = ('.pdf', '.docx', '.txt', '.md', '.html')
MAX_FILE_MB = 50

# (name, label, kind, distribution, module, install hint)
_ENGINE_SPECS = (
    ('docling', 'Docling Layout Engine', 'document', 'docling', 'docling', 'pip install docling'),
    ('pdfplumber', 'PDFPlumber Table Engine', 'document', 'pdfplumber', 'pdfplumber', 'pip install pdfplumber'),
    ('fitz', 'PyMuPDF Renderer', 'document', 'PyMuPDF', 'fitz', 'pip install pymupdf'),
    ('pypdf2', 'PyPDF2 Text Fallback', 'document', 'PyPDF2', 'PyPDF2', 'pip install PyPDF2'),
    ('pypdf', 'pypdf Text Fallback', 'document', 'pypdf', 'pypdf', 'pip install pypdf'),
    ('docx', 'python-docx Engine', 'document', 'python-docx', 'docx', 'pip install python-docx'),
    ('rapidocr', 'RapidOCR ONNX (CPU)', 'ocr', 'rapidocr-onnxruntime', 'rapidocr_onnxruntime', 'pip install rapidocr-onnxruntime'),
    ('pytesseract', 'PyTesseract Bridge', 'ocr', 'pytesseract', 'pytesseract', 'pip install pytesseract'),
)
_TESSERACT_CLI_HINT = 'Install Tesseract OCR binary (apt install tesseract-ocr / brew install tesseract)'

_tesseract_version_cache: Dict[str, Optional[str]] = {}


def _module_available(module_name: str) -> bool:
    try:
        return importlib.util.find_spec(module_name) is not None
    except Exception:
        return False


def _distribution_version(distribution: str) -> Optional[str]:
    try:
        return importlib.metadata.version(distribution)
    except Exception:
        return None


def _tesseract_cli_version(binary_path: str) -> Optional[str]:
    if binary_path in _tesseract_version_cache:
        return _tesseract_version_cache[binary_path]
    version = None
    try:
        import subprocess

        proc = subprocess.run(
            [binary_path, '--version'],
            capture_output=True,
            text=True,
            timeout=5,
        )
        first_line = (proc.stdout or proc.stderr or '').strip().splitlines()
        if first_line:
            version = first_line[0].strip()[:80]
    except Exception:
        version = None
    _tesseract_version_cache[binary_path] = version
    return version


def detect_engines() -> List[Dict[str, Any]]:
    """Returns structured readiness info for every supported offline backend."""
    importlib.invalidate_caches()
    engines: List[Dict[str, Any]] = []
    for name, label, kind, dist, module, hint in _ENGINE_SPECS:
        available = _module_available(module)
        engines.append({
            'name': name,
            'label': label,
            'kind': kind,
            'available': available,
            'version': _distribution_version(dist) if available else None,
            'hint': '' if available else hint,
        })

    tesseract_path = shutil.which('tesseract')
    engines.append({
        'name': 'tesseract_cli',
        'label': 'Tesseract CLI',
        'kind': 'ocr',
        'available': bool(tesseract_path),
        'version': _tesseract_version_cache.get(tesseract_path) if tesseract_path else None,
        'hint': '' if tesseract_path else _TESSERACT_CLI_HINT,
        'path': tesseract_path or '',
    })
    # Fill CLI version lazily (cached) only when present.
    if tesseract_path:
        engines[-1]['version'] = _tesseract_cli_version(tesseract_path)
    return engines


def _install_hints(engines: List[Dict[str, Any]]) -> List[str]:
    by_name = {e['name']: e for e in engines}
    hints: List[str] = []
    if not by_name['docling']['available']:
        hints.append('pip install docling')
    if not (by_name['pdfplumber']['available'] or by_name['fitz']['available']):
        hints.append('pip install pdfplumber rapidocr-onnxruntime')
    if not (by_name['rapidocr']['available'] or by_name['pytesseract']['available'] or by_name['tesseract_cli']['available']):
        hints.append('pip install rapidocr-onnxruntime')
    if not (by_name['pytesseract']['available'] or by_name['tesseract_cli']['available']):
        hints.append('pip install pytesseract')
    return hints[:4]


def get_doc_parser_status() -> Dict[str, Any]:
    """One-shot readiness snapshot used by the REST status endpoint and UI badges."""
    engines = detect_engines()
    by_name = {e['name']: e for e in engines}

    doc_ready = any(
        by_name[n]['available']
        for n in ('docling', 'pdfplumber', 'fitz', 'pypdf2', 'pypdf')
    )
    ocr_ready = any(
        by_name[n]['available'] for n in ('rapidocr', 'pytesseract', 'tesseract_cli')
    )

    if by_name['docling']['available']:
        ready_label = 'Docling Ready'
    elif by_name['pdfplumber']['available']:
        ready_label = 'Local PDF + Table Ready'
    elif by_name['fitz']['available']:
        ready_label = 'Local PDF Renderer Ready'
    else:
        ready_label = 'Local PDF (Text) Ready'

    ocr_engine = next(
        (n for n in ('rapidocr', 'pytesseract', 'tesseract_cli') if by_name[n]['available']),
        'unavailable',
    )
    ocr_label = next(
        (e['label'] for e in engines if e['name'] == ocr_engine),
        'Unavailable',
    )
    ocr_hint = ''
    if not ocr_ready:
        ocr_hint = 'pip install rapidocr-onnxruntime'

    return {
        'ready': bool(doc_ready),
        'ready_label': ready_label,
        'engines': engines,
        'ocr_ready': ocr_ready,
        'ocr_engine': ocr_engine,
        'ocr_label': ocr_label,
        'ocr_hint': ocr_hint,
        'supported_extensions': list(SUPPORTED_EXTENSIONS),
        'image_extensions': list(IMAGE_EXTENSIONS),
        'install_hints': _install_hints(engines),
        'max_file_mb': MAX_FILE_MB,
        'offline': True,
    }


def primary_document_engine() -> str:
    """Names the best available PDF/DOCX engine (or ``pypdf2``/``stdlib`` fallback)."""
    engines = {e['name']: e['available'] for e in detect_engines()}
    for name in ('docling', 'pdfplumber', 'fitz', 'pypdf2', 'pypdf'):
        if engines.get(name):
            return name
    return 'stdlib'
