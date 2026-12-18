"""AST & structural symbol extractor for Python, JS/TS, and documentation files."""

import ast
import os
import re
from typing import Any, Dict, List, Set, Tuple

_JS_IMPORT_RE = re.compile(
    r'''(?:import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\))''',
    re.MULTILINE,
)
_JS_CLASS_RE = re.compile(r'\bclass\s+([A-Za-z_$][\w$]*)(?:\s+extends\s+([A-Za-z_$][\w$]*))?')
_JS_FUNC_RE = re.compile(
    r'(?:^|\n)\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\('
)
_JS_ARROW_RE = re.compile(
    r'(?:^|\n)\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>'
)
_MD_HEADING_RE = re.compile(r'^(#{1,4})\s+(.+?)\s*$', re.MULTILINE)
_CAP_ENTITY_RE = re.compile(r'\b([A-Z][a-zA-Z0-9]{2,}(?:\s+[A-Z][a-zA-Z0-9]{2,})?)\b')
_COMMON_STOP_ENTITIES = {
    'The', 'This', 'That', 'These', 'Those', 'When', 'Where', 'Which', 'While',
    'With', 'From', 'Into', 'About', 'After', 'Before', 'True', 'False', 'None',
    'Note', 'Warning', 'Important', 'Example', 'Returns', 'Args', 'Raises',
}


def _add_node(
    nodes_map: Dict[Tuple[str, str, str], Dict[str, Any]],
    name: str,
    node_type: str,
    file_path: str,
    metadata: Dict[str, Any] = None,
) -> None:
    clean_name = str(name or '').strip()[:160]
    if not clean_name:
        return
    key = (clean_name, node_type, file_path)
    if key not in nodes_map:
        nodes_map[key] = {
            'name': clean_name,
            'node_type': node_type,
            'file_path': file_path,
            'metadata': metadata or {},
        }


def _add_edge(
    edges_list: List[Dict[str, Any]],
    seen_edges: Set[Tuple[str, str, str, str, str]],
    src_name: str,
    src_type: str,
    src_file: str,
    tgt_name: str,
    tgt_type: str,
    tgt_file: str,
    relation: str,
    weight: float = 1.0,
) -> None:
    s_name = str(src_name or '').strip()[:160]
    t_name = str(tgt_name or '').strip()[:160]
    if not s_name or not t_name:
        return
    sig = (s_name, src_type, t_name, tgt_type, relation)
    if sig in seen_edges:
        return
    seen_edges.add(sig)
    edges_list.append({
        'source_name': s_name,
        'source_type': src_type,
        'source_file': src_file,
        'target_name': t_name,
        'target_type': tgt_type,
        'target_file': tgt_file,
        'relation': relation,
        'weight': weight,
    })


def _extract_python_ast(file_path: str, content: str) -> Dict[str, Any]:
    nodes_map: Dict[Tuple[str, str, str], Dict[str, Any]] = {}
    edges: List[Dict[str, Any]] = []
    seen_edges: Set[Tuple[str, str, str, str, str]] = set()

    file_label = os.path.basename(file_path) or file_path
    _add_node(nodes_map, file_path, 'file', file_path, {'basename': file_label})

    try:
        tree = ast.parse(content)
    except SyntaxError:
        return {'nodes': list(nodes_map.values()), 'edges': edges}

    def _get_call_name(call_node: ast.Call) -> str:
        func = call_node.func
        if isinstance(func, ast.Name):
            return func.id
        if isinstance(func, ast.Attribute):
            return func.attr
        return ''

    def _visit_calls(fn_node: ast.AST, fn_name: str) -> None:
        for sub in ast.walk(fn_node):
            if isinstance(sub, ast.Call):
                callee = _get_call_name(sub)
                if callee and callee != fn_name and len(callee) > 1:
                    _add_node(nodes_map, callee, 'function', '')
                    _add_edge(
                        edges, seen_edges,
                        fn_name, 'function', file_path,
                        callee, 'function', '',
                        'CALLS', 0.8,
                    )

    for node in tree.body:
        if isinstance(node, ast.Import):
            for alias in node.names:
                mod_name = alias.name
                _add_node(nodes_map, mod_name, 'module', '')
                _add_edge(
                    edges, seen_edges,
                    file_path, 'file', file_path,
                    mod_name, 'module', '',
                    'IMPORTS', 1.0,
                )
        elif isinstance(node, ast.ImportFrom):
            mod_name = node.module or ''
            if mod_name:
                _add_node(nodes_map, mod_name, 'module', '')
                _add_edge(
                    edges, seen_edges,
                    file_path, 'file', file_path,
                    mod_name, 'module', '',
                    'IMPORTS', 1.0,
                )
        elif isinstance(node, ast.ClassDef):
            _add_node(nodes_map, node.name, 'class', file_path, {'line': node.lineno})
            _add_edge(
                edges, seen_edges,
                file_path, 'file', file_path,
                node.name, 'class', file_path,
                'DEFINES', 1.2,
            )
            for base in node.bases:
                base_name = base.id if isinstance(base, ast.Name) else (base.attr if isinstance(base, ast.Attribute) else '')
                if base_name:
                    _add_node(nodes_map, base_name, 'class', '')
                    _add_edge(
                        edges, seen_edges,
                        node.name, 'class', file_path,
                        base_name, 'class', '',
                        'INHERITS', 1.1,
                    )
            for item in node.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    method_name = f"{node.name}.{item.name}"
                    _add_node(nodes_map, method_name, 'function', file_path, {'line': item.lineno})
                    _add_edge(
                        edges, seen_edges,
                        node.name, 'class', file_path,
                        method_name, 'function', file_path,
                        'DEFINES', 1.0,
                    )
                    _visit_calls(item, method_name)
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            _add_node(nodes_map, node.name, 'function', file_path, {'line': node.lineno})
            _add_edge(
                edges, seen_edges,
                file_path, 'file', file_path,
                node.name, 'function', file_path,
                'DEFINES', 1.1,
            )
            _visit_calls(node, node.name)

    return {'nodes': list(nodes_map.values()), 'edges': edges}


