# Mika AI

**Mika AI** is a private, local-first, cross-platform AI desktop studio for **Linux, Windows, and macOS** that brings local GGUF models, cloud APIs, multimodal vision & video, autonomous desktop control, and creative/developer studios together in one native desktop window.

## 🎬 Launch Trailer

https://github.com/user-attachments/assets/c279586e-db04-46a2-93f5-fc54ddf85384

## 🎬 Product Demo

https://github.com/user-attachments/assets/09116022-75dc-47e6-ab1f-42188af3998e

## 🎨 Unleash Your Creativity

https://github.com/user-attachments/assets/a5cfd082-185c-4370-9d46-64ec083280fe

## ⬇️ Download Mika AI

| Platform | Package | Download |
| :--- | :--- | :--- |
| **Windows (x64)** | `Mika-AI-Windows-Setup.exe` | [Download latest release](https://github.com/kaziabirdev/Mika-AI-OpenSource/releases/latest) |
| **Linux (x86_64)** | `Mika-AI-Linux-x86_64.AppImage` | [Download latest release](https://github.com/kaziabirdev/Mika-AI-OpenSource/releases/latest) |
| **macOS** | `Mika-AI-macOS.dmg` | [Download latest release](https://github.com/kaziabirdev/Mika-AI-OpenSource/releases/latest) |

### First-Run Notes

- **Windows:** If SmartScreen appears, click **More info → Run anyway**.
- **Linux:** Run `chmod +x Mika-AI-Linux-x86_64.AppImage` (or enable "Executable as Program"), then double-click.
- **macOS:** Drag Mika AI to **Applications**; on first launch, **Right-click → Open**.

---

## Highlights

- **Universal Model Hub:** Download and manage curated multi-version model families (**Vision & Desktop** `Qwen2.5-VL`, `Gemma 3 Vision`, `MiniCPM-V`; **Voice / STT** `Whisper Tiny → Large-v3-Turbo`; **Reasoning & Chat** `DeepSeek-R1`, `Phi-4`, `QwQ-32B`, `Qwen 2.5`, `Llama 3`), inspect & download **any live Hugging Face GGUF repository** with automatic `mmproj` pairing, or import existing local `.gguf` files — backed by hardware-fit scoring and a crash-safe `.part` resumable sequential downloader (`500 MB` disk buffer).
- **Local + Cloud LLMs & Compare Mode:** Run 100% offline with `llama.cpp` or connect your own keys in **Settings → Cloud APIs** (Google Gemini, OpenAI, Anthropic Claude, xAI Grok, OpenRouter) with side-by-side **Compare Mode** and per-chat stream isolation.
- **Multimodal Images & Videos:** Gemini-style `68×68px` composer previews, direct clipboard `Ctrl+V` paste, drag-and-drop (up to 20 attachments / 4 videos), **In-App Video Player Lightbox**, universal video-to-keyframes extraction for Vision models, and an auto-updating Model Capability Engine.
- **Desktop Control (`@desktop` DeskDive) + Floating Voice HUD:** Cross-platform screen observation and confirmation-gated desktop control with an optional always-on-top Floating Desktop Voice HUD (`Mic`, inline command entry, emergency `Stop`, `Return`).
- **Built-in `@` Studios:** Live `@browser` agent, Python Data Sandbox, Knowledge Brain (Graph RAG), Document Parser, SQL Analyst, Slide Deck & PPTX Generator, Motion Video, Podcast/TTS Studio, Audio Notes, Git Reviewer, Workflows, and Eval Suite.
- **Personalization & Privacy:** 6 Accent Themes (`Emerald`, `Ocean`, `Violet`, `Rose`, `Amber`, `Slate`), Light/Dark/Wallpaper modes, 3-mode Welcome Center Icon (`8 Built-in Mascots + Custom Upload`, `Mika AI Logo`, or `Minimal`), and **Temporary Chat Privacy Mode** with a sleek Violet Perimeter Edge Glow that never writes to chat history or SQLite memory.

---

## One-Click Desktop Downloads

Download the latest native desktop installer from [**GitHub Releases**](../../releases):

| Platform | Package | How to Run |
| :--- | :--- | :--- |
| **Windows (x64)** | `Mika-AI-Windows-Setup.exe` | Run the installer and launch **Mika AI** from the Start Menu or Desktop. |
| **Linux (x86_64)** | `Mika-AI-Linux-x86_64.AppImage` | `chmod +x Mika-AI-Linux-x86_64.AppImage && ./Mika-AI-Linux-x86_64.AppImage` |
| **macOS** | `Mika-AI-macOS.dmg` | Open the `.dmg` and drag **Mika AI** into **Applications**. |

> **Your Data Persists Across Updates:** Installed builds store your chats, encrypted API vault, settings, and downloaded models outside the app binary in your OS user data directory:
> - **Windows:** `%LOCALAPPDATA%\MikaAI\`
> - **Linux:** `~/.local/share/MikaAI/`
> - **macOS:** `~/Library/Application Support/MikaAI/`
>
> Upgrading or reinstalling Mika AI will never wipe your chats or downloaded models.

---

## Developer Quick Start

### Prerequisites
- Python `3.10+` (`python3-tk` on Linux if using the Floating Desktop Voice HUD)
- Node.js `20+`

### 1. Clone & Set Up Backend
```bash
git clone https://github.com/kaziabir/Mika-AI-OpenSource.git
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

Released under the [MIT License](LICENSE).
