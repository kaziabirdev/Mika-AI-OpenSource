# -*- mode: python ; coding: utf-8 -*-
"""Cross-platform PyInstaller --onedir specification for Mika AI (Linux, Windows, macOS).

Entry point: `launcher.py` (native desktop window via pywebview / app-mode fallback).
User chats and downloaded models are stored outside the bundle in OS-standard user
data directories (`~/.local/share/MikaAI`, `%LOCALAPPDATA%\\MikaAI`,
`~/Library/Application Support/MikaAI`) so app updates never wipe user data.
"""

import importlib.util
import os
import sys
from pathlib import Path

from PyInstaller.utils.hooks import (
    collect_all,
    collect_data_files,
    collect_dynamic_libs,
    collect_submodules,
    copy_metadata,
)

REPO_ROOT = Path(SPECPATH).resolve().parent
BACKEND_DIR = REPO_ROOT / "backend"
FRONTEND_BUILD = REPO_ROOT / "frontend" / "build"
FRONTEND_DIST = REPO_ROOT / "frontend" / "dist"

# Ensure backend/ is on sys.path while evaluating the spec so collect_submodules() succeeds
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Collect bundled read-only data directories (strictly excluding data/, models/, venv/, node_modules/)
datas = []
binaries = []
if FRONTEND_BUILD.is_dir():
    datas.append((str(FRONTEND_BUILD), "frontend/build"))
elif FRONTEND_DIST.is_dir():
    datas.append((str(FRONTEND_DIST), "frontend/build"))

templates_dir = BACKEND_DIR / "templates"
if templates_dir.is_dir():
    datas.append((str(templates_dir), "backend/templates"))

catalogs_dir = BACKEND_DIR / "catalogs"
if catalogs_dir.is_dir():
    datas.append((str(catalogs_dir), "backend/catalogs"))

logo_file = BACKEND_DIR / "logo.png"
if logo_file.is_file():
    datas.append((str(logo_file), "backend"))

# Only bundle backend/bin when explicitly requested (runtime tools download on demand into user data dir)
bin_dir = BACKEND_DIR / "bin"
if os.environ.get("MIKA_BUNDLE_BIN", "").strip() == "1" and bin_dir.is_dir() and any(bin_dir.iterdir()):
    datas.append((str(bin_dir), "backend/bin"))

hiddenimports = [
    "flask",
    "flask_cors",
    "werkzeug",
    "werkzeug.serving",
    "sqlite3",
    "unittest",
    "unittest.mock",
    "runpy",
    "csv",
    "statistics",
    "decimal",
    "fractions",
    "certifi",
    "webview",
    "tkinter",
    "tkinter.ttk",
    "requests",
    "psutil",
    "PyPDF2",
    "huggingface_hub",
    "PIL",
    "numpy",
    "pandas",
    "matplotlib",
    "matplotlib.backends.backend_agg",
    "ddgs",
    "llama_cpp",
    "core.paths",
    "config",
    "app",
]

for pkg in ("routes", "services", "catalogs", "core"):
    pkg_dir = BACKEND_DIR / pkg
    if pkg_dir.is_dir():
        try:
            hiddenimports.extend(collect_submodules(pkg))
        except Exception:
            pass

_BLOAT_MARKERS = (
    "nvidia",
    "triton",
    "libcublas",
    "libcudnn",
    "libnccl",
    "libcufft",
    "libcurand",
    "libcusolver",
    "libcusparse",
)


def _is_bloat(entry_str: str) -> bool:
    low = entry_str.lower()
    return any(marker in low for marker in _BLOAT_MARKERS)


