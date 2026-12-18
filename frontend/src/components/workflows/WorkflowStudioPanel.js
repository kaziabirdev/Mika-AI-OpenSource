import React, { useState, useEffect, useRef } from 'react';
import {
  Workflow,
  Play,
  Plus,
  Trash2,
  History,
  ChevronDown,
  ChevronRight,
  Save,
  X,
  WifiOff
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/apiConfig';
import WorkflowStepEditor from './WorkflowStepEditor';
import WorkflowRunViewer from './WorkflowRunViewer';

export default function WorkflowStudioPanel({
  hasWallpaper = false,
  internetEnabled = true,
  onSendToChat = null
}) {
  const [templates, setTemplates] = useState([]);
  const [customCrews, setCustomCrews] = useState([]);
  const [recentRuns, setRecentRuns] = useState([]);
  const [selectedId, setSelectedId] = useState('codebase_audit_crew');
  const [taskInput, setTaskInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [runState, setRunState] = useState(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [error, setError] = useState('');

  // Custom crew builder state
  const [builderName, setBuilderName] = useState('');
  const [builderDesc, setBuilderDesc] = useState('');
  const [builderSteps, setBuilderSteps] = useState([
    { id: 'step_1', name: 'Explorer', role: 'Explorer', tool: 'knowledge_graph', prompt_template: '{{input}}', tool_args: {} },
    { id: 'step_2', name: 'Reviewer', role: 'Analyst', tool: 'llm_only', prompt_template: 'Analyze:\n\n{{prev_output}}', tool_args: {} }
  ]);

  const activeRunIdRef = useRef(null);

  const fetchWorkflows = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/workflows`);
      if (res.ok) {
        const data = await res.json();
        setTemplates(Array.isArray(data?.templates) ? data.templates : []);
        setCustomCrews(Array.isArray(data?.custom) ? data.custom : []);
        setRecentRuns(Array.isArray(data?.recent_runs) ? data.recent_runs : []);
      }
    } catch {}
  };

  useEffect(() => {
    fetchWorkflows();
  }, []);

  const allWorkflows = [...templates, ...customCrews];
  const selectedWorkflow = allWorkflows.find((w) => w.id === selectedId) || templates[0] || null;

  const handleRunCrew = async (e) => {
    if (e) e.preventDefault();
    if (!selectedWorkflow || !taskInput.trim()) return;
    setError('');
    setIsRunning(true);

    const initialSteps = (selectedWorkflow.steps || []).map((s, idx) => ({
      step_index: idx + 1,
      step_id: s.id,
      step_name: s.name,
      role: s.role,
      tool: s.tool,
      status: 'queued',
      output: ''
    }));
    setRunState({
      workflow_id: selectedWorkflow.id,
      workflow_name: selectedWorkflow.name,
      status: 'running',
      steps: initialSteps,
      final_output: '',
      media: [],
      sources: []
    });

    try {
      const res = await fetch(`${API_BASE_URL}/api/workflows/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workflow_id: selectedWorkflow.id,
          input: taskInput.trim(),
          internet_enabled: internetEnabled,
          stream: true
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setError(errData?.error || `Workflow failed (${res.status})`);
        setIsRunning(false);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        setIsRunning(false);
        return;
      }
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        for (const chunk of parts) {
          const line = chunk.trim();
          if (!line.startsWith('data:')) continue;
          try {
            const ev = JSON.parse(line.slice(5).trim());
            if (ev.run_id) activeRunIdRef.current = ev.run_id;
            if (ev.event === 'step_started') {
              setRunState((prev) => prev ? {
                ...prev,
                steps: prev.steps.map((st, idx) =>
                  idx + 1 === ev.step_index ? { ...st, status: 'running' } : st
                )
              } : prev);
            } else if (ev.event === 'step_done' || ev.event === 'step_error') {
              setRunState((prev) => prev ? {
                ...prev,
                steps: prev.steps.map((st, idx) =>
                  idx + 1 === ev.step_index ? { ...st, ...ev } : st
                )
              } : prev);
            } else if (ev.event === 'workflow_done') {
              setRunState((prev) => prev ? {
                ...prev,
                status: ev.status,
                final_output: ev.final_output || '',
                media: ev.media || [],
                sources: ev.sources || []
              } : prev);
            }
          } catch {}
        }
      }
      fetchWorkflows();
    } catch (err) {
      setError(err?.message || 'Network error running workflow.');
    } finally {
      activeRunIdRef.current = null;
      setIsRunning(false);
    }
  };

  const handleStopRun = async () => {
    const rid = activeRunIdRef.current;
    if (!rid) return;
    try {
      await fetch(`${API_BASE_URL}/api/workflows/runs/${encodeURIComponent(rid)}/cancel`, {
        method: 'POST'
      });
    } catch {}
  };

  const handleSaveCustomCrew = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/workflows`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: builderName.trim(),
          description: builderDesc.trim(),
          steps: builderSteps
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Failed to save custom crew.');
        return;
      }
      setShowBuilder(false);
      setBuilderName('');
      setBuilderDesc('');
      setSelectedId(data.id);
      fetchWorkflows();
    } catch (err) {
      setError(err?.message || 'Failed to save custom crew.');
    }
  };

  const handleDeleteCustom = async (id, e) => {
    e.stopPropagation();
    try {
      const res = await fetch(`${API_BASE_URL}/api/workflows/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        if (selectedId === id) setSelectedId('codebase_audit_crew');
        fetchWorkflows();
      }
    } catch {}
  };

  const handleDeleteRun = async (id, e) => {
    e.stopPropagation();
    try {
      const res = await fetch(`${API_BASE_URL}/api/workflows/runs/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) fetchWorkflows();
    } catch {}
  };

  return (
    <div
      className={`mt-5 rounded-2xl border p-4 transition-colors ${
        hasWallpaper
          ? 'bg-[var(--mika-surface)]/80 backdrop-blur-md border-[var(--mika-border)]'
          : 'bg-[var(--mika-surface-2)]/70 border-[var(--mika-border)]'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <Workflow className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--mika-text)]">
              Multi-Agent Workflow Studio (Crews)
            </h3>
            <p className="text-xs text-[var(--mika-text-muted)]">
              Sequential PocketFlow/CrewAI pipelines chaining GraphRAG, Sandbox, Podcast & Motion
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowBuilder((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] hover:border-indigo-500/40"
        >
          {showBuilder ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {showBuilder ? 'Close Builder' : 'New Custom Crew'}
        </button>
      </div>

      {/* Custom Crew Builder */}
      {showBuilder && (
        <form onSubmit={handleSaveCustomCrew} className="mb-4 p-3 rounded-xl border border-indigo-500/30 bg-[var(--mika-surface)]/80 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={builderName}
              onChange={(e) => setBuilderName(e.target.value)}
              placeholder="Custom crew name..."
              className="px-3 py-1.5 text-xs rounded-xl bg-[var(--mika-surface-2)] border border-[var(--mika-border)] text-[var(--mika-text)]"
            />
            <input
              type="text"
              value={builderDesc}
              onChange={(e) => setBuilderDesc(e.target.value)}
              placeholder="Short description..."
              className="px-3 py-1.5 text-xs rounded-xl bg-[var(--mika-surface-2)] border border-[var(--mika-border)] text-[var(--mika-text)]"
            />
          </div>

          <WorkflowStepEditor steps={builderSteps} onChange={setBuilderSteps} />

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white"
            >
              <Save className="w-3.5 h-3.5" />
              Save Custom Crew
            </button>
          </div>
        </form>
      )}

      {/* Crew Selector Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
        {allWorkflows.map((wf) => {
          const active = selectedWorkflow?.id === wf.id;
          const onlineBlocked = !internetEnabled && wf.offline_capable === false;
          return (
            <div
              key={wf.id}
              onClick={() => setSelectedId(wf.id)}
              className={`group relative p-2.5 rounded-xl border cursor-pointer transition-colors ${
                active
                  ? 'bg-indigo-500/10 border-indigo-500/40'
                  : 'bg-[var(--mika-surface)] border-[var(--mika-border)] hover:border-indigo-500/30'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div title={wf.name} className="text-xs font-semibold text-[var(--mika-text)] leading-snug">
                  {wf.name}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onlineBlocked && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-300">
                      <WifiOff className="w-2.5 h-2.5" />
                      Online
                    </span>
                  )}
                  {!wf.is_template && (
                    <button
                      type="button"
                      onClick={(e) => handleDeleteCustom(wf.id, e)}
                      title="Delete custom crew"
                      aria-label={`Delete custom crew ${wf.name}`}
                      className="opacity-70 group-hover:opacity-100 p-0.5 text-[var(--mika-text-muted)] hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-[var(--mika-text-muted)] line-clamp-2 mt-0.5">
                {wf.description || `${(wf.steps || []).length} sequential agents`}
              </p>
              <div className="flex flex-wrap items-center gap-1 mt-1.5">
                {(wf.steps || []).map((st, i) => (
                  <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--mika-surface-2)] text-[var(--mika-text-muted)]">
                    {st.role}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Run Input */}
      <form onSubmit={handleRunCrew} className="flex flex-wrap sm:flex-nowrap items-center gap-2 mb-3">
        <input
          type="text"
          value={taskInput}
          onChange={(e) => setTaskInput(e.target.value)}
          placeholder="Enter topic, URL, Python task, or audit query for the crew..."
          className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
        <button
          type="submit"
          disabled={isRunning || !taskInput.trim() || !selectedWorkflow}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 shrink-0"
        >
          <Play className="w-3.5 h-3.5" />
          {isRunning ? 'Running Crew...' : 'Run Crew'}
        </button>
      </form>

      {error && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Live Run Viewer */}
      <WorkflowRunViewer
        runState={runState}
        isRunning={isRunning}
        onStopRun={handleStopRun}
        onSendToChat={onSendToChat}
      />

      {/* Collapsible Recent Runs */}
      {recentRuns.length > 0 && (
        <div className="mt-3 pt-2 border-t border-[var(--mika-border)]">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]"
          >
            <History className="w-3.5 h-3.5" />
            Recent Runs ({recentRuns.length})
            {showHistory ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>

          {showHistory && (
            <div className="mt-2 space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {recentRuns.map((r) => (
                <div
                  key={r.id}
                  onClick={() => setRunState({
                    workflow_id: r.workflow_id,
                    workflow_name: r.workflow_name,
                    status: r.status,
                    steps: r.step_results || [],
                    final_output: r.final_output || ''
                  })}
                  className="group flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] cursor-pointer hover:border-indigo-500/30 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[var(--mika-text)]">{r.workflow_name}</span>
                    <span className="text-[var(--mika-text-muted)] ml-2 truncate">· {r.user_input}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] text-[var(--mika-text-muted)]">{r.status}</span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteRun(r.id, e)}
                      title="Delete workflow run"
                      aria-label={`Delete run ${r.workflow_name}`}
                      className="opacity-70 group-hover:opacity-100 p-0.5 text-[var(--mika-text-muted)] hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
