"""Thread-safe SQLite + FTS5 persistent store for offline audio & meeting notes."""

import datetime
import json
import os
import re
import sqlite3
import threading
import uuid
from typing import Any, Dict, List, Optional

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_AUDIO_NOTES_DB = os.path.join(_BACKEND_DIR, 'data', 'mika_audio_notes.db')


def _safe_fts_query(query: str) -> str:
    tokens = re.findall(r'[A-Za-z0-9_]+', str(query or '').strip())
    if not tokens:
        return ''
    return ' OR '.join(f'{t}*' for t in tokens[:8])


class AudioNotesStore:
    """Thread-safe SQLite + FTS5 persistence for meeting transcripts and notes."""

    def __init__(self, db_path: Optional[str] = None) -> None:
        self.db_path = db_path or DEFAULT_AUDIO_NOTES_DB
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
                    CREATE TABLE IF NOT EXISTS meeting_notes (
                        id TEXT PRIMARY KEY,
                        title TEXT NOT NULL,
                        source_filename TEXT NOT NULL,
                        language TEXT NOT NULL,
                        duration_sec REAL NOT NULL DEFAULT 0,
                        engine TEXT NOT NULL,
                        transcript TEXT NOT NULL,
                        segments_json TEXT NOT NULL,
                        summary TEXT NOT NULL,
                        key_points_json TEXT NOT NULL,
                        action_items_json TEXT NOT NULL,
                        decisions_json TEXT NOT NULL,
                        created_at TEXT NOT NULL
                    )
                    '''
                )
                conn.execute(
                    '''
                    CREATE VIRTUAL TABLE IF NOT EXISTS meeting_notes_fts USING fts5(
                        note_id UNINDEXED,
                        title,
                        summary,
                        transcript,
                        key_points,
                        action_items,
                        decisions
                    )
                    '''
                )
                conn.commit()
            finally:
                conn.close()

    def _row_to_dict(self, row: sqlite3.Row, include_segments: bool = True) -> Dict[str, Any]:
        item: Dict[str, Any] = {
            'id': row['id'],
            'title': row['title'],
            'source_filename': row['source_filename'],
            'language': row['language'],
            'duration_sec': row['duration_sec'],
            'engine': row['engine'],
            'transcript': row['transcript'],
            'summary': row['summary'],
            'key_points': json.loads(row['key_points_json'] or '[]'),
            'action_items': json.loads(row['action_items_json'] or '[]'),
            'decisions': json.loads(row['decisions_json'] or '[]'),
            'created_at': row['created_at'],
        }
        if include_segments:
            item['segments'] = json.loads(row['segments_json'] or '[]')
        return item

    def save_note(self, note: Dict[str, Any]) -> Dict[str, Any]:
        note_id = str(note.get('id') or f'note_{uuid.uuid4().hex[:12]}')
        created_at = str(note.get('created_at') or datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z'))
        title = str(note.get('title') or 'Audio & Meeting Notes')
        source_filename = str(note.get('source_filename') or 'recording.wav')
        language = str(note.get('language') or 'en')
        duration_sec = float(note.get('duration_sec') or 0.0)
        engine = str(note.get('engine') or 'unknown')
        transcript = str(note.get('transcript') or '')
        segments = note.get('segments') or []
        summary = str(note.get('summary') or '')
        key_points = note.get('key_points') or []
        action_items = note.get('action_items') or []
        decisions = note.get('decisions') or []

        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    '''
                    INSERT OR REPLACE INTO meeting_notes (
                        id, title, source_filename, language, duration_sec, engine,
                        transcript, segments_json, summary, key_points_json,
                        action_items_json, decisions_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ''',
                    (
                        note_id, title, source_filename, language, duration_sec, engine,
                        transcript, json.dumps(segments), summary, json.dumps(key_points),
                        json.dumps(action_items), json.dumps(decisions), created_at,
                    ),
                )
                conn.execute('DELETE FROM meeting_notes_fts WHERE note_id = ?', (note_id,))
                conn.execute(
                    '''
                    INSERT INTO meeting_notes_fts (
                        note_id, title, summary, transcript, key_points, action_items, decisions
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    ''',
                    (
                        note_id,
                        title,
                        summary,
                        transcript,
                        ' '.join(str(x) for x in key_points),
                        ' '.join(str(x) for x in action_items),
                        ' '.join(str(x) for x in decisions),
                    ),
                )
                conn.commit()
            finally:
                conn.close()

        return {
            'id': note_id,
            'title': title,
            'source_filename': source_filename,
            'language': language,
            'duration_sec': duration_sec,
            'engine': engine,
            'transcript': transcript,
            'segments': segments,
            'summary': summary,
            'key_points': key_points,
            'action_items': action_items,
            'decisions': decisions,
            'created_at': created_at,
        }

    def list_notes(self, limit: int = 50) -> List[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT * FROM meeting_notes ORDER BY created_at DESC LIMIT ?',
                    (max(1, min(200, int(limit))),),
                ).fetchall()
                return [self._row_to_dict(r, include_segments=True) for r in rows]
            finally:
                conn.close()

    def get_note(self, note_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT * FROM meeting_notes WHERE id = ?', (note_id,)).fetchone()
                return self._row_to_dict(row, include_segments=True) if row else None
            finally:
                conn.close()

    def search_notes(self, query: str, limit: int = 20) -> List[Dict[str, Any]]:
        q_clean = str(query or '').strip()
        if not q_clean:
            return self.list_notes(limit=limit)
        fts_q = _safe_fts_query(q_clean)
        lim = max(1, min(100, int(limit)))

        with self._lock:
            conn = self._connect()
            try:
                rows: List[sqlite3.Row] = []
                if fts_q:
                    try:
                        rows = conn.execute(
                            '''
                            SELECT m.* FROM meeting_notes_fts f
                            JOIN meeting_notes m ON m.id = f.note_id
                            WHERE meeting_notes_fts MATCH ?
                            ORDER BY bm25(meeting_notes_fts), m.created_at DESC
                            LIMIT ?
                            ''',
                            (fts_q, lim),
                        ).fetchall()
                    except sqlite3.OperationalError:
                        rows = []

                if not rows:
                    like = f'%{q_clean}%'
                    rows = conn.execute(
                        '''
                        SELECT * FROM meeting_notes
                        WHERE title LIKE ? OR summary LIKE ? OR transcript LIKE ?
                           OR action_items_json LIKE ? OR key_points_json LIKE ?
                        ORDER BY created_at DESC
                        LIMIT ?
                        ''',
                        (like, like, like, like, like, lim),
                    ).fetchall()
                return [self._row_to_dict(r, include_segments=True) for r in rows]
            finally:
                conn.close()

    def delete_note(self, note_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute('DELETE FROM meeting_notes WHERE id = ?', (note_id,))
                conn.execute('DELETE FROM meeting_notes_fts WHERE note_id = ?', (note_id,))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    def count_notes(self) -> int:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT COUNT(*) AS cnt FROM meeting_notes').fetchone()
                return int(row['cnt']) if row else 0
            finally:
                conn.close()
