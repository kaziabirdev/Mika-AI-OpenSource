"""
Obscura Binary Manager & Auto-Setup for Mika AI.
Handles strict full-render asset selection, resumable Pause/Resume/Cancel downloads,
dual binary extraction (obscura + obscura-worker), metadata tracking, and Uninstall.
"""

import datetime
import glob
import json
import os
import platform
import re
import shutil
import stat
import subprocess
import tarfile
import tempfile
import threading
import time
import zipfile
from typing import Any, Callable, Dict, Optional

import requests

from core.paths import get_backend_dir, get_bin_dir, get_resource_path

BACKEND_DIR = str(get_backend_dir())
BIN_DIR = str(get_bin_dir(ensure=False))
META_PATH = os.path.join(BIN_DIR, 'obscura_meta.json')
PARTIAL_META_PATH = os.path.join(BIN_DIR, 'obscura_download.json')
OBSCURA_RELEASES_API = 'https://api.github.com/repos/h4ckf0r0day/obscura/releases/latest'
OBSCURA_RELEASES_WEB = 'https://github.com/h4ckf0r0day/obscura/releases/latest'

_install_lock = threading.Lock()
_pause_event = threading.Event()
_cancel_event = threading.Event()
_worker_thread: Optional[threading.Thread] = None

_install_state: Dict[str, Any] = {
    'state': 'not_installed',  # 'not_installed' | 'downloading' | 'paused' | 'extracting' | 'installed' | 'error'
    'downloaded_bytes': 0,
    'total_bytes': 0,
    'percent': 0,
    'speed_bps': 0,
    'asset_name': None,
    'download_url': None,
    'install_progress': None,
    'install_error': None,
}

_caps_cache_lock = threading.Lock()
_caps_cache: Dict[str, Dict[str, Any]] = {}
_version_cache: Dict[str, Optional[str]] = {}


def _get_binary_filename() -> str:
    return 'obscura.exe' if platform.system().lower() == 'windows' else 'obscura'


def _get_worker_filename() -> str:
    return 'obscura-worker.exe' if platform.system().lower() == 'windows' else 'obscura-worker'


def _get_platform_label() -> str:
    sys_name = platform.system().lower() or 'unknown'
    arch = platform.machine().lower() or 'unknown'
    return f"{sys_name}-{arch}"


def _read_json_file(path: str) -> Dict[str, Any]:
    try:
        if os.path.isfile(path):
            with open(path, 'r', encoding='utf-8') as f:
                data = json.load(f)
                return data if isinstance(data, dict) else {}
    except Exception:
        pass
    return {}


