"""Isolated subprocess runner for AST-guarded local Python data execution."""

import os
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from typing import Any, Dict, List, Optional

from .ast_guard import validate_sandbox_code
from .status import SANDBOX_CHARTS_DIR, sanitize_chart_filename

MAX_OUTPUT_CHARS = 16384

_BOOTSTRAP_TEMPLATE = '''
import os as _os
import sys as _sys
import uuid as _uuid

_CHART_DIR = {chart_out_dir!r}
_DATA_FILE = {data_file_path!r}
_USER_CODE_FILE = {user_code_path!r}

try:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as _plt

    def _mika_save_all_figs(*args, **kwargs):
        for fignum in list(_plt.get_fignums()):
            fig = _plt.figure(fignum)
            out_name = f"chart_{{_uuid.uuid4().hex[:10]}}.png"
            fig.savefig(_os.path.join(_CHART_DIR, out_name), dpi=140, bbox_inches='tight')
        _plt.close('all')

    _plt.show = _mika_save_all_figs
except Exception:
    _plt = None

with open(_USER_CODE_FILE, 'r', encoding='utf-8') as _f:
    _src = _f.read()

_ns = {{
    '__name__': '__main__',
    'DATA_FILE': _DATA_FILE,
}}
exec(compile(_src, 'sandbox_code.py', 'exec'), _ns)

if _plt is not None and _plt.get_fignums():
    _mika_save_all_figs()
'''


def _truncate_output(text: str) -> str:
    s = str(text or '')
    if len(s) <= MAX_OUTPUT_CHARS:
        return s
    return s[:MAX_OUTPUT_CHARS] + '\n...[output truncated at 16 KB]...'


def execute_python_sandbox(
    code: str,
    timeout: int = 15,
    data_file_path: Optional[str] = None,
    charts_dir: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Validate code via ast_guard and execute in an isolated `python -I` subprocess
    inside a temporary directory with strict timeout and output caps.
    """
    guard = validate_sandbox_code(code)
    if not guard['allowed']:
        return {
            'ok': False,
            'stdout': '',
            'stderr': '',
            'charts': [],
            'elapsed_ms': 0,
            'blocked_reason': guard['reason'],
        }

    try:
        eff_timeout = max(3, min(30, int(timeout)))
    except (TypeError, ValueError):
        eff_timeout = 15

    target_charts_dir = charts_dir or SANDBOX_CHARTS_DIR
    os.makedirs(target_charts_dir, exist_ok=True)

    tmp_dir = tempfile.mkdtemp(prefix='mika_py_sandbox_')
    chart_out_dir = os.path.join(tmp_dir, '_charts_out')
    os.makedirs(chart_out_dir, exist_ok=True)

    mounted_data: Optional[str] = None
    if data_file_path and os.path.isfile(data_file_path):
        ext = os.path.splitext(data_file_path)[1].lower()
        if ext in ('.csv', '.json', '.xlsx', '.xls', '.txt', '.tsv'):
            mounted_data = os.path.join(tmp_dir, f'data_input{ext}')
            shutil.copy2(data_file_path, mounted_data)

    user_code_path = os.path.join(tmp_dir, 'user_code.py')
    with open(user_code_path, 'w', encoding='utf-8') as f:
        f.write(code)

    bootstrap_path = os.path.join(tmp_dir, '_bootstrap.py')
    with open(bootstrap_path, 'w', encoding='utf-8') as f:
        f.write(
            _BOOTSTRAP_TEMPLATE.format(
                chart_out_dir=chart_out_dir,
                data_file_path=mounted_data,
                user_code_path=user_code_path,
            )
        )

    t0 = time.monotonic()
    try:
        cnw = 0x08000000 if sys.platform == 'win32' else 0
        if getattr(sys, 'frozen', False):
            sandbox_cmd = [sys.executable, '--sandbox-bootstrap', bootstrap_path]
        else:
            sandbox_cmd = [sys.executable, '-I', bootstrap_path]
        proc = subprocess.run(
            sandbox_cmd,
            cwd=tmp_dir,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=eff_timeout,
            creationflags=cnw,
        )
        elapsed_ms = int((time.monotonic() - t0) * 1000)
        stdout = _truncate_output(proc.stdout)
        stderr = _truncate_output(proc.stderr)
        ok = proc.returncode == 0
    except subprocess.TimeoutExpired as exc:
        elapsed_ms = int((time.monotonic() - t0) * 1000)
        stdout = _truncate_output((exc.stdout or b'').decode('utf-8', errors='replace') if isinstance(exc.stdout, bytes) else (exc.stdout or ''))
        stderr = _truncate_output(f'Execution timed out after {eff_timeout}s.')
        ok = False
    except Exception as exc:
        elapsed_ms = int((time.monotonic() - t0) * 1000)
        stdout = ''
        stderr = _truncate_output(f'Sandbox execution error: {exc}')
        ok = False

    saved_charts: List[Dict[str, str]] = []
    try:
        candidate_dirs = [chart_out_dir, tmp_dir]
        for cdir in candidate_dirs:
            if not os.path.isdir(cdir):
                continue
            for entry in sorted(os.listdir(cdir)):
                _, ext = os.path.splitext(entry)
                if ext.lower() not in ('.png', '.svg'):
                    continue
                src_file = os.path.join(cdir, entry)
                if not os.path.isfile(src_file) or os.path.getsize(src_file) <= 0:
                    continue
                out_name = sanitize_chart_filename(f'sb_{uuid.uuid4().hex[:12]}{ext.lower()}')
                shutil.copy2(src_file, os.path.join(target_charts_dir, out_name))
                saved_charts.append({
                    'filename': out_name,
                    'url': f'/api/sandbox/charts/{out_name}',
                })
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)

    return {
        'ok': ok,
        'stdout': stdout,
        'stderr': stderr,
        'charts': saved_charts,
        'elapsed_ms': elapsed_ms,
        'blocked_reason': None,
    }
