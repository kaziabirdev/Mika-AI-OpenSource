"""Unit & REST API tests for Mika AI's 1-Click Offline Engine & Model Manager."""

import os
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from flask import Flask
from routes.engine_manager_routes import engine_manager_bp
from services.engine_manager.installer import EngineInstallCancelled, set_installer_hooks
from services.engine_manager import status as status_mod


class TestEngineManager(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.old_engines_dir = os.environ.get('MIKA_ENGINES_DIR')
        os.environ['MIKA_ENGINES_DIR'] = self.tmp_dir.name

        with status_mod._JOBS_LOCK:
            status_mod._JOBS.clear()

        self.installed_modules = set()
        self.app = Flask(__name__)
        self.app.register_blueprint(engine_manager_bp)
        self.client = self.app.test_client()

    def tearDown(self):
        set_installer_hooks(None, None)
        with status_mod._JOBS_LOCK:
            status_mod._JOBS.clear()
        if self.old_engines_dir is None:
            os.environ.pop('MIKA_ENGINES_DIR', None)
        else:
            os.environ['MIKA_ENGINES_DIR'] = self.old_engines_dir
        self.tmp_dir.cleanup()

    def _fake_check_packages(self, import_names):
        return all(name in self.installed_modules for name in (import_names or []))

    def test_01_status_lists_all_five_engines(self):
        with patch.object(status_mod, 'check_packages_installed', side_effect=self._fake_check_packages):
            res = self.client.get('/api/engines/status')
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        ids = [e['id'] for e in data['engines']]
        self.assertEqual(
            ids,
            ['whisper_tiny', 'whisper_base', 'whisper_small', 'kokoro_tts', 'rapid_ocr'],
        )
        self.assertEqual(data['total_disk_mb'], 0.0)
        self.assertFalse(data['any_installing'])

    def test_02_unknown_engine_returns_404_and_blocks_traversal(self):
        for bad_id in ('arbitrary-pip-pkg', 'os', '..%2Fetc'):
            res = self.client.post(f'/api/engines/{bad_id}/install', json={'internet_enabled': True})
            self.assertEqual(res.status_code, 404)
            res_del = self.client.delete(f'/api/engines/{bad_id}')
            self.assertEqual(res_del.status_code, 404)

    def test_03_offline_mode_rejects_install_with_403(self):
        res = self.client.post('/api/engines/whisper_base/install', json={'internet_enabled': False})
        self.assertEqual(res.status_code, 403)
        data = res.get_json()
        self.assertTrue(data.get('offline_blocked'))

    def test_04_online_install_progresses_to_ready_and_reports_disk_size(self):
        stages_seen = []

        def fake_pip(packages, cancel_event, progress_cb):
            progress_cb(35, f"Installing {', '.join(packages)}")
            self.installed_modules.add('faster_whisper')

        def fake_weights(spec, target_dir, cancel_event, progress_cb):
            progress_cb(75, 'Downloading weights...')
            os.makedirs(target_dir, exist_ok=True)
            # Write ~256 KB dummy weight file so size_on_disk_mb > 0
            with open(os.path.join(target_dir, 'model.bin'), 'wb') as f:
                f.write(b'x' * (256 * 1024))

        set_installer_hooks(fake_pip, fake_weights)

        with patch('services.engine_manager.installer.check_packages_installed', side_effect=self._fake_check_packages), \
             patch('services.engine_manager.status.check_packages_installed', side_effect=self._fake_check_packages):
            res = self.client.post('/api/engines/whisper_base/install', json={'internet_enabled': True})
            self.assertEqual(res.status_code, 202)

            deadline = time.time() + 5.0
            final_entry = None
            while time.time() < deadline:
                st = self.client.get('/api/engines/status').get_json()
                entry = next(e for e in st['engines'] if e['id'] == 'whisper_base')
                stages_seen.append(entry['state'])
                if entry['state'] in ('ready', 'error'):
                    final_entry = entry
                    break
                time.sleep(0.03)

            self.assertIsNotNone(final_entry)
            self.assertEqual(final_entry['state'], 'ready')
            self.assertEqual(final_entry['progress_pct'], 100)
            self.assertTrue(final_entry['installed'])
            self.assertGreater(final_entry['size_on_disk_mb'], 0.0)

    def test_05_delete_weights_removes_files_and_works_offline(self):
        eng_dir = os.path.join(self.tmp_dir.name, 'whisper_base')
        os.makedirs(eng_dir, exist_ok=True)
        with open(os.path.join(eng_dir, 'model.bin'), 'wb') as f:
            f.write(b'0' * (128 * 1024))
        with open(os.path.join(eng_dir, '.ready.json'), 'w', encoding='utf-8') as f:
            f.write('{"ready": true}')

        res = self.client.delete('/api/engines/whisper_base')
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertFalse(os.path.exists(eng_dir))
        self.assertEqual(data['size_on_disk_mb'], 0.0)
        self.assertFalse(data['weights_downloaded'])

    def test_06_cancel_stops_in_progress_install_cleanly(self):
        started = threading.Event()

        def slow_pip(packages, cancel_event, progress_cb):
            started.set()
            for _ in range(50):
                if cancel_event.is_set():
                    raise EngineInstallCancelled('Cancelled in test')
                time.sleep(0.02)

        set_installer_hooks(slow_pip, lambda *a, **kw: None)

        with patch('services.engine_manager.installer.check_packages_installed', return_value=False), \
             patch('services.engine_manager.status.check_packages_installed', return_value=False):
            res = self.client.post('/api/engines/kokoro_tts/install', json={'internet_enabled': True})
            self.assertEqual(res.status_code, 202)
            self.assertTrue(started.wait(timeout=2.0))

            cancel_res = self.client.post('/api/engines/kokoro_tts/cancel')
            self.assertEqual(cancel_res.status_code, 200)

            deadline = time.time() + 3.0
            final_state = None
            while time.time() < deadline:
                st = self.client.get('/api/engines/status').get_json()
                entry = next(e for e in st['engines'] if e['id'] == 'kokoro_tts')
                if entry['state'] == 'cancelled':
                    final_state = entry['state']
                    break
                time.sleep(0.03)
            self.assertEqual(final_state, 'cancelled')


if __name__ == '__main__':
    unittest.main()
