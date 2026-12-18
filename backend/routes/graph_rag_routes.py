"""REST API routes for 100% Local GraphRAG (Knowledge Brain) workspaces."""

import os
from flask import Blueprint, jsonify, request

from services.graph_rag_service import graph_rag_service

graph_rag_bp = Blueprint('graph_rag_bp', __name__)


@graph_rag_bp.route('/api/graph/workspaces', methods=['GET'])
def api_list_workspaces():
    return jsonify({'workspaces': graph_rag_service.list_workspaces()}), 200


@graph_rag_bp.route('/api/graph/index/folder', methods=['POST'])
def api_index_folder():
    data = request.get_json(silent=True) or {}
    folder_path = str(data.get('folder_path') or '').strip()
    name = str(data.get('name') or '').strip()

    if not folder_path:
        return jsonify({'error': 'folder_path is required.'}), 400
    if not os.path.isdir(folder_path):
        return jsonify({'error': f'Folder does not exist or is not a directory: {folder_path}'}), 400

    try:
        ws = graph_rag_service.index_folder(name=name, folder_path=folder_path)
        return jsonify({'workspace': ws}), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Failed to index folder: {str(err)}'}), 500


@graph_rag_bp.route('/api/graph/index/files', methods=['POST'])
def api_index_files():
    name = str(request.form.get('name') or '').strip() or 'Uploaded Docs'
    uploaded = request.files.getlist('files')
    if not uploaded:
        return jsonify({'error': 'At least one file is required.'}), 400

    file_tuples = []
    for f in uploaded:
        if not f or not f.filename:
            continue
        raw = f.read(2 * 1024 * 1024 + 1)
        if len(raw) > 2 * 1024 * 1024:
            continue
        file_tuples.append((f.filename, raw))

    if not file_tuples:
        return jsonify({'error': 'No valid readable files were uploaded (max 2MB each).'}), 400

    try:
        ws = graph_rag_service.index_uploaded_files(name=name, files=file_tuples)
        return jsonify({'workspace': ws}), 200
    except Exception as err:
        return jsonify({'error': f'Failed to index files: {str(err)}'}), 500


@graph_rag_bp.route('/api/graph/workspaces/<workspace_id>/graph', methods=['GET'])
def api_workspace_graph(workspace_id: str):
    ws = graph_rag_service.get_workspace(workspace_id)
    if not ws:
        return jsonify({'error': 'Workspace not found.'}), 404
    try:
        max_nodes = int(request.args.get('max_nodes', 80))
    except (TypeError, ValueError):
        max_nodes = 80
    overview = graph_rag_service.get_graph_overview(workspace_id, max_nodes=max_nodes)
    return jsonify(overview), 200


@graph_rag_bp.route('/api/graph/query', methods=['POST'])
def api_query_graph():
    data = request.get_json(silent=True) or {}
    query = str(data.get('query') or '').strip()
    workspace_id = str(data.get('workspace_id') or '').strip() or None
    if not query:
        return jsonify({'error': 'query is required.'}), 400
    try:
        limit = int(data.get('limit') or 8)
    except (TypeError, ValueError):
        limit = 8
    res = graph_rag_service.query(query=query, workspace_id=workspace_id, limit=limit)
    return jsonify(res), 200


@graph_rag_bp.route('/api/graph/workspaces/<workspace_id>', methods=['DELETE'])
def api_delete_workspace(workspace_id: str):
    deleted = graph_rag_service.delete_workspace(workspace_id)
    if not deleted:
        return jsonify({'error': 'Workspace not found.'}), 404
    return jsonify({'ok': True, 'workspace_id': workspace_id}), 200
