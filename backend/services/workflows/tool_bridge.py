"""Tool & LLM bridge for executing individual multi-agent workflow steps."""

import re
from typing import Any, Callable, Dict, List, Optional


def _default_llm_call(
    messages: List[Dict[str, str]],
    model_id: Optional[str] = None,
    provider: Optional[str] = None,
    is_cloud: bool = False,
) -> str:
    if is_cloud and model_id:
        from services.llm_service import stream_cloud_provider_chat

        chunks: List[str] = []
        for chunk in stream_cloud_provider_chat(
            model_id,
            messages,
            temperature=0.3,
            provider_hint=provider,
            request_timeout=40,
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

    from services.llm_service import find_llm_model_path, get_or_load_llm, llm_inference_lock

    target = model_id if (model_id and find_llm_model_path(model_id)) else 'gemma-4-e2b-router'
    if not find_llm_model_path(target):
        raise FileNotFoundError(f"No local model '{target}' is installed.")

    with llm_inference_lock:
        llm_obj, load_err = get_or_load_llm(target)
        if llm_obj is None or load_err:
            raise RuntimeError(load_err or f'Failed to load {target}')
        try:
            llm_obj.reset()
        except Exception:
            pass
        res = llm_obj.create_chat_completion(
            messages=messages,
            temperature=0.3,
            max_tokens=700,
            stream=False,
        )
        return str((res.get('choices') or [{}])[0].get('message', {}).get('content') or '')


def _extract_first_url(text: str) -> Optional[str]:
    m = re.search(r'https?://[^\s<>"\')]+', str(text or ''))
    return m.group(0) if m else None


def _run_real_tool(
    tool: str,
    prompt: str,
    tool_args: Dict[str, Any],
    internet_enabled: bool,
) -> Dict[str, Any]:
    """Dispatch a workflow step's tool to Mika AI's local/online services."""
    if tool == 'web_markdown':
        if not internet_enabled:
            raise PermissionError('Offline Mode is active: web_markdown step is blocked.')
        from services.web_markdown_service import scrape_url_to_markdown

        url = str(tool_args.get('url') or _extract_first_url(prompt) or '').strip()
        if not url:
            raise ValueError('web_markdown step requires a URL in the prompt or tool_args.')
        res = scrape_url_to_markdown(url=url, max_chars=12000)
        return {
            'output': f"# {res.get('title', url)}\n\n{res.get('markdown', '')}",
            'sources': [{'url': res.get('final_url') or url, 'title': res.get('title') or url}],
            'media': [],
        }

    if tool == 'knowledge_graph':
        from services.graph_rag_service import graph_rag_service

        ws_id = str(tool_args.get('workspace_id') or '').strip() or None
        res = graph_rag_service.query(query=prompt, workspace_id=ws_id, limit=8)
        sources = [
            {'url': '', 'title': s.get('title') or s.get('file_path') or '', 'file_path': s.get('file_path') or ''}
            for s in (res.get('sources') or [])
        ]
        return {
            'output': res.get('context_markdown') or 'No indexed GraphRAG matches found.',
            'sources': sources,
            'media': [],
        }

    if tool == 'python_sandbox':
        from services.sandbox_service import execute_python_sandbox

        code = str(tool_args.get('code') or prompt or '').strip()
        res = execute_python_sandbox(code=code, timeout=15)
        if res.get('blocked_reason'):
            raise ValueError(f"Sandbox blocked code: {res['blocked_reason']}")
        charts = res.get('charts') or []
        out_parts = []
        if res.get('stdout'):
            out_parts.append(res['stdout'])
        if res.get('stderr'):
            out_parts.append(f"STDERR:\n{res['stderr']}")
        media = [{'type': 'image', 'url': c['url'], 'label': c['filename']} for c in charts]
        return {
            'output': '\n'.join(out_parts) or '(Sandbox execution completed with no stdout)',
            'sources': [],
            'media': media,
        }

    if tool == 'motion_video':
        from services.motion_video_service import motion_video_service

        res = motion_video_service.render_motion_video(
            prompt=prompt,
            theme=str(tool_args.get('theme') or 'midnight'),
            aspect_ratio=str(tool_args.get('aspect_ratio') or '16:9'),
            duration_sec=float(tool_args.get('duration_sec') or 6.0),
        )
        return {
            'output': f"Rendered motion graphics video `{res.get('filename')}` ({res.get('duration_sec')}s).",
            'sources': [],
            'media': [{'type': 'video', 'url': res.get('video_url'), 'label': res.get('filename')}],
        }

    if tool == 'podcast_overview':
        from services.podcast_service import generate_podcast_episode

        ep = generate_podcast_episode(
            source_text=prompt,
            title=tool_args.get('title'),
            style=str(tool_args.get('style') or 'quick_brief'),
            length=str(tool_args.get('length') or 'short'),
        )
        return {
            'output': f"Generated podcast episode \"{ep.get('title')}\" ({ep.get('duration_sec')}s).",
            'sources': [],
            'media': [{'type': 'audio', 'url': ep.get('audio_url'), 'label': ep.get('title')}],
        }

    if tool == 'meeting_notes':
        from services.audio_notes_service import audio_notes_service

        matches = audio_notes_service.search_notes(query=prompt, limit=4)
        if not matches:
            return {'output': 'No saved meeting notes matched.', 'sources': [], 'media': []}
        lines = [f"- {m.get('title')}: {m.get('summary')}" for m in matches]
        return {'output': '\n'.join(lines), 'sources': [], 'media': []}

    raise ValueError(f'Unknown workflow tool: {tool}')


def execute_step_tool_and_llm(
    step: Dict[str, Any],
    rendered_prompt: str,
    internet_enabled: bool = True,
    model_id: Optional[str] = None,
    provider: Optional[str] = None,
    is_cloud: bool = False,
    llm_caller: Optional[Callable[[List[Dict[str, str]]], str]] = None,
    tool_caller: Optional[Callable[[str, str, Dict[str, Any], bool], Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Execute one agent step (either pure LLM reasoning or a tool call)."""
    tool = str(step.get('tool') or 'llm_only')
    role = str(step.get('role') or 'Assistant')
    tool_args = step.get('tool_args') if isinstance(step.get('tool_args'), dict) else {}

    if tool == 'llm_only':
        messages = [
            {
                'role': 'system',
                'content': f'You are a {role} agent in a multi-agent crew. Be concise, accurate, and actionable.',
            },
            {'role': 'user', 'content': rendered_prompt},
        ]
        if llm_caller is not None:
            text = llm_caller(messages)
        else:
            text = _default_llm_call(messages, model_id=model_id, provider=provider, is_cloud=is_cloud)
        return {'output': str(text or '').strip(), 'sources': [], 'media': []}

    if tool_caller is not None:
        return tool_caller(tool, rendered_prompt, tool_args, internet_enabled)

    return _run_real_tool(tool, rendered_prompt, tool_args, internet_enabled)
