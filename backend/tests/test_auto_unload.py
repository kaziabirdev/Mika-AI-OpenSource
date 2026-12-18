import os
import sys
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import app
from services.llm import local_runtime


class TestAutoUnload(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        self._orig_minutes = local_runtime.get_auto_unload_minutes()

    def tearDown(self):
        local_runtime.set_auto_unload_minutes(self._orig_minutes)
        while local_runtime._active_generations > 0:
            local_runtime.end_local_generation()

    def test_1_idle_watchdog_unloads_after_timeout_when_idle(self):
        local_runtime.set_auto_unload_minutes(5)
        with patch.object(local_runtime, "_get_state", side_effect=lambda k: object() if k == "llm_instance" else None), \
             patch.object(local_runtime, "get_current_loaded_model_id", return_value="phi-4"), \
             patch.object(local_runtime, "unload_local_model", return_value={"unloaded": True, "freed_model": "phi-4"}) as mock_unload:
            local_runtime._last_activity_ts = time.time() - 400
            did_unload = local_runtime.check_idle_unload()
            self.assertTrue(did_unload)
            mock_unload.assert_called_once_with(reason="idle_timeout")

    def test_2_idle_watchdog_skips_when_disabled_or_generating(self):
        with patch.object(local_runtime, "_get_state", side_effect=lambda k: object() if k == "llm_instance" else None), \
             patch.object(local_runtime, "get_current_loaded_model_id", return_value="phi-4"), \
             patch.object(local_runtime, "unload_local_model") as mock_unload:
            local_runtime.set_auto_unload_minutes(0)
            local_runtime._last_activity_ts = time.time() - 9999
            self.assertFalse(local_runtime.check_idle_unload())
            mock_unload.assert_not_called()

            local_runtime.set_auto_unload_minutes(5)
            local_runtime.begin_local_generation()
            local_runtime._last_activity_ts = time.time() - 9999
            self.assertFalse(local_runtime.check_idle_unload())
            mock_unload.assert_not_called()
            local_runtime.end_local_generation()

    def test_3_memory_settings_and_unload_endpoints(self):
        res_get = self.client.get("/api/llm/memory-settings")
        self.assertEqual(res_get.status_code, 200)
        self.assertIn("auto_unload_minutes", res_get.get_json())

        res_bad = self.client.post("/api/llm/memory-settings", json={"auto_unload_minutes": -5})
        self.assertEqual(res_bad.status_code, 400)

        res_set = self.client.post("/api/llm/memory-settings", json={"auto_unload_minutes": 15})
        self.assertEqual(res_set.status_code, 200)
        self.assertEqual(res_set.get_json().get("auto_unload_minutes"), 15)

        res_unload = self.client.post("/api/llm/unload")
        self.assertEqual(res_unload.status_code, 200)
        self.assertIn("unloaded", res_unload.get_json())


if __name__ == "__main__":
    unittest.main()
