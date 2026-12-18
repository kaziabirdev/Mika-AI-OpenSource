"""
Mika AI - Real Video Generation Service.

Local execution uses the official Diffusers pipelines:
  - Lightricks/LTX-Video                  -> LTXPipeline
  - THUDM/CogVideoX-2b                    -> CogVideoXPipeline
  - stabilityai/stable-video-diffusion-img2vid-xt -> StableVideoDiffusionPipeline

Cloud execution supports fal.ai and Replicate using user-supplied API keys.
Every local model is gated through evaluate_model_compatibility() before any
weights are loaded, and all generated clips are exported as real .mp4 files.
"""

import os
import re
import gc
import time
import uuid
import base64
from io import BytesIO

import numpy as np
import requests
import torch
import imageio
from PIL import Image

from config import (
    VIDEO_MODELS_REGISTRY,
    VIDEO_MODEL_ALIASES,
    validate_video_request,
)
import services.state_service as state_svc
from services.hardware_service import (
    evaluate_model_compatibility,
    get_system_hardware_profile,
)
from services.media_url import build_content_url
from services.vault import get_secure_api_key

# =====================================================================
# GLOBAL VIDEO PIPELINE STATE
# =====================================================================
video_pipe = None
current_loaded_video_model_id = None

VIDEO_FPS = 8
MAX_CLOUD_POLL_SECONDS = 900


def get_video_pipe():
    global video_pipe
    return video_pipe


def get_current_video_model_id():
    global current_loaded_video_model_id
    return current_loaded_video_model_id


def set_video_pipe(pipe):
    global video_pipe
    video_pipe = pipe


def _get_model_spec(model_id):
    canonical = VIDEO_MODEL_ALIASES.get(model_id, model_id)
    return canonical, next((m for m in VIDEO_MODELS_REGISTRY if m.get("id") == canonical), None)


def _duration_seconds(value, default=4):
    if isinstance(value, (int, float)):
        return max(1, int(value))
    match = re.search(r"\d+", str(value or ""))
    return int(match.group(0)) if match else default


def _device_dtype():
    if torch.cuda.is_available():
        return "cuda", torch.float16
    if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        return "mps", torch.float32
    return "cpu", torch.float32


def decode_frame_image(img_input):
    """Decodes a base64 data URL, raw base64 string, or disk path into RGB PIL."""
    if not img_input:
        return None
    if isinstance(img_input, Image.Image):
        return img_input.convert("RGB")
    if not isinstance(img_input, str):
        return None

    s = img_input.strip()
    if s.startswith("data:image"):
        try:
            _, b64_data = s.split(",", 1)
            return Image.open(BytesIO(base64.b64decode(b64_data))).convert("RGB")
        except Exception as e:
            print(f"⚠️ Base64 frame decode error: {e}")
            return None
    if os.path.isfile(s):
        try:
            return Image.open(s).convert("RGB")
        except Exception:
            pass
    if len(s) > 100:
        try:
            return Image.open(BytesIO(base64.b64decode(s))).convert("RGB")
        except Exception:
            pass
    return None


# =====================================================================
# PIPELINE MEMORY MANAGEMENT
# =====================================================================
def unload_video_pipeline(reason=""):
    """Unloads the active video pipeline and releases GPU/CPU memory."""
    global video_pipe, current_loaded_video_model_id

    if video_pipe is not None:
        suffix = f" ({reason})" if reason else ""
        print(f"🧹 Unloading video pipeline ({current_loaded_video_model_id or 'unknown'}){suffix}...")
        try:
            del video_pipe
        except Exception:
            pass
        video_pipe = None
        current_loaded_video_model_id = None
        gc.collect()
        if torch.cuda.is_available():
            try:
                torch.cuda.empty_cache()
            except Exception:
                pass


def _unload_other_pipelines():
    """Unloads LLM / Image / Music models so a large video model can fit in RAM."""
    try:
        from services.llm_service import unload_current_llm, get_current_llm
        if get_current_llm() is not None:
            unload_current_llm(reason="allocating memory for video model")
    except Exception as e:
        print(f"⚠️ LLM unload notice: {e}")

    try:
        import services.image_service as image_svc
        if image_svc.get_image_pipe() is not None:
            image_svc.unload_image_pipeline(reason="allocating memory for video model")
    except Exception as e:
        print(f"⚠️ Image pipeline unload notice: {e}")

    try:
        from services.music_service import unload_music_model, get_music_model
        if get_music_model() is not None:
            unload_music_model(reason="allocating memory for video model")
    except Exception as e:
        print(f"⚠️ Music pipeline unload notice: {e}")


