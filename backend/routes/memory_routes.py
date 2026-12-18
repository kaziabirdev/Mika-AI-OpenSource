from flask import Blueprint, jsonify, request

from services.memory_service import memory_service

memory_bp = Blueprint('memory_bp', __name__, url_prefix='/api/memory')


@memory_bp.route('', methods=['GET'])
def list_memories():
    q = (request.args.get('q') or '').strip()
    category = (request.args.get('category') or '').strip()
    memories = memory_service.list_memories(q=q, category=category)
    return jsonify({
        'memories': memories,
        'total_count': memory_service.count_memories(),
        'memory_enabled': memory_service.is_memory_enabled(),
    }), 200


@memory_bp.route('', methods=['POST'])
def add_memory():
    data = request.get_json(force=True, silent=True) or {}
    content = str(data.get('content') or '').strip()
    category = str(data.get('category') or 'fact').strip()
    pinned = bool(data.get('pinned', False))
    importance = data.get('importance', 3)
    source_chat_id = str(data.get('source_chat_id') or '').strip()

    try:
        created = memory_service.add_memory(
            content=content,
            category=category,
            importance=importance,
            pinned=pinned,
            source_chat_id=source_chat_id,
        )
    except ValueError as ve:
        return jsonify({'error': str(ve)}), 400

    return jsonify({
        'memory': created,
        'total_count': memory_service.count_memories(),
        'memory_enabled': memory_service.is_memory_enabled(),
    }), 201


@memory_bp.route('/<int:memory_id>', methods=['PATCH'])
def update_memory(memory_id):
    data = request.get_json(force=True, silent=True) or {}
    content = data.get('content') if 'content' in data else None
    category = data.get('category') if 'category' in data else None
    importance = data.get('importance') if 'importance' in data else None
    pinned = data.get('pinned') if 'pinned' in data else None

    try:
        updated = memory_service.update_memory(
            memory_id,
            content=content,
            category=category,
            importance=importance,
            pinned=pinned,
        )
    except ValueError as ve:
        return jsonify({'error': str(ve)}), 400

    if updated is None:
        return jsonify({'error': f"Memory #{memory_id} not found."}), 404

    return jsonify({'memory': updated, 'total_count': memory_service.count_memories()}), 200


@memory_bp.route('/<int:memory_id>', methods=['DELETE'])
def delete_memory(memory_id):
    deleted = memory_service.delete_memory(memory_id)
    if not deleted:
        return jsonify({'error': f"Memory #{memory_id} not found."}), 404
    return jsonify({'deleted': True, 'id': memory_id, 'total_count': memory_service.count_memories()}), 200


@memory_bp.route('', methods=['DELETE'])
def clear_memories():
    removed = memory_service.clear_memories()
    return jsonify({'cleared': True, 'removed_count': removed, 'total_count': 0}), 200


@memory_bp.route('/toggle', methods=['POST'])
def toggle_memory():
    data = request.get_json(force=True, silent=True) or {}
    if 'enabled' in data:
        enabled = bool(data.get('enabled'))
    else:
        enabled = not memory_service.is_memory_enabled()
    new_state = memory_service.set_memory_enabled(enabled)
    return jsonify({'memory_enabled': new_state, 'total_count': memory_service.count_memories()}), 200
