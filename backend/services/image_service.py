import os
import sys
import time
import threading
import requests
import torch
import gc
from diffusers import (
    StableDiffusionPipeline,
    StableDiffusionXLPipeline,
    EulerDiscreteScheduler,
    EulerAncestralDiscreteScheduler,
)

from config import (
    BACKEND_DIR,
    MODELS_DIR,
    CUSTOM_MODELS_DIR,
    MODEL_REGISTRY,
)
import services.state_service as state_svc


# =====================================================================
# GLOBAL IMAGE PIPELINE & DOWNLOAD STATE
# =====================================================================
image_pipe = None
active_model_id = 'sd-1-5'
current_loaded_model_id = None


class DownloadCanceledException(Exception):
    """Raised when an active Hugging Face model download is aborted by the user."""
    pass


download_cancel_event = threading.Event()
active_download_session = None
active_download_response = None
active_download_thread = None


def get_image_pipe():
    global image_pipe
    return image_pipe


def get_active_model_id():
    global active_model_id
    return active_model_id


def set_active_model_id(val):
    global active_model_id
    active_model_id = val


def get_current_loaded_model_id():
    global current_loaded_model_id
    return current_loaded_model_id


# =====================================================================
# CUSTOM CHECKPOINTS & LORA DISCOVERY
# =====================================================================
def get_custom_models():
    """Scans models/custom and models/ for user-imported .safetensors / .ckpt checkpoints."""
    custom_models = []
    known_filenames = {m.get('filename', '').lower() for m in MODEL_REGISTRY if m.get('filename')}

    scan_targets = [
        (CUSTOM_MODELS_DIR, True),
        (MODELS_DIR, False),
    ]

    for folder, is_custom_dir in scan_targets:
        if not folder or not os.path.exists(folder):
            continue
        try:
            for fname in os.listdir(folder):
                lower = fname.lower()
                if lower.endswith('.download'):
                    continue
                if not (lower.endswith('.safetensors') or lower.endswith('.ckpt')):
                    continue
                if lower in known_filenames:
                    continue

                fpath = os.path.join(folder, fname)
                if not os.path.isfile(fpath):
                    continue

                try:
                    fsize = os.path.getsize(fpath)
                    size_gb = fsize / (1024 * 1024 * 1024)
                    size_str = f"{size_gb:.2f} GB"
                except Exception:
                    size_str = "Custom Size"

                base_name = os.path.splitext(fname)[0]
                model_id = f"custom-{base_name.lower().replace(' ', '-').replace('_', '-')}"
                is_sdxl = ('xl' in base_name.lower()) or ('sdxl' in lower)

                custom_models.append({
                    'id': model_id,
                    'name': base_name.replace('_', ' ').replace('-', ' ').title(),
                    'category': 'Custom Local',
                    'description': f"Custom imported checkpoint ({fname}) in models/custom." if is_custom_dir else f"Custom imported checkpoint ({fname}) in models/.",
                    'filename': fname,
                    'filepath': fpath,
                    'primary_file': fpath,
                    'models_dir_file': fpath,
                    'type': 'sdxl' if is_sdxl else 'sd15',
                    'size': size_str,
                    'license': 'Local Checkpoint',
                    'steps_recommended': 25,
                    'downloaded': True,
                    'is_custom': True,
                    'requires_gpu': False,
                    'min_vram_gb': 0,
                    'is_active': (model_id == active_model_id),
                })
        except Exception as e:
            print(f"Error scanning custom models in {folder}: {e}")

    return custom_models


def get_available_loras():
    """Scans backend/models/loras for .safetensors and .bin LoRA adapter files."""
    loras = []
    loras_dir = state_svc.LORAS_DIR
    if not loras_dir or not os.path.exists(loras_dir):
        return loras

    try:
        for fname in os.listdir(loras_dir):
            lower = fname.lower()
            if not (lower.endswith('.safetensors') or lower.endswith('.bin')):
                continue
            fpath = os.path.join(loras_dir, fname)
            if not os.path.isfile(fpath):
                continue

            try:
                size_bytes = os.path.getsize(fpath)
                if size_bytes >= 1024 * 1024 * 1024:
                    size_str = f"{size_bytes / (1024 * 1024 * 1024):.2f} GB"
                else:
                    size_str = f"{size_bytes / (1024 * 1024):.1f} MB"
            except Exception:
                size_bytes = 0
                size_str = "0.0 MB"

            base_name = os.path.splitext(fname)[0]
            loras.append({
                'id': fname,
                'name': base_name.replace('_', ' ').replace('-', ' ').title(),
                'filename': fname,
                'filepath': fpath,
                'path': fpath,
                'size': size_str,
                'size_bytes': size_bytes,
            })
    except Exception as e:
        print(f"Error scanning loras in {loras_dir}: {e}")

    return loras


