"""
Mika AI - Music / Audio Generation Service.

Local execution uses Meta AudioCraft MusicGen via 🤗 Transformers:
  - facebook/musicgen-small          (CPU slow / any GPU)
  - facebook/musicgen-medium         (GPU only)
  - facebook/musicgen-stereo-medium  (GPU only)

Cloud execution supports Replicate and fal.ai MusicGen. Every local model is
gated through evaluate_model_compatibility() before weights are loaded, and
audio is exported as a real .wav file under generated_outputs/.
"""

import os
import gc
import re
import time
import uuid
import wave

import numpy as np
import requests
import torch

from config import MUSIC_MODELS_REGISTRY, MUSIC_SAMPLE_RATE
import services.state_service as state_svc
from services.hardware_service import (
    evaluate_model_compatibility,
    get_system_hardware_profile,
)
from services.vault import get_secure_api_key
from services.media_url import build_content_url
from services.video_service import _download_remote_media

music_model = None
music_processor = None
current_loaded_music_model_id = None

MAX_CLOUD_POLL_SECONDS = 900


def get_music_model():
    global music_model
    return music_model


def get_music_processor():
    global music_processor
    return music_processor


def get_current_music_model_id():
    global current_loaded_music_model_id
    return current_loaded_music_model_id


def _get_model_spec(model_id):
    return next((m for m in MUSIC_MODELS_REGISTRY if m.get("id") == model_id), None)


def _device_dtype():
    if torch.cuda.is_available():
        return "cuda", torch.float16
    return "cpu", torch.float32


# =====================================================================
# PIPELINE MEMORY MANAGEMENT
# =====================================================================
def unload_music_model(reason=""):
    """Unloads the active MusicGen model and releases memory."""
    global music_model, music_processor, current_loaded_music_model_id

    if music_model is not None or music_processor is not None:
        suffix = f" ({reason})" if reason else ""
        print(f"🧹 Unloading music model ({current_loaded_music_model_id or 'unknown'}){suffix}...")
        try:
            del music_model
        except Exception:
            pass
        try:
            del music_processor
        except Exception:
            pass
        music_model = None
        music_processor = None
        current_loaded_music_model_id = None
        gc.collect()
        if torch.cuda.is_available():
            try:
                torch.cuda.empty_cache()
            except Exception:
                pass


def _unload_other_pipelines():
    """Unloads LLM / Image / Video models so MusicGen can fit in memory."""
    try:
        from services.llm_service import unload_current_llm, get_current_llm
        if get_current_llm() is not None:
            unload_current_llm(reason="allocating memory for music model")
    except Exception as e:
        print(f"⚠️ LLM unload notice: {e}")

    try:
        import services.image_service as image_svc
        if image_svc.get_image_pipe() is not None:
            image_svc.unload_image_pipeline(reason="allocating memory for music model")
    except Exception as e:
        print(f"⚠️ Image pipeline unload notice: {e}")

    try:
        from services.video_service import unload_video_pipeline, get_video_pipe
        if get_video_pipe() is not None:
            unload_video_pipeline(reason="allocating memory for music model")
    except Exception as e:
        print(f"⚠️ Video pipeline unload notice: {e}")


def load_music_model_into_memory(model_id):
    """Loads the requested local MusicGen checkpoint. Returns (model, processor)."""
    global music_model, music_processor, current_loaded_music_model_id

    spec = _get_model_spec(model_id)
    if not spec:
        raise ValueError(f"Unknown music model '{model_id}'.")
    if spec.get("is_cloud"):
        raise ValueError(f"'{spec.get('name')}' is a cloud model and cannot be loaded locally.")

    if music_model is not None and current_loaded_music_model_id == model_id:
        return music_model, music_processor

    unload_music_model(reason=f"switching to {model_id}")
    _unload_other_pipelines()

    from transformers import AutoProcessor, MusicgenForConditionalGeneration

    repo_id = spec.get("repo_id")
    device, dtype = _device_dtype()
    print(f"🎵 Loading music model: {spec.get('name')} ({repo_id}) on {device}...")

    kwargs = {"torch_dtype": dtype}
    hf_token = state_svc.get_hf_token()
    if hf_token:
        kwargs["token"] = hf_token

    try:
        processor = AutoProcessor.from_pretrained(repo_id, **kwargs)
        model = MusicgenForConditionalGeneration.from_pretrained(repo_id, **kwargs)
        model.to(device)
        model.eval()

        music_processor = processor
        music_model = model
        current_loaded_music_model_id = model_id
        print(f"✅ Music model loaded: {spec.get('name')} ({model_id})")
        return model, processor
    except Exception:
        unload_music_model(reason=f"failed loading {model_id}")
        raise


