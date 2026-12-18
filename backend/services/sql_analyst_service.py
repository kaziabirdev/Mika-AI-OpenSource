"""Facade for Local Read-Only SQL & CSV/DuckDB Data Analyst."""

import importlib.util
from typing import Any, Callable, Dict, List, Optional

from services.sql_analyst.dataset_store import ALLOWED_DATASET_EXTENSIONS, DatasetStore
from services.sql_analyst.nl_to_sql import generate_sql_from_question
from services.sql_analyst.query_runner import execute_readonly_query
from services.sql_analyst.sql_guard import validate_readonly_sql


class SqlAnalystService:
    """Coordinates dataset ingestion, NL-to-SQL, read-only execution, and history."""

    def __init__(
        self,
        db_path: Optional[str] = None,
        datasets_dir: Optional[str] = None,
    ) -> None:
        self.store = DatasetStore(db_path=db_path, datasets_dir=datasets_dir)

    def get_status(self) -> Dict[str, Any]:
        return {
            'ready': True,
            'duckdb_available': importlib.util.find_spec('duckdb') is not None,
            'supported_extensions': sorted(ALLOWED_DATASET_EXTENSIONS),
            'datasets_count': self.store.count_datasets(),
        }

    get_sql_analyst_status = get_status

    def upload_dataset(self, raw_bytes: bytes, filename: str, name: Optional[str] = None) -> Dict[str, Any]:
        return self.store.ingest_bytes(raw_bytes=raw_bytes, filename=filename, name=name)

    def list_datasets(self, limit: int = 50) -> List[Dict[str, Any]]:
        return self.store.list_datasets(limit=limit)

    def get_dataset(self, dataset_id: str) -> Optional[Dict[str, Any]]:
        return self.store.get_dataset(dataset_id)

    def delete_dataset(self, dataset_id: str) -> bool:
        return self.store.delete_dataset(dataset_id)

    def run_sql(self, dataset_id: str, sql: str, question: str = '') -> Dict[str, Any]:
        ds = self.store.get_dataset(dataset_id)
        if not ds:
            raise ValueError(f'Dataset "{dataset_id}" not found.')
        res = execute_readonly_query(ds, sql)
        if res.get('ok'):
            self.store.save_query_history({
                'dataset_id': dataset_id,
                'question': question or res['sql'],
                'sql': res['sql'],
                'row_count': res['row_count'],
                'elapsed_ms': res['elapsed_ms'],
            })
        return res

    def ask_dataset(
        self,
        dataset_id: str,
        question: str,
        model_id: Optional[str] = None,
        provider: Optional[str] = None,
        is_cloud: bool = False,
        llm_fn: Optional[Callable[[List[Dict[str, str]]], str]] = None,
    ) -> Dict[str, Any]:
        ds = self.store.get_dataset(dataset_id)
        if not ds:
            raise ValueError(f'Dataset "{dataset_id}" not found.')
        sql = generate_sql_from_question(
            question=question,
            dataset=ds,
            model_id=model_id,
            provider=provider,
            is_cloud=is_cloud,
            llm_fn=llm_fn,
        )
        res = self.run_sql(dataset_id=dataset_id, sql=sql, question=question)
        res['question'] = question
        res['explanation'] = f"Executed read-only SQL on `{ds['name']}` ({res.get('row_count', 0)} rows in {res.get('elapsed_ms', 0)}ms)."
        return res

    def list_query_history(self, limit: int = 25) -> List[Dict[str, Any]]:
        return self.store.list_query_history(limit=limit)


sql_analyst_service = SqlAnalystService()


def get_sql_analyst_status() -> Dict[str, Any]:
    return sql_analyst_service.get_status()


def upload_dataset(raw_bytes: bytes, filename: str, name: Optional[str] = None) -> Dict[str, Any]:
    return sql_analyst_service.upload_dataset(raw_bytes=raw_bytes, filename=filename, name=name)


def list_datasets(limit: int = 50) -> List[Dict[str, Any]]:
    return sql_analyst_service.list_datasets(limit=limit)


def get_dataset(dataset_id: str) -> Optional[Dict[str, Any]]:
    return sql_analyst_service.get_dataset(dataset_id)


def delete_dataset(dataset_id: str) -> bool:
    return sql_analyst_service.delete_dataset(dataset_id)


def ask_dataset(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return sql_analyst_service.ask_dataset(*args, **kwargs)


def run_dataset_sql(dataset_id: str, sql: str) -> Dict[str, Any]:
    return sql_analyst_service.run_sql(dataset_id=dataset_id, sql=sql)


def list_query_history(limit: int = 25) -> List[Dict[str, Any]]:
    return sql_analyst_service.list_query_history(limit=limit)


__all__ = [
    'SqlAnalystService',
    'sql_analyst_service',
    'validate_readonly_sql',
    'get_sql_analyst_status',
    'upload_dataset',
    'list_datasets',
    'get_dataset',
    'delete_dataset',
    'ask_dataset',
    'run_dataset_sql',
    'list_query_history',
]
