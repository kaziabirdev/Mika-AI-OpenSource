import os
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
from services.browser_service import BrowserSessionManager
import services.obscura_manager as obscura_manager
from services.vault import SecureKeyVault


class TestBrowserService(unittest.TestCase):
    def setUp(self):
        self._tmp_vault_dir = tempfile.TemporaryDirectory()
        self._test_vault = SecureKeyVault(vault_path=os.path.join(self._tmp_vault_dir.name, '.vault'))
        self._vault_patchers = [
            patch('services.vault.vault', self._test_vault),
            patch('services.cloud_client.vault', self._test_vault),
            patch('routes.llm_routes.vault', self._test_vault),
            patch('services.llm_service.vault', self._test_vault),
            patch('config.vault', self._test_vault),
        ]
        for p in self._vault_patchers:
            p.start()
        self.client = app.test_client()

    def tearDown(self):
        for p in reversed(self._vault_patchers):
            p.stop()
        self._tmp_vault_dir.cleanup()

    def test_1_ssrf_blocks_private_loopback_and_file_urls_on_navigate(self):
        blocked_urls = [
            'http://127.0.0.1',
            'http://127.0.0.1:5000/api/browser/status',
            'http://localhost',
            'http://localhost:3000',
            'http://169.254.169.254/latest/meta-data/',
            'file:///etc/passwd',
        ]
        for url in blocked_urls:
            resp = self.client.post('/api/browser/navigate', json={'url': url})
            self.assertEqual(resp.status_code, 400, f'Expected 400 for blocked URL {url}, got {resp.status_code}')
            data = resp.get_json()
            self.assertIsInstance(data, dict)
            self.assertIn('error', data)

    def test_2_status_stop_and_clear_endpoints_return_200_valid_json(self):
        status_resp = self.client.get('/api/browser/status')
        self.assertEqual(status_resp.status_code, 200)
        status_data = status_resp.get_json()
        self.assertIsInstance(status_data, dict)
        for key in (
            'installed', 'state', 'percent', 'downloaded_bytes', 'total_bytes',
            'render_capable', 'needs_reinstall', 'active', 'status',
            'current_url', 'page_title', 'screenshot_b64', 'error_message', 'logs',
        ):
            self.assertIn(key, status_data)

        stop_resp = self.client.post('/api/browser/stop')
        self.assertEqual(stop_resp.status_code, 200)
        stop_data = stop_resp.get_json()
        self.assertIsInstance(stop_data, dict)
        self.assertTrue(stop_data.get('stopped'))
        self.assertEqual(stop_data['state']['status'], 'stopped')

        clear_resp = self.client.post('/api/browser/clear')
        self.assertEqual(clear_resp.status_code, 200)
        clear_data = clear_resp.get_json()
        self.assertIsInstance(clear_data, dict)
        self.assertTrue(clear_data.get('cleared'))
        self.assertEqual(clear_data['state']['status'], 'idle')
        self.assertEqual(clear_data['state']['logs'], [])

    def test_3_graceful_fallback_when_obscura_binary_is_absent(self):
        manager = BrowserSessionManager()
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.headers = {'Content-Type': 'text/html; charset=utf-8'}
        mock_response.iter_content.return_value = [
            b'<html><head><title>Fallback Page</title></head><body><h1>Hello World</h1></body></html>'
        ]

        with patch('services.browser_service.get_obscura_binary_path', return_value=None), \
             patch('services.browser_service.is_safe_public_url', return_value=True), \
             patch('services.browser_service.requests.get', return_value=mock_response):
            result = manager.open_and_extract('https://example.com', timeout=10)

        self.assertTrue(result['ok'])
        self.assertEqual(result['engine'], 'http_fallback')
        self.assertEqual(result['title'], 'Fallback Page')
        self.assertIn('Hello World', result['text'])
        self.assertIsNone(result['screenshot_b64'])

        state = manager.get_state()
        self.assertFalse(state['active'])
        self.assertEqual(state['status'], 'idle')
        self.assertTrue(any('Obscura not installed' in entry['action'] for entry in state['logs']))

    def test_4_asset_selection_rejects_no_render_and_prefers_full_render(self):
        sample_assets = [
            {'name': 'obscura-x86_64-linux-no-render-stealth.tar.gz', 'browser_download_url': 'https://example.com/nr-stealth.tar.gz', 'size': 47535629},
            {'name': 'obscura-x86_64-linux-no-render.tar.gz', 'browser_download_url': 'https://example.com/nr.tar.gz', 'size': 44124028},
            {'name': 'obscura-x86_64-linux-webgl-preview.tar.gz', 'browser_download_url': 'https://example.com/webgl.tar.gz', 'size': 81068219},
            {'name': 'obscura-x86_64-linux.tar.gz', 'browser_download_url': 'https://example.com/std.tar.gz', 'size': 72493499},
            {'name': 'obscura-x86_64-linux-stealth.tar.gz', 'browser_download_url': 'https://example.com/stealth.tar.gz', 'size': 75880732},
        ]

        with patch('services.obscura_manager.platform.system', return_value='Linux'), \
             patch('services.obscura_manager.platform.machine', return_value='x86_64'):
            chosen = obscura_manager._select_release_asset(sample_assets)
            self.assertIsNotNone(chosen)
            self.assertEqual(chosen['name'], 'obscura-x86_64-linux-stealth.tar.gz')

            # Without stealth, picks standard full-render (still never no-render)
            no_stealth_assets = [a for a in sample_assets if a['name'] != 'obscura-x86_64-linux-stealth.tar.gz']
            chosen_std = obscura_manager._select_release_asset(no_stealth_assets)
            self.assertIsNotNone(chosen_std)
            self.assertEqual(chosen_std['name'], 'obscura-x86_64-linux.tar.gz')

            # Only no-render assets -> must return None
            only_no_render = [a for a in sample_assets if 'no-render' in a['name']]
            self.assertIsNone(obscura_manager._select_release_asset(only_no_render))

    def test_5_pause_resume_cancel_and_uninstall_endpoints(self):
        with tempfile.TemporaryDirectory() as tmp_bin:
            tmp_meta = os.path.join(tmp_bin, 'obscura_meta.json')
            tmp_part_meta = os.path.join(tmp_bin, 'obscura_download.json')

            with patch.object(obscura_manager, 'BIN_DIR', tmp_bin), \
                 patch.object(obscura_manager, 'META_PATH', tmp_meta), \
                 patch.object(obscura_manager, 'PARTIAL_META_PATH', tmp_part_meta), \
                 patch('services.obscura_manager.shutil.which', return_value=None), \
                 patch('services.obscura_manager._start_worker_thread') as mock_worker:

                # Start install -> downloading
                resp = self.client.post('/api/browser/install', json={'force_fresh': True})
                self.assertEqual(resp.status_code, 202)
                data = resp.get_json()
                self.assertTrue(data['started'])
                self.assertEqual(data['status']['state'], 'downloading')
                self.assertEqual(mock_worker.call_count, 1)

                # Pause install -> paused
                pause_resp = self.client.post('/api/browser/install/pause')
                self.assertEqual(pause_resp.status_code, 200)
                pause_data = pause_resp.get_json()
                self.assertTrue(pause_data['paused'])
                self.assertEqual(pause_data['status']['state'], 'paused')

                # Resume install -> downloading
                resume_resp = self.client.post('/api/browser/install/resume')
                self.assertEqual(resume_resp.status_code, 202)
                resume_data = resume_resp.get_json()
                self.assertTrue(resume_data['resumed'])
                self.assertEqual(resume_data['status']['state'], 'downloading')
                self.assertEqual(mock_worker.call_count, 2)

                # Create a fake .part file to confirm cancel deletes it
                part_file = os.path.join(tmp_bin, 'obscura-x86_64-linux-stealth.tar.gz.part')
                with open(part_file, 'wb') as f:
                    f.write(b'partial-data')

                cancel_resp = self.client.post('/api/browser/install/cancel')
                self.assertEqual(cancel_resp.status_code, 200)
                cancel_data = cancel_resp.get_json()
                self.assertTrue(cancel_data['cancelled'])
                self.assertEqual(cancel_data['status']['state'], 'not_installed')
                self.assertFalse(os.path.exists(part_file))

                # Create fake installed binaries and verify DELETE /api/browser/install cleans up
                bin_file = os.path.join(tmp_bin, obscura_manager._get_binary_filename())
                worker_file = os.path.join(tmp_bin, obscura_manager._get_worker_filename())
                with open(bin_file, 'wb') as f:
                    f.write(b'bin')
                with open(worker_file, 'wb') as f:
                    f.write(b'worker')

                uninst_resp = self.client.delete('/api/browser/install')
                self.assertEqual(uninst_resp.status_code, 200)
                uninst_data = uninst_resp.get_json()
                self.assertTrue(uninst_data['uninstalled'])
                self.assertEqual(uninst_data['status']['state'], 'not_installed')
                self.assertFalse(os.path.exists(bin_file))
                self.assertFalse(os.path.exists(worker_file))

    def test_6_offline_mode_blocks_browser_open_and_agent_run_with_403(self):
        expected_err = 'Offline Mode is active. Switch to Online in the header to use Live Browser.'

        resp_open = self.client.post('/api/browser/open', json={
            'url': 'https://example.com',
            'internet_enabled': False,
        })
        self.assertEqual(resp_open.status_code, 403)
        self.assertEqual(resp_open.get_json().get('error'), expected_err)

        resp_nav = self.client.post('/api/browser/navigate', json={
            'url': 'https://example.com',
            'internet_enabled': False,
        })
        self.assertEqual(resp_nav.status_code, 403)
        self.assertEqual(resp_nav.get_json().get('error'), expected_err)

        resp_agent = self.client.post('/api/browser/agent/run', json={
            'goal': 'Open wikipedia.org and summarize AI',
            'start_url': 'https://wikipedia.org',
            'internet_enabled': False,
        })
        self.assertEqual(resp_agent.status_code, 403)
        self.assertEqual(resp_agent.get_json().get('error'), expected_err)


if __name__ == '__main__':
    unittest.main()
