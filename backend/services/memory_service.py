"""
Mem0-Style Local Long-Term Memory Engine for Mika AI.

Stores user preferences, projects, workflows, and durable facts locally in
backend/data/mika_memory.db using SQLite + FTS5 full-text search (100% private,
zero external vector database). Enforces a strict secret filter so API keys,
tokens, and passwords are never saved to memory.
"""

import datetime
import json
import os
import re
import sqlite3
import threading
from typing import Any, Callable, Dict, List, Optional

from config import BACKEND_DIR
from services.cloud_client import is_auto_model, is_cloud_model, resolve_smart_auto_model

MEMORY_DB_FILE = os.path.join(BACKEND_DIR, 'data', 'mika_memory.db')
VALID_CATEGORIES = ('preference', 'project', 'fact', 'workflow')
ROUTER_MODEL_ID = 'gemma-4-e2b-router'

_SECRET_PATTERNS = (
    re.compile(r'AIza[0-9A-Za-z_\-]{12,}'),
    re.compile(r'sk-(?:proj-|live-|ant-|or-v1-)?[0-9A-Za-z_\-]{12,}'),
    re.compile(r'gsk_[0-9A-Za-z_\-]{12,}'),
    re.compile(r'xai-[0-9A-Za-z_\-]{12,}'),
    re.compile(r'hf_[0-9A-Za-z]{12,}'),
    re.compile(r'ghp_[0-9A-Za-z]{16,}'),
    re.compile(r'AKIA[0-9A-Z]{16}'),
    re.compile(r'-----BEGIN (?:RSA |OPENSSH |EC |)PRIVATE KEY-----'),
    re.compile(
        r'(?i)(?:password|passwd|pwd|api[_\s-]?key|secret[_\s-]?key|access[_\s-]?token|refresh[_\s-]?token)\s*(?:=|:|is)\s*["\']?[^\s"\']{4,}'
    ),
    re.compile(r'(?i)\bbearer\s+[A-Za-z0-9._\-]{16,}'),
)

_REMEMBER_CMD_RE = re.compile(
    r'^(?:please\s+)?remember(?:\s+that|\s+this)?\s*[:,-]?\s+(.+)$',
    re.IGNORECASE | re.DOTALL,
)
_FORGET_CMD_RE = re.compile(
    r'^(?:please\s+)?forget(?:\s+that|\s+about|\s+this)?\s*[:,-]?\s+(.+)$',
    re.IGNORECASE | re.DOTALL,
)


def contains_sensitive_secret(text: str) -> bool:
    """Returns True if text contains API keys, bearer tokens, passwords, or private keys."""
    if not text or not isinstance(text, str):
        return False
    return any(pat.search(text) for pat in _SECRET_PATTERNS)


def _normalize_category(category: Optional[str]) -> str:
    raw = str(category or 'fact').strip().lower()
    mapping = {
        'preferences': 'preference',
        'pref': 'preference',
        'projects': 'project',
        'facts': 'fact',
        'workflows': 'workflow',
    }
    norm = mapping.get(raw, raw)
    return norm if norm in VALID_CATEGORIES else 'fact'


def _fts_query_from_text(text: str) -> str:
    tokens = re.findall(r'[A-Za-z0-9_]{2,}', str(text or ''))
    unique = list(dict.fromkeys(t.lower() for t in tokens))[:10]
    if not unique:
        return ''
    return ' OR '.join(f'"{tok}"' for tok in unique)


def _now_iso() -> str:
    return datetime.datetime.now().isoformat(timespec='seconds')


