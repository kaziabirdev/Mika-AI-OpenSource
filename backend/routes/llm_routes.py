import os
import time
import json
import threading
import shutil
from pathlib import Path
from urllib.parse import quote
import requests

from flask import Blueprint, request, jsonify, Response, stream_with_context
from huggingface_hub import hf_hub_url

from config import (
    BACKEND_DIR,
    LLM_SPECS
)
from services.llm.storage_settings import get_models_dir, set_models_dir, reset_models_dir, get_storage_info
from services.llm.download_manager import (
    download_queue_manager,
    check_disk_space,
    get_part_path,
    get_existing_partial_bytes,
    format_bytes_human,
)
from services.llm.capabilities import (
    resolve_model_capabilities,
    set_capability_override,
)
from services.llm.model_hub import (
    compute_hardware_fit,
    enqueue_background_file_download,
    enqueue_paired_mmproj_download,
    get_all_model_specs,
    get_curated_families,
    get_model_spec,
    import_local_gguf,
    inspect_hf_repo,
    list_custom_models,
    normalize_hf_repo,
    parse_quantization_tag,
    remove_custom_model,
    resolve_mmproj_path,
    slugify_model_id,
    upsert_custom_model,
)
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
    """Returns real download status, hardware fit, family catalog, and local path for all registered models."""
    hw = get_system_hardware_info()
    status_map = {}
    curr_id = get_current_loaded_model_id()
    q_snap = download_queue_manager.snapshot()
    with active_llm_downloads_lock:
        active_ids = list(active_llm_downloads.keys())
    if q_snap.get('active_id') and q_snap['active_id'] not in active_ids:
        active_ids.append(q_snap['active_id'])
    models_dir_path = Path(get_models_dir())
    all_specs = get_all_model_specs()

    for m_id, spec in all_specs.items():
        local_path = find_llm_model_path(m_id)
        is_dl = local_path is not None
        file_size_gb = round(Path(local_path).stat().st_size / (1024**3), 2) if is_dl else float(spec.get('size_gb') or 0.0)
        compat = check_model_compatibility(spec, hw)
        category = spec.get('category') or ('vision' if spec.get('supports_vision') else 'chat')
        mmproj_size_gb = float(spec.get('mmproj_size_gb') or 0.0)
        hw_fit = compute_hardware_fit(file_size_gb, hw=hw, mmproj_size_gb=mmproj_size_gb, category=category)

        filename = spec.get('filename') or f"{m_id}.gguf"
        final_path = str(models_dir_path / filename)
        legacy_part = str(models_dir_path / f"{m_id}.gguf.download")
        partial_bytes, _ = (0, '') if is_dl else get_existing_partial_bytes(final_path, legacy_part)
        has_partial = bool(not is_dl and partial_bytes > 0)
        q_state = (q_snap.get('states') or {}).get(m_id) or {}
        is_queued = bool(m_id in (q_snap.get('queue') or []))
        is_downloading = bool(m_id == q_snap.get('active_id') or (m_id in active_ids and not is_queued))
        queue_position = int(q_state.get('queue_position') or ((q_snap['queue'].index(m_id) + 1) if is_queued else 0))

        mmproj_resolved = resolve_mmproj_path(m_id)
        mmproj_queue_id = f"{m_id}__mmproj"
        mmproj_downloading = bool(mmproj_queue_id == q_snap.get('active_id') or mmproj_queue_id in (q_snap.get('queue') or []))
        capabilities = resolve_model_capabilities(m_id, spec=spec)
        supports_vision = bool(capabilities.get('vision') or spec.get('supports_vision') or category == 'vision' or mmproj_resolved or spec.get('mmproj_filename'))

        status_map[m_id] = {
            "id": m_id,
            "name": spec.get('name', m_id),
            "family_id": spec.get('family_id'),
            "version_label": spec.get('version_label') or spec.get('quantization') or spec.get('parameters') or '',
            "category": category,
            "parameters": spec.get('parameters', ''),
            "quantization": spec.get('quantization') or parse_quantization_tag(filename),
            "context": spec.get('context', ''),
            "description": spec.get('description', ''),
            "downloaded": is_dl,
            "is_loaded": bool(is_dl and curr_id == m_id),
            "is_downloading": is_downloading,
            "is_queued": is_queued,
            "queue_position": queue_position,
            "download_status": q_state.get('status') if (is_downloading or is_queued) else None,
            "download_percent": q_state.get('percent', 0),
            "download_speed": q_state.get('speed', ''),
            "download_downloaded": q_state.get('downloaded', ''),
            "download_total": q_state.get('total', ''),
            "role": spec.get('role', 'router' if spec.get('is_router_model') else 'chat'),
            "is_router_model": bool(spec.get('is_router_model', False)),
            "is_custom": bool(spec.get('is_custom', False)),
            "source": spec.get('source', 'curated'),
            "repo_id": spec.get('repo_id'),
            "supports_vision": supports_vision,
            "capabilities": capabilities,
            "mmproj_filename": spec.get('mmproj_filename'),
            "mmproj_size_gb": mmproj_size_gb,
            "mmproj_path": mmproj_resolved,
            "mmproj_downloaded": bool(mmproj_resolved),
            "mmproj_downloading": mmproj_downloading,
            "has_partial": has_partial,
            "partial_bytes": partial_bytes,
            "filename": filename,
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
            "estimated_ram_gb": hw_fit["estimated_ram_gb"],
            "hardware_fit": hw_fit,
            "safe_ram_budget_gb": compat.get("safe_ram_budget_gb"),
            "os_headroom_gb": compat.get("os_headroom_gb"),
            "usable_ram_gb": compat.get("usable_ram_gb"),
            "is_supported": compat["is_supported"],
            "unsupported_reason": compat["unsupported_reason"],
            "path": local_path if is_dl else None
        }

    # Build enriched model families for Universal Model Hub
    families_payload = []
    for fam in get_curated_families():
        ver_ids = [vid for vid in (fam.get("versions") or []) if vid in status_map]
        if not ver_ids:
            continue
        versions_list = [status_map[vid] for vid in ver_ids]
        families_payload.append({
            "id": fam["id"],
            "name": fam["name"],
            "provider": fam.get("provider", ""),
            "category": fam.get("category", "chat"),
            "supports_vision": bool(fam.get("supports_vision", False)),
            "description": fam.get("description", ""),
            "default_version": fam.get("default_version") if fam.get("default_version") in status_map else ver_ids[0],
            "versions": versions_list,
        })

    custom_list = [
        status_map[m_id]
        for m_id in list_custom_models().keys()
        if m_id in status_map
    ]

    usable_ram = hw.get("usable_ram_gb", hw.get("total_ram_gb", 16.0))
    return jsonify({
        "models": status_map,
        "families": families_payload,
        "custom_models": custom_list,
        "active_downloads": active_ids,
        "download_queue": q_snap,
        "current_loaded_model": curr_id,
        "models_dir": str(models_dir_path),
        "system_hardware": {
            "total_ram_gb": hw.get("total_ram_gb", 16.0),
            "available_ram_gb": hw.get("ram_available_gb", hw.get("available_ram_gb", 8.0)),
            "ram_available_gb": hw.get("ram_available_gb", hw.get("available_ram_gb", 8.0)),
            "usable_ram_gb": usable_ram,
            "os_headroom_gb": round(dynamic_os_headroom_gb(usable_ram), 1),
            "safe_ram_budget_gb": dynamic_safe_ram_budget_gb(usable_ram),
            "safe_ram_gb": dynamic_safe_ram_budget_gb(usable_ram),
            "safe_available_ram_gb": dynamic_safe_ram_budget_gb(usable_ram),
            "os_ram_buffer_gb": OS_RAM_BUFFER_GB,
            "has_gpu": hw.get("has_gpu", False),
            "vram_gb": hw.get("vram_gb", hw.get("gpu_vram_gb", 0.0)),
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

    spec = get_model_spec(model_id)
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

@llm_bp.route('/api/llm/downloads/status', methods=['GET'])
def llm_downloads_status():
    """Returns live sequential download queue and progress snapshot."""
    return jsonify(download_queue_manager.snapshot()), 200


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
        
    spec = get_model_spec(model_id)
    if not spec or (not spec.get('repo_id') and not spec.get('download_url')):
        return jsonify({"error": f"Model '{model_id}' does not have a Hugging Face repository configured."}), 400

    allow_heavy = data.get('allow_heavy', True)
    if isinstance(allow_heavy, str):
        allow_heavy = allow_heavy.lower() in ('1', 'true', 'yes')

    hw = get_system_hardware_info()
    compat = check_model_compatibility(spec, hw)
    if not allow_heavy and not compat["is_supported"]:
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
        
    repo_id = spec.get('repo_id')
    filename = spec['filename']
    nominal_size_gb = float(spec.get('size_gb') or 9.0)

    models_dir = str(Path(get_models_dir()))
    Path(models_dir).mkdir(parents=True, exist_ok=True)

    final_path = str(Path(models_dir) / filename)
    part_path = get_part_path(final_path)
    legacy_part = str(Path(models_dir) / f"{model_id}.gguf.download")
    legacy_id_part = str(Path(models_dir) / f"{model_id}.gguf.part")
    resume_requested = data.get('resume', True)
    if isinstance(resume_requested, str):
        resume_requested = resume_requested.lower() in ('1', 'true', 'yes')

    if not resume_requested:
        for stale_p in [part_path, legacy_part, legacy_id_part]:
            if os.path.exists(stale_p):
                try:
                    os.remove(stale_p)
                except Exception:
                    pass

    # Migrate legacy partial file name to canonical `<final_path>.part` if present
    if resume_requested and not os.path.exists(part_path):
        for lp in [legacy_part, legacy_id_part]:
            if os.path.exists(lp):
                try:
                    os.replace(lp, part_path)
                    break
                except Exception:
                    pass

    existing_bytes_preflight = os.path.getsize(part_path) if (resume_requested and os.path.exists(part_path)) else 0
    nominal_bytes = int(nominal_size_gb * (1024**3))
    remaining_estimate = max(0, nominal_bytes - existing_bytes_preflight)

    # Pre-flight disk space safety check (includes 500 MB buffer)
    try:
        space_ok, space_err, _free_b, _req_b = check_disk_space(models_dir, remaining_estimate)
        if not space_ok:
            return jsonify({
                "error": space_err,
                "status": "disk_space_error"
            }), 400
    except Exception as d_err:
        print(f"Disk check warning: {d_err}")

    initial_status, initial_q_pos, abort_event, pause_event, already_active = download_queue_manager.enqueue(
        model_id, total_str=f"{nominal_size_gb:.1f} GB"
    )
    with active_llm_downloads_lock:
        if model_id not in active_llm_downloads:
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
        total_bytes = nominal_bytes
        promoted_next = False

        try:
            # Duplicate click on an already-queued/active model returns current state without starting a duplicate worker
            if already_active:
                snap = download_queue_manager.snapshot()
                st = (snap.get('states') or {}).get(model_id) or {}
                yield f"data: {json.dumps({'status': st.get('status', initial_status), 'queue_position': st.get('queue_position', initial_q_pos), 'percent': st.get('percent', 0), 'speed': st.get('speed', 'Already in queue'), 'partial_bytes': existing_bytes_preflight})}\n\n"
                return

            # Wait sequentially in the single-worker queue if another model is downloading
            if initial_status == 'queued':
                last_pos = initial_q_pos
                yield f"data: {json.dumps({'status': 'queued', 'queue_position': last_pos, 'percent': 0, 'speed': f'Queued (#{last_pos})', 'total': f'{nominal_size_gb:.1f} GB', 'partial_bytes': existing_bytes_preflight})}\n\n"
                while True:
                    if abort_event.is_set():
                        raise InterruptedError(f"Download canceled while queued for {model_id}")
                    is_my_turn, cur_pos = download_queue_manager.wait_for_turn(model_id, abort_event, timeout=1.0)
                    if is_my_turn:
                        break
                    if cur_pos == 0:
                        raise InterruptedError(f"Download removed from queue for {model_id}")
                    if cur_pos != last_pos:
                        last_pos = cur_pos
                        yield f"data: {json.dumps({'status': 'queued', 'queue_position': last_pos, 'percent': 0, 'speed': f'Queued (#{last_pos})', 'total': f'{nominal_size_gb:.1f} GB', 'partial_bytes': existing_bytes_preflight})}\n\n"

            token = state_svc.get_hf_token()
            url = spec.get('download_url') or hf_hub_url(repo_id=repo_id, filename=spec.get('repo_path') or filename)
            headers = {}
            if token:
                headers['Authorization'] = f"Bearer {token}"

            existing_bytes = os.path.getsize(part_path) if (resume_requested and os.path.exists(part_path)) else 0
            if existing_bytes > 0:
                headers['Range'] = f"bytes={existing_bytes}-"

            init_pct = min(99, int((existing_bytes / total_bytes) * 100)) if (existing_bytes > 0 and total_bytes > 0) else 0
            init_dl_str = format_bytes_human(existing_bytes)
            init_speed = 'Resuming download...' if existing_bytes > 0 else 'Connecting to Hugging Face...'
            download_queue_manager.update_state(
                model_id, status='downloading', queue_position=0, percent=init_pct,
                downloaded=init_dl_str, total=f'{nominal_size_gb:.1f} GB', speed=init_speed, partial_bytes=existing_bytes
            )
            yield f"data: {json.dumps({'status': 'downloading', 'queue_position': 0, 'percent': init_pct, 'speed': init_speed, 'downloaded': init_dl_str, 'total': f'{nominal_size_gb:.1f} GB', 'partial_bytes': existing_bytes})}\n\n"

            # 15s connect timeout, 60s stream read timeout
            response_obj = requests.get(url, headers=headers, stream=True, timeout=(15, 60), allow_redirects=True)
            if response_obj.status_code == 416 and existing_bytes > 0:
                cr_416 = response_obj.headers.get('content-range', '')
                cr_total_416 = None
                if '/' in cr_416:
                    tail = cr_416.rsplit('/', 1)[-1].strip()
                    if tail.isdigit():
                        cr_total_416 = int(tail)
                response_obj.close()
                # If partial file already matches exact remote byte count, promote atomically!
                if cr_total_416 is not None and existing_bytes == cr_total_416:
                    os.replace(part_path, final_path)
                    tot_str = format_bytes_human(cr_total_416)
                    yield f"data: {json.dumps({'status': 'completed', 'percent': 100, 'downloaded': tot_str, 'total': tot_str, 'message': f'{filename} verified and completed.'})}\n\n"
                    return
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

            # Re-check disk space with exact remaining byte count from server headers
            exact_remaining = max(0, total_bytes - (existing_bytes if is_resumed else 0))
            space_ok, space_err, _fb, _rb = check_disk_space(models_dir, exact_remaining)
            if not space_ok:
                raise OSError(space_err)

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

                    dl_str = format_bytes_human(downloaded_bytes)
                    tot_str = format_bytes_human(total_bytes)

                    download_queue_manager.update_state(
                        model_id, status='downloading', queue_position=0,
                        percent=pct, downloaded=dl_str, total=tot_str,
                        speed=speed_str, partial_bytes=downloaded_bytes
                    )
                    payload = json.dumps({
                        "status": "downloading",
                        "queue_position": 0,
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
                dl_str = format_bytes_human(downloaded_bytes)
                tot_str = format_bytes_human(total_bytes)
                yield f"data: {json.dumps({'status': 'paused', 'percent': pct, 'downloaded': dl_str, 'total': tot_str, 'partial_bytes': downloaded_bytes})}\n\n"
                return

            file_handle.flush()
            file_handle.close()
            file_handle = None

            # Verify completed byte count before atomic promotion
            actual_bytes = os.path.getsize(part_path) if os.path.exists(part_path) else 0
            if total_bytes > 0 and actual_bytes < total_bytes:
                raise IOError(
                    f"Download incomplete ({format_bytes_human(actual_bytes)} / {format_bytes_human(total_bytes)}). "
                    "Partial file preserved for resume."
                )

            os.replace(part_path, final_path)
            print(f"✅ GGUF Model successfully downloaded: {final_path}")

            # Auto-enqueue paired mmproj download for Vision models
            mmproj_queued = None
            if spec.get('mmproj_filename') and (spec.get('mmproj_url') or spec.get('mmproj_repo_id')):
                try:
                    mmproj_queued = enqueue_paired_mmproj_download(model_id, spec)
                except Exception as mm_err:
                    print(f"⚠️ Paired mmproj enqueue notice for {model_id}: {mm_err}")

            tot_str = format_bytes_human(actual_bytes or total_bytes)
            payload = json.dumps({
                "status": "completed",
                "percent": 100,
                "downloaded": tot_str,
                "total": tot_str,
                "mmproj_queued": bool(mmproj_queued),
                "message": f"{filename} successfully downloaded and verified."
            })
            yield f"data: {payload}\n\n"

        except GeneratorExit:
            # Unexpected client disconnect preserves `.part` for safe resume unless explicitly canceled
            print(f"🛑 Client disconnected from download stream for {model_id} (partial file preserved for resume)")
            if response_obj:
                try: response_obj.close()
                except Exception: pass
            if file_handle:
                try:
                    file_handle.flush()
                    file_handle.close()
                except Exception: pass
        except InterruptedError as ie:
            print(f"🛑 Canceled download for {model_id}: {ie}")
            if response_obj:
                try: response_obj.close()
                except Exception: pass
            if file_handle:
                try: file_handle.close()
                except Exception: pass
            for p in [part_path, legacy_part, legacy_id_part]:
                if os.path.exists(p):
                    try:
                        os.remove(p)
                        print(f"🧹 Cleaned partial file {p}")
                    except Exception:
                        pass
            yield f"data: {json.dumps({'status': 'canceled', 'message': 'Download canceled.'})}\n\n"
        except Exception as e:
            # Preserve `.part` file on transient network errors/timeouts so user can resume cleanly
            print(f"❌ Error during real LLM download: {e}")
            if response_obj:
                try: response_obj.close()
                except Exception: pass
            if file_handle:
                try:
                    file_handle.flush()
                    file_handle.close()
                except Exception: pass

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
                err_str = "Connection timed out while downloading weights. Partial progress saved for resume."
            elif isinstance(e, requests.exceptions.ConnectionError):
                err_str = "Network connection lost. Partial progress saved for resume."
            elif isinstance(e, OSError):
                err_str = str(e) if "Not enough free disk space" in str(e) else f"Disk/File system error: {e}"

            yield f"data: {json.dumps({'status': 'error', 'error': err_str, 'has_partial': os.path.exists(part_path)})}\n\n"
        finally:
            if file_handle:
                try:
                    file_handle.flush()
                    file_handle.close()
                except Exception: pass
            if response_obj:
                try: response_obj.close()
                except Exception: pass
            if not already_active and not promoted_next:
                download_queue_manager.finish(model_id)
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
        download_queue_manager.pause(model_id)
        with active_llm_downloads_lock:
            info = active_llm_downloads.get(model_id)
            if info and 'pause_event' in info:
                info['pause_event'].set()
    spec = get_model_spec(model_id) or {} if model_id else {}
    models_dir_p = Path(get_models_dir())
    final_path = str(models_dir_p / spec.get('filename', f"{model_id}.gguf")) if model_id else ''
    legacy_part = str(models_dir_p / f"{model_id}.gguf.download") if model_id else ''
    partial_bytes, _ = get_existing_partial_bytes(final_path, legacy_part) if model_id else (0, '')
    return jsonify({"status": "paused", "model_id": model_id, "partial_bytes": partial_bytes})


@llm_bp.route('/api/llm/cancel', methods=['POST'])
@llm_bp.route('/api/models/cancel-download', methods=['POST'])
@llm_bp.route('/api/models/llm/cancel', methods=['POST'])
def cancel_llm_download():
    """Cancels a queued or active LLM download and removes partial `.part` / `.download` files."""
    data = request.get_json(force=True, silent=True) or {}
    model_id = data.get('modelId') or data.get('model_id') or request.args.get('model_id') or request.args.get('modelId')
    action = 'not_found'
    if model_id:
        action = download_queue_manager.cancel(model_id)
        with active_llm_downloads_lock:
            info = active_llm_downloads.get(model_id)
            if info:
                info['abort_event'].set()

        models_dir_p = Path(get_models_dir())
        spec = get_model_spec(model_id) or {}
        candidates = [
            get_part_path(str(models_dir_p / spec['filename'])) if spec.get('filename') else '',
            str(models_dir_p / f"{model_id}.gguf.download"),
            str(models_dir_p / f"{model_id}.gguf.part"),
        ]
        # Also cancel any paired mmproj download in the queue
        download_queue_manager.cancel(f"{model_id}__mmproj")
        for p in candidates:
            if p and os.path.exists(p):
                try:
                    os.remove(p)
                    print(f"🧹 Successfully cleared partial file: {p}")
                except Exception as e:
                    print(f"Notice: partial file {p} will be cleaned when thread exits: {e}")

    return jsonify({"status": "canceled", "model_id": model_id, "action": action})

@llm_bp.route('/api/llm/delete', methods=['POST'])
def delete_llm_model():
    """Physically deletes the GGUF model file from disk and releases memory locks."""
    data = request.get_json(force=True, silent=True) or {}
    model_id = data.get('modelId') or data.get('model_id')
    if not model_id:
        return jsonify({"error": "No modelId provided", "status": "error"}), 400
        
    spec = get_model_spec(model_id) or {'filename': f"{model_id}.gguf"}
    
    if get_current_loaded_model_id() == model_id:
        unload_current_llm(reason=f"deleting model {model_id}")

    # Reference-mode local imports only unregister metadata unless delete_file=True
    if spec.get('source') == 'local_import' and spec.get('import_mode') == 'reference' and not data.get('delete_file'):
        remove_custom_model(model_id)
        return jsonify({
            "status": "success",
            "deleted": True,
            "deleted_files": [],
            "model_id": model_id,
            "message": f"Removed referenced local model '{spec.get('name', model_id)}' from Mika AI (original file preserved on disk)."
        })

    from core.paths import get_app_data_dir

    models_dir = Path(get_models_dir())
    user_root = get_app_data_dir(ensure=False)
    fn = spec.get('filename', f'{model_id}.gguf')
    candidates = [
        models_dir / fn,
        models_dir / fn.lower(),
        models_dir / f"{model_id}.gguf",
        models_dir / f"{model_id}.gguf.download",
        Path(get_part_path(str(models_dir / fn))),
        user_root / fn,
        user_root / f"{model_id}.gguf",
    ]
    if not getattr(sys, 'frozen', False):
        backend_root = Path(BACKEND_DIR)
        candidates.extend([
            backend_root / fn,
            backend_root / f"{model_id}.gguf",
        ])
    found_path = find_llm_model_path(model_id)
    if found_path:
        fp = Path(found_path)
        if fp not in candidates:
            candidates.append(fp)

    deleted_files = []
    for p in candidates:
        if p and p.is_file():
            try:
                p.unlink()
                deleted_files.append(str(p))
                print(f"🗑️ Physically deleted local LLM file: {p}")
            except Exception as e:
                print(f"⚠️ Failed to delete {p}: {e}")

    removed_custom = remove_custom_model(model_id)
    success = len(deleted_files) > 0 or removed_custom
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

@llm_bp.route('/api/llm/hf/inspect', methods=['GET'])
def inspect_huggingface_repo_endpoint():
    """Live Hugging Face GGUF repository inspector (`GET /api/llm/hf/inspect?repo=...`)."""
    repo_raw = (request.args.get('repo') or request.args.get('url') or '').strip()
    if not repo_raw:
        return jsonify({"error": "Query parameter 'repo' (org/repo or HF URL) is required."}), 400
    try:
        hw = get_system_hardware_info()
        info = inspect_hf_repo(repo_raw, hw=hw)
        return jsonify(info), 200
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400
    except FileNotFoundError as fnf:
        return jsonify({"error": str(fnf)}), 404
    except PermissionError as pe:
        return jsonify({"error": str(pe), "requires_hf_token": True}), 403
    except requests.exceptions.RequestException as re_err:
        return jsonify({"error": f"Failed to reach Hugging Face API: {re_err}"}), 502
    except Exception as exc:
        return jsonify({"error": f"Repository inspection failed: {exc}"}), 500


@llm_bp.route('/api/llm/hf/download', methods=['POST'])
def download_huggingface_custom_endpoint():
    """Enqueue a custom Hugging Face `.gguf` (and optional paired `mmproj*.gguf`) into the crash-safe sequential queue."""
    data = request.get_json(force=True, silent=True) or {}
    repo_raw = (data.get('repo') or data.get('repo_id') or '').strip()
    filename = (data.get('filename') or '').strip()
    repo_path = (data.get('path') or filename).strip()
    if not repo_raw or not filename:
        return jsonify({"error": "Both 'repo' and 'filename' are required."}), 400

    try:
        repo = normalize_hf_repo(repo_raw)
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400

    base_filename = Path(filename).name
    if not base_filename.lower().endswith('.gguf'):
        return jsonify({"error": "Selected file must be a .gguf model file."}), 400

    size_bytes = int(data.get('size_bytes') or 0)
    size_gb = round(size_bytes / (1024 ** 3), 2) if size_bytes > 0 else float(data.get('size_gb') or 4.0)
    encoded_path = "/".join(quote(seg, safe="") for seg in repo_path.split("/"))
    download_url = (data.get('download_url') or f"https://huggingface.co/{repo}/resolve/main/{encoded_path}").strip()

    include_mmproj = bool(data.get('include_mmproj', True))
    mmproj_filename = (data.get('mmproj_filename') or '').strip() or None
    mmproj_path_in_repo = (data.get('mmproj_path') or mmproj_filename or '').strip() or None
    mmproj_url = (data.get('mmproj_url') or '').strip() or None
    mmproj_size_bytes = int(data.get('mmproj_size_bytes') or 0)
    mmproj_size_gb = round(mmproj_size_bytes / (1024 ** 3), 2) if mmproj_size_bytes > 0 else float(data.get('mmproj_size_gb') or 0.0)
    if include_mmproj and mmproj_filename and not mmproj_url:
        enc_mm = "/".join(quote(seg, safe="") for seg in str(mmproj_path_in_repo).split("/"))
        mmproj_url = f"https://huggingface.co/{repo}/resolve/main/{enc_mm}"

    quant = (data.get('quantization') or parse_quantization_tag(base_filename)).strip()
    supports_vision = bool(
        (include_mmproj and mmproj_filename)
        or data.get('supports_vision')
        or str(data.get('category') or '').lower() == 'vision'
    )
    category = str(data.get('category') or ('vision' if supports_vision else 'custom')).strip().lower()
    if category not in ('vision', 'voice', 'reasoning', 'chat', 'custom'):
        category = 'custom'

    display_name = (data.get('name') or f"{repo.split('/')[-1]} ({quant})").strip()
    model_id = (data.get('model_id') or f"hf-{slugify_model_id(Path(base_filename).stem)}").strip()

    saved_spec = upsert_custom_model(
        model_id,
        {
            "name": display_name,
            "repo_id": repo,
            "filename": base_filename,
            "repo_path": repo_path,
            "download_url": download_url,
            "size_bytes": size_bytes,
            "size_gb": size_gb,
            "quantization": quant,
            "parameters": quant,
            "category": category,
            "supports_vision": supports_vision,
            "mmproj_repo_id": repo if (include_mmproj and mmproj_filename) else None,
            "mmproj_filename": mmproj_filename if include_mmproj else None,
            "mmproj_repo_path": mmproj_path_in_repo if include_mmproj else None,
            "mmproj_url": mmproj_url if include_mmproj else None,
            "mmproj_size_bytes": mmproj_size_bytes if include_mmproj else 0,
            "mmproj_size_gb": mmproj_size_gb if include_mmproj else 0.0,
            "source": "huggingface",
            "is_custom": True,
            "is_cloud": False,
            "min_ram": max(4, int(round(size_gb * 1.5))),
            "min_ram_gb": max(4, int(round(size_gb * 1.5))),
            "requires_gpu": False,
            "min_vram_gb": 0,
            "description": f"Downloaded from Hugging Face ({repo}).",
        },
    )

    models_dir = Path(get_models_dir())
    dest_path = models_dir / base_filename
    nominal_bytes = size_bytes if size_bytes > 0 else int(size_gb * (1024 ** 3))

    try:
        main_job = enqueue_background_file_download(
            queue_id=model_id,
            url=download_url,
            final_path=dest_path,
            nominal_bytes=nominal_bytes,
        )
        mmproj_job = None
        if include_mmproj and mmproj_filename and mmproj_url:
            mmproj_job = enqueue_paired_mmproj_download(model_id, saved_spec)
    except OSError as disk_err:
        return jsonify({"error": str(disk_err), "status": "disk_space_error"}), 400
    except Exception as exc:
        return jsonify({"error": f"Failed to enqueue download: {exc}"}), 500

    return jsonify({
        "status": main_job["status"],
        "model_id": model_id,
        "model": saved_spec,
        "queue_position": main_job["queue_position"],
        "mmproj_job": mmproj_job,
        "message": f"Enqueued {base_filename}" + (f" + {mmproj_filename}" if mmproj_job else "") + ".",
    }), 200


@llm_bp.route('/api/llm/import-local', methods=['POST'])
def import_local_gguf_endpoint():
    """Register an existing local `.gguf` file (and optional `mmproj`) into Mika AI's model registry."""
    data = request.get_json(force=True, silent=True) or {}
    file_path = data.get('path') or data.get('file_path') or ''
    name = data.get('name') or ''
    category = (data.get('category') or 'custom').strip().lower()
    mmproj_path = data.get('mmproj_path') or ''
    mode = (data.get('mode') or 'reference').strip().lower()

    try:
        entry = import_local_gguf(
            file_path=file_path,
            name=name,
            category=category,
            mmproj_path=mmproj_path,
            mode=mode,
        )
        return jsonify({
            "status": "success",
            "model_id": entry["id"],
            "model": entry,
            "message": f"Imported '{entry['name']}' into Mika AI.",
        }), 200
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400
    except FileNotFoundError as fnf:
        return jsonify({"error": str(fnf)}), 404
    except OSError as oe:
        return jsonify({"error": str(oe)}), 400
    except Exception as exc:
        return jsonify({"error": f"Local model import failed: {exc}"}), 500


@llm_bp.route('/api/llm/capabilities/override', methods=['POST'])
def override_model_capabilities_endpoint():
    """Manually toggle or reset vision/video/audio/files capability overrides for any model."""
    data = request.get_json(force=True, silent=True) or {}
    model_id = (data.get('model_id') or data.get('modelId') or '').strip()
    if not model_id:
        return jsonify({"error": "model_id is required"}), 400
    try:
        caps = set_capability_override(
            model_id=model_id,
            vision=data.get('vision') if 'vision' in data else None,
            video=data.get('video') if 'video' in data else None,
            audio=data.get('audio') if 'audio' in data else None,
            files=data.get('files') if 'files' in data else None,
            reset=bool(data.get('reset', False)),
        )
        return jsonify({"status": "success", "model_id": model_id, "capabilities": caps}), 200
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


@llm_bp.route('/api/llm/capabilities/<path:model_id>', methods=['GET'])
def get_model_capabilities_endpoint(model_id):
    """Return resolved dynamic capabilities for a single local or cloud model."""
    spec = get_model_spec(model_id)
    caps = resolve_model_capabilities(model_id, spec=spec)
    return jsonify({"model_id": model_id, "capabilities": caps}), 200


@llm_bp.route('/api/llm/generate', methods=['POST'])
def llm_generate_forward():
    from routes.chat_routes import chat
    return chat()
