"""Dataset ingestion (CSV/TSV/SQLite/Parquet) and thread-safe metadata registry."""

import csv
import datetime
import importlib.util
import json
import os
import re
import sqlite3
import threading
import uuid
from typing import Any, Dict, List, Optional, Tuple

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_SQL_ANALYST_DB = os.path.join(_BACKEND_DIR, 'data', 'mika_sql_analyst.db')
DEFAULT_DATASETS_DIR = os.path.join(_BACKEND_DIR, 'data', 'sql_datasets')

ALLOWED_DATASET_EXTENSIONS = frozenset({'.csv', '.tsv', '.sqlite', '.db', '.parquet'})
MAX_DATASET_BYTES = 100 * 1024 * 1024  # 100 MB
_SAFE_COL_RE = re.compile(r'[^A-Za-z0-9_]+')


def _utc_now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')


def _sanitize_col(name: str, idx: int, seen: set) -> str:
    clean = _SAFE_COL_RE.sub('_', str(name or '').strip()).strip('_').lower()
    if not clean or clean[0].isdigit():
        clean = f'col_{clean or idx}'
    base = clean
    n = 2
    while clean in seen:
        clean = f'{base}_{n}'
        n += 1
    seen.add(clean)
    return clean


def _infer_col_type(values: List[str]) -> str:
    non_empty = [v.strip() for v in values if v is not None and str(v).strip() != '']
    if not non_empty:
        return 'TEXT'
    is_int = True
    is_real = True
    for v in non_empty[:200]:
        try:
            int(v)
        except ValueError:
            is_int = False
        try:
            float(v)
        except ValueError:
            is_real = False
    if is_int:
        return 'INTEGER'
    if is_real:
        return 'REAL'
    return 'TEXT'


def _cast_cell(val: str, col_type: str) -> Any:
    if val is None or str(val).strip() == '':
        return None
    s = str(val).strip()
    if col_type == 'INTEGER':
        try:
            return int(s)
        except ValueError:
            return None
    if col_type == 'REAL':
        try:
            return float(s)
        except ValueError:
            return None
    return s


def _ingest_delimited_to_sqlite(src_path: str, dest_sqlite: str, delimiter: str = ',') -> Tuple[int, List[Dict[str, Any]]]:
    with open(src_path, 'r', encoding='utf-8-sig', errors='replace', newline='') as f:
        reader = csv.reader(f, delimiter=delimiter)
        rows = list(reader)

    if not rows or not rows[0]:
        raise ValueError('Uploaded CSV/TSV file has no header or rows.')

    raw_headers = rows[0]
    data_rows = [r for r in rows[1:] if any(str(c).strip() for c in r)]

    seen: set = set()
    cols = [_sanitize_col(h, i + 1, seen) for i, h in enumerate(raw_headers)]
    col_types: List[str] = []
    for ci in range(len(cols)):
        sample = [r[ci] if ci < len(r) else '' for r in data_rows[:200]]
        col_types.append(_infer_col_type(sample))

    os.makedirs(os.path.dirname(dest_sqlite), exist_ok=True)
    conn = sqlite3.connect(dest_sqlite)
    try:
        col_defs = ', '.join(f'"{c}" {t}' for c, t in zip(cols, col_types))
        conn.execute(f'CREATE TABLE data ({col_defs})')
        placeholders = ', '.join('?' for _ in cols)
        batch = []
        for r in data_rows:
            padded = [
                _cast_cell(r[ci] if ci < len(r) else '', col_types[ci])
                for ci in range(len(cols))
            ]
            batch.append(tuple(padded))
        if batch:
            conn.executemany(f'INSERT INTO data VALUES ({placeholders})', batch)
        conn.commit()
    finally:
        conn.close()

    tables = [{
        'name': 'data',
        'row_count': len(data_rows),
        'columns': [{'name': c, 'type': t} for c, t in zip(cols, col_types)],
    }]
    return len(data_rows), tables


