<div align="center">

# Mika AI

**Your open-source, offline-first AI desktop studio for Windows, Linux, and macOS.**  
Run local GGUF models like **Gemma 4** with zero internet — or plug in **Gemini, Claude, OpenAI, Grok, and OpenRouter** in one click.

[![Release](https://img.shields.io/github/v/release/kaziabirdev/Mika-AI-OpenSource?label=Release&color=10B981&style=for-the-badge)](https://github.com/kaziabirdev/Mika-AI-OpenSource/releases/tag/v1.0.4)
[![Platforms](https://img.shields.io/badge/Platforms-Windows%20%7C%20Linux%20%7C%20macOS-3B82F6?style=for-the-badge)](https://github.com/kaziabirdev/Mika-AI-OpenSource/releases/tag/v1.0.4)
[![License](https://img.shields.io/badge/License-MIT-6366F1?style=for-the-badge)](LICENSE)

</div>

https://github.com/user-attachments/assets/4fd66e04-7be7-4ddf-a8f4-c5a5821d9c1b

---

## Quick Download (`v1.0.4`)

Download the native desktop installer for your OS from [**GitHub Releases (v1.0.4)**](https://github.com/kaziabirdev/Mika-AI-OpenSource/releases/tag/v1.0.4):

| Platform | Installer | Size | Direct Download |
| :--- | :--- | :--- | :--- |
| **Windows (x64)** | `Mika-AI-Windows-Setup.exe` | 265 MB | [**Download for Windows**](https://github.com/kaziabirdev/Mika-AI-OpenSource/releases/download/v1.0.4/Mika-AI-Windows-Setup.exe) |
| **Linux (x86_64)** | `Mika-AI-Linux-x86_64.AppImage` | 439 MB | [**Download for Linux**](https://github.com/kaziabirdev/Mika-AI-OpenSource/releases/download/v1.0.4/Mika-AI-Linux-x86_64.AppImage) |
| **macOS** | `Mika-AI-macOS.dmg` | 413 MB | [**Download for macOS**](https://github.com/kaziabirdev/Mika-AI-OpenSource/releases/download/v1.0.4/Mika-AI-macOS.dmg) |

### First-Run Notes
- **Windows:** Because open-source builds are unsigned, Windows SmartScreen may appear on first run — click **More info → Run anyway**.
- **Linux:** Make the AppImage executable and launch:
  ```bash
  chmod +x Mika-AI-Linux-x86_64.AppImage && ./Mika-AI-Linux-x86_64.AppImage
  ```
- **macOS:** Open the `.dmg`, drag **Mika AI** into **Applications**, and on first launch **Right-click → Open**.

> **Your Data Persists Across Updates:** Installed builds store your chats, encrypted API vault, settings, and downloaded GGUF models outside the application binary in your OS user data directory:
> - **Windows:** `%LOCALAPPDATA%\MikaAI\`
> - **Linux:** `~/.local/share/MikaAI/`
> - **macOS:** `~/Library/Application Support/MikaAI/`
>
> Upgrading or reinstalling Mika AI will never wipe your chats or downloaded models.

---

## Key Features

- **Local GGUF Engine & Universal Model Hub:** Run local models completely offline with `llama.cpp` (**Gemma 4**, **Qwen2.5-VL**, **Gemma 3 Vision**, **MiniCPM-V**, **DeepSeek-R1**, **Phi-4**, **Whisper Tiny → Large-v3-Turbo**). Inspect and download **any live Hugging Face GGUF repo** with automatic `mmproj` pairing, hardware-fit scoring, local `.gguf` import, and a crash-safe `.part` resumable sequential downloader (`500 MB` disk buffer).
- **One-Click Cloud APIs & Compare Mode:** Connect your own keys in **Settings → Cloud APIs** (Google Gemini, OpenAI, Anthropic Claude, xAI Grok, OpenRouter) and compare Local vs. Cloud responses side-by-side with per-chat stream isolation.
- **Built-in Python Sandbox & `@` Studios:** Execute Python code, analyze CSVs, and render live Matplotlib plots locally inside an isolated sandbox — plus `@browser` agent, Knowledge Brain (Graph RAG), Document Parser, SQL Analyst, Slide Deck/PPTX Generator, Podcast/TTS Studio, Git Reviewer, and Workflows.
- **Multimodal Images & Video:** Gemini-style composer previews, direct `Ctrl+V` clipboard paste, drag-and-drop (up to 20 attachments / 4 videos), **In-App Video Player Lightbox**, universal video-to-keyframes extraction for Vision models, and an auto-updating Model Capability Engine.
- **Desktop Control (`@desktop` DeskDive) + Floating Voice HUD:** Cross-platform screen observation and confirmation-gated desktop control with an optional always-on-top Floating Desktop Voice HUD (`Mic`, inline command entry, emergency `Stop`, `Return`).
- **100% Local Data & Personalization:** All chats and files stay on your own machine. Includes 6 Accent Themes (`Emerald`, `Ocean`, `Violet`, `Rose`, `Amber`, `Slate`), Light/Dark/Wallpaper modes, 3-mode Welcome Center Icon (`8 Built-in Mascots + Custom Upload`, `Mika AI Logo`, or `Minimal`), and **Temporary Chat Privacy Mode** (Violet Perimeter Edge Glow that never writes to SQLite history).

---

## Full Product Walkthrough (Light Mode)

https://github.com/user-attachments/assets/72c287fc-a0b9-41f9-915e-b6f87502acdd

### More Interactive Showcases

<details>
<summary><strong>Dark Mode Workspace &amp; Python Sandbox Demo (25s)</strong></summary>

https://github.com/user-attachments/assets/e2234b77-47e8-40bd-9f18-c665250e7b9c

</details>

<details>
<summary><strong>Neon Magenta Creativity Reel (11s)</strong></summary>

https://github.com/user-attachments/assets/bc8dc032-ccd1-455e-8e4f-209f274a18a2

</details>

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Desktop Shell** | Python `launcher.py`, `pywebview` (with isolated Chromium `--app` fallback), PyInstaller, Inno Setup, AppImage, DMG |
| **Backend & Local AI** | Python 3.11, Flask, SQLite, `llama-cpp-python` (GGUF + `mmproj` Vision), `faster-whisper` (STT), isolated Python Sandbox |
| **Frontend UI** | React, Tailwind CSS, Lucide Icons, custom theme tokens (`--mika-accent`) |
| **Cloud Providers** | Google Gemini, OpenAI, Anthropic Claude, xAI Grok, OpenRouter |

---

## Developer Quick Start

### Prerequisites
- Python `3.10+` (`python3-tk` on Linux if using the Floating Desktop Voice HUD)
- Node.js `20+`

### 1. Clone & Set Up Backend
```bash
git clone https://github.com/kaziabirdev/Mika-AI-OpenSource.git
cd Mika-AI-OpenSource

python3 -m venv backend/venv
source backend/venv/bin/activate        # Windows: backend\venv\Scripts\activate
pip install --upgrade pip
pip install -r backend/requirements.txt
```

### 2. Build Frontend
```bash
npm --prefix frontend ci
npm --prefix frontend run build
```

### 3. Launch Native Desktop App
```bash
python launcher.py
```

Or run a fast headless self-check:
```bash
python launcher.py --headless-check
```

### Building Local Installers
- **Linux AppImage:** `./packaging/build_appimage.sh` → `dist/Mika-AI-x86_64.AppImage`
- **Windows Installer:** `pyinstaller packaging/mika_ai.spec` then compile `packaging/windows_installer.iss` with Inno Setup 6 → `dist/Mika-AI-Setup.exe`
- **macOS DMG:** `./packaging/build_macos_dmg.sh` → `dist/Mika-AI-macOS.dmg`

---

## License

Released under the [MIT License](LICENSE) — Copyright © 2026 **Kazi Abir**.
