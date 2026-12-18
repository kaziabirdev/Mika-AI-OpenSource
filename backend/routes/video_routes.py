import sys

from flask import Blueprint, request, jsonify

from config import (
    VIDEO_MODELS_REGISTRY,
    VIDEO_MODEL_CAPABILITIES,
    DURATIONS,
    RATIOS,
    RESOLUTIONS,
)
from services.hardware_service import evaluate_model_compatibility, get_system_hardware_profile
import services.video_service as video_svc
from services.video_service import (
    decode_frame_image,
    get_video_pipe,
    set_video_pipe,
    unload_video_pipeline,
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

video_bp = Blueprint('video_bp', __name__)


@video_bp.route('/api/video/models', methods=['GET'])
@video_bp.route('/video/models', methods=['GET'])
def get_video_models_route():
    """Returns the Video Models Registry with hardware compatibility locks."""
    hw_profile = get_system_hardware_profile()
    enriched = []
    for m in VIDEO_MODELS_REGISTRY:
        compat = evaluate_model_compatibility(m, hw_profile)
        entry = dict(m)
        entry["compatible"] = compat["compatible"]
        entry["lock_reason"] = compat["lock_reason"]
        entry["runs_on"] = compat["runs_on"]
        enriched.append(entry)
    return jsonify({"models": enriched, "system_hardware": hw_profile})


@video_bp.route('/api/video/capabilities', methods=['GET'])
@video_bp.route('/video/capabilities', methods=['GET'])
def get_video_capabilities_route():
    """Returns the Video Model Capabilities and master option lists."""
    return jsonify({
        "capabilities": VIDEO_MODEL_CAPABILITIES,
        "durations": DURATIONS,
        "ratios": RATIOS,
        "resolutions": RESOLUTIONS
    })


@video_bp.route('/api/video/unload', methods=['POST'])
@video_bp.route('/video/unload', methods=['POST'])
def unload_video_route():
    """Frees the active video pipeline from memory."""
    unload_video_pipeline(reason="manual unload requested")
    return jsonify({"status": "success", "message": "Video pipeline unloaded."})


def execute_video_generation(data=None):
    """Backwards-compatible internal entrypoint used by the agentic media router."""
    return video_svc.generate_video(data or {})


@video_bp.route('/generate-video', methods=['POST'])
@video_bp.route('/api/generate-video', methods=['POST'])
def generate_video():
    data = request.json or {}
    result, status_code = execute_video_generation(data)
    return jsonify(result), status_code
