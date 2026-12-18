"""Isolated unit tests for Offline Subtitle, Video Summary & Auto-Dubbing Studio."""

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
import routes.video_studio_routes as vs_routes
import services.video_studio_service as vs_mod
from services.video_studio.dubbing_engine import synthesize_and_mux_dubbing
from services.video_studio.subtitle_formatter import build_video_chapters, format_srt, format_vtt
from services.video_studio_service import VideoStudioService
import services.intent_router_service as router_svc


def _dummy_wav_bytes() -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        wf.writeframes(b'\x00\x00' * 1600)
    return buf.getvalue()


class TestVideoStudio(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmp_dir.name, 'test_video_studio.db')
        self.out_dir = os.path.join(self.tmp_dir.name, 'video_studio_out')
        os.makedirs(self.out_dir, exist_ok=True)
        self.svc = VideoStudioService(db_path=self.db_path, output_dir=self.out_dir)

    def tearDown(self):
        self.tmp_dir.cleanup()

    def test_1_subtitle_formatter_srt_vtt_and_deterministic_chapters(self):
        segs = [
            {'start': 0.0, 'end': 2.5, 'text': 'Welcome to Mika AI offline studio.'},
            {'start': 3.125, 'end': 6.0, 'text': 'Today we cover local Whisper and Kokoro.'},
        ]
        srt = format_srt(segs)
        vtt = format_vtt(segs)
        self.assertIn('00:00:00,000 --> 00:00:02,500', srt)
        self.assertIn('00:00:03,125 --> 00:00:06,000', srt)
        self.assertTrue(vtt.startswith('WEBVTT\n\n'))
        self.assertIn('00:00:03.125 --> 00:00:06.000', vtt)

        chap = build_video_chapters(segs, ' '.join(s['text'] for s in segs))
        self.assertTrue(len(chap['summary']) > 5)
        self.assertGreaterEqual(len(chap['chapters']), 1)

    def test_2_dubbing_engine_stitches_timeline_audio_and_handles_missing_ffmpeg(self):
        segs = [
            {'start': 0.0, 'end': 1.0, 'text': 'First line.'},
            {'start': 1.5, 'end': 2.5, 'text': 'Second line.'},
        ]
        with patch('services.video_studio.dubbing_engine.shutil.which', return_value=None):
            res = synthesize_and_mux_dubbing(segments=segs, output_dir=self.out_dir)
        self.assertEqual(res['dubbed_format'], 'wav')
        out_fp = os.path.join(self.out_dir, res['dubbed_filename'])
        self.assertTrue(os.path.isfile(out_fp))
        self.assertGreater(os.path.getsize(out_fp), 100)

    def test_3_pipeline_saves_files_and_delete_job_cleans_disk(self):
        wav_path = os.path.join(self.tmp_dir.name, 'clip.wav')
        with open(wav_path, 'wb') as f:
            f.write(_dummy_wav_bytes())

        mock_tx = {
            'segments': [{'start': 0.0, 'end': 2.0, 'text': 'Offline subtitle test.'}],
            'transcript': 'Offline subtitle test.',
            'language': 'en',
            'duration_sec': 2.0,
            'engine': 'mock_whisper',
        }
        job = self.svc.process_video_media(
            media_path=wav_path,
            source_filename='clip.wav',
            title='Demo Clip',
            enable_dubbing=True,
            transcribe_fn=lambda *_a, **_kw: mock_tx,
        )
        srt_fp = os.path.join(self.out_dir, job['srt_filename'])
        vtt_fp = os.path.join(self.out_dir, job['vtt_filename'])
        dub_fp = os.path.join(self.out_dir, job['dubbed_filename'])
        self.assertTrue(os.path.isfile(srt_fp))
        self.assertTrue(os.path.isfile(vtt_fp))
        self.assertTrue(os.path.isfile(dub_fp))

        self.assertEqual(len(self.svc.list_jobs()), 1)
        self.assertIsNotNone(self.svc.get_job(job['id']))
        self.assertTrue(self.svc.delete_job(job['id']))
        self.assertFalse(os.path.exists(srt_fp))
        self.assertFalse(os.path.exists(vtt_fp))
        self.assertFalse(os.path.exists(dub_fp))

    def test_4_rest_endpoints_work_offline_and_block_bad_ext_and_traversal(self):
        mock_tx = {
            'segments': [{'start': 0.0, 'end': 1.5, 'text': 'API video test.'}],
            'transcript': 'API video test.',
            'language': 'en',
            'duration_sec': 1.5,
            'engine': 'mock_whisper',
        }
        with patch.object(vs_routes, 'vs_svc', vs_mod), \
             patch.object(vs_mod, 'video_studio_service', self.svc), \
             patch('services.video_studio.pipeline.transcribe_audio', return_value=mock_tx):
            client = app.test_client()

            r_st = client.get('/api/video-studio/status')
            self.assertEqual(r_st.status_code, 200)
            self.assertIn('tts_engine', r_st.get_json())

            r_bad_ext = client.post(
                '/api/video-studio/process',
                data={'media': (io.BytesIO(b'abc'), 'bad.exe')},
                content_type='multipart/form-data',
            )
            self.assertEqual(r_bad_ext.status_code, 400)

            r_proc = client.post(
                '/api/video-studio/process',
                data={'media': (io.BytesIO(_dummy_wav_bytes()), 'lecture.wav'), 'title': 'Lecture 1'},
                content_type='multipart/form-data',
            )
            self.assertEqual(r_proc.status_code, 200)
            job = r_proc.get_json()
            srt_name = job['srt_filename']

            r_srt = client.get(f'/api/video-studio/files/{srt_name}')
            self.assertEqual(r_srt.status_code, 200)
            r_srt.close()

            r_trav = client.get('/api/video-studio/files/..%5C..%5Capp.py')
            self.assertEqual(r_trav.status_code, 400)

            r_del = client.delete(f'/api/video-studio/jobs/{job["id"]}')
            self.assertEqual(r_del.status_code, 200)

    def test_5_intent_router_executes_video_studio_in_offline_mode(self):
        wav_path = os.path.join(self.tmp_dir.name, 'talk.wav')
        with open(wav_path, 'wb') as f:
            f.write(_dummy_wav_bytes())

        mock_tx = {
            'segments': [{'start': 0.0, 'end': 2.0, 'text': 'Router video summary test.'}],
            'transcript': 'Router video summary test.',
            'language': 'en',
            'duration_sec': 2.0,
            'engine': 'mock_whisper',
        }
        with patch.object(vs_mod, 'video_studio_service', self.svc), \
             patch('services.video_studio.pipeline.transcribe_audio', return_value=mock_tx):
            allowed = router_svc.get_allowed_tools(
                enabled_tools={'video_studio': True},
                web_search_allowed=False,
                internet_enabled=False,
            )
            self.assertIn('video_studio', allowed)

            with patch.object(
                router_svc,
                '_run_local_gemma_router',
                return_value=f'{{"tool": "video_studio", "args": {{"file_path": "{wav_path}", "enable_dubbing": false}}, "reason": "Generate subtitles"}}',
            ):
                decision = router_svc.route_user_intent(
                    message=f'Generate SRT subtitles for {wav_path}',
                    enabled_tools={'video_studio': True},
                    active_model_id='gemma-4-e2b-router',
                    is_cloud=False,
                    internet_enabled=False,
                )
            self.assertEqual(decision['tool'], 'video_studio')

            res = router_svc.execute_routed_tool(
                decision,
                f'Generate SRT subtitles for {wav_path}',
                internet_enabled=False,
            )
            self.assertEqual(res['tool'], 'video_studio')
            self.assertIn('Router video summary test.', res['context_block'])


if __name__ == '__main__':
    unittest.main()
