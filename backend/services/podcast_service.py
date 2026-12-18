"""Facade for Offline Kokoro-82M Neural Voice & NotebookLM-Style AI Podcast Generator."""

import os
import shutil
import tempfile
from typing import Any, Callable, Dict, List, Optional

from services.podcast.audio_mixer import (
    PODCASTS_DIR,
    sanitize_podcast_filename,
    stitch_dialogue_audio,
)
from services.podcast.podcast_store import PodcastStore
from services.podcast.script_writer import generate_podcast_script
from services.podcast.tts_engine import (
    detect_tts_backend,
    get_tts_install_hint,
    synthesize_turn_wav,
)


class PodcastService:
    """Coordinates script writing, offline neural TTS, audio mixing, and persistence."""

    def __init__(
        self,
        db_path: Optional[str] = None,
        podcasts_dir: Optional[str] = None,
    ) -> None:
        self.store = PodcastStore(db_path=db_path)
        self.podcasts_dir = podcasts_dir or PODCASTS_DIR

    def get_status(self) -> Dict[str, Any]:
        backend = detect_tts_backend()
        return {
            'kokoro_available': backend in ('kokoro', 'kokoro_onnx'),
            'ffmpeg_available': shutil.which('ffmpeg') is not None,
            'active_tts_engine': backend,
            'episodes_count': self.store.count_episodes(),
            'install_hint': get_tts_install_hint(),
        }

    def generate_episode(
        self,
        source_text: str = '',
        title: Optional[str] = None,
        workspace_id: Optional[str] = None,
        source_type: str = 'text',
        style: str = 'deep_dive',
        length: str = 'short',
        model_id: Optional[str] = None,
        provider: Optional[str] = None,
        is_cloud: bool = False,
        llm_caller: Optional[Callable[[List[Dict[str, str]]], str]] = None,
        tts_fn: Optional[Callable[[str, str, str], str]] = None,
    ) -> Dict[str, Any]:
        eff_text = str(source_text or '').strip()
        eff_source_type = source_type

        if workspace_id and not eff_text:
            from services.graph_rag_service import graph_rag_service

            res = graph_rag_service.query(
                query=title or 'overview architecture main concepts',
                workspace_id=workspace_id,
                limit=8,
            )
            eff_text = str(res.get('context_markdown') or '').strip()
            eff_source_type = 'workspace'

        if not eff_text:
            raise ValueError('Provide source text, a document, or a GraphRAG workspace.')

        script = generate_podcast_script(
            source_text=eff_text,
            title=title,
            style=style,
            length=length,
            model_id=model_id,
            provider=provider,
            is_cloud=is_cloud,
            llm_caller=llm_caller,
        )

        tmp_dir = tempfile.mkdtemp(prefix='mika_pod_turns_')
        turn_wavs: List[str] = []
        used_engine = 'tone_fallback'
        try:
            for idx, turn in enumerate(script['dialogue']):
                wav_path = os.path.join(tmp_dir, f'turn_{idx:03d}.wav')
                used_engine = synthesize_turn_wav(
                    text=turn['text'],
                    speaker=turn['speaker'],
                    out_wav_path=wav_path,
                    tts_fn=tts_fn,
                )
                turn_wavs.append(wav_path)

            audio_filename, audio_format, duration_sec = stitch_dialogue_audio(
                turn_wav_paths=turn_wavs,
                output_dir=self.podcasts_dir,
            )
        finally:
            shutil.rmtree(tmp_dir, ignore_errors=True)

        return self.store.save_episode({
            'title': script['title'],
            'source_type': eff_source_type,
            'style': style,
            'duration_sec': duration_sec,
            'audio_filename': audio_filename,
            'audio_format': audio_format,
            'tts_engine': used_engine,
            'dialogue': script['dialogue'],
        })

    def list_episodes(self, limit: int = 50) -> List[Dict[str, Any]]:
        return self.store.list_episodes(limit=limit)

    def get_episode(self, episode_id: str) -> Optional[Dict[str, Any]]:
        return self.store.get_episode(episode_id)

    def delete_episode(self, episode_id: str) -> bool:
        removed = self.store.delete_episode(episode_id)
        if not removed:
            return False
        fname = removed.get('audio_filename') or ''
        if fname:
            try:
                clean = sanitize_podcast_filename(fname)
                full = os.path.join(self.podcasts_dir, clean)
                if os.path.isfile(full):
                    os.remove(full)
            except Exception:
                pass
        return True


podcast_service = PodcastService()


def get_podcast_status() -> Dict[str, Any]:
    return podcast_service.get_status()


def generate_podcast_episode(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return podcast_service.generate_episode(*args, **kwargs)


def list_podcast_episodes(limit: int = 50) -> List[Dict[str, Any]]:
    return podcast_service.list_episodes(limit=limit)


def get_podcast_episode(episode_id: str) -> Optional[Dict[str, Any]]:
    return podcast_service.get_episode(episode_id)


def delete_podcast_episode(episode_id: str) -> bool:
    return podcast_service.delete_episode(episode_id)


__all__ = [
    'PODCASTS_DIR',
    'PodcastService',
    'podcast_service',
    'get_podcast_status',
    'generate_podcast_episode',
    'list_podcast_episodes',
    'get_podcast_episode',
    'delete_podcast_episode',
    'sanitize_podcast_filename',
]
