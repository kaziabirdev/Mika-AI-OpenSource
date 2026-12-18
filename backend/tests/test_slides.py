"""Isolated unit tests for Offline Slide Deck & PowerPoint (.pptx) Generator."""

import os
import sys
import tempfile
import unittest
import zipfile
from unittest.mock import patch

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
import routes.slides_routes as slides_routes
import services.slides_service as slides_mod
from services.slides.deck_schema import generate_deck_plan
from services.slides.html_slides import compile_html_slides
from services.slides.pptx_exporter import export_deck_to_pptx
from services.slides_service import SlidesService
import services.intent_router_service as router_svc


class TestSlideDeckStudio(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmp_dir.name, 'test_slides.db')
        self.out_dir = os.path.join(self.tmp_dir.name, 'slides_out')
        os.makedirs(self.out_dir, exist_ok=True)
        self.svc = SlidesService(db_path=self.db_path, output_dir=self.out_dir)

    def tearDown(self):
        self.tmp_dir.cleanup()

    def test_1_deck_schema_clamps_slides_and_falls_back_on_invalid_json(self):
        plan = generate_deck_plan(
            prompt='Local-First AI Architecture',
            source_text='SQLite FTS5 powers offline search. GraphRAG maps symbols.',
            slide_count=5,
            theme='emerald',
            llm_fn=lambda _m: 'not json {{{',
        )
        self.assertEqual(plan['theme'], 'emerald')
        self.assertEqual(len(plan['slides']), 5)
        self.assertEqual(plan['slides'][0]['layout'], 'title')

    def test_2_html_slides_produces_interactive_presentation(self):
        plan = generate_deck_plan(prompt='Edge Inference', slide_count=4, theme='midnight')
        html_str = compile_html_slides(plan)
        self.assertIn('<!doctype html>', html_str.lower())
        self.assertIn('ArrowRight', html_str)
        self.assertIn(plan['slides'][0]['heading'], html_str)

    def test_3_pptx_exporter_creates_valid_zip_archive(self):
        plan = generate_deck_plan(prompt='Mika AI Pitch', slide_count=4, theme='corporate_light')
        res = export_deck_to_pptx(plan, output_dir=self.out_dir)
        self.assertTrue(os.path.isfile(res['path']))
        with zipfile.ZipFile(res['path'], 'r') as zf:
            names = set(zf.namelist())
            self.assertIn('[Content_Types].xml', names)
            self.assertIn('ppt/presentation.xml', names)
            self.assertTrue(any(n.startswith('ppt/slides/slide') for n in names))

    def test_4_slides_store_saves_lists_and_deletes_files(self):
        deck = self.svc.generate_deck(prompt='Offline AI', slide_count=4, theme='editorial')
        pptx_fp = os.path.join(self.out_dir, deck['pptx_filename'])
        html_fp = os.path.join(self.out_dir, deck['html_filename'])
        self.assertTrue(os.path.isfile(pptx_fp))
        self.assertTrue(os.path.isfile(html_fp))

        self.assertEqual(len(self.svc.list_decks()), 1)
        fetched = self.svc.get_deck(deck['id'])
        self.assertIsNotNone(fetched)
        self.assertTrue(len(fetched['preview_html']) > 100)

        self.assertTrue(self.svc.delete_deck(deck['id']))
        self.assertFalse(os.path.exists(pptx_fp))
        self.assertFalse(os.path.exists(html_fp))

    def test_5_rest_endpoints_work_offline_and_block_path_traversal(self):
        with patch.object(slides_routes, 'slides_svc', slides_mod), \
             patch.object(slides_mod, 'slides_service', self.svc):
            client = app.test_client()

            r_st = client.get('/api/slides/status')
            self.assertEqual(r_st.status_code, 200)
            self.assertTrue(r_st.get_json()['ready'])

            r_gen = client.post('/api/slides/generate', json={
                'prompt': 'Offline Robotics',
                'slide_count': 4,
                'theme': 'midnight',
            })
            self.assertEqual(r_gen.status_code, 200)
            deck = r_gen.get_json()
            pptx_name = deck['pptx_filename']

            r_list = client.get('/api/slides/decks')
            self.assertEqual(r_list.status_code, 200)
            self.assertEqual(r_list.get_json()['count'], 1)

            r_file = client.get(f'/api/slides/files/{pptx_name}')
            self.assertEqual(r_file.status_code, 200)
            r_file.close()

            r_bad = client.get('/api/slides/files/..%5C..%5Capp.py')
            self.assertEqual(r_bad.status_code, 400)

            r_del = client.delete(f'/api/slides/decks/{deck["id"]}')
            self.assertEqual(r_del.status_code, 200)

    def test_6_intent_router_executes_slide_deck_in_offline_mode(self):
        with patch.object(slides_mod, 'slides_service', self.svc):
            allowed = router_svc.get_allowed_tools(
                enabled_tools={'slide_deck': True},
                web_search_allowed=False,
                internet_enabled=False,
            )
            self.assertIn('slide_deck', allowed)

            with patch.object(
                router_svc,
                '_run_local_gemma_router',
                return_value='{"tool": "slide_deck", "args": {"prompt": "Local AI Privacy", "slide_count": 5, "theme": "midnight"}, "reason": "Create slide deck"}',
            ):
                decision = router_svc.route_user_intent(
                    message='Create a 5-slide presentation on Local AI Privacy',
                    enabled_tools={'slide_deck': True},
                    active_model_id='gemma-4-e2b-router',
                    is_cloud=False,
                    internet_enabled=False,
                )
            self.assertEqual(decision['tool'], 'slide_deck')

            res = router_svc.execute_routed_tool(
                decision,
                'Create a 5-slide presentation on Local AI Privacy',
                internet_enabled=False,
            )
            self.assertEqual(res['tool'], 'slide_deck')
            self.assertIn('.pptx', res['context_block'])


if __name__ == '__main__':
    unittest.main()
