import { useState, useEffect, useMemo, useCallback } from 'react';

/**
 * Generates a clean, intelligent title from user input and AI response.
 */
export const generateSmartChatTitle = (rawText = "", aiText = "", fallback = "New chat") => {
  if (!rawText || !rawText.trim()) return fallback;
  const clean = (str) => (str || "").trim().replace(/^["']|["']$/g, '').replace(/[\r\n]+/g, ' ');
  let text = clean(rawText);

  // Rule: For "hi" or bare single-word greetings -> Title it "Hi" or "Hello"
  const singleGreetingMatch = text.match(/^(hi|hello|hey|yo|howdy|greetings)[\s!.,?]*$/i);
  if (singleGreetingMatch) {
    const g = singleGreetingMatch[1].toLowerCase();
    return g.charAt(0).toUpperCase() + g.slice(1);
  }

  // Strip question filler & preambles ("hi", "hello", "please", "can you", etc.)
  const preambleRegex = /^(hi|hello|hey|greetings|please|can you (please )?|could you (please )?|would you (please )?|tell me about|explain|how (to|do i|can i)|what (is|are|was|were)|write a (story|poem|essay|code|script)?( about)?|create a|give me a|give me)\s+/gi;
  let stripped = text;
  let prev = '';
  while (stripped !== prev) {
    prev = stripped;
    stripped = stripped.replace(preambleRegex, '').replace(/^[,\s!.-]+/, '').trim();
  }
  if (!stripped) stripped = text;
  stripped = stripped.replace(/[?.!,:;]+$/, '').trim();

  // Split into words
  const words = stripped.split(/\s+/).filter(Boolean);

  // Rule: "General chat" only if the message is under 3 words
  if (words.length < 3) {
    return "General chat";
  }

  // Rule: Title = first 4–6 meaningful words of that message
  const wordCount = Math.min(Math.max(words.length >= 6 ? 5 : 4, 4), 6);
  const selected = words.slice(0, wordCount);
  let title = selected.join(' ');
  title = title.charAt(0).toUpperCase() + title.slice(1);

  if (words.length > wordCount) {
    title += '…';
  }

  return title || fallback;
};

/**
 * Derives a chat title from a collection of messages.
 */
export const deriveChatTitleFromMessages = (messages = [], currentPrompt = "", currentAiResponse = "", mode = 'chat') => {
  const msgs = Array.isArray(messages) ? messages : [];
  const allUserMsgs = msgs.filter(m => m.role === 'user' || m.sender === 'user');
  
  // Rule: Never title a chat until the first user message exists!
  const firstUserMsg = allUserMsgs[0] || (currentPrompt ? { content: currentPrompt } : null);
  if (!firstUserMsg) {
    return "New chat";
  }

  const text = (firstUserMsg.content || firstUserMsg.text || "").trim();
  if (!text) {
    if (firstUserMsg.file?.name) return `File: ${firstUserMsg.file.name}`;
    if (mode === 'image' || firstUserMsg.mode === 'image') return "Image creation";
    if (mode === 'video' || firstUserMsg.mode === 'video') return "Video clip";
    return "New chat";
  }

  if (mode === 'image' || firstUserMsg.mode === 'image') {
    const cleaned = generateSmartChatTitle(text, "", "Image creation");
    return cleaned.startsWith("Image") ? cleaned : `Image: ${cleaned}`;
  }
  if (mode === 'video' || firstUserMsg.mode === 'video') {
    const cleaned = generateSmartChatTitle(text, "", "Video clip");
    return cleaned.startsWith("Video") ? cleaned : `Video: ${cleaned}`;
  }

  return generateSmartChatTitle(text, currentAiResponse || "");
};

/**
 * Custom hook to manage chat persistence, storage sync, and thread management.
 */
export default function useChatStorage({ onResetMode, onResetInputs } = {}) {
  const [chats, setChats] = useState(() => {
    try {
      const saved = localStorage.getItem('mika_chats');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(c => {
            let t = c.title || '';
            if (!t || t.toLowerCase() === 'new conversation' || t.toLowerCase() === 'new chat') {
              t = 'New chat';
            }
            return {
              ...c,
              title: t,
              isPinned: Boolean(c.isPinned),
              locked: Boolean(c.locked),
              archived: Boolean(c.archived),
              projectId: c.projectId || null
            };
          });
        }
      }
      return [
        {
          id: 1,
          title: "New chat",
          createdAt: Date.now(),
          isPinned: false,
          locked: false,
          archived: false,
          projectId: null,
          messages: []
        }
      ];
    } catch (e) {
      return [{ id: 1, title: "New chat", messages: [], isPinned: false, locked: false, archived: false, projectId: null, createdAt: Date.now() }];
    }
  });

  const [projects, setProjects] = useState(() => {
    try {
      const saved = localStorage.getItem('mika_projects');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map(p => ({
            id: String(p.id),
            name: String(p.name || 'Untitled Project'),
            color: p.color || 'emerald',
            createdAt: p.createdAt || Date.now()
          }));
        }
      }
      return [];
    } catch (e) {
      return [];
    }
  });

  const [activeChatId, setActiveChatId] = useState(() => {
    return parseInt(localStorage.getItem('mika_active_id') || 1, 10);
  });

  const [isTemporaryMode, setIsTemporaryMode] = useState(false);
  const [temporaryMessages, setTemporaryMessages] = useState([]);

  const exitTemporaryMode = useCallback(() => {
    setIsTemporaryMode(false);
    setTemporaryMessages([]);
  }, []);

  const toggleTemporaryMode = useCallback(() => {
    setIsTemporaryMode(prev => {
      const next = !prev;
      setTemporaryMessages([]);
      if (onResetMode) onResetMode();
      if (onResetInputs) onResetInputs();
      return next;
    });
  }, [onResetMode, onResetInputs]);

  const selectChatId = useCallback((id) => {
    exitTemporaryMode();
    setActiveChatId(id);
  }, [exitTemporaryMode]);

  // Retroactively clean up chat titles and prune redundant empty chats
  useEffect(() => {
    setChats(prevChats => {
      let changed = false;
      const list = prevChats || [];
      
      let keptOneEmpty = false;
      const filtered = list.filter(c => {
        const hasMessages = Array.isArray(c.messages) && c.messages.length > 0;
        if (hasMessages) return true;
        if (!keptOneEmpty && (c.id === activeChatId || list.every(item => item.id !== activeChatId || (item.messages && item.messages.length > 0)))) {
          keptOneEmpty = true;
          return true;
        }
        changed = true;
        return false;
      });

      const updated = filtered.map(c => {
        const hasMessages = Array.isArray(c.messages) && c.messages.length > 0;
        if (!hasMessages) {
          if (c.title !== 'New chat') {
            changed = true;
            return { ...c, title: 'New chat' };
          }
          return c;
        }

        const t = (c.title || "").toLowerCase().trim();
        const needsSmartTitle = !c.title || 
          t === 'new chat' || 
          t === 'new conversation' || 
          t === 'general chat' ||
          t.startsWith('conversation');

        if (needsSmartTitle) {
          const derived = deriveChatTitleFromMessages(c.messages);
          if (derived && derived !== c.title) {
            changed = true;
            return { ...c, title: derived };
          }
        }
        return c;
      });

      return changed ? updated : prevChats;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('mika_chats', JSON.stringify(chats));
      localStorage.setItem('mika_active_id', String(activeChatId));
    } catch (e) {}
  }, [chats, activeChatId]);

  useEffect(() => {
    try {
      localStorage.setItem('mika_projects', JSON.stringify(projects));
    } catch (e) {}
  }, [projects]);

  const activeChat = useMemo(() => {
    if (isTemporaryMode) {
      return {
        id: '__temporary__',
        title: 'Temporary Chat',
        isTemporary: true,
        messages: temporaryMessages
      };
    }
    const nonArchived = (chats || []).filter(c => !c.archived);
    return (
      (chats && chats.find(c => c.id === activeChatId && !c.archived)) ||
      nonArchived[0] ||
      (chats && chats[0]) ||
      { id: 1, title: "New chat", messages: [] }
    );
  }, [isTemporaryMode, temporaryMessages, chats, activeChatId]);

  const createNewChat = useCallback(() => {
    if (isTemporaryMode) {
      exitTemporaryMode();
    }
    if (!isTemporaryMode && activeChat && !activeChat.archived && (!activeChat.messages || activeChat.messages.length === 0)) {
      if (onResetMode) onResetMode();
      return;
    }
    const existingEmpty = (chats || []).find(c => !c.archived && (!c.messages || c.messages.length === 0));
    if (existingEmpty) {
      setActiveChatId(existingEmpty.id);
      if (onResetMode) onResetMode();
      return;
    }
    const newChat = { id: Date.now(), createdAt: Date.now(), title: "New chat", isPinned: false, locked: false, archived: false, projectId: null, messages: [] };
    setChats(prev => [newChat, ...(prev || [])]);
    setActiveChatId(newChat.id);
    if (onResetMode) onResetMode();
  }, [isTemporaryMode, exitTemporaryMode, activeChat, chats, onResetMode]);

  const deleteChat = useCallback((arg1, arg2) => {
    const e = arg1 && typeof arg1 === 'object' && arg1.stopPropagation ? arg1 : (arg2 && typeof arg2 === 'object' && arg2.stopPropagation ? arg2 : null);
    const id = arg1 && typeof arg1 === 'object' && arg1.stopPropagation ? arg2 : arg1;
    if (e) e.stopPropagation();
    setChats(prev => {
      const target = (prev || []).find(c => c.id === id);
      if (target?.locked) return prev;

      const updated = (prev || []).filter(c => c.id !== id);
      const remainingActive = updated.filter(c => !c.archived);
      if (updated.length === 0 || remainingActive.length === 0) {
        const fresh = { id: Date.now(), createdAt: Date.now(), title: "New chat", isPinned: false, locked: false, archived: false, messages: [] };
        setActiveChatId(fresh.id);
        return [fresh, ...updated];
      }
      if (activeChatId === id) {
        setActiveChatId(remainingActive[0].id);
      }
      return updated;
    });
  }, [activeChatId]);

  const clearAllChats = useCallback(() => {
    const fresh = { id: Date.now(), createdAt: Date.now(), title: "New chat", isPinned: false, messages: [] };
    setChats([fresh]);
    setActiveChatId(fresh.id);
    if (onResetInputs) onResetInputs();
    try {
      localStorage.setItem('mika_chats', JSON.stringify([fresh]));
      localStorage.setItem('mika_active_id', String(fresh.id));
    } catch (e) {}
  }, [onResetInputs]);

  // Window event listener for mika_clear_chats
  useEffect(() => {
    const handleClearEvent = () => clearAllChats();
    window.addEventListener('mika_clear_chats', handleClearEvent);
    return () => window.removeEventListener('mika_clear_chats', handleClearEvent);
  }, [clearAllChats]);

  const togglePinChat = useCallback((arg1, arg2) => {
    const e = arg1 && typeof arg1 === 'object' && arg1.stopPropagation ? arg1 : (arg2 && typeof arg2 === 'object' && arg2.stopPropagation ? arg2 : null);
    const id = arg1 && typeof arg1 === 'object' && arg1.stopPropagation ? arg2 : arg1;
    if (e) e.stopPropagation();
    setChats(prev => (prev || []).map(c => {
      if (c.id === id) {
        return { ...c, isPinned: !c.isPinned };
      }
      return c;
    }));
  }, []);

  const toggleLockChat = useCallback((arg1, arg2) => {
    const e = arg1 && typeof arg1 === 'object' && arg1.stopPropagation ? arg1 : (arg2 && typeof arg2 === 'object' && arg2.stopPropagation ? arg2 : null);
    const id = arg1 && typeof arg1 === 'object' && arg1.stopPropagation ? arg2 : arg1;
    if (e) e.stopPropagation();
    setChats(prev => (prev || []).map(c => {
      if (c.id === id) {
        return { ...c, locked: !c.locked };
      }
      return c;
    }));
  }, []);

  const archiveChat = useCallback((arg1, arg2) => {
    const e = arg1 && typeof arg1 === 'object' && arg1.stopPropagation ? arg1 : (arg2 && typeof arg2 === 'object' && arg2.stopPropagation ? arg2 : null);
    const id = arg1 && typeof arg1 === 'object' && arg1.stopPropagation ? arg2 : arg1;
    if (e) e.stopPropagation();
    setChats(prev => {
      const updated = (prev || []).map(c => {
        if (c.id === id) {
          return { ...c, archived: true, isPinned: false };
        }
        return c;
      });
      const remainingActive = updated.filter(c => !c.archived);
      if (remainingActive.length === 0) {
        const fresh = { id: Date.now(), createdAt: Date.now(), title: "New chat", isPinned: false, locked: false, archived: false, messages: [] };
        setActiveChatId(fresh.id);
        if (onResetMode) onResetMode();
        return [fresh, ...updated];
      }
      if (activeChatId === id) {
        setActiveChatId(remainingActive[0].id);
        if (onResetMode) onResetMode();
      }
      return updated;
    });
  }, [activeChatId, onResetMode]);

  const unarchiveChat = useCallback((arg1, arg2) => {
    const e = arg1 && typeof arg1 === 'object' && arg1.stopPropagation ? arg1 : (arg2 && typeof arg2 === 'object' && arg2.stopPropagation ? arg2 : null);
    const id = arg1 && typeof arg1 === 'object' && arg1.stopPropagation ? arg2 : arg1;
    if (e) e.stopPropagation();
    setChats(prev => (prev || []).map(c => {
      if (c.id === id) {
        return { ...c, archived: false, isPinned: false };
      }
      return c;
    }));
  }, []);

  const openChatWithSeed = useCallback((title, userPrompt, aiOutput, modelName = '') => {
    exitTemporaryMode();
    const now = Date.now();
    const seeded = {
      id: now,
      createdAt: now,
      title: title || 'Scheduled Task',
      isPinned: false,
      locked: false,
      archived: false,
      projectId: null,
      messages: [
        { role: 'user', sender: 'user', content: userPrompt || '', text: userPrompt || '' },
        {
          role: 'assistant',
          sender: 'ai',
          content: aiOutput || '',
          text: aiOutput || '',
          modelUsed: modelName || undefined
        }
      ]
    };
    setChats(prev => [seeded, ...(prev || [])]);
    setActiveChatId(seeded.id);
    if (onResetMode) onResetMode();
    return seeded;
  }, [exitTemporaryMode, onResetMode]);

  const updateMessagesForChat = useCallback((targetChatId, newMsgs) => {
    if (isTemporaryMode && targetChatId === activeChatId) {
      setTemporaryMessages(prev => (typeof newMsgs === 'function' ? newMsgs(prev || []) : newMsgs));
      return;
    }
    setChats(prev => (prev || []).map(c => {
      if (c.id === targetChatId) {
        return {
          ...c,
          messages: typeof newMsgs === 'function' ? newMsgs(c.messages || []) : newMsgs
        };
      }
      return c;
    }));
  }, [isTemporaryMode, activeChatId]);

  const updateMessages = useCallback((newMsgs) => {
    updateMessagesForChat(activeChatId, newMsgs);
  }, [updateMessagesForChat, activeChatId]);

  const createProject = useCallback((name, color = 'emerald') => {
    const trimmed = String(name || '').trim();
    if (!trimmed) return null;
    const newProject = {
      id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: trimmed,
      color: color || 'emerald',
      createdAt: Date.now()
    };
    setProjects(prev => [newProject, ...(prev || [])]);
    return newProject;
  }, []);

  const renameProject = useCallback((projectId, newName) => {
    const trimmed = String(newName || '').trim();
    if (!trimmed) return;
    setProjects(prev => (prev || []).map(p => (p.id === projectId ? { ...p, name: trimmed } : p)));
  }, []);

  const deleteProject = useCallback((projectId) => {
    setProjects(prev => (prev || []).filter(p => p.id !== projectId));
    setChats(prev => (prev || []).map(c => (c.projectId === projectId ? { ...c, projectId: null } : c)));
  }, []);

  const moveChatToProject = useCallback((chatId, projectId = null) => {
    setChats(prev => (prev || []).map(c => (c.id === chatId ? { ...c, projectId: projectId || null } : c)));
  }, []);

  const createNewChatInProject = useCallback((projectId) => {
    exitTemporaryMode();
    const existingEmpty = (chats || []).find(
      c => !c.archived && c.projectId === projectId && (!c.messages || c.messages.length === 0)
    );
    if (existingEmpty) {
      setActiveChatId(existingEmpty.id);
      if (onResetMode) onResetMode();
      return existingEmpty;
    }
    const newChat = {
      id: Date.now(),
      createdAt: Date.now(),
      title: "New chat",
      isPinned: false,
      locked: false,
      archived: false,
      projectId: projectId || null,
      messages: []
    };
    setChats(prev => [newChat, ...(prev || [])]);
    setActiveChatId(newChat.id);
    if (onResetMode) onResetMode();
    return newChat;
  }, [chats, onResetMode, exitTemporaryMode]);

  return {
    chats,
    setChats,
    projects,
    activeChatId: isTemporaryMode ? '__temporary__' : activeChatId,
    setActiveChatId: selectChatId,
    activeChat,
    isTemporaryMode,
    toggleTemporaryMode,
    exitTemporaryMode,
    createNewChat,
    deleteChat,
    clearAllChats,
    togglePinChat,
    toggleLockChat,
    archiveChat,
    unarchiveChat,
    createProject,
    renameProject,
    deleteProject,
    moveChatToProject,
    createNewChatInProject,
    openChatWithSeed,
    updateMessages,
    updateMessagesForChat,
    generateSmartChatTitle,
    deriveChatTitleFromMessages
  };
}
