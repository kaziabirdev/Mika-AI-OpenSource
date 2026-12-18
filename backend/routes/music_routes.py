import sys

from flask import Blueprint, request, jsonify

from config import MUSIC_MODELS_REGISTRY, MUSIC_MODEL_DURATIONS
from services.hardware_service import evaluate_model_compatibility, get_system_hardware_profile
import services.music_service as music_svc
from services.music_service import (
    get_music_model,
    get_current_music_model_id,
    unload_music_model,
)

if sys.stdout and hasattr(sys.stdout, 'reconfigure'):
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass
if sys.stderr and hasattr(sys.stderr, 'reconfigure'):
    try:
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass

music_bp = Blueprint('music_bp', __name__)


@music_bp.route('/api/music/models', methods=['GET'])
@music_bp.route('/music/models', methods=['GET'])
def get_music_models_route():
    """Returns the Music Models Registry with hardware compatibility locks."""
    hw_profile = get_system_hardware_profile()
    enriched = []
    for m in MUSIC_MODELS_REGISTRY:
        compat = evaluate_model_compatibility(m, hw_profile)
        entry = dict(m)
        entry["compatible"] = compat["compatible"]
        entry["lock_reason"] = compat["lock_reason"]
        entry["runs_on"] = compat["runs_on"]
        enriched.append(entry)
    return jsonify({
        "models": enriched,
        "durations": MUSIC_MODEL_DURATIONS,
        "system_hardware": hw_profile,
    })


@music_bp.route('/api/music/unload', methods=['POST'])
@music_bp.route('/music/unload', methods=['POST'])
def unload_music_route():
    """Frees the active MusicGen model from memory."""
    unload_music_model(reason="manual unload requested")
    return jsonify({"status": "success", "message": "Music model unloaded."})


def execute_music_generation(data=None):
    """Backwards-compatible internal entrypoint used by the agentic media router."""
    return music_svc.generate_music(data or {})


@music_bp.route('/api/music/generate', methods=['POST'])
@music_bp.route('/generate-music', methods=['POST'])
@music_bp.route('/api/generate-music', methods=['POST'])
def generate_music():
    data = request.json or {}
    result, status_code = execute_music_generation(data)
    return jsonify(result), status_code
