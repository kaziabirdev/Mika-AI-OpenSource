import os
import sys
import tempfile
import threading
import unittest
from unittest.mock import MagicMock, patch

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
import requests
from services.cloud_client import (
    _CLOUD_SYNC_CACHE,
    _CLOUD_SYNC_CACHE_LOCK,
    get_cloud_provider_info,
    is_cloud_model,
)
from services.model_health import model_health_registry
from services.browser_agent_service import (
    BrowserAgentService,
    _build_agent_messages,
    _default_llm_caller,
    extract_start_url_from_goal,
    is_sensitive_action,
    normalize_and_validate_url,
    parse_agent_action,
    select_relevant_elements,
)
from services.browser_service import browser_session
from services.vault import SecureKeyVault


class _MockCDPDriver:
    def __init__(self):
        self.calls = []
        self.current_url = 'about:blank'

    def start(self):
        self.calls.append(('start',))

    def close(self):
        self.calls.append(('close',))

    def capture_screenshot(self):
        self.calls.append(('screenshot',))
        return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=='

    def observe_dom(self):
        self.calls.append(('observe', self.current_url))
        if self.current_url == 'about:blank':
            return {
                'url': 'about:blank',
                'title': 'Blank',
                'excerpt': 'Empty page',
                'elements': [],
            }
        return {
            'url': self.current_url,
            'title': 'Example Search',
            'excerpt': 'Search results for Mika AI',
            'elements': [
                {'id': 1, 'tag': 'input', 'input_type': 'text', 'label': 'Search', 'aria_label': 'Search', 'placeholder': 'Search...'},
                {'id': 2, 'tag': 'button', 'input_type': 'submit', 'label': 'Next Page', 'aria_label': '', 'placeholder': ''},
            ],
        }

    def navigate(self, url):
        self.calls.append(('navigate', url))
        self.current_url = url

    def click(self, element_id):
        self.calls.append(('click', element_id))
        return True

    def type_text(self, element_id, text, press_enter=False):
        self.calls.append(('type', element_id, text, press_enter))
        return True

    def scroll(self, direction='down', amount=600):
        self.calls.append(('scroll', direction, amount))


