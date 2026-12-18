import io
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
from services.intent_router_service import execute_routed_tool, route_user_intent
from services.mcp_service import MCPManager
from services.vault import SecureKeyVault


def _build_mock_popen(responses_by_method):
    """Creates a mocked subprocess.Popen supporting JSON-RPC 2.0 line handshake."""
    def _factory(*args, **kwargs):
        proc = MagicMock()
        out_r, out_w = os.pipe()
        proc.stdout = os.fdopen(out_r, 'r', encoding='utf-8')
        writer = os.fdopen(out_w, 'w', encoding='utf-8')

        stdin_buf = io.StringIO()

        def _write(line):
            stdin_buf.write(line)
            stripped = line.strip()
            if not stripped:
                return
            try:
                msg = json.loads(stripped)
            except Exception:
                return
            method = msg.get('method')
            req_id = msg.get('id')
            if req_id is None:
                return
            if method == 'initialize':
                resp = {'jsonrpc': '2.0', 'id': req_id, 'result': {'protocolVersion': '2024-11-05', 'capabilities': {}}}
            else:
                resp = responses_by_method.get(method, {'jsonrpc': '2.0', 'id': req_id, 'result': {}})
                resp = dict(resp, id=req_id)
            writer.write(json.dumps(resp) + '\n')
            writer.flush()

        def _close_stdin():
            try:
                writer.close()
            except Exception:
                pass

        proc.stdin = MagicMock()
        proc.stdin.write.side_effect = _write
        proc.stdin.flush.side_effect = lambda: None
        proc.stdin.close.side_effect = _close_stdin
        proc.stderr = io.StringIO('')
        proc.poll.return_value = 0
        proc.returncode = 0
        return proc

    return _factory


