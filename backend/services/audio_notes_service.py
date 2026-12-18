"""Facade for 100% Offline Audio Transcription & Structured Meeting Notes."""

from typing import Any, Callable, Dict, List, Optional

from services.audio_notes.audio_prep import (
    get_audio_duration,
    is_ffmpeg_available,
    managed_audio_prep,
    sanitize_audio_filename,
    validate_audio_upload,
)
from services.audio_notes.note_synthesizer import synthesize_meeting_notes
from services.audio_notes.notes_store import AudioNotesStore
from services.audio_notes.transcriber import (
    WhisperNotInstalledError,
    detect_whisper_backend,
    transcribe_audio,
)


class AudioNotesService:
    """Coordinates offline audio prep, Whisper transcription, note synthesis, and FTS5 storage."""

    def __init__(self, db_path: Optional[str] = None) -> None:
        self.store = AudioNotesStore(db_path=db_path)

    def get_status(self) -> Dict[str, Any]:
        backend = detect_whisper_backend()
        return {
            'ffmpeg_available': is_ffmpeg_available(),
            'whisper_backend': backend,
            'ready': backend is not None,
            'notes_count': self.store.count_notes(),
        }

    get_audio_engine_status = get_status

    def transcribe_and_summarize(
        self,
        audio_path: str,
        source_filename: str,
        title: Optional[str] = None,
        language: Optional[str] = None,
        model_id: Optional[str] = None,
        provider: Optional[str] = None,
        is_cloud: bool = False,
        custom_transcriber: Optional[Callable[..., Dict[str, Any]]] = None,
        llm_caller: Optional[Callable[[List[Dict[str, str]]], str]] = None,
    ) -> Dict[str, Any]:
        clean_name, _ = validate_audio_upload(source_filename)
        with managed_audio_prep(audio_path) as (prepared_path, probed_duration):
            tx = transcribe_audio(
                prepared_path,
                language=language,
                custom_transcriber=custom_transcriber,
            )
        transcript = tx.get('transcript') or ''
        duration_sec = float(tx.get('duration_sec') or probed_duration or 0.0)
        notes = synthesize_meeting_notes(
            transcript=transcript,
            title=title,
            model_id=model_id,
            provider=provider,
            is_cloud=is_cloud,
            llm_caller=llm_caller,
        )
        record = {
            'title': notes['title'],
            'source_filename': clean_name,
            'language': tx.get('language') or language or 'en',
            'duration_sec': round(duration_sec, 2),
            'engine': tx.get('engine') or 'unknown',
            'transcript': transcript,
            'segments': tx.get('segments') or [],
            'summary': notes['summary'],
            'key_points': notes['key_points'],
            'action_items': notes['action_items'],
            'decisions': notes['decisions'],
        }
        return self.store.save_note(record)

    def list_notes(self, limit: int = 50) -> List[Dict[str, Any]]:
        return self.store.list_notes(limit=limit)

    def get_note(self, note_id: str) -> Optional[Dict[str, Any]]:
        return self.store.get_note(note_id)

    def search_notes(self, query: str, limit: int = 20) -> List[Dict[str, Any]]:
        return self.store.search_notes(query=query, limit=limit)

    def delete_note(self, note_id: str) -> bool:
        return self.store.delete_note(note_id)


audio_notes_service = AudioNotesService()


def get_audio_engine_status() -> Dict[str, Any]:
    return audio_notes_service.get_status()


def transcribe_and_summarize(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return audio_notes_service.transcribe_and_summarize(*args, **kwargs)


def list_notes(limit: int = 50) -> List[Dict[str, Any]]:
    return audio_notes_service.list_notes(limit=limit)


def get_note(note_id: str) -> Optional[Dict[str, Any]]:
    return audio_notes_service.get_note(note_id)


def search_notes(query: str, limit: int = 20) -> List[Dict[str, Any]]:
    return audio_notes_service.search_notes(query=query, limit=limit)


def delete_note(note_id: str) -> bool:
    return audio_notes_service.delete_note(note_id)


__all__ = [
    'AudioNotesService',
    'WhisperNotInstalledError',
    'audio_notes_service',
    'get_audio_engine_status',
    'transcribe_and_summarize',
    'list_notes',
    'get_note',
    'search_notes',
    'delete_note',
    'sanitize_audio_filename',
    'validate_audio_upload',
    'get_audio_duration',
]
