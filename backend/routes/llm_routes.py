import os
import time
import json
import threading
import shutil
import requests

from flask import Blueprint, request, jsonify, Response, stream_with_context
from huggingface_hub import hf_hub_url

from config import (
    BACKEND_DIR,
    LLM_SPECS
)
from services.llm.storage_settings import get_models_dir, set_models_dir, reset_models_dir, get_storage_info
from services.vault import vault, get_secure_api_key, normalize_provider_id, is_valid_api_key
from services.cloud_client import (
    is_auto_model,
    is_cloud_model,
    get_cloud_provider_info,
    fetch_live_cloud_models,
    get_builtin_cloud_catalog,
    clear_cloud_sync_cache,
    detect_and_connect_api_key,
    resolve_smart_auto_model,
    VALID_CLOUD_PROVIDERS
)
from services.model_health import model_health_registry
import services.state_service as state_svc
from services.hardware_service import (
    get_system_hardware_info,
    check_model_compatibility,
    dynamic_safe_ram_budget_gb,
    dynamic_os_headroom_gb,
    OS_RAM_BUFFER_GB,
)
from services.llm_service import (
    find_llm_model_path,
    is_llm_downloaded,
    unload_current_llm,
    get_or_load_llm,
    get_current_loaded_model_id,
    get_current_llm,
    active_llm_downloads,
    active_llm_downloads_lock
)

llm_bp = Blueprint('llm_bp', __name__)

@llm_bp.route('/api/llm/models', methods=['GET'])
@llm_bp.route('/api/models/llm', methods=['GET'])
@llm_bp.route('/api/models', methods=['GET'])
def get_llm_models():
    """Returns real download status, hardware compatibility, and local path for all registered LLMs."""
    hw = get_system_hardware_info()
    status_map = {}
    curr_id = get_current_loaded_model_id()
    with active_llm_downloads_lock:
        active_ids = list(active_llm_downloads.keys())

    for m_id, spec in LLM_SPECS.items():
        local_path = find_llm_model_path(m_id)
        is_dl = local_path is not None
        file_size_gb = round(os.path.getsize(local_path) / (1024**3), 2) if is_dl else spec['size_gb']
        compat = check_model_compatibility(spec, hw)
        models_dir = get_models_dir()
        part_file = os.path.join(models_dir, f"{m_id}.gguf.download")
        partial_bytes = os.path.getsize(part_file) if os.path.exists(part_file) else 0

        status_map[m_id] = {
            "name": spec.get('name', m_id),
            "downloaded": is_dl,
            "is_loaded": bool(is_dl and curr_id == m_id),
            "is_downloading": bool(m_id in active_ids),
            "role": spec.get('role', 'router' if spec.get('is_router_model') else 'chat'),
            "is_router_model": bool(spec.get('is_router_model', False)),
            "partial_bytes": partial_bytes,
            "filename": spec['filename'],
            "size_gb": file_size_gb,
            "min_ram": compat["min_ram_gb"],
            "min_ram_gb": compat["min_ram_gb"],
            "requires_gpu": compat["requires_gpu"],
            "min_vram_gb": compat["min_vram_gb"],
            "is_cloud": bool(spec.get('is_cloud', False)),
            "requires_hf_token": bool(spec.get('requires_hf_token', False)),
            "compatible": compat["compatible"],
            "lock_reason": compat["lock_reason"],
            "incompatibility_reason": compat.get("incompatibility_reason", compat["lock_reason"]),
            "runs_on": compat["runs_on"],
            "speed_badge": compat.get("speed_badge"),
            "estimated_ram_gb": compat.get("estimated_ram_gb"),
            "safe_ram_budget_gb": compat.get("safe_ram_budget_gb"),
            "os_headroom_gb": compat.get("os_headroom_gb"),
            "usable_ram_gb": compat.get("usable_ram_gb"),
            "is_supported": compat["is_supported"],
            "unsupported_reason": compat["unsupported_reason"],
            "path": local_path if is_dl else None
        }
    return jsonify({
        "models": status_map,
        "active_downloads": active_ids,
        "current_loaded_model": curr_id,
        "models_dir": get_models_dir(),
        "system_hardware": {
            "total_ram_gb": hw.get("total_ram_gb", 16.0),
            "usable_ram_gb": hw.get("usable_ram_gb", hw.get("total_ram_gb", 16.0)),
            "os_headroom_gb": round(dynamic_os_headroom_gb(hw.get("usable_ram_gb", hw.get("total_ram_gb", 16.0))), 1),
            "safe_ram_budget_gb": dynamic_safe_ram_budget_gb(hw.get("usable_ram_gb", hw.get("total_ram_gb", 16.0))),
            "safe_ram_gb": dynamic_safe_ram_budget_gb(hw.get("usable_ram_gb", hw.get("total_ram_gb", 16.0))),
            "safe_available_ram_gb": dynamic_safe_ram_budget_gb(hw.get("usable_ram_gb", hw.get("total_ram_gb", 16.0))),
            "os_ram_buffer_gb": OS_RAM_BUFFER_GB,
            "has_gpu": hw.get("has_gpu", False),
            "gpu_vram_gb": hw.get("gpu_vram_gb", 0.0),
            "gpu_name": hw.get("gpu_name", "CPU Only"),
            "cpu_cores": hw.get("cpu_cores", 4)
        }
    })

