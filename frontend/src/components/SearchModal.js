import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X, MessageSquare, Folder, Archive, Pin, CornerDownLeft } from 'lucide-react';

function extractSnippet(text, query) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const idx = clean.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return clean.slice(0, 90);
  const start = Math.max(0, idx - 28);
  const end = Math.min(clean.length, idx + query.length + 52);
  let snippet = clean.slice(start, end);
  if (start > 0) snippet = '…' + snippet;
  if (end < clean.length) snippet = snippet + '…';
  return snippet;
}

export default function SearchModal({
  isOpen,
  onClose,
  chats = [],
  projects = [],
  activeChatId,
  onSelectChat,
  onSelectProject
}) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const projectMap = useMemo(() => {
    const map = {};
    (projects || []).forEach(p => {
      map[p.id] = p;
    });
    return map;
  }, [projects]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = Array.isArray(chats) ? chats : [];
    const projList = Array.isArray(projects) ? projects : [];

    if (!q) {
      return list
        .filter(c => !c.archived)
        .sort((a, b) => {
          if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
          return (b.createdAt || b.id || 0) - (a.createdAt || a.id || 0);
        })
        .slice(0, 10)
        .map(c => ({
          type: 'chat',
          id: `chat_${c.id}`,
          chat: c,
          project: c.projectId ? projectMap[c.projectId] : null,
          snippet: ''
        }));
    }

    const matchedProjects = projList
      .filter(p => (p.name || '').toLowerCase().includes(q))
      .map(p => ({
        type: 'project',
        id: `proj_${p.id}`,
        project: p,
        chatCount: list.filter(c => !c.archived && c.projectId === p.id).length
      }));

    const matchedChats = [];
    for (const c of list) {
      const title = (c.title || 'New chat');
      const titleMatches = title.toLowerCase().includes(q);
      let matchedSnippet = '';

      if (!titleMatches && Array.isArray(c.messages)) {
        for (const msg of c.messages) {
          const content = msg?.content || msg?.text || '';
          if (typeof content === 'string' && content.toLowerCase().includes(q)) {
            matchedSnippet = extractSnippet(content, q);
            break;
          }
        }
      }

      if (titleMatches || matchedSnippet) {
        matchedChats.push({
          type: 'chat',
          id: `chat_${c.id}`,
          chat: c,
          project: c.projectId ? projectMap[c.projectId] : null,
          snippet: matchedSnippet
        });
      }
    }

    matchedChats.sort((a, b) => {
      if (Boolean(a.chat.archived) !== Boolean(b.chat.archived)) {
        return a.chat.archived ? 1 : -1;
      }
      return (b.chat.createdAt || b.chat.id || 0) - (a.chat.createdAt || a.chat.id || 0);
    });

    return [...matchedProjects, ...matchedChats];
  }, [query, chats, projects, projectMap]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, isOpen]);

  useEffect(() => {
    const el = itemRefs.current[selectedIndex];
    if (el && el.scrollIntoView) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const handleSelectItem = (item) => {
    if (!item) return;
    if (item.type === 'project') {
      onSelectProject?.(item.project.id);
    } else if (item.type === 'chat') {
      onSelectChat?.(item.chat.id);
    }
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (results.length > 0) {
          setSelectedIndex(prev => (prev + 1) % results.length);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (results.length > 0) {
          setSelectedIndex(prev => (prev - 1 + results.length) % results.length);
        }
      } else if (e.key === 'Enter') {
        if (results.length > 0 && results[selectedIndex]) {
          e.preventDefault();
          handleSelectItem(results[selectedIndex]);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, results, selectedIndex]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="global-search-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[120] bg-slate-950/45 dark:bg-black/65 backdrop-blur-sm flex items-start justify-center pt-[12vh] p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ duration: 0.15 }}
            role="dialog"
            aria-modal="true"
            aria-label="Search chats, messages, or projects"
            className="w-full max-w-xl rounded-2xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col"
          >
            {/* Search Input Header */}
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200/80 dark:border-slate-800">
              <Search size={16} className="text-slate-400 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search chats, messages, or projects..."
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
              <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-mono font-medium text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
                Esc
              </kbd>
            </div>

            {/* Results List */}
            <div className="max-h-[360px] overflow-y-auto p-2 space-y-0.5">
              {!query.trim() && results.length > 0 && (
                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Recent chats
                </div>
              )}

              {results.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
                  No matching chats, messages, or projects
                </div>
              ) : (
                results.map((item, idx) => {
                  const isSelected = idx === selectedIndex;
                  const isCurrentChat = item.type === 'chat' && item.chat.id === activeChatId;

                  return (
                    <button
                      key={item.id}
                      ref={(el) => { itemRefs.current[idx] = el; }}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => handleSelectItem(item)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-500/12 dark:bg-emerald-500/20 text-slate-900 dark:text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      {item.type === 'project' ? (
                        <Folder size={15} className="text-emerald-500 dark:text-emerald-400 shrink-0" />
                      ) : item.chat.archived ? (
                        <Archive size={15} className="text-slate-400 shrink-0" />
                      ) : (
                        <MessageSquare size={15} className={isCurrentChat ? 'text-emerald-500 shrink-0' : 'text-slate-400 shrink-0'} />
                      )}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium truncate">
                            {item.type === 'project'
                              ? item.project.name
                              : (item.chat.title || 'New chat')}
                          </span>
                          {item.type === 'project' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                              Project · {item.chatCount}
                            </span>
                          )}
                          {item.type === 'chat' && item.project && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 truncate max-w-[110px]">
                              {item.project.name}
                            </span>
                          )}
                          {item.type === 'chat' && item.chat.isPinned && (
                            <Pin size={10} className="text-emerald-500 shrink-0" />
                          )}
                          {item.type === 'chat' && item.chat.archived && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                              Archived
                            </span>
                          )}
                        </div>
                        {item.snippet && (
                          <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                            {item.snippet}
                          </p>
                        )}
                      </div>

                      {isSelected && (
                        <CornerDownLeft size={13} className="text-slate-400 shrink-0" />
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer Hints */}
            <div className="px-4 py-2 border-t border-slate-200/70 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500 select-none">
              <div className="flex items-center gap-3">
                <span>↑↓ Navigate</span>
                <span>↵ Open</span>
                <span>Esc Close</span>
              </div>
              <span>{results.length} {results.length === 1 ? 'result' : 'results'}</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
