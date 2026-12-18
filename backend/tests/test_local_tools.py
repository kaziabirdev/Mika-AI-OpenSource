import os
import sys
import unittest

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from services.local_tools_service import (
    safe_eval_math,
    evaluate_math_expressions,
    is_safe_public_url,
    get_system_context,
)


class TestLocalToolsService(unittest.TestCase):
    def test_1_safe_ast_calculator_and_injection_rejection(self):
        self.assertEqual(safe_eval_math("12 * 15 + 7"), 187)
        self.assertEqual(safe_eval_math("sqrt(144) + 2 ** 3"), 20.0)
        self.assertEqual(safe_eval_math("-10 + abs(-5)"), -5)

        out = evaluate_math_expressions("What is 125 * 48 and sqrt(81)?")
        self.assertIn("125 * 48 = 6000", out)
        self.assertIn("sqrt(81) = 9", out)

        with self.assertRaises(ValueError):
            safe_eval_math("__import__('os').system('echo hacked')")
        with self.assertRaises(ValueError):
            safe_eval_math("open('/etc/passwd').read()")
        with self.assertRaises(ValueError):
            safe_eval_math("2 ** 5000")

    def test_2_url_ssrf_guard_blocks_private_and_loopback(self):
        self.assertFalse(is_safe_public_url("http://127.0.0.1/admin"))
        self.assertFalse(is_safe_public_url("http://localhost:5000/api"))
        self.assertFalse(is_safe_public_url("http://169.254.169.254/latest/meta-data"))
        self.assertFalse(is_safe_public_url("http://10.0.0.1/internal"))
        self.assertFalse(is_safe_public_url("http://192.168.1.1/"))
        self.assertFalse(is_safe_public_url("file:///etc/passwd"))

    def test_3_system_context_returns_valid_info(self):
        ctx = get_system_context()
        self.assertTrue(bool(ctx.strip()))
        self.assertIn("Local Date/Time:", ctx)
        self.assertIn("OS:", ctx)
        self.assertIn("CPU Cores:", ctx)
        self.assertIn("RAM:", ctx)


if __name__ == '__main__':
    unittest.main()
