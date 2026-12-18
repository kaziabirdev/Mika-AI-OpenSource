"""Isolated unit tests for Privacy-First On-Demand Screen Vision & Local OCR."""

import base64
import io
import os
import sys
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
import routes.screen_vision_routes as sv_routes
import services.screen_vision_service as sv_mod
from services.screen_vision.analyzer import detect_screen_signals
from services.screen_vision.capture_store import ScreenVisionStore
from services.screen_vision_service import ScreenVisionService
import services.intent_router_service as router_svc


def _dummy_png_bytes(width: int = 120, height: int = 60) -> bytes:
    buf = io.BytesIO()
    Image.new('RGB', (width, height), color=(16, 185, 129)).save(buf, format='PNG')
    return buf.getvalue()


class TestScreenVision(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmp_dir.name, 'test_screen_vision.db')
        self.captures_dir = os.path.join(self.tmp_dir.name, 'captures')
        os.makedirs(self.captures_dir, exist_ok=True)
        self.svc = ScreenVisionService(db_path=self.db_path, captures_dir=self.captures_dir)

    def tearDown(self):
        self.tmp_dir.cleanup()

    def test_1_detect_screen_signals_identifies_errors_and_ignores_plain_prose(self):
        err_text = (
            'Traceback (most recent call last):\n'
            '  File "app.py", line 42, in main\n'
            'TypeError: cannot read properties of undefined\n'
            'HTTP/1.1 500 Internal Server Error\n'
        )
        signals = detect_screen_signals(err_text)
        kinds = {s['kind'] for s in signals}
        self.assertIn('traceback', kinds)
        self.assertIn('exception', kinds)
        self.assertIn('http_error', kinds)

        plain_signals = detect_screen_signals('Welcome to Mika AI.\nEverything is running smoothly today.')
        self.assertEqual(plain_signals, [])

    def test_2_analyze_screen_bytes_validates_runs_ocr_and_rejects_bad_inputs(self):
        png_bytes = _dummy_png_bytes(160, 80)
        res = self.svc.analyze_bytes(
            raw_bytes=png_bytes,
            filename='term.png',
            source='upload',
            ocr_fn=lambda _b, _f: 'ValueError: invalid port\nLine 2',
        )
        self.assertEqual(res['width'], 160)
        self.assertEqual(res['height'], 80)
        self.assertIn('ValueError', res['ocr_text'])
        self.assertTrue(any(s['kind'] == 'exception' for s in res['signals']))
        self.assertTrue(os.path.isfile(os.path.join(self.captures_dir, res['filename'])))

        with self.assertRaises(ValueError):
            self.svc.analyze_bytes(raw_bytes=b'abc', filename='script.exe')

        with self.assertRaises(ValueError):
            self.svc.analyze_bytes(raw_bytes=b'x' * (21 * 1024 * 1024), filename='huge.png')

    def test_3_capture_store_fts5_search_delete_and_clear_all(self):
        store = ScreenVisionStore(db_path=self.db_path)
        png1 = _dummy_png_bytes()
        png2 = _dummy_png_bytes()
        f1 = os.path.join(self.captures_dir, 'sv_one.png')
        f2 = os.path.join(self.captures_dir, 'sv_two.png')
        with open(f1, 'wb') as out:
            out.write(png1)
        with open(f2, 'wb') as out:
            out.write(png2)

        c1 = store.save_capture({
            'filename': 'sv_one.png',
            'source': 'desktop',
            'width': 120,
            'height': 60,
            'capture_engine': 'mock',
            'ocr_engine': 'mock',
            'ocr_text': 'Kubernetes CrashLoopBackOff in pod api-server',
            'signals': [],
        })
        store.save_capture({
            'filename': 'sv_two.png',
            'source': 'upload',
            'width': 120,
            'height': 60,
            'capture_engine': 'upload',
            'ocr_engine': 'mock',
            'ocr_text': 'React Hook useEffect missing dependency',
            'signals': [],
        })

        hits = store.list_captures(q='Kubernetes')
        self.assertEqual(len(hits), 1)
        self.assertEqual(hits[0]['id'], c1['id'])

        self.assertTrue(store.delete_capture(c1['id'], captures_dir=self.captures_dir))
        self.assertFalse(os.path.exists(f1))

        cleared = store.clear_all_captures(captures_dir=self.captures_dir)
        self.assertEqual(cleared, 1)
        self.assertFalse(os.path.exists(f2))
        self.assertEqual(store.count_captures(), 0)

    def test_4_rest_endpoints_work_offline_and_block_path_traversal(self):
        png_bytes = _dummy_png_bytes(100, 50)
        b64_str = 'data:image/png;base64,' + base64.b64encode(png_bytes).decode('ascii')

        with patch.object(sv_routes, 'sv_svc', sv_mod), \
             patch.object(sv_mod, 'screen_vision_service', self.svc), \
             patch('services.screen_vision.analyzer.ocr_image_bytes', return_value={'ok': True, 'used': True, 'ocr_engine': 'mock_ocr', 'text': 'SyntaxError: unexpected EOF'}), \
             patch('services.screen_vision_service.capture_desktop_frame', return_value={'bytes': png_bytes, 'capture_engine': 'mock_desktop'}):
            client = app.test_client()

            r_status = client.get('/api/screen-vision/status')
            self.assertEqual(r_status.status_code, 200)
            self.assertEqual(r_status.get_json()['privacy_mode'], 'on_demand_only')

            r_cap = client.post('/api/screen-vision/capture', json={'note': 'check terminal'})
            self.assertEqual(r_cap.status_code, 200)
            cap = r_cap.get_json()
            self.assertEqual(cap['source'], 'desktop')

            r_an = client.post('/api/screen-vision/analyze', json={'image_base64': b64_str, 'source': 'window_picker'})
            self.assertEqual(r_an.status_code, 200)
            an = r_an.get_json()
            fname = an['filename']

            r_list = client.get('/api/screen-vision/captures?q=SyntaxError')
            self.assertEqual(r_list.status_code, 200)
            self.assertEqual(r_list.get_json()['count'], 2)

            r_img = client.get(f'/api/screen-vision/images/{fname}')
            self.assertEqual(r_img.status_code, 200)
            r_img.close()

            r_bad = client.get('/api/screen-vision/images/..%5C..%5Capp.py')
            self.assertEqual(r_bad.status_code, 400)

            r_del = client.delete(f'/api/screen-vision/captures/{an["id"]}')
            self.assertEqual(r_del.status_code, 200)

            r_clr = client.delete('/api/screen-vision/captures')
            self.assertEqual(r_clr.status_code, 200)

    def test_5_intent_router_executes_screen_vision_in_offline_mode(self):
        png_bytes = _dummy_png_bytes(80, 40)
        with patch.object(sv_mod, 'screen_vision_service', self.svc), \
             patch('services.screen_vision_service.capture_desktop_frame', return_value={'bytes': png_bytes, 'capture_engine': 'mock_desktop'}), \
             patch('services.screen_vision.analyzer.ocr_image_bytes', return_value={'ok': True, 'used': True, 'ocr_engine': 'mock_ocr', 'text': 'TypeError: x is not a function'}):
            allowed = router_svc.get_allowed_tools(
                enabled_tools={'screen_vision': True},
                web_search_allowed=False,
                internet_enabled=False,
            )
            self.assertIn('screen_vision', allowed)

            with patch.object(
                router_svc,
                '_run_local_gemma_router',
                return_value='{"tool": "screen_vision", "args": {"note": "explain error on screen"}, "reason": "User asked about screen"}',
            ):
                decision = router_svc.route_user_intent(
                    message='Look at my screen and explain this error',
                    enabled_tools={'screen_vision': True},
                    active_model_id='gemma-4-e2b-router',
                    is_cloud=False,
                    internet_enabled=False,
                )
            self.assertEqual(decision['tool'], 'screen_vision')

            res = router_svc.execute_routed_tool(
                decision,
                'Look at my screen and explain this error',
                internet_enabled=False,
            )
            self.assertEqual(res['tool'], 'screen_vision')
            self.assertIn('TypeError: x is not a function', res['context_block'])
            self.assertEqual(res['media_result']['media_type'], 'image')


if __name__ == '__main__':
    unittest.main()
