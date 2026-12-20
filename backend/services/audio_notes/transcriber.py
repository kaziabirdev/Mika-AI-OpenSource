"""Local multi-backend Whisper transcription engine (100% offline, zero cloud audio)."""

import importlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys

_CREATE_NO_WINDOW = 0x08000000 if sys.platform == 'win32' else 0
import tempfile
import threading
from typing import Any, Callable, Dict, List, Optional

_MODEL_LOCK = threading.Lock()
_CACHED_FASTER_MODEL: Optional[Any] = None
_CACHED_FASTER_SIZE: Optional[str] = None
_CACHED_OAI_MODEL: Optional[Any] = None
_CACHED_OAI_SIZE: Optional[str] = None


class WhisperNotInstalledError(RuntimeError):
    """Raised when no local Whisper runtime is installed on the machine."""


def detect_whisper_backend() -> Optional[str]:
    """Detect available local Whisper runtime in priority order."""
    importlib.invalidate_caches()
    if importlib.util.find_spec('faster_whisper') is not None:
        return 'faster_whisper'
    if importlib.util.find_spec('whisper') is not None:
        return 'openai_whisper'
    if shutil.which('whisper-cli') or shutil.which('whisper'):
        return 'whisper_cpp'
    return None


def _normalize_segments(raw_segments: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    cleaned: List[Dict[str, Any]] = []
    for seg in raw_segments or []:
        text = str(seg.get('text') or '').strip()
        if not text:
            continue
        try:
            start = round(float(seg.get('start', 0.0)), 2)
        except (TypeError, ValueError):
            start = 0.0
        try:
            end = round(float(seg.get('end', start)), 2)
        except (TypeError, ValueError):
            end = start
        cleaned.append({'start': max(0.0, start), 'end': max(start, end), 'text': text})
    return cleaned


def _transcribe_faster_whisper(audio_path: str, language: Optional[str], model_size: str) -> Dict[str, Any]:
    global _CACHED_FASTER_MODEL, _CACHED_FASTER_SIZE
    from faster_whisper import WhisperModel  # type: ignore

    with _MODEL_LOCK:
        if _CACHED_FASTER_MODEL is None or _CACHED_FASTER_SIZE != model_size:
            kwargs_init: Dict[str, Any] = {'device': 'cpu', 'compute_type': 'int8'}
            try:
                from services.engine_manager.catalog import get_engine_dir
                eng_dir = get_engine_dir(f'whisper_{model_size}')
                if os.path.isdir(eng_dir):
                    kwargs_init['download_root'] = eng_dir
            except Exception:
                pass
            _CACHED_FASTER_MODEL = WhisperModel(model_size, **kwargs_init)
            _CACHED_FASTER_SIZE = model_size
        model = _CACHED_FASTER_MODEL

    kwargs: Dict[str, Any] = {'beam_size': 5, 'vad_filter': True}
    if language and language.strip().lower() not in ('', 'auto'):
        kwargs['language'] = language.strip().lower()

    seg_iter, info = model.transcribe(audio_path, **kwargs)
    segments = _normalize_segments([
        {'start': s.start, 'end': s.end, 'text': s.text}
        for s in seg_iter
    ])
    transcript = ' '.join(s['text'] for s in segments).strip()
    detected_lang = str(getattr(info, 'language', '') or language or 'en')
    duration = float(getattr(info, 'duration', 0.0) or 0.0)
    return {
        'segments': segments,
        'transcript': transcript,
        'language': detected_lang,
        'duration_sec': round(duration, 2),
        'engine': f'faster_whisper ({model_size})',
    }


def _transcribe_openai_whisper(audio_path: str, language: Optional[str], model_size: str) -> Dict[str, Any]:
    global _CACHED_OAI_MODEL, _CACHED_OAI_SIZE
    import whisper  # type: ignore

    with _MODEL_LOCK:
        if _CACHED_OAI_MODEL is None or _CACHED_OAI_SIZE != model_size:
            _CACHED_OAI_MODEL = whisper.load_model(model_size)
            _CACHED_OAI_SIZE = model_size
        model = _CACHED_OAI_MODEL

    kwargs: Dict[str, Any] = {'fp16': False}
    if language and language.strip().lower() not in ('', 'auto'):
        kwargs['language'] = language.strip().lower()

    res = model.transcribe(audio_path, **kwargs)
    segments = _normalize_segments(res.get('segments') or [])
    transcript = str(res.get('text') or ' '.join(s['text'] for s in segments)).strip()
    duration = segments[-1]['end'] if segments else 0.0
    return {
        'segments': segments,
        'transcript': transcript,
        'language': str(res.get('language') or language or 'en'),
        'duration_sec': round(float(duration), 2),
        'engine': f'openai_whisper ({model_size})',
    }


def _transcribe_whisper_cpp(audio_path: str, language: Optional[str]) -> Dict[str, Any]:
    cli = shutil.which('whisper-cli') or shutil.which('whisper')
    if not cli:
        raise WhisperNotInstalledError('No local Whisper runtime found. Install with: pip install faster-whisper')

    tmp_dir = tempfile.mkdtemp(prefix='mika_wcpp_')
    try:
        out_prefix = os.path.join(tmp_dir, 'out')
        cmd = [cli, '-f', audio_path, '-oj', '-of', out_prefix]
        if language and language.strip().lower() not in ('', 'auto'):
            cmd.extend(['-l', language.strip().lower()])
        proc = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=300, creationflags=_CREATE_NO_WINDOW)
        if proc.returncode != 0:
            raise RuntimeError(proc.stderr.strip() or f'whisper CLI exited with code {proc.returncode}')

        json_path = f'{out_prefix}.json'
        segments: List[Dict[str, Any]] = []
        transcript = ''
        if os.path.exists(json_path):
            with open(json_path, 'r', encoding='utf-8') as f:
                data = json.load(f)
            raw_items = data.get('transcription') or []
            for item in raw_items:
                offsets = item.get('offsets') or {}
                start = float(offsets.get('from', 0)) / 1000.0
                end = float(offsets.get('to', 0)) / 1000.0
                segments.append({'start': start, 'end': end, 'text': item.get('text') or ''})
            segments = _normalize_segments(segments)
            transcript = ' '.join(s['text'] for s in segments).strip()
        else:
            transcript = (proc.stdout or '').strip()
            if transcript:
                segments = [{'start': 0.0, 'end': 0.0, 'text': transcript}]
        duration = segments[-1]['end'] if segments else 0.0
        return {
            'segments': segments,
            'transcript': transcript,
            'language': language or 'en',
            'duration_sec': round(float(duration), 2),
            'engine': 'whisper_cpp',
        }
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def transcribe_audio(
    audio_path: str,
    language: Optional[str] = None,
    model_size: str = 'base',
    custom_transcriber: Optional[Callable[..., Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    Transcribe local audio into timestamped segments using an injected transcriber
    or the first available local Whisper backend.
    """
    if custom_transcriber is not None:
        res = custom_transcriber(audio_path, language=language)
        segments = _normalize_segments(res.get('segments') or [])
        transcript = str(res.get('transcript') or ' '.join(s['text'] for s in segments)).strip()
        return {
            'segments': segments,
            'transcript': transcript,
            'language': str(res.get('language') or language or 'en'),
            'duration_sec': round(float(res.get('duration_sec') or (segments[-1]['end'] if segments else 0.0)), 2),
            'engine': str(res.get('engine') or 'custom'),
        }

    backend = detect_whisper_backend()
    if backend == 'faster_whisper':
        return _transcribe_faster_whisper(audio_path, language, model_size)
    if backend == 'openai_whisper':
        return _transcribe_openai_whisper(audio_path, language, model_size)
    if backend == 'whisper_cpp':
        return _transcribe_whisper_cpp(audio_path, language)

    raise WhisperNotInstalledError(
        'No local Whisper runtime is installed yet. Install it in backend/venv with: '
        'pip install faster-whisper'
    )