def _extract_js_ts(file_path: str, content: str) -> Dict[str, Any]:
    nodes_map: Dict[Tuple[str, str, str], Dict[str, Any]] = {}
    edges: List[Dict[str, Any]] = []
    seen_edges: Set[Tuple[str, str, str, str, str]] = set()

    _add_node(nodes_map, file_path, 'file', file_path, {'basename': os.path.basename(file_path)})

    for m in _JS_IMPORT_RE.finditer(content):
        mod = (m.group(1) or m.group(2) or '').strip()
        if mod:
            _add_node(nodes_map, mod, 'module', '')
            _add_edge(
                edges, seen_edges,
                file_path, 'file', file_path,
                mod, 'module', '',
                'IMPORTS', 1.0,
            )

    for m in _JS_CLASS_RE.finditer(content):
        cls_name = m.group(1)
        base_name = m.group(2)
        _add_node(nodes_map, cls_name, 'class', file_path)
        _add_edge(
            edges, seen_edges,
            file_path, 'file', file_path,
            cls_name, 'class', file_path,
            'DEFINES', 1.2,
        )
        if base_name:
            _add_node(nodes_map, base_name, 'class', '')
            _add_edge(
                edges, seen_edges,
                cls_name, 'class', file_path,
                base_name, 'class', '',
                'INHERITS', 1.0,
            )

    for regex in (_JS_FUNC_RE, _JS_ARROW_RE):
        for m in regex.finditer(content):
            fn_name = m.group(1)
            _add_node(nodes_map, fn_name, 'function', file_path)
            _add_edge(
                edges, seen_edges,
                file_path, 'file', file_path,
                fn_name, 'function', file_path,
                'DEFINES', 1.0,
            )

    return {'nodes': list(nodes_map.values()), 'edges': edges}


def _extract_document_entities(file_path: str, content: str) -> Dict[str, Any]:
    nodes_map: Dict[Tuple[str, str, str], Dict[str, Any]] = {}
    edges: List[Dict[str, Any]] = []
    seen_edges: Set[Tuple[str, str, str, str, str]] = set()

    _add_node(nodes_map, file_path, 'file', file_path, {'basename': os.path.basename(file_path)})

    heading_count = 0
    for m in _MD_HEADING_RE.finditer(content):
        heading = m.group(2).strip()
        if heading and len(heading) > 2:
            _add_node(nodes_map, heading, 'concept', file_path)
            _add_edge(
                edges, seen_edges,
                file_path, 'file', file_path,
                heading, 'concept', file_path,
                'DEFINES', 1.1,
            )
            heading_count += 1
            if heading_count >= 25:
                break

    entity_counts: Dict[str, int] = {}
    for m in _CAP_ENTITY_RE.finditer(content[:25000]):
        ent = m.group(1).strip()
        if ent in _COMMON_STOP_ENTITIES or len(ent) < 3:
            continue
        entity_counts[ent] = entity_counts.get(ent, 0) + 1

    top_entities = sorted(entity_counts.items(), key=lambda item: item[1], reverse=True)[:15]
    for ent, _cnt in top_entities:
        _add_node(nodes_map, ent, 'concept', '')
        _add_edge(
            edges, seen_edges,
            file_path, 'file', file_path,
            ent, 'concept', '',
            'MENTIONS', 0.8,
        )

    return {'nodes': list(nodes_map.values()), 'edges': edges}


def parse_file_symbols(file_path: str, content: str, ext: str = '') -> Dict[str, Any]:
    """Extracts AST/structural nodes and relation edges for a single source or doc file."""
    eff_ext = (ext or os.path.splitext(file_path)[1]).lower()
    if eff_ext == '.py':
        return _extract_python_ast(file_path, content)
    if eff_ext in ('.js', '.jsx', '.ts', '.tsx'):
        return _extract_js_ts(file_path, content)
    return _extract_document_entities(file_path, content)
