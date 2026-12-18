"""Build compact, UI-safe inline tool card payloads for <!--MIKA_TOOL_CARD:...-->."""

from typing import Any, Dict, List, Optional

TOOL_TO_STUDIO_ID: Dict[str, str] = {
    'slide_deck': 'slide_deck',
    'sql_analyst': 'sql_analyst',
    'git_reviewer': 'git_reviewer',
    'podcast_overview': 'podcast_studio',
    'video_studio': 'video_studio',
    'python_sandbox': 'artifacts_sandbox',
    'agent_workflow': 'workflows',
    'screen_vision': 'screen_vision',
    'pro_doc_parser': 'doc_parser',
    'knowledge_graph': 'graph_rag',
    'web_markdown': 'web_markdown',
    'url_reader': 'web_markdown',
    'motion_video': 'motion_video',
    'meeting_notes': 'audio_notes',
}


def build_tool_card_payload(
    tool_name: str,
    tool_result: Optional[Dict[str, Any]],
    studio_id: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Convert structured tool execution results into a compact inline card dict."""
    if not tool_name or not isinstance(tool_result, dict):
        return None

    t = str(tool_name).strip().lower()
    resolved_studio = studio_id or TOOL_TO_STUDIO_ID.get(t) or t
    data = tool_result.get('card_data') if isinstance(tool_result.get('card_data'), dict) else tool_result
    mr = tool_result.get('media_result') if isinstance(tool_result.get('media_result'), dict) else {}

    if t == 'slide_deck':
        slides = data.get('slides_preview') or data.get('slides') or []
        slides_preview = [
            {
                'heading': str(s.get('heading') or s.get('title') or f'Slide {idx + 1}')[:80],
                'layout': str(s.get('layout') or 'bullets'),
            }
            for idx, s in enumerate(slides[:3])
            if isinstance(s, dict)
        ]
        return {
            'type': 'slide_deck',
            'studio_id': 'slide_deck',
            'title': str(data.get('title') or mr.get('title') or 'Presentation Deck')[:120],
            'theme': str(data.get('theme') or 'midnight'),
            'slide_count': int(data.get('slide_count') or len(slides) or 0),
            'pptx_url': data.get('pptx_url') or mr.get('pptx_url') or '',
            'html_url': data.get('html_url') or mr.get('html_url') or '',
            'preview_html': str(data.get('preview_html') or '')[:32000],
            'slides_preview': slides_preview,
        }

    if t == 'sql_analyst':
        rows = data.get('rows') or []
        capped_rows = rows[:8] if isinstance(rows, list) else []
        columns = data.get('columns') or []
        return {
            'type': 'sql_analyst',
            'studio_id': 'sql_analyst',
            'sql': str(data.get('sql') or '')[:600],
            'columns': [str(c)[:60] for c in columns[:12]],
            'rows': capped_rows,
            'row_count': int(data.get('row_count') if data.get('row_count') is not None else len(rows)),
            'elapsed_ms': int(data.get('elapsed_ms') or 0),
            'chart_hint': data.get('chart_hint') or None,
        }

    if t == 'git_reviewer':
        findings = data.get('findings_preview') or data.get('findings') or []
        findings_preview: List[Dict[str, Any]] = []
        for f in findings[:4]:
            if isinstance(f, dict):
                findings_preview.append({
                    'severity': str(f.get('severity') or 'info'),
                    'file': str(f.get('file') or ''),
                    'line': f.get('line'),
                    'message': str(f.get('message') or f.get('title') or '')[:140],
                })
        return {
            'type': 'git_reviewer',
            'studio_id': 'git_reviewer',
            'branch': str(data.get('branch') or 'HEAD'),
            'risk_level': str(data.get('risk_level') or 'low').lower(),
            'files_changed': int(data.get('files_changed') or 0),
            'findings_count': int(data.get('findings_count') if data.get('findings_count') is not None else len(findings)),
            'critical_count': int(data.get('critical_count') or 0),
            'commit_message': str(data.get('commit_message') or '')[:400],
            'findings_preview': findings_preview,
        }

    if t == 'podcast_overview':
        return {
            'type': 'podcast_overview',
            'studio_id': 'podcast_studio',
            'title': str(data.get('title') or mr.get('title') or 'AI Podcast Overview')[:120],
            'duration_sec': float(data.get('duration_sec') or mr.get('duration_sec') or 0),
            'audio_url': data.get('audio_url') or mr.get('audio_url') or '',
            'tts_engine': str(data.get('tts_engine') or mr.get('tts_engine') or 'kokoro'),
            'turns_count': int(data.get('turns_count') or 0),
        }

    if t == 'video_studio':
        return {
            'type': 'video_studio',
            'studio_id': 'video_studio',
            'title': str(data.get('title') or mr.get('title') or 'Video Studio Output')[:120],
            'srt_url': data.get('srt_url') or mr.get('srt_url') or '',
            'vtt_url': data.get('vtt_url') or mr.get('vtt_url') or '',
            'dubbed_url': data.get('dubbed_url') or mr.get('dubbed_url') or '',
            'chapters_count': int(data.get('chapters_count') or 0),
        }

    if t == 'python_sandbox':
        charts = data.get('charts') or mr.get('charts') or []
        return {
            'type': 'python_sandbox',
            'studio_id': 'artifacts_sandbox',
            'elapsed_ms': int(data.get('elapsed_ms') or 0),
            'stdout_preview': str(data.get('stdout_preview') or data.get('stdout') or '')[:600],
            'charts': list(charts)[:6],
            'code': str(data.get('code') or '')[:8000],
        }

    if t in ('agent_workflow', 'screen_vision', 'pro_doc_parser', 'knowledge_graph', 'web_markdown', 'url_reader', 'motion_video', 'meeting_notes'):
        return {
            'type': t,
            'studio_id': resolved_studio,
            'title': str(data.get('title') or mr.get('title') or t.replace('_', ' ').title())[:120],
            'summary': str(data.get('summary') or '')[:240],
            'stats': data.get('stats') if isinstance(data.get('stats'), dict) else {},
            'preview_url': data.get('preview_url') or mr.get('video_url') or mr.get('url') or '',
            'download_url': data.get('download_url') or mr.get('download_url') or '',
        }

    return None
