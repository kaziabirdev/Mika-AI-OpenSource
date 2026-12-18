"""Thin facade for the OpenAI Gateway service layer."""

from services.openai_gateway.gateway_store import (
    GatewayStore,
    get_gateway_config,
    update_gateway_config,
    rotate_api_key,
    verify_bearer_token,
    record_request_log,
    list_request_logs,
    clear_request_logs,
)
from services.openai_gateway import model_catalog, openai_adapter

__all__ = [
    'GatewayStore',
    'get_gateway_config',
    'update_gateway_config',
    'rotate_api_key',
    'verify_bearer_token',
    'record_request_log',
    'list_request_logs',
    'clear_request_logs',
    'model_catalog',
    'openai_adapter',
    'get_model_list',
    'resolve_gateway_model',
    'prepare_chat_request',
    'build_chat_completion_response',
    'stream_chat_completion_sse',
]


def get_model_list():
    """OpenAI-compatible GET /v1/models payload."""
    return model_catalog.build_model_list()


def resolve_gateway_model(requested_model, allow_cloud=True):
    return model_catalog.resolve_gateway_model(requested_model, allow_cloud=allow_cloud)


def prepare_chat_request(payload, allow_cloud=True):
    return openai_adapter.prepare_chat_request(payload, allow_cloud=allow_cloud)


def build_chat_completion_response(prepared, streamer_fn=None):
    return openai_adapter.build_chat_completion_response(prepared, streamer_fn=streamer_fn)


def stream_chat_completion_sse(prepared, streamer_fn=None, stats=None):
    return openai_adapter.stream_chat_completion_sse(prepared, streamer_fn=streamer_fn, stats=stats)