def load_video_model_into_memory(model_id):
    """Loads the requested local Diffusers video pipeline. Returns the pipeline."""
    global video_pipe, current_loaded_video_model_id

    canonical, spec = _get_model_spec(model_id)
    if not spec:
        raise ValueError(f"Unknown video model '{model_id}'.")
    if spec.get("is_cloud"):
        raise ValueError(f"'{spec.get('name')}' is a cloud model and cannot be loaded locally.")

    if video_pipe is not None and current_loaded_video_model_id == canonical:
        return video_pipe

    repo_id = spec.get("repo_id")
    if not repo_id:
        raise ValueError(f"No Hugging Face repository configured for '{canonical}'.")

    unload_video_pipeline(reason=f"switching to {canonical}")
    _unload_other_pipelines()

    device, dtype = _device_dtype()
    print(f"🎬 Loading video model: {spec.get('name')} ({repo_id}) on {device}...")

    kwargs = {"torch_dtype": dtype}
    hf_token = state_svc.get_hf_token()
    if hf_token:
        kwargs["token"] = hf_token

    try:
        if canonical == "ltx-video":
            from diffusers import LTXPipeline
            pipe = LTXPipeline.from_pretrained(repo_id, **kwargs)
        elif canonical == "cogvideox-2b":
            from diffusers import CogVideoXPipeline
            pipe = CogVideoXPipeline.from_pretrained(repo_id, **kwargs)
        elif canonical == "stable-video-diffusion":
            from diffusers import StableVideoDiffusionPipeline
            pipe = StableVideoDiffusionPipeline.from_pretrained(repo_id, **kwargs)
        else:
            raise ValueError(f"No local Diffusers pipeline mapped for '{canonical}'.")

        if device in ("cuda", "mps"):
            pipe.to(device)
        if hasattr(pipe, "enable_attention_slicing"):
            pipe.enable_attention_slicing()

        video_pipe = pipe
        current_loaded_video_model_id = canonical
        print(f"✅ Video model loaded: {spec.get('name')} ({canonical})")
        return pipe
    except Exception:
        unload_video_pipeline(reason=f"failed loading {canonical}")
        raise


