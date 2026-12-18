"""Sandbox environment status and safe chart file management."""

import importlib.util
import os
import re
import sys
from typing import Any, Dict, List, Optional

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SANDBOX_CHARTS_DIR = os.path.join(_BACKEND_DIR, 'generated_outputs', 'sandbox_charts')
_SAFE_CHART_RE = re.compile(r'^[A-Za-z0-9._-]+$')
_ALLOWED_CHART_EXTS = frozenset({'.png', '.svg'})


def sanitize_chart_filename(filename: str) -> str:
    """Strictly sanitize chart filename against path traversal."""
    raw = str(filename or '').strip()
    if not raw or '/' in raw or '\\' in raw or '..' in raw or '\x00' in raw:
        raise ValueError(f'Invalid chart filename: {filename}')
    clean = os.path.basename(raw)
    _, ext = os.path.splitext(clean)
    if not clean or clean in ('.', '..') or not _SAFE_CHART_RE.match(clean) or ext.lower() not in _ALLOWED_CHART_EXTS:
        raise ValueError(f'Invalid chart filename: {filename}')
    return clean


def list_sandbox_charts(charts_dir: Optional[str] = None, limit: int = 30) -> List[Dict[str, Any]]:
    target_dir = charts_dir or SANDBOX_CHARTS_DIR
    if not os.path.isdir(target_dir):
        return []
    items: List[Dict[str, Any]] = []
    for name in os.listdir(target_dir):
        try:
            clean = sanitize_chart_filename(name)
        except ValueError:
            continue
        full = os.path.join(target_dir, clean)
        if not os.path.isfile(full):
            continue
        st = os.stat(full)
        items.append({
            'filename': clean,
            'url': f'/api/sandbox/charts/{clean}',
            'size_bytes': st.st_size,
            'mtime': st.st_mtime,
        })
    items.sort(key=lambda x: x['mtime'], reverse=True)
    return items[:max(1, min(100, int(limit)))]


def delete_sandbox_chart(filename: str, charts_dir: Optional[str] = None) -> bool:
    clean = sanitize_chart_filename(filename)
    target_dir = charts_dir or SANDBOX_CHARTS_DIR
    full = os.path.join(target_dir, clean)
    if os.path.isfile(full):
        os.remove(full)
        return True
    return False


def get_sandbox_status(charts_dir: Optional[str] = None) -> Dict[str, Any]:
    packages = {
        pkg: (importlib.util.find_spec(pkg) is not None)
        for pkg in ('numpy', 'pandas', 'matplotlib', 'scipy')
    }
    return {
        'python_version': f'{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}',
        'packages': packages,
        'ready': True,
        'charts': list_sandbox_charts(charts_dir=charts_dir),
    }
