import os
import sys
import time
import uuid
import threading
import requests
import torch
import gc
import io
import base64
from PIL import Image

from flask import Blueprint, request, jsonify
from diffusers import (
    EulerDiscreteScheduler,
    EulerAncestralDiscreteScheduler,
    AutoPipelineForImage2Image,
    StableDiffusionImg2ImgPipeline,
    StableDiffusionXLImg2ImgPipeline,
    StableDiffusionPipeline,
    StableDiffusionXLPipeline
)

if sys.stdout and hasattr(sys.stdout, 'reconfigure'):
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass
if sys.stderr and hasattr(sys.stderr, 'reconfigure'):
    try:
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass

from config import (
    BACKEND_DIR,
    MODELS_DIR,
    CUSTOM_MODELS_DIR,
    MODEL_REGISTRY
)
import services.state_service as state_svc
from services.hardware_service import (
    get_system_hardware_info,
    get_system_hardware_profile,
    evaluate_model_compatibility,
)
from services.media_url import build_content_url
import services.image_service as image_svc

image_bp = Blueprint('image_bp', __name__)

def decode_input_image(image_input):
    """
    Decodes an image from base64 data URL, base64 string, file path, or web URL.
    Returns a PIL.Image.Image in RGB mode or None.
    """
    if not image_input:
        return None
    if isinstance(image_input, Image.Image):
        return image_input.convert('RGB')
    if not isinstance(image_input, str):
        return None
        
    image_str = image_input.strip()
    # 1. Base64 data URL
    if image_str.startswith('data:image'):
        try:
            _, base64_data = image_str.split(',', 1)
            image_bytes = base64.b64decode(base64_data)
            return Image.open(io.BytesIO(image_bytes)).convert('RGB')
        except Exception as e:
            print(f"⚠️ Base64 data URL decode error: {e}")
            return None
            
    # 2. Local disk file path
    if os.path.isfile(image_str):
        try:
            return Image.open(image_str).convert('RGB')
        except Exception as e:
            print(f"⚠️ Disk image read error: {e}")
            
    # 3. Candidate in OUTPUT_FOLDER or UPLOAD_FOLDER
    base_name = os.path.basename(image_str)
    candidate_out = os.path.join(state_svc.OUTPUT_FOLDER, base_name)
    if os.path.isfile(candidate_out):
        try:
            return Image.open(candidate_out).convert('RGB')
        except Exception:
            pass

    # 4. Raw base64 string
    if len(image_str) > 100 and not image_str.startswith(('http://', 'https://')):
        try:
            image_bytes = base64.b64decode(image_str)
            return Image.open(io.BytesIO(image_bytes)).convert('RGB')
        except Exception:
            pass

    # 5. Remote or local HTTP URL
    if image_str.startswith(('http://', 'https://')):
        try:
            resp = requests.get(image_str, timeout=10)
            if resp.status_code == 200:
                return Image.open(io.BytesIO(resp.content)).convert('RGB')
        except Exception as e:
            print(f"⚠️ Image URL fetch error: {e}")

    return None

