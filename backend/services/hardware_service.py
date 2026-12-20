import re

import torch
import psutil
import subprocess

# Legacy fixed OS safety buffer (kept for backwards-compatible imports/payloads).
# LLM compatibility now uses the dynamic headroom formula below instead.
OS_RAM_BUFFER_GB = 6


def dynamic_os_headroom_gb(usable_ram_gb):
    usable = float(usable_ram_gb or 0.0)
    if usable >= 12.0:
        return max(6.0, usable * 0.25)
    return max(3.0, usable * 0.35)


def dynamic_safe_ram_budget_gb(usable_ram_gb):
    usable = float(usable_ram_gb or 0.0)
    return round(max(0.0, usable - dynamic_os_headroom_gb(usable)), 1)


def _usable_ram_gb(hw_profile):
    if not hw_profile:
        return 16.0
    for key in ('usable_ram_gb', 'total_ram_gb', 'ram_total_gb', 'ram_gb', 'total_ram', 'ram_total'):
        value = hw_profile.get(key)
        if value is not None:
            try:
                return float(value)
            except (TypeError, ValueError):
                continue
    return 16.0


def _dynamic_ram_budget(hw_profile):
    usable = _usable_ram_gb(hw_profile)
    headroom = dynamic_os_headroom_gb(usable)
    budget = round(max(0.0, usable - headroom), 1)
    return usable, headroom, budget


def _extract_file_size_gb(spec):
    for key in ('file_size_gb', 'size_gb', 'sizeGb', 'fileSizeGb', 'file_size', 'size'):
        value = spec.get(key)
        if isinstance(value, bool):
            continue
        if isinstance(value, (int, float)):
            return float(value)
        if isinstance(value, str):
            match = re.search(r'(\d+(?:\.\d+)?)', value)
            if match:
                return float(match.group(1))
    return None


def _extract_params_b(spec):
    for key in ('params_b', 'paramsB', 'parameters_b', 'param_count_b', 'num_params_b'):
        value = spec.get(key)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return float(value)
    for key in ('parameters', 'params'):
        value = spec.get(key)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return float(value)
    for text in (spec.get('parameters'), spec.get('name'), spec.get('id'), spec.get('filename')):
        if not text:
            continue
        match = re.search(r'(\d+(?:\.\d+)?)\s*B\b', str(text), re.IGNORECASE)
        if match:
            return float(match.group(1))
    return None


def _compat_result(compatible, lock_reason, runs_on, speed_badge=None,
                   estimated_ram_gb=None, safe_ram_budget_gb=None,
                   os_headroom_gb=None, usable_ram_gb=None):
    return {
        "compatible": bool(compatible),
        "lock_reason": lock_reason,
        "incompatibility_reason": lock_reason,
        "runs_on": runs_on,
        "speed_badge": speed_badge,
        "estimated_ram_gb": estimated_ram_gb,
        "safe_ram_budget_gb": safe_ram_budget_gb,
        "os_headroom_gb": os_headroom_gb,
        "usable_ram_gb": usable_ram_gb,
    }