def _inspect_sqlite_readonly(sqlite_path: str) -> Tuple[int, List[Dict[str, Any]]]:
    conn = sqlite3.connect(f'file:{sqlite_path}?mode=ro', uri=True)
    try:
        table_rows = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        ).fetchall()
        if not table_rows:
            raise ValueError('SQLite database contains no user tables.')
        tables: List[Dict[str, Any]] = []
        total_rows = 0
        for (tname,) in table_rows:
            safe_t = tname.replace('"', '""')
            info = conn.execute(f'PRAGMA table_info("{safe_t}")').fetchall()
            cols = [{'name': col[1], 'type': col[2] or 'TEXT'} for col in info]
            cnt = int(conn.execute(f'SELECT COUNT(*) FROM "{safe_t}"').fetchone()[0])
            total_rows += cnt
            tables.append({'name': tname, 'row_count': cnt, 'columns': cols})
        return total_rows, tables
    finally:
        conn.close()


def _build_schema_summary(tables: List[Dict[str, Any]]) -> str:
    lines: List[str] = []
    for t in tables:
        col_str = ', '.join(f"{c['name']} ({c['type']})" for c in t.get('columns') or [])
        lines.append(f"Table `{t['name']}` ({t.get('row_count', 0)} rows): {col_str}")
    return '\n'.join(lines)


