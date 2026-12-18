"""Facade for Multi-Agent Workflow Studio."""

from typing import Any, Callable, Dict, Iterator, List, Optional

from services.workflows.workflow_runner import WorkflowRunner
from services.workflows.workflow_schema import (
    STARTER_WORKFLOWS,
    get_starter_workflow,
    validate_workflow_payload,
)
from services.workflows.workflow_store import WorkflowStore


class WorkflowService:
    """Coordinates workflow templates, custom crews, sequential runs, and history."""

    def __init__(self, db_path: Optional[str] = None) -> None:
        self.store = WorkflowStore(db_path=db_path)
        self.runner = WorkflowRunner(store=self.store)

    def list_workflows(self) -> Dict[str, Any]:
        return {
            'templates': [dict(w) for w in STARTER_WORKFLOWS],
            'custom': self.store.list_workflows(),
            'recent_runs': self.store.list_runs(limit=25),
        }

    def get_workflow(self, workflow_id: str) -> Optional[Dict[str, Any]]:
        tpl = get_starter_workflow(workflow_id)
        if tpl:
            return tpl
        return self.store.get_workflow(workflow_id)

    def save_workflow(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        validated = validate_workflow_payload(payload)
        return self.store.save_workflow(validated)

    def delete_workflow(self, workflow_id: str) -> bool:
        return self.store.delete_workflow(workflow_id)

    def list_workflow_runs(self, limit: int = 25) -> List[Dict[str, Any]]:
        return self.store.list_runs(limit=limit)

    def delete_workflow_run(self, run_id: str) -> bool:
        return self.store.delete_run(run_id)

    def cancel_workflow_run(self, run_id: str) -> bool:
        return self.runner.cancel_run(run_id)

    def run_workflow(
        self,
        workflow_id: Optional[str] = None,
        workflow: Optional[Dict[str, Any]] = None,
        user_input: str = '',
        internet_enabled: bool = True,
        model_id: Optional[str] = None,
        provider: Optional[str] = None,
        is_cloud: bool = False,
        llm_caller: Optional[Callable[[List[Dict[str, str]]], str]] = None,
        tool_caller: Optional[Callable[[str, str, Dict[str, Any], bool], Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        wf_obj = self._resolve_workflow(workflow_id, workflow)
        return self.runner.run_workflow(
            workflow=wf_obj,
            user_input=user_input,
            internet_enabled=internet_enabled,
            model_id=model_id,
            provider=provider,
            is_cloud=is_cloud,
            llm_caller=llm_caller,
            tool_caller=tool_caller,
        )

    def run_workflow_stream(
        self,
        workflow_id: Optional[str] = None,
        workflow: Optional[Dict[str, Any]] = None,
        user_input: str = '',
        internet_enabled: bool = True,
        model_id: Optional[str] = None,
        provider: Optional[str] = None,
        is_cloud: bool = False,
        llm_caller: Optional[Callable[[List[Dict[str, str]]], str]] = None,
        tool_caller: Optional[Callable[[str, str, Dict[str, Any], bool], Dict[str, Any]]] = None,
    ) -> Iterator[Dict[str, Any]]:
        wf_obj = self._resolve_workflow(workflow_id, workflow)
        return self.runner.run_workflow_stream(
            workflow=wf_obj,
            user_input=user_input,
            internet_enabled=internet_enabled,
            model_id=model_id,
            provider=provider,
            is_cloud=is_cloud,
            llm_caller=llm_caller,
            tool_caller=tool_caller,
        )

    def _resolve_workflow(
        self,
        workflow_id: Optional[str],
        workflow: Optional[Dict[str, Any]],
    ) -> Dict[str, Any]:
        if workflow is not None:
            return validate_workflow_payload(workflow)
        if workflow_id:
            found = self.get_workflow(workflow_id)
            if found:
                return found
            raise ValueError(f'Workflow "{workflow_id}" not found.')
        raise ValueError('Either workflow_id or workflow definition is required.')


workflow_service = WorkflowService()


def list_workflows() -> Dict[str, Any]:
    return workflow_service.list_workflows()


def get_workflow(workflow_id: str) -> Optional[Dict[str, Any]]:
    return workflow_service.get_workflow(workflow_id)


def save_workflow(payload: Dict[str, Any]) -> Dict[str, Any]:
    return workflow_service.save_workflow(payload)


def delete_workflow(workflow_id: str) -> bool:
    return workflow_service.delete_workflow(workflow_id)


def list_workflow_runs(limit: int = 25) -> List[Dict[str, Any]]:
    return workflow_service.list_workflow_runs(limit=limit)


def delete_workflow_run(run_id: str) -> bool:
    return workflow_service.delete_workflow_run(run_id)


def run_workflow(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return workflow_service.run_workflow(*args, **kwargs)


def run_workflow_stream(*args: Any, **kwargs: Any) -> Iterator[Dict[str, Any]]:
    return workflow_service.run_workflow_stream(*args, **kwargs)


def cancel_workflow_run(run_id: str) -> bool:
    return workflow_service.cancel_workflow_run(run_id)


__all__ = [
    'WorkflowService',
    'workflow_service',
    'list_workflows',
    'get_workflow',
    'save_workflow',
    'delete_workflow',
    'list_workflow_runs',
    'delete_workflow_run',
    'run_workflow',
    'run_workflow_stream',
    'cancel_workflow_run',
]