# =====================================================================
# DIMENSIONS & EXPORT
# =====================================================================
def _video_dimensions(ratio, resolution):
    """Returns pipeline-friendly (width, height) multiples of 32."""
    r = str(ratio or "16:9").lower()
    res = str(resolution or "720p").lower()

    if "1080" in res:
        base = (1920, 1080)
    elif "720" in res:
        base = (1280, 720)
    elif "576" in res:
        base = (1024, 576)
    else:
        base = (832, 480)

    if "9:16" in r or "portrait" in r or "tall" in r:
        w, h = base[1], base[0]
    elif "1:1" in r or "square" in r:
        w, h = base[1], base[1]
    else:
        w, h = base[0], base[1]

    # LTX / CogVideoX require dimensions divisible by 32
    w = max(256, (w // 32) * 32)
    h = max(256, (h // 32) * 32)
    return w, h


def _svd_dimensions(ratio):
    r = str(ratio or "16:9").lower()
    if "9:16" in r or "portrait" in r or "tall" in r:
        return 576, 1024
    return 1024, 576


def _round_ltx_frames(frame_count):
    """LTX-Video requires num_frames = 8k + 1."""
    k = max(1, round((max(9, int(frame_count)) - 1) / 8))
    return k * 8 + 1


def _frames_for_duration(canonical, seconds):
    seconds = max(2, min(10, int(seconds)))
    if canonical == "cogvideox-2b":
        return 49
    if canonical == "stable-video-diffusion":
        return {2: 14, 3: 18, 4: 25, 5: 25}.get(seconds, 25)
    return _round_ltx_frames(seconds * VIDEO_FPS + 1)


def _export_frames_to_mp4(frames, filepath, fps=VIDEO_FPS):
    """Exports a list of PIL Images / numpy arrays as a real H.264 .mp4 file."""
    if not frames:
        raise RuntimeError("The video pipeline returned no frames.")

    frames_np = []
    for frame in frames:
        arr = np.asarray(frame)
        if arr.ndim == 2:
            arr = np.stack([arr, arr, arr], axis=-1)
        elif arr.ndim == 3 and arr.shape[-1] == 4:
            arr = arr[..., :3]
        if arr.dtype != np.uint8:
            arr = np.clip(arr, 0, 255).astype(np.uint8)
        frames_np.append(arr)

    os.makedirs(state_svc.OUTPUT_FOLDER, exist_ok=True)
    imageio.mimsave(
        filepath,
        frames_np,
        fps=max(1, int(fps)),
        codec="libx264",
        quality=8,
        macro_block_size=None,
    )
    return filepath


def _download_remote_media(url, filename, timeout=300):
    """Downloads a remote generated video/audio file into generated_outputs."""
    if not url or not isinstance(url, str):
        raise RuntimeError("Cloud provider did not return a media URL.")

    os.makedirs(state_svc.OUTPUT_FOLDER, exist_ok=True)
    filepath = os.path.join(state_svc.OUTPUT_FOLDER, filename)

    response = requests.get(url, stream=True, timeout=timeout)
    response.raise_for_status()
    with open(filepath, "wb") as f:
        for chunk in response.iter_content(chunk_size=131072):
            if chunk:
                f.write(chunk)
    return filepath


# =====================================================================
# LOCAL GENERATION
# =====================================================================
def _generate_local_video(spec, canonical, prompt, ratio, resolution, duration_sec,
                          first_frame, last_frame, steps, guidance_scale):
    pipe = load_video_model_into_memory(canonical)

    num_frames = _frames_for_duration(canonical, duration_sec)
    state_svc.gen_progress = {
        "active": True, "step": 0, "total": steps,
        "percent": 0, "mode": "video",
    }
    state_svc.sys_stats["progress"] = state_svc.gen_progress

    callback = state_svc.interrupt_callback

    if canonical == "stable-video-diffusion":
        if first_frame is None:
            raise ValueError(
                "Stable Video Diffusion is an Image-to-Video model. "
                "Please attach a first-frame image before generating."
            )
        w, h = _svd_dimensions(ratio)
        svd_input = first_frame.convert("RGB").resize((w, h), Image.Resampling.LANCZOS)
        result = pipe(
            svd_input,
            num_frames=num_frames,
            num_inference_steps=steps,
            decode_chunk_size=2,
            motion_bucket_id=127,
            noise_aug_strength=0.02,
            callback_on_step_end=callback,
        )
        frames = result.frames[0]
        fps = 7
    elif canonical == "cogvideox-2b":
        w, h = _video_dimensions(ratio, resolution)
        result = pipe(
            prompt=prompt,
            num_frames=num_frames,
            num_inference_steps=steps,
            guidance_scale=guidance_scale,
            callback_on_step_end=callback,
        )
        frames = result.frames[0]
        fps = 8
    else:
        w, h = _video_dimensions(ratio, resolution)
        result = pipe(
            prompt=prompt,
            width=w,
            height=h,
            num_frames=num_frames,
            num_inference_steps=steps,
            guidance_scale=guidance_scale,
            callback_on_step_end=callback,
        )
        frames = result.frames[0]
        fps = VIDEO_FPS

    if state_svc.stop_signal:
        raise RuntimeError("Stopped")

    filename = f"vid_{uuid.uuid4().hex}.mp4"
    filepath = os.path.join(state_svc.OUTPUT_FOLDER, filename)
    _export_frames_to_mp4(frames, filepath, fps=fps)
    return filename, filepath, len(frames)


# =====================================================================
# CLOUD GENERATION (fal.ai / Replicate)
# =====================================================================
def _cloud_api_key(provider_key, api_keys):
    if not provider_key:
        return None
    return get_secure_api_key(provider_key, client_keys=api_keys)


def _generate_fal_video(spec, prompt, ratio, resolution, duration_sec, api_keys):
    api_key = _cloud_api_key(spec.get("provider_key", "fal"), api_keys)
    if not api_key:
        return None, (
            "This cloud video model requires a fal.ai API key. "
            "Add your FAL_KEY in Settings → API Keys (or pass it in the request)."
        )

    payload = {
        "prompt": prompt,
        "aspect_ratio": ratio,
        "resolution": resolution if resolution else "720p",
        "num_frames": _round_ltx_frames(duration_sec * VIDEO_FPS + 1),
    }
    response = requests.post(
        "https://fal.run/fal-ai/ltx-video",
        json=payload,
        headers={"Authorization": f"Key {api_key}", "Content-Type": "application/json"},
        timeout=600,
    )
    if response.status_code >= 400:
        raise RuntimeError(f"fal.ai error {response.status_code}: {response.text[:300]}")

    data = response.json() or {}
    video = data.get("video")
    if isinstance(video, dict):
        video_url = video.get("url")
    elif isinstance(video, str):
        video_url = video
    else:
        video_url = data.get("url")

    if not video_url:
        raise RuntimeError("fal.ai did not return a video URL.")

    filename = f"vid_{uuid.uuid4().hex}.mp4"
    _download_remote_media(video_url, filename)
    return filename, None


def _generate_replicate_video(spec, prompt, ratio, resolution, duration_sec, api_keys):
    api_key = _cloud_api_key(spec.get("provider_key", "replicate"), api_keys)
    if not api_key:
        return None, (
            "This cloud video model requires a Replicate API token. "
            "Add your REPLICATE_API_TOKEN in Settings → API Keys (or pass it in the request)."
        )

    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    model_slug = spec.get("repo_id") or "lightricks/ltx-video"
    payload = {
        "input": {
            "prompt": prompt,
            "aspect_ratio": ratio,
            "resolution": resolution or "720p",
            "num_frames": _round_ltx_frames(duration_sec * VIDEO_FPS + 1),
        }
    }
    response = requests.post(
        f"https://api.replicate.com/v1/models/{model_slug}/predictions",
        json=payload,
        headers=headers,
        timeout=120,
    )
    if response.status_code >= 400:
        raise RuntimeError(f"Replicate error {response.status_code}: {response.text[:300]}")

    prediction = response.json() or {}
    get_url = (prediction.get("urls") or {}).get("get")
    started = time.time()
    while prediction.get("status") not in ("succeeded", "failed", "canceled"):
        if time.time() - started > MAX_CLOUD_POLL_SECONDS:
            raise RuntimeError("Replicate video generation timed out.")
        if not get_url:
            raise RuntimeError("Replicate did not return a polling URL.")
        time.sleep(3)
        poll = requests.get(get_url, headers=headers, timeout=60)
        poll.raise_for_status()
        prediction = poll.json() or {}

    if prediction.get("status") != "succeeded":
        raise RuntimeError(f"Replicate generation failed: {prediction.get('error') or prediction.get('status')}")

    output = prediction.get("output")
    if isinstance(output, list):
        video_url = output[0] if output else None
    elif isinstance(output, dict):
        video_url = output.get("video") or output.get("url")
    else:
        video_url = output

    if not video_url:
        raise RuntimeError("Replicate did not return a video URL.")

    filename = f"vid_{uuid.uuid4().hex}.mp4"
    _download_remote_media(video_url, filename)
    return filename, None


def _generate_cloud_video(spec, canonical, prompt, ratio, resolution, duration_sec, api_keys):
    if canonical == "fal-ltx-video" or spec.get("provider_key") == "fal":
        return _generate_fal_video(spec, prompt, ratio, resolution, duration_sec, api_keys)
    return _generate_replicate_video(spec, prompt, ratio, resolution, duration_sec, api_keys)


# =====================================================================
# PUBLIC ENTRYPOINT
# =====================================================================
def _hardware_lock_message(spec, compat, hw_profile):
    name = spec.get("name", spec.get("id", "This video model"))
    reason = compat.get("lock_reason") or "Hardware requirements are not met"
    has_gpu = bool(hw_profile.get("has_gpu"))
    if not has_gpu:
        return (
            f"'{name}' requires a dedicated GPU ({reason}). This system is running on CPU only. "
            "Switch to a Cloud video model (fal-ltx-video or replicate-video) and add a "
            "FAL_KEY or REPLICATE_API_TOKEN in Settings → API Keys."
        )
    return f"'{name}' is not compatible with this system: {reason}."


def generate_video(data=None):
    """
    Generates a real .mp4 video locally or via a cloud provider.
    Returns (result_dict, http_status_code).
    """
    data = data or {}
    model = data.get("video_model") or data.get("model") or data.get("model_id") or "ltx-video"
    ratio = data.get("video_aspect_ratio") or data.get("ratio") or "16:9"
    resolution = data.get("video_resolution") or data.get("resolution") or "720p"
    duration = data.get("duration") or data.get("video_duration") or "4s"
    api_keys = data.get("api_keys") or {}

    canonical, spec = _get_model_spec(model)
    if not spec:
        return {"error": f"Unknown video model '{model}'.", "status": "error"}, 400

    is_valid, err_msg = validate_video_request(canonical, ratio, resolution, duration)
    if not is_valid:
        return {"error": err_msg, "status": "error"}, 400

    prompt = str(data.get("prompt") or "").strip()
    if not prompt:
        return {"error": "A text prompt is required for video generation.", "status": "error"}, 400
    if not state_svc.is_safe_prompt(prompt):
        return {"error": "Safety violation: this prompt is not allowed.", "status": "error"}, 400

    hw_profile = get_system_hardware_profile()
    compat = evaluate_model_compatibility(spec, hw_profile)
    if not compat.get("compatible"):
        return {
            "error": _hardware_lock_message(spec, compat, hw_profile),
            "status": "hardware_locked",
            "lock_reason": compat.get("lock_reason"),
            "requires_gpu": bool(spec.get("requires_gpu") or spec.get("requiresGpu")),
            "requires_cloud_api_key": True,
            "model": canonical,
        }, 400

    duration_sec = _duration_seconds(duration, default=4)
    first_frame = decode_frame_image(
        data.get("first_frame_image") or data.get("image") or data.get("first_frame")
    )
    last_frame = decode_frame_image(data.get("last_frame_image") or data.get("last_frame"))

    if first_frame is not None and spec.get("supports_image_to_video") is False:
        return {
            "error": f"The video model '{spec.get('name')}' only supports Text-to-Video. "
                     "Choose LTX-Video, Stable Video Diffusion, or a cloud model to use first-frame conditioning.",
            "status": "error",
        }, 400

    req_steps = int(data.get("custom_steps", 25) or 25)
    steps = max(10, min(50, req_steps))
    guidance_scale = float(data.get("guidance_scale", 3.0) or 3.0)

    state_svc.is_processing = True
    state_svc.stop_signal = False
    mode = "cloud" if spec.get("is_cloud") else ("image-to-video" if first_frame else "text-to-video")

    try:
        print(
            f"🎬 Video request ({canonical}): {prompt[:90]} | mode={mode} | "
            f"{ratio} {resolution} {duration_sec}s | steps={steps}"
        )

        if spec.get("is_cloud"):
            filename, key_error = _generate_cloud_video(
                spec, canonical, prompt, ratio, resolution, duration_sec, api_keys
            )
            if key_error:
                return {
                    "error": key_error,
                    "status": "missing_api_key",
                    "requires_api_key": spec.get("provider_key"),
                    "model": canonical,
                }, 400
        else:
            state_svc.gen_progress = {
                "active": True, "step": 0, "total": steps,
                "percent": 0, "mode": "video",
            }
            state_svc.sys_stats["progress"] = state_svc.gen_progress
            filename, _filepath, _frame_count = _generate_local_video(
                spec, canonical, prompt, ratio, resolution, duration_sec,
                first_frame, last_frame, steps, guidance_scale,
            )

        state_svc.gen_progress = {
            "active": False, "step": steps, "total": steps,
            "percent": 100, "mode": "video",
        }
        state_svc.sys_stats["progress"] = state_svc.gen_progress

        file_url = build_content_url(filename)
        return {
            "video": file_url,
            "status": "success",
            "mode": mode,
            "has_first_frame": first_frame is not None,
            "has_last_frame": last_frame is not None,
            "model": canonical,
            "model_name": spec.get("name"),
            "duration": duration,
            "ratio": ratio,
            "resolution": resolution,
            "cloud": bool(spec.get("is_cloud")),
        }, 200

    except Exception as e:
        print(f"⚠️ Video Error: {e}")
        message = "Stopped" if state_svc.stop_signal else str(e)
        return {"error": message, "status": "error", "model": canonical}, 500
    finally:
        state_svc.is_processing = False
        state_svc.gen_progress["active"] = False
        state_svc.sys_stats["progress"] = state_svc.gen_progress
