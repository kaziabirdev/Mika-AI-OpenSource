import json
import os
import shutil

from config import LLM_MODELS_DIR

_STORAGE_SETTINGS_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), '..', '..', 'data', 'storage_settings.json')
)


def get_default_models_dir() -> str:
    return os.path.abspath(LLM_MODELS_DIR)


def get_models_dir() -> str:
    try:
        if os.path.exists(_STORAGE_SETTINGS_PATH):
            with open(_STORAGE_SETTINGS_PATH, 'r', encoding='utf-8') as f:
                data = json.load(f)
            custom = (data.get('models_dir') or '').strip()
            if custom:
                resolved = os.path.abspath(os.path.expanduser(custom))
                if os.path.isdir(resolved):
                    return resolved
    except Exception:
        pass
    return get_default_models_dir()


def set_models_dir(path: str) -> str:
    raw = (path or '').strip()
    if not raw:
        raise ValueError("models_dir path cannot be empty")
    resolved = os.path.abspath(os.path.expanduser(raw))
    if os.path.exists(resolved) and not os.path.isdir(resolved):
        raise ValueError(f"Path '{resolved}' exists and is not a directory")
    os.makedirs(resolved, exist_ok=True)
    # Verify write access
    probe = os.path.join(resolved, '.mika_write_test')
    with open(probe, 'w', encoding='utf-8') as f:
        f.write('ok')
    os.remove(probe)

    os.makedirs(os.path.dirname(_STORAGE_SETTINGS_PATH), exist_ok=True)
    with open(_STORAGE_SETTINGS_PATH, 'w', encoding='utf-8') as f:
        json.dump({"models_dir": resolved}, f)
    return resolved


def reset_models_dir() -> str:
    try:
        if os.path.exists(_STORAGE_SETTINGS_PATH):
            os.remove(_STORAGE_SETTINGS_PATH)
    except Exception:
        pass
    return get_default_models_dir()


def get_storage_info() -> dict:
    models_dir = get_models_dir()
    default_dir = get_default_models_dir()
    is_custom = os.path.normpath(models_dir) != os.path.normpath(default_dir)

    model_count = 0
    total_bytes = 0
    if os.path.isdir(models_dir):
        try:
            for entry in os.scandir(models_dir):
                if entry.is_file() and entry.name.lower().endswith('.gguf'):
                    model_count += 1
                    total_bytes += entry.stat().st_size
        except Exception:
            pass

    usage_target = models_dir if os.path.exists(models_dir) else os.path.dirname(models_dir)
    try:
        du = shutil.disk_usage(usage_target)
        disk_free_gb = round(du.free / (1024 ** 3), 1)
        disk_total_gb = round(du.total / (1024 ** 3), 1)
    except Exception:
        disk_free_gb = 0.0
        disk_total_gb = 0.0

    return {
        "models_dir": models_dir,
        "default_models_dir": default_dir,
        "is_custom": is_custom,
        "model_count": model_count,
        "total_models_gb": round(total_bytes / (1024 ** 3), 2),
        "disk_free_gb": disk_free_gb,
        "disk_total_gb": disk_total_gb,
    }
