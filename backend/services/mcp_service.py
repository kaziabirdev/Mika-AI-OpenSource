"""
Plug-and-Play Model Context Protocol (MCP) Client Manager for Mika AI.

Supports JSON-RPC 2.0 MCP servers over:
- `stdio`: local processes (npx, python, uvx, node)
- `http` / `sse`: remote or HTTP Streamable / SSE MCP endpoints

Persists configuration and cached tool schemas in backend/data/mcp_servers.json,
supports importing standard Claude Desktop / Cursor `mcpServers` JSON configs,
and enforces Master Offline Mode (internet_enabled=False blocks remote HTTP/SSE
MCP servers while keeping local stdio MCP servers operational).
"""

import datetime
import json
import os
import queue
import re
import subprocess
import tempfile
import threading
import time
from typing import Any, Dict, List, Optional

import requests

from config import BACKEND_DIR

MCP_CONFIG_FILE = os.path.join(BACKEND_DIR, 'data', 'mcp_servers.json')
MCP_PROTOCOL_VERSION = '2024-11-05'
DEFAULT_CONNECT_TIMEOUT = 20.0
DEFAULT_CALL_TIMEOUT = 30.0
MAX_TOOL_OUTPUT_CHARS = 8000


def _slugify_server_id(raw_id: str) -> str:
    slug = re.sub(r'[^a-z0-9_-]+', '-', str(raw_id or '').strip().lower()).strip('-_')
    return slug or f"mcp-{int(time.time())}"


def _compact_schema_summary(schema: Any) -> str:
    if not isinstance(schema, dict):
        return '{}'
    props = schema.get('properties')
    if not isinstance(props, dict) or not props:
        return '{}'
    required = set(schema.get('required') or [])
    parts = []
    for key, meta in list(props.items())[:6]:
        if not isinstance(meta, dict):
            parts.append(f'"{key}": any')
            continue
        t_str = str(meta.get('type') or 'any')
        opt = '' if key in required else '?'
        parts.append(f'"{key}{opt}": {t_str}')
    return '{' + ', '.join(parts) + '}'


def _format_mcp_tool_result(result: Any) -> str:
    if result is None:
        return ''
    if isinstance(result, dict):
        content = result.get('content')
        if isinstance(content, list):
            chunks = []
            for item in content:
                if not isinstance(item, dict):
                    chunks.append(str(item))
                    continue
                itype = str(item.get('type') or '').lower()
                if itype == 'text' and item.get('text') is not None:
                    chunks.append(str(item.get('text')))
                elif itype == 'resource':
                    res_obj = item.get('resource') or {}
                    text_val = res_obj.get('text') or res_obj.get('uri') or json.dumps(res_obj)
                    chunks.append(str(text_val))
                else:
                    chunks.append(json.dumps(item, ensure_ascii=False))
            joined = '\n'.join(c for c in chunks if c)
        else:
            joined = json.dumps(result, ensure_ascii=False, indent=2)
    else:
        joined = str(result)

    if len(joined) > MAX_TOOL_OUTPUT_CHARS:
        return joined[:MAX_TOOL_OUTPUT_CHARS] + '\n... [MCP output truncated]'
    return joined


def _parse_http_jsonrpc_body(resp: requests.Response) -> Optional[Dict[str, Any]]:
    ctype = str(resp.headers.get('content-type') or '').lower()
    if 'text/event-stream' in ctype:
        last_obj = None
        for raw_line in (resp.text or '').splitlines():
            line = raw_line.strip()
            if not line.startswith('data:'):
                continue
            payload = line[5:].strip()
            if not payload or payload == '[DONE]':
                continue
            try:
                parsed = json.loads(payload)
                if isinstance(parsed, dict) and ('result' in parsed or 'error' in parsed or 'id' in parsed):
                    last_obj = parsed
            except Exception:
                continue
        return last_obj
    try:
        parsed = resp.json()
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


