"""
Lightweight Local Background Scheduler Service for Mika AI.
Persists scheduled tasks to backend/data/scheduled_tasks.json using atomic writes
and executes prompts through the existing local or cloud LLM pipeline.
"""

import datetime
import json
import os
import tempfile
import threading
import time
import uuid

from config import BACKEND_DIR
import services.state_service as state_svc
from services.cloud_client import is_cloud_model
from services.llm_service import (
    construct_grounded_messages,
    fetch_web_search_snippets_and_sources,
    get_or_load_llm,
    llm_inference_lock,
    stream_cloud_provider_chat,
)

TASKS_FILE = os.path.join(BACKEND_DIR, 'data', 'scheduled_tasks.json')

_tasks_lock = threading.RLock()
_scheduler_lock = threading.Lock()
_scheduler_thread = None
_scheduler_running = False
_custom_executor = None


def set_tasks_file(path: str):
    """Overrides the tasks persistence file path (useful for isolated tests)."""
    global TASKS_FILE
    TASKS_FILE = path


def set_llm_executor(executor_fn):
    """Overrides the LLM executor function (useful for unit tests)."""
    global _custom_executor
    _custom_executor = executor_fn


def is_scheduler_running() -> bool:
    return bool(_scheduler_running)


def _parse_time_of_day(time_str: str):
    try:
        parts = str(time_str or '09:00').strip().split(':')
        hour = max(0, min(23, int(parts[0])))
        minute = max(0, min(59, int(parts[1]))) if len(parts) > 1 else 0
        return hour, minute
    except Exception:
        return 9, 0


def compute_next_run(task: dict, now: datetime.datetime = None):
    """Computes the next ISO run timestamp for daily, weekly, interval, or once schedules."""
    if not task.get('enabled', True):
        return None

    ref = now or datetime.datetime.now()
    schedule_type = str(task.get('schedule_type') or 'daily').lower().strip()

    if schedule_type == 'daily':
        hour, minute = _parse_time_of_day(task.get('time_of_day', '09:00'))
        candidate = ref.replace(hour=hour, minute=minute, second=0, microsecond=0)
        if candidate <= ref:
            candidate += datetime.timedelta(days=1)
        return candidate.isoformat()

    if schedule_type == 'weekly':
        hour, minute = _parse_time_of_day(task.get('time_of_day', '09:00'))
        try:
            target_dow = int(task.get('day_of_week', 0)) % 7
        except Exception:
            target_dow = 0
        days_ahead = (target_dow - ref.weekday()) % 7
        candidate = (ref + datetime.timedelta(days=days_ahead)).replace(
            hour=hour, minute=minute, second=0, microsecond=0
        )
        if candidate <= ref:
            candidate += datetime.timedelta(days=7)
        return candidate.isoformat()

    if schedule_type == 'interval':
        try:
            hours = max(1, int(task.get('interval_hours') or 6))
        except Exception:
            hours = 6
        return (ref + datetime.timedelta(hours=hours)).isoformat()

    if schedule_type == 'once':
        run_at_raw = task.get('run_at')
        if run_at_raw:
            try:
                parsed = datetime.datetime.fromisoformat(str(run_at_raw).replace('Z', '+00:00'))
                if parsed.tzinfo is not None:
                    parsed = parsed.astimezone().replace(tzinfo=None)
                return parsed.isoformat()
            except Exception:
                pass
        return (ref + datetime.timedelta(minutes=5)).isoformat()

    # Fallback to daily
    hour, minute = _parse_time_of_day(task.get('time_of_day', '09:00'))
    candidate = ref.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if candidate <= ref:
        candidate += datetime.timedelta(days=1)
    return candidate.isoformat()


