"""Facade for Offline Subtitle, Video Summarizer & Auto-Dubbing Studio."""

import shutil
from typing import Any, Dict, List, Optional

from services.audio_notes.transcriber import detect_whisper_backend
from services.podcast.tts_engine import detect_tts_backend
from services.video_studio.pipeline import process_video_media as _run_pipeline
from services.video_studio.studio_store import (
    VIDEO_STUDIO_DIR,
    VideoStudioStore,
    sanitize_studio_filename,
)
from services.video_studio.subtitle_formatter import format_srt, format_vtt


class VideoStudioService:
    """Coordinates offline video subtitles, chapter summaries, dubbing, and persistence."""

    def __init__(
        self,
        db_path: Optional[str] = None,
        output_dir: Optional[str] = None,
    ) -> None:
        self.store = VideoStudioStore(db_path=db_path, output_dir=output_dir)

    def get_status(self) -> Dict[str, Any]:
        whisper_be = detect_whisper_backend()
        tts_be = detect_tts_backend()
        return {
            'ffmpeg_available': shutil.which('ffmpeg') is not None,
            'whisper_backend': whisper_be,
            'tts_engine': tts_be,
            'ready': whisper_be is not None,
            'jobs_count': self.store.count_jobs(),
        }

    get_video_studio_status = get_status

    def process_video_media(self, *args: Any, **kwargs: Any) -> Dict[str, Any]:
        return _run_pipeline(*args, store=self.store, **kwargs)

    def list_jobs(self, limit: int = 30) -> List[Dict[str, Any]]:
        return self.store.list_jobs(limit=limit)

    def get_job(self, job_id: str) -> Optional[Dict[str, Any]]:
        return self.store.get_job(job_id)

    def delete_job(self, job_id: str) -> bool:
        return self.store.delete_job(job_id)


video_studio_service = VideoStudioService()


def get_video_studio_status() -> Dict[str, Any]:
    return video_studio_service.get_status()


def process_video_media(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return video_studio_service.process_video_media(*args, **kwargs)


def list_video_jobs(limit: int = 30) -> List[Dict[str, Any]]:
    return video_studio_service.list_jobs(limit=limit)


def get_video_job(job_id: str) -> Optional[Dict[str, Any]]:
    return video_studio_service.get_job(job_id)


def delete_video_job(job_id: str) -> bool:
    return video_studio_service.delete_job(job_id)


__all__ = [
    'VIDEO_STUDIO_DIR',
    'VideoStudioService',
    'video_studio_service',
    'get_video_studio_status',
    'process_video_media',
    'list_video_jobs',
    'get_video_job',
    'delete_video_job',
    'format_srt',
    'format_vtt',
    'sanitize_studio_filename',
]
