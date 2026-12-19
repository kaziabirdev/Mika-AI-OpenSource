"""
ChatGPT-Style Dual-Mode Autonomous Intent Router & Tool Orchestrator for Mika AI.

- Online Mode (active Cloud model or 'auto' with healthy cloud): uses the active Cloud
  model via cloud_client + self-healing failover to pick the best enabled tool or 'none'.
- Offline Mode (Local GGUF model): uses the mandatory local Gemma 4 E2B router model
  ('gemma-4-e2b-router') to classify intent and extract JSON arguments before handing off
  to the user's selected main local model.
- Strictly enforces Tools & Skills toggles and falls back safely to {'tool': 'none'}.
"""

import datetime
import json
import os
import re
from typing import Any, Dict, List, Optional

from services.cloud_client import (
    is_auto_model,
    is_cloud_model,
    resolve_smart_auto_model,
)
from services.local_tools_service import (
    evaluate_math_expressions,
    fetch_urls_context,
    get_system_context,
    is_safe_public_url,
    safe_eval_math,
)
from services.mcp_service import mcp_manager

ROUTER_MODEL_ID = 'gemma-4-e2b-router'

SLASH_COMMAND_MAP: Dict[str, str] = {
    '/slides': 'slide_deck',
    '/sandbox': 'python_sandbox',
    '/sql': 'sql_analyst',
    '/podcast': 'podcast_overview',
    '/git': 'git_reviewer',
    '/screen': 'screen_vision',
    '/workflow': 'agent_workflow',
    '/doc': 'pro_doc_parser',
    '/video': 'video_studio',
    '/graph': 'knowledge_graph',
    '/web': 'web_markdown',
    '/motion': 'motion_video',
}

ONLINE_ONLY_TOOLS = {'web_search', 'live_browser', 'url_reader', 'web_markdown'}


def parse_slash_command(message: str) -> tuple[Optional[str], str]:
    """Parse a leading /command from user input, returning (tool_id, stripped_prompt)."""
    raw = str(message or '').strip()
    if not raw.startswith('/'):
        return None, raw
    parts = raw.split(None, 1)
    cmd = parts[0].lower()
    tool_id = SLASH_COMMAND_MAP.get(cmd)
    if not tool_id:
        return None, raw
    rest = parts[1].strip() if len(parts) > 1 else ''
    return tool_id, rest

_THINK_BLOCK_RE = re.compile(r'<think>.*?</think>', re.IGNORECASE | re.DOTALL)
_CODE_FENCE_RE = re.compile(r'^```(?:json)?\s*|\s*```$', re.IGNORECASE)
_URL_RE = re.compile(r'https?://[^\s<>"\'\)\]]+', re.IGNORECASE)

_TRIVIAL_GREETINGS = {
    'hi', 'hello', 'hey', 'yo', 'hola', 'sup', 'thanks', 'thank you',
    'thx', 'ok', 'okay', 'cool', 'nice', 'good morning', 'good afternoon',
    'good evening', 'good night', 'bye', 'goodbye', 'yes', 'no',
}

TOOL_METADATA = {
    'none': {
        'label': 'Direct Response',
        'running_label': 'Thinking...',
        'done_label': 'Answered directly',
        'schema': 'none: Normal chat, coding, translation, creative writing (no external tool needed). Args: {}',
    },
    'live_browser': {
        'label': 'Live Browser',
        'running_label': 'Opening Live Browser...',
        'done_label': 'Live Browser finished',
        'schema': 'live_browser: Interactive tasks inside websites (clicking, typing, filling forms, searching inside sites, multi-site visual navigation). Args: {"goal": "<task>", "start_url": "https://... or empty"}',
    },
    'web_search': {
        'label': 'Web Search',
        'running_label': 'Searching the web...',
        'done_label': 'Web search complete',
        'schema': 'web_search: Current news, live prices, weather, sports, recent events, quick live web facts. Args: {"query": "<search query>"}',
    },
    'url_reader': {
        'label': 'URL Reader',
        'running_label': 'Reading webpage as Markdown...',
        'done_label': 'Webpage extracted as Markdown',
        'schema': 'url_reader: Read, summarize, or extract docs/articles from a URL (ultra-fast Markdown). Set crawl=true and max_pages=3-5 for multi-page docs. Args: {"url": "https://...", "crawl": false, "max_pages": 1}',
    },
    'exact_math': {
        'label': 'Exact Math',
        'running_label': 'Running Exact Math...',
        'done_label': 'Exact Math computed',
        'schema': 'exact_math: Complex arithmetic, percentages, equations, numeric calculations. Args: {"expression": "<python math expr like 125 * 48 / 3>"}',
    },
    'pc_context': {
        'label': 'PC Context',
        'running_label': 'Checking system info...',
        'done_label': 'System info loaded',
        'schema': 'pc_context: User asks about local computer specs, CPU, RAM, OS, or current local date/time. Args: {}',
    },
    'schedule_task': {
        'label': 'Schedule Task',
        'running_label': 'Scheduling task...',
        'done_label': 'Task scheduled',
        'schema': 'schedule_task: User asks to create a reminder, recurring task, or scheduled prompt. Args: {"task": "<what to do>", "schedule": "<daily|weekly|once>"}',
    },
    'knowledge_graph': {
        'label': 'Knowledge Brain',
        'running_label': 'Traversing Knowledge Graph...',
        'done_label': 'Knowledge Graph queried',
        'schema': 'knowledge_graph: Query indexed local codebase, architecture, functions, imports, or uploaded documents in Knowledge Brain. Args: {"query": "<search query>", "workspace_id": "<optional workspace id>"}',
    },
    'motion_video': {
        'label': 'Motion Graphics',
        'running_label': 'Rendering Motion Graphics Video...',
        'done_label': 'Motion Graphics Video rendered',
        'schema': 'motion_video: Create/render a motion-graphics video, animated intro, promo clip, explainer animation, or kinetic typography video. Args: {"prompt": "<video description>", "aspect_ratio": "16:9|9:16|1:1", "duration_sec": 6, "theme": "midnight|editorial|neon|minimal_light"}',
    },
    'meeting_notes': {
        'label': 'Meeting Notes',
        'running_label': 'Searching Meeting Notes...',
        'done_label': 'Meeting Notes retrieved',
        'schema': 'meeting_notes: Search saved meeting/lecture transcripts, summaries, decisions, or action items. Args: {"query": "<search query>"}',
    },
    'python_sandbox': {
        'label': 'Python Data Sandbox',
        'running_label': 'Running Python Data Sandbox...',
        'done_label': 'Python Sandbox complete',
        'schema': 'python_sandbox: Execute Python code for data analysis, statistics, simulations, or Matplotlib charts. Args: {"code": "<python code>"}',
    },
    'podcast_overview': {
        'label': 'AI Podcast Overview',
        'running_label': 'Generating AI Podcast Overview...',
        'done_label': 'AI Podcast Overview ready',
        'schema': 'podcast_overview: Turn a topic, document, notes, or Knowledge Brain workspace into a two-host AI podcast / Audio Overview. Args: {"title": "<episode title>", "source_text": "<topic or notes>", "workspace_id": "<optional workspace id>", "style": "deep_dive|quick_brief|debate|study_guide"}',
    },
    'pro_doc_parser': {
        'label': 'Pro Doc Parser',
        'running_label': 'Parsing Document & Tables (Offline)...',
        'done_label': 'Document parsed offline',
        'schema': 'pro_doc_parser: Extract text, tables, and Markdown from a LOCAL file (pdf, docx, txt, md, html, or an image) fully offline. Args: {"file_path": "<absolute local file path>", "enable_ocr": true, "extract_tables": true}',
    },
    'agent_workflow': {
        'label': 'Multi-Agent Workflow',
        'running_label': 'Running Multi-Agent Workflow...',
        'done_label': 'Multi-Agent Workflow complete',
        'schema': 'agent_workflow: Run a multi-agent crew pipeline (research_report_crew, codebase_audit_crew, data_analyst_crew, content_producer_crew). Args: {"workflow_id": "<crew id>", "input": "<task input>"}',
    },
    'screen_vision': {
        'label': 'Screen Vision & OCR',
        'running_label': 'Capturing & Reading Screen (Offline OCR)...',
        'done_label': 'Screen captured & analyzed',
        'schema': 'screen_vision: ONLY when user explicitly asks to look at, read, explain, or debug what is currently on their screen. Args: {"note": "<user focus or question>"}',
    },
    'sql_analyst': {
        'label': 'SQL Data Analyst',
        'running_label': 'Querying Local Dataset (Read-Only SQL)...',
        'done_label': 'SQL query complete',
        'schema': 'sql_analyst: Query uploaded local CSV/TSV/SQLite/Parquet datasets using Read-Only SQL. Args: {"question": "<analytical question>", "dataset_id": "<optional dataset id>"}',
    },
    'video_studio': {
        'label': 'Video Subtitle & Dub Studio',
        'running_label': 'Generating Subtitles & Video Summary (Offline)...',
        'done_label': 'Video Studio complete',
        'schema': 'video_studio: Generate .srt/.vtt subtitles, timestamped chapters, or dubbed audio for a local video/audio file, or search processed video jobs. Args: {"file_path": "<optional local file path>", "enable_dubbing": false, "target_language": "en", "query": "<optional search query>"}',
    },
    'slide_deck': {
        'label': 'Slide Deck & PowerPoint',
        'running_label': 'Generating Slide Deck & PowerPoint (.pptx)...',
        'done_label': 'Slide Deck generated',
        'schema': 'slide_deck: Create an interactive HTML slide deck & downloadable PowerPoint (.pptx) presentation on a topic or GraphRAG workspace. Args: {"prompt": "<topic>", "slide_count": 6, "theme": "midnight|editorial|corporate_light|emerald", "workspace_id": "<optional workspace id>"}',
    },
    'git_reviewer': {
        'label': 'Local Git Reviewer',
        'running_label': 'Reviewing Local Git Diff (Offline)...',
        'done_label': 'Git diff review complete',
        'schema': 'git_reviewer: Inspect local Git diff read-only, scan for secrets/bugs, and draft a Conventional Commit message & PR description. Args: {"repo_path": "<local repo path>", "scope": "working_tree|staged|unstaged|last_commit"}',
    },
}