def get_system_hardware_info():
    """
    Auto-detects host system hardware resources:
    - GPU presence (CUDA or Apple MPS)
    - GPU name and VRAM capacity in GB
    - Total and available system RAM in GB
    - Logical and physical CPU cores
    - Hardware status label string
    """
    has_cuda = False
    has_mps = False
    has_gpu = False
    gpu_name = "CPU Only"
    vram_gb = 0.0

    try:
        has_cuda = bool(torch.cuda.is_available())
        has_mps = hasattr(torch.backends, 'mps') and bool(torch.backends.mps.is_available())
        has_gpu = bool(has_cuda or has_mps)
        if has_cuda:
            try:
                count = torch.cuda.device_count()
                gpu_name = torch.cuda.get_device_name(0) if count > 0 else "CUDA GPU"
                vram_bytes = torch.cuda.get_device_properties(0).total_memory if count > 0 else 0
                vram_gb = round(vram_bytes / (1024**3), 2)
            except Exception:
                gpu_name = "CUDA GPU"
                vram_gb = 0.0
        elif has_mps:
            gpu_name = "Apple Silicon GPU (MPS)"
            vram_gb = None
    except Exception:
        pass

    # Robust OS-level fallback if PyTorch does not report GPU
    if not has_gpu:
        try:
            import sys as _sys
            _cnw = 0x08000000 if _sys.platform == "win32" else 0
            res = subprocess.run(
                ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=1.5,
                creationflags=_cnw,
            )
            if res.returncode == 0 and res.stdout.strip():
                lines = res.stdout.strip().split("\n")
                if lines:
                    parts = [p.strip() for p in lines[0].split(",")]
                    gpu_name = parts[0] if parts else "NVIDIA GPU"
                    if len(parts) > 1:
                        try:
                            vram_gb = round(float(parts[1]) / 1024.0, 2)
                        except Exception:
                            vram_gb = 0.0
                    has_gpu = True
        except Exception:
            pass
        
    try:
        cpu_cores = psutil.cpu_count(logical=True) or 1
        total_ram_gb = round(psutil.virtual_memory().total / (1024**3), 1)
        avail_ram_gb = round(psutil.virtual_memory().available / (1024**3), 1)
    except Exception:
        cpu_cores = 4
        total_ram_gb = 16.0
        avail_ram_gb = 8.0
        
    status_label = f"GPU Mode: {gpu_name} ({vram_gb} GB VRAM)" if has_gpu else f"Running on CPU • {total_ram_gb} GB RAM"
    
    return {
        "has_gpu": bool(has_gpu),
        "gpu_name": gpu_name,
        "gpu_vram_gb": round(vram_gb, 2) if vram_gb else 0.0,
        "vram_gb": round(vram_gb, 2) if vram_gb else 0.0,
        "total_ram_gb": round(total_ram_gb, 1),
        "usable_ram_gb": round(total_ram_gb, 1),
        "ram_total_gb": round(total_ram_gb, 1),
        "ram_available_gb": round(avail_ram_gb, 1),
        "cpu_cores": cpu_cores,
        "status_label": status_label,
        "device": "cuda" if has_cuda else ("mps" if has_mps else "cpu")
    }

def get_system_hardware_profile():
    """
    Returns the comprehensive hardware auto-detection profile:
    - total RAM in GB (from psutil)
    - available RAM in GB
    - safe RAM in GB (total RAM minus OS_RAM_BUFFER_GB)
    - CUDA/GPU presence, GPU model name, and VRAM in GB (from torch.cuda)
    - CPU cores (physical & logical)
    - Hardware tier ('entry', 'mid-range', 'high-end', 'workstation')
    - Optimal recommended model ID tailored for this exact system
    """
    info = get_system_hardware_info()
    ram_gb = info.get("ram_total_gb", 16.0)
    avail_ram = info.get("ram_available_gb", 8.0)
    has_gpu = bool(info.get("has_gpu", False))
    gpu_name = info.get("gpu_name", "CPU Only")
    vram_gb = info.get("vram_gb", 0.0) or 0.0
    cpu_cores = info.get("cpu_cores", 4)
    
    # Account for slight hardware/BIOS reservations (e.g. 31.8 GB -> 32 GB physical)
    effective_ram_gb = round(ram_gb) if abs(round(ram_gb) - ram_gb) <= 0.6 else ram_gb
    usable_ram_gb = round(ram_gb, 1)
    os_headroom_gb = round(dynamic_os_headroom_gb(usable_ram_gb), 1)
    safe_ram_budget_gb = dynamic_safe_ram_budget_gb(usable_ram_gb)
    safe_ram_gb = safe_ram_budget_gb

    # Safe computing capacity in GB for model execution
    effective_capacity_gb = max(ram_gb, (vram_gb * 1.5) if has_gpu else ram_gb)
    safe_capacity_gb = max(0.0, (round(effective_capacity_gb) if abs(round(effective_capacity_gb) - effective_capacity_gb) <= 0.6 else effective_capacity_gb) - OS_RAM_BUFFER_GB)

    if has_gpu and (safe_capacity_gb >= 64 or vram_gb >= 24):
        tier = "workstation"
        tier_label = "Ultra Workstation (64GB+)"
        recommended_model = "llama-3.3-70b"
    elif has_gpu and (safe_capacity_gb >= 24 or vram_gb >= 16):
        tier = "high-end"
        tier_label = "High-End System (32GB+)"
        recommended_model = "gemma-2-27b"
    elif has_gpu and (safe_capacity_gb >= 10 or vram_gb >= 8):
        tier = "mid-range"
        tier_label = "Standard Performance (16GB+)"
        recommended_model = "phi-4"
    else:
        tier = "entry"
        tier_label = "CPU-Safe / Entry" if not has_gpu else "Lightweight / Entry (8GB)"
        recommended_model = "llama-3.2-3b"

    profile = dict(info)
    profile.update({
        "total_ram_gb": round(ram_gb, 1),
        "usable_ram_gb": usable_ram_gb,
        "os_headroom_gb": os_headroom_gb,
        "safe_ram_budget_gb": safe_ram_budget_gb,
        "ram_gb": round(ram_gb, 1),
        "ram_total_gb": round(ram_gb, 1),
        "ram_available_gb": round(avail_ram, 1),
        "safe_ram_gb": round(safe_ram_gb, 1),
        "safe_available_ram_gb": round(safe_ram_gb, 1),
        "os_ram_buffer_gb": OS_RAM_BUFFER_GB,
        "has_gpu": bool(has_gpu),
        "gpu_vram_gb": round(vram_gb, 2) if vram_gb else 0.0,
        "gpu_name": gpu_name,
        "vram_gb": round(vram_gb, 2) if vram_gb else 0.0,
        "cpu_cores": cpu_cores,
        "tier": tier,
        "tier_label": tier_label,
        "recommended_model": recommended_model,
        "status_label": info.get("status_label", "")
    })
    return profile

