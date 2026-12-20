"""Universal Model Hub service for Mika AI.

Provides:
- Thread-safe persistent registry (`backend/data/model_hub_registry.json`) for
  custom Hugging Face downloads, local `.gguf` imports, and paired `mmproj` files.
- Cross-platform `pathlib.Path` file handling (Linux & Windows).
- Hardware Fit scoring (`fits`, `tight`, `heavy`) for any model size/quantization.
- Live Hugging Face repository inspector (`GET /api/llm/hf/inspect`).
- Background crash-safe `.part` resumable downloader wired directly into
  `download_queue_manager` (`max_concurrent=1`, 500 MB disk buffer) with automatic
  `mmproj` pairing.
- Safe local `.gguf` import (`reference` or `copy` mode).
"""

from __future__ import annotations

import json
import os
import re
import shutil
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote, urlparse

import requests

from catalogs.llm_catalog import LLM_SPECS, MODEL_FAMILIES
from services.hardware_service import (
    dynamic_safe_ram_budget_gb,
    get_system_hardware_info,
)
from services.llm.download_manager import (
    check_disk_space,
    download_queue_manager,
    format_bytes_human,
    get_part_path,
)
from services.llm.storage_settings import get_models_dir
import services.state_service as state_svc

_REGISTRY_LOCK = threading.RLock()
_BACKEND_ROOT = Path(__file__).resolve().parents[2]
_REGISTRY_PATH = _BACKEND_ROOT / "data" / "model_hub_registry.json"

_QUANT_PATTERN = re.compile(
    r"(IQ[1-4]_(?:XXS|XS|S|M|NL)|Q[2-8]_[01K](?:_[SML])?|BF16|F16|F32)",
    re.IGNORECASE,
)


def _default_registry() -> Dict[str, Any]:
    return {
        "custom_models": {},
        "mmproj_pairings": {},
    }


