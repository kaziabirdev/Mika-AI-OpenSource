"""Multi-turn podcast audio stitching, MP3/WAV encoding, and safe file serving."""

import os
import re
import shutil
import subprocess
import tempfile
import uuid
import wave
from typing import Dict, List, Optional, Tuple

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PODCASTS_DIR = os.path.join(_BACKEND_DIR, 'generated_outputs', 'podcasts')
_SAFE_AUDIO_RE = re.compile(r'^[A-Za-z0-9._-]+$')
_ALLOWED_EXTS = frozenset({'.mp3', '.wav'})


def sanitize_podcast_filename(filename: str) -> str:
    """Strictly sanitize podcast audio filenames against path traversal."""
    raw = str(filename or '').strip()
    if not raw or '/' in raw or '\\' in raw or '..' in raw or '\x00' in raw:
        raise ValueError(f'Invalid podcast filename: {filename}')
    clean = os.path.basename(raw)
    _, ext = os.path.splitext(clean)
    if not clean or clean in ('.', '..') or not _SAFE_AUDIO_RE.match(clean) or ext.lower() not in _ALLOWED_EXTS:
        raise ValueError(f'Invalid podcast filename: {filename}')
    return clean


def stitch_dialogue_audio(
    turn_wav_paths: List[str],
    output_dir: Optional[str] = None,
    pause_ms: int = 320,
) -> Tuple[str, str, float]:
    """
    Concatenate per-turn WAV clips with natural silence pauses, encode to MP3 via ffmpeg
    when available (or WAV fallback), and return (filename, audio_format, duration_sec).
    """
    if not turn_wav_paths:
        raise ValueError('No dialogue audio clips to stitch.')

    target_dir = output_dir or PODCASTS_DIR
    os.makedirs(target_dir, exist_ok=True)

    tmp_dir = tempfile.mkdtemp(prefix='mika_pod_mix_')
    stitched_wav = os.path.join(tmp_dir, 'stitched.wav')
    try:
        sample_rate = 16000
        sampwidth = 2
        nchannels = 1

        with wave.open(turn_wav_paths[0], 'rb') as wf0:
            sample_rate = wf0.getframerate() or 16000
            sampwidth = wf0.getsampwidth() or 2
            nchannels = wf0.getnchannels() or 1

        silence_frames = b'\x00' * int(sample_rate * (max(100, int(pause_ms)) / 1000.0)) * sampwidth * nchannels
        total_frames = 0

        with wave.open(stitched_wav, 'wb') as out_wf:
            out_wf.setnchannels(nchannels)
            out_wf.setsampwidth(sampwidth)
            out_wf.setframerate(sample_rate)

            for idx, wav_path in enumerate(turn_wav_paths):
                if not os.path.isfile(wav_path):
                    continue
                with wave.open(wav_path, 'rb') as in_wf:
                    raw = in_wf.readframes(in_wf.getnframes())
                    out_wf.writeframes(raw)
                    total_frames += in_wf.getnframes()
                if idx < len(turn_wav_paths) - 1:
                    out_wf.writeframes(silence_frames)
                    total_frames += len(silence_frames) // (sampwidth * nchannels)

        duration_sec = round(total_frames / float(sample_rate or 16000), 2)
        base_id = f'pod_{uuid.uuid4().hex[:12]}'
        ffmpeg_bin = shutil.which('ffmpeg')

        if ffmpeg_bin:
            mp3_name = sanitize_podcast_filename(f'{base_id}.mp3')
            mp3_path = os.path.join(target_dir, mp3_name)
            proc = subprocess.run(
                [ffmpeg_bin, '-y', '-i', stitched_wav, '-codec:a', 'libmp3lame', '-b:a', '128k', mp3_path],
                stdin=subprocess.DEVNULL,
                capture_output=True,
                timeout=120,
            )
            if proc.returncode == 0 and os.path.isfile(mp3_path) and os.path.getsize(mp3_path) > 0:
                return mp3_name, 'mp3', duration_sec

        wav_name = sanitize_podcast_filename(f'{base_id}.wav')
        wav_dest = os.path.join(target_dir, wav_name)
        shutil.copy2(stitched_wav, wav_dest)
        return wav_name, 'wav', duration_sec
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
