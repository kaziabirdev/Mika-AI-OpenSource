"""Thread-safe SQLite persistence for custom suites and evaluation history."""

import datetime
import json
import os
import sqlite3
import threading
import uuid
from typing import Any, Dict, List, Optional

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_EVALS_DB = os.path.join(_BACKEND_DIR, 'data', 'mika_evals.db')


def _now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')


class EvalStore:
    """Stores custom eval suites and benchmark runs in a single SQLite file."""

    def __init__(self, db_path: Optional[str] = None) -> None:
        self.db_path = db_path or os.environ.get('MIKA_EVALS_DB') or DEFAULT_EVALS_DB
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
                    CREATE TABLE IF NOT EXISTS eval_suites (
                        id TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        description TEXT NOT NULL DEFAULT '',
                        system_prompt TEXT NOT NULL DEFAULT '',
                        cases_json TEXT NOT NULL,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    )
                    '''
                )
                conn.execute(
                    '''
                    CREATE TABLE IF NOT EXISTS eval_runs (
                        id TEXT PRIMARY KEY,
                        suite_id TEXT NOT NULL DEFAULT '',
                        suite_name TEXT NOT NULL DEFAULT '',
                        models_json TEXT NOT NULL,
                        summary_json TEXT NOT NULL,
                        results_json TEXT NOT NULL,
                        status TEXT NOT NULL DEFAULT 'completed',
                        elapsed_ms INTEGER NOT NULL DEFAULT 0,
                        created_at TEXT NOT NULL
                    )
                    '''
                )
                conn.commit()
            finally:
                conn.close()

    @staticmethod
    def _suite_row(row: sqlite3.Row) -> Dict[str, Any]:
        return {
            'id': row['id'],
            'name': row['name'],
            'description': row['description'],
            'system_prompt': row['system_prompt'],
            'cases': json.loads(row['cases_json'] or '[]'),
            'created_at': row['created_at'],
            'updated_at': row['updated_at'],
        }

    @staticmethod
    def _run_row(row: sqlite3.Row) -> Dict[str, Any]:
        return {
            'id': row['id'],
            'suite_id': row['suite_id'],
            'suite_name': row['suite_name'],
            'models': json.loads(row['models_json'] or '[]'),
            'summary': json.loads(row['summary_json'] or '{}'),
            'results': json.loads(row['results_json'] or '[]'),
            'status': row['status'],
            'elapsed_ms': row['elapsed_ms'],
            'created_at': row['created_at'],
        }

    def save_suite(self, suite: Dict[str, Any]) -> Dict[str, Any]:
        sid = str(suite.get('id') or f'custom_{uuid.uuid4().hex[:10]}')
        timestamp = _now()
        with self._lock:
            conn = self._connect()
            try:
                existing = conn.execute('SELECT created_at FROM eval_suites WHERE id = ?', (sid,)).fetchone()
                created_at = str(existing['created_at']) if existing else timestamp
                conn.execute(
                    '''
                    INSERT OR REPLACE INTO eval_suites (
                        id, name, description, system_prompt, cases_json, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    ''',
                    (
                        sid,
                        str(suite.get('name') or ''),
                        str(suite.get('description') or ''),
                        str(suite.get('system_prompt') or ''),
                        json.dumps(suite.get('cases') or []),
                        created_at,
                        timestamp,
                    ),
                )
                conn.commit()
                row = conn.execute('SELECT * FROM eval_suites WHERE id = ?', (sid,)).fetchone()
                return self._suite_row(row)
            finally:
                conn.close()

    def get_suite(self, suite_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT * FROM eval_suites WHERE id = ?', (suite_id,)).fetchone()
                return self._suite_row(row) if row else None
            finally:
                conn.close()

    def list_suites(self, limit: int = 100) -> List[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT * FROM eval_suites ORDER BY updated_at DESC LIMIT ?',
                    (max(1, min(200, int(limit))),),
                ).fetchall()
                return [self._suite_row(r) for r in rows]
            finally:
                conn.close()

    def delete_suite(self, suite_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute('DELETE FROM eval_suites WHERE id = ?', (suite_id,))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    def save_run(self, run: Dict[str, Any]) -> Dict[str, Any]:
        rid = str(run.get('id') or f'eval_{uuid.uuid4().hex[:12]}')
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    '''
                    INSERT OR REPLACE INTO eval_runs (
                        id, suite_id, suite_name, models_json, summary_json,
                        results_json, status, elapsed_ms, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ''',
                    (
                        rid,
                        str(run.get('suite_id') or ''),
                        str(run.get('suite_name') or ''),
                        json.dumps(run.get('models') or []),
                        json.dumps(run.get('summary') or {}),
                        json.dumps(run.get('results') or []),
                        str(run.get('status') or 'completed'),
                        int(run.get('elapsed_ms') or 0),
                        str(run.get('created_at') or _now()),
                    ),
                )
                conn.commit()
                row = conn.execute('SELECT * FROM eval_runs WHERE id = ?', (rid,)).fetchone()
                return self._run_row(row)
            finally:
                conn.close()

    def get_run(self, run_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT * FROM eval_runs WHERE id = ?', (run_id,)).fetchone()
                return self._run_row(row) if row else None
            finally:
                conn.close()

    def list_runs(self, limit: int = 25) -> List[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT * FROM eval_runs ORDER BY created_at DESC LIMIT ?',
                    (max(1, min(200, int(limit))),),
                ).fetchall()
                return [self._run_row(r) for r in rows]
            finally:
                conn.close()

    def delete_run(self, run_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute('DELETE FROM eval_runs WHERE id = ?', (run_id,))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()
