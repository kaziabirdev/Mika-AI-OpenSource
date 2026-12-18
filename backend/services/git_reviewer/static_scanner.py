"""Deterministic pure-Python static security & bug scanner for unified Git diffs."""

import re
from typing import Any, Dict, List, Tuple

_HUNK_RE = re.compile(r'^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@')

_RULES: List[Tuple[str, str, str, re.Pattern, str]] = [
    # Critical / Secrets
    (
        'critical',
        'secrets',
        'Possible hardcoded API key or token',
        re.compile(r'(?:sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)'),
        'Remove the secret from source code and load it from environment variables or a secret vault.',
    ),
    (
        'critical',
        'secrets',
        'Hardcoded password or secret assignment',
        re.compile(r'''\b(?:password|passwd|api_secret|secret_key|private_key)\b\s*[:=]\s*['"][^'"]{4,}['"]''', re.IGNORECASE),
        'Avoid hardcoding credentials in code; inject secrets via environment config.',
    ),
    # Security Smells
    (
        'warning',
        'security',
        'Dynamic code execution (eval / exec)',
        re.compile(r'\b(?:eval|exec)\s*\('),
        'Replace eval/exec with ast.literal_eval, explicit dispatch maps, or structured parsing.',
    ),
    (
        'warning',
        'security',
        'Subprocess invoked with shell=True',
        re.compile(r'subprocess\.[A-Za-z_]+\([^)]*shell\s*=\s*True'),
        'Pass an argument list with shell=False to prevent command injection.',
    ),
    (
        'warning',
        'security',
        'Unsafe React HTML injection (dangerouslySetInnerHTML)',
        re.compile(r'\bdangerouslySetInnerHTML\b'),
        'Sanitize HTML with DOMPurify or render structured React elements instead.',
    ),
    (
        'warning',
        'security',
        'Unsafe yaml.load() without SafeLoader',
        re.compile(r'\byaml\.load\s*\((?![^)]*SafeLoader)'),
        'Use yaml.safe_load(...) or pass Loader=yaml.SafeLoader.',
    ),
    (
        'warning',
        'security',
        'Potential raw SQL string interpolation',
        re.compile(r'''f['"][^'"]*\b(?:SELECT|INSERT|UPDATE|DELETE)\b[^'"]*\{''', re.IGNORECASE),
        'Use parameterized SQL queries (? placeholders) instead of f-string interpolation.',
    ),
    # Debug & Quality Warnings
    (
        'info',
        'debug',
        'Debug statement (console.log / debugger / pdb / breakpoint)',
        re.compile(r'\b(?:console\.log\s*\(|debugger\b|pdb\.set_trace\s*\(|breakpoint\s*\()'),
        'Remove temporary debug statements before committing.',
    ),
    (
        'info',
        'quality',
        'Newly introduced TODO / FIXME marker',
        re.compile(r'\b(?:TODO|FIXME)\b'),
        'Track follow-up items in an issue or resolve before merging.',
    ),
]


def scan_diff_findings(diff_text: str) -> Dict[str, Any]:
    """Scan added lines (`+...`) in a unified diff and compute risk level."""
    findings: List[Dict[str, Any]] = []
    current_file = 'unknown'
    current_line = 0

    for raw_line in str(diff_text or '').splitlines():
        if raw_line.startswith('+++ b/'):
            current_file = raw_line[6:].strip()
            continue
        if raw_line.startswith('+++ /dev/null'):
            current_file = '/dev/null'
            continue
        hunk = _HUNK_RE.match(raw_line)
        if hunk:
            current_line = int(hunk.group(1)) - 1
            continue
        if raw_line.startswith('+') and not raw_line.startswith('+++'):
            current_line += 1
            added_code = raw_line[1:]
            for severity, category, title, pattern, suggestion in _RULES:
                if pattern.search(added_code):
                    findings.append({
                        'severity': severity,
                        'category': category,
                        'file': current_file,
                        'line': max(1, current_line),
                        'title': title,
                        'suggestion': suggestion,
                    })
                    if len(findings) >= 60:
                        break
        elif not raw_line.startswith('-') and not raw_line.startswith('\\'):
            current_line += 1

        if len(findings) >= 60:
            break

    has_critical = any(f['severity'] == 'critical' for f in findings)
    warn_count = sum(1 for f in findings if f['severity'] == 'warning')
    if has_critical or warn_count >= 2:
        risk_level = 'high'
    elif warn_count == 1 or len(findings) >= 3:
        risk_level = 'medium'
    else:
        risk_level = 'low'

    return {'findings': findings, 'risk_level': risk_level}
