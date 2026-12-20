"""Hardcoded allowlist catalog and safe path resolution for offline engines."""

import os
from typing import Any, Dict, List, Optional

ENGINE_CATALOG: List[Dict[str, Any]] = [
    {
        'id': 'whisper_tiny',
        'name': 'Whisper Tiny (STT)',
        'group': 'stt',
        'group_label': 'Speech-to-Text · Whisper',
        'estimated_mb': 75,
        'packages': ['faster-whisper'],
        'import_names': ['faster_whisper'],
        'model_size': 'tiny',
        'used_by': ['audio_notes', 'video_studio'],
        'description': 'Fastest offline speech-to-text model for quick drafts and short clips.',
    },
    {
        'id': 'whisper_base',
        'name': 'Whisper Base (STT · Recommended)',
        'group': 'stt',
        'group_label': 'Speech-to-Text · Whisper',
        'estimated_mb': 145,
        'packages': ['faster-whisper'],
        'import_names': ['faster_whisper'],
        'model_size': 'base',
        'used_by': ['audio_notes', 'video_studio'],
        'description': 'Recommended CPU balance of speed and accuracy for Meeting Notes & Subtitles.',
    },
    {
        'id': 'whisper_small',
        'name': 'Whisper Small (STT · High Accuracy)',
        'group': 'stt',
        'group_label': 'Speech-to-Text · Whisper',
        'estimated_mb': 465,
        'packages': ['faster-whisper'],
        'import_names': ['faster_whisper'],
        'model_size': 'small',
        'used_by': ['audio_notes', 'video_studio'],
        'description': 'Higher accuracy multilingual offline transcription for complex audio.',
    },
    {
        'id': 'kokoro_tts',
        'name': 'Kokoro-82M Neural Voice (TTS)',
        'group': 'tts',
        'group_label': 'Neural Voice · Kokoro-82M',
        'estimated_mb': 320,
        'packages': ['kokoro', 'soundfile'],
        'import_names': ['kokoro', 'soundfile'],
        'model_size': 'kokoro-82m',
        'used_by': ['podcast_studio', 'video_studio'],
        'description': 'Natural CPU-friendly offline neural speech for AI Podcasts & Auto-Dubbing.',
    },
    {
        'id': 'rapid_ocr',
        'name': 'RapidOCR Offline Vision (OCR)',
        'group': 'ocr',
        'group_label': 'Offline Vision · RapidOCR',
        'estimated_mb': 15,
        'packages': ['rapidocr-onnxruntime'],
        'import_names': ['rapidocr_onnxruntime'],
        'model_size': 'rapidocr',
        'used_by': ['doc_parser', 'screen_vision'],
        'description': 'Lightweight offline ONNX OCR for scanned PDFs, images, and Screen Vision.',
    },
]

_CATALOG_BY_ID: Dict[str, Dict[str, Any]] = {item['id']: item for item in ENGINE_CATALOG}
_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def get_catalog_entry(engine_id: str) -> Optional[Dict[str, Any]]:
    """Return a copy of the allowlisted engine catalog entry, or None if unknown."""
    entry = _CATALOG_BY_ID.get(str(engine_id or '').strip())
    if not entry:
        return None
    return {
        **entry,
        'packages': list(entry['packages']),
        'import_names': list(entry['import_names']),
        'used_by': list(entry['used_by']),
    }


def get_engines_base_dir() -> str:
    """Resolve the root directory for downloaded offline engine weights."""
    override = os.environ.get('MIKA_ENGINES_DIR', '').strip()
    if override:
        return os.path.abspath(override)
    from core.paths import get_engines_dir
    return str(get_engines_dir(ensure=False))


def get_engine_dir(engine_id: str) -> str:
    """Return the strictly allowlisted storage directory for a given engine_id."""
    entry = get_catalog_entry(engine_id)
    if not entry:
        raise ValueError(f'Unknown or disallowed engine_id: {engine_id}')
    base_dir = get_engines_base_dir()
    target = os.path.abspath(os.path.join(base_dir, entry['id']))
    # Defense in depth against path traversal
    if os.path.commonpath([base_dir, target]) != base_dir:
        raise ValueError(f'Invalid storage path for engine_id: {engine_id}')
    return target
