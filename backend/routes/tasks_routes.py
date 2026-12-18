import datetime
from flask import Blueprint, jsonify, request

from services.scheduler_service import (
    create_task,
    delete_task,
    is_scheduler_running,
    list_tasks,
    trigger_task_now,
    update_task,
)

tasks_bp = Blueprint('tasks_bp', __name__)


@tasks_bp.route('/api/tasks', methods=['GET'])
def get_tasks():
    return jsonify({
        'tasks': list_tasks(),
        'scheduler_running': is_scheduler_running(),
        'server_time': datetime.datetime.now().isoformat(),
    })


@tasks_bp.route('/api/tasks', methods=['POST'])
def post_task():
    data = request.get_json(force=True, silent=True) or {}
    name = str(data.get('name') or '').strip()
    prompt = str(data.get('prompt') or '').strip()
    if not name or not prompt:
        return jsonify({'error': 'Both task name and prompt are required.'}), 400

    task = create_task(data)
    return jsonify({'task': task}), 201


@tasks_bp.route('/api/tasks/<task_id>', methods=['PUT'])
def put_task(task_id):
    data = request.get_json(force=True, silent=True) or {}
    task = update_task(task_id, data)
    if task is None:
        return jsonify({'error': 'Task not found.'}), 404
    return jsonify({'task': task}), 200


@tasks_bp.route('/api/tasks/<task_id>', methods=['DELETE'])
def remove_task(task_id):
    deleted = delete_task(task_id)
    if not deleted:
        return jsonify({'error': 'Task not found.'}), 404
    return jsonify({'deleted': True, 'id': task_id}), 200


@tasks_bp.route('/api/tasks/<task_id>/run', methods=['POST'])
def run_task_now(task_id):
    task = trigger_task_now(task_id)
    if task is None:
        return jsonify({'error': 'Task not found.'}), 404
    return jsonify({'task': task}), 202
