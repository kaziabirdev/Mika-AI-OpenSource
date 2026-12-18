"""
Local Tools Service for Mika AI.
Provides safe, dependency-light local capabilities:
- Exact AST-based Math Engine (no raw eval)
- SSRF-protected URL Page Reader
- Live PC & Time Context
"""

import ast
import datetime
import html
import ipaddress
import math
import operator
import os
import platform
import re
import socket
from urllib.parse import urlparse

import psutil
import requests

_BIN_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}

_UNARY_OPS = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}

_SAFE_MATH_FUNCS = {
    'sqrt': math.sqrt,
    'sin': math.sin,
    'cos': math.cos,
    'tan': math.tan,
    'log': math.log,
    'log10': math.log10,
    'exp': math.exp,
    'floor': math.floor,
    'ceil': math.ceil,
    'round': round,
    'abs': abs,
    'pow': pow,
    'min': min,
    'max': max,
}

_SAFE_MATH_CONSTANTS = {
    'pi': math.pi,
    'e': math.e,
    'tau': math.tau,
}


def _eval_ast_node(node):
    if isinstance(node, ast.Expression):
        return _eval_ast_node(node.body)
    if isinstance(node, ast.Constant):
        if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
            raise ValueError("Only numeric literals are allowed")
        return node.value
    if isinstance(node, ast.BinOp):
        op_fn = _BIN_OPS.get(type(node.op))
        if op_fn is None:
            raise ValueError("Unsupported binary operator")
        left = _eval_ast_node(node.left)
        right = _eval_ast_node(node.right)
        if isinstance(node.op, ast.Pow) and abs(right) > 1000:
            raise ValueError("Exponent too large")
        return op_fn(left, right)
    if isinstance(node, ast.UnaryOp):
        op_fn = _UNARY_OPS.get(type(node.op))
        if op_fn is None:
            raise ValueError("Unsupported unary operator")
        return op_fn(_eval_ast_node(node.operand))
    if isinstance(node, ast.Name):
        if node.id in _SAFE_MATH_CONSTANTS:
            return _SAFE_MATH_CONSTANTS[node.id]
        raise ValueError(f"Unknown identifier: {node.id}")
    if isinstance(node, ast.Call):
        if not isinstance(node.func, ast.Name) or node.func.id not in _SAFE_MATH_FUNCS:
            raise ValueError("Unsupported function call")
        if node.keywords or len(node.args) > 4:
            raise ValueError("Invalid function arguments")
        args = [_eval_ast_node(arg) for arg in node.args]
        return _SAFE_MATH_FUNCS[node.func.id](*args)
    raise ValueError(f"Unsupported expression node: {type(node).__name__}")


def safe_eval_math(expr: str):
    """Safely evaluates a math expression using Python's ast module."""
    cleaned = str(expr or '').strip()
    if not cleaned or len(cleaned) > 200:
        raise ValueError("Invalid expression length")
    tree = ast.parse(cleaned, mode='eval')
    return _eval_ast_node(tree)


_MATH_CANDIDATE_RE = re.compile(
    r'(?:(?:sqrt|sin|cos|tan|log|log10|exp|floor|ceil|round|abs)\s*\([^()]{1,80}\)'
    r'|(?<![\w.])(?:\(?\s*-?\d+(?:\.\d+)?\s*\)?)(?:\s*(?:\*\*|//|[+\-*/%])\s*(?:\(?\s*-?\d+(?:\.\d+)?\s*\)?))+)'
)


def evaluate_math_expressions(text: str) -> str:
    """Detects clear math expressions in text and evaluates them deterministically."""
    if not text or not isinstance(text, str):
        return ""

    results = []
    seen = set()
    for match in _MATH_CANDIDATE_RE.finditer(text):
        expr = match.group(0).strip()
        if not expr or expr in seen:
            continue
        # Skip simple date-like patterns such as 2026-12-16 or 12/16/2026
        if re.fullmatch(r'\d{4}-\d{1,2}-\d{1,2}', expr) or re.fullmatch(r'\d{1,2}/\d{1,2}/\d{2,4}', expr):
            continue
        seen.add(expr)
        try:
            val = safe_eval_math(expr)
            if isinstance(val, float) and val.is_integer():
                val_str = str(int(val))
            elif isinstance(val, float):
                val_str = f"{val:.8g}"
            else:
                val_str = str(val)
            results.append(f"{expr} = {val_str}")
        except Exception:
            continue
        if len(results) >= 5:
            break

    if not results:
        return ""
    return "[Exact Math Engine Results]:\n" + "\n".join(results)


