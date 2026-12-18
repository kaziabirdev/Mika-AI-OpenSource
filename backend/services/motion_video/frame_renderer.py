"""Dual-engine local motion-graphics frame renderer (Pillow primary + headless check)."""

import os
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFont

from services.motion_video.scene_schema import ASPECT_DIMENSIONS, THEMES


def is_pillow_available() -> bool:
    return Image is not None and ImageDraw is not None


def is_headless_available() -> bool:
    try:
        from services.obscura_manager import get_obscura_binary_path
        return bool(get_obscura_binary_path())
    except Exception:
        return False


def _hex_to_rgb(hex_str: str) -> Tuple[int, int, int]:
    h = hex_str.lstrip('#')
    if len(h) != 6:
        return (15, 23, 42)
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def _lerp_color(c1: Tuple[int, int, int], c2: Tuple[int, int, int], t: float) -> Tuple[int, int, int]:
    t_c = max(0.0, min(1.0, t))
    return (
        int(c1[0] + (c2[0] - c1[0]) * t_c),
        int(c1[1] + (c2[1] - c1[1]) * t_c),
        int(c1[2] + (c2[2] - c1[2]) * t_c),
    )


def _ease_out_cubic(t: float) -> float:
    x = max(0.0, min(1.0, t))
    return 1.0 - (1.0 - x) ** 3


def _load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    candidates = [
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
        '/System/Library/Fonts/Helvetica.ttc',
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def _wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont, max_width: int) -> List[str]:
    words = str(text or '').split()
    if not words:
        return []
    lines: List[str] = []
    cur = words[0]
    for w in words[1:]:
        trial = f"{cur} {w}"
        bbox = draw.textbbox((0, 0), trial, font=font)
        if (bbox[2] - bbox[0]) <= max_width:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    lines.append(cur)
    return lines[:3]


def _make_gradient_bg(width: int, height: int, top_rgb: Tuple[int, int, int], bot_rgb: Tuple[int, int, int]) -> Image.Image:
    base = Image.new('RGB', (width, height), top_rgb)
    draw = ImageDraw.Draw(base)
    for y in range(height):
        col = _lerp_color(top_rgb, bot_rgb, y / max(1, height - 1))
        draw.line([(0, y), (width, y)], fill=col)
    return base


