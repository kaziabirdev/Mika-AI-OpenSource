"""REST API routes for the Local OpenAI-Compatible API Gateway.

Exposes the OpenAI-compatible `/v1/models` and `/v1/chat/completions`
endpoints plus the management endpoints used by the Gateway UI.
"""

import time

from flask import Blueprint, jsonify, request, Response, stream_with_context

from services.openai_gateway_service import (
    get_gateway_config,
    update_gateway_config,
    rotate_api_key,
    verify_bearer_token,
    record_request_log,
    list_request_logs,
    clear_request_logs,
    get_model_list,
    prepare_chat_request,
    build_chat_completion_response,
    stream_chat_completion_sse,
)
from services.openai_gateway import openai_adapter

openai_gateway_bp = Blueprint('openai_gateway_bp', __name__)


def _error_response(message, status_code=400, error_type='invalid_request_error', code='invalid_request'):
    return jsonify(openai_adapter.openai_error_payload(message, error_type, code)), status_code


def _gateway_unavailable_response():
    return jsonify(openai_adapter.openai_error_payload(
        'The OpenAI Gateway is disabled.', 'service_unavailable', 'gateway_disabled')), 503


def _require_enabled():
    """Returns a 503 response when the gateway is disabled, else None."""
    config = get_gateway_config()
    if not config.get('enabled', 1):
        return _gateway_unavailable_response()
    return None


def _require_bearer_auth():
    """Enforces the optional Bearer API key. Returns a response or None."""
    config = get_gateway_config()
    if not config.get('require_api_key', 0):
        return None
    auth_header = request.headers.get('Authorization') or ''
    token = None
    if auth_header.startswith('Bearer '):
        token = auth_header.split('Bearer ', 1)[1].strip()
    if not token or not verify_bearer_token(token):
        return jsonify(openai_adapter.openai_error_payload(
            'Missing or invalid Bearer API key.', 'authentication_error', 'invalid_api_key')), 401
    return None


def _client_agent():
    return request.headers.get('User-Agent') or 'unknown'


def _record_log(endpoint, model, stream, status_code, prompt_tokens, completion_tokens, elapsed_ms):
    record_request_log(
        endpoint=endpoint,
        model=model or '',
        stream=bool(stream),
        status_code=status_code,
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        elapsed_ms=elapsed_ms,
        client_agent=_client_agent(),
    )


# ----------------------------------------------------------------------
# OpenAI-compatible endpoints
# ----------------------------------------------------------------------
@openai_gateway_bp.route('/v1/models', methods=['GET'])
def gateway_models():
    disabled = _require_enabled()
    if disabled is not None:
        return disabled
    auth_error = _require_bearer_auth()
    if auth_error is not None:
        return auth_error
    start = time.time()
    try:
        model_list = get_model_list()
    except Exception as err:
        return _error_response('Failed to build the model list: {}'.format(err), 500, 'api_error', 'internal_server_error')
    elapsed_ms = int((time.time() - start) * 1000)
    _record_log(
        endpoint='/v1/models',
        model='',
        stream=False,
        status_code=200,
        prompt_tokens=0,
        completion_tokens=0,
        elapsed_ms=elapsed_ms,
    )
    return jsonify(model_list)


