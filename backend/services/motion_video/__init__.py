"""Modular Hyperframes-style Code-to-Motion-Graphics Video Engine."""

from services.motion_video.encoder import (
    DEFAULT_MOTION_OUTPUT_DIR,
    encode_frames_to_video,
    is_ffmpeg_available,
    list_encoded_videos,
    resolve_safe_output_path,
    sanitize_filename,
)
from services.motion_video.frame_renderer import (
    is_headless_available,
    is_pillow_available,
    render_frames_to_dir,
)
from services.motion_video.html_composer import compile_scene_plan_to_html
from services.motion_video.scene_schema import (
    ASPECT_DIMENSIONS,
    THEMES,
    build_deterministic_scene_plan,
    generate_scene_plan,
    validate_scene_plan,
)

__all__ = [
    'ASPECT_DIMENSIONS',
    'DEFAULT_MOTION_OUTPUT_DIR',
    'THEMES',
    'build_deterministic_scene_plan',
    'compile_scene_plan_to_html',
    'encode_frames_to_video',
    'generate_scene_plan',
    'is_ffmpeg_available',
    'is_headless_available',
    'is_pillow_available',
    'list_encoded_videos',
    'render_frames_to_dir',
    'resolve_safe_output_path',
    'sanitize_filename',
    'validate_scene_plan',
]
