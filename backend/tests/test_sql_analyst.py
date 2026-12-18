"""Isolated unit tests for Local Read-Only SQL & CSV/DuckDB Data Analyst."""

import io
import os
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
import routes.sql_analyst_routes as sql_routes
import services.sql_analyst_service as sql_mod
from services.sql_analyst.sql_guard import validate_readonly_sql
from services.sql_analyst_service import SqlAnalystService
import services.intent_router_service as router_svc


class TestSqlAnalyst(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmp_dir.name, 'test_sql_analyst.db')
        self.ds_dir = os.path.join(self.tmp_dir.name, 'datasets')
        os.makedirs(self.ds_dir, exist_ok=True)
        self.svc = SqlAnalystService(db_path=self.db_path, datasets_dir=self.ds_dir)

    def tearDown(self):
        self.tmp_dir.cleanup()

    def test_1_sql_guard_blocks_mutations_and_appends_limit(self):
        blocked = [
            'DROP TABLE data',
            'DELETE FROM data WHERE id = 1',
            'INSERT INTO data VALUES (1, 2)',
            'PRAGMA table_info(data)',
            'SELECT * FROM data; DROP TABLE data;',
            'UPDATE data SET price = 0',
        ]
        for q in blocked:
            res = validate_readonly_sql(q)
            self.assertFalse(res['allowed'], f'Expected blocked for: {q}')

        ok_res = validate_readonly_sql('SELECT category, COUNT(*) FROM data GROUP BY category;')
        self.assertTrue(ok_res['allowed'])
        self.assertIn('LIMIT 500', ok_res['sql'])

    def test_2_csv_and_sqlite_ingestion_and_cleanup(self):
        csv_bytes = (
            b'category,units,revenue\n'
            b'Books,10,150.5\n'
            b'Games,5,250.0\n'
            b'Books,4,60.0\n'
        )
        ds = self.svc.upload_dataset(csv_bytes, 'sales.csv', name='Sales 2026')
        self.assertEqual(ds['row_count'], 3)
        self.assertEqual(ds['engine'], 'sqlite')
        self.assertTrue(os.path.isfile(ds['storage_path']))
        cols = {c['name']: c['type'] for c in ds['tables'][0]['columns']}
        self.assertEqual(cols['category'], 'TEXT')
        self.assertEqual(cols['units'], 'INTEGER')
        self.assertEqual(cols['revenue'], 'REAL')

        self.assertTrue(self.svc.delete_dataset(ds['id']))
        self.assertFalse(os.path.isfile(ds['storage_path']))

        # Also test direct .sqlite upload
        raw_db_path = os.path.join(self.tmp_dir.name, 'sample.sqlite')
        conn = sqlite3.connect(raw_db_path)
        conn.execute('CREATE TABLE items (id INTEGER, label TEXT)')
        conn.execute("INSERT INTO items VALUES (1, 'Alpha')")
        conn.commit()
        conn.close()
        with open(raw_db_path, 'rb') as f:
            sq_ds = self.svc.upload_dataset(f.read(), 'sample.sqlite')
        self.assertEqual(sq_ds['row_count'], 1)
        self.assertEqual(sq_ds['tables'][0]['name'], 'items')

    def test_3_nl_to_sql_and_chart_hint_detection(self):
        csv_bytes = (
            b'category,revenue\n'
            b'Books,150.5\n'
            b'Games,250.0\n'
            b'Music,90.0\n'
        )
        ds = self.svc.upload_dataset(csv_bytes, 'rev.csv')
        res = self.svc.ask_dataset(
            dataset_id=ds['id'],
            question='What is the total revenue by category?',
            llm_fn=lambda _m: 'DROP TABLE data;',
        )
        self.assertTrue(res['ok'])
        self.assertGreaterEqual(res['row_count'], 3)
        self.assertIsNotNone(res['chart_hint'])
        self.assertEqual(res['chart_hint']['type'], 'bar')

    def test_4_rest_endpoints_work_offline_and_block_mutating_sql(self):
        csv_bytes = b'region,sales\nNorth,100\nSouth,200\n'
        with patch.object(sql_routes, 'sql_svc', sql_mod), \
             patch.object(sql_mod, 'sql_analyst_service', self.svc):
            client = app.test_client()

            r_st = client.get('/api/sql-analyst/status')
            self.assertEqual(r_st.status_code, 200)
            self.assertTrue(r_st.get_json()['ready'])

            r_up = client.post(
                '/api/sql-analyst/datasets',
                data={'file': (io.BytesIO(csv_bytes), 'regions.csv'), 'name': 'Regions'},
                content_type='multipart/form-data',
            )
            self.assertEqual(r_up.status_code, 200)
            ds_id = r_up.get_json()['id']

            r_bad = client.post('/api/sql-analyst/query', json={
                'dataset_id': ds_id,
                'sql': 'DELETE FROM data',
            })
            self.assertEqual(r_bad.status_code, 400)
            self.assertTrue(len(r_bad.get_json()['blocked_reason']) > 0)

            r_ask = client.post('/api/sql-analyst/ask', json={
                'dataset_id': ds_id,
                'question': 'How many rows are in the dataset?',
            })
            self.assertEqual(r_ask.status_code, 200)
            self.assertEqual(r_ask.get_json()['rows'][0][0], 2)

            r_list = client.get('/api/sql-analyst/datasets')
            self.assertEqual(r_list.status_code, 200)
            self.assertEqual(len(r_list.get_json()['datasets']), 1)

            r_del = client.delete(f'/api/sql-analyst/datasets/{ds_id}')
            self.assertEqual(r_del.status_code, 200)

    def test_5_intent_router_executes_sql_analyst_in_offline_mode(self):
        csv_bytes = b'dept,headcount\nEngineering,42\nDesign,12\n'
        ds = self.svc.upload_dataset(csv_bytes, 'org.csv')
        with patch.object(sql_mod, 'sql_analyst_service', self.svc):
            allowed = router_svc.get_allowed_tools(
                enabled_tools={'sql_analyst': True},
                web_search_allowed=False,
                internet_enabled=False,
            )
            self.assertIn('sql_analyst', allowed)

            with patch.object(
                router_svc,
                '_run_local_gemma_router',
                return_value=f'{{"tool": "sql_analyst", "args": {{"question": "sum headcount", "dataset_id": "{ds["id"]}"}}, "reason": "Query CSV dataset"}}',
            ):
                decision = router_svc.route_user_intent(
                    message='What is the total headcount in our uploaded org CSV?',
                    enabled_tools={'sql_analyst': True},
                    active_model_id='gemma-4-e2b-router',
                    is_cloud=False,
                    internet_enabled=False,
                )
            self.assertEqual(decision['tool'], 'sql_analyst')

            res = router_svc.execute_routed_tool(
                decision,
                'What is the total headcount in our uploaded org CSV?',
                internet_enabled=False,
            )
            self.assertEqual(res['tool'], 'sql_analyst')
            self.assertIn('54', res['context_block'])


if __name__ == '__main__':
    unittest.main()
