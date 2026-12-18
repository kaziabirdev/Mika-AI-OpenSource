"""REST API routes for 100% Offline Audio & Meeting Notes."""

import os
import shutil
import tempfile
from flask import Blueprint, jsonify, request

import services.audio_notes_service as audio_notes_svc
from services.audio_notes.audio_prep import MAX_AUDIO_FILE_BYTES, validate_audio_upload
from services.audio_notes.transcriber import WhisperNotInstalledError

audio_notes_bp = Blueprint('audio_notes', __name__)


@audio_notes_bp.route('/api/audio-notes/status', methods=['GET'])
def audio_notes_status():
    return jsonify(audio_notes_svc.get_audio_engine_status()), 200


@audio_notes_bp.route('/api/audio-notes/transcribe', methods=['POST'])
def audio_notes_transcribe():
    if 'audio' not in request.files:
        return jsonify({'error': 'No audio file uploaded (expected form field "audio").'}), 400

    file_obj = request.files['audio']
    raw_filename = file_obj.filename or ''
    if not raw_filename.strip():
        return jsonify({'error': 'Uploaded audio filename is empty.'}), 400

    try:
        clean_name, _ = validate_audio_upload(raw_filename)
    except ValueError as err:
        return jsonify({'error': str(err)}), 400

    title = request.form.get('title') or None
    language = request.form.get('language') or None
    model_id = request.form.get('model_id') or None
    provider = request.form.get('provider') or None
    is_cloud = str(request.form.get('is_cloud') or '').strip().lower() in ('1', 'true', 'yes')

    tmp_dir = tempfile.mkdtemp(prefix='mika_audio_upload_')
    tmp_path = os.path.join(tmp_dir, clean_name)
    try:
        file_obj.save(tmp_path)
        size_bytes = os.path.getsize(tmp_path)
        validate_audio_upload(clean_name, size_bytes=size_bytes)
        if size_bytes > MAX_AUDIO_FILE_BYTES:
            return jsonify({'error': 'Audio file exceeds the 100 MB limit.'}), 400

        note = audio_notes_svc.transcribe_and_summarize(
            audio_path=tmp_path,
            source_filename=clean_name,
            title=title,
            language=language,
            model_id=model_id,
            provider=provider,
            is_cloud=is_cloud,
        )
        return jsonify(note), 200
    except WhisperNotInstalledError as err:
        return jsonify({'error': str(err), 'whisper_missing': True}), 503
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Audio transcription failed: {err}'}), 500
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


@audio_notes_bp.route('/api/audio-notes', methods=['GET'])
def audio_notes_list():
    query = str(request.args.get('q') or '').strip()
    if query:
        notes = audio_notes_svc.search_notes(query, limit=30)
    else:
        notes = audio_notes_svc.list_notes(limit=50)
    return jsonify({'notes': notes, 'count': len(notes)}), 200


@audio_notes_bp.route('/api/audio-notes/<note_id>', methods=['GET'])
def audio_notes_get(note_id: str):
    note = audio_notes_svc.get_note(note_id)
    if not note:
        return jsonify({'error': 'Note not found.'}), 404
    return jsonify(note), 200


@audio_notes_bp.route('/api/audio-notes/<note_id>', methods=['DELETE'])
def audio_notes_delete(note_id: str):
    deleted = audio_notes_svc.delete_note(note_id)
    if not deleted:
        return jsonify({'error': 'Note not found.'}), 404
    return jsonify({'ok': True, 'deleted_id': note_id}), 200
