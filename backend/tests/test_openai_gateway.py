"""Tests for the Local OpenAI-Compatible API Gateway.

Strictly isolated: the gateway SQLite database is redirected to a
tempfile.TemporaryDirectory() path, and the model execution path is
mocked via an injected streamer_fn (no heavy model loads / network).
"""

import json
import os
import sys
import tempfile
import unittest

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
sys.path.insert(0, BACKEND_DIR)

_TMP_DIR = tempfile.TemporaryDirectory()
os.environ['MIKA_GATEWAY_DB'] = os.path.join(_TMP_DIR.name, 'mika_gateway.db')
# Offline Mode keeps the suite hermetic (no live Cloud calls).
os.environ['MIKA_OFFLINE_MODE'] = '1'

from app import app  # noqa: E402
from services.openai_gateway import openai_adapter  # noqa: E402
from services.openai_gateway_service import (  # noqa: E402
    update_gateway_config,
    rotate_api_key,
    list_request_logs,
    clear_request_logs,
)


def fake_streamer(model_id, messages, options):
    """Deterministic streamer hook: yields two text chunks."""
    yield 'Hello'
    yield ' world'


def tearDownModule():
    _TMP_DIR.cleanup()


class OpenAIGatewayTestCase(unittest.TestCase):
    def setUp(self):
        openai_adapter.set_streamer_fn(fake_streamer)
        self.client = app.test_client()
        update_gateway_config(enabled=True, require_api_key=False, allow_cloud_models=True)

    def test_1_get_models_returns_openai_model_list(self):
        resp = self.client.get('/v1/models')
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data['object'], 'list')
        self.assertIsInstance(data['data'], list)
        ids = [m['id'] for m in data['data']]
        self.assertIn('mika-auto', ids)
        for entry in data['data']:
            self.assertEqual(entry['object'], 'model')
            self.assertIsInstance(entry['created'], int)
            self.assertIn('owned_by', entry)
            self.assertIn('id', entry)

    def test_2_chat_completions_non_stream_returns_openai_completion(self):
        resp = self.client.post('/v1/chat/completions', json={
            'model': 'mika-auto',
            'messages': [{'role': 'user', 'content': 'Hi'}],
            'stream': False,
        })
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data['object'], 'chat.completion')
        self.assertTrue(data['id'].startswith('chatcmpl-'))
        self.assertEqual(data['model'], 'mika-auto')
        self.assertIsInstance(data['created'], int)
        self.assertIsInstance(data['choices'], list)
        self.assertEqual(len(data['choices']), 1)
        choice = data['choices'][0]
        self.assertEqual(choice['index'], 0)
        self.assertEqual(choice['message']['role'], 'assistant')
        self.assertEqual(choice['message']['content'], 'Hello world')
        self.assertEqual(choice['finish_reason'], 'stop')
        usage = data['usage']
        self.assertIsInstance(usage['prompt_tokens'], int)
        self.assertIsInstance(usage['completion_tokens'], int)
        self.assertIsInstance(usage['total_tokens'], int)
        self.assertEqual(usage['total_tokens'], usage['prompt_tokens'] + usage['completion_tokens'])

    def test_3_chat_completions_stream_returns_sse_chunks(self):
        resp = self.client.post('/v1/chat/completions', json={
            'model': 'mika-auto',
            'messages': [{'role': 'user', 'content': 'Hi'}],
            'stream': True,
        })
        self.assertEqual(resp.status_code, 200)
        self.assertIn('text/event-stream', resp.headers.get('Content-Type', ''))
        body = resp.get_data(as_text=True)
        self.assertTrue(body.endswith('data: [DONE]\n\n'))
        blocks = [b for b in body.split('\n\n') if b.strip()]
        self.assertTrue(blocks)
        chunks = []
        for block in blocks:
            lines = [ln for ln in block.strip().split('\n') if ln.strip()]
            self.assertEqual(lines[0].split(':', 1)[0], 'data')
            data_line = lines[0][len('data:'):].strip()
            if data_line == '[DONE]':
                continue
            payload = json.loads(data_line)
            chunks.append(payload)
        for payload in chunks[:-1]:
            self.assertEqual(payload['object'], 'chat.completion.chunk')
            self.assertEqual(payload['model'], 'mika-auto')
            self.assertTrue(payload['id'].startswith('chatcmpl-'))
            self.assertIsNotNone(payload['created'])
            self.assertIn('choices', payload)
        self.assertEqual(chunks[-1]['choices'][0]['finish_reason'], 'stop')
        # deltas concatenate to the streamed text
        text = ''.join(c['choices'][0]['delta'].get('content', '') or '' for c in chunks[:-1])
        self.assertEqual(text, 'Hello world')

    def test_4_bearer_auth(self):
        update_gateway_config(require_api_key=True)
        resp = self.client.get('/v1/models')
        self.assertEqual(resp.status_code, 401)
        resp = self.client.get('/v1/models', headers={'Authorization': 'Bearer not-the-key'})
        self.assertEqual(resp.status_code, 401)
        resp = self.client.get('/v1/models', headers={'Authorization': 'Bearer mika-sk-00000000000000000000000000000000'})
        self.assertEqual(resp.status_code, 401)
        new_key = rotate_api_key()
        self.assertTrue(new_key.startswith('mika-sk-'))
        self.assertEqual(len(new_key), len('mika-sk-') + 32)
        resp = self.client.get('/v1/models', headers={'Authorization': 'Bearer ' + new_key})
        self.assertEqual(resp.status_code, 200)
        resp = self.client.post('/v1/chat/completions', json={
            'model': 'mika-auto',
            'messages': [{'role': 'user', 'content': 'Hi'}],
            'stream': False,
        }, headers={'Authorization': 'Bearer ' + new_key})
        self.assertEqual(resp.status_code, 200)
        # status endpoint never leaks the raw key
        status = self.client.get('/api/gateway/status').get_json()
        self.assertNotIn('"api_key"', json.dumps(status))
        self.assertIsNotNone(status.get('api_key_prefix'))

    def test_5_disabled_gateway_and_cloud_policy(self):
        update_gateway_config(enabled=False)
        resp = self.client.get('/v1/models')
        self.assertEqual(resp.status_code, 503)
        resp = self.client.post('/v1/chat/completions', json={
            'model': 'mika-auto', 'messages': [{'role': 'user', 'content': 'Hi'}],
        })
        self.assertEqual(resp.status_code, 503)
        update_gateway_config(enabled=True, allow_cloud_models=False)
        # cloud model blocked with 403
        resp = self.client.post('/v1/chat/completions', json={
            'model': 'gpt-6.2-sol', 'messages': [{'role': 'user', 'content': 'Hi'}],
        })
        self.assertEqual(resp.status_code, 403)
        # local model still works
        resp = self.client.post('/v1/chat/completions', json={
            'model': 'mika-auto', 'messages': [{'role': 'user', 'content': 'Hi'}], 'stream': False,
        })
        self.assertEqual(resp.status_code, 200)
        # model list excludes cloud models
        data = self.client.get('/v1/models').get_json()
        ids = [m['id'] for m in data['data']]
        self.assertIn('mika-auto', ids)
        self.assertNotIn('gpt-6.2-sol', ids)
        # offline mode blocks cloud models while local models succeed
        update_gateway_config(allow_cloud_models=True)
        resp = self.client.post('/v1/chat/completions', json={
            'model': 'gpt-6.2-sol', 'messages': [{'role': 'user', 'content': 'Hi'}],
        })
        self.assertEqual(resp.status_code, 403)
        resp = self.client.post('/v1/chat/completions', json={
            'model': 'mika-auto', 'messages': [{'role': 'user', 'content': 'Hi'}], 'stream': False,
        })
        self.assertEqual(resp.status_code, 200)

    def test_6_request_logs_recorded_and_cleared(self):
        clear_request_logs()
        self.client.get('/v1/models')
        self.client.post('/v1/chat/completions', json={
            'model': 'mika-auto', 'messages': [{'role': 'user', 'content': 'Hi'}], 'stream': False,
        })
        status = self.client.get('/api/gateway/status').get_json()
        logs = status['logs']
        self.assertEqual(len(logs), 2)
        endpoints = {entry['endpoint'] for entry in logs}
        self.assertEqual(endpoints, {'/v1/models', '/v1/chat/completions'})
        for entry in logs:
            self.assertIn('model', entry)
            self.assertIn('stream', entry)
            self.assertIn('status_code', entry)
            self.assertIn('prompt_tokens', entry)
            self.assertIn('completion_tokens', entry)
            self.assertIn('elapsed_ms', entry)
            self.assertIn('client_agent', entry)
        resp = self.client.delete('/api/gateway/logs')
        self.assertEqual(resp.status_code, 200)
        status = self.client.get('/api/gateway/status').get_json()
        self.assertEqual(status['logs'], [])
        self.assertEqual(list_request_logs(), [])
        # rotate endpoint returns the new key once
        resp = self.client.post('/api/gateway/key/rotate')
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.get_json()['api_key'].startswith('mika-sk-'))


    def test_7_gateway_config_update_endpoint(self):
        resp = self.client.post('/api/gateway/config', json={'allow_cloud_models': False})
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertTrue(data['enabled'])
        self.assertFalse(data['require_api_key'])
        self.assertFalse(data['allow_cloud_models'])
        status = self.client.get('/api/gateway/status').get_json()
        self.assertFalse(status['require_api_key'])
        self.assertFalse(status['allow_cloud_models'])
        # cloud models are blocked while local models still work
        resp = self.client.post('/v1/chat/completions', json={
            'model': 'gpt-6.2-sol', 'messages': [{'role': 'user', 'content': 'Hi'}],
        })
        self.assertEqual(resp.status_code, 403)
        resp = self.client.post('/v1/chat/completions', json={
            'model': 'mika-auto', 'messages': [{'role': 'user', 'content': 'Hi'}], 'stream': False,
        })
        self.assertEqual(resp.status_code, 200)


if __name__ == '__main__':
    unittest.main(verbosity=2)
