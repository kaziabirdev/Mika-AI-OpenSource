import React from 'react';
import {
  Pin,
  Trash2,
  Check,
  X,
  MessageSquare,
  MoreHorizontal,
  Lock,
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronRight,
  Folder,
  Plus
} from 'lucide-react';
import { getProjectColorMeta } from './chatExportHelpers';

export function ArchivedChatsDrawer({
  t,
  hasWallpaper,
  archivedChats,
  showArchived,
  setShowArchived,
  handleUnarchiveChat,
  deleteChat,
  setDeleteTargetChat
}) {
  if (!archivedChats || archivedChats.length === 0) return null;

  return (
    <div className={`rounded-xl border overflow-hidden ${
      hasWallpaper
        ? 'bg-white/60 dark:bg-white/[0.05] border-gray-200/70 dark:border-white/10'
        : 'bg-white/80 dark:bg-white/[0.03] border-slate-200/80 dark:border-slate-800'
    }`}>
      <button
        type="button"
        onClick={() => setShowArchived(prev => !prev)}
        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
        aria-expanded={showArchived}
      >
        <span className="inline-flex items-center gap-1.5 truncate">
          <Archive size={12} className="text-slate-400 shrink-0" />
          <span className="truncate">Archived chats ({archivedChats.length})</span>
        </span>
        {showArchived ? (
          <ChevronDown size={13} className="text-slate-400 shrink-0" />
        ) : (
          <ChevronRight size={13} className="text-slate-400 shrink-0" />
        )}
      </button>
      {showArchived && (
        <div className="max-h-36 overflow-y-auto border-t border-slate-200/70 dark:border-slate-800/80 divide-y divide-slate-200/50 dark:divide-slate-800/50">
          {archivedChats.map((c) => (
            <div
              key={c.id}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-slate-300"
            >
              {c.locked && (
                <Lock size={10} className="text-amber-500/85 dark:text-amber-400/85 shrink-0" title="Locked" />
              )}
              <span className="flex-1 truncate" title={c.title || 'New chat'}>
                {c.title || t('common.new_chat', 'New chat')}
              </span>
              <button
                type="button"
                onClick={() => handleUnarchiveChat(c.id)}
                className="p-1 rounded-md text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 transition-colors cursor-pointer shrink-0"
                title="Unarchive"
                aria-label={`Unarchive ${c.title || 'chat'}`}
              >
                <ArchiveRestore size={12} />
              </button>
              {deleteChat && (
                <button
                  type="button"
                  disabled={Boolean(c.locked)}
                  onClick={() => {
                    if (!c.locked) setDeleteTargetChat(c);
                  }}
                  className={`p-1 rounded-md transition-colors shrink-0 ${
                    c.locked
                      ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed'
                      : 'text-rose-500 dark:text-rose-400 hover:bg-rose-500/15 cursor-pointer'
                  }`}
                  title={c.locked ? 'Unlock to delete' : 'Delete permanently'}
                  aria-label={c.locked ? 'Unlock to delete' : `Delete ${c.title || 'chat'}`}
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SidebarChatList({
  t,
  hasWallpaper,
  activeView,
  activeChatId,
  streamingChatIds = null,
  setActiveChatId,
  filteredChats,
  pinnedChats,
  recentChats,
  projectGroups,
  renamingId,
  setRenamingId,
  renameText,
  setRenameText,
  commitRename,
  menuState,
  setMenuState,
  moveSubmenuState,
  setMoveSubmenuState,
  projectMenuState,
  setProjectMenuState,
  openChatMenu,
  expandedProjects,
  setExpandedProjects,
  renamingProjectId,
  setRenamingProjectId,
  renameProjectText,
  setRenameProjectText,
  commitProjectRename,
  openProjectMenu,
  openNewProjectModal,
  studiosSection = null
}) {
  const renderChatItem = (c) => {
    const isActive = activeView === 'chat' && c.id === activeChatId;
    const isStreaming = Boolean(streamingChatIds && typeof streamingChatIds.has === 'function' && streamingChatIds.has(c.id));
    const isRenaming = renamingId === c.id;
    const isMenuOpen = menuState?.chatId === c.id;

    return (
      <div
        key={c.id}
        onClick={() => {
          if (!isRenaming && setActiveChatId) setActiveChatId(c.id);
        }}
        className={`group flex items-center gap-2 px-2.5 ${isRenaming ? 'py-1.5' : 'py-2'} rounded-xl text-xs transition-all duration-150 cursor-pointer select-none ${
          isActive ? 'font-semibold' : 'font-medium'
        } ${
          isActive
            ? hasWallpaper
              ? 'bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-950 dark:text-white border border-emerald-500/30 shadow-2xs'
              : 'bg-white dark:bg-emerald-950/45 text-emerald-900 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 shadow-xs ring-1 ring-emerald-500/10'
            : hasWallpaper
            ? 'text-zinc-800 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10 border border-transparent'
            : 'text-zinc-800 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-white/80 dark:hover:bg-[#141a24] border border-transparent'
        }`}
      >
        <MessageSquare size={13} className={`shrink-0 ${isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-700 dark:group-hover:text-zinc-200'}`} />

        {isRenaming ? (
          <div className="flex items-center gap-1.5 flex-1 min-w-0 pr-0.5" onClick={e => e.stopPropagation()}>
            <input
              type="text"
              value={renameText}
              onChange={(e) => setRenameText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename(e, c.id);
                if (e.key === 'Escape') setRenamingId(null);
              }}
              autoFocus
              className="flex-1 min-w-0 bg-white dark:bg-[#0B0F19] border border-emerald-500 rounded-lg px-2.5 py-1 text-xs outline-none text-gray-900 dark:text-white shadow-2xs"
            />
            <button
              type="button"
              onClick={(e) => commitRename(e, c.id)}
              className="shrink-0 p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
              title="Save"
              aria-label="Save chat title"
            >
              <Check size={13} />
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setRenamingId(null); }}
              className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
              title="Cancel"
              aria-label="Cancel rename"
            >
              <X size={13} />
            </button>
          </div>
        ) : (
          <>
            <span className="flex-1 truncate">
              {(() => {
                const rawTitle = (c.title || '').trim();
                const isGeneric = !rawTitle || /^(hi|hello|hey|new chat)$/i.test(rawTitle);
                if (isGeneric && Array.isArray(c.messages)) {
                  const firstUser = c.messages.find(m => m.role === 'user' && (m.content || m.text));
                  const text = (firstUser?.content || firstUser?.text || '').trim();
                  if (text) {
                    const words = text.split(/\s+/).slice(0, 6);
                    return words.join(' ') + (text.split(/\s+/).length > 6 ? '…' : '');
                  }
                }
                return rawTitle || t('common.new_chat', 'New chat');
              })()}
            </span>
            <div className="shrink-0 flex items-center justify-end gap-0.5">
              {isStreaming && (
                <span
                  title="Generating response..."
                  aria-label="Generating response"
                  className="relative flex h-2 w-2 mr-1 shrink-0"
                >
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-80" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
              )}
              {c.locked && (
                <span
                  className="flex items-center justify-center w-4 h-6 text-amber-500/85 dark:text-amber-400/85"
                  title="Locked"
                  aria-label="Locked conversation"
                >
                  <Lock size={11} />
                </span>
              )}
              {c.isPinned && !isMenuOpen && (
                <span
                  className="flex items-center justify-center w-6 h-6 text-emerald-600 dark:text-emerald-400 group-hover:hidden group-focus-within:hidden"
                  title="Pinned"
                  aria-hidden="true"
                >
                  <Pin size={12} />
                </span>
              )}
              <button
                type="button"
                data-chat-menu-trigger={c.id}
                onClick={(e) => openChatMenu(e, c)}
                className={`items-center justify-center h-6 rounded-lg transition-all cursor-pointer ${
                  isMenuOpen
                    ? 'flex w-6 bg-black/10 dark:bg-white/15 text-gray-900 dark:text-white opacity-100'
                    : 'flex w-0 overflow-hidden opacity-0 group-hover:w-6 group-hover:opacity-100 group-focus-within:w-6 group-focus-within:opacity-100 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-black/10 dark:hover:bg-white/10'
                }`}
                title="Chat options"
                aria-label="Chat options"
                aria-expanded={isMenuOpen}
                aria-haspopup="menu"
              >
                <MoreHorizontal size={14} />
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div
      onScroll={() => {
        if (menuState) setMenuState(null);
        if (moveSubmenuState) setMoveSubmenuState(null);
        if (projectMenuState) setProjectMenuState(null);
      }}
      className="flex-1 overflow-y-auto px-2.5 pt-1 pb-6 space-y-3 flex flex-col [mask-image:linear-gradient(to_bottom,black_95%,transparent_100%)]"
    >
      {studiosSection}
      {filteredChats.length === 0 && projectGroups.length === 0 ? (
        <>
          {/* Projects Section even when no chats exist */}
          <div className="space-y-1">
            <div className="px-2 flex items-center justify-between">
              <span className="text-[11.5px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Projects
              </span>
              <button
                type="button"
                onClick={() => openNewProjectModal(null)}
                className="p-0.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                title="New project"
                aria-label="New project"
              >
                <Plus size={13} />
              </button>
            </div>
            <p className="text-xs text-slate-400 px-3 py-1.5">No projects yet</p>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-8 select-none">
            <div className="w-9 h-9 rounded-xl bg-slate-200/60 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 flex items-center justify-center mb-2.5">
              <MessageSquare size={17} />
            </div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              No conversations yet
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 leading-relaxed">
              Start a new chat to see your history here
            </p>
          </div>
        </>
      ) : (
        <>
          {pinnedChats.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-[11.5px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                {t('sidebar.pinned', 'Pinned')}
              </div>
              {pinnedChats.map(renderChatItem)}
            </div>
          )}

          {/* PROJECTS Section */}
          <div className="space-y-1">
            <div className="px-2 flex items-center justify-between">
              <span className="text-[11.5px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Projects
              </span>
              <button
                type="button"
                onClick={() => openNewProjectModal(null)}
                className="p-0.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                title="New project"
                aria-label="New project"
              >
                <Plus size={13} />
              </button>
            </div>

            {projectGroups.length === 0 ? (
              <p className="text-xs text-slate-400 px-3 py-1.5">
                No projects yet
              </p>
            ) : (
              <div className="space-y-0.5">
                {projectGroups.map(({ project: p, chats: projChats }) => {
                  const isExpanded = Boolean(expandedProjects[p.id]);
                  const isRenamingProj = renamingProjectId === p.id;
                  const isProjMenuOpen = projectMenuState?.projectId === p.id;
                  const colorMeta = getProjectColorMeta(p.color);

                  return (
                    <div key={p.id}>
                      <div
                        onClick={() => {
                          if (!isRenamingProj) {
                            setExpandedProjects(prev => ({ ...prev, [p.id]: !prev[p.id] }));
                          }
                        }}
                        className={`group flex items-center gap-1.5 px-2 ${isRenamingProj ? 'py-1' : 'py-1.5'} rounded-xl text-xs transition-all duration-150 cursor-pointer select-none ${
                          hasWallpaper
                            ? 'text-gray-800 dark:text-white/85 hover:bg-black/5 dark:hover:bg-white/10'
                            : 'text-gray-700 dark:text-[#c9d1d9] hover:bg-white/80 dark:hover:bg-[#141a24]'
                        }`}
                      >
                        {isExpanded ? (
                          <ChevronDown size={12} className="text-gray-400 shrink-0" />
                        ) : (
                          <ChevronRight size={12} className="text-gray-400 shrink-0" />
                        )}
                        <Folder size={13} className={`${colorMeta.iconClass} shrink-0`} />

                        {isRenamingProj ? (
                          <div className="flex items-center gap-1 flex-1 min-w-0" onClick={e => e.stopPropagation()}>
                            <input
                              type="text"
                              value={renameProjectText}
                              onChange={(e) => setRenameProjectText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitProjectRename(e, p.id);
                                if (e.key === 'Escape') setRenamingProjectId(null);
                              }}
                              autoFocus
                              className="flex-1 min-w-0 bg-white dark:bg-[#0B0F19] border border-emerald-500 rounded-lg px-2 py-0.5 text-xs outline-none text-gray-900 dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={(e) => commitProjectRename(e, p.id)}
                              className="p-1 rounded-md text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 cursor-pointer shrink-0"
                              title="Save"
                            >
                              <Check size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setRenamingProjectId(null); }}
                              className="p-1 rounded-md text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 cursor-pointer shrink-0"
                              title="Cancel"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="flex-1 truncate font-medium">{p.name}</span>
                            <span className="text-[10px] text-gray-400 dark:text-gray-500 tabular-nums shrink-0 group-hover:hidden">
                              {projChats.length}
                            </span>
                            <button
                              type="button"
                              data-project-menu-trigger={p.id}
                              onClick={(e) => openProjectMenu(e, p)}
                              className={`items-center justify-center h-6 rounded-lg transition-all cursor-pointer shrink-0 ${
                                isProjMenuOpen
                                  ? 'flex w-6 bg-black/10 dark:bg-white/15 text-gray-900 dark:text-white opacity-100'
                                  : 'flex w-0 overflow-hidden opacity-0 group-hover:w-6 group-hover:opacity-100 group-focus-within:w-6 group-focus-within:opacity-100 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-black/10 dark:hover:bg-white/10'
                              }`}
                              title="Project options"
                              aria-label="Project options"
                            >
                              <MoreHorizontal size={14} />
                            </button>
                          </>
                        )}
                      </div>

                      {isExpanded && (
                        <div className="pl-4 mt-0.5 space-y-0.5 border-l border-slate-200/70 dark:border-slate-800/80 ml-3">
                          {projChats.length === 0 ? (
                            <p className="text-[11px] text-slate-400 dark:text-slate-500 px-2.5 py-1 italic">
                              No chats in project
                            </p>
                          ) : (
                            projChats.map(renderChatItem)
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {recentChats.length > 0 && (() => {
            const now = new Date();
            const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
            const startOfYesterday = startOfToday - 86400000;
            const startOf7Days = startOfToday - 7 * 86400000;
            const startOf30Days = startOfToday - 30 * 86400000;

            const groups = new Map();
            recentChats.forEach((chat) => {
              const ts = chat.updatedAt || chat.createdAt || Date.now();
              const time = typeof ts === 'number' ? ts : new Date(ts).getTime() || Date.now();
              let label;
              if (time >= startOfToday) label = 'Today';
              else if (time >= startOfYesterday) label = 'Yesterday';
              else if (time >= startOf7Days) label = 'Previous 7 Days';
              else if (time >= startOf30Days) label = 'Previous 30 Days';
              else {
                const d = new Date(time);
                label = d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
              }
              if (!groups.has(label)) groups.set(label, []);
              groups.get(label).push(chat);
            });

            return (
              <nav aria-label="Recent chats" className="space-y-3 pb-4">
                {Array.from(groups.entries()).map(([groupLabel, groupChats]) => (
                  <div key={groupLabel} className="space-y-0.5">
                    <div className="px-2 text-[11.5px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      {groupLabel}
                    </div>
                    <ul className="space-y-0.5">
                      {groupChats.map(renderChatItem)}
                    </ul>
                  </div>
                ))}
              </nav>
            );
          })()}
        </>
      )}
    </div>
  );
}