def _write_json_file(path: str, data: Dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp_path = path + '.tmp'
    with open(tmp_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2)
    os.replace(tmp_path, path)


def _remove_file_quiet(path: Optional[str]) -> None:
    if path and os.path.isfile(path):
        try:
            os.remove(path)
        except OSError:
            pass


def _find_partial_files() -> list:
    if not os.path.isdir(BIN_DIR):
        return []
    return sorted(glob.glob(os.path.join(BIN_DIR, '*.part')))


def get_obscura_binary_path() -> Optional[str]:
    """
    Checks writable user bin/obscura first, then read-only bundled backend/bin,
    then falls back to system PATH via shutil.which('obscura').
    """
    bin_name = _get_binary_filename()
    local_candidate = os.path.join(BIN_DIR, bin_name)
    if os.path.isfile(local_candidate):
        if platform.system().lower() == 'windows' or os.access(local_candidate, os.X_OK):
            return local_candidate
        try:
            os.chmod(local_candidate, 0o755)
            if os.access(local_candidate, os.X_OK):
                return local_candidate
        except OSError:
            pass

    bundled_candidate = str(get_resource_path('backend', 'bin', bin_name))
    if os.path.isfile(bundled_candidate) and (
        platform.system().lower() == 'windows' or os.access(bundled_candidate, os.X_OK)
    ):
        return bundled_candidate

    return shutil.which('obscura')


def detect_cli_capabilities(binary_path: Optional[str] = None) -> Dict[str, Any]:
    """
    Returns verified Obscura CLI capabilities for full-render builds without
    hanging on interactive `--help` probes.
    """
    path = binary_path or get_obscura_binary_path()
    if not path or not os.path.isfile(path):
        return {'available': False, 'flags': {}}

    meta = _read_json_file(META_PATH)
    render_capable = _is_binary_render_capable(path, meta)
    return {
        'available': True,
        'render_capable': render_capable,
        'flags': {
            'fetch_markdown': True,
            'serve_cdp': render_capable,
        },
    }


def _is_binary_render_capable(binary_path: Optional[str], meta: Dict[str, Any]) -> bool:
    if not binary_path or not os.path.isfile(binary_path):
        return False

    asset_name = str(meta.get('asset_name') or '').lower()
    if 'no-render' in asset_name:
        return False
    if meta.get('render_capable') is False:
        return False

    local_bin = os.path.join(BIN_DIR, _get_binary_filename())
    if os.path.abspath(binary_path) == os.path.abspath(local_bin):
        worker_path = os.path.join(BIN_DIR, _get_worker_filename())
        if not os.path.isfile(worker_path):
            return False
        if meta.get('render_capable') is True:
            return True
        # Heuristic if meta was removed manually: full-render builds are >65 MB
        try:
            if os.path.getsize(binary_path) < 65 * 1024 * 1024:
                return False
        except OSError:
            return False
    return True


def get_obscura_version(binary_path: Optional[str] = None) -> Optional[str]:
    path = binary_path or get_obscura_binary_path()
    if not path or not os.path.isfile(path):
        return None

    meta = _read_json_file(META_PATH)
    if meta.get('version'):
        return str(meta['version'])

    try:
        mtime = os.path.getmtime(path)
    except OSError:
        mtime = 0
    cache_key = f"{path}:{mtime}"

    with _caps_cache_lock:
        if cache_key in _version_cache:
            return _version_cache[cache_key]

    version_str: Optional[str] = None
    try:
        cnw = 0x08000000 if sys.platform == 'win32' else 0
        proc = subprocess.run(
            [path, '--version'],
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=3,
            creationflags=cnw,
        )
        out = ((proc.stdout or '') + ' ' + (proc.stderr or '')).strip()
        if proc.returncode == 0 and out:
            version_str = out.splitlines()[0].strip()[:80] or None
    except Exception:
        version_str = None

    with _caps_cache_lock:
        _version_cache[cache_key] = version_str
    return version_str


def _select_release_asset(assets: list) -> Optional[Dict[str, Any]]:
    """
    Selects the best full-render Obscura release archive for the current OS/arch.
    STRICTLY EXCLUDES any asset with 'no-render' in its filename.
    Prefers stealth full-render builds first, then standard full-render builds.
    """
    sys_name = platform.system().lower()
    arch = platform.machine().lower()

    if sys_name == 'linux':
        os_tokens = ('linux',)
    elif sys_name == 'darwin':
        os_tokens = ('macos', 'darwin', 'mac', 'osx')
    elif sys_name == 'windows':
        os_tokens = ('windows', 'win64', 'win32', 'win')
    else:
        os_tokens = (sys_name,)

    if arch in ('x86_64', 'amd64', 'x64'):
        arch_tokens = ('x86_64', 'amd64', 'x64')
    elif arch in ('aarch64', 'arm64'):
        arch_tokens = ('aarch64', 'arm64')
    else:
        arch_tokens = (arch,)

    best_asset = None
    best_score = -1

    for asset in assets or []:
        name = str(asset.get('name') or '').lower()
        if not name:
            continue
        if name.endswith(('.sha256', '.sig', '.asc', '.txt', '.md')) or name == 'sha256sums':
            continue
        if 'no-render' in name:
            continue

        if not any(tok in name for tok in os_tokens):
            continue
        if not any(tok in name for tok in arch_tokens):
            continue

        score = 40
        if 'stealth' in name:
            score += 10
        if 'webgl-preview' in name:
            score -= 5
        if sys_name == 'windows' and name.endswith('.zip'):
            score += 5
        elif sys_name != 'windows' and name.endswith(('.tar.gz', '.tgz')):
            score += 5

        if score > best_score:
            best_score = score
            best_asset = asset

    return best_asset


def _extract_binaries_from_archive(archive_path: str, asset_name: str, extract_dir: str) -> Dict[str, Optional[str]]:
    lower_name = asset_name.lower()
    primary_names = {'obscura', 'obscura.exe'}
    worker_names = {'obscura-worker', 'obscura-worker.exe'}

    if lower_name.endswith(('.tar.gz', '.tgz', '.tar')):
        with tarfile.open(archive_path, 'r:*') as tf:
            for member in tf.getmembers():
                member_path = os.path.abspath(os.path.join(extract_dir, member.name))
                if not member_path.startswith(os.path.abspath(extract_dir) + os.sep) and member_path != os.path.abspath(extract_dir):
                    continue
                if member.isfile():
                    tf.extract(member, extract_dir)
    elif lower_name.endswith('.zip'):
        with zipfile.ZipFile(archive_path, 'r') as zf:
            for info in zf.infolist():
                member_path = os.path.abspath(os.path.join(extract_dir, info.filename))
                if not member_path.startswith(os.path.abspath(extract_dir) + os.sep):
                    continue
                zf.extract(info, extract_dir)
    else:
        return {'obscura': archive_path, 'worker': None}

    found: Dict[str, Optional[str]] = {'obscura': None, 'worker': None}
    for root, _, files in os.walk(extract_dir):
        for fname in files:
            low = fname.lower()
            candidate = os.path.join(root, fname)
            if not os.path.isfile(candidate) or os.path.getsize(candidate) <= 0:
                continue
            if low in primary_names:
                found['obscura'] = candidate
            elif low in worker_names:
                found['worker'] = candidate
            elif found['obscura'] is None and low.startswith('obscura') and 'worker' not in low and not low.endswith(('.md', '.txt', '.json')):
                found['obscura'] = candidate
    return found


def _format_progress(asset_name: str, downloaded: int, total: int, speed_bps: float) -> str:
    pct = min(99, int((downloaded * 100) / total)) if total > 0 else 0
    mb_done = downloaded / (1024 * 1024)
    speed_mb = speed_bps / (1024 * 1024)
    if total > 0:
        mb_tot = total / (1024 * 1024)
        speed_part = f" • {speed_mb:.1f} MB/s" if speed_mb >= 0.05 else ""
        return f"Downloading {asset_name}: {pct}% ({mb_done:.1f}/{mb_tot:.1f} MB){speed_part}"
    return f"Downloading {asset_name}: {mb_done:.1f} MB"


def _set_executable(path: str) -> None:
    if platform.system().lower() != 'windows':
        os.chmod(path, stat.S_IRWXU | stat.S_IRGRP | stat.S_IXGRP | stat.S_IROTH | stat.S_IXOTH)


def _fetch_latest_release_metadata(headers: Dict[str, str]) -> Dict[str, Any]:
    """
    Fetches release tag & assets from GitHub API, falling back to GitHub's
    public web release expanded_assets page if api.github.com is rate-limited.
    """
    try:
        resp = requests.get(OBSCURA_RELEASES_API, headers=headers, timeout=15)
        if resp.status_code == 200:
            return resp.json() or {}
        if resp.status_code not in (403, 429):
            resp.raise_for_status()
    except requests.HTTPError:
        raise
    except Exception:
        pass

    web_headers = {'User-Agent': headers.get('User-Agent', 'MikaAI-ObscuraManager/1.0')}
    rel_resp = requests.get(OBSCURA_RELEASES_WEB, headers=web_headers, allow_redirects=True, timeout=15)
    rel_resp.raise_for_status()
    tag = rel_resp.url.rstrip('/').split('/')[-1]
    if not tag or tag == 'latest':
        raise RuntimeError("Could not determine latest Obscura release tag.")

    ea_url = f"https://github.com/h4ckf0r0day/obscura/releases/expanded_assets/{tag}"
    ea_resp = requests.get(ea_url, headers=web_headers, timeout=15)
    ea_resp.raise_for_status()

    rel_paths = re.findall(r'/h4ckf0r0day/obscura/releases/download/[^\s"<>]+', ea_resp.text)
    seen = set()
    assets = []
    for rel_path in rel_paths:
        if rel_path in seen:
            continue
        seen.add(rel_path)
        assets.append({
            'name': rel_path.rsplit('/', 1)[-1],
            'browser_download_url': f"https://github.com{rel_path}",
            'size': 0,
        })
    return {'tag_name': tag, 'assets': assets}


def _run_install_worker() -> None:
    try:
        headers = {'User-Agent': 'MikaAI-ObscuraManager/1.0', 'Accept': 'application/vnd.github+json'}
        partial_meta = _read_json_file(PARTIAL_META_PATH)

        with _install_lock:
            asset_name = _install_state.get('asset_name') or partial_meta.get('asset_name')
            download_url = _install_state.get('download_url') or partial_meta.get('download_url')
            total_size = int(_install_state.get('total_bytes') or partial_meta.get('total_bytes') or 0)
            release_tag = partial_meta.get('version')

        if not asset_name or not download_url:
            with _install_lock:
                _install_state['state'] = 'downloading'
                _install_state['install_progress'] = 'Fetching latest full-render Obscura release...'
                _install_state['install_error'] = None

            release_data = _fetch_latest_release_metadata(headers)
            release_tag = release_data.get('tag_name')
            asset = _select_release_asset(release_data.get('assets') or [])
            if not asset or not asset.get('browser_download_url'):
                raise RuntimeError(f"No compatible full-render Obscura release found for {_get_platform_label()}.")

            asset_name = str(asset['name'])
            download_url = str(asset['browser_download_url'])
            total_size = int(asset.get('size') or 0)

        os.makedirs(BIN_DIR, exist_ok=True)
        part_path = os.path.join(BIN_DIR, f"{asset_name}.part")
        existing_bytes = os.path.getsize(part_path) if os.path.isfile(part_path) else 0

        _write_json_file(PARTIAL_META_PATH, {
            'asset_name': asset_name,
            'download_url': download_url,
            'total_bytes': total_size,
            'version': release_tag,
        })

        with _install_lock:
            _install_state['state'] = 'downloading'
            _install_state['asset_name'] = asset_name
            _install_state['download_url'] = download_url
            _install_state['total_bytes'] = total_size
            _install_state['downloaded_bytes'] = existing_bytes
            _install_state['percent'] = int((existing_bytes * 100) / total_size) if total_size > 0 else 0
            _install_state['speed_bps'] = 0
            _install_state['install_error'] = None
            _install_state['install_progress'] = _format_progress(asset_name, existing_bytes, total_size, 0)

        if _cancel_event.is_set():
            _remove_file_quiet(part_path)
            _remove_file_quiet(PARTIAL_META_PATH)
            return
        if _pause_event.is_set():
            with _install_lock:
                _install_state['state'] = 'paused'
                _install_state['speed_bps'] = 0
                _install_state['install_progress'] = 'Download paused'
            return

        # Skip download if .part already reached full expected size
        if not (total_size > 0 and existing_bytes >= total_size):
            dl_headers = dict(headers)
            if existing_bytes > 0:
                dl_headers['Range'] = f"bytes={existing_bytes}-"

            with requests.get(download_url, headers=dl_headers, stream=True, timeout=60) as dl:
                if existing_bytes > 0 and dl.status_code == 416:
                    pass
                else:
                    dl.raise_for_status()
                    is_resumed = existing_bytes > 0 and dl.status_code == 206
                    mode = 'ab' if is_resumed else 'wb'
                    downloaded = existing_bytes if is_resumed else 0

                    if not total_size:
                        try:
                            cl = int(dl.headers.get('Content-Length') or 0)
                            total_size = (downloaded + cl) if is_resumed and cl > 0 else cl
                        except (TypeError, ValueError):
                            total_size = 0

                    last_tick = time.monotonic()
                    bytes_since_tick = 0
                    current_speed = 0.0

                    with open(part_path, mode) as f:
                        for chunk in dl.iter_content(chunk_size=65536):
                            if _cancel_event.is_set():
                                f.close()
                                _remove_file_quiet(part_path)
                                _remove_file_quiet(PARTIAL_META_PATH)
                                with _install_lock:
                                    _install_state['state'] = 'installed' if get_obscura_binary_path() else 'not_installed'
                                    _install_state['downloaded_bytes'] = 0
                                    _install_state['total_bytes'] = 0
                                    _install_state['percent'] = 0
                                    _install_state['speed_bps'] = 0
                                    _install_state['install_progress'] = None
                                    _install_state['install_error'] = None
                                return

                            if _pause_event.is_set():
                                f.flush()
                                f.close()
                                pct = min(99, int((downloaded * 100) / total_size)) if total_size > 0 else 0
                                with _install_lock:
                                    _install_state['state'] = 'paused'
                                    _install_state['downloaded_bytes'] = downloaded
                                    _install_state['total_bytes'] = total_size
                                    _install_state['percent'] = pct
                                    _install_state['speed_bps'] = 0
                                    _install_state['install_progress'] = f"Paused at {pct}%"
                                return

                            if not chunk:
                                continue
                            f.write(chunk)
                            downloaded += len(chunk)
                            bytes_since_tick += len(chunk)

                            now = time.monotonic()
                            elapsed = now - last_tick
                            if elapsed >= 0.35:
                                current_speed = bytes_since_tick / elapsed
                                last_tick = now
                                bytes_since_tick = 0

                            pct = min(99, int((downloaded * 100) / total_size)) if total_size > 0 else 0
                            with _install_lock:
                                _install_state['downloaded_bytes'] = downloaded
                                _install_state['total_bytes'] = total_size
                                _install_state['percent'] = pct
                                _install_state['speed_bps'] = int(current_speed)
                                _install_state['install_progress'] = _format_progress(
                                    asset_name, downloaded, total_size, current_speed
                                )

        if not os.path.isfile(part_path) or os.path.getsize(part_path) == 0:
            raise RuntimeError("Downloaded Obscura archive is empty.")

        with _install_lock:
            _install_state['state'] = 'extracting'
            _install_state['speed_bps'] = 0
            _install_state['percent'] = 99
            _install_state['install_progress'] = 'Extracting obscura & obscura-worker into backend/bin...'

        with tempfile.TemporaryDirectory(prefix='mika_obscura_extract_') as extract_dir:
            extracted = _extract_binaries_from_archive(part_path, asset_name, extract_dir)
            primary_src = extracted.get('obscura')
            worker_src = extracted.get('worker')

            if not primary_src or not os.path.isfile(primary_src):
                raise RuntimeError(f"Could not locate obscura executable inside {asset_name}.")

            dest_primary = os.path.join(BIN_DIR, _get_binary_filename())
            tmp_primary = dest_primary + '.tmp'
            shutil.copy2(primary_src, tmp_primary)
            _set_executable(tmp_primary)
            os.replace(tmp_primary, dest_primary)

            if worker_src and os.path.isfile(worker_src):
                dest_worker = os.path.join(BIN_DIR, _get_worker_filename())
                tmp_worker = dest_worker + '.tmp'
                shutil.copy2(worker_src, tmp_worker)
                _set_executable(tmp_worker)
                os.replace(tmp_worker, dest_worker)

        _remove_file_quiet(part_path)
        _remove_file_quiet(PARTIAL_META_PATH)

        with _caps_cache_lock:
            _caps_cache.clear()
            _version_cache.clear()

        detected_version = release_tag or get_obscura_version(dest_primary)
        _write_json_file(META_PATH, {
            'asset_name': asset_name,
            'version': detected_version,
            'render_capable': 'no-render' not in asset_name.lower(),
            'has_worker': os.path.isfile(os.path.join(BIN_DIR, _get_worker_filename())),
            'installed_at': datetime.datetime.now().isoformat(),
            'binary_size': os.path.getsize(dest_primary),
        })

        with _install_lock:
            _install_state['state'] = 'installed'
            _install_state['percent'] = 100
            _install_state['speed_bps'] = 0
            _install_state['install_progress'] = 'Installed'
            _install_state['install_error'] = None
    except Exception as exc:
        with _install_lock:
            _install_state['state'] = 'error'
            _install_state['speed_bps'] = 0
            _install_state['install_progress'] = None
            _install_state['install_error'] = str(exc)


def _start_worker_thread() -> None:
    global _worker_thread
    _worker_thread = threading.Thread(target=_run_install_worker, daemon=True)
    _worker_thread.start()


def install_obscura_async(force_fresh: bool = False) -> bool:
    """
    Starts a fresh download (or resumes an existing .part download unless force_fresh=True).
    Returns True if a worker was started, False if already downloading/extracting.
    """
    with _install_lock:
        if _install_state['state'] in ('downloading', 'extracting'):
            return False
        if force_fresh:
            for p in _find_partial_files():
                _remove_file_quiet(p)
            _remove_file_quiet(PARTIAL_META_PATH)
            _install_state['downloaded_bytes'] = 0
            _install_state['total_bytes'] = 0
            _install_state['percent'] = 0
            _install_state['asset_name'] = None
            _install_state['download_url'] = None

        _pause_event.clear()
        _cancel_event.clear()
        _install_state['state'] = 'downloading'
        _install_state['install_error'] = None
        _install_state['install_progress'] = 'Starting download...'

    _start_worker_thread()
    return True


def pause_obscura_install() -> Dict[str, Any]:
    """Pauses an active download while keeping the .part file intact."""
    with _install_lock:
        if _install_state['state'] == 'downloading':
            _pause_event.set()
            _install_state['state'] = 'paused'
            _install_state['speed_bps'] = 0
            pct = _install_state.get('percent', 0)
            _install_state['install_progress'] = f"Paused at {pct}%"
    return get_obscura_status()


def resume_obscura_install() -> Dict[str, Any]:
    """Resumes a paused or partial download from its .part byte offset."""
    with _install_lock:
        if _install_state['state'] in ('downloading', 'extracting'):
            return get_obscura_status()
        _pause_event.clear()
        _cancel_event.clear()
        _install_state['state'] = 'downloading'
        _install_state['install_error'] = None
        _install_state['install_progress'] = 'Resuming download...'

    _start_worker_thread()
    return get_obscura_status()


def cancel_obscura_install() -> Dict[str, Any]:
    """Aborts an active/paused download and deletes all .part files."""
    _cancel_event.set()
    _pause_event.clear()
    for p in _find_partial_files():
        _remove_file_quiet(p)
    _remove_file_quiet(PARTIAL_META_PATH)

    installed = bool(get_obscura_binary_path())
    with _install_lock:
        _install_state['state'] = 'installed' if installed else 'not_installed'
        _install_state['downloaded_bytes'] = 0
        _install_state['total_bytes'] = 0
        _install_state['percent'] = 100 if installed else 0
        _install_state['speed_bps'] = 0
        _install_state['asset_name'] = None
        _install_state['download_url'] = None
        _install_state['install_progress'] = None
        _install_state['install_error'] = None
    return get_obscura_status()


def uninstall_obscura(stop_session_fn: Optional[Callable[[], Any]] = None) -> Dict[str, Any]:
    """Stops any active browser session and removes Obscura binaries, metadata, and partial files."""
    _cancel_event.set()
    _pause_event.clear()

    if stop_session_fn is not None:
        try:
            stop_session_fn()
        except Exception:
            pass

    for fname in ('obscura', 'obscura.exe', 'obscura-worker', 'obscura-worker.exe'):
        _remove_file_quiet(os.path.join(BIN_DIR, fname))
    _remove_file_quiet(META_PATH)
    _remove_file_quiet(PARTIAL_META_PATH)
    for p in _find_partial_files():
        _remove_file_quiet(p)

    with _caps_cache_lock:
        _caps_cache.clear()
        _version_cache.clear()

    with _install_lock:
        _install_state['state'] = 'not_installed'
        _install_state['downloaded_bytes'] = 0
        _install_state['total_bytes'] = 0
        _install_state['percent'] = 0
        _install_state['speed_bps'] = 0
        _install_state['asset_name'] = None
        _install_state['download_url'] = None
        _install_state['install_progress'] = None
        _install_state['install_error'] = None

    return get_obscura_status()


def get_obscura_status() -> Dict[str, Any]:
    """
    Returns full Obscura installation, render-capability, and resumable download state.
    """
    binary_path = get_obscura_binary_path()
    installed = bool(binary_path)
    meta = _read_json_file(META_PATH) if installed else {}
    partial_meta = _read_json_file(PARTIAL_META_PATH)
    part_files = _find_partial_files()
    has_partial = len(part_files) > 0

    render_capable = _is_binary_render_capable(binary_path, meta) if installed else False
    needs_reinstall = bool(installed and not render_capable)
    version = get_obscura_version(binary_path) if installed else None

    with _install_lock:
        state = _install_state['state']
        downloaded_bytes = int(_install_state['downloaded_bytes'])
        total_bytes = int(_install_state['total_bytes'])
        percent = int(_install_state['percent'])
        speed_bps = int(_install_state['speed_bps'])
        asset_name = _install_state['asset_name'] or meta.get('asset_name') or partial_meta.get('asset_name')
        install_progress = _install_state['install_progress']
        install_error = _install_state['install_error']

    # Reconcile initial/idle state with disk state
    if state in ('not_installed', 'installed'):
        if has_partial:
            state = 'paused'
            try:
                downloaded_bytes = os.path.getsize(part_files[0])
            except OSError:
                downloaded_bytes = 0
            total_bytes = int(partial_meta.get('total_bytes') or total_bytes or 0)
            percent = min(99, int((downloaded_bytes * 100) / total_bytes)) if total_bytes > 0 else 0
            install_progress = f"Paused at {percent}%"
        elif installed:
            state = 'installed'
            percent = 100
        else:
            state = 'not_installed'
            percent = 0

    installing = state in ('downloading', 'extracting')

    return {
        'installed': installed,
        'binary_path': binary_path,
        'version': version,
        'platform': _get_platform_label(),
        'state': state,
        'installing': installing,
        'downloaded_bytes': downloaded_bytes,
        'total_bytes': total_bytes,
        'percent': percent,
        'speed_bps': speed_bps,
        'asset_name': asset_name,
        'has_partial_download': has_partial,
        'install_progress': install_progress,
        'install_error': install_error,
        'render_capable': render_capable,
        'needs_reinstall': needs_reinstall,
    }
