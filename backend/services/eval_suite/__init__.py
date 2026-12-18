"""Modular Prompt & Model Evaluation Suite (Promptfoo-style benchmarks).

Public helpers are re-exported through ``services.eval_suite_service``; keeping
this package focused on schema, deterministic grading, persistence and the
crash-proof sequential runner.
"""

from .assertions import evaluate_assertions
from .eval_schema import (
    ASSERTION_TYPES,
    get_starter_suite,
    get_starter_suites,
    validate_eval_request,
    validate_suite,
)
from .eval_store import EvalStore

__all__ = [
    'ASSERTION_TYPES',
    'EvalStore',
    'evaluate_assertions',
    'get_starter_suite',
    'get_starter_suites',
    'validate_eval_request',
    'validate_suite',
]
