import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PanelLeftClose,
  SquarePen,
  Search,
  Settings,
  Images,
  Blocks,
  CalendarClock,
  Compass
} from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';
import logo from '../assets/logo.png';
import {
  PROJECT_COLORS,
  getProjectColorMeta,
  sanitizeChatFilename,
  formatChatAsMarkdown,
  formatChatAsPlainText
} from './sidebar/chatExportHelpers';
import CollapsedRail from './sidebar/CollapsedRail';
import SidebarChatList, { ArchivedChatsDrawer } from './sidebar/SidebarChatList';
import SidebarStudiosSection from './sidebar/SidebarStudiosSection';
import SidebarMenusAndModals from './sidebar/SidebarMenusAndModals';


export {
  PROJECT_COLORS,
  getProjectColorMeta,
  sanitizeChatFilename,
  formatChatAsMarkdown,
  formatChatAsPlainText
};

export default function Sidebar({
  isOpen = true,
  onClose,
  onOpen,
  chats = [],
  setChats,
  projects = [],
  activeChatId,
  streamingChatIds = null,
  setActiveChatId,
  createNewChat,
  deleteChat,
  togglePinChat,
  toggleLockChat,
  archiveChat,
  unarchiveChat,
  createProject,
  renameProject,
  deleteProject,
  moveChatToProject,
  createNewChatInProject,
  onOpenSearch,
  activeView = 'chat',
  activeStudioId = null,
  pinnedStudioIds = [],
  onTogglePinStudio,
  onOpenStudio,
  onOpenExploreStudios,
  onOpenLibrary,
  mediaCount = 0,
  onOpenSkillsHub,
  onOpenScheduledTasks,
  scheduledCount = 0,
  onOpenPersonalization,
  onOpenShortcuts,
  triggerToast,
  userAvatar = null,
  userName = 'User',
  setIsSettingsOpen,
  setSettingsTab,
  handleCoffeeClick,
  currentWallpaper = '',
  pcStats = null,
  hardwareProfile = null,
  hasGpu = false,
  loadedLlmId = null,
  activeLlmModel = null
}) {
  const { t } = useTranslation();
  const [renamingId, setRenamingId] = useState(null);
  const [renameText, setRenameText] = useState('');
  const [menuState, setMenuState] = useState(null);
  const [moveSubmenuState, setMoveSubmenuState] = useState(null);
  const [projectMenuState, setProjectMenuState] = useState(null);
  const [profileMenuState, setProfileMenuState] = useState(null);
  const [deleteTargetChat, setDeleteTargetChat] = useState(null);
  const [deleteTargetProject, setDeleteTargetProject] = useState(null);
  const [showArchived, setShowArchived] = useState(false);
  const [expandedProjects, setExpandedProjects] = useState({});
  const [renamingProjectId, setRenamingProjectId] = useState(null);
  const [renameProjectText, setRenameProjectText] = useState('');
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectColor, setNewProjectColor] = useState('emerald');
  const [pendingMoveChatId, setPendingMoveChatId] = useState(null);
  const menuRef = useRef(null);
  const moveSubmenuRef = useRef(null);
  const projectMenuRef = useRef(null);
  const profileMenuRef = useRef(null);
  const moveSubmenuTimerRef = useRef(null);

  const hasWallpaper = Boolean(currentWallpaper);

  const notify = useCallback((message, options = {}) => {
    if (triggerToast) {
      triggerToast(message, options);
    } else {
      window.dispatchEvent(new CustomEvent('mika_toast', { detail: { message, ...options } }));
    }
  }, [triggerToast]);

  const handleExportMarkdown = useCallback((chat) => {
    if (!chat) return;
    const markdown = formatChatAsMarkdown(chat);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = sanitizeChatFilename(chat.title);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, []);

  const handleCopyChat = useCallback(async (chat) => {
    if (!chat) return;
    const text = formatChatAsPlainText(chat);
    try {
      await navigator.clipboard.writeText(text);
      notify('Chat copied to clipboard');
    } catch (err) {
      notify('Failed to copy chat', { type: 'error' });
    }
  }, [notify]);

  const startRename = useCallback((e, chat) => {
    if (e) e.stopPropagation();
    if (!chat || chat.locked) return;
    setMenuState(null);
    setRenamingId(chat.id);
    setRenameText(chat.title || 'New chat');
  }, []);

  const handleTogglePin = useCallback((e, chatId) => {
    if (togglePinChat) {
      togglePinChat(e, chatId);
      return;
    }
    if (setChats) {
      setChats(prev => (prev || []).map(c => (c.id === chatId ? { ...c, isPinned: !c.isPinned } : c)));
    }
  }, [togglePinChat, setChats]);

  const handleToggleLock = useCallback((e, chatId) => {
    if (toggleLockChat) {
      toggleLockChat(e, chatId);
      return;
    }
    if (setChats) {
      setChats(prev => (prev || []).map(c => (c.id === chatId ? { ...c, locked: !c.locked } : c)));
    }
  }, [toggleLockChat, setChats]);

  const handleArchiveChat = useCallback((e, chatId) => {
    if (archiveChat) {
      archiveChat(e, chatId);
      return;
    }
    if (setChats) {
      setChats(prev => (prev || []).map(c => (c.id === chatId ? { ...c, archived: true, isPinned: false } : c)));
    }
  }, [archiveChat, setChats]);

  const handleUnarchiveChat = useCallback((chatId) => {
    if (unarchiveChat) {
      unarchiveChat(chatId);
      return;
    }
    if (setChats) {
      setChats(prev => (prev || []).map(c => (c.id === chatId ? { ...c, archived: false, isPinned: false } : c)));
    }
  }, [unarchiveChat, setChats]);

  const menuChat = useMemo(() => {
    if (!menuState) return null;
    return (chats || []).find(c => c.id === menuState.chatId) || null;
  }, [menuState, chats]);

  const menuProject = useMemo(() => {
    if (!projectMenuState) return null;
    return (projects || []).find(p => p.id === projectMenuState.projectId) || null;
  }, [projectMenuState, projects]);

  const confirmDeleteChat = useCallback(() => {
    if (!deleteTargetChat) return;
    const targetId = deleteTargetChat.id;
    if (renamingId === targetId) setRenamingId(null);
    setDeleteTargetChat(null);
    if (deleteChat) {
      deleteChat(targetId);
    }
  }, [deleteTargetChat, renamingId, deleteChat]);

  useEffect(() => {
    if (!isOpen) {
      setMenuState(null);
      setMoveSubmenuState(null);
      setProjectMenuState(null);
      setProfileMenuState(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!profileMenuState) return;
    const handleMouseDown = (e) => {
      if (profileMenuRef.current && profileMenuRef.current.contains(e.target)) return;
      if (e.target?.closest?.('[data-profile-menu-trigger]')) return;
      setProfileMenuState(null);
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setProfileMenuState(null);
      }
    };
    const handleResize = () => setProfileMenuState(null);
    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [profileMenuState]);

  useEffect(() => {
    if (!menuState) {
      setMoveSubmenuState(null);
      return;
    }
    if (!menuChat) {
      setMenuState(null);
      setMoveSubmenuState(null);
      return;
    }

    const handleMouseDown = (e) => {
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      if (moveSubmenuRef.current && moveSubmenuRef.current.contains(e.target)) return;
      const triggerEl = e.target?.closest?.('[data-chat-menu-trigger]');
      if (triggerEl && triggerEl.getAttribute('data-chat-menu-trigger') === String(menuState.chatId)) {
        return;
      }
      setMenuState(null);
      setMoveSubmenuState(null);
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setMenuState(null);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;

      const key = e.key.toLowerCase();
      if (key === 'p') {
        e.preventDefault();
        e.stopPropagation();
        const chatId = menuChat.id;
        setMenuState(null);
        handleTogglePin(null, chatId);
      } else if (key === 'r') {
        if (!menuChat.locked) {
          e.preventDefault();
          e.stopPropagation();
          startRename(null, menuChat);
        }
      } else if (key === 'a') {
        e.preventDefault();
        e.stopPropagation();
        const chatId = menuChat.id;
        setMenuState(null);
        handleArchiveChat(null, chatId);
      }
    };

    const handleResize = () => {
      setMenuState(null);
      setMoveSubmenuState(null);
    };

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [menuState, menuChat, handleTogglePin, handleArchiveChat, startRename]);

  useEffect(() => {
    if (!projectMenuState) return;
    if (!menuProject) {
      setProjectMenuState(null);
      return;
    }

    const handleMouseDown = (e) => {
      if (projectMenuRef.current && projectMenuRef.current.contains(e.target)) return;
      const triggerEl = e.target?.closest?.('[data-project-menu-trigger]');
      if (triggerEl && triggerEl.getAttribute('data-project-menu-trigger') === String(projectMenuState.projectId)) {
        return;
      }
      setProjectMenuState(null);
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setProjectMenuState(null);
      }
    };

    const handleResize = () => setProjectMenuState(null);

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [projectMenuState, menuProject]);

  const confirmDeleteProject = useCallback(() => {
    if (!deleteTargetProject) return;
    const pid = deleteTargetProject.id;
    setDeleteTargetProject(null);
    if (deleteProject) deleteProject(pid);
  }, [deleteTargetProject, deleteProject]);

  useEffect(() => {
    if (!deleteTargetProject) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setDeleteTargetProject(null);
      } else if (e.key === 'Enter') {
        if (document.activeElement?.dataset?.modalAction === 'cancel') return;
        e.preventDefault();
        e.stopPropagation();
        confirmDeleteProject();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [deleteTargetProject, confirmDeleteProject]);

  const submitNewProject = useCallback((e) => {
    if (e) e.preventDefault();
    const trimmed = newProjectName.trim();
    if (!trimmed) return;
    const created = createProject ? createProject(trimmed, newProjectColor) : null;
    if (created) {
      setExpandedProjects(prev => ({ ...prev, [created.id]: true }));
      if (pendingMoveChatId && moveChatToProject) {
        moveChatToProject(pendingMoveChatId, created.id);
      }
    }
    setIsNewProjectModalOpen(false);
    setNewProjectName('');
    setNewProjectColor('emerald');
    setPendingMoveChatId(null);
  }, [newProjectName, newProjectColor, createProject, pendingMoveChatId, moveChatToProject]);

  useEffect(() => {
    if (!isNewProjectModalOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsNewProjectModalOpen(false);
        setPendingMoveChatId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isNewProjectModalOpen]);

  useEffect(() => {
    if (!deleteTargetChat) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setDeleteTargetChat(null);
      } else if (e.key === 'Enter') {
        if (document.activeElement?.dataset?.modalAction === 'cancel') {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        confirmDeleteChat();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [deleteTargetChat, confirmDeleteChat]);

  const activeChats = useMemo(() => {
    return Array.isArray(chats)
      ? chats.filter(c => {
          if (c.archived) return false;
          const hasMsgs = Array.isArray(c.messages) && c.messages.length > 0;
          const hasCustomTitle = Boolean(c.title && c.title.trim() && c.title.trim() !== 'New chat');
          return hasMsgs || hasCustomTitle || Boolean(c.projectId) || Boolean(c.isPinned);
        })
      : [];
  }, [chats]);

  const archivedChats = useMemo(() => {
    return Array.isArray(chats)
      ? chats
          .filter(c => Boolean(c.archived))
          .sort((a, b) => (b.createdAt || b.id || 0) - (a.createdAt || a.id || 0))
      : [];
  }, [chats]);

  const filteredChats = useMemo(() => {
    return [...activeChats].sort((a, b) => {
      if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
        return a.isPinned ? -1 : 1;
      }
      return (b.createdAt || b.id || 0) - (a.createdAt || a.id || 0);
    });
  }, [activeChats]);

  const pinnedChats = useMemo(() => filteredChats.filter(c => c.isPinned), [filteredChats]);
  const recentChats = useMemo(() => filteredChats.filter(c => !c.isPinned && !c.projectId), [filteredChats]);

  const projectGroups = useMemo(() => {
    const list = Array.isArray(projects) ? projects : [];
    return list.map(p => {
      const chatsInProject = activeChats
        .filter(c => c.projectId === p.id)
        .sort((a, b) => (b.createdAt || b.id || 0) - (a.createdAt || a.id || 0));
      return { project: p, chats: chatsInProject };
    });
  }, [projects, activeChats]);

  const openProjectMenu = (e, project) => {
    e.stopPropagation();
    setMenuState(null);
    setMoveSubmenuState(null);
    if (projectMenuState?.projectId === project.id) {
      setProjectMenuState(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 188;
    const estimatedMenuHeight = 132;
    const spaceBelow = window.innerHeight - rect.top;
    const openUpward = spaceBelow < estimatedMenuHeight + 12;
    const left = Math.min(rect.right + 8, window.innerWidth - menuWidth - 8);
    setProjectMenuState({
      projectId: project.id,
      openUpward,
      top: Math.max(8, rect.top),
      bottom: Math.max(8, window.innerHeight - rect.bottom),
      left
    });
  };

  const openMoveSubmenu = (e) => {
    if (moveSubmenuTimerRef.current) {
      clearTimeout(moveSubmenuTimerRef.current);
      moveSubmenuTimerRef.current = null;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const subWidth = 204;
    const estimatedHeight = Math.min(260, Math.max(96, ((projects || []).length + 2) * 34 + 16));
    const spaceRight = window.innerWidth - rect.right;
    const left = spaceRight >= subWidth + 12
      ? rect.right + 6
      : Math.max(8, rect.left - subWidth - 6);
    const spaceBelow = window.innerHeight - rect.top;
    const openUpward = spaceBelow < estimatedHeight + 12;
    setMoveSubmenuState({
      left,
      openUpward,
      top: Math.max(8, rect.top - 4),
      bottom: Math.max(8, window.innerHeight - rect.bottom - 4)
    });
  };

  const scheduleCloseMoveSubmenu = () => {
    if (moveSubmenuTimerRef.current) clearTimeout(moveSubmenuTimerRef.current);
    moveSubmenuTimerRef.current = setTimeout(() => {
      setMoveSubmenuState(null);
    }, 120);
  };

  const cancelCloseMoveSubmenu = () => {
    if (moveSubmenuTimerRef.current) {
      clearTimeout(moveSubmenuTimerRef.current);
      moveSubmenuTimerRef.current = null;
    }
  };

  const openNewProjectModal = (chatIdToMove = null) => {
    setMenuState(null);
    setMoveSubmenuState(null);
    setProjectMenuState(null);
    setPendingMoveChatId(chatIdToMove);
    setNewProjectName('');
    setNewProjectColor('emerald');
    setIsNewProjectModalOpen(true);
  };

  const commitProjectRename = (e, projectId) => {
    if (e) e.stopPropagation();
    const trimmed = renameProjectText.trim();
    if (trimmed && renameProject) {
      renameProject(projectId, trimmed);
    }
    setRenamingProjectId(null);
    setRenameProjectText('');
  };

  const openChatMenu = (e, chat) => {
    e.stopPropagation();
    setProjectMenuState(null);
    setMoveSubmenuState(null);
    if (menuState?.chatId === chat.id) {
      setMenuState(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 208;
    const estimatedMenuHeight = 330;
    const spaceBelow = window.innerHeight - rect.top;
    const openUpward = spaceBelow < estimatedMenuHeight + 12;
    const left = Math.min(rect.right + 8, window.innerWidth - menuWidth - 8);
    setMenuState({
      chatId: chat.id,
      openUpward,
      top: Math.max(8, rect.top),
      bottom: Math.max(8, window.innerHeight - rect.bottom),
      left
    });
  };

  const commitRename = (e, chatId) => {
    if (e) e.stopPropagation();
    const trimmed = renameText.trim();
    if (trimmed && setChats) {
      setChats(prev => (prev || []).map(c => (c.id === chatId ? { ...c, title: trimmed } : c)));
    }
    setRenamingId(null);
    setRenameText('');
  };

  return (
    <>
      {/* Mobile backdrop when sidebar drawer is open */}
      {isOpen && (
        <div
          onClick={() => onClose && onClose()}
          className="fixed inset-0 z-20 bg-slate-950/35 backdrop-blur-[1px] md:hidden"
          aria-hidden="true"
        />
      )}

      {/* Desktop Collapsed 64px Icon Rail */}
      {!isOpen && (
        <CollapsedRail
          t={t}
          hasWallpaper={hasWallpaper}
          onOpen={onOpen}
          onOpenSearch={onOpenSearch}
          createNewChat={createNewChat}
          onOpenLibrary={onOpenLibrary}
          activeView={activeView}
          mediaCount={mediaCount}
          onOpenExploreStudios={onOpenExploreStudios}
          onOpenSkillsHub={onOpenSkillsHub}
          onOpenScheduledTasks={onOpenScheduledTasks}
          scheduledCount={scheduledCount}
          setSettingsTab={setSettingsTab}
          setIsSettingsOpen={setIsSettingsOpen}
          pcStats={pcStats}
          hasGpu={hasGpu}
          profileMenuState={profileMenuState}
          setProfileMenuState={setProfileMenuState}
          userName={userName}
          userAvatar={userAvatar}
        />
      )}

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.aside
            key="mika-sidebar"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 280, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className={`fixed lg:relative inset-y-0 left-0 h-full shrink-0 flex flex-col overflow-hidden z-30 lg:z-20 transition-colors duration-150 ${
              hasWallpaper
                ? 'bg-white/80 dark:bg-black/55 backdrop-blur-xl'
                : 'bg-[var(--color-sidebar-bg)]'
            }`}
          >
            {/* Top Brand + Collapse */}
            <div className="p-3 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <img src={logo} alt="Mika AI" className="w-7 h-7 rounded-[var(--radius-control)] object-cover shadow-sm shrink-0" />
                <span className="font-semibold text-sm tracking-tight text-[var(--color-text)] truncate">
                  {t('common.appName', 'Mika AI')}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {onOpenSearch && (
                  <button
                    type="button"
                    onClick={onOpenSearch}
                    className="p-1.5 rounded-[var(--radius-control)] text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-hover-overlay)] transition-all duration-150 active:scale-[0.98] cursor-pointer"
                    title="Search chats, tools & commands (Ctrl+K)"
                    aria-label="Open command palette"
                  >
                    <Search size={17} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onClose && onClose()}
                  className="p-1.5 rounded-[var(--radius-control)] text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-hover-overlay)] transition-all duration-150 active:scale-[0.98] cursor-pointer"
                  title="Collapse sidebar"
                  aria-label="Collapse sidebar"
                >
                  <PanelLeftClose size={18} />
                </button>
              </div>
            </div>

            {/* Primary New Chat + Compact Nav */}
            <div className="px-3 pb-2 shrink-0 space-y-1">
              <button
                type="button"
                onClick={() => createNewChat && createNewChat()}
                className="w-full h-9 flex items-center gap-2 px-3 rounded-[var(--radius-control)] text-[13.5px] font-medium text-[var(--color-text)] hover:bg-zinc-100 dark:hover:bg-zinc-800/70 border border-[var(--color-border)] transition-all duration-150 active:scale-[0.98] cursor-pointer"
                title={t('sidebar.new_chat', 'New chat')}
              >
                <SquarePen size={15} className="shrink-0 text-[var(--color-text-muted)]" />
                <span>{t('sidebar.new_chat', 'New chat')}</span>
              </button>

              {onOpenLibrary && (
                <button
                  type="button"
                  onClick={onOpenLibrary}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[14px] font-medium transition-all cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                    activeView === 'library'
                      ? hasWallpaper
                        ? 'bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-950 dark:text-white border-emerald-500/35 font-semibold shadow-2xs'
                        : 'bg-zinc-100/90 dark:bg-zinc-800/70 text-zinc-900 dark:text-zinc-100 border-zinc-200/80 dark:border-zinc-700/60 font-semibold shadow-xs'
                      : hasWallpaper
                      ? 'border-transparent text-zinc-800 dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10'
                      : 'border-transparent text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100/90 dark:hover:bg-zinc-800/70'
                  }`}
                  title="Media Library"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Images size={15} className={activeView === 'library' ? 'text-emerald-600 dark:text-emerald-400 shrink-0' : 'text-zinc-600 dark:text-zinc-400 shrink-0'} />
                    <span className="truncate">Library</span>
                  </span>
                  {mediaCount > 0 && (
                    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums leading-none">
                      {mediaCount}
                    </span>
                  )}
                </button>
              )}

              {onOpenExploreStudios && (
                <button
                  type="button"
                  onClick={onOpenExploreStudios}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[14px] font-medium transition-all cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                    activeView === 'explore_studios'
                      ? hasWallpaper
                        ? 'bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-950 dark:text-white border-emerald-500/35 font-semibold shadow-2xs'
                        : 'bg-zinc-100/90 dark:bg-zinc-800/70 text-zinc-900 dark:text-zinc-100 border-zinc-200/80 dark:border-zinc-700/60 font-semibold shadow-xs'
                      : hasWallpaper
                      ? 'border-transparent text-zinc-800 dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10'
                      : 'border-transparent text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100/90 dark:hover:bg-zinc-800/70'
                  }`}
                  title="Explore Studios"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Compass size={15} className={activeView === 'explore_studios' ? 'text-emerald-600 dark:text-emerald-400 shrink-0' : 'text-zinc-600 dark:text-zinc-400 shrink-0'} />
                    <span className="truncate">Explore Studios</span>
                  </span>
                </button>
              )}

              {onOpenSkillsHub && (
                <button
                  type="button"
                  onClick={onOpenSkillsHub}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[14px] font-medium transition-all cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                    activeView === 'skills'
                      ? hasWallpaper
                        ? 'bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-950 dark:text-white border-emerald-500/35 font-semibold shadow-2xs'
                        : 'bg-zinc-100/90 dark:bg-zinc-800/70 text-zinc-900 dark:text-zinc-100 border-zinc-200/80 dark:border-zinc-700/60 font-semibold shadow-xs'
                      : hasWallpaper
                      ? 'border-transparent text-zinc-800 dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10'
                      : 'border-transparent text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100/90 dark:hover:bg-zinc-800/70'
                  }`}
                  title="Tools & Skills"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Blocks size={15} className={activeView === 'skills' ? 'text-emerald-600 dark:text-emerald-400 shrink-0' : 'text-zinc-600 dark:text-zinc-400 shrink-0'} />
                    <span className="truncate">Tools &amp; Skills</span>
                  </span>
                </button>
              )}

              {onOpenScheduledTasks && (
                <button
                  type="button"
                  onClick={onOpenScheduledTasks}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[14px] font-medium transition-all cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                    activeView === 'tasks'
                      ? hasWallpaper
                        ? 'bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-950 dark:text-white border-emerald-500/35 font-semibold shadow-2xs'
                        : 'bg-zinc-100/90 dark:bg-zinc-800/70 text-zinc-900 dark:text-zinc-100 border-zinc-200/80 dark:border-zinc-700/60 font-semibold shadow-xs'
                      : hasWallpaper
                      ? 'border-transparent text-zinc-800 dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10'
                      : 'border-transparent text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100/90 dark:hover:bg-zinc-800/70'
                  }`}
                  title="Scheduled Tasks"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <CalendarClock size={15} className={activeView === 'tasks' ? 'text-emerald-600 dark:text-emerald-400 shrink-0' : 'text-zinc-600 dark:text-zinc-400 shrink-0'} />
                    <span className="truncate">Scheduled</span>
                  </span>
                  {scheduledCount > 0 && (
                    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums leading-none">
                      {scheduledCount}
                    </span>
                  )}
                </button>
              )}
            </div>

            {/* Chat List */}
            <SidebarChatList
              t={t}
              hasWallpaper={hasWallpaper}
              activeView={activeView}
              activeChatId={activeChatId}
          streamingChatIds={streamingChatIds}
              setActiveChatId={setActiveChatId}
              filteredChats={filteredChats}
              pinnedChats={pinnedChats}
              recentChats={recentChats}
              projectGroups={projectGroups}
              renamingId={renamingId}
              setRenamingId={setRenamingId}
              renameText={renameText}
              setRenameText={setRenameText}
              commitRename={commitRename}
              menuState={menuState}
              setMenuState={setMenuState}
              moveSubmenuState={moveSubmenuState}
              setMoveSubmenuState={setMoveSubmenuState}
              projectMenuState={projectMenuState}
              setProjectMenuState={setProjectMenuState}
              openChatMenu={openChatMenu}
              expandedProjects={expandedProjects}
              setExpandedProjects={setExpandedProjects}
              renamingProjectId={renamingProjectId}
              setRenamingProjectId={setRenamingProjectId}
              renameProjectText={renameProjectText}
              setRenameProjectText={setRenameProjectText}
              commitProjectRename={commitProjectRename}
              openProjectMenu={openProjectMenu}
              openNewProjectModal={openNewProjectModal}
              studiosSection={
                onOpenStudio ? (
                  <SidebarStudiosSection
                    hasWallpaper={hasWallpaper}
                    activeView={activeView}
                    activeStudioId={activeStudioId}
                    pinnedStudioIds={pinnedStudioIds}
                    onTogglePinStudio={onTogglePinStudio}
                    onOpenStudio={onOpenStudio}
                  />
                ) : null
              }
            />

            {/* Footer: Archived, Support, Profile & Settings */}
            <div className={`p-2.5 border-t space-y-1.5 shrink-0 ${
              hasWallpaper ? 'border-gray-200/60 dark:border-white/10' : 'border-slate-200/80 dark:border-slate-800/90'
            }`}>
              <ArchivedChatsDrawer
                t={t}
                hasWallpaper={hasWallpaper}
                archivedChats={archivedChats}
                showArchived={showArchived}
                setShowArchived={setShowArchived}
                handleUnarchiveChat={handleUnarchiveChat}
                deleteChat={deleteChat}
                setDeleteTargetChat={setDeleteTargetChat}
              />

              <div className="flex items-center justify-between gap-2 px-1 py-0.5">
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
                      left: Math.max(8, rect.left),
                      bottom: Math.max(8, window.innerHeight - rect.top + 8)
                    });
                  }}
                  aria-expanded={Boolean(profileMenuState)}
                  aria-haspopup="menu"
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-xl p-1.5 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                  title="Account & Personalization"
                >
                  <div className="w-7 h-7 rounded-full overflow-hidden bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {userAvatar ? (
                      <img src={userAvatar} alt={userName} className="w-full h-full object-cover" />
                    ) : (
                      <span>{(userName || 'U').charAt(0).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-slate-900 dark:text-[#e6edf3] truncate leading-tight">
                      {userName || 'User'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
                      {t('sidebar.personal_account', 'Personal account')}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (setSettingsTab) setSettingsTab('Appearance');
                    if (setIsSettingsOpen) setIsSettingsOpen(true);
                  }}
                  className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                  title={t('common.settings', 'Settings')}
                  aria-label={t('common.settings', 'Settings')}
                >
                  <Settings size={16} />
                </button>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <SidebarMenusAndModals
        t={t}
        menuChat={menuChat}
        menuState={menuState}
        setMenuState={setMenuState}
        menuRef={menuRef}
        handleTogglePin={handleTogglePin}
        startRename={startRename}
        handleExportMarkdown={handleExportMarkdown}
        handleCopyChat={handleCopyChat}
        handleToggleLock={handleToggleLock}
        openMoveSubmenu={openMoveSubmenu}
        scheduleCloseMoveSubmenu={scheduleCloseMoveSubmenu}
        cancelCloseMoveSubmenu={cancelCloseMoveSubmenu}
        moveSubmenuState={moveSubmenuState}
        setMoveSubmenuState={setMoveSubmenuState}
        moveSubmenuRef={moveSubmenuRef}
        handleArchiveChat={handleArchiveChat}
        setDeleteTargetChat={setDeleteTargetChat}
        projects={projects}
        moveChatToProject={moveChatToProject}
        setExpandedProjects={setExpandedProjects}
        openNewProjectModal={openNewProjectModal}
        menuProject={menuProject}
        projectMenuState={projectMenuState}
        setProjectMenuState={setProjectMenuState}
        projectMenuRef={projectMenuRef}
        createNewChatInProject={createNewChatInProject}
        setRenamingProjectId={setRenamingProjectId}
        setRenameProjectText={setRenameProjectText}
        setDeleteTargetProject={setDeleteTargetProject}
        isNewProjectModalOpen={isNewProjectModalOpen}
        setIsNewProjectModalOpen={setIsNewProjectModalOpen}
        setPendingMoveChatId={setPendingMoveChatId}
        submitNewProject={submitNewProject}
        newProjectName={newProjectName}
        setNewProjectName={setNewProjectName}
        newProjectColor={newProjectColor}
        setNewProjectColor={setNewProjectColor}
        deleteTargetProject={deleteTargetProject}
        confirmDeleteProject={confirmDeleteProject}
        deleteTargetChat={deleteTargetChat}
        confirmDeleteChat={confirmDeleteChat}
        profileMenuState={profileMenuState}
        setProfileMenuState={setProfileMenuState}
        profileMenuRef={profileMenuRef}
        onOpenPersonalization={onOpenPersonalization}
        onOpenShortcuts={onOpenShortcuts}
        setSettingsTab={setSettingsTab}
        setIsSettingsOpen={setIsSettingsOpen}
        handleCoffeeClick={handleCoffeeClick}
      />
    </>
  );
}
