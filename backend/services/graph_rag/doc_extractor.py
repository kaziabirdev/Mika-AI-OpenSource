"""Safe folder scanner and document/PDF/code chunk extractor for GraphRAG."""

from io import BytesIO
import os
from typing import Any, Dict, List

SKIP_DIRS = {
    '.git', 'node_modules', 'venv', '.venv', '__pycache__',
    'build', 'dist', 'bin', 'models', '.next', '.cache', '.idea', '.vscode',
}
SUPPORTED_EXTS = {
    '.py', '.js', '.jsx', '.ts', '.tsx',
    '.md', '.txt', '.json', '.html', '.css', '.pdf', '.docx',
}
MAX_FILE_BYTES = 2 * 1024 * 1024  # 2 MB
MAX_WORKSPACE_FILES = 500


def _pro_extract_pdf_docx(ext: str, raw_bytes: bytes) -> str:
    """Delegates PDF/DOCX to the Pro Doc Parser when available (100% offline).

    Returns '' when the parser is unavailable/fails so callers fall back to the
    legacy PyPDF2 path, keeping GraphRAG behavior fully backward compatible.
    """
    try:
        from services import doc_parser_service as dp
    except Exception:
        return ''
    try:
        result = dp.parse_document_bytes(
            raw_bytes,
            f'document{ext}',
            enable_ocr=False,        # GraphRAG indexing stays lightweight/offline
            extract_tables=True,
        )
        return str(result.get('markdown') or '').strip()
    except Exception:
        return ''


def extract_text_from_bytes(filename: str, raw_bytes: bytes) -> str:
    """Extracts readable text from UTF-8 source/doc files, PDFs and DOCX files."""
    ext = os.path.splitext(str(filename or ''))[1].lower()

    if ext in ('.pdf', '.docx'):
        pro_text = _pro_extract_pdf_docx(ext, raw_bytes)
        if pro_text:
            return pro_text
        if ext == '.docx':
            return ''  # no legacy DOCX fallback; Pro Parser is the DOCX path

    if ext == '.pdf':
        try:
            from PyPDF2 import PdfReader

            reader = PdfReader(BytesIO(raw_bytes))
            pages = []
            for page in reader.pages:
                txt = page.extract_text() or ''
                if txt.strip():
                    pages.append(txt.strip())
            return '\n\n'.join(pages)
        except Exception:
            return ''

    if b'\x00' in raw_bytes[:4096]:
        return ''
    return raw_bytes.decode('utf-8', errors='replace')


def chunk_text(
    text: str,
    file_path: str,
    chunk_size: int = 900,
    overlap: int = 150,
) -> List[Dict[str, Any]]:
    """Splits document text into overlapping chunks with approximate line ranges."""
    clean = str(text or '').strip()
    if not clean:
        return []

    lines = clean.splitlines()
    chunks: List[Dict[str, Any]] = []
    cur_lines: List[str] = []
    cur_chars = 0
    start_line = 1
    chunk_idx = 0

    for line_no, line in enumerate(lines, start=1):
        cur_lines.append(line)
        cur_chars += len(line) + 1
        if cur_chars >= chunk_size:
            chunks.append({
                'chunk_index': chunk_idx,
                'start_line': start_line,
                'end_line': line_no,
                'content': '\n'.join(cur_lines).strip(),
                'file_path': file_path,
            })
            chunk_idx += 1
            # Keep trailing overlap lines
            overlap_lines: List[str] = []
            overlap_chars = 0
            for prev_line in reversed(cur_lines):
                if overlap_chars + len(prev_line) > overlap:
                    break
                overlap_lines.insert(0, prev_line)
                overlap_chars += len(prev_line) + 1
            cur_lines = overlap_lines
            cur_chars = overlap_chars
            start_line = max(1, line_no - len(overlap_lines) + 1)

    if cur_lines:
        tail = '\n'.join(cur_lines).strip()
        if tail:
            chunks.append({
                'chunk_index': chunk_idx,
                'start_line': start_line,
                'end_line': len(lines),
                'content': tail,
                'file_path': file_path,
            })

    return chunks


def scan_folder_documents(folder_path: str) -> List[Dict[str, Any]]:
    """Safely walks a local directory, skipping build/venv/git dirs and binary/oversized files."""
    abs_root = os.path.abspath(str(folder_path or '').strip())
    if not os.path.isdir(abs_root):
        raise ValueError(f'Folder does not exist: {folder_path}')

    docs: List[Dict[str, Any]] = []
    for root, dirs, files in os.walk(abs_root):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS and not d.startswith('.'))
        for fname in sorted(files):
            if len(docs) >= MAX_WORKSPACE_FILES:
                return docs
            ext = os.path.splitext(fname)[1].lower()
            if ext not in SUPPORTED_EXTS:
                continue
            full_path = os.path.join(root, fname)
            try:
                if os.path.getsize(full_path) > MAX_FILE_BYTES:
                    continue
                with open(full_path, 'rb') as f:
                    raw = f.read(MAX_FILE_BYTES + 1)
                if len(raw) > MAX_FILE_BYTES:
                    continue
                text = extract_text_from_bytes(fname, raw)
                if not text.strip():
                    continue
                rel_path = os.path.relpath(full_path, abs_root).replace('\\', '/')
                docs.append({
                    'file_path': rel_path,
                    'ext': ext,
                    'text': text,
                })
            except Exception:
                continue
    return docs
