"""Isolated unit tests for Crash-Proof Sequential Side-by-Side Model Arena."""

import os
import sys
import tempfile
import unittest
from unittest.mock import patch

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
import routes.arena_routes as arena_routes
from services.arena.arena_schema import validate_arena_request
from services.arena.arena_store import ArenaStore
from services.arena_service import ArenaService


class TestModelArena(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmp_dir.name, 'test_arena.db')
        self.svc = ArenaService(db_path=self.db_path)

    def tearDown(self):
        self.tmp_dir.cleanup()

    def test_1_schema_enforces_model_count_and_forces_sequential_for_local(self):
        with self.assertRaises(ValueError):
            validate_arena_request({'prompt': 'Hi', 'models': [{'id': 'm1', 'is_cloud': True}]})

        too_many = [{'id': f'm{i}', 'is_cloud': True} for i in range(7)]
        with self.assertRaises(ValueError):
            validate_arena_request({'prompt': 'Hi', 'models': too_many})

        mixed = validate_arena_request({
            'prompt': 'Compare',
            'execution_mode': 'parallel_cloud',
            'models': [
                {'id': 'phi-4', 'is_cloud': False},
                {'id': 'gemini-4-neon', 'is_cloud': True},
            ],
        })
        self.assertEqual(mixed['execution_mode'], 'sequential')

        cloud_only = validate_arena_request({
            'prompt': 'Compare',
            'execution_mode': 'parallel_cloud',
            'models': [
                {'id': 'gpt-5', 'is_cloud': True},
                {'id': 'gemini-4-neon', 'is_cloud': True},
            ],
        })
        self.assertEqual(cloud_only['execution_mode'], 'parallel_cloud')

    def test_2_sequential_order_ram_unloading_and_metrics(self):
        order_log = []
        unload_calls = []

        def fake_streamer(spec, _msgs, _temp, _mtok, _cancel):
            mid = spec['id']
            order_log.append(f'start:{mid}')
            yield 'Hello '
            yield 'world '
            yield 'from '
            yield mid
            order_log.append(f'end:{mid}')

        payload = {
            'prompt': 'Explain SQLite FTS5',
            'models': [
                {'id': 'local-a', 'is_cloud': False},
                {'id': 'local-b', 'is_cloud': False},
                {'id': 'cloud-c', 'is_cloud': True},
            ],
        }
        events = list(
            self.svc.run_arena_stream(
                payload,
                model_streamer=fake_streamer,
                unload_fn=lambda: unload_calls.append('unloaded'),
            )
        )
        self.assertEqual(
            order_log,
            ['start:local-a', 'end:local-a', 'start:local-b', 'end:local-b', 'start:cloud-c', 'end:cloud-c'],
        )
        self.assertEqual(len(unload_calls), 1)

        done_evs = [e for e in events if e.get('event') == 'model_done']
        self.assertEqual(len(done_evs), 3)
        for d in done_evs:
            self.assertGreaterEqual(d['ttft_ms'], 0)
            self.assertGreater(d['token_count'], 0)
            self.assertGreater(d['tokens_per_sec'], 0)

    def test_3_mid_run_cancellation_marks_remaining_models_cancelled(self):
        def slow_streamer(spec, _msgs, _temp, _mtok, _cancel):
            yield 'First '
            yield 'token'

        payload = {
            'prompt': 'Test cancel',
            'models': [
                {'id': 'm1', 'is_cloud': True},
                {'id': 'm2', 'is_cloud': True},
                {'id': 'm3', 'is_cloud': True},
            ],
        }
        events = []
        for ev in self.svc.run_arena_stream(payload, model_streamer=slow_streamer):
            events.append(ev)
            if ev.get('event') == 'model_done' and ev.get('index') == 0:
                self.assertTrue(self.svc.cancel_arena_run(ev['run_id']))

        cancelled = [e for e in events if e.get('event') == 'model_cancelled']
        self.assertEqual({c['model_id'] for c in cancelled}, {'m2', 'm3'})

    def test_4_offline_mode_skips_cloud_and_runs_local(self):
        def fake_streamer(spec, _msgs, _temp, _mtok, _cancel):
            yield f"LOCAL_OK:{spec['id']}"

        payload = {
            'prompt': 'Offline test',
            'internet_enabled': False,
            'models': [
                {'id': 'cloud-x', 'is_cloud': True},
                {'id': 'local-y', 'is_cloud': False},
            ],
        }
        events = list(self.svc.run_arena_stream(payload, model_streamer=fake_streamer, unload_fn=lambda: None))
        errs = [e for e in events if e.get('event') == 'model_error']
        dones = [e for e in events if e.get('event') == 'model_done']
        self.assertEqual(len(errs), 1)
        self.assertIn('Offline Mode', errs[0]['error'])
        self.assertEqual(len(dones), 1)
        self.assertEqual(dones[0]['text'], 'LOCAL_OK:local-y')

    def test_5_arena_store_persists_winner_lists_and_deletes(self):
        store = ArenaStore(db_path=self.db_path)
        saved = store.save_arena_run({
            'prompt': 'Test prompt',
            'models': [{'id': 'a'}, {'id': 'b'}],
            'results': [{'model_id': 'a', 'status': 'done'}, {'model_id': 'b', 'status': 'done'}],
            'total_elapsed_ms': 250,
        })
        rid = saved['id']
        self.assertEqual(len(store.list_arena_runs()), 1)

        updated = store.set_arena_winner(rid, 'b')
        self.assertEqual(updated['winner_model_id'], 'b')
        self.assertTrue(store.delete_arena_run(rid))
        self.assertIsNone(store.get_arena_run(rid))

    def test_6_rest_endpoints_sse_winner_delete_and_400_validation(self):
        with patch.object(arena_routes, 'arena_svc', self.svc), \
             patch('services.arena.arena_runner._default_model_streamer', side_effect=lambda s, *a: iter([f"TOK_{s['id']}"])), \
             patch('services.arena.arena_runner._default_unload_fn', return_value=None):
            client = app.test_client()

            r_bad = client.post('/api/arena/run', json={'prompt': 'Hi', 'models': [{'id': 'only_one'}]})
            self.assertEqual(r_bad.status_code, 400)

            r_sse = client.post('/api/arena/run', json={
                'prompt': 'Compare A and B',
                'models': [
                    {'id': 'local-a', 'is_cloud': False},
                    {'id': 'local-b', 'is_cloud': False},
                ],
            })
            self.assertEqual(r_sse.status_code, 200)
            body = r_sse.get_data(as_text=True)
            self.assertIn('arena_started', body)
            self.assertIn('arena_done', body)

            r_runs = client.get('/api/arena/runs')
            self.assertEqual(r_runs.status_code, 200)
            runs = r_runs.get_json()['runs']
            self.assertEqual(len(runs), 1)
            rid = runs[0]['id']

            r_win = client.patch(f'/api/arena/runs/{rid}/winner', json={'winner_model_id': 'local-b'})
            self.assertEqual(r_win.status_code, 200)
            self.assertEqual(r_win.get_json()['winner_model_id'], 'local-b')

            r_del = client.delete(f'/api/arena/runs/{rid}')
            self.assertEqual(r_del.status_code, 200)


if __name__ == '__main__':
    unittest.main()
