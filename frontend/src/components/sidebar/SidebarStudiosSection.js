import React, { useState, useEffect, useMemo } from 'react';
import { ChevronDown, ChevronRight, Pin, PinOff, Database, Sparkles, Code2 } from 'lucide-react';
import {
  STUDIO_CATEGORIES,
  STUDIOS_REGISTRY,
  EXPANDED_CATEGORIES_STORAGE_KEY
} from '../studios/studioRegistry';
import StudioIcon from '../studios/StudioIcon';

const CATEGORY_ICONS = {
  knowledge: Database,
  creative: Sparkles,
  dev_eval: Code2,
};

function loadExpandedCategories() {
  try {
    const raw = localStorage.getItem(EXPANDED_CATEGORIES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return { knowledge: false, creative: false, dev_eval: false };
}

export default function SidebarStudiosSection({
  hasWallpaper = false,
  activeView = 'chat',
  activeStudioId = null,
  pinnedStudioIds = [],
  onTogglePinStudio,
  onOpenStudio
}) {
  const [expandedCats, setExpandedCats] = useState(() => loadExpandedCategories());

  useEffect(() => {
    try {
      localStorage.setItem(EXPANDED_CATEGORIES_STORAGE_KEY, JSON.stringify(expandedCats));
    } catch {}
  }, [expandedCats]);

  const pinnedSet = useMemo(() => new Set(pinnedStudioIds), [pinnedStudioIds]);

  const toggleCat = (catId) => {
    setExpandedCats((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const renderStudioRow = (studio, isCompact = false) => {
    const isActive = activeView === 'studio' && activeStudioId === studio.id;
    const isPinned = pinnedSet.has(studio.id);

    return (
      <div
        key={`${isCompact ? 'pin' : 'cat'}-${studio.id}`}
        className={`group flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-1.5 text-[12.5px] transition-colors cursor-pointer border ${
          isActive ? 'font-semibold' : 'font-medium'
        } ${
          isActive
            ? hasWallpaper
              ? 'bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-950 dark:text-white border-emerald-500/35'
              : 'bg-white dark:bg-emerald-950/45 text-emerald-900 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60 shadow-2xs'
            : hasWallpaper
            ? 'border-transparent text-zinc-800 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10'
            : 'border-transparent text-zinc-800 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-white/80 dark:hover:bg-[#141a24]'
        }`}
        onClick={() => onOpenStudio?.(studio.id)}
      >
        <div className="flex items-center gap-2 min-w-0">
          <StudioIcon
            name={studio.iconName}
            size={14}
            className={
              isActive
                ? 'text-emerald-600 dark:text-emerald-400 shrink-0'
                : 'text-zinc-500 dark:text-zinc-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 shrink-0'
            }
          />
          <span className="truncate">{studio.shortName || studio.name}</span>
        </div>

        {onTogglePinStudio && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePinStudio(studio.id);
            }}
            title={isPinned ? 'Unpin from sidebar' : 'Pin to sidebar'}
            aria-label={isPinned ? `Unpin ${studio.shortName}` : `Pin ${studio.shortName}`}
            className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-opacity shrink-0 cursor-pointer"
          >
            {isPinned ? <PinOff size={12} /> : <Pin size={12} />}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-2 pb-2 border-b border-slate-200/70 dark:border-slate-800/70">
      {/* 3 Collapsible Category Accordions */}
      <div className="space-y-0.5">
        {STUDIO_CATEGORIES.map((cat) => {
          const isExpanded = Boolean(expandedCats[cat.id]);
          const catStudios = STUDIOS_REGISTRY.filter((s) => s.category === cat.id);
          const CatIcon = CATEGORY_ICONS[cat.id] || Database;
          return (
            <div key={cat.id}>
              <button
                type="button"
                onClick={() => toggleCat(cat.id)}
                aria-expanded={isExpanded}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13.5px] font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100/90 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer ${
                  isExpanded ? 'bg-zinc-100/70 dark:bg-zinc-800/50' : ''
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <CatIcon
                    size={15}
                    className={`w-4 h-4 shrink-0 ${
                      isExpanded
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  />
                  <span className="truncate">{cat.label}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-md bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 leading-none">
                    {catStudios.length}
                  </span>
                  {isExpanded ? <ChevronDown size={13} className="text-zinc-500 dark:text-zinc-400" /> : <ChevronRight size={13} className="text-zinc-500 dark:text-zinc-400" />}
                </span>
              </button>

              {isExpanded && (
                <div className="mt-0.5 pl-1.5 space-y-0.5">
                  {catStudios.map((studio) => renderStudioRow(studio, false))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