@image_bp.route('/models', methods=['GET'])
@image_bp.route('/api/models', methods=['GET'])
def get_models():
    try:
        models_data = []
        total_bytes_used = 0
        active_id = image_svc.get_active_model_id()
        curr_id = image_svc.get_current_loaded_model_id()
        hw_profile = get_system_hardware_profile()
        
        # 1. Standard Registry Models
        for m in MODEL_REGISTRY:
            is_cloud = bool(m.get("is_cloud", False))
            path = None if is_cloud else image_svc.get_model_file_path(m)
            downloaded = True if is_cloud else (path is not None)
            actual_size = m["size"]
            if not is_cloud and downloaded:
                try:
                    b = os.path.getsize(path)
                    total_bytes_used += b
                    size_gb = b / (1024 * 1024 * 1024)
                    actual_size = f"{size_gb:.2f} GB"
                except Exception:
                    pass

            compat = evaluate_model_compatibility(m, hw_profile)
                    
            models_data.append({
                "id": m["id"],
                "name": m["name"],
                "category": m.get("category", "General"),
                "description": m["description"],
                "downloaded": downloaded,
                "size": actual_size,
                "license": m["license"],
                "steps_recommended": m["steps_recommended"],
                "requires_gpu": m.get("requires_gpu", False),
                "min_vram_gb": m.get("min_vram_gb", 0),
                "min_ram_gb": m.get("min_ram_gb", 0),
                "is_cloud": is_cloud,
                "compatible": compat["compatible"],
                "lock_reason": compat["lock_reason"],
                "runs_on": compat["runs_on"],
                "supports_img2img": m.get("supports_img2img", True),
                "supported_resolutions": m.get("supported_resolutions", ["480p (Standard)", "720p (HD)"]),
                "supportedResolutions": m.get("supported_resolutions", ["480p (Standard)", "720p (HD)"]),
                "is_custom": False,
                "is_active": (m["id"] == active_id)
            })
            
        # 2. Custom Imported Models
        for cm in image_svc.get_custom_models():
            if cm.get("filepath") and os.path.exists(cm["filepath"]):
                try:
                    b = os.path.getsize(cm["filepath"])
                    total_bytes_used += b
                except Exception:
                    pass
            cm_compat = evaluate_model_compatibility({
                "requires_gpu": cm.get("requires_gpu", False),
                "min_vram_gb": cm.get("min_vram_gb", 4.0 if cm.get("type") == "sdxl" else 0.0),
                "min_ram_gb": cm.get("min_ram_gb", 16.0),
                "is_cloud": False,
                "supports_cpu_offload": True,
                "is_sd15_lightweight": cm.get("type") != "sdxl",
            }, hw_profile)
            models_data.append({
                "id": cm["id"],
                "name": cm["name"],
                "category": "Custom Local",
                "description": cm["description"],
                "downloaded": True,
                "size": cm["size"],
                "license": cm["license"],
                "steps_recommended": cm["steps_recommended"],
                "requires_gpu": cm.get("requires_gpu", False),
                "min_vram_gb": cm.get("min_vram_gb", 0),
                "min_ram_gb": cm.get("min_ram_gb", 16.0),
                "is_cloud": False,
                "compatible": cm_compat["compatible"],
                "lock_reason": cm_compat["lock_reason"],
                "runs_on": cm_compat["runs_on"],
                "supports_img2img": cm.get("supports_img2img", True),
                "supported_resolutions": cm.get("supported_resolutions", ["Small (512px)", "Medium (768px)", "Large (1024px)"] if cm.get("type") == "sdxl" else ["Small (512px)", "Medium (768px)"]),
                "supportedResolutions": cm.get("supported_resolutions", ["Small (512px)", "Medium (768px)", "Large (1024px)"] if cm.get("type") == "sdxl" else ["Small (512px)", "Medium (768px)"]),
                "is_custom": True,
                "is_active": (cm["id"] == active_id)
            })

        storage_used_str = f"{(total_bytes_used / (1024 * 1024 * 1024)):.2f} GB"

        hf_token = state_svc.get_hf_token()
        has_hf_token = bool(hf_token)
        hf_token_masked = f"hf_••••{hf_token[-4:]}" if has_hf_token and len(hf_token) > 6 else ("hf_••••" if has_hf_token else "")

        return jsonify({
            "models": models_data,
            "active_model_id": active_id,
            "current_loaded_model_id": curr_id or active_id,
            "download_state": state_svc.download_state,
            "system_info": get_system_hardware_info(),
            "storage_used": storage_used_str,
            "custom_folder": CUSTOM_MODELS_DIR,
            "has_hf_token": has_hf_token,
            "hf_token_masked": hf_token_masked
        })
    except Exception as e:
        print(f"❌ Error in get_models: {e}")
        return jsonify({
            "models": [],
            "error": f"Failed to retrieve model registry: {str(e)}"
        }), 500

@image_bp.route('/save-token', methods=['POST'])
@image_bp.route('/api/save-token', methods=['POST'])
def save_token_route():
    try:
        data = request.json or {}
        token = data.get("token")
        if token is None:
            token = data.get("hf_token", "")
        token = str(token).strip()
        state_svc.save_hf_token(token)
        masked = f"hf_••••{token[-4:]}" if len(token) > 6 else ("hf_••••" if token else "")
        return jsonify({
            "status": "success",
            "message": "Hugging Face Access Token saved successfully to .env." if token else "Hugging Face Access Token removed.",
            "has_token": bool(token),
            "token_masked": masked
        })
    except Exception as e:
        return jsonify({"error": f"Failed to save token: {str(e)}"}), 500

@image_bp.route('/get-token', methods=['GET'])
@image_bp.route('/api/get-token', methods=['GET'])
def get_token_route():
    token = state_svc.get_hf_token()
    masked = f"hf_••••{token[-4:]}" if token and len(token) > 6 else ("hf_••••" if token else "")
    return jsonify({
        "has_token": bool(token),
        "token_masked": masked
    })

@image_bp.route('/scan-models', methods=['GET', 'POST'])
@image_bp.route('/api/scan-models', methods=['GET', 'POST'])
def scan_models():
    return get_models()

