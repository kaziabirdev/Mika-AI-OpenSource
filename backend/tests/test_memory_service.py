import json
import os
import sys
import tempfile
import unittest
from unittest.mock import patch

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
from services.memory_service import MemoryService, contains_sensitive_secret
from services.vault import SecureKeyVault


class TestMemoryService(unittest.TestCase):
    def setUp(self):
        self._tmp_dir = tempfile.TemporaryDirectory()
        self._test_vault = SecureKeyVault(vault_path=os.path.join(self._tmp_dir.name, '.vault'))
        self._test_mem = MemoryService(db_path=os.path.join(self._tmp_dir.name, 'test_memory.db'))
        self._patchers = [
            patch('services.vault.vault', self._test_vault),
            patch('services.cloud_client.vault', self._test_vault),
            patch('routes.llm_routes.vault', self._test_vault),
            patch('services.llm_service.vault', self._test_vault),
            patch('config.vault', self._test_vault),
            patch('services.memory_service.memory_service', self._test_mem),
            patch('routes.memory_routes.memory_service', self._test_mem),
            patch('routes.chat_routes.memory_service', self._test_mem),
        ]
        for p in self._patchers:
            p.start()
        self.client = app.test_client()

    def tearDown(self):
        for p in reversed(self._patchers):
            p.stop()
        self._tmp_dir.cleanup()

    def test_1_crud_and_memory_toggle(self):
        # Initially empty & enabled
        res_init = self.client.get('/api/memory')
        self.assertEqual(res_init.status_code, 200)
        d_init = res_init.get_json()
        self.assertEqual(d_init['total_count'], 0)
        self.assertTrue(d_init['memory_enabled'])

        # Add memories
        r1 = self.client.post('/api/memory', json={
            'content': 'User prefers Python for backend scripting',
            'category': 'preference',
            'pinned': True,
        })
        self.assertEqual(r1.status_code, 201)
        m1 = r1.get_json()['memory']
        self.assertTrue(m1['pinned'])
        self.assertEqual(m1['category'], 'preference')

        r2 = self.client.post('/api/memory', json={
            'content': 'Building Mika AI desktop assistant',
            'category': 'project',
            'pinned': False,
        })
        self.assertEqual(r2.status_code, 201)
        m2 = r2.get_json()['memory']

        # FTS search & category filter
        res_search = self.client.get('/api/memory?q=Python')
        self.assertEqual(len(res_search.get_json()['memories']), 1)
        self.assertEqual(res_search.get_json()['memories'][0]['id'], m1['id'])

        res_cat = self.client.get('/api/memory?category=project')
        self.assertEqual(len(res_cat.get_json()['memories']), 1)
        self.assertEqual(res_cat.get_json()['memories'][0]['id'], m2['id'])

        # Patch edit & pin
        res_patch = self.client.patch(f"/api/memory/{m2['id']}", json={
            'content': 'Building Mika AI desktop & browser assistant',
            'pinned': True,
        })
        self.assertEqual(res_patch.status_code, 200)
        self.assertTrue(res_patch.get_json()['memory']['pinned'])
        self.assertIn('browser assistant', res_patch.get_json()['memory']['content'])

        # Toggle auto-memory OFF then ON
        res_tog_off = self.client.post('/api/memory/toggle', json={'enabled': False})
        self.assertEqual(res_tog_off.status_code, 200)
        self.assertFalse(res_tog_off.get_json()['memory_enabled'])

        res_tog_on = self.client.post('/api/memory/toggle', json={'enabled': True})
        self.assertEqual(res_tog_on.status_code, 200)
        self.assertTrue(res_tog_on.get_json()['memory_enabled'])

        # Delete single & clear all
        res_del = self.client.delete(f"/api/memory/{m1['id']}")
        self.assertEqual(res_del.status_code, 200)
        self.assertEqual(res_del.get_json()['total_count'], 1)

        res_clr = self.client.delete('/api/memory')
        self.assertEqual(res_clr.status_code, 200)
        self.assertEqual(res_clr.get_json()['total_count'], 0)

    def test_2_privacy_secret_filter_blocks_keys_and_passwords(self):
        secrets = [
            'My Google Gemini key is AIzaSyMockSecretKey12345678',
            'OpenAI token sk-proj-99998888777766665555',
            'Groq key gsk_mocksecret1234567890',
            'Production password=SuperSecretPassword99!',
        ]
        for s in secrets:
            self.assertTrue(contains_sensitive_secret(s))
            with self.assertRaises(ValueError):
                self._test_mem.add_memory(s)
            res = self.client.post('/api/memory', json={'content': s, 'category': 'fact'})
            self.assertEqual(res.status_code, 400)

        self.assertEqual(self._test_mem.count_memories(), 0)

    def test_3_mem0_extraction_add_update_delete_skip(self):
        # 1. Initial ADD
        c1 = self._test_mem.extract_and_store_memories(
            'I live in Dhaka and use VS Code daily.',
            llm_caller=lambda _msgs: json.dumps({
                'operations': [
                    {'op': 'ADD', 'content': 'Lives in Dhaka', 'category': 'fact', 'importance': 4},
                    {'op': 'ADD', 'content': 'Uses VS Code as primary editor', 'category': 'workflow', 'importance': 3},
                ]
            }),
        )
        self.assertEqual(c1['added'], 2)
        all_mems = self._test_mem.list_memories()
        editor_mem = next(m for m in all_mems if 'VS Code' in m['content'])
        city_mem = next(m for m in all_mems if 'Dhaka' in m['content'])

        # 2. UPDATE & DELETE & SKIP
        c2 = self._test_mem.extract_and_store_memories(
            'Actually I switched from VS Code to Neovim, and forget where I live.',
            llm_caller=lambda _msgs: json.dumps({
                'operations': [
                    {'op': 'UPDATE', 'id': editor_mem['id'], 'content': 'Uses Neovim as primary editor', 'category': 'workflow', 'importance': 4},
                    {'op': 'DELETE', 'id': city_mem['id']},
                    {'op': 'ADD', 'content': 'Secret key is sk-proj-9999000011112222', 'category': 'fact'},
                    {'op': 'SKIP', 'content': 'hello'},
                ]
            }),
        )
        self.assertEqual(c2['updated'], 1)
        self.assertEqual(c2['deleted'], 1)
        self.assertGreaterEqual(c2['skipped'], 2)

        final_mems = self._test_mem.list_memories()
        self.assertEqual(len(final_mems), 1)
        self.assertIn('Neovim', final_mems[0]['content'])

    def test_4_retrieval_and_chat_memory_recall_and_explicit_command(self):
        self._test_mem.add_memory('User always wants TypeScript strict mode', category='preference', importance=4, pinned=True)
        self._test_mem.add_memory('Likes dark mode dashboards', category='preference', importance=2, pinned=False)

        recalled = self._test_mem.retrieve_relevant_memories('TypeScript setup', limit=6)
        self.assertGreaterEqual(len(recalled), 1)
        self.assertTrue(any('TypeScript' in m['content'] for m in recalled))

        # Disabled toggle suppresses retrieval
        self._test_mem.set_memory_enabled(False)
        self.assertEqual(self._test_mem.retrieve_relevant_memories('TypeScript setup'), [])
        self._test_mem.set_memory_enabled(True)

        # /api/chat injects <user_memory> and emits MIKA_MEMORY recalled marker
        captured = {}

        def fake_cloud_stream(model_id, messages, **kwargs):
            captured['messages'] = messages
            yield 'Using TypeScript strict mode!'

        with patch('routes.chat_routes.route_user_intent', return_value={'tool': 'none', 'args': {}, 'reason': 'Chat'}), \
             patch('routes.chat_routes.stream_cloud_provider_chat', side_effect=fake_cloud_stream), \
             patch.object(self._test_mem, 'extract_and_store_memories_async'):
            res = self.client.post('/api/chat', json={
                'message': 'Help me configure TypeScript',
                'model': 'gpt-6.2-sol',
                'provider': 'openai',
                'mode': 'chat',
            })
            self.assertEqual(res.status_code, 200)
            body = res.get_data(as_text=True)
            self.assertIn('<!--MIKA_MEMORY:', body)
            self.assertIn('"action": "recalled"', body)
            self.assertIn('<user_memory>', captured['messages'][0]['content'])
            self.assertIn('TypeScript strict mode', captured['messages'][0]['content'])

        # Explicit 'Remember that...' immediately stores memory and emits updated marker
        with patch('routes.chat_routes.route_user_intent', return_value={'tool': 'none', 'args': {}, 'reason': 'Chat'}), \
             patch('routes.chat_routes.stream_cloud_provider_chat', side_effect=fake_cloud_stream):
            res_rem = self.client.post('/api/chat', json={
                'message': 'Remember that my favorite tea is Earl Grey',
                'model': 'gpt-6.2-sol',
                'provider': 'openai',
                'mode': 'chat',
            })
            self.assertEqual(res_rem.status_code, 200)
            body_rem = res_rem.get_data(as_text=True)
            self.assertIn('"action": "updated"', body_rem)
            self.assertTrue(any('Earl Grey' in m['content'] for m in self._test_mem.list_memories()))


if __name__ == '__main__':
    unittest.main(verbosity=2)
