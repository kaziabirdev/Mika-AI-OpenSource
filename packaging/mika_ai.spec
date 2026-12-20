# -*- mode: python ; coding: utf-8 -*-
"""Cross-platform PyInstaller --onedir specification for Mika AI (Linux, Windows, macOS).

Entry point: `launcher.py` (native desktop window via pywebview / app-mode fallback).
User chats and downloaded models are stored outside the bundle in OS-standard user
data directories (`~/.local/share/MikaAI`, `%LOCALAPPDATA%\\MikaAI`,
`~/Library/Application Support/MikaAI`) so app updates never wipe user data.
"""

import sys
from pathlib import Path

from PyInstaller.utils.hooks import collect_submodules

REPO_ROOT = Path(SPECPATH).resolve().parent
BACKEND_DIR = REPO_ROOT / "backend"
FRONTEND_BUILD = REPO_ROOT / "frontend" / "build"

# Collect bundled read-only data directories (strictly excluding data/, models/, venv/, node_modules/)
datas = []
if FRONTEND_BUILD.is_dir():
    datas.append((str(FRONTEND_BUILD), "frontend/build"))

templates_dir = BACKEND_DIR / "templates"
if templates_dir.is_dir():
    datas.append((str(templates_dir), "backend/templates"))

catalogs_dir = BACKEND_DIR / "catalogs"
if catalogs_dir.is_dir():
    datas.append((str(catalogs_dir), "backend/catalogs"))

bin_dir = BACKEND_DIR / "bin"
if bin_dir.is_dir() and any(bin_dir.iterdir()):
    datas.append((str(bin_dir), "backend/bin"))

hiddenimports = [
    "flask",
    "flask_cors",
    "werkzeug",
    "werkzeug.serving",
    "sqlite3",
    "unittest",
    "unittest.mock",
    "webview",
    "tkinter",
    "tkinter.ttk",
    "requests",
    "psutil",
    "PyPDF2",
    "huggingface_hub",
    "PIL",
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
    binaries=[],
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
