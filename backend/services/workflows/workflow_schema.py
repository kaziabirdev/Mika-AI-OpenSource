"""Workflow schema validation, starter crew templates, and prompt interpolation."""

import re
import uuid
from typing import Any, Dict, List, Optional

ALLOWED_STEP_TOOLS = frozenset({
    'llm_only',
    'web_markdown',
    'knowledge_graph',
    'python_sandbox',
    'motion_video',
    'podcast_overview',
    'meeting_notes',
})

MAX_WORKFLOW_STEPS = 8

STARTER_WORKFLOWS: List[Dict[str, Any]] = [
    {
        'id': 'research_report_crew',
        'name': 'Deep Research & Report Crew',
        'description': 'Fetches web content, synthesizes verified facts, and writes an executive report.',
        'is_template': True,
        'offline_capable': False,
        'steps': [
            {
                'id': 'step_1',
                'name': 'Web Researcher',
                'role': 'Researcher',
                'tool': 'web_markdown',
                'prompt_template': 'Research and extract key facts for: {{input}}',
                'tool_args': {},
            },
            {
                'id': 'step_2',
                'name': 'Fact Synthesizer',
                'role': 'Analyst',
                'tool': 'llm_only',
                'prompt_template': (
                    'Analyze the research below for "{{input}}" and extract structured key findings, '
                    'trade-offs, and evidence:\n\n{{prev_output}}'
                ),
                'tool_args': {},
            },
            {
                'id': 'step_3',
                'name': 'Executive Writer',
                'role': 'Writer',
                'tool': 'llm_only',
                'prompt_template': (
                    'Write a crisp, well-structured executive report on "{{input}}" based on:\n\n{{prev_output}}'
                ),
                'tool_args': {},
            },
        ],
    },
    {
        'id': 'codebase_audit_crew',
        'name': 'Codebase Architecture & Audit Crew',
        'description': 'Explores local Knowledge Brain symbols, reviews modularity/security, and drafts an action plan (100% offline).',
        'is_template': True,
        'offline_capable': True,
        'steps': [
            {
                'id': 'step_1',
                'name': 'Graph Explorer',
                'role': 'Explorer',
                'tool': 'knowledge_graph',
                'prompt_template': '{{input}}',
                'tool_args': {},
            },
            {
                'id': 'step_2',
                'name': 'Architecture & Security Reviewer',
                'role': 'Analyst',
                'tool': 'llm_only',
                'prompt_template': (
                    'Review the codebase context below for "{{input}}". Identify coupling, modularity risks, '
                    'and security considerations:\n\n{{prev_output}}'
                ),
                'tool_args': {},
            },
            {
                'id': 'step_3',
                'name': 'Action Plan Writer',
                'role': 'Writer',
                'tool': 'llm_only',
                'prompt_template': (
                    'Create a prioritized step-by-step engineering action plan for "{{input}}" based on:\n\n{{prev_output}}'
                ),
                'tool_args': {},
            },
        ],
    },
    {
        'id': 'data_analyst_crew',
        'name': 'Data Analysis & Chart Crew',
        'description': 'Executes Python analysis in the AST-guarded sandbox and interprets insights (100% offline).',
        'is_template': True,
        'offline_capable': True,
        'steps': [
            {
                'id': 'step_1',
                'name': 'Sandbox Analyst',
                'role': 'Analyst',
                'tool': 'python_sandbox',
                'prompt_template': '{{input}}',
                'tool_args': {},
            },
            {
                'id': 'step_2',
                'name': 'Insights Interpreter',
                'role': 'Writer',
                'tool': 'llm_only',
                'prompt_template': (
                    'Summarize the Python sandbox results and statistical takeaways for "{{input}}":\n\n{{prev_output}}'
                ),
                'tool_args': {},
            },
        ],
    },
    {
        'id': 'content_producer_crew',
        'name': 'Topic-to-Podcast & Motion Crew',
        'description': 'Plans a brief, produces a two-host AI podcast episode, and renders a promo motion video (100% offline).',
        'is_template': True,
        'offline_capable': True,
        'steps': [
            {
                'id': 'step_1',
                'name': 'Script Planner',
                'role': 'Writer',
                'tool': 'llm_only',
                'prompt_template': (
                    'Write a concise 4-bullet creative brief and key talking points for: {{input}}'
                ),
                'tool_args': {},
            },
            {
                'id': 'step_2',
                'name': 'Audio Producer',
                'role': 'Producer',
                'tool': 'podcast_overview',
                'prompt_template': '{{prev_output}}',
                'tool_args': {'style': 'quick_brief'},
            },
            {
                'id': 'step_3',
                'name': 'Visual Motion Producer',
                'role': 'Producer',
                'tool': 'motion_video',
                'prompt_template': '{{input}} — {{step_1}}',
                'tool_args': {'theme': 'midnight', 'aspect_ratio': '16:9', 'duration_sec': 6},
            },
        ],
    },
]


