"""Thread-safe SQLite + FTS5 Knowledge Graph store for Mika AI GraphRAG."""

import datetime
import json
import os
import sqlite3
import threading
import uuid
from typing import Any, Dict, List, Optional, Tuple

from services.graph_rag.ast_parser import parse_file_symbols
from services.graph_rag.doc_extractor import chunk_text

DEFAULT_GRAPH_DB_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), '..', '..', 'data', 'mika_knowledge_graph.db')
)


class KnowledgeGraphStore:
    """SQLite-backed workspace, FTS5 chunk, node, and edge store."""

    def __init__(self, db_path: str = DEFAULT_GRAPH_DB_PATH) -> None:
        self.db_path = db_path
        self._lock = threading.RLock()
        self._ensure_schema()

    def _connect(self) -> sqlite3.Connection:
        os.makedirs(os.path.dirname(self.db_path), exist_ok=True)
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute('PRAGMA foreign_keys = ON;')
        return conn

    def _ensure_schema(self) -> None:
        with self._lock:
            conn = self._connect()
            try:
                conn.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS workspaces (
                        id TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        source_type TEXT NOT NULL DEFAULT 'folder',
                        source_path TEXT DEFAULT '',
                        created_at TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS documents (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        workspace_id TEXT NOT NULL,
                        file_path TEXT NOT NULL,
                        ext TEXT NOT NULL DEFAULT '',
                        chunk_count INTEGER NOT NULL DEFAULT 0,
                        FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
                    );
                    CREATE TABLE IF NOT EXISTS chunks (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        workspace_id TEXT NOT NULL,
                        file_path TEXT NOT NULL,
                        chunk_index INTEGER NOT NULL,
                        start_line INTEGER NOT NULL DEFAULT 1,
                        end_line INTEGER NOT NULL DEFAULT 1,
                        content TEXT NOT NULL,
                        FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
                    );
                    CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
                        content,
                        file_path,
                        workspace_id UNINDEXED
                    );
                    CREATE TABLE IF NOT EXISTS nodes (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        workspace_id TEXT NOT NULL,
                        name TEXT NOT NULL,
                        node_type TEXT NOT NULL,
                        file_path TEXT NOT NULL DEFAULT '',
                        metadata_json TEXT NOT NULL DEFAULT '{}',
                        UNIQUE(workspace_id, name, node_type, file_path),
                        FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
                    );
                    CREATE TABLE IF NOT EXISTS edges (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        workspace_id TEXT NOT NULL,
                        source_id INTEGER NOT NULL,
                        target_id INTEGER NOT NULL,
                        relation TEXT NOT NULL,
                        weight REAL NOT NULL DEFAULT 1.0,
                        FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
                        FOREIGN KEY(source_id) REFERENCES nodes(id) ON DELETE CASCADE,
                        FOREIGN KEY(target_id) REFERENCES nodes(id) ON DELETE CASCADE
                    );
                    CREATE INDEX IF NOT EXISTS idx_nodes_ws_name ON nodes(workspace_id, name);
                    CREATE INDEX IF NOT EXISTS idx_edges_ws_src ON edges(workspace_id, source_id);
                    CREATE INDEX IF NOT EXISTS idx_edges_ws_tgt ON edges(workspace_id, target_id);
                    CREATE INDEX IF NOT EXISTS idx_chunks_ws_file ON chunks(workspace_id, file_path);
                    """
                )
                conn.commit()
            finally:
                conn.close()

    def create_workspace(
        self,
        name: str,
        source_type: str = 'folder',
        source_path: str = '',
    ) -> Dict[str, Any]:
        ws_id = f"ws_{uuid.uuid4().hex[:10]}"
        created_at = datetime.datetime.utcnow().isoformat(timespec='seconds') + 'Z'
        clean_name = str(name or '').strip() or 'Untitled Workspace'
        with self._lock:
            conn = self._connect()
            try:
                conn.execute(
                    'INSERT INTO workspaces (id, name, source_type, source_path, created_at) VALUES (?, ?, ?, ?, ?)',
                    (ws_id, clean_name, source_type, source_path, created_at),
                )
                conn.commit()
            finally:
                conn.close()
        return self.get_workspace(ws_id) or {
            'id': ws_id,
            'name': clean_name,
            'source_type': source_type,
            'source_path': source_path,
            'created_at': created_at,
            'file_count': 0,
            'chunk_count': 0,
            'node_count': 0,
            'edge_count': 0,
        }

    def get_workspace(self, workspace_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                row = conn.execute(
                    'SELECT id, name, source_type, source_path, created_at FROM workspaces WHERE id = ?',
                    (workspace_id,),
                ).fetchone()
                if not row:
                    return None
                return self._hydrate_workspace_stats(conn, row)
            finally:
                conn.close()

    def _hydrate_workspace_stats(self, conn: sqlite3.Connection, row: sqlite3.Row) -> Dict[str, Any]:
        ws_id = row['id']
        file_count = conn.execute('SELECT COUNT(*) FROM documents WHERE workspace_id = ?', (ws_id,)).fetchone()[0]
        chunk_count = conn.execute('SELECT COUNT(*) FROM chunks WHERE workspace_id = ?', (ws_id,)).fetchone()[0]
        node_count = conn.execute('SELECT COUNT(*) FROM nodes WHERE workspace_id = ?', (ws_id,)).fetchone()[0]
        edge_count = conn.execute('SELECT COUNT(*) FROM edges WHERE workspace_id = ?', (ws_id,)).fetchone()[0]
        return {
            'id': ws_id,
            'name': row['name'],
            'source_type': row['source_type'],
            'source_path': row['source_path'],
            'created_at': row['created_at'],
            'file_count': file_count,
            'chunk_count': chunk_count,
            'node_count': node_count,
            'edge_count': edge_count,
        }

    def list_workspaces(self) -> List[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                rows = conn.execute(
                    'SELECT id, name, source_type, source_path, created_at FROM workspaces ORDER BY created_at DESC'
                ).fetchall()
                return [self._hydrate_workspace_stats(conn, r) for r in rows]
            finally:
                conn.close()

    def delete_workspace(self, workspace_id: str) -> bool:
        with self._lock:
            conn = self._connect()
            try:
                conn.execute('DELETE FROM chunks_fts WHERE workspace_id = ?', (workspace_id,))
                cur = conn.execute('DELETE FROM workspaces WHERE id = ?', (workspace_id,))
                conn.commit()
                return cur.rowcount > 0
            finally:
                conn.close()

    def _upsert_node(
        self,
        conn: sqlite3.Connection,
        workspace_id: str,
        name: str,
        node_type: str,
        file_path: str,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> int:
        row = conn.execute(
            'SELECT id FROM nodes WHERE workspace_id = ? AND name = ? AND node_type = ? AND file_path = ?',
            (workspace_id, name, node_type, file_path),
        ).fetchone()
        if row:
            return int(row[0])
        # Also reuse a global/unresolved node if file_path is empty or match defined node
        if not file_path:
            existing = conn.execute(
                'SELECT id FROM nodes WHERE workspace_id = ? AND name = ? AND node_type = ? LIMIT 1',
                (workspace_id, name, node_type),
            ).fetchone()
            if existing:
                return int(existing[0])
        cur = conn.execute(
            'INSERT INTO nodes (workspace_id, name, node_type, file_path, metadata_json) VALUES (?, ?, ?, ?, ?)',
            (workspace_id, name, node_type, file_path, json.dumps(metadata or {})),
        )
        return int(cur.lastrowid)

    def index_documents(self, workspace_id: str, docs: List[Dict[str, Any]]) -> Dict[str, Any]:
        with self._lock:
            conn = self._connect()
            try:
                node_cache: Dict[Tuple[str, str, str], int] = {}

                def get_node_id(name: str, n_type: str, f_path: str, meta: Optional[Dict[str, Any]] = None) -> int:
                    key = (name, n_type, f_path)
                    if key in node_cache:
                        return node_cache[key]
                    nid = self._upsert_node(conn, workspace_id, name, n_type, f_path, meta)
                    node_cache[key] = nid
                    return nid

                for doc in docs:
                    rel_path = str(doc.get('file_path') or '').strip()
                    ext = str(doc.get('ext') or '').lower()
                    text = str(doc.get('text') or '')
                    if not rel_path or not text.strip():
                        continue

                    doc_chunks = chunk_text(text, rel_path)
                    conn.execute(
                        'INSERT INTO documents (workspace_id, file_path, ext, chunk_count) VALUES (?, ?, ?, ?)',
                        (workspace_id, rel_path, ext, len(doc_chunks)),
                    )

                    for ch in doc_chunks:
                        conn.execute(
                            'INSERT INTO chunks (workspace_id, file_path, chunk_index, start_line, end_line, content) VALUES (?, ?, ?, ?, ?, ?)',
                            (workspace_id, rel_path, ch['chunk_index'], ch['start_line'], ch['end_line'], ch['content']),
                        )
                        conn.execute(
                            'INSERT INTO chunks_fts (content, file_path, workspace_id) VALUES (?, ?, ?)',
                            (ch['content'], rel_path, workspace_id),
                        )

                    parsed = parse_file_symbols(rel_path, text, ext=ext)
                    for n in parsed.get('nodes') or []:
                        get_node_id(n['name'], n['node_type'], n.get('file_path') or '', n.get('metadata'))
                    for e in parsed.get('edges') or []:
                        src_id = get_node_id(e['source_name'], e['source_type'], e.get('source_file') or '')
                        tgt_id = get_node_id(e['target_name'], e['target_type'], e.get('target_file') or '')
                        conn.execute(
                            'INSERT INTO edges (workspace_id, source_id, target_id, relation, weight) VALUES (?, ?, ?, ?, ?)',
                            (workspace_id, src_id, tgt_id, e['relation'], float(e.get('weight', 1.0))),
                        )

                conn.commit()
            finally:
                conn.close()
        return self.get_workspace(workspace_id) or {}

    def get_graph_overview(self, workspace_id: str, max_nodes: int = 80) -> Dict[str, Any]:
        cap = max(10, min(150, int(max_nodes or 80)))
        with self._lock:
            conn = self._connect()
            try:
                node_rows = conn.execute(
                    """
                    SELECT n.id, n.name, n.node_type, n.file_path,
                           (SELECT COUNT(*) FROM edges e WHERE e.source_id = n.id OR e.target_id = n.id) AS degree
                    FROM nodes n
                    WHERE n.workspace_id = ?
                    ORDER BY degree DESC, n.id ASC
                    LIMIT ?
                    """,
                    (workspace_id, cap),
                ).fetchall()
                nodes = [
                    {
                        'id': r['id'],
                        'name': r['name'],
                        'node_type': r['node_type'],
                        'file_path': r['file_path'],
                        'degree': r['degree'],
                    }
                    for r in node_rows
                ]
                node_ids = {n['id'] for n in nodes}
                edges = []
                if node_ids:
                    placeholders = ','.join('?' for _ in node_ids)
                    id_list = list(node_ids)
                    edge_rows = conn.execute(
                        f"""
                        SELECT source_id, target_id, relation, weight
                        FROM edges
                        WHERE workspace_id = ?
                          AND source_id IN ({placeholders})
                          AND target_id IN ({placeholders})
                        LIMIT 240
                        """,
                        [workspace_id, *id_list, *id_list],
                    ).fetchall()
                    edges = [
                        {
                            'source': r['source_id'],
                            'target': r['target_id'],
                            'relation': r['relation'],
                            'weight': r['weight'],
                        }
                        for r in edge_rows
                    ]
                return {'nodes': nodes, 'edges': edges}
            finally:
                conn.close()
