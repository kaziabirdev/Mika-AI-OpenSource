"""Isolated unit tests for the Prompt & Model Evaluation Suite.

A temporary MIKA_EVALS_DB is installed before any app/service import so the
real backend/data directory is never touched. All model calls are injected.
"""

import json
import os
import sys
import tempfile
import unittest
from unittest.mock import patch

_TMP_ROOT = tempfile.TemporaryDirectory(prefix='mika_eval_tests_')
os.environ['MIKA_EVALS_DB'] = os.path.join(_TMP_ROOT.name, 'mika_evals_test.db')

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app  # noqa: E402
import routes.eval_suite_routes as ev_routes  # noqa: E402
import services.eval_suite_service as ev_mod  # noqa: E402
from services.eval_suite.assertions import evaluate_assertions  # noqa: E402
from services.eval_suite.eval_schema import get_starter_suites, validate_suite  # noqa: E402
from services.eval_suite.eval_store import EvalStore  # noqa: E402
from services.eval_suite_service import EvalSuiteService  # noqa: E402


def _suite_payload(case_count=3, assertion=None):
    assertion = assertion or {'type': 'contains', 'value': 'OK'}
    return {
        'id': 'unit_suite',
        'name': 'Unit Suite',
        'description': 'Deterministic test suite',
        'system_prompt': 'Answer briefly.',
        'cases': [
            {
                'id': f'c{i}',
                'name': f'Case {i}',
                'prompt': f'Question {i}?',
                'assertions': [dict(assertion)],
            }
            for i in range(1, case_count + 1)
        ],
    }


def _local(mid, label=None):
    return {'id': mid, 'label': label or mid, 'provider': 'local', 'is_cloud': False}


def _cloud(mid):
    return {'id': mid, 'label': mid, 'provider': 'openrouter', 'is_cloud': True}


