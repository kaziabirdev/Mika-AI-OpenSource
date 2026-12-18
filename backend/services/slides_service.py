"""Facade for Offline Interactive HTML Slide & PowerPoint (.pptx) Generator."""

import importlib.util
import os
import time
import uuid
from typing import Any, Callable, Dict, List, Optional

from services.slides.deck_schema import VALID_THEMES, generate_deck_plan
from services.slides.html_slides import compile_html_slides
from services.slides.pptx_exporter import export_deck_to_pptx
from services.slides.slides_store import SLIDES_DIR, SlidesStore, sanitize_slides_filename


class SlidesService:
    def __init__(self, db_path: Optional[str] = None, output_dir: Optional[str] = None) -> None:
        self.store = SlidesStore(db_path=db_path, output_dir=output_dir)

    def get_status(self) -> Dict[str, Any]:
        has_pptx = importlib.util.find_spec('pptx') is not None
        return {
            'ready': True,
            'python_pptx_available': has_pptx,
            'exporter_engine': 'python_pptx' if has_pptx else 'stdlib_ooxml',
            'themes': list(VALID_THEMES),
            'decks_count': self.store.count_decks(),
        }

    get_slides_status = get_status

    def generate_deck(
        self,
        prompt: str = '',
        source_text: str = '',
        workspace_id: str = '',
        slide_count: int = 6,
        theme: str = 'midnight',
        aspect_ratio: str = '16:9',
        model_id: Optional[str] = None,
        provider: Optional[str] = None,
        is_cloud: bool = False,
        llm_fn: Optional[Callable[[List[Dict[str, str]]], str]] = None,
    ) -> Dict[str, Any]:
        if not str(prompt or '').strip() and not str(source_text or '').strip() and not str(workspace_id or '').strip():
            raise ValueError('Provide a topic prompt, source notes, or a GraphRAG workspace.')

        t0 = time.monotonic()
        deck_plan = generate_deck_plan(
            prompt=prompt,
            source_text=source_text,
            workspace_id=workspace_id,
            slide_count=slide_count,
            theme=theme,
            aspect_ratio=aspect_ratio,
            model_id=model_id,
            provider=provider,
            is_cloud=is_cloud,
            llm_fn=llm_fn,
        )

        os.makedirs(self.store.output_dir, exist_ok=True)
        html_str = compile_html_slides(deck_plan)
        html_fname = sanitize_slides_filename(f'deck_{uuid.uuid4().hex[:12]}.html')
        with open(os.path.join(self.store.output_dir, html_fname), 'w', encoding='utf-8') as f:
            f.write(html_str)

        pptx_res = export_deck_to_pptx(deck_plan, output_dir=self.store.output_dir)
        saved = self.store.save_deck({
            'title': deck_plan['title'],
            'theme': deck_plan['theme'],
            'slide_count': len(deck_plan['slides']),
            'deck_plan': deck_plan,
            'pptx_filename': pptx_res['filename'],
            'html_filename': html_fname,
            'exporter_engine': pptx_res['engine'],
        })
        saved['elapsed_ms'] = int((time.monotonic() - t0) * 1000)
        return saved

    def list_decks(self, limit: int = 30) -> List[Dict[str, Any]]:
        return self.store.list_decks(limit=limit)

    def get_deck(self, deck_id: str) -> Optional[Dict[str, Any]]:
        return self.store.get_deck(deck_id)

    def delete_deck(self, deck_id: str) -> bool:
        return self.store.delete_deck(deck_id)


slides_service = SlidesService()


def get_slides_status() -> Dict[str, Any]:
    return slides_service.get_status()


def generate_slide_deck(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return slides_service.generate_deck(*args, **kwargs)


def list_slide_decks(limit: int = 30) -> List[Dict[str, Any]]:
    return slides_service.list_decks(limit=limit)


def get_slide_deck(deck_id: str) -> Optional[Dict[str, Any]]:
    return slides_service.get_deck(deck_id)


def delete_slide_deck(deck_id: str) -> bool:
    return slides_service.delete_deck(deck_id)


__all__ = [
    'SLIDES_DIR',
    'SlidesService',
    'slides_service',
    'get_slides_status',
    'generate_slide_deck',
    'list_slide_decks',
    'get_slide_deck',
    'delete_slide_deck',
    'sanitize_slides_filename',
]
