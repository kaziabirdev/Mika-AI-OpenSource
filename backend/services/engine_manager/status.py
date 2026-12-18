"""Live status, package availability, and disk usage inspection for offline engines."""

import importlib
import importlib.util
import os
import threading
from typing import Any, Dict, List, Optional

from services.engine_manager.catalog import ENGINE_CATALOG, get_catalog_entry, get_engine_dir

_JOBS_LOCK = threading.Lock()
_JOBS: Dict[str, Dict[str, Any]] = {}

ACTIVE_JOB_STATES = ('queued', 'installing_pkg', 'downloading_weights')


def get_job_snapshot(engine_id: str) -> Dict[str, Any]:
    """Return a safe copy of the current background job state for engine_id."""
    with _JOBS_LOCK:
        job = _JOBS.get(engine_id)
        if not job:
            return {
                'state': 'idle',
                'progress_pct': 0,
                'stage_label': '',
                'error': None,
            }
        return {
            'state': job.get('state', 'idle'),
            'progress_pct': int(job.get('progress_pct', 0)),
            'stage_label': str(job.get('stage_label') or ''),
            'error': job.get('error'),
        }


def update_job_state(
    engine_id: str,
    *,
    state: Optional[str] = None,
    progress_pct: Optional[int] = None,
    stage_label: Optional[str] = None,
    error: Optional[str] = None,
    clear_error: bool = False,
    cancel_event: Optional[threading.Event] = None,
) -> None:
    """Thread-safely update background job tracking for an engine."""
    with _JOBS_LOCK:
        job = _JOBS.setdefault(
            engine_id,
            {
                'state': 'idle',
                'progress_pct': 0,
                'stage_label': '',
                'error': None,
                'cancel_event': None,
            },
        )
        if state is not None:
            job['state'] = state
        if progress_pct is not None:
            job['progress_pct'] = max(0, min(100, int(progress_pct)))
        if stage_label is not None:
            job['stage_label'] = stage_label
        if clear_error:
            job['error'] = None
        elif error is not None:
            job['error'] = error
        if cancel_event is not None:
            job['cancel_event'] = cancel_event


def get_cancel_event(engine_id: str) -> Optional[threading.Event]:
    with _JOBS_LOCK:
        job = _JOBS.get(engine_id)
        return job.get('cancel_event') if job else None


def check_packages_installed(import_names: List[str]) -> bool:
    """Dynamically probe package availability after invalidating import caches."""
    importlib.invalidate_caches()
    for mod in import_names or []:
        try:
            if importlib.util.find_spec(mod) is None:
                return False
        except Exception:
            return False
    return True


def compute_dir_size_mb(path: str) -> float:
    """Compute total size on disk in MB for a directory."""
    if not os.path.isdir(path):
        return 0.0
    total_bytes = 0
    for root, _dirs, files in os.walk(path):
        for fname in files:
            fpath = os.path.join(root, fname)
            try:
                total_bytes += os.path.getsize(fpath)
            except OSError:
                pass
    return round(total_bytes / (1024 * 1024), 2)


def has_local_weights(engine_id: str) -> bool:
    """Return True if local weights or ready marker exist in the engine directory."""
    try:
        target_dir = get_engine_dir(engine_id)
    except ValueError:
        return False
    if not os.path.isdir(target_dir):
        return False
    marker = os.path.join(target_dir, '.ready.json')
    if os.path.isfile(marker):
        return True
    for _root, _dirs, files in os.walk(target_dir):
        for fname in files:
            if not fname.endswith('.part') and not fname.endswith('.tmp'):
                return True
    return False


def get_engine_status(engine_id: str) -> Optional[Dict[str, Any]]:
    """Return merged catalog, package, disk, and job status for one engine."""
    spec = get_catalog_entry(engine_id)
    if not spec:
        return None

    engine_dir = get_engine_dir(spec['id'])
    pkg_ok = check_packages_installed(spec['import_names'])
    weights_ok = has_local_weights(spec['id'])
    installed = bool(pkg_ok and weights_ok)
    disk_mb = compute_dir_size_mb(engine_dir)
    job = get_job_snapshot(spec['id'])

    state = job['state']
    progress_pct = job['progress_pct']
    stage_label = job['stage_label']
    if state in ('idle', 'cancelled') and installed:
        state = 'ready'
        progress_pct = 100
        stage_label = 'Ready'
    elif state == 'idle' and not installed:
        stage_label = 'Package missing' if not pkg_ok else 'Weights not downloaded'

    return {
        **spec,
        'installed': installed,
        'packages_installed': pkg_ok,
        'weights_downloaded': weights_ok,
        'size_on_disk_mb': disk_mb,
        'storage_dir': engine_dir,
        'state': state,
        'progress_pct': progress_pct,
        'stage_label': stage_label,
        'error': job['error'],
    }


def get_engines_status() -> Dict[str, Any]:
    """Return status for all allowlisted offline engines plus aggregate totals."""
    engines: List[Dict[str, Any]] = []
    total_disk_mb = 0.0
    any_installing = False

    for item in ENGINE_CATALOG:
        st = get_engine_status(item['id'])
        if st:
            engines.append(st)
            total_disk_mb += float(st.get('size_on_disk_mb') or 0.0)
            if st.get('state') in ACTIVE_JOB_STATES:
                any_installing = True

    return {
        'engines': engines,
        'total_disk_mb': round(total_disk_mb, 2),
        'any_installing': any_installing,
    }
