"""Thread-safe SQLite store for the OpenAI-compatible Gateway.

Holds the gateway configuration (enabled flag, optional Bearer API key,
cloud routing policy) and the request telemetry log (auto-pruned to the
latest 100 entries).
"""

import hashlib
import hmac
import os
import secrets
import sqlite3
import threading
from datetime import datetime, timezone

DB_PATH_ENV_VAR = 'MIKA_GATEWAY_DB'
API_KEY_PREFIX = 'mika-sk-'
DEFAULT_LOG_LIMIT = 100
LOG_PRUNE_SQL = 'DELETE FROM gateway_logs WHERE id NOT IN (SELECT id FROM gateway_logs ORDER BY id DESC LIMIT ?)'
CONFIG_DEFAULTS = (1, 0, 1)  # enabled, require_api_key, allow_cloud_models

_SCHEMA_STATEMENTS = (
    """
    CREATE TABLE IF NOT EXISTS gateway_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        enabled INTEGER NOT NULL DEFAULT 1,
        require_api_key INTEGER NOT NULL DEFAULT 0,
        api_key_hash TEXT,
        api_key_prefix TEXT,
        allow_cloud_models INTEGER NOT NULL DEFAULT 1
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS gateway_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        endpoint TEXT NOT NULL,
        model TEXT NOT NULL DEFAULT '',
        stream INTEGER NOT NULL DEFAULT 0,
        status_code INTEGER,
        prompt_tokens INTEGER NOT NULL DEFAULT 0,
        completion_tokens INTEGER NOT NULL DEFAULT 0,
        elapsed_ms INTEGER,
        client_agent TEXT,
        created_at TEXT
    )
    """,
)


def get_gateway_db_path():
    """Resolves the gateway SQLite path (env override, else writable data dir)."""
    override = os.environ.get(DB_PATH_ENV_VAR)
    if override:
        return override
    from core.paths import get_data_dir
    return str(get_data_dir(ensure=True) / 'mika_gateway.db')


def _utc_now_iso():
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