def _load_registry_locked() -> Dict[str, Any]:
    if not _REGISTRY_PATH.is_file():
        return _default_registry()
    try:
        raw = json.loads(_REGISTRY_PATH.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            return _default_registry()
        raw.setdefault("custom_models", {})
        raw.setdefault("mmproj_pairings", {})
        return raw
    except Exception:
        return _default_registry()


def _save_registry_locked(data: Dict[str, Any]) -> None:
    _REGISTRY_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = _REGISTRY_PATH.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    os.replace(str(tmp_path), str(_REGISTRY_PATH))


def list_custom_models() -> Dict[str, Dict[str, Any]]:
    with _REGISTRY_LOCK:
        reg = _load_registry_locked()
        return {k: dict(v) for k, v in (reg.get("custom_models") or {}).items()}


def get_all_model_specs() -> Dict[str, Dict[str, Any]]:
    """Return merged dict of curated `LLM_SPECS` + persisted custom/imported models."""
    merged: Dict[str, Dict[str, Any]] = {k: dict(v) for k, v in LLM_SPECS.items()}
    with _REGISTRY_LOCK:
        reg = _load_registry_locked()
        custom = reg.get("custom_models") or {}
        pairings = reg.get("mmproj_pairings") or {}
        for m_id, spec in custom.items():
            merged[m_id] = dict(spec)
        for m_id, mm_path in pairings.items():
            if m_id in merged and mm_path:
                merged[m_id]["mmproj_path"] = mm_path
                merged[m_id]["supports_vision"] = True
    return merged


def get_model_spec(model_id: str) -> Optional[Dict[str, Any]]:
    if not model_id:
        return None
    specs = get_all_model_specs()
    return specs.get(model_id)


def upsert_custom_model(model_id: str, spec: Dict[str, Any]) -> Dict[str, Any]:
    with _REGISTRY_LOCK:
        reg = _load_registry_locked()
        entry = dict(spec)
        entry["id"] = model_id
        entry.setdefault("is_custom", True)
        entry.setdefault("is_cloud", False)
        entry.setdefault("updated_at", int(time.time()))
        reg["custom_models"][model_id] = entry
        if entry.get("mmproj_path"):
            reg["mmproj_pairings"][model_id] = str(entry["mmproj_path"])
        _save_registry_locked(reg)
        return dict(entry)


def remove_custom_model(model_id: str) -> bool:
    with _REGISTRY_LOCK:
        reg = _load_registry_locked()
        removed = False
        if model_id in reg["custom_models"]:
            reg["custom_models"].pop(model_id, None)
            removed = True
        if model_id in reg["mmproj_pairings"]:
            reg["mmproj_pairings"].pop(model_id, None)
        if removed:
            _save_registry_locked(reg)
        return removed


def record_mmproj_path(model_id: str, mmproj_path: str) -> None:
    if not model_id or not mmproj_path:
        return
    with _REGISTRY_LOCK:
        reg = _load_registry_locked()
        reg["mmproj_pairings"][model_id] = str(mmproj_path)
        if model_id in reg["custom_models"]:
            reg["custom_models"][model_id]["mmproj_path"] = str(mmproj_path)
            reg["custom_models"][model_id]["supports_vision"] = True
        _save_registry_locked(reg)


def resolve_mmproj_path(model_id: str) -> Optional[str]:
    """Resolve an existing local `mmproj` file path for `model_id`, if any."""
    if not model_id:
        return None
    spec = get_model_spec(model_id) or {}
    candidates: List[Path] = []

    if spec.get("mmproj_path"):
        candidates.append(Path(str(spec["mmproj_path"])))

    with _REGISTRY_LOCK:
        reg = _load_registry_locked()
        paired = (reg.get("mmproj_pairings") or {}).get(model_id)
        if paired:
            candidates.append(Path(str(paired)))

    mm_fn = spec.get("mmproj_filename")
    if mm_fn:
        models_dir = Path(get_models_dir())
        candidates.append(models_dir / mm_fn)
        # Also check namespaced mmproj filename to prevent collisions between repos
        scoped_fn = make_scoped_mmproj_filename(model_id, mm_fn)
        candidates.append(models_dir / scoped_fn)

    for p in candidates:
        try:
            if p.is_file() and p.stat().st_size > 1024 * 1024:
                return str(p)
        except OSError:
            continue
    return None


def make_scoped_mmproj_filename(model_id: str, mmproj_filename: str) -> str:
    """Ensure generic names like `mmproj-model-f16.gguf` do not collide across families."""
    base_name = Path(mmproj_filename).name
    low = base_name.lower()
    if low in ("mmproj-model-f16.gguf", "mmproj-f16.gguf", "mmproj-bf16.gguf", "mmproj-q8_0.gguf"):
        safe_id = re.sub(r"[^a-zA-Z0-9._-]+", "-", model_id).strip("-")
        return f"{safe_id}__{base_name}"
    return base_name


def model_supports_vision(model_id: str) -> bool:
    """Return True if a curated, HF, or locally imported model supports Vision (`@desktop`)."""
    if not model_id:
        return False
    spec = get_model_spec(model_id)
    if spec:
        if spec.get("supports_vision"):
            return True
        if spec.get("category") == "vision":
            return True
        if spec.get("mmproj_path") or spec.get("mmproj_filename"):
            return True
    return resolve_mmproj_path(model_id) is not None


# =====================================================================
# HARDWARE FIT SCORING
# =====================================================================
def compute_hardware_fit(
    size_gb: float,
    hw: Optional[Dict[str, Any]] = None,
    mmproj_size_gb: float = 0.0,
    category: str = "chat",
) -> Dict[str, Any]:
    """Compute a user-friendly Hardware Fit rating (`fits`, `tight`, `heavy`)."""
    if hw is None:
        hw = get_system_hardware_info()

    total_ram = float(hw.get("total_ram_gb") or hw.get("ram_total_gb") or 16.0)
    avail_ram = float(hw.get("available_ram_gb") or hw.get("ram_available_gb") or total_ram * 0.5)
    has_gpu = bool(hw.get("has_gpu", False))
    vram_gb = float(hw.get("vram_gb") or hw.get("gpu_vram_gb") or 0.0)
    safe_ram_budget = dynamic_safe_ram_budget_gb(total_ram)

    total_weights_gb = max(0.05, float(size_gb or 0.0)) + max(0.0, float(mmproj_size_gb or 0.0))
    overhead_gb = 0.5 if category == "voice" else 1.5
    estimated_ram_gb = round((total_weights_gb * 1.25) + overhead_gb, 1)

    fits_vram = bool(has_gpu and vram_gb > 0 and estimated_ram_gb <= vram_gb)
    hybrid_budget = (vram_gb + safe_ram_budget) if has_gpu else safe_ram_budget

    # Voice / Whisper models are very lightweight
    if category == "voice":
        if estimated_ram_gb <= max(4.0, safe_ram_budget):
            return {
                "tier": "fits",
                "label": "Fits Your PC",
                "short_label": "Fits Your PC",
                "estimated_ram_gb": estimated_ram_gb,
                "fits_vram": fits_vram,
                "available_ram_gb": round(avail_ram, 1),
            }

    if fits_vram or estimated_ram_gb <= (safe_ram_budget * 0.85):
        return {
            "tier": "fits",
            "label": "Fits Your PC" + (" (GPU)" if fits_vram else ""),
            "short_label": "Fits Your PC",
            "estimated_ram_gb": estimated_ram_gb,
            "fits_vram": fits_vram,
            "available_ram_gb": round(avail_ram, 1),
        }

    if estimated_ram_gb <= (hybrid_budget * 1.1):
        return {
            "tier": "tight",
            "label": f"Tight Fit (~{estimated_ram_gb} GB)",
            "short_label": "Tight Fit",
            "estimated_ram_gb": estimated_ram_gb,
            "fits_vram": fits_vram,
            "available_ram_gb": round(avail_ram, 1),
        }

    # Heavy / High-End tier label
    if estimated_ram_gb >= 48:
        req_bucket = 64
    elif estimated_ram_gb >= 28:
        req_bucket = 32
    elif estimated_ram_gb >= 18:
        req_bucket = 24
    elif estimated_ram_gb >= 12:
        req_bucket = 16
    else:
        req_bucket = max(8, int(round(estimated_ram_gb)))

    return {
        "tier": "heavy",
        "label": f"Requires {req_bucket}GB+ RAM/VRAM",
        "short_label": "High-End",
        "estimated_ram_gb": estimated_ram_gb,
        "fits_vram": False,
        "available_ram_gb": round(avail_ram, 1),
    }


# =====================================================================
# HUGGING FACE REPO INSPECTOR
# =====================================================================
def normalize_hf_repo(repo_or_url: str) -> str:
    """Normalize `org/repo` or `https://huggingface.co/org/repo/...` to `org/repo`."""
    raw = str(repo_or_url or "").strip()
    if not raw:
        raise ValueError("Repository ID or Hugging Face URL is required.")

    if raw.startswith("http://") or raw.startswith("https://"):
        parsed = urlparse(raw)
        host = (parsed.netloc or "").lower()
        if "huggingface.co" not in host and "hf.co" not in host:
            raise ValueError("URL must point to huggingface.co or hf.co.")
        parts = [p for p in parsed.path.split("/") if p]
        if len(parts) < 2:
            raise ValueError("Could not extract owner/repo from Hugging Face URL.")
        repo = f"{parts[0]}/{parts[1]}"
    else:
        cleaned = raw.strip("/")
        parts = [p for p in cleaned.split("/") if p]
        if len(parts) < 2:
            raise ValueError("Repository must be in 'owner/repo-name' format.")
        repo = f"{parts[0]}/{parts[1]}"

    owner, repo_name = repo.split("/", 1)
    if (
        owner in (".", "..")
        or repo_name in (".", "..")
        or ".." in owner
        or ".." in repo_name
        or owner.startswith(".")
        or repo_name.startswith(".")
        or not re.match(r"^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$", repo)
    ):
        raise ValueError(f"Invalid Hugging Face repository identifier: '{repo}'")
    return repo


def parse_quantization_tag(filename: str) -> str:
    """Extract a readable GGUF quantization tag (e.g. Q4_K_M, Q6_K, Q8_0) from filename."""
    m = _QUANT_PATTERN.search(filename or "")
    if m:
        return m.group(1).upper()
    low = (filename or "").lower()
    if low.endswith(".bin"):
        return "GGML"
    return "GGUF"


def _fetch_hf_tree(repo: str, headers: Dict[str, str], recursive: bool = False) -> List[Dict[str, Any]]:
    url = f"https://huggingface.co/api/models/{repo}/tree/main"
    if recursive:
        url += "?recursive=true"
    resp = requests.get(url, headers=headers, timeout=15)
    if resp.status_code == 404:
        raise FileNotFoundError(f"Hugging Face repository '{repo}' was not found or has no 'main' branch.")
    if resp.status_code in (401, 403):
        raise PermissionError(f"Repository '{repo}' is private or gated. Add a Hugging Face token in Settings.")
    resp.raise_for_status()
    data = resp.json()
    return data if isinstance(data, list) else []


def inspect_hf_repo(repo_or_url: str, hw: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Fetch live `.gguf` and `mmproj*.gguf` files from a public Hugging Face repo."""
    repo = normalize_hf_repo(repo_or_url)
    if hw is None:
        hw = get_system_hardware_info()

    headers: Dict[str, str] = {"User-Agent": "Mika-AI-ModelHub/1.0"}
    token = state_svc.get_hf_token()
    if token:
        headers["Authorization"] = f"Bearer {token}"

    entries = _fetch_hf_tree(repo, headers, recursive=False)
    gguf_entries = [
        e for e in entries
        if isinstance(e, dict) and e.get("type") == "file" and str(e.get("path", "")).lower().endswith(".gguf")
    ]
    if not gguf_entries:
        entries = _fetch_hf_tree(repo, headers, recursive=True)
        gguf_entries = [
            e for e in entries
            if isinstance(e, dict) and e.get("type") == "file" and str(e.get("path", "")).lower().endswith(".gguf")
        ]

    mmproj_files: List[Dict[str, Any]] = []
    model_files: List[Dict[str, Any]] = []

    for entry in gguf_entries:
        rel_path = str(entry.get("path") or "")
        filename = Path(rel_path).name
        size_bytes = int(entry.get("size") or (entry.get("lfs") or {}).get("size") or 0)
        size_gb = round(size_bytes / (1024 ** 3), 2) if size_bytes > 0 else 0.0
        encoded_path = "/".join(quote(seg, safe="") for seg in rel_path.split("/"))
        download_url = f"https://huggingface.co/{repo}/resolve/main/{encoded_path}"
        quant = parse_quantization_tag(filename)
        is_mmproj = "mmproj" in filename.lower()

        item: Dict[str, Any] = {
            "filename": filename,
            "path": rel_path,
            "size_bytes": size_bytes,
            "size_gb": size_gb,
            "size_human": format_bytes_human(size_bytes) if size_bytes > 0 else "Unknown",
            "quantization": quant,
            "download_url": download_url,
            "is_mmproj": is_mmproj,
        }
        if is_mmproj:
            mmproj_files.append(item)
        else:
            model_files.append(item)

    # Sort mmproj preferring f16/bf16 first, then smallest
    mmproj_files.sort(key=lambda x: (0 if "f16" in x["filename"].lower() else 1, x["size_bytes"]))
    default_mmproj_gb = mmproj_files[0]["size_gb"] if mmproj_files else 0.0
    repo_low = repo.lower()
    inferred_category = (
        "vision"
        if (mmproj_files or any(tok in repo_low for tok in ("-vl", "vision", "llava", "minicpm-v", "pixtral")))
        else ("reasoning" if any(tok in repo_low for tok in ("r1", "qwq", "reason", "think")) else "chat")
    )

    for mf in model_files:
        mf["hardware_fit"] = compute_hardware_fit(
            mf["size_gb"],
            hw=hw,
            mmproj_size_gb=default_mmproj_gb if mmproj_files else 0.0,
            category=inferred_category,
        )

    model_files.sort(key=lambda x: x["size_bytes"] or 0)

    return {
        "repo": repo,
        "repo_url": f"https://huggingface.co/{repo}",
        "category": inferred_category,
        "supports_vision": bool(mmproj_files or inferred_category == "vision"),
        "files": model_files,
        "mmproj_files": mmproj_files,
        "total_gguf_count": len(model_files),
    }


# =====================================================================
# BACKGROUND CRASH-SAFE RESUMABLE DOWNLOADER (SHARED QUEUE)
# =====================================================================
def slugify_model_id(raw: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "-", str(raw or "").strip().lower()).strip("-.")
    return cleaned[:96] or f"custom-{int(time.time())}"


def _run_background_download_worker(
    queue_id: str,
    url: str,
    final_path: Path,
    nominal_bytes: int,
    abort_event: threading.Event,
    pause_event: threading.Event,
    on_complete: Optional[Any] = None,
) -> None:
    """Execute one crash-safe `.part` resumable download inside the sequential queue."""
    from services.llm.local_runtime import active_llm_downloads, active_llm_downloads_lock

    part_path = Path(get_part_path(str(final_path)))
    response_obj = None
    file_handle = None
    total_bytes = max(0, int(nominal_bytes or 0))
    downloaded_bytes = 0

    try:
        # Wait for our turn in the single-worker sequential queue
        while True:
            if abort_event.is_set():
                raise InterruptedError(f"Download canceled while queued for {queue_id}")
            is_my_turn, cur_pos = download_queue_manager.wait_for_turn(queue_id, abort_event, timeout=1.0)
            if is_my_turn:
                break
            if cur_pos == 0:
                raise InterruptedError(f"Download removed from queue for {queue_id}")

        final_path.parent.mkdir(parents=True, exist_ok=True)
        existing_bytes = part_path.stat().st_size if part_path.is_file() else 0

        headers: Dict[str, str] = {"User-Agent": "Mika-AI-ModelHub/1.0"}
        token = state_svc.get_hf_token()
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if existing_bytes > 0:
            headers["Range"] = f"bytes={existing_bytes}-"

        init_pct = min(99, int((existing_bytes / total_bytes) * 100)) if (existing_bytes > 0 and total_bytes > 0) else 0
        download_queue_manager.update_state(
            queue_id,
            status="downloading",
            queue_position=0,
            percent=init_pct,
            downloaded=format_bytes_human(existing_bytes),
            total=format_bytes_human(total_bytes) if total_bytes > 0 else "",
            speed="Resuming download..." if existing_bytes > 0 else "Connecting to Hugging Face...",
            partial_bytes=existing_bytes,
        )

        response_obj = requests.get(url, headers=headers, stream=True, timeout=(15, 60), allow_redirects=True)
        if response_obj.status_code == 416 and existing_bytes > 0:
            cr_416 = response_obj.headers.get("content-range", "")
            cr_total_416 = None
            if "/" in cr_416:
                tail = cr_416.rsplit("/", 1)[-1].strip()
                if tail.isdigit():
                    cr_total_416 = int(tail)
            response_obj.close()
            if cr_total_416 is not None and existing_bytes == cr_total_416:
                os.replace(str(part_path), str(final_path))
                if callable(on_complete):
                    on_complete(final_path)
                return
            if part_path.is_file():
                part_path.unlink(missing_ok=True)
            existing_bytes = 0
            headers.pop("Range", None)
            response_obj = requests.get(url, headers=headers, stream=True, timeout=(15, 60), allow_redirects=True)

        response_obj.raise_for_status()

        is_resumed = response_obj.status_code == 206 and existing_bytes > 0
        raw_len = response_obj.headers.get("content-length")
        content_range = response_obj.headers.get("content-range", "")
        if is_resumed and "/" in content_range:
            tail = content_range.rsplit("/", 1)[-1].strip()
            if tail.isdigit():
                total_bytes = int(tail)
            elif raw_len and raw_len.isdigit():
                total_bytes = existing_bytes + int(raw_len)
        elif is_resumed and raw_len and raw_len.isdigit():
            total_bytes = existing_bytes + int(raw_len)
        elif raw_len and raw_len.isdigit():
            total_bytes = int(raw_len)

        exact_remaining = max(0, total_bytes - (existing_bytes if is_resumed else 0))
        space_ok, space_err, _fb, _rb = check_disk_space(str(final_path.parent), exact_remaining)
        if not space_ok:
            raise OSError(space_err)

        if is_resumed:
            file_handle = open(part_path, "ab")
            downloaded_bytes = existing_bytes
        else:
            file_handle = open(part_path, "wb")
            downloaded_bytes = 0

        last_update = time.time()
        last_bytes = downloaded_bytes

        for chunk in response_obj.iter_content(chunk_size=1024 * 1024):
            if pause_event.is_set():
                break
            if abort_event.is_set():
                raise InterruptedError(f"Download canceled for {queue_id}")
            if not chunk:
                continue
            file_handle.write(chunk)
            downloaded_bytes += len(chunk)

            now = time.time()
            if (now - last_update) >= 0.25 or (total_bytes > 0 and downloaded_bytes >= total_bytes):
                dt = max(0.001, now - last_update)
                speed_mb = ((downloaded_bytes - last_bytes) / (1024 * 1024)) / dt
                last_update = now
                last_bytes = downloaded_bytes
                pct = min(99, int((downloaded_bytes / total_bytes) * 100)) if total_bytes > 0 else 0
                download_queue_manager.update_state(
                    queue_id,
                    status="downloading",
                    queue_position=0,
                    percent=pct,
                    downloaded=format_bytes_human(downloaded_bytes),
                    total=format_bytes_human(total_bytes) if total_bytes > 0 else "",
                    speed=f"{speed_mb:.1f} MB/s",
                    partial_bytes=downloaded_bytes,
                )

        if pause_event.is_set():
            file_handle.flush()
            file_handle.close()
            file_handle = None
            return

        file_handle.flush()
        file_handle.close()
        file_handle = None

        actual_bytes = part_path.stat().st_size if part_path.is_file() else 0
        if total_bytes > 0 and actual_bytes < total_bytes:
            raise IOError(
                f"Download incomplete ({format_bytes_human(actual_bytes)} / {format_bytes_human(total_bytes)}). "
                "Partial file preserved for resume."
            )

        os.replace(str(part_path), str(final_path))
        print(f"✅ Model Hub file downloaded: {final_path}")
        if callable(on_complete):
            on_complete(final_path)
    except InterruptedError:
        if part_path.is_file():
            try:
                part_path.unlink(missing_ok=True)
            except OSError:
                pass
    except Exception as exc:
        print(f"❌ Background download error for {queue_id}: {exc}")
        download_queue_manager.update_state(
            queue_id,
            status="error",
            error=str(exc),
            has_partial=part_path.is_file(),
        )
    finally:
        if file_handle:
            try:
                file_handle.flush()
                file_handle.close()
            except Exception:
                pass
        if response_obj:
            try:
                response_obj.close()
            except Exception:
                pass
        download_queue_manager.finish(queue_id)
        with active_llm_downloads_lock:
            active_llm_downloads.pop(queue_id, None)


def enqueue_background_file_download(
    queue_id: str,
    url: str,
    final_path: Path,
    nominal_bytes: int,
    on_complete: Optional[Any] = None,
) -> Dict[str, Any]:
    """Check disk space (500 MB buffer), enqueue in `download_queue_manager`, and spawn worker thread."""
    from services.llm.local_runtime import active_llm_downloads, active_llm_downloads_lock

    final_path.parent.mkdir(parents=True, exist_ok=True)
    part_path = Path(get_part_path(str(final_path)))
    existing_bytes = part_path.stat().st_size if part_path.is_file() else 0
    remaining = max(0, int(nominal_bytes or 0) - existing_bytes)

    space_ok, space_err, _fb, _rb = check_disk_space(str(final_path.parent), remaining)
    if not space_ok:
        raise OSError(space_err)

    total_str = format_bytes_human(nominal_bytes) if nominal_bytes > 0 else ""
    status, q_pos, abort_event, pause_event, already_active = download_queue_manager.enqueue(
        queue_id, total_str=total_str
    )

    if not already_active:
        with active_llm_downloads_lock:
            active_llm_downloads[queue_id] = {
                "abort_event": abort_event,
                "pause_event": pause_event,
                "part_path": str(part_path),
                "final_path": str(final_path),
            }
        t = threading.Thread(
            target=_run_background_download_worker,
            args=(queue_id, url, final_path, nominal_bytes, abort_event, pause_event, on_complete),
            daemon=True,
            name=f"mika-dl-{queue_id[:24]}",
        )
        t.start()

    return {
        "queue_id": queue_id,
        "status": status,
        "queue_position": q_pos,
        "already_active": already_active,
        "final_path": str(final_path),
    }


def enqueue_paired_mmproj_download(model_id: str, spec: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """If `spec` has an `mmproj` file not yet on disk, enqueue it right behind the main model."""
    mm_fn = spec.get("mmproj_filename")
    if not mm_fn:
        return None
    existing = resolve_mmproj_path(model_id)
    if existing:
        record_mmproj_path(model_id, existing)
        return {"status": "already_downloaded", "mmproj_path": existing}

    mm_url = spec.get("mmproj_url")
    if not mm_url and spec.get("mmproj_repo_id"):
        mm_rel = spec.get("mmproj_repo_path") or mm_fn
        encoded = "/".join(quote(seg, safe="") for seg in str(mm_rel).split("/"))
        mm_url = f"https://huggingface.co/{spec['mmproj_repo_id']}/resolve/main/{encoded}"
    if not mm_url:
        return None

    models_dir = Path(get_models_dir())
    scoped_name = make_scoped_mmproj_filename(model_id, mm_fn)
    dest_path = models_dir / scoped_name
    mm_bytes = int(spec.get("mmproj_size_bytes") or (float(spec.get("mmproj_size_gb") or 0.8) * (1024 ** 3)))
    mm_queue_id = f"{model_id}__mmproj"

    def _on_mmproj_done(saved_path: Path) -> None:
        record_mmproj_path(model_id, str(saved_path))

    return enqueue_background_file_download(
        queue_id=mm_queue_id,
        url=mm_url,
        final_path=dest_path,
        nominal_bytes=mm_bytes,
        on_complete=_on_mmproj_done,
    )


# =====================================================================
# LOCAL .GGUF IMPORT
# =====================================================================
def import_local_gguf(
    file_path: str,
    name: Optional[str] = None,
    category: str = "custom",
    mmproj_path: Optional[str] = None,
    mode: str = "reference",
) -> Dict[str, Any]:
    """Validate and register a local `.gguf` (and optional `mmproj`) into Mika AI."""
    raw_path = str(file_path or "").strip()
    if not raw_path:
        raise ValueError("A local .gguf file path is required.")

    src = Path(raw_path).expanduser().resolve()
    if not src.exists() or not src.is_file():
        raise FileNotFoundError(f"File not found: {src}")

    allowed_exts = (".gguf", ".bin") if category == "voice" else (".gguf",)
    if src.suffix.lower() not in allowed_exts:
        raise ValueError(f"Only {', '.join(allowed_exts)} model files are supported (got '{src.suffix}').")

    size_bytes = src.stat().st_size
    if size_bytes < 1024 * 1024:
        raise ValueError("Selected file is too small (< 1 MB) to be valid model weights.")

    resolved_mmproj: Optional[Path] = None
    raw_mm = str(mmproj_path or "").strip()
    if raw_mm:
        mm_src = Path(raw_mm).expanduser().resolve()
        if not mm_src.exists() or not mm_src.is_file():
            raise FileNotFoundError(f"mmproj file not found: {mm_src}")
        if mm_src.suffix.lower() != ".gguf":
            raise ValueError("mmproj file must end with '.gguf'.")
        resolved_mmproj = mm_src

    copy_mode = str(mode or "reference").strip().lower() == "copy"
    final_model_path = src
    final_mmproj_path = resolved_mmproj

    if copy_mode:
        models_dir = Path(get_models_dir())
        models_dir.mkdir(parents=True, exist_ok=True)
        need_bytes = size_bytes + (resolved_mmproj.stat().st_size if resolved_mmproj else 0)
        space_ok, space_err, _fb, _rb = check_disk_space(str(models_dir), need_bytes)
        if not space_ok:
            raise OSError(space_err)

        dest = models_dir / src.name
        if dest.resolve() != src:
            part_dest = Path(get_part_path(str(dest)))
            shutil.copy2(str(src), str(part_dest))
            os.replace(str(part_dest), str(dest))
        final_model_path = dest

        if resolved_mmproj is not None:
            mm_dest = models_dir / resolved_mmproj.name
            if mm_dest.resolve() != resolved_mmproj:
                mm_part = Path(get_part_path(str(mm_dest)))
                shutil.copy2(str(resolved_mmproj), str(mm_part))
                os.replace(str(mm_part), str(mm_dest))
            final_mmproj_path = mm_dest

    display_name = str(name or "").strip() or src.stem
    quant = parse_quantization_tag(src.name)
    size_gb = round(size_bytes / (1024 ** 3), 2)
    norm_category = category if category in ("vision", "voice", "reasoning", "chat", "custom") else "custom"
    supports_vision = bool(final_mmproj_path is not None or norm_category == "vision")
    model_id = f"local-{slugify_model_id(display_name)}"

    entry = upsert_custom_model(
        model_id,
        {
            "name": display_name,
            "filename": final_model_path.name,
            "local_path": str(final_model_path),
            "size_bytes": size_bytes,
            "size_gb": size_gb,
            "quantization": quant,
            "category": norm_category,
            "supports_vision": supports_vision,
            "mmproj_path": str(final_mmproj_path) if final_mmproj_path else None,
            "mmproj_filename": final_mmproj_path.name if final_mmproj_path else None,
            "mmproj_size_gb": round(final_mmproj_path.stat().st_size / (1024 ** 3), 2) if final_mmproj_path else 0.0,
            "source": "local_import",
            "import_mode": "copy" if copy_mode else "reference",
            "is_custom": True,
            "is_cloud": False,
            "min_ram": max(4, int(round(size_gb * 1.5))),
            "min_ram_gb": max(4, int(round(size_gb * 1.5))),
            "requires_gpu": False,
            "min_vram_gb": 0,
            "parameters": quant,
            "description": f"Imported local {'Vision ' if supports_vision else ''}GGUF ({'copied to models dir' if copy_mode else 'referenced on disk'}).",
        },
    )
    return entry


def get_curated_families() -> List[Dict[str, Any]]:
    return [dict(f) for f in MODEL_FAMILIES]
