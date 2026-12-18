import React from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  SquarePen,
  Pin,
  PinOff,
  Trash2,
  Edit3,
  Check,
  X,
  Settings,
  Heart,
  Download,
  Copy,
  Lock,
  Unlock,
  Archive,
  ChevronRight,
  Folder,
  FolderPlus,
  FolderInput,
  SlidersHorizontal,
  Keyboard
} from 'lucide-react';
import { PROJECT_COLORS, getProjectColorMeta } from './chatExportHelpers';

export default function SidebarMenusAndModals({
  t,
  menuChat,
  menuState,
  setMenuState,
  menuRef,
  handleTogglePin,
  startRename,
  handleExportMarkdown,
  handleCopyChat,
  handleToggleLock,
  openMoveSubmenu,
  scheduleCloseMoveSubmenu,
  cancelCloseMoveSubmenu,
  moveSubmenuState,
  setMoveSubmenuState,
  moveSubmenuRef,
  handleArchiveChat,
  setDeleteTargetChat,
  projects,
  moveChatToProject,
  setExpandedProjects,
  openNewProjectModal,
  menuProject,
  projectMenuState,
  setProjectMenuState,
  projectMenuRef,
  createNewChatInProject,
  setRenamingProjectId,
  setRenameProjectText,
  setDeleteTargetProject,
  isNewProjectModalOpen,
  setIsNewProjectModalOpen,
  setPendingMoveChatId,
  submitNewProject,
  newProjectName,
  setNewProjectName,
  newProjectColor,
  setNewProjectColor,
  deleteTargetProject,
  confirmDeleteProject,
  deleteTargetChat,
  confirmDeleteChat,
  profileMenuState,
  setProfileMenuState,
  profileMenuRef,
  onOpenPersonalization,
  onOpenShortcuts,
  setSettingsTab,
  setIsSettingsOpen,
  handleCoffeeClick
}) {
  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      <AnimatePresence>
        {menuChat && menuState && (
          <motion.div
            ref={menuRef}
            key="chat-row-action-menu"
            role="menu"
            aria-label="Chat options"
            initial={{ opacity: 0, scale: 0.96, x: -4 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.96, x: -4 }}
            transition={{ duration: 0.12 }}
            style={{
              ...(menuState.openUpward
                ? { bottom: menuState.bottom }
                : { top: menuState.top }),
              left: menuState.left
            }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[9999] w-[208px] rounded-xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 shadow-2xl p-1.5 text-xs select-none"
          >
            {/* Group 1 */}
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                const chatId = menuChat.id;
                setMenuState(null);
                handleTogglePin(e, chatId);
              }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left font-medium"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                {menuChat.isPinned ? (
                  <>
                    <PinOff size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>Unpin</span>
                  </>
                ) : (
                  <>
                    <Pin size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Pin</span>
                  </>
                )}
              </span>
              <span className="text-xs text-slate-400 font-mono">P</span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={Boolean(menuChat.locked)}
              title={menuChat.locked ? 'Unlock to rename' : 'Rename'}
              onClick={(e) => {
                if (menuChat.locked) return;
                startRename(e, menuChat);
              }}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg transition-colors text-left font-medium ${
                menuChat.locked
                  ? 'text-slate-400 dark:text-slate-500 opacity-50 cursor-not-allowed'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 cursor-pointer'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Edit3 size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
                <span>Rename</span>
              </span>
              <span className="text-xs text-slate-400 font-mono">R</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                const chatToExport = menuChat;
                setMenuState(null);
                handleExportMarkdown(chatToExport);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left font-medium"
            >
              <Download size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
              <span>Export (.md)</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                const chatToCopy = menuChat;
                setMenuState(null);
                handleCopyChat(chatToCopy);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left font-medium"
            >
              <Copy size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
              <span>Copy chat</span>
            </button>

            {/* Group 2 */}
            <div className="my-1 border-t border-slate-200/80 dark:border-slate-800" />
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                const chatId = menuChat.id;
                setMenuState(null);
                handleToggleLock(e, chatId);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left font-medium"
            >
              {menuChat.locked ? (
                <>
                  <Unlock size={14} className="text-amber-500 dark:text-amber-400 shrink-0" />
                  <span>Unlock</span>
                </>
              ) : (
                <>
                  <Lock size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>Lock</span>
                </>
              )}
            </button>

            <div className="my-1 border-t border-slate-200/80 dark:border-slate-800" />
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={Boolean(moveSubmenuState)}
              onMouseEnter={openMoveSubmenu}
              onMouseLeave={scheduleCloseMoveSubmenu}
              onClick={(e) => {
                e.stopPropagation();
                if (moveSubmenuState) {
                  setMoveSubmenuState(null);
                } else {
                  openMoveSubmenu(e);
                }
              }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left font-medium"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <FolderInput size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
                <span className="truncate">Move to project</span>
              </span>
              <ChevronRight size={13} className="text-slate-400 shrink-0" />
            </button>

            {/* Group 3 */}
            <div className="my-1 border-t border-slate-200/80 dark:border-slate-800" />
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                const chatId = menuChat.id;
                setMenuState(null);
                handleArchiveChat(e, chatId);
              }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left font-medium"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Archive size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
                <span>Archive</span>
              </span>
              <span className="text-xs text-slate-400 font-mono">A</span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={Boolean(menuChat.locked)}
              aria-disabled={Boolean(menuChat.locked)}
              title={menuChat.locked ? 'Unlock to delete' : 'Delete'}
              onClick={(e) => {
                e.stopPropagation();
                if (menuChat.locked) return;
                const chatToDelete = menuChat;
                setMenuState(null);
                setDeleteTargetChat(chatToDelete);
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg transition-colors text-left font-medium ${
                menuChat.locked
                  ? 'text-rose-400/60 dark:text-rose-400/40 opacity-50 cursor-not-allowed'
                  : 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer'
              }`}
            >
              <Trash2 size={14} className="shrink-0" />
              <span>Delete</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Move to Project Sub-Menu Flyout */}
      <AnimatePresence>
        {menuChat && menuState && moveSubmenuState && (
          <motion.div
            ref={moveSubmenuRef}
            key="move-to-project-submenu"
            role="menu"
            aria-label="Move to project"
            initial={{ opacity: 0, scale: 0.96, x: -4 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.96, x: -4 }}
            transition={{ duration: 0.1 }}
            onMouseEnter={cancelCloseMoveSubmenu}
            onMouseLeave={scheduleCloseMoveSubmenu}
            style={{
              ...(moveSubmenuState.openUpward
                ? { bottom: moveSubmenuState.bottom }
                : { top: moveSubmenuState.top }),
              left: moveSubmenuState.left
            }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[10000] w-[204px] rounded-xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 shadow-2xl p-1.5 text-xs select-none"
          >
            <div className="max-h-48 overflow-y-auto space-y-0.5">
              {(projects || []).length === 0 ? (
                <p className="px-2.5 py-1.5 text-[11px] text-slate-400">No projects yet</p>
              ) : (
                (projects || []).map((p) => {
                  const colorMeta = getProjectColorMeta(p.color);
                  const isCurrent = menuChat.projectId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="menuitem"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (moveChatToProject) moveChatToProject(menuChat.id, p.id);
                        setExpandedProjects(prev => ({ ...prev, [p.id]: true }));
                        setMenuState(null);
                        setMoveSubmenuState(null);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left font-medium"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Folder size={13} className={`${colorMeta.iconClass} shrink-0`} />
                        <span className="truncate">{p.name}</span>
                      </span>
                      {isCurrent && <Check size={13} className="text-emerald-500 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>

            {menuChat.projectId && (
              <>
                <div className="my-1 border-t border-slate-200/80 dark:border-slate-800" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (moveChatToProject) moveChatToProject(menuChat.id, null);
                    setMenuState(null);
                    setMoveSubmenuState(null);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left font-medium"
                >
                  <X size={13} className="text-slate-400 shrink-0" />
                  <span>Remove from project</span>
                </button>
              </>
            )}

            <div className="my-1 border-t border-slate-200/80 dark:border-slate-800" />
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                openNewProjectModal(menuChat.id);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 transition-colors cursor-pointer text-left font-semibold"
            >
              <FolderPlus size={13} className="shrink-0" />
              <span>+ New project</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Project Row Action Menu */}
      <AnimatePresence>
        {menuProject && projectMenuState && (
          <motion.div
            ref={projectMenuRef}
            key="project-row-action-menu"
            role="menu"
            aria-label="Project options"
            initial={{ opacity: 0, scale: 0.96, x: -4 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.96, x: -4 }}
            transition={{ duration: 0.12 }}
            style={{
              ...(projectMenuState.openUpward
                ? { bottom: projectMenuState.bottom }
                : { top: projectMenuState.top }),
              left: projectMenuState.left
            }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[9999] w-[188px] rounded-xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 shadow-2xl p-1.5 text-xs select-none"
          >
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                const pid = menuProject.id;
                setProjectMenuState(null);
                setExpandedProjects(prev => ({ ...prev, [pid]: true }));
                if (createNewChatInProject) createNewChatInProject(pid);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left font-medium"
            >
              <SquarePen size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>New chat in project</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                const p = menuProject;
                setProjectMenuState(null);
                setRenamingProjectId(p.id);
                setRenameProjectText(p.name || '');
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left font-medium"
            >
              <Edit3 size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
              <span>Rename project</span>
            </button>

            <div className="my-1 border-t border-slate-200/80 dark:border-slate-800" />

            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                const p = menuProject;
                setProjectMenuState(null);
                setDeleteTargetProject(p);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer text-left font-medium"
            >
              <Trash2 size={14} className="shrink-0" />
              <span>Delete project</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* New Project Modal */}
      <AnimatePresence>
        {isNewProjectModalOpen && (
          <motion.div
            key="new-project-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setIsNewProjectModalOpen(false);
                setPendingMoveChatId(null);
              }
            }}
            className="fixed inset-0 z-[100] bg-slate-950/45 dark:bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.form
              onSubmit={submitNewProject}
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.15 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="new-project-dialog-title"
              className="bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xl max-w-sm w-full p-5 text-left relative overflow-hidden select-none"
            >
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/25 flex items-center justify-center shrink-0">
                    <FolderPlus size={18} />
                  </div>
                  <h3
                    id="new-project-dialog-title"
                    className="text-sm font-semibold text-slate-900 dark:text-white tracking-tight"
                  >
                    New project
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsNewProjectModalOpen(false);
                    setPendingMoveChatId(null);
                  }}
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                  aria-label="Close"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="new-project-name-input" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Project name
                  </label>
                  <input
                    id="new-project-name-input"
                    type="text"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="e.g. Research, Coding, Marketing..."
                    autoFocus
                    className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:border-emerald-500 outline-none text-slate-900 dark:text-white transition-colors"
                  />
                </div>

                <div>
                  <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-2">
                    Color
                  </span>
                  <div className="flex items-center gap-2.5">
                    {PROJECT_COLORS.map((col) => {
                      const selected = newProjectColor === col.id;
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => setNewProjectColor(col.id)}
                          title={col.label}
                          aria-label={`Select ${col.label} color`}
                          className={`w-6 h-6 rounded-full ${col.dotClass} transition-transform cursor-pointer flex items-center justify-center ${
                            selected ? `scale-110 ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#0F172A] ${col.ringClass}` : 'opacity-75 hover:opacity-100'
                          }`}
                        >
                          {selected && <Check size={12} className="text-white" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsNewProjectModalOpen(false);
                    setPendingMoveChatId(null);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newProjectName.trim()}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm cursor-pointer"
                >
                  Create project
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Project Confirmation Modal */}
      <AnimatePresence>
        {deleteTargetProject && (
          <motion.div
            key="delete-project-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setDeleteTargetProject(null);
              }
            }}
            className="fixed inset-0 z-[100] bg-slate-950/45 dark:bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.15 }}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="delete-project-dialog-title"
              aria-describedby="delete-project-dialog-description"
              className="bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xl max-w-md w-full p-6 text-left relative overflow-hidden select-none"
            >
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-500/25 flex items-center justify-center shrink-0">
                  <Trash2 size={20} />
                </div>
                <div className="flex-1 min-w-0">
                  <h3
                    id="delete-project-dialog-title"
                    className="text-base font-semibold text-slate-900 dark:text-white tracking-tight"
                  >
                    Delete project?
                  </h3>
                  <p
                    id="delete-project-dialog-description"
                    className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed break-words"
                  >
                    Delete &ldquo;{deleteTargetProject.name}&rdquo;? All conversations inside this project will be safely moved back to Recent.
                  </p>
                </div>
                <button
                  type="button"
                  data-modal-action="cancel"
                  onClick={() => setDeleteTargetProject(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer shrink-0"
                  title="Cancel"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="mt-6 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  data-modal-action="cancel"
                  onClick={() => setDeleteTargetProject(null)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-modal-action="confirm"
                  autoFocus
                  onClick={confirmDeleteProject}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-red-600 hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500 transition-colors shadow-sm cursor-pointer"
                >
                  <Trash2 size={13} />
                  <span>Delete project</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Chat Confirmation Modal */}
      <AnimatePresence>
        {deleteTargetChat && (
          <motion.div
            key="delete-chat-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setDeleteTargetChat(null);
              }
            }}
            className="fixed inset-0 z-[100] bg-slate-950/45 dark:bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.15 }}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="delete-chat-dialog-title"
              aria-describedby="delete-chat-dialog-description"
              className="bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xl max-w-md w-full p-6 text-left relative overflow-hidden select-none"
            >
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-500/25 flex items-center justify-center shrink-0">
                  <Trash2 size={20} />
                </div>
                <div className="flex-1 min-w-0">
                  <h3
                    id="delete-chat-dialog-title"
                    className="text-base font-semibold text-slate-900 dark:text-white tracking-tight"
                  >
                    Delete conversation?
                  </h3>
                  <p
                    id="delete-chat-dialog-description"
                    className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed break-words"
                  >
                    Are you sure you want to permanently delete &ldquo;{deleteTargetChat.title || t('common.new_chat', 'New chat')}&rdquo;? This action cannot be undone.
                  </p>
                </div>
                <button
                  type="button"
                  data-modal-action="cancel"
                  onClick={() => setDeleteTargetChat(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer shrink-0"
                  title="Cancel"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="mt-6 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  data-modal-action="cancel"
                  onClick={() => setDeleteTargetChat(null)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-modal-action="confirm"
                  autoFocus
                  onClick={confirmDeleteChat}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-red-600 hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500 transition-colors shadow-sm cursor-pointer"
                >
                  <Trash2 size={13} />
                  <span>Delete</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Profile Popover Menu */}
      <AnimatePresence>
        {profileMenuState && (
          <motion.div
            ref={profileMenuRef}
            key="sidebar-profile-popover-menu"
            role="menu"
            aria-label="Account menu"
            initial={{ opacity: 0, scale: 0.96, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.12 }}
            style={{
              bottom: profileMenuState.bottom,
              left: profileMenuState.left
            }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[9999] w-[224px] rounded-2xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 shadow-2xl p-1.5 text-xs select-none"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setProfileMenuState(null);
                onOpenPersonalization?.();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left font-medium"
            >
              <SlidersHorizontal size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Personalization</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setProfileMenuState(null);
                onOpenShortcuts?.();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left font-medium"
            >
              <Keyboard size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
              <span>Keyboard shortcuts</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setProfileMenuState(null);
                if (setSettingsTab) setSettingsTab('Appearance');
                if (setIsSettingsOpen) setIsSettingsOpen(true);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left font-medium"
            >
              <Settings size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
              <span>{t('common.settings', 'Settings')}</span>
            </button>

            {handleCoffeeClick && (
              <>
                <div className="my-1 border-t border-slate-200/80 dark:border-slate-800" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuState(null);
                    handleCoffeeClick();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer text-left font-medium"
                >
                  <Heart size={14} className="text-rose-500 shrink-0" />
                  <span>{t('sidebar.support_mika', 'Support Mika AI')}</span>
                </button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body
  );
}
