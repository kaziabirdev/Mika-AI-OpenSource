#!/usr/bin/env bash
set -euo pipefail

# Build Mika AI Linux x86_64 AppImage (`dist/Mika-AI-x86_64.AppImage`)
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

PYTHON_BIN="${PYTHON_BIN:-$REPO_ROOT/backend/venv/bin/python}"
if [ ! -x "$PYTHON_BIN" ]; then
  PYTHON_BIN="$(command -v python3)"
fi

if [ "${SKIP_FRONTEND_BUILD:-0}" != "1" ]; then
  echo "==> Building React frontend..."
  npm --prefix "$REPO_ROOT/frontend" run build
fi

echo "==> Running PyInstaller (packaging/mika_ai.spec)..."
"$PYTHON_BIN" -m PyInstaller --noconfirm --clean "$REPO_ROOT/packaging/mika_ai.spec"

APPDIR="$REPO_ROOT/build/MikaAI.AppDir"
rm -rf "$APPDIR"
mkdir -p "$APPDIR/usr/bin"

echo "==> Assembling MikaAI.AppDir..."
cp -a "$REPO_ROOT/dist/MikaAI/." "$APPDIR/usr/bin/"

cat > "$APPDIR/AppRun" <<'EOF'
#!/usr/bin/env bash
HERE="$(dirname "$(readlink -f "${0}")")"
export MIKA_USE_USER_DATA=1
exec "$HERE/usr/bin/MikaAI" "$@"
EOF
chmod +x "$APPDIR/AppRun"

cat > "$APPDIR/MikaAI.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=Mika AI
Comment=Local-first multimodal AI desktop studio
Exec=MikaAI
Icon=mika-ai
Categories=Utility;Development;ArtificialIntelligence;
Terminal=false
StartupWMClass=MikaAI
EOF

ICON_SRC="$REPO_ROOT/frontend/public/logo512.png"
if [ -f "$ICON_SRC" ]; then
  cp "$ICON_SRC" "$APPDIR/mika-ai.png"
  cp "$ICON_SRC" "$APPDIR/.DirIcon"
fi

APPIMAGETOOL="$(command -v appimagetool || true)"
if [ -z "$APPIMAGETOOL" ]; then
  APPIMAGETOOL="/tmp/appimagetool-x86_64.AppImage"
  if [ ! -x "$APPIMAGETOOL" ]; then
    echo "==> Downloading appimagetool to $APPIMAGETOOL..."
    curl -fsSL "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-x86_64.AppImage" -o "$APPIMAGETOOL"
    chmod +x "$APPIMAGETOOL"
  fi
fi

mkdir -p "$REPO_ROOT/dist"
OUT_APPIMAGE="$REPO_ROOT/dist/Mika-AI-x86_64.AppImage"
rm -f "$OUT_APPIMAGE"

echo "==> Packaging $OUT_APPIMAGE..."
if ! ARCH=x86_64 "$APPIMAGETOOL" --appimage-extract-and-run --comp xz "$APPDIR" "$OUT_APPIMAGE"; then
  echo "Notice: --comp xz unsupported, falling back to default appimagetool compression..."
  ARCH=x86_64 "$APPIMAGETOOL" --appimage-extract-and-run "$APPDIR" "$OUT_APPIMAGE"
fi
chmod +x "$OUT_APPIMAGE"
ls -lh "$OUT_APPIMAGE"
echo "==> Done: $OUT_APPIMAGE"
