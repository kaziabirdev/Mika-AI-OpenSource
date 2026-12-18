"""Offline Interactive HTML5 Slide Deck & PowerPoint (.pptx) Generator package."""

from .deck_schema import (
    VALID_ASPECT_RATIOS,
    VALID_LAYOUTS,
    VALID_THEMES,
    generate_deck_plan,
    validate_deck_plan,
)
from .html_slides import compile_html_slides
from .pptx_exporter import export_deck_to_pptx
from .slides_store import SLIDES_DIR, SlidesStore, sanitize_slides_filename

__all__ = [
    'VALID_ASPECT_RATIOS',
    'VALID_LAYOUTS',
    'VALID_THEMES',
    'generate_deck_plan',
    'validate_deck_plan',
    'compile_html_slides',
    'export_deck_to_pptx',
    'SLIDES_DIR',
    'SlidesStore',
    'sanitize_slides_filename',
]