def render_frames_to_dir(
    scene_plan: Dict[str, Any],
    frames_dir: str,
) -> Dict[str, Any]:
    """
    Renders deterministic PNG frames (`frame_00001.png`, ...) for the given Scene Plan
    into `frames_dir` using the Pillow vector/motion renderer.
    """
    os.makedirs(frames_dir, exist_ok=True)
    ratio = scene_plan.get('aspect_ratio', '16:9')
    width, height = ASPECT_DIMENSIONS.get(ratio, (960, 540))
    fps = int(scene_plan.get('fps') or 24)
    total_dur = float(scene_plan.get('duration_sec') or 6.0)
    total_frames = max(12, int(round(total_dur * fps)))

    theme_key = scene_plan.get('theme', 'midnight')
    palette = THEMES.get(theme_key, THEMES['midnight'])
    bg_top = _hex_to_rgb(palette['bg_top'])
    bg_bot = _hex_to_rgb(palette['bg_bottom'])
    card_rgb = _hex_to_rgb(palette['card'])
    accent_rgb = _hex_to_rgb(palette['accent'])
    accent2_rgb = _hex_to_rgb(palette['accent_2'])
    text_rgb = _hex_to_rgb(palette['text'])
    muted_rgb = _hex_to_rgb(palette['muted'])

    bg_template = _make_gradient_bg(width, height, bg_top, bg_bot)

    scale_f = min(width, height) / 540.0
    font_badge = _load_font(max(12, int(14 * scale_f)), bold=True)
    font_head = _load_font(max(20, int(36 * scale_f)), bold=True)
    font_sub = _load_font(max(14, int(18 * scale_f)), bold=False)
    font_item = _load_font(max(13, int(16 * scale_f)), bold=True)

    scenes = scene_plan.get('scenes') or []
    pad_x = int(width * 0.08)
    content_w = width - pad_x * 2
    frame_paths: List[str] = []

    for frame_idx in range(total_frames):
        t = (frame_idx / max(1, fps))
        progress = min(1.0, t / max(0.1, total_dur))

        # Locate active scene
        cursor = 0.0
        active = scenes[-1] if scenes else {}
        local_t = 0.0
        for i, sc in enumerate(scenes):
            dur = float(sc.get('duration_sec') or 2.0)
            if t <= cursor + dur or i == len(scenes) - 1:
                active = sc
                local_t = max(0.0, t - cursor)
                break
            cursor += dur

        img = bg_template.copy()
        draw = ImageDraw.Draw(img)

        enter = _ease_out_cubic(local_t / 0.55)
        y_cursor = int(height * 0.18 + (1.0 - enter) * 26)

        # Accent badge pill
        badge = str(active.get('badge') or '').strip()
        if badge:
            b_box = draw.textbbox((0, 0), badge, font=font_badge)
            bw = (b_box[2] - b_box[0]) + 24
            bh = (b_box[3] - b_box[1]) + 14
            draw.rounded_rectangle(
                [pad_x, y_cursor, pad_x + bw, y_cursor + bh],
                radius=bh // 2,
                fill=card_rgb,
                outline=accent_rgb,
                width=2,
            )
            draw.text((pad_x + 12, y_cursor + 6), badge, font=font_badge, fill=accent_rgb)
            y_cursor += bh + int(18 * scale_f)

        # Heading
        head_lines = _wrap_text(draw, str(active.get('heading') or ''), font_head, content_w)
        head_col = _lerp_color(bg_bot, text_rgb, enter)
        for line in head_lines:
            draw.text((pad_x, y_cursor), line, font=font_head, fill=head_col)
            l_box = draw.textbbox((0, 0), line, font=font_head)
            y_cursor += (l_box[3] - l_box[1]) + int(8 * scale_f)

        # Subheading
        sub = str(active.get('subheading') or '').strip()
        if sub:
            sub_enter = _ease_out_cubic((local_t - 0.12) / 0.55)
            sub_col = _lerp_color(bg_bot, muted_rgb, sub_enter)
            y_cursor += int(6 * scale_f)
            for line in _wrap_text(draw, sub, font_sub, content_w):
                draw.text((pad_x, y_cursor), line, font=font_sub, fill=sub_col)
                s_box = draw.textbbox((0, 0), line, font=font_sub)
                y_cursor += (s_box[3] - s_box[1]) + int(6 * scale_f)

        # Staggered item cards
        items = active.get('items') or []
        if items:
            y_cursor += int(14 * scale_f)
            card_h = max(36, int(44 * scale_f))
            for j, item_text in enumerate(items[:4]):
                item_enter = _ease_out_cubic((local_t - 0.18 - j * 0.16) / 0.45)
                if item_enter <= 0.02:
                    continue
                slide_x = int((1.0 - item_enter) * 32)
                cx0 = pad_x + slide_x
                cx1 = min(width - pad_x, cx0 + content_w)
                if cx1 <= cx0 + 20:
                    continue
                draw.rounded_rectangle(
                    [cx0, y_cursor, cx1, y_cursor + card_h],
                    radius=10,
                    fill=card_rgb,
                )
                draw.rectangle([cx0, y_cursor + 4, cx0 + 5, y_cursor + card_h - 4], fill=accent_rgb)
                item_col = _lerp_color(card_rgb, text_rgb, item_enter)
                draw.text((cx0 + 16, y_cursor + int(11 * scale_f)), str(item_text)[:54], font=font_item, fill=item_col)
                y_cursor += card_h + int(10 * scale_f)

        # Bottom progress bar
        bar_y = int(height * 0.92)
        bar_h = max(4, int(5 * scale_f))
        draw.rounded_rectangle([pad_x, bar_y, width - pad_x, bar_y + bar_h], radius=3, fill=card_rgb)
        fill_w = int(content_w * progress)
        if fill_w > 4:
            bar_col = _lerp_color(accent_rgb, accent2_rgb, progress)
            draw.rounded_rectangle([pad_x, bar_y, pad_x + fill_w, bar_y + bar_h], radius=3, fill=bar_col)

        out_path = os.path.join(frames_dir, f'frame_{frame_idx + 1:05d}.png')
        img.save(out_path, format='PNG')
        frame_paths.append(out_path)

    return {
        'width': width,
        'height': height,
        'fps': fps,
        'frame_count': len(frame_paths),
        'engine': 'pillow_vector',
        'frame_paths': frame_paths,
    }
