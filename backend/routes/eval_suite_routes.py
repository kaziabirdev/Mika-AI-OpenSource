"""REST API routes for the Prompt & Model Evaluation Suite."""

import json

from flask import Blueprint, Response, jsonify, request, stream_with_context

import services.eval_suite_service as eval_svc

eval_suite_bp = Blueprint('eval_suite', __name__)


@eval_suite_bp.route('/api/evals/suites', methods=['GET'])
def eval_list_suites():
    return jsonify(eval_svc.list_eval_suites()), 200


@eval_suite_bp.route('/api/evals/suites', methods=['POST'])
def eval_save_suite():
    payload = request.get_json(silent=True) or {}
    try:
        saved = eval_svc.save_eval_suite(payload)
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Failed to save evaluation suite: {err}'}), 500
    return jsonify(saved), 200


@eval_suite_bp.route('/api/evals/suites/<suite_id>', methods=['DELETE'])
def eval_delete_suite(suite_id: str):
    if not eval_svc.delete_eval_suite(suite_id):
        return jsonify({'error': 'Evaluation suite not found.'}), 404
    return jsonify({'ok': True, 'deleted_id': suite_id}), 200


@eval_suite_bp.route('/api/evals/run', methods=['POST'])
def eval_run():
    payload = request.get_json(silent=True)
    try:
        gen = eval_svc.run_eval_stream(payload)
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Failed to start evaluation run: {err}'}), 500

    def event_stream():
        for event in gen:
            yield f"data: {json.dumps(event)}\n\n"

    return Response(
        stream_with_context(event_stream()),
        mimetype='text/event-stream',
        headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'},
    )


@eval_suite_bp.route('/api/evals/runs/<run_id>/cancel', methods=['POST'])
def eval_cancel_run(run_id: str):
    cancelled = eval_svc.cancel_eval_run(run_id)
    return jsonify({'ok': cancelled, 'run_id': run_id}), 200


@eval_suite_bp.route('/api/evals/runs/<run_id>', methods=['DELETE'])
def eval_delete_run(run_id: str):
    if not eval_svc.delete_eval_run(run_id):
        return jsonify({'error': 'Evaluation run not found.'}), 404
    return jsonify({'ok': True, 'deleted_id': run_id}), 200
