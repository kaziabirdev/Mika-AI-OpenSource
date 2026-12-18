"""Strict Read-Only SQL Validator for Local SQL Data Analyst."""

import re
from typing import Any, Dict

_BLOCK_COMMENT_RE = re.compile(r'/\*.*?\*/', re.DOTALL)
_LINE_COMMENT_RE = re.compile(r'--[^\n]*')
_STRING_LITERAL_RE = re.compile(r"'(?:''|[^'])*'")

_FORBIDDEN_KEYWORDS_RE = re.compile(
    r'\b('
    r'INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|TRUNCATE|'
    r'ATTACH|DETACH|VACUUM|REINDEX|PRAGMA|COPY|EXPORT|LOAD_EXTENSION'
    r')\b',
    re.IGNORECASE,
)

_ALLOWED_START_RE = re.compile(r'^(SELECT|WITH|EXPLAIN)\b', re.IGNORECASE)
_HAS_LIMIT_RE = re.compile(r'\bLIMIT\s+\d+', re.IGNORECASE)


def validate_readonly_sql(sql: str, default_limit: int = 500) -> Dict[str, Any]:
    """
    Validate that SQL is strictly a single read-only SELECT / WITH / EXPLAIN statement.
    Blocks mutating keywords, multi-statement `;` chains, and appends LIMIT 500 if missing.
    """
    raw = str(sql or '').strip()
    if not raw:
        return {'allowed': False, 'sql': '', 'reason': 'SQL query cannot be empty.'}

    no_comments = _BLOCK_COMMENT_RE.sub(' ', raw)
    no_comments = _LINE_COMMENT_RE.sub(' ', no_comments).strip()
    no_comments = no_comments.rstrip(';').strip()

    if not no_comments:
        return {'allowed': False, 'sql': '', 'reason': 'SQL query cannot be empty.'}

    # Mask single-quoted string literals before checking for `;` or forbidden keywords
    masked = _STRING_LITERAL_RE.sub("''", no_comments)

    if ';' in masked:
        return {
            'allowed': False,
            'sql': '',
            'reason': 'Multi-statement SQL queries (containing ";") are not permitted.',
        }

    if not _ALLOWED_START_RE.match(no_comments):
        return {
            'allowed': False,
            'sql': '',
            'reason': 'Only read-only SELECT, WITH, or EXPLAIN queries are permitted.',
        }

    bad_match = _FORBIDDEN_KEYWORDS_RE.search(masked)
    if bad_match:
        return {
            'allowed': False,
            'sql': '',
            'reason': f'Blocked SQL keyword: "{bad_match.group(1).upper()}" is not permitted in read-only mode.',
        }

    final_sql = no_comments
    if not final_sql.upper().startswith('EXPLAIN') and not _HAS_LIMIT_RE.search(masked):
        final_sql = f'{final_sql} LIMIT {int(default_limit)}'

    return {'allowed': True, 'sql': final_sql, 'reason': ''}
