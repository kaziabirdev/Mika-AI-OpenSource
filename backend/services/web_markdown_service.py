"""
Firecrawl-style Ultra-Fast Web-to-Markdown & Multi-Page Docs Crawler Engine.

Works 100% locally with zero paid API keys required, using strict SSRF
validation, boilerplate removal, clean HTML-to-Markdown conversion, an
in-memory TTL cache, and concurrent same-domain docs crawling.
"""

from concurrent.futures import ThreadPoolExecutor, as_completed
from html.parser import HTMLParser
import os
import re
import threading
import time
from typing import Any, Dict, List, Optional, Set, Tuple
from urllib.parse import urldefrag, urljoin, urlparse

import requests

from services.browser_agent.url_guard import normalize_and_validate_url
from services.local_tools_service import is_safe_public_url

_CACHE_TTL_SEC = 600.0  # 10 minutes
_CACHE_MAX_ENTRIES = 64
_MAX_RESPONSE_BYTES = 2_500_000  # 2.5 MB guard
_DEFAULT_TIMEOUT_SEC = 15

_USER_AGENT = (
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 '
    '(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
)

_SKIP_TAGS = {
    'script', 'style', 'noscript', 'svg', 'canvas', 'iframe', 'template',
    'nav', 'footer', 'aside', 'form', 'button', 'input', 'select', 'textarea',
}
_BOILERPLATE_ATTR_RE = re.compile(
    r'(?:^|[\s_-])(cookie|consent|gdpr|banner|popup|modal|advert|ad-slot|adsbox|sidebar|breadcrumb|social-share|newsletter)(?:$|[\s_-])',
    re.IGNORECASE,
)
_LANG_CLASS_RE = re.compile(r'(?:language-|lang-)([a-z0-9_+#.-]+)', re.IGNORECASE)
_MULTI_BLANK_RE = re.compile(r'\n{3,}')
_INLINE_SPACE_RE = re.compile(r'[ \t\r\f\v]+')

_cache_lock = threading.Lock()
_scrape_cache: Dict[Tuple[str, bool], Tuple[float, Dict[str, Any]]] = {}


def clear_cache() -> None:
    """Clears the in-memory Web-to-Markdown TTL cache."""
    with _cache_lock:
        _scrape_cache.clear()


def _get_cached(url: str, include_links: bool) -> Optional[Dict[str, Any]]:
    now = time.time()
    key = (url, bool(include_links))
    with _cache_lock:
        entry = _scrape_cache.get(key)
        if not entry:
            return None
        ts, payload = entry
        if now - ts > _CACHE_TTL_SEC:
            _scrape_cache.pop(key, None)
            return None
        cloned = dict(payload)
        cloned['cached'] = True
        cloned['links'] = list(payload.get('links') or [])
        return cloned


def _set_cached(url: str, include_links: bool, payload: Dict[str, Any]) -> None:
    now = time.time()
    key = (url, bool(include_links))
    stored = dict(payload)
    stored['cached'] = False
    stored['links'] = list(payload.get('links') or [])
    with _cache_lock:
        # Evict expired entries first, then oldest if still at cap
        expired = [k for k, (ts, _) in _scrape_cache.items() if now - ts > _CACHE_TTL_SEC]
        for k in expired:
            _scrape_cache.pop(k, None)
        while len(_scrape_cache) >= _CACHE_MAX_ENTRIES:
            oldest_key = min(_scrape_cache.items(), key=lambda item: item[1][0])[0]
            _scrape_cache.pop(oldest_key, None)
        _scrape_cache[key] = (now, stored)