def _collect_pkg(pkg_name: str, full: bool = True) -> None:
    """Safely collect binaries, data files, and optionally submodules for a package."""
    try:
        if importlib.util.find_spec(pkg_name) is None:
            return
    except Exception:
        return

    try:
        if full:
            pkg_datas, pkg_binaries, pkg_hidden = collect_all(pkg_name)
            datas.extend(d for d in pkg_datas if not _is_bloat(str(d[0])))
            binaries.extend(b for b in pkg_binaries if not _is_bloat(str(b[0])))
            hiddenimports.extend(h for h in pkg_hidden if not _is_bloat(h))
        else:
            pkg_datas = collect_data_files(pkg_name)
            pkg_binaries = collect_dynamic_libs(pkg_name)
            datas.extend(d for d in pkg_datas if not _is_bloat(str(d[0])))
            binaries.extend(b for b in pkg_binaries if not _is_bloat(str(b[0])))
    except Exception:
        pass


# Bundle native shared libraries & runtime data for core + optional packages
# (without pulling in CUDA/NVIDIA bloat).
for _pkg in (
    "llama_cpp",
    "webview",
    "ddgs",
    "kernels",
    "faster_whisper",
    "ctranslate2",
    "onnxruntime",
    "tiktoken",
):
    _collect_pkg(_pkg, full=True)

for _pkg in (
    "certifi",
    "primp",
    "imageio_ffmpeg",
    "PIL",
    "diffusers",
    "huggingface_hub",
    "tzdata",
):
    _collect_pkg(_pkg, full=False)

for _meta_pkg in (
    "torch",
    "transformers",
    "diffusers",
    "accelerate",
    "safetensors",
    "huggingface_hub",
    "kernels",
    "tokenizers",
    "imageio",
    "requests",
):
    try:
        datas.extend(copy_metadata(_meta_pkg))
    except Exception:
        pass

# Belt-and-suspenders: explicitly ensure llama_cpp/lib native libraries & shaders
# (libllama.dylib/.so, llama.dll, libggml*, libmtmd*, ggml-metal.metal) are bundled.
try:
    _llama_spec = importlib.util.find_spec("llama_cpp")
    if _llama_spec and _llama_spec.submodule_search_locations:
        _llama_lib_dir = Path(_llama_spec.submodule_search_locations[0]) / "lib"
        if _llama_lib_dir.is_dir():
            _existing_bin_srcs = {str(Path(b[0]).resolve()) for b in binaries}
            for _item in _llama_lib_dir.iterdir():
                if not _item.is_file():
                    continue
                _resolved = str(_item.resolve())
                if _is_bloat(_resolved) or _resolved in _existing_bin_srcs:
                    continue
                if _item.suffix.lower() in (".so", ".dylib", ".dll") or ".so." in _item.name:
                    binaries.append((str(_item), "llama_cpp/lib"))
                    _existing_bin_srcs.add(_resolved)
                elif _item.suffix.lower() in (".metal", ".metallib"):
                    datas.append((str(_item), "llama_cpp/lib"))
except Exception:
    pass

excludes = [
    "nvidia",
    "triton",
    "torch.utils.tensorboard",
    "matplotlib.tests",
    "scipy.tests",
    "IPython",
    "jupyter",
    "pytest",
    "mypy",
    "black",
    "flake8",
    "backend.data",
    "backend.models",
    "backend.venv",
    "frontend.node_modules",
    "backup-before-clean",
]

icon_file = None
if sys.platform == "win32":
    ico = REPO_ROOT / "frontend" / "public" / "favicon.ico"
    if ico.is_file():
        icon_file = str(ico)

a = Analysis(
    [str(REPO_ROOT / "launcher.py")],
    pathex=[str(REPO_ROOT), str(BACKEND_DIR)],
    binaries=binaries,
    datas=datas,
    hiddenimports=sorted(set(hiddenimports)),
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=excludes,
    noarchive=False,
    optimize=0,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="MikaAI",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=icon_file,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="MikaAI",
)

if sys.platform == "darwin":
    app = BUNDLE(
        coll,
        name="MikaAI.app",
        icon=None,
        bundle_identifier="ai.mika.desktop",
        info_plist={
            "CFBundleName": "Mika AI",
            "CFBundleDisplayName": "Mika AI",
            "CFBundleShortVersionString": "1.0.0",
            "NSHighResolutionCapable": True,
        },
    )
