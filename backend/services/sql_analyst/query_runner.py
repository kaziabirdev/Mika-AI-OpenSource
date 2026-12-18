"""Read-only SQL execution engine (SQLite URI mode=ro + DuckDB Parquet)."""

import sqlite3
import time
from typing import Any, Dict, List, Optional

from .sql_guard import validate_readonly_sql


def _to_json_cell(val: Any) -> Any:
    if val is None or isinstance(val, (int, float, str, bool)):
        return val
    return str(val)


def _detect_chart_hint(columns: List[str], rows: List[List[Any]]) -> Optional[Dict[str, str]]:
    if len(columns) < 2 or not (2 <= len(rows) <= 30):
        return None
    label_col: Optional[str] = None
    value_col: Optional[str] = None
    for idx, cname in enumerate(columns):
        sample_vals = [r[idx] for r in rows if r[idx] is not None]
        if not sample_vals:
            continue
        all_num = all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in sample_vals)
        if all_num and value_col is None:
            value_col = cname
        elif not all_num and label_col is None:
            label_col = cname
    if label_col and value_col:
        return {'label_col': label_col, 'value_col': value_col, 'type': 'bar'}
    return None


def execute_readonly_query(
    dataset: Dict[str, Any],
    sql: str,
    timeout_sec: int = 10,
    max_rows: int = 500,
) -> Dict[str, Any]:
    """Execute validated read-only SQL against a SQLite or DuckDB/Parquet dataset."""
    guard = validate_readonly_sql(sql, default_limit=max_rows)
    if not guard['allowed']:
        return {
            'ok': False,
            'sql': '',
            'columns': [],
            'rows': [],
            'row_count': 0,
            'truncated': False,
            'elapsed_ms': 0,
            'chart_hint': None,
            'blocked_reason': guard['reason'],
        }

    eff_sql = guard['sql']
    engine = dataset.get('engine', 'sqlite')
    spath = dataset['storage_path']
    t0 = time.monotonic()

    if engine == 'duckdb':
        import duckdb  # type: ignore

        con = duckdb.connect(database=':memory:')
        try:
            safe_p = spath.replace("'", "''")
            con.execute(f"CREATE VIEW data AS SELECT * FROM read_parquet('{safe_p}')")
            cur = con.execute(eff_sql)
            columns = [d[0] for d in (cur.description or [])]
            fetched = cur.fetchmany(max_rows + 1)
        finally:
            con.close()
    else:
        conn = sqlite3.connect(f'file:{spath}?mode=ro', uri=True, timeout=timeout_sec)
        deadline = time.monotonic() + max(1, int(timeout_sec))
        conn.set_progress_handler(lambda: 1 if time.monotonic() > deadline else 0, 10000)
        try:
            cur = conn.execute(eff_sql)
            columns = [d[0] for d in (cur.description or [])]
            fetched = cur.fetchmany(max_rows + 1)
        finally:
            conn.close()

    truncated = len(fetched) > max_rows
    trimmed = fetched[:max_rows]
    rows = [[_to_json_cell(c) for c in r] for r in trimmed]
    elapsed_ms = int((time.monotonic() - t0) * 1000)

    return {
        'ok': True,
        'sql': eff_sql,
        'columns': columns,
        'rows': rows,
        'row_count': len(rows),
        'truncated': truncated,
        'elapsed_ms': elapsed_ms,
        'chart_hint': _detect_chart_hint(columns, rows),
        'blocked_reason': None,
    }
