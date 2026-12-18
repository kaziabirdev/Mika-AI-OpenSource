"""Isolated unit tests for Multi-Agent Workflow Studio."""

import json
import os
import sys
import tempfile
import unittest
from unittest.mock import patch

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
import routes.workflow_routes as wf_routes
import services.workflow_service as wf_mod
from services.workflows.workflow_schema import render_step_prompt, validate_workflow_payload
from services.workflows.workflow_store import WorkflowStore
from services.workflow_service import WorkflowService
import services.intent_router_service as router_svc


class TestWorkflowStudio(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmp_dir.name, 'test_workflows.db')
        self.svc = WorkflowService(db_path=self.db_path)

    def tearDown(self):
        self.tmp_dir.cleanup()

    def test_1_schema_validation_and_prompt_interpolation(self):
        with self.assertRaises(ValueError):
            validate_workflow_payload({'name': 'Empty Crew', 'steps': []})

        too_many = [{'name': f'A{i}', 'role': 'Analyst', 'tool': 'llm_only', 'prompt_template': '{{input}}'} for i in range(9)]
        with self.assertRaises(ValueError):
            validate_workflow_payload({'name': 'Too Big', 'steps': too_many})

        valid = validate_workflow_payload({
            'name': 'Custom Audit',
            'steps': [
                {'name': 'S1', 'role': 'Explorer', 'tool': 'llm_only', 'prompt_template': '{{input}}'},
            ],
        })
        self.assertEqual(valid['name'], 'Custom Audit')

        rendered = render_step_prompt(
            'Input={{input}} | Prev={{prev_output}} | S1={{step_1}}',
            user_input='Mika',
            step_outputs={'step_1': 'Found 3 modules'},
            prev_output='Found 3 modules',
        )
        self.assertEqual(rendered, 'Input=Mika | Prev=Found 3 modules | S1=Found 3 modules')

    def test_2_sequential_runner_passes_outputs_persists_and_cancels(self):
        crew = {
            'id': 'seq_crew',
            'name': 'Sequential Crew',
            'steps': [
                {'id': 'step_1', 'name': 'A1', 'role': 'Researcher', 'tool': 'llm_only', 'prompt_template': 'Topic: {{input}}'},
                {'id': 'step_2', 'name': 'A2', 'role': 'Analyst', 'tool': 'llm_only', 'prompt_template': 'Analyze: {{prev_output}}'},
                {'id': 'step_3', 'name': 'A3', 'role': 'Writer', 'tool': 'llm_only', 'prompt_template': 'Write from {{step_1}} and {{step_2}}'},
            ],
        }
        calls = []

        def fake_llm(msgs):
            calls.append(msgs[-1]['content'])
            return f'OUT_{len(calls)}'

        res = self.svc.run_workflow(workflow=crew, user_input='GraphRAG', llm_caller=fake_llm)
        self.assertEqual(res['status'], 'completed')
        self.assertEqual(res['final_output'], 'OUT_3')
        self.assertEqual(len(res['step_results']), 3)
        self.assertIn('OUT_1', calls[1])
        self.assertIn('OUT_2', calls[2])
        self.assertEqual(len(self.svc.list_workflow_runs()), 1)

        # Mid-run cancellation after step 1
        events = []
        for ev in self.svc.run_workflow_stream(workflow=crew, user_input='CancelTest', llm_caller=fake_llm):
            events.append(ev)
            if ev.get('event') == 'step_done' and ev.get('step_index') == 1:
                self.assertTrue(self.svc.cancel_workflow_run(ev['run_id']))
        done_ev = [e for e in events if e.get('event') == 'workflow_done'][0]
        self.assertEqual(done_ev['status'], 'cancelled')
        self.assertEqual(len(done_ev['step_results']), 1)

    def test_3_offline_mode_blocks_web_markdown_but_allows_offline_crews(self):
        res_online_blocked = self.svc.run_workflow(
            workflow_id='research_report_crew',
            user_input='https://example.com',
            internet_enabled=False,
        )
        self.assertEqual(res_online_blocked['status'], 'error')
        self.assertIn('Offline Mode', res_online_blocked['step_results'][0]['error'])

        res_offline_ok = self.svc.run_workflow(
            workflow_id='codebase_audit_crew',
            user_input='auth flow',
            internet_enabled=False,
            tool_caller=lambda _tool, q, _args, _net: {'output': f'GRAPH({q})', 'sources': [], 'media': []},
            llm_caller=lambda msgs: f"SYNTH({msgs[-1]['content'][:20]})",
        )
        self.assertEqual(res_offline_ok['status'], 'completed')
        self.assertEqual(len(res_offline_ok['step_results']), 3)

    def test_4_workflow_store_crud_for_custom_crews_and_runs(self):
        store = WorkflowStore(db_path=self.db_path)
        wf = validate_workflow_payload({
            'name': 'My Crew',
            'description': 'Test',
            'steps': [{'name': 'S1', 'role': 'Writer', 'tool': 'llm_only', 'prompt_template': '{{input}}'}],
        })
        saved = store.save_workflow(wf)
        self.assertEqual(len(store.list_workflows()), 1)
        self.assertIsNotNone(store.get_workflow(saved['id']))
        self.assertTrue(store.delete_workflow(saved['id']))
        self.assertIsNone(store.get_workflow(saved['id']))

        run_saved = store.save_run({
            'workflow_id': 'x',
            'workflow_name': 'My Crew',
            'user_input': 'hello',
            'status': 'completed',
            'step_results': [],
            'final_output': 'done',
            'elapsed_ms': 10,
        })
        self.assertTrue(store.delete_run(run_saved['id']))

    def test_5_rest_endpoints_json_and_sse_stream(self):
        with patch.object(wf_routes, 'workflow_svc', self.svc):
            client = app.test_client()

            r_list = client.get('/api/workflows')
            self.assertEqual(r_list.status_code, 200)
            self.assertGreaterEqual(len(r_list.get_json()['templates']), 4)

            r_create = client.post('/api/workflows', json={
                'name': 'API Custom Crew',
                'steps': [{'name': 'S1', 'role': 'Writer', 'tool': 'llm_only', 'prompt_template': '{{input}}'}],
            })
            self.assertEqual(r_create.status_code, 200)
            wf_id = r_create.get_json()['id']

            with patch(
                'services.workflows.tool_bridge._default_llm_call',
                return_value='MOCK_STREAM_OK',
            ):
                r_json = client.post('/api/workflows/run', json={
                    'workflow_id': wf_id,
                    'input': 'Hello crew',
                    'internet_enabled': False,
                    'stream': False,
                })
                self.assertEqual(r_json.status_code, 200)
                self.assertEqual(r_json.get_json()['final_output'], 'MOCK_STREAM_OK')

                r_sse = client.post('/api/workflows/run', json={
                    'workflow_id': wf_id,
                    'input': 'Stream crew',
                    'internet_enabled': False,
                    'stream': True,
                })
                self.assertEqual(r_sse.status_code, 200)
                body = r_sse.get_data(as_text=True)
                self.assertIn('workflow_started', body)
                self.assertIn('workflow_done', body)

            r_del = client.delete(f'/api/workflows/{wf_id}')
            self.assertEqual(r_del.status_code, 200)

    def test_6_intent_router_executes_agent_workflow_in_offline_mode(self):
        with patch.object(wf_mod, 'workflow_service', self.svc), \
             patch('services.workflows.tool_bridge._run_real_tool', return_value={'output': 'MOCK_GRAPH', 'sources': [], 'media': []}), \
             patch('services.workflows.tool_bridge._default_llm_call', return_value='FINAL_AUDIT_PLAN'):
            allowed = router_svc.get_allowed_tools(
                enabled_tools={'agent_workflow': True},
                web_search_allowed=False,
                internet_enabled=False,
            )
            self.assertIn('agent_workflow', allowed)

            with patch.object(
                router_svc,
                '_run_local_gemma_router',
                return_value='{"tool": "agent_workflow", "args": {"workflow_id": "codebase_audit_crew", "input": "auth module"}, "reason": "Run audit crew"}',
            ):
                decision = router_svc.route_user_intent(
                    message='Run codebase audit crew on the auth module',
                    enabled_tools={'agent_workflow': True},
                    active_model_id='gemma-4-e2b-router',
                    is_cloud=False,
                    internet_enabled=False,
                )
            self.assertEqual(decision['tool'], 'agent_workflow')

            res = router_svc.execute_routed_tool(
                decision,
                'Run codebase audit crew on the auth module',
                internet_enabled=False,
            )
            self.assertEqual(res['tool'], 'agent_workflow')
            self.assertIn('FINAL_AUDIT_PLAN', res['context_block'])


if __name__ == '__main__':
    unittest.main()
