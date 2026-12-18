import os
import sys
import tempfile
import unittest
from unittest.mock import patch, MagicMock

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
from services.cloud_client import (
    is_cloud_model,
    get_cloud_provider_info,
    fetch_live_cloud_models,
    classify_cloud_model_category,
    _detect_provider_candidates,
    execute_cloud_request_with_retry,
    resolve_fallback_candidates,
    resolve_smart_auto_model,
    _CLOUD_SYNC_CACHE,
    _CLOUD_SYNC_CACHE_LOCK,
)
from services.model_health import (
    ModelHealthRegistry,
    format_clean_cloud_error,
    model_health_registry,
)
from services.llm_service import build_cloud_request_spec
from services.vault import SecureKeyVault, is_valid_api_key


class TestCloudAndCatalogUpgrade(unittest.TestCase):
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
        model_health_registry.clear()
        with _CLOUD_SYNC_CACHE_LOCK:
            _CLOUD_SYNC_CACHE.clear()

    def tearDown(self):
        for p in reversed(self._vault_patchers):
            p.stop()
        self._tmp_vault_dir.cleanup()

    def test_1_no_duplicate_compatible_and_incompatible_local_models(self):
        res = self.client.get('/api/llm/models')
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        models = data['models']

        compatible_ids = {mid for mid, info in models.items() if info['compatible']}
        incompatible_ids = {mid for mid, info in models.items() if not info['compatible']}

        self.assertEqual(compatible_ids & incompatible_ids, set())
        self.assertEqual(len(models), len(compatible_ids) + len(incompatible_ids))
        # Ensure downloaded deepseek-r1-distill-qwen-7b is strictly compatible
        if models.get('deepseek-r1-distill-qwen-7b', {}).get('downloaded'):
            self.assertIn('deepseek-r1-distill-qwen-7b', compatible_ids)
            self.assertNotIn('deepseek-r1-distill-qwen-7b', incompatible_ids)

    def test_2_settings_keys_save_and_get_all_five_providers(self):
        providers = {
            'openai': 'sk-proj-mock999900001234',
            'anthropic': 'sk-ant-api03-mock99990000',
            'gemini': 'AIzaSyMock999900001234',
            'grok': 'xai-mock999900001234',
            'openrouter': 'sk-or-v1-mock99990000',
        }
        # Save and clear against isolated test vault
        try:
            for prov, key in providers.items():
                save_res = self.client.post('/api/settings/keys', json={'provider': prov, 'key': key, 'action': 'save'})
                self.assertEqual(save_res.status_code, 200)
                self.assertTrue(save_res.get_json()['configured'][prov])

            get_res = self.client.get('/api/settings/keys')
            self.assertEqual(get_res.status_code, 200)
            configured = get_res.get_json()['configured']
            for prov in providers:
                self.assertTrue(configured[prov], f"Expected {prov} to be configured")
        finally:
            for prov in providers:
                self.client.post('/api/settings/keys', json={'provider': prov, 'action': 'clear'})

    def test_3_claude_fable_5_2_omits_sampling_and_custom_ids_pass_through(self):
        msgs = [{"role": "user", "content": "Hello"}]

        # Claude Fable 5.2 must omit temperature, top_p, top_k
        prov, _, url, headers, payload, _ = build_cloud_request_spec(
            'claude-fable-5-2', msgs, api_key='sk-ant-test', temperature=0.8
        )
        self.assertEqual(prov, 'anthropic')
        self.assertIn('/v1/messages', url)
        self.assertEqual(payload['model'], 'claude-fable-5-2')
        self.assertNotIn('temperature', payload)
        self.assertNotIn('top_p', payload)
        self.assertNotIn('top_k', payload)

        # Claude Mythos also omits sampling params
        _, _, _, _, mythos_payload, _ = build_cloud_request_spec(
            'claude-mythos-1', msgs, api_key='sk-ant-test', temperature=0.5
        )
        self.assertNotIn('temperature', mythos_payload)

        # Standard Claude Sonnet 5.5 retains temperature
        _, _, _, _, sonnet_payload, _ = build_cloud_request_spec(
            'claude-sonnet-5-5', msgs, api_key='sk-ant-test', temperature=0.6
        )
        self.assertEqual(sonnet_payload['model'], 'claude-sonnet-5-5')
        self.assertEqual(sonnet_payload['temperature'], 0.6)

        # GPT-6.2 Sol passes exact ID and temperature
        prov_oai, _, _, _, oai_payload, _ = build_cloud_request_spec(
            'gpt-6.2-sol', msgs, api_key='sk-test', temperature=0.7
        )
        self.assertEqual(prov_oai, 'openai')
        self.assertEqual(oai_payload['model'], 'gpt-6.2-sol')
        self.assertEqual(oai_payload['temperature'], 0.7)

        # OpenAI reasoning model (o3-mini) omits temperature and uses max_completion_tokens
        _, _, _, _, o3_payload, _ = build_cloud_request_spec(
            'o3-mini', msgs, api_key='sk-test', temperature=0.7
        )
        self.assertNotIn('temperature', o3_payload)
        self.assertIn('max_completion_tokens', o3_payload)

        # Gemini 4 Carbon passes exact ID without rewriting to 3.8-flash
        prov_gem, _, gem_url, _, _, _ = build_cloud_request_spec(
            'gemini-4-carbon', msgs, api_key='AIza-test', temperature=0.7
        )
        self.assertEqual(prov_gem, 'gemini')
        self.assertIn('/models/gemini-4-carbon:streamGenerateContent', gem_url)

        # Arbitrary custom model ID routed by explicit provider hint without rewriting
        self.assertTrue(is_cloud_model('custom-internal-v9', provider='anthropic'))
        prov_custom, _, _, _, custom_payload, _ = build_cloud_request_spec(
            'custom-internal-v9', msgs, api_key='sk-ant-test', temperature=0.5, provider_hint='anthropic'
        )
        self.assertEqual(prov_custom, 'anthropic')
        self.assertEqual(custom_payload['model'], 'custom-internal-v9')

        # Custom Gemini ID passes through untouched
        _, _, custom_gem_url, _, _, _ = build_cloud_request_spec(
            'gemini-custom-preview-2027', msgs, api_key='AIza-test', temperature=0.5, provider_hint='gemini'
        )
        self.assertIn('/models/gemini-custom-preview-2027:streamGenerateContent', custom_gem_url)

    def test_4_live_model_sync_and_graceful_fallback(self):
        mock_live = MagicMock()
        mock_live.status_code = 200
        mock_live.content = b'{"data":[{"id":"claude-fable-5-2"},{"id":"claude-future-6-0","display_name":"Claude Future 6.0"}]}'
        mock_live.json.return_value = {
            'data': [
                {'id': 'claude-fable-5-2'},
                {'id': 'claude-future-6-0', 'display_name': 'Claude Future 6.0'},
            ]
        }

        with patch('services.cloud_client.requests.get', return_value=mock_live):
            res = self.client.get(
                '/api/models/cloud/sync?provider=anthropic&refresh=1',
                headers={'X-API-Key': 'sk-ant-api03-mocklive99'}
            )
            self.assertEqual(res.status_code, 200)
            body = res.get_json()
            self.assertEqual(body['source'], 'live')
            ids = [m['id'] for m in body['models']]
            self.assertIn('claude-fable-5-2', ids)
            self.assertIn('claude-future-6-0', ids)

        # Fallback gracefully when offline / error
        with patch('services.cloud_client.requests.get', side_effect=ConnectionError('offline')):
            res_fb = self.client.get(
                '/api/models/cloud/sync?provider=openai&refresh=1',
                headers={'X-API-Key': 'sk-proj-mockoffline99'}
            )
            self.assertEqual(res_fb.status_code, 200)
            fb_body = res_fb.get_json()
            self.assertEqual(fb_body['source'], 'fallback')
            fb_ids = [m['id'] for m in fb_body['models']]
            self.assertIn('gpt-6.2-sol', fb_ids)

    def test_5_chat_endpoint_sends_fable_5_2_without_temperature(self):
        captured = {}

        def fake_exec(provider_name, url, payload=None, headers=None, **kwargs):
            captured['provider_name'] = provider_name
            captured['url'] = url
            captured['payload'] = payload
            mock_stream = MagicMock()
            mock_stream.iter_lines.return_value = [
                b'data: {"type":"content_block_delta","delta":{"text":"Verified Fable 5.2!"}}'
            ]
            return mock_stream, None

        with patch('services.llm_service.execute_cloud_request_with_retry', side_effect=fake_exec):
            res = self.client.post('/api/chat', json={
                'message': 'Test prompt',
                'model': 'claude-fable-5-2',
                'modelId': 'claude-fable-5-2',
                'provider': 'anthropic',
                'api_keys': {'anthropic': 'sk-ant-api03-mockchat99'},
                'temperature': 0.9,
            })
            self.assertEqual(res.status_code, 200)
            text = res.get_data(as_text=True)
            self.assertIn('Verified Fable 5.2!', text)
            self.assertEqual(captured['payload']['model'], 'claude-fable-5-2')
            self.assertNotIn('temperature', captured['payload'])
            self.assertNotIn('top_p', captured['payload'])
            self.assertNotIn('top_k', captured['payload'])

    def test_6_delete_cloud_key_removes_key_and_clears_cache(self):
        # Save a key first and populate sync cache
        try:
            save_res = self.client.post('/api/settings/keys', json={
                'provider': 'gemini',
                'key': 'AIzaSyMockDelete9999',
                'action': 'save',
            })
            self.assertEqual(save_res.status_code, 200)
            self.assertTrue(save_res.get_json()['configured']['gemini'])

            with _CLOUD_SYNC_CACHE_LOCK:
                _CLOUD_SYNC_CACHE['gemini'] = {'ts': 9999999999, 'models': [{'id': 'gemini-2.5-flash'}]}

            del_res = self.client.delete('/api/cloud/keys/gemini')
            self.assertEqual(del_res.status_code, 200)
            del_data = del_res.get_json()
            self.assertEqual(del_data['status'], 'deleted')
            self.assertFalse(del_data['configured']['gemini'])

            with _CLOUD_SYNC_CACHE_LOCK:
                self.assertNotIn('gemini', _CLOUD_SYNC_CACHE)
        finally:
            self.client.delete('/api/cloud/keys/gemini')

    def test_7_live_model_classification_separates_chat_from_specialized_noise(self):
        mock_oai = MagicMock()
        mock_oai.status_code = 200
        mock_oai.content = b'{"data":[{"id":"gpt-4o"},{"id":"o3-mini"}]}'
        mock_oai.json.return_value = {
            'data': [
                {'id': 'gpt-4o'},
                {'id': 'o3-mini'},
                {'id': 'gpt-4o-mini-tts'},
                {'id': 'tts-1'},
                {'id': 'text-embedding-3-large'},
                {'id': 'whisper-1'},
                {'id': 'omni-moderation-latest'},
                {'id': 'dall-e-3'},
            ]
        }

        with patch('services.cloud_client.requests.get', return_value=mock_oai):
            res = fetch_live_cloud_models('openai', api_key='sk-proj-mockclassify99', force_refresh=True)
            self.assertEqual(res['source'], 'live')
            by_id = {m['id']: m for m in res['models']}

            self.assertEqual(by_id['gpt-4o']['category'], 'chat')
            self.assertFalse(by_id['gpt-4o']['isSpecialized'])
            self.assertEqual(by_id['o3-mini']['category'], 'chat')
            self.assertFalse(by_id['o3-mini']['isSpecialized'])

            for spec_id in ('gpt-4o-mini-tts', 'tts-1', 'text-embedding-3-large', 'whisper-1', 'omni-moderation-latest', 'dall-e-3'):
                self.assertIn(spec_id, by_id)
                self.assertEqual(by_id[spec_id]['category'], 'specialized')
                self.assertTrue(by_id[spec_id]['isSpecialized'])

        self.assertEqual(classify_cloud_model_category('gemini-2.5-flash', {'supportedGenerationMethods': ['generateContent']}, 'gemini'), 'chat')
        self.assertEqual(classify_cloud_model_category('gemini-embedding-001', {'supportedGenerationMethods': ['embedContent']}, 'gemini'), 'specialized')
        self.assertEqual(classify_cloud_model_category('imagen-3.0-generate-002', {'supportedGenerationMethods': ['predict']}, 'gemini'), 'specialized')
        # Nano Banana & image-preview / flux / sdxl models must be specialized
        self.assertEqual(classify_cloud_model_category('gemini-2.5-flash-preview-image', {'displayName': 'Nano Banana 2', 'supportedGenerationMethods': ['generateContent']}, 'gemini'), 'specialized')
        self.assertEqual(classify_cloud_model_category('gemini-3-pro-image-preview', {'displayName': 'Nano Banana Pro', 'supportedGenerationMethods': ['generateContent']}, 'gemini'), 'specialized')
        self.assertEqual(classify_cloud_model_category('nano-banana-2', {}, 'gemini'), 'specialized')
        self.assertEqual(classify_cloud_model_category('black-forest-labs/flux-1.1-pro', {}, 'openrouter'), 'specialized')
        self.assertEqual(classify_cloud_model_category('stabilityai/sdxl-turbo', {}, 'openrouter'), 'specialized')
        self.assertEqual(classify_cloud_model_category('antigravity-agent-preview', {'displayName': 'Antigravity Agent Preview'}, 'gemini'), 'specialized')
        self.assertEqual(classify_cloud_model_category('gemini-3.1-pro-preview-customtools', {'displayName': 'Custom Tools'}, 'gemini'), 'specialized')
        self.assertEqual(classify_cloud_model_category('gemini-2.5-computer-use-preview', {}, 'gemini'), 'specialized')
        self.assertEqual(classify_cloud_model_category('aqa', {}, 'gemini'), 'specialized')
        self.assertEqual(classify_cloud_model_category('chat-bison-001', {}, 'gemini'), 'specialized')
        self.assertEqual(classify_cloud_model_category('embedding-gecko-001', {}, 'gemini'), 'specialized')

    def test_8_universal_key_autodetect_probing_and_alias_delete(self):
        # 1. Verify prefix detection mapping
        self.assertEqual(_detect_provider_candidates('AIzaSyFakeKey123'), ['gemini'])
        self.assertEqual(_detect_provider_candidates('sk-ant-api03-FakeKey'), ['anthropic'])
        self.assertEqual(_detect_provider_candidates('sk-or-v1-FakeKey'), ['openrouter'])
        self.assertEqual(_detect_provider_candidates('gsk_FakeGroqKey'), ['groq'])
        self.assertEqual(_detect_provider_candidates('xai-FakeGrokKey'), ['grok'])
        self.assertEqual(_detect_provider_candidates('sk-proj-FakeOpenAIKey'), ['openai', 'deepseek'])
        self.assertEqual(_detect_provider_candidates('sk-GenericKey'), ['openai', 'deepseek'])
        self.assertEqual(_detect_provider_candidates('custom-unknown-prefix'), [])

        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp_vault = SecureKeyVault(vault_path=os.path.join(tmp_dir, '.vault'))

            def fake_requests_get(url, headers=None, params=None, timeout=10):
                mock_resp = MagicMock()
                auth = (headers or {}).get('Authorization', '')
                # Simulate sk-deepseek-key failing OpenAI (401) and succeeding on DeepSeek (200)
                if 'api.openai.com' in url:
                    if 'sk-deepseek' in auth:
                        mock_resp.status_code = 401
                        mock_resp.content = b'{"error":{"message":"Incorrect API key"}}'
                        mock_resp.json.return_value = {'error': {'message': 'Incorrect API key'}}
                        return mock_resp
                    mock_resp.status_code = 200
                    mock_resp.content = b'{"data":[{"id":"gpt-4o"}]}'
                    mock_resp.json.return_value = {'data': [{'id': 'gpt-4o'}]}
                    return mock_resp
                if 'api.deepseek.com' in url:
                    mock_resp.status_code = 200
                    mock_resp.content = b'{"data":[{"id":"deepseek-chat"},{"id":"deepseek-reasoner"}]}'
                    mock_resp.json.return_value = {'data': [{'id': 'deepseek-chat'}, {'id': 'deepseek-reasoner'}]}
                    return mock_resp
                if 'api.groq.com' in url:
                    mock_resp.status_code = 200
                    mock_resp.content = b'{"data":[{"id":"llama-3.3-70b-versatile"}]}'
                    mock_resp.json.return_value = {'data': [{'id': 'llama-3.3-70b-versatile'}]}
                    return mock_resp
                if 'generativelanguage.googleapis.com' in url:
                    mock_resp.status_code = 200
                    mock_resp.content = b'{"models":[{"name":"models/gemini-2.5-flash","supportedGenerationMethods":["generateContent"]}]}'
                    mock_resp.json.return_value = {'models': [{'name': 'models/gemini-2.5-flash', 'supportedGenerationMethods': ['generateContent']}]}
                    return mock_resp
                mock_resp.status_code = 404
                mock_resp.content = b'{}'
                return mock_resp

            with patch('services.vault.vault', tmp_vault), \
                 patch('services.cloud_client.vault', tmp_vault), \
                 patch('routes.llm_routes.vault', tmp_vault), \
                 patch('services.cloud_client.requests.get', side_effect=fake_requests_get):

                # Auto-detect Gemini (AIza...)
                res_gem = self.client.post('/api/cloud/keys/auto', json={'key': 'AIzaFakeGemini123'})
                self.assertEqual(res_gem.status_code, 200)
                gem_data = res_gem.get_json()
                self.assertTrue(gem_data['ok'])
                self.assertEqual(gem_data['provider'], 'gemini')
                self.assertEqual(tmp_vault.get_key('gemini'), 'AIzaFakeGemini123')

                # Delete via alias 'google' -> clears 'gemini' cleanly
                del_alias = self.client.delete('/api/cloud/keys/google')
                self.assertEqual(del_alias.status_code, 200)
                self.assertEqual(del_alias.get_json()['provider'], 'gemini')
                self.assertIsNone(tmp_vault.get_key('gemini'))

                # Auto-detect Groq (gsk_...)
                res_groq = self.client.post('/api/cloud/keys/auto', json={'key': 'gsk_FakeGroq123'})
                self.assertEqual(res_groq.status_code, 200)
                self.assertEqual(res_groq.get_json()['provider'], 'groq')

                # Auto-detect sk- fallback probing (OpenAI 401 -> DeepSeek 200)
                res_ds = self.client.post('/api/cloud/keys/auto', json={'key': 'sk-deepseek-key-999'})
                self.assertEqual(res_ds.status_code, 200)
                ds_data = res_ds.get_json()
                self.assertEqual(ds_data['provider'], 'deepseek')
                self.assertIn('deepseek-chat', [m['id'] for m in ds_data['models']])

                # Unrecognized prefix returns 400 with needs_manual_provider=True
                res_bad = self.client.post('/api/cloud/keys/auto', json={'key': 'weird-token-123'})
                self.assertEqual(res_bad.status_code, 400)
                bad_data = res_bad.get_json()
                self.assertFalse(bad_data['ok'])
                self.assertTrue(bad_data['needs_manual_provider'])

    def test_9_model_health_registry_parses_durations_and_expires(self):
        reg = ModelHealthRegistry()
        now = 1000000.0
        # 1. Parses "Please retry in 13m49s" (829s) + limit: 0
        raw_gem_429 = (
            "You exceeded your current quota, please check your plan and billing details. "
            "For more information, head to: https://ai.google.dev/gemini-api/docs/rate-limits.\n"
            "* Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, model: gemini-4-carbon\n"
            "Please retry in 13m49s."
        )
        entry = reg.record_failure('gemini-4-carbon', 429, raw_gem_429, provider='gemini', model_name='Gemini 4 Carbon', now=now)
        self.assertEqual(entry['retry_after_sec'], 13 * 60 + 49)
        self.assertEqual(entry['status'], 'quota_limit')
        self.assertFalse(reg.is_healthy('gemini-4-carbon', now=now + 100))
        self.assertTrue(reg.is_healthy('gemini-4-carbon', now=now + 830))

        # 2. HTTP 429 with limit: 0 and no retry duration defaults to 15 minutes
        e_zero = reg.record_failure('gemini-2.5-pro', 429, 'Quota exceeded, limit: 0', now=now)
        self.assertEqual(e_zero['retry_after_sec'], 15 * 60)

        # 3. Generic 429 defaults to 60s; 403/404 default to 30m
        e_gen = reg.record_failure('gpt-4o', 429, 'Too many requests', now=now)
        self.assertEqual(e_gen['retry_after_sec'], 60)
        e_404 = reg.record_failure('old-model', 404, 'Not found', now=now)
        self.assertEqual(e_404['retry_after_sec'], 30 * 60)
        e_403 = reg.record_failure('locked-model', 403, 'Permission denied', now=now)
        self.assertEqual(e_403['retry_after_sec'], 30 * 60)

        # 4. Raw multi-line Gemini 429 formats into a concise 1-line summary without URLs/metrics
        clean = format_clean_cloud_error(raw_gem_429, model_id='gemini-4-carbon', model_name='Gemini 4 Carbon')
        self.assertNotIn('\n', clean)
        self.assertNotIn('https://', clean)
        self.assertNotIn('generate_content_free_tier', clean)
        self.assertIn('Gemini 4 Carbon', clean)
        self.assertIn('Free Tier limit', clean)
        self.assertIn('14m', clean)

        # 5. GET /api/cloud/models/health returns active registry entries
        model_health_registry.record_failure('gemini-4-carbon', 429, 'Please retry in 45s', provider='gemini')
        res_h = self.client.get('/api/cloud/models/health')
        self.assertEqual(res_h.status_code, 200)
        h_json = res_h.get_json()
        self.assertIn('gemini-4-carbon', h_json)
        self.assertGreater(h_json['gemini-4-carbon']['retry_after_sec'], 0)

    def test_10_fail_fast_on_429_403_404_and_chat_auto_fallback(self):
        # 1. execute_cloud_request_with_retry fails fast (1 POST call, zero 3-attempt sleeps) on 429, 403, 404
        for code, msg in (
            (429, '{"error":{"message":"Quota exceeded, limit: 0. Please retry in 2m."}}'),
            (403, '{"error":{"message":"Permission denied"}}'),
            (404, '{"error":{"message":"Model not found"}}'),
        ):
            model_health_registry.clear()
            mock_r = MagicMock()
            mock_r.status_code = code
            mock_r.headers = {}
            mock_r.text = msg
            mock_r.json.return_value = {'error': {'message': msg}}
            with patch('services.cloud_client.requests.post', return_value=mock_r) as mock_post, \
                 patch('services.cloud_client.time.sleep') as mock_sleep:
                res_obj, err_txt = execute_cloud_request_with_retry(
                    'Google Gemini',
                    'https://generativelanguage.googleapis.com/v1beta/models/test',
                    payload={'model': f'test-model-{code}'},
                    max_retries=3,
                    model_id=f'test-model-{code}',
                    provider_key='gemini',
                )
                self.assertIsNone(res_obj)
                self.assertIsNotNone(err_txt)
                self.assertEqual(mock_post.call_count, 1)
                mock_sleep.assert_not_called()
                self.assertFalse(model_health_registry.is_healthy(f'test-model-{code}'))

        # 2. Auto-fallback in /api/chat skips specialized (TTS) & cooled-down models and picks healthy chat model
        model_health_registry.clear()
        model_health_registry.record_failure('gemini-cooled-down', 429, 'limit: 0')
        with _CLOUD_SYNC_CACHE_LOCK:
            _CLOUD_SYNC_CACHE['gemini'] = {
                'ts': 9999999999,
                'models': [
                    {'id': 'gemini-4-carbon', 'name': 'Gemini 4 Carbon', 'provider': 'Google', 'providerKey': 'gemini', 'category': 'chat', 'isSpecialized': False},
                    {'id': 'gemini-2.5-flash-tts', 'name': 'Gemini TTS', 'provider': 'Google', 'providerKey': 'gemini', 'category': 'specialized', 'isSpecialized': True},
                    {'id': 'gemini-cooled-down', 'name': 'Gemini Cooled', 'provider': 'Google', 'providerKey': 'gemini', 'category': 'chat', 'isSpecialized': False},
                    {'id': 'gemini-4-neon', 'name': 'Gemini 4 Neon', 'provider': 'Google', 'providerKey': 'gemini', 'category': 'chat', 'isSpecialized': False},
                ],
            }

        calls = []

        def fake_post(url, json=None, headers=None, stream=True, timeout=45):
            calls.append(url)
            resp = MagicMock()
            if 'gemini-4-carbon' in url:
                resp.status_code = 429
                resp.headers = {}
                resp.text = 'Quota limit: 0. Please retry in 10m.'
                resp.json.return_value = {'error': {'message': resp.text}}
                return resp
            resp.status_code = 200
            resp.headers = {}
            resp.iter_lines.return_value = [
                b'data: {"candidates":[{"content":{"parts":[{"text":"Answered via Neon!"}]}}]}'
            ]
            return resp

        with patch('services.cloud_client.requests.post', side_effect=fake_post), \
             patch('services.cloud_client.get_secure_api_key', side_effect=lambda p, **k: 'AIzaSyMockFailover99' if p == 'gemini' else None):
            chat_res = self.client.post('/api/chat', json={
                'message': 'Hello failover',
                'model': 'gemini-4-carbon',
                'provider': 'gemini',
                'api_keys': {'gemini': 'AIzaSyMockFailover99'},
            })
            self.assertEqual(chat_res.status_code, 200)
            body_text = chat_res.get_data(as_text=True)
        self.assertIn('MIKA_FALLBACK_USED', body_text)
        self.assertIn('gemini-4-neon', body_text)
        self.assertIn('Answered via Neon!', body_text)
        # Never attempted specialized TTS or already cooled-down model
        self.assertFalse(any('gemini-2.5-flash-tts' in u for u in calls))
        self.assertFalse(any('gemini-cooled-down' in u for u in calls))

    def test_11_smart_auto_model_resolution(self):
        with _CLOUD_SYNC_CACHE_LOCK:
            _CLOUD_SYNC_CACHE['gemini'] = {
                'ts': 9999999999,
                'models': [
                    {'id': 'gemini-4-carbon', 'name': 'Gemini 4 Carbon', 'providerKey': 'gemini', 'category': 'chat', 'isSpecialized': False},
                    {'id': 'gemini-4-neon', 'name': 'Gemini 4 Neon', 'providerKey': 'gemini', 'category': 'chat', 'isSpecialized': False},
                ],
            }
        model_health_registry.record_failure('gemini-4-neon', 429, 'limit: 0')

        with patch('services.cloud_client.get_secure_api_key', side_effect=lambda p, **k: 'AIzaSyMockFailover99' if p == 'gemini' else None):
            picked = resolve_smart_auto_model()
            self.assertIsNotNone(picked)
            self.assertTrue(picked['isCloud'])
            self.assertEqual(picked['id'], 'gemini-4-carbon')

        # When all cloud providers lack keys, auto resolves to a downloaded local GGUF cleanly
        model_health_registry.clear()
        with _CLOUD_SYNC_CACHE_LOCK:
            _CLOUD_SYNC_CACHE.clear()
        with patch('services.cloud_client.get_secure_api_key', return_value=None), \
             patch('services.llm_service.find_llm_model_path', side_effect=lambda mid: '/tmp/phi4.gguf' if mid == 'phi-4' else None), \
             patch('services.hardware_service.check_model_compatibility', return_value={'is_supported': True, 'compatible': True}):
            picked_local = resolve_smart_auto_model()
            self.assertIsNotNone(picked_local)
            self.assertFalse(picked_local['isCloud'])
            self.assertEqual(picked_local['id'], 'phi-4')

    def test_12_placeholder_keys_rejected_and_vault_isolated(self):
        # Placeholder / empty keys must be rejected by validator & routes
        for bad_key in ('', '   ', 'sk-test-openai-1234', 'sk-ant-test-key', 'placeholder-key', 'sk-...1234'):
            self.assertFalse(is_valid_api_key(bad_key))
            res = self.client.post('/api/settings/keys', json={
                'provider': 'openai',
                'key': bad_key,
                'action': 'save',
            })
            self.assertEqual(res.status_code, 400)

        # Dirty vault file on disk with phantom keys is scrubbed automatically on load while preserving real keys
        dirty_path = os.path.join(self._tmp_vault_dir.name, '.dirty_vault')
        import json
        with open(dirty_path, 'w', encoding='utf-8') as f:
            json.dump({
                'openai': 'sk-openai-test',
                'anthropic': 'sk-ant-test-key',
                'google': 'AIzaSyRealUserKey12345678',
            }, f)

        scrubbed = SecureKeyVault(vault_path=dirty_path)
        configured = scrubbed.get_all_configured()
        self.assertFalse(configured['openai'])
        self.assertFalse(configured['anthropic'])
        self.assertTrue(configured['gemini'])
        self.assertIsNone(scrubbed.get_key('openai'))
        self.assertIsNone(scrubbed.get_key('anthropic'))
        self.assertEqual(scrubbed.get_key('gemini'), 'AIzaSyRealUserKey12345678')


if __name__ == '__main__':
    unittest.main(verbosity=2)
