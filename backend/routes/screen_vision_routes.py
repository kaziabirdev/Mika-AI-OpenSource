"""REST API routes for Privacy-First On-Demand Screen Vision & Local OCR."""

import base64
import os
from flask import Blueprint, jsonify, request, send_file

import services.screen_vision_service as sv_svc
from services.screen_vision.capture import DesktopCaptureUnavailableError

screen_vision_bp = Blueprint('screen_vision', __name__)


@screen_vision_bp.route('/api/screen-vision/status', methods=['GET'])
def screen_vision_status():
    return jsonify(sv_svc.get_screen_vision_status()), 200


@screen_vision_bp.route('/api/screen-vision/capture', methods=['POST'])
def screen_vision_capture():
    payload = request.get_json(silent=True) or {}
    note = str(payload.get('note') or '').strip()
    try:
        res = sv_svc.capture_and_analyze_screen(note=note)
        return jsonify(res), 200
    except DesktopCaptureUnavailableError as err:
        return jsonify({'error': str(err), 'browser_picker_hint': True}), 422
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Screen capture failed: {err}'}), 500


@screen_vision_bp.route('/api/screen-vision/analyze', methods=['POST'])
def screen_vision_analyze():
    source = 'upload'
    note = ''
    filename = 'capture.png'
    raw_bytes = b''

    if request.content_type and 'multipart/form-data' in request.content_type:
        up = request.files.get('image')
        if not up or not up.filename:
            return jsonify({'error': 'No image file uploaded (expected form field "image").'}), 400
        filename = up.filename
        raw_bytes = up.read()
        source = str(request.form.get('source') or 'upload').strip()
        note = str(request.form.get('note') or '').strip()
    else:
        payload = request.get_json(silent=True) or {}
        b64 = str(payload.get('image_base64') or '').strip()
        if not b64:
            return jsonify({'error': 'image_base64 is required.'}), 400
        if ',' in b64 and b64.startswith('data:'):
            b64 = b64.split(',', 1)[1]
        try:
            raw_bytes = base64.b64decode(b64, validate=True)
        except Exception:
            return jsonify({'error': 'Invalid base64 image payload.'}), 400
        source = str(payload.get('source') or 'window_picker').strip()
        note = str(payload.get('note') or '').strip()
        filename = str(payload.get('filename') or 'picker_frame.png').strip()

    try:
        res = sv_svc.analyze_screen_bytes(
            raw_bytes=raw_bytes,
            filename=filename,
            source=source,
            note=note,
        )
        return jsonify(res), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Screen analysis failed: {err}'}), 500


@screen_vision_bp.route('/api/screen-vision/captures', methods=['GET'])
def screen_vision_list():
    q = str(request.args.get('q') or '').strip() or None
    captures = sv_svc.list_screen_captures(q=q, limit=25)
    return jsonify({'captures': captures, 'count': len(captures)}), 200


@screen_vision_bp.route('/api/screen-vision/images/<filename>', methods=['GET'])
def screen_vision_serve_image(filename: str):
    try:
        clean = sv_svc.sanitize_capture_filename(filename)
    except ValueError as err:
        return jsonify({'error': str(err)}), 400

    base_dir = getattr(sv_svc.screen_vision_service, 'captures_dir', sv_svc.SCREEN_CAPTURES_DIR)
    full = os.path.join(base_dir, clean)
    if not os.path.isfile(full):
        return jsonify({'error': 'Capture image not found.'}), 404

    ext = os.path.splitext(clean)[1].lower()
    mime = 'image/jpeg' if ext in ('.jpg', '.jpeg') else ('image/webp' if ext == '.webp' else 'image/png')
    return send_file(full, mimetype=mime)


@screen_vision_bp.route('/api/screen-vision/captures/<capture_id>', methods=['DELETE'])
def screen_vision_delete(capture_id: str):
    deleted = sv_svc.delete_screen_capture(capture_id)
    if not deleted:
        return jsonify({'error': 'Capture not found.'}), 404
    return jsonify({'ok': True, 'deleted_id': capture_id}), 200


@screen_vision_bp.route('/api/screen-vision/captures', methods=['DELETE'])
def screen_vision_clear_all():
    count = sv_svc.clear_screen_captures()
    return jsonify({'ok': True, 'cleared_count': count}), 200
