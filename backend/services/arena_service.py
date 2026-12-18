"""Facade for Crash-Proof Sequential Side-by-Side Model Arena."""

from typing import Any, Callable, Dict, Iterator, List, Optional

from services.arena.arena_runner import ArenaRunner
from services.arena.arena_schema import validate_arena_request
from services.arena.arena_store import ArenaStore


class ArenaService:
    """Coordinates Model Arena validation, sequential streaming, and benchmark history."""

    def __init__(self, db_path: Optional[str] = None) -> None:
        self.store = ArenaStore(db_path=db_path)
        self.runner = ArenaRunner(store=self.store)

    def run_arena_stream(
        self,
        payload: Dict[str, Any],
        model_streamer: Optional[Callable[..., Iterator[str]]] = None,
        unload_fn: Optional[Callable[[], None]] = None,
    ) -> Iterator[Dict[str, Any]]:
        req = validate_arena_request(payload)
        return self.runner.run_arena_stream(
            req=req,
            model_streamer=model_streamer,
            unload_fn=unload_fn,
        )

    def cancel_arena_run(self, run_id: str) -> bool:
        return self.runner.cancel_run(run_id)

    def list_arena_runs(self, limit: int = 25) -> List[Dict[str, Any]]:
        return self.store.list_arena_runs(limit=limit)

    def get_arena_run(self, run_id: str) -> Optional[Dict[str, Any]]:
        return self.store.get_arena_run(run_id)

    def set_arena_winner(self, run_id: str, winner_model_id: Optional[str]) -> Optional[Dict[str, Any]]:
        return self.store.set_arena_winner(run_id, winner_model_id)

    def delete_arena_run(self, run_id: str) -> bool:
        return self.store.delete_arena_run(run_id)


arena_service = ArenaService()


def run_arena_stream(*args: Any, **kwargs: Any) -> Iterator[Dict[str, Any]]:
    return arena_service.run_arena_stream(*args, **kwargs)


def cancel_arena_run(run_id: str) -> bool:
    return arena_service.cancel_arena_run(run_id)


def list_arena_runs(limit: int = 25) -> List[Dict[str, Any]]:
    return arena_service.list_arena_runs(limit=limit)


def get_arena_run(run_id: str) -> Optional[Dict[str, Any]]:
    return arena_service.get_arena_run(run_id)


def set_arena_winner(run_id: str, winner_model_id: Optional[str]) -> Optional[Dict[str, Any]]:
    return arena_service.set_arena_winner(run_id, winner_model_id)


def delete_arena_run(run_id: str) -> bool:
    return arena_service.delete_arena_run(run_id)


__all__ = [
    'ArenaService',
    'arena_service',
    'run_arena_stream',
    'cancel_arena_run',
    'list_arena_runs',
    'get_arena_run',
    'set_arena_winner',
    'delete_arena_run',
]
