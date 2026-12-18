"""Combine static diff findings with LLM or deterministic offline review synthesis."""

import json
import re
from typing import Any, Callable, Dict, List, Optional

from .static_scanner import scan_diff_findings

_THINK_RE = re.compile(r'<think>.*?</think>', re.DOTALL | re.IGNORECASE)
_FENCE_RE = re.compile(r'^```(?:json)?\s*|\s*```$', re.IGNORECASE)


def _infer_commit_prefix(files: List[Dict[str, Any]], findings: List[Dict[str, Any]]) -> str:
    paths = [str(f.get('path') or '').lower() for f in files]
    if paths and all('test' in p for p in paths):
        return 'test'
    if paths and all(p.endswith(('.md', '.rst', '.txt')) or 'docs/' in p for p in paths):
        return 'docs'
    if any(f.get('category') in ('security', 'secrets') for f in findings):
        return 'fix'
    if any(f.get('status') == 'A' for f in files):
        return 'feat'
    return 'refactor'


def _deterministic_synthesis(inspect_data: Dict[str, Any], scan_res: Dict[str, Any]) -> Dict[str, Any]:
    files = inspect_data.get('files') or []
    findings = scan_res.get('findings') or []
    risk = scan_res.get('risk_level', 'low')
    f_count = inspect_data.get('files_changed', len(files))
    ins = inspect_data.get('insertions', 0)
    dels = inspect_data.get('deletions', 0)
    branch = inspect_data.get('branch', 'HEAD')

    if risk == 'high':
        approval = 'request_changes'
    elif risk == 'medium':
        approval = 'comment'
    else:
        approval = 'approve'

    prefix = _infer_commit_prefix(files, findings)
    top_names = ', '.join(f['path'].split('/')[-1] for f in files[:3]) or 'repository files'
    commit_msg = f'{prefix}: update {top_names}'
    if len(commit_msg) > 72:
        commit_msg = commit_msg[:69].rstrip() + '...'

    crit_cnt = sum(1 for f in findings if f['severity'] == 'critical')
    warn_cnt = sum(1 for f in findings if f['severity'] == 'warning')
    summary = (
        f'Reviewed {f_count} changed file(s) (+{ins}/-{dels}) on branch `{branch}`. '
        f'Static scan detected {crit_cnt} critical and {warn_cnt} warning finding(s); overall risk is {risk}.'
    )

    file_bullets = '\n'.join(
        f"- `{f['path']}` ({f['status']}, +{f['insertions']}/-{f['deletions']})"
        for f in files[:15]
    ) or '- No changed files detected.'

    pr_desc = (
        f'## Summary\n{summary}\n\n'
        f'## Changed Files\n{file_bullets}\n\n'
        f'## Review Checklist\n'
        f'- [{"x" if crit_cnt == 0 else " "}] No hardcoded secrets or credentials\n'
        f'- [{"x" if warn_cnt == 0 else " "}] No high-risk security smells\n'
        f'- [ ] Tests verified locally'
    )

    return {
        'risk_level': risk,
        'approval_recommendation': approval,
        'summary': summary,
        'findings': findings,
        'commit_message': commit_msg,
        'pr_description': pr_desc,
    }


def _default_llm_review_call(
    messages: List[Dict[str, str]],
    model_id: Optional[str],
    provider: Optional[str],
    is_cloud: bool,
) -> str:
    if is_cloud and model_id:
        from services.llm_service import stream_cloud_provider_chat

        chunks = [
            c for c in stream_cloud_provider_chat(
                model_id, messages, temperature=0.2, provider_hint=provider,
                request_timeout=30, max_retries=1, fail_fast_on_429=True, allow_fallback=True,
            )
            if c and not c.startswith(('event:', '<!--MIKA_'))
        ]
        return ''.join(chunks)

    from services.llm_service import find_llm_model_path, get_or_load_llm, llm_inference_lock

    target = model_id if (model_id and find_llm_model_path(model_id)) else 'gemma-4-e2b-router'
    if not find_llm_model_path(target):
        raise FileNotFoundError('No local review model available.')

    with llm_inference_lock:
        llm_obj, load_err = get_or_load_llm(target)
        if llm_obj is None or load_err:
            raise RuntimeError(load_err or f'Failed to load {target}')
        try:
            llm_obj.reset()
        except Exception:
            pass
        res = llm_obj.create_chat_completion(
            messages=messages, temperature=0.2, max_tokens=500, stream=False,
        )
        return str((res.get('choices') or [{}])[0].get('message', {}).get('content') or '')


def synthesize_git_review(
    inspect_data: Dict[str, Any],
    model_id: Optional[str] = None,
    provider: Optional[str] = None,
    is_cloud: bool = False,
    llm_fn: Optional[Callable[[List[Dict[str, str]]], str]] = None,
) -> Dict[str, Any]:
    """Run static scan and synthesize code review, commit message, and PR description."""
    scan_res = scan_diff_findings(inspect_data.get('diff_text') or '')
    fallback = _deterministic_synthesis(inspect_data, scan_res)

    if llm_fn is None and not model_id:
        return fallback
    if not (inspect_data.get('diff_text') or '').strip():
        return fallback

    static_summary = '\n'.join(
        f"- [{f['severity']}] {f['file']}:{f['line']} {f['title']}"
        for f in (scan_res.get('findings') or [])[:15]
    ) or 'None'

    messages = [
        {
            'role': 'system',
            'content': (
                'You are a senior code reviewer. Return ONLY valid JSON with keys: '
                '"approval_recommendation" ("approve"|"comment"|"request_changes"), '
                '"summary" (2-3 sentences), "commit_message" (Conventional Commit <=72 chars), '
                '"pr_description" (concise markdown).'
            ),
        },
        {
            'role': 'user',
            'content': (
                f"Branch: {inspect_data.get('branch')}\n"
                f"Static Findings:\n{static_summary}\n\n"
                f"Diff:\n{(inspect_data.get('diff_text') or '')[:9000]}"
            ),
        },
    ]

    try:
        if llm_fn is not None:
            raw = llm_fn(messages)
        else:
            raw = _default_llm_review_call(messages, model_id, provider, is_cloud)

        cleaned = _THINK_RE.sub('', str(raw or '')).strip()
        cleaned = _FENCE_RE.sub('', cleaned).strip()
        s_idx, e_idx = cleaned.find('{'), cleaned.rfind('}')
        if s_idx != -1 and e_idx > s_idx:
            parsed = json.loads(cleaned[s_idx:e_idx + 1])
            if isinstance(parsed, dict) and str(parsed.get('summary') or '').strip():
                rec = str(parsed.get('approval_recommendation') or fallback['approval_recommendation']).strip().lower()
                if rec not in ('approve', 'comment', 'request_changes'):
                    rec = fallback['approval_recommendation']
                return {
                    'risk_level': fallback['risk_level'],
                    'approval_recommendation': rec,
                    'summary': str(parsed['summary']).strip(),
                    'findings': fallback['findings'],
                    'commit_message': str(parsed.get('commit_message') or fallback['commit_message']).strip()[:100],
                    'pr_description': str(parsed.get('pr_description') or fallback['pr_description']).strip(),
                }
    except Exception:
        pass

    return fallback
