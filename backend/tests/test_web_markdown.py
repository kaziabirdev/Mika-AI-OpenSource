import os
import sys
import unittest
from unittest.mock import MagicMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from app import app
from services import intent_router_service as router_svc
from services import web_markdown_service as wms


SAMPLE_DOC_HTML = """<!DOCTYPE html>
<html>
<head>
  <title>Mika Docs — Getting Started</title>
  <meta name="description" content="Quick start guide for Mika AI." />
  <style>.hidden { display: none; }</style>
  <script>console.log("tracking_secret_should_not_appear");</script>
</head>
<body>
  <nav>
    <a href="/home">Nav Home</a>
    <a href="/pricing">Nav Pricing</a>
  </nav>
  <div class="cookie-banner">Accept all cookies now</div>
  <main>
    <h1>Getting Started</h1>
    <p>Welcome to <strong>Mika AI</strong> documentation.</p>
    <h2>Installation</h2>
    <ul>
      <li>Install Python 3.11</li>
      <li>Run <code>pip install -r requirements.txt</code></li>
    </ul>
    <pre><code class="language-bash">python backend/app.py</code></pre>
    <p>Read the <a href="/docs/advanced">Advanced Guide</a> or visit <a href="https://external.example.org/other">External Site</a>.</p>
  </main>
  <footer>Copyright 2026 Footer Text</footer>
</body>
</html>
"""

SAMPLE_ADV_HTML = """<!DOCTYPE html>
<html>
<head><title>Mika Docs — Advanced Guide</title></head>
<body>
  <main>
    <h1>Advanced Guide</h1>
    <p>Configure multi-agent workflows cleanly.</p>
  </main>
</body>
</html>
"""


def _mock_response(url: str, html: str):
    resp = MagicMock()
    resp.status_code = 200
    resp.url = url
    resp.headers = {'Content-Type': 'text/html; charset=utf-8'}
    resp.encoding = 'utf-8'
    resp.content = html.encode('utf-8')
    resp.raise_for_status = MagicMock()
    return resp


def _fake_safe_public_url(url: str) -> bool:
    return 'docs.example.com' in str(url) or 'external.example.org' in str(url)


