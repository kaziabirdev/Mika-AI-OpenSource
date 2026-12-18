import json
import os
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
from config import LLM_SPECS
from services.intent_router_service import (
    ROUTER_MODEL_ID,
    execute_routed_tool,
    get_allowed_tools,
    route_user_intent,
)
from services.vault import SecureKeyVault


class TestIntentRouter(unittest.TestCase):
    def setUp(self):
        self._tmp_dir = tempfile.TemporaryDirectory()
        self._test_vault = SecureKeyVault(vault_path=os.path.join(self._tmp_dir.name, '.vault'))
        self._patchers = [
            patch('services.vault.vault', self._test_vault),
            patch('services.cloud_client.vault', self._test_vault),
            patch('routes.llm_routes.vault', self._test_vault),
            patch('services.llm_service.vault', self._test_vault),
            patch('config.vault', self._test_vault),
        ]
        for p in self._patchers:
            p.start()
        self.client = app.test_client()

    def tearDown(self):
        for p in reversed(self._patchers):
            p.stop()
        self._tmp_dir.cleanup()

    def test_1_router_status_states(self):
        # 1. Fresh install: no Gemma 4 E2B and no cloud key
        with patch('routes.llm_routes.find_llm_model_path', return_value=None):
            res = self.client.get('/api/router/status')
            self.assertEqual(res.status_code, 200)
            data = res.get_json()
            self.assertEqual(data['router_model_id'], ROUTER_MODEL_ID)
            self.assertFalse(data['router_installed'])
            self.assertFalse(data['has_cloud_key'])
            self.assertFalse(data['offline_unlocked'])
            self.assertFalse(data['app_unlocked'])

        # 2. Cloud-only state: API key configured, router GGUF absent
        self._test_vault.set_key('gemini', 'AIzaSyMockRouterStatusKey123')
        with patch('routes.llm_routes.find_llm_model_path', return_value=None):
            res_cloud = self.client.get('/api/router/status')
            self.assertEqual(res_cloud.status_code, 200)
            data_cloud = res_cloud.get_json()
            self.assertFalse(data_cloud['router_installed'])
            self.assertTrue(data_cloud['has_cloud_key'])
            self.assertFalse(data_cloud['offline_unlocked'])
            self.assertTrue(data_cloud['app_unlocked'])

        # 3. Offline-only state: router GGUF on disk, no cloud key
        self._test_vault.set_key('gemini', '')
        dummy_gguf = os.path.join(self._tmp_dir.name, 'gemma-4-e2b-router.gguf')
        with open(dummy_gguf, 'wb') as f:
            f.write(b'GGUF' + b'\x00' * 128)
        with patch('routes.llm_routes.find_llm_model_path', side_effect=lambda mid: dummy_gguf if mid == ROUTER_MODEL_ID else None):
            res_off = self.client.get('/api/router/status')
            self.assertEqual(res_off.status_code, 200)
            data_off = res_off.get_json()
            self.assertTrue(data_off['router_installed'])
            self.assertFalse(data_off['has_cloud_key'])
            self.assertTrue(data_off['offline_unlocked'])
            self.assertTrue(data_off['app_unlocked'])

    def test_2_gemma_4_e2b_router_registered_with_router_role(self):
        spec = LLM_SPECS.get(ROUTER_MODEL_ID)
        self.assertIsNotNone(spec)
        self.assertEqual(spec.get('role'), 'router')
        self.assertTrue(spec.get('is_router_model'))

        with patch('routes.llm_routes.find_llm_model_path', return_value=None):
            res = self.client.get('/api/llm/models')
            self.assertEqual(res.status_code, 200)
            models = res.get_json()['models']
            self.assertIn(ROUTER_MODEL_ID, models)
            self.assertEqual(models[ROUTER_MODEL_ID]['role'], 'router')
            self.assertTrue(models[ROUTER_MODEL_ID]['is_router_model'])

    def test_3_tool_whitelist_and_safe_fallback(self):
        # Trivial greetings bypass LLM router calls completely
        with patch('services.intent_router_service._run_cloud_router') as m_cloud, \
             patch('services.intent_router_service._run_local_gemma_router') as m_local:
            for greeting in ('hi', 'Hello!', 'Thanks', 'ok'):
                res = route_user_intent(greeting, active_model_id='gpt-6.2-sol', is_cloud=True)
                self.assertEqual(res['tool'], 'none')
                self.assertEqual(res['router_mode'], 'fast_path')
            m_cloud.assert_not_called()
            m_local.assert_not_called()

        # Disabled tool returned by model must be rejected and downgraded to 'none'
        with patch(
            'services.intent_router_service._run_cloud_router',
            return_value='{"tool": "live_browser", "args": {"goal": "Open wikipedia.org"}, "reason": "Browse"}',
        ):
            res_disabled = route_user_intent(
                'Open wikipedia.org and summarize AI',
                enabled_tools={'browser_agent': False, 'url_reader': False, 'calculator': True},
                active_model_id='gpt-6.2-sol',
                is_cloud=True,
            )
            self.assertEqual(res_disabled['tool'], 'none')

        # Malformed JSON falls back safely to 'none'
        with patch('services.intent_router_service._run_local_gemma_router', return_value='Not valid JSON at all'):
            res_bad = route_user_intent(
                'Explain recursion cleanly',
                enabled_tools={'browser_agent': True, 'calculator': True},
                active_model_id='phi-4',
                is_cloud=False,
            )
            self.assertEqual(res_bad['tool'], 'none')

    def test_4_online_mode_routes_via_cloud_model(self):
        cloud_payloads = [
            (
                'Check github.com trending repositories today',
                '<think>reasoning</think>\n```json\n{"tool": "live_browser", "args": {"goal": "Check github trending", "start_url": "github.com"}, "reason": "Interactive website"}\n```',
                'live_browser',
            ),
            (
                'What is the latest NBA score tonight?',
                '{"tool": "web_search", "args": {"query": "latest NBA score tonight"}, "reason": "Live sports"}',
                'web_search',
            ),
            (
                'Calculate 1250 * 48 + 99',
                '{"tool": "exact_math", "args": {"expression": "1250 * 48 + 99"}, "reason": "Arithmetic"}',
                'exact_math',
            ),
        ]

        for prompt, raw_reply, expected_tool in cloud_payloads:
            with patch('services.intent_router_service._run_cloud_router', return_value=raw_reply) as m_cloud, \
                 patch('services.intent_router_service._run_local_gemma_router') as m_local:
                dec = route_user_intent(
                    prompt,
                    enabled_tools={'browser_agent': True, 'calculator': True, 'url_reader': True, 'system_info': True},
                    active_model_id='gpt-6.2-sol',
                    provider='openai',
                    is_cloud=True,
                )
                m_cloud.assert_called_once()
                m_local.assert_not_called()
                self.assertEqual(dec['router_mode'], 'cloud')
                self.assertEqual(dec['router_model'], 'gpt-6.2-sol')
                self.assertEqual(dec['tool'], expected_tool)
                if expected_tool == 'live_browser':
                    self.assertEqual(dec['args']['start_url'], 'https://github.com')

        # SSRF private IP inside live_browser start_url is scrubbed
        with patch(
            'services.intent_router_service._run_cloud_router',
            return_value='{"tool": "live_browser", "args": {"goal": "Check admin", "start_url": "http://127.0.0.1:5000"}, "reason": "Check"}',
        ):
            dec_ssrf = route_user_intent(
                'Open local server',
                enabled_tools={'browser_agent': True},
                active_model_id='gpt-6.2-sol',
                is_cloud=True,
            )
            self.assertEqual(dec_ssrf['tool'], 'live_browser')
            self.assertEqual(dec_ssrf['args']['start_url'], '')

    def test_5_offline_mode_routes_via_gemma_4_e2b(self):
        with patch(
            'services.intent_router_service._run_local_gemma_router',
            return_value='{"tool": "exact_math", "args": {"expression": "19 * 47"}, "reason": "Exact multiplication"}',
        ) as m_local, patch('services.intent_router_service._run_cloud_router') as m_cloud:
            dec = route_user_intent(
                'What is 19 times 47?',
                enabled_tools={'calculator': True, 'browser_agent': True},
                active_model_id='phi-4',
                provider='local',
                is_cloud=False,
            )
            m_local.assert_called_once()
            m_cloud.assert_not_called()
            self.assertEqual(dec['router_mode'], 'offline_gemma')
            self.assertEqual(dec['router_model'], ROUTER_MODEL_ID)
            self.assertEqual(dec['tool'], 'exact_math')
            self.assertEqual(dec['args']['expression'], '19 * 47')

            # Tool execution computes deterministic answer
            tool_out = execute_routed_tool(dec, 'What is 19 times 47?', active_model_id='phi-4')
            self.assertIn('893', tool_out['context_block'])

    def test_6_chat_endpoint_sse_tool_call_handoff_and_execution(self):
        # 1. live_browser handoff emits MIKA_TOOL_CALL marker cleanly
        with patch(
            'routes.chat_routes.route_user_intent',
            return_value={
                'tool': 'live_browser',
                'args': {'goal': 'Open wikipedia.org and find Python', 'start_url': 'https://wikipedia.org'},
                'reason': 'Browse website',
                'router_mode': 'cloud',
                'router_model': 'gpt-6.2-sol',
            },
        ):
            res = self.client.post('/api/chat', json={
                'message': 'Open wikipedia.org and find Python',
                'model': 'gpt-6.2-sol',
                'provider': 'openai',
                'mode': 'chat',
            })
            self.assertEqual(res.status_code, 200)
            txt = res.get_data(as_text=True)
            self.assertIn('<!--MIKA_TOOL_CALL:', txt)
            self.assertIn('"tool": "live_browser"', txt)
            self.assertIn('https://wikipedia.org', txt)

        # 2. exact_math tool execution emits running + done pills and passes result into LLM prompt
        captured = {}

        def fake_cloud_stream(model_id, messages, **kwargs):
            captured['messages'] = messages
            yield 'The exact result is 6000.'

        with patch(
            'routes.chat_routes.route_user_intent',
            return_value={
                'tool': 'exact_math',
                'args': {'expression': '125 * 48'},
                'reason': 'Math calculation',
                'router_mode': 'cloud',
                'router_model': 'gpt-6.2-sol',
            },
        ), patch('routes.chat_routes.stream_cloud_provider_chat', side_effect=fake_cloud_stream):
            res_math = self.client.post('/api/chat', json={
                'message': 'Compute 125 * 48 please',
                'model': 'gpt-6.2-sol',
                'provider': 'openai',
                'mode': 'chat',
            })
            self.assertEqual(res_math.status_code, 200)
            txt_math = res_math.get_data(as_text=True)
            self.assertIn('"tool": "exact_math"', txt_math)
            self.assertIn('"status": "running"', txt_math)
            self.assertIn('"status": "done"', txt_math)
            self.assertIn('6000', txt_math)
            sys_msg = captured['messages'][0]['content']
            self.assertIn('125 * 48 = 6000', sys_msg)

    def test_7_offline_mode_excludes_online_tools_and_keeps_local_tools(self):
        allowed_offline = get_allowed_tools(
            enabled_tools={'browser_agent': True, 'url_reader': True, 'calculator': True, 'system_info': True},
            web_search_allowed=True,
            internet_enabled=False,
        )
        self.assertNotIn('web_search', allowed_offline)
        self.assertNotIn('live_browser', allowed_offline)
        self.assertNotIn('url_reader', allowed_offline)
        self.assertIn('exact_math', allowed_offline)
        self.assertIn('pc_context', allowed_offline)
        self.assertIn('schedule_task', allowed_offline)

        # Even if model hallucinates web_search or live_browser, Offline Mode downgrades strictly to 'none'
        for bad_tool in ('web_search', 'live_browser', 'url_reader'):
            with patch(
                'services.intent_router_service._run_local_gemma_router',
                return_value=json.dumps({'tool': bad_tool, 'args': {'query': 'x', 'goal': 'x', 'url': 'https://example.com'}}),
            ):
                dec = route_user_intent(
                    'Search today news or open example.com',
                    enabled_tools={'browser_agent': True, 'url_reader': True, 'calculator': True},
                    active_model_id='phi-4',
                    is_cloud=False,
                    internet_enabled=False,
                )
                self.assertEqual(dec['tool'], 'none')

        # Local exact_math still succeeds in Offline Mode
        with patch(
            'services.intent_router_service._run_local_gemma_router',
            return_value='{"tool": "exact_math", "args": {"expression": "44 * 2"}, "reason": "Math"}',
        ):
            dec_math = route_user_intent(
                'Compute 44 * 2 offline',
                enabled_tools={'calculator': True, 'browser_agent': True},
                active_model_id='phi-4',
                is_cloud=False,
                internet_enabled=False,
            )
            self.assertEqual(dec_math['tool'], 'exact_math')

        # /api/chat with internet_enabled=False forces web_search off even if legacy useWebSearch=True
        with patch('routes.chat_routes.route_user_intent', return_value={'tool': 'none', 'args': {}, 'reason': 'Offline'}) as mock_router, \
             patch('routes.chat_routes.stream_cloud_provider_chat', return_value=iter(['Offline-safe reply'])):
            res_chat = self.client.post('/api/chat', json={
                'message': 'What happened in tech news today?',
                'model': 'gpt-6.2-sol',
                'provider': 'openai',
                'useWebSearch': True,
                'internet_enabled': False,
                'enabled_tools': {'browser_agent': True, 'url_reader': True, 'calculator': True},
            })
            self.assertEqual(res_chat.status_code, 200)
            kwargs = mock_router.call_args.kwargs
            self.assertFalse(kwargs['internet_enabled'])
            self.assertFalse(kwargs['web_search_allowed'])
            self.assertFalse(kwargs['enabled_tools']['browser_agent'])
            self.assertFalse(kwargs['enabled_tools']['url_reader'])
            self.assertTrue(kwargs['enabled_tools']['calculator'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