class _HtmlToMarkdownParser(HTMLParser):
    """Lightweight stdlib HTML-to-Markdown converter with boilerplate stripping."""

    def __init__(self, base_url: str, include_links: bool = True) -> None:
        super().__init__(convert_charrefs=True)
        self.base_url = base_url
        self.include_links = include_links

        self.title: str = ''
        self.description: str = ''
        self.links: List[Dict[str, str]] = []
        self._seen_links: Set[str] = set()

        self._parts: List[str] = []
        self._skip_depth: int = 0
        self._in_title: bool = False
        self._title_buf: List[str] = []

        self._in_pre: bool = False
        self._pre_lang: str = ''
        self._pre_buf: List[str] = []
        self._in_code: bool = False

        self._list_stack: List[Tuple[str, int]] = []  # ('ul'|'ol', counter)
        self._blockquote_depth: int = 0

        self._in_link: bool = False
        self._link_href: str = ''
        self._link_buf: List[str] = []

        self._in_table: bool = False
        self._table_rows: List[List[str]] = []
        self._current_row: List[str] = []
        self._in_cell: bool = False
        self._cell_buf: List[str] = []

    def _emit(self, text: str) -> None:
        if self._in_cell:
            self._cell_buf.append(text)
        elif self._in_link:
            self._link_buf.append(text)
        else:
            self._parts.append(text)

    def _is_hidden_or_boilerplate(self, tag: str, attrs_dict: Dict[str, str]) -> bool:
        if tag in _SKIP_TAGS:
            return True
        if 'hidden' in attrs_dict:
            return True
        if str(attrs_dict.get('aria-hidden') or '').strip().lower() == 'true':
            return True
        style = str(attrs_dict.get('style') or '').lower().replace(' ', '')
        if 'display:none' in style or 'visibility:hidden' in style:
            return True
        if tag in ('div', 'section', 'header', 'span'):
            marker = f"{attrs_dict.get('id', '')} {attrs_dict.get('class', '')} {attrs_dict.get('role', '')}"
            if _BOILERPLATE_ATTR_RE.search(marker):
                return True
        return False

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        attrs_dict = {str(k).lower(): (v if v is not None else '') for k, v in attrs}

        if t == 'meta':
            name = (attrs_dict.get('name') or attrs_dict.get('property') or '').strip().lower()
            content = (attrs_dict.get('content') or '').strip()
            if name in ('description', 'og:description') and content and not self.description:
                self.description = content[:320]
            return

        if t == 'title' and self._skip_depth == 0:
            self._in_title = True
            self._title_buf = []
            return

        if self._skip_depth > 0:
            self._skip_depth += 1
            return

        if self._is_hidden_or_boilerplate(t, attrs_dict):
            self._skip_depth = 1
            return

        if t in ('h1', 'h2', 'h3', 'h4', 'h5', 'h6'):
            level = int(t[1])
            self._emit(f"\n\n{'#' * level} ")
        elif t in ('p', 'div', 'section', 'article', 'main'):
            if t == 'p':
                self._emit('\n\n')
        elif t == 'br':
            self._emit('\n')
        elif t == 'hr':
            self._emit('\n\n---\n\n')
        elif t == 'blockquote':
            self._blockquote_depth += 1
            self._emit('\n\n> ')
        elif t == 'pre':
            self._in_pre = True
            self._pre_lang = ''
            self._pre_buf = []
            cls = attrs_dict.get('class', '')
            m = _LANG_CLASS_RE.search(cls)
            if m:
                self._pre_lang = m.group(1)
        elif t == 'code':
            if self._in_pre:
                if not self._pre_lang:
                    m = _LANG_CLASS_RE.search(attrs_dict.get('class', ''))
                    if m:
                        self._pre_lang = m.group(1)
            else:
                self._in_code = True
                self._emit('`')
        elif t in ('strong', 'b'):
            if not self._in_pre:
                self._emit('**')
        elif t in ('em', 'i'):
            if not self._in_pre:
                self._emit('*')
        elif t == 'ul':
            self._list_stack.append(('ul', 0))
            self._emit('\n')
        elif t == 'ol':
            self._list_stack.append(('ol', 0))
            self._emit('\n')
        elif t == 'li':
            indent = '  ' * max(0, len(self._list_stack) - 1)
            if self._list_stack:
                kind, count = self._list_stack[-1]
                count += 1
                self._list_stack[-1] = (kind, count)
                prefix = f"{count}. " if kind == 'ol' else '- '
            else:
                prefix = '- '
            self._emit(f"\n{indent}{prefix}")
        elif t == 'a':
            href = (attrs_dict.get('href') or '').strip()
            abs_url = urljoin(self.base_url, href) if href else ''
            abs_url, _ = urldefrag(abs_url)
            if abs_url and is_safe_public_url(abs_url):
                self._in_link = True
                self._link_href = abs_url
                self._link_buf = []
        elif t == 'table':
            self._in_table = True
            self._table_rows = []
        elif t == 'tr' and self._in_table:
            self._current_row = []
        elif t in ('th', 'td') and self._in_table:
            self._in_cell = True
            self._cell_buf = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()

        if t == 'title' and self._in_title:
            self._in_title = False
            if not self.title:
                self.title = ' '.join(''.join(self._title_buf).split())[:200]
            return

        if self._skip_depth > 0:
            self._skip_depth -= 1
            return

        if t in ('h1', 'h2', 'h3', 'h4', 'h5', 'h6'):
            self._emit('\n\n')
        elif t == 'p':
            self._emit('\n\n')
        elif t == 'blockquote':
            self._blockquote_depth = max(0, self._blockquote_depth - 1)
            self._emit('\n\n')
        elif t == 'pre' and self._in_pre:
            code_text = ''.join(self._pre_buf).strip('\n')
            lang = self._pre_lang.strip()
            self._in_pre = False
            self._pre_lang = ''
            self._pre_buf = []
            if code_text:
                self._emit(f"\n\n```{lang}\n{code_text}\n```\n\n")
        elif t == 'code':
            if not self._in_pre and self._in_code:
                self._in_code = False
                self._emit('`')
        elif t in ('strong', 'b'):
            if not self._in_pre:
                self._emit('**')
        elif t in ('em', 'i'):
            if not self._in_pre:
                self._emit('*')
        elif t in ('ul', 'ol'):
            if self._list_stack:
                self._list_stack.pop()
            self._emit('\n')
        elif t == 'a' and self._in_link:
            label = ' '.join(''.join(self._link_buf).split()).strip()
            href = self._link_href
            self._in_link = False
            self._link_href = ''
            self._link_buf = []
            if href and href not in self._seen_links:
                self._seen_links.add(href)
                self.links.append({'url': href, 'text': label[:120] or href})
            if self.include_links and href:
                self._emit(f"[{label or href}]({href})")
            elif label:
                self._emit(label)
        elif t in ('th', 'td') and self._in_table and self._in_cell:
            cell_text = ' '.join(''.join(self._cell_buf).split()).replace('|', '\\|')
            self._current_row.append(cell_text)
            self._in_cell = False
            self._cell_buf = []
        elif t == 'tr' and self._in_table:
            if any(cell.strip() for cell in self._current_row):
                self._table_rows.append(self._current_row)
            self._current_row = []
        elif t == 'table' and self._in_table:
            self._in_table = False
            if self._table_rows:
                col_count = max(len(r) for r in self._table_rows)
                lines = []
                for idx, row in enumerate(self._table_rows):
                    padded = row + [''] * (col_count - len(row))
                    lines.append('| ' + ' | '.join(padded) + ' |')
                    if idx == 0:
                        lines.append('| ' + ' | '.join(['---'] * col_count) + ' |')
                self._emit('\n\n' + '\n'.join(lines) + '\n\n')
            self._table_rows = []

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self._title_buf.append(data)
            return
        if self._skip_depth > 0:
            return
        if self._in_pre:
            self._pre_buf.append(data)
            return
        cleaned = _INLINE_SPACE_RE.sub(' ', data)
        if cleaned:
            self._emit(cleaned)

    def get_markdown(self) -> str:
        raw = ''.join(self._parts)
        lines = [line.rstrip() for line in raw.splitlines()]
        joined = '\n'.join(lines)
        joined = _MULTI_BLANK_RE.sub('\n\n', joined)
        return joined.strip()


