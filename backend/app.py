import sys
import os
import time
import threading
import webbrowser

if sys.stdout and hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
if sys.stderr and hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8')

# --- ULTIMATE FIX FOR PYINSTALLER METADATA ERRORS ---
if getattr(sys, 'frozen', False):
    from unittest.mock import MagicMock
    import importlib.metadata
    
    if not hasattr(importlib.metadata, 'original_version'):
        try:
            importlib.metadata.original_version = importlib.metadata.version
        except Exception:
            pass

    def mock_version(package_name):
        normalized_name = package_name.lower().replace("_", "-")
        known_packages = {
            'imageio': '2.34.0',
            'huggingface-hub': '0.34.0',
            'diffusers': '0.29.0',
            'transformers': '4.41.0',
            'accelerate': '0.30.0',
            'packaging': '23.0',
            'tqdm': '4.66.0',
            'tokenizers': '0.22.1',   
            'numpy': '1.26.4',
            'requests': '2.31.0',
            'filelock': '3.13.1',
            'regex': '2023.10.3',
            'torch': '2.2.0',
            'safetensors': '0.4.3',
            'click': '8.1.7',
            'pillow': '10.2.0',
            'typing-extensions': '4.9.0',
            'fsspec': '2024.2.0',
            'yaml': '6.0.1',
            'pyyaml': '6.0.1'
        }
        if package_name in known_packages:
            return known_packages[package_name]
        if normalized_name in known_packages:
            return known_packages[normalized_name]
        return "1.0.0"

    importlib.metadata.version = mock_version
    importlib.metadata.distribution = MagicMock()

from flask import Flask
from flask_cors import CORS

import services.state_service as state_svc
from services.llm_service import find_llm_model_path, get_or_load_llm
from routes.chat_routes import chat_bp
from routes.image_routes import image_bp
from routes.video_routes import video_bp
from routes.music_routes import music_bp
from routes.llm_routes import llm_bp
from routes.system_routes import system_bp
from routes.tasks_routes import tasks_bp
from routes.browser_routes import browser_bp
from routes.mcp_routes import mcp_bp
from routes.memory_routes import memory_bp
from routes.tts_routes import tts_bp
from routes.backup_routes import backup_bp
from routes.web_markdown_routes import web_markdown_bp
from routes.graph_rag_routes import graph_rag_bp
from routes.motion_video_routes import motion_video_bp
from routes.audio_notes_routes import audio_notes_bp
from routes.sandbox_routes import sandbox_bp
from routes.podcast_routes import podcast_bp
from routes.workflow_routes import workflow_bp
from routes.screen_vision_routes import screen_vision_bp
from routes.arena_routes import arena_bp
from routes.sql_analyst_routes import sql_analyst_bp
from routes.video_studio_routes import video_studio_bp
from routes.slides_routes import slides_bp
from routes.git_reviewer_routes import git_reviewer_bp
from routes.eval_suite_routes import eval_suite_bp
from routes.doc_parser_routes import doc_parser_bp
from routes.openai_gateway_routes import openai_gateway_bp
from routes.engine_manager_routes import engine_manager_bp
from routes.desktop_routes import desktop_bp
from services.scheduler_service import start_scheduler

# Serve the React production bundle's compiled JS/CSS from frontend/build/static.
def _resolve_frontend_static_folder():
    if getattr(sys, 'frozen', False):
        base_dir = getattr(sys, '_MEIPASS', None) or os.path.dirname(os.path.abspath(sys.executable))
        return os.path.join(base_dir, 'frontend', 'build', 'static')
    return '../frontend/build/static'

# Initialize Flask application
app = Flask(
    __name__,
    static_folder=_resolve_frontend_static_folder(),
    static_url_path='/static',
    template_folder='templates',
)
import re as _re
_cors_env = os.environ.get('MIKA_CORS_ORIGINS', '').strip()
if _cors_env:
    _allowed_origins = [o.strip() for o in _cors_env.split(',') if o.strip()]
else:
    _allowed_origins = [
        _re.compile(r"^https?://(127\.0\.0\.1|localhost)(:\d+)?$"),
        "null",
    ]
CORS(app, resources={r"/*": {"origins": _allowed_origins}})

# Register Modular Flask Blueprints
app.register_blueprint(system_bp)
app.register_blueprint(chat_bp)
app.register_blueprint(image_bp)
app.register_blueprint(video_bp)
app.register_blueprint(music_bp)
app.register_blueprint(llm_bp)
app.register_blueprint(tasks_bp)
app.register_blueprint(browser_bp)
app.register_blueprint(mcp_bp)
app.register_blueprint(memory_bp)
app.register_blueprint(tts_bp)
app.register_blueprint(backup_bp)
app.register_blueprint(web_markdown_bp)
app.register_blueprint(graph_rag_bp)
app.register_blueprint(motion_video_bp)
app.register_blueprint(audio_notes_bp)
app.register_blueprint(sandbox_bp)
app.register_blueprint(podcast_bp)
app.register_blueprint(workflow_bp)
app.register_blueprint(screen_vision_bp)
app.register_blueprint(arena_bp)
app.register_blueprint(sql_analyst_bp)
app.register_blueprint(video_studio_bp)
app.register_blueprint(slides_bp)
app.register_blueprint(git_reviewer_bp)
app.register_blueprint(eval_suite_bp)
app.register_blueprint(doc_parser_bp)
app.register_blueprint(openai_gateway_bp)
app.register_blueprint(engine_manager_bp)
app.register_blueprint(desktop_bp)
start_scheduler()

# Auto-initialize active LLM (Phi-4) on startup only if explicitly enabled, downloaded, and hardware-compatible
def auto_init_default_llm():
    import os
    from config import LLM_SPECS
    from services.hardware_service import evaluate_model_compatibility, get_system_hardware_profile

    autoload_enabled = os.environ.get('MIKA_AUTOLOAD_DEFAULT_LLM', '0').lower() in ('1', 'true', 'yes')
    if not autoload_enabled:
        return

    time.sleep(2.0)
    phi4_spec = LLM_SPECS.get('phi-4', {})
    compat = evaluate_model_compatibility(phi4_spec, get_system_hardware_profile())
    if not compat.get('compatible'):
        print(f"Skipping startup LLM pre-warm (phi-4): {compat.get('lock_reason')}")
        return

    phi4_path = find_llm_model_path('phi-4')
    if phi4_path:
        print("🚀 Pre-warming active LLM (Phi-4) in background for instant chat inference...")
        try:
            get_or_load_llm('phi-4')
        except Exception as e:
            print(f"Startup LLM auto-load notice: {e}")

threading.Thread(target=auto_init_default_llm, daemon=True).start()

if __name__ == '__main__':
    def open_browser():
        time.sleep(2.0)
        # Avoid repeatedly opening browser tabs during development restarts
        if not os.environ.get('MIKA_NO_BROWSER_POPUP'):
            try:
                webbrowser.open('http://127.0.0.1:5000')
            except Exception:
                pass
    threading.Thread(target=open_browser, daemon=True).start()
    
    bind_host = os.environ.get('MIKA_HOST', '127.0.0.1').strip() or '127.0.0.1'
    bind_port = int(os.environ.get('MIKA_PORT', '5000'))
    app.run(host=bind_host, port=bind_port, debug=False, threaded=True)
