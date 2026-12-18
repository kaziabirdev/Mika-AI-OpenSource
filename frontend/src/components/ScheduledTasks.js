import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CalendarClock,
  Plus,
  Play,
  Edit3,
  Trash2,
  History,
  Copy,
  MessageSquarePlus,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Clock,
  Globe,
  X,
  Sparkles
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';

const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const STARTER_TEMPLATES = [
  {
    name: 'Daily AI & Tech Briefing',
    prompt: 'Summarize the most important AI, software engineering, and developer tool updates from today in crisp bullet points.',
    schedule_type: 'daily',
    time_of_day: '08:30',
    web_search: true
  },
  {
    name: 'Evening Reflection Prompt',
    prompt: 'Give me 3 thoughtful evening reflection questions to review my progress, energy, and top priority for tomorrow.',
    schedule_type: 'daily',
    time_of_day: '21:00',
    web_search: false
  },
  {
    name: 'Weekly Code & Goal Review',
    prompt: 'Create a structured weekly review checklist covering shipped code, technical debt, learning goals, and next week’s focus.',
    schedule_type: 'weekly',
    day_of_week: 4,
    time_of_day: '17:00',
    web_search: false
  }
];

function formatScheduleLabel(task) {
  const type = task.schedule_type || 'daily';
  if (type === 'daily') return `Daily at ${task.time_of_day || '09:00'}`;
  if (type === 'weekly') {
    const day = DAYS_OF_WEEK[(Number(task.day_of_week) || 0) % 7];
    return `Weekly on ${day} at ${task.time_of_day || '09:00'}`;
  }
  if (type === 'interval') return `Every ${task.interval_hours || 6}h`;
  if (type === 'once') {
    if (!task.run_at) return 'Once';
    try {
      return `Once · ${new Date(task.run_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
    } catch {
      return 'Once';
    }
  }
  return 'Scheduled';
}

function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

export default function ScheduledTasks({
  activeLlmId = '',
  availableModels = [],
  onOpenInChat,
  onTasksCountChange,
  triggerToast,
  currentWallpaper = ''
}) {
  const [tasks, setTasks] = useState([]);
  const [schedulerRunning, setSchedulerRunning] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [formName, setFormName] = useState('');
  const [formPrompt, setFormPrompt] = useState('');
  const [formScheduleType, setFormScheduleType] = useState('daily');
  const [formTimeOfDay, setFormTimeOfDay] = useState('09:00');
  const [formDayOfWeek, setFormDayOfWeek] = useState(0);
  const [formIntervalHours, setFormIntervalHours] = useState(6);
  const [formRunAt, setFormRunAt] = useState('');
  const [formModel, setFormModel] = useState('');
  const [formWebSearch, setFormWebSearch] = useState(false);

  const hasWallpaper = Boolean(currentWallpaper);

  const notify = useCallback((message, options = {}) => {
    if (triggerToast) {
      triggerToast(message, options);
    } else {
      window.dispatchEvent(new CustomEvent('mika_toast', { detail: { message, ...options } }));
    }
  }, [triggerToast]);

  const fetchTasks = useCallback(async (silent = false) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/tasks`);
      if (!res.ok) return;
      const data = await res.json();
      const list = Array.isArray(data.tasks) ? data.tasks : [];
      setTasks(list);
      setSchedulerRunning(Boolean(data.scheduler_running));
      if (onTasksCountChange) {
        onTasksCountChange(list.filter(t => t.enabled).length);
      }
    } catch {
      if (!silent) notify('Could not load scheduled tasks', { type: 'error' });
    } finally {
      setIsLoading(false);
    }
  }, [onTasksCountChange, notify]);

  useEffect(() => {
    fetchTasks(false);
    const interval = setInterval(() => fetchTasks(true), 5000);
    return () => clearInterval(interval);
  }, [fetchTasks]);

  useEffect(() => {
    if (!isModalOpen && !deleteTarget) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsModalOpen(false);
        setDeleteTarget(null);
      }
    };
    window.addEventListener('keydown', handleEsc, true);
    return () => window.removeEventListener('keydown', handleEsc, true);
  }, [isModalOpen, deleteTarget]);

  const openCreateModal = (template = null) => {
    setEditingTask(null);
    setFormName(template?.name || '');
    setFormPrompt(template?.prompt || '');
    setFormScheduleType(template?.schedule_type || 'daily');
    setFormTimeOfDay(template?.time_of_day || '09:00');
    setFormDayOfWeek(template?.day_of_week ?? 0);
    setFormIntervalHours(template?.interval_hours || 6);
    const defaultOnce = new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 16);
    setFormRunAt(defaultOnce);
    setFormModel(activeLlmId || '');
    setFormWebSearch(Boolean(template?.web_search));
    setIsModalOpen(true);
  };

  const openEditModal = (task) => {
    setEditingTask(task);
    setFormName(task.name || '');
    setFormPrompt(task.prompt || '');
    setFormScheduleType(task.schedule_type || 'daily');
    setFormTimeOfDay(task.time_of_day || '09:00');
    setFormDayOfWeek(task.day_of_week ?? 0);
    setFormIntervalHours(task.interval_hours || 6);
    setFormRunAt(task.run_at ? String(task.run_at).slice(0, 16) : '');
    setFormModel(task.model || '');
    setFormWebSearch(Boolean(task.web_search));
    setIsModalOpen(true);
  };

  const handleSaveTask = async (e) => {
    if (e) e.preventDefault();
    if (!formName.trim() || !formPrompt.trim()) return;

    const body = {
      name: formName.trim(),
      prompt: formPrompt.trim(),
      schedule_type: formScheduleType,
      time_of_day: formTimeOfDay,
      day_of_week: Number(formDayOfWeek),
      interval_hours: Math.max(1, Number(formIntervalHours) || 6),
      run_at: formScheduleType === 'once' ? formRunAt : null,
      model: formModel,
      web_search: formWebSearch
    };

    try {
      const url = editingTask
        ? `${API_BASE_URL}/api/tasks/${editingTask.id}`
        : `${API_BASE_URL}/api/tasks`;
      const method = editingTask ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error('Failed to save task');
      setIsModalOpen(false);
      notify(editingTask ? 'Task updated' : 'Scheduled task created');
      fetchTasks(true);
    } catch {
      notify('Failed to save task', { type: 'error' });
    }
  };

  const handleToggleEnabled = async (task) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/tasks/${task.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !task.enabled })
      });
      if (res.ok) fetchTasks(true);
    } catch {
      notify('Failed to update task', { type: 'error' });
    }
  };

  const handleRunNow = async (task) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/tasks/${task.id}/run`, { method: 'POST' });
      if (!res.ok) throw new Error('Run failed');
      setExpandedTaskId(task.id);
      notify(`Running "${task.name}"...`);
      fetchTasks(true);
    } catch {
      notify('Failed to run task', { type: 'error' });
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const tid = deleteTarget.id;
    setDeleteTarget(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/tasks/${tid}`, { method: 'DELETE' });
      if (res.ok) {
        notify('Task deleted');
        fetchTasks(true);
      }
    } catch {
      notify('Failed to delete task', { type: 'error' });
    }
  };

  const handleCopyOutput = async (text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      notify('Output copied to clipboard');
    } catch {
      notify('Failed to copy output', { type: 'error' });
    }
  };

  return (
    <div className={`flex-1 min-h-0 flex flex-col overflow-hidden ${
      hasWallpaper ? 'bg-transparent' : 'bg-white dark:bg-[#0B0F19]'
    }`}>
      {/* Header */}
      <div className={`px-6 pt-16 pb-4 border-b shrink-0 ${
        hasWallpaper
          ? 'border-gray-200/60 dark:border-white/10 bg-white/40 dark:bg-black/25 backdrop-blur-md'
          : 'border-slate-200/80 dark:border-slate-800/80'
      }`}>
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CalendarClock size={17} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white leading-tight">
                  Scheduled Tasks
                </h1>
                <span className={`inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                  schedulerRunning
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-500/30'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${schedulerRunning ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                  <span>{schedulerRunning ? 'Scheduler active' : 'Scheduler paused'}</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Automate recurring prompts, briefings, and local/cloud workflows
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openCreateModal(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-xs cursor-pointer self-start sm:self-auto"
          >
            <Plus size={14} />
            <span>New Task</span>
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-6">
        <div className="max-w-5xl mx-auto">
          {isLoading ? (
            <div className="py-16 flex items-center justify-center text-slate-400 gap-2 text-xs">
              <Loader2 size={16} className="animate-spin" />
              <span>Loading scheduled tasks...</span>
            </div>
          ) : tasks.length === 0 ? (
            <div className="py-10 flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500 flex items-center justify-center mb-3">
                <CalendarClock size={22} />
              </div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                No scheduled tasks yet
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md leading-relaxed">
                Create an automated prompt to run daily, weekly, or at fixed intervals—or start from a template below.
              </p>

              <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-3 w-full text-left">
                {STARTER_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.name}
                    type="button"
                    onClick={() => openCreateModal(tpl)}
                    className={`p-4 rounded-2xl border transition-all cursor-pointer group flex flex-col justify-between gap-2.5 ${
                      hasWallpaper
                        ? 'bg-white/75 dark:bg-black/35 backdrop-blur-md border-gray-200/70 dark:border-white/15 hover:border-emerald-500/50'
                        : 'bg-white dark:bg-[#11151f] border-slate-200/80 dark:border-slate-800 hover:border-emerald-500/50'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <Sparkles size={11} />
                          <span>Template</span>
                        </span>
                        <span className="text-[10px] text-slate-400">{formatScheduleLabel(tpl)}</span>
                      </div>
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                        {tpl.name}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {tpl.prompt}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {tasks.map((task) => {
                const isExpanded = expandedTaskId === task.id;
                const latestRun = Array.isArray(task.run_history) && task.run_history.length > 0
                  ? task.run_history[0]
                  : null;
                const status = task.last_status || 'idle';

                return (
                  <div
                    key={task.id}
                    className={`rounded-2xl border transition-all overflow-hidden ${
                      hasWallpaper
                        ? 'bg-white/75 dark:bg-black/35 backdrop-blur-md border-gray-200/70 dark:border-white/15'
                        : 'bg-white dark:bg-[#11151f] border-slate-200/80 dark:border-slate-800'
                    }`}
                  >
                    <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {task.name}
                          </h3>
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            <Clock size={10} />
                            <span>{formatScheduleLabel(task)}</span>
                          </span>
                          {task.web_search && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300">
                              <Globe size={10} />
                              <span>Web</span>
                            </span>
                          )}
                          <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            status === 'running'
                              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : status === 'success'
                              ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : status === 'error'
                              ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          }`}>
                            {status === 'running' && <Loader2 size={10} className="animate-spin" />}
                            {status === 'success' && <CheckCircle2 size={10} />}
                            {status === 'error' && <AlertCircle size={10} />}
                            <span className="capitalize">{status}</span>
                          </span>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                          {task.prompt}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
                          <span>Next run: {task.enabled ? formatDateTime(task.next_run_at) : 'Paused'}</span>
                          {task.last_run_at && <span>Last run: {formatDateTime(task.last_run_at)}</span>}
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRunNow(task)}
                          disabled={status === 'running'}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 disabled:opacity-50 transition-colors cursor-pointer"
                          title="Run now"
                        >
                          <Play size={12} />
                          <span>Run now</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                            isExpanded
                              ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                          }`}
                          title="History & Output"
                        >
                          <History size={12} />
                          <span>Output</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(task)}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          title="Edit task"
                        >
                          <Edit3 size={14} />
                        </button>

                        <button
                          type="button"
                          onClick={() => setDeleteTarget(task)}
                          className="p-1.5 rounded-xl text-rose-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                          title="Delete task"
                        >
                          <Trash2 size={14} />
                        </button>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(task.enabled)}
                          onClick={() => handleToggleEnabled(task)}
                          className={`ml-1 relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                            task.enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                          title={task.enabled ? 'Disable task' : 'Enable task'}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                              task.enabled ? 'translate-x-[18px]' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Expanded Output Viewer */}
                    {isExpanded && (
                      <div className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-black/20">
                        {!latestRun ? (
                          <p className="text-xs text-slate-400 dark:text-slate-500 italic">
                            No runs yet. Click &ldquo;Run now&rdquo; to execute this task immediately.
                          </p>
                        ) : latestRun.status === 'error' ? (
                          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300">
                            <strong>Error:</strong> {latestRun.error || 'Task execution failed.'}
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Latest output · {formatDateTime(latestRun.completed_at)} {latestRun.model ? `· ${latestRun.model}` : ''}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleCopyOutput(latestRun.output)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                                >
                                  <Copy size={11} />
                                  <span>Copy output</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenInChat?.(task, latestRun)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors cursor-pointer"
                                >
                                  <MessageSquarePlus size={11} />
                                  <span>Open in chat</span>
                                </button>
                              </div>
                            </div>
                            <div className="p-3.5 rounded-xl bg-white dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
                              {latestRun.output}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Task Modal */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {isModalOpen && (
            <motion.div
              key="task-modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              onClick={(e) => {
                if (e.target === e.currentTarget) setIsModalOpen(false);
              }}
              className="fixed inset-0 z-[130] bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <motion.form
                onSubmit={handleSaveTask}
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.15 }}
                role="dialog"
                aria-modal="true"
                aria-label={editingTask ? 'Edit scheduled task' : 'Create scheduled task'}
                className="w-full max-w-lg rounded-2xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col"
              >
                <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                      <CalendarClock size={16} />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {editingTask ? 'Edit Scheduled Task' : 'New Scheduled Task'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    aria-label="Close"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                </div>

                <div className="p-5 space-y-4 max-h-[72vh] overflow-y-auto">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Task name
                    </label>
                    <input
                      type="text"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="e.g. Daily AI Briefing"
                      autoFocus
                      className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:border-emerald-500 outline-none text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Prompt
                    </label>
                    <textarea
                      rows={3}
                      value={formPrompt}
                      onChange={(e) => setFormPrompt(e.target.value)}
                      placeholder="What should Mika AI do when this task runs?"
                      className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:border-emerald-500 outline-none text-slate-900 dark:text-white resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Schedule
                      </label>
                      <select
                        value={formScheduleType}
                        onChange={(e) => setFormScheduleType(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:border-emerald-500 outline-none text-slate-900 dark:text-white"
                      >
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="interval">Every X Hours</option>
                        <option value="once">Once</option>
                      </select>
                    </div>

                    {(formScheduleType === 'daily' || formScheduleType === 'weekly') && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          Time of day
                        </label>
                        <input
                          type="time"
                          value={formTimeOfDay}
                          onChange={(e) => setFormTimeOfDay(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:border-emerald-500 outline-none text-slate-900 dark:text-white"
                        />
                      </div>
                    )}

                    {formScheduleType === 'interval' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          Interval (hours)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={168}
                          value={formIntervalHours}
                          onChange={(e) => setFormIntervalHours(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:border-emerald-500 outline-none text-slate-900 dark:text-white"
                        />
                      </div>
                    )}

                    {formScheduleType === 'once' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                          Run at
                        </label>
                        <input
                          type="datetime-local"
                          value={formRunAt}
                          onChange={(e) => setFormRunAt(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:border-emerald-500 outline-none text-slate-900 dark:text-white"
                        />
                      </div>
                    )}
                  </div>

                  {formScheduleType === 'weekly' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Day of week
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {DAYS_OF_WEEK.map((d, idx) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setFormDayOfWeek(idx)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                              Number(formDayOfWeek) === idx
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Model (optional)
                    </label>
                    <select
                      value={formModel}
                      onChange={(e) => setFormModel(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:border-emerald-500 outline-none text-slate-900 dark:text-white"
                    >
                      <option value="">Default / Active model</option>
                      {(availableModels || []).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name || m.id}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
                    <div className="flex items-center gap-2">
                      <Globe size={14} className="text-sky-500 shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Web Search
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Ground scheduled runs with live web results
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={formWebSearch}
                      onClick={() => setFormWebSearch(prev => !prev)}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        formWebSearch ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          formWebSearch ? 'translate-x-[18px]' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!formName.trim() || !formPrompt.trim()}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm cursor-pointer"
                  >
                    {editingTask ? 'Save changes' : 'Create task'}
                  </button>
                </div>
              </motion.form>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Delete Confirmation Modal */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {deleteTarget && (
            <motion.div
              key="delete-task-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              onClick={(e) => {
                if (e.target === e.currentTarget) setDeleteTarget(null);
              }}
              className="fixed inset-0 z-[130] bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.15 }}
                role="alertdialog"
                aria-modal="true"
                className="bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xl max-w-md w-full p-6 text-left select-none"
              >
                <div className="flex items-start gap-4">
                  <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-500/25 flex items-center justify-center shrink-0">
                    <Trash2 size={20} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">Delete scheduled task?</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                      Are you sure you want to delete &ldquo;{deleteTarget.name}&rdquo;? Its run history will also be removed.
                    </p>
                  </div>
                </div>
                <div className="mt-6 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(null)}
                    className="px-4 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmDelete}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-red-600 hover:bg-red-700 transition-colors shadow-sm cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}