@llm_bp.route('/api/llm/load', methods=['POST'])
def load_llm_endpoint():
    """
    Proactively and synchronously loads the requested LLM into RAM.
    If another model is in RAM, immediately unloads it and reclaims memory.
    Synchronously initializes Llama(model_path=...) and returns HTTP 200 ONLY when loading is complete.
    """
    data = request.get_json(force=True, silent=True) or {}
    model_id = (data.get('modelId') or data.get('model_id') or '').strip()
    provider = (data.get('provider') or '').strip() or None
    raw_is_cloud = data.get('isCloud') if 'isCloud' in data else data.get('is_cloud')
    explicit_is_cloud = raw_is_cloud if isinstance(raw_is_cloud, bool) else None

    if not model_id:
        return jsonify({"error": "No modelId provided", "status": "error"}), 400

    if is_auto_model(model_id):
        picked = resolve_smart_auto_model()
        return jsonify({
            "status": "success",
            "message": f"Auto (Smart) ready ({picked['name'] if picked else 'router'}).",
            "modelId": "auto",
            "modelName": "Auto (Smart)",
            "isAuto": True,
            "resolvedModel": picked,
        }), 200

    if is_cloud_model(model_id, provider=provider, is_cloud=explicit_is_cloud):
        info = get_cloud_provider_info(model_id, provider=provider)
        return jsonify({
            "status": "success",
            "message": f"{info.get('name', model_id)} (Cloud Provider API) ready.",
            "modelId": model_id,
            "modelName": info.get('name', model_id),
            "isCloud": True,
            "provider": info.get('provider')
        }), 200

    spec = LLM_SPECS.get(model_id)
    if not spec:
        return jsonify({"error": f"Unknown model '{model_id}'", "status": "error"}), 404

    hw = get_system_hardware_info()
    compat = check_model_compatibility(spec, hw)
    if not compat["is_supported"]:
        reason = compat["unsupported_reason"] or f"Requires {compat['min_ram_gb']} GB RAM"
        return jsonify({
            "error": f"Hardware Protection: {reason}. Loading this will crash your PC.",
            "status": "hardware_blocked",
            "is_supported": False,
            "unsupported_reason": reason,
            "required_ram": compat["min_ram_gb"],
            "user_ram": compat["total_ram_gb"],
            "modelId": model_id
        }), 400

    target_path = find_llm_model_path(model_id)
    if not target_path or not os.path.exists(target_path):
        return jsonify({
            "error": "Model weights not found. Please download the model first.",
            "modelId": model_id,
            "status": "not_downloaded"
        }), 404

    curr_id = get_current_loaded_model_id()
    if get_current_llm() is not None and curr_id != model_id:
        unload_current_llm(reason=f"proactive load for '{model_id}' via /api/llm/load")

    active_instance, load_err = get_or_load_llm(model_id)
    if active_instance is None:
        return jsonify({
            "error": load_err or f"Failed to load weights for '{model_id}'",
            "modelId": model_id,
            "status": "error"
        }), 500

    return jsonify({
        "status": "success",
        "message": f"{spec.get('name', model_id)} loaded into RAM successfully.",
        "modelId": model_id,
        "modelName": spec.get('name', model_id),
        "current_loaded_model": get_current_loaded_model_id(),
        "parameters": spec.get('parameters', ''),
        "size_gb": spec.get('size_gb', 0)
    }), 200

