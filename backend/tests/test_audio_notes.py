"""Isolated unit tests for Offline Audio & Meeting Note Taker Engine."""

import io
import os
import sys
import tempfile
import unittest
import wave
from unittest.mock import patch

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
import routes.audio_notes_routes as audio_routes
import services.audio_notes_service as ans_mod
from services.audio_notes.audio_prep import sanitize_audio_filename, validate_audio_upload
from services.audio_notes.note_synthesizer import synthesize_meeting_notes
from services.audio_notes.notes_store import AudioNotesStore
from services.audio_notes_service import AudioNotesService
import services.intent_router_service as router_svc


def _create_dummy_wav_bytes() -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        wf.writeframes(b'\x00\x00' * 1600)
    return buf.getvalue()


class TestAudioNotesEngine(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmp_dir.name, 'test_audio_notes.db')
        self.svc = AudioNotesService(db_path=self.db_path)

    def tearDown(self):
        self.tmp_dir.cleanup()

    def test_1_audio_prep_validates_extensions_and_blocks_path_traversal(self):
        name, ext = validate_audio_upload('Sprint_Sync.mp3', size_bytes=2048)
        self.assertEqual(name, 'Sprint_Sync.mp3')
        self.assertEqual(ext, '.mp3')

        with self.assertRaises(ValueError):
            validate_audio_upload('malware.exe', size_bytes=1024)

        with self.assertRaises(ValueError):
            sanitize_audio_filename('../../etc/passwd')

        with self.assertRaises(ValueError):
            sanitize_audio_filename('..\\..\\secret.wav')

    def test_2_note_synthesizer_deterministic_fallback_on_invalid_llm_json(self):
        transcript = (
            'Today we reviewed the Q4 release roadmap. '
            'We decided to ship the offline Whisper integration first. '
            'Sarah will update the API documentation by Friday. '
            'Alex needs to run the regression suite before deployment.'
        )
        notes = synthesize_meeting_notes(
            transcript=transcript,
            title='Q4 Roadmap Sync',
            llm_caller=lambda _msgs: 'not valid json {{{',
        )
        self.assertEqual(notes['title'], 'Q4 Roadmap Sync')
        self.assertTrue(len(notes['summary']) > 10)
        self.assertTrue(len(notes['key_points']) >= 2)
        self.assertTrue(any('Sarah' in a or 'Alex' in a for a in notes['action_items']))
        self.assertTrue(any('decided' in d.lower() for d in notes['decisions']))

    def test_3_notes_store_persists_fts5_searches_and_deletes(self):
        store = AudioNotesStore(db_path=self.db_path)
        saved = store.save_note({
            'title': 'Architecture Review',
            'source_filename': 'arch.wav',
            'language': 'en',
            'duration_sec': 12.5,
            'engine': 'mock',
            'transcript': 'We discussed Kubernetes autoscaling and SQLite FTS5 indexing.',
            'segments': [{'start': 0.0, 'end': 5.0, 'text': 'We discussed Kubernetes autoscaling.'}],
            'summary': 'Reviewed scaling and local FTS5 indexing.',
            'key_points': ['SQLite FTS5 selected'],
            'action_items': ['Benchmark FTS5 latency'],
            'decisions': ['Use SQLite FTS5'],
        })
        nid = saved['id']
        fetched = store.get_note(nid)
        self.assertIsNotNone(fetched)
        self.assertEqual(fetched['title'], 'Architecture Review')

        hits = store.search_notes('Kubernetes')
        self.assertEqual(len(hits), 1)
        self.assertEqual(hits[0]['id'], nid)

        self.assertTrue(store.delete_note(nid))
        self.assertIsNone(store.get_note(nid))

    def test_4_rest_endpoints_work_offline_end_to_end(self):
        mock_tx = {
            'segments': [{'start': 0.0, 'end': 3.2, 'text': 'We agreed to launch the beta next week.'}],
            'transcript': 'We agreed to launch the beta next week. John will prepare the release notes.',
            'language': 'en',
            'duration_sec': 3.2,
            'engine': 'mock_whisper',
        }
        with patch.object(audio_routes, 'audio_notes_svc', self.svc), \
             patch('services.audio_notes_service.transcribe_audio', return_value=mock_tx):
            client = app.test_client()

            r_status = client.get('/api/audio-notes/status')
            self.assertEqual(r_status.status_code, 200)
            self.assertIn('ffmpeg_available', r_status.get_json())

            wav_bytes = _create_dummy_wav_bytes()
            r_up = client.post(
                '/api/audio-notes/transcribe',
                data={
                    'audio': (io.BytesIO(wav_bytes), 'standup.wav'),
                    'title': 'Daily Standup',
                },
                content_type='multipart/form-data',
            )
            self.assertEqual(r_up.status_code, 200)
            created = r_up.get_json()
            self.assertEqual(created['title'], 'Daily Standup')
            note_id = created['id']

            r_list = client.get('/api/audio-notes?q=beta')
            self.assertEqual(r_list.status_code, 200)
            self.assertEqual(r_list.get_json()['count'], 1)

            r_del = client.delete(f'/api/audio-notes/{note_id}')
            self.assertEqual(r_del.status_code, 200)

    def test_5_intent_router_executes_meeting_notes_in_offline_mode(self):
        self.svc.store.save_note({
            'title': 'Product Kickoff',
            'source_filename': 'kickoff.wav',
            'language': 'en',
            'duration_sec': 45.0,
            'engine': 'mock',
            'transcript': 'Elena will finalize the pricing tier by Thursday.',
            'segments': [],
            'summary': 'Discussed pricing tier launch.',
            'key_points': ['Pricing tier review'],
            'action_items': ['Elena will finalize the pricing tier by Thursday.'],
            'decisions': ['Approved starter tier'],
        })
        with patch.object(ans_mod, 'audio_notes_service', self.svc):
            allowed = router_svc.get_allowed_tools(
                enabled_tools={'meeting_notes': True},
                web_search_allowed=False,
                internet_enabled=False,
            )
            self.assertIn('meeting_notes', allowed)

            with patch.object(
                router_svc,
                '_run_local_gemma_router',
                return_value='{"tool": "meeting_notes", "args": {"query": "pricing tier"}, "reason": "User asked about meeting notes"}',
            ):
                decision = router_svc.route_user_intent(
                    message='What did we decide about the pricing tier in the kickoff meeting?',
                    enabled_tools={'meeting_notes': True},
                    active_model_id='gemma-4-e2b-router',
                    is_cloud=False,
                    internet_enabled=False,
                )
            self.assertEqual(decision['tool'], 'meeting_notes')

            res = router_svc.execute_routed_tool(
                decision,
                'What did we decide about the pricing tier in the kickoff meeting?',
                internet_enabled=False,
            )
            self.assertEqual(res['tool'], 'meeting_notes')
            self.assertIn('Elena will finalize the pricing tier', res['context_block'])


if __name__ == '__main__':
    unittest.main()
