"""Low-level Chrome DevTools Protocol (CDP) WebSocket client and port helper."""

import base64
import json
import os
import socket
import struct
import time
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(('127.0.0.1', 0))
        return int(s.getsockname()[1])


class _CDPWebSocket:
    """Minimal dependency-free RFC 6455 WebSocket client for localhost CDP."""

    def __init__(self, ws_url: str, timeout: float = 10.0) -> None:
        parsed = urlparse(ws_url)
        host = parsed.hostname or '127.0.0.1'
        port = parsed.port or 80
        path = parsed.path or '/'
        if parsed.query:
            path = f"{path}?{parsed.query}"

        self._sock = socket.create_connection((host, port), timeout=timeout)
        self._sock.settimeout(timeout)
        self._buffer = bytearray()
        self._next_id = 1

        ws_key = base64.b64encode(os.urandom(16)).decode('ascii')
        req = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {host}:{port}\r\n"
            f"Upgrade: websocket\r\n"
            f"Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {ws_key}\r\n"
            f"Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self._sock.sendall(req.encode('ascii'))

        while b'\r\n\r\n' not in self._buffer:
            chunk = self._sock.recv(4096)
            if not chunk:
                raise ConnectionError("CDP WebSocket handshake closed unexpectedly")
            self._buffer.extend(chunk)

        header_end = self._buffer.index(b'\r\n\r\n') + 4
        header_bytes = bytes(self._buffer[:header_end])
        del self._buffer[:header_end]

        header_text = header_bytes.decode('latin-1', errors='replace')
        status_line = header_text.splitlines()[0] if header_text else ''
        if '101' not in status_line:
            raise ConnectionError(f"CDP WebSocket upgrade failed: {status_line}")

    def close(self) -> None:
        try:
            self._sock.close()
        except Exception:
            pass

    def _recv_exact(self, n: int) -> bytes:
        while len(self._buffer) < n:
            chunk = self._sock.recv(max(4096, n - len(self._buffer)))
            if not chunk:
                raise ConnectionError("CDP WebSocket connection closed")
            self._buffer.extend(chunk)
        data = bytes(self._buffer[:n])
        del self._buffer[:n]
        return data

    def _send_frame(self, opcode: int, payload: bytes) -> None:
        mask_key = os.urandom(4)
        length = len(payload)
        header = bytearray([0x80 | (opcode & 0x0F)])
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack('!H', length))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack('!Q', length))
        header.extend(mask_key)

        masked = bytes(b ^ mask_key[i % 4] for i, b in enumerate(payload))
        self._sock.sendall(bytes(header) + masked)

    def _recv_message(self) -> str:
        fragments: List[bytes] = []
        while True:
            b1, b2 = self._recv_exact(2)
            fin = bool(b1 & 0x80)
            opcode = b1 & 0x0F
            masked = bool(b2 & 0x80)
            length = b2 & 0x7F

            if length == 126:
                length = struct.unpack('!H', self._recv_exact(2))[0]
            elif length == 127:
                length = struct.unpack('!Q', self._recv_exact(8))[0]

            mask_key = self._recv_exact(4) if masked else b''
            payload = self._recv_exact(length) if length > 0 else b''
            if masked:
                payload = bytes(b ^ mask_key[i % 4] for i, b in enumerate(payload))

            if opcode == 0x8:  # Close
                raise ConnectionError("CDP WebSocket closed by server")
            if opcode == 0x9:  # Ping
                self._send_frame(0xA, payload)
                continue
            if opcode == 0xA:  # Pong
                continue

            fragments.append(payload)
            if fin:
                return b''.join(fragments).decode('utf-8', errors='replace')

    def call(
        self,
        method: str,
        params: Optional[Dict[str, Any]] = None,
        session_id: Optional[str] = None,
        timeout: float = 10.0,
    ) -> Dict[str, Any]:
        msg_id = self._next_id
        self._next_id += 1
        req: Dict[str, Any] = {'id': msg_id, 'method': method}
        if params is not None:
            req['params'] = params
        if session_id:
            req['sessionId'] = session_id

        self._sock.settimeout(timeout)
        self._send_frame(0x1, json.dumps(req).encode('utf-8'))

        deadline = time.monotonic() + timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError(f"CDP call '{method}' timed out")
            self._sock.settimeout(remaining)
            raw = self._recv_message()
            try:
                msg = json.loads(raw)
            except ValueError:
                continue
            if msg.get('id') == msg_id:
                if 'error' in msg:
                    err = msg['error']
                    detail = err.get('message') if isinstance(err, dict) else str(err)
                    raise RuntimeError(f"CDP {method} failed: {detail}")
                return msg.get('result') or {}