class TestEvalSuite(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='mika_eval_case_')
        self.db_path = os.path.join(self.tmp.name, 'evals.db')
        with patch.dict(os.environ, {'MIKA_EVALS_DB': self.db_path}):
            self.svc = EvalSuiteService()
        self.suite = validate_suite(_suite_payload())

    def tearDown(self):
        self.tmp.cleanup()

    # 1. Deterministic grading of all seven assertion types -----------------
    def test_1_assertions_grade_all_seven_types(self):
        checks = [
            ('contains', 'Hello WORLD', {'type': 'contains', 'value': 'world'}, True),
            ('not_contains', 'Hello WORLD', {'type': 'not_contains', 'value': 'forbidden'}, True),
            ('not_contains', 'contains bad', {'type': 'not_contains', 'value': 'BAD'}, False),
            ('regex', 'Arrives at 11:00', {'type': 'regex', 'value': r'\d{2}:\d{2}'}, True),
            ('regex', 'nothing', {'type': 'regex', 'value': '['}, False),
            ('is_json', '{"a": 1}', {'type': 'is_json', 'value': None}, True),
            ('is_json', '```json\n{"a": 1}\n```', {'type': 'is_json', 'value': None}, True),
            ('is_json', 'not json at all', {'type': 'is_json', 'value': None}, False),
            ('json_keys', '{"a": 1, "b": 2}', {'type': 'json_keys', 'value': ['a', 'b']}, True),
            ('json_keys', '```json\n{"a": 1}\n```', {'type': 'json_keys', 'value': {'keys': ['a', 'z']}}, False),
            ('max_words', 'one two three four', {'type': 'max_words', 'value': 4}, True),
            ('max_words', 'one two three four five', {'type': 'max_words', 'value': 4}, False),
            ('max_latency_ms', 'x', {'type': 'max_latency_ms', 'value': 1000}, True),
            ('max_latency_ms', 'x', {'type': 'max_latency_ms', 'value': 100}, False),
        ]
        for label, output, assertion, expected in checks:
            with self.subTest(label=label, output=output, expected=expected):
                result = evaluate_assertions(output, [assertion], 250)
                self.assertEqual(result['passed'], expected)
                self.assertEqual(result['total_count'], 1)
                self.assertEqual(result['details'][0]['type'], assertion['type'])

        combined = evaluate_assertions(
            '```json\n{"ok": true}\n```',
            [
                {'type': 'is_json', 'value': None},
                {'type': 'json_keys', 'value': ['ok']},
                {'type': 'not_contains', 'value': 'sorry'},
            ],
            120,
        )
        self.assertTrue(combined['passed'])
        self.assertEqual(combined['score'], 1.0)
        self.assertEqual(len(combined['details']), 3)

    # 2. Strict sequential execution + RAM unloading + leaderboard ---------
    def test_2_sequential_execution_unload_and_leaderboard(self):
        calls = []
        unloads = []

        def caller(spec, messages, temperature, max_tokens, cancel_ev):
            calls.append((spec['id'], messages[-1]['content']))
            if spec['id'] == 'model-b' and messages[-1]['content'] == 'Question 2?':
                return 'WRONG OUTPUT'
            return f'OK response for {messages[-1]["content"]}'

        events = list(self.svc.run_eval_stream(
            {
                'suite': self.suite,
                'models': [_local('model-a'), _local('model-b')],
                'internet_enabled': True,
            },
            model_caller=caller,
            unload_fn=lambda: unloads.append('unloaded'),
            run_id='eval_seq',
        ))

        self.assertEqual(len(calls), 6)
        self.assertEqual([c[0] for c in calls], ['model-a'] * 3 + ['model-b'] * 3)
        self.assertEqual(unloads, ['unloaded'])

        kinds = [e['event'] for e in events]
        self.assertEqual(kinds.count('case_done'), 6)
        self.assertEqual(kinds.count('model_done'), 2)
        self.assertEqual(kinds.count('eval_done'), 1)

        done = next(e for e in events if e['event'] == 'eval_done')
        self.assertEqual(done['status'], 'completed')
        self.assertEqual(done['leaderboard'][0]['model_id'], 'model-a')
        self.assertEqual(done['leaderboard'][0]['pass_rate'], 1.0)
        self.assertAlmostEqual(done['leaderboard'][1]['pass_rate'], 2 / 3, places=3)
        self.assertEqual(done['leaderboard'][0]['rank'], 1)
        self.assertEqual(done['leaderboard'][1]['rank'], 2)

        saved = self.svc.get_eval_run('eval_seq')
        self.assertIsNotNone(saved)
        self.assertEqual(saved['status'], 'completed')
        self.assertEqual(len(saved['results']), 2)

    # 3. Mid-run cancellation -----------------------------------------------
    def test_3_cancel_eval_run_mid_run(self):
        calls = []
        cancel_results = []

        def caller(spec, messages, temperature, max_tokens, cancel_ev):
            calls.append(messages[-1]['content'])
            if len(calls) == 2:
                cancel_results.append(self.svc.cancel_eval_run('eval_cancel'))
            return 'OK'

        events = list(self.svc.run_eval_stream(
            {'suite': self.suite, 'models': [_local('model-a')], 'internet_enabled': True},
            model_caller=caller,
            unload_fn=lambda: None,
            run_id='eval_cancel',
        ))

        self.assertEqual(cancel_results, [True])
        self.assertEqual(len(calls), 2)
        kinds = [e['event'] for e in events]
        self.assertIn('eval_cancelled', kinds)
        self.assertIn('model_cancelled', kinds)
        self.assertIn('eval_done', kinds)
        done = next(e for e in events if e['event'] == 'eval_done')
        self.assertEqual(done['status'], 'cancelled')
        self.assertEqual(self.svc.get_eval_run('eval_cancel')['status'], 'cancelled')

    # 4. Offline mode skips cloud models ------------------------------------
    def test_4_offline_mode_skips_cloud_models(self):
        calls = []

        def caller(spec, messages, temperature, max_tokens, cancel_ev):
            calls.append(spec['id'])
            return 'OK'

        events = list(self.svc.run_eval_stream(
            {
                'suite': self.suite,
                'models': [_local('local-1'), _cloud('cloud-1')],
                'internet_enabled': False,
            },
            model_caller=caller,
            unload_fn=lambda: None,
            run_id='eval_offline',
        ))

        self.assertEqual(calls, ['local-1'] * len(self.suite['cases']))
        self.assertNotIn('cloud-1', calls)
        skipped = [e for e in events if e['event'] == 'model_error']
        self.assertEqual(len(skipped), 1)
        self.assertEqual(skipped[0]['reason'], 'offline_mode')
        self.assertIn('Offline Mode', skipped[0]['error'])
        done = next(e for e in events if e['event'] == 'eval_done')
        self.assertEqual(done['summary']['skipped_models'], 1)
        self.assertEqual(len(done['leaderboard']), 1)
        self.assertEqual(done['leaderboard'][0]['model_id'], 'local-1')

    # 5. Store CRUD for custom suites and runs ------------------------------
    def test_5_store_persists_and_deletes_suites_and_runs(self):
        store = EvalStore(self.db_path)
        saved = store.save_suite(self.suite)
        self.assertEqual(saved['id'], 'unit_suite')
        self.assertEqual(len(store.list_suites()), 1)
        self.assertEqual(store.get_suite('unit_suite')['name'], 'Unit Suite')
        self.assertTrue(store.delete_suite('unit_suite'))
        self.assertIsNone(store.get_suite('unit_suite'))

        run = store.save_run({
            'id': 'eval_store_test',
            'suite_id': 'unit_suite',
            'suite_name': 'Unit Suite',
            'models': [_local('model-a')],
            'summary': {'overall_pass_rate': 1.0},
            'results': [],
            'status': 'completed',
            'elapsed_ms': 123,
        })
        self.assertEqual(run['id'], 'eval_store_test')
        self.assertEqual(len(store.list_runs()), 1)
        self.assertEqual(store.get_run('eval_store_test')['elapsed_ms'], 123)
        self.assertTrue(store.delete_run('eval_store_test'))
        self.assertIsNone(store.get_run('eval_store_test'))

    # 6. REST endpoints incl. SSE streaming and HTTP 400 rejection ----------
    def test_6_rest_endpoints_and_sse_stream(self):
        with patch.object(ev_routes, 'eval_svc', ev_mod), \
             patch.object(ev_mod, 'eval_suite_service', self.svc):
            client = app.test_client()

            listing = client.get('/api/evals/suites')
            self.assertEqual(listing.status_code, 200)
            data = listing.get_json()
            self.assertEqual([s['id'] for s in data['templates']], [
                'json_reliability_suite', 'coding_accuracy_suite', 'reasoning_conciseness_suite'
            ])
            self.assertEqual(data['custom'], [])
            self.assertEqual(data['recent_runs'], [])

            created = client.post('/api/evals/suites', json=_suite_payload(case_count=2))
            self.assertEqual(created.status_code, 200)
            self.assertEqual(created.get_json()['id'], 'unit_suite')
            self.assertEqual(len(client.get('/api/evals/suites').get_json()['custom']), 1)

            bad = client.post('/api/evals/suites', json={'name': 'Broken', 'cases': []})
            self.assertEqual(bad.status_code, 400)

            def stream_with_mocks(payload):
                suite, req = self.svc.prepare_eval_request(payload)
                return self.svc.runner.run_eval_stream(
                    suite=suite,
                    models=req['models'],
                    temperature=req['temperature'],
                    max_tokens=req['max_tokens'],
                    internet_enabled=req['internet_enabled'],
                    model_caller=lambda *args: 'OK deterministic output',
                    unload_fn=lambda: None,
                )

            with patch.object(self.svc, 'run_eval_stream', side_effect=stream_with_mocks):
                resp = client.post('/api/evals/run', json={
                    'suite_id': 'unit_suite',
                    'models': [_local('model-a')],
                    'internet_enabled': True,
                })
                self.assertEqual(resp.status_code, 200)
                self.assertIn('text/event-stream', resp.content_type)
                events = [
                    json.loads(line[6:].strip())
                    for line in resp.get_data(as_text=True).splitlines()
                    if line.startswith('data: ')
                ]
                self.assertIn('eval_started', [e['event'] for e in events])
                self.assertIn('eval_done', [e['event'] for e in events])
                done = next(e for e in events if e['event'] == 'eval_done')
                self.assertEqual(done['status'], 'completed')

                bad_models = client.post('/api/evals/run', json={
                    'suite': self.suite, 'models': []
                })
                self.assertEqual(bad_models.status_code, 400)
                bad_suite = client.post('/api/evals/run', json={
                    'suite': {'name': 'Empty', 'cases': []}, 'models': [_local('m')]
                })
                self.assertEqual(bad_suite.status_code, 400)

            run_id = done['run_id']
            self.assertEqual(client.get('/api/evals/suites').get_json()['recent_runs'][0]['id'], run_id)
            self.assertEqual(client.delete(f'/api/evals/runs/{run_id}').status_code, 200)
            self.assertEqual(client.delete(f'/api/evals/runs/{run_id}').status_code, 404)
            self.assertEqual(client.delete('/api/evals/suites/unit_suite').status_code, 200)
            self.assertEqual(client.delete('/api/evals/suites/unit_suite').status_code, 404)
            self.assertEqual(client.get('/api/evals/suites').get_json()['custom'], [])


if __name__ == '__main__':
    unittest.main()
