import datetime
import os
import sys
import tempfile
import time
import unittest

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
from services import scheduler_service


class TestScheduledTasks(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.orig_file = scheduler_service.TASKS_FILE
        scheduler_service.set_tasks_file(os.path.join(self.tmp_dir.name, 'scheduled_tasks.json'))
        scheduler_service.set_llm_executor(None)

    def tearDown(self):
        scheduler_service.set_llm_executor(None)
        scheduler_service.set_tasks_file(self.orig_file)
        self.tmp_dir.cleanup()

    def test_1_crud_endpoints(self):
        # Create
        res = self.client.post('/api/tasks', json={
            'name': 'Morning Digest',
            'prompt': 'Summarize top AI updates',
            'schedule_type': 'daily',
            'time_of_day': '08:30',
            'web_search': True,
        })
        self.assertEqual(res.status_code, 201)
        task = res.get_json()['task']
        task_id = task['id']
        self.assertEqual(task['name'], 'Morning Digest')
        self.assertTrue(task['next_run_at'])

        # List
        list_res = self.client.get('/api/tasks')
        self.assertEqual(list_res.status_code, 200)
        list_data = list_res.get_json()
        self.assertTrue(list_data['scheduler_running'])
        self.assertEqual(len(list_data['tasks']), 1)

        # Update
        put_res = self.client.put(f'/api/tasks/{task_id}', json={
            'name': 'Evening Digest',
            'enabled': False,
        })
        self.assertEqual(put_res.status_code, 200)
        updated = put_res.get_json()['task']
        self.assertEqual(updated['name'], 'Evening Digest')
        self.assertFalse(updated['enabled'])
        self.assertIsNone(updated['next_run_at'])

        # Delete
        del_res = self.client.delete(f'/api/tasks/{task_id}')
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(len(self.client.get('/api/tasks').get_json()['tasks']), 0)

    def test_2_compute_next_run_all_schedule_types(self):
        now = datetime.datetime(2026, 12, 16, 10, 0, 0)  # Wednesday (weekday=2)

        # Daily later today
        d1 = scheduler_service.compute_next_run({
            'enabled': True, 'schedule_type': 'daily', 'time_of_day': '14:30'
        }, now=now)
        self.assertEqual(d1, '2026-12-16T14:30:00')

        # Daily earlier than now -> tomorrow
        d2 = scheduler_service.compute_next_run({
            'enabled': True, 'schedule_type': 'daily', 'time_of_day': '08:00'
        }, now=now)
        self.assertEqual(d2, '2026-12-17T08:00:00')

        # Weekly Friday (4)
        w1 = scheduler_service.compute_next_run({
            'enabled': True, 'schedule_type': 'weekly', 'day_of_week': 4, 'time_of_day': '09:00'
        }, now=now)
        self.assertEqual(w1, '2026-12-18T09:00:00')

        # Interval 6h
        i1 = scheduler_service.compute_next_run({
            'enabled': True, 'schedule_type': 'interval', 'interval_hours': 6
        }, now=now)
        self.assertEqual(i1, '2026-12-16T16:00:00')

        # Once
        o1 = scheduler_service.compute_next_run({
            'enabled': True, 'schedule_type': 'once', 'run_at': '2026-12-20T12:00:00'
        }, now=now)
        self.assertEqual(o1, '2026-12-20T12:00:00')

    def test_3_run_now_executes_and_stores_history(self):
        scheduler_service.set_llm_executor(lambda t: (f"Executed: {t['prompt']}", 'mock-model'))

        res = self.client.post('/api/tasks', json={
            'name': 'Quick Check',
            'prompt': 'Check status',
            'schedule_type': 'once',
            'run_at': '2026-12-20T12:00:00',
        })
        self.assertEqual(res.status_code, 201)
        task_id = res.get_json()['task']['id']

        run_res = self.client.post(f'/api/tasks/{task_id}/run')
        self.assertEqual(run_res.status_code, 202)
        self.assertEqual(run_res.get_json()['task']['last_status'], 'running')

        # Wait briefly for background worker thread
        final_task = None
        for _ in range(30):
            final_task = scheduler_service.get_task(task_id)
            if final_task and final_task.get('last_status') != 'running':
                break
            time.sleep(0.05)

        self.assertIsNotNone(final_task)
        self.assertEqual(final_task['last_status'], 'success')
        self.assertFalse(final_task['enabled'])  # 'once' disables after run
        self.assertEqual(len(final_task['run_history']), 1)
        self.assertEqual(final_task['run_history'][0]['output'], 'Executed: Check status')
        self.assertEqual(final_task['run_history'][0]['model'], 'mock-model')


if __name__ == '__main__':
    unittest.main()
