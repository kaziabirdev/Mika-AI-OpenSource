"""Cross-platform persistent user data, models, and bundled resource path resolver.

Uses `pathlib.Path` exclusively for clean Linux, Windows, and macOS compatibility:
- Packaged / Installed Mode (`sys.frozen` or `MIKA_USE_USER_DATA=1`):
  - Linux:   `~/.local/share/MikaAI/` (`data/` and `models/`)
  - Windows: `%LOCALAPPDATA%\\MikaAI\\` (`data/` and `models/`)
  - macOS:   `~/Library/Application Support/MikaAI/` (`data/` and `models/`)
- Development Mode (running directly from repo):
  - Keeps using repo-local `backend/data/` and `backend/models/` untouched.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path


def is_packaged_mode() -> bool:
    """Return True when running as a frozen PyInstaller bundle or with `MIKA_USE_USER_DATA=1`."""
    if getattr(sys, "frozen", False):
        return True
    return os.environ.get("MIKA_USE_USER_DATA", "").strip().lower() in ("1", "true", "yes")


def get_backend_dir() -> Path:
    """Return the backend directory in dev mode or the executable bundle directory when frozen."""
    if getattr(sys, "frozen", False):
        meipass = getattr(sys, "_MEIPASS", None)
        if meipass:
            return Path(meipass).resolve()
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[1]


def get_repo_root() -> Path:
    """Return repository root in dev mode or bundle root when frozen."""
    if getattr(sys, "frozen", False):
        return get_backend_dir()
    return get_backend_dir().parent


def get_app_data_dir(ensure: bool = True) -> Path:
    """Return the OS-standard persistent Mika AI root directory (or repo `backend/` in dev mode)."""
    if is_packaged_mode():
        if sys.platform == "win32":
            base = Path(os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local"))
        elif sys.platform == "darwin":
            base = Path.home() / "Library" / "Application Support"
        else:
            base = Path(os.environ.get("XDG_DATA_HOME") or (Path.home() / ".local" / "share"))
        root = base / "MikaAI"
    else:
        root = get_backend_dir()

    if ensure:
        root.mkdir(parents=True, exist_ok=True)
    return root


def get_data_dir(ensure: bool = True) -> Path:
    d = get_app_data_dir(ensure=ensure) / "data"
    if ensure:
        d.mkdir(parents=True, exist_ok=True)
    return d


def get_models_root_dir(ensure: bool = True) -> Path:
    d = get_app_data_dir(ensure=ensure) / "models"
    if ensure:
        d.mkdir(parents=True, exist_ok=True)
    return d


def get_llm_models_dir(ensure: bool = True) -> Path:
    d = get_models_root_dir(ensure=ensure) / "llm"
    if ensure:
        d.mkdir(parents=True, exist_ok=True)
    return d


def get_custom_models_dir(ensure: bool = True) -> Path:
    d = get_models_root_dir(ensure=ensure) / "custom"
    if ensure:
        d.mkdir(parents=True, exist_ok=True)
    return d


def get_loras_dir(ensure: bool = True) -> Path:
    d = get_models_root_dir(ensure=ensure) / "loras"
    if ensure:
        d.mkdir(parents=True, exist_ok=True)
    return d


def get_engines_dir(ensure: bool = True) -> Path:
    d = get_models_root_dir(ensure=ensure) / "engines"
    if ensure:
        d.mkdir(parents=True, exist_ok=True)
    return d


def get_outputs_dir(ensure: bool = True) -> Path:
    d = get_app_data_dir(ensure=ensure) / "generated_outputs"
    if ensure:
        d.mkdir(parents=True, exist_ok=True)
    return d


def get_bin_dir(ensure: bool = True) -> Path:
    d = get_app_data_dir(ensure=ensure) / "bin"
    if ensure:
        d.mkdir(parents=True, exist_ok=True)
    return d


def get_env_file_path(ensure_parent: bool = True) -> Path:
    return get_app_data_dir(ensure=ensure_parent) / ".env"


def get_resource_path(*parts: str) -> Path:
    """Resolve a read-only bundled resource path (e.g. `frontend/build`, `backend/bin`) in dev or PyInstaller."""
    if getattr(sys, "frozen", False):
        base = Path(getattr(sys, "_MEIPASS", None) or Path(sys.executable).resolve().parent)
        candidate = base.joinpath(*parts)
        if candidate.exists():
            return candidate
        # Fallback if bundled without leading 'backend/' prefix
        if parts and parts[0] == "backend":
            alt = base.joinpath(*parts[1:])
            if alt.exists():
                return alt
        return candidate
    return get_repo_root().joinpath(*parts)


def get_frontend_build_dir() -> Path:
    build_dir = get_resource_path("frontend", "build")
    if build_dir.is_dir():
        return build_dir
    dist_dir = get_resource_path("frontend", "dist")
    if dist_dir.is_dir():
        return dist_dir
    return build_dir


def get_frontend_static_dir() -> Path:
    build_dir = get_frontend_build_dir()
    static_sub = build_dir / "static"
    if static_sub.is_dir():
        return static_sub
    return build_dir


def get_templates_dir() -> Path:
    return get_resource_path("backend", "templates")


def get_backend_static_dir() -> Path:
    return get_resource_path("backend", "static")
