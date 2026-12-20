"""REST API routes for cross-platform DeskDive Desktop Control (@desktop) and Floating Voice HUD."""

from flask import Blueprint, jsonify, request

import services.state_service as state_svc
from services.deskdive_manager import (
    deskdive_client,
    get_deskdive_binary_path,
    get_deskdive_status,
    install_deskdive,
)
from services.desktop_hud import (
    get_hud_status,
    start_desktop_hud,
    stop_desktop_hud,
)
from services.llm.capabilities import resolve_model_capabilities
from services.llm_service import get_current_loaded_model_id

desktop_bp = Blueprint('desktop_bp', __name__)


@desktop_bp.route('/api/desktop/status', methods=['GET'])
def desktop_status():
    return jsonify(get_deskdive_status()), 200


@desktop_bp.route('/api/desktop/install', methods=['POST'])
def desktop_install():
    try:
        result = install_deskdive()
        return jsonify(result), 200
    except Exception as exc:
        return jsonify({'ok': False, 'error': str(exc)}), 500


@desktop_bp.route('/api/desktop/stop', methods=['POST'])
def desktop_stop():
    state_svc.stop_signal = True
    stopped = deskdive_client.stop_session()
    return jsonify({'ok': True, 'stopped': stopped}), 200


# =====================================================================
# FLOATING DESKTOP VOICE HUD ROUTES
# =====================================================================
@desktop_bp.route('/api/desktop/hud/status', methods=['GET'])
def desktop_hud_status():
    return jsonify(get_hud_status()), 200


@desktop_bp.route('/api/desktop/hud/start', methods=['POST'])
def desktop_hud_start():
    result = start_desktop_hud()
    status_code = 200 if result.get('ok') else 503
    return jsonify(result), status_code


@desktop_bp.route('/api/desktop/hud/stop', methods=['POST'])
def desktop_hud_stop():
    result = stop_desktop_hud()
    return jsonify(result), 200


@desktop_bp.route('/api/desktop/hud/command', methods=['POST'])
def desktop_hud_command():
    """Accepts `{ command }` from the Floating HUD and runs the DeskDive `@desktop` Vision check + observe flow."""
    data = request.get_json(force=True, silent=True) or {}
    command = str(data.get('command') or '').strip()
    if not command:
        return jsonify({'ok': False, 'status_label': 'Empty command', 'error': 'Command is required.'}), 400

    active_model = str(data.get('model_id') or get_current_loaded_model_id() or 'phi-4').strip()
    caps = resolve_model_capabilities(active_model)
    if not caps.get('vision', False):
        return jsonify({
            'ok': False,
            'status_label': 'Switch to a Vision model first',
            'error': f"Active model '{active_model}' is text-only. Switch to a Vision model first.",
            'active_model': active_model,
        }), 400

    exe = get_deskdive_binary_path()
    if not exe:
        return jsonify({
            'ok': False,
            'status_label': 'Install DeskDive first',
            'error': 'DeskDive binary is not installed yet. Install it from @desktop first.',
        }), 503

    try:
        state_svc.stop_signal = False
        deskdive_client.start(exe)
        obs = deskdive_client.call_tool('desktop_observe', {})
        if obs.get('error'):
            return jsonify({
                'ok': False,
                'status_label': 'Observe error',
                'error': str(obs['error']),
            }), 500
        return jsonify({
            'ok': True,
            'status_label': 'Observed · Ready',
            'command': command,
            'active_model': active_model,
            'message': f"Desktop observed for command: {command}",
        }), 200
    except Exception as exc:
        return jsonify({
            'ok': False,
            'status_label': 'HUD error',
            'error': str(exc),
        }), 500