@llm_bp.route('/api/llm/select', methods=['POST'])
def select_llm():
    """Pre-warms the requested model in a background thread."""
    data = request.get_json(force=True, silent=True) or {}
    model_id = data.get('model_id') or data.get('modelId')
    if model_id and find_llm_model_path(model_id):
        threading.Thread(target=get_or_load_llm, args=(model_id,), daemon=True).start()
        return jsonify({"status": "loading", "model_id": model_id})
    return jsonify({"status": "not_downloaded", "model_id": model_id})

@llm_bp.route('/api/llm/unload', methods=['POST'])
def unload_llm_endpoint():
    """Explicitly unloads the currently active LLM and reclaims RAM."""
    from services.llm.local_runtime import unload_local_model
    res = unload_local_model(reason="manual")
    return jsonify({
        "status": "success",
        "unloaded": res["unloaded"],
        "freed_model": res["freed_model"],
        "unloaded_model": res["freed_model"],
        "current_loaded_model": None
    })


@llm_bp.route('/api/llm/memory-settings', methods=['GET', 'POST'])
def llm_memory_settings_endpoint():
    from services.llm.local_runtime import get_auto_unload_minutes, set_auto_unload_minutes
    if request.method == 'GET':
        return jsonify({"auto_unload_minutes": get_auto_unload_minutes()})
    data = request.get_json(silent=True) or {}
    if 'auto_unload_minutes' not in data:
        return jsonify({"error": "auto_unload_minutes is required"}), 400
    try:
        val = int(data['auto_unload_minutes'])
        saved = set_auto_unload_minutes(val)
        return jsonify({"status": "success", "auto_unload_minutes": saved})
    except (TypeError, ValueError) as e:
        return jsonify({"error": str(e)}), 400


@llm_bp.route('/api/llm/storage-info', methods=['GET', 'POST'])
def llm_storage_info_endpoint():
    if request.method == 'GET':
        return jsonify(get_storage_info())
    data = request.get_json(silent=True) or {}
    if data.get('reset'):
        reset_models_dir()
        return jsonify(get_storage_info())
    models_dir = data.get('models_dir')
    try:
        set_models_dir(models_dir)
        return jsonify(get_storage_info())
    except (TypeError, ValueError, OSError) as e:
        return jsonify({"error": str(e)}), 400

