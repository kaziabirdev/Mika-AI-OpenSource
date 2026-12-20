"""Strictly read-only Git CLI inspector for local repositories."""

import os
import re
import shutil
import subprocess
import sys

_CREATE_NO_WINDOW = 0x08000000 if sys.platform == 'win32' else 0
from typing import Any, Dict, List, Optional, Tuple

VALID_SCOPES = ('working_tree', 'staged', 'unstaged', 'last_commit')
MAX_DIFF_CHARS = 60000


def _run_git_readonly(repo_path: str, args: List[str], timeout: int = 10) -> Tuple[int, str, str]:
    git_bin = shutil.which('git')
    if not git_bin:
        raise RuntimeError('git CLI is not installed on PATH.')
    proc = subprocess.run(
        [git_bin, '-C', repo_path, *args],
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        encoding='utf-8',
        errors='replace',
        timeout=timeout,
        creationflags=_CREATE_NO_WINDOW,
    )
    return proc.returncode, proc.stdout, proc.stderr


def get_git_cli_info() -> Dict[str, Any]:
    git_bin = shutil.which('git')
    if not git_bin:
        return {'git_available': False, 'git_version': ''}
    try:
        proc = subprocess.run(
            [git_bin, '--version'],
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=5,
            creationflags=_CREATE_NO_WINDOW,
        )
        ver = (proc.stdout or '').strip() if proc.returncode == 0 else ''
        return {'git_available': bool(ver), 'git_version': ver}
    except Exception:
        return {'git_available': False, 'git_version': ''}


def _validate_repo_path(repo_path: Optional[str]) -> str:
    raw = str(repo_path or '').strip()
    if not raw:
        raise ValueError('Repository path is required.')
    norm = os.path.abspath(os.path.expanduser(raw))
    if not os.path.isdir(norm):
        raise ValueError(f'Directory does not exist: {raw}')
    rc, out, _ = _run_git_readonly(norm, ['rev-parse', '--is-inside-work-tree'])
    if rc != 0 or out.strip().lower() != 'true':
        raise ValueError(f'Path is not a Git repository: {raw}')
    return norm


def _has_head(repo_path: str) -> bool:
    rc, _, _ = _run_git_readonly(repo_path, ['rev-parse', '--verify', 'HEAD'])
    return rc == 0


def _parse_numstat(numstat_text: str, status_map: Dict[str, str]) -> Tuple[List[Dict[str, Any]], int, int]:
    files: List[Dict[str, Any]] = []
    total_ins = 0
    total_del = 0
    for line in (numstat_text or '').splitlines():
        parts = line.split('\t')
        if len(parts) < 3:
            continue
        ins_raw, del_raw, path = parts[0], parts[1], parts[2]
        ins = int(ins_raw) if ins_raw.isdigit() else 0
        dels = int(del_raw) if del_raw.isdigit() else 0
        total_ins += ins
        total_del += dels
        files.append({
            'path': path,
            'status': status_map.get(path, 'M'),
            'insertions': ins,
            'deletions': dels,
        })
    return files, total_ins, total_del


def _parse_name_status(text: str) -> Dict[str, str]:
    out: Dict[str, str] = {}
    for line in (text or '').splitlines():
        parts = line.split('\t')
        if len(parts) >= 2:
            out[parts[-1]] = parts[0][0]
    return out


def _untracked_preview(repo_path: str) -> Tuple[List[Dict[str, Any]], str, int]:
    rc, out, _ = _run_git_readonly(repo_path, ['ls-files', '--others', '--exclude-standard'])
    if rc != 0 or not out.strip():
        return [], '', 0
    extra_files: List[Dict[str, Any]] = []
    diff_chunks: List[str] = []
    extra_ins = 0
    for rel_path in out.splitlines()[:25]:
        rel = rel_path.strip()
        if not rel:
            continue
        full = os.path.join(repo_path, rel)
        if not os.path.isfile(full) or os.path.getsize(full) > 256 * 1024:
            extra_files.append({'path': rel, 'status': 'A', 'insertions': 0, 'deletions': 0})
            continue
        try:
            with open(full, 'r', encoding='utf-8', errors='replace') as f:
                lines = f.read().splitlines()
        except Exception:
            lines = []
        extra_ins += len(lines)
        extra_files.append({'path': rel, 'status': 'A', 'insertions': len(lines), 'deletions': 0})
        body = '\n'.join(f'+{ln}' for ln in lines[:250])
        diff_chunks.append(
            f'diff --git a/{rel} b/{rel}\nnew file mode 100644\n--- /dev/null\n+++ b/{rel}\n@@ -0,0 +1,{len(lines)} @@\n{body}'
        )
    return extra_files, '\n'.join(diff_chunks), extra_ins