@image_bp.route('/open-models-folder', methods=['GET', 'POST'])
@image_bp.route('/api/open-models-folder', methods=['GET', 'POST'])
def open_models_folder():
    try:
        os.makedirs(CUSTOM_MODELS_DIR, exist_ok=True)
        if sys.platform == 'win32':
            os.startfile(CUSTOM_MODELS_DIR)
        elif sys.platform == 'darwin':
            import subprocess
            subprocess.Popen(['open', CUSTOM_MODELS_DIR])
        else:
            import subprocess
            subprocess.Popen(['xdg-open', CUSTOM_MODELS_DIR])
        return jsonify({
            "status": "success",
            "message": "Opened models directory in file explorer",
            "path": CUSTOM_MODELS_DIR
        })
    except Exception as e:
        print(f"Error opening folder: {e}")
        return jsonify({"error": f"Failed to open folder: {str(e)}", "path": CUSTOM_MODELS_DIR}), 500

@image_bp.route('/upload-custom-model', methods=['POST'])
@image_bp.route('/api/upload-custom-model', methods=['POST'])
def upload_custom_model():
    if 'file' not in request.files:
        return jsonify({"error": "No file part in upload request"}), 400
    file = request.files['file']
    if not file or not file.filename:
        return jsonify({"error": "No file selected"}), 400
        
    filename = file.filename
    lower_name = filename.lower()
    if not (lower_name.endswith('.safetensors') or lower_name.endswith('.ckpt')):
        return jsonify({"error": "Only .safetensors or .ckpt models are supported"}), 400
        
    os.makedirs(CUSTOM_MODELS_DIR, exist_ok=True)
    target_path = os.path.join(CUSTOM_MODELS_DIR, filename)
    try:
        file.save(target_path)
        print(f"✅ Imported custom model: {filename} into {CUSTOM_MODELS_DIR}")
        return jsonify({
            "status": "success",
            "message": f"Successfully uploaded {filename}",
            "filename": filename,
            "path": target_path
        })
    except Exception as e:
        print(f"❌ Failed to save uploaded model: {e}")
        return jsonify({"error": f"Failed to save file: {str(e)}"}), 500

@image_bp.route('/loras', methods=['GET'])
@image_bp.route('/api/loras', methods=['GET'])
@image_bp.route('/scan-loras', methods=['GET', 'POST'])
@image_bp.route('/api/scan-loras', methods=['GET', 'POST'])
def get_loras_route():
    loras = image_svc.get_available_loras()
    return jsonify({
        "loras": loras,
        "count": len(loras),
        "loras_folder": state_svc.LORAS_DIR
    })

@image_bp.route('/open-loras-folder', methods=['GET', 'POST'])
@image_bp.route('/api/open-loras-folder', methods=['GET', 'POST'])
def open_loras_folder():
    try:
        os.makedirs(state_svc.LORAS_DIR, exist_ok=True)
        if sys.platform == 'win32':
            os.startfile(state_svc.LORAS_DIR)
        elif sys.platform == 'darwin':
            import subprocess
            subprocess.Popen(['open', state_svc.LORAS_DIR])
        else:
            import subprocess
            subprocess.Popen(['xdg-open', state_svc.LORAS_DIR])
        return jsonify({
            "status": "success",
            "message": "Opened LoRA directory in file explorer",
            "path": state_svc.LORAS_DIR
        })
    except Exception as e:
        print(f"Error opening LoRA folder: {e}")
        return jsonify({"error": f"Failed to open LoRA folder: {str(e)}", "path": state_svc.LORAS_DIR}), 500

@image_bp.route('/upload-lora', methods=['POST'])
@image_bp.route('/api/upload-lora', methods=['POST'])
def upload_lora_file():
    if 'file' not in request.files:
        return jsonify({"error": "No file part in upload request"}), 400
    file = request.files['file']
    if not file or not file.filename:
        return jsonify({"error": "No file selected"}), 400
        
    filename = file.filename
    lower_name = filename.lower()
    if not (lower_name.endswith('.safetensors') or lower_name.endswith('.bin')):
        return jsonify({"error": "Only .safetensors or .bin LoRA files are supported"}), 400
        
    os.makedirs(state_svc.LORAS_DIR, exist_ok=True)
    target_path = os.path.join(state_svc.LORAS_DIR, filename)
    try:
        file.save(target_path)
        print(f"✅ Imported custom LoRA: {filename} into {state_svc.LORAS_DIR}")
        return jsonify({
            "status": "success",
            "message": f"Successfully uploaded {filename}",
            "filename": filename,
            "path": target_path
        })
    except Exception as e:
        print(f"❌ Failed to save uploaded LoRA: {e}")
        return jsonify({"error": f"Failed to save file: {str(e)}"}), 500

