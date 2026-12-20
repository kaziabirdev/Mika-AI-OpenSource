#!/usr/bin/env bash
set -euo pipefail

# Build Mika AI macOS Disk Image (`dist/Mika-AI-macOS.dmg`)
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

APP_BUNDLE="$REPO_ROOT/dist/MikaAI.app"
if [ ! -d "$APP_BUNDLE" ]; then
  echo "ERROR: Expected macOS app bundle not found at $APP_BUNDLE" >&2
  exit 1
fi

STAGING_DIR="$REPO_ROOT/build/dmg_staging"
rm -rf "$STAGING_DIR"
mkdir -p "$STAGING_DIR"
cp -R "$APP_BUNDLE" "$STAGING_DIR/"
ln -s /Applications "$STAGING_DIR/Applications"

OUT_DMG="$REPO_ROOT/dist/Mika-AI-macOS.dmg"
rm -f "$OUT_DMG"

echo "==> Packaging $OUT_DMG via hdiutil..."
hdiutil create \
  -volname "Mika AI" \
  -srcfolder "$STAGING_DIR" \
  -ov \
  -format UDZO \
  "$OUT_DMG"

rm -rf "$STAGING_DIR"
echo "==> Done: $OUT_DMG"
