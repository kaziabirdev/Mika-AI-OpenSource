"""Orchestration pipeline for offline subtitles, chapters, and auto-dubbing."""

import os
import re
import shutil
import subprocess
import tempfile
import uuid
from typing import Any, Callable, Dict, Optional

from services.audio_notes.transcriber import transcribe_audio
from .dubbing_engine import synthesize_and_mux_dubbing
from .studio_store import VideoStudioStore, sanitize_studio_filename
from .subtitle_formatter import (
    build_video_chapters,
    format_srt,
    format_vtt,
    normalize_segments,
)

ALLOWED_MEDIA_EXTENSIONS = frozenset({
    '.mp4', '.mkv', '.mov', '.webm', '.avi', '.mp3', '.wav', '.m4a', '.ogg'
})
MAX_MEDIA_BYTES = 250 * 1024 * 1024  # 250 MB
_SAFE_IN_RE = re.compile(r'^[A-Za-z0-9._ -]+$')


def validate_media_filename(filename: str) -> str:
    raw = str(filename or '').strip()
    if not raw or '/' in raw or '\\' in raw or '..' in raw or '\x00' in raw:
        raise ValueError(f'Invalid media filename: {filename}')
    clean = os.path.basename(raw)
    _, ext = os.path.splitext(clean)
    if not clean or clean in ('.', '..') or not _SAFE_IN_RE.match(clean) or ext.lower() not in ALLOWED_MEDIA_EXTENSIONS:
        raise ValueError(f'Unsupported media format "{ext}".')
    return clean


def process_video_media(
    media_path: str,
    source_filename: str,
    store: VideoStudioStore,
    title: Optional[str] = None,
    language: Optional[str] = None,
    enable_dubbing: bool = False,
    target_language: str = 'en',
    voice: str = 'host_a',
    model_id: Optional[str] = None,
    provider: Optional[str] = None,
    is_cloud: bool = False,
    transcribe_fn: Optional[Callable[..., Dict[str, Any]]] = None,
    tts_fn: Optional[Callable[[str, str, str], str]] = None,
    llm_fn: Optional[Callable[[Any], str]] = None,
) -> Dict[str, Any]:
    clean_name = validate_media_filename(source_filename)
    if not media_path or not os.path.isfile(media_path):
        raise FileNotFoundError(f'Media file not found: {media_path}')
    size_bytes = os.path.getsize(media_path)
    if size_bytes <= 0:
        raise ValueError('Uploaded media file is empty.')
    if size_bytes > MAX_MEDIA_BYTES:
        raise ValueError('Media file exceeds the 250 MB limit.')

    tmp_dir = tempfile.mkdtemp(prefix='mika_vs_prep_')
    try:
        audio_for_whisper = media_path
        ffmpeg_bin = shutil.which('ffmpeg')
        if ffmpeg_bin:
            wav_tmp = os.path.join(tmp_dir, 'audio_16k.wav')
            proc = subprocess.run(
                [ffmpeg_bin, '-y', '-i', media_path, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav_tmp],
                stdin=subprocess.DEVNULL,
                capture_output=True,
                timeout=180,
            )
            if proc.returncode == 0 and os.path.isfile(wav_tmp) and os.path.getsize(wav_tmp) > 0:
                audio_for_whisper = wav_tmp

        tx = transcribe_audio(
            audio_for_whisper,
            language=language,
            custom_transcriber=transcribe_fn,
        )
        segments = normalize_segments(tx.get('segments') or [])
        transcript = str(tx.get('transcript') or ' '.join(s['text'] for s in segments)).strip()
        duration_sec = float(tx.get('duration_sec') or (segments[-1]['end'] if segments else 0.0))

        os.makedirs(store.output_dir, exist_ok=True)
        base_id = f'vs_{uuid.uuid4().hex[:12]}'
        srt_name = sanitize_studio_filename(f'{base_id}.srt')
        vtt_name = sanitize_studio_filename(f'{base_id}.vtt')
        with open(os.path.join(store.output_dir, srt_name), 'w', encoding='utf-8') as f:
            f.write(format_srt(segments))
        with open(os.path.join(store.output_dir, vtt_name), 'w', encoding='utf-8') as f:
            f.write(format_vtt(segments))

        chap_res = build_video_chapters(
            segments=segments,
            transcript=transcript,
            model_id=model_id,
            provider=provider,
            is_cloud=is_cloud,
            llm_fn=llm_fn,
        )

        dub_filename = None
        dub_format = None
        tts_engine = None
        if enable_dubbing and segments:
            dub = synthesize_and_mux_dubbing(
                segments=segments,
                output_dir=store.output_dir,
                source_media_path=media_path,
                target_language=target_language,
                voice=voice,
                llm_fn=llm_fn,
                tts_fn=tts_fn,
            )
            dub_filename = dub['dubbed_filename']
            dub_format = dub['dubbed_format']
            tts_engine = dub['tts_engine']

        resolved_title = str(title or os.path.splitext(clean_name)[0] or 'Video Studio Job').strip()[:120]
        return store.save_job({
            'title': resolved_title,
            'source_filename': clean_name,
            'duration_sec': round(duration_sec, 2),
            'language': tx.get('language') or language or 'en',
            'target_language': target_language,
            'transcript': transcript,
            'segments': segments,
            'summary': chap_res['summary'],
            'chapters': chap_res['chapters'],
            'srt_filename': srt_name,
            'vtt_filename': vtt_name,
            'dubbed_filename': dub_filename,
            'dubbed_format': dub_format,
            'whisper_engine': tx.get('engine') or 'unknown',
            'tts_engine': tts_engine,
        })
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