@llm_bp.route('/api/llm/download', methods=['POST'])
@llm_bp.route('/api/llm/download-stream', methods=['POST', 'GET'])
@llm_bp.route('/api/models/download', methods=['POST'])
@llm_bp.route('/api/models/download-stream', methods=['POST', 'GET'])
def download_llm_stream():
    """Streams real GGUF weights download from Hugging Face Hub."""
    data = request.get_json(force=True, silent=True) or {}
    model_id = data.get('modelId') or data.get('model_id') or request.args.get('model_id') or request.args.get('modelId')
    if not model_id:
        return jsonify({"error": "No model_id provided"}), 400
        
    spec = LLM_SPECS.get(model_id)
    if not spec or not spec.get('repo_id'):
        return jsonify({"error": f"Model '{model_id}' does not have a Hugging Face repository configured."}), 400

    hw = get_system_hardware_info()
    compat = check_model_compatibility(spec, hw)
    if not compat["is_supported"]:
        reason = compat["unsupported_reason"] or f"Requires {compat['min_ram_gb']} GB RAM"
        return jsonify({
            "error": f"Hardware Protection: {reason}. This model exceeds your system hardware capabilities and download is blocked.",
            "status": "hardware_blocked",
            "is_supported": False,
            "unsupported_reason": reason,
            "required_ram": compat["min_ram_gb"],
            "user_ram": compat["total_ram_gb"],
            "modelId": model_id
        }), 400
        
    repo_id = spec['repo_id']
    filename = spec['filename']
    nominal_size_gb = spec.get('size_gb', 9.0)

    models_dir = get_models_dir()
    os.makedirs(models_dir, exist_ok=True)
    
    # Pre-flight disk space safety check
    try:
        free_bytes = shutil.disk_usage(models_dir).free
        needed_bytes = int(nominal_size_gb * (1024**3))
        if free_bytes < needed_bytes:
            free_gb = round(free_bytes / (1024**3), 1)
            return jsonify({
                "error": f"Insufficient disk space: {free_gb} GB free, {nominal_size_gb:.1f} GB required to download {spec.get('name', model_id)}.",
                "status": "disk_space_error"
            }), 400
    except Exception as d_err:
        print(f"Disk check warning: {d_err}")

    final_path = os.path.join(models_dir, filename)
    part_path = os.path.join(models_dir, f"{model_id}.gguf.download")
    legacy_part = os.path.join(models_dir, f"{model_id}.gguf.part")
    resume_requested = data.get('resume', True)
    if isinstance(resume_requested, str):
        resume_requested = resume_requested.lower() in ('1', 'true', 'yes')

    if not resume_requested:
        for stale_p in [part_path, legacy_part]:
            if os.path.exists(stale_p):
                try:
                    os.remove(stale_p)
                except Exception:
                    pass

    abort_event = threading.Event()
    pause_event = threading.Event()
    with active_llm_downloads_lock:
        if model_id in active_llm_downloads:
            try:
                active_llm_downloads[model_id]['abort_event'].set()
            except Exception:
                pass
        active_llm_downloads[model_id] = {
            'abort_event': abort_event,
            'pause_event': pause_event,
            'part_path': part_path,
            'final_path': final_path
        }

    def generate():
        nonlocal abort_event, pause_event
        file_handle = None
        response_obj = None
        downloaded_bytes = 0
        total_bytes = int(nominal_size_gb * (1024**3))

        try:
            token = state_svc.get_hf_token()
            url = hf_hub_url(repo_id=repo_id, filename=filename)
            headers = {}
            if token:
                headers['Authorization'] = f"Bearer {token}"

            existing_bytes = os.path.getsize(part_path) if (resume_requested and os.path.exists(part_path)) else 0
            if existing_bytes > 0:
                headers['Range'] = f"bytes={existing_bytes}-"

            init_pct = min(99, int((existing_bytes / total_bytes) * 100)) if (existing_bytes > 0 and total_bytes > 0) else 0
            init_dl_str = f"{existing_bytes / (1024**3):.2f} GB" if existing_bytes >= (1024**3) else f"{int(existing_bytes / (1024**2))} MB"
            yield f"data: {json.dumps({'status': 'downloading', 'percent': init_pct, 'speed': 'Connecting to Hugging Face...', 'downloaded': init_dl_str, 'total': f'{nominal_size_gb:.1f} GB', 'partial_bytes': existing_bytes})}\n\n"

            # 15s connect timeout, 60s stream read timeout
            response_obj = requests.get(url, headers=headers, stream=True, timeout=(15, 60), allow_redirects=True)
            if response_obj.status_code == 416 and existing_bytes > 0:
                response_obj.close()
                if os.path.exists(part_path):
                    os.remove(part_path)
                existing_bytes = 0
                headers.pop('Range', None)
                response_obj = requests.get(url, headers=headers, stream=True, timeout=(15, 60), allow_redirects=True)

            response_obj.raise_for_status()

            is_resumed = (response_obj.status_code == 206 and existing_bytes > 0)
            raw_len = response_obj.headers.get('content-length')
            content_range = response_obj.headers.get('content-range', '')
            if is_resumed and '/' in content_range:
                try:
                    cr_total = content_range.rsplit('/', 1)[-1].strip()
                    if cr_total.isdigit():
                        total_bytes = int(cr_total)
                    elif raw_len and raw_len.isdigit():
                        total_bytes = existing_bytes + int(raw_len)
                except Exception:
                    pass
            elif is_resumed and raw_len and raw_len.isdigit():
                total_bytes = existing_bytes + int(raw_len)
            elif raw_len and raw_len.isdigit():
                total_bytes = int(raw_len)

            if is_resumed:
                file_handle = open(part_path, 'ab')
                downloaded_bytes = existing_bytes
            else:
                file_handle = open(part_path, 'wb')
                downloaded_bytes = 0

            last_yield_time = time.time()
            last_downloaded = downloaded_bytes

            for chunk in response_obj.iter_content(chunk_size=1024 * 1024):
                if pause_event.is_set():
                    break
                if abort_event.is_set():
                    raise InterruptedError(f"Download canceled for {model_id}")

                if not chunk:
                    continue

                file_handle.write(chunk)
                downloaded_bytes += len(chunk)

                now = time.time()
                if (now - last_yield_time) >= 0.25 or downloaded_bytes >= total_bytes:
                    dt = max(0.001, now - last_yield_time)
                    chunk_bytes = downloaded_bytes - last_downloaded
                    speed_mb = (chunk_bytes / (1024 * 1024)) / dt
                    speed_str = f"{speed_mb:.1f} MB/s"

                    last_yield_time = now
                    last_downloaded = downloaded_bytes
                    pct = min(99, int((downloaded_bytes / total_bytes) * 100)) if total_bytes > 0 else 0

                    dl_str = f"{downloaded_bytes / (1024**3):.2f} GB" if downloaded_bytes >= (1024**3) else f"{int(downloaded_bytes / (1024**2))} MB"
                    tot_str = f"{total_bytes / (1024**3):.2f} GB" if total_bytes >= (1024**3) else f"{int(total_bytes / (1024**2))} MB"

                    payload = json.dumps({
                        "status": "downloading",
                        "percent": pct,
                        "downloaded": dl_str,
                        "total": tot_str,
                        "speed": speed_str,
                        "partial_bytes": downloaded_bytes
                    })
                    yield f"data: {payload}\n\n"

            if pause_event.is_set():
                if file_handle:
                    file_handle.flush()
                    file_handle.close()
                    file_handle = None
                if response_obj:
                    try: response_obj.close()
                    except Exception: pass
                pct = min(99, int((downloaded_bytes / total_bytes) * 100)) if total_bytes > 0 else 0
                dl_str = f"{downloaded_bytes / (1024**3):.2f} GB" if downloaded_bytes >= (1024**3) else f"{int(downloaded_bytes / (1024**2))} MB"
                tot_str = f"{total_bytes / (1024**3):.2f} GB" if total_bytes >= (1024**3) else f"{int(total_bytes / (1024**2))} MB"
                yield f"data: {json.dumps({'status': 'paused', 'percent': pct, 'downloaded': dl_str, 'total': tot_str, 'partial_bytes': downloaded_bytes})}\n\n"
                return

            file_handle.flush()
            file_handle.close()
            file_handle = None
            
            if os.path.exists(final_path):
                try:
                    os.remove(final_path)
                except Exception:
                    pass
            os.rename(part_path, final_path)
            print(f"✅ GGUF Model successfully downloaded: {final_path}")
            
            tot_str = f"{total_bytes / (1024**3):.2f} GB" if total_bytes >= (1024**3) else f"{int(total_bytes / (1024**2))} MB"
            payload = json.dumps({
                "status": "completed",
                "percent": 100,
                "downloaded": tot_str,
                "total": tot_str,
                "message": f"{filename} successfully downloaded and verified."
            })
            yield f"data: {payload}\n\n"
            
        except GeneratorExit:
            print(f"🛑 Client disconnected/aborted download stream for {model_id}")
            if not pause_event.is_set():
                abort_event.set()
            if response_obj:
                try: response_obj.close()
                except Exception: pass
            if file_handle:
                try: file_handle.close()
                except Exception: pass
            if not pause_event.is_set():
                for p in [part_path, legacy_part]:
                    if os.path.exists(p):
                        try:
                            os.remove(p)
                            print(f"🧹 Cleaned partial file {p}")
                        except Exception:
                            pass
        except InterruptedError as ie:
            print(f"🛑 Interrupted download for {model_id}: {ie}")
            if response_obj:
                try: response_obj.close()
                except Exception: pass
            if file_handle:
                try: file_handle.close()
                except Exception: pass
            for p in [part_path, legacy_part]:
                if os.path.exists(p):
                    try:
                        os.remove(p)
                        print(f"🧹 Cleaned partial file {p}")
                    except Exception:
                        pass
            yield f"data: {json.dumps({'status': 'canceled', 'message': 'Download canceled.'})}\n\n"
        except Exception as e:
            print(f"❌ Error during real LLM download: {e}")
            if response_obj:
                try: response_obj.close()
                except Exception: pass
            if file_handle:
                try: file_handle.close()
                except Exception: pass
            for p in [part_path, legacy_part]:
                if os.path.exists(p):
                    try:
                        os.remove(p)
                        print(f"🧹 Cleaned partial file {p}")
                    except Exception:
                        pass

            err_str = str(e)
            if isinstance(e, requests.exceptions.HTTPError):
                code = getattr(getattr(e, 'response', None), 'status_code', None)
                if code in (401, 403):
                    err_str = "Hugging Face authentication required or token invalid."
                elif code == 404:
                    err_str = "Model file not found on Hugging Face."
                elif code == 429:
                    err_str = "Hugging Face rate limit exceeded. Please wait a moment."
                else:
                    err_str = f"Hugging Face HTTP {code} error."
            elif isinstance(e, requests.exceptions.Timeout):
                err_str = "Connection timed out while downloading weights."
            elif isinstance(e, requests.exceptions.ConnectionError):
                err_str = "Network connection lost. Please check your internet connection."
            elif isinstance(e, OSError):
                err_str = f"Disk/File system error: {e}"

            yield f"data: {json.dumps({'status': 'error', 'error': err_str})}\n\n"
        finally:
            if file_handle:
                try: file_handle.close()
                except Exception: pass
            with active_llm_downloads_lock:
                active_llm_downloads.pop(model_id, None)
                
    resp = Response(stream_with_context(generate()), mimetype='text/event-stream')
    resp.headers['Cache-Control'] = 'no-cache, no-transform'
    resp.headers['X-Accel-Buffering'] = 'no'
    return resp

