"""Unit & REST API tests for ChatGPT/Claude-style In-Chat Tools, Slash Commands & Tool Cards."""

import json
import os
import re
import sys
import unittest
from unittest.mock import MagicMock, patch

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from flask import Flask
from routes.chat_routes import chat_bp
from services.intent_router_service import parse_slash_command, route_user_intent
from services.tool_card_builder import build_tool_card_payload


class TestInChatTools(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.register_blueprint(chat_bp)
        self.client = self.app.test_client()

    def test_01_parse_slash_commands_and_strip_prefix(self):
        cases = [
            ('/slides AI Architecture', 'slide_deck', 'AI Architecture'),
            ('/sql SELECT * FROM users', 'sql_analyst', 'SELECT * FROM users'),
            ('/sandbox print(6*7)', 'python_sandbox', 'print(6*7)'),
            ('/git check staged diff', 'git_reviewer', 'check staged diff'),
            ('/web https://example.com', 'web_markdown', 'https://example.com'),
            ('normal message', None, 'normal message'),
        ]
        for raw, exp_tool, exp_prompt in cases:
            tool_id, stripped = parse_slash_command(raw)
            self.assertEqual(tool_id, exp_tool)
            self.assertEqual(stripped, exp_prompt)

    def test_02_forced_tool_and_slash_routing_in_chat_offline_mode(self):
        mock_tool_res = {
            'context_block': '[Python Sandbox Output]: 42',
            'card_data': {
                'elapsed_ms': 14,
                'stdout_preview': '42',
                'charts': [],
                'code': 'print(6*7)',
            },
        }
        with patch('routes.chat_routes.execute_routed_tool', return_value=mock_tool_res) as mock_exec, \
             patch('routes.chat_routes.stream_cloud_provider_chat', return_value=iter(['The result is 42.'])), \
             patch('services.cloud_client.get_secure_api_key', return_value='AIzaSyMockKey123'):
            res = self.client.post('/api/chat', json={
                'message': '/sandbox print(6*7)',
                'model': 'gemini-4-neon',
                'provider': 'gemini',
                'api_keys': {'gemini': 'AIzaSyMockKey123'},
                'internet_enabled': False,
            })
            self.assertEqual(res.status_code, 200)
            body = res.get_data(as_text=True)

        self.assertTrue(mock_exec.called)
        self.assertIn('<!--MIKA_TOOL_CALL:', body)
        self.assertIn('<!--MIKA_TOOL_CARD:', body)

        m = re.search(r'<!--MIKA_TOOL_CARD:([\s\S]*?)-->', body)
        self.assertIsNotNone(m)
        card = json.loads(m.group(1))
        self.assertEqual(card['type'], 'python_sandbox')
        self.assertEqual(card['studio_id'], 'artifacts_sandbox')
        self.assertEqual(card['stdout_preview'], '42')

    def test_03_offline_mode_blocks_online_slash_command_without_network(self):
        decision = route_user_intent('/web https://example.com', internet_enabled=False)
        self.assertEqual(decision['tool'], 'offline_blocked')

        with patch('routes.chat_routes.execute_routed_tool') as mock_exec, \
             patch('routes.chat_routes.stream_cloud_provider_chat', return_value=iter(['Offline mode active.'])), \
             patch('services.cloud_client.get_secure_api_key', return_value='AIzaSyMockKey123'):
            res = self.client.post('/api/chat', json={
                'message': '/web https://example.com',
                'model': 'gemini-4-neon',
                'provider': 'gemini',
                'api_keys': {'gemini': 'AIzaSyMockKey123'},
                'internet_enabled': False,
            })
            self.assertEqual(res.status_code, 200)
            body = res.get_data(as_text=True)
        mock_exec.assert_not_called()
        self.assertIn('Offline Mode is active', body)

    def test_04_build_tool_card_payload_schemas_and_row_capping(self):
        sql_card = build_tool_card_payload('sql_analyst', {
            'sql': 'SELECT id FROM items',
            'columns': ['id'],
            'rows': [[i] for i in range(25)],
            'row_count': 25,
            'elapsed_ms': 9,
            'chart_hint': {'x': 'id', 'y': 'id'},
        })
        self.assertEqual(sql_card['type'], 'sql_analyst')
        self.assertEqual(len(sql_card['rows']), 8)
        self.assertEqual(sql_card['row_count'], 25)

        slide_card = build_tool_card_payload('slide_deck', {
            'title': 'Q4 Plan',
            'theme': 'midnight',
            'slide_count': 6,
            'pptx_url': '/api/slides/1/pptx',
            'html_url': '/api/slides/1/html',
            'slides': [{'heading': 'Intro'}, {'heading': 'Goals'}, {'heading': 'Metrics'}, {'heading': 'Extra'}],
        })
        self.assertEqual(slide_card['type'], 'slide_deck')
        self.assertEqual(len(slide_card['slides_preview']), 3)

        git_card = build_tool_card_payload('git_reviewer', {
            'branch': 'master',
            'risk_level': 'medium',
            'files_changed': 3,
            'findings': [{'severity': 'warn', 'message': f'f{i}'} for i in range(6)],
            'commit_message': 'feat: update',
        })
        self.assertEqual(git_card['type'], 'git_reviewer')
        self.assertEqual(len(git_card['findings_preview']), 4)

        pod_card = build_tool_card_payload('podcast_overview', {
            'title': 'Tech Brief',
            'duration_sec': 42.5,
            'audio_url': '/api/podcast/1/audio',
        })
        self.assertEqual(pod_card['studio_id'], 'podcast_studio')

        vid_card = build_tool_card_payload('video_studio', {
            'title': 'Demo',
            'srt_url': '/api/video-studio/1/srt',
            'vtt_url': '/api/video-studio/1/vtt',
        })
        self.assertEqual(vid_card['studio_id'], 'video_studio')


if __name__ == '__main__':
    unittest.main()
