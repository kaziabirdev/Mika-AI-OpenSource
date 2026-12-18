"""OpenAI-compatible chat completion adapter.

Validates `/v1/chat/completions` payloads, executes them through Mika AI's
local GGUF runtime (`get_or_load_llm`) or Cloud providers
(`stream_cloud_provider_chat`), and formats responses strictly to the
OpenAI spec (JSON for `stream=false`, SSE chunks for `stream=true`).
"""

import json
import time
import uuid

from services.openai_gateway.model_catalog import (
    is_offline_mode,
    resolve_gateway_model,
)

VALID_ROLES = ('system', 'user', 'assistant')
DEFAULT_TEMPERATURE = 1.0
DEFAULT_MAX_TOKENS = 1024


class GatewayError(Exception):
    """OpenAI-style error tied to an HTTP status code."""

    def __init__(self, status_code, message, error_type='invalid_request_error', code='invalid_request'):
        super().__init__(message)
        self.status_code = int(status_code)
        self.message = message
        self.error = {
            'message': message,
            'type': error_type,
            'code': code,
        }


def openai_error_payload(message, error_type='invalid_request_error', code='invalid_request'):
    return {'error': {'message': message, 'type': error_type, 'code': code}}


def count_tokens(text):
    """Heuristic token count (4 chars per token) for usage accounting."""
    text = text or ''
    if not text:
        return 0
    return max(1, len(text) // 4)


def _new_chat_id(prefix='chatcmpl'):
    return '{}-{}'.format(prefix, uuid.uuid4().hex[:24])


def _extract_message_content(message):
    content = message.get('content')
    if content is None:
        return ''
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, dict) and isinstance(item.get('text'), str):
                parts.append(item['text'])
            elif isinstance(item, str):
                parts.append(item)
        return ''.join(parts)
    return str(content)


def validate_chat_payload(payload):
    """Validates and normalizes an incoming chat completion payload."""
    if not isinstance(payload, dict):
        raise GatewayError(400, 'Request body must be a JSON object.', 'invalid_request_error', 'invalid_request')
    model = payload.get('model')
    if not isinstance(model, str) or not model.strip():
        raise GatewayError(400, "Field 'model' is required and must be a non-empty string.", 'invalid_request_error', 'invalid_request')
    messages = payload.get('messages')
    if not isinstance(messages, list) or len(messages) == 0:
        raise GatewayError(400, "Field 'messages' is required and must be a non-empty array.", 'invalid_request_error', 'invalid_request')
    cleaned_messages = []
    for index, message in enumerate(messages):
        if not isinstance(message, dict):
            raise GatewayError(400, 'messages[{}] must be an object.'.format(index), 'invalid_request_error', 'invalid_request')
        role = message.get('role', 'user')
        if not isinstance(role, str) or role not in VALID_ROLES:
            raise GatewayError(400, "messages[{}].role must be one of 'system', 'user', 'assistant'.".format(index), 'invalid_request_error', 'invalid_request')
        content = message.get('content', '')
        if content is not None and not isinstance(content, (str, list)):
            raise GatewayError(400, 'messages[{}].content must be a string or an array of content parts.'.format(index), 'invalid_request_error', 'invalid_request')
        cleaned_messages.append({'role': role, 'content': _extract_message_content(message)})
    stream = payload.get('stream', False)
    if not isinstance(stream, bool):
        raise GatewayError(400, "Field 'stream' must be a boolean.", 'invalid_request_error', 'invalid_request')
    temperature = payload.get('temperature', DEFAULT_TEMPERATURE)
    if temperature is not None:
        if isinstance(temperature, bool) or not isinstance(temperature, (int, float)) or not (0 <= float(temperature) <= 2):
            raise GatewayError(400, "Field 'temperature' must be a number between 0 and 2.", 'invalid_request_error', 'invalid_request')
    max_tokens = payload.get('max_tokens')
    if max_tokens is not None and (isinstance(max_tokens, bool) or not isinstance(max_tokens, int) or max_tokens <= 0):
        raise GatewayError(400, "Field 'max_tokens' must be a positive integer.", 'invalid_request_error', 'invalid_request')
    workspace_id = payload.get('mika_workspace_id')
    if workspace_id is not None and not isinstance(workspace_id, str):
        raise GatewayError(400, "Field 'mika_workspace_id' must be a string.", 'invalid_request_error', 'invalid_request')
    return {
        'model': model.strip(),
        'messages': cleaned_messages,
        'stream': bool(stream),
        'temperature': float(temperature) if temperature is not None else DEFAULT_TEMPERATURE,
        'max_tokens': max_tokens,
        'mika_workspace_id': workspace_id,
    }


