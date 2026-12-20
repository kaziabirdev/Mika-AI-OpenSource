"""Future-proof, auto-updating Model Capability Engine for Mika AI.

Resolves `{ vision, video, audio, files, native_video, source }` for every local,
custom Hugging Face, locally imported, or cloud model using a 4-tier priority order:
  1. `override`  — User-persisted manual capability toggle (`POST /api/llm/capabilities/override`).
  2. `mmproj`    — Offline local GGUF auto-detection (paired `mmproj*.gguf` in registry,
                   curated `LLM_SPECS`, or sibling file alongside the `.gguf` on disk).
  3. `api`       — Live provider API metadata auto-synced into
                   `backend/data/model_capabilities_cache.json` (OpenRouter modality,
                   Gemini metadata, Ollama `/api/show`, OpenAI/Anthropic).
  4. `heuristic` — Smart regex fallback for newly released models before API sync.
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from services.llm.storage_settings import get_models_dir

_CAP_LOCK = threading.RLock()
_BACKEND_ROOT = Path(__file__).resolve().parents[2]
_CACHE_PATH = _BACKEND_ROOT / "data" / "model_capabilities_cache.json"
API_CACHE_TTL_SECONDS = 24 * 60 * 60  # 24 hours

# Smart pattern fallbacks (used only when override, mmproj, and API metadata are absent)
_EXPLICIT_TEXT_ONLY_RE = re.compile(
    r"(?:deepseek-r1|deepseek-coder|deepseek-chat|qwq-32b|phi-4(?!-multimodal)|"
    r"llama-3\.1|llama-3\.3|gemma-2|mistral-nemo|nemotron|qwen-?2\.5-(?:7b|14b|32b|72b)(?!.*vl)|"
    r"llama-3\.2-(?:1b|3b)|gemma-4-e2b-router)",
    re.IGNORECASE,
)

_VISION_HEURISTIC_RE = re.compile(
    r"(?:^|[-_/.])(?:vl|vlm|vision|llava|minicpm-v|pixtral|moondream|internvl|cogvlm|"
    r"idefics|paligemma|molmo|qvq|multimodal)(?:$|[-_/.0-9])|"
    r"qwen[\d.]*-vl|gemini-(?:1\.5|2|3|4)|gpt-(?:4o|4\.1|4\.5|5|6)|chatgpt-4o|"
    r"\bo1(?!-mini)\b|\bo3\b|\bo4\b|"
    r"claude-(?:3|4|5|sonnet|opus|haiku|fable)|"
    r"gemma-3-(?:vision|4b|12b|27b)|llama-3\.2-(?:11b|90b)-vision|llama-4|"
    r"grok-2-vision|grok-3|grok-4",
    re.IGNORECASE,
)

_NATIVE_VIDEO_RE = re.compile(
    r"gemini-(?:1\.5|2|3|4)|qwen2\.5-vl|qwen2-vl",
    re.IGNORECASE,
)

_AUDIO_HEURISTIC_RE = re.compile(
    r"whisper|gemini-(?:1\.5|2|3|4)|gpt-4o-audio|gpt-4o-realtime|qwen2-audio",
    re.IGNORECASE,
)


def _default_cache() -> Dict[str, Any]:
    return {
        "overrides": {},
        "api_cache": {},
    }


def _load_cache_locked() -> Dict[str, Any]:
    if not _CACHE_PATH.is_file():
        return _default_cache()
    try:
        raw = json.loads(_CACHE_PATH.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            return _default_cache()
        raw.setdefault("overrides", {})
        raw.setdefault("api_cache", {})
        return raw
    except Exception:
        return _default_cache()


def _save_cache_locked(data: Dict[str, Any]) -> None:
    _CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = _CACHE_PATH.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    os.replace(str(tmp_path), str(_CACHE_PATH))


def _norm_key(model_id: str) -> str:
    return str(model_id or "").strip().lower()


def _has_sibling_mmproj(model_id: str, spec: Optional[Dict[str, Any]] = None) -> bool:
    """Offline check for a paired or sibling `mmproj*.gguf` file on disk or in spec."""
    from services.llm.model_hub import get_model_spec, resolve_mmproj_path

    eff_spec = spec if isinstance(spec, dict) else (get_model_spec(model_id) or {})
    if eff_spec.get("supports_vision") or eff_spec.get("mmproj_filename") or eff_spec.get("mmproj_path"):
        return True
    if resolve_mmproj_path(model_id) is not None:
        return True

    # Check sibling mmproj*.gguf in the same directory as local_path or models_dir
    search_dirs: List[Path] = []
    if eff_spec.get("local_path"):
        lp = Path(str(eff_spec["local_path"]))
        if lp.parent.is_dir():
            search_dirs.append(lp.parent)
    models_dir = Path(get_models_dir())
    if models_dir.is_dir() and models_dir not in search_dirs:
        search_dirs.append(models_dir)

    stem_tokens = [
        tok for tok in re.split(r"[^a-z0-9]+", _norm_key(eff_spec.get("filename") or model_id))
        if len(tok) >= 4 and tok not in ("gguf", "instruct", "model", "q4_k_m", "q6_k", "q8_0")
    ]
    if not stem_tokens:
        return False

    for d in search_dirs:
        try:
            for p in d.iterdir():
                if not p.is_file():
                    continue
                low = p.name.lower()
                if "mmproj" in low and low.endswith(".gguf"):
                    if any(tok in low for tok in stem_tokens[:3]):
                        return True
        except OSError:
            continue
    return False


def _extract_capabilities_from_api_entry(provider_key: str, entry: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Extract modality flags from a live provider API model object."""
    if not isinstance(entry, dict):
        return None
    prov = str(provider_key or "").strip().lower()
    mid = str(entry.get("id") or entry.get("name") or "").strip().lower()

    # 1. OpenRouter: architecture.modality ("text+image->text") or architecture.input_modalities
    arch = entry.get("architecture")
    if isinstance(arch, dict):
        in_mods = arch.get("input_modalities")
        mod_str = str(arch.get("modality") or "").lower()
        input_part = mod_str.split("->", 1)[0] if "->" in mod_str else mod_str
        if isinstance(in_mods, list) and in_mods:
            mods_set = {str(m).lower() for m in in_mods}
            has_vision = "image" in mods_set
            has_video = "video" in mods_set or has_vision
            has_audio = "audio" in mods_set
            return {
                "vision": has_vision,
                "video": has_video,
                "native_video": "video" in mods_set,
                "video_via_keyframes": bool(has_vision and "video" not in mods_set),
                "audio": has_audio,
                "files": True,
            }
        if input_part:
            has_vision = "image" in input_part
            has_video = "video" in input_part or has_vision
            has_audio = "audio" in input_part
            return {
                "vision": has_vision,
                "video": has_video,
                "native_video": "video" in input_part,
                "video_via_keyframes": bool(has_vision and "video" not in input_part),
                "audio": has_audio,
                "files": True,
            }

    # 2. Ollama `/api/show` capabilities array (e.g. ["completion", "vision", "tools"])
    caps_list = entry.get("capabilities")
    if isinstance(caps_list, list) and caps_list:
        caps_set = {str(c).lower() for c in caps_list}
        has_vision = "vision" in caps_set or "image" in caps_set
        has_audio = "audio" in caps_set
        return {
            "vision": has_vision,
            "video": has_vision,
            "native_video": False,
            "video_via_keyframes": has_vision,
            "audio": has_audio,
            "files": True,
        }

    # 3. Google Gemini live models list (`supportedGenerationMethods`)
    if prov == "gemini":
        methods = entry.get("supportedGenerationMethods") or []
        if "generateContent" in methods or mid.startswith("gemini-"):
            is_modern_gemini = bool(re.search(r"gemini-(?:1\.5|2|3|4)", mid))
            return {
                "vision": is_modern_gemini,
                "video": is_modern_gemini,
                "native_video": is_modern_gemini,
                "video_via_keyframes": False,
                "audio": is_modern_gemini,
                "files": True,
            }

    # 4. OpenAI / Anthropic / Grok / Groq / DeepSeek live models
    if prov in ("openai", "anthropic", "grok", "groq", "deepseek"):
        if prov == "deepseek":
            has_vision = "vl" in mid or "vision" in mid
            return {
                "vision": has_vision,
                "video": has_vision,
                "native_video": False,
                "video_via_keyframes": has_vision,
                "audio": False,
                "files": True,
            }
        if prov == "anthropic":
            has_vision = bool(re.search(r"claude-(?:3|4|5|sonnet|opus|haiku|fable)", mid))
            return {
                "vision": has_vision,
                "video": has_vision,
                "native_video": False,
                "video_via_keyframes": has_vision,
                "audio": False,
                "files": True,
            }
        if prov == "openai":
            has_vision = bool(re.search(r"gpt-(?:4o|4\.1|4\.5|5|6)|chatgpt-4o|\bo1(?!-mini)\b|\bo3\b|\bo4\b|vision", mid))
            has_audio = bool(re.search(r"audio|realtime", mid))
            return {
                "vision": has_vision,
                "video": has_vision,
                "native_video": False,
                "video_via_keyframes": has_vision,
                "audio": has_audio,
                "files": True,
            }

    return None


