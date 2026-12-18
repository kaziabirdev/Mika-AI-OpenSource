"""Isolated unit tests for Offline Read-Only Local Git & Code Reviewer."""

import os
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app
import routes.git_reviewer_routes as gr_routes
import services.git_reviewer_service as gr_mod
from services.git_reviewer.git_inspector import inspect_git_repo
from services.git_reviewer.review_store import GitReviewStore
from services.git_reviewer.review_synthesizer import synthesize_git_review
from services.git_reviewer.static_scanner import scan_diff_findings
from services.git_reviewer_service import GitReviewerService
import services.intent_router_service as router_svc


def _git(repo_dir: str, *args: str) -> None:
    subprocess.run(
        ['git', '-C', repo_dir, *args],
        check=True,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
    )


class TestGitReviewer(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.repo_dir = os.path.join(self.tmp_dir.name, 'sample_repo')
        os.makedirs(self.repo_dir, exist_ok=True)
        _git(self.repo_dir, 'init')
        _git(self.repo_dir, 'config', 'user.email', 'test@example.com')
        _git(self.repo_dir, 'config', 'user.name', 'Test User')

        self.app_file = os.path.join(self.repo_dir, 'app.py')
        with open(self.app_file, 'w', encoding='utf-8') as f:
            f.write('def greet():\n    return "hello"\n')
        _git(self.repo_dir, 'add', 'app.py')
        _git(self.repo_dir, 'commit', '-m', 'chore: initial commit')

        self.db_path = os.path.join(self.tmp_dir.name, 'test_git_reviews.db')
        self.svc = GitReviewerService(db_path=self.db_path)

    def tearDown(self):
        self.tmp_dir.cleanup()

    def test_1_git_inspector_reads_scopes_and_rejects_non_git_dir(self):
        non_git = os.path.join(self.tmp_dir.name, 'not_a_repo')
        os.makedirs(non_git, exist_ok=True)
        with self.assertRaises(ValueError):
            inspect_git_repo(non_git)

        # Last commit scope
        last = inspect_git_repo(self.repo_dir, scope='last_commit')
        self.assertEqual(last['files_changed'], 1)
        self.assertEqual(last['files'][0]['path'], 'app.py')

        # Modify & stage
        with open(self.app_file, 'a', encoding='utf-8') as f:
            f.write('def bye():\n    return "bye"\n')
        _git(self.repo_dir, 'add', 'app.py')
        staged = inspect_git_repo(self.repo_dir, scope='staged')
        self.assertEqual(staged['files_changed'], 1)
        self.assertIn('+def bye():', staged['diff_text'])

        # Working tree with untracked file
        extra_file = os.path.join(self.repo_dir, 'notes.py')
        with open(extra_file, 'w', encoding='utf-8') as f:
            f.write('x = 1\n')
        wt = inspect_git_repo(self.repo_dir, scope='working_tree')
        self.assertEqual(wt['files_changed'], 2)

    def test_2_static_scanner_detects_secrets_security_smells_and_debug(self):
        diff = (
            '+++ b/src/auth.py\n'
            '@@ -10,0 +11,4 @@\n'
            '+API_KEY = "sk-test1234567890abcdef1234"\n'
            '+eval(user_input)\n'
            '+subprocess.run(cmd, shell=True)\n'
            '+console.log("debug")\n'
        )
        scan = scan_diff_findings(diff)
        self.assertEqual(scan['risk_level'], 'high')
        titles = ' | '.join(f['title'] for f in scan['findings'])
        self.assertIn('API key', titles)
        self.assertIn('eval', titles)
        self.assertIn('shell=True', titles)
        self.assertIn('Debug statement', titles)
        self.assertEqual(scan['findings'][0]['file'], 'src/auth.py')
        self.assertEqual(scan['findings'][0]['line'], 11)

    def test_3_review_synthesizer_supports_llm_and_deterministic_fallback(self):
        with open(self.app_file, 'a', encoding='utf-8') as f:
            f.write('eval("1+1")\n')
        insp = inspect_git_repo(self.repo_dir, scope='working_tree')

        fb = synthesize_git_review(insp, llm_fn=lambda _m: 'not valid json {{{')
        self.assertIn('app.py', fb['commit_message'])
        self.assertIn('## Summary', fb['pr_description'])
        self.assertTrue(len(fb['findings']) >= 1)

        llm_ok = synthesize_git_review(
            insp,
            llm_fn=lambda _m: '{"approval_recommendation": "request_changes", "summary": "Avoid eval.", "commit_message": "fix: remove unsafe eval", "pr_description": "## Fix\\nRemove eval"}',
        )
        self.assertEqual(llm_ok['approval_recommendation'], 'request_changes')
        self.assertEqual(llm_ok['commit_message'], 'fix: remove unsafe eval')

    def test_4_review_store_crud(self):
        store = GitReviewStore(db_path=self.db_path)
        saved = store.save_review({
            'repo_path': self.repo_dir,
            'branch': 'main',
            'scope': 'working_tree',
            'risk_level': 'low',
            'files_changed': 1,
            'insertions': 2,
            'deletions': 0,
            'summary': 'Clean change',
            'findings': [],
            'commit_message': 'feat: update app.py',
            'pr_description': '## Summary\nClean',
        })
        rid = saved['id']
        self.assertEqual(len(store.list_reviews()), 1)
        self.assertIsNotNone(store.get_review(rid))
        self.assertTrue(store.delete_review(rid))
        self.assertIsNone(store.get_review(rid))

    def test_5_rest_endpoints_work_offline_and_reject_invalid_repo(self):
        with open(self.app_file, 'a', encoding='utf-8') as f:
            f.write('console.log("hi")\n')

        with patch.object(gr_routes, 'git_rev_svc', gr_mod), \
             patch.object(gr_mod, 'git_reviewer_service', self.svc):
            client = app.test_client()

            r_st = client.get('/api/git-reviewer/status')
            self.assertEqual(r_st.status_code, 200)
            self.assertTrue(r_st.get_json()['ready'])

            r_bad = client.post('/api/git-reviewer/inspect', json={'repo_path': '/nonexistent/path/xyz'})
            self.assertEqual(r_bad.status_code, 400)

            r_insp = client.post('/api/git-reviewer/inspect', json={'repo_path': self.repo_dir, 'scope': 'working_tree'})
            self.assertEqual(r_insp.status_code, 200)
            self.assertEqual(r_insp.get_json()['files_changed'], 1)

            r_rev = client.post('/api/git-reviewer/review', json={'repo_path': self.repo_dir, 'scope': 'working_tree'})
            self.assertEqual(r_rev.status_code, 200)
            rev = r_rev.get_json()
            rid = rev['id']
            self.assertTrue(len(rev['findings']) >= 1)

            r_list = client.get('/api/git-reviewer/reviews')
            self.assertEqual(r_list.status_code, 200)
            self.assertEqual(r_list.get_json()['count'], 1)

            r_del = client.delete(f'/api/git-reviewer/reviews/{rid}')
            self.assertEqual(r_del.status_code, 200)

    def test_6_intent_router_executes_git_reviewer_in_offline_mode(self):
        with open(self.app_file, 'a', encoding='utf-8') as f:
            f.write('API_TOKEN = "sk-test998877665544332211"\n')

        with patch.object(gr_mod, 'git_reviewer_service', self.svc):
            allowed = router_svc.get_allowed_tools(
                enabled_tools={'git_reviewer': True},
                web_search_allowed=False,
                internet_enabled=False,
            )
            self.assertIn('git_reviewer', allowed)

            with patch.object(
                router_svc,
                '_run_local_gemma_router',
                return_value=f'{{"tool": "git_reviewer", "args": {{"repo_path": "{self.repo_dir}", "scope": "working_tree"}}, "reason": "Review git changes"}}',
            ):
                decision = router_svc.route_user_intent(
                    message=f'Review my git diff in {self.repo_dir}',
                    enabled_tools={'git_reviewer': True},
                    active_model_id='gemma-4-e2b-router',
                    is_cloud=False,
                    internet_enabled=False,
                )
            self.assertEqual(decision['tool'], 'git_reviewer')

            res = router_svc.execute_routed_tool(
                decision,
                f'Review my git diff in {self.repo_dir}',
                internet_enabled=False,
            )
            self.assertEqual(res['tool'], 'git_reviewer')
            self.assertIn('CRITICAL', res['context_block'])


if __name__ == '__main__':
    unittest.main()
