"""Facade for the Prompt & Model Evaluation Suite (Promptfoo-style benchmarks)."""

from typing import Any, Callable, Dict, Iterator, List, Optional, Tuple

from services.eval_suite.assertions import evaluate_assertions
from services.eval_suite.eval_runner import EvalRunner
from services.eval_suite.eval_schema import (
    get_starter_suite,
    get_starter_suites,
    validate_eval_request,
    validate_suite,
)
from services.eval_suite.eval_store import EvalStore


class EvalSuiteService:
    """Coordinates suite validation, sequential streaming and benchmark history."""

    def __init__(self, db_path: Optional[str] = None) -> None:
        self.store = EvalStore(db_path=db_path)
        self.runner = EvalRunner(store=self.store)

    def list_eval_suites(self, limit: int = 25) -> Dict[str, Any]:
        return {
            'templates': get_starter_suites(),
            'custom': self.store.list_suites(limit=100),
            'recent_runs': self.store.list_runs(limit=limit),
        }

    def get_eval_suite(self, suite_id: str) -> Optional[Dict[str, Any]]:
        template = get_starter_suite(suite_id)
        return template if template is not None else self.store.get_suite(suite_id)

    def save_eval_suite(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        return self.store.save_suite(validate_suite(payload))

    def delete_eval_suite(self, suite_id: str) -> bool:
        return self.store.delete_suite(suite_id)

    def list_eval_runs(self, limit: int = 25) -> List[Dict[str, Any]]:
        return self.store.list_runs(limit=limit)

    def get_eval_run(self, run_id: str) -> Optional[Dict[str, Any]]:
        return self.store.get_run(run_id)

    def delete_eval_run(self, run_id: str) -> bool:
        return self.store.delete_run(run_id)

    def prepare_eval_request(self, payload: Dict[str, Any]) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        """Validate eagerly so REST callers can return HTTP 400 before streaming."""
        req = validate_eval_request(payload)
        if req['suite'] is not None:
            suite = req['suite']
        else:
            found = self.get_eval_suite(req['suite_id'])
            if found is None:
                raise ValueError(f"Evaluation suite '{req['suite_id']}' was not found.")
            suite = validate_suite(found)
        return suite, req

    def run_eval_stream(
        self,
        payload: Dict[str, Any],
        model_caller: Optional[Callable[..., str]] = None,
        unload_fn: Optional[Callable[[], None]] = None,
        run_id: Optional[str] = None,
    ) -> Iterator[Dict[str, Any]]:
        suite, req = self.prepare_eval_request(payload)
        return self.runner.run_eval_stream(
            suite=suite,
            models=req['models'],
            temperature=req['temperature'],
            max_tokens=req['max_tokens'],
            internet_enabled=req['internet_enabled'],
            run_id=run_id,
            model_caller=model_caller,
            unload_fn=unload_fn,
        )

    def cancel_eval_run(self, run_id: str) -> bool:
        return self.runner.cancel_run(run_id)


eval_suite_service = EvalSuiteService()


def list_eval_suites(limit: int = 25) -> Dict[str, Any]:
    return eval_suite_service.list_eval_suites(limit=limit)


def get_eval_suite(suite_id: str) -> Optional[Dict[str, Any]]:
    return eval_suite_service.get_eval_suite(suite_id)


def save_eval_suite(payload: Dict[str, Any]) -> Dict[str, Any]:
    return eval_suite_service.save_eval_suite(payload)


def delete_eval_suite(suite_id: str) -> bool:
    return eval_suite_service.delete_eval_suite(suite_id)


def list_eval_runs(limit: int = 25) -> List[Dict[str, Any]]:
    return eval_suite_service.list_eval_runs(limit=limit)


def get_eval_run(run_id: str) -> Optional[Dict[str, Any]]:
    return eval_suite_service.get_eval_run(run_id)


def delete_eval_run(run_id: str) -> bool:
    return eval_suite_service.delete_eval_run(run_id)


def run_eval_stream(*args: Any, **kwargs: Any) -> Iterator[Dict[str, Any]]:
    return eval_suite_service.run_eval_stream(*args, **kwargs)


def cancel_eval_run(run_id: str) -> bool:
    return eval_suite_service.cancel_eval_run(run_id)


__all__ = [
    'EvalSuiteService',
    'eval_suite_service',
    'evaluate_assertions',
    'list_eval_suites',
    'get_eval_suite',
    'save_eval_suite',
    'delete_eval_suite',
    'list_eval_runs',
    'get_eval_run',
    'delete_eval_run',
    'run_eval_stream',
    'cancel_eval_run',
]
