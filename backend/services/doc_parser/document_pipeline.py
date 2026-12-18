"""Multi-tier offline document parsing pipeline for Mika AI's Pro Doc Parser.

Tier order (first success wins):
  1. Docling / pdfplumber / PyMuPDF / PyPDF2 - delegated to ``pdf_extractor``
  2. python-docx / stdlib zipfile + ElementTree - DOCX paragraphs + tables
  3. plain text readers - .txt / .md / .html
Images go straight to the offline OCR engine (``ocr_engine.parse_image_document``).
"""

import html
import io
import os
import re
import time
import zipfile
import xml.etree.ElementTree as ET
from typing import Any, Callable, Dict, List, Optional, Tuple

from services.doc_parser.engine_detector import (
    DOCUMENT_EXTENSIONS,
    IMAGE_EXTENSIONS,
    MAX_FILE_MB,
    SUPPORTED_EXTENSIONS,
    detect_engines,
    primary_document_engine,
)
from services.doc_parser.ocr_engine import parse_image_document
from services.doc_parser.pdf_extractor import parse_pdf_document
from services.doc_parser.table_markdown import (
    count_words,
    extract_markdown_tables,
    finalize_markdown,
    format_table_as_markdown,
)

MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024
_SAFE_NAME_RE = re.compile(r'[^A-Za-z0-9._ -]+')
_DOCX_W_NS = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
_TAG_STRIP_RE = re.compile(r'<[^>]+>')


class DocParseError(ValueError):
    """Raised for invalid user input (extension, size, missing file)."""


def sanitize_filename(filename: str) -> str:
    """Strict path-traversal-safe basename ('../../etc/passwd' -> 'etc_passwd')."""
    name = os.path.basename(str(filename or '').replace('\\', '/').strip())
    name = _SAFE_NAME_RE.sub('_', name).strip('._ ')
    name = re.sub(r'\s+', ' ', name)
    return name[:120] or 'document'


def validate_upload(filename: str, size_bytes: int) -> Tuple[str, str]:
    """Returns ``(safe_name, ext)`` or raises :class:`DocParseError`."""
    safe_name = sanitize_filename(filename)
    ext = os.path.splitext(safe_name)[1].lower()
    if not ext:
        raise DocParseError(
            f'Unsupported file type for "{safe_name}". '
            f'Supported: {" ".join(SUPPORTED_EXTENSIONS)}'
        )
    if ext not in SUPPORTED_EXTENSIONS:
        raise DocParseError(
            f'Unsupported extension "{ext}". Supported: {" ".join(SUPPORTED_EXTENSIONS)}'
        )
    if size_bytes is None or size_bytes <= 0:
        raise DocParseError('File is empty.')
    if size_bytes > MAX_FILE_BYTES:
        raise DocParseError(
            f'File is too large ({size_bytes / (1024 * 1024):.1f} MB). '
            f'Max supported size is {MAX_FILE_MB} MB.'
        )
    return safe_name, ext


# --------------------------------------------------------------------------
# DOCX (python-docx or stdlib zipfile + ElementTree)
# --------------------------------------------------------------------------

def _docx_paragraph_text(node: ET.Element) -> str:
    parts: List[str] = []
    for child in node.iter():
        if child.tag == f'{_DOCX_W_NS}t':
            parts.append(child.text or '')
        elif child.tag in (f'{_DOCX_W_NS}br', f'{_DOCX_W_NS}tab'):
            parts.append(' ')
        elif child.tag == f'{_DOCX_W_NS}cr':
            parts.append('\n')
        if child.tail:
            parts.append(child.tail)
    return re.sub(r'\s+', ' ', ''.join(parts)).strip()


def _docx_grid_from_table(node: ET.Element) -> List[List[str]]:
    grid: List[List[str]] = []
    for row in node.findall(f'{_DOCX_W_NS}tr'):
        cells: List[str] = []
        for cell in row.findall(f'{_DOCX_W_NS}tc'):
            texts = [_docx_paragraph_text(p) for p in cell.iter(f'{_DOCX_W_NS}p')]
            cells.append(' '.join(t for t in texts if t).strip())
        if any(cells):
            grid.append(cells)
    return grid


