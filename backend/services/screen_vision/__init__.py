"""Privacy-First On-Demand Screen Vision & Local OCR package."""

from .capture import (
    DesktopCaptureUnavailableError,
    MAX_STORED_CAPTURES,
    SCREEN_CAPTURES_DIR,
    capture_desktop_frame,
    detect_capture_backends,
    sanitize_capture_filename,
    save_capture_image,
)
from .analyzer import (
    ALLOWED_SCREEN_EXTENSIONS,
    MAX_SCREEN_IMAGE_BYTES,
    detect_screen_signals,
    run_screen_ocr,
    validate_and_inspect_image,
)
from .capture_store import ScreenVisionStore

__all__ = [
    'DesktopCaptureUnavailableError',
    'MAX_STORED_CAPTURES',
    'SCREEN_CAPTURES_DIR',
    'capture_desktop_frame',
    'detect_capture_backends',
    'sanitize_capture_filename',
    'save_capture_image',
    'ALLOWED_SCREEN_EXTENSIONS',
    'MAX_SCREEN_IMAGE_BYTES',
    'detect_screen_signals',
    'run_screen_ocr',
    'validate_and_inspect_image',
    'ScreenVisionStore',
]
