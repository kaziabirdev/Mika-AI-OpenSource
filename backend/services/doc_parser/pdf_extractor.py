"""Multi-tier offline PDF extraction for the Pro Doc Parser.

Tier order (first success wins):
  1. Docling              - layout-aware pro parsing (optional)
  2. pdfplumber / PyMuPDF - local PDF text + tables (auto OCR on empty pages)
  3. PyPDF2 / pypdf       - plain PDF text fallback
Everything runs 100% offline; missing engines are reported, never fatal.
"""

import io
import os
import tempfile
from typing import Any, Callable, Dict, List, Optional

from services.doc_parser.ocr_engine import ocr_image_bytes
from services.doc_parser.table_markdown import (
    format_table_as_markdown,
    looks_like_text,
    page_anchor,
    tables_from_any,
)


def _ocr_state(enable_ocr: bool, ocr_fn: Optional[Callable]) -> Dict[str, Any]:
    return {'enabled': bool(enable_ocr), 'used': False, 'engines': set(), 'ocr_fn': ocr_fn}


def _run_page_ocr(
    page_image_bytes: bytes,
    page_label: str,
    state: Dict[str, Any],
    warnings: List[str],
) -> str:
    """Rasterized-page OCR helper; records engine usage and emits diagnostics."""
    if not state.get('enabled'):
        return ''
    result = ocr_image_bytes(
        page_image_bytes,
        filename=f'{page_label}.png',
        ocr_fn=state.get('ocr_fn'),
    )
    text = str(result.get('text') or '').strip()
    if result.get('used') and text:
        state['used'] = True
        state['engines'].add(result.get('ocr_engine') or 'unknown')
        return text
    if not text:
        hint = result.get('hint') or result.get('error') or 'OCR backend unavailable.'
        warnings.append(f'No text layer on {page_label}; OCR not applied ({hint})')
    elif result.get('error'):
        warnings.append(f'OCR failed on {page_label}: {result.get("error")}')
    return text


def _try_docling(data: bytes, warnings: List[str]) -> Optional[Dict[str, Any]]:
    """Tier 1: optional Docling layout engine (returns None when unavailable)."""
    try:
        from docling.document_converter import DocumentConverter
    except Exception:
        return None
    tmp_path = ''
    try:
        with tempfile.NamedTemporaryFile(suffix='.pdf', delete=False) as tmp:
            tmp.write(data)
            tmp_path = tmp.name
        result = DocumentConverter().convert(tmp_path)
        markdown = getattr(result.document, 'export_to_markdown', lambda: '')() or ''
        if not looks_like_text(markdown):
            return None
        return {'pages': [markdown], 'tables': [], 'engine': 'docling'}
    except Exception as exc:
        warnings.append(f'Docling failed, falling back to local PDF engine: {exc}')
        return None
    finally:
        if tmp_path:
            try:
                os.remove(tmp_path)
            except OSError:
                pass


def _pdf_via_pdfplumber(
    data: bytes,
    state: Dict[str, Any],
    warnings: List[str],
) -> Optional[Dict[str, Any]]:
    """Tier 2a: pdfplumber text + table extraction with OCR for empty pages."""
    try:
        import pdfplumber
    except Exception:
        return None
    pages: List[str] = []
    tables: List[List[List[str]]] = []
    try:
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            for index, page in enumerate(pdf.pages, start=1):
                text = (page.extract_text() or '').strip()
                found = tables_from_any(page.extract_tables() or [])
                tables.extend(found)
                page_md = text
                if found:
                    page_md = (page_md + '\n\n' if page_md else '') + '\n\n'.join(
                        format_table_as_markdown(g) for g in found
                    )
                if not looks_like_text(text):
                    try:
                        img = page.to_image(resolution=200)
                        buf = io.BytesIO()
                        img.save(buf, format='PNG')
                        ocr_text = _run_page_ocr(buf.getvalue(), f'page {index}', state, warnings)
                        if ocr_text:
                            page_md = (page_md + '\n\n' if page_md else '') + ocr_text
                    except Exception as exc:
                        warnings.append(f'Page {index} rasterization failed: {exc}')
                pages.append(f'{page_anchor(index)}\n\n{page_md}'.strip())
        if not pages:
            return None
        return {'pages': pages, 'tables': tables, 'engine': 'pdfplumber'}
    except Exception as exc:
        warnings.append(f'pdfplumber failed: {exc}')
        return None