@image_bp.route('/download-model', methods=['POST'])
@image_bp.route('/api/download-model', methods=['POST'])
def start_model_download():
    try:
        data = request.json or {}
        model_id = data.get("model_id")
        model_info = next((m for m in MODEL_REGISTRY if m["id"] == model_id), None)
        if not model_info:
            return jsonify({"error": f"Model {model_id} not found"}), 404

        if model_info.get("is_cloud", False):
            return jsonify({"error": "Cloud API models do not require local download."}), 400

        compat = evaluate_model_compatibility(model_info, get_system_hardware_profile())
        if not compat["compatible"]:
            return jsonify({
                "error": f"Hardware Protection: {compat['lock_reason']}. Download blocked on this machine.",
                "status": "hardware_blocked",
                "compatible": False,
                "lock_reason": compat["lock_reason"]
            }), 400
            
        if image_svc.is_model_downloaded(model_info):
            return jsonify({"status": "already_downloaded", "message": "Model already exists locally."})
            
        if state_svc.download_state.get("active", False):
            if state_svc.download_state.get("model_id") == model_id or image_svc.download_cancel_event.is_set():
                print(f"🔄 Retrying download for {model_info['name']}. Aborting previous attempt...")
                image_svc.abort_ongoing_download(model_id)
                if image_svc.active_download_thread and image_svc.active_download_thread.is_alive():
                    image_svc.active_download_thread.join(timeout=1.0)
            else:
                return jsonify({
                    "status": "busy", 
                    "message": f"Another model ({state_svc.download_state.get('model_name')}) is currently downloading."
                }), 409
                
        image_svc.download_cancel_event.clear()
        part_path = model_info["models_dir_file"] + ".download"
        image_svc.clean_partial_download_file(part_path)
        
        state_svc.download_state.update({
            "active": True,
            "model_id": model_info["id"],
            "model_name": model_info["name"],
            "percent": 0,
            "downloaded_bytes": 0,
            "total_bytes": 0,
            "speed": "Connecting...",
            "status": "downloading",
            "error": None
        })
        state_svc.sys_stats["download"] = state_svc.download_state
        
        thread = threading.Thread(target=image_svc.download_model_thread, args=(model_info,), daemon=True)
        image_svc.active_download_thread = thread
        thread.start()
        
        return jsonify({
            "status": "started", 
            "model_id": model_id, 
            "message": f"Download started for {model_info['name']}"
        })
    except Exception as e:
        print(f"❌ Error in start_model_download: {e}")
        return jsonify({"error": f"Failed to start download: {str(e)}"}), 500

@image_bp.route('/cancel-download', methods=['POST'])
@image_bp.route('/api/cancel-download', methods=['POST'])
def cancel_model_download():
    try:
        data = request.json or {}
        model_id = data.get("model_id") or state_svc.download_state.get("model_id")
        
        print(f"🛑 Received cancel request for model: {model_id}")
        image_svc.abort_ongoing_download(model_id)
        
        if image_svc.active_download_thread and image_svc.active_download_thread.is_alive():
            image_svc.active_download_thread.join(timeout=0.5)
            
        return jsonify({
            "status": "canceled", 
            "model_id": model_id, 
            "message": "Download cancelled successfully."
        })
    except Exception as e:
        print(f"❌ Error in cancel_model_download: {e}")
        return jsonify({"error": f"Failed to cancel download: {str(e)}"}), 500

@image_bp.route('/download-progress', methods=['GET'])
@image_bp.route('/api/download-progress', methods=['GET'])
def get_download_progress():
    return jsonify(state_svc.download_state)

@image_bp.route('/select-model', methods=['POST'])
@image_bp.route('/api/select-model', methods=['POST'])
def select_model():
    try:
        data = request.json or {}
        model_id = data.get("model_id")
        if not model_id:
            return jsonify({"error": "No model_id provided"}), 400
            
        all_models = MODEL_REGISTRY + image_svc.get_custom_models()
        m_info = next((m for m in all_models if m["id"] == model_id), None)
        if not m_info:
            return jsonify({"error": f"Model '{model_id}' not found in registry"}), 404

        compat = evaluate_model_compatibility(m_info, get_system_hardware_profile())
        if not compat["compatible"]:
            return jsonify({
                "error": f"Hardware Protection: {compat['lock_reason']}.",
                "status": "hardware_blocked",
                "compatible": False,
                "lock_reason": compat["lock_reason"]
            }), 400

        image_svc.set_active_model_id(model_id)

        if m_info.get("is_cloud", False):
            return jsonify({
                "status": "success",
                "active_model_id": model_id,
                "current_loaded_model_id": image_svc.get_current_loaded_model_id(),
                "model_name": m_info["name"],
                "is_cloud": True,
                "note": "Activated Cloud Image API model"
            })

        if image_svc.is_model_downloaded(m_info):
            success, loaded_id, err = image_svc.load_image_model_into_memory(model_id, fallback_to_default=False)
            if success:
                return jsonify({
                    "status": "success", 
                    "active_model_id": loaded_id, 
                    "current_loaded_model_id": loaded_id,
                    "model_name": m_info["name"]
                })
        
        return jsonify({
            "status": "success",
            "active_model_id": model_id,
            "current_loaded_model_id": image_svc.get_current_loaded_model_id(),
            "model_name": m_info["name"],
            "note": "Configured active model"
        })
    except Exception as e:
        print(f"❌ Error in select_model: {e}")
        return jsonify({"error": f"Failed to activate model: {str(e)}"}), 500