# =====================================================================
# WAV EXPORT
# =====================================================================
def _write_wav(filepath, audio, sample_rate=MUSIC_SAMPLE_RATE):
    """Writes a float waveform (mono or stereo) as 16-bit PCM WAV using stdlib."""
    audio = np.asarray(audio, dtype=np.float32)

    if audio.ndim == 2:
        if audio.shape[0] == 1:
            audio = audio[0]
        elif audio.shape[0] == 2 and audio.shape[0] < audio.shape[1]:
            audio = audio.T  # channels x samples -> samples x channels
        elif audio.shape[0] > audio.shape[1]:
            audio = audio.T

    peak = float(np.max(np.abs(audio))) if audio.size else 0.0
    if peak > 1.0:
        audio = audio / peak

    pcm = np.clip(audio * 32767.0, -32768, 32767).astype("<i2")
    channels = 1 if pcm.ndim == 1 else int(pcm.shape[1])

    os.makedirs(state_svc.OUTPUT_FOLDER, exist_ok=True)
    with wave.open(filepath, "wb") as wav_file:
        wav_file.setnchannels(channels)
        wav_file.setsampwidth(2)
        wav_file.setframerate(int(sample_rate))
        wav_file.writeframes(pcm.tobytes())
    return filepath


# =====================================================================
# LOCAL GENERATION
# =====================================================================
def _generate_local_music(spec, model_id, prompt, duration_sec, guidance_scale, temperature):
    model, processor = load_music_model_into_memory(model_id)
    device, _dtype = _device_dtype()

    state_svc.gen_progress = {
        "active": True, "step": 0, "total": duration_sec,
        "percent": 5, "mode": "music",
    }
    state_svc.sys_stats["progress"] = state_svc.gen_progress

    inputs = processor(text=[prompt], padding=True, return_tensors="pt")
    inputs = {k: v.to(device) if hasattr(v, "to") else v for k, v in inputs.items()}

    # MusicGen generates 50 audio tokens per second of audio
    max_new_tokens = int(max(1, duration_sec) * 50)
    generate_kwargs = {
        "max_new_tokens": max_new_tokens,
        "guidance_scale": float(guidance_scale if guidance_scale is not None else 3.0),
        "do_sample": float(temperature or 0.0) > 0.0,
    }
    if generate_kwargs["do_sample"]:
        generate_kwargs["temperature"] = max(0.1, float(temperature))

    print(f"🎵 Generating {duration_sec}s of music with {model_id} ({max_new_tokens} tokens)...")
    with torch.inference_mode():
        audio_values = model.generate(**inputs, **generate_kwargs)

    if state_svc.stop_signal:
        raise RuntimeError("Stopped")

    audio = audio_values[0].to(torch.float32).cpu().numpy()
    sample_rate = MUSIC_SAMPLE_RATE
    try:
        sample_rate = int(model.config.audio_encoder.sampling_rate)
    except Exception:
        pass

    filename = f"mus_{uuid.uuid4().hex}.wav"
    filepath = os.path.join(state_svc.OUTPUT_FOLDER, filename)
    _write_wav(filepath, audio, sample_rate)

    state_svc.gen_progress = {
        "active": False, "step": duration_sec, "total": duration_sec,
        "percent": 100, "mode": "music",
    }
    state_svc.sys_stats["progress"] = state_svc.gen_progress
    return filename, sample_rate


# =====================================================================
# CLOUD GENERATION (Replicate / fal.ai)
# =====================================================================
def _cloud_api_key(provider_key, api_keys):
    if not provider_key:
        return None
    return get_secure_api_key(provider_key, client_keys=api_keys)


def _extension_for_url(url, default=".wav"):
    try:
        path = str(url).split("?")[0]
        ext = os.path.splitext(path)[1].lower()
        if ext in (".wav", ".mp3", ".flac", ".ogg", ".m4a"):
            return ext
    except Exception:
        pass
    return default


def _generate_fal_music(spec, prompt, duration_sec, api_keys):
    api_key = _cloud_api_key(spec.get("provider_key", "fal"), api_keys)
    if not api_key:
        return None, None, (
            "This cloud music model requires a fal.ai API key. "
            "Add your FAL_KEY in Settings → API Keys (or pass it in the request)."
        )

    response = requests.post(
        "https://fal.run/fal-ai/musicgen",
        json={"prompt": prompt, "duration": int(duration_sec)},
        headers={"Authorization": f"Key {api_key}", "Content-Type": "application/json"},
        timeout=600,
    )
    if response.status_code >= 400:
        raise RuntimeError(f"fal.ai error {response.status_code}: {response.text[:300]}")

    data = response.json() or {}
    audio = data.get("audio_file") or data.get("audio") or data.get("url")
    if isinstance(audio, dict):
        audio_url = audio.get("url")
    else:
        audio_url = audio
    if not audio_url:
        raise RuntimeError("fal.ai did not return an audio URL.")

    ext = _extension_for_url(audio_url)
    filename = f"mus_{uuid.uuid4().hex}{ext}"
    _download_remote_media(audio_url, filename)
    return filename, ext, None


