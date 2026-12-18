import os
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from app import app
from services import graph_rag_service as grs_mod
from services import intent_router_service as router_svc
from services.graph_rag.ast_parser import parse_file_symbols
from services.graph_rag.doc_extractor import chunk_text
from services.graph_rag_service import GraphRAGService


SAMPLE_PY_SERVICE = """import json
from services.auth_helper import verify_token

class PaymentProcessor:
    def charge(self, amount):
        verify_token(amount)
        return json.dumps({'ok': True})
"""

SAMPLE_PY_HELPER = """def verify_token(val):
    return bool(val)
"""

SAMPLE_JS_COMP = """import React from 'react';
export function CheckoutButton() {
    return null;
}
"""

SAMPLE_MD_DOC = """# Architecture Overview

## Payment Flow
The PaymentProcessor class coordinates with AuthService to validate tokens.
"""


class TestGraphRAG(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmpdir.name, 'test_kg.db')
        self.svc = GraphRAGService(db_path=self.db_path)

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_1_python_ast_extracts_classes_functions_imports_and_calls(self):
        parsed = parse_file_symbols('services/payment.py', SAMPLE_PY_SERVICE, ext='.py')
        node_names = {(n['name'], n['node_type']) for n in parsed['nodes']}
        edge_sigs = {(e['source_name'], e['relation'], e['target_name']) for e in parsed['edges']}

        self.assertIn(('services/payment.py', 'file'), node_names)
        self.assertIn(('PaymentProcessor', 'class'), node_names)
        self.assertIn(('PaymentProcessor.charge', 'function'), node_names)
        self.assertIn(('services.auth_helper', 'module'), node_names)

        self.assertIn(('services/payment.py', 'IMPORTS', 'services.auth_helper'), edge_sigs)
        self.assertIn(('services/payment.py', 'DEFINES', 'PaymentProcessor'), edge_sigs)
        self.assertIn(('PaymentProcessor', 'DEFINES', 'PaymentProcessor.charge'), edge_sigs)
        self.assertIn(('PaymentProcessor.charge', 'CALLS', 'verify_token'), edge_sigs)

    def test_2_js_and_markdown_extractors_and_chunking(self):
        js_parsed = parse_file_symbols('components/Checkout.jsx', SAMPLE_JS_COMP, ext='.jsx')
        js_nodes = {(n['name'], n['node_type']) for n in js_parsed['nodes']}
        self.assertIn(('CheckoutButton', 'function'), js_nodes)
        self.assertIn(('react', 'module'), js_nodes)

        md_parsed = parse_file_symbols('docs/arch.md', SAMPLE_MD_DOC, ext='.md')
        md_nodes = {(n['name'], n['node_type']) for n in md_parsed['nodes']}
        self.assertIn(('Architecture Overview', 'concept'), md_nodes)
        self.assertIn(('Payment Flow', 'concept'), md_nodes)

        long_text = '\n'.join(f'Line {i}: PaymentProcessor documentation content' for i in range(60))
        chunks = chunk_text(long_text, 'docs/arch.md', chunk_size=300, overlap=80)
        self.assertGreater(len(chunks), 1)
        self.assertEqual(chunks[0]['start_line'], 1)

    def test_3_folder_indexing_skips_ignored_dirs_and_populates_db(self):
        proj_dir = os.path.join(self.tmpdir.name, 'sample_repo')
        os.makedirs(os.path.join(proj_dir, 'services'), exist_ok=True)
        os.makedirs(os.path.join(proj_dir, 'node_modules', 'pkg'), exist_ok=True)
        os.makedirs(os.path.join(proj_dir, '.git'), exist_ok=True)
        os.makedirs(os.path.join(proj_dir, '__pycache__'), exist_ok=True)

        with open(os.path.join(proj_dir, 'services', 'payment.py'), 'w', encoding='utf-8') as f:
            f.write(SAMPLE_PY_SERVICE)
        with open(os.path.join(proj_dir, 'services', 'auth_helper.py'), 'w', encoding='utf-8') as f:
            f.write(SAMPLE_PY_HELPER)
        with open(os.path.join(proj_dir, 'node_modules', 'pkg', 'index.js'), 'w', encoding='utf-8') as f:
            f.write('function ignoredPkg() {}')
        with open(os.path.join(proj_dir, '.git', 'config.py'), 'w', encoding='utf-8') as f:
            f.write('def ignored_git(): pass')

        ws = self.svc.index_folder('Sample Repo', proj_dir)
        self.assertEqual(ws['file_count'], 2)
        self.assertGreater(ws['node_count'], 2)
        self.assertGreater(ws['edge_count'], 2)

        overview = self.svc.get_graph_overview(ws['id'])
        names = [n['name'] for n in overview['nodes']]
        self.assertNotIn('ignoredPkg', names)
        self.assertNotIn('ignored_git', names)

    def test_4_multihop_query_workspace_retrieves_connected_symbols(self):
        proj_dir = os.path.join(self.tmpdir.name, 'hop_repo')
        os.makedirs(os.path.join(proj_dir, 'services'), exist_ok=True)
        with open(os.path.join(proj_dir, 'services', 'payment.py'), 'w', encoding='utf-8') as f:
            f.write(SAMPLE_PY_SERVICE)
        with open(os.path.join(proj_dir, 'services', 'auth_helper.py'), 'w', encoding='utf-8') as f:
            f.write(SAMPLE_PY_HELPER)

        ws = self.svc.index_folder('Hop Repo', proj_dir)
        res = self.svc.query('PaymentProcessor charge', workspace_id=ws['id'])

        self.assertIn('PaymentProcessor', res['context_markdown'])
        self.assertIn('CALLS', res['context_markdown'])
        file_paths = [s['file_path'] for s in res['sources']]
        self.assertIn('services/payment.py', file_paths)
        self.assertIn('services/auth_helper.py', file_paths)

    def test_5_rest_endpoints_work_offline_and_crud(self):
        proj_dir = os.path.join(self.tmpdir.name, 'api_repo')
        os.makedirs(proj_dir, exist_ok=True)
        with open(os.path.join(proj_dir, 'README.md'), 'w', encoding='utf-8') as f:
            f.write(SAMPLE_MD_DOC)

        with patch.object(grs_mod, 'graph_rag_service', self.svc), \
             patch('routes.graph_rag_routes.graph_rag_service', self.svc):
            client = app.test_client()

            r_idx = client.post('/api/graph/index/folder', json={'name': 'API Repo', 'folder_path': proj_dir})
            self.assertEqual(r_idx.status_code, 200)
            ws_id = r_idx.get_json()['workspace']['id']

            r_list = client.get('/api/graph/workspaces')
            self.assertEqual(r_list.status_code, 200)
            self.assertEqual(len(r_list.get_json()['workspaces']), 1)

            r_graph = client.get(f'/api/graph/workspaces/{ws_id}/graph')
            self.assertEqual(r_graph.status_code, 200)
            self.assertGreater(len(r_graph.get_json()['nodes']), 0)

            r_q = client.post('/api/graph/query', json={'query': 'PaymentProcessor', 'workspace_id': ws_id, 'internet_enabled': False})
            self.assertEqual(r_q.status_code, 200)
            self.assertIn('README.md', r_q.get_json()['context_markdown'])

            r_del = client.delete(f'/api/graph/workspaces/{ws_id}')
            self.assertEqual(r_del.status_code, 200)
            self.assertEqual(len(self.svc.list_workspaces()), 0)

    def test_6_intent_router_executes_knowledge_graph_in_offline_mode(self):
        proj_dir = os.path.join(self.tmpdir.name, 'router_repo')
        os.makedirs(proj_dir, exist_ok=True)
        with open(os.path.join(proj_dir, 'payment.py'), 'w', encoding='utf-8') as f:
            f.write(SAMPLE_PY_SERVICE)
        ws = self.svc.index_folder('Router Repo', proj_dir)

        with patch.object(grs_mod, 'graph_rag_service', self.svc):
            allowed = router_svc.get_allowed_tools(
                enabled_tools={'knowledge_graph': True},
                web_search_allowed=False,
                internet_enabled=False,
            )
            self.assertIn('knowledge_graph', allowed)

            decision = {
                'tool': 'knowledge_graph',
                'args': {'query': 'PaymentProcessor', 'workspace_id': ws['id']},
            }
            labels = router_svc.get_tool_labels('knowledge_graph', decision=decision)
            self.assertIn('Knowledge Graph', labels['running'])

            out = router_svc.execute_routed_tool(decision, 'Explain PaymentProcessor', internet_enabled=False)
            self.assertEqual(out['tool'], 'knowledge_graph')
            self.assertIn('PaymentProcessor', out['context_block'])
            self.assertEqual(out['sources'][0]['file_path'], 'payment.py')


if __name__ == '__main__':
    unittest.main(verbosity=2)
