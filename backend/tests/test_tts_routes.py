import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import app


class TestTtsRoutes(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_1_get_voices_returns_offline_and_online_lists(self):
        res = self.client.get("/api/tts/voices")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertIsInstance(data.get("offline_voices"), list)
        self.assertIsInstance(data.get("online_voices"), list)
        self.assertGreater(len(data["offline_voices"]), 0)
        self.assertGreater(len(data["online_voices"]), 0)
        self.assertIn("language", data["offline_voices"][0])
        self.assertIn("language", data["online_voices"][0])

    def test_2_speak_rejects_empty_and_over_limit_text(self):
        res_empty = self.client.post(
            "/api/tts/speak",
            json={"text": "   ", "voice": "edge:en-US-AriaNeural"},
        )
        self.assertEqual(res_empty.status_code, 400)
        self.assertIn("error", res_empty.get_json())

        res_long = self.client.post(
            "/api/tts/speak",
            json={"text": "a" * 5001, "voice": "edge:en-US-AriaNeural"},
        )
        self.assertEqual(res_long.status_code, 400)
        self.assertIn("error", res_long.get_json())

    def test_3_speak_rejects_invalid_rate_and_voice_types_with_400(self):
        res_rate = self.client.post(
            "/api/tts/speak",
            json={"text": "hello", "voice": "edge:en-US-AriaNeural", "rate": "fast"},
        )
        self.assertEqual(res_rate.status_code, 400)

        res_voice = self.client.post(
            "/api/tts/speak",
            json={"text": "hello", "voice": 123, "rate": 1.0},
        )
        self.assertEqual(res_voice.status_code, 400)

    def test_4_cloud_sync_configured_returns_200(self):
        res = self.client.get("/api/models/cloud/sync?provider=configured")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.get_json().get("status"), "success")


if __name__ == "__main__":
    unittest.main()
