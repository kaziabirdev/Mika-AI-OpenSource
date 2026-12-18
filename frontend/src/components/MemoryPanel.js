import React, { useState, useEffect, useCallback } from 'react';
import {
  Brain,
  Search,
  Plus,
  Pin,
  Edit3,
  Trash2,
  Check,
  X,
  AlertCircle,
  Loader2,
  ShieldCheck
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';

const CATEGORY_OPTIONS = [
  { id: '', label: 'All' },
  { id: 'preference', label: 'Preferences' },
  { id: 'project', label: 'Projects' },
  { id: 'fact', label: 'Facts' },
  { id: 'workflow', label: 'Workflow' }
];

const CATEGORY_STYLES = {
  preference: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  project: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  fact: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25',
  workflow: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25'
};

function formatShortDate(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export default function MemoryPanel({ triggerToast }) {
  const [memories, setMemories] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Add inline form
  const [isAdding, setIsAdding] = useState(false);
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState('preference');
  const [newPinned, setNewPinned] = useState(false);
  const [isSavingNew, setIsSavingNew] = useState(false);

  // Edit inline state
  const [editingId, setEditingId] = useState(null);
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState('fact');

  // Clear all confirmation
  const [confirmClear, setConfirmClear] = useState(false);

  const fetchMemories = useCallback(async (q = searchQuery, cat = selectedCategory) => {
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (cat) params.set('category', cat);
      const qs = params.toString();
      const res = await fetch(`${API_BASE_URL}/api/memory${qs ? `?${qs}` : ''}`);
      if (res.ok) {
        const data = await res.json();
        setMemories(Array.isArray(data?.memories) ? data.memories : []);
        setTotalCount(Number(data?.total_count ?? data?.memories?.length ?? 0));
        if (typeof data?.memory_enabled === 'boolean') {
          setMemoryEnabled(data.memory_enabled);
        }
      }
    } catch {
      // Quiet fallback if offline
    } finally {
      setIsLoading(false);
    }
  }, [searchQuery, selectedCategory]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchMemories(searchQuery, selectedCategory);
    }, 150);
    return () => clearTimeout(timer);
  }, [searchQuery, selectedCategory, fetchMemories]);

  const handleToggleEnabled = async () => {
    setErrorMsg('');
    const nextVal = !memoryEnabled;
    try {
      const res = await fetch(`${API_BASE_URL}/api/memory/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextVal })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && typeof data?.memory_enabled === 'boolean') {
        setMemoryEnabled(data.memory_enabled);
        triggerToast?.(data.memory_enabled ? 'Auto-Memory enabled' : 'Auto-Memory paused');
      }
    } catch {
      setErrorMsg('Failed to update Auto-Memory setting.');
    }
  };

  const handleAddMemory = async (e) => {
    if (e) e.preventDefault();
    const clean = newContent.trim();
    if (!clean) return;
    setErrorMsg('');
    setIsSavingNew(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/memory`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: clean,
          category: newCategory,
          pinned: newPinned,
          importance: newPinned ? 5 : 3
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not save memory.');
        return;
      }
      setNewContent('');
      setNewPinned(false);
      setIsAdding(false);
      await fetchMemories();
      triggerToast?.('Memory saved locally');
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to save memory.');
    } finally {
      setIsSavingNew(false);
    }
  };

  const handleTogglePin = async (mem) => {
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/memory/${mem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pinned: !mem.pinned })
      });
      if (res.ok) {
        await fetchMemories();
      }
    } catch {}
  };

  const handleStartEdit = (mem) => {
    setEditingId(mem.id);
    setEditContent(mem.content);
    setEditCategory(mem.category || 'fact');
    setErrorMsg('');
  };

  const handleSaveEdit = async (memId) => {
    const clean = editContent.trim();
    if (!clean) return;
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/memory/${memId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: clean, category: editCategory })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || 'Failed to update memory.');
        return;
      }
      setEditingId(null);
      await fetchMemories();
      triggerToast?.('Memory updated');
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to update memory.');
    }
  };

  const handleDeleteMemory = async (memId) => {
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/memory/${memId}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        await fetchMemories();
      }
    } catch {}
  };

  const handleClearAll = async () => {
    setErrorMsg('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/memory`, {
        method: 'DELETE'
      });
      if (res.ok) {
        setConfirmClear(false);
        await fetchMemories();
        triggerToast?.('All stored memories cleared');
      }
    } catch {
      setErrorMsg('Failed to clear memories.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100 dark:border-[#2a3038]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
            <Brain size={16} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                Long-Term Memory
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700">
                {totalCount} saved
              </span>
            </div>
            <p className="text-[11px] text-gray-500 dark:text-[#8b949e] flex items-center gap-1 mt-0.5">
              <ShieldCheck size={11} className="text-emerald-500 shrink-0" />
              <span>100% local SQLite storage with automatic secret filtering</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            role="switch"
            aria-checked={memoryEnabled}
            onClick={handleToggleEnabled}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
              memoryEnabled
                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${memoryEnabled ? 'bg-emerald-500' : 'bg-slate-400'}`} />
            <span>Auto-Memory {memoryEnabled ? 'ON' : 'OFF'}</span>
          </button>

          {totalCount > 0 && (
            confirmClear ? (
              <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[11px]">
                <span className="text-rose-600 dark:text-rose-400 font-medium">Clear all?</span>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-1.5 py-0.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 border border-rose-500/20 transition-colors cursor-pointer"
              >
                <Trash2 size={11} />
                <span>Clear All</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Search + Category Filter Chips + Add Memory Button */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search memories..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-[#0d1117] border border-gray-200 dark:border-[#2a3038] text-gray-900 dark:text-white outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="button"
            onClick={() => setIsAdding(prev => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer shrink-0"
          >
            <Plus size={13} />
            <span>Add Memory</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORY_OPTIONS.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id || 'all'}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                    : 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/70 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline Add Memory Form */}
      {isAdding && (
        <form
          onSubmit={handleAddMemory}
          className="p-3 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.04] dark:bg-emerald-500/[0.06] space-y-2.5"
        >
          <textarea
            rows={2}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="e.g., I prefer Python for backend scripts and concise TypeScript examples."
            className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#0d1117] border border-gray-200 dark:border-[#2a3038] text-gray-900 dark:text-white outline-none focus:border-emerald-500 resize-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="px-2.5 py-1 rounded-lg text-xs bg-white dark:bg-[#0d1117] border border-gray-200 dark:border-[#2a3038] text-gray-800 dark:text-gray-200 outline-none"
              >
                <option value="preference">Preference</option>
                <option value="project">Project</option>
                <option value="fact">Fact</option>
                <option value="workflow">Workflow</option>
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={newPinned}
                  onChange={(e) => setNewPinned(e.target.checked)}
                  className="rounded border-gray-300 text-emerald-600"
                />
                <span>Pin</span>
              </label>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => { setIsAdding(false); setErrorMsg(''); }}
                className="px-2.5 py-1 rounded-lg text-xs text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newContent.trim() || isSavingNew}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 cursor-pointer"
              >
                {isSavingNew ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                <span>Save Memory</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-400">
          <AlertCircle size={13} className="shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Memories List */}
      <div className="max-h-[340px] overflow-y-auto space-y-2 pr-1">
        {isLoading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-gray-400">
            <Loader2 size={14} className="animate-spin" />
            <span>Loading memories...</span>
          </div>
        ) : memories.length === 0 ? (
          <div className="py-10 px-4 text-center rounded-xl border border-dashed border-gray-200 dark:border-[#2a3038] text-xs text-gray-500 dark:text-[#8b949e]">
            {searchQuery || selectedCategory
              ? 'No memories match the current search or filter.'
              : 'No long-term memories stored yet. Chat normally or say "Remember that..." and Mika will remember key preferences cleanly.'}
          </div>
        ) : (
          memories.map((mem) => {
            const isEditing = editingId === mem.id;
            const catClass = CATEGORY_STYLES[mem.category] || CATEGORY_STYLES.fact;

            return (
              <div
                key={mem.id}
                className="rounded-xl border border-gray-200/80 dark:border-[#2a3038] bg-white dark:bg-[#11151f] p-3 space-y-2"
              >
                {isEditing ? (
                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-gray-200 dark:border-[#2a3038] text-gray-900 dark:text-white outline-none focus:border-emerald-500 resize-none"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value)}
                        className="px-2 py-1 rounded-lg text-xs bg-slate-50 dark:bg-[#0d1117] border border-gray-200 dark:border-[#2a3038] text-gray-800 dark:text-gray-200 outline-none"
                      >
                        <option value="preference">Preference</option>
                        <option value="project">Project</option>
                        <option value="fact">Fact</option>
                        <option value="workflow">Workflow</option>
                      </select>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="p-1 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white cursor-pointer"
                        >
                          <X size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(mem.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                        >
                          <Check size={12} />
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs text-gray-800 dark:text-slate-200 leading-relaxed break-words flex-1">
                        {mem.content}
                      </p>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTogglePin(mem)}
                          title={mem.pinned ? 'Unpin memory' : 'Pin memory'}
                          className={`p-1 rounded-lg transition-colors cursor-pointer ${
                            mem.pinned
                              ? 'text-amber-500 bg-amber-500/10'
                              : 'text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Pin size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(mem)}
                          title="Edit memory"
                          className="p-1 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Edit3 size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemory(mem.id)}
                          title="Delete memory"
                          className="p-1 rounded-lg text-rose-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-gray-400 dark:text-slate-500">
                      <span className={`px-2 py-0.5 rounded-full font-semibold capitalize border ${catClass}`}>
                        {mem.category}
                      </span>
                      <span>{formatShortDate(mem.updated_at)}</span>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