@image_bp.route('/delete-model', methods=['POST'])
@image_bp.route('/api/delete-model', methods=['POST'])
def delete_model():
    data = request.json or {}
    model_id = data.get("model_id")
    
    if not model_id:
        return jsonify({"error": "No model_id provided for deletion."}), 400
        
    all_models = MODEL_REGISTRY + image_svc.get_custom_models()
    model_info = next((m for m in all_models if m["id"] == model_id or m.get("filename") == model_id), None)
    if not model_info:
        return jsonify({"error": f"Model '{model_id}' not found in registry or custom models."}), 404
        
    if state_svc.download_state.get("active", False) and state_svc.download_state.get("model_id") == model_info["id"]:
        return jsonify({"error": "Cannot delete model while download is in progress."}), 400

    print(f"🗑️ Deleting model: {model_info['name']} (ID: {model_info['id']})...")
    
    active_id = image_svc.get_active_model_id()
    curr_id = image_svc.get_current_loaded_model_id()
    was_active = (active_id == model_info["id"] or curr_id == model_info["id"])
    
    candidate_paths = []
    if model_info.get("is_custom") and model_info.get("filepath"):
        candidate_paths.append(model_info["filepath"])
    for path_key in ["primary_file", "models_dir_file"]:
        if model_info.get(path_key):
            candidate_paths.append(model_info[path_key])
            
    if not was_active and active_id and image_svc.get_image_pipe() is not None:
        curr_active_info = next((m for m in all_models if m["id"] == active_id), None)
        if curr_active_info:
            active_fpath = image_svc.get_model_file_path(curr_active_info)
            if active_fpath and any(os.path.abspath(active_fpath) == os.path.abspath(cp) for cp in candidate_paths if cp):
                was_active = True

    if was_active or (image_svc.get_image_pipe() is not None and active_id == model_info["id"]):
        print(f"🔄 Model {model_info['name']} is currently loaded in memory. Unloading pipeline before deletion...")
        image_svc.unload_image_pipeline(reason=f"preparing to delete {model_info['name']}")
        time.sleep(0.3)

    deleted_any = False
    max_retries = 3
    retry_delay = 0.5

    for fpath in candidate_paths:
        if fpath and os.path.exists(fpath):
            try:
                os.chmod(fpath, 0o777)
            except Exception:
                pass

            file_deleted = False
            last_err = None

            for attempt in range(max_retries):
                try:
                    os.remove(fpath)
                    deleted_any = True
                    file_deleted = True
                    print(f"🗑️ Successfully removed file: {fpath} (attempt {attempt + 1})")
                    break
                except (PermissionError, OSError) as e:
                    last_err = e
                    win_err = getattr(e, 'winerror', None)
                    print(f"⏳ File lock on {fpath} ([WinError {win_err}]: {e}) on attempt {attempt + 1}/{max_retries}. Retrying in {retry_delay}s...")
                    image_svc.unload_image_pipeline(reason=f"retrying deletion of {fpath}")
                    time.sleep(retry_delay)

            if not file_deleted:
                print(f"⚠️ Failed to remove {fpath} after {max_retries} attempts: {last_err}")
                win_code = getattr(last_err, 'winerror', 5)
                return jsonify({
                    "error": f"Failed to delete model file ([WinError {win_code}] Access is denied): The file is locked by the system or another process. Details: {str(last_err)}"
                }), 500

    if model_info.get("models_dir_file"):
        part_path = model_info["models_dir_file"] + ".download"
        if os.path.exists(part_path):
            try:
                os.remove(part_path)
            except Exception:
                pass

    if was_active:
        remaining_models = MODEL_REGISTRY + image_svc.get_custom_models()
        fallback = next((m for m in remaining_models if image_svc.is_model_downloaded(m) and m["id"] != model_info["id"]), None)
        if fallback:
            print(f"🔄 Switching active model to fallback: {fallback['name']} ({fallback['id']})")
            success, loaded_id, err = image_svc.load_image_model_into_memory(fallback["id"], fallback_to_default=False)
            if success:
                image_svc.set_active_model_id(loaded_id)
            else:
                image_svc.set_active_model_id(None)
                image_svc.unload_image_pipeline()
        else:
            image_svc.set_active_model_id(None)
            image_svc.unload_image_pipeline()

    return jsonify({
        "status": "success",
        "message": f"{model_info['name']} deleted successfully.",
        "active_model_id": image_svc.get_active_model_id(),
        "current_loaded_model_id": image_svc.get_current_loaded_model_id()
    })