def evaluate_model_compatibility(model, hw_info=None):
    """
    Unified hardware compatibility evaluation for LLM, Image, Video, and Cloud models.

    Local GGUF LLMs use the dynamic OS-headroom rules: real footprint is
    ``(file_size_gb * 1.25) + 1.5`` GB, and the safe RAM budget keeps a dynamic
    headroom free for the OS (25% / >=6 GB on >=12 GB PCs, 35% / >=3 GB below).
    Non-LLM specs (diffusion/music/video) keep their legacy gating below.
    Returns compatible/lock_reason (aliased as incompatibility_reason)/runs_on
    plus speed_badge, estimated_ram_gb, safe_ram_budget_gb, os_headroom_gb
    and usable_ram_gb.
    """
    spec = model

    if not spec:
        _, _headroom, _budget = _dynamic_ram_budget(hw_info) if hw_info else (None, None, None)
        return _compat_result(False, "Unknown model specification", "cpu",
                              safe_ram_budget_gb=_budget, os_headroom_gb=_headroom,
                              usable_ram_gb=_usable_ram_gb(hw_info) if hw_info else None)

    is_cloud = bool(spec.get('is_cloud') or spec.get('isCloud'))
    if is_cloud:
        _, _headroom, _budget = _dynamic_ram_budget(hw_info) if hw_info else (None, None, None)
        return _compat_result(True, None, "cloud",
                              safe_ram_budget_gb=_budget, os_headroom_gb=_headroom,
                              usable_ram_gb=_usable_ram_gb(hw_info) if hw_info else None)

    if not hw_info:
        hw_info = get_system_hardware_info()
    hw_profile = hw_info

    usable_ram_gb, os_headroom_gb, safe_ram_budget_gb = _dynamic_ram_budget(hw_profile)
    total_ram_gb = _usable_ram_gb(hw_profile)
    has_gpu = bool(hw_profile.get('has_gpu', False))
    gpu_vram_gb = float(hw_profile.get('gpu_vram_gb') or hw_profile.get('vram_gb') or 0.0)

    effective_total_ram = round(total_ram_gb) if abs(round(total_ram_gb) - total_ram_gb) <= 0.6 else total_ram_gb
    safe_available_ram_gb = max(0.0, effective_total_ram - OS_RAM_BUFFER_GB)

    requires_gpu = bool(spec.get('requires_gpu') if spec.get('requires_gpu') is not None else spec.get('requiresGpu', False))
    min_vram_gb = float(spec.get('min_vram_gb', 0) or 0)
    min_ram_gb = float(spec.get('min_ram_gb', spec.get('min_ram', 8)) or 8)
    model_type = str(spec.get('type', '')).lower()
    is_diffusion_image = model_type in ('sd15', 'sdxl', 'flux', 'sd35')

    def _result(compatible, lock_reason, runs_on, speed_badge=None, estimated_ram_gb=None):
        return _compat_result(
            compatible, lock_reason, runs_on, speed_badge=speed_badge,
            estimated_ram_gb=estimated_ram_gb, safe_ram_budget_gb=safe_ram_budget_gb,
            os_headroom_gb=round(os_headroom_gb, 1), usable_ram_gb=round(usable_ram_gb, 1))

    # --- Local GGUF LLMs: dynamic RAM/VRAM rules ---
    file_size_gb = _extract_file_size_gb(spec)
    params_b = _extract_params_b(spec)
    filename = str(spec.get('filename') or '').lower()
    is_llm = model_type not in ('sd15', 'sdxl', 'flux', 'sd35', 'music', 'video', 'audio', 'tts', 'cloud') and (
        filename.endswith('.gguf')
        or model_type in ('llm', 'gguf')
        or (file_size_gb is not None and model_type in ('', 'llm', 'gguf', 'chat', 'text', 'language'))
    )

    if is_llm:
        estimated_ram_gb = round((file_size_gb * 1.25) + 1.5, 1) if file_size_gb is not None else round(min_ram_gb, 1)

        # Mandatory lightweight offline router stays usable on >=8 GB PCs (legacy gate).
        is_router = bool(spec.get('is_router_model') or spec.get('role') == 'router')
        if is_router and usable_ram_gb >= 7.0 and (file_size_gb is None or file_size_gb <= 3.5):
            if has_gpu:
                return _result(True, None, "gpu", speed_badge="Fast · GPU", estimated_ram_gb=estimated_ram_gb)
            return _result(True, None, "cpu", speed_badge="Fast · CPU", estimated_ram_gb=estimated_ram_gb)

        if has_gpu:
            if estimated_ram_gb <= gpu_vram_gb:
                return _result(True, None, "gpu", speed_badge="Fast · GPU", estimated_ram_gb=estimated_ram_gb)
            if estimated_ram_gb <= (gpu_vram_gb + safe_ram_budget_gb):
                return _result(True, None, "gpu", speed_badge="Hybrid · GPU+RAM", estimated_ram_gb=estimated_ram_gb)
            return _result(False, f"Needs ~{estimated_ram_gb} GB (exceeds safe GPU+RAM budget)", "gpu",
                           estimated_ram_gb=estimated_ram_gb)

        # CPU-only: 32B+ is unsafe regardless of headroom maths.
        if (params_b is not None and params_b >= 30) or (file_size_gb is not None and file_size_gb >= 16.0):
            return _result(False, "Requires dedicated GPU or >32 GB RAM — unsafe on CPU-only PC", "gpu",
                           estimated_ram_gb=estimated_ram_gb)
        if estimated_ram_gb > safe_ram_budget_gb:
            return _result(False, f"Needs ~{estimated_ram_gb} GB RAM (safe limit: {safe_ram_budget_gb} GB on this PC)", "cpu",
                           estimated_ram_gb=estimated_ram_gb)
        is_slower = file_size_gb > 5.5 if file_size_gb is not None else (params_b is not None and params_b >= 9)
        if is_slower:
            return _result(True, None, "cpu_slow", speed_badge="CPU · Slower", estimated_ram_gb=estimated_ram_gb)
        return _result(True, None, "cpu", speed_badge="Fast · CPU", estimated_ram_gb=estimated_ram_gb)

    # --- Legacy gating for non-LLM specs (diffusion / music / video) ---
    if not has_gpu:
        if requires_gpu:
            return _result(False, "Requires dedicated GPU (CUDA/MPS)", "gpu")

        if model_type == 'music':
            if safe_available_ram_gb < min_ram_gb:
                return _result(False, f"Requires ~{int(min_ram_gb)} GB RAM (Safe available: ~{int(round(safe_available_ram_gb))} GB)", "cpu_slow")
            return _result(True, None, "cpu_slow")

        if is_diffusion_image:
            if effective_total_ram < 16.0 or safe_available_ram_gb < min_ram_gb:
                return _result(False, "Requires at least 16 GB RAM for CPU image generation", "cpu_slow")
            return _result(True, None, "cpu_slow")

        if spec.get('role') == 'router' and effective_total_ram >= 8.0:
            return _result(True, None, "cpu")

        if min_ram_gb > 8.0:
            return _result(False, "Requires dedicated GPU (CUDA/MPS)", "gpu")

        if safe_available_ram_gb < min_ram_gb:
            return _result(False, f"Requires ~{int(min_ram_gb)} GB RAM (Safe available: ~{int(round(safe_available_ram_gb))} GB)", "cpu")

        return _result(True, None, "cpu")

    # GPU machines (non-LLM)
    if requires_gpu and gpu_vram_gb < min_vram_gb:
        if spec.get('supports_cpu_offload') and safe_available_ram_gb >= min_ram_gb:
            return _result(True, None, "cpu_slow")
        return _result(False, f"Requires {min_vram_gb:g} GB VRAM (Your VRAM: {gpu_vram_gb:.1f} GB)", "gpu")

    if safe_available_ram_gb < min_ram_gb:
        return _result(False, f"Requires ~{int(min_ram_gb)} GB RAM (Safe available: ~{int(round(safe_available_ram_gb))} GB)",
                       "gpu" if requires_gpu else "cpu")

    return _result(True, None, "gpu" if (requires_gpu or gpu_vram_gb > 0) else "cpu")