def _pdf_via_fitz(
    data: bytes,
    state: Dict[str, Any],
    warnings: List[str],
) -> Optional[Dict[str, Any]]:
    """Tier 2b: PyMuPDF text + table extraction with OCR for empty pages."""
    try:
        import fitz  # PyMuPDF
    except Exception:
        return None
    try:
        doc = fitz.open(stream=data, filetype='pdf')
        pages: List[str] = []
        tables: List[List[List[str]]] = []
        try:
            for index, page in enumerate(doc, start=1):
                text = (page.get_text('text') or '').strip()
                page_md = text
                if hasattr(page, 'find_tables'):
                    try:
                        found = tables_from_any(page.find_tables() or [])
                        tables.extend(found)
                        if found:
                            page_md = (page_md + '\n\n' if page_md else '') + '\n\n'.join(
                                format_table_as_markdown(g) for g in found
                            )
                    except Exception:
                        pass
                if not looks_like_text(text):
                    try:
                        pix = page.get_pixmap(dpi=200)
                        ocr_text = _run_page_ocr(pix.tobytes('png'), f'page {index}', state, warnings)
                        if ocr_text:
                            page_md = (page_md + '\n\n' if page_md else '') + ocr_text
                    except Exception as exc:
                        warnings.append(f'Page {index} rasterization failed: {exc}')
                pages.append(f'{page_anchor(index)}\n\n{page_md}'.strip())
        finally:
            doc.close()
        if not pages:
            return None
        return {'pages': pages, 'tables': tables, 'engine': 'fitz'}
    except Exception as exc:
        warnings.append(f'PyMuPDF failed: {exc}')
        return None


def _pdf_via_pypdf(data: bytes, warnings: List[str]) -> Optional[Dict[str, Any]]:
    """Tier 3: PyPDF2 / pypdf plain text fallback (no tables)."""
    reader = None
    last_error = ''
    for module_name in ('pypdf', 'PyPDF2'):
        try:
            module = __import__(module_name)
            reader = module.PdfReader(io.BytesIO(data))
            break
        except Exception as exc:
            last_error = f'{module_name}: {exc}'
            reader = None
    if reader is None:
        if last_error:
            warnings.append(f'PDF text fallback failed: {last_error}')
        return None
    try:
        pages = [
            f'{page_anchor(index)}\n\n{(page.extract_text() or "").strip()}'.strip()
            for index, page in enumerate(reader.pages, start=1)
        ]
        return {'pages': pages, 'tables': [], 'engine': 'pypdf2'}
    except Exception as exc:
        warnings.append(f'PDF text extraction failed: {exc}')
        return None


def parse_pdf_document(
    data: bytes,
    enable_ocr: bool = True,
    ocr_fn: Optional[Callable] = None,
    warnings: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Runs the full PDF tier chain and returns a normalized extraction dict."""
    warns = warnings if warnings is not None else []

    docling_result = _try_docling(data, warns)
    if docling_result is not None:
        return {**docling_result, 'ocr_used': False, 'ocr_engines': []}

    state = _ocr_state(enable_ocr, ocr_fn)
    for runner in (_pdf_via_pdfplumber, _pdf_via_fitz):
        result = runner(data, state, warns)
        if result:
            result['ocr_used'] = bool(state['used'])
            result['ocr_engines'] = sorted(state['engines'])
            return result

    result = _pdf_via_pypdf(data, warns)
    if result:
        return {**result, 'ocr_used': False, 'ocr_engines': []}

    return {
        'pages': [],
        'tables': [],
        'engine': 'unavailable',
        'ocr_used': False,
        'ocr_engines': [],
        'failure': 'No PDF engine could read this file.',
    }
