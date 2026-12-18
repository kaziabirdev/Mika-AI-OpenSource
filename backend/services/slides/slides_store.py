"""Thread-safe SQLite store and artifact file manager for Slide Decks."""

import datetime
import json
import os
import re
import sqlite3
import threading
import uuid
from typing import Any, Dict, List, Optional

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_SLIDES_DB = os.path.join(_BACKEND_DIR, 'data', 'mika_slides.db')
SLIDES_DIR = os.path.join(_BACKEND_DIR, 'generated_outputs', 'slides')

_SAFE_RE = re.compile(r'^[A-Za-z0-9._-]+$')
_ALLOWED_EXTS = frozenset({'.pptx', '.html'})


def sanitize_slides_filename(filename: str) -> str:
    raw = str(filename or '').strip()
    if not raw or '/' in raw or '\\' in raw or '..' in raw or '\x00' in raw:
        raise ValueError(f'Invalid slides filename: {filename}')
    clean = os.path.basename(raw)
    _, ext = os.path.splitext(clean)
    if not clean or clean in ('.', '..') or not _SAFE_RE.match(clean) or ext.lower() not in _ALLOWED_EXTS:
        raise ValueError(f'Invalid slides filename: {filename}')
    return clean


class SlidesStore:
    def __init__(self, db_path: Optional[str] = None, output_dir: Optional[str] = None) -> None:
        self.db_path = db_path or os.environ.get('MIKA_SLIDES_DB') or DEFAULT_SLIDES_DB
        self.output_dir = output_dir or SLIDES_DIR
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
                    CREATE TABLE IF NOT EXISTS slide_decks (
                        id TEXT PRIMARY KEY,
                        title TEXT NOT NULL,
                        theme TEXT NOT NULL,
                        slide_count INTEGER NOT NULL DEFAULT 0,
                        deck_json TEXT NOT NULL,
                        pptx_filename TEXT NOT NULL,
                        html_filename TEXT NOT NULL,
                        exporter_engine TEXT NOT NULL,
                        created_at TEXT NOT NULL
                    )
                    '''
                )
                conn.commit()
            finally:
                conn.close()

    def _row_to_dict(self, row: sqlite3.Row, include_html: bool = True) -> Dict[str, Any]:
        pptx_f = row['pptx_filename']
        html_f = row['html_filename']
        preview_html = ''
        if include_html and html_f:
            hp = os.path.join(self.output_dir, html_f)
            if os.path.isfile(hp):
                try:
                    with open(hp, 'r', encoding='utf-8') as f:
                        preview_html = f.read()
                except Exception:
                    pass
        return {
            'id': row['id'],
            'title': row['title'],
            'theme': row['theme'],
            'slide_count': row['slide_count'],
            'deck_plan': json.loads(row['deck_json'] or '{}'),
            'pptx_filename': pptx_f,
            'html_filename': html_f,
            'pptx_url': f'/api/slides/files/{pptx_f}' if pptx_f else None,
            'html_url': f'/api/slides/files/{html_f}' if html_f else None,
            'preview_html': preview_html,
            'exporter_engine': row['exporter_engine'],
            'created_at': row['created_at'],
        }

    def save_deck(self, item: Dict[str, Any]) -> Dict[str, Any]:
        did = str(item.get('id') or f'deck_{uuid.uuid4().hex[:12]}')
        created_at = str(
            item.get('created_at')
            or datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')
        )
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    '''
                    INSERT OR REPLACE INTO slide_decks (
                        id, title, theme, slide_count, deck_json,
                        pptx_filename, html_filename, exporter_engine, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ''',
                    (
                        did,
                        str(item.get('title') or 'Presentation'),
                        str(item.get('theme') or 'midnight'),
                        int(item.get('slide_count') or 0),
                        json.dumps(item.get('deck_plan') or {}),
                        str(item.get('pptx_filename') or ''),
                        str(item.get('html_filename') or ''),
                        str(item.get('exporter_engine') or 'stdlib_ooxml'),
                        created_at,
                    ),
                )
                conn.commit()
                row = conn.execute('SELECT * FROM slide_decks WHERE id = ?', (did,)).fetchone()
                return self._row_to_dict(row, include_html=True)
            finally:
                conn.close()

    def list_decks(self, limit: int = 30) -> List[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT * FROM slide_decks ORDER BY created_at DESC LIMIT ?',
                    (max(1, min(100, int(limit))),),
                ).fetchall()
                return [self._row_to_dict(r, include_html=False) for r in rows]
            finally:
                conn.close()

    def get_deck(self, deck_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT * FROM slide_decks WHERE id = ?', (deck_id,)).fetchone()
                return self._row_to_dict(row, include_html=True) if row else None
            finally:
                conn.close()

    def delete_deck(self, deck_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    'SELECT pptx_filename, html_filename FROM slide_decks WHERE id = ?',
                    (deck_id,),
                ).fetchone()
                if not row:
                    return False
                files = [row['pptx_filename'], row['html_filename']]
                conn.execute('DELETE FROM slide_decks WHERE id = ?', (deck_id,))
                conn.commit()
            finally:
                conn.close()

        for fname in files:
            if not fname:
                continue
            try:
                clean = sanitize_slides_filename(fname)
                fp = os.path.join(self.output_dir, clean)
                if os.path.isfile(fp):
                    os.remove(fp)
            except Exception:
                pass
        return True

    def count_decks(self) -> int:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT COUNT(*) AS cnt FROM slide_decks').fetchone()
                return int(row['cnt']) if row else 0
            finally:
                conn.close()
