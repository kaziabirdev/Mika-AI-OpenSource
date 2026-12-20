"""
Local GGUF LLM runtime: model path discovery, load/unload, and shared state.
"""

import os
import sys
import gc
import threading
from pathlib import Path

import psutil
try:
    from llama_cpp import Llama
    LLAMA_CPP_AVAILABLE = True
    LLAMA_CPP_IMPORT_ERROR = None
except (ImportError, OSError, FileNotFoundError, RuntimeError) as _llama_err:
    Llama = None
    LLAMA_CPP_AVAILABLE = False
    LLAMA_CPP_IMPORT_ERROR = str(_llama_err)
    print(f"⚠️ Local GGUF runtime (llama_cpp) unavailable: {_llama_err}. Cloud APIs and Studio tools remain available.")

from config import (
    BACKEND_DIR,
    LLM_MODELS_DIR,
    LLM_SPECS
)
from services.hardware_service import get_system_hardware_info
from services.llm import _facade
from services.llm.storage_settings import get_models_dir
from services.llm.model_hub import get_model_spec, resolve_mmproj_path

# =====================================================================
# MULTI-MODEL LLM ENGINE & DYNAMIC RAM MANAGER
# =====================================================================
CURRENT_LOADED_MODEL_ID = None
CURRENT_LOADED_MODEL_PATH = None
llm_instance = None
llm_lock = threading.RLock()
llm_inference_lock = threading.Lock()

active_llm_downloads = {}
active_llm_downloads_lock = threading.Lock()


def _get_state(name):
    facade = sys.modules.get('services.llm_service')
    if facade is not None:
        facade_dict = getattr(facade, '__dict__', {})
        if name in facade_dict:
            return facade_dict[name]
    return globals()[name]


def _set_state(name, value):
    globals()[name] = value
    facade = sys.modules.get('services.llm_service')
    if facade is not None and name in getattr(facade, '__dict__', {}):
        facade.__dict__[name] = value


def get_current_llm():
    return _get_state('llm_instance')

def get_current_loaded_model_id():
    return _get_state('CURRENT_LOADED_MODEL_ID')

def find_llm_model_path(model_id):
    """
    Locates the physical .gguf (or Whisper .bin) file for a given modelId.
    Checks persisted custom/imported local_path first, then LLM_MODELS_DIR,
    backend root, and custom models directory using pathlib.Path.
    """
    if not model_id:
        return None

    spec = get_model_spec(model_id) or LLM_SPECS.get(model_id, {})
    is_voice = spec.get('category') == 'voice' or str(spec.get('filename') or '').lower().endswith('.bin')
    min_size_bytes = 20 * 1024 * 1024 if is_voice else 50 * 1024 * 1024

    # 1. Direct local_path (e.g. reference-mode local .gguf import)
    direct_local = spec.get('local_path')
    if direct_local:
        p = Path(str(direct_local))
        try:
            if p.is_file() and p.stat().st_size > min_size_bytes:
                return str(p)
        except OSError:
            pass

    filenames_to_check = []
    if spec.get('filename'):
        filenames_to_check.append(spec['filename'])
        filenames_to_check.append(spec['filename'].lower())
    filenames_to_check.extend([
        f"{model_id}.gguf",
        f"{model_id}-q4_k_m.gguf",
        f"{model_id}-Q4_K_M.gguf"
    ])

    from core.paths import get_app_data_dir, get_custom_models_dir, get_models_root_dir

    backend_root = Path(BACKEND_DIR)
    app_data_root = get_app_data_dir(ensure=False)
    search_dirs = [
        Path(get_models_dir()),
        Path(LLM_MODELS_DIR),
        get_models_root_dir(ensure=False),
        get_custom_models_dir(ensure=False),
        app_data_root,
    ]
    if not getattr(sys, "frozen", False):
        search_dirs.extend([
            backend_root,
            backend_root / "models",
            backend_root / "models" / "custom",
            backend_root / "dist" / "MikaAI",
        ])

    for s_dir in search_dirs:
        if not s_dir.is_dir():
            continue
        try:
            dir_entries = list(s_dir.iterdir())
            dir_files_lower = {p.name.lower(): p for p in dir_entries if p.is_file()}
            for candidate in filenames_to_check:
                if candidate.lower().endswith(('.part', '.download')):
                    continue
                c_path = s_dir / candidate
                if c_path.is_file() and c_path.stat().st_size > min_size_bytes:
                    return str(c_path)
                c_lower = candidate.lower()
                if c_lower in dir_files_lower:
                    real_path = dir_files_lower[c_lower]
                    if real_path.name.lower().endswith(('.part', '.download')):
                        continue
                    if real_path.is_file() and real_path.stat().st_size > min_size_bytes:
                        return str(real_path)
        except Exception as e:
            print(f"Notice searching {s_dir} for {model_id}: {e}")

    return None