def apply_workspace_context(messages, workspace_id=None):
    """Injectes GraphRAG context for an optional workspace id."""
    if not workspace_id:
        return list(messages)
    try:
        from services.graph_rag_service import graph_rag_service
        workspace = graph_rag_service.get_workspace(workspace_id)
        if not workspace:
            return list(messages)
        overview = graph_rag_service.get_graph_overview(workspace_id) or {}
        nodes = overview.get('nodes') or []
        edges = overview.get('edges') or []
        context = "GraphRAG workspace '{}' ({} nodes, {} edges).".format(
            workspace.get('name') or workspace_id,
            len(nodes),
            len(edges),
        )
        system_message = {'role': 'system', 'content': 'Workspace context: ' + context}
        return [system_message] + list(messages)
    except Exception:
        return list(messages)


def prepare_chat_request(payload, allow_cloud=True):
    """Validates a payload and resolves the model; raises GatewayError."""
    req = validate_chat_payload(payload)
    info = resolve_gateway_model(req['model'], allow_cloud=allow_cloud)
    if info.get('found') is False:
        raise GatewayError(404, "Model '{}' not found in the gateway catalog.".format(req['model']), 'invalid_request_error', 'model_not_found')
    if info.get('is_cloud') and not allow_cloud:
        raise GatewayError(403, "Model '{}' is a Cloud model and cloud routing is disabled.".format(req['model']), 'invalid_request_error', 'access_restricted')
    if info.get('is_cloud') and is_offline_mode():
        raise GatewayError(403, "Model '{}' requires network access (Offline Mode).".format(req['model']), 'invalid_request_error', 'access_restricted')
    messages = apply_workspace_context(req['messages'], req['mika_workspace_id'])
    return {
        'model': info['id'],
        'model_info': info,
        'messages': messages,
        'stream': req['stream'],
        'temperature': req['temperature'],
        'max_tokens': req['max_tokens'],
        'mika_workspace_id': req['mika_workspace_id'],
    }


# ----------------------------------------------------------------------
# streamer hook
# ----------------------------------------------------------------------
_streamer_fn = None


def set_streamer_fn(fn):
    """Injects a deterministic streamer_fn (unit tests)."""
    global _streamer_fn
    _streamer_fn = fn


def get_streamer_fn():
    if _streamer_fn is not None:
        return _streamer_fn
    return default_streamer_fn


def _is_noise_token(token):
    return str(token).startswith(('event:', 'data:', '<!--'))


def _iter_model_tokens(model_id, messages, options, streamer_fn=None):
    fn = streamer_fn if streamer_fn is not None else get_streamer_fn()
    iterator = fn(model_id, messages, options) if fn is not None else iter(())
    for token in iterator:
        if isinstance(token, dict):
            token = token.get('text') if 'text' in token else token.get('content')
        if token is None:
            continue
        text = str(token)
        if not text or _is_noise_token(text):
            continue
        yield text


def default_streamer_fn(model_id, messages, options):
    """Default execution path: Cloud via stream_cloud_provider_chat, Local via get_or_load_llm."""
    info = resolve_gateway_model(model_id, allow_cloud=(options or {}).get('allow_cloud', True))
    if info.get('is_cloud'):
        from services.llm_service import stream_cloud_provider_chat
        temperature = (options or {}).get('temperature')
        if temperature is None:
            temperature = 0.7
        for token in stream_cloud_provider_chat(model_id, messages, temperature=temperature):
            if isinstance(token, dict):
                token = token.get('text') if 'text' in token else token.get('content')
            if token is None:
                continue
            text = str(token)
            if not text or _is_noise_token(text):
                continue
            yield text
        return
    from services.llm_service import get_or_load_llm
    llm, err = get_or_load_llm(model_id)
    if llm is None:
        raise RuntimeError(err or "Model '{}' could not be loaded.".format(model_id))
    opts = options or {}
    max_tokens = opts.get('max_tokens')
    if max_tokens is None:
        max_tokens = DEFAULT_MAX_TOKENS
    temperature = opts.get('temperature')
    if temperature is None:
        temperature = 0.7
    try:
        stream = llm.create_chat_completion(
            messages=messages,
            max_tokens=max_tokens,
            temperature=temperature,
            stream=True,
        )
    except TypeError:
        stream = llm.create_chat_completion(messages=messages, max_tokens=max_tokens, temperature=temperature)
    for output in stream:
        if not isinstance(output, dict):
            continue
        produced = False
        for choice in output.get('choices') or []:
            delta = choice.get('delta') or {}
            token = delta.get('content') if isinstance(delta, dict) else None
            if token:
                yield token
                produced = True
        if not produced:
            message = output.get('message') or {}
            token = message.get('content') if isinstance(message, dict) else None
            if token:
                yield token


