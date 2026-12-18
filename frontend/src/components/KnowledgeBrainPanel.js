import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Network,
  FolderPlus,
  Upload,
  Loader2,
  Trash2,
  MessageSquarePlus,
  Eye,
  X,
  AlertCircle,
  Sparkles
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';

const NODE_TYPE_COLORS = {
  file: '#10b981',     // emerald
  class: '#8b5cf6',    // violet
  function: '#3b82f6', // blue
  concept: '#f59e0b',  // amber
  module: '#64748b'    // slate
};

function GraphSvgPreview({ graphData, workspaceName, onClose }) {
  const [hoveredNode, setHoveredNode] = useState(null);

  const layout = useMemo(() => {
    const nodes = (graphData?.nodes || []).slice(0, 60);
    const edges = graphData?.edges || [];
    const width = 640;
    const height = 340;
    const cx = width / 2;
    const cy = height / 2;

    const posMap = {};
    const total = nodes.length;
    nodes.forEach((n, idx) => {
      if (idx === 0 && total > 1) {
        posMap[n.id] = { x: cx, y: cy, node: n };
        return;
      }
      const ring = idx < 14 ? 1 : idx < 36 ? 2 : 3;
      const rx = ring === 1 ? 115 : ring === 2 ? 205 : 275;
      const ry = ring === 1 ? 70 : ring === 2 ? 120 : 150;
      const ringCount = ring === 1 ? Math.min(13, total - 1) : ring === 2 ? Math.min(22, Math.max(1, total - 14)) : Math.max(1, total - 36);
      const ringIdx = ring === 1 ? idx - 1 : ring === 2 ? idx - 14 : idx - 36;
      const angle = (2 * Math.PI * ringIdx) / Math.max(1, ringCount) + ring * 0.35;
      posMap[n.id] = {
        x: cx + rx * Math.cos(angle),
        y: cy + ry * Math.sin(angle),
        node: n
      };
    });
    return { width, height, nodes, edges, posMap };
  }, [graphData]);

  return (
    <div className="rounded-xl border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-canvas)] overflow-hidden">
      <div className="px-3 py-2 border-b border-[var(--mika-border-subtle)] bg-[var(--mika-bg-elevated)] flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <Network size={13} className="text-emerald-500 shrink-0" />
          <span className="text-xs font-semibold text-[var(--mika-text-primary)] truncate">
            {workspaceName} — Graph ({layout.nodes.length} nodes, {layout.edges.length} edges)
          </span>
        </div>
        <div className="flex items-center gap-2.5 text-[10px]">
          {Object.entries(NODE_TYPE_COLORS).map(([type, color]) => (
            <span key={type} className="inline-flex items-center gap-1 text-[var(--mika-text-muted)] capitalize">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
              <span>{type}</span>
            </span>
          ))}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[var(--mika-text-muted)] hover:text-[var(--mika-text-primary)] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Close graph preview"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="relative bg-slate-50/60 dark:bg-[#080c14]">
        <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className="w-full h-[260px] select-none">
          {layout.edges.map((e, i) => {
            const s = layout.posMap[e.source];
            const t = layout.posMap[e.target];
            if (!s || !t) return null;
            const isHighlighted = hoveredNode && (hoveredNode.id === e.source || hoveredNode.id === e.target);
            return (
              <line
                key={`${e.source}-${e.target}-${i}`}
                x1={s.x}
                y1={s.y}
                x2={t.x}
                y2={t.y}
                stroke={isHighlighted ? '#10b981' : 'currentColor'}
                strokeOpacity={isHighlighted ? 0.85 : 0.18}
                strokeWidth={isHighlighted ? 1.8 : 1}
                className="text-slate-500 dark:text-slate-400"
              />
            );
          })}

          {layout.nodes.map((n) => {
            const pt = layout.posMap[n.id];
            if (!pt) return null;
            const color = NODE_TYPE_COLORS[n.node_type] || NODE_TYPE_COLORS.concept;
            const radius = Math.min(11, 4.5 + Math.sqrt(n.degree || 0) * 1.4);
            const isHover = hoveredNode?.id === n.id;
            return (
              <g
                key={n.id}
                transform={`translate(${pt.x}, ${pt.y})`}
                onMouseEnter={() => setHoveredNode(n)}
                onMouseLeave={() => setHoveredNode(null)}
                className="cursor-pointer"
              >
                <circle
                  r={isHover ? radius + 2.5 : radius}
                  fill={color}
                  fillOpacity={0.9}
                  stroke="#ffffff"
                  strokeWidth={isHover ? 2 : 1}
                />
                {(isHover || n.degree >= 3) && (
                  <text
                    y={radius + 11}
                    textAnchor="middle"
                    className="fill-slate-700 dark:fill-slate-200 text-[9px] font-medium pointer-events-none"
                  >
                    {String(n.name || '').slice(0, 22)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {hoveredNode && (
          <div className="pointer-events-none absolute bottom-2 left-2 px-2.5 py-1.5 rounded-lg bg-slate-900/90 text-white text-[11px] border border-white/10 shadow-lg max-w-xs truncate">
            <span className="font-semibold">{hoveredNode.name}</span>
            <span className="text-slate-300 ml-1.5">({hoveredNode.node_type})</span>
            {hoveredNode.file_path && (
              <div className="text-[10px] text-emerald-300 truncate">{hoveredNode.file_path}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function KnowledgeBrainPanel({
  hasWallpaper = false,
  onAskInChat = null
}) {
  const [workspaces, setWorkspaces] = useState([]);
  const [indexMode, setIndexMode] = useState('folder'); // 'folder' | 'files'
  const [wsName, setWsName] = useState('');
  const [folderPath, setFolderPath] = useState('');
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [isIndexing, setIsIndexing] = useState(false);
  const [error, setError] = useState('');
  const [activeGraph, setActiveGraph] = useState(null); // { workspaceId, name, data }
  const fileInputRef = useRef(null);

  const fetchWorkspaces = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/graph/workspaces`);
      if (res.ok) {
        const data = await res.json();
        setWorkspaces(Array.isArray(data?.workspaces) ? data.workspaces : []);
      }
    } catch {}
  };

  useEffect(() => {
    fetchWorkspaces();
  }, []);

  const handleIndexFolder = async (e) => {
    if (e) e.preventDefault();
    if (!folderPath.trim()) return;
    setIsIndexing(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/graph/index/folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: wsName.trim(), folder_path: folderPath.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Indexing failed (${res.status})`);
      } else {
        setWsName('');
        setFolderPath('');
        fetchWorkspaces();
      }
    } catch (err) {
      setError(err?.message || 'Unable to reach backend server.');
    } finally {
      setIsIndexing(false);
    }
  };

  const handleIndexFiles = async (e) => {
    if (e) e.preventDefault();
    if (!selectedFiles.length) return;
    setIsIndexing(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('name', wsName.trim() || 'Uploaded Docs');
      selectedFiles.forEach((f) => formData.append('files', f));
      const res = await fetch(`${API_BASE_URL}/api/graph/index/files`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Upload indexing failed (${res.status})`);
      } else {
        setWsName('');
        setSelectedFiles([]);
        if (fileInputRef.current) fileInputRef.current.value = '';
        fetchWorkspaces();
      }
    } catch (err) {
      setError(err?.message || 'Unable to reach backend server.');
    } finally {
      setIsIndexing(false);
    }
  };

  const handleViewGraph = async (ws) => {
    if (activeGraph?.workspaceId === ws.id) {
      setActiveGraph(null);
      return;
    }
    try {
      const res = await fetch(`${API_BASE_URL}/api/graph/workspaces/${encodeURIComponent(ws.id)}/graph`);
      if (res.ok) {
        const data = await res.json();
        setActiveGraph({ workspaceId: ws.id, name: ws.name, data });
      }
    } catch {}
  };

  const handleDeleteWorkspace = async (wsId) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/graph/workspaces/${encodeURIComponent(wsId)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        if (activeGraph?.workspaceId === wsId) setActiveGraph(null);
        fetchWorkspaces();
      }
    } catch {}
  };

  return (
    <div
      className={`rounded-2xl border p-4 space-y-3 ${
        hasWallpaper
          ? 'bg-white/85 dark:bg-white/[0.06] border-gray-200/80 dark:border-white/10 backdrop-blur-md'
          : 'bg-[var(--mika-bg-surface)] border-[var(--mika-border-subtle)]'
      }`}
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20 flex items-center justify-center shrink-0">
            <Network size={16} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-[var(--mika-text-primary)]">
                Knowledge Brain (GraphRAG)
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                <Sparkles size={10} />
                <span>100% Local Offline</span>
              </span>
            </div>
            <p className="text-xs text-[var(--mika-text-secondary)] mt-0.5 leading-relaxed">
              Index local codebases &amp; PDFs into a smart code &amp; document graph with instant full-text search for multi-hop reasoning.
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-xl p-0.5 bg-[var(--mika-bg-elevated)] border border-[var(--mika-border-subtle)] shrink-0">
          <button
            type="button"
            onClick={() => setIndexMode('folder')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              indexMode === 'folder'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-[var(--mika-text-secondary)] hover:text-[var(--mika-text-primary)]'
            }`}
          >
            <FolderPlus size={11} />
            <span>Index Folder</span>
          </button>
          <button
            type="button"
            onClick={() => setIndexMode('files')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              indexMode === 'files'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-[var(--mika-text-secondary)] hover:text-[var(--mika-text-primary)]'
            }`}
          >
            <Upload size={11} />
            <span>Upload Docs/Code</span>
          </button>
        </div>
      </div>

      {indexMode === 'folder' ? (
        <form onSubmit={handleIndexFolder} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            value={wsName}
            onChange={(e) => setWsName(e.target.value)}
            placeholder="Workspace name (optional)"
            className="sm:col-span-4 px-3 py-2 rounded-xl text-xs border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-canvas)] text-[var(--mika-text-primary)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          <input
            type="text"
            value={folderPath}
            onChange={(e) => setFolderPath(e.target.value)}
            placeholder="/path/to/project/folder"
            aria-label="Local folder path"
            className="sm:col-span-6 px-3 py-2 rounded-xl text-xs border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-canvas)] text-[var(--mika-text-primary)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          <button
            type="submit"
            disabled={isIndexing || !folderPath.trim()}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer"
          >
            {isIndexing ? <Loader2 size={13} className="animate-spin" /> : <FolderPlus size={13} />}
            <span>{isIndexing ? 'Indexing...' : 'Index'}</span>
          </button>
        </form>
      ) : (
        <form onSubmit={handleIndexFiles} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
          <input
            type="text"
            value={wsName}
            onChange={(e) => setWsName(e.target.value)}
            placeholder="Workspace name (optional)"
            className="sm:col-span-4 px-3 py-2 rounded-xl text-xs border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-canvas)] text-[var(--mika-text-primary)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.md,.txt,.py,.js,.jsx,.ts,.tsx,.json,.html,.css"
            onChange={(e) => setSelectedFiles(Array.from(e.target.files || []))}
            className="sm:col-span-6 text-xs text-[var(--mika-text-secondary)] file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-500/10 file:text-emerald-700 dark:file:text-emerald-300 hover:file:bg-emerald-500/20 cursor-pointer"
          />
          <button
            type="submit"
            disabled={isIndexing || selectedFiles.length === 0}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer"
          >
            {isIndexing ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
            <span>{isIndexing ? 'Indexing...' : 'Upload'}</span>
          </button>
        </form>
      )}

      {error && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <span className="break-words">{error}</span>
        </div>
      )}

      {workspaces.length > 0 && (
        <div className="space-y-2 pt-1">
          {workspaces.map((ws) => (
            <div
              key={ws.id}
              className="rounded-xl border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-canvas)] px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-[var(--mika-text-primary)] truncate">
                    {ws.name}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-[var(--mika-text-secondary)]">
                    {ws.file_count} files
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-[var(--mika-text-secondary)]">
                    {ws.node_count} nodes
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-[var(--mika-text-secondary)]">
                    {ws.edge_count} edges
                  </span>
                </div>
                {ws.source_path && (
                  <p className="text-[10px] text-[var(--mika-text-muted)] truncate mt-0.5">
                    {ws.source_path}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleViewGraph(ws)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--mika-bg-surface)] hover:bg-slate-100 dark:hover:bg-slate-800 text-[var(--mika-text-primary)] border border-[var(--mika-border-subtle)] transition-colors cursor-pointer"
                >
                  <Eye size={11} />
                  <span>{activeGraph?.workspaceId === ws.id ? 'Hide Graph' : 'View Graph'}</span>
                </button>
                {onAskInChat && (
                  <button
                    type="button"
                    onClick={() => onAskInChat(`Ask about Knowledge Brain workspace "${ws.name}" (${ws.id}): `)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                  >
                    <MessageSquarePlus size={11} />
                    <span>Ask in Chat</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDeleteWorkspace(ws.id)}
                  className="p-1.5 rounded-lg text-[var(--mika-text-muted)] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  title="Delete workspace"
                  aria-label={`Delete ${ws.name}`}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeGraph && (
        <GraphSvgPreview
          graphData={activeGraph.data}
          workspaceName={activeGraph.name}
          onClose={() => setActiveGraph(null)}
        />
      )}
    </div>
  );
}
