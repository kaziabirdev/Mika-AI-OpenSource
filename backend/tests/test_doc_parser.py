"""Tests for the Docling-Style Pro Doc Parser (offline PDF/DOCX/table/OCR engine).

Fully isolated: every test runs inside ``tempfile.TemporaryDirectory()`` and
never touches the network or downloads heavy models.
"""

import io
import json
import os
import re
import sys
import tempfile
import unittest
import zipfile
from unittest.mock import patch

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
from services import doc_parser_service as dp_svc
from services import graph_rag_service as grs_mod
from services import intent_router_service as router_svc
from services.doc_parser import document_pipeline
from services.doc_parser.ocr_engine import ocr_image_bytes
from services.doc_parser.table_markdown import (
    clean_hyphenated_linebreaks,
    finalize_markdown,
    format_table_as_markdown,
    normalize_table_grid,
    page_anchor,
)
from services.graph_rag.doc_extractor import extract_text_from_bytes
from services.graph_rag_service import GraphRAGService

DOCX_XML = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    '<w:body>'
    '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Quarterly Report</w:t></w:r></w:p>'
    '<w:p><w:r><w:t>Revenue grew stead-'
    '<w:br/>ily across all regions this year.</w:t></w:r></w:p>'
    '<w:tbl>'
    '<w:tr><w:tc><w:p><w:r><w:t>Region</w:t></w:r></w:p></w:tc>'
    '<w:tc><w:p><w:r><w:t>Revenue</w:t></w:r></w:p></w:tc></w:tr>'
    '<w:tr><w:tc><w:p><w:r><w:t>EMEA</w:t></w:r></w:p></w:tc>'
    '<w:tc><w:p><w:r><w:t>$4.2M</w:t></w:r></w:p></w:tc></w:tr>'
    '</w:tbl>'
    '</w:body></w:document>'
)


def build_docx(path: str) -> None:
    """Generates a minimal valid .docx (zip + word/document.xml) on disk."""
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('[Content_Types].xml', '<?xml version="1.0"?><Types/>')
        archive.writestr('_rels/.rels', '<?xml version="1.0"?><Relationships/>')
        archive.writestr('word/document.xml', DOCX_XML)


