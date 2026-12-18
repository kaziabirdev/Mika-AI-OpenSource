#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_PYTHON="${ROOT_DIR}/backend/venv/bin/python"
BUILD_INDEX="${ROOT_DIR}/frontend/build/index.html"

if [ ! -x "${BACKEND_PYTHON}" ]; then
  echo "Error: backend/venv not found. Run: python3 -m venv backend/venv && backend/venv/bin/pip install -r backend/requirements.txt"
  exit 1
fi

echo "==================================================="
echo "        Starting Mika AI Desktop (Linux)"
echo "==================================================="

# Build the production frontend bundle if it is missing.
if [ ! -f "${BUILD_INDEX}" ]; then
  NPM_BIN=""
  if command -v npm >/dev/null 2>&1; then
    NPM_BIN="$(command -v npm)"
  else
    for candidate in \
      "${HOME}"/.nvm/versions/node/*/bin/npm \
      /usr/local/bin/npm \
      /opt/*/bin/npm \
      /tmp/node_portable/bin/npm; do
      if [ -x "${candidate}" ]; then
        NPM_BIN="${candidate}"
        break
      fi
    done
  fi

  if [ -z "${NPM_BIN}" ]; then
    echo "Error: frontend/build is missing and npm was not found."
    echo "Install Node.js, then run: cd frontend && npm ci && npm run build"
    exit 1
  fi

  echo "Building frontend production bundle..."
  NODE_DIR="$(dirname "${NPM_BIN}")"
  (
    cd "${ROOT_DIR}/frontend"
    PATH="${NODE_DIR}:${PATH}" "${NPM_BIN}" run build
  )
fi

# desktop_app.py starts Flask on a free localhost port (preferring 5000),
# serves frontend/build, and opens a native pywebview window (or browser).
# Pass --web to force browser mode.
exec "${BACKEND_PYTHON}" "${ROOT_DIR}/backend/desktop_app.py" "$@"
