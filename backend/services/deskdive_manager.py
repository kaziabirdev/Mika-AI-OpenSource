"""Cross-platform DeskDive Manager & Stdio JSON-RPC MCP Client (Linux + Windows).

Follows Mika AI's `obscura_manager.py` conventions:
- Binary path resolution: `backend/bin/<name>` first, then `shutil.which("deskdive")`.
- Cross-platform release asset selection (`x86_64-unknown-linux-gnu` `.tar.gz` on Linux,
  `x86_64-pc-windows-msvc` `.zip` on Windows).
- `CREATE_NO_WINDOW` flag on Windows so no CMD window flashes.
- Safe stdio JSON-RPC MCP client with immediate `stop_session()` kill switch.
"""

import json
import os
import platform
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import threading
import zipfile
from typing import Any, Dict, List, Optional

import requests

from core.paths import get_backend_dir, get_bin_dir, get_resource_path

BACKEND_DIR = str(get_backend_dir())
BIN_DIR = str(get_bin_dir(ensure=False))
DESKDIVE_RELEASES_API = 'https://api.github.com/repos/lymvista/DeskDive/releases/latest'

CREATE_NO_WINDOW = 0x08000000 if sys.platform == 'win32' else 0


def _subprocess_creationflags() -> int:
    return CREATE_NO_WINDOW if sys.platform == 'win32' else 0


def get_binary_name() -> str:
    return 'deskdive.exe' if platform.system().lower() == 'windows' else 'deskdive'


def get_target_triple_hint() -> str:
    sys_name = platform.system().lower()
    if sys_name == 'windows':
        return 'x86_64-pc-windows-msvc'
    return 'x86_64-unknown-linux-gnu'


def get_deskdive_binary_path() -> Optional[str]:
    """Return user/bundled `bin/<binary_name>` if present, else `shutil.which('deskdive')`."""
    bin_name = get_binary_name()
    local_path = os.path.join(BIN_DIR, bin_name)
    if os.path.isfile(local_path):
        return local_path
    bundled_path = str(get_resource_path("backend", "bin", bin_name))
    if os.path.isfile(bundled_path):
        return bundled_path
    return shutil.which('deskdive')


def run_doctor(binary_path: Optional[str] = None, timeout: int = 10) -> Dict[str, Any]:
    """Run `deskdive doctor --json` and return parsed JSON or diagnostic dict."""
    exe = binary_path or get_deskdive_binary_path()
    if not exe:
        return {'ok': False, 'error': 'DeskDive binary is not installed.'}
    try:
        proc = subprocess.run(
            [exe, 'doctor', '--json'],
            capture_output=True,
            text=True,
            timeout=timeout,
            stdin=subprocess.DEVNULL,
            creationflags=_subprocess_creationflags(),
        )
        raw = (proc.stdout or '').strip()
        if raw:
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, dict):
                    parsed.setdefault('ok', proc.returncode == 0)
                    return parsed
            except json.JSONDecodeError:
                pass
        return {
            'ok': proc.returncode == 0,
            'returncode': proc.returncode,
            'stdout': raw,
            'stderr': (proc.stderr or '').strip(),
        }
    except Exception as exc:
        return {'ok': False, 'error': str(exc)}


def get_deskdive_status() -> Dict[str, Any]:
    exe = get_deskdive_binary_path()
    doctor = run_doctor(exe) if exe else None
    return {
        'installed': bool(exe),
        'binary_path': exe,
        'os': platform.system(),
        'arch': platform.machine(),
        'target': get_target_triple_hint(),
        'ready': bool(doctor and doctor.get('ok', False)),
        'doctor': doctor,
    }