def html_to_markdown(html: str, base_url: str, include_links: bool = True) -> Dict[str, Any]:
    """Converts raw HTML into clean Markdown plus extracted title, description, and links."""
    parser = _HtmlToMarkdownParser(base_url=base_url, include_links=include_links)
    parser.feed(html or '')
    parser.close()
    md = parser.get_markdown()
    return {
        'title': parser.title,
        'description': parser.description,
        'markdown': md,
        'links': parser.links,
    }


def _try_optional_firecrawl(url: str) -> Optional[Dict[str, Any]]:
    """Optional Firecrawl API / self-hosted endpoint hook when FIRECRAWL_API_URL or FIRECRAWL_API_KEY is set."""
    fc_key = str(os.environ.get('FIRECRAWL_API_KEY') or '').strip()
    fc_url = str(os.environ.get('FIRECRAWL_API_URL') or '').strip()
    if not fc_key and not fc_url:
        return None
    endpoint = (fc_url.rstrip('/') if fc_url else 'https://api.firecrawl.dev') + '/v1/scrape'
    headers = {'Content-Type': 'application/json'}
    if fc_key:
        headers['Authorization'] = f'Bearer {fc_key}'
    try:
        resp = requests.post(
            endpoint,
            json={'url': url, 'formats': ['markdown']},
            headers=headers,
            timeout=15,
        )
        if not resp.ok:
            return None
        data = resp.json() if resp.content else {}
        inner = data.get('data') if isinstance(data, dict) else None
        if not isinstance(inner, dict) or not inner.get('markdown'):
            return None
        meta = inner.get('metadata') or {}
        md = str(inner.get('markdown') or '').strip()
        return {
            'url': url,
            'final_url': str(meta.get('sourceURL') or url),
            'title': str(meta.get('title') or url),
            'description': str(meta.get('description') or ''),
            'markdown': md,
            'word_count': len(md.split()),
            'links': [],
            'engine': 'firecrawl',
        }
    except Exception:
        return None


