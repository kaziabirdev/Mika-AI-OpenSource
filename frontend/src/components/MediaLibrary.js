import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Images,
  Image as ImageIcon,
  Video,
  Music,
  Search,
  X,
  Download,
  Copy,
  ExternalLink,
  Maximize2
} from 'lucide-react';

export function extractMediaAssets(chats = []) {
  const list = Array.isArray(chats) ? chats : [];
  const rawAssets = [];

  for (const chat of list) {
    if (!chat || chat.archived) continue;
    const msgs = Array.isArray(chat.messages) ? chat.messages : [];
    msgs.forEach((msg, idx) => {
      const role = msg?.role;
      if (role !== 'image' && role !== 'video' && role !== 'music') return;
      const url = msg?.content || '';
      if (!url || typeof url !== 'string') return;
      rawAssets.push({
        id: `${chat.id}_${idx}`,
        type: role,
        url,
        prompt: msg?.prompt || '',
        model: msg?.model || '',
        timestamp: msg?.timestamp || chat.createdAt || chat.id || 0,
        chatId: chat.id,
        chatTitle: chat.title || 'New chat'
      });
    });
  }

  rawAssets.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  const seenUrls = new Set();
  const deduped = [];
  for (const item of rawAssets) {
    if (seenUrls.has(item.url)) continue;
    seenUrls.add(item.url);
    deduped.push(item);
  }
  return deduped;
}

const FILTER_TABS = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Videos' },
  { id: 'music', label: 'Music' }
];

