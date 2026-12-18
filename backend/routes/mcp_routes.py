from flask import Blueprint, jsonify, request

from services.mcp_service import mcp_manager

mcp_bp = Blueprint('mcp_bp', __name__, url_prefix='/api/mcp')


def _is_internet_enabled(data=None) -> bool:
    if not isinstance(data, dict):
        return True
    raw = data.get('internet_enabled') if 'internet_enabled' in data else data.get('internetEnabled')
    if raw is False:
        return False
    if isinstance(raw, str) and raw.strip().lower() in ('false', '0', 'no', 'off'):
        return False
    return True


@mcp_bp.route('/servers', methods=['GET'])
def list_mcp_servers():
    return jsonify({'servers': mcp_manager.list_servers()}), 200


@mcp_bp.route('/servers', methods=['POST'])
def add_mcp_servers():
    data = request.get_json(force=True, silent=True)
    if data is None:
        return jsonify({'error': 'Invalid JSON payload.'}), 400
    internet_enabled = _is_internet_enabled(data if isinstance(data, dict) else {})
    try:
        added = mcp_manager.add_servers_from_payload(data, internet_enabled=internet_enabled)
    except ValueError as ve:
        return jsonify({'error': str(ve)}), 400
    except Exception as exc:
        return jsonify({'error': f'Failed to add MCP server: {exc}'}), 400

    return jsonify({
        'added': added,
        'server': added[0] if len(added) == 1 else None,
        'servers': mcp_manager.list_servers(),
    }), 201


@mcp_bp.route('/servers/<server_id>/toggle', methods=['POST'])
def toggle_mcp_server(server_id):
    data = request.get_json(force=True, silent=True) or {}
    enabled = data.get('enabled') if 'enabled' in data else None
    internet_enabled = _is_internet_enabled(data)
    updated = mcp_manager.toggle_server(server_id, enabled=enabled, internet_enabled=internet_enabled)
    if updated is None:
        return jsonify({'error': f"MCP server '{server_id}' not found."}), 404
    return jsonify({'server': updated, 'servers': mcp_manager.list_servers()}), 200


@mcp_bp.route('/servers/<server_id>/refresh', methods=['POST'])
def refresh_mcp_server(server_id):
    data = request.get_json(force=True, silent=True) or {}
    internet_enabled = _is_internet_enabled(data)
    updated = mcp_manager.refresh_server(server_id, internet_enabled=internet_enabled)
    if updated is None:
        return jsonify({'error': f"MCP server '{server_id}' not found."}), 404
    return jsonify({'server': updated, 'servers': mcp_manager.list_servers()}), 200


@mcp_bp.route('/servers/<server_id>', methods=['DELETE'])
def delete_mcp_server(server_id):
    deleted = mcp_manager.delete_server(server_id)
    if not deleted:
        return jsonify({'error': f"MCP server '{server_id}' not found."}), 404
    return jsonify({'deleted': True, 'id': server_id, 'servers': mcp_manager.list_servers()}), 200