def get_model_file_path(model_info):
    """Returns the existing local file path for a registry or custom image model, or None."""
    if not model_info:
        return None
    if model_info.get('is_custom'):
        fp = model_info.get('filepath', '')
        if fp and os.path.exists(fp):
            return fp

    for key in ('primary_file', 'models_dir_file'):
        candidate = model_info.get(key, '')
        if candidate and os.path.exists(candidate):
            return candidate
    return None


def is_model_downloaded(model_info):
    return get_model_file_path(model_info) is not None


# =====================================================================
# MODEL DOWNLOADING & CANCELLATION
# =====================================================================
def clean_partial_download_file(part_path):
    """Removes a partial .download file, retrying briefly to tolerate OS file-lock release."""
    if not part_path:
        return
    for _ in range(10):
        if not os.path.exists(part_path):
            return
        try:
            os.remove(part_path)
            print(f"🧹 Cleaned up temporary download file: {part_path}")
            return
        except Exception:
            time.sleep(0.1)


def abort_ongoing_download(target_model_id=None):
    """Signals cancellation and closes active HTTP sockets for any ongoing image model download."""
    global active_download_response, active_download_session

    download_cancel_event.set()

    if active_download_response is not None:
        try:
            if hasattr(active_download_response, 'raw') and hasattr(active_download_response.raw, '_fp') and active_download_response.raw._fp:
                active_download_response.raw._fp.close()
        except Exception as e:
            print(f"Notice on response close: {e}")
        try:
            active_download_response.close()
            print("🛑 Closed active download response & raw socket stream.")
        except Exception as e:
            print(f"Notice on response close: {e}")
        active_download_response = None

    if active_download_session is not None:
        try:
            active_download_session.close()
            print("🛑 Closed active requests session.")
        except Exception as e:
            print(f"Notice on session close: {e}")
        active_download_session = None

    model_ids_to_clean = set()
    if target_model_id:
        model_ids_to_clean.add(target_model_id)
    curr_dl_id = state_svc.download_state.get('model_id')
    if curr_dl_id:
        model_ids_to_clean.add(curr_dl_id)

    for mid in model_ids_to_clean:
        minfo = next((m for m in MODEL_REGISTRY if m.get('id') == mid), None)
        if minfo and minfo.get('models_dir_file'):
            clean_partial_download_file(minfo['models_dir_file'] + '.download')

    canceled_model_id = state_svc.download_state.get('model_id') or target_model_id
    canceled_model_name = state_svc.download_state.get('model_name') or ''
    state_svc.download_state.update({
        'active': False,
        'model_id': canceled_model_id,
        'model_name': canceled_model_name,
        'percent': 0,
        'speed': 'Canceled',
        'status': 'canceled',
        'error': 'Download was canceled.',
    })
    state_svc.sys_stats['download'] = state_svc.download_state


