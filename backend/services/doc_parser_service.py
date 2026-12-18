"""Facade for Mika AI's Pro Doc Parser (Docling-style offline PDF/DOCX/OCR engine).

Kept intentionally thin so callers (REST routes, Intent Router, GraphRAG
doc_extractor, tests) always resolve the current implementations at call time
and ``unittest.mock.patch('services.doc_parser_service.<name>')`` keeps working.
"""

from typing import Any, Callable, Dict, List, Optional

from services.doc_parser.document_pipeline import (
    DocParseError,
    MAX_FILE_BYTES,
    sanitize_filename,
    validate_upload,
)
from services.doc_parser.engine_detector import (
    DOCUMENT_EXTENSIONS,
    IMAGE_EXTENSIONS,
    SUPPORTED_EXTENSIONS,
    detect_engines,
    primary_document_engine,
)
from services.doc_parser.ocr_engine import get_ocr_status, ocr_image_bytes
from services.doc_parser.table_markdown import extract_markdown_tables

__all__ = [
    'DocParseError',
    'DOCUMENT_EXTENSIONS',
    'IMAGE_EXTENSIONS',
    'MAX_FILE_BYTES',
    'SUPPORTED_EXTENSIONS',
    'detect_engines',
    'extract_markdown_tables',
    'format_table_as_markdown',
    'get_doc_parser_status',
    'get_ocr_status',
    'ocr_image_bytes',
    'parse_document_bytes',
    'parse_document_file',
    'primary_document_engine',
    'sanitize_filename',
    'validate_upload',
]


def parse_document_bytes(  # noqa: F811 - facade re-export with patch-friendly dispatch
    raw_bytes: bytes,
    filename: str,
    enable_ocr: bool = True,
    extract_tables: bool = True,
    ocr_fn: Optional[Callable] = None,
) -> Dict[str, Any]:
    """Parses document/image bytes into a structured Markdown result dict."""
    from services.doc_parser import document_pipeline as _pipeline

    return _pipeline.parse_document_bytes(
        raw_bytes,
        filename,
        enable_ocr=enable_ocr,
        extract_tables=extract_tables,
        ocr_fn=ocr_fn,
    )


def parse_document_file(  # noqa: F811
    file_path: str,
    enable_ocr: bool = True,
    extract_tables: bool = True,
    ocr_fn: Optional[Callable] = None,
) -> Dict[str, Any]:
    """Reads a validated local file and parses it offline."""
    from services.doc_parser import document_pipeline as _pipeline

    return _pipeline.parse_document_file(
        file_path,
        enable_ocr=enable_ocr,
        extract_tables=extract_tables,
        ocr_fn=ocr_fn,
    )


def get_doc_parser_status() -> Dict[str, Any]:  # noqa: F811
    """Structured engine readiness for REST / UI badges (lazy, no heavy imports)."""
    from services.doc_parser import engine_detector as _detector

    return _detector.get_doc_parser_status()


def format_table_as_markdown(rows, header: bool = True) -> str:  # noqa: F811
    """2D matrix -> valid aligned GitHub-Flavored Markdown table."""
    from services.doc_parser import table_markdown as _tables

    return _tables.format_table_as_markdown(rows, header=header)
