"""Thread-safe background installer, canceller, and weight cleaner for offline engines."""

import importlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

from services.engine_manager.catalog import get_catalog_entry, get_engine_dir
from services.engine_manager.status import (
    ACTIVE_JOB_STATES,
    check_packages_installed,
    get_cancel_event,
    get_engine_status,
    get_job_snapshot,
    update_job_state,
)

PipRunnerFn = Callable[[List[str], threading.Event, Callable[[int, str], None]], None]
WeightFetcherFn = Callable[[Dict[str, Any], str, threading.Event, Callable[[int, str], None]], None]

_HOOKS_LOCK = threading.Lock()
_PIP_RUNNER: Optional[PipRunnerFn] = None
_WEIGHT_FETCHER: Optional[WeightFetcherFn] = None


class EngineInstallCancelled(RuntimeError):
    """Raised internally when an in-progress engine install is cancelled."""


def set_installer_hooks(
    pip_runner: Optional[PipRunnerFn] = None,
    weight_fetcher: Optional[WeightFetcherFn] = None,
) -> None:
    """Register or reset injectable pip/weight hooks (used by unit tests)."""
    global _PIP_RUNNER, _WEIGHT_FETCHER
    with _HOOKS_LOCK:
        _PIP_RUNNER = pip_runner
        _WEIGHT_FETCHER = weight_fetcher


def _get_hooks() -> Tuple[PipRunnerFn, WeightFetcherFn]:
    with _HOOKS_LOCK:
        return (
            _PIP_RUNNER or _default_pip_runner,
            _WEIGHT_FETCHER or _default_weight_fetcher,
        )


def _default_pip_runner(
    packages: List[str],
    cancel_event: threading.Event,
    progress_cb: Callable[[int, str], None],
) -> None:
    """Install allowlisted packages into the active Python venv safely."""
    if not packages:
        return
    if cancel_event.is_set():
        raise EngineInstallCancelled('Cancelled before package installation')

    if getattr(sys, 'frozen', False):
        raise RuntimeError(
            "Runtime pip package installation is unavailable in the standalone packaged desktop app "
            "(the application bundle is immutable). Pre-bundled engines work out of the box, or run "
            "Mika AI from a Python virtual environment to install extra pip packages."
        )

    progress_cb(25, f"Installing {', '.join(packages)}...")
    cnw = 0x08000000 if sys.platform == 'win32' else 0
    cmd = [sys.executable, '-m', 'pip', 'install', '--no-input', *packages]
    proc = subprocess.Popen(
        cmd,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        creationflags=cnw,
    )
    output_lines: List[str] = []
    pct = 28
    try:
        while proc.poll() is None:
            if cancel_event.is_set():
                proc.terminate()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
                raise EngineInstallCancelled('Cancelled during pip install')
            pct = min(52, pct + 3)
            progress_cb(pct, f"Installing {', '.join(packages)}...")
            time.sleep(0.25)

        remaining = proc.stdout.read() if proc.stdout else ''
        if remaining:
            output_lines.extend(remaining.splitlines()[-10:])
        if cancel_event.is_set():
            raise EngineInstallCancelled('Cancelled during pip install')
        if proc.returncode != 0:
            tail = ' | '.join(line.strip() for line in output_lines if line.strip())[-300:]
            raise RuntimeError(tail or f'pip install failed with exit code {proc.returncode}')
    finally:
        if proc.stdout:
            try:
                proc.stdout.close()
            except Exception:
                pass

    importlib.invalidate_caches()
    progress_cb(55, 'Packages installed')


def _default_weight_fetcher(
    spec: Dict[str, Any],
    target_dir: str,
    cancel_event: threading.Event,
    progress_cb: Callable[[int, str], None],
) -> None:
    """Pre-fetch model weights into target_dir for the given allowlisted engine."""
    if cancel_event.is_set():
        raise EngineInstallCancelled('Cancelled before downloading weights')

    os.makedirs(target_dir, exist_ok=True)
    engine_id = spec['id']
    progress_cb(65, f"Downloading {spec['name']} weights...")

    if engine_id.startswith('whisper_'):
        from faster_whisper import WhisperModel  # type: ignore

        model_size = spec.get('model_size') or 'base'
        WhisperModel(model_size, device='cpu', compute_type='int8', download_root=target_dir)
    elif engine_id == 'kokoro_tts':
        from kokoro import KPipeline  # type: ignore

        KPipeline(lang_code='a')
    elif engine_id == 'rapid_ocr':
        from rapidocr_onnxruntime import RapidOCR  # type: ignore

        RapidOCR()

    if cancel_event.is_set():
        raise EngineInstallCancelled('Cancelled after weight download')

    progress_cb(95, 'Finalizing local engine...')
    marker_path = os.path.join(target_dir, '.ready.json')
    with open(marker_path, 'w', encoding='utf-8') as f:
        json.dump(
            {
                'engine_id': engine_id,
                'model_size': spec.get('model_size'),
                'ready': True,
            },
            f,
            indent=2,
        )


