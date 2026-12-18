"""Thread-safe SQLite store for Local Git & Code Reviews."""

import datetime
import json
import os
import sqlite3
import threading
import uuid
from typing import Any, Dict, List, Optional

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_GIT_REVIEWS_DB = os.path.join(_BACKEND_DIR, 'data', 'mika_git_reviews.db')


class GitReviewStore:
    """Thread-safe SQLite store for persisted code reviews."""

    def __init__(self, db_path: Optional[str] = None) -> None:
        self.db_path = db_path or os.environ.get('MIKA_GIT_REVIEWS_DB') or DEFAULT_GIT_REVIEWS_DB
        self._lock = threading.RLock()
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        os.makedirs(os.path.dirname(self.db_path), exist_ok=True)
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    '''
                    CREATE TABLE IF NOT EXISTS git_reviews (
                        id TEXT PRIMARY KEY,
                        repo_path TEXT NOT NULL,
                        branch TEXT NOT NULL,
                        scope TEXT NOT NULL,
                        risk_level TEXT NOT NULL,
                        files_changed INTEGER NOT NULL DEFAULT 0,
                        insertions INTEGER NOT NULL DEFAULT 0,
                        deletions INTEGER NOT NULL DEFAULT 0,
                        summary TEXT NOT NULL,
                        findings_json TEXT NOT NULL,
                        commit_message TEXT NOT NULL,
                        pr_description TEXT NOT NULL,
                        created_at TEXT NOT NULL
                    )
                    '''
                )
                conn.commit()
            finally:
                conn.close()

    def _row_to_dict(self, row: sqlite3.Row) -> Dict[str, Any]:
        return {
            'id': row['id'],
            'repo_path': row['repo_path'],
            'branch': row['branch'],
            'scope': row['scope'],
            'risk_level': row['risk_level'],
            'files_changed': row['files_changed'],
            'insertions': row['insertions'],
            'deletions': row['deletions'],
            'summary': row['summary'],
            'findings': json.loads(row['findings_json'] or '[]'),
            'commit_message': row['commit_message'],
            'pr_description': row['pr_description'],
            'created_at': row['created_at'],
        }

    def save_review(self, rev: Dict[str, Any]) -> Dict[str, Any]:
        rid = str(rev.get('id') or f'rev_{uuid.uuid4().hex[:12]}')
        created_at = str(
            rev.get('created_at')
            or datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')
        )
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    '''
                    INSERT OR REPLACE INTO git_reviews (
                        id, repo_path, branch, scope, risk_level,
                        files_changed, insertions, deletions,
                        summary, findings_json, commit_message, pr_description, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ''',
                    (
                        rid,
                        str(rev.get('repo_path') or ''),
                        str(rev.get('branch') or 'HEAD'),
                        str(rev.get('scope') or 'working_tree'),
                        str(rev.get('risk_level') or 'low'),
                        int(rev.get('files_changed') or 0),
                        int(rev.get('insertions') or 0),
                        int(rev.get('deletions') or 0),
                        str(rev.get('summary') or ''),
                        json.dumps(rev.get('findings') or []),
                        str(rev.get('commit_message') or ''),
                        str(rev.get('pr_description') or ''),
                        created_at,
                    ),
                )
                conn.commit()
                row = conn.execute('SELECT * FROM git_reviews WHERE id = ?', (rid,)).fetchone()
                return self._row_to_dict(row)
            finally:
                conn.close()

    def list_reviews(self, limit: int = 30) -> List[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT * FROM git_reviews ORDER BY created_at DESC LIMIT ?',
                    (max(1, min(100, int(limit))),),
                ).fetchall()
                return [self._row_to_dict(r) for r in rows]
            finally:
                conn.close()

    def get_review(self, review_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT * FROM git_reviews WHERE id = ?', (review_id,)).fetchone()
                return self._row_to_dict(row) if row else None
            finally:
                conn.close()

    def delete_review(self, review_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute('DELETE FROM git_reviews WHERE id = ?', (review_id,))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    def count_reviews(self) -> int:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT COUNT(*) AS cnt FROM git_reviews').fetchone()
                return int(row['cnt']) if row else 0
            finally:
                conn.close()
