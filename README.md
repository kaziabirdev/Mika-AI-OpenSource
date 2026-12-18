# Mika AI

Mika AI is a privacy-first, local/cloud generative AI desktop application. It combines a modern React workspace with a Python/Flask backend to run local models on your own hardware, while letting you bring your own API keys for cloud inference.

Built for Windows and open-source release under the [MIT License](LICENSE).

---

## Features

### Local & Cloud Chat
- Chat with local GGUF LLMs through `llama-cpp-python`, or connect cloud providers (OpenAI, Anthropic, Gemini, Grok, OpenRouter) with BYOK keys.
- Streaming responses, deep research mode, voice input/TTS, chat history, and AI memory/profile controls.
- Server-side API key vault keeps credentials out of public frontend payloads.

### Image Generation
- Local Stable Diffusion, SDXL, Flux, SD Turbo, and other registry-verified image pipelines via Diffusers.
- Text-to-image and image-to-image workflows with style presets, LoRA support, seed control, and custom model folders.

### Video Generation
- Real local video pipelines via Diffusers: LTX-Video, CogVideoX-2B, and Stable Video Diffusion.
- Cloud video generation powered by fal.ai (`FAL_KEY`) and Replicate (`REPLICATE_API_TOKEN`).
- Exports real `.mp4` clips and plays them in a native HTML5 video player.

### Music Generation
- Local MusicGen via Transformers: MusicGen Small (CPU-friendly), MusicGen Medium, and MusicGen Stereo Medium.
- Cloud MusicGen via Replicate and fal.ai.
- Generates downloadable `.wav` tracks with native audio playback and 5–30 second durations.

### CPU / GPU Auto-Locking
- Hardware detection automatically profiles CPU, RAM, and GPU/VRAM.
- Every model registry entry declares real RAM/VRAM/GPU requirements.
- GPU-only models are locked on CPU-only systems with clear guidance toward CPU-friendly or cloud alternatives—never silently faked.

### Dedicated Desktop App Shell
- `backend/desktop_app.py` starts Flask on a free localhost port (preferring `5000`), serves the production React build, and opens a native desktop window via `pywebview`.
- `--web` flag or automatic headless fallback opens the default browser when a GUI backend is unavailable.
- Dynamic API/media URLs allow the app to work seamlessly on any local port.

---

## Quick Start (Development)

### Prerequisites
- **Python** 3.11+ (recommended)
- **Node.js** 20+ and npm
- Optional: FFmpeg for media export, CUDA-capable GPU for GPU-only models

### 1. Backend Setup
```bash
python3 -m venv backend/venv
backend/venv/bin/pip install --upgrade pip
backend/venv/bin/pip install -r backend/requirements.txt
```

On Windows:
```bat
python -m venv backend\venv
backend\venv\Scripts\pip install -r backend\requirements.txt
```

### 2. Build the Frontend
```bash
cd frontend
npm ci
npm run build
cd ..
```

### 3. Run Mika AI Desktop
```bash
./run_mika.sh
```

On Windows:
```bat
run_mika.bat
```

Or run the desktop entry point directly:
```bash
backend/venv/bin/python backend/desktop_app.py
```

Browser mode (no native window):
```bash
backend/venv/bin/python backend/desktop_app.py --web
```

### Frontend Development Mode
Run the Flask backend on `http://127.0.0.1:5000` (`cd backend && ./venv/bin/python app.py`) and start the React dev server on port `3000`:
```bash
cd frontend
npm start
```
During React dev mode on port `3000`, the frontend automatically targets `http://127.0.0.1:5000` via `frontend/src/utils/apiConfig.js`.

### API Keys
Add cloud keys in **Settings → API Keys** (stored in the local server vault), or via environment variables:
- `FAL_KEY` for fal.ai video/music models
- `REPLICATE_API_TOKEN` for Replicate video/music models
- `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `GROK_API_KEY`, `OPENROUTER_API_KEY`

---

## Windows Desktop Build

Mika AI can be packaged into a standalone Windows application folder using PyInstaller.

### Local Windows Build
```bat
cd frontend
npm ci
npm run build
cd ..\backend
venv\Scripts\pip install -r requirements.txt
venv\Scripts\pip install pyinstaller
venv\Scripts\pyinstaller --noconfirm --clean MikaAI.spec
```
The output is generated at `backend\dist\MikaAI\` containing `MikaAI.exe` with the bundled frontend build and logo.

### Automated Build (GitHub Actions)
The workflow at `.github/workflows/build-windows.yml` runs on `windows-latest`, builds the frontend, installs backend requirements and PyInstaller, builds `MikaAI.spec`, packages `MikaAI-Windows-x64.zip`, and uploads it as a workflow artifact.

---

## Project Structure
```
backend/
  app.py                 Flask entry point and blueprint registration
  desktop_app.py         Dedicated pywebview desktop launcher
  MikaAI.spec            PyInstaller Windows packaging spec
  config.py              Model registries, hardware requirements, capabilities
  routes/                Chat, image, video, music, LLM, and system APIs
  services/              Inference engines, hardware profiling, semantic router, vault
frontend/
  src/                   React application and components
  build/                 Production frontend bundle served by Flask
run_mika.sh / run_mika.bat   Desktop launchers
.github/workflows/build-windows.yml   Windows build pipeline
```

---

## Security & Privacy
- Prompts and generated media stay local unless you explicitly choose a cloud model.
- API keys are stored in a local server-side vault (`backend/data/.vault`) or environment variables and are never returned in public responses.
- Generated files are saved under `backend/generated_outputs/`.
- Local model files are downloaded under `backend/models/` and are excluded from version control.

## License
MIT — see [LICENSE](LICENSE).
