"""Pure Markdown/table normalization helpers for the Pro Doc Parser.

No I/O and no third-party imports: these utilities turn raw 2D text matrices
into valid, aligned GitHub-Flavored Markdown and clean up extracted page text
(hyphenated line breaks, heading hierarchy, page anchors).
"""

import re
from typing import Any, Dict, Iterable, List, Optional

_HYPHEN_BREAK_RE = re.compile(r'(\w)-\r?\n(\w)')
_MULTI_BLANK_RE = re.compile(r'\n{3,}')
_HEADING_RE = re.compile(r'^(#{1,6})[ \t]*(.*)$')
_TABLE_LINE_RE = re.compile(r'^\s*\|.*\|\s*$')


def clean_hyphenated_linebreaks(text: str) -> str:
    """Joins words split across lines by a hyphen ('exam-\\nple' -> 'example')."""
    return _HYPHEN_BREAK_RE.sub(lambda m: m.group(1) + m.group(2), str(text or ''))


def clean_cell_text(value: Any) -> str:
    """Normalizes one matrix cell into single-line, pipe-safe Markdown text."""
    if value is None:
        return ''
    if isinstance(value, (list, tuple)):
        value = ' '.join(clean_cell_text(v) for v in value)
    text = clean_hyphenated_linebreaks(str(value))
    text = text.replace('\r\n', ' ').replace('\n', ' ').replace('\r', ' ')
    text = re.sub(r'[ \t]+', ' ', text)
    return text.strip()


def escape_cell(value: str) -> str:
    """Escapes pipes so cell content can never break the table column layout."""
    return str(value or '').replace('|', '\\|').strip()


def normalize_table_grid(rows: Optional[Iterable[Any]]) -> List[List[str]]:
    """Pads an irregular 2D matrix into a rectangular grid of cleaned strings."""
    grid: List[List[str]] = []
    for row in rows or []:
        if row is None:
            continue
        if isinstance(row, str):
            row = [row]
        if not isinstance(row, (list, tuple)):
            row = [row]
        cells = [clean_cell_text(c) for c in row]
        if not any(cells):
            continue
        grid.append(cells)
    if not grid:
        return []
    width = max(len(r) for r in grid)
    return [list(r) + [''] * (width - len(r)) for r in grid]


def format_table_as_markdown(rows: Optional[Iterable[Any]], header: bool = True) -> str:
    """Converts a 2D matrix into an aligned GFM table (header + separator + rows)."""
    grid = normalize_table_grid(rows)
    if not grid:
        return ''

    if header:
        head, body = grid[0], grid[1:]
    else:
        head = [f'Column {i + 1}' for i in range(len(grid[0]))]
        body = grid

    head_cells = [escape_cell(c) for c in head]
    body_cells = [[escape_cell(c) for c in row] for row in body]
    all_rows = [head_cells] + body_cells
    widths = [max(len(r[i]) for r in all_rows) for i in range(len(head_cells))]

    def _line(cells: List[str]) -> str:
        padded = [c.ljust(widths[i]) for i, c in enumerate(cells)]
        return '| ' + ' | '.join(padded) + ' |'

    separator = '| ' + ' | '.join('---'.ljust(w) for w in widths) + ' |'
    lines = [_line(head_cells), separator]
    lines.extend(_line(row) for row in body_cells)
    return '\n'.join(lines)


def extract_markdown_tables(markdown: str) -> List[str]:
    """Collects contiguous ``| ... |`` blocks from Markdown as individual tables."""
    tables: List[str] = []
    current: List[str] = []
    for line in str(markdown or '').split('\n'):
        if _TABLE_LINE_RE.match(line):
            current.append(line.rstrip())
        elif current:
            if len(current) >= 2:
                tables.append('\n'.join(current))
            current = []
    if len(current) >= 2:
        tables.append('\n'.join(current))
    return tables


def normalize_headings(text: str) -> str:
    """Ensures ``# Heading`` spacing and prevents level jumps inside a heading run."""
    out: List[str] = []
    prev_level = 0
    for line in str(text or '').replace('\r\n', '\n').split('\n'):
        match = _HEADING_RE.match(line)
        if match:
            level = min(len(match.group(1)), 6)
            if prev_level and level > prev_level + 1:
                level = prev_level + 1
            title = match.group(2).strip()
            out.append(f"{'#' * level} {title}" if title else '#' * level)
            prev_level = level
        else:
            out.append(line)
            if line.strip():
                prev_level = 0
    return '\n'.join(out)


def page_anchor(page_number: Any) -> str:
    """Renders a stable ``<!-- Page N -->`` anchor used between extracted pages."""
    try:
        page_no = max(1, int(page_number or 1))
    except (TypeError, ValueError):
        page_no = 1
    return f'<!-- Page {page_no} -->'


def finalize_markdown(text: str) -> str:
    """Cleans hyphen breaks, normalizes headings, and collapses blank-line runs."""
    out = str(text or '').replace('\r\n', '\n').replace('\r', '\n')
    out = clean_hyphenated_linebreaks(out)
    out = normalize_headings(out)
    out = _MULTI_BLANK_RE.sub('\n\n', out)
    return out.strip()


def count_words(text: str) -> int:
    return len(re.findall(r'\S+', str(text or '')))


def looks_like_text(text: str) -> bool:
    """Heuristic: does this extracted block contain real prose (>= 5 words)?"""
    return len(re.findall(r'\S+', text or '')) >= 5


def tables_from_any(obj: Any) -> List[List[List[str]]]:
    """Best-effort conversion of engine table objects into 2D string grids."""
    tables: List[List[List[str]]] = []
    try:
        for table in obj or []:
            grid: List[List[str]] = []
            if hasattr(table, 'extract'):
                table = table.extract()
            for row in table or []:
                if isinstance(row, str):
                    grid.append([row])
                elif isinstance(row, (list, tuple)):
                    grid.append(['' if c is None else str(c) for c in row])
                else:
                    grid.append([str(row)])
            if grid:
                tables.append(grid)
    except Exception:
        return tables
    return tables
