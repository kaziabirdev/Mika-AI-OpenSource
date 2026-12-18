import os
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from app import app
from services import intent_router_service as router_svc
from services import motion_video_service as mvs_mod
from services.motion_video.html_composer import compile_scene_plan_to_html
from services.motion_video.scene_schema import (
    generate_scene_plan,
    validate_scene_plan,
)
from services.motion_video_service import MotionVideoService


class TestMotionVideoEngine(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.out_dir = os.path.join(self.tmpdir.name, 'motion_videos')
        self.svc = MotionVideoService(output_dir=self.out_dir)

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_1_scene_schema_clamps_values_and_deterministic_fallback(self):
        # Invalid raw plan falls back deterministically
        plan = validate_scene_plan(
            'not-a-dict',
            fallback_prompt='Mika AI Launch, 100% Local, Fast Engine',
            theme='unknown_theme',
            aspect_ratio='4:3',
            duration_sec=99,
            fps=120,
        )
        self.assertEqual(plan['theme'], 'midnight')
        self.assertEqual(plan['aspect_ratio'], '16:9')
        self.assertEqual(plan['duration_sec'], 15.0)
        self.assertEqual(plan['fps'], 30)
        self.assertGreaterEqual(len(plan['scenes']), 2)

        # LLM returning malformed JSON falls back safely
        with patch('services.llm_service.stream_cloud_provider_chat', return_value=iter(['{bad json'])):
            gen_plan = generate_scene_plan(
                prompt='Build faster with Mika AI, GraphRAG, Local Browser',
                theme='neon',
                aspect_ratio='9:16',
                duration_sec=4,
                fps=15,
                model_id='gemini-4-neon',
                is_cloud=True,
            )
        self.assertEqual(gen_plan['theme'], 'neon')
        self.assertEqual(gen_plan['aspect_ratio'], '9:16')
        self.assertEqual(gen_plan['duration_sec'], 4.0)
        self.assertEqual(gen_plan['fps'], 15)

    def test_2_html_composer_generates_self_contained_animation_with_seek(self):
        plan = validate_scene_plan(None, fallback_prompt='Kinetic Typography Demo, Fast Local Render', theme='editorial')
        html_doc = compile_scene_plan_to_html(plan)
        self.assertIn('window.__mikaSeek', html_doc)
        self.assertIn(plan['scenes'][0]['heading'], html_doc)
        self.assertIn('requestAnimationFrame', html_doc)

    def test_3_render_motion_video_creates_non_empty_file(self):
        res = self.svc.render_motion_video(
            prompt='Mika AI Studio, Zero GPU Rendering, Offline Ready',
            theme='minimal_light',
            aspect_ratio='1:1',
            duration_sec=4,
            fps=15,
        )
        self.assertTrue(res['filename'].endswith(('.mp4', '.webp')))
        out_path = os.path.join(self.out_dir, res['filename'])
        self.assertTrue(os.path.isfile(out_path))
        self.assertGreater(os.path.getsize(out_path), 500)
        self.assertEqual(res['width'], 640)
        self.assertEqual(res['height'], 640)

    def test_4_rest_endpoints_work_offline_and_block_path_traversal(self):
        with patch.object(mvs_mod, 'motion_video_service', self.svc), \
             patch('routes.motion_video_routes.motion_video_service', self.svc):
            client = app.test_client()

            r_status = client.get('/api/motion-video/status')
            self.assertEqual(r_status.status_code, 200)
            self.assertTrue(r_status.get_json()['pillow_available'])

            r_gen = client.post('/api/motion-video/generate', json={
                'prompt': 'Offline Launch Promo, Privacy First',
                'theme': 'midnight',
                'aspect_ratio': '16:9',
                'duration_sec': 4,
                'fps': 15,
            })
            self.assertEqual(r_gen.status_code, 200)
            fname = r_gen.get_json()['filename']

            r_get = client.get(f'/api/motion-video/files/{fname}')
            self.assertEqual(r_get.status_code, 200)
            r_get.close()

            # Path traversal blocked
            r_bad = client.get('/api/motion-video/files/..%5C..%5Capp.py')
            self.assertEqual(r_bad.status_code, 400)

            r_del = client.delete(f'/api/motion-video/files/{fname}')
            self.assertEqual(r_del.status_code, 200)

    def test_5_intent_router_executes_motion_video_in_offline_mode(self):
        with patch.object(mvs_mod, 'motion_video_service', self.svc):
            allowed = router_svc.get_allowed_tools(
                enabled_tools={'motion_video': True},
                web_search_allowed=False,
                internet_enabled=False,
            )
            self.assertIn('motion_video', allowed)

            decision = {
                'tool': 'motion_video',
                'args': {
                    'prompt': 'Mika AI Offline Motion Video',
                    'aspect_ratio': '16:9',
                    'duration_sec': 4,
                    'theme': 'neon',
                },
            }
            labels = router_svc.get_tool_labels('motion_video', decision=decision)
            self.assertIn('Motion Graphics', labels['running'])

            out = router_svc.execute_routed_tool(decision, 'Make a motion video', internet_enabled=False)
            self.assertEqual(out['tool'], 'motion_video')
            self.assertIn('[Motion Graphics Video Rendered]', out['context_block'])
            self.assertTrue(out['media_result']['success'])
            self.assertEqual(out['media_result']['media_type'], 'video')
            self.assertTrue(out['media_result']['media_url'].startswith('/api/motion-video/files/'))


if __name__ == '__main__':
    unittest.main(verbosity=2)