@llm_bp.route('/api/llm/pause', methods=['POST'])
@llm_bp.route('/api/models/llm/pause', methods=['POST'])
def pause_llm_download():
    """Pauses an active LLM download while keeping the partial .download file on disk for resume."""
    data = request.get_json(force=True, silent=True) or {}
    model_id = data.get('modelId') or data.get('model_id') or request.args.get('model_id') or request.args.get('modelId')
    if model_id:
        with active_llm_downloads_lock:
            info = active_llm_downloads.get(model_id)
            if info and 'pause_event' in info:
                info['pause_event'].set()
    part_path = os.path.join(get_models_dir(), f"{model_id}.gguf.download") if model_id else ''
    partial_bytes = os.path.getsize(part_path) if (part_path and os.path.exists(part_path)) else 0
    return jsonify({"status": "paused", "model_id": model_id, "partial_bytes": partial_bytes})


@llm_bp.route('/api/llm/cancel', methods=['POST'])
@llm_bp.route('/api/models/cancel-download', methods=['POST'])
@llm_bp.route('/api/models/llm/cancel', methods=['POST'])
def cancel_llm_download():
    """Cancels an active LLM download and removes partial .download and .part files."""
    data = request.get_json(force=True, silent=True) or {}
    model_id = data.get('modelId') or data.get('model_id') or request.args.get('model_id') or request.args.get('modelId')
    if model_id:
        with active_llm_downloads_lock:
            info = active_llm_downloads.get(model_id)
            if info:
                info['abort_event'].set()

        for ext in ['.download', '.part']:
            p = os.path.join(get_models_dir(), f"{model_id}.gguf{ext}")
            if os.path.exists(p):
                try:
                    os.remove(p)
                    print(f"🧹 Successfully cleared partial file: {p}")
                except Exception as e:
                    print(f"Notice: partial file {p} will be cleaned when thread exits: {e}")

    return jsonify({"status": "canceled", "model_id": model_id})

