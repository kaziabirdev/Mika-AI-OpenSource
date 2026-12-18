"""Isolated unit tests for Kokoro-82M Offline AI Podcast Studio."""

import os
import sys
import tempfile
import unittest
from unittest.mock import patch

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
import routes.podcast_routes as podcast_routes
import services.podcast_service as pod_mod
from services.podcast.audio_mixer import stitch_dialogue_audio
from services.podcast.podcast_store import PodcastStore
from services.podcast.script_writer import generate_podcast_script
from services.podcast.tts_engine import synthesize_turn_wav
from services.podcast_service import PodcastService
import services.intent_router_service as router_svc


class TestPodcastStudio(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmp_dir.name, 'test_podcasts.db')
        self.podcasts_dir = os.path.join(self.tmp_dir.name, 'podcasts')
        os.makedirs(self.podcasts_dir, exist_ok=True)
        self.svc = PodcastService(db_path=self.db_path, podcasts_dir=self.podcasts_dir)

    def tearDown(self):
        self.tmp_dir.cleanup()

    def test_1_script_writer_alternates_hosts_and_falls_back_on_invalid_json(self):
        src = (
            'SQLite FTS5 enables instant full-text search without external vector databases. '
            'Local GraphRAG combines AST parsing with multi-hop symbol traversal. '
            'Everything runs privately on the user machine in Offline Mode.'
        )
        script = generate_podcast_script(
            source_text=src,
            title='Local GraphRAG Deep Dive',
            style='deep_dive',
            length='short',
            llm_caller=lambda _msgs: 'not-json {{{',
        )
        self.assertEqual(script['title'], 'Local GraphRAG Deep Dive')
        dialogue = script['dialogue']
        self.assertGreaterEqual(len(dialogue), 4)
        speakers = [d['speaker'] for d in dialogue]
        self.assertIn('host_a', speakers)
        self.assertIn('host_b', speakers)

    def test_2_audio_mixer_stitches_turns_into_non_empty_file(self):
        turn1 = os.path.join(self.tmp_dir.name, 't1.wav')
        turn2 = os.path.join(self.tmp_dir.name, 't2.wav')
        synthesize_turn_wav('Hello listeners, welcome to the show.', 'host_a', turn1)
        synthesize_turn_wav('Glad to be here, let us dive in.', 'host_b', turn2)

        fname, fmt, dur = stitch_dialogue_audio([turn1, turn2], output_dir=self.podcasts_dir, pause_ms=250)
        self.assertIn(fmt, ('mp3', 'wav'))
        self.assertGreater(dur, 0.5)
        out_path = os.path.join(self.podcasts_dir, fname)
        self.assertTrue(os.path.isfile(out_path))
        self.assertGreater(os.path.getsize(out_path), 100)

    def test_3_podcast_store_crud_lifecycle(self):
        store = PodcastStore(db_path=self.db_path)
        saved = store.save_episode({
            'title': 'Test Episode',
            'source_type': 'text',
            'style': 'quick_brief',
            'duration_sec': 4.2,
            'audio_filename': 'pod_abc123.mp3',
            'audio_format': 'mp3',
            'tts_engine': 'tone_fallback',
            'dialogue': [{'speaker': 'host_a', 'name': 'Alex', 'text': 'Hi!'}],
        })
        eid = saved['id']
        self.assertEqual(len(store.list_episodes()), 1)
        fetched = store.get_episode(eid)
        self.assertIsNotNone(fetched)
        self.assertEqual(fetched['title'], 'Test Episode')
        self.assertIsNotNone(store.delete_episode(eid))
        self.assertIsNone(store.get_episode(eid))

    def test_4_rest_endpoints_work_offline_and_block_path_traversal(self):
        with patch.object(podcast_routes, 'podcast_svc', pod_mod), \
             patch.object(pod_mod, 'podcast_service', self.svc):
            client = app.test_client()

            r_status = client.get('/api/podcast/status')
            self.assertEqual(r_status.status_code, 200)
            self.assertIn('active_tts_engine', r_status.get_json())

            r_gen = client.post('/api/podcast/generate', json={
                'title': 'Offline AI Overview',
                'source_text': 'Kokoro-82M runs neural speech synthesis locally on CPU with low latency.',
                'style': 'quick_brief',
                'length': 'short',
            })
            self.assertEqual(r_gen.status_code, 200)
            ep = r_gen.get_json()
            fname = ep['audio_filename']
            eid = ep['id']

            r_eps = client.get('/api/podcast/episodes')
            self.assertEqual(r_eps.status_code, 200)
            self.assertEqual(r_eps.get_json()['count'], 1)

            r_aud = client.get(f'/api/podcast/audio/{fname}')
            self.assertEqual(r_aud.status_code, 200)
            r_aud.close()

            r_bad = client.get('/api/podcast/audio/..%5C..%5Capp.py')
            self.assertEqual(r_bad.status_code, 400)

            r_del = client.delete(f'/api/podcast/episodes/{eid}')
            self.assertEqual(r_del.status_code, 200)

    def test_5_intent_router_executes_podcast_overview_in_offline_mode(self):
        with patch.object(pod_mod, 'podcast_service', self.svc):
            allowed = router_svc.get_allowed_tools(
                enabled_tools={'podcast_overview': True},
                web_search_allowed=False,
                internet_enabled=False,
            )
            self.assertIn('podcast_overview', allowed)

            with patch.object(
                router_svc,
                '_run_local_gemma_router',
                return_value='{"tool": "podcast_overview", "args": {"title": "Quantum Bits", "source_text": "Qubits use superposition and entanglement to process information.", "style": "deep_dive"}, "reason": "User requested podcast overview"}',
            ):
                decision = router_svc.route_user_intent(
                    message='Turn these notes about qubits into a podcast overview',
                    enabled_tools={'podcast_overview': True},
                    active_model_id='gemma-4-e2b-router',
                    is_cloud=False,
                    internet_enabled=False,
                )
            self.assertEqual(decision['tool'], 'podcast_overview')

            res = router_svc.execute_routed_tool(
                decision,
                'Turn these notes about qubits into a podcast overview',
                internet_enabled=False,
            )
            self.assertEqual(res['tool'], 'podcast_overview')
            self.assertEqual(res['media_result']['media_type'], 'music')
            self.assertTrue(res['media_result']['media_url'].startswith('/api/podcast/audio/'))


if __name__ == '__main__':
    unittest.main()
