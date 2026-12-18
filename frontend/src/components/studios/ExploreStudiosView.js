import React, { useState, useMemo } from 'react';
import {
  Search,
  Pin,
  PinOff,
  Compass,
  ArrowUpRight,
  WifiOff,
  ShieldCheck,
  ArrowLeft
} from 'lucide-react';
import { STUDIO_CATEGORIES, STUDIOS_REGISTRY } from './studioRegistry';
import StudioIcon from './StudioIcon';

export default function ExploreStudiosView({
  pinnedStudioIds = [],
  onTogglePinStudio,
  onOpenStudio,
  onBackToChat,
  currentWallpaper = '',
  internetEnabled = true
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const hasWallpaper = Boolean(currentWallpaper);
  const pinnedSet = useMemo(() => new Set(pinnedStudioIds), [pinnedStudioIds]);

  const filteredStudios = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return STUDIOS_REGISTRY.filter((s) => {
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, categoryFilter]);

  const getCategoryLabel = (catId) =>
    STUDIO_CATEGORIES.find((c) => c.id === catId)?.label || catId;

  return (
    <div
      className={`flex-1 min-h-0 flex flex-col overflow-hidden ${
        hasWallpaper ? 'bg-transparent' : 'bg-[var(--mika-bg)] dark:bg-[#0B0F19]'
      }`}
    >
      {/* Top Bar */}
      <div
        className={`px-6 pt-16 pb-4 border-b shrink-0 ${
          hasWallpaper
            ? 'border-gray-200/60 dark:border-white/10 bg-white/40 dark:bg-black/25 backdrop-blur-md'
            : 'border-[var(--mika-border)]'
        }`}
      >
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Compass size={19} />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-semibold tracking-tight text-[var(--mika-text)] truncate">
                Explore Studios
              </h1>
              <p className="text-xs text-[var(--mika-text-muted)] truncate">
                Dedicated workspaces for knowledge, media synthesis, evaluation, and developer tools
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex items-center">
              <Search size={13} className="absolute left-2.5 text-[var(--mika-text-muted)] pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${STUDIOS_REGISTRY.length} studios...`}
                className="w-48 sm:w-56 pl-8 pr-3 py-1.5 rounded-xl text-xs bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] placeholder:text-[var(--mika-text-muted)] outline-none focus:border-emerald-500"
              />
            </div>

            {onBackToChat && (
              <button
                type="button"
                onClick={onBackToChat}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] hover:border-emerald-500/40 cursor-pointer"
              >
                <ArrowLeft size={13} />
                <span>Back to Chat</span>
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="max-w-5xl mx-auto flex flex-wrap items-center gap-1.5 mt-3">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
              categoryFilter === 'all'
                ? 'bg-emerald-600 text-white'
                : 'bg-[var(--mika-surface-2)] text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]'
            }`}
          >
            All ({STUDIOS_REGISTRY.length})
          </button>
          {STUDIO_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                categoryFilter === cat.id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[var(--mika-surface-2)] text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Studio Gallery Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
        <div className="max-w-5xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredStudios.map((studio) => {
            const isPinned = pinnedSet.has(studio.id);
            const offlineBlocked = !internetEnabled && !studio.offlineCapable;

            return (
              <div
                key={studio.id}
                onClick={() => onOpenStudio?.(studio.id)}
                className={`group rounded-2xl border p-4 flex flex-col justify-between gap-3 cursor-pointer transition-all hover:border-emerald-500/45 ${
                  hasWallpaper
                    ? 'bg-white/75 dark:bg-black/40 backdrop-blur-md border-gray-200/70 dark:border-white/15'
                    : 'bg-[var(--mika-surface)] border-[var(--mika-border)] hover:shadow-xs'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${studio.accent}`}>
                      <StudioIcon name={studio.iconName} size={18} />
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePinStudio?.(studio.id);
                      }}
                      title={isPinned ? 'Unpin from sidebar' : 'Pin to sidebar'}
                      className={`p-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                        isPinned
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                          : 'bg-[var(--mika-surface-2)] text-[var(--mika-text-muted)] border-transparent hover:text-[var(--mika-text)]'
                      }`}
                    >
                      {isPinned ? <PinOff size={13} /> : <Pin size={13} />}
                    </button>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-[var(--mika-text)] leading-snug">
                      {studio.name}
                    </h3>
                    <p className="text-xs text-[var(--mika-text-muted)] mt-1 leading-relaxed line-clamp-2">
                      {studio.description}
                    </p>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[var(--mika-border)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[var(--mika-surface-2)] text-[var(--mika-text-muted)] whitespace-nowrap">
                      {getCategoryLabel(studio.category)}
                    </span>
                    {studio.offlineCapable ? (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                        <ShieldCheck size={11} />
                        Offline
                      </span>
                    ) : offlineBlocked ? (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400 shrink-0">
                        <WifiOff size={11} />
                        Online
                      </span>
                    ) : null}
                  </div>

                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform shrink-0">
                    Open
                    <ArrowUpRight size={13} />
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {filteredStudios.length === 0 && (
          <div className="max-w-5xl mx-auto py-16 text-center text-sm text-[var(--mika-text-muted)]">
            No studios matched &ldquo;{searchQuery}&rdquo;.
          </div>
        )}
      </div>
    </div>
  );
}
