import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Plug,
  Plus,
  RefreshCw,
  Trash2,
  FolderOpen,
  GitBranch,
  Network,
  Globe,
  ChevronDown,
  ChevronUp,
  X,
  AlertCircle,
  Loader2,
  FileJson,
  Wrench
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';

const MCP_PRESETS = [
  {
    id: 'filesystem',
    name: 'Filesystem',
    description: 'Read, search & manage allowed local workspace files.',
    transport: 'stdio',
    command: 'npx',
    args: '-y @modelcontextprotocol/server-filesystem .',
    icon: FolderOpen
  },
  {
    id: 'git',
    name: 'Git',
    description: 'Inspect git status, diffs, commits & branch history.',
    transport: 'stdio',
    command: 'uvx',
    args: 'mcp-server-git',
    icon: GitBranch
  },
  {
    id: 'memory',
    name: 'Memory Graph',
    description: 'Persistent knowledge-graph memory across sessions.',
    transport: 'stdio',
    command: 'npx',
    args: '-y @modelcontextprotocol/server-memory',
    icon: Network
  },
  {
    id: 'fetch',
    name: 'Fetch Web',
    description: 'Fetch web pages and convert HTML cleanly to Markdown.',
    transport: 'stdio',
    command: 'npx',
    args: '-y @modelcontextprotocol/server-fetch',
    icon: Globe
  }
];

const JSON_IMPORT_PLACEHOLDER = `{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "."]
    }
  }
}`;