@openai_gateway_bp.route('/v1/chat/completions', methods=['POST'])
def gateway_chat_completions():
    disabled = _require_enabled()
    if disabled is not None:
        return disabled
    auth_error = _require_bearer_auth()
    if auth_error is not None:
        return auth_error
    payload = request.get_json(silent=True)
    if payload is None:
        return _error_response('Request body must be a JSON object.')
    try:
        config = get_gateway_config()
        prepared = prepare_chat_request(payload, allow_cloud=bool(config.get('allow_cloud_models', 1)))
    except openai_adapter.GatewayError as err:
        return jsonify(err.error), err.status_code
    except Exception as err:
        return _error_response('Failed to prepare the chat request: {}'.format(err), 'api_error', 'internal_server_error')

    endpoint = '/v1/chat/completions'
    if prepared['stream']:
        def _stream_generate():
            stats = {
                'model': prepared['model'],
                'stream': 1,
                'status_code': 200,
                'prompt_tokens': 0,
                'completion_tokens': 0,
                'elapsed_ms': 0,
            }
            try:
                for line in stream_chat_completion_sse(prepared, stats=stats):
                    yield line
            finally:
                _record_log(
                    endpoint=endpoint,
                    model=stats.get('model') or prepared['model'],
                    stream=bool(stats.get('stream', 1)),
                    status_code=stats.get('status_code') or 200,
                    prompt_tokens=stats.get('prompt_tokens') or 0,
                    completion_tokens=stats.get('completion_tokens') or 0,
                    elapsed_ms=stats.get('elapsed_ms') or 0,
                )
        response = Response(
            stream_with_context(_stream_generate()),
            mimetype='text/event-stream',
        )
        response.headers['Cache-Control'] = 'no-cache, no-transform'
        response.headers['X-Accel-Buffering'] = 'no'
        return response

    start = time.time()
    try:
        completion = build_chat_completion_response(prepared)
    except Exception as err:
        elapsed_ms = int((time.time() - start) * 1000)
        _record_log(
            endpoint=endpoint,
            model=prepared['model'],
            stream=False,
            status_code=500,
            prompt_tokens=0,
            completion_tokens=0,
            elapsed_ms=elapsed_ms,
        )
        return _error_response('Chat completion failed: {}'.format(err), 'api_error', 'internal_server_error')
    elapsed_ms = int((time.time() - start) * 1000)
    usage = completion.get('usage') or {}
    _record_log(
        endpoint=endpoint,
        model=prepared['model'],
        stream=False,
        status_code=200,
        prompt_tokens=usage.get('prompt_tokens') or 0,
        completion_tokens=usage.get('completion_tokens') or 0,
        elapsed_ms=elapsed_ms,
    )
    return jsonify(completion)


# ----------------------------------------------------------------------
# Gateway management endpoints (used by the Gateway UI)
# ----------------------------------------------------------------------
@openai_gateway_bp.route('/api/gateway/status', methods=['GET'])
def gateway_status():
    config = get_gateway_config()
    try:
        model_list = get_model_list()
    except Exception:
        model_list = {'object': 'list', 'data': []}
    logs = list_request_logs(limit=20)
    return jsonify({
        'enabled': bool(config.get('enabled', 1)),
        'require_api_key': bool(config.get('require_api_key', 0)),
        'allow_cloud_models': bool(config.get('allow_cloud_models', 1)),
        'api_key_prefix': config.get('api_key_prefix'),
        'base_url': '/v1',
        'models': [entry.get('id') for entry in model_list.get('data', [])],
        'model_count': len(model_list.get('data', [])),
        'logs': logs,
    })


@openai_gateway_bp.route('/api/gateway/config', methods=['POST'])
def gateway_config_update():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return _error_response('Request body must be a JSON object.')
    updates = {}
    for field in ('enabled', 'require_api_key', 'allow_cloud_models'):
        if field in payload:
            updates[field] = payload[field]
    if not updates:
        return _error_response("At least one of 'enabled', 'require_api_key', 'allow_cloud_models' is required.")
    config = update_gateway_config(**updates)
    return jsonify({
        'enabled': bool(config.get('enabled', 1)),
        'require_api_key': bool(config.get('require_api_key', 0)),
        'allow_cloud_models': bool(config.get('allow_cloud_models', 1)),
        'api_key_prefix': config.get('api_key_prefix'),
    })


@openai_gateway_bp.route('/api/gateway/key/rotate', methods=['POST'])
def gateway_key_rotate():
    new_key = rotate_api_key()
    return jsonify({'api_key': new_key})


@openai_gateway_bp.route('/api/gateway/logs', methods=['DELETE'])
def gateway_logs_clear():
    clear_request_logs()
    return jsonify({'cleared': True})
