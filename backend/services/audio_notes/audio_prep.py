"""Audio upload validation, filename sanitization, and ffmpeg 16kHz mono WAV prep."""

from contextlib import contextmanager
import os
import re
import shutil
import subprocess
import sys

_CREATE_NO_WINDOW = 0x08000000 if sys.platform == 'win32' else 0
import tempfile
import wave
from typing import Iterator, Optional, Tuple

ALLOWED_AUDIO_EXTENSIONS = frozenset({
    '.wav', '.mp3', '.m4a', '.webm', '.ogg', '.flac', '.mp4'
})
MAX_AUDIO_FILE_BYTES = 100 * 1024 * 1024  # 100 MB
_SAFE_NAME_RE = re.compile(r'^[A-Za-z0-9._ -]+$')


def sanitize_audio_filename(filename: str) -> str:
    """Strictly sanitize an uploaded filename against path traversal."""
    raw = str(filename or '').strip()
    if not raw or '/' in raw or '\\' in raw or '..' in raw or '\x00' in raw:
        raise ValueError(f'Invalid audio filename: {filename}')
    clean = os.path.basename(raw)
    if not clean or clean in ('.', '..') or not _SAFE_NAME_RE.match(clean):
        raise ValueError(f'Invalid audio filename: {filename}')
    return clean


def validate_audio_upload(filename: str, size_bytes: Optional[int] = None) -> Tuple[str, str]:
    """Validate filename extension and optional byte size; returns (clean_name, ext)."""
    clean_name = sanitize_audio_filename(filename)
    _, ext = os.path.splitext(clean_name)
    ext_lower = ext.lower()
    if ext_lower not in ALLOWED_AUDIO_EXTENSIONS:
        allowed_str = ', '.join(sorted(ALLOWED_AUDIO_EXTENSIONS))
        raise ValueError(f'Unsupported audio format "{ext_lower or "unknown"}". Allowed: {allowed_str}')
    if size_bytes is not None:
        if size_bytes <= 0:
            raise ValueError('Uploaded audio file is empty.')
        if size_bytes > MAX_AUDIO_FILE_BYTES:
            raise ValueError('Audio file exceeds the 100 MB limit.')
    return clean_name, ext_lower


def is_ffmpeg_available() -> bool:
    return shutil.which('ffmpeg') is not None


def _probe_wav_duration(path: str) -> float:
    try:
        with wave.open(path, 'rb') as wf:
            frames = wf.getnframes()
            rate = wf.getframerate()
            if rate > 0:
                return round(frames / float(rate), 2)
    except Exception:
        pass
    return 0.0


def get_audio_duration(path: str) -> float:
    """Extract duration in seconds using ffprobe when available, or wave fallback."""
    if not path or not os.path.exists(path):
        return 0.0
    ffprobe = shutil.which('ffprobe')
    if ffprobe:
        try:
            proc = subprocess.run(
                [
                    ffprobe, '-v', 'error',
                    '-show_entries', 'format=duration',
                    '-of', 'default=noprint_wrappers=1:nokey=1',
                    path,
                ],
                stdin=subprocess.DEVNULL,
                capture_output=True,
                text=True,
                timeout=15,
                creationflags=_CREATE_NO_WINDOW,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                val = float(proc.stdout.strip())
                if val >= 0:
                    return round(val, 2)
        except Exception:
            pass
    if path.lower().endswith('.wav'):
        return _probe_wav_duration(path)
    return 0.0


@contextmanager
def managed_audio_prep(input_path: str) -> Iterator[Tuple[str, float]]:
    """
    Convert input audio to 16 kHz mono WAV in a managed temporary directory when ffmpeg
    is available, yielding (prepared_path, duration_sec) and cleaning up afterwards.
    """
    if not input_path or not os.path.exists(input_path):
        raise FileNotFoundError(f'Audio file not found: {input_path}')
    size_bytes = os.path.getsize(input_path)
    if size_bytes <= 0:
        raise ValueError('Audio file is empty.')
    if size_bytes > MAX_AUDIO_FILE_BYTES:
        raise ValueError('Audio file exceeds the 100 MB limit.')

    duration_sec = get_audio_duration(input_path)
    ffmpeg_bin = shutil.which('ffmpeg')
    if not ffmpeg_bin:
        yield input_path, duration_sec
        return

    tmp_dir = tempfile.mkdtemp(prefix='mika_audio_prep_')
    out_wav = os.path.join(tmp_dir, 'normalized_16k.wav')
    try:
        proc = subprocess.run(
            [
                ffmpeg_bin, '-y', '-i', input_path,
                '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le',
                out_wav,
            ],
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=120,
            creationflags=_CREATE_NO_WINDOW,
        )
        if proc.returncode == 0 and os.path.exists(out_wav) and os.path.getsize(out_wav) > 0:
            if duration_sec <= 0.0:
                duration_sec = _probe_wav_duration(out_wav)
            yield out_wav, duration_sec
        else:
            yield input_path, duration_sec
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