def _generate_replicate_music(spec, prompt, duration_sec, api_keys):
    api_key = _cloud_api_key(spec.get("provider_key", "replicate"), api_keys)
    if not api_key:
        return None, None, (
            "This cloud music model requires a Replicate API token. "
            "Add your REPLICATE_API_TOKEN in Settings → API Keys (or pass it in the request)."
        )

    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    model_slug = spec.get("repo_id") or "meta/musicgen"
    payload = {
        "input": {
            "prompt": prompt,
            "duration": int(duration_sec),
            "output_format": "wav",
            "normalization_strategy": "peak",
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
            raise RuntimeError("Replicate music generation timed out.")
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
        audio_url = output[0] if output else None
    elif isinstance(output, dict):
        audio_url = output.get("audio") or output.get("url")
    else:
        audio_url = output
    if not audio_url:
        raise RuntimeError("Replicate did not return an audio URL.")

    ext = _extension_for_url(audio_url)
    filename = f"mus_{uuid.uuid4().hex}{ext}"
    _download_remote_media(audio_url, filename)
    return filename, ext, None


def _generate_cloud_music(spec, model_id, prompt, duration_sec, api_keys):
    if model_id == "fal-music" or spec.get("provider_key") == "fal":
        return _generate_fal_music(spec, prompt, duration_sec, api_keys)
    return _generate_replicate_music(spec, prompt, duration_sec, api_keys)


# =====================================================================
# PUBLIC ENTRYPOINT
# =====================================================================
def _hardware_lock_message(spec, compat, hw_profile):
    name = spec.get("name", spec.get("id", "This music model"))
    reason = compat.get("lock_reason") or "Hardware requirements are not met"
    if not hw_profile.get("has_gpu"):
        return (
            f"'{name}' requires a dedicated GPU ({reason}). This system is running on CPU only. "
            "Use MusicGen Small (CPU) or switch to a Cloud music model (replicate-musicgen or fal-music) "
            "and add a REPLICATE_API_TOKEN or FAL_KEY in Settings → API Keys."
        )
    return f"'{name}' is not compatible with this system: {reason}."


def generate_music(data=None):
    """
    Generates a real audio clip locally or via a cloud provider.
    Returns (result_dict, http_status_code).
    """
    data = data or {}
    model_id = data.get("model_id") or data.get("music_model") or data.get("model") or "musicgen-small"
    prompt = str(data.get("prompt") or "").strip()
    api_keys = data.get("api_keys") or {}

    spec = _get_model_spec(model_id)
    if not spec:
        return {"error": f"Unknown music model '{model_id}'.", "status": "error"}, 400

    if not prompt:
        return {"error": "A text prompt is required for music generation.", "status": "error"}, 400
    if not state_svc.is_safe_prompt(prompt):
        return {"error": "Safety violation: this prompt is not allowed.", "status": "error"}, 400

    try:
        duration_sec = int(round(float(data.get("duration_sec", data.get("duration", 10)))))
    except (TypeError, ValueError):
        duration_sec = 10
    duration_sec = max(5, min(30, duration_sec))

    try:
        guidance_scale = float(data.get("guidance_scale", 3.0))
    except (TypeError, ValueError):
        guidance_scale = 3.0
    try:
        temperature = float(data.get("temperature", 1.0))
    except (TypeError, ValueError):
        temperature = 1.0

    hw_profile = get_system_hardware_profile()
    compat = evaluate_model_compatibility(spec, hw_profile)
    if not compat.get("compatible"):
        return {
            "error": _hardware_lock_message(spec, compat, hw_profile),
            "status": "hardware_locked",
            "lock_reason": compat.get("lock_reason"),
            "requires_gpu": bool(spec.get("requires_gpu") or spec.get("requiresGpu")),
            "requires_cloud_api_key": True,
            "model": model_id,
        }, 400

    state_svc.is_processing = True
    state_svc.stop_signal = False

    try:
        print(
            f"🎵 Music request ({model_id}): {prompt[:90]} | "
            f"{duration_sec}s | guidance={guidance_scale} temp={temperature}"
        )

        if spec.get("is_cloud"):
            filename, ext, key_error = _generate_cloud_music(
                spec, model_id, prompt, duration_sec, api_keys
            )
            if key_error:
                return {
                    "error": key_error,
                    "status": "missing_api_key",
                    "requires_api_key": spec.get("provider_key"),
                    "model": model_id,
                }, 400
            sample_rate = MUSIC_SAMPLE_RATE
        else:
            filename, sample_rate = _generate_local_music(
                spec, model_id, prompt, duration_sec, guidance_scale, temperature
            )

        file_url = build_content_url(filename)
        return {
            "audio": file_url,
            "status": "success",
            "mode": "cloud" if spec.get("is_cloud") else compat.get("runs_on", "gpu"),
            "model": model_id,
            "model_name": spec.get("name"),
            "prompt": prompt,
            "duration": duration_sec,
            "sample_rate": sample_rate,
            "cloud": bool(spec.get("is_cloud")),
        }, 200

    except Exception as e:
        print(f"⚠️ Music Error: {e}")
        message = "Stopped" if state_svc.stop_signal else str(e)
        return {"error": message, "status": "error", "model": model_id}, 500
    finally:
        state_svc.is_processing = False
        state_svc.gen_progress["active"] = False
        state_svc.sys_stats["progress"] = state_svc.gen_progress