def record_provider_api_capabilities(provider_key: str, raw_items: List[Dict[str, Any]]) -> int:
    """Extract and cache modality flags from live provider API responses."""
    if not isinstance(raw_items, list) or not raw_items:
        return 0
    now = int(time.time())
    updates: Dict[str, Dict[str, Any]] = {}
    for entry in raw_items:
        if not isinstance(entry, dict):
            continue
        raw_id = str(entry.get("id") or entry.get("name") or "").strip()
        if raw_id.startswith("models/"):
            raw_id = raw_id[len("models/"):]
        key = _norm_key(raw_id)
        if not key:
            continue
        extracted = _extract_capabilities_from_api_entry(provider_key, entry)
        if extracted is not None:
            extracted["provider"] = str(provider_key or "").strip().lower()
            extracted["fetched_at"] = now
            updates[key] = extracted

    if not updates:
        return 0

    with _CAP_LOCK:
        cache = _load_cache_locked()
        cache["api_cache"].update(updates)
        _save_cache_locked(cache)
    return len(updates)


def set_capability_override(
    model_id: str,
    vision: Optional[bool] = None,
    video: Optional[bool] = None,
    audio: Optional[bool] = None,
    files: Optional[bool] = None,
    reset: bool = False,
) -> Dict[str, Any]:
    """Persist or clear a user manual capability override for any model."""
    key = _norm_key(model_id)
    if not key:
        raise ValueError("model_id is required.")

    with _CAP_LOCK:
        cache = _load_cache_locked()
        if reset:
            cache["overrides"].pop(key, None)
            _save_cache_locked(cache)
            return resolve_model_capabilities(model_id)

        current = resolve_model_capabilities(model_id)
        new_vision = bool(current["vision"] if vision is None else vision)
        new_video = bool((current["video"] or new_vision) if video is None else video)
        new_audio = bool(current["audio"] if audio is None else audio)
        new_files = bool(current["files"] if files is None else files)
        entry = {
            "vision": new_vision,
            "video": new_video,
            "native_video": bool(current.get("native_video", False)),
            "video_via_keyframes": bool(new_video and not current.get("native_video", False)),
            "audio": new_audio,
            "files": new_files,
            "updated_at": int(time.time()),
        }
        cache["overrides"][key] = entry
        _save_cache_locked(cache)

    return {**entry, "source": "override"}