def _select_release_asset(assets: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    is_win = platform.system().lower() == 'windows'
    target_hint = get_target_triple_hint().lower()
    expected_ext = '.zip' if is_win else '.tar.gz'

    for asset in assets:
        name = str(asset.get('name') or '').lower()
        if target_hint in name and name.endswith(expected_ext):
            return asset

    # Fallback: match OS + archive extension
    os_token = 'windows' if is_win else 'linux'
    for asset in assets:
        name = str(asset.get('name') or '').lower()
        if os_token in name and name.endswith(expected_ext):
            return asset
    return None


def _safe_extract_binary(archive_path: str, dest_dir: str, binary_name: str) -> str:
    os.makedirs(dest_dir, exist_ok=True)
    target_lower = binary_name.lower()
    dest_path = os.path.join(dest_dir, binary_name)

    with tempfile.TemporaryDirectory(prefix='deskdive_extract_') as tmp:
        if archive_path.lower().endswith('.zip'):
            with zipfile.ZipFile(archive_path, 'r') as zf:
                for info in zf.infolist():
                    if os.path.basename(info.filename).lower() == target_lower:
                        with zf.open(info, 'r') as src, open(dest_path, 'wb') as out:
                            shutil.copyfileobj(src, out)
                        break
        else:
            with tarfile.open(archive_path, 'r:*') as tf:
                for member in tf.getmembers():
                    if member.isfile() and os.path.basename(member.name).lower() == target_lower:
                        src = tf.extractfile(member)
                        if src is None:
                            continue
                        with src, open(dest_path, 'wb') as out:
                            shutil.copyfileobj(src, out)
                        break

    if not os.path.isfile(dest_path) or os.path.getsize(dest_path) == 0:
        raise FileNotFoundError(f"Binary '{binary_name}' was not found inside release archive.")

    if platform.system().lower() != 'windows':
        cur_mode = os.stat(dest_path).st_mode
        os.chmod(dest_path, cur_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)

    return dest_path


def install_deskdive() -> Dict[str, Any]:
    """Fetch latest `lymvista/DeskDive` release for host OS, install to `backend/bin/`, verify doctor."""
    os.makedirs(BIN_DIR, exist_ok=True)
    headers = {'Accept': 'application/vnd.github+json', 'User-Agent': 'Mika-AI-DeskDive-Setup'}
    resp = requests.get(DESKDIVE_RELEASES_API, headers=headers, timeout=20)
    resp.raise_for_status()
    release = resp.json()
    assets = release.get('assets') or []
    asset = _select_release_asset(assets)
    if not asset:
        raise RuntimeError(
            f"No DeskDive release asset found matching {get_target_triple_hint()} "
            f"(available: {[a.get('name') for a in assets]})."
        )

    download_url = asset['browser_download_url']
    asset_name = asset['name']
    binary_name = get_binary_name()

    with tempfile.TemporaryDirectory(prefix='deskdive_dl_') as tmp_dir:
        archive_path = os.path.join(tmp_dir, asset_name)
        with requests.get(download_url, stream=True, timeout=(15, 120), allow_redirects=True) as dl:
            dl.raise_for_status()
            with open(archive_path, 'wb') as f:
                for chunk in dl.iter_content(chunk_size=1024 * 1024):
                    if chunk:
                        f.write(chunk)

        installed_path = _safe_extract_binary(archive_path, BIN_DIR, binary_name)

    doctor = run_doctor(installed_path)
    return {
        'ok': True,
        'installed': True,
        'version': release.get('tag_name'),
        'asset_name': asset_name,
        'binary_path': installed_path,
        'doctor': doctor,
    }


class DeskDiveMCPClient:
    """Lightweight stdio JSON-RPC MCP client for `deskdive mcp`."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._proc: Optional[subprocess.Popen] = None
        self._req_id = 0
        self._initialized = False

    def _next_id(self) -> int:
        self._req_id += 1
        return self._req_id

    def start(self, binary_path: Optional[str] = None) -> None:
        with self._lock:
            if self._proc and self._proc.poll() is None:
                return
            exe = binary_path or get_deskdive_binary_path()
            if not exe:
                raise FileNotFoundError('DeskDive binary is not installed.')
            self._proc = subprocess.Popen(
                [exe, 'mcp'],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                bufsize=1,
                creationflags=_subprocess_creationflags(),
            )
            self._initialized = False
            self._initialize_locked()

    def _send_locked(self, payload: Dict[str, Any]) -> None:
        if not self._proc or not self._proc.stdin:
            raise RuntimeError('DeskDive MCP process is not running.')
        self._proc.stdin.write(json.dumps(payload) + '\n')
        self._proc.stdin.flush()

    def _recv_locked(self) -> Dict[str, Any]:
        if not self._proc or not self._proc.stdout:
            raise RuntimeError('DeskDive MCP stdout unavailable.')
        line = self._proc.stdout.readline()
        if not line:
            raise RuntimeError('DeskDive MCP process closed stdout unexpectedly.')
        return json.loads(line)

    def _initialize_locked(self) -> Dict[str, Any]:
        req_id = self._next_id()
        self._send_locked({
            'jsonrpc': '2.0',
            'id': req_id,
            'method': 'initialize',
            'params': {
                'protocolVersion': '2024-11-05',
                'capabilities': {},
                'clientInfo': {'name': 'Mika-AI', 'version': '1.0.0'},
            },
        })
        resp = self._recv_locked()
        self._send_locked({'jsonrpc': '2.0', 'method': 'notifications/initialized'})
        self._initialized = True
        return resp

    def call_tool(self, tool_name: str, arguments: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        with self._lock:
            if not self._proc or self._proc.poll() is not None:
                raise RuntimeError('DeskDive MCP session is not active.')
            req_id = self._next_id()
            self._send_locked({
                'jsonrpc': '2.0',
                'id': req_id,
                'method': 'tools/call',
                'params': {
                    'name': tool_name,
                    'arguments': arguments or {},
                },
            })
            return self._recv_locked()

    def stop_session(self) -> bool:
        """Immediately halt any active DeskDive MCP session (`terminate()` -> `kill()`)."""
        with self._lock:
            proc = self._proc
            self._proc = None
            self._initialized = False
        if not proc:
            return False
        try:
            proc.terminate()
            try:
                proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                proc.kill()
        except Exception:
            pass
        return True


deskdive_client = DeskDiveMCPClient()
