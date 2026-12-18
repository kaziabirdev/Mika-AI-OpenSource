"""Thread-safe SQLite persistence for custom multi-agent workflows and run history."""

import datetime
import json
import os
import sqlite3
import threading
import uuid
from typing import Any, Dict, List, Optional

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_WORKFLOWS_DB = os.path.join(_BACKEND_DIR, 'data', 'mika_workflows.db')


def _utc_now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')


class WorkflowStore:
    """Thread-safe SQLite store for custom crews and workflow run logs."""

    def __init__(self, db_path: Optional[str] = None) -> None:
        self.db_path = db_path or DEFAULT_WORKFLOWS_DB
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
                    CREATE TABLE IF NOT EXISTS workflows (
                        id TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        description TEXT NOT NULL DEFAULT '',
                        steps_json TEXT NOT NULL,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    )
                    '''
                )
                conn.execute(
                    '''
                    CREATE TABLE IF NOT EXISTS workflow_runs (
                        id TEXT PRIMARY KEY,
                        workflow_id TEXT NOT NULL,
                        workflow_name TEXT NOT NULL,
                        user_input TEXT NOT NULL,
                        status TEXT NOT NULL,
                        step_results_json TEXT NOT NULL,
                        final_output TEXT NOT NULL DEFAULT '',
                        elapsed_ms INTEGER NOT NULL DEFAULT 0,
                        created_at TEXT NOT NULL
                    )
                    '''
                )
                conn.commit()
            finally:
                conn.close()

    def _wf_row_to_dict(self, row: sqlite3.Row) -> Dict[str, Any]:
        steps = json.loads(row['steps_json'] or '[]')
        return {
            'id': row['id'],
            'name': row['name'],
            'description': row['description'],
            'is_template': False,
            'offline_capable': all(s.get('tool') != 'web_markdown' for s in steps),
            'steps': steps,
            'created_at': row['created_at'],
            'updated_at': row['updated_at'],
        }

    def _run_row_to_dict(self, row: sqlite3.Row) -> Dict[str, Any]:
        return {
            'id': row['id'],
            'workflow_id': row['workflow_id'],
            'workflow_name': row['workflow_name'],
            'user_input': row['user_input'],
            'status': row['status'],
            'step_results': json.loads(row['step_results_json'] or '[]'),
            'final_output': row['final_output'],
            'elapsed_ms': row['elapsed_ms'],
            'created_at': row['created_at'],
        }

    def save_workflow(self, wf: Dict[str, Any]) -> Dict[str, Any]:
        now = _utc_now_iso()
        wf_id = str(wf['id'])
        with self._lock:
            conn = self._connect()
            try:
                existing = conn.execute('SELECT created_at FROM workflows WHERE id = ?', (wf_id,)).fetchone()
                created_at = existing['created_at'] if existing else now
                conn.execute(
                    '''
                    INSERT OR REPLACE INTO workflows (id, name, description, steps_json, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ''',
                    (wf_id, wf['name'], wf.get('description', ''), json.dumps(wf['steps']), created_at, now),
                )
                conn.commit()
                row = conn.execute('SELECT * FROM workflows WHERE id = ?', (wf_id,)).fetchone()
                return self._wf_row_to_dict(row)
            finally:
                conn.close()

    def list_workflows(self, limit: int = 100) -> List[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT * FROM workflows ORDER BY updated_at DESC LIMIT ?',
                    (max(1, min(200, int(limit))),),
                ).fetchall()
                return [self._wf_row_to_dict(r) for r in rows]
            finally:
                conn.close()

    def get_workflow(self, workflow_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT * FROM workflows WHERE id = ?', (workflow_id,)).fetchone()
                return self._wf_row_to_dict(row) if row else None
            finally:
                conn.close()

    def delete_workflow(self, workflow_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute('DELETE FROM workflows WHERE id = ?', (workflow_id,))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    def save_run(self, run: Dict[str, Any]) -> Dict[str, Any]:
        run_id = str(run.get('id') or f'run_{uuid.uuid4().hex[:12]}')
        created_at = str(run.get('created_at') or _utc_now_iso())
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    '''
                    INSERT OR REPLACE INTO workflow_runs (
                        id, workflow_id, workflow_name, user_input, status,
                        step_results_json, final_output, elapsed_ms, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ''',
                    (
                        run_id,
                        str(run.get('workflow_id') or ''),
                        str(run.get('workflow_name') or ''),
                        str(run.get('user_input') or ''),
                        str(run.get('status') or 'completed'),
                        json.dumps(run.get('step_results') or []),
                        str(run.get('final_output') or ''),
                        int(run.get('elapsed_ms') or 0),
                        created_at,
                    ),
                )
                conn.commit()
                row = conn.execute('SELECT * FROM workflow_runs WHERE id = ?', (run_id,)).fetchone()
                return self._run_row_to_dict(row)
            finally:
                conn.close()

    def list_runs(self, limit: int = 25) -> List[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT * FROM workflow_runs ORDER BY created_at DESC LIMIT ?',
                    (max(1, min(100, int(limit))),),
                ).fetchall()
                return [self._run_row_to_dict(r) for r in rows]
            finally:
                conn.close()

    def delete_run(self, run_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute('DELETE FROM workflow_runs WHERE id = ?', (run_id,))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()