def download_model_thread(model_info):
    """Background worker that streams a diffusion checkpoint from Hugging Face Hub."""
    global active_download_session, active_download_response

    target_path = model_info.get('models_dir_file')
    part_path = target_path + '.download'
    model_id = model_info.get('id')
    model_name = model_info.get('name', model_id)

    session = requests.Session()
    active_download_session = session

    url = model_info.get('download_url') or f"https://huggingface.co/{model_info.get('repo_id')}/resolve/main/{model_info.get('filename')}"
    headers = {'User-Agent': 'MikaAI-ModelDownloader/1.0'}

    hf_token = state_svc.get_hf_token()
    if hf_token:
        headers['Authorization'] = f"Bearer {hf_token}"
        print(f"🔑 Injected HF_TOKEN into download request headers for {model_name}.")
    else:
        print(f"🌐 No HF_TOKEN found; attempting public download for {model_name}...")

    print(f"📥 Starting download of {model_name} from {url}")

    try:
        if download_cancel_event.is_set():
            raise DownloadCanceledException("Download canceled before connection.")

        os.makedirs(os.path.dirname(target_path), exist_ok=True)
        state_svc.download_state.update({
            'speed': 'Connecting...',
            'status': 'downloading',
        })
        state_svc.sys_stats['download'] = state_svc.download_state

        response = session.get(url, stream=True, timeout=(8.0, 15.0), headers=headers)
        active_download_response = response

        if download_cancel_event.is_set():
            raise DownloadCanceledException("Download canceled during connection.")

        if response.status_code in (401, 403):
            if hf_token:
                raise Exception(
                    "Hugging Face token invalid or does not have access to this gated repository (401/403). "
                    "Please verify model agreement on Hugging Face."
                )
            raise Exception(
                "Model repository requires Hugging Face authentication (401/403). "
                "Please add your Hugging Face Access Token in Settings."
            )
        if response.status_code == 404:
            raise Exception("Model safetensors file not found in repository (404).")
        if response.status_code >= 400:
            raise Exception(f"HTTP Error {response.status_code} while contacting Hugging Face.")

        total_size = int(response.headers.get('content-length', 0))
        downloaded = 0
        last_time = time.time()
        last_bytes = 0

        state_svc.download_state.update({
            'total_bytes': total_size,
            'speed': 'Starting stream...',
            'status': 'downloading',
        })
        state_svc.sys_stats['download'] = state_svc.download_state

        with open(part_path, 'wb') as f:
            for chunk in response.iter_content(chunk_size=131072):
                if download_cancel_event.is_set():
                    state_svc.download_state['active'] = False
                    raise DownloadCanceledException("Download canceled during transfer.")
                if not chunk:
                    continue
                f.write(chunk)
                downloaded += len(chunk)

                now = time.time()
                if (now - last_time) >= 0.25 or (total_size > 0 and downloaded >= total_size):
                    dt = max(0.001, now - last_time)
                    speed_bytes = (downloaded - last_bytes) / dt
                    speed_mb = speed_bytes / 1048576
                    pct = min(99, int((downloaded / total_size) * 100)) if total_size > 0 else 0

                    last_time = now
                    last_bytes = downloaded

                    state_svc.download_state.update({
                        'percent': pct,
                        'downloaded_bytes': downloaded,
                        'speed': f"{speed_mb:.1f} MB/s",
                        'status': 'downloading',
                    })
                    state_svc.sys_stats['download'] = state_svc.download_state

        if download_cancel_event.is_set():
            raise DownloadCanceledException("Download canceled after streaming.")

        if active_model_id == model_id or current_loaded_model_id == model_id:
            unload_image_pipeline(reason=f"finalizing download of {model_name}")
            time.sleep(0.2)

        if os.path.exists(target_path):
            try:
                os.chmod(target_path, 0o777)
                os.remove(target_path)
            except Exception:
                pass

        os.replace(part_path, target_path)

        state_svc.download_state.update({
            'active': False,
            'percent': 100,
            'downloaded_bytes': downloaded,
            'status': 'completed',
            'speed': 'Done',
            'error': None,
        })
        state_svc.sys_stats['download'] = state_svc.download_state
        print(f"✅ Model {model_name} downloaded successfully!")

    except DownloadCanceledException:
        print(f"🛑 Download of {model_name} canceled. Cleaning temporary files...")
        clean_partial_download_file(part_path)
        state_svc.download_state.update({
            'active': False,
            'percent': 0,
            'status': 'canceled',
            'speed': 'Canceled',
            'error': 'Download was canceled.',
        })
        state_svc.sys_stats['download'] = state_svc.download_state

    except requests.exceptions.ConnectTimeout:
        clean_partial_download_file(part_path)
        print(f"⏱️ Connection timed out reaching Hugging Face for {model_name}")
        state_svc.download_state.update({
            'active': False,
            'status': 'error',
            'speed': 'Connection Timed Out',
            'error': 'Connection timed out while reaching model repository.',
        })
        state_svc.sys_stats['download'] = state_svc.download_state

    except Exception as e:
        clean_partial_download_file(part_path)
        print(f"❌ Error downloading {model_name}: {e}")
        state_svc.download_state.update({
            'active': False,
            'status': 'error',
            'speed': 'Failed',
            'error': str(e),
        })
        state_svc.sys_stats['download'] = state_svc.download_state

    finally:
        if active_download_response is not None:
            try:
                active_download_response.close()
            except Exception:
                pass
            active_download_response = None
        if active_download_session is not None:
            try:
                active_download_session.close()
            except Exception:
                pass
            active_download_session = None


