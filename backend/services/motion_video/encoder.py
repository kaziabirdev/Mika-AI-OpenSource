"""FFmpeg MP4 & Pillow WebP/GIF encoder with safe path sanitization."""

import os
import re
import shutil
import subprocess
import sys

_CREATE_NO_WINDOW = 0x08000000 if sys.platform == 'win32' else 0
from typing import Any, Dict, List, Optional

from PIL import Image

DEFAULT_MOTION_OUTPUT_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), '..', '..', 'generated_outputs', 'motion_videos')
)
_SAFE_FILENAME_RE = re.compile(r'^[A-Za-z0-9._-]+$')


def is_ffmpeg_available() -> bool:
    return bool(shutil.which('ffmpeg'))


def sanitize_filename(filename: str) -> str:
    raw = str(filename or '').strip()
    if '/' in raw or '\\' in raw or '..' in raw:
        raise ValueError(f'Invalid filename: {filename}')
    clean = os.path.basename(raw)
    if not clean or clean in ('.', '..') or not _SAFE_FILENAME_RE.match(clean):
        raise ValueError(f'Invalid filename: {filename}')
    return clean


def resolve_safe_output_path(filename: str, output_dir: str = DEFAULT_MOTION_OUTPUT_DIR) -> str:
    clean = sanitize_filename(filename)
    base_abs = os.path.abspath(output_dir)
    target = os.path.abspath(os.path.join(base_abs, clean))
    if not target.startswith(base_abs + os.sep):
        raise ValueError('Unsafe file path.')
    return target


def encode_frames_to_video(
    frames_dir: str,
    frame_paths: List[str],
    output_stem: str,
    fps: int = 24,
    output_dir: str = DEFAULT_MOTION_OUTPUT_DIR,
) -> Dict[str, Any]:
    """
    Encodes a PNG sequence into an H.264 MP4 via `ffmpeg` when available,
    falling back to an animated `.webp` via Pillow if `ffmpeg` is absent.
    """
    os.makedirs(output_dir, exist_ok=True)
    safe_stem = re.sub(r'[^A-Za-z0-9_-]+', '_', str(output_stem or 'motion')).strip('_') or 'motion'

    ffmpeg_bin = shutil.which('ffmpeg')
    if ffmpeg_bin:
        out_name = f'{safe_stem}.mp4'
        out_path = resolve_safe_output_path(out_name, output_dir=output_dir)
        pattern = os.path.join(frames_dir, 'frame_%05d.png')
        cmd = [
            ffmpeg_bin,
            '-y',
            '-framerate', str(int(fps)),
            '-i', pattern,
            '-c:v', 'libx264',
            '-pix_fmt', 'yuv420p',
            '-movflags', '+faststart',
            '-preset', 'veryfast',
            out_path,
        ]
        proc = subprocess.run(
            cmd,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=90,
            creationflags=_CREATE_NO_WINDOW,
        )
        if proc.returncode == 0 and os.path.exists(out_path) and os.path.getsize(out_path) > 0:
            return {
                'filename': out_name,
                'file_path': out_path,
                'format': 'mp4',
                'encoder': 'ffmpeg_h264',
            }

    # Graceful Pillow animated WebP fallback
    out_name = f'{safe_stem}.webp'
    out_path = resolve_safe_output_path(out_name, output_dir=output_dir)
    pil_frames = [Image.open(p).convert('RGB') for p in frame_paths]
    try:
        if pil_frames:
            duration_ms = max(20, int(round(1000.0 / max(1, int(fps)))))
            pil_frames[0].save(
                out_path,
                format='WEBP',
                save_all=True,
                append_images=pil_frames[1:],
                duration=duration_ms,
                loop=0,
            )
    finally:
        for im in pil_frames:
            im.close()

    return {
        'filename': out_name,
        'file_path': out_path,
        'format': 'webp',
        'encoder': 'pillow_webp',
    }


def list_encoded_videos(output_dir: str = DEFAULT_MOTION_OUTPUT_DIR) -> List[Dict[str, Any]]:
    if not os.path.isdir(output_dir):
        return []
    entries = []
    for fname in sorted(os.listdir(output_dir), reverse=True):
        if not fname.lower().endswith(('.mp4', '.webp', '.gif')):
            continue
        full = os.path.join(output_dir, fname)
        if not os.path.isfile(full):
            continue
        stat = os.stat(full)
        entries.append({
            'filename': fname,
            'video_url': f'/api/motion-video/files/{fname}',
            'size_bytes': stat.st_size,
            'created_at': stat.st_mtime,
            'format': fname.rsplit('.', 1)[-1].lower(),
        })
    return entries[:30]