def build_minimal_pdf(text: str) -> bytes:
    """Generates a valid single-page PDF in memory with correct xref offsets."""
    parts: list = []

    def add(chunk) -> None:
        parts.append(chunk.encode('latin-1') if isinstance(chunk, str) else chunk)

    def pos() -> int:
        return sum(len(p) for p in parts)

    add('%PDF-1.4\n')
    offsets = {}

    def add_obj(num: int, body: str) -> None:
        offsets[num] = pos()
        add(f'{num} 0 obj\n{body}\nendobj\n')

    add_obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
    add_obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
    add_obj(
        3,
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] '
        '/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    )
    stream = f'BT /F1 24 Tf 72 720 Td ({text}) Tj ET'
    add_obj(4, f'<< /Length {len(stream)} >>\nstream\n{stream}\nendstream')
    add_obj(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')

    xref_pos = pos()
    xref = 'xref\n0 6\n0000000000 65535 f \n'
    for i in range(1, 6):
        xref += f'{offsets[i]:010d} 00000 n \n'
    add(xref)
    add(f'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF')
    return b''.join(parts)


class TestTableMarkdown(unittest.TestCase):
    def test_aligned_grid_output(self):
        md = format_table_as_markdown([
            ['Name', 'Qty'],
            ['Widget', '3'],
            ['Bolt With A Very Long Cell', '12'],
        ])
        lines = md.split('\n')
        self.assertEqual(len(lines), 4)
        self.assertTrue(lines[1].startswith('| ---'))
        widths = {len(line) for line in lines}
        self.assertEqual(len(widths), 1, 'All table rows must be column-aligned')
        for line in lines:
            self.assertTrue(line.startswith('| ') and line.endswith(' |'))

    def test_irregular_empty_and_pipe_cells(self):
        grid = normalize_table_grid([
            ['A', 'B', 'C'],
            ['only-one'],
            None,
            [],
            [None, '', 'x|y'],
        ])
        self.assertEqual(len(grid), 3)  # None/empty rows dropped
        self.assertTrue(all(len(row) == 3 for row in grid))  # irregular rows padded

        md = format_table_as_markdown([['col1', 'col2'], ['a|b', None]])
        lines = md.split('\n')
        self.assertEqual(len(lines), 3)
        self.assertIn('a\\|b', md)
        self.assertEqual(len({len(l) for l in lines}), 1, 'Pipe cells must not break alignment')
        column_counts = {len(re.findall(r'(?<!\\)\|', line)) for line in lines}
        self.assertEqual(column_counts, {3}, 'Escaped pipes must not add columns')

    def test_headerless_grid_gets_generated_header(self):
        md = format_table_as_markdown([['1', '2'], ['3', '4']], header=False)
        self.assertIn('Column 1', md)
        self.assertIn('Column 2', md)

    def test_text_cleanup_helpers(self):
        self.assertEqual(clean_hyphenated_linebreaks('exam-\nple'), 'example')
        self.assertEqual(page_anchor(3), '<!-- Page 3 -->')
        self.assertEqual(page_anchor('x'), '<!-- Page 1 -->')
        out = finalize_markdown('#Title\n\n\n\n##Sub')
        self.assertIn('# Title', out)
        self.assertNotIn('\n\n\n', out)


class TestDocxStdlibExtractor(unittest.TestCase):
    def test_builtin_extractor_parses_generated_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            docx_path = os.path.join(tmp, 'report.docx')
            build_docx(docx_path)

            result = dp_svc.parse_document_file(docx_path)
            self.assertEqual(result['file_type'], 'docx')
            self.assertIn(result['engine'], ('stdlib_docx', 'python_docx'))
            self.assertIn('# Quarterly Report', result['markdown'])
            self.assertIn('| Region | Revenue |', result['markdown'])
            self.assertGreaterEqual(result['table_count'], 1)
            self.assertGreater(result['word_count'], 5)

            # GraphRAG doc_extractor delegates DOCX to the Pro Doc Parser
            with open(docx_path, 'rb') as handle:
                delegated = extract_text_from_bytes('report.docx', handle.read())
            self.assertIn('Quarterly Report', delegated)


class TestOcrEngine(unittest.TestCase):
    def test_injected_ocr_hook_is_used(self):
        def fake_ocr(data, filename):
            self.assertTrue(data)
            return 'HELLO FROM HOOK'

        res = ocr_image_bytes(b'\x89PNG-fake-bytes', 'scan.png', ocr_fn=fake_ocr)
        self.assertTrue(res['ok'])
        self.assertTrue(res['used'])
        self.assertEqual(res['ocr_engine'], 'injected')
        self.assertEqual(res['text'], 'HELLO FROM HOOK')

    def test_failing_hook_never_crashes_pipeline(self):
        def broken_hook(data):
            raise RuntimeError('boom')

        res = ocr_image_bytes(b'\x89PNG-fake-bytes', 'scan.png', ocr_fn=broken_hook)
        self.assertFalse(res['ok'])
        self.assertIn('boom', res['error'])

    def test_graceful_fallback_when_no_backend_available(self):
        with patch('services.doc_parser.ocr_engine.detect_engines', return_value=[]):
            res = ocr_image_bytes(b'\x89PNG-fake-bytes', 'scan.png')
        self.assertFalse(res['ok'])
        self.assertFalse(res['used'])
        self.assertEqual(res['ocr_engine'], 'unavailable')
        self.assertIn('rapidocr-onnxruntime', res['hint'])

        # Pipeline keeps working and surfaces a warning instead of raising.
        with patch('services.doc_parser.ocr_engine.detect_engines', return_value=[]):
            parsed = document_pipeline.parse_document_bytes(
                b'\x89PNG-fake-bytes', 'photo.png', enable_ocr=True
            )
        self.assertEqual(parsed['engine'], 'unavailable')
        self.assertFalse(parsed['ocr_used'])
        self.assertTrue(any('OCR' in w for w in parsed['warnings']))
        self.assertEqual(parsed['offline'], True)


class TestPdfTier(unittest.TestCase):
    def test_minimal_pdf_extracts_text_with_page_anchor(self):
        data = build_minimal_pdf('Hello PDF World from Mika')
        result = dp_svc.parse_document_bytes(data, 'hello.pdf')
        self.assertIn(
            result['engine'],
            ('pypdf2', 'pypdf', 'pdfplumber', 'fitz', 'docling'),
        )
        self.assertEqual(result['page_count'], 1)
        self.assertIn('<!-- Page 1 -->', result['markdown'])
        self.assertIn('Hello PDF World from Mika', result['markdown'])
        self.assertFalse(result['ocr_used'])

    def test_pdf_through_rest_endpoint(self):
        client = app.test_client()
        data = build_minimal_pdf('Quarterly Numbers Look Strong')
        res = client.post(
            '/api/doc-parser/parse',
            data={
                'file': (io.BytesIO(data), 'numbers.pdf'),
                'enable_ocr': 'false',
                'extract_tables': 'true',
            },
            content_type='multipart/form-data',
        )
        self.assertEqual(res.status_code, 200)
        payload = res.get_json()
        self.assertEqual(payload['file_type'], 'pdf')
        self.assertIn('Quarterly Numbers Look Strong', payload['markdown'])
        self.assertEqual(payload['page_count'], 1)


class TestRestValidation(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.client = app.test_client()

    def tearDown(self):
        self.tmpdir.cleanup()

    def _upload(self, filename, payload=b'hello', extra=None):
        data = {'file': (io.BytesIO(payload), filename)}
        data.update(extra or {})
        return self.client.post(
            '/api/doc-parser/parse',
            data=data,
            content_type='multipart/form-data',
        )

    def test_invalid_extension_returns_400(self):
        res = self._upload('malware.exe', b'MZ\x90\x00')
        self.assertEqual(res.status_code, 400)
        self.assertIn('Unsupported', res.get_json()['error'])

    def test_missing_file_field_returns_400(self):
        res = self.client.post('/api/doc-parser/parse', data={'enable_ocr': 'true'})
        self.assertEqual(res.status_code, 400)

    def test_oversized_file_returns_400(self):
        with patch.object(document_pipeline, 'MAX_FILE_BYTES', 16):
            res = self._upload('huge.txt', b'x' * 4096)
        self.assertEqual(res.status_code, 400)
        self.assertIn('too large', res.get_json()['error'])

    def test_parse_path_missing_and_unsupported_return_400(self):
        res = self.client.post(
            '/api/doc-parser/parse-path',
            json={'file_path': os.path.join(self.tmpdir.name, 'missing.pdf')},
        )
        self.assertEqual(res.status_code, 400)

        bad = os.path.join(self.tmpdir.name, 'script.sh')
        with open(bad, 'w', encoding='utf-8') as handle:
            handle.write('#!/bin/sh\n')
        res = self.client.post('/api/doc-parser/parse-path', json={'file_path': bad})
        self.assertEqual(res.status_code, 400)
        self.assertIn('Unsupported extension', res.get_json()['error'])


class TestRestEndpoints(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.client = app.test_client()
        self.svc = GraphRAGService(db_path=os.path.join(self.tmpdir.name, 'kg.db'))

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_status_endpoint_reports_engine_readiness(self):
        res = self.client.get('/api/doc-parser/status')
        self.assertEqual(res.status_code, 200)
        payload = res.get_json()
        self.assertTrue(payload['ready'])
        self.assertTrue(payload['offline'])
        self.assertIn('.pdf', payload['supported_extensions'])
        self.assertIn('.docx', payload['supported_extensions'])
        self.assertTrue(any(e['name'] == 'pypdf2' for e in payload['engines']))
        self.assertIsInstance(payload['install_hints'], list)

    def test_parse_endpoint_extracts_markdown_and_tables(self):
        content = (
            b'# Expense Report\n\nTotals are listed below.\n\n'
            b'| Item | Cost |\n| --- | --- |\n| Coffee | $4 |\n'
        )
        res = self.client.post(
            '/api/doc-parser/parse',
            data={
                'file': (io.BytesIO(content), 'expenses.md'),
                'enable_ocr': 'true',
                'extract_tables': 'true',
            },
            content_type='multipart/form-data',
        )
        self.assertEqual(res.status_code, 200)
        payload = res.get_json()
        self.assertEqual(payload['filename'], 'expenses.md')
        self.assertIn('# Expense Report', payload['markdown'])
        self.assertGreaterEqual(payload['table_count'], 1)
        self.assertGreater(payload['word_count'], 5)
        self.assertIn('elapsed_ms', payload)
        self.assertTrue(payload['offline'])
        self.assertNotIn('workspace', payload)

    def test_parse_endpoint_indexes_workspace_into_graphrag_offline(self):
        content = b'# Brain Notes\n\nThe payment service validates tokens before charging.'
        with patch.object(grs_mod, 'graph_rag_service', self.svc):
            res = self.client.post(
                '/api/doc-parser/parse',
                data={
                    'file': (io.BytesIO(content), 'notes.txt'),
                    'extract_tables': 'false',
                    'index_workspace_name': 'Doc Parser Brain',
                },
                content_type='multipart/form-data',
            )
            self.assertEqual(res.status_code, 200)
            payload = res.get_json()
            self.assertTrue(payload.get('indexed'))
            self.assertEqual(payload['workspace']['name'], 'Doc Parser Brain')
            self.assertGreaterEqual(payload['workspace']['file_count'], 1)

            workspaces = self.svc.list_workspaces()
            self.assertEqual(len(workspaces), 1)

            queried = self.svc.query('payment service tokens', workspace_id=workspaces[0]['id'])
            self.assertIn('Brain Notes', queried['context_markdown'])


class TestIntentRouterOfflineDocParser(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.doc_path = os.path.join(self.tmpdir.name, 'offline_report.txt')
        with open(self.doc_path, 'w', encoding='utf-8') as handle:
            handle.write('# Offline Report\n\nInvoice 42 was paid via bank transfer.\n')
        self.traversal_path = os.path.join(self.tmpdir.name, '..', 'escape.pdf')

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_pro_doc_parser_is_allowed_in_offline_mode(self):
        allowed = router_svc.get_allowed_tools(
            enabled_tools={'pro_doc_parser': True, 'browser_agent': True, 'url_reader': True},
            web_search_allowed=False,
            internet_enabled=False,
        )
        self.assertIn('pro_doc_parser', allowed)
        self.assertNotIn('web_search', allowed)

        # Disabled toggle removes the tool
        allowed_off = router_svc.get_allowed_tools(
            enabled_tools={'pro_doc_parser': False},
            web_search_allowed=False,
            internet_enabled=False,
        )
        self.assertNotIn('pro_doc_parser', allowed_off)

    def test_routes_and_executes_pro_doc_parser_in_offline_mode(self):
        router_reply = (
            '{"tool": "pro_doc_parser", "args": '
            '{"file_path": %s, "enable_ocr": true, "extract_tables": true}, '
            '"reason": "Parse the local report"}' % json.dumps(self.doc_path)
        )
        with patch.object(router_svc, '_run_local_gemma_router', return_value=router_reply):
            decision = router_svc.route_user_intent(
                message=f'Parse the document at {self.doc_path} and extract its tables',
                enabled_tools={'pro_doc_parser': True},
                active_model_id='gemma-4-e2b-router',
                is_cloud=False,
                internet_enabled=False,
            )
        self.assertEqual(decision['tool'], 'pro_doc_parser')
        self.assertEqual(
            set(decision['args'].keys()),
            {'file_path', 'enable_ocr', 'extract_tables'},
        )
        self.assertEqual(decision['args']['file_path'], os.path.realpath(self.doc_path))

        labels = router_svc.get_tool_labels('pro_doc_parser', decision=decision)
        self.assertEqual(labels['running'], 'Parsing Document & Tables (Offline)...')

        res = router_svc.execute_routed_tool(
            decision,
            f'Parse the document at {self.doc_path}',
            internet_enabled=False,
        )
        self.assertEqual(res['tool'], 'pro_doc_parser')
        self.assertIn('Invoice 42', res['context_block'])
        self.assertIn('Pro Doc Parser', res['context_block'])
        self.assertGreater(res['stats']['word_count'], 0)
        self.assertGreater(res['stats']['elapsed_ms'], -1)
        self.assertEqual(res['sources'][0]['file_path'], os.path.realpath(self.doc_path))

    def test_unsafe_or_missing_paths_fall_back_to_none(self):
        for bad_path in (self.traversal_path, '/etc/hosts', os.path.join(self.tmpdir.name, 'gone.pdf')):
            router_reply = (
                '{"tool": "pro_doc_parser", "args": {"file_path": %s}, "reason": "bad path"}'
                % json.dumps(bad_path)
            )
            with patch.object(router_svc, '_run_local_gemma_router', return_value=router_reply):
                decision = router_svc.route_user_intent(
                    message=f'Parse {bad_path} right now please',
                    enabled_tools={'pro_doc_parser': True},
                    active_model_id='gemma-4-e2b-router',
                    is_cloud=False,
                    internet_enabled=False,
                )
            self.assertEqual(decision['tool'], 'none', f'{bad_path} must be rejected')


if __name__ == '__main__':
    unittest.main()
