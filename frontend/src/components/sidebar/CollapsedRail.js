import React from 'react';
import {
  PanelLeftOpen,
  SquarePen,
  Search,
  Settings,
  Cpu,
  Monitor,
  Images,
  Blocks,
  CalendarClock,
  Brain,
  Compass
} from 'lucide-react';
import logo from '../../assets/logo.png';

export default function CollapsedRail({
  t,
  hasWallpaper,
  onOpen,
  onOpenSearch,
  createNewChat,
  onOpenLibrary,
  activeView,
  mediaCount,
  onOpenExploreStudios,
  onOpenSkillsHub,
  onOpenScheduledTasks,
  scheduledCount,
  setSettingsTab,
  setIsSettingsOpen,
  pcStats,
  hasGpu,
  profileMenuState,
  setProfileMenuState,
  userName,
  userAvatar
}) {
  return (
    <aside
      aria-label="Collapsed navigation"
      className={`hidden md:flex w-[56px] h-full shrink-0 flex-col items-center justify-between py-3 z-20 transition-all duration-200 ease-out select-none ${
        hasWallpaper
          ? 'bg-white/75 dark:bg-black/45 backdrop-blur-xl'
          : 'bg-[var(--color-sidebar-bg)]'
      }`}
    >
      <div className="flex flex-col items-center gap-2 w-full px-2">
        <button
          type="button"
          onClick={() => onOpen && onOpen()}
          className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
          title="Expand sidebar"
          aria-label="Expand sidebar"
        >
          <img src={logo} alt="Mika AI" className="w-7 h-7 rounded-lg object-cover shadow-2xs" />
        </button>

        <button
          type="button"
          onClick={() => onOpen && onOpen()}
          className="w-10 h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
          title="Expand sidebar"
          aria-label="Expand sidebar"
        >
          <PanelLeftOpen size={17} />
        </button>

        {onOpenSearch && (
          <button
            type="button"
            onClick={onOpenSearch}
            className="w-10 h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
            title="Search chats (Ctrl+K)"
            aria-label="Search chats"
          >
            <Search size={17} />
          </button>
        )}

        <button
          type="button"
          onClick={() => createNewChat && createNewChat()}
          className="w-10 h-9 rounded-xl flex items-center justify-center bg-white dark:bg-slate-800/90 text-emerald-600 dark:text-emerald-400 border border-slate-200/90 dark:border-slate-700/80 hover:bg-emerald-50 dark:hover:bg-slate-800 shadow-2xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
          title={t('sidebar.new_chat', 'New chat')}
          aria-label={t('sidebar.new_chat', 'New chat')}
        >
          <SquarePen size={16} />
        </button>

        <div className="w-6 border-t border-slate-200/80 dark:border-slate-800 my-0.5" />

        {onOpenLibrary && (
          <button
            type="button"
            onClick={onOpenLibrary}
            className={`relative w-10 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
              activeView === 'library'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10'
            }`}
            title={`Media Library${mediaCount > 0 ? ` (${mediaCount})` : ''}`}
            aria-label="Media Library"
          >
            <Images size={17} />
          </button>
        )}

        {onOpenExploreStudios && (
          <button
            type="button"
            onClick={onOpenExploreStudios}
            className={`w-10 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
              activeView === 'explore_studios' || activeView === 'studio'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10'
            }`}
            title="Explore Studios"
            aria-label="Explore Studios"
          >
            <Compass size={17} />
          </button>
        )}

        {onOpenSkillsHub && (
          <button
            type="button"
            onClick={onOpenSkillsHub}
            className={`w-10 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
              activeView === 'skills'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10'
            }`}
            title="Tools & Skills"
            aria-label="Tools & Skills"
          >
            <Blocks size={17} />
          </button>
        )}

        {onOpenScheduledTasks && (
          <button
            type="button"
            onClick={onOpenScheduledTasks}
            className={`relative w-10 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
              activeView === 'tasks'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10'
            }`}
            title={`Scheduled Tasks${scheduledCount > 0 ? ` (${scheduledCount} active)` : ''}`}
            aria-label="Scheduled Tasks"
          >
            <CalendarClock size={17} />
          </button>
        )}

        {setSettingsTab && setIsSettingsOpen && (
          <button
            type="button"
            onClick={() => {
              setSettingsTab('Memory');
              setIsSettingsOpen(true);
            }}
            className="w-10 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60"
            title="Long-Term Memory Manager"
            aria-label="Long-Term Memory Manager"
          >
            <Brain size={17} />
          </button>
        )}
      </div>

      <div className="flex flex-col items-center gap-2 w-full px-2">
        <div className="relative group">
          <button
            type="button"
            aria-label="System Resources"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-default"
          >
            {hasGpu ? <Monitor size={16} /> : <Cpu size={16} />}
          </button>
          <div className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute left-full ml-2 bottom-0 z-[80] rounded-xl px-3 py-2 text-xs whitespace-nowrap bg-white text-zinc-800 border border-zinc-200/90 shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:bg-[#18181b] dark:text-zinc-100 dark:border-zinc-800 dark:shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-0.5">
              System Resources
            </div>
            {pcStats?.ram_total_gb ? (
              <div className="flex items-center gap-2 font-medium tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  CPU: {Math.round(pcStats.cpu || 0)}%
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span>
                  RAM: {pcStats.ram_used_gb} / {pcStats.ram_total_gb} GB ({Math.round(pcStats.ram || 0)}%)
                </span>
              </div>
            ) : (
              <div className="text-zinc-500 dark:text-zinc-400">Monitoring…</div>
            )}
          </div>
        </div>

        <button
          type="button"
          data-profile-menu-trigger="true"
          onClick={(e) => {
            e.stopPropagation();
            if (profileMenuState) {
              setProfileMenuState(null);
              return;
            }
            const rect = e.currentTarget.getBoundingClientRect();
            setProfileMenuState({
              left: Math.max(8, rect.right + 8),
              bottom: Math.max(8, window.innerHeight - rect.bottom)
            });
          }}
          className="w-9 h-9 rounded-full overflow-hidden bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0 cursor-pointer hover:ring-2 hover:ring-emerald-500/40 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
          title={`${userName || 'User'} — Account & Personalization`}
          aria-label="Account menu"
        >
          {userAvatar ? (
            <img src={userAvatar} alt={userName} className="w-full h-full object-cover" />
          ) : (
            <span>{(userName || 'U').charAt(0).toUpperCase()}</span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            if (setSettingsTab) setSettingsTab('Appearance');
            if (setIsSettingsOpen) setIsSettingsOpen(true);
          }}
          className="w-10 h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
          title={t('common.settings', 'Settings')}
          aria-label={t('common.settings', 'Settings')}
        >
          <Settings size={17} />
        </button>
      </div>
    </aside>
  );
}
