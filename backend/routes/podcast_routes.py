"""REST API routes for Offline Kokoro-82M Neural Voice & AI Podcast Studio."""

import os
from flask import Blueprint, jsonify, request, send_file

import services.podcast_service as podcast_svc
from services.graph_rag.doc_extractor import extract_text_from_bytes

podcast_bp = Blueprint('podcast', __name__)


@podcast_bp.route('/api/podcast/status', methods=['GET'])
def podcast_status():
    return jsonify(podcast_svc.get_podcast_status()), 200


@podcast_bp.route('/api/podcast/generate', methods=['POST'])
def podcast_generate():
    title = None
    source_text = ''
    workspace_id = None
    source_type = 'text'
    style = 'deep_dive'
    length = 'short'
    model_id = None
    provider = None
    is_cloud = False

    if request.content_type and 'multipart/form-data' in request.content_type:
        title = request.form.get('title') or None
        source_text = str(request.form.get('source_text') or '').strip()
        workspace_id = request.form.get('workspace_id') or None
        style = str(request.form.get('style') or 'deep_dive').strip()
        length = str(request.form.get('length') or 'short').strip()
        model_id = request.form.get('model_id') or None
        provider = request.form.get('provider') or None
        is_cloud = str(request.form.get('is_cloud') or '').strip().lower() in ('1', 'true', 'yes')

        up = request.files.get('file')
        if up and up.filename:
            raw_bytes = up.read()
            extracted = extract_text_from_bytes(up.filename, raw_bytes)
            if extracted.strip():
                source_text = extracted.strip()
                source_type = 'document'
                if not title:
                    title = os.path.splitext(os.path.basename(up.filename))[0]
    else:
        payload = request.get_json(silent=True) or {}
        title = payload.get('title') or None
        source_text = str(payload.get('source_text') or '').strip()
        workspace_id = payload.get('workspace_id') or None
        style = str(payload.get('style') or 'deep_dive').strip()
        length = str(payload.get('length') or 'short').strip()
        model_id = payload.get('model_id') or None
        provider = payload.get('provider') or None
        is_cloud = bool(payload.get('is_cloud', False))

    try:
        ep = podcast_svc.generate_podcast_episode(
            source_text=source_text,
            title=title,
            workspace_id=workspace_id,
            source_type=source_type,
            style=style,
            length=length,
            model_id=model_id,
            provider=provider,
            is_cloud=is_cloud,
        )
        return jsonify(ep), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Podcast generation failed: {err}'}), 500


@podcast_bp.route('/api/podcast/episodes', methods=['GET'])
def podcast_episodes():
    episodes = podcast_svc.list_podcast_episodes(limit=50)
    return jsonify({'episodes': episodes, 'count': len(episodes)}), 200


@podcast_bp.route('/api/podcast/audio/<filename>', methods=['GET'])
def podcast_serve_audio(filename: str):
    try:
        clean = podcast_svc.sanitize_podcast_filename(filename)
    except ValueError as err:
        return jsonify({'error': str(err)}), 400

    base_dir = getattr(podcast_svc.podcast_service, 'podcasts_dir', podcast_svc.PODCASTS_DIR)
    full = os.path.join(base_dir, clean)
    if not os.path.isfile(full):
        return jsonify({'error': 'Podcast audio file not found.'}), 404

    mimetype = 'audio/mpeg' if clean.lower().endswith('.mp3') else 'audio/wav'
    return send_file(full, mimetype=mimetype)


@podcast_bp.route('/api/podcast/episodes/<episode_id>', methods=['DELETE'])
def podcast_delete_episode(episode_id: str):
    deleted = podcast_svc.delete_podcast_episode(episode_id)
    if not deleted:
        return jsonify({'error': 'Episode not found.'}), 404
    return jsonify({'ok': True, 'deleted_id': episode_id}), 200