class GatewayStore:
    """Thread-safe wrapper around a single SQLite database file."""

    def __init__(self, db_path=None):
        self.db_path = db_path or get_gateway_db_path()
        self._lock = threading.RLock()
        self._ensure_schema()

    # ------------------------------------------------------------------
    # internals
    # ------------------------------------------------------------------
    def _connect(self):
        conn = sqlite3.connect(self.db_path, timeout=10.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _ensure_schema(self):
        with self._lock:
            conn = self._connect()
            try:
                for stmt in _SCHEMA_STATEMENTS:
                    conn.execute(stmt)
                conn.commit()
            finally:
                conn.close()

    def _ensure_config_row(self, conn):
        row = conn.execute('SELECT id FROM gateway_config WHERE id = 1').fetchone()
        if row is None:
            conn.execute(
                'INSERT INTO gateway_config (id, enabled, require_api_key, allow_cloud_models) VALUES (1, ?, ?, ?)',
                CONFIG_DEFAULTS,
            )
            conn.commit()
        return conn.execute('SELECT * FROM gateway_config WHERE id = 1').fetchone()

    @staticmethod
    def _config_to_dict(row):
        return {
            'id': 1,
            'enabled': int(row['enabled']),
            'require_api_key': int(row['require_api_key']),
            'api_key_hash': row['api_key_hash'],
            'api_key_prefix': row['api_key_prefix'],
            'allow_cloud_models': int(row['allow_cloud_models']),
        }

    # ------------------------------------------------------------------
    # config API
    # ------------------------------------------------------------------
    def get_config(self):
        with self._lock:
            conn = self._connect()
            try:
                row = self._ensure_config_row(conn)
                if row is None:
                    raise RuntimeError('gateway_config row could not be initialised')
                return self._config_to_dict(row)
            finally:
                conn.close()

    def update_gateway_config(self, enabled=None, require_api_key=None, allow_cloud_models=None):
        with self._lock:
            conn = self._connect()
            try:
                self._ensure_config_row(conn)
                assignments = []
                params = []
                if enabled is not None:
                    assignments.append('enabled = ?')
                    params.append(1 if bool(enabled) else 0)
                if require_api_key is not None:
                    assignments.append('require_api_key = ?')
                    params.append(1 if bool(require_api_key) else 0)
                if allow_cloud_models is not None:
                    assignments.append('allow_cloud_models = ?')
                    params.append(1 if bool(allow_cloud_models) else 0)
                if assignments:
                    conn.execute(
                        'UPDATE gateway_config SET {} WHERE id = 1'.format(', '.join(assignments)),
                        params,
                    )
                    conn.commit()
                return self.get_config()
            finally:
                conn.close()

    def rotate_api_key(self):
        with self._lock:
            plaintext = API_KEY_PREFIX + secrets.token_hex(16)
            digest = hashlib.sha256(plaintext.encode('utf-8')).hexdigest()
            masked = API_KEY_PREFIX + plaintext[len(API_KEY_PREFIX):len(API_KEY_PREFIX) + 8]
            conn = self._connect()
            try:
                self._ensure_config_row(conn)
                conn.execute(
                    'UPDATE gateway_config SET api_key_hash = ?, api_key_prefix = ? WHERE id = 1',
                    (digest, masked),
                )
                conn.commit()
            finally:
                conn.close()
            return plaintext

    def verify_bearer_token(self, token):
        if not isinstance(token, str) or not token:
            return False
        cfg = self.get_config()
        stored_hash = cfg.get('api_key_hash')
        if not stored_hash:
            return False
        digest = hashlib.sha256(token.encode('utf-8')).hexdigest()
        return hmac.compare_digest(digest, stored_hash)

    # ------------------------------------------------------------------
    # telemetry API
    # ------------------------------------------------------------------
    def record_request_log(self, endpoint, model='', stream=False, status_code=None,
                           prompt_tokens=0, completion_tokens=0, elapsed_ms=None,
                           client_agent=''):
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    'INSERT INTO gateway_logs (endpoint, model, stream, status_code, prompt_tokens,'
                    ' completion_tokens, elapsed_ms, client_agent, created_at)'
                    ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    (
                        endpoint,
                        model or '',
                        1 if stream else 0,
                        status_code,
                        int(prompt_tokens or 0),
                        int(completion_tokens or 0),
                        int(elapsed_ms) if elapsed_ms is not None else None,
                        client_agent or '',
                        _utc_now_iso(),
                    ),
                )
                conn.execute(LOG_PRUNE_SQL, (DEFAULT_LOG_LIMIT,))
                conn.commit()
            finally:
                conn.close()

    def list_request_logs(self, limit=DEFAULT_LOG_LIMIT):
        limit = max(1, int(limit))
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT id, endpoint, model, stream, status_code, prompt_tokens,'
                    ' completion_tokens, elapsed_ms, client_agent, created_at'
                    ' FROM gateway_logs ORDER BY id DESC LIMIT ?',
                    (limit,),
                ).fetchall()
                return [dict(row) for row in rows]
            finally:
                conn.close()

    def clear_request_logs(self):
        with self._lock:
            conn = self._connect()
            try:
                conn.execute('DELETE FROM gateway_logs')
                conn.commit()
            finally:
                conn.close()


# ----------------------------------------------------------------------
# Module-level store singleton + thin functional API
# ----------------------------------------------------------------------
_store = None
_store_lock = threading.Lock()


def get_store():
    global _store
    if _store is None:
        with _store_lock:
            if _store is None:
                _store = GatewayStore(get_gateway_db_path())
    return _store


def set_store(store):
    """Replaces the module-level store (used by isolated tests)."""
    global _store
    _store = store


def get_gateway_config():
    return get_store().get_config()


def update_gateway_config(enabled=None, require_api_key=None, allow_cloud_models=None):
    return get_store().update_gateway_config(
        enabled=enabled,
        require_api_key=require_api_key,
        allow_cloud_models=allow_cloud_models,
    )


def rotate_api_key():
    return get_store().rotate_api_key()


def verify_bearer_token(token):
    return get_store().verify_bearer_token(token)


def record_request_log(endpoint, model='', stream=False, status_code=None,
                       prompt_tokens=0, completion_tokens=0, elapsed_ms=None,
                       client_agent=''):
    get_store().record_request_log(
        endpoint=endpoint,
        model=model,
        stream=stream,
        status_code=status_code,
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        elapsed_ms=elapsed_ms,
        client_agent=client_agent,
    )


def list_request_logs(limit=DEFAULT_LOG_LIMIT):
    return get_store().list_request_logs(limit=limit)


def clear_request_logs():
    get_store().clear_request_logs()
