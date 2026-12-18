"""Facade for Mika AI's Hyperframes-style Motion Graphics Video Engine."""

import os
import tempfile
import time
import uuid
from typing import Any, Dict, List, Optional

from services.motion_video.encoder import (
    DEFAULT_MOTION_OUTPUT_DIR,
    encode_frames_to_video,
    is_ffmpeg_available,
    list_encoded_videos,
    resolve_safe_output_path,
)
from services.motion_video.frame_renderer import (
    is_headless_available,
    is_pillow_available,
    render_frames_to_dir,
)
from services.motion_video.html_composer import compile_scene_plan_to_html
from services.motion_video.scene_schema import (
    generate_scene_plan,
    validate_scene_plan,
)


class MotionVideoService:
    """High-level coordinator for scene planning, HTML compilation, frame rendering, and encoding."""

    def __init__(self, output_dir: str = DEFAULT_MOTION_OUTPUT_DIR) -> None:
        self.output_dir = output_dir

    def get_status(self) -> Dict[str, Any]:
        return {
            'ffmpeg_available': is_ffmpeg_available(),
            'pillow_available': is_pillow_available(),
            'headless_available': is_headless_available(),
            'videos': self.list_videos(),
        }

    def list_videos(self) -> List[Dict[str, Any]]:
        return list_encoded_videos(output_dir=self.output_dir)

    def delete_video(self, filename: str) -> bool:
        target = resolve_safe_output_path(filename, output_dir=self.output_dir)
        if not os.path.isfile(target):
            return False
        os.remove(target)
        return True

    def get_video_path(self, filename: str) -> str:
        return resolve_safe_output_path(filename, output_dir=self.output_dir)

    def render_motion_video(
        self,
        prompt: str,
        theme: str = 'midnight',
        aspect_ratio: str = '16:9',
        duration_sec: float = 6.0,
        fps: int = 24,
        scene_plan: Optional[Dict[str, Any]] = None,
        model_id: Optional[str] = None,
        provider: Optional[str] = None,
        is_cloud: bool = False,
    ) -> Dict[str, Any]:
        t0 = time.time()
        if scene_plan is not None:
            plan = validate_scene_plan(
                scene_plan,
                fallback_prompt=prompt,
                theme=theme,
                aspect_ratio=aspect_ratio,
                duration_sec=duration_sec,
                fps=fps,
            )
        else:
            plan = generate_scene_plan(
                prompt=prompt,
                theme=theme,
                aspect_ratio=aspect_ratio,
                duration_sec=duration_sec,
                fps=fps,
                model_id=model_id,
                provider=provider,
                is_cloud=is_cloud,
            )

        preview_html = compile_scene_plan_to_html(plan)
        render_id = f"mika_motion_{uuid.uuid4().hex[:8]}"

        with tempfile.TemporaryDirectory(prefix='mika_motion_frames_') as tmp_frames_dir:
            frame_info = render_frames_to_dir(plan, tmp_frames_dir)
            enc_info = encode_frames_to_video(
                frames_dir=tmp_frames_dir,
                frame_paths=frame_info['frame_paths'],
                output_stem=render_id,
                fps=plan['fps'],
                output_dir=self.output_dir,
            )

        filename = enc_info['filename']
        return {
            'id': render_id,
            'filename': filename,
            'video_url': f'/api/motion-video/files/{filename}',
            'media_type': 'video',
            'format': enc_info['format'],
            'width': frame_info['width'],
            'height': frame_info['height'],
            'duration_sec': plan['duration_sec'],
            'fps': plan['fps'],
            'engine': f"{frame_info['engine']}+{enc_info['encoder']}",
            'elapsed_ms': int((time.time() - t0) * 1000),
            'scene_plan': plan,
            'preview_html': preview_html,
        }


motion_video_service = MotionVideoService()


def render_motion_video(*args, **kwargs) -> Dict[str, Any]:
    return motion_video_service.render_motion_video(*args, **kwargs)


def get_motion_video_status() -> Dict[str, Any]:
    return motion_video_service.get_status()


def list_motion_videos() -> List[Dict[str, Any]]:
    return motion_video_service.list_videos()


def delete_motion_video(filename: str) -> bool:
    return motion_video_service.delete_video(filename)