def _docx_heading_level(pnode: ET.Element) -> int:
    style = pnode.find(f'{_DOCX_W_NS}pPr/{_DOCX_W_NS}pStyle')
    if style is None:
        return 0
    val = (style.get(f'{_DOCX_W_NS}val') or '').lower()
    match = re.search(r'(\d)', val)
    if val.startswith('heading') or val.startswith('title'):
        if 'title' in val:
            return 1
        return min(int(match.group(1)) if match else 2, 6)
    return 0


def _docx_via_stdlib(data: bytes, warnings: List[str]) -> Optional[Dict[str, Any]]:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            xml_bytes = archive.read('word/document.xml')
    except Exception as exc:
        warnings.append(f'Invalid DOCX archive: {exc}')
        return None
    try:
        root = ET.fromstring(xml_bytes)
    except Exception as exc:
        warnings.append(f'Invalid DOCX XML: {exc}')
        return None

    blocks: List[str] = []
    tables: List[List[List[str]]] = []
    body = root.find(f'{_DOCX_W_NS}body')
    container = body if body is not None else root
    for node in list(container):
        if node.tag == f'{_DOCX_W_NS}p':
            text = _docx_paragraph_text(node)
            if not text:
                continue
            level = _docx_heading_level(node)
            blocks.append(f"{'#' * level} {text}" if level else text)
        elif node.tag == f'{_DOCX_W_NS}tbl':
            grid = _docx_grid_from_table(node)
            if grid:
                tables.append(grid)
                blocks.append(format_table_as_markdown(grid))
    if not blocks:
        return None
    return {'pages': blocks, 'tables': tables, 'engine': 'stdlib_docx'}


def _docx_via_python_docx(data: bytes, warnings: List[str]) -> Optional[Dict[str, Any]]:
    try:
        import docx  # python-docx
    except Exception:
        return None
    try:
        document = docx.Document(io.BytesIO(data))
        blocks: List[str] = []
        tables: List[List[List[str]]] = []
        for para in document.paragraphs:
            text = (para.text or '').strip()
            if not text:
                continue
            style_name = ((para.style.name if para.style else '') or '').lower()
            match = re.search(r'(\d)', style_name)
            if style_name.startswith('heading') or style_name == 'title':
                level = int(match.group(1)) if match else (1 if style_name == 'title' else 2)
                blocks.append(f"{'#' * min(level, 6)} {text}")
            else:
                blocks.append(text)
        for table in document.tables:
            grid = [
                [(cell.text or '').strip() for cell in row.cells]
                for row in table.rows
            ]
            grid = [row for row in grid if any(row)]
            if grid:
                tables.append(grid)
                blocks.append(format_table_as_markdown(grid))
        if not blocks:
            return None
        return {'pages': blocks, 'tables': tables, 'engine': 'python_docx'}
    except Exception as exc:
        warnings.append(f'python-docx failed: {exc}')
        return None


def _parse_docx(data: bytes, warnings: List[str]) -> Dict[str, Any]:
    for runner in (_docx_via_python_docx, _docx_via_stdlib):
        result = runner(data, warnings)
        if result:
            return {**result, 'ocr_used': False, 'ocr_engines': []}
    return {
        'pages': [],
        'tables': [],
        'engine': 'unavailable',
        'ocr_used': False,
        'ocr_engines': [],
        'failure': 'No DOCX engine could read this file.',
    }


# --------------------------------------------------------------------------
# Plain text formats
# --------------------------------------------------------------------------

def _decode_text(data: bytes) -> str:
    for encoding in ('utf-8', 'utf-16', 'latin-1'):
        try:
            return data.decode(encoding)
        except (UnicodeDecodeError, LookupError):
            continue
    return data.decode('utf-8', errors='replace')