export default function MCPHubPanel({
  searchQuery = '',
  hasWallpaper = false,
  internetEnabled = true
}) {
  const [servers, setServers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyServerIds, setBusyServerIds] = useState({});
  const [expandedTools, setExpandedTools] = useState({});

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState('form'); // 'form' | 'json'
  const [formName, setFormName] = useState('');
  const [formTransport, setFormTransport] = useState('stdio');
  const [formCommand, setFormCommand] = useState('');
  const [formArgs, setFormArgs] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formJson, setFormJson] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');
  const [panelError, setPanelError] = useState('');

  const fetchServers = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/mcp/servers`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.servers)) {
          setServers(data.servers);
        }
      }
    } catch {
      // Keep UI quiet on transient fetch failure
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchServers();
  }, [fetchServers]);

  useEffect(() => {
    if (!isModalOpen) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc, true);
    return () => window.removeEventListener('keydown', handleEsc, true);
  }, [isModalOpen]);

  const openAddModal = (preset = null) => {
    setModalError('');
    if (preset) {
      setModalTab('form');
      setFormName(preset.name || '');
      setFormTransport(preset.transport || 'stdio');
      setFormCommand(preset.command || '');
      setFormArgs(preset.args || '');
      setFormUrl(preset.url || '');
    } else {
      setModalTab('form');
      setFormName('');
      setFormTransport('stdio');
      setFormCommand('npx');
      setFormArgs('');
      setFormUrl('');
    }
    setFormJson('');
    setIsModalOpen(true);
  };

  const handleAddSubmit = async (e) => {
    if (e) e.preventDefault();
    setModalError('');
    setPanelError('');

    let payload;
    if (modalTab === 'json') {
      const raw = formJson.trim();
      if (!raw) {
        setModalError('Paste a valid mcpServers JSON configuration.');
        return;
      }
      try {
        payload = JSON.parse(raw);
      } catch (err) {
        setModalError(`Invalid JSON: ${err.message}`);
        return;
      }
      if (typeof payload !== 'object' || Array.isArray(payload)) {
        setModalError('JSON root must be an object containing "mcpServers" or server fields.');
        return;
      }
      payload = { ...payload, internet_enabled: Boolean(internetEnabled) };
    } else {
      const cleanName = formName.trim();
      if (!cleanName) {
        setModalError('Server name is required.');
        return;
      }
      if (formTransport === 'http') {
        if (!formUrl.trim()) {
          setModalError('Remote URL (http:// or https://) is required.');
          return;
        }
        payload = {
          name: cleanName,
          transport: 'http',
          url: formUrl.trim(),
          internet_enabled: Boolean(internetEnabled)
        };
      } else {
        if (!formCommand.trim()) {
          setModalError('Command (e.g., npx, uvx, python) is required.');
          return;
        }
        payload = {
          name: cleanName,
          transport: 'stdio',
          command: formCommand.trim(),
          args: formArgs.trim() ? formArgs.trim().split(/\s+/) : [],
          internet_enabled: Boolean(internetEnabled)
        };
      }
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/mcp/servers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalError(data?.error || `Failed to add MCP server (${res.status})`);
        return;
      }
      if (Array.isArray(data?.servers)) {
        setServers(data.servers);
      } else {
        await fetchServers();
      }
      setIsModalOpen(false);
    } catch (err) {
      setModalError(err?.message || 'Network error adding MCP server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleServer = async (srv) => {
    setPanelError('');
    setBusyServerIds(prev => ({ ...prev, [srv.id]: true }));
    try {
      const res = await fetch(`${API_BASE_URL}/api/mcp/servers/${encodeURIComponent(srv.id)}/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: !srv.enabled,
          internet_enabled: Boolean(internetEnabled)
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPanelError(data?.error || 'Failed to toggle MCP server.');
        return;
      }
      if (Array.isArray(data?.servers)) {
        setServers(data.servers);
      }
    } catch (err) {
      setPanelError(err?.message || 'Network error toggling MCP server.');
    } finally {
      setBusyServerIds(prev => ({ ...prev, [srv.id]: false }));
    }
  };

  const handleRefreshServer = async (srv) => {
    setPanelError('');
    setBusyServerIds(prev => ({ ...prev, [srv.id]: true }));
    try {
      const res = await fetch(`${API_BASE_URL}/api/mcp/servers/${encodeURIComponent(srv.id)}/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ internet_enabled: Boolean(internetEnabled) })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPanelError(data?.error || 'Failed to refresh MCP server.');
        return;
      }
      if (Array.isArray(data?.servers)) {
        setServers(data.servers);
      }
    } catch (err) {
      setPanelError(err?.message || 'Network error refreshing MCP server.');
    } finally {
      setBusyServerIds(prev => ({ ...prev, [srv.id]: false }));
    }
  };

  const handleDeleteServer = async (srv) => {
    setPanelError('');
    setBusyServerIds(prev => ({ ...prev, [srv.id]: true }));
    try {
      const res = await fetch(`${API_BASE_URL}/api/mcp/servers/${encodeURIComponent(srv.id)}`, {
        method: 'DELETE'
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPanelError(data?.error || 'Failed to delete MCP server.');
        return;
      }
      if (Array.isArray(data?.servers)) {
        setServers(data.servers);
      }
    } catch (err) {
      setPanelError(err?.message || 'Network error deleting MCP server.');
    } finally {
      setBusyServerIds(prev => ({ ...prev, [srv.id]: false }));
    }
  };

  const filteredServers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return servers;
    return servers.filter(s =>
      String(s.name || '').toLowerCase().includes(q) ||
      String(s.command || '').toLowerCase().includes(q) ||
      String(s.url || '').toLowerCase().includes(q) ||
      (s.cached_tools || []).some(t => String(t?.name || '').toLowerCase().includes(q))
    );
  }, [servers, searchQuery]);

  return (
    <div className="mt-8 pt-6 border-t border-slate-200/80 dark:border-slate-800/80 space-y-4">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-sky-500/15 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Plug size={16} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                MCP Servers (Plug &amp; Play)
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700">
                {servers.length} configured
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Connect local stdio or remote HTTP Model Context Protocol tools to Mika&apos;s Intent Router
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openAddModal(null)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-xs cursor-pointer shrink-0"
        >
          <Plus size={13} />
          <span>Add Server</span>
        </button>
      </div>

      {/* Quick-Install Presets */}
      <div className="space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Quick-Install Presets
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {MCP_PRESETS.map((preset) => {
            const Icon = preset.icon;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => openAddModal(preset)}
                className={`text-left rounded-xl border p-3 transition-all cursor-pointer group ${
                  hasWallpaper
                    ? 'bg-white/75 dark:bg-black/35 hover:bg-white dark:hover:bg-black/50 backdrop-blur-md border-gray-200/70 dark:border-white/15'
                    : 'bg-white dark:bg-[#11151f] hover:border-emerald-500/50 border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <Icon size={13} className="text-emerald-500 shrink-0" />
                    <span>{preset.name}</span>
                  </span>
                  <Plus size={12} className="text-slate-400 group-hover:text-emerald-500 transition-colors" />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-snug">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {panelError && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-400">
          <AlertCircle size={14} className="shrink-0" />
          <span>{panelError}</span>
        </div>
      )}

      {/* Server Cards */}
      {isLoading ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 size={14} className="animate-spin" />
          <span>Loading MCP servers...</span>
        </div>
      ) : filteredServers.length === 0 ? (
        <div className={`rounded-2xl border border-dashed p-6 text-center text-xs text-slate-500 dark:text-slate-400 ${
          hasWallpaper
            ? 'bg-white/50 dark:bg-black/25 border-gray-300/70 dark:border-white/15'
            : 'bg-slate-50/70 dark:bg-slate-900/30 border-slate-200 dark:border-slate-800'
        }`}>
          {servers.length === 0
            ? 'No MCP servers connected yet. Pick a Quick-Install preset or click "+ Add Server" to paste Claude Desktop / Cursor JSON.'
            : 'No MCP servers match your search.'}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredServers.map((srv) => {
            const tools = Array.isArray(srv.cached_tools) ? srv.cached_tools : [];
            const isRemote = srv.transport === 'http' || srv.transport === 'sse';
            const isBlockedOffline = isRemote && !internetEnabled && srv.enabled;
            const isBusy = Boolean(busyServerIds[srv.id]);
            const isExpanded = Boolean(expandedTools[srv.id]);

            let statusLabel = 'Disconnected';
            let statusDot = 'bg-slate-400';
            let statusTextClass = 'text-slate-500 dark:text-slate-400';
            if (!srv.enabled) {
              statusLabel = 'Disabled';
            } else if (isBlockedOffline || srv.status === 'offline_blocked') {
              statusLabel = 'Offline (Paused)';
              statusDot = 'bg-amber-500';
              statusTextClass = 'text-amber-600 dark:text-amber-400';
            } else if (srv.status === 'connected') {
              statusLabel = `Connected · ${tools.length} tool${tools.length === 1 ? '' : 's'}`;
              statusDot = 'bg-emerald-500';
              statusTextClass = 'text-emerald-600 dark:text-emerald-400';
            } else if (srv.status === 'error') {
              statusLabel = 'Error';
              statusDot = 'bg-rose-500';
              statusTextClass = 'text-rose-600 dark:text-rose-400';
            }

            return (
              <div
                key={srv.id}
                className={`rounded-2xl border p-4 transition-all ${
                  hasWallpaper
                    ? 'bg-white/75 dark:bg-black/35 backdrop-blur-md border-gray-200/70 dark:border-white/15'
                    : 'bg-white dark:bg-[#11151f] border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {srv.name}
                      </h3>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                        isRemote
                          ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700'
                      }`}>
                        {isRemote ? 'Remote' : 'Local'}
                      </span>
                      <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${statusTextClass}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${statusDot}`} />
                        <span>{statusLabel}</span>
                      </span>
                    </div>

                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      {isRemote
                        ? srv.url
                        : `${srv.command} ${(srv.args || []).join(' ')}`.trim()}
                    </p>

                    {srv.last_error && srv.enabled && !isBlockedOffline && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400 break-words">
                        {srv.last_error}
                      </p>
                    )}
                  </div>

                  {/* Controls */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRefreshServer(srv)}
                      title="Refresh tools/list"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-45"
                    >
                      <RefreshCw size={14} className={isBusy ? 'animate-spin' : ''} />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDeleteServer(srv)}
                      title="Remove server"
                      className="p-1.5 rounded-lg text-rose-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer disabled:opacity-45"
                    >
                      <Trash2 size={14} />
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(srv.enabled)}
                      disabled={isBusy}
                      aria-label={`Toggle ${srv.name}`}
                      onClick={() => handleToggleServer(srv)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                        srv.enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-xs ${
                          srv.enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Expandable Discovered Tool Chips */}
                {tools.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => setExpandedTools(prev => ({ ...prev, [srv.id]: !prev[srv.id] }))}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                    >
                      <Wrench size={11} />
                      <span>{isExpanded ? 'Hide' : 'Show'} discovered tools ({tools.length})</span>
                      {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                    </button>

                    {isExpanded && (
                      <div className="mt-2 flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                        {tools.map((tool) => (
                          <span
                            key={tool.name}
                            title={tool.description || tool.name}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700"
                          >
                            {tool.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Import MCP Server Modal */}
      {typeof document !== 'undefined' && isModalOpen && createPortal(
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setIsModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111622] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Plug size={16} className="text-emerald-500" />
                <h3 className="text-sm font-semibold">Add MCP Server</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="px-5 pt-3">
              <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 w-full">
                <button
                  type="button"
                  onClick={() => { setModalTab('form'); setModalError(''); }}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    modalTab === 'form'
                      ? 'bg-white dark:bg-[#1a2232] text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Plug size={12} />
                  <span>Simple Form</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setModalTab('json'); setModalError(''); }}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    modalTab === 'json'
                      ? 'bg-white dark:bg-[#1a2232] text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <FileJson size={12} />
                  <span>Paste JSON</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleAddSubmit} className="p-5 space-y-3">
              {modalTab === 'form' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Server Name
                      </label>
                      <input
                        type="text"
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        placeholder="e.g. Filesystem"
                        className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Transport
                      </label>
                      <select
                        value={formTransport}
                        onChange={(e) => setFormTransport(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 outline-none focus:border-emerald-500"
                      >
                        <option value="stdio">Local (stdio)</option>
                        <option value="http">Remote (HTTP / SSE)</option>
                      </select>
                    </div>
                  </div>

                  {formTransport === 'stdio' ? (
                    <>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Command
                        </label>
                        <input
                          type="text"
                          value={formCommand}
                          onChange={(e) => setFormCommand(e.target.value)}
                          placeholder="npx, uvx, python, or node"
                          className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Args (space-separated)
                        </label>
                        <input
                          type="text"
                          value={formArgs}
                          onChange={(e) => setFormArgs(e.target.value)}
                          placeholder="-y @modelcontextprotocol/server-filesystem ."
                          className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 outline-none focus:border-emerald-500"
                        />
                      </div>
                    </>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Endpoint URL (HTTP / SSE JSON-RPC)
                      </label>
                      <input
                        type="text"
                        value={formUrl}
                        onChange={(e) => setFormUrl(e.target.value)}
                        placeholder="https://example.com/mcp"
                        className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 outline-none focus:border-emerald-500"
                      />
                    </div>
                  )}
                </>
              ) : (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Claude Desktop / Cursor JSON (`mcpServers`)
                  </label>
                  <textarea
                    rows={7}
                    value={formJson}
                    onChange={(e) => setFormJson(e.target.value)}
                    placeholder={JSON_IMPORT_PLACEHOLDER}
                    className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 outline-none focus:border-emerald-500 resize-none"
                  />
                </div>
              )}

              {modalError && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-400">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Connecting &amp; Discovering...</span>
                    </>
                  ) : (
                    <span>Connect Server</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
