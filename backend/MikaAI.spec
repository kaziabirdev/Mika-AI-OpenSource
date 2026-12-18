# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller specification for the Mika AI Windows desktop application."""

from pathlib import Path

backend_dir = Path(SPECPATH).resolve()
project_root = backend_dir.parent
frontend_build = project_root / "frontend" / "build"
logo_path = backend_dir / "logo.png"

datas = []
if frontend_build.is_dir():
    datas.append((str(frontend_build), "frontend/build"))
if logo_path.is_file():
    datas.append((str(logo_path), "backend"))

hiddenimports = [
    "imageio",
    "imageio_ffmpeg",
    "flask",
    "flask_cors",
    "psutil",
    "requests",
    "webview",
    "webview.platforms.edgechromium",
    "webview.platforms.winforms",
    "PIL",
    "PIL.Image",
]

a = Analysis(
    [str(backend_dir / "desktop_app.py")],
    pathex=[str(backend_dir)],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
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
    upx=True,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name="MikaAI",
)
