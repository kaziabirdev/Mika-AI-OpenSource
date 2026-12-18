import json
import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import app
from routes import backup_routes
from services.memory_service import memory_service


class TestBackupRestore(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        self._orig_chats = backup_routes._read_json(backup_routes._CHATS_BACKUP_PATH, [])
        self._test_chat_id = "test-backup-chat-9991"
        self._test_mem_text = "User prefers dark espresso in test_backup_restore"

    def tearDown(self):
        # Restore original backup_chats.json
        backup_routes._write_json(backup_routes._CHATS_BACKUP_PATH, self._orig_chats)
        # Remove synthetic test memory if created
        for m in memory_service.list_memories(limit=500):
            if m.get("content") == self._test_mem_text:
                memory_service.delete_memory(m["id"])

    def test_1_export_returns_v1_schema_without_api_keys(self):
        res = self.client.get("/api/backup/export")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data.get("schema_version"), "mika_backup_v1")
        self.assertIn("chats", data)
        self.assertIn("memories", data)
        self.assertNotIn("api_keys", data)
        self.assertNotIn("hf_token", data)

    def test_2_import_rejects_invalid_schema_with_400(self):
        res = self.client.post("/api/backup/import", json={"schema_version": "wrong_v0"})
        self.assertEqual(res.status_code, 400)
        self.assertIn("error", res.get_json())

    def test_3_round_trip_import_is_idempotent(self):
        payload = {
            "schema_version": "mika_backup_v1",
            "chats": [{"id": self._test_chat_id, "title": "Test Backup Chat", "messages": []}],
            "memories": [{"content": self._test_mem_text, "category": "preferences"}],
            "custom_instructions": "Be concise.",
        }
        res1 = self.client.post("/api/backup/import", json=payload)
        self.assertEqual(res1.status_code, 200)
        d1 = res1.get_json()
        self.assertGreaterEqual(d1["imported_chats"], 1)
        self.assertTrue(d1["restored_instructions"])

        res2 = self.client.post("/api/backup/import", json=payload)
        self.assertEqual(res2.status_code, 200)
        d2 = res2.get_json()
        self.assertGreaterEqual(d2["skipped_chats"], 1)
        self.assertEqual(d2["imported_memories"], 0)


if __name__ == "__main__":
    unittest.main()