def resolve_model_capabilities(
    model_id: str,
    spec: Optional[Dict[str, Any]] = None,
    provider: Optional[str] = None,
    api_entry: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Resolve `{ vision, video, audio, files, native_video, source }` for any model."""
    key = _norm_key(model_id)
    if not key:
        return {
            "vision": False,
            "video": False,
            "native_video": False,
            "video_via_keyframes": False,
            "audio": False,
            "files": True,
            "source": "heuristic",
        }

    # 1. User manual override
    with _CAP_LOCK:
        cache = _load_cache_locked()
        ov = (cache.get("overrides") or {}).get(key)
        if isinstance(ov, dict):
            return {
                "vision": bool(ov.get("vision", False)),
                "video": bool(ov.get("video", False)),
                "native_video": bool(ov.get("native_video", False)),
                "video_via_keyframes": bool(ov.get("video_via_keyframes", ov.get("video", False))),
                "audio": bool(ov.get("audio", False)),
                "files": bool(ov.get("files", True)),
                "source": "override",
            }

    # 2. Local GGUF offline mmproj detection
    is_cloud = bool(spec.get("is_cloud") or spec.get("isCloud")) if isinstance(spec, dict) else False
    if not is_cloud and _has_sibling_mmproj(model_id, spec=spec):
        return {
            "vision": True,
            "video": True,
            "native_video": False,
            "video_via_keyframes": True,
            "audio": False,
            "files": True,
            "source": "mmproj",
        }

    # Voice / Whisper STT models
    if isinstance(spec, dict) and spec.get("category") == "voice":
        return {
            "vision": False,
            "video": False,
            "native_video": False,
            "video_via_keyframes": False,
            "audio": True,
            "files": False,
            "source": "heuristic",
        }

    # 3. Live provider API metadata (inline or cached within TTL)
    if isinstance(api_entry, dict):
        extracted = _extract_capabilities_from_api_entry(provider or "", api_entry)
        if extracted is not None:
            record_provider_api_capabilities(provider or "", [api_entry])
            return {**extracted, "source": "api"}

    with _CAP_LOCK:
        cache = _load_cache_locked()
        cached_api = (cache.get("api_cache") or {}).get(key)
        if isinstance(cached_api, dict):
            fetched_at = int(cached_api.get("fetched_at") or 0)
            if (time.time() - fetched_at) <= API_CACHE_TTL_SECONDS:
                return {
                    "vision": bool(cached_api.get("vision", False)),
                    "video": bool(cached_api.get("video", False)),
                    "native_video": bool(cached_api.get("native_video", False)),
                    "video_via_keyframes": bool(cached_api.get("video_via_keyframes", False)),
                    "audio": bool(cached_api.get("audio", False)),
                    "files": bool(cached_api.get("files", True)),
                    "source": "api",
                }

    # 4. Smart regex heuristic fallback
    name_hint = f"{model_id} {(spec or {}).get('name', '') if isinstance(spec, dict) else ''}"
    if _EXPLICIT_TEXT_ONLY_RE.search(name_hint):
        return {
            "vision": False,
            "video": False,
            "native_video": False,
            "video_via_keyframes": False,
            "audio": False,
            "files": True,
            "source": "heuristic",
        }

    has_vision = bool(_VISION_HEURISTIC_RE.search(name_hint))
    native_video = bool(_NATIVE_VIDEO_RE.search(name_hint))
    has_audio = bool(_AUDIO_HEURISTIC_RE.search(name_hint))
    return {
        "vision": has_vision,
        "video": bool(native_video or has_vision),
        "native_video": native_video,
        "video_via_keyframes": bool(has_vision and not native_video),
        "audio": has_audio,
        "files": True,
        "source": "heuristic",
    }
