import os
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import app
from services.llm import storage_settings


class TestModelStorage(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        self._orig_info = storage_settings.get_storage_info()
        self._temp_dir = tempfile.mkdtemp(prefix="mika_models_test_")

    def tearDown(self):
        if self._orig_info.get("is_custom"):
            storage_settings.set_models_dir(self._orig_info["models_dir"])
        else:
            storage_settings.reset_models_dir()
        shutil.rmtree(self._temp_dir, ignore_errors=True)

    def test_1_get_storage_info_returns_expected_fields(self):
        res = self.client.get("/api/llm/storage-info")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        for key in ("models_dir", "model_count", "total_models_gb", "disk_free_gb", "disk_total_gb"):
            self.assertIn(key, data)

    def test_2_switch_to_custom_dir_counts_gguf_and_resets(self):
        dummy_gguf = os.path.join(self._temp_dir, "dummy-model.gguf")
        with open(dummy_gguf, "wb") as f:
            f.write(b"0" * 1024)

        res_set = self.client.post("/api/llm/storage-info", json={"models_dir": self._temp_dir})
        self.assertEqual(res_set.status_code, 200)
        data = res_set.get_json()
        self.assertTrue(data["is_custom"])
        self.assertEqual(data["model_count"], 1)

        res_reset = self.client.post("/api/llm/storage-info", json={"reset": True})
        self.assertEqual(res_reset.status_code, 200)
        self.assertFalse(res_reset.get_json()["is_custom"])

    def test_3_rejects_regular_file_path_with_400(self):
        file_path = os.path.join(self._temp_dir, "not_a_dir.txt")
        with open(file_path, "w", encoding="utf-8") as f:
            f.write("hello")

        res = self.client.post("/api/llm/storage-info", json={"models_dir": file_path})
        self.assertEqual(res.status_code, 400)
        self.assertIn("error", res.get_json())


if __name__ == "__main__":
    unittest.main()