@llm_bp.route('/api/llm/delete', methods=['POST'])
def delete_llm_model():
    """Physically deletes the GGUF model file from disk and releases memory locks."""
    data = request.get_json(force=True, silent=True) or {}
    model_id = data.get('modelId') or data.get('model_id')
    if not model_id:
        return jsonify({"error": "No modelId provided", "status": "error"}), 400
        
    spec = LLM_SPECS.get(model_id, {'filename': f"{model_id}.gguf"})
    
    if get_current_loaded_model_id() == model_id:
        unload_current_llm(reason=f"deleting model {model_id}")
        
    models_dir = get_models_dir()
    candidates = [
        os.path.join(models_dir, spec.get('filename', f'{model_id}.gguf')),
        os.path.join(models_dir, spec.get('filename', '').lower()),
        os.path.join(models_dir, f"{model_id}.gguf"),
        os.path.join(models_dir, f"{model_id}.gguf.download"),
        os.path.join(BACKEND_DIR, spec.get('filename', f'{model_id}.gguf')),
        os.path.join(BACKEND_DIR, f"{model_id}.gguf")
    ]
    
    found_path = find_llm_model_path(model_id)
    if found_path and found_path not in candidates:
        candidates.append(found_path)
        
    deleted_files = []
    for p in candidates:
        if p and os.path.exists(p):
            try:
                os.remove(p)
                deleted_files.append(p)
                print(f"🗑️ Physically deleted local LLM file: {p}")
            except Exception as e:
                print(f"⚠️ Failed to delete {p}: {e}")
                
    success = len(deleted_files) > 0
    return jsonify({
        "status": "success",
        "deleted": success,
        "deleted_files": deleted_files,
        "model_id": model_id,
        "message": f"Successfully deleted {len(deleted_files)} file(s) for model '{model_id}'." if success else f"No local files found for model '{model_id}'."
    })

