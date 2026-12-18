"""AST security guard for Local Python Data Sandbox."""

import ast
from typing import Any, Dict

MAX_SANDBOX_CODE_CHARS = 25000

BLOCKED_MODULES = frozenset({
    'os', 'sys', 'subprocess', 'shutil', 'socket', 'ctypes', 'importlib',
    'urllib', 'requests', 'http', 'ftplib', 'telnetlib', 'pickle', 'marshal',
    'pty', 'signal', 'multiprocessing',
})

BLOCKED_BUILTINS = frozenset({
    'eval', 'exec', 'compile', '__import__', 'breakpoint', 'input',
})

BLOCKED_DUNDERS = frozenset({
    '__subclasses__', '__globals__', '__builtins__', '__class__',
    '__mro__', '__bases__', '__code__', '__closure__',
})


def validate_sandbox_code(code: str) -> Dict[str, Any]:
    """Parse Python source with stdlib ast and block unsafe imports, builtins, and dunders."""
    src = str(code or '')
    if not src.strip():
        return {'allowed': False, 'reason': 'Code cannot be empty.'}
    if len(src) > MAX_SANDBOX_CODE_CHARS:
        return {
            'allowed': False,
            'reason': f'Code exceeds maximum allowed length of {MAX_SANDBOX_CODE_CHARS} characters.',
        }

    try:
        tree = ast.parse(src, mode='exec')
    except SyntaxError as err:
        return {'allowed': False, 'reason': f'SyntaxError at line {err.lineno}: {err.msg}'}

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = str(alias.name or '').split('.')[0].strip()
                if root in BLOCKED_MODULES:
                    return {'allowed': False, 'reason': f'Blocked import: "{root}" is not permitted in sandbox.'}
        elif isinstance(node, ast.ImportFrom):
            root = str(node.module or '').split('.')[0].strip()
            if root in BLOCKED_MODULES:
                return {'allowed': False, 'reason': f'Blocked import: "{root}" is not permitted in sandbox.'}
        elif isinstance(node, ast.Name):
            if node.id in BLOCKED_BUILTINS:
                return {'allowed': False, 'reason': f'Blocked builtin: "{node.id}" is not permitted in sandbox.'}
            if node.id in BLOCKED_DUNDERS:
                return {'allowed': False, 'reason': f'Blocked attribute/name: "{node.id}" is not permitted in sandbox.'}
        elif isinstance(node, ast.Attribute):
            if node.attr in BLOCKED_DUNDERS:
                return {'allowed': False, 'reason': f'Blocked dunder access: ".{node.attr}" is not permitted in sandbox.'}

    return {'allowed': True, 'reason': ''}
