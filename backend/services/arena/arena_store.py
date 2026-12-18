"""Thread-safe SQLite persistence for Side-by-Side Model Arena benchmarks."""

import datetime
import json
import os
import sqlite3
import threading
import uuid
from typing import Any, Dict, List, Optional

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_ARENA_DB = os.path.join(_BACKEND_DIR, 'data', 'mika_arena.db')


class ArenaStore:
    """Thread-safe SQLite store for arena runs, metrics, and winner votes."""

    def __init__(self, db_path: Optional[str] = None) -> None:
        self.db_path = db_path or DEFAULT_ARENA_DB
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
                    CREATE TABLE IF NOT EXISTS arena_runs (
                        id TEXT PRIMARY KEY,
                        prompt TEXT NOT NULL,
                        system_prompt TEXT NOT NULL DEFAULT '',
                        execution_mode TEXT NOT NULL DEFAULT 'sequential',
                        models_json TEXT NOT NULL,
                        results_json TEXT NOT NULL,
                        winner_model_id TEXT,
                        total_elapsed_ms INTEGER NOT NULL DEFAULT 0,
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
            'prompt': row['prompt'],
            'system_prompt': row['system_prompt'],
            'execution_mode': row['execution_mode'],
            'models': json.loads(row['models_json'] or '[]'),
            'results': json.loads(row['results_json'] or '[]'),
            'winner_model_id': row['winner_model_id'],
            'total_elapsed_ms': row['total_elapsed_ms'],
            'created_at': row['created_at'],
        }

    def save_arena_run(self, run: Dict[str, Any]) -> Dict[str, Any]:
        run_id = str(run.get('id') or f'arena_{uuid.uuid4().hex[:12]}')
        created_at = str(
            run.get('created_at')
            or datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')
        )
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    '''
                    INSERT OR REPLACE INTO arena_runs (
                        id, prompt, system_prompt, execution_mode,
                        models_json, results_json, winner_model_id, total_elapsed_ms, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ''',
                    (
                        run_id,
                        str(run.get('prompt') or ''),
                        str(run.get('system_prompt') or ''),
                        str(run.get('execution_mode') or 'sequential'),
                        json.dumps(run.get('models') or []),
                        json.dumps(run.get('results') or []),
                        run.get('winner_model_id'),
                        int(run.get('total_elapsed_ms') or 0),
                        created_at,
                    ),
                )
                conn.commit()
                row = conn.execute('SELECT * FROM arena_runs WHERE id = ?', (run_id,)).fetchone()
                return self._row_to_dict(row)
            finally:
                conn.close()

    def list_arena_runs(self, limit: int = 25) -> List[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT * FROM arena_runs ORDER BY created_at DESC LIMIT ?',
                    (max(1, min(100, int(limit))),),
                ).fetchall()
                return [self._row_to_dict(r) for r in rows]
            finally:
                conn.close()

    def get_arena_run(self, run_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT * FROM arena_runs WHERE id = ?', (run_id,)).fetchone()
                return self._row_to_dict(row) if row else None
            finally:
                conn.close()

    def set_arena_winner(self, run_id: str, winner_model_id: Optional[str]) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute(
                    'UPDATE arena_runs SET winner_model_id = ? WHERE id = ?',
                    (winner_model_id, run_id),
                )
                conn.commit()
                if cur.rowcount == 0:
                    return None
                row = conn.execute('SELECT * FROM arena_runs WHERE id = ?', (run_id,)).fetchone()
                return self._row_to_dict(row) if row else None
            finally:
                conn.close()

    def delete_arena_run(self, run_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute('DELETE FROM arena_runs WHERE id = ?', (run_id,))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()
