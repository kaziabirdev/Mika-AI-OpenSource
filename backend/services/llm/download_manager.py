"""Crash-safe, resumable, thread-safe sequential download manager for local LLMs.

Provides:
- Pre-flight disk space checks with a 500 MB safety buffer.
- Standardized `<final_path>.part` partial file helpers.
- Single-worker sequential download queue (`max_concurrent = 1`) preventing duplicate
  queue entries and automatically advancing on completion, failure, or cancellation.
"""

import os
import shutil
import threading
from typing import Any, Dict, List, Optional, Tuple

DISK_SAFETY_BUFFER_BYTES = 500 * 1024 * 1024  # 500 MB


def format_bytes_human(num_bytes: int) -> str:
    b = max(0, int(num_bytes or 0))
    if b >= 1024 ** 3:
        return f"{b / (1024 ** 3):.2f} GB"
    return f"{int(b / (1024 ** 2))} MB"


def get_part_path(final_path: str) -> str:
    """Return the canonical partial download file path (`<final_path>.part`)."""
    return f"{final_path}.part"


def get_existing_partial_bytes(final_path: str, legacy_part_path: Optional[str] = None) -> Tuple[int, str]:
    """Return `(existing_bytes, path)` checking `<final_path>.part` then optional legacy path."""
    part_path = get_part_path(final_path)
    if os.path.exists(part_path):
        try:
            return os.path.getsize(part_path), part_path
        except OSError:
            return 0, part_path
    if legacy_part_path and os.path.exists(legacy_part_path):
        try:
            return os.path.getsize(legacy_part_path), legacy_part_path
        except OSError:
            return 0, legacy_part_path
    return 0, part_path


def check_disk_space(models_dir: str, remaining_bytes: int) -> Tuple[bool, str, int, int]:
    """Check whether `models_dir` has enough free disk space for `remaining_bytes` + 500 MB buffer.

    Returns `(ok, error_message, free_bytes, required_bytes)`.
    """
    os.makedirs(models_dir, exist_ok=True)
    free_bytes = shutil.disk_usage(models_dir).free
    rem = max(0, int(remaining_bytes or 0))
    required_bytes = rem + DISK_SAFETY_BUFFER_BYTES
    if free_bytes < required_bytes:
        need_gb = required_bytes / (1024 ** 3)
        free_gb = free_bytes / (1024 ** 3)
        msg = (
            f"Not enough free disk space: need {need_gb:.1f} GB "
            f"(incl. 500 MB buffer), only {free_gb:.1f} GB free."
        )
        return False, msg, free_bytes, required_bytes
    return True, "", free_bytes, required_bytes


