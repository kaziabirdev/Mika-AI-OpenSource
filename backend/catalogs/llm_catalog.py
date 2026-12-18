"""
Local LLM catalog specifications (GGUF model definitions).
"""

# =====================================================================
# LOCAL LLM SPECIFICATIONS (GGUF)
# =====================================================================
LLM_SPECS = {
    'phi-4': {
        'name': 'Phi-4 (14B)',
        'repo_id': 'bartowski/phi-4-GGUF',
        'filename': 'phi-4-Q4_K_M.gguf',
        'size_gb': 9.1,
        'min_ram': 16,
        'min_ram_gb': 16,
        'requires_gpu': False,
        'min_vram_gb': 0,
        'is_cloud': False
    },
    'deepseek-r1-distill-qwen-14b': {
        'name': 'DeepSeek-R1-Distill-Qwen 14B',
        'repo_id': 'bartowski/DeepSeek-R1-Distill-Qwen-14B-GGUF',
        'filename': 'DeepSeek-R1-Distill-Qwen-14B-Q4_K_M.gguf',
        'size_gb': 9.0,
        'min_ram': 16,
        'min_ram_gb': 16,
        'requires_gpu': False,
        'min_vram_gb': 0,
        'is_cloud': False
    },
    'deepseek-r1-distill-qwen-7b': {
        'name': 'DeepSeek-R1-Distill-Qwen 7B',
        'repo_id': 'bartowski/DeepSeek-R1-Distill-Qwen-7B-GGUF',
        'filename': 'DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf',
        'size_gb': 4.7,
        'min_ram': 8,
        'min_ram_gb': 8,
        'requires_gpu': False,
        'min_vram_gb': 0,
        'is_cloud': False
    },
    'qwq-32b-preview': {
        'name': 'QwQ-32B-Preview',
        'repo_id': 'bartowski/QwQ-32B-Preview-GGUF',
        'filename': 'QwQ-32B-Preview-Q4_K_M.gguf',
        'size_gb': 19.8,
        'min_ram': 32,
        'min_ram_gb': 32,
        'requires_gpu': True,
        'min_vram_gb': 20,
        'is_cloud': False
    },
    'deepseek-coder-v2': {
        'name': 'DeepSeek-Coder-V2 Lite',
        'repo_id': 'bartowski/DeepSeek-Coder-V2-Lite-Instruct-GGUF',
        'filename': 'DeepSeek-Coder-V2-Lite-Instruct-Q4_K_M.gguf',
        'size_gb': 8.9,
        'min_ram': 16,
        'min_ram_gb': 16,
        'requires_gpu': False,
        'min_vram_gb': 0,
        'is_cloud': False
    },
    'gemma-2-27b': {
        'name': 'Gemma 2 27B',
        'repo_id': 'bartowski/gemma-2-27b-it-GGUF',
        'filename': 'gemma-2-27b-it-Q4_K_M.gguf',
        'size_gb': 16.2,
        'min_ram': 24,
        'min_ram_gb': 24,
        'requires_gpu': True,
        'min_vram_gb': 16,
        'is_cloud': False
    },
    'gemma-4-e2b-router': {
        'name': 'Gemma 4 E2B (Intent Router)',
        'repo_id': 'bartowski/google_gemma-4-E2B-it-GGUF',
        'filename': 'google_gemma-4-E2B-it-Q4_K_M.gguf',
        'size_gb': 3.1,
        'min_ram': 4,
        'min_ram_gb': 4,
        'requires_gpu': False,
        'min_vram_gb': 0,
        'is_cloud': False,
        'is_router_model': True,
        'role': 'router',
    },
    'llama-3.2-1b': {
        'name': 'Llama 3.2 1B (Router)',
        'repo_id': 'bartowski/Llama-3.2-1B-Instruct-GGUF',
        'filename': 'Llama-3.2-1B-Instruct-Q4_K_M.gguf',
        'size_gb': 0.8,
        'min_ram': 4,
        'min_ram_gb': 4,
        'requires_gpu': False,
        'min_vram_gb': 0,
        'is_cloud': False,
        'is_router_model': True
    },
    'gemma-3-4b': {
        'name': 'Gemma 3 4B (Router)',
        'repo_id': 'bartowski/gemma-3-4b-it-GGUF',
        'filename': 'gemma-3-4b-it-Q4_K_M.gguf',
        'size_gb': 2.6,
        'min_ram': 8,
        'min_ram_gb': 8,
        'requires_gpu': False,
        'min_vram_gb': 0,
        'is_cloud': False,
        'is_router_model': True,
        # Gated Google repository on Hugging Face: a read token must be configured.
        'requires_hf_token': True
    },
    'llama-3.2-3b': {
        'name': 'Llama 3.2 3B',
        'repo_id': 'bartowski/Llama-3.2-3B-Instruct-GGUF',
        'filename': 'Llama-3.2-3B-Instruct-Q4_K_M.gguf',
        'size_gb': 2.0,
        'min_ram': 6,
        'min_ram_gb': 6,
        'requires_gpu': False,
        'min_vram_gb': 0,
        'is_cloud': False
    },
    'llama-3.1-8b': {
        'name': 'Meta Llama 3.1 8B',
        'repo_id': 'bartowski/Meta-Llama-3.1-8B-Instruct-GGUF',
        'filename': 'Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf',
        'size_gb': 4.9,
        'min_ram': 8,
        'min_ram_gb': 8,
        'requires_gpu': False,
        'min_vram_gb': 0,
        'is_cloud': False,
        # Gated Meta repository on Hugging Face: a read token must be configured.
        'requires_hf_token': True
    },
    'gemma-2-9b': {
        'name': 'Gemma 2 9B',
        'repo_id': 'bartowski/gemma-2-9b-it-GGUF',
        'filename': 'gemma-2-9b-it-Q4_K_M.gguf',
        'size_gb': 5.4,
        'min_ram': 12,
        'min_ram_gb': 12,
        'requires_gpu': False,
        'min_vram_gb': 0,
        'is_cloud': False
    },
    'mistral-nemo-12b': {
        'name': 'Mistral NeMo 12B',
        'repo_id': 'bartowski/Mistral-Nemo-Instruct-2407-GGUF',
        'filename': 'Mistral-Nemo-Instruct-2407-Q4_K_M.gguf',
        'size_gb': 7.5,
        'min_ram': 16,
        'min_ram_gb': 16,
        'requires_gpu': False,
        'min_vram_gb': 0,
        'is_cloud': False
    },
    'qwen-2.5-14b': {
        'name': 'Qwen 2.5 14B',
        'repo_id': 'bartowski/Qwen2.5-14B-Instruct-GGUF',
        'filename': 'Qwen2.5-14B-Instruct-Q4_K_M.gguf',
        'size_gb': 9.0,
        'min_ram': 16,
        'min_ram_gb': 16,
        'requires_gpu': False,
        'min_vram_gb': 0,
        'is_cloud': False
    },
    'qwen-2.5-32b': {
        'name': 'Qwen 2.5 32B',
        'repo_id': 'bartowski/Qwen2.5-32B-Instruct-GGUF',
        'filename': 'Qwen2.5-32B-Instruct-Q4_K_M.gguf',
        'size_gb': 19.8,
        'min_ram': 32,
        'min_ram_gb': 32,
        'requires_gpu': True,
        'min_vram_gb': 20,
        'is_cloud': False
    },
    'llama-3.3-70b': {
        'name': 'Llama 3.3 70B',
        'repo_id': 'bartowski/Llama-3.3-70B-Instruct-GGUF',
        'filename': 'Llama-3.3-70B-Instruct-Q4_K_M.gguf',
        'size_gb': 42.5,
        'min_ram': 64,
        'min_ram_gb': 64,
        'requires_gpu': True,
        'min_vram_gb': 40,
        'is_cloud': False
    },
    'nemotron-70b': {
        'name': 'Llama Nemotron 70B',
        'repo_id': 'bartowski/Llama-3.1-Nemotron-70B-Instruct-HF-GGUF',
        'filename': 'Llama-3.1-Nemotron-70B-Instruct-HF-Q4_K_M.gguf',
        'size_gb': 42.5,
        'min_ram': 64,
        'min_ram_gb': 64,
        'requires_gpu': True,
        'min_vram_gb': 40,
        'is_cloud': False
    },
    'qwen-2.5-72b': {
        'name': 'Qwen 2.5 72B',
        'repo_id': 'bartowski/Qwen2.5-72B-Instruct-GGUF',
        'filename': 'Qwen2.5-72B-Instruct-Q4_K_M.gguf',
        'size_gb': 44.0,
        'min_ram': 64,
        'min_ram_gb': 64,
        'requires_gpu': True,
        'min_vram_gb': 40,
        'is_cloud': False
    }
}
