"""REST API routes for Mika AI's 1-Click Offline Engine & Model Manager."""

from flask import Blueprint, jsonify, request

from services.engine_manager_service import (
    cancel_engine_install,
    delete_engine_weights,
    get_engines_status,
    start_engine_install,
)

engine_manager_bp = Blueprint('engine_manager', __name__)


@engine_manager_bp.route('/api/engines/status', methods=['GET'])
def engines_status():
    """Return all allowlisted offline engines, disk usage, and install progress."""
    return jsonify(get_engines_status()), 200


@engine_manager_bp.route('/api/engines/<engine_id>/install', methods=['POST'])
def engines_install(engine_id: str):
    """Start background installation for an allowlisted offline engine."""
    payload = request.get_json(silent=True) or {}
    internet_enabled = payload.get('internet_enabled', True)
    if isinstance(internet_enabled, str):
        internet_enabled = internet_enabled.strip().lower() not in ('false', '0', 'no', 'off')
    else:
        internet_enabled = bool(internet_enabled)

    result, code = start_engine_install(engine_id, internet_enabled=internet_enabled)
    if code == 404 or result is None:
        return jsonify({'error': f'Unknown offline engine: {engine_id}'}), 404
    return jsonify(result), code


@engine_manager_bp.route('/api/engines/<engine_id>/cancel', methods=['POST'])
def engines_cancel(engine_id: str):
    """Cancel an active offline engine installation."""
    result, code = cancel_engine_install(engine_id)
    if code == 404 or result is None:
        return jsonify({'error': f'Unknown offline engine: {engine_id}'}), 404
    return jsonify(result), code


@engine_manager_bp.route('/api/engines/<engine_id>', methods=['DELETE'])
def engines_delete(engine_id: str):
    """Delete local weights for an allowlisted offline engine."""
    result, code = delete_engine_weights(engine_id)
    if code == 404 or result is None:
        return jsonify({'error': f'Unknown offline engine: {engine_id}'}), 404
    return jsonify(result), code