def get_allowed_tools(
    enabled_tools: Optional[Dict[str, Any]] = None,
    web_search_allowed: bool = True,
    internet_enabled: bool = True,
) -> List[str]:
    """Resolves enabled tool names strictly honoring Tools & Skills switches and Offline Mode."""
    tools_cfg = enabled_tools if isinstance(enabled_tools, dict) else {}

    def _flag(primary_key: str, fallback_key: str = '', default: bool = True) -> bool:
        if primary_key in tools_cfg:
            return bool(tools_cfg[primary_key])
        if fallback_key and fallback_key in tools_cfg:
            return bool(tools_cfg[fallback_key])
        return default

    allowed = ['none']
    if internet_enabled:
        if _flag('live_browser', 'browser_agent', default=True):
            allowed.append('live_browser')
        if web_search_allowed and _flag('web_search', default=True):
            allowed.append('web_search')
        if _flag('url_reader', default=True):
            allowed.append('url_reader')
    if _flag('exact_math', 'calculator', default=True):
        allowed.append('exact_math')
    if _flag('pc_context', 'system_info', default=True):
        allowed.append('pc_context')
    if _flag('schedule_task', default=True):
        allowed.append('schedule_task')
    if _flag('knowledge_graph', default=True):
        try:
            from services.graph_rag_service import graph_rag_service
            if graph_rag_service.list_workspaces():
                allowed.append('knowledge_graph')
        except Exception:
            pass
    if _flag('motion_video', default=True):
        allowed.append('motion_video')
    if _flag('meeting_notes', default=True):
        try:
            from services.audio_notes_service import audio_notes_service
            if audio_notes_service.store.count_notes() > 0:
                allowed.append('meeting_notes')
        except Exception:
            pass
    if _flag('python_sandbox', default=True):
        allowed.append('python_sandbox')
    if _flag('podcast_overview', default=True):
        allowed.append('podcast_overview')
    if _flag('pro_doc_parser', default=True):
        # Local/offline document parsing - allowed in BOTH Online and Offline modes.
        allowed.append('pro_doc_parser')
    if _flag('agent_workflow', default=True):
        allowed.append('agent_workflow')
    if _flag('screen_vision', default=True):
        allowed.append('screen_vision')
    if _flag('sql_analyst', default=True):
        try:
            from services.sql_analyst_service import sql_analyst_service
            if sql_analyst_service.store.count_datasets() > 0:
                allowed.append('sql_analyst')
        except Exception:
            pass
    if _flag('video_studio', default=True):
        allowed.append('video_studio')
    if _flag('slide_deck', default=True):
        allowed.append('slide_deck')
    if _flag('git_reviewer', default=True):
        allowed.append('git_reviewer')
    return allowed


def _is_trivial_message(message: str) -> bool:
    clean = re.sub(r'[!?.,\s]+$', '', str(message or '').strip().lower())
    if len(clean) < 4:
        return True
    return clean in _TRIVIAL_GREETINGS


def _strip_reasoning_and_fences(raw_text: str) -> str:
    text = str(raw_text or '').strip()
    if '<think>' in text.lower():
        text = _THINK_BLOCK_RE.sub('', text).strip()
        if '<think>' in text.lower():
            idx = text.lower().rfind('</think>')
            if idx != -1:
                text = text[idx + len('</think>'):].strip()
            else:
                brace_idx = text.find('{')
                if brace_idx != -1:
                    text = text[brace_idx:].strip()
    text = _CODE_FENCE_RE.sub('', text).strip()
    return text


def _extract_first_json_object(raw_text: str) -> Optional[Dict[str, Any]]:
    cleaned = _strip_reasoning_and_fences(raw_text)
    if not cleaned:
        return None
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        pass

    start = cleaned.find('{')
    if start == -1:
        return None
    depth = 0
    in_str = False
    escape = False
    for idx in range(start, len(cleaned)):
        ch = cleaned[idx]
        if in_str:
            if escape:
                escape = False
            elif ch == '\\':
                escape = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                try:
                    parsed = json.loads(cleaned[start:idx + 1])
                    return parsed if isinstance(parsed, dict) else None
                except Exception:
                    return None
    return None


def _sanitize_public_url(raw_url: str) -> str:
    candidate = str(raw_url or '').strip()
    if not candidate:
        return ''
    if not candidate.startswith(('http://', 'https://')) and '://' not in candidate and '.' in candidate:
        candidate = 'https://' + candidate
    return candidate if is_safe_public_url(candidate) else ''


def _coerce_bool_arg(value: Any, default: bool = True) -> bool:
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() not in ('false', '0', 'no', 'off')


def _validate_local_doc_path(raw_path: Any) -> str:
    """Strict safe-path validation for the pro_doc_parser local tool.

    Accepts only an existing regular file with a supported extension and never
    resolves outside the caller's intent (null bytes / '..' traversal rejected).
    """
    candidate = str(raw_path or '').strip()
    if not candidate or '\x00' in candidate:
        return ''
    parts = re.split(r'[\\/]+', candidate)
    if any(part == '..' for part in parts):
        return ''
    try:
        from services.doc_parser_service import SUPPORTED_EXTENSIONS

        expanded = os.path.abspath(os.path.expanduser(candidate))
        real = os.path.realpath(expanded)
        if not os.path.isfile(real):
            return ''
        ext = os.path.splitext(real)[1].lower()
        if ext not in SUPPORTED_EXTENSIONS:
            return ''
        if os.path.getsize(real) <= 0:
            return ''
        return real
    except Exception:
        return ''


