"""Facade for Privacy-First On-Demand Screen Vision & Local OCR."""

import time
from typing import Any, Callable, Dict, List, Optional

from services.doc_parser.ocr_engine import get_ocr_status
from services.screen_vision.analyzer import (
    detect_screen_signals,
    run_screen_ocr,
    validate_and_inspect_image,
)
from services.screen_vision.capture import (
    DesktopCaptureUnavailableError,
    SCREEN_CAPTURES_DIR,
    capture_desktop_frame,
    detect_capture_backends,
    sanitize_capture_filename,
    save_capture_image,
)
from services.screen_vision.capture_store import ScreenVisionStore


class ScreenVisionService:
    """Coordinates on-demand screen capture, local OCR, signal detection, and FTS5 storage."""

    def __init__(
        self,
        db_path: Optional[str] = None,
        captures_dir: Optional[str] = None,
    ) -> None:
        self.store = ScreenVisionStore(db_path=db_path)
        self.captures_dir = captures_dir or SCREEN_CAPTURES_DIR

    def get_status(self) -> Dict[str, Any]:
        backends = detect_capture_backends()
        ocr = get_ocr_status()
        return {
            'desktop_capture_ready': len(backends) > 0,
            'capture_backends': backends,
            'ocr_engine': ocr.get('engine', 'unavailable'),
            'ocr_ready': bool(ocr.get('available')),
            'ocr_hint': ocr.get('hint', ''),
            'captures_count': self.store.count_captures(),
            'privacy_mode': 'on_demand_only',
        }

    def analyze_bytes(
        self,
        raw_bytes: bytes,
        filename: str = 'capture.png',
        source: str = 'upload',
        note: str = '',
        capture_engine: Optional[str] = None,
        ocr_fn: Optional[Callable] = None,
    ) -> Dict[str, Any]:
        t0 = time.monotonic()
        width, height, ext = validate_and_inspect_image(raw_bytes, filename=filename)
        saved_name = save_capture_image(raw_bytes, ext=ext, captures_dir=self.captures_dir)
        ocr_res = run_screen_ocr(raw_bytes, filename=saved_name, ocr_fn=ocr_fn)
        ocr_text = str(ocr_res.get('text') or '').strip()
        signals = detect_screen_signals(ocr_text)
        saved = self.store.save_capture({
            'filename': saved_name,
            'source': source,
            'width': width,
            'height': height,
            'capture_engine': capture_engine or source,
            'ocr_engine': ocr_res.get('ocr_engine') or 'unavailable',
            'ocr_text': ocr_text,
            'signals': signals,
            'word_count': len(ocr_text.split()),
            'note': note,
        })
        saved['elapsed_ms'] = int((time.monotonic() - t0) * 1000)
        return saved

    def capture_and_analyze(
        self,
        note: str = '',
        capture_fn: Optional[Callable[[], Any]] = None,
        ocr_fn: Optional[Callable] = None,
    ) -> Dict[str, Any]:
        cap = capture_desktop_frame(capture_fn=capture_fn)
        return self.analyze_bytes(
            raw_bytes=cap['bytes'],
            filename='desktop_capture.png',
            source='desktop',
            note=note,
            capture_engine=cap.get('capture_engine') or 'desktop',
            ocr_fn=ocr_fn,
        )

    def list_captures(self, q: Optional[str] = None, limit: int = 25) -> List[Dict[str, Any]]:
        return self.store.list_captures(q=q, limit=limit)

    def get_capture(self, capture_id: str) -> Optional[Dict[str, Any]]:
        return self.store.get_capture(capture_id)

    def delete_capture(self, capture_id: str) -> bool:
        return self.store.delete_capture(capture_id, captures_dir=self.captures_dir)

    def clear_captures(self) -> int:
        return self.store.clear_all_captures(captures_dir=self.captures_dir)


screen_vision_service = ScreenVisionService()


def get_screen_vision_status() -> Dict[str, Any]:
    return screen_vision_service.get_status()


def capture_and_analyze_screen(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return screen_vision_service.capture_and_analyze(*args, **kwargs)


def analyze_screen_bytes(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return screen_vision_service.analyze_bytes(*args, **kwargs)


def list_screen_captures(q: Optional[str] = None, limit: int = 25) -> List[Dict[str, Any]]:
    return screen_vision_service.list_captures(q=q, limit=limit)


def get_screen_capture(capture_id: str) -> Optional[Dict[str, Any]]:
    return screen_vision_service.get_capture(capture_id)


def delete_screen_capture(capture_id: str) -> bool:
    return screen_vision_service.delete_capture(capture_id)


def clear_screen_captures() -> int:
    return screen_vision_service.clear_captures()


__all__ = [
    'DesktopCaptureUnavailableError',
    'SCREEN_CAPTURES_DIR',
    'ScreenVisionService',
    'screen_vision_service',
    'get_screen_vision_status',
    'capture_and_analyze_screen',
    'analyze_screen_bytes',
    'list_screen_captures',
    'get_screen_capture',
    'delete_screen_capture',
    'clear_screen_captures',
    'detect_screen_signals',
    'sanitize_capture_filename',
]