export default function MediaLibrary({
  chats = [],
  onJumpToChat,
  onStartGeneration,
  triggerToast,
  currentWallpaper = ''
}) {
  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [lightboxItem, setLightboxItem] = useState(null);

  const hasWallpaper = Boolean(currentWallpaper);
  const allAssets = useMemo(() => extractMediaAssets(chats), [chats]);

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allAssets.filter(item => {
      if (filter !== 'all' && item.type !== filter) return false;
      if (!q) return true;
      return (
        (item.prompt || '').toLowerCase().includes(q) ||
        (item.model || '').toLowerCase().includes(q) ||
        (item.chatTitle || '').toLowerCase().includes(q)
      );
    });
  }, [allAssets, filter, searchQuery]);

  useEffect(() => {
    if (!lightboxItem) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setLightboxItem(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxItem]);

  const notify = (message, options = {}) => {
    if (triggerToast) {
      triggerToast(message, options);
    } else {
      window.dispatchEvent(new CustomEvent('mika_toast', { detail: { message, ...options } }));
    }
  };

  const handleDownload = (item) => {
    const ext = item.type === 'image' ? 'png' : item.type === 'video' ? 'mp4' : 'wav';
    const link = document.createElement('a');
    link.href = item.url;
    link.download = `mika-${item.type}-${Date.now()}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyPrompt = async (prompt) => {
    if (!prompt) {
      notify('No prompt available to copy', { type: 'error' });
      return;
    }
    try {
      await navigator.clipboard.writeText(prompt);
      notify('Prompt copied to clipboard');
    } catch {
      notify('Failed to copy prompt', { type: 'error' });
    }
  };

  return (
    <div className={`flex-1 min-h-0 flex flex-col overflow-hidden ${
      hasWallpaper ? 'bg-transparent' : 'bg-white dark:bg-[#0B0F19]'
    }`}>
      {/* Top Bar */}
      <div className={`px-6 pt-16 pb-4 border-b shrink-0 ${
        hasWallpaper
          ? 'border-gray-200/60 dark:border-white/10 bg-white/40 dark:bg-black/25 backdrop-blur-md'
          : 'border-slate-200/80 dark:border-slate-800/80'
      }`}>
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Images size={17} />
            </div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
              Media Library
            </h1>
            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
              {allAssets.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter Pills */}
            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70">
              {FILTER_TABS.map(tab => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#1a2232] text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Prompt Search */}
            <div className="relative flex items-center">
              <Search size={13} className="absolute left-2.5 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search prompts..."
                className="w-44 sm:w-52 pl-8 pr-7 py-1.5 rounded-xl text-xs bg-white dark:bg-[#11151f] border border-slate-200/90 dark:border-slate-700/80 text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Gallery Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-6">
        <div className="max-w-6xl mx-auto">
          {filteredAssets.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center text-center">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500 flex items-center justify-center mb-3">
                <Images size={22} />
              </div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {allAssets.length === 0 ? 'Your Media Library is empty' : 'No matching media found'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm leading-relaxed">
                {allAssets.length === 0
                  ? 'Images, videos, and music you generate in your chats will appear here automatically.'
                  : 'Try clearing your search or switching to another media filter.'}
              </p>

              {onStartGeneration && (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onStartGeneration('image')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-200/80 dark:border-violet-500/30 hover:bg-violet-100 dark:hover:bg-violet-500/25 transition-colors cursor-pointer"
                  >
                    <ImageIcon size={14} />
                    <span>Generate image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartGeneration('video')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-500/30 hover:bg-rose-100 dark:hover:bg-rose-500/25 transition-colors cursor-pointer"
                  >
                    <Video size={14} />
                    <span>Generate video</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartGeneration('music')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 transition-colors cursor-pointer"
                  >
                    <Music size={14} />
                    <span>Generate music</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredAssets.map((item) => {
                if (item.type === 'image') {
                  return (
                    <div
                      key={item.id}
                      className="group relative aspect-square rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 shadow-xs"
                    >
                      <img
                        src={item.url}
                        alt={item.prompt || 'Generated image'}
                        onClick={() => setLightboxItem(item)}
                        className="w-full h-full object-cover cursor-pointer transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 via-black/45 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col gap-2">
                        {item.prompt && (
                          <p className="text-[11px] text-white/90 line-clamp-2 leading-snug">
                            {item.prompt}
                          </p>
                        )}
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDownload(item)}
                              title="Download"
                              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm transition-colors cursor-pointer"
                            >
                              <Download size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyPrompt(item.prompt)}
                              title="Copy prompt"
                              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm transition-colors cursor-pointer"
                            >
                              <Copy size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onJumpToChat?.(item.chatId)}
                              title={`Jump to "${item.chatTitle}"`}
                              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm transition-colors cursor-pointer"
                            >
                              <ExternalLink size={13} />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setLightboxItem(item)}
                            title="Preview"
                            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white backdrop-blur-sm transition-colors cursor-pointer"
                          >
                            <Maximize2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                }

                if (item.type === 'video') {
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#11151f] shadow-xs flex flex-col"
                    >
                      <div className="aspect-video bg-black relative">
                        <video
                          src={item.url}
                          controls
                          preload="metadata"
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-200 line-clamp-2">
                          {item.prompt || 'Generated video'}
                        </p>
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                            <Video size={11} />
                            <span>Video</span>
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDownload(item)}
                              title="Download"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <Download size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyPrompt(item.prompt)}
                              title="Copy prompt"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <Copy size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onJumpToChat?.(item.chatId)}
                              title={`Jump to "${item.chatTitle}"`}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <ExternalLink size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                // Music card
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#11151f] shadow-xs p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                          <Music size={10} />
                          <span>Music</span>
                        </span>
                        {item.model && (
                          <span className="text-[10px] text-slate-400 truncate max-w-[110px]">
                            {item.model}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200 line-clamp-2">
                        {item.prompt || 'Generated audio track'}
                      </p>
                    </div>

                    <audio controls src={item.url} className="w-full h-9" />

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80">
                      <span className="text-[11px] text-slate-400 truncate">
                        {item.chatTitle}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDownload(item)}
                          title="Download"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Download size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyPrompt(item.prompt)}
                          title="Copy prompt"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onJumpToChat?.(item.chatId)}
                          title={`Jump to "${item.chatTitle}"`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <ExternalLink size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Image Lightbox Modal */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {lightboxItem && (
            <motion.div
              key="media-lightbox-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={(e) => {
                if (e.target === e.currentTarget) setLightboxItem(null);
              }}
              className="fixed inset-0 z-[130] bg-slate-950/75 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.15 }}
                className="max-w-4xl w-full rounded-2xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col"
              >
                <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                    {lightboxItem.prompt || 'Generated image'}
                  </p>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDownload(lightboxItem)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Download size={13} />
                      <span>Download</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyPrompt(lightboxItem.prompt)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Copy size={13} />
                      <span>Copy prompt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const cid = lightboxItem.chatId;
                        setLightboxItem(null);
                        onJumpToChat?.(cid);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 transition-colors cursor-pointer"
                    >
                      <ExternalLink size={13} />
                      <span>Jump to chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLightboxItem(null)}
                      aria-label="Close preview"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>
                <div className="p-4 bg-slate-950/5 dark:bg-black/40 flex items-center justify-center max-h-[75vh]">
                  <img
                    src={lightboxItem.url}
                    alt={lightboxItem.prompt || 'Generated image'}
                    className="max-h-[70vh] max-w-full rounded-xl object-contain"
                  />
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