def _load_tasks_unlocked() -> list:
    if not os.path.exists(TASKS_FILE):
        return []
    try:
        with open(TASKS_FILE, 'r', encoding='utf-8') as f:
            data = json.load(f)
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _save_tasks_unlocked(tasks: list):
    data_dir = os.path.dirname(os.path.abspath(TASKS_FILE))
    os.makedirs(data_dir, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(prefix='tasks_', suffix='.tmp', dir=data_dir)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump(tasks, f, indent=2, ensure_ascii=False)
        os.replace(tmp_path, TASKS_FILE)
    except Exception:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass
        raise


def list_tasks() -> list:
    with _tasks_lock:
        return _load_tasks_unlocked()


def get_task(task_id: str):
    with _tasks_lock:
        for t in _load_tasks_unlocked():
            if t.get('id') == task_id:
                return t
        return None


def create_task(payload: dict) -> dict:
    now = datetime.datetime.now()
    task = {
        'id': f"task_{uuid.uuid4().hex[:10]}",
        'name': str(payload.get('name') or 'Untitled Task').strip(),
        'prompt': str(payload.get('prompt') or '').strip(),
        'model': str(payload.get('model') or '').strip(),
        'web_search': bool(payload.get('web_search', False)),
        'enabled': bool(payload.get('enabled', True)),
        'schedule_type': str(payload.get('schedule_type') or 'daily').lower().strip(),
        'time_of_day': str(payload.get('time_of_day') or '09:00').strip(),
        'day_of_week': int(payload.get('day_of_week', 0) or 0) % 7,
        'interval_hours': max(1, int(payload.get('interval_hours') or 6)),
        'run_at': payload.get('run_at') or None,
        'created_at': now.isoformat(),
        'last_run_at': None,
        'next_run_at': None,
        'last_status': 'idle',
        'last_error': None,
        'run_history': [],
    }
    task['next_run_at'] = compute_next_run(task, now=now)

    with _tasks_lock:
        tasks = _load_tasks_unlocked()
        tasks.insert(0, task)
        _save_tasks_unlocked(tasks)
    return task


def update_task(task_id: str, payload: dict):
    now = datetime.datetime.now()
    with _tasks_lock:
        tasks = _load_tasks_unlocked()
        updated = None
        for idx, t in enumerate(tasks):
            if t.get('id') != task_id:
                continue
            for field in ('name', 'prompt', 'model', 'schedule_type', 'time_of_day', 'run_at'):
                if field in payload:
                    val = payload[field]
                    t[field] = str(val).strip() if isinstance(val, str) else val
            if 'web_search' in payload:
                t['web_search'] = bool(payload['web_search'])
            if 'enabled' in payload:
                t['enabled'] = bool(payload['enabled'])
            if 'day_of_week' in payload:
                t['day_of_week'] = int(payload['day_of_week'] or 0) % 7
            if 'interval_hours' in payload:
                t['interval_hours'] = max(1, int(payload['interval_hours'] or 6))

            t['next_run_at'] = compute_next_run(t, now=now)
            tasks[idx] = t
            updated = t
            break

        if updated is not None:
            _save_tasks_unlocked(tasks)
        return updated


def delete_task(task_id: str) -> bool:
    with _tasks_lock:
        tasks = _load_tasks_unlocked()
        filtered = [t for t in tasks if t.get('id') != task_id]
        if len(filtered) == len(tasks):
            return False
        _save_tasks_unlocked(filtered)
        return True


def _default_llm_executor(task: dict) -> tuple:
    """Runs the scheduled prompt through the existing cloud or local LLM pipeline."""
    prompt = str(task.get('prompt') or '').strip()
    model_id = str(task.get('model') or '').strip() or 'phi-4'
    use_web = bool(task.get('web_search', False))

    snippets = []
    if use_web and prompt:
        try:
            snippets, _ = fetch_web_search_snippets_and_sources(prompt, max_results=4)
        except Exception:
            snippets = []

    current_date_str = datetime.datetime.now().strftime("%A, %B %d, %Y")
    messages = construct_grounded_messages(
        base_system_prompt=state_svc.MIKA_SYSTEM_PROMPT,
        history=[],
        user_prompt=prompt,
        snippets=snippets,
        current_date_str=current_date_str,
    )

    if is_cloud_model(model_id):
        chunks = []
        for chunk in stream_cloud_provider_chat(model_id, messages):
            if not chunk:
                continue
            if chunk.startswith(('event:', '<!--MIKA_')):
                continue
            chunks.append(chunk)
        output_text = "".join(chunks).strip()
        if output_text.startswith("Error:"):
            raise RuntimeError(output_text)
        return output_text, model_id

    with llm_inference_lock:
        active_llm, load_err = get_or_load_llm(model_id)
        if active_llm is None:
            raise RuntimeError(load_err or f"Model '{model_id}' could not be loaded.")
        try:
            active_llm.reset()
        except Exception:
            pass
        result = active_llm.create_chat_completion(
            messages=messages,
            max_tokens=1024,
            temperature=0.7,
            stream=False,
        )
        choices = result.get('choices', []) if isinstance(result, dict) else []
        content = choices[0].get('message', {}).get('content', '') if choices else ''
        return str(content).strip(), model_id


def _execute_task_worker(task_id: str):
    started_at = datetime.datetime.now()
    task_snapshot = get_task(task_id)
    if not task_snapshot:
        return

    executor = _custom_executor or _default_llm_executor
    run_status = 'success'
    output_text = ''
    error_text = None
    used_model = task_snapshot.get('model') or 'phi-4'

    try:
        res = executor(task_snapshot)
        if isinstance(res, tuple):
            output_text, used_model = res[0], (res[1] or used_model)
        else:
            output_text = str(res or '')
    except Exception as exc:
        run_status = 'error'
        error_text = str(exc)

    completed_at = datetime.datetime.now()
    run_entry = {
        'id': f"run_{uuid.uuid4().hex[:8]}",
        'started_at': started_at.isoformat(),
        'completed_at': completed_at.isoformat(),
        'status': run_status,
        'output': output_text,
        'error': error_text,
        'model': used_model,
    }

    with _tasks_lock:
        tasks = _load_tasks_unlocked()
        for idx, t in enumerate(tasks):
            if t.get('id') != task_id:
                continue
            history = list(t.get('run_history') or [])
            history.insert(0, run_entry)
            t['run_history'] = history[:10]
            t['last_run_at'] = completed_at.isoformat()
            t['last_status'] = run_status
            t['last_error'] = error_text
            if str(t.get('schedule_type') or '').lower() == 'once':
                t['enabled'] = False
                t['next_run_at'] = None
            else:
                t['next_run_at'] = compute_next_run(t, now=completed_at)
            tasks[idx] = t
            _save_tasks_unlocked(tasks)
            break


def trigger_task_now(task_id: str):
    """Marks task as running and executes it immediately in a background worker thread."""
    with _tasks_lock:
        tasks = _load_tasks_unlocked()
        target = None
        for idx, t in enumerate(tasks):
            if t.get('id') == task_id:
                t['last_status'] = 'running'
                t['last_error'] = None
                tasks[idx] = t
                target = t
                break
        if target is None:
            return None
        _save_tasks_unlocked(tasks)

    worker = threading.Thread(target=_execute_task_worker, args=(task_id,), daemon=True)
    worker.start()
    return target


def _scheduler_loop():
    global _scheduler_running
    _scheduler_running = True
    while _scheduler_running:
        try:
            now = datetime.datetime.now()
            due_ids = []
            with _tasks_lock:
                tasks = _load_tasks_unlocked()
                changed = False
                for idx, t in enumerate(tasks):
                    if not t.get('enabled', True):
                        continue
                    if t.get('last_status') == 'running':
                        continue
                    next_raw = t.get('next_run_at')
                    if not next_raw:
                        t['next_run_at'] = compute_next_run(t, now=now)
                        tasks[idx] = t
                        changed = True
                        continue
                    try:
                        next_dt = datetime.datetime.fromisoformat(str(next_raw).replace('Z', '+00:00'))
                        if next_dt.tzinfo is not None:
                            next_dt = next_dt.astimezone().replace(tzinfo=None)
                        if next_dt <= now:
                            t['last_status'] = 'running'
                            t['last_error'] = None
                            tasks[idx] = t
                            due_ids.append(t['id'])
                            changed = True
                    except Exception:
                        continue
                if changed:
                    _save_tasks_unlocked(tasks)

            for tid in due_ids:
                threading.Thread(target=_execute_task_worker, args=(tid,), daemon=True).start()
        except Exception as e:
            print(f"⚠️ Scheduler tick error: {e}")

        time.sleep(30)


def start_scheduler():
    """Starts the single background daemon scheduler thread safely."""
    global _scheduler_thread
    if os.environ.get('WERKZEUG_RUN_MAIN') == 'false':
        return
    with _scheduler_lock:
        if _scheduler_thread is not None and _scheduler_thread.is_alive():
            return
        _scheduler_thread = threading.Thread(target=_scheduler_loop, daemon=True, name='MikaSchedulerThread')
        _scheduler_thread.start()