class TestBrowserAgent(unittest.TestCase):
    def setUp(self):
        self._tmp_vault_dir = tempfile.TemporaryDirectory()
        self._test_vault = SecureKeyVault(vault_path=os.path.join(self._tmp_vault_dir.name, '.vault'))
        self._vault_patchers = [
            patch('services.vault.vault', self._test_vault),
            patch('services.cloud_client.vault', self._test_vault),
            patch('routes.llm_routes.vault', self._test_vault),
            patch('services.llm_service.vault', self._test_vault),
            patch('config.vault', self._test_vault),
        ]
        for p in self._vault_patchers:
            p.start()
        self.client = app.test_client()
        browser_session.clear()
        model_health_registry.clear()

    def tearDown(self):
        for p in reversed(self._vault_patchers):
            p.stop()
        self._tmp_vault_dir.cleanup()

    def test_1_action_parser_strips_think_blocks_and_fences(self):
        raw_r1 = (
            "<think>\nLet me analyze the page carefully.\nI should click element 3.\n</think>\n"
            "```json\n"
            '{"action": "click", "element_id": 3, "thought": "Open result"}\n'
            "```"
        )
        parsed = parse_agent_action(raw_r1)
        self.assertEqual(parsed['action'], 'click')
        self.assertEqual(parsed['element_id'], 3)
        self.assertEqual(parsed['thought'], 'Open result')

        raw_unclosed_think = '<think>thinking without closing tag {"action": "done", "answer": "OK", "thought": "Done"}'
        parsed2 = parse_agent_action(raw_unclosed_think)
        self.assertEqual(parsed2['action'], 'done')
        self.assertEqual(parsed2['answer'], 'OK')

    def test_2_ssrf_blocks_private_and_loopback_urls_in_agent_navigate(self):
        for bad_url in (
            'http://127.0.0.1/admin',
            'http://localhost:5000',
            '127.0.0.1',
            'http://169.254.169.254/latest/meta-data',
            'http://10.0.0.1',
            'file:///etc/passwd',
        ):
            with self.assertRaises(ValueError):
                normalize_and_validate_url(bad_url)

        service = BrowserAgentService()
        driver = _MockCDPDriver()
        res = service.run_task(
            goal='Go to local metadata',
            model='mock',
            max_steps=3,
            llm_caller=lambda _msgs, _m: '{"action": "navigate", "url": "http://169.254.169.254/latest/meta-data", "thought": "Check metadata"}',
            cdp_driver=driver,
        )
        self.assertFalse(res['ok'])
        self.assertIn('Blocked unsafe', res['error'])
        self.assertFalse(any(c[0] == 'navigate' for c in driver.calls))

    def test_3_sensitive_action_classifier_flags_only_sensitive_elements(self):
        elements = {
            1: {'id': 1, 'tag': 'input', 'input_type': 'text', 'label': 'Search', 'aria_label': 'Search', 'placeholder': 'Search'},
            2: {'id': 2, 'tag': 'button', 'input_type': 'submit', 'label': 'Next Page', 'aria_label': '', 'placeholder': ''},
            3: {'id': 3, 'tag': 'button', 'input_type': 'button', 'label': 'Login', 'aria_label': '', 'placeholder': ''},
            4: {'id': 4, 'tag': 'button', 'input_type': 'button', 'label': 'Pay Now', 'aria_label': '', 'placeholder': ''},
            5: {'id': 5, 'tag': 'button', 'input_type': 'button', 'label': 'Delete Account', 'aria_label': '', 'placeholder': ''},
            6: {'id': 6, 'tag': 'input', 'input_type': 'password', 'label': 'Secret', 'aria_label': '', 'placeholder': 'Enter password'},
        }

        self.assertIsNone(is_sensitive_action({'action': 'type', 'element_id': 1, 'text': 'mika'}, elements))
        self.assertIsNone(is_sensitive_action({'action': 'click', 'element_id': 2}, elements))

        for sensitive_id in (3, 4, 5):
            flagged = is_sensitive_action({'action': 'click', 'element_id': sensitive_id, 'thought': 'Proceed'}, elements)
            self.assertIsNotNone(flagged, f'Expected element {sensitive_id} to be flagged')

        flagged_pw = is_sensitive_action({'action': 'type', 'element_id': 6, 'text': 'abc'}, elements)
        self.assertIsNotNone(flagged_pw)

    def test_4_multistep_mocked_agent_loop_completes_cleanly(self):
        service = BrowserAgentService()
        driver = _MockCDPDriver()
        scripted_replies = iter([
            '<think>First open example.com</think>{"action": "navigate", "url": "https://example.com", "thought": "Open site"}',
            '```json\n{"action": "type", "element_id": 1, "text": "Mika AI", "press_enter": true, "thought": "Search for Mika AI"}\n```',
            '{"action": "click", "element_id": 2, "thought": "Go to next page"}',
            '{"action": "done", "answer": "Found Mika AI search results on example.com.", "thought": "Task complete"}',
        ])

        res = service.run_task(
            goal='Search example.com for Mika AI',
            model='mock',
            max_steps=6,
            llm_caller=lambda _msgs, _m: next(scripted_replies),
            cdp_driver=driver,
        )

        self.assertTrue(res['ok'])
        self.assertEqual(res['steps'], 4)
        self.assertEqual(res['final_answer'], 'Found Mika AI search results on example.com.')

        state = browser_session.get_state()
        self.assertFalse(state['active'])
        self.assertTrue(state['agent_mode'])
        self.assertEqual(state['current_step'], 4)
        self.assertEqual(state['final_answer'], 'Found Mika AI search results on example.com.')
        self.assertIsNotNone(state['screenshot_b64'])
        self.assertTrue(any('Agent finished' in l['action'] for l in state['logs']))

        action_names = [c[0] for c in driver.calls]
        self.assertIn('navigate', action_names)
        self.assertIn('type', action_names)
        self.assertIn('click', action_names)

    def test_5_agent_run_and_approve_endpoints(self):
        # Missing goal -> 400
        bad_run = self.client.post('/api/browser/agent/run', json={'goal': ''})
        self.assertEqual(bad_run.status_code, 400)

        # Blocked start_url -> 400
        ssrf_run = self.client.post('/api/browser/agent/run', json={'goal': 'Test', 'start_url': 'http://127.0.0.1:5000'})
        self.assertEqual(ssrf_run.status_code, 400)

        # Missing Obscura binary -> 400 with exact error
        with patch('routes.browser_routes.get_obscura_binary_path', return_value=None):
            no_bin = self.client.post('/api/browser/agent/run', json={'goal': 'Summarize example.com', 'model': 'phi-4'})
            self.assertEqual(no_bin.status_code, 400)
            self.assertIn('Obscura is not installed', no_bin.get_json()['error'])

        # Missing local model weights -> 400 with exact error
        with patch('routes.browser_routes.get_obscura_binary_path', return_value='/tmp/obscura'), \
             patch('routes.browser_routes.get_obscura_status', return_value={'needs_reinstall': False}), \
             patch('routes.browser_routes.find_llm_model_path', return_value=None):
            no_model = self.client.post('/api/browser/agent/run', json={'goal': 'Summarize example.com', 'model': 'phi-4'})
            self.assertEqual(no_model.status_code, 400)
            self.assertIn('not downloaded', no_model.get_json()['error'])

        # Valid run -> 202
        with patch('routes.browser_routes.get_obscura_binary_path', return_value='/tmp/obscura'), \
             patch('routes.browser_routes.get_obscura_status', return_value={'needs_reinstall': False}), \
             patch('routes.browser_routes.find_llm_model_path', return_value='/tmp/phi-4.gguf'), \
             patch('routes.browser_routes.browser_agent_service.run_task', return_value={'ok': True}):
            ok_run = self.client.post('/api/browser/agent/run', json={
                'goal': 'Summarize example.com',
                'start_url': 'example.com',
                'model': 'phi-4',
                'max_steps': 5,
            })
            self.assertEqual(ok_run.status_code, 202)
            run_data = ok_run.get_json()
            self.assertTrue(run_data['accepted'])
            self.assertEqual(run_data['start_url'], 'https://example.com')

        # Approve endpoint -> 200
        app_resp = self.client.post('/api/browser/agent/approve', json={'approved': True})
        self.assertEqual(app_resp.status_code, 200)
        app_data = app_resp.get_json()
        self.assertTrue(app_data['approved'])
        self.assertIn('state', app_data)

        # Status includes Phase 2 agent fields
        st_resp = self.client.get('/api/browser/status')
        self.assertEqual(st_resp.status_code, 200)
        st_data = st_resp.get_json()
        for field in ('agent_mode', 'goal', 'current_step', 'max_steps', 'current_thought', 'pending_approval', 'final_answer'):
            self.assertIn(field, st_data)

    def test_6_auto_load_local_model_helper(self):
        service = BrowserAgentService()
        with patch('services.browser_agent_service.is_cloud_model', return_value=False), \
             patch('services.browser_agent_service.llm_svc.llm_instance', None), \
             patch('services.browser_agent_service.find_llm_model_path', return_value='/tmp/fake-phi4.gguf'), \
             patch('services.browser_agent_service.os.path.exists', return_value=True), \
             patch('services.browser_agent_service.get_or_load_llm', return_value=(object(), None)) as mock_load:
            service._ensure_local_model_loaded('phi-4')
            mock_load.assert_called_once_with('phi-4')
            state = browser_session.get_state()
            self.assertTrue(any('Loading local model' in l['action'] for l in state['logs']))

    def test_7_extract_start_url_from_goal(self):
        with patch('services.browser_agent_service.is_safe_public_url', side_effect=lambda u: '127.0.0.1' not in u and 'localhost' not in u and '169.254' not in u and '.local' not in u):
            self.assertEqual(
                extract_start_url_from_goal('Go to wikipedia.org, search for Python and summarize'),
                'https://wikipedia.org',
            )
            self.assertEqual(
                extract_start_url_from_goal('Open https://github.com/trending and list top repo'),
                'https://github.com/trending',
            )
            # Ignores filenames and unsafe/local hosts
            self.assertIsNone(extract_start_url_from_goal('Analyze report.pdf and data.json'))
            self.assertIsNone(extract_start_url_from_goal('Open http://127.0.0.1:5000/admin'))
            self.assertIsNone(extract_start_url_from_goal('Check http://localhost:3000 and 169.254.169.254'))

    def test_8_streaming_local_llm_aborts_on_cancel_event(self):
        cancel_ev = threading.Event()
        consumed_tokens = []
        stream_closed = {'closed': False}

        class _FakeStream:
            def __init__(self):
                self._tokens = ['{"action":', ' "click",', ' "element_id":', ' 1}', ' extra']
                self._idx = 0

            def __iter__(self):
                return self

            def __next__(self):
                if self._idx >= len(self._tokens):
                    raise StopIteration
                tok = self._tokens[self._idx]
                self._idx += 1
                consumed_tokens.append(tok)
                if self._idx == 2:
                    cancel_ev.set()
                return {'choices': [{'delta': {'content': tok}}]}

            def close(self):
                stream_closed['closed'] = True

        fake_llm = MagicMock()
        fake_llm.create_chat_completion.return_value = _FakeStream()

        with patch('services.browser_agent_service.is_cloud_model', return_value=False), \
             patch('services.browser_agent_service.get_or_load_llm', return_value=(fake_llm, None)):
            with self.assertRaises(InterruptedError):
                _default_llm_caller(
                    [{'role': 'user', 'content': 'go'}],
                    'deepseek-r1-distill-qwen-7b',
                    cancel_event=cancel_ev,
                )

        # Should stop immediately after token #2 triggers cancel_event, never consuming token #4/#5
        self.assertLessEqual(len(consumed_tokens), 3)
        self.assertTrue(stream_closed['closed'])
        self.assertGreaterEqual(fake_llm.reset.call_count, 2)

    def test_9_streaming_local_llm_stops_early_on_complete_json(self):
        cancel_ev = threading.Event()
        consumed_tokens = []
        stream_closed = {'closed': False}

        class _FakeStream:
            def __init__(self):
                self._tokens = [
                    '{"action": "click", ',
                    '"element_id": 2, ',
                    '"thought": "Next"}',
                    ' Trailing commentary that should never be read',
                    ' even more trailing words',
                ]
                self._idx = 0

            def __iter__(self):
                return self

            def __next__(self):
                if self._idx >= len(self._tokens):
                    raise StopIteration
                tok = self._tokens[self._idx]
                self._idx += 1
                consumed_tokens.append(tok)
                return {'choices': [{'delta': {'content': tok}}]}

            def close(self):
                stream_closed['closed'] = True

        fake_llm = MagicMock()
        fake_llm.create_chat_completion.return_value = _FakeStream()

        with patch('services.browser_agent_service.is_cloud_model', return_value=False), \
             patch('services.browser_agent_service.get_or_load_llm', return_value=(fake_llm, None)):
            out = _default_llm_caller(
                [{'role': 'user', 'content': 'go'}],
                'deepseek-r1-distill-qwen-7b',
                cancel_event=cancel_ev,
            )

        parsed = parse_agent_action(out)
        self.assertEqual(parsed['action'], 'click')
        self.assertEqual(parsed['element_id'], 2)
        self.assertEqual(len(consumed_tokens), 3)
        self.assertTrue(stream_closed['closed'])

    def test_10_relevance_ranked_dom_pruning_local_vs_cloud_budgets(self):
        # Build 40 elements: generic nav links at top, relevant search input & Python link at bottom
        elements = []
        for i in range(1, 38):
            elements.append({
                'id': i,
                'tag': 'a',
                'input_type': '',
                'label': f'Nav Link {i} ' + ('x' * 80),
                'aria_label': '',
                'placeholder': '',
                'href': f'/nav/{i}',
            })
        elements.append({
            'id': 38,
            'tag': 'input',
            'input_type': 'search',
            'label': 'Search Wikipedia',
            'aria_label': 'Search Wikipedia',
            'placeholder': 'Search...',
            'href': '',
        })
        elements.append({
            'id': 39,
            'tag': 'button',
            'input_type': 'submit',
            'label': 'Search',
            'aria_label': 'Search',
            'placeholder': '',
            'href': '',
        })
        elements.append({
            'id': 40,
            'tag': 'a',
            'input_type': '',
            'label': 'Python programming language overview',
            'aria_label': '',
            'placeholder': '',
            'href': '/wiki/Python',
        })

        pruned_local = select_relevant_elements(
            elements,
            goal='Search wikipedia.org for Python programming',
            max_elements=16,
            max_label_len=60,
        )
        self.assertLessEqual(len(pruned_local), 16)
        kept_ids = {el['id'] for el in pruned_local}
        self.assertIn(38, kept_ids)
        self.assertIn(39, kept_ids)
        self.assertIn(40, kept_ids)
        for el in pruned_local:
            self.assertLessEqual(len(el['label']), 60)

        long_obs = {
            'url': 'https://wikipedia.org',
            'title': 'Wikipedia',
            'excerpt': 'A' * 3000,
            'elements': elements,
        }
        history = [f'Step {i}: action' for i in range(1, 8)]

        with patch('services.browser_agent_service.is_cloud_model', return_value=False):
            local_msgs = _build_agent_messages('Search for Python', long_obs, history, 1, 8, model_id='deepseek-r1-distill-qwen-7b')
            local_user = local_msgs[1]['content']
            self.assertIn('[38]', local_user)
            self.assertIn('[40]', local_user)
            # Local excerpt capped at 450 chars and history at last 3 steps
            text_part = local_user.split('Text:\n', 1)[1].rsplit('\nJSON:', 1)[0]
            self.assertLessEqual(len(text_part), 450)
            self.assertNotIn('Step 1:', local_user)
            self.assertIn('Step 7:', local_user)

        with patch('services.browser_agent_service.is_cloud_model', return_value=True):
            cloud_msgs = _build_agent_messages('Search for Python', long_obs, history, 1, 8, model_id='gpt-5')
            cloud_user = cloud_msgs[1]['content']
            text_part_cloud = cloud_user.split('Text:\n', 1)[1].rsplit('\nJSON:', 1)[0]
            self.assertGreater(len(text_part_cloud), 450)
            self.assertLessEqual(len(text_part_cloud), 1800)
            # Cloud keeps up to 35 elements and 6 history steps
            el_lines = [ln for ln in cloud_user.split('Elements:\n', 1)[1].split('\nText:\n', 1)[0].splitlines() if ln.strip()]
            self.assertEqual(len(el_lines), 35)
            self.assertIn('Step 2:', cloud_user)

    def test_11_multi_site_save_note_deduplicates_sources_and_injects_notes(self):
        class _MultiSiteDriver:
            def __init__(self):
                self.current_url = 'https://site-one.example'

            def start(self):
                pass

            def close(self):
                pass

            def capture_screenshot(self):
                return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=='

            def navigate(self, url):
                self.current_url = url

            def observe_dom(self):
                if 'site-one' in self.current_url:
                    return {
                        'url': self.current_url,
                        'title': 'Site One Overview',
                        'excerpt': 'Alpha metric is 42%',
                        'elements': [],
                    }
                return {
                    'url': self.current_url,
                    'title': 'Site Two Benchmarks',
                    'excerpt': 'Beta metric is 99%',
                    'elements': [],
                }

        captured_prompts = []
        replies = iter([
            '{"action": "save_note", "note": "Alpha metric is 42%", "thought": "Save site 1 fact"}',
            '{"action": "navigate", "url": "https://site-two.example", "thought": "Visit site 2"}',
            '{"action": "save_note", "note": "Beta metric is 99%", "thought": "Save site 2 fact"}',
            '{"action": "navigate", "url": "https://site-one.example/", "thought": "Revisit site 1 to test dedupe"}',
            '{"action": "done", "answer": "Alpha is 42% and Beta is 99%.", "thought": "Synthesize both notes"}',
        ])

        def _fake_llm(msgs, _model):
            captured_prompts.append(msgs[1]['content'])
            return next(replies)

        service = BrowserAgentService()
        driver = _MultiSiteDriver()
        with patch('services.browser_agent_service.is_safe_public_url', return_value=True):
            res = service.run_task(
                goal='Compare Site One and Site Two',
                start_url='https://site-one.example',
                model='mock',
                max_steps=10,
                llm_caller=_fake_llm,
                cdp_driver=driver,
            )

        self.assertTrue(res['ok'], res)
        self.assertEqual(res['final_answer'], 'Alpha is 42% and Beta is 99%.')
        # Prompt 2 must retain note from Site 1; Prompt 5 must retain notes from both sites
        self.assertIn('Alpha metric is 42%', captured_prompts[1])
        self.assertIn('Alpha metric is 42%', captured_prompts[4])
        self.assertIn('Beta metric is 99%', captured_prompts[4])

        state = browser_session.get_state()
        self.assertEqual(len(state['research_notes']), 2)
        self.assertEqual(len(state['sources']), 2)
        source_urls = [s['url'].rstrip('/') for s in state['sources']]
        self.assertEqual(source_urls, ['https://site-one.example', 'https://site-two.example'])

        st_resp = self.client.get('/api/browser/status')
        self.assertEqual(st_resp.status_code, 200)
        st_json = st_resp.get_json()
        for key in ('cursor_state', 'research_notes', 'sources'):
            self.assertIn(key, st_json)

    def test_12_cursor_state_updates_normalized_pct_and_resets_on_done_and_stop(self):
        observed_cursors = []

        class _CursorCaptureDriver:
            def __init__(self):
                self.current_url = 'https://example.com'

            def start(self):
                pass

            def close(self):
                pass

            def capture_screenshot(self):
                return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=='

            def navigate(self, url):
                self.current_url = url

            def observe_dom(self):
                return {
                    'url': self.current_url,
                    'title': 'Cursor Test Page',
                    'excerpt': 'Interactive controls',
                    'elements': [
                        {'id': 1, 'tag': 'input', 'input_type': 'text', 'label': 'Search Box', 'aria_label': '', 'placeholder': 'Search'},
                        {'id': 2, 'tag': 'button', 'input_type': 'submit', 'label': 'Go Button', 'aria_label': '', 'placeholder': ''},
                    ],
                }

            def get_element_box(self, element_id):
                if element_id == 1:
                    return {'left': 128, 'top': 72, 'width': 256, 'height': 36, 'viewport_width': 1280, 'viewport_height': 720}
                return {'left': 1200, 'top': 680, 'width': 200, 'height': 100, 'viewport_width': 1280, 'viewport_height': 720}

            def type_text(self, element_id, text, press_enter=False):
                observed_cursors.append(('type', browser_session.get_state()['cursor_state']))
                return True

            def click(self, element_id):
                observed_cursors.append(('click', browser_session.get_state()['cursor_state']))
                return True

            def scroll(self, direction='down', amount=600):
                observed_cursors.append(('scroll', browser_session.get_state()['cursor_state']))

        replies = iter([
            '{"action": "type", "element_id": 1, "text": "Python", "press_enter": false, "thought": "Type query"}',
            '{"action": "click", "element_id": 2, "thought": "Submit"}',
            '{"action": "scroll", "direction": "down", "amount": 500, "thought": "Scroll down"}',
            '{"action": "done", "answer": "Done interacting.", "thought": "Finished"}',
        ])

        service = BrowserAgentService()
        res = service.run_task(
            goal='Interact with example.com',
            start_url='https://example.com',
            model='mock',
            max_steps=6,
            llm_caller=lambda _m, _id: next(replies),
            cdp_driver=_CursorCaptureDriver(),
        )
        self.assertTrue(res['ok'])
        self.assertEqual([tag for tag, _ in observed_cursors], ['type', 'click', 'scroll'])

        type_cur = observed_cursors[0][1]
        self.assertTrue(type_cur['visible'])
        self.assertEqual(type_cur['action'], 'type')
        self.assertIn('Typing', type_cur['label'])
        self.assertIsInstance(type_cur['box'], dict)
        self.assertAlmostEqual(type_cur['x_pct'], 20.0, places=1)
        self.assertAlmostEqual(type_cur['y_pct'], 12.5, places=1)

        click_cur = observed_cursors[1][1]
        self.assertTrue(click_cur['visible'])
        self.assertEqual(click_cur['action'], 'click')
        self.assertIn('Clicking', click_cur['label'])
        for coord in (click_cur['x_pct'], click_cur['y_pct'], click_cur['box']['x_pct'], click_cur['box']['y_pct'], click_cur['box']['w_pct'], click_cur['box']['h_pct']):
            self.assertGreaterEqual(coord, 0.0)
            self.assertLessEqual(coord, 100.0)

        scroll_cur = observed_cursors[2][1]
        self.assertTrue(scroll_cur['visible'])
        self.assertEqual(scroll_cur['action'], 'scroll')
        self.assertEqual(scroll_cur['x_pct'], 50.0)
        self.assertEqual(scroll_cur['y_pct'], 50.0)
        self.assertEqual(scroll_cur['label'], 'Scrolling down...')

        # Resets cleanly on completion
        self.assertFalse(browser_session.get_state()['cursor_state']['visible'])

        # Resets cleanly on stop
        browser_session.set_cursor(visible=True, x_pct=25.0, y_pct=30.0, action='move', label='Active')
        self.assertTrue(browser_session.get_state()['cursor_state']['visible'])
        browser_session.stop()
        self.assertFalse(browser_session.get_state()['cursor_state']['visible'])

    def test_13_cloud_gemma_routing_and_local_exclusion(self):
        # 1. Explicit is_cloud=True / provider='gemini' routes gemma-4-26b-a4b-it to Gemini Cloud
        self.assertTrue(is_cloud_model('gemma-4-26b-a4b-it', provider='gemini', is_cloud=True))
        self.assertEqual(get_cloud_provider_info('gemma-4-26b-a4b-it', provider='gemini')['provider'], 'gemini')

        # Explicit local GGUF selection must never be hijacked as cloud even if Gemini key exists
        with patch('services.cloud_client.get_secure_api_key', return_value='AIzaSyMockGemmaRoute99'):
            self.assertFalse(is_cloud_model('gemma-3-4b', provider='local', is_cloud=False))
            self.assertFalse(is_cloud_model('gemma-3-4b', is_cloud=False))

            # If a gemma-* model has no local GGUF on disk and Gemini key is configured, auto-route to Gemini Cloud
            with patch('services.cloud_client._has_local_gguf_model', return_value=False):
                self.assertTrue(is_cloud_model('gemma-4-26b-a4b-it'))
                self.assertEqual(get_cloud_provider_info('gemma-4-26b-a4b-it')['provider'], 'gemini')

            # If local GGUF IS on disk and no cloud flag passed, keep it local
            with patch('services.cloud_client._has_local_gguf_model', return_value=True):
                self.assertFalse(is_cloud_model('gemma-3-4b'))

        # 2. Dynamically synced models in _CLOUD_SYNC_CACHE auto-detect as cloud
        with _CLOUD_SYNC_CACHE_LOCK:
            _CLOUD_SYNC_CACHE['gemini'] = {
                'ts': 9999999999,
                'models': [{'id': 'gemma-4-26b-a4b-it', 'name': 'Gemma 4 26B IT', 'providerKey': 'gemini', 'isCloud': True}],
            }
        try:
            self.assertTrue(is_cloud_model('gemma-4-26b-a4b-it'))
            self.assertEqual(get_cloud_provider_info('gemma-4-26b-a4b-it')['provider'], 'gemini')
        finally:
            with _CLOUD_SYNC_CACHE_LOCK:
                _CLOUD_SYNC_CACHE.pop('gemini', None)

        # 3. POST /api/browser/agent/run accepts gemma-4-26b-a4b-it with is_cloud=True/provider='gemini' even if find_llm_model_path=None
        with patch('routes.browser_routes.get_obscura_binary_path', return_value='/tmp/obscura'), \
             patch('routes.browser_routes.get_obscura_status', return_value={'needs_reinstall': False}), \
             patch('routes.browser_routes.find_llm_model_path', return_value=None), \
             patch('routes.browser_routes.browser_agent_service.run_task', return_value={'ok': True}) as mock_run:
            resp = self.client.post('/api/browser/agent/run', json={
                'goal': 'Check example.com',
                'start_url': 'https://example.com',
                'model': 'gemma-4-26b-a4b-it',
                'provider': 'gemini',
                'is_cloud': True,
                'max_steps': 10,
            })
            self.assertEqual(resp.status_code, 202, resp.get_data(as_text=True))

        # Verify _default_llm_caller routes to stream_cloud_provider_chat (never _ensure_local_model_loaded)
        with patch('services.browser_agent_service.stream_cloud_provider_chat', return_value=iter(['{"action":"done","answer":"ok"}'])) as mock_cloud_stream, \
             patch('services.browser_agent_service.get_or_load_llm') as mock_local_load:
            out = _default_llm_caller(
                [{'role': 'user', 'content': 'go'}],
                'gemma-4-26b-a4b-it',
                cancel_event=threading.Event(),
                provider='gemini',
                is_cloud=True,
            )
            self.assertIn('"done"', out)
            mock_cloud_stream.assert_called_once()
            self.assertEqual(mock_cloud_stream.call_args.kwargs.get('provider_hint'), 'gemini')
            self.assertEqual(mock_cloud_stream.call_args.kwargs.get('request_timeout'), 35)
            mock_local_load.assert_not_called()

    def test_14_cloud_timeout_retries_once_and_429_stops_clearly(self):
        attempts = {'count': 0}

        def flaky_stream(*_args, **kwargs):
            self.assertEqual(kwargs.get('request_timeout'), 35)
            self.assertTrue(kwargs.get('fail_fast_on_429'))
            attempts['count'] += 1
            if attempts['count'] == 1:
                raise requests.exceptions.ReadTimeout('Read timed out after 35s')
            return iter(['{"action": "done", "answer": "Recovered cleanly", "thought": "Retry succeeded"}'])

        with patch('services.browser_agent_service.stream_cloud_provider_chat', side_effect=flaky_stream):
            out = _default_llm_caller(
                [{'role': 'user', 'content': 'go'}],
                'gemma-4-26b-a4b-it',
                cancel_event=threading.Event(),
                provider='gemini',
                is_cloud=True,
                retry_backoff=0.01,
            )
        self.assertEqual(attempts['count'], 2)
        self.assertEqual(parse_agent_action(out)['action'], 'done')

        # HTTP 429 must immediately fail without retrying and surface the clear quota message
        quota_attempts = {'count': 0}

        def quota_stream(*_args, **_kwargs):
            quota_attempts['count'] += 1
            return iter(['Error: Google Gemini HTTP 429 - Rate limit or quota depleted.'])

        with patch('services.browser_agent_service.stream_cloud_provider_chat', side_effect=quota_stream), \
             patch('services.browser_agent_service.resolve_fallback_candidates', return_value=[]):
            with self.assertRaises(RuntimeError) as ctx:
                _default_llm_caller(
                    [{'role': 'user', 'content': 'go'}],
                    'gemma-4-26b-a4b-it',
                    cancel_event=threading.Event(),
                    provider='gemini',
                    is_cloud=True,
                    retry_backoff=0.01,
                )
        self.assertEqual(quota_attempts['count'], 1)
        self.assertIn(
            'API rate limit / free quota reached for gemma-4-26b-a4b-it. Wait a moment or switch models.',
            str(ctx.exception),
        )

    def test_15_stale_cursor_resets_before_deciding_phase(self):
        phases_during_llm = []

        class _CursorResetDriver:
            def __init__(self):
                self.current_url = 'https://example.com'

            def start(self):
                pass

            def close(self):
                pass

            def capture_screenshot(self):
                return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=='

            def navigate(self, url):
                self.current_url = url

            def observe_dom(self):
                return {
                    'url': self.current_url,
                    'title': 'Example',
                    'excerpt': 'Some page text',
                    'elements': [],
                }

            def scroll(self, direction='down', amount=600):
                # Cursor must be visible right during the scroll action
                self.during_scroll_visible = browser_session.get_state()['cursor_state']['visible']

        driver = _CursorResetDriver()
        replies = iter([
            '{"action": "scroll", "direction": "down", "amount": 500, "thought": "Scroll down to read more"}',
            '{"action": "done", "answer": "Finished", "thought": "Done"}',
        ])

        def _inspect_cursor_llm(msgs, _m):
            st = browser_session.get_state()
            phases_during_llm.append((st['status'], st['cursor_state']['visible'], msgs[0]['content']))
            return next(replies)

        service = BrowserAgentService()
        res = service.run_task(
            goal='Scroll example.com and read',
            start_url='https://example.com',
            model='mock',
            max_steps=4,
            llm_caller=_inspect_cursor_llm,
            cdp_driver=driver,
        )

        self.assertTrue(res['ok'])
        self.assertTrue(getattr(driver, 'during_scroll_visible', False))
        # On both Step 1 and Step 2 (immediately after scroll finished), Deciding... must see cursor_state.visible == False
        self.assertEqual(len(phases_during_llm), 2)
        for status_val, cur_visible, sys_prompt in phases_during_llm:
            self.assertEqual(status_val, 'thinking')
            self.assertFalse(cur_visible)
            self.assertIn('call save_note first so you never need to revisit the same site', sys_prompt)

    def test_16_agent_auto_fallback_and_smart_auto_mode(self):
        # 1. Failover from rate-limited primary cloud model to healthy fallback cloud model
        fallback_events = []

        def fake_stream(model_id, messages, **_kwargs):
            if model_id == 'gemini-4-carbon':
                return iter(['Error: Google Gemini HTTP 429 - limit: 0. Please retry in 10m.'])
            if model_id == 'gemini-4-neon':
                return iter(['{"action": "done", "answer": "Succeeded via fallback", "thought": "Healthy fallback"}'])
            raise RuntimeError(f'Unexpected model {model_id}')

        fake_candidates = [
            {'id': 'gemini-4-neon', 'name': 'Gemini 4 Neon', 'provider': 'gemini', 'isCloud': True, 'tier': 'same_provider'},
        ]

        with patch('services.browser_agent_service.stream_cloud_provider_chat', side_effect=fake_stream), \
             patch('services.browser_agent_service.resolve_fallback_candidates', return_value=fake_candidates):
            out = _default_llm_caller(
                [{'role': 'user', 'content': 'go'}],
                'gemini-4-carbon',
                cancel_event=threading.Event(),
                provider='gemini',
                is_cloud=True,
                on_fallback=lambda frm, to_c, rsn: fallback_events.append((frm, to_c['id'], rsn)),
            )

        self.assertEqual(parse_agent_action(out)['action'], 'done')
        self.assertEqual(len(fallback_events), 1)
        self.assertEqual(fallback_events[0][0], 'gemini-4-carbon')
        self.assertEqual(fallback_events[0][1], 'gemini-4-neon')
        self.assertFalse(model_health_registry.is_healthy('gemini-4-carbon'))
        self.assertTrue(model_health_registry.is_healthy('gemini-4-neon'))

        # 2. POST /api/browser/agent/run supports model='auto' via resolve_smart_auto_model
        with patch('routes.browser_routes.get_obscura_binary_path', return_value='/tmp/obscura'), \
             patch('routes.browser_routes.get_obscura_status', return_value={'needs_reinstall': False}), \
             patch('routes.browser_routes.resolve_smart_auto_model', return_value={'id': 'gemini-4-neon', 'name': 'Gemini 4 Neon', 'provider': 'gemini', 'isCloud': True}), \
             patch('routes.browser_routes.browser_agent_service.run_task', return_value={'ok': True}):
            auto_run = self.client.post('/api/browser/agent/run', json={
                'goal': 'Summarize example.com',
                'model': 'auto',
                'provider': 'auto',
            })
            self.assertEqual(auto_run.status_code, 202, auto_run.get_data(as_text=True))


if __name__ == '__main__':
    unittest.main()
