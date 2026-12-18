"""REST API routes for Crash-Proof Sequential Side-by-Side Model Arena."""

import json
from flask import Blueprint, Response, jsonify, request, stream_with_context

import services.arena_service as arena_svc

arena_bp = Blueprint('arena', __name__)


@arena_bp.route('/api/arena/runs', methods=['GET'])
def arena_list_runs():
    runs = arena_svc.list_arena_runs(limit=25)
    return jsonify({'runs': runs, 'count': len(runs)}), 200


@arena_bp.route('/api/arena/run', methods=['POST'])
def arena_run():
    payload = request.get_json(silent=True)
    try:
        gen = arena_svc.run_arena_stream(payload)
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Failed to start Arena run: {err}'}), 500

    def event_stream():
        for ev in gen:
            yield f"data: {json.dumps(ev)}\n\n"

    return Response(
        stream_with_context(event_stream()),
        mimetype='text/event-stream',
        headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'},
    )


@arena_bp.route('/api/arena/runs/<run_id>/cancel', methods=['POST'])
def arena_cancel_run(run_id: str):
    cancelled = arena_svc.cancel_arena_run(run_id)
    return jsonify({'ok': cancelled, 'run_id': run_id}), 200


@arena_bp.route('/api/arena/runs/<run_id>/winner', methods=['PATCH'])
def arena_set_winner(run_id: str):
    payload = request.get_json(silent=True) or {}
    winner_id = payload.get('winner_model_id')
    updated = arena_svc.set_arena_winner(run_id, winner_id)
    if not updated:
        return jsonify({'error': 'Arena run not found.'}), 404
    return jsonify(updated), 200


@arena_bp.route('/api/arena/runs/<run_id>', methods=['DELETE'])
def arena_delete_run(run_id: str):
    deleted = arena_svc.delete_arena_run(run_id)
    if not deleted:
        return jsonify({'error': 'Arena run not found.'}), 404
    return jsonify({'ok': True, 'deleted_id': run_id}), 200
