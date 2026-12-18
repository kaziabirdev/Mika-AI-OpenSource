"""REST API routes for Mika AI's Pro Doc Parser (offline PDF/DOCX/OCR engine).

Never gated by Online/Offline mode - everything here runs 100% locally.
"""

import os

from flask import Blueprint, jsonify, request

from services.doc_parser_service import (
    DocParseError,
    get_doc_parser_status,
    parse_document_bytes,
    parse_document_file,
)

doc_parser_bp = Blueprint('doc_parser_bp', __name__)


def _coerce_flag(value, default: bool = True) -> bool:
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() not in ('false', '0', 'no', 'off')


@doc_parser_bp.route('/api/doc-parser/status', methods=['GET'])
def api_doc_parser_status():
    """Engine readiness snapshot (always local, never blocked by Offline Mode)."""
    try:
        return jsonify(get_doc_parser_status()), 200
    except Exception as exc:
        return jsonify({'error': f'Failed to detect parsing engines: {exc}'}), 500


@doc_parser_bp.route('/api/doc-parser/parse', methods=['POST'])
def api_doc_parser_parse():
    """Parses an uploaded document into Markdown (+ optional GraphRAG indexing)."""
    if 'file' not in request.files:
        return jsonify({'error': 'Missing multipart "file" field.'}), 400

    upload = request.files['file']
    filename = getattr(upload, 'filename', '') or ''
    if not filename.strip():
        return jsonify({'error': 'No file selected.'}), 400

    enable_ocr = _coerce_flag(request.form.get('enable_ocr'), default=True)
    extract_tables = _coerce_flag(request.form.get('extract_tables'), default=True)
    index_workspace_name = str(request.form.get('index_workspace_name') or '').strip()

    try:
        raw_bytes = upload.read()
    except Exception as exc:
        return jsonify({'error': f'Unable to read uploaded file: {exc}'}), 400

    try:
        result = parse_document_bytes(
            raw_bytes,
            filename,
            enable_ocr=enable_ocr,
            extract_tables=extract_tables,
        )
    except DocParseError as exc:
        return jsonify({'error': str(exc)}), 400
    except Exception as exc:
        return jsonify({'error': f'Parsing failed: {exc}'}), 500

    response = dict(result)

    if index_workspace_name:
        try:
            from services.graph_rag_service import graph_rag_service

            # Index the extracted Markdown under a .md name so GraphRAG's
            # text extractor consumes it directly (content is Markdown now).
            md_name = (os.path.splitext(result['filename'])[0] or 'document') + '.md'
            workspace = graph_rag_service.index_uploaded_files(
                index_workspace_name,
                [(md_name, result['markdown'].encode('utf-8'))],
            )
            response['workspace'] = workspace
            response['indexed'] = True
        except Exception as exc:
            response['indexed'] = False
            response['warnings'] = list(response.get('warnings') or []) + [
                f'GraphRAG indexing failed: {exc}'
            ]

    return jsonify(response), 200


@doc_parser_bp.route('/api/doc-parser/parse-path', methods=['POST'])
def api_doc_parser_parse_path():
    """Parses an existing local file by path (used by the Intent Router tool)."""
    data = request.get_json(silent=True) or {}
    file_path = str(data.get('file_path') or '').strip()
    if not file_path:
        return jsonify({'error': 'file_path is required.'}), 400

    try:
        result = parse_document_file(
            os.path.expanduser(file_path),
            enable_ocr=_coerce_flag(data.get('enable_ocr'), default=True),
            extract_tables=_coerce_flag(data.get('extract_tables'), default=True),
        )
        return jsonify(result), 200
    except DocParseError as exc:
        return jsonify({'error': str(exc)}), 400
    except Exception as exc:
        return jsonify({'error': f'Parsing failed: {exc}'}), 500