@llm_bp.route('/api/settings/keys', methods=['GET', 'POST'])
def manage_api_keys():
    """BYOK (Bring-Your-Own-Key) Secure API Key Management endpoint."""
    if request.method == 'POST':
        data = request.get_json(force=True, silent=True) or {}
        provider = normalize_provider_id(data.get('provider', ''))
        key = data.get('key', '').strip()
        action = data.get('action', 'save')

        if not provider:
            return jsonify({"error": "No provider specified"}), 400

        if action == 'clear':
            vault.set_key(provider, '')
            clear_cloud_sync_cache(provider)
            return jsonify({"status": "cleared", "provider": provider, "configured": vault.get_all_configured()})

        if not key:
            return jsonify({"error": "No API key provided"}), 400

        if not is_valid_api_key(key):
            return jsonify({"error": "Invalid or placeholder API key"}), 400

        vault.set_key(provider, key)
        clear_cloud_sync_cache(provider)
        return jsonify({"status": "success", "configured": vault.get_all_configured()})
    else:
        return jsonify({"configured": vault.get_all_configured()})


@llm_bp.route('/api/cloud/keys/auto', methods=['POST'])
@llm_bp.route('/api/settings/keys/auto', methods=['POST'])
def auto_connect_cloud_key():
    """Auto-detects provider from API key prefix, validates via /models, saves & syncs."""
    data = request.get_json(force=True, silent=True) or {}
    key = str(data.get('key') or data.get('api_key') or '').strip()
    provider_override = str(data.get('provider') or data.get('provider_override') or '').strip() or None
    result = detect_and_connect_api_key(key, provider_override=provider_override)
    status_code = 200 if result.get('ok') else 400
    return jsonify(result), status_code