def check_model_compatibility(spec, hw=None):
    """
    Backwards-compatible wrapper around evaluate_model_compatibility().
    """
    if not hw:
        hw = get_system_hardware_info()

    eval_res = evaluate_model_compatibility(spec, hw)
    total_ram_gb = float(hw.get('total_ram_gb') or hw.get('ram_total_gb') or _usable_ram_gb(hw))
    has_gpu = bool(hw.get('has_gpu', False))
    gpu_vram_gb = float(hw.get('gpu_vram_gb') or hw.get('vram_gb') or 0.0)
    min_ram_gb = spec.get('min_ram_gb') if isinstance(spec, dict) else 8
    if min_ram_gb is None:
        min_ram_gb = spec.get('min_ram', 8) if isinstance(spec, dict) else 8
    requires_gpu = bool(spec.get('requires_gpu') if spec.get('requires_gpu') is not None else spec.get('requiresGpu', False)) if isinstance(spec, dict) else False
    min_vram_gb = spec.get('min_vram_gb', 0) if isinstance(spec, dict) else 0

    usable_ram_gb, os_headroom_gb, safe_ram_budget_gb = _dynamic_ram_budget(hw)
    safe_available_ram_gb = eval_res.get("safe_ram_budget_gb")
    if safe_available_ram_gb is None:
        safe_available_ram_gb = safe_ram_budget_gb

    return {
        "compatible": eval_res["compatible"],
        "lock_reason": eval_res["lock_reason"],
        "incompatibility_reason": eval_res.get("incompatibility_reason", eval_res["lock_reason"]),
        "runs_on": eval_res["runs_on"],
        "speed_badge": eval_res.get("speed_badge"),
        "estimated_ram_gb": eval_res.get("estimated_ram_gb"),
        "safe_ram_budget_gb": eval_res.get("safe_ram_budget_gb", safe_ram_budget_gb),
        "os_headroom_gb": eval_res.get("os_headroom_gb", round(os_headroom_gb, 1)),
        "usable_ram_gb": eval_res.get("usable_ram_gb", round(usable_ram_gb, 1)),
        "is_supported": eval_res["compatible"],
        "unsupported_reason": eval_res["lock_reason"],
        "min_ram_gb": min_ram_gb,
        "requires_gpu": requires_gpu,
        "min_vram_gb": min_vram_gb,
        "total_ram_gb": round(total_ram_gb, 1),
        "safe_ram_gb": round(safe_available_ram_gb, 1),
        "safe_available_ram_gb": round(safe_available_ram_gb, 1),
        "os_ram_buffer_gb": OS_RAM_BUFFER_GB,
        "has_gpu": has_gpu,
        "gpu_vram_gb": round(gpu_vram_gb, 2),
        "vram_gb": round(gpu_vram_gb, 2)
    }