class TestMCPService(unittest.TestCase):
    def setUp(self):
        self._tmp_dir = tempfile.TemporaryDirectory()
        self._test_vault = SecureKeyVault(vault_path=os.path.join(self._tmp_dir.name, '.vault'))
        self._test_mcp = MCPManager(config_path=os.path.join(self._tmp_dir.name, 'mcp_servers.json'))
        self._patchers = [
            patch('services.vault.vault', self._test_vault),
            patch('services.cloud_client.vault', self._test_vault),
            patch('routes.llm_routes.vault', self._test_vault),
            patch('services.llm_service.vault', self._test_vault),
            patch('config.vault', self._test_vault),
            patch('services.mcp_service.mcp_manager', self._test_mcp),
            patch('routes.mcp_routes.mcp_manager', self._test_mcp),
            patch('services.intent_router_service.mcp_manager', self._test_mcp),
        ]
        for p in self._patchers:
            p.start()
        self.client = app.test_client()

    def tearDown(self):
        for p in reversed(self._patchers):
            p.stop()
        self._tmp_dir.cleanup()

    def test_1_crud_and_mcp_servers_json_import(self):
        fake_list = {'jsonrpc': '2.0', 'result': {'tools': [
            {'name': 'read_file', 'description': 'Read a file', 'inputSchema': {'type': 'object', 'properties': {'path': {'type': 'string'}}}}
        ]}}

        with patch('services.mcp_service.subprocess.Popen', side_effect=_build_mock_popen({'tools/list': fake_list})):
            # 1. Import Claude Desktop / Cursor mcpServers JSON
            res_import = self.client.post('/api/mcp/servers', json={
                'mcpServers': {
                    'filesystem': {'command': 'npx', 'args': ['-y', '@modelcontextprotocol/server-filesystem', '.']},
                    'git': {'command': 'uvx', 'args': ['mcp-server-git']},
                }
            })
            self.assertEqual(res_import.status_code, 201)
            data = res_import.get_json()
            self.assertEqual(len(data['added']), 2)
            self.assertEqual(len(data['servers']), 2)
            self.assertEqual(data['servers'][0]['status'], 'connected')
            self.assertEqual(data['servers'][0]['cached_tools'][0]['name'], 'read_file')

            # 2. List servers
            res_list = self.client.get('/api/mcp/servers')
            self.assertEqual(res_list.status_code, 200)
            self.assertEqual(len(res_list.get_json()['servers']), 2)

            # 3. Toggle off then on
            res_off = self.client.post('/api/mcp/servers/filesystem/toggle', json={'enabled': False})
            self.assertEqual(res_off.status_code, 200)
            self.assertFalse(res_off.get_json()['server']['enabled'])
            self.assertEqual(res_off.get_json()['server']['status'], 'disabled')

            res_on = self.client.post('/api/mcp/servers/filesystem/toggle', json={'enabled': True})
            self.assertEqual(res_on.status_code, 200)
            self.assertTrue(res_on.get_json()['server']['enabled'])
            self.assertEqual(res_on.get_json()['server']['status'], 'connected')

            # 4. Delete one server
            res_del = self.client.delete('/api/mcp/servers/git')
            self.assertEqual(res_del.status_code, 200)
            self.assertEqual([s['id'] for s in res_del.get_json()['servers']], ['filesystem'])

    def test_2_stdio_jsonrpc_handshake_and_call_tool(self):
        fake_list = {
            'jsonrpc': '2.0',
            'result': {
                'tools': [
                    {
                        'name': 'get_status',
                        'description': 'Return git repo status',
                        'inputSchema': {'type': 'object', 'properties': {'repo': {'type': 'string'}}},
                    }
                ]
            },
        }
        fake_call = {
            'jsonrpc': '2.0',
            'result': {
                'content': [{'type': 'text', 'text': 'On branch master - clean working tree'}],
            },
        }

        with patch('services.mcp_service.subprocess.Popen', side_effect=_build_mock_popen({'tools/list': fake_list})):
            added = self._test_mcp.add_servers_from_payload({
                'name': 'Git Tools',
                'transport': 'stdio',
                'command': 'uvx',
                'args': ['mcp-server-git'],
            })
            self.assertEqual(len(added), 1)
            self.assertEqual(added[0]['status'], 'connected')
            self.assertEqual(added[0]['cached_tools'][0]['name'], 'get_status')

        with patch('services.mcp_service.subprocess.Popen', side_effect=_build_mock_popen({'tools/call': fake_call})):
            call_res = self._test_mcp.call_tool('git-tools', 'get_status', arguments={'repo': '.'})
            self.assertTrue(call_res['ok'])
            self.assertIn('clean working tree', call_res['text'])

    def test_3_intent_router_mcp_integration_and_offline_mode(self):
        # Seed 3 servers directly into isolated test MCP manager
        servers = [
            {
                'id': 'local-fs',
                'name': 'Local FS',
                'transport': 'stdio',
                'command': 'npx',
                'args': ['-y', '@modelcontextprotocol/server-filesystem', '.'],
                'url': '',
                'env': {},
                'headers': {},
                'enabled': True,
                'status': 'connected',
                'cached_tools': [{'name': 'read_file', 'description': 'Read local file', 'inputSchema': {'type': 'object', 'properties': {'path': {'type': 'string'}}}}],
            },
            {
                'id': 'remote-api',
                'name': 'Remote API',
                'transport': 'http',
                'command': '',
                'args': [],
                'url': 'https://mcp.example.com/rpc',
                'env': {},
                'headers': {},
                'enabled': True,
                'status': 'connected',
                'cached_tools': [{'name': 'remote_lookup', 'description': 'Query remote MCP endpoint', 'inputSchema': {'type': 'object', 'properties': {'q': {'type': 'string'}}}}],
            },
            {
                'id': 'disabled-srv',
                'name': 'Disabled Server',
                'transport': 'stdio',
                'command': 'python',
                'args': ['srv.py'],
                'url': '',
                'env': {},
                'headers': {},
                'enabled': False,
                'status': 'disabled',
                'cached_tools': [{'name': 'secret_tool', 'description': 'Should not be exposed', 'inputSchema': {}}],
            },
        ]
        self._test_mcp._save_servers_unlocked(servers)

        # Online: exposes local-fs & remote-api, excludes disabled-srv
        online_ids = [t['id'] for t in self._test_mcp.get_router_tools(internet_enabled=True)]
        self.assertIn('mcp:local-fs:read_file', online_ids)
        self.assertIn('mcp:remote-api:remote_lookup', online_ids)
        self.assertNotIn('mcp:disabled-srv:secret_tool', online_ids)

        # Offline Mode: keeps local stdio MCP tool, strictly excludes remote http MCP tool
        offline_ids = [t['id'] for t in self._test_mcp.get_router_tools(internet_enabled=False)]
        self.assertIn('mcp:local-fs:read_file', offline_ids)
        self.assertNotIn('mcp:remote-api:remote_lookup', offline_ids)

        # Router rejects remote MCP tool when internet_enabled=False
        with patch(
            'services.intent_router_service._run_local_gemma_router',
            return_value='{"tool": "mcp:remote-api:remote_lookup", "args": {"q": "test"}, "reason": "Remote"}',
        ):
            blocked_dec = route_user_intent(
                'Look up remote test data',
                active_model_id='phi-4',
                is_cloud=False,
                internet_enabled=False,
            )
            self.assertEqual(blocked_dec['tool'], 'none')

        # Router selects local stdio MCP tool cleanly in Offline Mode and /api/chat emits tool pill + context
        with patch(
            'services.intent_router_service._run_local_gemma_router',
            return_value='{"tool": "mcp:local-fs:read_file", "args": {"path": "README.md"}, "reason": "Read README"}',
        ):
            dec = route_user_intent(
                'Read README.md from workspace',
                active_model_id='phi-4',
                is_cloud=False,
                internet_enabled=False,
            )
            self.assertEqual(dec['tool'], 'mcp:local-fs:read_file')
            self.assertEqual(dec['args'], {'path': 'README.md'})

        captured = {}

        def fake_cloud_stream(model_id, messages, **kwargs):
            captured['messages'] = messages
            yield 'README summarizes Mika AI.'

        fake_call = {
            'jsonrpc': '2.0',
            'result': {'content': [{'type': 'text', 'text': '# Mika AI\nOpen-source private assistant.'}]},
        }
        with patch('routes.chat_routes.route_user_intent', return_value=dec), \
             patch('services.mcp_service.subprocess.Popen', side_effect=_build_mock_popen({'tools/call': fake_call})), \
             patch('routes.chat_routes.stream_cloud_provider_chat', side_effect=fake_cloud_stream):
            chat_res = self.client.post('/api/chat', json={
                'message': 'Read README.md from workspace',
                'model': 'gpt-6.2-sol',
                'provider': 'openai',
                'mode': 'chat',
                'internet_enabled': False,
            })
            self.assertEqual(chat_res.status_code, 200)
            body = chat_res.get_data(as_text=True)
            self.assertIn('<!--MIKA_TOOL_CALL:', body)
            self.assertIn('"tool": "mcp:local-fs:read_file"', body)
            self.assertIn('Running read_file (Local FS)...', body)
            self.assertIn('read_file (Local FS) completed', body)
            self.assertIn('Open-source private assistant.', captured['messages'][0]['content'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