def is_safe_public_url(url: str) -> bool:
    """Strictly validates that a URL is public HTTP(S) and blocks private/loopback/link-local IPs."""
    try:
        parsed = urlparse(str(url or '').strip())
        if parsed.scheme not in ('http', 'https'):
            return False
        hostname = (parsed.hostname or '').strip().lower()
        if not hostname:
            return False
        if hostname in ('localhost', 'localhost.localdomain') or hostname.endswith(('.local', '.internal')):
            return False

        # Check literal IP first
        try:
            ip_obj = ipaddress.ip_address(hostname)
            if (
                ip_obj.is_private
                or ip_obj.is_loopback
                or ip_obj.is_link_local
                or ip_obj.is_multicast
                or ip_obj.is_reserved
                or ip_obj.is_unspecified
            ):
                return False
            return True
        except ValueError:
            pass

        # Resolve DNS and check every returned IP
        addr_info = socket.getaddrinfo(hostname, None)
        if not addr_info:
            return False
        for entry in addr_info:
            ip_str = entry[4][0]
            ip_obj = ipaddress.ip_address(ip_str)
            if (
                ip_obj.is_private
                or ip_obj.is_loopback
                or ip_obj.is_link_local
                or ip_obj.is_multicast
                or ip_obj.is_reserved
                or ip_obj.is_unspecified
            ):
                return False
        return True
    except Exception:
        return False


_URL_RE = re.compile(r'https?://[^\s<>"\'\)\]]+')
_STRIP_SCRIPT_STYLE_RE = re.compile(r'<(script|style|noscript)[^>]*>.*?</\1>', re.IGNORECASE | re.DOTALL)
_STRIP_TAGS_RE = re.compile(r'<[^>]+>')


def fetch_urls_context(text: str) -> str:
    """Fetches up to 2 public URLs from text with SSRF protection and extracts readable text."""
    if not text or not isinstance(text, str):
        return ""

    raw_urls = _URL_RE.findall(text)
    if not raw_urls:
        return ""

    unique_urls = []
    for u in raw_urls:
        clean_u = u.rstrip('.,;:!?')
        if clean_u not in unique_urls:
            unique_urls.append(clean_u)
        if len(unique_urls) >= 2:
            break

    from services.obscura_manager import get_obscura_binary_path
    use_obscura = bool(get_obscura_binary_path())
    browser_session = None
    if use_obscura:
        from services.browser_service import browser_session as _browser_session
        browser_session = _browser_session

    extracted_blocks = []
    for url in unique_urls:
        if not is_safe_public_url(url):
            continue
        if use_obscura and browser_session is not None:
            try:
                res_data = browser_session.open_and_extract(url, timeout=15)
                if res_data.get('ok') and res_data.get('text'):
                    title_line = f"Title: {res_data['title']}\n" if res_data.get('title') else ""
                    extracted_blocks.append(f"URL: {url}\n{title_line}Content: {res_data['text'][:2500]}")
                    continue
            except Exception:
                pass
        try:
            res = requests.get(
                url,
                timeout=6,
                allow_redirects=False,
                stream=True,
                headers={'User-Agent': 'MikaAI-URLReader/1.0'}
            )
            if res.status_code >= 400 or res.status_code in (301, 302, 303, 307, 308):
                continue
            content_type = (res.headers.get('Content-Type') or '').lower()
            if content_type and not any(t in content_type for t in ('text/', 'application/json', 'application/xml')):
                continue

            chunks = []
            total_bytes = 0
            max_bytes = 150 * 1024
            for chunk in res.iter_content(chunk_size=8192):
                if not chunk:
                    break
                chunks.append(chunk)
                total_bytes += len(chunk)
                if total_bytes >= max_bytes:
                    break
            raw_html = b"".join(chunks).decode('utf-8', errors='replace')
            cleaned = _STRIP_SCRIPT_STYLE_RE.sub(' ', raw_html)
            cleaned = _STRIP_TAGS_RE.sub(' ', cleaned)
            cleaned = html.unescape(cleaned)
            cleaned = re.sub(r'\s+', ' ', cleaned).strip()
            if cleaned:
                extracted_blocks.append(f"URL: {url}\nContent: {cleaned[:2000]}")
        except Exception:
            continue

    if not extracted_blocks:
        return ""
    return "[URL Page Reader Context]:\n" + "\n\n".join(extracted_blocks)


def get_system_context() -> str:
    """Returns concise local date/time, OS, CPU cores, and RAM summary."""
    now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    os_str = f"{platform.system()} {platform.release()}".strip()
    cpu_cores = os.cpu_count() or 1
    try:
        vm = psutil.virtual_memory()
        total_gb = vm.total / (1024 ** 3)
        avail_gb = vm.available / (1024 ** 3)
        ram_str = f"{avail_gb:.1f} GB available / {total_gb:.1f} GB total ({vm.percent:.0f}% used)"
    except Exception:
        ram_str = "Unknown"

    return (
        f"[Live PC & Time Context]:\n"
        f"Local Date/Time: {now_str}\n"
        f"OS: {os_str} | CPU Cores: {cpu_cores} | RAM: {ram_str}"
    )