def _parse_plain_text(data: bytes, ext: str) -> Dict[str, Any]:
    text = _decode_text(data)
    if ext == '.html':
        text = re.sub(r'(?is)<(script|style)[^>]*>.*?</\1>', ' ', text)
        text = re.sub(r'(?i)<br\s*/?>', '\n', text)
        text = re.sub(r'(?i)</(p|div|tr|h[1-6]|li|table)>', '\n', text)
        text = _TAG_STRIP_RE.sub('', text)
        text = html.unescape(text)
        text = re.sub(r'[ \t]+', ' ', text)
    return {
        'pages': [text],
        'tables': [],
        'engine': 'plain_text',
        'ocr_used': False,
        'ocr_engines': [],
    }


# --------------------------------------------------------------------------
# Public entry points
# --------------------------------------------------------------------------

def parse_document_bytes(
    raw_bytes: bytes,
    filename: str,
    enable_ocr: bool = True,
    extract_tables: bool = True,
    ocr_fn: Optional[Callable] = None,
) -> Dict[str, Any]:
    """Parses document/image bytes into a structured Markdown result dict."""
    started = time.time()
    data = bytes(raw_bytes or b'')
    safe_name, ext = validate_upload(filename, len(data))
    warnings: List[str] = []

    if ext in IMAGE_EXTENSIONS:
        parsed = parse_image_document(data, safe_name, enable_ocr, ocr_fn, warnings)
    elif ext == '.pdf':
        parsed = parse_pdf_document(data, enable_ocr, ocr_fn, warnings)
    elif ext == '.docx':
        parsed = _parse_docx(data, warnings)
    else:
        parsed = _parse_plain_text(data, ext)

    blocks = parsed.get('pages') or []
    markdown = finalize_markdown('\n\n'.join(b for b in blocks if b))
    if not markdown:
        warnings.append(parsed.get('failure') or 'No extractable text found in the document.')

    tables: List[str] = []
    if extract_tables:
        for grid in parsed.get('tables') or []:
            rendered = format_table_as_markdown(grid)
            if rendered:
                tables.append(rendered)
        if not tables:
            tables = extract_markdown_tables(markdown)

    return {
        'filename': safe_name,
        'file_type': ext.lstrip('.'),
        'engine': parsed.get('engine') or 'unavailable',
        'ocr_used': bool(parsed.get('ocr_used')),
        'ocr_engines': [e for e in parsed.get('ocr_engines') or [] if e],
        'page_count': len(blocks),
        'table_count': len(tables),
        'word_count': count_words(markdown),
        'markdown': markdown,
        'tables': tables,
        'elapsed_ms': int((time.time() - started) * 1000),
        'warnings': warnings,
        'supported_extensions': list(SUPPORTED_EXTENSIONS),
        'document_extensions': list(DOCUMENT_EXTENSIONS),
        'detected_engines': [
            {'name': e['name'], 'available': e['available']}
            for e in detect_engines()
        ],
        'primary_engine': primary_document_engine(),
        'offline': True,
    }


def parse_document_file(
    file_path: str,
    enable_ocr: bool = True,
    extract_tables: bool = True,
    ocr_fn: Optional[Callable] = None,
) -> Dict[str, Any]:
    """Reads a local file from disk (safe-path validated) and parses it."""
    path = str(file_path or '').strip()
    if not path:
        raise DocParseError('file_path is required.')
    expanded = os.path.abspath(os.path.expanduser(path))
    if not os.path.exists(expanded):
        raise DocParseError(f'File not found: {path}')
    if not os.path.isfile(expanded):
        raise DocParseError(f'Not a regular file: {path}')
    ext = os.path.splitext(expanded)[1].lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise DocParseError(
            f'Unsupported extension "{ext or "(none)"}". Supported: {" ".join(SUPPORTED_EXTENSIONS)}'
        )
    size = os.path.getsize(expanded)
    if size > MAX_FILE_BYTES:
        raise DocParseError(
            f'File is too large ({size / (1024 * 1024):.1f} MB). '
            f'Max supported size is {MAX_FILE_MB} MB.'
        )
    if size <= 0:
        raise DocParseError('File is empty.')
    with open(expanded, 'rb') as handle:
        data = handle.read()
    return parse_document_bytes(
        data,
        os.path.basename(expanded),
        enable_ocr=enable_ocr,
        extract_tables=extract_tables,
        ocr_fn=ocr_fn,
    )
