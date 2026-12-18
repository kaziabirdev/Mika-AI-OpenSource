"""100% Offline Audio & Meeting Note Taker package."""

from .audio_prep import (
    ALLOWED_AUDIO_EXTENSIONS,
    MAX_AUDIO_FILE_BYTES,
    sanitize_audio_filename,
    validate_audio_upload,
    get_audio_duration,
    managed_audio_prep,
)
from .transcriber import (
    WhisperNotInstalledError,
    detect_whisper_backend,
    transcribe_audio,
)
from .note_synthesizer import (
    build_deterministic_notes,
    synthesize_meeting_notes,
)
from .notes_store import AudioNotesStore

__all__ = [
    'ALLOWED_AUDIO_EXTENSIONS',
    'MAX_AUDIO_FILE_BYTES',
    'sanitize_audio_filename',
    'validate_audio_upload',
    'get_audio_duration',
    'managed_audio_prep',
    'WhisperNotInstalledError',
    'detect_whisper_backend',
    'transcribe_audio',
    'build_deterministic_notes',
    'synthesize_meeting_notes',
    'AudioNotesStore',
]
