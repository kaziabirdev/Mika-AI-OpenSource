"""100% Offline CPU-friendly Neural TTS synthesizer (Kokoro-82M + local fallbacks)."""

import importlib
import importlib.util
import math
import shutil
import struct
import subprocess
import threading
import wave
from typing import Any, Callable, Optional

_KOKORO_LOCK = threading.Lock()
_KOKORO_PIPELINE: Optional[Any] = None

VOICE_MAP = {
    'host_a': 'af_heart',
    'host_b': 'am_michael',
}


def detect_tts_backend() -> str:
    """Detect available offline TTS backend in priority order."""
    importlib.invalidate_caches()
    if importlib.util.find_spec('kokoro') is not None:
        return 'kokoro'
    if importlib.util.find_spec('kokoro_onnx') is not None:
        return 'kokoro_onnx'
    if shutil.which('piper'):
        return 'piper'
    if shutil.which('espeak-ng'):
        return 'espeak_ng'
    return 'tone_fallback'


def get_tts_install_hint() -> Optional[str]:
    backend = detect_tts_backend()
    if backend in ('kokoro', 'kokoro_onnx'):
        return None
    return 'pip install kokoro soundfile'


def _write_tone_fallback_wav(text: str, speaker: str, out_wav_path: str) -> str:
    """Synthesize a clean, valid 16 kHz mono PCM WAV fallback clip using stdlib wave."""
    sample_rate = 16000
    duration_sec = min(1.8, max(0.55, len(str(text or '')) * 0.012))
    num_samples = int(sample_rate * duration_sec)
    freq = 392.0 if speaker == 'host_a' else 293.66
    amp = 6500

    frames = bytearray()
    for i in range(num_samples):
        t = i / float(sample_rate)
        env = min(1.0, i / 400.0) * min(1.0, (num_samples - i) / 400.0)
        val = int(amp * env * math.sin(2.0 * math.pi * freq * t))
        frames.extend(struct.pack('<h', val))

    with wave.open(out_wav_path, 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(bytes(frames))
    return 'tone_fallback'


def _synthesize_kokoro(text: str, speaker: str, out_wav_path: str) -> str:
    global _KOKORO_PIPELINE
    from kokoro import KPipeline  # type: ignore
    import numpy as np  # type: ignore

    with _KOKORO_LOCK:
        if _KOKORO_PIPELINE is None:
            _KOKORO_PIPELINE = KPipeline(lang_code='a')
        pipe = _KOKORO_PIPELINE

    voice = VOICE_MAP.get(speaker, 'af_heart')
    chunks = []
    for _gs, _ps, audio in pipe(text, voice=voice, speed=1.0):
        if audio is not None:
            chunks.append(np.asarray(audio, dtype=np.float32))
    if not chunks:
        return _write_tone_fallback_wav(text, speaker, out_wav_path)

    merged = np.concatenate(chunks)
    pcm = np.clip(merged * 32767.0, -32768, 32767).astype('<i2')
    with wave.open(out_wav_path, 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(24000)
        wf.writeframes(pcm.tobytes())
    return 'kokoro'


def _synthesize_espeak(text: str, speaker: str, out_wav_path: str) -> str:
    bin_path = shutil.which('espeak-ng')
    if not bin_path:
        return _write_tone_fallback_wav(text, speaker, out_wav_path)
    voice = 'en-us+f3' if speaker == 'host_a' else 'en-us+m3'
    proc = subprocess.run(
        [bin_path, '-v', voice, '-w', out_wav_path, text],
        stdin=subprocess.DEVNULL,
        capture_output=True,
        timeout=30,
    )
    if proc.returncode == 0:
        return 'espeak_ng'
    return _write_tone_fallback_wav(text, speaker, out_wav_path)


def synthesize_turn_wav(
    text: str,
    speaker: str,
    out_wav_path: str,
    tts_fn: Optional[Callable[[str, str, str], str]] = None,
) -> str:
    """Synthesize a single dialogue turn to WAV, returning the TTS engine name used."""
    if tts_fn is not None:
        return str(tts_fn(text, speaker, out_wav_path) or 'custom')

    backend = detect_tts_backend()
    try:
        if backend == 'kokoro':
            return _synthesize_kokoro(text, speaker, out_wav_path)
        if backend == 'espeak_ng':
            return _synthesize_espeak(text, speaker, out_wav_path)
    except Exception:
        pass
    return _write_tone_fallback_wav(text, speaker, out_wav_path)