def is_llm_downloaded(model_id):
    """Returns True if the GGUF model file physically exists and is > 50MB."""
    return _facade().find_llm_model_path(model_id) is not None

def unload_current_llm(reason=""):
    """
    Gracefully unloads the active LLM instance and executes garbage collection
    to immediately reclaim 100% of RAM.
    """
    with _get_state('llm_lock'):
        llm_instance = _get_state('llm_instance')
        if llm_instance is not None:
            old_name = _get_state('CURRENT_LOADED_MODEL_ID') or "LLM"
            print(f"🧹 Gracefully unloading '{old_name}' from RAM{f' ({reason})' if reason else ''}...")
            try:
                del llm_instance
            except Exception:
                pass
            _set_state('llm_instance', None)
            _set_state('CURRENT_LOADED_MODEL_ID', None)
            _set_state('CURRENT_LOADED_MODEL_PATH', None)
            gc.collect()
            gc.collect()
            print("✅ RAM successfully reclaimed via gc.collect().")

unload_llm = unload_current_llm

import json
import os
import threading
import time

from core.paths import get_data_dir

_MEMORY_SETTINGS_PATH = str(get_data_dir(ensure=True) / "memory_settings.json")
_auto_unload_minutes = 10
_last_activity_ts = time.time()
_active_generations = 0
_watchdog_started = False
_watchdog_lock = threading.Lock()


def _load_persisted_auto_unload():
    global _auto_unload_minutes
    try:
        if os.path.exists(_MEMORY_SETTINGS_PATH):
            with open(_MEMORY_SETTINGS_PATH, 'r', encoding='utf-8') as f:
                data = json.load(f)
            val = int(data.get('auto_unload_minutes', 10))
            if 0 <= val <= 120:
                _auto_unload_minutes = val
    except Exception:
        pass


_load_persisted_auto_unload()


def get_auto_unload_minutes() -> int:
    return _auto_unload_minutes


def set_auto_unload_minutes(minutes: int) -> int:
    global _auto_unload_minutes
    val = int(minutes)
    if val < 0 or val > 120:
        raise ValueError("auto_unload_minutes must be between 0 and 120")
    _auto_unload_minutes = val
    try:
        os.makedirs(os.path.dirname(_MEMORY_SETTINGS_PATH), exist_ok=True)
        with open(_MEMORY_SETTINGS_PATH, 'w', encoding='utf-8') as f:
            json.dump({"auto_unload_minutes": val}, f)
    except Exception:
        pass
    return _auto_unload_minutes


def touch_local_llm_activity():
    global _last_activity_ts
    _last_activity_ts = time.time()


def begin_local_generation():
    global _active_generations
    with _watchdog_lock:
        _active_generations += 1
        touch_local_llm_activity()


def end_local_generation():
    global _active_generations
    with _watchdog_lock:
        _active_generations = max(0, _active_generations - 1)
        touch_local_llm_activity()


def unload_local_model(reason="manual"):
    old_id = get_current_loaded_model_id()
    if not old_id and _get_state('llm_instance') is None:
        return {"unloaded": False, "freed_model": None}
    unload_current_llm(reason=reason)
    return {"unloaded": True, "freed_model": old_id}


