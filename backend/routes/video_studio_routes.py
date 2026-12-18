"""REST API routes for Offline Subtitle, Video Summarizer & Auto-Dubbing Studio."""

import os
import shutil
import tempfile
from flask import Blueprint, jsonify, request, send_file

import services.video_studio_service as vs_svc
from services.audio_notes.transcriber import WhisperNotInstalledError
from services.video_studio.pipeline import validate_media_filename

video_studio_bp = Blueprint('video_studio', __name__)


@video_studio_bp.route('/api/video-studio/status', methods=['GET'])
def video_studio_status():
    return jsonify(vs_svc.get_video_studio_status()), 200


@video_studio_bp.route('/api/video-studio/process', methods=['POST'])
def video_studio_process():
    up = request.files.get('media')
    if not up or not up.filename:
        return jsonify({'error': 'No media file uploaded (expected form field "media").'}), 400

    try:
        clean_name = validate_media_filename(up.filename)
    except ValueError as err:
        return jsonify({'error': str(err)}), 400

    title = request.form.get('title') or None
    language = request.form.get('language') or None
    enable_dubbing = str(request.form.get('enable_dubbing') or '').strip().lower() in ('1', 'true', 'yes')
    target_language = str(request.form.get('target_language') or 'en').strip()
    voice = str(request.form.get('voice') or 'host_a').strip()
    model_id = request.form.get('model_id') or None
    provider = request.form.get('provider') or None
    is_cloud = str(request.form.get('is_cloud') or '').strip().lower() in ('1', 'true', 'yes')

    tmp_dir = tempfile.mkdtemp(prefix='mika_vs_up_')
    tmp_path = os.path.join(tmp_dir, clean_name)
    try:
        up.save(tmp_path)
        job = vs_svc.process_video_media(
            media_path=tmp_path,
            source_filename=clean_name,
            title=title,
            language=language,
            enable_dubbing=enable_dubbing,
            target_language=target_language,
            voice=voice,
            model_id=model_id,
            provider=provider,
            is_cloud=is_cloud,
        )
        return jsonify(job), 200
    except WhisperNotInstalledError as err:
        return jsonify({'error': str(err), 'whisper_missing': True}), 503
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Video studio processing failed: {err}'}), 500
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


@video_studio_bp.route('/api/video-studio/jobs', methods=['GET'])
def video_studio_jobs():
    jobs = vs_svc.list_video_jobs(limit=30)
    return jsonify({'jobs': jobs, 'count': len(jobs)}), 200


@video_studio_bp.route('/api/video-studio/jobs/<job_id>', methods=['GET'])
def video_studio_get_job(job_id: str):
    job = vs_svc.get_video_job(job_id)
    if not job:
        return jsonify({'error': 'Video job not found.'}), 404
    return jsonify(job), 200


@video_studio_bp.route('/api/video-studio/files/<filename>', methods=['GET'])
def video_studio_serve_file(filename: str):
    try:
        clean = vs_svc.sanitize_studio_filename(filename)
    except ValueError as err:
        return jsonify({'error': str(err)}), 400

    base_dir = getattr(vs_svc.video_studio_service.store, 'output_dir', vs_svc.VIDEO_STUDIO_DIR)
    full = os.path.join(base_dir, clean)
    if not os.path.isfile(full):
        return jsonify({'error': 'File not found.'}), 404

    ext = os.path.splitext(clean)[1].lower()
    mime_map = {
        '.srt': 'text/plain; charset=utf-8',
        '.vtt': 'text/vtt; charset=utf-8',
        '.mp4': 'video/mp4',
        '.mp3': 'audio/mpeg',
        '.wav': 'audio/wav',
    }
    return send_file(full, mimetype=mime_map.get(ext, 'application/octet-stream'))


@video_studio_bp.route('/api/video-studio/jobs/<job_id>', methods=['DELETE'])
def video_studio_delete_job(job_id: str):
    deleted = vs_svc.delete_video_job(job_id)
    if not deleted:
        return jsonify({'error': 'Video job not found.'}), 404
    return jsonify({'ok': True, 'deleted_id': job_id}), 200