class MCPManager:
    """Thread-safe Model Context Protocol client & server registry."""

    def __init__(self, config_path: Optional[str] = None):
        self._lock = threading.RLock()
        self.config_path = config_path or MCP_CONFIG_FILE

    def set_config_path(self, path: str):
        with self._lock:
            self.config_path = path

    def _load_servers_unlocked(self) -> List[Dict[str, Any]]:
        if not self.config_path or not os.path.exists(self.config_path):
            return []
        try:
            with open(self.config_path, 'r', encoding='utf-8') as f:
                data = json.load(f)
            if isinstance(data, list):
                return data
            if isinstance(data, dict) and isinstance(data.get('servers'), list):
                return data['servers']
        except Exception:
            pass
        return []

    def _save_servers_unlocked(self, servers: List[Dict[str, Any]]):
        data_dir = os.path.dirname(os.path.abspath(self.config_path))
        os.makedirs(data_dir, exist_ok=True)
        fd, tmp_path = tempfile.mkstemp(prefix='mcp_', suffix='.tmp', dir=data_dir)
        try:
            with os.fdopen(fd, 'w', encoding='utf-8') as f:
                json.dump(servers, f, indent=2, ensure_ascii=False)
            os.replace(tmp_path, self.config_path)
        except Exception:
            if os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except Exception:
                    pass
            raise

    def list_servers(self) -> List[Dict[str, Any]]:
        with self._lock:
            return [dict(s) for s in self._load_servers_unlocked()]

    def get_server(self, server_id: str) -> Optional[Dict[str, Any]]:
        clean_id = str(server_id or '').strip().lower()
        with self._lock:
            for srv in self._load_servers_unlocked():
                if str(srv.get('id') or '').strip().lower() == clean_id:
                    return dict(srv)
        return None

    def _normalize_single_server(self, raw: Dict[str, Any], existing_ids: Optional[set] = None) -> Dict[str, Any]:
        name = str(raw.get('name') or raw.get('id') or 'MCP Server').strip()
        base_id = _slugify_server_id(raw.get('id') or name)
        srv_id = base_id
        if existing_ids is not None:
            counter = 2
            while srv_id in existing_ids:
                srv_id = f"{base_id}-{counter}"
                counter += 1

        transport = str(raw.get('transport') or '').strip().lower()
        url = str(raw.get('url') or '').strip()
        command = str(raw.get('command') or '').strip()
        if not transport:
            transport = 'http' if url else 'stdio'
        if transport not in ('stdio', 'http', 'sse'):
            transport = 'stdio'

        raw_args = raw.get('args')
        if isinstance(raw_args, str):
            args = [part for part in raw_args.split() if part]
        elif isinstance(raw_args, list):
            args = [str(a) for a in raw_args]
        else:
            args = []

        env = raw.get('env') if isinstance(raw.get('env'), dict) else {}
        headers = raw.get('headers') if isinstance(raw.get('headers'), dict) else {}

        return {
            'id': srv_id,
            'name': name,
            'transport': transport,
            'command': command,
            'args': args,
            'url': url,
            'env': {str(k): str(v) for k, v in env.items()},
            'headers': {str(k): str(v) for k, v in headers.items()},
            'enabled': bool(raw.get('enabled', True)),
            'cached_tools': list(raw.get('cached_tools') or []),
            'status': str(raw.get('status') or 'disconnected'),
            'last_error': raw.get('last_error'),
            'updated_at': datetime.datetime.now().isoformat(),
        }

    def _stdio_jsonrpc_session(
        self,
        server: Dict[str, Any],
        action: str,
        tool_name: Optional[str] = None,
        arguments: Optional[Dict[str, Any]] = None,
        timeout: float = DEFAULT_CONNECT_TIMEOUT,
    ) -> Any:
        command = str(server.get('command') or '').strip()
        args = [str(a) for a in (server.get('args') or [])]
        if not command:
            raise ValueError("Missing command for stdio MCP server.")

        merged_env = os.environ.copy()
        for k, v in (server.get('env') or {}).items():
            merged_env[str(k)] = str(v)

        try:
            proc = subprocess.Popen(
                [command, *args],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                env=merged_env,
                text=True,
                encoding='utf-8',
                errors='replace',
                bufsize=1,
            )
        except FileNotFoundError:
            raise RuntimeError(f"Command '{command}' not found on system PATH.")
        except Exception as exc:
            raise RuntimeError(f"Failed to start stdio MCP server '{command}': {exc}")

        line_queue: queue.Queue = queue.Queue()

        def _read_stdout():
            try:
                if proc.stdout is None:
                    return
                for line in proc.stdout:
                    line_queue.put(line)
            except Exception:
                pass
            finally:
                line_queue.put(None)

        reader = threading.Thread(target=_read_stdout, daemon=True)
        reader.start()

        def _send(msg: Dict[str, Any]):
            if proc.stdin is None:
                raise RuntimeError("MCP stdio stdin closed unexpectedly.")
            proc.stdin.write(json.dumps(msg) + '\n')
            proc.stdin.flush()

        def _wait_response(expected_id: int, deadline: float) -> Dict[str, Any]:
            while True:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise TimeoutError(f"MCP server '{server.get('name')}' timed out waiting for id={expected_id}.")
                try:
                    raw_line = line_queue.get(timeout=min(remaining, 0.5))
                except queue.Empty:
                    if proc.poll() is not None and line_queue.empty():
                        err_tail = ''
                        try:
                            if proc.stderr:
                                err_tail = proc.stderr.read().strip()[:300]
                        except Exception:
                            pass
                        raise RuntimeError(
                            f"MCP server exited prematurely (code {proc.returncode})"
                            + (f": {err_tail}" if err_tail else '')
                        )
                    continue
                if raw_line is None:
                    raise RuntimeError("MCP server closed stdout before responding.")
                stripped = raw_line.strip()
                if not stripped:
                    continue
                try:
                    parsed = json.loads(stripped)
                except Exception:
                    continue
                if isinstance(parsed, dict) and parsed.get('id') == expected_id:
                    if 'error' in parsed and parsed['error']:
                        err_obj = parsed['error']
                        err_msg = err_obj.get('message') if isinstance(err_obj, dict) else str(err_obj)
                        raise RuntimeError(f"MCP error: {err_msg}")
                    return parsed

        try:
            connect_deadline = time.monotonic() + float(DEFAULT_CONNECT_TIMEOUT)
            _send({
                'jsonrpc': '2.0',
                'id': 1,
                'method': 'initialize',
                'params': {
                    'protocolVersion': MCP_PROTOCOL_VERSION,
                    'capabilities': {},
                    'clientInfo': {'name': 'Mika-AI', 'version': '1.0.0'},
                },
            })
            _wait_response(1, connect_deadline)
            _send({
                'jsonrpc': '2.0',
                'method': 'notifications/initialized',
                'params': {},
            })

            exec_deadline = time.monotonic() + float(timeout)
            if action == 'tools/list':
                _send({'jsonrpc': '2.0', 'id': 2, 'method': 'tools/list', 'params': {}})
                resp = _wait_response(2, exec_deadline)
                tools = (resp.get('result') or {}).get('tools') or []
                return tools if isinstance(tools, list) else []

            if action == 'tools/call':
                _send({
                    'jsonrpc': '2.0',
                    'id': 2,
                    'method': 'tools/call',
                    'params': {'name': tool_name, 'arguments': arguments or {}},
                })
                resp = _wait_response(2, exec_deadline)
                result = resp.get('result') or {}
                if isinstance(result, dict) and result.get('isError'):
                    raise RuntimeError(_format_mcp_tool_result(result) or 'MCP tool returned an error.')
                return result

            raise ValueError(f"Unsupported MCP action: {action}")
        finally:
            try:
                if proc.stdin:
                    proc.stdin.close()
            except Exception:
                pass
            if proc.poll() is None:
                try:
                    proc.terminate()
                    proc.wait(timeout=1.5)
                except Exception:
                    try:
                        proc.kill()
                        proc.wait(timeout=1.0)
                    except Exception:
                        pass

    def _http_jsonrpc_session(
        self,
        server: Dict[str, Any],
        action: str,
        tool_name: Optional[str] = None,
        arguments: Optional[Dict[str, Any]] = None,
        timeout: float = DEFAULT_CONNECT_TIMEOUT,
    ) -> Any:
        url = str(server.get('url') or '').strip()
        if not url.startswith(('http://', 'https://')):
            raise ValueError("HTTP/SSE MCP server URL must start with http:// or https://.")

        headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json, text/event-stream',
        }
        for k, v in (server.get('headers') or {}).items():
            headers[str(k)] = str(v)

        def _post(payload: Dict[str, Any], req_timeout: float, allow_empty: bool = False) -> Optional[Dict[str, Any]]:
            resp = requests.post(url, json=payload, headers=headers, timeout=req_timeout)
            sid = resp.headers.get('Mcp-Session-Id') or resp.headers.get('mcp-session-id')
            if sid:
                headers['Mcp-Session-Id'] = sid
            if allow_empty and resp.status_code in (200, 202, 204):
                return None
            if resp.status_code >= 400:
                raise RuntimeError(f"HTTP {resp.status_code} from MCP endpoint: {(resp.text or '')[:240]}")
            parsed = _parse_http_jsonrpc_body(resp)
            if not allow_empty and parsed is None:
                raise RuntimeError("Invalid JSON-RPC response from HTTP MCP endpoint.")
            if isinstance(parsed, dict) and parsed.get('error'):
                err_obj = parsed['error']
                err_msg = err_obj.get('message') if isinstance(err_obj, dict) else str(err_obj)
                raise RuntimeError(f"MCP error: {err_msg}")
            return parsed

        _post({
            'jsonrpc': '2.0',
            'id': 1,
            'method': 'initialize',
            'params': {
                'protocolVersion': MCP_PROTOCOL_VERSION,
                'capabilities': {},
                'clientInfo': {'name': 'Mika-AI', 'version': '1.0.0'},
            },
        }, DEFAULT_CONNECT_TIMEOUT)

        try:
            _post({'jsonrpc': '2.0', 'method': 'notifications/initialized', 'params': {}}, 5.0, allow_empty=True)
        except Exception:
            pass

        if action == 'tools/list':
            resp = _post({'jsonrpc': '2.0', 'id': 2, 'method': 'tools/list', 'params': {}}, timeout)
            tools = ((resp or {}).get('result') or {}).get('tools') or []
            return tools if isinstance(tools, list) else []

        if action == 'tools/call':
            resp = _post({
                'jsonrpc': '2.0',
                'id': 2,
                'method': 'tools/call',
                'params': {'name': tool_name, 'arguments': arguments or {}},
            }, timeout)
            result = (resp or {}).get('result') or {}
            if isinstance(result, dict) and result.get('isError'):
                raise RuntimeError(_format_mcp_tool_result(result) or 'MCP tool returned an error.')
            return result

        raise ValueError(f"Unsupported MCP action: {action}")

    def _discover_server_tools(self, server: Dict[str, Any], internet_enabled: bool = True) -> Dict[str, Any]:
        updated = dict(server)
        updated['updated_at'] = datetime.datetime.now().isoformat()

        if not updated.get('enabled', True):
            updated['status'] = 'disabled'
            updated['last_error'] = None
            return updated

        transport = str(updated.get('transport') or 'stdio').lower()
        if transport in ('http', 'sse') and not internet_enabled:
            updated['status'] = 'offline_blocked'
            updated['last_error'] = 'Blocked while Offline Mode is active.'
            return updated

        try:
            if transport in ('http', 'sse'):
                raw_tools = self._http_jsonrpc_session(updated, 'tools/list', timeout=DEFAULT_CONNECT_TIMEOUT)
            else:
                raw_tools = self._stdio_jsonrpc_session(updated, 'tools/list', timeout=DEFAULT_CONNECT_TIMEOUT)

            cleaned_tools = []
            for t in raw_tools:
                if not isinstance(t, dict) or not t.get('name'):
                    continue
                cleaned_tools.append({
                    'name': str(t['name']).strip(),
                    'description': str(t.get('description') or '').strip()[:300],
                    'inputSchema': t.get('inputSchema') if isinstance(t.get('inputSchema'), dict) else {'type': 'object', 'properties': {}},
                })
            updated['cached_tools'] = cleaned_tools
            updated['status'] = 'connected'
            updated['last_error'] = None
        except Exception as exc:
            updated['status'] = 'error'
            updated['last_error'] = str(exc)[:300]

        return updated

    def add_servers_from_payload(self, payload: Any, internet_enabled: bool = True) -> List[Dict[str, Any]]:
        """
        Adds one MCP server or imports a Claude Desktop / Cursor `{"mcpServers": {...}}` block,
        immediately running `tools/list` discovery and persisting to disk.
        """
        if isinstance(payload, str):
            payload = json.loads(payload)
        if not isinstance(payload, dict):
            raise ValueError("Invalid MCP server configuration payload.")

        # Support wrapped raw json string field from UI paste box
        if isinstance(payload.get('json_config'), str) and payload['json_config'].strip():
            parsed_json = json.loads(payload['json_config'])
            if isinstance(parsed_json, dict):
                payload = parsed_json

        entries_to_add: List[Dict[str, Any]] = []
        if isinstance(payload.get('mcpServers'), dict):
            for srv_key, cfg in payload['mcpServers'].items():
                if not isinstance(cfg, dict):
                    continue
                entry = dict(cfg)
                entry.setdefault('id', srv_key)
                entry.setdefault('name', srv_key)
                entries_to_add.append(entry)
        else:
            entries_to_add.append(payload)

        if not entries_to_add:
            raise ValueError("No MCP server entries found in configuration.")

        with self._lock:
            existing = self._load_servers_unlocked()
            existing_ids = {str(s.get('id') or '').lower() for s in existing}
            normalized_list = []
            for raw_entry in entries_to_add:
                norm = self._normalize_single_server(raw_entry, existing_ids=existing_ids)
                if norm['transport'] == 'stdio' and not norm['command']:
                    raise ValueError(f"Server '{norm['name']}' requires a command for stdio transport.")
                if norm['transport'] in ('http', 'sse') and not norm['url']:
                    raise ValueError(f"Server '{norm['name']}' requires a URL for HTTP/SSE transport.")
                existing_ids.add(norm['id'].lower())
                normalized_list.append(norm)

        discovered = [self._discover_server_tools(item, internet_enabled=internet_enabled) for item in normalized_list]

        with self._lock:
            servers = self._load_servers_unlocked()
            for item in discovered:
                servers.append(item)
            self._save_servers_unlocked(servers)

        return discovered

    def toggle_server(self, server_id: str, enabled: Optional[bool] = None, internet_enabled: bool = True) -> Optional[Dict[str, Any]]:
        clean_id = str(server_id or '').strip().lower()
        target = None
        with self._lock:
            servers = self._load_servers_unlocked()
            for idx, srv in enumerate(servers):
                if str(srv.get('id') or '').strip().lower() == clean_id:
                    next_enabled = (not bool(srv.get('enabled', True))) if enabled is None else bool(enabled)
                    srv['enabled'] = next_enabled
                    if not next_enabled:
                        srv['status'] = 'disabled'
                        srv['last_error'] = None
                        servers[idx] = srv
                        self._save_servers_unlocked(servers)
                        return dict(srv)
                    target = dict(srv)
                    break
        if target is None:
            return None

        refreshed = self._discover_server_tools(target, internet_enabled=internet_enabled)
        with self._lock:
            servers = self._load_servers_unlocked()
            for idx, srv in enumerate(servers):
                if str(srv.get('id') or '').strip().lower() == clean_id:
                    servers[idx] = refreshed
                    self._save_servers_unlocked(servers)
                    return dict(refreshed)
        return dict(refreshed)

    def refresh_server(self, server_id: str, internet_enabled: bool = True) -> Optional[Dict[str, Any]]:
        srv = self.get_server(server_id)
        if not srv:
            return None
        refreshed = self._discover_server_tools(srv, internet_enabled=internet_enabled)
        clean_id = str(server_id or '').strip().lower()
        with self._lock:
            servers = self._load_servers_unlocked()
            for idx, existing in enumerate(servers):
                if str(existing.get('id') or '').strip().lower() == clean_id:
                    servers[idx] = refreshed
                    self._save_servers_unlocked(servers)
                    break
        return dict(refreshed)

    def delete_server(self, server_id: str) -> bool:
        clean_id = str(server_id or '').strip().lower()
        with self._lock:
            servers = self._load_servers_unlocked()
            filtered = [s for s in servers if str(s.get('id') or '').strip().lower() != clean_id]
            if len(filtered) == len(servers):
                return False
            self._save_servers_unlocked(filtered)
            return True

    def get_router_tools(self, internet_enabled: bool = True, max_tools: int = 20) -> List[Dict[str, Any]]:
        """
        Returns enabled MCP tools formatted as compact metadata entries for Intent Router:
        id: 'mcp:<server_id>:<tool_name>'
        Respects Master Offline Mode (blocks http/sse MCP tools when internet_enabled=False).
        """
        tools_out: List[Dict[str, Any]] = []
        for srv in self.list_servers():
            if not srv.get('enabled', True):
                continue
            transport = str(srv.get('transport') or 'stdio').lower()
            if transport in ('http', 'sse') and not internet_enabled:
                continue
            srv_id = str(srv.get('id') or '').strip()
            srv_name = str(srv.get('name') or srv_id).strip()
            for tool in (srv.get('cached_tools') or []):
                if not isinstance(tool, dict) or not tool.get('name'):
                    continue
                t_name = str(tool['name']).strip()
                desc = str(tool.get('description') or f'MCP tool {t_name}').strip()[:100]
                arg_summary = _compact_schema_summary(tool.get('inputSchema'))
                ns_id = f"mcp:{srv_id}:{t_name}"
                tools_out.append({
                    'id': ns_id,
                    'server_id': srv_id,
                    'server_name': srv_name,
                    'tool_name': t_name,
                    'transport': transport,
                    'description': desc,
                    'schema': f'{ns_id}: {desc} ({srv_name}). Args: {arg_summary}',
                })
                if len(tools_out) >= max_tools:
                    return tools_out
        return tools_out

    def call_tool(
        self,
        server_id: str,
        tool_name: str,
        arguments: Optional[Dict[str, Any]] = None,
        internet_enabled: bool = True,
        timeout: float = DEFAULT_CALL_TIMEOUT,
    ) -> Dict[str, Any]:
        """Executes a namespaced MCP tool cleanly and returns {'ok', 'text', 'error', 'server_name'}."""
        srv = self.get_server(server_id)
        if not srv:
            return {'ok': False, 'text': '', 'error': f"MCP server '{server_id}' not found.", 'server_name': server_id}
        if not srv.get('enabled', True):
            return {'ok': False, 'text': '', 'error': f"MCP server '{srv.get('name')}' is disabled.", 'server_name': srv.get('name')}

        transport = str(srv.get('transport') or 'stdio').lower()
        if transport in ('http', 'sse') and not internet_enabled:
            return {
                'ok': False,
                'text': '',
                'error': f"Remote MCP server '{srv.get('name')}' is blocked in Offline Mode.",
                'server_name': srv.get('name'),
            }

        try:
            if transport in ('http', 'sse'):
                res = self._http_jsonrpc_session(
                    srv, 'tools/call', tool_name=tool_name, arguments=arguments or {}, timeout=timeout
                )
            else:
                res = self._stdio_jsonrpc_session(
                    srv, 'tools/call', tool_name=tool_name, arguments=arguments or {}, timeout=timeout
                )
            text = _format_mcp_tool_result(res)
            return {
                'ok': True,
                'text': text or '(Tool executed with empty output)',
                'error': None,
                'server_name': srv.get('name') or server_id,
            }
        except Exception as exc:
            return {
                'ok': False,
                'text': '',
                'error': str(exc)[:300],
                'server_name': srv.get('name') or server_id,
            }


mcp_manager = MCPManager()
