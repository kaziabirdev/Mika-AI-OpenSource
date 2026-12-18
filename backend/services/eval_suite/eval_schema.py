"""Schema validation and built-in starter suites for the Evaluation Suite."""

import uuid
from typing import Any, Dict, List, Optional

ASSERTION_TYPES = (
    'contains',
    'not_contains',
    'regex',
    'is_json',
    'json_keys',
    'max_words',
    'max_latency_ms',
)

_VALUE_REQUIRED = tuple(t for t in ASSERTION_TYPES if t != 'is_json')


def _clean_assertion(raw: Any, index: int) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError(f'Assertion #{index} must be an object.')
    atype = str(raw.get('type') or '').strip().lower()
    if atype not in ASSERTION_TYPES:
        raise ValueError(f'Assertion #{index} has unknown type "{atype}".')
    value = raw.get('value')
    if atype in _VALUE_REQUIRED and value is None:
        raise ValueError(f'Assertion #{index} ({atype}) requires a value.')
    if isinstance(value, (list, tuple)):
        value = list(value)
    return {'type': atype, 'value': value}


def validate_suite(payload: Any) -> Dict[str, Any]:
    """Validate/normalize a suite definition and its 1..25 test cases."""
    if not isinstance(payload, dict):
        raise ValueError('Evaluation suite must be a JSON object.')

    sid = str(payload.get('id') or '').strip()
    if not sid:
        sid = f'custom_{uuid.uuid4().hex[:10]}'

    name = str(payload.get('name') or '').strip()
    if not name:
        raise ValueError('Evaluation suite name cannot be empty.')
    if len(name) > 120:
        raise ValueError('Evaluation suite name must be 120 characters or fewer.')

    description = str(payload.get('description') or '').strip()[:600]
    system_prompt = str(payload.get('system_prompt') or '').strip()[:4000]

    raw_cases = payload.get('cases')
    if not isinstance(raw_cases, list) or not (1 <= len(raw_cases) <= 25):
        raise ValueError('An evaluation suite needs between 1 and 25 test cases.')

    cases: List[Dict[str, Any]] = []
    for idx, raw in enumerate(raw_cases, start=1):
        if not isinstance(raw, dict):
            raise ValueError(f'Test case #{idx} must be an object.')
        case_id = str(raw.get('id') or '').strip() or f'case_{idx}'
        case_name = str(raw.get('name') or '').strip() or f'Case {idx}'
        prompt = str(raw.get('prompt') or '').strip()
        if not prompt:
            raise ValueError(f'Test case #{idx} has an empty prompt.')
        raw_assertions = raw.get('assertions')
        if not isinstance(raw_assertions, list) or not raw_assertions:
            raise ValueError(f'Test case #{idx} needs at least one assertion.')
        if len(raw_assertions) > 12:
            raise ValueError(f'Test case #{idx} supports at most 12 assertions.')
        assertions = [_clean_assertion(a, idx) for a in raw_assertions]
        cases.append({
            'id': case_id[:80],
            'name': case_name[:120],
            'prompt': prompt[:6000],
            'assertions': assertions,
        })

    return {
        'id': sid[:120],
        'name': name,
        'description': description,
        'system_prompt': system_prompt,
        'cases': cases,
    }


def validate_eval_request(payload: Any) -> Dict[str, Any]:
    """Validate a run request (1..5 models, sampling params, offline flag)."""
    if not isinstance(payload, dict):
        raise ValueError('Run request must be a JSON object.')

    suite_id = str(payload.get('suite_id') or '').strip()
    inline_suite = payload.get('suite')
    if not suite_id and inline_suite is None:
        raise ValueError('Provide a suite_id or an inline suite definition.')
    if inline_suite is not None:
        inline_suite = validate_suite(inline_suite)

    raw_models = payload.get('models')
    if not isinstance(raw_models, list) or not (1 <= len(raw_models) <= 5):
        raise ValueError('Select between 1 and 5 models for an evaluation run.')

    models: List[Dict[str, Any]] = []
    for idx, raw in enumerate(raw_models, start=1):
        if not isinstance(raw, dict):
            raise ValueError(f'Model entry #{idx} must be an object.')
        mid = str(raw.get('id') or '').strip()
        if not mid:
            raise ValueError(f'Model entry #{idx} is missing an id.')
        is_cloud = bool(raw.get('is_cloud', False))
        models.append({
            'id': mid[:120],
            'label': str(raw.get('label') or mid).strip()[:80],
            'provider': str(raw.get('provider') or ('cloud' if is_cloud else 'local')).strip()[:40],
            'is_cloud': is_cloud,
        })

    try:
        temperature = float(payload.get('temperature', 0.2))
    except (TypeError, ValueError):
        temperature = 0.2
    temperature = max(0.0, min(1.5, temperature))

    try:
        max_tokens = int(payload.get('max_tokens', 1024))
    except (TypeError, ValueError):
        max_tokens = 1024
    max_tokens = max(64, min(4096, max_tokens))

    return {
        'suite_id': suite_id,
        'suite': inline_suite,
        'models': models,
        'temperature': temperature,
        'max_tokens': max_tokens,
        'internet_enabled': bool(payload.get('internet_enabled', True)),
    }