def get_starter_workflow(workflow_id: str) -> Optional[Dict[str, Any]]:
    for wf in STARTER_WORKFLOWS:
        if wf['id'] == workflow_id:
            return dict(wf)
    return None


def validate_workflow_payload(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Validate and normalize a custom multi-agent workflow definition."""
    if not isinstance(payload, dict):
        raise ValueError('Workflow payload must be a JSON object.')

    name = str(payload.get('name') or '').strip()
    if not name:
        raise ValueError('Workflow name is required.')
    if len(name) > 100:
        raise ValueError('Workflow name must be 100 characters or fewer.')

    raw_steps = payload.get('steps')
    if not isinstance(raw_steps, list) or len(raw_steps) == 0:
        raise ValueError('Workflow must include between 1 and 8 steps.')
    if len(raw_steps) > MAX_WORKFLOW_STEPS:
        raise ValueError(f'Workflow cannot exceed {MAX_WORKFLOW_STEPS} steps.')

    wf_id = str(payload.get('id') or '').strip()
    if not wf_id:
        slug = re.sub(r'[^a-z0-9]+', '_', name.lower()).strip('_')[:32] or 'crew'
        wf_id = f'{slug}_{uuid.uuid4().hex[:6]}'
    elif not re.match(r'^[A-Za-z0-9_-]{2,64}$', wf_id):
        raise ValueError('Workflow id must contain only letters, numbers, "_" or "-".')

    normalized_steps: List[Dict[str, Any]] = []
    for idx, raw in enumerate(raw_steps, start=1):
        if not isinstance(raw, dict):
            raise ValueError(f'Step {idx} must be an object.')
        step_name = str(raw.get('name') or f'Agent {idx}').strip()[:80]
        role = str(raw.get('role') or 'Assistant').strip()[:40]
        tool = str(raw.get('tool') or 'llm_only').strip()
        if tool not in ALLOWED_STEP_TOOLS:
            raise ValueError(f'Step {idx} uses unsupported tool "{tool}".')
        prompt_template = str(raw.get('prompt_template') or '{{input}}').strip()
        if not prompt_template:
            raise ValueError(f'Step {idx} prompt_template cannot be empty.')
        tool_args = raw.get('tool_args') if isinstance(raw.get('tool_args'), dict) else {}
        normalized_steps.append({
            'id': str(raw.get('id') or f'step_{idx}').strip(),
            'name': step_name,
            'role': role,
            'tool': tool,
            'prompt_template': prompt_template,
            'tool_args': tool_args,
        })

    return {
        'id': wf_id,
        'name': name,
        'description': str(payload.get('description') or '').strip()[:300],
        'is_template': False,
        'offline_capable': all(s['tool'] != 'web_markdown' for s in normalized_steps),
        'steps': normalized_steps,
    }


def render_step_prompt(
    template: str,
    user_input: str,
    step_outputs: Dict[str, str],
    prev_output: str = '',
) -> str:
    """Safely interpolate {{input}}, {{prev_output}}, and {{step_N}} placeholders."""
    rendered = str(template or '{{input}}')
    rendered = rendered.replace('{{input}}', str(user_input or ''))
    rendered = rendered.replace('{{prev_output}}', str(prev_output or ''))
    for k, v in (step_outputs or {}).items():
        rendered = rendered.replace(f'{{{{{k}}}}}', str(v or ''))
    # Also replace numbered keys if step_outputs uses 1-based keys like 'step_1'
    return rendered.strip()