class SequentialDownloadQueue:
    """Thread-safe single-worker sequential download queue (`max_concurrent = 1`)."""

    def __init__(self) -> None:
        self._cond = threading.Condition(threading.Lock())
        self._active_id: Optional[str] = None
        self._queue: List[str] = []
        self._states: Dict[str, Dict[str, Any]] = {}
        self._abort_events: Dict[str, threading.Event] = {}
        self._pause_events: Dict[str, threading.Event] = {}

    def enqueue(self, model_id: str, total_str: str = "") -> Tuple[str, int, threading.Event, threading.Event, bool]:
        """Add `model_id` to the queue without duplicates.

        Returns `(status, queue_position, abort_event, pause_event, already_active)`.
        `status` is `'downloading'` (if immediately active) or `'queued'`.
        """
        with self._cond:
            if model_id == self._active_id:
                return (
                    'downloading',
                    0,
                    self._abort_events.setdefault(model_id, threading.Event()),
                    self._pause_events.setdefault(model_id, threading.Event()),
                    True,
                )
            if model_id in self._queue:
                pos = self._queue.index(model_id) + 1
                return (
                    'queued',
                    pos,
                    self._abort_events.setdefault(model_id, threading.Event()),
                    self._pause_events.setdefault(model_id, threading.Event()),
                    True,
                )

            abort_ev = threading.Event()
            pause_ev = threading.Event()
            self._abort_events[model_id] = abort_ev
            self._pause_events[model_id] = pause_ev

            if self._active_id is None:
                self._active_id = model_id
                self._states[model_id] = {
                    'status': 'downloading',
                    'queue_position': 0,
                    'percent': 0,
                    'speed': 'Connecting...',
                    'downloaded': '0 MB',
                    'total': total_str,
                    'partial_bytes': 0,
                }
                return 'downloading', 0, abort_ev, pause_ev, False

            self._queue.append(model_id)
            pos = len(self._queue)
            self._states[model_id] = {
                'status': 'queued',
                'queue_position': pos,
                'percent': 0,
                'speed': f'Queued (#{pos})',
                'downloaded': '0 MB',
                'total': total_str,
                'partial_bytes': 0,
            }
            return 'queued', pos, abort_ev, pause_ev, False

    def _recompute_queue_positions_locked(self) -> None:
        for idx, mid in enumerate(self._queue):
            st = self._states.get(mid)
            if st and st.get('status') == 'queued':
                st['queue_position'] = idx + 1
                st['speed'] = f'Queued (#{idx + 1})'

    def wait_for_turn(self, model_id: str, abort_event: threading.Event, timeout: float = 1.0) -> Tuple[bool, int]:
        """Wait until `model_id` becomes active or `abort_event` is set.

        Returns `(is_active_turn, current_queue_position)`.
        """
        with self._cond:
            if abort_event.is_set():
                return False, 0
            if self._active_id == model_id:
                return True, 0
            if model_id not in self._queue:
                return False, 0
            self._cond.wait(timeout=timeout)
            if abort_event.is_set():
                return False, 0
            if self._active_id == model_id:
                return True, 0
            pos = self._queue.index(model_id) + 1 if model_id in self._queue else 0
            return False, pos

    def update_state(self, model_id: str, **fields: Any) -> None:
        with self._cond:
            cur = self._states.get(model_id, {})
            cur.update(fields)
            self._states[model_id] = cur

    def pause(self, model_id: str) -> bool:
        with self._cond:
            ev = self._pause_events.get(model_id)
            if ev:
                ev.set()
                return True
            return False

    def cancel(self, model_id: str) -> str:
        """Cancel a queued or active download. Returns `'removed_from_queue'`, `'aborting_active'`, or `'not_found'`."""
        with self._cond:
            ev = self._abort_events.get(model_id)
            if ev:
                ev.set()
            if model_id in self._queue:
                self._queue.remove(model_id)
                self._states.pop(model_id, None)
                self._abort_events.pop(model_id, None)
                self._pause_events.pop(model_id, None)
                self._recompute_queue_positions_locked()
                self._cond.notify_all()
                return 'removed_from_queue'
            if model_id == self._active_id:
                self._cond.notify_all()
                return 'aborting_active'
            return 'not_found'

    def finish(self, model_id: str, keep_state: bool = False) -> Optional[str]:
        """Mark `model_id` finished and promote the next queued model if any."""
        with self._cond:
            if model_id in self._queue:
                self._queue.remove(model_id)
            if not keep_state:
                self._states.pop(model_id, None)
            self._abort_events.pop(model_id, None)
            self._pause_events.pop(model_id, None)

            promoted = None
            if self._active_id == model_id:
                if self._queue:
                    promoted = self._queue.pop(0)
                    self._active_id = promoted
                    st = self._states.get(promoted, {})
                    st['status'] = 'downloading'
                    st['queue_position'] = 0
                    st['speed'] = 'Starting...'
                    self._states[promoted] = st
                else:
                    self._active_id = None

            self._recompute_queue_positions_locked()
            self._cond.notify_all()
            return promoted

    def snapshot(self) -> Dict[str, Any]:
        with self._cond:
            return {
                'max_concurrent': 1,
                'active_id': self._active_id,
                'queue': list(self._queue),
                'states': {k: dict(v) for k, v in self._states.items()},
            }


download_queue_manager = SequentialDownloadQueue()