class TestWebMarkdownService(unittest.TestCase):
    def setUp(self):
        wms.clear_cache()

    def tearDown(self):
        wms.clear_cache()

    def test_1_boilerplate_stripped_and_markdown_preserved(self):
        with patch('services.browser_agent_service.is_safe_public_url', side_effect=_fake_safe_public_url), \
             patch('services.browser_agent.url_guard.is_safe_public_url', side_effect=_fake_safe_public_url), \
             patch('services.web_markdown_service.is_safe_public_url', side_effect=_fake_safe_public_url), \
             patch('services.web_markdown_service.requests.get', return_value=_mock_response('https://docs.example.com/docs/start', SAMPLE_DOC_HTML)):
            res = wms.scrape_url_to_markdown('https://docs.example.com/docs/start', internet_enabled=True)

        md = res['markdown']
        self.assertEqual(res['title'], 'Mika Docs — Getting Started')
        self.assertEqual(res['engine'], 'local_fast')
        self.assertIn('# Getting Started', md)
        self.assertIn('## Installation', md)
        self.assertIn('- Install Python 3.11', md)
        self.assertIn('```bash\npython backend/app.py\n```', md)
        self.assertIn('[Advanced Guide](https://docs.example.com/docs/advanced)', md)

        # Boilerplate must be stripped
        self.assertNotIn('tracking_secret_should_not_appear', md)
        self.assertNotIn('Nav Home', md)
        self.assertNotIn('Accept all cookies now', md)
        self.assertNotIn('Footer Text', md)

    def test_2_ssrf_urls_strictly_blocked(self):
        for unsafe in ('http://127.0.0.1:5000/secret', 'http://localhost:8080', 'file:///etc/passwd', 'http://169.254.169.254/latest/meta-data/'):
            with self.assertRaises(ValueError):
                wms.scrape_url_to_markdown(unsafe, internet_enabled=True)

    def test_3_offline_mode_returns_403_on_scrape_and_crawl(self):
        client = app.test_client()
        r1 = client.post('/api/web/scrape', json={'url': 'https://example.com', 'internet_enabled': False})
        self.assertEqual(r1.status_code, 403)
        self.assertIn('Offline Mode', r1.get_json().get('error', ''))

        r2 = client.post('/api/web/crawl', json={'url': 'https://example.com', 'max_pages': 3, 'internet_enabled': False})
        self.assertEqual(r2.status_code, 403)
        self.assertIn('Offline Mode', r2.get_json().get('error', ''))

    def test_4_ttl_cache_returns_cached_true_without_refetch(self):
        with patch('services.browser_agent_service.is_safe_public_url', side_effect=_fake_safe_public_url), \
             patch('services.browser_agent.url_guard.is_safe_public_url', side_effect=_fake_safe_public_url), \
             patch('services.web_markdown_service.is_safe_public_url', side_effect=_fake_safe_public_url), \
             patch('services.web_markdown_service.requests.get', return_value=_mock_response('https://docs.example.com/docs/start', SAMPLE_DOC_HTML)) as mock_get:
            first = wms.scrape_url_to_markdown('https://docs.example.com/docs/start', internet_enabled=True)
            second = wms.scrape_url_to_markdown('https://docs.example.com/docs/start', internet_enabled=True)

        self.assertFalse(first['cached'])
        self.assertTrue(second['cached'])
        self.assertEqual(first['markdown'], second['markdown'])
        self.assertEqual(mock_get.call_count, 1)

    def test_5_crawl_stays_on_same_domain_and_respects_max_pages(self):
        def fake_get(url, **kwargs):
            if url.endswith('/docs/start'):
                return _mock_response(url, SAMPLE_DOC_HTML)
            if url.endswith('/docs/advanced'):
                return _mock_response(url, SAMPLE_ADV_HTML)
            return _mock_response(url, '<html><body><p>Extra</p></body></html>')

        with patch('services.browser_agent_service.is_safe_public_url', side_effect=_fake_safe_public_url), \
             patch('services.browser_agent.url_guard.is_safe_public_url', side_effect=_fake_safe_public_url), \
             patch('services.web_markdown_service.is_safe_public_url', side_effect=_fake_safe_public_url), \
             patch('services.web_markdown_service.requests.get', side_effect=fake_get) as mock_get:
            res = wms.crawl_site_to_markdown('https://docs.example.com/docs/start', max_pages=2, internet_enabled=True)

        self.assertEqual(res['pages_crawled'], 2)
        fetched_urls = [call.args[0] for call in mock_get.call_args_list]
        self.assertIn('https://docs.example.com/docs/start', fetched_urls)
        self.assertIn('https://docs.example.com/docs/advanced', fetched_urls)
        self.assertNotIn('https://external.example.org/other', fetched_urls)
        self.assertIn('# Advanced Guide', res['combined_markdown'])

    def test_6_intent_router_executes_url_reader_via_web_markdown_service(self):
        with patch('services.browser_agent_service.is_safe_public_url', side_effect=_fake_safe_public_url), \
             patch('services.browser_agent.url_guard.is_safe_public_url', side_effect=_fake_safe_public_url), \
             patch('services.web_markdown_service.is_safe_public_url', side_effect=_fake_safe_public_url), \
             patch('services.web_markdown_service.requests.get', return_value=_mock_response('https://docs.example.com/docs/start', SAMPLE_DOC_HTML)):
            decision = {
                'tool': 'url_reader',
                'args': {'url': 'https://docs.example.com/docs/start', 'crawl': False, 'max_pages': 1},
            }
            labels = router_svc.get_tool_labels('url_reader', decision=decision)
            self.assertIn('docs.example.com', labels['running'])

            out = router_svc.execute_routed_tool(decision, 'Summarize https://docs.example.com/docs/start', internet_enabled=True)
            self.assertEqual(out['tool'], 'url_reader')
            self.assertIn('[Web-to-Markdown Content', out['context_block'])
            self.assertIn('# Getting Started', out['context_block'])
            self.assertEqual(len(out['sources']), 1)
            self.assertEqual(out['sources'][0]['domain'], 'docs.example.com')


if __name__ == '__main__':
    unittest.main(verbosity=2)
