"""Thread-safe SQLite store and artifact file manager for Video Studio."""

import datetime
import json
import os
import re
import sqlite3
import threading
import uuid
from typing import Any, Dict, List, Optional

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_VIDEO_STUDIO_DB = os.path.join(_BACKEND_DIR, 'data', 'mika_video_studio.db')
VIDEO_STUDIO_DIR = os.path.join(_BACKEND_DIR, 'generated_outputs', 'video_studio')

_SAFE_FILE_RE = re.compile(r'^[A-Za-z0-9._-]+$')
_ALLOWED_OUT_EXTS = frozenset({'.srt', '.vtt', '.mp4', '.mp3', '.wav'})


def sanitize_studio_filename(filename: str) -> str:
    raw = str(filename or '').strip()
    if not raw or '/' in raw or '\\' in raw or '..' in raw or '\x00' in raw:
        raise ValueError(f'Invalid video studio filename: {filename}')
    clean = os.path.basename(raw)
    _, ext = os.path.splitext(clean)
    if not clean or clean in ('.', '..') or not _SAFE_FILE_RE.match(clean) or ext.lower() not in _ALLOWED_OUT_EXTS:
        raise ValueError(f'Invalid video studio filename: {filename}')
    return clean


class VideoStudioStore:
    """Thread-safe SQLite store for video subtitle, summary, and dubbing jobs."""

    def __init__(
        self,
        db_path: Optional[str] = None,
        output_dir: Optional[str] = None,
    ) -> None:
        self.db_path = db_path or os.environ.get('MIKA_VIDEO_STUDIO_DB') or DEFAULT_VIDEO_STUDIO_DB
        self.output_dir = output_dir or VIDEO_STUDIO_DIR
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
                    CREATE TABLE IF NOT EXISTS video_jobs (
                        id TEXT PRIMARY KEY,
                        title TEXT NOT NULL,
                        source_filename TEXT NOT NULL,
                        duration_sec REAL NOT NULL DEFAULT 0,
                        language TEXT NOT NULL,
                        target_language TEXT NOT NULL,
                        transcript TEXT NOT NULL,
                        segments_json TEXT NOT NULL,
                        summary TEXT NOT NULL,
                        chapters_json TEXT NOT NULL,
                        srt_filename TEXT NOT NULL,
                        vtt_filename TEXT NOT NULL,
                        dubbed_filename TEXT,
                        dubbed_format TEXT,
                        whisper_engine TEXT NOT NULL,
                        tts_engine TEXT,
                        created_at TEXT NOT NULL
                    )
                    '''
                )
                conn.commit()
            finally:
                conn.close()

    def _row_to_dict(self, row: sqlite3.Row) -> Dict[str, Any]:
        srt_f = row['srt_filename']
        vtt_f = row['vtt_filename']
        dub_f = row['dubbed_filename']
        srt_preview = ''
        if srt_f:
            srt_path = os.path.join(self.output_dir, srt_f)
            if os.path.isfile(srt_path):
                try:
                    with open(srt_path, 'r', encoding='utf-8') as f:
                        srt_preview = f.read(6000)
                except Exception:
                    pass
        return {
            'id': row['id'],
            'title': row['title'],
            'source_filename': row['source_filename'],
            'duration_sec': row['duration_sec'],
            'language': row['language'],
            'target_language': row['target_language'],
            'transcript': row['transcript'],
            'segments': json.loads(row['segments_json'] or '[]'),
            'summary': row['summary'],
            'chapters': json.loads(row['chapters_json'] or '[]'),
            'srt_filename': srt_f,
            'vtt_filename': vtt_f,
            'srt_url': f'/api/video-studio/files/{srt_f}' if srt_f else None,
            'vtt_url': f'/api/video-studio/files/{vtt_f}' if vtt_f else None,
            'srt_preview': srt_preview,
            'dubbed_filename': dub_f,
            'dubbed_format': row['dubbed_format'],
            'dubbed_url': f'/api/video-studio/files/{dub_f}' if dub_f else None,
            'whisper_engine': row['whisper_engine'],
            'tts_engine': row['tts_engine'],
            'created_at': row['created_at'],
        }

    def save_job(self, job: Dict[str, Any]) -> Dict[str, Any]:
        jid = str(job.get('id') or f'vj_{uuid.uuid4().hex[:12]}')
        created_at = str(
            job.get('created_at')
            or datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')
        )
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    '''
                    INSERT OR REPLACE INTO video_jobs (
                        id, title, source_filename, duration_sec, language, target_language,
                        transcript, segments_json, summary, chapters_json,
                        srt_filename, vtt_filename, dubbed_filename, dubbed_format,
                        whisper_engine, tts_engine, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ''',
                    (
                        jid,
                        str(job.get('title') or 'Video Studio Job'),
                        str(job.get('source_filename') or 'video.mp4'),
                        float(job.get('duration_sec') or 0.0),
                        str(job.get('language') or 'en'),
                        str(job.get('target_language') or 'en'),
                        str(job.get('transcript') or ''),
                        json.dumps(job.get('segments') or []),
                        str(job.get('summary') or ''),
                        json.dumps(job.get('chapters') or []),
                        str(job.get('srt_filename') or ''),
                        str(job.get('vtt_filename') or ''),
                        job.get('dubbed_filename'),
                        job.get('dubbed_format'),
                        str(job.get('whisper_engine') or 'unknown'),
                        job.get('tts_engine'),
                        created_at,
                    ),
                )
                conn.commit()
                row = conn.execute('SELECT * FROM video_jobs WHERE id = ?', (jid,)).fetchone()
                return self._row_to_dict(row)
            finally:
                conn.close()

    def list_jobs(self, limit: int = 30) -> List[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT * FROM video_jobs ORDER BY created_at DESC LIMIT ?',
                    (max(1, min(100, int(limit))),),
                ).fetchall()
                return [self._row_to_dict(r) for r in rows]
            finally:
                conn.close()

    def get_job(self, job_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT * FROM video_jobs WHERE id = ?', (job_id,)).fetchone()
                return self._row_to_dict(row) if row else None
            finally:
                conn.close()

    def delete_job(self, job_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    'SELECT srt_filename, vtt_filename, dubbed_filename FROM video_jobs WHERE id = ?',
                    (job_id,),
                ).fetchone()
                if not row:
                    return False
                files = [row['srt_filename'], row['vtt_filename'], row['dubbed_filename']]
                conn.execute('DELETE FROM video_jobs WHERE id = ?', (job_id,))
                conn.commit()
            finally:
                conn.close()

        for fname in files:
            if not fname:
                continue
            try:
                clean = sanitize_studio_filename(fname)
                fp = os.path.join(self.output_dir, clean)
                if os.path.isfile(fp):
                    os.remove(fp)
            except Exception:
                pass
        return True

    def count_jobs(self) -> int:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT COUNT(*) AS cnt FROM video_jobs').fetchone()
                return int(row['cnt']) if row else 0
            finally:
                conn.close()
