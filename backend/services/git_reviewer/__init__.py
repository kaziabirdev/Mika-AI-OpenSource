"""Offline Read-Only Local Git & Code Reviewer package."""

from .git_inspector import (
    MAX_DIFF_CHARS,
    VALID_SCOPES,
    get_git_cli_info,
    inspect_git_repo,
)
from .static_scanner import scan_diff_findings
from .review_synthesizer import synthesize_git_review
from .review_store import GitReviewStore

__all__ = [
    'MAX_DIFF_CHARS',
    'VALID_SCOPES',
    'get_git_cli_info',
    'inspect_git_repo',
    'scan_diff_findings',
    'synthesize_git_review',
    'GitReviewStore',
]