# =====================================================================
# PIPELINE MEMORY MANAGEMENT
# =====================================================================
def unload_image_pipeline(reason=""):
    """
    Safely and completely unloads the active PyTorch/Diffusers image pipeline
    from memory, resets active/current references, and triggers garbage collection.
    """
    global image_pipe, current_loaded_model_id

    if image_pipe is not None:
        model_name = current_loaded_model_id or active_model_id or 'unknown'
        suffix = f" ({reason})" if reason else ""
        print(f"🧹 Unloading active image pipeline ({model_name}) from memory{suffix}...")
        try:
            del image_pipe
        except Exception:
            pass
        image_pipe = None
        current_loaded_model_id = None
        gc.collect()
        if torch.cuda.is_available():
            try:
                torch.cuda.empty_cache()
            except Exception:
                pass


def load_image_model_into_memory(target_model_id=None, fallback_to_default=True):
    """
    Loads the requested diffusion model into CPU/GPU memory with safe dtype selection:
    - float16 on CUDA GPUs
    - float32 on CPU / MPS
    Returns (success: bool, loaded_model_id: str | None, error_message: str | None).
    """
    global image_pipe, active_model_id, current_loaded_model_id

    if target_model_id is None:
        target_model_id = active_model_id or 'sd-1-5'

    if image_pipe is not None and current_loaded_model_id == target_model_id:
        return True, target_model_id, None

    all_models = MODEL_REGISTRY + get_custom_models()
    model_info = next((m for m in all_models if m.get('id') == target_model_id), None)
    path = get_model_file_path(model_info) if model_info else None

    if not path or not os.path.exists(path):
        if fallback_to_default:
            if target_model_id != 'sd-1-5':
                print(f"⚠️ Requested model '{target_model_id}' not found locally. Auto-falling back to default 'sd-1-5'...")
            default_info = next((m for m in all_models if m.get('id') == 'sd-1-5'), None)
            if default_info and is_model_downloaded(default_info):
                model_info = default_info
                target_model_id = default_info['id']
                path = get_model_file_path(default_info)
            else:
                fallback = next((m for m in all_models if is_model_downloaded(m)), None)
                if fallback:
                    model_info = fallback
                    target_model_id = fallback['id']
                    path = get_model_file_path(fallback)

        if not path or not os.path.exists(path):
            return False, None, 'No image model file found locally. Please download or import a model.'

    model_name = model_info.get('name', target_model_id)
    print(f"🔄 Loading Image Brain into memory: {model_name} from {path}...")

    unload_image_pipeline(reason=f"freeing memory before allocating {model_name}")

    # Free LLM RAM if system memory is tight or loading a heavy diffusion checkpoint
    try:
        import psutil
        mem = psutil.virtual_memory()
        available_gb = mem.available / (1024 ** 3)
        is_heavy = model_info.get('type') in ('sdxl', 'flux', 'sana')
        from services.llm_service import unload_current_llm, get_current_llm
        if get_current_llm() is not None and (is_heavy or available_gb < 6.0):
            unload_current_llm(reason=f"allocating memory for image model {model_name}")
    except Exception as mem_err:
        print(f"⚠️ Memory check notice during image model load: {mem_err}")

    use_cuda = torch.cuda.is_available()
    dtype = torch.float16 if use_cuda else torch.float32

    pipe_kwargs = {
        'torch_dtype': dtype,
        'use_safetensors': path.lower().endswith('.safetensors'),
        'local_files_only': True,
    }
    hf_token = state_svc.get_hf_token()
    if hf_token:
        pipe_kwargs['token'] = hf_token

    try:
        if model_info.get('type') == 'sdxl':
            new_pipe = StableDiffusionXLPipeline.from_single_file(path, **pipe_kwargs)
        else:
            new_pipe = StableDiffusionPipeline.from_single_file(path, **pipe_kwargs)

        if use_cuda:
            new_pipe.to('cuda')

        is_turbo_or_fast_model = (
            any(k in (target_model_id or '').lower() for k in ('turbo', 'sana', 'schnell', 'lightning', 'lcm'))
            or model_info.get('category') == 'Fast'
            or any(k in (model_info.get('name', '') or '').lower() for k in ('turbo', 'sana', 'lightning', 'schnell', 'lcm'))
        )

        if is_turbo_or_fast_model:
            try:
                new_pipe.scheduler = EulerAncestralDiscreteScheduler.from_config(new_pipe.scheduler.config)
                print(f"⚡ Swapped pipeline scheduler to EulerAncestralDiscreteScheduler for fast model: {model_name}")
            except Exception as sched_err:
                new_pipe.scheduler = EulerDiscreteScheduler.from_config(new_pipe.scheduler.config)
                print(f"⚡ Fallback pipeline scheduler to EulerDiscreteScheduler: {sched_err}")

        if hasattr(new_pipe, 'run_safety_checker'):
            new_pipe.run_safety_checker = state_svc.null_safety
        if hasattr(new_pipe, 'enable_attention_slicing'):
            new_pipe.enable_attention_slicing()

        image_pipe = new_pipe
        active_model_id = target_model_id
        current_loaded_model_id = target_model_id
        print(f"✅ Active Image Brain is now loaded in memory: {model_name} ({target_model_id})")
        return True, target_model_id, None

    except (MemoryError, RuntimeError) as e:
        unload_image_pipeline(reason=f"failed memory allocation for {model_name}")
        print(f"❌ Memory/Runtime error loading model {model_name}: {e}")
        if fallback_to_default and target_model_id != 'sd-1-5':
            print("🔄 Attempting emergency fallback to lightweight default model sd-1-5...")
            return load_image_model_into_memory('sd-1-5', fallback_to_default=False)
        err_msg = f"Insufficient hardware memory to load {model_name}."
        return False, None, err_msg

    except Exception as e:
        unload_image_pipeline(reason=f"error loading {model_name}")
        print(f"❌ Failed to load model {model_name}: {e}")
        return False, None, f"Failed to load model: {str(e)}"