def execute_image_generation(data=None, file_obj=None):
    state_svc.is_processing = True
    state_svc.stop_signal = False
    lora_applied = False
    lora_file = None
    pipe = image_svc.get_image_pipe()
    active_model_id = image_svc.get_active_model_id()
    
    try:
        data = data or {}
        prompt = data.get('prompt', '')
        negative_prompt = data.get('negative_prompt', None)
        if negative_prompt and not str(negative_prompt).strip():
            negative_prompt = None
            
        requested_model_id = data.get('model_id') or active_model_id or 'sd-1-5'

        # Check for input reference image (Image-to-Image / Editing)
        raw_image = data.get('image') or data.get('init_image') or data.get('base_image')
        init_image = None
        if raw_image:
            init_image = decode_input_image(raw_image)
        elif file_obj:
            try:
                init_image = Image.open(file_obj.stream if hasattr(file_obj, 'stream') else file_obj).convert('RGB')
            except Exception as e:
                print(f"⚠️ Request file image decode error: {e}")

        is_img2img = (init_image is not None)
        all_models = MODEL_REGISTRY + image_svc.get_custom_models()
        target_m = next((m for m in all_models if m["id"] == requested_model_id), None)
        target_name = target_m["name"] if target_m else (requested_model_id or "Stable Diffusion v1.5")

        if is_img2img and target_m and target_m.get('supports_img2img') is False:
            return {
                "error": f"The model '{target_name}' only supports Text-to-Image. Please switch to an Image-to-Image compatible model (such as Stable Diffusion 1.5, RealVisXL, or SDXL Base) to edit reference images."
            }, 400

        strength = 0.75
        if is_img2img:
            try:
                raw_strength = data.get('strength') or data.get('denoising_strength') or 0.75
                strength = float(raw_strength)
                strength = max(0.05, min(1.0, strength))
            except (ValueError, TypeError):
                strength = 0.75

        if pipe is None or active_model_id != requested_model_id:
            print(f"🧠 Checking/Loading Image Brain: current={active_model_id}, requested={requested_model_id}...")
            success, loaded_id, load_err = image_svc.load_image_model_into_memory(requested_model_id, fallback_to_default=True)
            pipe = image_svc.get_image_pipe()
            active_model_id = image_svc.get_active_model_id()
            if not success or pipe is None:
                raise Exception(load_err or "No image model could be loaded. Please ensure a model is installed.")
            
        req_steps = int(data.get('custom_steps') or data.get('num_inference_steps') or data.get('steps') or 25)
        steps = max(1, min(100, req_steps))
        if is_img2img and int(steps * strength) < 1:
            steps = max(steps, int(1.0 / strength) + 1)
        ratio = data.get('ratio', 'Square')
        
        seed_val = -1
        try:
            seed_val = int(data.get('seed', -1))
        except (ValueError, TypeError):
            seed_val = -1

        generator = None
        if seed_val != -1:
            print(f"🎲 Fixed Seed Applied: {seed_val}")
            torch.manual_seed(seed_val)
            if torch.cuda.is_available():
                torch.cuda.manual_seed_all(seed_val)
            try:
                dev = pipe.device if (pipe and hasattr(pipe, 'device')) else ('cuda' if torch.cuda.is_available() else 'cpu')
                generator = torch.Generator(device=dev).manual_seed(seed_val)
            except Exception as gen_err:
                print(f"Generator creation note: {gen_err}")
                generator = None
        else:
            print("🎲 Seed: Random (-1)")
        
        if not state_svc.is_safe_prompt(prompt): raise Exception("Safety")
        if negative_prompt and not state_svc.is_safe_prompt(negative_prompt): raise Exception("Safety")
        if not pipe: raise Exception("No image model is currently loaded. Please select or download a model.")

        req_w = data.get('width')
        req_h = data.get('height')
        if req_w and req_h:
            try:
                width = (int(req_w) // 8) * 8
                height = (int(req_h) // 8) * 8
            except Exception:
                width, height = image_svc.get_dimensions('image', ratio)
        else:
            width, height = image_svc.get_dimensions('image', ratio)

        lora_param = data.get('lora_path') or data.get('lora_id') or data.get('lora_filename')
        lora_scale = float(data.get('lora_scale') or data.get('lora_weight') or 0.75)
        
        if lora_param and str(lora_param).lower() not in ['none', 'null', 'false', '']:
            candidate_paths = [
                lora_param,
                os.path.join(state_svc.LORAS_DIR, lora_param),
                os.path.join(state_svc.LORAS_DIR, f"{lora_param}.safetensors") if not lora_param.endswith('.safetensors') else lora_param
            ]
            lora_file = next((p for p in candidate_paths if os.path.isfile(p)), None)
            if lora_file:
                try:
                    print(f"🧬 Loading LoRA weights: {lora_file} (Scale: {lora_scale})...")
                    pipe.load_lora_weights(lora_file)
                    try:
                        if hasattr(pipe, 'fuse_lora'):
                            pipe.fuse_lora(lora_scale=lora_scale)
                    except Exception as fuse_err:
                        print(f"Notice on fuse_lora: {fuse_err}")
                    lora_applied = True
                except Exception as lora_err:
                    print(f"⚠️ Warning loading LoRA weights: {lora_err}")
            else:
                print(f"⚠️ LoRA file not found: {lora_param}")

        all_models = MODEL_REGISTRY + image_svc.get_custom_models()
        cur_m = next((m for m in all_models if m["id"] == active_model_id), None)
        active_model_name = cur_m["name"] if cur_m else (active_model_id or "Stable Diffusion v1.5")

        is_sd_turbo = (active_model_id == 'sd-turbo' or requested_model_id == 'sd-turbo')
        is_turbo_or_fast = (
            is_sd_turbo or
            any(k in (active_model_id or '').lower() for k in ['turbo', 'sana', 'schnell', 'lightning', 'lcm']) or
            (cur_m and (cur_m.get('category') == 'Fast' or any(k in cur_m.get('name', '').lower() for k in ['turbo', 'sana', 'lightning', 'schnell', 'lcm'])))
        )

        if is_sd_turbo:
            custom_guidance = data.get('guidance_scale') or data.get('cfg_scale')
            try:
                cg = float(custom_guidance) if custom_guidance is not None else 0.0
                guidance_scale = cg if cg in [0.0, 1.0] else 0.0
            except (ValueError, TypeError):
                guidance_scale = 0.0
            negative_prompt = None
        else:
            custom_guidance = data.get('guidance_scale') or data.get('cfg_scale')
            if custom_guidance is not None:
                try:
                    guidance_scale = float(custom_guidance)
                except (ValueError, TypeError):
                    guidance_scale = 1.5 if is_turbo_or_fast else 7.5
            else:
                guidance_scale = 1.5 if is_turbo_or_fast else 7.5

        if is_sd_turbo:
            width, height = 512, 512
            res_tier = 'Small (512px)'
            ratio = 'Square'

        if is_turbo_or_fast and pipe is not None:
            if not isinstance(pipe.scheduler, (EulerAncestralDiscreteScheduler, EulerDiscreteScheduler)):
                try:
                    pipe.scheduler = EulerAncestralDiscreteScheduler.from_config(pipe.scheduler.config)
                    print("⚡ Enforced EulerAncestralDiscreteScheduler on image_pipe")
                except Exception as e:
                    pipe.scheduler = EulerDiscreteScheduler.from_config(pipe.scheduler.config)
                    print(f"⚡ Enforced EulerDiscreteScheduler on image_pipe: {e}")

        res_tier = data.get('resolution') or ('Small (512px)' if active_model_id == 'sd-turbo' else 'Auto')
        op_mode_label = "Image-to-Image" if is_img2img else "Image"
        log_msg = f"🎨 Generating {op_mode_label} ({active_model_name}): {prompt} | Steps: {steps} | CFG: {guidance_scale} | Res: {res_tier} ({width}x{height}) | Seed: {seed_val}"
        if is_img2img:
            log_msg += f" | Strength: {strength}"
        if negative_prompt:
            log_msg += f" | Negative: {negative_prompt}"
        if lora_applied and lora_file:
            log_msg += f" | LoRA: {os.path.basename(lora_file)} ({lora_scale})"
        print(log_msg)
        
        state_svc.gen_progress = {"active": True, "step": 0, "total": steps, "percent": 0, "mode": "image"}
        state_svc.sys_stats["progress"] = state_svc.gen_progress

        if is_img2img:
            # Prepare init image resized to target generation dimensions
            init_image = init_image.resize((width, height), Image.Resampling.LANCZOS)

            # Auto-convert pipe to Image-to-Image pipeline without duplicate weight allocation
            try:
                active_exec_pipe = AutoPipelineForImage2Image.from_pipe(pipe)
            except Exception as conv_err:
                print(f"⚠️ AutoPipeline conversion notice ({conv_err}), falling back to direct pipeline constructor...")
                if isinstance(pipe, StableDiffusionXLPipeline) or "XL" in getattr(pipe, '__class__', type(pipe)).__name__:
                    active_exec_pipe = StableDiffusionXLImg2ImgPipeline(**pipe.components)
                else:
                    active_exec_pipe = StableDiffusionImg2ImgPipeline(**pipe.components)

            # Enforce same scheduler and settings
            if hasattr(pipe, 'scheduler') and hasattr(active_exec_pipe, 'scheduler'):
                active_exec_pipe.scheduler = pipe.scheduler

            pipe_kwargs = {
                "prompt": prompt,
                "negative_prompt": negative_prompt,
                "image": init_image,
                "strength": strength,
                "num_inference_steps": steps,
                "guidance_scale": guidance_scale,
                "callback_on_step_end": state_svc.interrupt_callback
            }
            if generator is not None:
                pipe_kwargs["generator"] = generator

            image = active_exec_pipe(**pipe_kwargs).images[0]
        else:
            pipe_kwargs = {
                "prompt": prompt,
                "negative_prompt": negative_prompt,
                "width": width,
                "height": height,
                "num_inference_steps": steps,
                "guidance_scale": guidance_scale,
                "callback_on_step_end": state_svc.interrupt_callback
            }
            if generator is not None:
                pipe_kwargs["generator"] = generator

            image = pipe(**pipe_kwargs).images[0]
        
        if state_svc.stop_signal:
            return {"error": "Stopped by user"}, 200

        state_svc.gen_progress = {"active": False, "step": steps, "total": steps, "percent": 100, "mode": "image"}
        state_svc.sys_stats["progress"] = state_svc.gen_progress

        filename = f"img_{uuid.uuid4().hex}.png"
        filepath = os.path.join(state_svc.OUTPUT_FOLDER, filename)
        image.save(filepath)
        
        file_url = build_content_url(filename)
        return {
            "image": file_url,
            "status": "success",
            "seed": seed_val,
            "width": width,
            "height": height,
            "resolution": res_tier,
            "steps": steps,
            "guidance_scale": guidance_scale,
            "strength": strength if is_img2img else None,
            "mode": "img2img" if is_img2img else "text2img",
            "lora": lora_param if lora_applied else None,
            "model_id": active_model_id,
            "model_name": active_model_name
        }, 200

    except (MemoryError, RuntimeError) as e:
        gc.collect()
        if torch.cuda.is_available():
            try:
                torch.cuda.empty_cache()
            except Exception:
                pass
        err_msg = str(e)
        print(f"❌ Memory/Runtime error during image generation: {err_msg}")
        return {"error": "Generation failed: Insufficient hardware memory." if ("memory" in err_msg.lower() or isinstance(e, MemoryError)) else f"Generation error: {err_msg}"}, 500
    except Exception as e: 
        gc.collect()
        if torch.cuda.is_available():
            try:
                torch.cuda.empty_cache()
            except Exception:
                pass
        return {"error": "Stopped" if state_svc.stop_signal else str(e)}, 200
    finally: 
        if lora_applied and pipe is not None:
            try:
                if hasattr(pipe, 'unfuse_lora'):
                    pipe.unfuse_lora()
            except Exception:
                pass
            try:
                if hasattr(pipe, 'unload_lora_weights'):
                    pipe.unload_lora_weights()
                print("🧹 Safely unloaded LoRA weights and freed adapter memory.")
            except Exception as unload_err:
                print(f"Notice on unload_lora_weights: {unload_err}")
            if torch.cuda.is_available():
                try:
                    torch.cuda.empty_cache()
                except Exception:
                    pass

        state_svc.is_processing = False
        state_svc.gen_progress["active"] = False
        state_svc.sys_stats["progress"] = state_svc.gen_progress

@image_bp.route('/generate-image', methods=['POST'])
def generate_image():
    data = request.json or {}
    file_obj = None
    if request.files:
        file_obj = request.files.get('image') or request.files.get('file') or request.files.get('init_image') or request.files.get('base_image')
    result, status_code = execute_image_generation(data, file_obj=file_obj)
    return jsonify(result), status_code