def _run_install_worker(engine_id: str, cancel_event: threading.Event) -> None:
    spec = get_catalog_entry(engine_id)
    if not spec:
        return
    target_dir = get_engine_dir(engine_id)
    tmp_dir = tempfile.mkdtemp(prefix=f'mika_eng_{engine_id}_')
    pip_runner, weight_fetcher = _get_hooks()

    def report(pct: int, label: str) -> None:
        if cancel_event.is_set():
            raise EngineInstallCancelled('Install cancelled')
        update_job_state(engine_id, progress_pct=pct, stage_label=label)

    try:
        if cancel_event.is_set():
            raise EngineInstallCancelled('Install cancelled')

        if not check_packages_installed(spec['import_names']):
            update_job_state(
                engine_id,
                state='installing_pkg',
                progress_pct=25,
                stage_label=f"Installing {', '.join(spec['packages'])}...",
            )
            pip_runner(spec['packages'], cancel_event, report)
            importlib.invalidate_caches()
        else:
            update_job_state(
                engine_id,
                state='installing_pkg',
                progress_pct=55,
                stage_label='Packages already installed',
            )

        if cancel_event.is_set():
            raise EngineInstallCancelled('Install cancelled')

        update_job_state(
            engine_id,
            state='downloading_weights',
            progress_pct=60,
            stage_label=f"Downloading {spec['name']} weights...",
        )
        weight_fetcher(spec, target_dir, cancel_event, report)

        if cancel_event.is_set():
            raise EngineInstallCancelled('Install cancelled')

        os.makedirs(target_dir, exist_ok=True)
        marker_path = os.path.join(target_dir, '.ready.json')
        if not os.path.isfile(marker_path):
            with open(marker_path, 'w', encoding='utf-8') as f:
                json.dump({'engine_id': engine_id, 'ready': True}, f, indent=2)

        update_job_state(
            engine_id,
            state='ready',
            progress_pct=100,
            stage_label='Ready',
            clear_error=True,
        )
    except EngineInstallCancelled:
        shutil.rmtree(target_dir, ignore_errors=True)
        update_job_state(
            engine_id,
            state='cancelled',
            progress_pct=0,
            stage_label='Cancelled',
            clear_error=True,
        )
    except Exception as exc:
        update_job_state(
            engine_id,
            state='error',
            progress_pct=0,
            stage_label='Install failed',
            error=str(exc),
        )
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def start_engine_install(
    engine_id: str,
    internet_enabled: bool = True,
) -> Tuple[Optional[Dict[str, Any]], int]:
    """Start background installation for an allowlisted engine."""
    spec = get_catalog_entry(engine_id)
    if not spec:
        return None, 404

    if not internet_enabled:
        return {
            'ok': False,
            'offline_blocked': True,
            'engine_id': spec['id'],
            'error': 'Offline Mode is active. Switch to Online Mode to download offline engines.',
        }, 403

    current_job = get_job_snapshot(spec['id'])
    if current_job.get('state') in ACTIVE_JOB_STATES:
        return get_engine_status(spec['id']), 202

    cancel_event = threading.Event()
    update_job_state(
        spec['id'],
        state='queued',
        progress_pct=5,
        stage_label='Queued...',
        clear_error=True,
        cancel_event=cancel_event,
    )
    thread = threading.Thread(
        target=_run_install_worker,
        args=(spec['id'], cancel_event),
        daemon=True,
        name=f"engine-install-{spec['id']}",
    )
    thread.start()
    return get_engine_status(spec['id']), 202


def cancel_engine_install(engine_id: str) -> Tuple[Optional[Dict[str, Any]], int]:
    """Cancel an active engine installation cleanly."""
    spec = get_catalog_entry(engine_id)
    if not spec:
        return None, 404

    ev = get_cancel_event(spec['id'])
    if ev is not None:
        ev.set()

    current_job = get_job_snapshot(spec['id'])
    if current_job.get('state') in ACTIVE_JOB_STATES:
        update_job_state(
            spec['id'],
            state='cancelled',
            progress_pct=0,
            stage_label='Cancelling...',
            clear_error=True,
        )
    return get_engine_status(spec['id']), 200


def delete_engine_weights(engine_id: str) -> Tuple[Optional[Dict[str, Any]], int]:
    """Delete downloaded local weights for an allowlisted engine (works 100% offline)."""
    spec = get_catalog_entry(engine_id)
    if not spec:
        return None, 404

    ev = get_cancel_event(spec['id'])
    if ev is not None:
        ev.set()

    target_dir = get_engine_dir(spec['id'])
    shutil.rmtree(target_dir, ignore_errors=True)
    update_job_state(
        spec['id'],
        state='idle',
        progress_pct=0,
        stage_label='Weights deleted',
        clear_error=True,
    )
    return get_engine_status(spec['id']), 200
