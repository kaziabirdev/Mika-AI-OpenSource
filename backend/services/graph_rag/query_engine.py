"""Hybrid FTS5 + 1-to-2 Hop Knowledge Graph Retrieval Engine."""

import re
from typing import Any, Dict, List, Optional, Set, Tuple

from services.graph_rag.graph_store import KnowledgeGraphStore

_TOKEN_RE = re.compile(r'[A-Za-z0-9_]{2,}')


def _extract_query_tokens(query: str) -> List[str]:
    seen: Set[str] = set()
    tokens: List[str] = []
    for tok in _TOKEN_RE.findall(str(query or '')):
        low = tok.lower()
        if low in ('the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'how', 'does', 'where', 'are'):
            continue
        if low not in seen:
            seen.add(low)
            tokens.append(tok)
    return tokens[:12]


def query_workspace(
    store: KnowledgeGraphStore,
    query: str,
    workspace_id: Optional[str] = None,
    limit: int = 8,
) -> Dict[str, Any]:
    """
    Hybrid Graph + FTS5 retrieval:
    1. Seed chunks via SQLite FTS5 & seed nodes via symbol/entity name matching.
    2. Traverse 1-to-2 hops across graph edges (IMPORTS, CALLS, DEFINES, INHERITS, MENTIONS).
    3. Rank & return cross-file context_markdown, matched_nodes, related_edges, and sources.
    """
    tokens = _extract_query_tokens(query)
    if not tokens:
        return {
            'context_markdown': '',
            'matched_nodes': [],
            'related_edges': [],
            'sources': [],
        }

    cap = max(1, min(20, int(limit or 8)))
    fts_expr = ' OR '.join(f'"{t}"' for t in tokens)

    with store._lock:
        conn = store._connect()
        try:
            ws_filter = 'AND workspace_id = ?' if workspace_id else ''
            ws_params: List[Any] = [workspace_id] if workspace_id else []

            # 1. Seed chunks from FTS5
            fts_rows = conn.execute(
                f"""
                SELECT file_path, content, workspace_id, bm25(chunks_fts) AS rank_score
                FROM chunks_fts
                WHERE chunks_fts MATCH ? {ws_filter}
                ORDER BY rank_score ASC
                LIMIT ?
                """,
                [fts_expr, *ws_params, cap * 2],
            ).fetchall()

            chunk_scores: Dict[Tuple[str, str], Dict[str, Any]] = {}
            for r in fts_rows:
                key = (r['workspace_id'], r['file_path'])
                score = 10.0 - float(r['rank_score'] or 0.0)
                if key not in chunk_scores or score > chunk_scores[key]['score']:
                    chunk_scores[key] = {
                        'workspace_id': r['workspace_id'],
                        'file_path': r['file_path'],
                        'content': r['content'],
                        'score': score,
                        'hop': 0,
                    }

            # 2. Seed nodes matching query tokens
            like_clauses = ' OR '.join('LOWER(name) LIKE ?' for _ in tokens)
            like_params = [f'%{t.lower()}%' for t in tokens]
            node_ws_filter = 'AND workspace_id = ?' if workspace_id else ''
            seed_node_rows = conn.execute(
                f"""
                SELECT id, workspace_id, name, node_type, file_path
                FROM nodes
                WHERE ({like_clauses}) {node_ws_filter}
                LIMIT 20
                """,
                [*like_params, *ws_params],
            ).fetchall()

            visited_nodes: Dict[int, Dict[str, Any]] = {}
            frontier_ids: List[int] = []
            for r in seed_node_rows:
                nid = int(r['id'])
                visited_nodes[nid] = {
                    'id': nid,
                    'workspace_id': r['workspace_id'],
                    'name': r['name'],
                    'node_type': r['node_type'],
                    'file_path': r['file_path'],
                    'hop': 0,
                }
                frontier_ids.append(nid)

            # 3. 1-to-2 hop graph neighborhood traversal
            related_edges: List[Dict[str, Any]] = []
            seen_edge_keys: Set[Tuple[int, int, str]] = set()
            for hop in (1, 2):
                if not frontier_ids:
                    break
                placeholders = ','.join('?' for _ in frontier_ids)
                edge_rows = conn.execute(
                    f"""
                    SELECT e.source_id, e.target_id, e.relation, e.weight,
                           ns.name AS src_name, ns.node_type AS src_type, ns.file_path AS src_file, ns.workspace_id AS ws_id,
                           nt.name AS tgt_name, nt.node_type AS tgt_type, nt.file_path AS tgt_file
                    FROM edges e
                    JOIN nodes ns ON ns.id = e.source_id
                    JOIN nodes nt ON nt.id = e.target_id
                    WHERE e.source_id IN ({placeholders}) OR e.target_id IN ({placeholders})
                    LIMIT 80
                    """,
                    [*frontier_ids, *frontier_ids],
                ).fetchall()

                next_frontier: List[int] = []
                for er in edge_rows:
                    sid = int(er['source_id'])
                    tid = int(er['target_id'])
                    rel = er['relation']
                    ekey = (sid, tid, rel)
                    if ekey not in seen_edge_keys:
                        seen_edge_keys.add(ekey)
                        related_edges.append({
                            'source': er['src_name'],
                            'target': er['tgt_name'],
                            'relation': rel,
                            'weight': er['weight'],
                        })
                    if sid not in visited_nodes:
                        visited_nodes[sid] = {
                            'id': sid,
                            'workspace_id': er['ws_id'],
                            'name': er['src_name'],
                            'node_type': er['src_type'],
                            'file_path': er['src_file'],
                            'hop': hop,
                        }
                        next_frontier.append(sid)
                    if tid not in visited_nodes:
                        visited_nodes[tid] = {
                            'id': tid,
                            'workspace_id': er['ws_id'],
                            'name': er['tgt_name'],
                            'node_type': er['tgt_type'],
                            'file_path': er['tgt_file'],
                            'hop': hop,
                        }
                        next_frontier.append(tid)
                frontier_ids = next_frontier[:25]

            # Pull chunks for connected files discovered via graph traversal
            for node_info in visited_nodes.values():
                fpath = node_info.get('file_path') or ''
                ws_id = node_info.get('workspace_id') or ''
                if not fpath:
                    continue
                hop_bonus = 6.0 if node_info['hop'] == 0 else (3.5 if node_info['hop'] == 1 else 2.0)
                key = (ws_id, fpath)
                if key in chunk_scores:
                    chunk_scores[key]['score'] += hop_bonus
                else:
                    ch_row = conn.execute(
                        'SELECT content FROM chunks WHERE workspace_id = ? AND file_path = ? ORDER BY chunk_index ASC LIMIT 1',
                        (ws_id, fpath),
                    ).fetchone()
                    if ch_row:
                        chunk_scores[key] = {
                            'workspace_id': ws_id,
                            'file_path': fpath,
                            'content': ch_row['content'],
                            'score': hop_bonus,
                            'hop': node_info['hop'],
                        }
        finally:
            conn.close()

    ranked = sorted(chunk_scores.values(), key=lambda x: x['score'], reverse=True)[:cap]
    matched_nodes = sorted(visited_nodes.values(), key=lambda n: n['hop'])[:24]

    sources: List[Dict[str, str]] = []
    context_parts: List[str] = []
    if related_edges:
        edge_lines = [f"- {e['source']} --[{e['relation']}]--> {e['target']}" for e in related_edges[:15]]
        context_parts.append("### Knowledge Graph Relationships\n" + "\n".join(edge_lines))

    for item in ranked:
        fpath = item['file_path']
        snippet = str(item['content'] or '').strip()
        sources.append({
            'title': fpath.rsplit('/', 1)[-1] or fpath,
            'file_path': fpath,
            'snippet': snippet[:220],
        })
        context_parts.append(f"### File: `{fpath}`\n```\n{snippet[:1600]}\n```")

    return {
        'context_markdown': '\n\n'.join(context_parts).strip(),
        'matched_nodes': matched_nodes,
        'related_edges': related_edges[:25],
        'sources': sources,
    }