def _extract_json_dict(raw_text: str) -> Optional[Dict[str, Any]]:
    text = str(raw_text or '').strip()
    if '<think>' in text.lower():
        text = re.sub(r'<think>.*?</think>', '', text, flags=re.IGNORECASE | re.DOTALL).strip()
    text = re.sub(r'^```(?:json)?\s*|\s*```$', '', text, flags=re.IGNORECASE).strip()
    if not text:
        return None
    try:
        obj = json.loads(text)
        return obj if isinstance(obj, dict) else None
    except Exception:
        pass
    start = text.find('{')
    end = text.rfind('}')
    if start != -1 and end > start:
        try:
            obj = json.loads(text[start:end + 1])
            return obj if isinstance(obj, dict) else None
        except Exception:
            return None
    return None


class MemoryService:
    """Thread-safe SQLite + FTS5 local long-term memory store with Mem0 extraction."""

    def __init__(self, db_path: Optional[str] = None):
        self._lock = threading.RLock()
        self.db_path = db_path or MEMORY_DB_FILE
        self._ensure_schema()

    def set_db_path(self, db_path: str):
        with self._lock:
            self.db_path = db_path
            self._ensure_schema()

    def _connect(self) -> sqlite3.Connection:
        parent = os.path.dirname(os.path.abspath(self.db_path))
        if parent:
            os.makedirs(parent, exist_ok=True)
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _ensure_schema(self):
        with self._lock:
            conn = self._connect()
            try:
                conn.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS memories (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        content TEXT NOT NULL,
                        category TEXT NOT NULL DEFAULT 'fact',
                        importance INTEGER NOT NULL DEFAULT 3,
                        pinned INTEGER NOT NULL DEFAULT 0,
                        source_chat_id TEXT DEFAULT '',
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL,
                        last_accessed_at TEXT NOT NULL
                    );

                    CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
                        content,
                        category,
                        content='memories',
                        content_rowid='id'
                    );

                    CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
                        INSERT INTO memories_fts(rowid, content, category)
                        VALUES (new.id, new.content, new.category);
                    END;

                    CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
                        INSERT INTO memories_fts(memories_fts, rowid, content, category)
                        VALUES ('delete', old.id, old.content, old.category);
                    END;

                    CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
                        INSERT INTO memories_fts(memories_fts, rowid, content, category)
                        VALUES ('delete', old.id, old.content, old.category);
                        INSERT INTO memories_fts(rowid, content, category)
                        VALUES (new.id, new.content, new.category);
                    END;

                    CREATE TABLE IF NOT EXISTS memory_settings (
                        key TEXT PRIMARY KEY,
                        value TEXT NOT NULL
                    );
                    """
                )
                conn.execute(
                    "INSERT OR IGNORE INTO memory_settings (key, value) VALUES ('memory_enabled', 'true')"
                )
                conn.commit()
            finally:
                conn.close()

    def _row_to_dict(self, row: sqlite3.Row) -> Dict[str, Any]:
        return {
            'id': int(row['id']),
            'content': str(row['content']),
            'category': str(row['category']),
            'importance': int(row['importance']),
            'pinned': bool(row['pinned']),
            'source_chat_id': str(row['source_chat_id'] or ''),
            'created_at': str(row['created_at']),
            'updated_at': str(row['updated_at']),
            'last_accessed_at': str(row['last_accessed_at']),
        }

    def is_memory_enabled(self) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    "SELECT value FROM memory_settings WHERE key = 'memory_enabled'"
                ).fetchone()
                if row is None:
                    return True
                return str(row['value']).strip().lower() in ('true', '1', 'yes', 'on')
            finally:
                conn.close()

    def set_memory_enabled(self, enabled: bool) -> bool:
        val = 'true' if enabled else 'false'
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    "INSERT INTO memory_settings (key, value) VALUES ('memory_enabled', ?) "
                    "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (val,),
                )
                conn.commit()
                return bool(enabled)
            finally:
                conn.close()

    def add_memory(
        self,
        content: str,
        category: str = 'fact',
        importance: int = 3,
        pinned: bool = False,
        source_chat_id: str = '',
    ) -> Dict[str, Any]:
        clean = str(content or '').strip()
        if not clean:
            raise ValueError("Memory content cannot be empty.")
        if contains_sensitive_secret(clean):
            raise ValueError("Refused to store sensitive API key, token, or password in memory.")

        cat = _normalize_category(category)
        try:
            imp = max(1, min(5, int(importance)))
        except (TypeError, ValueError):
            imp = 3
        pin_int = 1 if pinned else 0
        now = _now_iso()

        with self._lock:
            conn = self._connect()
            try:
                # Exact-case-insensitive deduplication
                existing = conn.execute(
                    "SELECT * FROM memories WHERE lower(trim(content)) = lower(trim(?)) LIMIT 1",
                    (clean,),
                ).fetchone()
                if existing:
                    new_imp = max(int(existing['importance']), imp)
                    new_pin = max(int(existing['pinned']), pin_int)
                    conn.execute(
                        "UPDATE memories SET content = ?, category = ?, importance = ?, pinned = ?, updated_at = ?, last_accessed_at = ? WHERE id = ?",
                        (clean, cat, new_imp, new_pin, now, now, existing['id']),
                    )
                    conn.commit()
                    row = conn.execute("SELECT * FROM memories WHERE id = ?", (existing['id'],)).fetchone()
                    return self._row_to_dict(row)

                cur = conn.execute(
                    "INSERT INTO memories (content, category, importance, pinned, source_chat_id, created_at, updated_at, last_accessed_at) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (clean, cat, imp, pin_int, str(source_chat_id or ''), now, now, now),
                )
                conn.commit()
                row = conn.execute("SELECT * FROM memories WHERE id = ?", (cur.lastrowid,)).fetchone()
                return self._row_to_dict(row)
            finally:
                conn.close()

    def list_memories(self, q: str = '', category: str = '', limit: int = 200) -> List[Dict[str, Any]]:
        query = str(q or '').strip()
        cat_filter = _normalize_category(category) if str(category or '').strip() else ''
        lim = max(1, min(500, int(limit or 200)))

        with self._lock:
            conn = self._connect()
            try:
                rows = []
                if query:
                    fts_q = _fts_query_from_text(query)
                    if fts_q:
                        try:
                            sql = (
                                "SELECT m.* FROM memories m "
                                "JOIN memories_fts f ON m.id = f.rowid "
                                "WHERE memories_fts MATCH ? "
                            )
                            params: List[Any] = [fts_q]
                            if cat_filter:
                                sql += "AND m.category = ? "
                                params.append(cat_filter)
                            sql += "ORDER BY m.pinned DESC, bm25(memories_fts), m.updated_at DESC LIMIT ?"
                            params.append(lim)
                            rows = conn.execute(sql, params).fetchall()
                        except Exception:
                            rows = []
                    if not rows:
                        sql = "SELECT * FROM memories WHERE lower(content) LIKE ? "
                        params = [f"%{query.lower()}%"]
                        if cat_filter:
                            sql += "AND category = ? "
                            params.append(cat_filter)
                        sql += "ORDER BY pinned DESC, updated_at DESC LIMIT ?"
                        params.append(lim)
                        rows = conn.execute(sql, params).fetchall()
                else:
                    sql = "SELECT * FROM memories "
                    params = []
                    if cat_filter:
                        sql += "WHERE category = ? "
                        params.append(cat_filter)
                    sql += "ORDER BY pinned DESC, updated_at DESC LIMIT ?"
                    params.append(lim)
                    rows = conn.execute(sql, params).fetchall()

                return [self._row_to_dict(r) for r in rows]
            finally:
                conn.close()

    def count_memories(self) -> int:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute("SELECT COUNT(*) AS cnt FROM memories").fetchone()
                return int(row['cnt']) if row else 0
            finally:
                conn.close()

    def update_memory(
        self,
        memory_id: int,
        content: Optional[str] = None,
        category: Optional[str] = None,
        importance: Optional[int] = None,
        pinned: Optional[bool] = None,
    ) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                existing = conn.execute("SELECT * FROM memories WHERE id = ?", (int(memory_id),)).fetchone()
                if not existing:
                    return None

                new_content = str(existing['content'])
                if content is not None:
                    clean = str(content).strip()
                    if not clean:
                        raise ValueError("Memory content cannot be empty.")
                    if contains_sensitive_secret(clean):
                        raise ValueError("Refused to store sensitive API key, token, or password in memory.")
                    new_content = clean

                new_cat = _normalize_category(category) if category is not None else str(existing['category'])
                new_imp = (
                    max(1, min(5, int(importance)))
                    if importance is not None
                    else int(existing['importance'])
                )
                new_pin = (1 if pinned else 0) if pinned is not None else int(existing['pinned'])
                now = _now_iso()

                conn.execute(
                    "UPDATE memories SET content = ?, category = ?, importance = ?, pinned = ?, updated_at = ? WHERE id = ?",
                    (new_content, new_cat, new_imp, new_pin, now, int(memory_id)),
                )
                conn.commit()
                row = conn.execute("SELECT * FROM memories WHERE id = ?", (int(memory_id),)).fetchone()
                return self._row_to_dict(row)
            finally:
                conn.close()

    def delete_memory(self, memory_id: int) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute("DELETE FROM memories WHERE id = ?", (int(memory_id),))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    def clear_memories(self) -> int:
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.execute("DELETE FROM memories")
                conn.commit()
                return int(cur.rowcount or 0)
            finally:
                conn.close()

    def retrieve_relevant_memories(self, query: str, limit: int = 6) -> List[Dict[str, Any]]:
        """
        Retrieves pinned + FTS5-relevant memories ranked by pin, relevance, importance, and recency.
        Returns empty list when memory_enabled is False.
        """
        if not self.is_memory_enabled():
            return []

        lim = max(1, min(20, int(limit or 6)))
        with self._lock:
            conn = self._connect()
            try:
                pinned_rows = conn.execute(
                    "SELECT * FROM memories WHERE pinned = 1 ORDER BY importance DESC, updated_at DESC LIMIT ?",
                    (lim,),
                ).fetchall()

                fts_rows = []
                fts_q = _fts_query_from_text(query)
                if fts_q:
                    try:
                        fts_rows = conn.execute(
                            "SELECT m.* FROM memories m "
                            "JOIN memories_fts f ON m.id = f.rowid "
                            "WHERE memories_fts MATCH ? "
                            "ORDER BY bm25(memories_fts), m.importance DESC, m.updated_at DESC LIMIT ?",
                            (fts_q, lim * 2),
                        ).fetchall()
                    except Exception:
                        fts_rows = []

                recent_rows = conn.execute(
                    "SELECT * FROM memories ORDER BY importance DESC, updated_at DESC LIMIT ?",
                    (lim,),
                ).fetchall()

                fts_ids = {int(r['id']) for r in fts_rows}
                candidates: Dict[int, Dict[str, Any]] = {}
                for row in list(pinned_rows) + list(fts_rows) + list(recent_rows):
                    mid = int(row['id'])
                    if mid in candidates:
                        continue
                    item = self._row_to_dict(row)
                    score = (
                        (10.0 if item['pinned'] else 0.0)
                        + (4.0 if mid in fts_ids else 0.0)
                        + (item['importance'] * 1.2)
                    )
                    item['_score'] = score
                    candidates[mid] = item

                ranked = sorted(
                    candidates.values(),
                    key=lambda x: (-x['_score'], x['updated_at']),
                    reverse=False,
                )
                selected = ranked[:lim]
                now = _now_iso()
                if selected:
                    ids = [(now, s['id']) for s in selected]
                    conn.executemany("UPDATE memories SET last_accessed_at = ? WHERE id = ?", ids)
                    conn.commit()
                for s in selected:
                    s.pop('_score', None)
                return selected
            finally:
                conn.close()

    def format_user_memory_block(self, memories: List[Dict[str, Any]]) -> str:
        if not memories:
            return ''
        lines = ["<user_memory>"]
        for m in memories:
            pin_tag = ", pinned" if m.get('pinned') else ''
            lines.append(f"- [{m.get('category', 'fact')}{pin_tag}] {m.get('content', '')}")
        lines.append("</user_memory>")
        return "\n".join(lines)

    def apply_explicit_memory_command(self, message: str, source_chat_id: str = '') -> Optional[Dict[str, Any]]:
        """
        Handles explicit 'Remember that ...' or 'Forget ...' user prompts immediately.
        Returns {'action': 'updated', 'summary': str, 'rejected_secret': bool} or None.
        """
        if not self.is_memory_enabled():
            return None
        clean = str(message or '').strip()
        if not clean:
            return None

        rem_match = _REMEMBER_CMD_RE.match(clean)
        if rem_match:
            fact = rem_match.group(1).strip()
            if contains_sensitive_secret(fact):
                return {'action': 'skipped', 'summary': 'Skipped sensitive credential', 'rejected_secret': True}
            if len(fact) >= 3:
                self.add_memory(fact, category='fact', importance=4, pinned=False, source_chat_id=source_chat_id)
                return {'action': 'updated', 'summary': f"Saved: {fact[:60]}", 'rejected_secret': False}

        for_match = _FORGET_CMD_RE.match(clean)
        if for_match:
            target = for_match.group(1).strip()
            if len(target) >= 2:
                matches = self.list_memories(q=target, limit=10)
                deleted = 0
                for m in matches:
                    if self.delete_memory(m['id']):
                        deleted += 1
                if deleted > 0:
                    return {'action': 'updated', 'summary': f"Forgot {deleted} memory entry", 'rejected_secret': False}

        return None

    def extract_and_store_memories(
        self,
        user_message: str,
        active_model_id: str = 'phi-4',
        provider: Optional[str] = None,
        is_cloud: Optional[bool] = None,
        api_keys: Optional[Dict[str, str]] = None,
        single_api_key: Optional[str] = None,
        source_chat_id: str = '',
        llm_caller: Optional[Callable[[List[Dict[str, str]]], str]] = None,
    ) -> Dict[str, int]:
        """
        Mem0-style extraction and deduplication:
        Analyzes user_message + existing memories and executes ADD / UPDATE / DELETE / SKIP.
        """
        counts = {'added': 0, 'updated': 0, 'deleted': 0, 'skipped': 0}
        if not self.is_memory_enabled():
            return counts

        msg = str(user_message or '').strip()
        if len(msg) < 8 or contains_sensitive_secret(msg):
            counts['skipped'] += 1
            return counts

        existing = self.retrieve_relevant_memories(msg, limit=6)
        existing_lines = [
            f"- id={m['id']} [{m['category']}]: {m['content']}" for m in existing
        ]
        existing_text = "\n".join(existing_lines) if existing_lines else "(none)"

        sys_prompt = (
            "You are Mika AI's Mem0-style memory extractor.\n"
            "Extract ONLY durable user preferences, ongoing projects, facts about the user, or workflows from the user's message.\n"
            "Compare with Existing Memories and emit ONLY compact raw JSON:\n"
            '{"operations":[{"op":"ADD"|"UPDATE"|"DELETE"|"SKIP","id":null,"content":"...","category":"preference|project|fact|workflow","importance":3}]}\n'
            "Rules:\n"
            "- Never store passwords, API keys, tokens, or transient greetings/one-off factual questions.\n"
            "- Use UPDATE with existing 'id' when refining or replacing an outdated memory.\n"
            "- Use DELETE with existing 'id' if the user asks to forget/negate an old fact.\n"
            "- Use SKIP (empty or SKIP op) if nothing durable should be remembered."
        )
        user_prompt = f"Existing Memories:\n{existing_text}\n\nLatest User Message:\n{msg[:1000]}"
        messages = [
            {'role': 'system', 'content': sys_prompt},
            {'role': 'user', 'content': user_prompt},
        ]

        raw_out = ''
        try:
            if llm_caller is not None:
                raw_out = llm_caller(messages)
            else:
                from services.intent_router_service import _run_cloud_router, _run_local_gemma_router

                target_model = str(active_model_id or 'phi-4').strip()
                target_provider = provider
                use_cloud = False
                if is_auto_model(target_model):
                    picked = resolve_smart_auto_model(api_keys_dict=api_keys, single_api_key=single_api_key)
                    if picked and picked.get('isCloud'):
                        use_cloud = True
                        target_model = picked['id']
                        target_provider = picked.get('provider')
                elif is_cloud is True:
                    use_cloud = True
                elif is_cloud is False:
                    use_cloud = False
                else:
                    use_cloud = is_cloud_model(target_model, provider=provider, is_cloud=is_cloud)

                if use_cloud:
                    raw_out = _run_cloud_router(
                        target_model,
                        target_provider,
                        messages,
                        api_keys=api_keys,
                        single_api_key=single_api_key,
                    )
                else:
                    raw_out = _run_local_gemma_router(messages)
        except Exception:
            return counts

        parsed = _extract_json_dict(raw_out)
        ops = (parsed or {}).get('operations')
        if not isinstance(ops, list):
            return counts

        valid_existing_ids = {m['id'] for m in existing}
        for item in ops[:6]:
            if not isinstance(item, dict):
                continue
            op = str(item.get('op') or 'SKIP').strip().upper()
            content = str(item.get('content') or '').strip()
            cat = _normalize_category(item.get('category'))
            imp = item.get('importance', 3)
            raw_id = item.get('id')

            if op == 'SKIP':
                counts['skipped'] += 1
                continue

            if op == 'DELETE':
                try:
                    mid = int(raw_id)
                except (TypeError, ValueError):
                    continue
                if mid in valid_existing_ids and self.delete_memory(mid):
                    counts['deleted'] += 1
                continue

            if not content or contains_sensitive_secret(content):
                counts['skipped'] += 1
                continue

            if op == 'UPDATE':
                try:
                    mid = int(raw_id)
                except (TypeError, ValueError):
                    mid = None
                if mid is not None and mid in valid_existing_ids:
                    updated = self.update_memory(mid, content=content, category=cat, importance=imp)
                    if updated:
                        counts['updated'] += 1
                    continue
                # Fallback to ADD if ID missing
                self.add_memory(content, category=cat, importance=imp, source_chat_id=source_chat_id)
                counts['added'] += 1
            elif op == 'ADD':
                self.add_memory(content, category=cat, importance=imp, source_chat_id=source_chat_id)
                counts['added'] += 1

        return counts

    def extract_and_store_memories_async(
        self,
        user_message: str,
        active_model_id: str = 'phi-4',
        provider: Optional[str] = None,
        is_cloud: Optional[bool] = None,
        api_keys: Optional[Dict[str, str]] = None,
        single_api_key: Optional[str] = None,
        source_chat_id: str = '',
    ):
        """Launches Mem0-style extraction in a daemon background thread with zero response latency."""
        if not self.is_memory_enabled():
            return
        msg = str(user_message or '').strip()
        if len(msg) < 8 or contains_sensitive_secret(msg):
            return

        def _worker():
            try:
                self.extract_and_store_memories(
                    user_message=msg,
                    active_model_id=active_model_id,
                    provider=provider,
                    is_cloud=is_cloud,
                    api_keys=api_keys,
                    single_api_key=single_api_key,
                    source_chat_id=source_chat_id,
                )
            except Exception:
                pass

        threading.Thread(target=_worker, daemon=True).start()


memory_service = MemoryService()