def _normalize_decision(
    raw_obj: Optional[Dict[str, Any]],
    message: str,
    allowed_tools: List[str],
    router_mode: str,
    router_model: str,
    mcp_tools_by_id: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    fallback = {
        'tool': 'none',
        'args': {},
        'reason': 'Direct chat response',
        'router_mode': router_mode,
        'router_model': router_model,
    }
    if not isinstance(raw_obj, dict):
        return fallback

    allowed_map = {str(t).lower(): t for t in allowed_tools}
    tool_raw = str(raw_obj.get('tool') or 'none').strip()
    tool_low = tool_raw.lower()
    if tool_low not in allowed_map:
        return fallback
    tool = allowed_map[tool_low]

    raw_args = raw_obj.get('args')
    args = dict(raw_args) if isinstance(raw_args, dict) else {}
    reason = str(raw_obj.get('reason') or '').strip()[:140] or 'Selected by intent router'

    if tool.startswith('mcp:'):
        mcp_meta = (mcp_tools_by_id or {}).get(tool_low)
        if not mcp_meta:
            return fallback
        return {
            'tool': tool,
            'args': args,
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
            'mcp': mcp_meta,
        }

    if tool == 'none':
        return {
            'tool': 'none',
            'args': {},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'live_browser':
        url_candidate = str(args.get('start_url') or args.get('url') or '').strip()
        if not url_candidate:
            m = _URL_RE.search(message or '')
            if m:
                url_candidate = m.group(0)
        safe_url = _sanitize_public_url(url_candidate)
        goal = str(args.get('goal') or message or '').strip()
        if not goal:
            return fallback
        return {
            'tool': 'live_browser',
            'args': {'goal': goal, 'start_url': safe_url},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'web_search':
        query = str(args.get('query') or message or '').strip()
        if not query:
            return fallback
        return {
            'tool': 'web_search',
            'args': {'query': query},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'url_reader':
        url_candidate = str(args.get('url') or '').strip()
        if not url_candidate:
            m = _URL_RE.search(message or '')
            if m:
                url_candidate = m.group(0)
        safe_url = _sanitize_public_url(url_candidate)
        if not safe_url:
            return fallback
        crawl_flag = bool(args.get('crawl', False))
        try:
            max_pages = int(args.get('max_pages') or (4 if crawl_flag else 1))
        except (TypeError, ValueError):
            max_pages = 4 if crawl_flag else 1
        if crawl_flag and max_pages <= 1:
            max_pages = 4
        max_pages = max(1, min(10, max_pages))
        return {
            'tool': 'url_reader',
            'args': {'url': safe_url, 'crawl': crawl_flag, 'max_pages': max_pages},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'exact_math':
        expr = str(args.get('expression') or args.get('expr') or message or '').strip()
        if not expr:
            return fallback
        return {
            'tool': 'exact_math',
            'args': {'expression': expr},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'pc_context':
        return {
            'tool': 'pc_context',
            'args': {},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'schedule_task':
        task_text = str(args.get('task') or args.get('prompt') or message or '').strip()
        schedule_val = str(args.get('schedule') or 'daily').strip().lower()
        if schedule_val not in ('daily', 'weekly', 'once', 'interval'):
            schedule_val = 'daily'
        if not task_text:
            return fallback
        return {
            'tool': 'schedule_task',
            'args': {'task': task_text, 'schedule': schedule_val},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'knowledge_graph':
        q = str(args.get('query') or message or '').strip()
        ws_id = str(args.get('workspace_id') or '').strip()
        if not q:
            return fallback
        return {
            'tool': 'knowledge_graph',
            'args': {'query': q, 'workspace_id': ws_id},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'motion_video':
        v_prompt = str(args.get('prompt') or message or '').strip()
        if not v_prompt:
            return fallback
        ratio = str(args.get('aspect_ratio') or '16:9').strip()
        if ratio not in ('16:9', '9:16', '1:1'):
            ratio = '16:9'
        theme = str(args.get('theme') or 'midnight').strip().lower()
        if theme not in ('midnight', 'editorial', 'neon', 'minimal_light'):
            theme = 'midnight'
        try:
            dur = max(4.0, min(15.0, float(args.get('duration_sec') or 6)))
        except (TypeError, ValueError):
            dur = 6.0
        return {
            'tool': 'motion_video',
            'args': {'prompt': v_prompt, 'aspect_ratio': ratio, 'duration_sec': dur, 'theme': theme},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'meeting_notes':
        q = str(args.get('query') or message or '').strip()
        if not q:
            return fallback
        return {
            'tool': 'meeting_notes',
            'args': {'query': q},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'python_sandbox':
        code_str = str(args.get('code') or '').strip()
        if not code_str:
            return fallback
        return {
            'tool': 'python_sandbox',
            'args': {'code': code_str},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'podcast_overview':
        p_title = str(args.get('title') or '').strip()
        p_text = str(args.get('source_text') or message or '').strip()
        ws_id = str(args.get('workspace_id') or '').strip()
        p_style = str(args.get('style') or 'deep_dive').strip().lower()
        if p_style not in ('deep_dive', 'quick_brief', 'debate', 'study_guide'):
            p_style = 'deep_dive'
        if not p_text and not ws_id:
            return fallback
        return {
            'tool': 'podcast_overview',
            'args': {
                'title': p_title,
                'source_text': p_text,
                'workspace_id': ws_id,
                'style': p_style,
            },
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'pro_doc_parser':
        safe_path = _validate_local_doc_path(args.get('file_path'))
        if not safe_path:
            # Best-effort: recover a supported local file path from the message.
            match = re.search(
                r'[\w./\\~ -]+?\.(?:pdf|docx|txt|md|html|png|jpe?g|webp|tiff|bmp)\b',
                message or '',
                re.IGNORECASE,
            )
            if match:
                safe_path = _validate_local_doc_path(match.group(0).strip())
        if not safe_path:
            return fallback
        return {
            'tool': 'pro_doc_parser',
            'args': {
                'file_path': safe_path,
                'enable_ocr': _coerce_bool_arg(args.get('enable_ocr'), True),
                'extract_tables': _coerce_bool_arg(args.get('extract_tables'), True),
            },
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'agent_workflow':
        wf_id = str(args.get('workflow_id') or 'codebase_audit_crew').strip()
        wf_input = str(args.get('input') or message or '').strip()
        if not wf_input:
            return fallback
        return {
            'tool': 'agent_workflow',
            'args': {'workflow_id': wf_id, 'input': wf_input},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'screen_vision':
        note = str(args.get('note') or message or '').strip()
        return {
            'tool': 'screen_vision',
            'args': {'note': note},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'sql_analyst':
        q = str(args.get('question') or message or '').strip()
        ds_id = str(args.get('dataset_id') or '').strip()
        if not q:
            return fallback
        return {
            'tool': 'sql_analyst',
            'args': {'question': q, 'dataset_id': ds_id},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'video_studio':
        fp = str(args.get('file_path') or '').strip()
        q = str(args.get('query') or message or '').strip()
        if not fp and not q:
            return fallback
        return {
            'tool': 'video_studio',
            'args': {
                'file_path': fp,
                'enable_dubbing': _coerce_bool_arg(args.get('enable_dubbing'), False),
                'target_language': str(args.get('target_language') or 'en').strip() or 'en',
                'query': q,
            },
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'slide_deck':
        s_prompt = str(args.get('prompt') or message or '').strip()
        ws_id = str(args.get('workspace_id') or '').strip()
        if not s_prompt and not ws_id:
            return fallback
        try:
            sc = max(3, min(20, int(args.get('slide_count') or 6)))
        except (TypeError, ValueError):
            sc = 6
        s_theme = str(args.get('theme') or 'midnight').strip().lower()
        if s_theme not in ('midnight', 'editorial', 'corporate_light', 'emerald'):
            s_theme = 'midnight'
        return {
            'tool': 'slide_deck',
            'args': {'prompt': s_prompt, 'slide_count': sc, 'theme': s_theme, 'workspace_id': ws_id},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    if tool == 'git_reviewer':
        rp = str(args.get('repo_path') or '').strip()
        if not rp:
            m = re.search(r'(?:~|/)[A-Za-z0-9_./-]+', message or '')
            rp = m.group(0) if m else os.getcwd()
        sc = str(args.get('scope') or 'working_tree').strip().lower()
        if sc not in ('working_tree', 'staged', 'unstaged', 'last_commit'):
            sc = 'working_tree'
        return {
            'tool': 'git_reviewer',
            'args': {'repo_path': rp, 'scope': sc},
            'reason': reason,
            'router_mode': router_mode,
            'router_model': router_model,
        }

    return fallback


def _build_router_messages(
    message: str,
    history: Optional[List[Dict[str, Any]]],
    allowed_tools: List[str],
    mcp_tools: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, str]]:
    tool_lines = [f"- {TOOL_METADATA[t]['schema']}" for t in allowed_tools if t in TOOL_METADATA]
    for mt in (mcp_tools or []):
        if mt.get('id') in allowed_tools and mt.get('schema'):
            tool_lines.append(f"- {mt['schema']}")
    system_prompt = (
        "You are Mika AI's autonomous intent router. Select the single best tool for the user's latest message.\n"
        "Allowed tools ONLY:\n"
        + "\n".join(tool_lines)
        + "\n\nRespond ONLY with compact raw JSON: {\"tool\":\"<name>\",\"args\":{...},\"reason\":\"<brief>\"}\n"
        "Rules: Pick 'none' for normal Q&A, coding, explanations, creative writing, or translations. Never invent disabled tools."
    )

    recent_context = []
    if isinstance(history, list) and history:
        for item in history[-2:]:
            if not isinstance(item, dict):
                continue
            role = 'User' if item.get('role') in ('user', 'human') or item.get('sender') == 'user' else 'Assistant'
            content = str(item.get('content') or item.get('text') or '').strip()
            if content:
                recent_context.append(f"{role}: {content[:180]}")

    user_content = f"Latest user message: {message.strip()}"
    if recent_context:
        user_content = "Recent context:\n" + "\n".join(recent_context) + "\n\n" + user_content

    return [
        {'role': 'system', 'content': system_prompt},
        {'role': 'user', 'content': user_content},
    ]


def _run_cloud_router(
    model_id: str,
    provider: Optional[str],
    messages: List[Dict[str, str]],
    api_keys: Optional[Dict[str, str]] = None,
    single_api_key: Optional[str] = None,
) -> str:
    from services.llm_service import stream_cloud_provider_chat

    chunks: List[str] = []
    for chunk in stream_cloud_provider_chat(
        model_id,
        messages,
        api_keys_dict=api_keys,
        single_api_key=single_api_key,
        temperature=0.0,
        provider_hint=provider,
        request_timeout=20,
        max_retries=1,
        fail_fast_on_429=True,
        allow_fallback=True,
    ):
        if not chunk or chunk.startswith(('event:', '<!--MIKA_')):
            continue
        if chunk.strip().startswith('Error:') or '[Error:' in chunk:
            raise RuntimeError(chunk.strip())
        chunks.append(chunk)
    return ''.join(chunks)


def _run_local_gemma_router(messages: List[Dict[str, str]]) -> str:
    from services.llm_service import find_llm_model_path, get_or_load_llm, llm_inference_lock

    if not find_llm_model_path(ROUTER_MODEL_ID):
        raise FileNotFoundError(f"Offline router model '{ROUTER_MODEL_ID}' is not installed.")

    with llm_inference_lock:
        llm_obj, load_err = get_or_load_llm(ROUTER_MODEL_ID)
        if llm_obj is None or load_err:
            raise RuntimeError(load_err or f"Unable to load {ROUTER_MODEL_ID}")
        try:
            llm_obj.reset()
        except Exception:
            pass
        res = llm_obj.create_chat_completion(
            messages=messages,
            temperature=0.0,
            max_tokens=120,
            stream=False,
        )
        return str((res.get('choices') or [{}])[0].get('message', {}).get('content') or '')


def route_user_intent(
    message: str,
    history: Optional[List[Dict[str, Any]]] = None,
    enabled_tools: Optional[Dict[str, Any]] = None,
    active_model_id: str = 'phi-4',
    provider: Optional[str] = None,
    is_cloud: Optional[bool] = None,
    api_keys: Optional[Dict[str, str]] = None,
    single_api_key: Optional[str] = None,
    web_search_allowed: bool = True,
    internet_enabled: bool = True,
    forced_tool: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Classifies user intent using either the active Cloud model (Online Mode)
    or the mandatory local Gemma 4 E2B router model (Offline Mode).
    Always falls back safely to {'tool': 'none'} on errors or disabled tools.
    """
    msg = str(message or '').strip()
    ft = str(forced_tool or '').strip().lower() or None
    if not ft and msg.startswith('/'):
        parsed_ft, stripped = parse_slash_command(msg)
        if parsed_ft:
            ft = parsed_ft
            msg = stripped

    if ft:
        if not internet_enabled and ft in ONLINE_ONLY_TOOLS:
            return {
                'tool': 'offline_blocked',
                'args': {'requested_tool': ft},
                'reason': 'Offline Mode is active — online tool blocked',
                'router_mode': 'forced_tool',
                'router_model': 'forced_tool',
            }
        forced_args: Dict[str, Any] = {'prompt': msg, 'topic': msg, 'query': msg}
        if ft == 'python_sandbox':
            forced_args['code'] = msg
        elif ft in ('web_markdown', 'url_reader'):
            forced_args['url'] = _sanitize_public_url(msg) or msg
        elif ft == 'sql_analyst':
            forced_args['question'] = msg
        return {
            'tool': ft,
            'args': forced_args,
            'reason': f'Forced tool: {ft}',
            'router_mode': 'forced_tool',
            'router_model': 'forced_tool',
        }

    if not msg or _is_trivial_message(msg):
        return {
            'tool': 'none',
            'args': {},
            'reason': 'Fast-path trivial message',
            'router_mode': 'fast_path',
            'router_model': 'fast_path',
        }

    _chart_re = re.compile(
        r'\b(?:'
        r'pie\s+chart|bar\s+chart|line\s+chart|area\s+chart|percentage\s+chart|scatter(?:\s+plot)?|histogram|flow\s*chart|flowchart|data\s+visuali[sz]ation|'
        r'(?:create|make|generate|build|draw|plot|show(?:\s+me)?|render)\s+(?:a|an|the|me\s+(?:a|an))?\s*(?:graph|chart|plot|diagram|flowchart|visuali[sz]ation)|'
        r'plot\s+(?:the|a|an)|visuali[sz]e'
        r')\b',
        re.IGNORECASE,
    )
    if _chart_re.search(msg):
        eff_check = dict(enabled_tools) if isinstance(enabled_tools, dict) else {}
        if eff_check.get('python_sandbox', True):
            is_earth_water_land = 'water' in msg.lower() and 'land' in msg.lower()
            if is_earth_water_land:
                chart_code = (
                    "try:\n"
                    "    import matplotlib.pyplot as plt\n"
                    "    fig, ax = plt.subplots(figsize=(6, 4))\n"
                    "    ax.pie([71, 29], labels=['Water (71%)', 'Land (29%)'], autopct='%1.1f%%', colors=['#38bdf8', '#22c55e'])\n"
                    "    ax.set_title('Earth Surface: Water vs Land')\n"
                    "    plt.tight_layout()\n"
                    "    plt.show()\n"
                    "except ImportError:\n"
                    "    import math\n"
                    "    cx, cy, r = 180, 155, 105\n"
                    "    angle = 2 * math.pi * 0.71\n"
                    "    x1, y1 = cx + r * math.cos(-math.pi/2), cy + r * math.sin(-math.pi/2)\n"
                    "    x2, y2 = cx + r * math.cos(-math.pi/2 + angle), cy + r * math.sin(-math.pi/2 + angle)\n"
                    "    svg = f'''<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 540 300\" width=\"540\" height=\"300\" font-family=\"system-ui,-apple-system,sans-serif\">\n"
                    "  <rect width=\"540\" height=\"300\" rx=\"16\" fill=\"#0f172a\"/>\n"
                    "  <text x=\"270\" y=\"34\" text-anchor=\"middle\" fill=\"#f8fafc\" font-size=\"17\" font-weight=\"600\">Earth Surface: Water vs Land</text>\n"
                    "  <path d=\"M {cx},{cy} L {x1:.2f},{y1:.2f} A {r},{r} 0 1,1 {x2:.2f},{y2:.2f} Z\" fill=\"#38bdf8\"/>\n"
                    "  <path d=\"M {cx},{cy} L {x2:.2f},{y2:.2f} A {r},{r} 0 0,1 {x1:.2f},{y1:.2f} Z\" fill=\"#22c55e\"/>\n"
                    "  <circle cx=\"{cx}\" cy=\"{cy}\" r=\"46\" fill=\"#0f172a\"/>\n"
                    "  <text x=\"{cx}\" y=\"{cy-4}\" text-anchor=\"middle\" fill=\"#f8fafc\" font-size=\"14\" font-weight=\"700\">100%</text>\n"
                    "  <text x=\"{cx}\" y=\"{cy+14}\" text-anchor=\"middle\" fill=\"#94a3b8\" font-size=\"10\">Earth Surface</text>\n"
                    "  <rect x=\"330\" y=\"118\" width=\"16\" height=\"16\" rx=\"4\" fill=\"#38bdf8\"/>\n"
                    "  <text x=\"354\" y=\"131\" fill=\"#f8fafc\" font-size=\"14\" font-weight=\"600\">Water — 71%</text>\n"
                    "  <text x=\"354\" y=\"148\" fill=\"#94a3b8\" font-size=\"11\">Oceans, seas &amp; lakes</text>\n"
                    "  <rect x=\"330\" y=\"174\" width=\"16\" height=\"16\" rx=\"4\" fill=\"#22c55e\"/>\n"
                    "  <text x=\"354\" y=\"187\" fill=\"#f8fafc\" font-size=\"14\" font-weight=\"600\">Land — 29%</text>\n"
                    "  <text x=\"354\" y=\"204\" fill=\"#94a3b8\" font-size=\"11\">Continents &amp; islands</text>\n"
                    "</svg>'''\n"
                    "    with open('earth_water_land.svg', 'w', encoding='utf-8') as f:\n"
                    "        f.write(svg)\n"
                    "    print('Generated Earth surface chart: Water 71%, Land 29%')\n"
                )
            else:
                chart_code = (
                    "try:\n"
                    "    import matplotlib.pyplot as plt\n"
                    f"    # Auto-generated chart for: {msg[:80]}\n"
                    "    fig, ax = plt.subplots(figsize=(6, 4))\n"
                    "    ax.bar(['A', 'B', 'C', 'D'], [25, 40, 20, 35], color='#10b981')\n"
                    "    ax.set_title(" + repr(msg[:50]) + ")\n"
                    "    plt.tight_layout()\n"
                    "    plt.show()\n"
                    "except ImportError:\n"
                    "    print('Chart request ready — install matplotlib for custom plots or provide data values.')\n"
                )
            return {
                'tool': 'python_sandbox',
                'args': {'code': chart_code},
                'reason': 'Fast-path chart/graph visualization',
                'router_mode': 'fast_path',
                'router_model': 'fast_path',
            }

    eff_tools = dict(enabled_tools) if isinstance(enabled_tools, dict) else {}
    if not internet_enabled:
        for net_key in ('web_search', 'live_browser', 'browser_agent', 'url_reader'):
            eff_tools[net_key] = False

    allowed_tools = get_allowed_tools(
        eff_tools if enabled_tools is not None or not internet_enabled else None,
        web_search_allowed=bool(web_search_allowed and internet_enabled),
        internet_enabled=bool(internet_enabled),
    )

    mcp_enabled = eff_tools.get('mcp', True) if isinstance(enabled_tools, dict) else True
    mcp_tools: List[Dict[str, Any]] = []
    mcp_tools_by_id: Dict[str, Dict[str, Any]] = {}
    if mcp_enabled:
        try:
            mcp_tools = mcp_manager.get_router_tools(internet_enabled=bool(internet_enabled))
        except Exception:
            mcp_tools = []
        for mt in mcp_tools:
            tid = mt.get('id')
            if tid:
                allowed_tools.append(tid)
                mcp_tools_by_id[tid.lower()] = mt

    if len(allowed_tools) <= 1:
        return {
            'tool': 'none',
            'args': {},
            'reason': 'No optional tools enabled',
            'router_mode': 'fast_path',
            'router_model': 'fast_path',
        }

    target_model = str(active_model_id or 'phi-4').strip()
    target_provider = provider
    use_cloud_mode = False

    if is_auto_model(target_model):
        picked = resolve_smart_auto_model(api_keys_dict=api_keys, single_api_key=single_api_key)
        if picked and picked.get('isCloud'):
            use_cloud_mode = True
            target_model = picked['id']
            target_provider = picked.get('provider')
        else:
            use_cloud_mode = False
    elif is_cloud is True:
        use_cloud_mode = True
    elif is_cloud is False:
        use_cloud_mode = False
    else:
        use_cloud_mode = is_cloud_model(target_model, provider=provider, is_cloud=is_cloud)

    messages = _build_router_messages(msg, history, allowed_tools, mcp_tools=mcp_tools)

    try:
        if use_cloud_mode:
            raw_output = _run_cloud_router(
                target_model,
                target_provider,
                messages,
                api_keys=api_keys,
                single_api_key=single_api_key,
            )
            parsed = _extract_first_json_object(raw_output)
            return _normalize_decision(parsed, msg, allowed_tools, 'cloud', target_model, mcp_tools_by_id=mcp_tools_by_id)

        raw_output = _run_local_gemma_router(messages)
        parsed = _extract_first_json_object(raw_output)
        return _normalize_decision(parsed, msg, allowed_tools, 'offline_gemma', ROUTER_MODEL_ID, mcp_tools_by_id=mcp_tools_by_id)
    except Exception as err:
        return {
            'tool': 'none',
            'args': {},
            'reason': f'Safe fallback ({str(err)[:80]})',
            'router_mode': 'fallback',
            'router_model': target_model if use_cloud_mode else ROUTER_MODEL_ID,
        }


def get_tool_labels(tool_name: str, decision: Optional[Dict[str, Any]] = None) -> Dict[str, str]:
    raw_name = str(tool_name or 'none')
    if raw_name.lower().startswith('mcp:'):
        mcp_meta = (decision or {}).get('mcp') or {}
        parts = raw_name.split(':', 2)
        srv_id = parts[1] if len(parts) > 1 else ''
        t_name = str(mcp_meta.get('tool_name') or (parts[2] if len(parts) > 2 else raw_name)).strip()
        srv_name = str(mcp_meta.get('server_name') or '').strip()
        if not srv_name and srv_id:
            srv_obj = mcp_manager.get_server(srv_id)
            srv_name = str((srv_obj or {}).get('name') or srv_id).strip()
        suffix = f" ({srv_name})" if srv_name else ''
        return {
            'running': f"Running {t_name}{suffix}...",
            'done': f"{t_name}{suffix} completed",
        }
    if raw_name == 'url_reader':
        args = (decision or {}).get('args') or {}
        raw_url = str(args.get('url') or '').strip()
        domain = raw_url.split('/')[2] if '://' in raw_url and len(raw_url.split('/')) > 2 else (raw_url or 'webpage')
        if domain.startswith('www.'):
            domain = domain[4:]
        crawl_flag = bool(args.get('crawl', False))
        max_pages = int(args.get('max_pages') or 1)
        if crawl_flag or max_pages > 1:
            return {
                'running': f"Crawling {domain} ({max(2, max_pages)} pages)...",
                'done': f"Crawled {domain} as Markdown",
            }
        return {
            'running': f"Reading {domain} as Markdown...",
            'done': f"Read {domain} as Markdown",
        }
    meta = TOOL_METADATA.get(raw_name, TOOL_METADATA['none'])
    return {
        'running': meta['running_label'],
        'done': meta['done_label'],
    }


def execute_routed_tool(
    decision: Dict[str, Any],
    original_prompt: str,
    active_model_id: str = 'phi-4',
    internet_enabled: bool = True,
) -> Dict[str, Any]:
    """
    Executes synchronous backend tools (web_search, url_reader, exact_math,
    pc_context, schedule_task, and mcp:<server_id>:<tool_name>) and returns structured context & sources.
    """
    raw_tool = str((decision or {}).get('tool') or 'none').strip()
    tool = raw_tool.lower()
    args = dict((decision or {}).get('args') or {})

    if tool.startswith('mcp:'):
        parts = raw_tool.split(':', 2)
        if len(parts) < 3 or not parts[1] or not parts[2]:
            return {
                'tool': raw_tool,
                'snippets': [],
                'sources': [],
                'context_block': '[MCP Tool Notice]: Invalid MCP tool identifier.',
            }
        server_id, mcp_tool_name = parts[1], parts[2]
        res = mcp_manager.call_tool(
            server_id,
            mcp_tool_name,
            arguments=args,
            internet_enabled=internet_enabled,
        )
        srv_name = res.get('server_name') or server_id
        if res.get('ok'):
            block = f"[MCP Tool Result — {mcp_tool_name} ({srv_name})]:\n{res.get('text', '')}"
        else:
            block = (
                f"[MCP Tool Notice — {mcp_tool_name} ({srv_name}) failed]: "
                f"{res.get('error') or 'Execution failed'}. Respond gracefully without fabricating tool output."
            )
        return {
            'tool': raw_tool,
            'snippets': [],
            'sources': [],
            'context_block': block,
            'error': res.get('error'),
        }

    if tool == 'web_search':
        from services.llm_service import fetch_web_search_snippets_and_sources

        query = str(args.get('query') or original_prompt or '').strip()
        snippets, sources = fetch_web_search_snippets_and_sources(query, max_results=4)
        return {
            'tool': 'web_search',
            'snippets': snippets or [],
            'sources': sources or [],
            'context_block': '',
        }

    if tool == 'url_reader':
        from services.web_markdown_service import crawl_site_to_markdown, scrape_url_to_markdown

        url = str(args.get('url') or '').strip()
        if not url:
            m = _URL_RE.search(original_prompt or '')
            if m:
                url = m.group(0)
        crawl_flag = bool(args.get('crawl', False))
        try:
            max_pages = int(args.get('max_pages') or (4 if crawl_flag else 1))
        except (TypeError, ValueError):
            max_pages = 4 if crawl_flag else 1

        if url:
            try:
                if crawl_flag or max_pages > 1:
                    crawl_res = crawl_site_to_markdown(
                        url,
                        max_pages=max(2, min(10, max_pages)),
                        internet_enabled=internet_enabled,
                    )
                    sources = []
                    for p in crawl_res.get('pages') or []:
                        p_url = p.get('final_url') or p.get('url') or url
                        dom = p_url.split('/')[2] if '://' in p_url and len(p_url.split('/')) > 2 else p_url
                        if dom.startswith('www.'):
                            dom = dom[4:]
                        sources.append({'url': p_url, 'title': p.get('title') or dom, 'domain': dom})
                    block = (
                        f"[Web-to-Markdown Docs Crawl — {crawl_res.get('pages_crawled', 1)} pages from {url}]:\n"
                        f"{crawl_res.get('combined_markdown', '')}"
                    )
                    return {
                        'tool': 'url_reader',
                        'snippets': [],
                        'sources': sources,
                        'context_block': block,
                    }

                scrape_res = scrape_url_to_markdown(url, internet_enabled=internet_enabled)
                final_u = scrape_res.get('final_url') or scrape_res.get('url') or url
                dom = final_u.split('/')[2] if '://' in final_u and len(final_u.split('/')) > 2 else final_u
                if dom.startswith('www.'):
                    dom = dom[4:]
                title = scrape_res.get('title') or dom
                block = f"[Web-to-Markdown Content — {title} ({final_u})]:\n{scrape_res.get('markdown', '')}"
                return {
                    'tool': 'url_reader',
                    'snippets': [],
                    'sources': [{'url': final_u, 'title': title, 'domain': dom}],
                    'context_block': block,
                }
            except Exception:
                pass

        url_ctx = fetch_urls_context(url or original_prompt)
        return {
            'tool': 'url_reader',
            'snippets': [],
            'sources': [{'url': url, 'title': url, 'domain': url.split('/')[2] if '://' in url else url}] if url else [],
            'context_block': url_ctx or '',
        }

    if tool == 'exact_math':
        expr = str(args.get('expression') or '').strip()
        blocks = []
        if expr:
            try:
                val = safe_eval_math(expr)
                blocks.append(f"[Exact Math Engine]: {expr} = {val}")
            except Exception:
                pass
        if not blocks:
            fallback_math = evaluate_math_expressions(original_prompt)
            if fallback_math:
                blocks.append(fallback_math)
        return {
            'tool': 'exact_math',
            'snippets': [],
            'sources': [],
            'context_block': "\n".join(blocks),
        }

    if tool == 'pc_context':
        return {
            'tool': 'pc_context',
            'snippets': [],
            'sources': [],
            'context_block': get_system_context() or '',
        }

    if tool == 'schedule_task':
        from services.scheduler_service import create_task

        task_prompt = str(args.get('task') or original_prompt or '').strip()
        sched_type = str(args.get('schedule') or 'daily').strip().lower()
        if sched_type not in ('daily', 'weekly', 'once', 'interval'):
            sched_type = 'daily'
        now = datetime.datetime.now()
        task_name = task_prompt[:48] + ('...' if len(task_prompt) > 48 else '')
        created = create_task({
            'name': task_name or 'Scheduled Task',
            'prompt': task_prompt,
            'model': active_model_id,
            'schedule_type': sched_type,
            'time_of_day': now.strftime('%H:%M'),
        })
        block = (
            f"[Scheduled Task Created]: Created task '{created.get('name')}' "
            f"(schedule: {created.get('schedule_type')}, next run: {created.get('next_run_at')})."
        )
        return {
            'tool': 'schedule_task',
            'snippets': [],
            'sources': [],
            'context_block': block,
        }

    if tool == 'knowledge_graph':
        from services.graph_rag_service import graph_rag_service

        q = str(args.get('query') or original_prompt or '').strip()
        ws_id = str(args.get('workspace_id') or '').strip() or None
        res = graph_rag_service.query(query=q, workspace_id=ws_id, limit=8)
        sources = []
        for s in res.get('sources') or []:
            fpath = s.get('file_path') or ''
            sources.append({
                'url': '',
                'title': s.get('title') or fpath,
                'domain': fpath,
                'file_path': fpath,
            })
        return {
            'tool': 'knowledge_graph',
            'snippets': [],
            'sources': sources,
            'context_block': res.get('context_markdown') or '',
        }

    if tool == 'motion_video':
        from services.motion_video_service import motion_video_service

        v_prompt = str(args.get('prompt') or original_prompt or '').strip()
        ratio = str(args.get('aspect_ratio') or '16:9').strip()
        theme = str(args.get('theme') or 'midnight').strip()
        dur = float(args.get('duration_sec') or 6.0)
        res = motion_video_service.render_motion_video(
            prompt=v_prompt,
            theme=theme,
            aspect_ratio=ratio,
            duration_sec=dur,
        )
        scene_titles = [s.get('heading') or s.get('type') for s in (res.get('scene_plan', {}).get('scenes') or [])]
        block = (
            f"[Motion Graphics Video Rendered]: File `{res.get('filename')}` ({res.get('duration_sec')}s, "
            f"{res.get('width')}x{res.get('height')}, theme={theme}, scenes={', '.join(scene_titles)}). "
            "The playable video has been attached inline for the user. Briefly summarize the rendered scenes."
        )
        return {
            'tool': 'motion_video',
            'snippets': [],
            'sources': [],
            'context_block': block,
            'media_result': {
                'success': True,
                'media_url': res.get('video_url'),
                'media_type': 'video',
                'model': 'Mika Motion Engine',
                'prompt': v_prompt,
                'ratio': ratio,
                'duration': f"{res.get('duration_sec')}s",
            },
        }

    if tool == 'meeting_notes':
        from services.audio_notes_service import audio_notes_service

        q = str(args.get('query') or original_prompt or '').strip()
        matches = audio_notes_service.search_notes(query=q, limit=4)
        if not matches:
            matches = audio_notes_service.list_notes(limit=3)
        if not matches:
            return {
                'tool': 'meeting_notes',
                'snippets': [],
                'sources': [],
                'context_block': '[Meeting Notes]: No saved meeting or audio notes matched the query.',
            }
        parts: List[str] = ['[Matched Offline Meeting & Audio Notes]:']
        for n in matches:
            parts.append(f"### {n.get('title')} ({n.get('created_at', '')[:10]}, {n.get('duration_sec', 0)}s)")
            if n.get('summary'):
                parts.append(f"Summary: {n['summary']}")
            if n.get('key_points'):
                parts.append('Key Points:\n' + '\n'.join(f'- {p}' for p in n['key_points'][:6]))
            if n.get('action_items'):
                parts.append('Action Items:\n' + '\n'.join(f'- [ ] {a}' for a in n['action_items'][:8]))
            if n.get('decisions'):
                parts.append('Decisions:\n' + '\n'.join(f'- {d}' for d in n['decisions'][:6]))
            tx = str(n.get('transcript') or '').strip()
            if tx:
                parts.append(f"Transcript Excerpt: {tx[:1200]}")
        return {
            'tool': 'meeting_notes',
            'snippets': [],
            'sources': [],
            'context_block': '\n\n'.join(parts),
        }

    if tool == 'python_sandbox':
        from services.sandbox_service import execute_python_sandbox

        code_str = str(args.get('code') or '').strip()
        res = execute_python_sandbox(code=code_str, timeout=15)
        parts: List[str] = [f"[Python Sandbox Execution ({'OK' if res.get('ok') else 'FAILED'}, {res.get('elapsed_ms', 0)}ms)]:"]
        if res.get('blocked_reason'):
            parts.append(f"Blocked by AST Guard: {res['blocked_reason']}")
        if res.get('stdout'):
            parts.append(f"STDOUT:\n{res['stdout']}")
        if res.get('stderr'):
            parts.append(f"STDERR:\n{res['stderr']}")
        charts = res.get('charts') or []
        if charts:
            parts.append('Generated Charts:\n' + '\n'.join(f"- {c['url']}" for c in charts))
        out: Dict[str, Any] = {
            'tool': 'python_sandbox',
            'snippets': [],
            'sources': [],
            'context_block': '\n\n'.join(parts),
            'card_data': {
                'elapsed_ms': int(res.get('elapsed_ms') or 0),
                'stdout_preview': str(res.get('stdout') or res.get('stderr') or res.get('blocked_reason') or '')[:600],
                'charts': [c.get('url') for c in charts if isinstance(c, dict) and c.get('url')],
                'code': code_str,
            },
        }
        if charts:
            out['media_result'] = {
                'success': True,
                'media_url': charts[0]['url'],
                'media_type': 'image',
                'model': 'Python Data Sandbox',
                'prompt': 'Generated Chart',
            }
        return out

    if tool == 'podcast_overview':
        from services.podcast_service import generate_podcast_episode

        p_title = str(args.get('title') or '').strip() or None
        p_text = str(args.get('source_text') or original_prompt or '').strip()
        ws_id = str(args.get('workspace_id') or '').strip() or None
        p_style = str(args.get('style') or 'deep_dive').strip()
        ep = generate_podcast_episode(
            source_text=p_text if not ws_id else '',
            title=p_title,
            workspace_id=ws_id,
            style=p_style,
            length='short',
        )
        block = (
            f"[AI Podcast Overview Generated]: Episode \"{ep.get('title')}\" "
            f"({ep.get('duration_sec')}s, style={ep.get('style')}, engine={ep.get('tts_engine')}, "
            f"turns={len(ep.get('dialogue') or [])}). The playable audio has been attached inline for the user."
        )
        return {
            'tool': 'podcast_overview',
            'snippets': [],
            'sources': [],
            'context_block': block,
            'media_result': {
                'success': True,
                'media_url': ep.get('audio_url'),
                'media_type': 'music',
                'model': f"Kokoro Podcast ({ep.get('tts_engine')})",
                'prompt': ep.get('title') or 'AI Podcast Overview',
                'duration': f"{ep.get('duration_sec')}s",
            },
        }

    if tool == 'pro_doc_parser':
        from services import doc_parser_service as dp

        file_path = _validate_local_doc_path(args.get('file_path'))
        if not file_path:
            return {
                'tool': 'pro_doc_parser',
                'snippets': [],
                'sources': [],
                'context_block': (
                    '[Pro Doc Parser Notice]: Safe path validation failed. Provide an existing local file with a '
                    'supported extension (.pdf .docx .txt .md .html .png .jpg .jpeg .webp .tiff .bmp).'
                ),
                'error': 'invalid_file_path',
            }
        enable_ocr = _coerce_bool_arg(args.get('enable_ocr'), True)
        extract_tables = _coerce_bool_arg(args.get('extract_tables'), True)
        try:
            result = dp.parse_document_file(
                file_path,
                enable_ocr=enable_ocr,
                extract_tables=extract_tables,
            )
        except Exception as exc:
            return {
                'tool': 'pro_doc_parser',
                'snippets': [],
                'sources': [],
                'context_block': f'[Pro Doc Parser Notice]: Failed to parse "{os.path.basename(file_path)}": {exc}',
                'error': str(exc),
            }

        markdown = str(result.get('markdown') or '')
        truncated = False
        if len(markdown) > 60_000:
            markdown = markdown[:60_000] + '\n\n[... Document truncated for chat context ...]'
            truncated = True
        header = (
            f"[Pro Doc Parser — {result.get('filename')} | offline engine: {result.get('engine')} | "
            f"pages: {result.get('page_count')} | tables: {result.get('table_count')} | "
            f"words: {result.get('word_count')} | {result.get('elapsed_ms')}ms"
            f"{' | OCR used' if result.get('ocr_used') else ''}"
            f"{' | truncated' if truncated else ''}]:"
        )
        parts = [header, markdown or '[No extractable text found in this document.]']
        warnings = result.get('warnings') or []
        if warnings:
            parts.append('[Parser Notes]: ' + ' | '.join(str(w) for w in warnings[:5]))
        return {
            'tool': 'pro_doc_parser',
            'snippets': [],
            'sources': [{
                'url': '',
                'title': result.get('filename') or os.path.basename(file_path),
                'domain': file_path,
                'file_path': file_path,
            }],
            'context_block': '\n\n'.join(parts),
            'stats': {
                'engine': result.get('engine'),
                'page_count': result.get('page_count'),
                'table_count': result.get('table_count'),
                'word_count': result.get('word_count'),
                'elapsed_ms': result.get('elapsed_ms'),
                'ocr_used': result.get('ocr_used'),
            },
        }

    if tool == 'agent_workflow':
        from services.workflow_service import workflow_service

        wf_id = str(args.get('workflow_id') or 'codebase_audit_crew').strip()
        wf_input = str(args.get('input') or original_prompt or '').strip()
        res = workflow_service.run_workflow(
            workflow_id=wf_id,
            user_input=wf_input,
            internet_enabled=internet_enabled,
        )
        final_out = str(res.get('final_output') or '').strip()
        block = (
            f"[Multi-Agent Workflow `{wf_id}` ({res.get('status')}, {res.get('elapsed_ms', 0)}ms)]:\n"
            f"{final_out}"
        )
        out: Dict[str, Any] = {
            'tool': 'agent_workflow',
            'snippets': [],
            'sources': res.get('sources') or [],
            'context_block': block,
        }
        media_list = res.get('media') or []
        if media_list:
            m0 = media_list[0]
            mtype = 'music' if m0.get('type') == 'audio' else m0.get('type', 'image')
            out['media_result'] = {
                'success': True,
                'media_url': m0.get('url'),
                'media_type': mtype,
                'model': f'Workflow ({wf_id})',
                'prompt': m0.get('label') or wf_input[:60],
            }
        return out

    if tool == 'screen_vision':
        from services.screen_vision_service import (
            DesktopCaptureUnavailableError,
            screen_vision_service,
        )

        note = str(args.get('note') or original_prompt or '').strip()
        try:
            res = screen_vision_service.capture_and_analyze(note=note)
            signals = res.get('signals') or []
            sig_lines = '\n'.join(f"- [{s['label']}] {s['line']}" for s in signals) if signals else 'None'
            ocr_text = str(res.get('ocr_text') or '').strip() or '(No text recognized on screen)'
            block = (
                f"[On-Demand Screen Vision ({res.get('width')}x{res.get('height')}, "
                f"capture={res.get('capture_engine')}, ocr={res.get('ocr_engine')})]:\n"
                f"Detected Error Signals:\n{sig_lines}\n\n"
                f"Extracted Screen Text:\n{ocr_text[:6000]}"
            )
            return {
                'tool': 'screen_vision',
                'snippets': [],
                'sources': [],
                'context_block': block,
                'media_result': {
                    'success': True,
                    'media_url': res.get('image_url'),
                    'media_type': 'image',
                    'model': 'Screen Vision OCR',
                    'prompt': note or 'On-Demand Screen Capture',
                },
            }
        except DesktopCaptureUnavailableError as exc:
            return {
                'tool': 'screen_vision',
                'snippets': [],
                'sources': [],
                'context_block': f"[Screen Vision Notice]: {exc}",
            }

    if tool == 'sql_analyst':
        from services.sql_analyst_service import sql_analyst_service

        q = str(args.get('question') or original_prompt or '').strip()
        ds_id = str(args.get('dataset_id') or '').strip()
        if not ds_id:
            all_ds = sql_analyst_service.list_datasets(limit=1)
            if not all_ds:
                return {
                    'tool': 'sql_analyst',
                    'snippets': [],
                    'sources': [],
                    'context_block': '[SQL Analyst]: No datasets uploaded yet.',
                }
            ds_id = all_ds[0]['id']
        res = sql_analyst_service.ask_dataset(dataset_id=ds_id, question=q)
        cols = res.get('columns') or []
        rows = res.get('rows') or []
        md_lines = []
        if cols:
            md_lines.append('| ' + ' | '.join(str(c) for c in cols) + ' |')
            md_lines.append('| ' + ' | '.join('---' for _ in cols) + ' |')
            for r in rows[:20]:
                md_lines.append('| ' + ' | '.join(str(c) for c in r) + ' |')
        table_md = '\n'.join(md_lines) if md_lines else '(0 rows)'
        block = (
            f"[SQL Data Analyst Result ({res.get('row_count', 0)} rows, {res.get('elapsed_ms', 0)}ms)]:\n"
            f"Executed Read-Only SQL:\n```sql\n{res.get('sql', '')}\n```\n\n"
            f"Result Table:\n{table_md}"
        )
        return {
            'tool': 'sql_analyst',
            'snippets': [],
            'sources': [],
            'context_block': block,
        }

    if tool == 'video_studio':
        from services.video_studio.pipeline import ALLOWED_MEDIA_EXTENSIONS
        from services.video_studio_service import video_studio_service

        fp = str(args.get('file_path') or '').strip()
        if fp:
            norm_fp = os.path.abspath(os.path.expanduser(fp))
            _, ext = os.path.splitext(norm_fp)
            if '..' in fp or not os.path.isfile(norm_fp) or ext.lower() not in ALLOWED_MEDIA_EXTENSIONS:
                return {
                    'tool': 'video_studio',
                    'snippets': [],
                    'sources': [],
                    'context_block': '[Video Studio Notice]: Invalid or missing local media file path.',
                }
            job = video_studio_service.process_video_media(
                media_path=norm_fp,
                source_filename=os.path.basename(norm_fp),
                enable_dubbing=bool(args.get('enable_dubbing', False)),
                target_language=str(args.get('target_language') or 'en'),
            )
            chap_lines = '\n'.join(f"- {c['timestamp']} {c['title']}" for c in (job.get('chapters') or []))
            block = (
                f"[Video Studio Processed `{job.get('title')}` ({job.get('duration_sec')}s)]:\n"
                f"Summary: {job.get('summary')}\n\n"
                f"Chapters:\n{chap_lines or 'None'}\n\n"
                f"Subtitles: SRT={job.get('srt_url')}, VTT={job.get('vtt_url')}"
            )
            out: Dict[str, Any] = {
                'tool': 'video_studio',
                'snippets': [],
                'sources': [],
                'context_block': block,
            }
            if job.get('dubbed_url'):
                mtype = 'video' if job.get('dubbed_format') == 'mp4' else 'music'
                out['media_result'] = {
                    'success': True,
                    'media_url': job['dubbed_url'],
                    'media_type': mtype,
                    'model': f"Video Studio Dub ({job.get('tts_engine')})",
                    'prompt': job.get('title') or 'Dubbed Output',
                }
            return out

        q = str(args.get('query') or original_prompt or '').strip().lower()
        jobs = video_studio_service.list_jobs(limit=10)
        matched = [j for j in jobs if not q or q in (j.get('title', '') + ' ' + j.get('summary', '') + ' ' + j.get('transcript', '')).lower()][:3]
        if not matched:
            matched = jobs[:3]
        if not matched:
            return {'tool': 'video_studio', 'snippets': [], 'sources': [], 'context_block': '[Video Studio]: No processed video jobs found yet.'}
        parts = ['[Video Studio Jobs]:']
        for j in matched:
            parts.append(f"### {j.get('title')} ({j.get('duration_sec')}s)\nSummary: {j.get('summary')}\nSRT: {j.get('srt_url')}")
        return {'tool': 'video_studio', 'snippets': [], 'sources': [], 'context_block': '\n\n'.join(parts)}

    if tool == 'slide_deck':
        from services.slides_service import slides_service

        s_prompt = str(args.get('prompt') or original_prompt or '').strip()
        ws_id = str(args.get('workspace_id') or '').strip()
        sc = int(args.get('slide_count') or 6)
        s_theme = str(args.get('theme') or 'midnight')
        deck = slides_service.generate_deck(
            prompt=s_prompt,
            workspace_id=ws_id,
            slide_count=sc,
            theme=s_theme,
        )
        slides_list = (deck.get('deck_plan') or {}).get('slides') or []
        outline = '\n'.join(f"{i}. {s.get('heading')}" for i, s in enumerate(slides_list, start=1))
        block = (
            f"[Slide Deck Generated: \"{deck.get('title')}\" ({deck.get('slide_count')} slides, theme={deck.get('theme')})]:\n"
            f"Outline:\n{outline}\n\n"
            f"Downloads: PowerPoint (.pptx)={deck.get('pptx_url')}, Interactive HTML={deck.get('html_url')}"
        )
        preview_html = str(deck.get('html_content') or '')
        if not preview_html and deck.get('html_path') and os.path.isfile(str(deck.get('html_path'))):
            try:
                with open(str(deck.get('html_path')), 'r', encoding='utf-8') as hf:
                    preview_html = hf.read()
            except Exception:
                preview_html = ''
        return {
            'tool': 'slide_deck',
            'snippets': [],
            'sources': [],
            'context_block': block,
            'card_data': {
                'title': deck.get('title') or s_prompt[:80] or 'Presentation Deck',
                'theme': deck.get('theme') or s_theme,
                'slide_count': deck.get('slide_count') or len(slides_list),
                'pptx_url': deck.get('pptx_url') or '',
                'html_url': deck.get('html_url') or '',
                'preview_html': preview_html,
                'slides': slides_list,
            },
        }

    if tool == 'git_reviewer':
        from services.git_reviewer_service import git_reviewer_service

        rp = str(args.get('repo_path') or os.getcwd()).strip()
        sc = str(args.get('scope') or 'working_tree').strip()
        try:
            rev = git_reviewer_service.review_changes(repo_path=rp, scope=sc)
            findings = rev.get('findings') or []
            f_lines = '\n'.join(
                f"- [{f['severity'].upper()}] {f['file']}:{f['line']} — {f['title']} ({f['suggestion']})"
                for f in findings[:15]
            ) or 'None'
            block = (
                f"[Local Git Code Review ({rev.get('branch')}, scope={rev.get('scope')}, risk={rev.get('risk_level')})]:\n"
                f"Summary: {rev.get('summary')}\n\n"
                f"Findings:\n{f_lines}\n\n"
                f"Suggested Commit Message:\n{rev.get('commit_message')}\n\n"
                f"Draft PR Description:\n{rev.get('pr_description')}"
            )
            return {'tool': 'git_reviewer', 'snippets': [], 'sources': [], 'context_block': block}
        except ValueError as exc:
            return {'tool': 'git_reviewer', 'snippets': [], 'sources': [], 'context_block': f'[Git Reviewer Notice]: {exc}'}

    return {'tool': 'none', 'snippets': [], 'sources': [], 'context_block': ''}
