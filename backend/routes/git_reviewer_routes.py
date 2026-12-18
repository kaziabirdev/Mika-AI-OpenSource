"""REST API routes for Offline Read-Only Local Git & Code Reviewer."""

from flask import Blueprint, jsonify, request

import services.git_reviewer_service as git_rev_svc

git_reviewer_bp = Blueprint('git_reviewer', __name__)


@git_reviewer_bp.route('/api/git-reviewer/status', methods=['GET'])
def git_reviewer_status():
    return jsonify(git_rev_svc.get_git_reviewer_status()), 200


@git_reviewer_bp.route('/api/git-reviewer/inspect', methods=['POST'])
def git_reviewer_inspect():
    payload = request.get_json(silent=True) or {}
    repo_path = str(payload.get('repo_path') or '').strip()
    scope = str(payload.get('scope') or 'working_tree').strip()
    try:
        data = git_rev_svc.inspect_git_repo(repo_path=repo_path, scope=scope)
        return jsonify(data), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Git inspect failed: {err}'}), 500


@git_reviewer_bp.route('/api/git-reviewer/review', methods=['POST'])
def git_reviewer_review():
    payload = request.get_json(silent=True) or {}
    repo_path = str(payload.get('repo_path') or '').strip()
    scope = str(payload.get('scope') or 'working_tree').strip()
    try:
        res = git_rev_svc.review_git_changes(
            repo_path=repo_path,
            scope=scope,
            model_id=payload.get('model_id') or None,
            provider=payload.get('provider') or None,
            is_cloud=bool(payload.get('is_cloud', False)),
        )
        return jsonify(res), 200
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Git review failed: {err}'}), 500


@git_reviewer_bp.route('/api/git-reviewer/reviews', methods=['GET'])
def git_reviewer_list_reviews():
    reviews = git_rev_svc.list_git_reviews(limit=30)
    return jsonify({'reviews': reviews, 'count': len(reviews)}), 200


@git_reviewer_bp.route('/api/git-reviewer/reviews/<review_id>', methods=['DELETE'])
def git_reviewer_delete_review(review_id: str):
    deleted = git_rev_svc.delete_git_review(review_id)
    if not deleted:
        return jsonify({'error': 'Review not found.'}), 404
    return jsonify({'ok': True, 'deleted_id': review_id}), 200
