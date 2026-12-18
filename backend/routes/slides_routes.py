"""REST API routes for Offline Interactive HTML Slide & PowerPoint (.pptx) Generator."""

import os
from flask import Blueprint, jsonify, request, send_file

import services.slides_service as slides_svc

slides_bp = Blueprint('slides', __name__)


@slides_bp.route('/api/slides/status', methods=['GET'])
def slides_status():
    return jsonify(slides_svc.get_slides_status()), 200


@slides_bp.route('/api/slides/generate', methods=['POST'])
def slides_generate():
    payload = request.get_json(silent=True) or {}
    try:
        deck = slides_svc.generate_slide_deck(
            prompt=str(payload.get('prompt') or ''),
            source_text=str(payload.get('source_text') or ''),
            workspace_id=str(payload.get('workspace_id') or ''),
            slide_count=int(payload.get('slide_count') or 6),
            theme=str(payload.get('theme') or 'midnight'),
            aspect_ratio=str(payload.get('aspect_ratio') or '16:9'),
            model_id=payload.get('model_id') or None,
            provider=payload.get('provider') or None,
            is_cloud=bool(payload.get('is_cloud', False)),
        )
        return jsonify(deck), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Slide deck generation failed: {err}'}), 500


@slides_bp.route('/api/slides/decks', methods=['GET'])
def slides_list_decks():
    decks = slides_svc.list_slide_decks(limit=30)
    return jsonify({'decks': decks, 'count': len(decks)}), 200


@slides_bp.route('/api/slides/decks/<deck_id>', methods=['GET'])
def slides_get_deck(deck_id: str):
    deck = slides_svc.get_slide_deck(deck_id)
    if not deck:
        return jsonify({'error': 'Slide deck not found.'}), 404
    return jsonify(deck), 200


@slides_bp.route('/api/slides/files/<filename>', methods=['GET'])
def slides_serve_file(filename: str):
    try:
        clean = slides_svc.sanitize_slides_filename(filename)
    except ValueError as err:
        return jsonify({'error': str(err)}), 400

    base_dir = getattr(slides_svc.slides_service.store, 'output_dir', slides_svc.SLIDES_DIR)
    full = os.path.join(base_dir, clean)
    if not os.path.isfile(full):
        return jsonify({'error': 'Slide file not found.'}), 404

    if clean.lower().endswith('.pptx'):
        mime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    else:
        mime = 'text/html; charset=utf-8'
    return send_file(full, mimetype=mime)


@slides_bp.route('/api/slides/decks/<deck_id>', methods=['DELETE'])
def slides_delete_deck(deck_id: str):
    deleted = slides_svc.delete_slide_deck(deck_id)
    if not deleted:
        return jsonify({'error': 'Slide deck not found.'}), 404
    return jsonify({'ok': True, 'deleted_id': deck_id}), 200
