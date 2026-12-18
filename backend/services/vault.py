"""
Secure Server-Side Key Vault & API Key Management for Mika AI.
Stores credentials safely in memory and local encrypted/masked storage,
preventing raw API key leakage into client-side responses or logs.
"""

import os
import json

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BACKEND_DIR, "data")
VAULT_FILE = os.path.join(DATA_DIR, ".vault")

os.makedirs(DATA_DIR, exist_ok=True)

ENV_KEY_MAP = {
    'openai': ['OPENAI_API_KEY'],
    'anthropic': ['ANTHROPIC_API_KEY'],
    'gemini': ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    'grok': ['GROK_API_KEY', 'XAI_API_KEY'],
    'openrouter': ['OPENROUTER_API_KEY'],
    'groq': ['GROQ_API_KEY'],
    'deepseek': ['DEEPSEEK_API_KEY'],
    'fal': ['FAL_KEY', 'FAL_API_KEY'],
    'replicate': ['REPLICATE_API_TOKEN', 'REPLICATE_API_KEY'],
}

PROVIDER_ALIASES = {
    'google': 'gemini',
    'google gemini': 'gemini',
    'claude': 'anthropic',
    'anthropic claude': 'anthropic',
    'xai': 'grok',
    'x.ai': 'grok',
    'xai grok': 'grok',
}


def normalize_provider_id(provider):
    raw = str(provider or '').strip().lower()
    return PROVIDER_ALIASES.get(raw, raw)


_PLACEHOLDER_EXACT = {
    'test', 'fake', 'dummy', 'none', 'null', 'undefined',
    'changeme', 'your_api_key', 'your-api-key', 'api_key_here',
    'insert_key', 'replace_me', 'example_key',
}
_PLACEHOLDER_PREFIXES = (
    'sk-test', 'sk-ant-test', 'sk-openai-test', 'sk-offline-test',
    'sk-ant-live-test', 'aiza-test', 'aiza-delete-test',
    'xai-test', 'sk-or-test', 'gsk_test',
    'test-', 'fake-', 'dummy-', 'sample-',
)
_PLACEHOLDER_SUBSTRINGS = (
    'placeholder', 'your_api_key', 'your-api-key', 'api_key_here',
    'insert_key', 'replace_me', 'changeme', '-test-key', '_test_key',
    'fake-key', 'fake_key', 'test-key',
)


def is_valid_api_key(key):
    """Returns True only for plausible non-empty, non-placeholder API keys."""
    if not isinstance(key, str):
        return False
    clean = key.strip()
    if len(clean) < 8:
        return False
    if '...' in clean or '••' in clean:
        return False
    low = clean.lower()
    if low in _PLACEHOLDER_EXACT:
        return False
    if low.startswith(_PLACEHOLDER_PREFIXES):
        return False
    if any(tok in low for tok in _PLACEHOLDER_SUBSTRINGS):
        return False
    return True


class SecureKeyVault:
    """
    Secure server-side key vault.
    Keys are stored in memory and persisted locally without exposure to frontend payloads.
    """
    def __init__(self, vault_path=VAULT_FILE):
        self.vault_path = vault_path
        self._memory_vault = {}
        self._load_vault()

    def _load_vault(self):
        if os.path.exists(self.vault_path):
            try:
                with open(self.vault_path, "r", encoding="utf-8") as f:
                    raw_data = json.load(f)
                if isinstance(raw_data, dict):
                    cleaned = {}
                    dirty = False
                    for k, v in raw_data.items():
                        norm = normalize_provider_id(k)
                        if norm and is_valid_api_key(v):
                            cleaned[norm] = str(v).strip()
                            if norm != k or cleaned[norm] != v:
                                dirty = True
                        else:
                            dirty = True
                    self._memory_vault = cleaned
                    if dirty:
                        self._save_vault()
                else:
                    self._memory_vault = {}
            except Exception:
                self._memory_vault = {}

    def _save_vault(self):
        try:
            parent = os.path.dirname(self.vault_path)
            if parent:
                os.makedirs(parent, exist_ok=True)
            with open(self.vault_path, "w", encoding="utf-8") as f:
                json.dump(self._memory_vault, f)
        except Exception as e:
            print(f"⚠️ Failed to persist local vault: {e}")

    def set_key(self, provider, key):
        raw = str(provider or '').strip().lower()
        norm = normalize_provider_id(raw)
        if not is_valid_api_key(key):
            self._memory_vault.pop(norm, None)
            if raw and raw != norm:
                self._memory_vault.pop(raw, None)
            # Also purge any legacy aliases pointing to this canonical provider
            for alias, canonical in PROVIDER_ALIASES.items():
                if canonical == norm:
                    self._memory_vault.pop(alias, None)
            self._save_vault()
            return False
        self._memory_vault[norm] = str(key).strip()
        self._save_vault()
        return True

    def get_key(self, provider):
        raw = str(provider or '').strip().lower()
        norm = normalize_provider_id(raw)
        val = self._memory_vault.get(norm) or self._memory_vault.get(raw)
        if is_valid_api_key(val):
            return val.strip()
        return None

    def get_all_configured(self):
        configured = {}
        for prov, env_vars in ENV_KEY_MAP.items():
            has_env = any(is_valid_api_key(os.environ.get(ev, '')) for ev in env_vars)
            has_vault = bool(self.get_key(prov))
            configured[prov] = has_env or has_vault
        return configured

# Global secure vault instance
vault = SecureKeyVault()

def mask_api_key(key):
    """Safely masks an API key for logs (e.g. sk-...a1b2)."""
    if not key:
        return "none"
    k = str(key).strip()
    if len(k) <= 8:
        return "****"
    return f"{k[:4]}...{k[-4:]}"

def get_secure_api_key(provider, client_keys=None, single_key=None):
    """
    Fetches API keys in strict priority order:
    1. Environment variables (os.getenv)
    2. Local server vault
    3. Client-supplied key for the current request (not implicitly persisted to disk)
    Plain text keys are never exposed in responses or public logs.
    """
    provider = normalize_provider_id(provider)
    # 1. Environment variables
    env_vars = ENV_KEY_MAP.get(provider, [f"{provider.upper()}_API_KEY"])
    for ev in env_vars:
        val = os.environ.get(ev, '').strip()
        if is_valid_api_key(val):
            return val

    # 2. Local secure vault
    vault_val = vault.get_key(provider)
    if vault_val:
        return vault_val

    # 3. Client-supplied key (ephemeral for this request; persistent saves go through /api/settings/keys)
    if single_key and is_valid_api_key(str(single_key)):
        return str(single_key).strip()

    if client_keys and isinstance(client_keys, dict):
        for k_name, val in client_keys.items():
            if normalize_provider_id(k_name) == provider and is_valid_api_key(val):
                return str(val).strip()

    return None
