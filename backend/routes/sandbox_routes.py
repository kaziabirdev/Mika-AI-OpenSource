"""REST API routes for Local AST-Guarded Python Data Sandbox."""

import os
import shutil
import tempfile
from flask import Blueprint, jsonify, request, send_file

import services.sandbox_service as sandbox_svc

sandbox_bp = Blueprint('sandbox', __name__)

_ALLOWED_DATA_EXTS = frozenset({'.csv', '.json', '.xlsx', '.xls', '.txt', '.tsv'})


@sandbox_bp.route('/api/sandbox/status', methods=['GET'])
def sandbox_status():
    return jsonify(sandbox_svc.get_sandbox_status()), 200


@sandbox_bp.route('/api/sandbox/run', methods=['POST'])
def sandbox_run():
    code = ''
    timeout = 15
    tmp_dir = None
    data_file_path = None

    try:
        if request.content_type and 'multipart/form-data' in request.content_type:
            code = str(request.form.get('code') or '')
            timeout = request.form.get('timeout', 15)
            up = request.files.get('file')
            if up and up.filename:
                ext = os.path.splitext(up.filename)[1].lower()
                if ext not in _ALLOWED_DATA_EXTS:
                    return jsonify({'error': f'Unsupported data file format "{ext}".'}), 400
                tmp_dir = tempfile.mkdtemp(prefix='mika_sb_data_')
                data_file_path = os.path.join(tmp_dir, f'upload{ext}')
                up.save(data_file_path)
        else:
            payload = request.get_json(silent=True) or {}
            code = str(payload.get('code') or '')
            timeout = payload.get('timeout', 15)

        res = sandbox_svc.execute_python_sandbox(
            code=code,
            timeout=timeout,
            data_file_path=data_file_path,
        )
        if res.get('blocked_reason'):
            return jsonify(res), 400
        return jsonify(res), 200
    except Exception as err:
        return jsonify({'ok': False, 'error': str(err)}), 500
    finally:
        if tmp_dir:
            shutil.rmtree(tmp_dir, ignore_errors=True)


@sandbox_bp.route('/api/sandbox/charts/<filename>', methods=['GET'])
def sandbox_serve_chart(filename: str):
    try:
        clean = sandbox_svc.sanitize_chart_filename(filename)
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    path = os.path.join(sandbox_svc.SANDBOX_CHARTS_DIR, clean)
    if not os.path.isfile(path):
        return jsonify({'error': 'Chart not found.'}), 404
    mimetype = 'image/svg+xml' if clean.lower().endswith('.svg') else 'image/png'
    return send_file(path, mimetype=mimetype)


@sandbox_bp.route('/api/sandbox/charts/<filename>', methods=['DELETE'])
def sandbox_delete_chart(filename: str):
    try:
        deleted = sandbox_svc.delete_sandbox_chart(filename)
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    if not deleted:
        return jsonify({'error': 'Chart not found.'}), 404
    return jsonify({'ok': True, 'deleted': filename}), 200