def scrape_url_to_markdown(
    url: str,
    max_chars: int = 24000,
    include_links: bool = True,
    internet_enabled: bool = True,
    use_cache: bool = True,
) -> Dict[str, Any]:
    """
    Fetches a public URL and converts it to clean LLM-ready Markdown.
    Raises PermissionError when internet_enabled is False.
    Raises ValueError on invalid/SSRF URLs.
    """
    if not internet_enabled:
        raise PermissionError('Offline Mode is active. Switch to Online in the header to read web pages.')

    normalized_url = normalize_and_validate_url(url)
    t0 = time.time()

    if use_cache:
        cached = _get_cached(normalized_url, include_links)
        if cached is not None:
            if max_chars and len(cached['markdown']) > max_chars:
                cached['markdown'] = cached['markdown'][:max_chars].rstrip() + '\n\n...[truncated]'
                cached['word_count'] = len(cached['markdown'].split())
            cached['elapsed_ms'] = int((time.time() - t0) * 1000)
            return cached

    fc_result = _try_optional_firecrawl(normalized_url)
    if fc_result is not None:
        md = fc_result['markdown']
        if max_chars and len(md) > max_chars:
            md = md[:max_chars].rstrip() + '\n\n...[truncated]'
            fc_result['markdown'] = md
            fc_result['word_count'] = len(md.split())
        fc_result['elapsed_ms'] = int((time.time() - t0) * 1000)
        fc_result['cached'] = False
        if use_cache:
            _set_cached(normalized_url, include_links, fc_result)
        return fc_result

    resp = requests.get(
        normalized_url,
        headers={
            'User-Agent': _USER_AGENT,
            'Accept': 'text/html,application/xhtml+xml,text/markdown,text/plain;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
        },
        timeout=_DEFAULT_TIMEOUT_SEC,
        allow_redirects=True,
    )
    resp.raise_for_status()

    final_url = str(getattr(resp, 'url', None) or normalized_url)
    if final_url != normalized_url:
        normalize_and_validate_url(final_url)

    content_type = str((resp.headers or {}).get('Content-Type') or '').lower()
    raw_bytes = resp.content[:_MAX_RESPONSE_BYTES] if getattr(resp, 'content', None) is not None else b''
    encoding = getattr(resp, 'encoding', None) or 'utf-8'
    try:
        raw_text = raw_bytes.decode(encoding, errors='replace')
    except Exception:
        raw_text = raw_bytes.decode('utf-8', errors='replace')

    if 'text/markdown' in content_type or 'text/plain' in content_type or normalized_url.lower().endswith('.md'):
        title = urlparse(final_url).netloc or final_url
        description = ''
        markdown = raw_text.strip()
        links: List[Dict[str, str]] = []
    else:
        parsed = html_to_markdown(raw_text, base_url=final_url, include_links=include_links)
        title = parsed['title'] or urlparse(final_url).netloc or final_url
        description = parsed['description']
        markdown = parsed['markdown']
        links = parsed['links']

    if max_chars and len(markdown) > max_chars:
        markdown = markdown[:max_chars].rstrip() + '\n\n...[truncated]'

    result = {
        'url': normalized_url,
        'final_url': final_url,
        'title': title,
        'description': description,
        'markdown': markdown,
        'word_count': len(markdown.split()),
        'links': links,
        'elapsed_ms': int((time.time() - t0) * 1000),
        'cached': False,
        'engine': 'local_fast',
    }
    if use_cache:
        _set_cached(normalized_url, include_links, result)
    return result