# ----------------------------------------------------------------------
# response formatting
# ----------------------------------------------------------------------
def _request_options(prepared):
    return {
        'model': prepared['model'],
        'temperature': prepared.get('temperature'),
        'max_tokens': prepared.get('max_tokens'),
    }


def _message_prompt_tokens(prepared):
    return sum(count_tokens(message.get('content') or '') for message in prepared['messages'])


def build_chat_completion_response(prepared, streamer_fn=None):
    """Builds the OpenAI chat.completion JSON for stream=False."""
    model_id = prepared['model']
    chunks = list(_iter_model_tokens(model_id, prepared['messages'], _request_options(prepared), streamer_fn))
    text = ''.join(chunks)
    prompt_tokens = _message_prompt_tokens(prepared)
    completion_tokens = count_tokens(text)
    return {
        'id': _new_chat_id(),
        'object': 'chat.completion',
        'created': int(time.time()),
        'model': model_id,
        'choices': [
            {
                'index': 0,
                'message': {'role': 'assistant', 'content': text},
                'finish_reason': 'stop',
            }
        ],
        'usage': {
            'prompt_tokens': prompt_tokens,
            'completion_tokens': completion_tokens,
            'total_tokens': prompt_tokens + completion_tokens,
        },
    }


def stream_chat_completion_sse(prepared, streamer_fn=None, stats=None):
    """Yields OpenAI SSE chunks (data: {...} + blank lines) then `data: [DONE]`."""
    model_id = prepared['model']
    response_id = _new_chat_id()
    created = int(time.time())
    start = time.time()
    prompt_tokens = _message_prompt_tokens(prepared)
    completion_tokens = 0
    failed = False
    error_text = ''
    try:
        for chunk in _iter_model_tokens(model_id, prepared['messages'], _request_options(prepared), streamer_fn):
            completion_tokens += count_tokens(chunk)
            payload = {
                'id': response_id,
                'object': 'chat.completion.chunk',
                'created': created,
                'model': model_id,
                'choices': [
                    {
                        'index': 0,
                        'delta': {'role': 'assistant', 'content': chunk},
                        'finish_reason': None,
                    }
                ],
            }
            yield 'data: ' + json.dumps(payload) + '\n\n'
        final_payload = {
            'id': response_id,
            'object': 'chat.completion.chunk',
            'created': created,
            'model': model_id,
            'choices': [
                {
                    'index': 0,
                    'delta': {},
                    'finish_reason': 'stop',
                }
            ],
        }
        yield 'data: ' + json.dumps(final_payload) + '\n\n'
        yield 'data: [DONE]\n\n'
    except Exception as exc:  # pragma: no cover - defensive
        failed = True
        error_text = str(exc)
        payload = {
            'id': response_id,
            'object': 'chat.completion.chunk',
            'created': created,
            'model': model_id,
            'choices': [{'index': 0, 'delta': {}, 'finish_reason': None}],
            'error': {'message': error_text},
        }
        yield 'data: ' + json.dumps(payload) + '\n\n'
        final_payload = {
            'id': response_id,
            'object': 'chat.completion.chunk',
            'created': created,
            'model': model_id,
            'choices': [{'index': 0, 'delta': {}, 'finish_reason': 'stop'}],
        }
        yield 'data: ' + json.dumps(final_payload) + '\n\n'
        yield 'data: [DONE]\n\n'
    finally:
        if stats is not None:
            stats.update({
                'model': model_id,
                'stream': 1,
                'status_code': 500 if failed else 200,
                'prompt_tokens': prompt_tokens,
                'completion_tokens': completion_tokens,
                'elapsed_ms': max(0, int((time.time() - start) * 1000)),
            })