class DatasetStore:
    """Thread-safe SQLite metadata registry for uploaded datasets and query history."""

    def __init__(
        self,
        db_path: Optional[str] = None,
        datasets_dir: Optional[str] = None,
    ) -> None:
        self.db_path = db_path or os.environ.get('MIKA_SQL_ANALYST_DB') or DEFAULT_SQL_ANALYST_DB
        self.datasets_dir = datasets_dir or DEFAULT_DATASETS_DIR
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
                    CREATE TABLE IF NOT EXISTS datasets (
                        id TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        filename TEXT NOT NULL,
                        file_type TEXT NOT NULL,
                        storage_path TEXT NOT NULL,
                        engine TEXT NOT NULL,
                        row_count INTEGER NOT NULL DEFAULT 0,
                        tables_json TEXT NOT NULL,
                        schema_summary TEXT NOT NULL,
                        created_at TEXT NOT NULL
                    )
                    '''
                )
                conn.execute(
                    '''
                    CREATE TABLE IF NOT EXISTS query_history (
                        id TEXT PRIMARY KEY,
                        dataset_id TEXT NOT NULL,
                        question TEXT NOT NULL,
                        sql TEXT NOT NULL,
                        row_count INTEGER NOT NULL DEFAULT 0,
                        elapsed_ms INTEGER NOT NULL DEFAULT 0,
                        created_at TEXT NOT NULL
                    )
                    '''
                )
                conn.commit()
            finally:
                conn.close()

    def _ds_row_to_dict(self, row: sqlite3.Row) -> Dict[str, Any]:
        return {
            'id': row['id'],
            'name': row['name'],
            'filename': row['filename'],
            'file_type': row['file_type'],
            'storage_path': row['storage_path'],
            'engine': row['engine'],
            'row_count': row['row_count'],
            'tables': json.loads(row['tables_json'] or '[]'),
            'schema_summary': row['schema_summary'],
            'created_at': row['created_at'],
        }

    def ingest_bytes(self, raw_bytes: bytes, filename: str, name: Optional[str] = None) -> Dict[str, Any]:
        if not raw_bytes:
            raise ValueError('Uploaded dataset file is empty.')
        if len(raw_bytes) > MAX_DATASET_BYTES:
            raise ValueError('Dataset file exceeds the 100 MB limit.')

        base_name = os.path.basename(str(filename or '').strip())
        _, ext = os.path.splitext(base_name)
        ext_lower = ext.lower()
        if ext_lower not in ALLOWED_DATASET_EXTENSIONS:
            raise ValueError(
                f'Unsupported dataset format "{ext_lower}". Allowed: .csv, .tsv, .sqlite, .db, .parquet'
            )

        ds_id = f'ds_{uuid.uuid4().hex[:12]}'
        os.makedirs(self.datasets_dir, exist_ok=True)
        display_name = str(name or os.path.splitext(base_name)[0] or ds_id).strip()[:100]

        if ext_lower in ('.csv', '.tsv'):
            raw_tmp = os.path.join(self.datasets_dir, f'{ds_id}_raw{ext_lower}')
            dest_sqlite = os.path.join(self.datasets_dir, f'{ds_id}.sqlite')
            with open(raw_tmp, 'wb') as f:
                f.write(raw_bytes)
            try:
                delim = '\t' if ext_lower == '.tsv' else ','
                row_count, tables = _ingest_delimited_to_sqlite(raw_tmp, dest_sqlite, delimiter=delim)
            finally:
                if os.path.exists(raw_tmp):
                    os.remove(raw_tmp)
            storage_path = dest_sqlite
            engine = 'sqlite'
        elif ext_lower in ('.sqlite', '.db'):
            dest_sqlite = os.path.join(self.datasets_dir, f'{ds_id}{ext_lower}')
            with open(dest_sqlite, 'wb') as f:
                f.write(raw_bytes)
            row_count, tables = _inspect_sqlite_readonly(dest_sqlite)
            storage_path = dest_sqlite
            engine = 'sqlite'
        else:
            if importlib.util.find_spec('duckdb') is None:
                raise ValueError('Parquet files require duckdb. Install with: pip install duckdb')
            import duckdb  # type: ignore

            dest_pq = os.path.join(self.datasets_dir, f'{ds_id}.parquet')
            with open(dest_pq, 'wb') as f:
                f.write(raw_bytes)
            con = duckdb.connect(database=':memory:')
            try:
                safe_p = dest_pq.replace("'", "''")
                desc = con.execute(f"DESCRIBE SELECT * FROM read_parquet('{safe_p}')").fetchall()
                cnt = int(con.execute(f"SELECT COUNT(*) FROM read_parquet('{safe_p}')").fetchone()[0])
                cols = [{'name': r[0], 'type': r[1]} for r in desc]
                tables = [{'name': 'data', 'row_count': cnt, 'columns': cols}]
                row_count = cnt
            finally:
                con.close()
            storage_path = dest_pq
            engine = 'duckdb'

        schema_summary = _build_schema_summary(tables)
        created_at = _utc_now()
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    '''
                    INSERT INTO datasets (
                        id, name, filename, file_type, storage_path, engine,
                        row_count, tables_json, schema_summary, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ''',
                    (
                        ds_id, display_name, base_name, ext_lower.lstrip('.'),
                        storage_path, engine, row_count, json.dumps(tables), schema_summary, created_at,
                    ),
                )
                conn.commit()
                row = conn.execute('SELECT * FROM datasets WHERE id = ?', (ds_id,)).fetchone()
                return self._ds_row_to_dict(row)
            finally:
                conn.close()

    def list_datasets(self, limit: int = 50) -> List[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT * FROM datasets ORDER BY created_at DESC LIMIT ?',
                    (max(1, min(200, int(limit))),),
                ).fetchall()
                return [self._ds_row_to_dict(r) for r in rows]
            finally:
                conn.close()

    def get_dataset(self, dataset_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT * FROM datasets WHERE id = ?', (dataset_id,)).fetchone()
                return self._ds_row_to_dict(row) if row else None
            finally:
                conn.close()

    def delete_dataset(self, dataset_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT storage_path FROM datasets WHERE id = ?', (dataset_id,)).fetchone()
                if not row:
                    return False
                spath = row['storage_path']
                conn.execute('DELETE FROM datasets WHERE id = ?', (dataset_id,))
                conn.execute('DELETE FROM query_history WHERE dataset_id = ?', (dataset_id,))
                conn.commit()
            finally:
                conn.close()
        if spath and os.path.isfile(spath):
            try:
                os.remove(spath)
            except OSError:
                pass
        return True

    def count_datasets(self) -> int:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute('SELECT COUNT(*) AS cnt FROM datasets').fetchone()
                return int(row['cnt']) if row else 0
            finally:
                conn.close()

    def save_query_history(self, entry: Dict[str, Any]) -> None:
        hid = f'qh_{uuid.uuid4().hex[:12]}'
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    '''
                    INSERT INTO query_history (id, dataset_id, question, sql, row_count, elapsed_ms, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ''',
                    (
                        hid,
                        str(entry.get('dataset_id') or ''),
                        str(entry.get('question') or ''),
                        str(entry.get('sql') or ''),
                        int(entry.get('row_count') or 0),
                        int(entry.get('elapsed_ms') or 0),
                        _utc_now(),
                    ),
                )
                conn.commit()
            finally:
                conn.close()

    def list_query_history(self, limit: int = 25) -> List[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT * FROM query_history ORDER BY created_at DESC LIMIT ?',
                    (max(1, min(100, int(limit))),),
                ).fetchall()
                return [dict(r) for r in rows]
            finally:
                conn.close()
