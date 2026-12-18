"""REST API routes for Hyperframes-style Motion Graphics Video Engine."""

import os
from flask import Blueprint, jsonify, request, send_file

from services.motion_video_service import motion_video_service

motion_video_bp = Blueprint('motion_video_bp', __name__)


@motion_video_bp.route('/api/motion-video/status', methods=['GET'])
def api_motion_video_status():
    return jsonify(motion_video_service.get_status()), 200


@motion_video_bp.route('/api/motion-video/generate', methods=['POST'])
def api_motion_video_generate():
    data = request.get_json(silent=True) or {}
    prompt = str(data.get('prompt') or '').strip()
    scene_plan = data.get('scene_plan')
    if not prompt and not scene_plan:
        return jsonify({'error': 'prompt or scene_plan is required.'}), 400

    theme = str(data.get('theme') or 'midnight')
    aspect_ratio = str(data.get('aspect_ratio') or '16:9')
    duration_sec = data.get('duration_sec', 6.0)
    fps = data.get('fps', 24)
    model_id = data.get('model_id')
    provider = data.get('provider')
    is_cloud = bool(data.get('is_cloud', False))

    try:
        res = motion_video_service.render_motion_video(
            prompt=prompt or 'Mika AI Motion Graphics',
            theme=theme,
            aspect_ratio=aspect_ratio,
            duration_sec=duration_sec,
            fps=fps,
            scene_plan=scene_plan,
            model_id=model_id,
            provider=provider,
            is_cloud=is_cloud,
        )
        return jsonify(res), 200
    except Exception as err:
        return jsonify({'error': f'Failed to render motion video: {str(err)}'}), 500


@motion_video_bp.route('/api/motion-video/files/<path:filename>', methods=['GET'])
def api_motion_video_get_file(filename: str):
    try:
        path = motion_video_service.get_video_path(filename)
    except ValueError as err:
        return jsonify({'error': str(err)}), 400

    if not os.path.isfile(path):
        return jsonify({'error': 'Video file not found.'}), 404

    low = path.lower()
    mime = 'video/mp4' if low.endswith('.mp4') else ('image/webp' if low.endswith('.webp') else 'image/gif')
    return send_file(path, mimetype=mime)


@motion_video_bp.route('/api/motion-video/files/<path:filename>', methods=['DELETE'])
def api_motion_video_delete_file(filename: str):
    try:
        deleted = motion_video_service.delete_video(filename)
    except ValueError as err:
        return jsonify({'error': str(err)}), 400

    if not deleted:
        return jsonify({'error': 'Video file not found.'}), 404
    return jsonify({'ok': True, 'filename': filename}), 200