def check_idle_unload(now=None):
    if _auto_unload_minutes <= 0:
        return False
    if _active_generations > 0:
        return False
    if _get_state('llm_instance') is None and not get_current_loaded_model_id():
        return False
    current_ts = now if now is not None else time.time()
    if (current_ts - _last_activity_ts) >= (_auto_unload_minutes * 60):
        res = unload_local_model(reason="idle_timeout")
        return bool(res.get("unloaded"))
    return False


def start_idle_watchdog():
    global _watchdog_started
    with _watchdog_lock:
        if _watchdog_started:
            return
        _watchdog_started = True

    def _loop():
        while True:
            time.sleep(30)
            try:
                check_idle_unload()
            except Exception:
                pass

    t = threading.Thread(target=_loop, daemon=True, name="mika-idle-unload-watchdog")
    t.start()


start_idle_watchdog()

def get_or_load_llm(requested_model_id=None):
    """
    Strict Dynamic Model Routing:
    - If requested model is already loaded, reuses it.
    - If a different model is in RAM, gracefully unloads it and frees RAM.
    - Resolves exact .gguf path on disk.
    - Returns (llm_instance, None) on success or (None, error_str) on failure.
    """
    cc = _facade()
    touch_local_llm_activity()
    target_id = (requested_model_id or _get_state('CURRENT_LOADED_MODEL_ID') or 'phi-4').strip()

    with _get_state('llm_lock'):
        llm_instance = _get_state('llm_instance')
        current_id = _get_state('CURRENT_LOADED_MODEL_ID')
        # 1. Reuse existing in-memory instance if already loaded
        if llm_instance is not None and current_id == target_id:
            return llm_instance, None

        # 2. Locate exact .gguf weights file on disk
        target_path = cc.find_llm_model_path(target_id)
        if not target_path or not os.path.exists(target_path):
            spec = LLM_SPECS.get(target_id, {})
            display_name = spec.get('name', target_id)
            expected_fn = spec.get('filename', f'{target_id}.gguf')
            err_msg = "Model weights not found. Please download the model first."
            print(f"❌ Requested model '{target_id}' ({display_name}) not found on disk. Expected: {expected_fn}")
            return None, err_msg

        # 3. If a different model is in memory, gracefully unload it first
        if llm_instance is not None and current_id != target_id:
            cc.unload_current_llm(reason=f"switching from {current_id} to {target_id}")

        # 4. Proactively unload active image diffusion pipeline to ensure 100% RAM available
        try:
            from services.image_service import unload_image_pipeline, get_image_pipe
            if get_image_pipe() is not None:
                unload_image_pipeline(reason=f"allocating RAM for local LLM '{target_id}'")
        except Exception:
            pass
        gc.collect()

        # Proactively check available RAM before heavy allocation
        file_size_gb = 0.0
        try:
            if os.path.exists(target_path):
                file_size_gb = os.path.getsize(target_path) / (1024 ** 3)
            mem = psutil.virtual_memory()
            available_gb = mem.available / (1024 ** 3)
            print(f"📊 Available RAM before '{target_id}' allocation: {available_gb:.2f} GB (Weights: {file_size_gb:.2f} GB)")
            
            if available_gb < 1.5:
                err_msg = f"Insufficient system RAM: Only {available_gb:.2f} GB free, model '{target_id}' requires ~{file_size_gb:.2f} GB. Please close other applications to free memory."
                print(f"❌ {err_msg}")
                return None, err_msg
        except Exception:
            pass

        # 5. Dynamically initialize llama_cpp.Llama
        if Llama is None:
            err_msg = (
                "Local GGUF inference engine (llama_cpp) is unavailable on this machine"
                + (f": {LLAMA_CPP_IMPORT_ERROR}" if LLAMA_CPP_IMPORT_ERROR else "")
                + ". Cloud APIs and Studio tools remain available."
            )
            print(f"⚠️ {err_msg}")
            return None, err_msg

        print(f"🧠 Dynamically initializing LLM '{target_id}' from exact path: {target_path}...")
        try:
            hw_info = get_system_hardware_info()
            has_gpu = bool(hw_info.get("has_gpu"))
            n_gpu = -1 if has_gpu else 0
            
            cpu_physical = psutil.cpu_count(logical=False) or 4
            threads = max(1, min(cpu_physical - 1, 6)) if cpu_physical > 2 else cpu_physical

            if has_gpu:
                print(f"⚡ GPU acceleration detected ({hw_info.get('gpu_name')}, {hw_info.get('vram_gb')} GB VRAM). Offloading all layers to GPU (n_gpu_layers=-1)...")
            else:
                print(f"💻 Running in CPU mode with {threads} physical cores and AVX2 acceleration...")

            llama_kwargs = {
                "model_path": target_path,
                "n_ctx": 4096,
                "n_batch": 512,
                "n_threads": threads,
                "n_gpu_layers": n_gpu,
                "verbose": False
            }

            # Auto-attach paired mmproj multimodal chat handler for Vision models
            mmproj_path = resolve_mmproj_path(target_id)
            if mmproj_path and Path(mmproj_path).is_file():
                try:
                    from llama_cpp import llama_chat_format as _lcf
                    id_low = f"{target_id} {Path(target_path).name}".lower()
                    handler = None
                    if "qwen" in id_low and hasattr(_lcf, "Qwen25VLChatHandler"):
                        handler = _lcf.Qwen25VLChatHandler(clip_model_path=mmproj_path, verbose=False)
                    elif "minicpm" in id_low and hasattr(_lcf, "MiniCPMv26ChatHandler"):
                        handler = _lcf.MiniCPMv26ChatHandler(clip_model_path=mmproj_path, verbose=False)
                    elif hasattr(_lcf, "MTMDChatHandler"):
                        handler = _lcf.MTMDChatHandler(clip_model_path=mmproj_path, verbose=False, use_gpu=has_gpu)
                    elif hasattr(_lcf, "Llava15ChatHandler"):
                        handler = _lcf.Llava15ChatHandler(clip_model_path=mmproj_path, verbose=False)
                    if handler is not None:
                        llama_kwargs["chat_handler"] = handler
                        llama_kwargs["n_ctx"] = max(llama_kwargs["n_ctx"], 8192)
                        print(f"👁️ Attached paired Vision mmproj handler ({type(handler).__name__}): {mmproj_path}")
                except Exception as mm_err:
                    print(f"⚠️ Could not attach mmproj handler ({mmproj_path}): {mm_err} — loading text weights.")

            try:
                new_llm = Llama(**llama_kwargs)
            except Exception as gpu_err:
                if n_gpu != 0:
                    print(f"⚠️ GPU offload failed ({gpu_err}), falling back to CPU execution...")
                    llama_kwargs["n_gpu_layers"] = 0
                    new_llm = Llama(**llama_kwargs)
                else:
                    raise gpu_err
            _set_state('llm_instance', new_llm)
            _set_state('CURRENT_LOADED_MODEL_ID', target_id)
            _set_state('CURRENT_LOADED_MODEL_PATH', target_path)
            print(f"✅ LLM '{target_id}' loaded successfully into RAM. Multi-Model engine ready.")
            return new_llm, None
        except MemoryError as me:
            _set_state('llm_instance', None)
            _set_state('CURRENT_LOADED_MODEL_ID', None)
            err_msg = f"Insufficient RAM: Failed allocating memory for model '{target_id}' ({me}). Please free memory or select a cloud model."
            print(f"❌ MemoryError loading LLM '{target_id}': {me}")
            return None, err_msg
        except (Exception, BaseException) as e:
            _set_state('llm_instance', None)
            _set_state('CURRENT_LOADED_MODEL_ID', None)
            err_str = str(e)
            if "out of memory" in err_str.lower() or "bad allocation" in err_str.lower():
                err_msg = f"Insufficient RAM or VRAM to allocate weights for '{target_id}'. Please close other apps or use a cloud model."
            elif "not found" in err_str.lower():
                err_msg = f"Model weights file for '{target_id}' was not found or is unreadable."
            else:
                err_msg = f"Model '{target_id}' failed to load: {err_str}"
            print(f"❌ Failed to load LLM '{target_id}': {err_msg}")
            return None, err_msg
