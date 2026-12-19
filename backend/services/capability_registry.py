"""Dynamic Capability-Aware Tool Registry for Main-Model-First Agentic Routing.

Inspects actual runtime availability (local image weights, cloud keys, online toggle,
installed sandbox tools, and populated workspaces) and produces a concise tool guide
for the active main model's system prompt.
"""

from typing import Any, Dict, List, Optional

from config import MODEL_REGISTRY


def has_image_generation_capability(api_keys: Optional[Dict[str, Any]] = None) -> bool:
    """Return True only if a valid local image model file or cloud image key exists."""
    keys = api_keys if isinstance(api_keys, dict) else {}
    for k in ('fal', 'replicate', 'openai', 'together'):
        val = keys.get(k)
        if isinstance(val, str) and val.strip():
            return True
    try:
        import services.image_service as image_svc
        all_models = list(MODEL_REGISTRY) + list(image_svc.get_custom_models() or [])
        for m in all_models:
            if image_svc.is_model_downloaded(m):
                return True
    except Exception:
        pass
    return False


def get_runtime_capabilities(
    internet_enabled: bool = True,
    web_search_allowed: bool = True,
    enabled_tools: Optional[Dict[str, Any]] = None,
    api_keys: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Return the dynamically verified list of tools currently available at runtime."""
    tools_cfg = enabled_tools if isinstance(enabled_tools, dict) else {}

    def _enabled(key: str, fallback: str = '', default: bool = True) -> bool:
        if key in tools_cfg:
            return bool(tools_cfg[key])
        if fallback and fallback in tools_cfg:
            return bool(tools_cfg[fallback])
        return default

    caps: List[Dict[str, Any]] = []

    # Charts / graphs / Python Sandbox (always available locally via python_sandbox)
    if _enabled('python_sandbox', default=True):
        caps.append({
            'id': 'python_sandbox',
            'label': 'Python Sandbox & Chart Generator',
            'available': True,
            'description': (
                'Execute Python code for math, statistics, and data visualizations. '
                'Graphs, pie charts, bar charts, line charts, histograms, scatter plots, '
                'diagrams, and data visualizations MUST use python_sandbox or clean inline '
                'SVG/ASCII/Markdown chart output — NEVER image generation.'
            ),
        })

    # Image generation — advertised ONLY when real weights or cloud key exist
    if has_image_generation_capability(api_keys):
        caps.append({
            'id': 'generate_image',
            'label': 'Image Generation (Stable Diffusion / Cloud)',
            'available': True,
            'description': (
                'Generate photographic images, illustrations, or artwork ONLY. '
                'NEVER use for graphs, charts, plots, or data visualizations.'
            ),
        })

    # Online-only capabilities
    if internet_enabled:
        if web_search_allowed and _enabled('web_search', default=True):
            caps.append({
                'id': 'web_search',
                'label': 'Web Search / Deep Research',
                'available': True,
                'description': 'Search the live web for current events, facts, and citations.',
            })
        if _enabled('url_reader', default=True):
            caps.append({
                'id': 'web_crawler',
                'label': 'Web Crawler / URL Reader',
                'available': True,
                'description': 'Extract clean Markdown text from public web URLs.',
            })
        if _enabled('live_browser', 'browser_agent', default=True):
            caps.append({
                'id': 'live_browser',
                'label': 'Live Browser Agent',
                'available': True,
                'description': 'Navigate and interact with live web pages.',
            })

    # Optional local utilities
    if _enabled('exact_math', 'calculator', default=True):
        caps.append({
            'id': 'calculator',
            'label': 'Exact Math Calculator',
            'available': True,
            'description': 'Deterministic arithmetic and formula evaluation.',
        })

    # Workspace-backed tools (only when populated)
    if _enabled('knowledge_graph', default=True):
        try:
            from services.graph_rag_service import graph_rag_service
            if graph_rag_service.list_workspaces():
                caps.append({
                    'id': 'knowledge_graph',
                    'label': 'Knowledge Brain (GraphRAG)',
                    'available': True,
                    'description': 'Search indexed local codebases and uploaded documents.',
                })
        except Exception:
            pass

    if _enabled('sql_analyst', default=True):
        try:
            from services.sql_analyst_service import sql_analyst_service
            if sql_analyst_service.store.count_datasets() > 0:
                caps.append({
                    'id': 'sql_analyst',
                    'label': 'SQL & CSV Analyst',
                    'available': True,
                    'description': 'Query uploaded CSV, TSV, SQLite, or Parquet datasets read-only.',
                })
        except Exception:
            pass

    return caps


def build_capability_system_prompt(
    internet_enabled: bool = True,
    web_search_allowed: bool = True,
    enabled_tools: Optional[Dict[str, Any]] = None,
    api_keys: Optional[Dict[str, Any]] = None,
) -> str:
    """Build a concise, verified capability block for the active main model's system prompt."""
    caps = get_runtime_capabilities(
        internet_enabled=internet_enabled,
        web_search_allowed=web_search_allowed,
        enabled_tools=enabled_tools,
        api_keys=api_keys,
    )
    has_img = any(c['id'] == 'generate_image' for c in caps)

    lines = [
        'Verified Runtime Capabilities:',
    ]
    for c in caps:
        lines.append(f"- {c['label']} (`{c['id']}`): {c['description']}")

    lines.append('Routing Rules:')
    lines.append(
        '- For graphs, pie charts, bar charts, line charts, plots, percentages, or data visualizations, '
        'NEVER suggest or invoke Stable Diffusion/image generation. Provide a clean, accurate visual '
        'representation (e.g., an inline ```svg``` chart or clear visual breakdown table with exact values) '
        'or executable Python/Matplotlib code.'
    )
    if not has_img:
        lines.append(
            '- Image generation (Stable Diffusion) is currently NOT available (no local image weights installed). '
            'Do not claim to generate raster images.'
        )
    if not internet_enabled:
        lines.append(
            '- Offline Mode is active: web_search, web_crawler, deep_research, and live_browser are disabled.'
        )

    return '\n'.join(lines)