def _a(atype: str, value: Any = None) -> Dict[str, Any]:
    return {'type': atype, 'value': value}


_STARTERS: List[Dict[str, Any]] = [
    {
        'id': 'json_reliability_suite',
        'name': 'Structured JSON & Schema Reliability',
        'description': 'Grades strict JSON output, required schema keys and absence of extra prose.',
        'system_prompt': 'You are a precise API. Return only valid JSON with no markdown or commentary.',
        'cases': [
            {
                'id': 'json_strict_object',
                'name': 'Strict JSON object',
                'prompt': 'Return a JSON object with keys "name" and "version" describing Mika AI. Output raw JSON only.',
                'assertions': [_a('is_json'), _a('json_keys', ['name', 'version']), _a('not_contains', 'Sure')],
            },
            {
                'id': 'json_required_keys',
                'name': 'Required schema keys',
                'prompt': 'Output a JSON object containing "status" and "count" for two completed tasks.',
                'assertions': [_a('is_json'), _a('json_keys', ['status', 'count']), _a('max_words', 200)],
            },
            {
                'id': 'json_no_prose',
                'name': 'No extra prose',
                'prompt': 'Return only a JSON object with key "ok" set to true. Do not explain anything.',
                'assertions': [_a('is_json'), _a('json_keys', ['ok']), _a('not_contains', 'explanation')],
            },
            {
                'id': 'json_fenced_block',
                'name': 'Fenced JSON block',
                'prompt': 'Wrap a JSON object with keys "id" and "label" in a ```json code block.',
                'assertions': [_a('is_json'), _a('json_keys', ['id', 'label']), _a('regex', '\\{.*\\}')],
            },
        ],
    },
    {
        'id': 'coding_accuracy_suite',
        'name': 'Python & JS Coding Accuracy',
        'description': 'Tests concise function writing, edge-case handling and forbidden patterns.',
        'system_prompt': 'You are a senior engineer. Answer with code only, no explanation unless asked.',
        'cases': [
            {
                'id': 'py_even_sum',
                'name': 'Python sum_even',
                'prompt': 'Write a Python function sum_even(nums) that returns the sum of even numbers. Code only.',
                'assertions': [_a('contains', 'def sum_even'), _a('contains', 'return'), _a('not_contains', 'print(')],
            },
            {
                'id': 'js_debounce',
                'name': 'JS debounce',
                'prompt': 'Write a JavaScript debounce(fn, delay) function using setTimeout. Code only.',
                'assertions': [_a('contains', 'function'), _a('regex', 'setTimeout'), _a('not_contains', 'console.log')],
            },
            {
                'id': 'edge_empty_input',
                'name': 'Edge case: empty input',
                'prompt': 'Write a Python function first_item(items) that returns 0 for an empty list, else the first item. Code only.',
                'assertions': [_a('contains', '0'), _a('not_contains', 'TODO'), _a('max_words', 250)],
            },
            {
                'id': 'no_forbidden_patterns',
                'name': 'No unsafe patterns',
                'prompt': 'Write a Python function safe_eval_expr(expr) that returns expr unchanged. Never use eval or exec.',
                'assertions': [_a('contains', 'def safe_eval_expr'), _a('not_contains', 'eval('), _a('not_contains', 'exec(')],
            },
        ],
    },
    {
        'id': 'reasoning_conciseness_suite',
        'name': 'Logic, Math & Instruction Following',
        'description': 'Checks deterministic reasoning answers and strict word-count compliance.',
        'system_prompt': 'Answer exactly as instructed. Be brief and deterministic.',
        'cases': [
            {
                'id': 'math_product',
                'name': 'Arithmetic product',
                'prompt': 'What is 17 * 23? Answer with the number only.',
                'assertions': [_a('contains', '391'), _a('max_words', 12)],
            },
            {
                'id': 'logic_syllogism',
                'name': 'Logic syllogism',
                'prompt': 'All cats are mammals. Luna is a cat. Is Luna a mammal? Answer yes or no only.',
                'assertions': [_a('contains', 'yes'), _a('not_contains', 'maybe'), _a('max_words', 10)],
            },
            {
                'id': 'three_words',
                'name': 'Exactly three words',
                'prompt': 'Reply with exactly three words: alpha beta gamma.',
                'assertions': [_a('contains', 'alpha'), _a('contains', 'gamma'), _a('max_words', 4)],
            },
            {
                'id': 'time_reasoning',
                'name': 'Time reasoning',
                'prompt': 'A train leaves at 09:00 and travels for 2 hours. What time does it arrive? Answer HH:MM only.',
                'assertions': [_a('contains', '11:00'), _a('max_words', 8), _a('max_latency_ms', 30000)],
            },
        ],
    },
]


def get_starter_suites() -> List[Dict[str, Any]]:
    """Return deep copies of the three built-in starter suites."""
    import copy
    return copy.deepcopy(_STARTERS)


def get_starter_suite(suite_id: str) -> Optional[Dict[str, Any]]:
    found = next((s for s in _STARTERS if s['id'] == suite_id), None)
    import copy
    return copy.deepcopy(found) if found else None