# =====================================================================
# DIMENSION RESOLUTION
# =====================================================================
def get_dimensions(mode='image', ratio='Square', model_type=None):
    """Computes (width, height) multiples of 8 for image and video pipelines."""
    r = str(ratio or 'Square').lower()

    if mode == 'video':
        if 'wide' in r or '16:9' in r:
            return (854, 480)
        if 'tall' in r or '9:16' in r or 'portrait' in r:
            return (480, 854)
        return (576, 576)

    # Determine whether active image model targets 512px (SD1.5/Turbo) or 1024px (SDXL/Flux)
    is_512 = True
    if model_type:
        mt = str(model_type).lower()
        if any(k in mt for k in ('sdxl', 'flux', 'sd35', 'ideogram', 'hunyuan', 'qwen', 'sana', 'design')):
            is_512 = False
    else:
        all_m = MODEL_REGISTRY + get_custom_models()
        curr = next((m for m in all_m if m.get('id') == active_model_id), None)
        if curr:
            mt = str(curr.get('type', '')).lower()
            if any(k in mt for k in ('sdxl', 'flux', 'sd35', 'ideogram', 'hunyuan', 'qwen', 'sana', 'design')):
                is_512 = False

    if is_512:
        if '16:9' in r or 'wide' in r:
            w, h = (768, 512)
        elif '9:16' in r or 'tall' in r:
            w, h = (512, 768)
        elif '4:3' in r or 'standard' in r:
            w, h = (640, 512)
        elif '3:4' in r or 'portrait' in r:
            w, h = (512, 640)
        else:
            w, h = (512, 512)
    else:
        if '21:9' in r or 'cinematic' in r:
            w, h = (1536, 640)
        elif '16:9' in r or 'wide' in r:
            w, h = (1024, 576)
        elif '4:3' in r or 'standard' in r:
            w, h = (1024, 768)
        elif '3:4' in r or 'portrait' in r:
            w, h = (768, 1024)
        elif '4:5' in r or 'social' in r:
            w, h = (816, 1024)
        elif '9:16' in r or 'tall' in r:
            w, h = (576, 1024)
        else:
            w, h = (1024, 1024)

    return ((w // 8) * 8, (h // 8) * 8)
