"""Isolated unit tests for AST-guarded Local Python Data Sandbox."""

import os
import sys
import tempfile
import unittest
from unittest.mock import patch

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
import services.sandbox_service as sandbox_svc
import services.intent_router_service as router_svc


class TestPythonSandbox(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.charts_dir = os.path.join(self.tmp_dir.name, 'sandbox_charts')
        os.makedirs(self.charts_dir, exist_ok=True)

    def tearDown(self):
        self.tmp_dir.cleanup()

    def test_1_ast_guard_blocks_unsafe_code_and_allows_safe_math(self):
        blocked_samples = [
            'import os\nprint(os.listdir("."))',
            'import subprocess\nsubprocess.run(["ls"])',
            '__import__("os").system("id")',
            'eval("1+1")',
            '().__class__.__bases__[0].__subclasses__()',
        ]
        for sample in blocked_samples:
            res = sandbox_svc.validate_sandbox_code(sample)
            self.assertFalse(res['allowed'], f'Expected blocked for: {sample}')
            self.assertTrue(len(res['reason']) > 0)

        ok_res = sandbox_svc.validate_sandbox_code('import math\nprint(round(math.sqrt(144), 2))')
        self.assertTrue(ok_res['allowed'])

    def test_2_runner_executes_safe_code_and_enforces_timeout(self):
        res = sandbox_svc.execute_python_sandbox(
            code='nums = [10, 20, 30]\nprint("MEAN:", sum(nums) / len(nums))',
            timeout=10,
            charts_dir=self.charts_dir,
        )
        self.assertTrue(res['ok'])
        self.assertIn('MEAN: 20.0', res['stdout'])
        self.assertIsNone(res['blocked_reason'])

        t_res = sandbox_svc.execute_python_sandbox(
            code='while True:\n    pass',
            timeout=3,
            charts_dir=self.charts_dir,
        )
        self.assertFalse(t_res['ok'])
        self.assertIn('timed out', t_res['stderr'].lower())

    def test_3_chart_file_detection_captures_generated_svg_and_cleans_up(self):
        code = (
            "svg = '<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"100\" height=\"40\">"
            "<rect width=\"100\" height=\"40\" fill=\"#10b981\"/></svg>'\n"
            "with open('plot.svg', 'w') as f:\n"
            "    f.write(svg)\n"
            "print('CHART_WRITTEN')\n"
        )
        res = sandbox_svc.execute_python_sandbox(code=code, timeout=10, charts_dir=self.charts_dir)
        self.assertTrue(res['ok'])
        self.assertIn('CHART_WRITTEN', res['stdout'])
        self.assertEqual(len(res['charts']), 1)
        fname = res['charts'][0]['filename']
        self.assertTrue(fname.endswith('.svg'))
        self.assertTrue(os.path.isfile(os.path.join(self.charts_dir, fname)))

    def test_4_rest_endpoints_work_offline_and_block_path_traversal(self):
        with patch.object(sandbox_svc, 'SANDBOX_CHARTS_DIR', self.charts_dir), \
             patch('services.sandbox.runner.SANDBOX_CHARTS_DIR', self.charts_dir), \
             patch('services.sandbox.status.SANDBOX_CHARTS_DIR', self.charts_dir):
            client = app.test_client()

            r_status = client.get('/api/sandbox/status')
            self.assertEqual(r_status.status_code, 200)
            self.assertTrue(r_status.get_json()['ready'])

            r_blocked = client.post('/api/sandbox/run', json={'code': 'import os\nprint(1)'})
            self.assertEqual(r_blocked.status_code, 400)
            self.assertTrue(len(r_blocked.get_json()['blocked_reason']) > 0)

            r_run = client.post('/api/sandbox/run', json={
                'code': (
                    "with open('out.svg', 'w') as f:\n"
                    "    f.write('<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>')\n"
                    "print('OK_RUN')\n"
                ),
                'timeout': 10,
            })
            self.assertEqual(r_run.status_code, 200)
            data = r_run.get_json()
            self.assertTrue(data['ok'])
            self.assertEqual(len(data['charts']), 1)
            fname = data['charts'][0]['filename']

            r_get = client.get(f'/api/sandbox/charts/{fname}')
            self.assertEqual(r_get.status_code, 200)
            r_get.close()

            r_bad = client.get('/api/sandbox/charts/..%5C..%5Capp.py')
            self.assertEqual(r_bad.status_code, 400)

            r_del = client.delete(f'/api/sandbox/charts/{fname}')
            self.assertEqual(r_del.status_code, 200)

    def test_5_intent_router_executes_python_sandbox_in_offline_mode(self):
        with patch.object(sandbox_svc, 'SANDBOX_CHARTS_DIR', self.charts_dir), \
             patch('services.sandbox.runner.SANDBOX_CHARTS_DIR', self.charts_dir):
            allowed = router_svc.get_allowed_tools(
                enabled_tools={'python_sandbox': True},
                web_search_allowed=False,
                internet_enabled=False,
            )
            self.assertIn('python_sandbox', allowed)

            with patch.object(
                router_svc,
                '_run_local_gemma_router',
                return_value='{"tool": "python_sandbox", "args": {"code": "print(sum([2, 4, 6, 8]))"}, "reason": "Run Python calculation"}',
            ):
                decision = router_svc.route_user_intent(
                    message='Run Python to compute the sum of 2, 4, 6, 8',
                    enabled_tools={'python_sandbox': True},
                    active_model_id='gemma-4-e2b-router',
                    is_cloud=False,
                    internet_enabled=False,
                )
            self.assertEqual(decision['tool'], 'python_sandbox')

            res = router_svc.execute_routed_tool(
                decision,
                'Run Python to compute the sum of 2, 4, 6, 8',
                internet_enabled=False,
            )
            self.assertEqual(res['tool'], 'python_sandbox')
            self.assertIn('20', res['context_block'])


if __name__ == '__main__':
    unittest.main()
