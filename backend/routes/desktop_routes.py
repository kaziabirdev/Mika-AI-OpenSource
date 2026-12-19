"""REST API routes for cross-platform DeskDive Desktop Control (@desktop)."""

from flask import Blueprint, jsonify

import services.state_service as state_svc
from services.deskdive_manager import (
    deskdive_client,
    get_deskdive_status,
    install_deskdive,
)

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
