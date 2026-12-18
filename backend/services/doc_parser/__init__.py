"""Pro Doc Parser - Docling-style 100% offline document/OCR parsing package."""

from services.doc_parser.document_pipeline import (
    DocParseError,
    MAX_FILE_BYTES,
    parse_document_bytes,
    parse_document_file,
    sanitize_filename,
    validate_upload,
)
from services.doc_parser.engine_detector import (
    IMAGE_EXTENSIONS,
    SUPPORTED_EXTENSIONS,
    detect_engines,
    get_doc_parser_status,
)
from services.doc_parser.ocr_engine import get_ocr_status, ocr_image_bytes
from services.doc_parser.table_markdown import format_table_as_markdown

__all__ = [
    'DocParseError',
    'IMAGE_EXTENSIONS',
    'MAX_FILE_BYTES',
    'SUPPORTED_EXTENSIONS',
    'detect_engines',
    'format_table_as_markdown',
    'get_doc_parser_status',
    'get_ocr_status',
    'ocr_image_bytes',
    'parse_document_bytes',
    'parse_document_file',
    'sanitize_filename',
    'validate_upload',
]
