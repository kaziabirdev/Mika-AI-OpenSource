"""REST API routes for Local Read-Only SQL & CSV/DuckDB Data Analyst."""

from flask import Blueprint, jsonify, request

import services.sql_analyst_service as sql_svc

sql_analyst_bp = Blueprint('sql_analyst', __name__)


@sql_analyst_bp.route('/api/sql-analyst/status', methods=['GET'])
def sql_analyst_status():
    return jsonify(sql_svc.get_sql_analyst_status()), 200


@sql_analyst_bp.route('/api/sql-analyst/datasets', methods=['GET'])
def sql_analyst_list_datasets():
    return jsonify({
        'datasets': sql_svc.list_datasets(limit=50),
        'history': sql_svc.list_query_history(limit=25),
    }), 200


@sql_analyst_bp.route('/api/sql-analyst/datasets', methods=['POST'])
def sql_analyst_upload_dataset():
    up = request.files.get('file')
    if not up or not up.filename:
        return jsonify({'error': 'No dataset file uploaded (expected form field "file").'}), 400
    name = request.form.get('name') or None
    raw_bytes = up.read()
    try:
        ds = sql_svc.upload_dataset(raw_bytes=raw_bytes, filename=up.filename, name=name)
        return jsonify(ds), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Failed to ingest dataset: {err}'}), 500


@sql_analyst_bp.route('/api/sql-analyst/datasets/<dataset_id>', methods=['DELETE'])
def sql_analyst_delete_dataset(dataset_id: str):
    deleted = sql_svc.delete_dataset(dataset_id)
    if not deleted:
        return jsonify({'error': 'Dataset not found.'}), 404
    return jsonify({'ok': True, 'deleted_id': dataset_id}), 200


@sql_analyst_bp.route('/api/sql-analyst/ask', methods=['POST'])
def sql_analyst_ask():
    payload = request.get_json(silent=True) or {}
    dataset_id = str(payload.get('dataset_id') or '').strip()
    question = str(payload.get('question') or '').strip()
    if not dataset_id or not question:
        return jsonify({'error': 'Both dataset_id and question are required.'}), 400

    try:
        res = sql_svc.ask_dataset(
            dataset_id=dataset_id,
            question=question,
            model_id=payload.get('model_id') or None,
            provider=payload.get('provider') or None,
            is_cloud=bool(payload.get('is_cloud', False)),
        )
        if res.get('blocked_reason'):
            return jsonify(res), 400
        return jsonify(res), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'SQL analysis failed: {err}'}), 500


@sql_analyst_bp.route('/api/sql-analyst/query', methods=['POST'])
def sql_analyst_query():
    payload = request.get_json(silent=True) or {}
    dataset_id = str(payload.get('dataset_id') or '').strip()
    sql = str(payload.get('sql') or '').strip()
    if not dataset_id or not sql:
        return jsonify({'error': 'Both dataset_id and sql are required.'}), 400

    try:
        res = sql_svc.run_dataset_sql(dataset_id=dataset_id, sql=sql)
        if res.get('blocked_reason'):
            return jsonify(res), 400
        return jsonify(res), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'SQL query failed: {err}'}), 500
