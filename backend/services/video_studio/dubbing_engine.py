"""Offline Auto-Dubbing engine reusing Mika AI's Kokoro-82M / local TTS engine."""

import os
import shutil
import subprocess
import sys

_CREATE_NO_WINDOW = 0x08000000 if sys.platform == 'win32' else 0
import tempfile
import uuid
import wave
from typing import Any, Callable, Dict, List, Optional

from services.podcast.tts_engine import synthesize_turn_wav

_VIDEO_EXTS = frozenset({'.mp4', '.mkv', '.mov', '.webm', '.avi'})


def translate_segments(
    segments: List[Dict[str, Any]],
    target_language: str = 'en',
    llm_fn: Optional[Callable[[List[Dict[str, str]]], str]] = None,
) -> List[Dict[str, Any]]:
    """Translate/adapt subtitle segments when llm_fn is provided; deterministic pass-through otherwise."""
    lang = str(target_language or 'en').strip().lower()
    if llm_fn is None or lang in ('', 'en', 'auto'):
        return list(segments)

    adapted: List[Dict[str, Any]] = []
    for seg in segments:
        txt = str(seg.get('text') or '').strip()
        if not txt:
            continue
        try:
            out = llm_fn([
                {'role': 'system', 'content': f'Translate concisely to {target_language}. Return ONLY the translated line.'},
                {'role': 'user', 'content': txt},
            ])
            clean_out = str(out or '').strip() or txt
        except Exception:
            clean_out = txt
        adapted.append({**seg, 'text': clean_out})
    return adapted


def _stitch_timeline_wav(clip_entries: List[Dict[str, Any]], out_wav_path: str) -> None:
    """Place each dubbed segment WAV at its timeline start offset with silence padding."""
    if not clip_entries:
        raise ValueError('No dubbed clips to stitch.')

    with wave.open(clip_entries[0]['path'], 'rb') as wf0:
        sample_rate = wf0.getframerate() or 16000
        sampwidth = wf0.getsampwidth() or 2
        nchannels = wf0.getnchannels() or 1

    bytes_per_sec = sample_rate * sampwidth * nchannels
    cursor_frames = 0

    with wave.open(out_wav_path, 'wb') as out_wf:
        out_wf.setnchannels(nchannels)
        out_wf.setsampwidth(sampwidth)
        out_wf.setframerate(sample_rate)

        for entry in clip_entries:
            target_frame = int(max(0.0, float(entry['start'])) * sample_rate)
            if target_frame > cursor_frames:
                gap_frames = target_frame - cursor_frames
                out_wf.writeframes(b'\x00' * (gap_frames * sampwidth * nchannels))
                cursor_frames += gap_frames

            with wave.open(entry['path'], 'rb') as in_wf:
                raw = in_wf.readframes(in_wf.getnframes())
                out_wf.writeframes(raw)
                cursor_frames += len(raw) // (bytes_per_sec // sample_rate or (sampwidth * nchannels))


def synthesize_and_mux_dubbing(
    segments: List[Dict[str, Any]],
    output_dir: str,
    source_media_path: Optional[str] = None,
    target_language: str = 'en',
    voice: str = 'host_a',
    llm_fn: Optional[Callable[[List[Dict[str, str]]], str]] = None,
    tts_fn: Optional[Callable[[str, str, str], str]] = None,
) -> Dict[str, Any]:
    """Synthesize timeline-aligned dubbed audio and mux onto video when ffmpeg is available."""
    os.makedirs(output_dir, exist_ok=True)
    dub_segments = translate_segments(segments, target_language=target_language, llm_fn=llm_fn)
    if not dub_segments:
        raise ValueError('No subtitle segments available for dubbing.')

    tmp_dir = tempfile.mkdtemp(prefix='mika_dub_')
    used_engine = 'tone_fallback'
    try:
        clips: List[Dict[str, Any]] = []
        for idx, seg in enumerate(dub_segments):
            clip_path = os.path.join(tmp_dir, f'seg_{idx:04d}.wav')
            used_engine = synthesize_turn_wav(
                text=seg['text'],
                speaker=voice,
                out_wav_path=clip_path,
                tts_fn=tts_fn,
            )
            clips.append({'start': seg['start'], 'path': clip_path})

        timeline_wav = os.path.join(tmp_dir, 'dub_timeline.wav')
        _stitch_timeline_wav(clips, timeline_wav)

        base_id = f'vs_{uuid.uuid4().hex[:12]}'
        ffmpeg_bin = shutil.which('ffmpeg')
        src_ext = os.path.splitext(source_media_path or '')[1].lower()

        if ffmpeg_bin and source_media_path and os.path.isfile(source_media_path) and src_ext in _VIDEO_EXTS:
            out_mp4 = f'{base_id}_dub.mp4'
            dest_mp4 = os.path.join(output_dir, out_mp4)
            proc = subprocess.run(
                [
                    ffmpeg_bin, '-y',
                    '-i', source_media_path,
                    '-i', timeline_wav,
                    '-map', '0:v:0', '-map', '1:a:0',
                    '-c:v', 'copy', '-c:a', 'aac', '-shortest',
                    dest_mp4,
                ],
                stdin=subprocess.DEVNULL,
                capture_output=True,
                timeout=180,
                creationflags=_CREATE_NO_WINDOW,
            )
            if proc.returncode == 0 and os.path.isfile(dest_mp4) and os.path.getsize(dest_mp4) > 0:
                return {'dubbed_filename': out_mp4, 'dubbed_format': 'mp4', 'tts_engine': used_engine}

        if ffmpeg_bin:
            out_mp3 = f'{base_id}_dub.mp3'
            dest_mp3 = os.path.join(output_dir, out_mp3)
            proc = subprocess.run(
                [ffmpeg_bin, '-y', '-i', timeline_wav, '-codec:a', 'libmp3lame', '-b:a', '128k', dest_mp3],
                stdin=subprocess.DEVNULL,
                capture_output=True,
                timeout=120,
                creationflags=_CREATE_NO_WINDOW,
            )
            if proc.returncode == 0 and os.path.isfile(dest_mp3) and os.path.getsize(dest_mp3) > 0:
                return {'dubbed_filename': out_mp3, 'dubbed_format': 'mp3', 'tts_engine': used_engine}

        out_wav = f'{base_id}_dub.wav'
        shutil.copy2(timeline_wav, os.path.join(output_dir, out_wav))
        return {'dubbed_filename': out_wav, 'dubbed_format': 'wav', 'tts_engine': used_engine}
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