@llm_bp.route('/api/cloud/keys/<provider>', methods=['DELETE'])
@llm_bp.route('/api/settings/keys/<provider>', methods=['DELETE'])
def delete_cloud_api_key(provider):
    """Deletes a stored cloud provider API key from the vault and clears its cached models."""
    raw = str(provider or '').strip().lower()
    prov = normalize_provider_id(raw)
    if not prov:
        return jsonify({"error": "No provider specified"}), 400
    vault.set_key(prov, '')
    clear_cloud_sync_cache(prov)
    if raw and raw != prov:
        clear_cloud_sync_cache(raw)
    return jsonify({
        "status": "deleted",
        "provider": prov,
        "configured": vault.get_all_configured(),
    }), 200

ROUTER_MODEL_ID = 'gemma-4-e2b-router'


def get_router_status_payload():
    router_path = find_llm_model_path(ROUTER_MODEL_ID)
    router_installed = bool(router_path and os.path.exists(router_path) and os.path.getsize(router_path) > 0)
    configured = vault.get_all_configured() or {}
    has_cloud_key = any(bool(configured.get(prov)) for prov in VALID_CLOUD_PROVIDERS)
    offline_unlocked = bool(router_installed)
    app_unlocked = bool(router_installed or has_cloud_key)
    return {
        "router_model_id": ROUTER_MODEL_ID,
        "router_installed": router_installed,
        "has_cloud_key": has_cloud_key,
        "offline_unlocked": offline_unlocked,
        "app_unlocked": app_unlocked,
    }


@llm_bp.route('/api/router/status', methods=['GET'])
def get_router_status():
    """Returns First-Run Setup Gate & offline intent-router readiness status."""
    return jsonify(get_router_status_payload()), 200


@llm_bp.route('/api/cloud/models/health', methods=['GET'])
def get_cloud_models_health():
    """Returns active rate-limit / quota cooldown statuses for cloud models."""
    return jsonify(model_health_registry.get_all_health()), 200


@llm_bp.route('/api/models/cloud/sync', methods=['GET'])
def sync_cloud_models():
    """Fetches live available models for a cloud provider, with caching and built-in catalog fallback."""
    raw_provider = (request.args.get('provider') or 'all').strip().lower()
    force_refresh = str(request.args.get('refresh') or request.args.get('force') or '').lower() in ('1', 'true', 'yes')
    if raw_provider == 'configured':
        results = {}
        configured = vault.get_all_configured()
        for prov in sorted(VALID_CLOUD_PROVIDERS):
            if configured.get(prov):
                key = get_secure_api_key(prov)
                results[prov] = fetch_live_cloud_models(prov, api_key=key, force_refresh=force_refresh)
        return jsonify({'status': 'success', 'providers': results}), 200

    provider = 'all' if raw_provider == 'all' else normalize_provider_id(raw_provider)
    header_key = (request.headers.get('X-API-Key') or '').strip()
    if not header_key:
        auth_header = (request.headers.get('Authorization') or '').strip()
        if auth_header.lower().startswith('bearer '):
            header_key = auth_header[7:].strip()

    if provider == 'all':
        results = {}
        configured = vault.get_all_configured()
        for prov in sorted(VALID_CLOUD_PROVIDERS):
            if configured.get(prov) or prov == 'openrouter':
                key = get_secure_api_key(prov)
                results[prov] = fetch_live_cloud_models(prov, api_key=key, force_refresh=force_refresh)
            else:
                results[prov] = {
                    'provider': prov,
                    'models': get_builtin_cloud_catalog(prov),
                    'source': 'fallback',
                    'error': None
                }
        return jsonify({'status': 'success', 'providers': results})

    if provider not in VALID_CLOUD_PROVIDERS:
        return jsonify({'error': f"Unknown cloud provider '{provider}'"}), 400

    key = get_secure_api_key(provider, single_key=header_key)
    sync_res = fetch_live_cloud_models(provider, api_key=key, force_refresh=force_refresh)
    return jsonify({
        'status': 'success',
        'provider': provider,
        'models': sync_res['models'],
        'source': sync_res['source'],
        'error': sync_res['error']
    })

@llm_bp.route('/api/llm/generate', methods=['POST'])
def llm_generate_forward():
    from routes.chat_routes import chat
    return chat()
