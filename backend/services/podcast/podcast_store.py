"""Thread-safe SQLite store for generated AI podcast episodes."""

import datetime
import json
import os
import sqlite3
import threading
import uuid
from typing import Any, Dict, List, Optional

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_PODCASTS_DB = os.path.join(_BACKEND_DIR, 'data', 'mika_podcasts.db')


class PodcastStore:
    """Thread-safe SQLite persistence for AI podcast episodes and scripts."""

    def __init__(self, db_path: Optional[str] = None) -> None:
        self.db_path = db_path or DEFAULT_PODCASTS_DB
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
                    CREATE TABLE IF NOT EXISTS episodes (
                        id TEXT PRIMARY KEY,
                        title TEXT NOT NULL,
                        source_type TEXT NOT NULL,
                        style TEXT NOT NULL,
                        duration_sec REAL NOT NULL DEFAULT 0,
                        audio_filename TEXT NOT NULL,
                        audio_format TEXT NOT NULL,
                        tts_engine TEXT NOT NULL,
                        script_json TEXT NOT NULL,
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
            'title': row['title'],
            'source_type': row['source_type'],
            'style': row['style'],
            'duration_sec': row['duration_sec'],
            'audio_filename': row['audio_filename'],
            'audio_format': row['audio_format'],
            'audio_url': f"/api/podcast/audio/{row['audio_filename']}",
            'tts_engine': row['tts_engine'],
            'dialogue': json.loads(row['script_json'] or '[]'),
            'created_at': row['created_at'],
        }

    def save_episode(self, ep: Dict[str, Any]) -> Dict[str, Any]:
        ep_id = str(ep.get('id') or f'ep_{uuid.uuid4().hex[:12]}')
        created_at = str(
            ep.get('created_at')
            or datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')
        )
        title = str(ep.get('title') or 'AI Audio Overview')
        source_type = str(ep.get('source_type') or 'text')
        style = str(ep.get('style') or 'deep_dive')
        duration_sec = float(ep.get('duration_sec') or 0.0)
        audio_filename = str(ep.get('audio_filename') or '')
        audio_format = str(ep.get('audio_format') or 'mp3')
        tts_engine = str(ep.get('tts_engine') or 'tone_fallback')
        dialogue = ep.get('dialogue') or []

        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    '''
                    INSERT OR REPLACE INTO episodes (
                        id, title, source_type, style, duration_sec,
                        audio_filename, audio_format, tts_engine, script_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ''',
                    (
                        ep_id, title, source_type, style, duration_sec,
                        audio_filename, audio_format, tts_engine, json.dumps(dialogue), created_at,
                    ),
                )
                conn.commit()
            finally:
                conn.close()

        return {
            'id': ep_id,
            'title': title,
            'source_type': source_type,
            'style': style,
            'duration_sec': duration_sec,
            'audio_filename': audio_filename,
            'audio_format': audio_format,
            'audio_url': f'/api/podcast/audio/{audio_filename}',
            'tts_engine': tts_engine,
            'dialogue': dialogue,
            'created_at': created_at,
        }

    def list_episodes(self, limit: int = 50) -> List[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT * FROM episodes ORDER BY created_at DESC LIMIT ?',
                    (max(1, min(200, int(limit))),),
                ).fetchall()
                return [self._row_to_dict(r) for r in rows]
            finally:
                conn.close()

    def get_episode(self, episode_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT * FROM episodes WHERE id = ?', (episode_id,)).fetchone()
                return self._row_to_dict(row) if row else None
            finally:
                conn.close()

    def delete_episode(self, episode_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT * FROM episodes WHERE id = ?', (episode_id,)).fetchone()
                if not row:
                    return None
                ep = self._row_to_dict(row)
                conn.execute('DELETE FROM episodes WHERE id = ?', (episode_id,))
                conn.commit()
                return ep
            finally:
                conn.close()

    def count_episodes(self) -> int:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT COUNT(*) AS cnt FROM episodes').fetchone()
                return int(row['cnt']) if row else 0
            finally:
                conn.close()
