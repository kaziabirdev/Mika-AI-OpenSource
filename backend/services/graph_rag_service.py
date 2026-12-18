"""Facade for Mika AI's 100% Local GraphRAG (Knowledge Brain) Engine."""

from typing import Any, Dict, List, Optional, Tuple

from services.graph_rag.doc_extractor import extract_text_from_bytes, scan_folder_documents
from services.graph_rag.graph_store import DEFAULT_GRAPH_DB_PATH, KnowledgeGraphStore
from services.graph_rag.query_engine import query_workspace as _run_query


class GraphRAGService:
    """High-level coordinator for indexing folders/files and querying the Knowledge Graph."""

    def __init__(self, db_path: str = DEFAULT_GRAPH_DB_PATH) -> None:
        self.store = KnowledgeGraphStore(db_path=db_path)

    def list_workspaces(self) -> List[Dict[str, Any]]:
        return self.store.list_workspaces()

    def get_workspace(self, workspace_id: str) -> Optional[Dict[str, Any]]:
        return self.store.get_workspace(workspace_id)

    def delete_workspace(self, workspace_id: str) -> bool:
        return self.store.delete_workspace(workspace_id)

    def index_folder(self, name: str, folder_path: str) -> Dict[str, Any]:
        docs = scan_folder_documents(folder_path)
        ws = self.store.create_workspace(
            name=name or folder_path.rstrip('/').rsplit('/', 1)[-1] or 'Folder Workspace',
            source_type='folder',
            source_path=folder_path,
        )
        return self.store.index_documents(ws['id'], docs)

    def index_uploaded_files(self, name: str, files: List[Tuple[str, bytes]]) -> Dict[str, Any]:
        docs: List[Dict[str, Any]] = []
        for filename, raw_bytes in files:
            clean_name = str(filename or '').strip()
            if not clean_name:
                continue
            text = extract_text_from_bytes(clean_name, raw_bytes)
            if not text.strip():
                continue
            ext = '.' + clean_name.rsplit('.', 1)[-1].lower() if '.' in clean_name else ''
            docs.append({
                'file_path': clean_name,
                'ext': ext,
                'text': text,
            })
        ws = self.store.create_workspace(
            name=name or 'Uploaded Documents',
            source_type='files',
            source_path='',
        )
        return self.store.index_documents(ws['id'], docs)

    def get_graph_overview(self, workspace_id: str, max_nodes: int = 80) -> Dict[str, Any]:
        return self.store.get_graph_overview(workspace_id, max_nodes=max_nodes)

    def query(self, query: str, workspace_id: Optional[str] = None, limit: int = 8) -> Dict[str, Any]:
        return _run_query(self.store, query=query, workspace_id=workspace_id, limit=limit)


graph_rag_service = GraphRAGService()