def _normalize_crawl_url(url: str) -> str:
    clean, _ = urldefrag(str(url or '').strip())
    parsed = urlparse(clean)
    path = parsed.path or '/'
    if path != '/' and path.endswith('/'):
        path = path.rstrip('/')
    return parsed._replace(path=path, query='').geturl()


def _is_same_scope(candidate_url: str, root_host: str, root_prefix: str) -> bool:
    try:
        if not is_safe_public_url(candidate_url):
            return False
        parsed = urlparse(candidate_url)
        host = (parsed.hostname or '').lower()
        if host != root_host:
            return False
        if re.search(r'\.(?:png|jpe?g|gif|webp|svg|ico|pdf|zip|gz|tar|mp4|mp3|wav|css|js)$', parsed.path or '', re.IGNORECASE):
            return False
        if root_prefix and root_prefix != '/':
            return (parsed.path or '/').startswith(root_prefix)
        return True
    except Exception:
        return False


def crawl_site_to_markdown(
    start_url: str,
    max_pages: int = 5,
    max_chars_per_page: int = 8000,
    include_links: bool = True,
    internet_enabled: bool = True,
) -> Dict[str, Any]:
    """
    Concurrently crawls up to `max_pages` (1..10) on the same domain/path prefix
    and combines the clean Markdown outputs.
    """
    if not internet_enabled:
        raise PermissionError('Offline Mode is active. Switch to Online in the header to crawl websites.')

    normalized_start = normalize_and_validate_url(start_url)
    capped_pages = max(1, min(10, int(max_pages or 5)))
    t0 = time.time()

    first_page = scrape_url_to_markdown(
        normalized_start,
        max_chars=max_chars_per_page,
        include_links=include_links,
        internet_enabled=True,
    )

    pages: List[Dict[str, Any]] = [first_page]
    seen_urls: Set[str] = {_normalize_crawl_url(normalized_start), _normalize_crawl_url(first_page.get('final_url') or normalized_start)}

    if capped_pages > 1:
        root_parsed = urlparse(first_page.get('final_url') or normalized_start)
        root_host = (root_parsed.hostname or '').lower()
        root_prefix = root_parsed.path or '/'
        if root_prefix != '/' and not root_prefix.endswith('/'):
            # Allow sibling docs under the same directory if start_url is a doc page
            parent = root_prefix.rsplit('/', 1)[0]
            root_prefix = (parent + '/') if parent else '/'

        candidates: List[str] = []
        for link in first_page.get('links') or []:
            href = _normalize_crawl_url(link.get('url') or '')
            if not href or href in seen_urls:
                continue
            if _is_same_scope(href, root_host, root_prefix):
                seen_urls.add(href)
                candidates.append(href)
            if len(candidates) >= capped_pages - 1:
                break

        if candidates:
            with ThreadPoolExecutor(max_workers=4) as executor:
                future_map = {
                    executor.submit(
                        scrape_url_to_markdown,
                        cand,
                        max_chars_per_page,
                        include_links,
                        True,
                    ): cand
                    for cand in candidates
                }
                ordered_results: Dict[str, Dict[str, Any]] = {}
                for future in as_completed(future_map):
                    cand = future_map[future]
                    try:
                        ordered_results[cand] = future.result()
                    except Exception:
                        continue
                for cand in candidates:
                    if cand in ordered_results:
                        pages.append(ordered_results[cand])

    sections: List[str] = []
    total_words = 0
    for idx, page in enumerate(pages, start=1):
        total_words += int(page.get('word_count') or 0)
        p_title = page.get('title') or page.get('url') or f'Page {idx}'
        p_url = page.get('final_url') or page.get('url') or ''
        p_md = page.get('markdown') or ''
        sections.append(f"## Page {idx}: {p_title}\nSource: {p_url}\n\n{p_md}")

    return {
        'start_url': normalized_start,
        'pages_crawled': len(pages),
        'pages': pages,
        'combined_markdown': '\n\n---\n\n'.join(sections).strip(),
        'total_words': total_words,
        'elapsed_ms': int((time.time() - t0) * 1000),
    }
