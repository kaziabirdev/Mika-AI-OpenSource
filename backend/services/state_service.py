import os
import sys
import threading
import time

# --- OUTPUT DIRECTORY ---
OUTPUT_FOLDER = "generated_outputs"
if not os.path.exists(OUTPUT_FOLDER):
    os.makedirs(OUTPUT_FOLDER, exist_ok=True)

# --- ENVIRONMENT & HUGGING FACE AUTHENTICATION CONFIGURATION ---
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV_FILE_PATH = os.path.join(BACKEND_DIR, ".env")

def load_env_file():
    """Loads environment variables from backend/.env into os.environ."""
    if not os.path.exists(ENV_FILE_PATH):
        try:
            with open(ENV_FILE_PATH, 'w', encoding='utf-8') as f:
                f.write("# Mika AI Environment Configuration\nHF_TOKEN=\n")
        except Exception as e:
            print(f"Notice creating .env: {e}")
            return {}
            
    env_vars = {}
    try:
        with open(ENV_FILE_PATH, 'r', encoding='utf-8') as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    k, v = line.split('=', 1)
                    k = k.strip()
                    v = v.strip().strip('"').strip("'")
                    env_vars[k] = v
                    os.environ[k] = v
    except Exception as e:
        print(f"Error reading .env: {e}")
    return env_vars

def get_hf_token():
    """Returns HF_TOKEN from environment variables or .env file."""
    token = os.environ.get("HF_TOKEN") or os.environ.get("HUGGING_FACE_HUB_TOKEN")
    if not token and os.path.exists(ENV_FILE_PATH):
        env_vars = load_env_file()
        token = env_vars.get("HF_TOKEN") or env_vars.get("HUGGING_FACE_HUB_TOKEN")
    return token.strip() if token else None

def save_hf_token(new_token):
    """Saves HF_TOKEN to backend/.env, updates os.environ, and authenticates huggingface_hub."""
    token_str = (new_token or "").strip()
    
    lines = []
    hf_found = False
    if os.path.exists(ENV_FILE_PATH):
        try:
            with open(ENV_FILE_PATH, 'r', encoding='utf-8') as f:
                lines = f.readlines()
        except Exception:
            lines = []
            
    new_lines = []
    for line in lines:
        stripped = line.strip()
        if stripped.startswith("HF_TOKEN="):
            new_lines.append(f"HF_TOKEN={token_str}\n")
            hf_found = True
        elif stripped.startswith("HUGGING_FACE_HUB_TOKEN="):
            new_lines.append(f"HUGGING_FACE_HUB_TOKEN={token_str}\n")
        else:
            new_lines.append(line)
            
    if not hf_found:
        new_lines.append(f"HF_TOKEN={token_str}\n")
        
    try:
        with open(ENV_FILE_PATH, 'w', encoding='utf-8') as f:
            f.writelines(new_lines)
    except Exception as e:
        print(f"Error writing to .env: {e}")
        raise e
        
    if token_str:
        os.environ["HF_TOKEN"] = token_str
        os.environ["HUGGING_FACE_HUB_TOKEN"] = token_str
        try:
            from huggingface_hub import login
            login(token=token_str, add_to_git_credential=False)
            print("🔑 Hugging Face Hub successfully authenticated with HF_TOKEN.")
        except Exception as e:
            print(f"Note: huggingface_hub login call: {e}")
    else:
        os.environ.pop("HF_TOKEN", None)
        os.environ.pop("HUGGING_FACE_HUB_TOKEN", None)
        print("🔑 Hugging Face token cleared from environment.")
        
    return True

# Initialize environment variables and Hugging Face Hub authentication on module load
load_env_file()
_init_hf_token = get_hf_token()
if _init_hf_token:
    try:
        from huggingface_hub import login
        login(token=_init_hf_token, add_to_git_credential=False)
        print("🔑 Hugging Face Hub initialized on startup with saved HF_TOKEN.")
    except Exception as e:
        print(f"Hugging Face Hub startup authentication: {e}")

# --- GLOBAL APPLICATION & RUNTIME STATE ---
is_processing = False
stop_signal = False
gen_progress = {"active": False, "step": 0, "total": 0, "percent": 0, "mode": ""}
download_state = {
    "active": False,
    "model_id": None,
    "model_name": "",
    "percent": 0,
    "downloaded_bytes": 0,
    "total_bytes": 0,
    "speed": "0 MB/s",
    "status": "idle",
    "error": None
}
sys_stats = {"cpu": 0, "ram": 0, "progress": gen_progress, "download": download_state}

MIKA_SYSTEM_PROMPT = "You are Mika, an intelligent, helpful, and creative AI assistant."

def null_safety(images, *args, **kwargs):
    return images, [False] * (len(images) if isinstance(images, (list, tuple)) else 1)

def interrupt_callback(pipe, step_index, timestep, callback_kwargs):
    global stop_signal, gen_progress, sys_stats
    if stop_signal:
        pipe._interrupt = True
    gen_progress["step"] = step_index + 1
    total = gen_progress.get("total", 25) or 25
    gen_progress["percent"] = min(99, int(((step_index + 1) / total) * 100))
    sys_stats["progress"] = gen_progress
    return callback_kwargs

def is_safe_prompt(prompt):
    if not prompt: return True
    forbidden = ['child porn', 'csam', 'suicide instructions', 'terrorist bomb']
    p = str(prompt).lower()
    return not any(f in p for f in forbidden)

# --- MODEL DIRECTORIES ---
MODELS_DIR = os.path.join(BACKEND_DIR, "models")
if not os.path.exists(MODELS_DIR):
    os.makedirs(MODELS_DIR, exist_ok=True)

CUSTOM_MODELS_DIR = os.path.join(MODELS_DIR, "custom")
if not os.path.exists(CUSTOM_MODELS_DIR):
    os.makedirs(CUSTOM_MODELS_DIR, exist_ok=True)

LORAS_DIR = os.path.join(MODELS_DIR, "loras")
if not os.path.exists(LORAS_DIR):
    os.makedirs(LORAS_DIR, exist_ok=True)

LLM_MODELS_DIR = os.path.join(MODELS_DIR, "llm")
if not os.path.exists(LLM_MODELS_DIR):
    os.makedirs(LLM_MODELS_DIR, exist_ok=True)
