"""Thread-safe SQLite + FTS5 store for on-demand screen captures."""

import datetime
import json
import os
import re
import sqlite3
import threading
import uuid
from typing import Any, Dict, List, Optional

from .capture import SCREEN_CAPTURES_DIR, sanitize_capture_filename

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_SCREEN_VISION_DB = os.path.join(_BACKEND_DIR, 'data', 'mika_screen_vision.db')


def _safe_fts_query(query: str) -> str:
    tokens = re.findall(r'[A-Za-z0-9_]+', str(query or '').strip())
    if not tokens:
        return ''
    return ' OR '.join(f'{t}*' for t in tokens[:8])


class ScreenVisionStore:
    """Thread-safe SQLite + FTS5 store for on-demand screen vision captures."""

    def __init__(self, db_path: Optional[str] = None) -> None:
        self.db_path = db_path or DEFAULT_SCREEN_VISION_DB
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
                    CREATE TABLE IF NOT EXISTS screen_captures (
                        id TEXT PRIMARY KEY,
                        filename TEXT NOT NULL,
                        source TEXT NOT NULL,
                        width INTEGER NOT NULL DEFAULT 0,
                        height INTEGER NOT NULL DEFAULT 0,
                        capture_engine TEXT NOT NULL,
                        ocr_engine TEXT NOT NULL,
                        ocr_text TEXT NOT NULL,
                        signals_json TEXT NOT NULL,
                        word_count INTEGER NOT NULL DEFAULT 0,
                        note TEXT NOT NULL DEFAULT '',
                        created_at TEXT NOT NULL
                    )
                    '''
                )
                conn.execute(
                    '''
                    CREATE VIRTUAL TABLE IF NOT EXISTS screen_captures_fts USING fts5(
                        capture_id UNINDEXED,
                        ocr_text,
                        note,
                        source
                    )
                    '''
                )
                conn.commit()
            finally:
                conn.close()

    def _row_to_dict(self, row: sqlite3.Row) -> Dict[str, Any]:
        return {
            'id': row['id'],
            'filename': row['filename'],
            'image_url': f"/api/screen-vision/images/{row['filename']}",
            'source': row['source'],
            'width': row['width'],
            'height': row['height'],
            'capture_engine': row['capture_engine'],
            'ocr_engine': row['ocr_engine'],
            'ocr_text': row['ocr_text'],
            'signals': json.loads(row['signals_json'] or '[]'),
            'word_count': row['word_count'],
            'note': row['note'],
            'created_at': row['created_at'],
        }

    def save_capture(self, item: Dict[str, Any]) -> Dict[str, Any]:
        cid = str(item.get('id') or f'sv_{uuid.uuid4().hex[:12]}')
        created_at = str(
            item.get('created_at')
            or datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')
        )
        filename = str(item.get('filename') or '')
        source = str(item.get('source') or 'upload')
        width = int(item.get('width') or 0)
        height = int(item.get('height') or 0)
        capture_engine = str(item.get('capture_engine') or source)
        ocr_engine = str(item.get('ocr_engine') or 'unavailable')
        ocr_text = str(item.get('ocr_text') or '')
        signals = item.get('signals') or []
        word_count = int(item.get('word_count') or len(ocr_text.split()))
        note = str(item.get('note') or '')

        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    '''
                    INSERT OR REPLACE INTO screen_captures (
                        id, filename, source, width, height, capture_engine,
                        ocr_engine, ocr_text, signals_json, word_count, note, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ''',
                    (
                        cid, filename, source, width, height, capture_engine,
                        ocr_engine, ocr_text, json.dumps(signals), word_count, note, created_at,
                    ),
                )
                conn.execute('DELETE FROM screen_captures_fts WHERE capture_id = ?', (cid,))
                conn.execute(
                    '''
                    INSERT INTO screen_captures_fts (capture_id, ocr_text, note, source)
                    VALUES (?, ?, ?, ?)
                    ''',
                    (cid, ocr_text, note, source),
                )
                conn.commit()
            finally:
                conn.close()

        return {
            'id': cid,
            'filename': filename,
            'image_url': f'/api/screen-vision/images/{filename}',
            'source': source,
            'width': width,
            'height': height,
            'capture_engine': capture_engine,
            'ocr_engine': ocr_engine,
            'ocr_text': ocr_text,
            'signals': signals,
            'word_count': word_count,
            'note': note,
            'created_at': created_at,
        }

    def list_captures(self, q: Optional[str] = None, limit: int = 25) -> List[Dict[str, Any]]:
        lim = max(1, min(100, int(limit)))
        q_clean = str(q or '').strip()
        with self._lock:
            conn = self._connect()
            try:
                if not q_clean:
                    rows = conn.execute(
                        'SELECT * FROM screen_captures ORDER BY created_at DESC LIMIT ?',
                        (lim,),
                    ).fetchall()
                    return [self._row_to_dict(r) for r in rows]

                fts_q = _safe_fts_query(q_clean)
                rows: List[sqlite3.Row] = []
                if fts_q:
                    try:
                        rows = conn.execute(
                            '''
                            SELECT c.* FROM screen_captures_fts f
                            JOIN screen_captures c ON c.id = f.capture_id
                            WHERE screen_captures_fts MATCH ?
                            ORDER BY bm25(screen_captures_fts), c.created_at DESC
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
                        SELECT * FROM screen_captures
                        WHERE ocr_text LIKE ? OR note LIKE ?
                        ORDER BY created_at DESC LIMIT ?
                        ''',
                        (like, like, lim),
                    ).fetchall()
                return [self._row_to_dict(r) for r in rows]
            finally:
                conn.close()

    def get_capture(self, capture_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT * FROM screen_captures WHERE id = ?', (capture_id,)).fetchone()
                return self._row_to_dict(row) if row else None
            finally:
                conn.close()

    def delete_capture(self, capture_id: str, captures_dir: Optional[str] = None) -> bool:
        target_dir = captures_dir or SCREEN_CAPTURES_DIR
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT filename FROM screen_captures WHERE id = ?', (capture_id,)).fetchone()
                if not row:
                    return False
                fname = row['filename']
                conn.execute('DELETE FROM screen_captures WHERE id = ?', (capture_id,))
                conn.execute('DELETE FROM screen_captures_fts WHERE capture_id = ?', (capture_id,))
                conn.commit()
            finally:
                conn.close()

        if fname:
            try:
                clean = sanitize_capture_filename(fname)
                fp = os.path.join(target_dir, clean)
                if os.path.isfile(fp):
                    os.remove(fp)
            except Exception:
                pass
        return True

    def clear_all_captures(self, captures_dir: Optional[str] = None) -> int:
        target_dir = captures_dir or SCREEN_CAPTURES_DIR
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute('SELECT filename FROM screen_captures').fetchall()
                count = len(rows)
                conn.execute('DELETE FROM screen_captures')
                conn.execute('DELETE FROM screen_captures_fts')
                conn.commit()
            finally:
                conn.close()

        for row in rows:
            fname = row['filename']
            if fname:
                try:
                    clean = sanitize_capture_filename(fname)
                    fp = os.path.join(target_dir, clean)
                    if os.path.isfile(fp):
                        os.remove(fp)
                except Exception:
                    pass
        return count

    def count_captures(self) -> int:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT COUNT(*) AS cnt FROM screen_captures').fetchone()
                return int(row['cnt']) if row else 0
            finally:
                conn.close()
