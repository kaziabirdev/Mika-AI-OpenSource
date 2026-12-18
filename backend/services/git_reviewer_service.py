"""Facade for Offline Read-Only Local Git & Code Reviewer."""

import time
from typing import Any, Callable, Dict, List, Optional

from services.git_reviewer.git_inspector import (
    get_git_cli_info,
    inspect_git_repo as _inspect_repo,
)
from services.git_reviewer.review_store import GitReviewStore
from services.git_reviewer.review_synthesizer import synthesize_git_review


class GitReviewerService:
    def __init__(self, db_path: Optional[str] = None) -> None:
        self.store = GitReviewStore(db_path=db_path)

    def get_status(self) -> Dict[str, Any]:
        cli = get_git_cli_info()
        return {
            'git_available': cli['git_available'],
            'git_version': cli['git_version'],
            'ready': cli['git_available'],
            'reviews_count': self.store.count_reviews(),
        }

    get_git_reviewer_status = get_status

    def inspect_repo(self, repo_path: str, scope: str = 'working_tree') -> Dict[str, Any]:
        return _inspect_repo(repo_path=repo_path, scope=scope)

    def review_changes(
        self,
        repo_path: str,
        scope: str = 'working_tree',
        model_id: Optional[str] = None,
        provider: Optional[str] = None,
        is_cloud: bool = False,
        llm_fn: Optional[Callable[[List[Dict[str, str]]], str]] = None,
    ) -> Dict[str, Any]:
        t0 = time.monotonic()
        insp = self.inspect_repo(repo_path=repo_path, scope=scope)
        synth = synthesize_git_review(
            inspect_data=insp,
            model_id=model_id,
            provider=provider,
            is_cloud=is_cloud,
            llm_fn=llm_fn,
        )
        saved = self.store.save_review({
            'repo_path': insp['repo_path'],
            'branch': insp['branch'],
            'scope': insp['scope'],
            'risk_level': synth['risk_level'],
            'files_changed': insp['files_changed'],
            'insertions': insp['insertions'],
            'deletions': insp['deletions'],
            'summary': synth['summary'],
            'findings': synth['findings'],
            'commit_message': synth['commit_message'],
            'pr_description': synth['pr_description'],
        })
        saved['approval_recommendation'] = synth['approval_recommendation']
        saved['stats'] = {
            'files_changed': insp['files_changed'],
            'insertions': insp['insertions'],
            'deletions': insp['deletions'],
            'files': insp['files'],
        }
        saved['elapsed_ms'] = int((time.monotonic() - t0) * 1000)
        return saved

    def list_reviews(self, limit: int = 30) -> List[Dict[str, Any]]:
        return self.store.list_reviews(limit=limit)

    def get_review(self, review_id: str) -> Optional[Dict[str, Any]]:
        return self.store.get_review(review_id)

    def delete_review(self, review_id: str) -> bool:
        return self.store.delete_review(review_id)


git_reviewer_service = GitReviewerService()


def get_git_reviewer_status() -> Dict[str, Any]:
    return git_reviewer_service.get_status()


def inspect_git_repo(repo_path: str, scope: str = 'working_tree') -> Dict[str, Any]:
    return git_reviewer_service.inspect_repo(repo_path=repo_path, scope=scope)


def review_git_changes(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return git_reviewer_service.review_changes(*args, **kwargs)


def list_git_reviews(limit: int = 30) -> List[Dict[str, Any]]:
    return git_reviewer_service.list_reviews(limit=limit)


def get_git_review(review_id: str) -> Optional[Dict[str, Any]]:
    return git_reviewer_service.get_review(review_id)


def delete_git_review(review_id: str) -> bool:
    return git_reviewer_service.delete_review(review_id)


__all__ = [
    'GitReviewerService',
    'git_reviewer_service',
    'get_git_reviewer_status',
    'inspect_git_repo',
    'review_git_changes',
    'list_git_reviews',
    'get_git_review',
    'delete_git_review',
]