def inspect_git_repo(repo_path: str, scope: str = 'working_tree') -> Dict[str, Any]:
    """Inspect a local Git repository strictly read-only."""
    norm_repo = _validate_repo_path(repo_path)
    eff_scope = str(scope or 'working_tree').strip().lower()
    if eff_scope not in VALID_SCOPES:
        eff_scope = 'working_tree'

    rc_br, out_br, _ = _run_git_readonly(norm_repo, ['rev-parse', '--abbrev-ref', 'HEAD'])
    branch = out_br.strip() if rc_br == 0 and out_br.strip() else 'HEAD'

    has_head = _has_head(norm_repo)
    recent_commits: List[str] = []
    if has_head:
        rc_log, out_log, _ = _run_git_readonly(norm_repo, ['log', '-n', '5', '--oneline'])
        if rc_log == 0 and out_log.strip():
            recent_commits = [ln.strip() for ln in out_log.splitlines() if ln.strip()]

    files: List[Dict[str, Any]] = []
    total_ins = 0
    total_del = 0
    diff_text = ''

    if eff_scope == 'last_commit':
        if not has_head:
            raise ValueError('Repository has no commits yet for last_commit scope.')
        _, st_out, _ = _run_git_readonly(norm_repo, ['show', '--name-status', '--format=', 'HEAD'])
        _, num_out, _ = _run_git_readonly(norm_repo, ['show', '--numstat', '--format=', 'HEAD'])
        _, diff_text, _ = _run_git_readonly(norm_repo, ['show', '--format=', '--unified=3', 'HEAD'])
        files, total_ins, total_del = _parse_numstat(num_out, _parse_name_status(st_out))
    elif eff_scope == 'staged':
        base_args = ['--cached'] if not has_head else ['--cached', 'HEAD']
        _, st_out, _ = _run_git_readonly(norm_repo, ['diff', '--name-status', *base_args])
        _, num_out, _ = _run_git_readonly(norm_repo, ['diff', '--numstat', *base_args])
        _, diff_text, _ = _run_git_readonly(norm_repo, ['diff', '--unified=3', *base_args])
        files, total_ins, total_del = _parse_numstat(num_out, _parse_name_status(st_out))
    elif eff_scope == 'unstaged':
        _, st_out, _ = _run_git_readonly(norm_repo, ['diff', '--name-status'])
        _, num_out, _ = _run_git_readonly(norm_repo, ['diff', '--numstat'])
        _, diff_text, _ = _run_git_readonly(norm_repo, ['diff', '--unified=3'])
        files, total_ins, total_del = _parse_numstat(num_out, _parse_name_status(st_out))
    else:  # working_tree
        if has_head:
            _, st_out, _ = _run_git_readonly(norm_repo, ['diff', '--name-status', 'HEAD'])
            _, num_out, _ = _run_git_readonly(norm_repo, ['diff', '--numstat', 'HEAD'])
            _, diff_text, _ = _run_git_readonly(norm_repo, ['diff', '--unified=3', 'HEAD'])
            files, total_ins, total_del = _parse_numstat(num_out, _parse_name_status(st_out))
        else:
            _, st_out, _ = _run_git_readonly(norm_repo, ['diff', '--name-status', '--cached'])
            _, num_out, _ = _run_git_readonly(norm_repo, ['diff', '--numstat', '--cached'])
            _, diff_text, _ = _run_git_readonly(norm_repo, ['diff', '--unified=3', '--cached'])
            files, total_ins, total_del = _parse_numstat(num_out, _parse_name_status(st_out))

        u_files, u_diff, u_ins = _untracked_preview(norm_repo)
        seen_paths = {f['path'] for f in files}
        for uf in u_files:
            if uf['path'] not in seen_paths:
                files.append(uf)
        if u_diff:
            diff_text = f'{diff_text}\n{u_diff}'.strip() if diff_text else u_diff
            total_ins += u_ins

    truncated = False
    if len(diff_text) > MAX_DIFF_CHARS:
        diff_text = diff_text[:MAX_DIFF_CHARS] + '\n... [diff truncated at 60,000 chars]'
        truncated = True

    return {
        'repo_path': norm_repo,
        'branch': branch,
        'scope': eff_scope,
        'files': files,
        'files_changed': len(files),
        'insertions': total_ins,
        'deletions': total_del,
        'diff_text': diff_text,
        'truncated': truncated,
        'recent_commits': recent_commits,
    }
