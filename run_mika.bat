@echo off
setlocal
title Mika AI Launcher
echo ===================================================
echo           Starting Mika AI Desktop...
echo ===================================================

cd /d "%~dp0"

rem Prefer a packaged Windows build when present.
if exist "MikaAI\MikaAI.exe" (
  start "" "MikaAI\MikaAI.exe" %*
  exit /b 0
)
if exist "dist\MikaAI\MikaAI.exe" (
  start "" "dist\MikaAI\MikaAI.exe" %*
  exit /b 0
)

if not exist "frontend\build\index.html" (
  echo Frontend build not found. Building production UI...
  where npm >nul 2>nul
  if errorlevel 1 (
    echo Error: npm was not found. Install Node.js and run: cd frontend ^&^& npm ci ^&^& npm run build
    pause
    exit /b 1
  )
  pushd frontend
  call npm run build
  if errorlevel 1 (
    popd
    pause
    exit /b 1
  )
  popd
)

set "PYTHON_EXE="
if exist "backend\venv\Scripts\python.exe" set "PYTHON_EXE=backend\venv\Scripts\python.exe"
if not defined PYTHON_EXE if exist ".venv\Scripts\python.exe" set "PYTHON_EXE=.venv\Scripts\python.exe"

if defined PYTHON_EXE (
  start "" "%PYTHON_EXE%" "backend\desktop_app.py" %*
  exit /b 0
)

where py >nul 2>nul
if not errorlevel 1 (
  start "" py -3 "backend\desktop_app.py" %*
  exit /b 0
)

echo Error: Python was not found. Create backend\venv and install backend\requirements.txt.
pause
exit /b 1
