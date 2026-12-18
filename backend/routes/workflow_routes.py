"""REST API routes for Multi-Agent Workflow Studio."""

import json
from flask import Blueprint, Response, jsonify, request, stream_with_context

import services.workflow_service as workflow_svc

workflow_bp = Blueprint('workflows', __name__)


@workflow_bp.route('/api/workflows', methods=['GET'])
def workflows_list():
    return jsonify(workflow_svc.list_workflows()), 200


@workflow_bp.route('/api/workflows', methods=['POST'])
def workflows_save():
    payload = request.get_json(silent=True)
    try:
        saved = workflow_svc.save_workflow(payload)
        return jsonify(saved), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400


@workflow_bp.route('/api/workflows/<workflow_id>', methods=['DELETE'])
def workflows_delete(workflow_id: str):
    deleted = workflow_svc.delete_workflow(workflow_id)
    if not deleted:
        return jsonify({'error': 'Workflow not found.'}), 404
    return jsonify({'ok': True, 'deleted_id': workflow_id}), 200


@workflow_bp.route('/api/workflows/run', methods=['POST'])
def workflows_run():
    payload = request.get_json(silent=True) or {}
    workflow_id = payload.get('workflow_id') or None
    workflow_obj = payload.get('workflow') or None
    user_input = str(payload.get('input') or '').strip()
    internet_enabled = bool(payload.get('internet_enabled', True))
    model_id = payload.get('model_id') or None
    provider = payload.get('provider') or None
    is_cloud = bool(payload.get('is_cloud', False))
    stream = bool(payload.get('stream', False))

    if not user_input:
        return jsonify({'error': 'Workflow input is required.'}), 400

    try:
        if stream:
            gen = workflow_svc.run_workflow_stream(
                workflow_id=workflow_id,
                workflow=workflow_obj,
                user_input=user_input,
                internet_enabled=internet_enabled,
                model_id=model_id,
                provider=provider,
                is_cloud=is_cloud,
            )

            def event_stream():
                for ev in gen:
                    yield f"data: {json.dumps(ev)}\n\n"

            return Response(
                stream_with_context(event_stream()),
                mimetype='text/event-stream',
                headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'},
            )

        res = workflow_svc.run_workflow(
            workflow_id=workflow_id,
            workflow=workflow_obj,
            user_input=user_input,
            internet_enabled=internet_enabled,
            model_id=model_id,
            provider=provider,
            is_cloud=is_cloud,
        )
        return jsonify(res), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Workflow execution failed: {err}'}), 500


@workflow_bp.route('/api/workflows/runs/<run_id>/cancel', methods=['POST'])
def workflows_cancel_run(run_id: str):
    cancelled = workflow_svc.cancel_workflow_run(run_id)
    return jsonify({'ok': cancelled, 'run_id': run_id}), 200


@workflow_bp.route('/api/workflows/runs/<run_id>', methods=['DELETE'])
def workflows_delete_run(run_id: str):
    deleted = workflow_svc.delete_workflow_run(run_id)
    if not deleted:
        return jsonify({'error': 'Workflow run not found.'}), 404
    return jsonify({'ok': True, 'deleted_id': run_id}), 200
