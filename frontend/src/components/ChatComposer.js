import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from '../context/LanguageContext';
import {
  Plus,
  Mic,
  ArrowUp,
  Square,
  Loader2,
  Lightbulb,
  Sparkles,
  Wrench,
  Check,
  X,
  Image,
  Video,
  Music,
  Globe,
  PenTool,
  Upload,
  Bot,
  ExternalLink,
  AtSign,
  Eye,
  AlertTriangle,
  Monitor
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';
import useSpeechRecognition from '../hooks/useSpeechRecognition';
import { supportsToggleableThinking, supportsBrowserAgent } from '../utils/modelCapabilities';
import { resolveActiveModelCapabilities } from '../utils/mediaAttachments';
import { loadCustomSkills, DEFAULT_ENABLED_TOOLS } from './SkillsHub';
import {
  MediaModeSelectors,
  AttachmentPreview,
  ComposerModeMenu,
  ModelLoadingBanners,
  ComposerFooter
} from './composer';
import SlashCommandMenu, { filterSlashCommands } from './chat/SlashCommandMenu';
import StudioMentionMenu, {
  extractAtMention,
  filterStudioMentions,
  STUDIO_MENTION_ICON_MAP
} from './chat/StudioMentionMenu';

const LOCAL_TOOL_ITEMS = [
  { id: 'browser_agent', label: 'Live Browser', desc: 'Live browser preview & autonomous agent' },
  { id: 'url_reader', label: 'URL Reader', desc: 'Extract readable text from pasted public links' },
  { id: 'calculator', label: 'Calculator', desc: 'Deterministic Python math engine' },
  { id: 'system_info', label: 'System Info', desc: 'Local time, CPU & RAM context' }
];

const SLASH_COMMANDS = [
  { cmd: '/image', label: 'Create image', desc: 'Generate visuals', icon: Image, color: 'text-violet-500' },
  { cmd: '/video', label: 'Create video', desc: 'Generate short clips', icon: Video, color: 'text-rose-500' },
  { cmd: '/music', label: 'Create music', desc: 'Compose audio tracks', icon: Music, color: 'text-emerald-500' },
  { cmd: '/research', label: 'Deep research', desc: 'Search & synthesize web', icon: Globe, color: 'text-sky-500' },
  { cmd: '/browse', label: 'Browser Agent', desc: 'Run autonomous web task', icon: Bot, color: 'text-emerald-500' },
  { cmd: '/sketch', label: 'Open Sketch Pad', desc: 'Draw a diagram or wireframe', icon: PenTool, color: 'text-amber-500' }
];

export default function ChatComposer({
  mode,
  setMode,
  isDeepResearchMode,
  useWebSearch,
  isWebSearchAllowed,
  internetEnabled = true,
  isActivelySearching,
  setUseWebSearch,
  toggleWebSearch,
  thinkMode = false,
  toggleThinkMode,
  input,
  setInput,
  handleSend,
  handleStop,
  isLoading,

  isModelLoading,
  modelLoadingTarget,
  activeLlmModel,
  modelLoadSuccess,
  setModelLoadSuccess,
  modelLoadingError,
  setModelLoadingError,

  fileInputRef,
  handleFileSelect,
  attachFile,
  selectedFile,
  clearSelectedFile,
  uploadedFile,
  setUploadedFile,
  uploadedImage,
  setUploadedImage,
  firstFrameImage,
  setFirstFrameImage,
  lastFrameImage,
  setLastFrameImage,
  mediaAttachments = [],
  attachmentLimitNotice = '',
  setAttachmentLimitNotice = null,
  removeMediaAttachment = null,
  clearMediaAttachments = null,
  hubModelsMap = {},
  llmDownloadStates = {},
  syncedCloudModels = {},
  backendKeyStatus = {},
  apiKeys = {},
  handleSelectLlmModel = null,
  onOpenVisionModelHub = null,

  setSettingsTab,
  setIsSettingsOpen,
  setIsLlmSelectorOpen,
  triggerButtonRef,
  isImageSettingsOpen,
  setIsImageSettingsOpen,
  aspectRatio,
  outputResolution,
  imageStyle,
  customSteps,
  seed,
  forcedTool = null,
  setForcedTool = null,
  onOpenStudio = null,
  activeLoraId,
  loraScale,
  availableModels,
  activeModelId,
  activeImageModel,

  isVideoSettingsOpen,
  setIsVideoSettingsOpen,
  videoDuration,
  videoAspectRatio,
  videoResolution,
  activeVideoModel,
  hasGpu,
  musicDuration = 10,
  activeMusicModel = null,
  isMusicSettingsOpen = false,
  setIsMusicSettingsOpen,
  currentWallpaper: propWallpaper,
  onOpenLibraryPicker,
  onOpenSketch,
  activeSkill = null,
  onSelectSkill,
  onClearSkill,
  enabledTools = DEFAULT_ENABLED_TOOLS,
  onToggleTool
}) {
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showSkillMenu, setShowSkillMenu] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const [showInChatTools, setShowInChatTools] = useState(false);
  const [sendWithCtrlEnter, setSendWithCtrlEnter] = useState(() => {
    try {
      return localStorage.getItem('mika_send_with_ctrl_enter') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const syncShortcut = () => {
      try {
        setSendWithCtrlEnter(localStorage.getItem('mika_send_with_ctrl_enter') === 'true');
      } catch {}
    };
    window.addEventListener('mika_settings_changed', syncShortcut);
    window.addEventListener('storage', syncShortcut);
    return () => {
      window.removeEventListener('mika_settings_changed', syncShortcut);
      window.removeEventListener('storage', syncShortcut);
    };
  }, []);
  const [inChatSlashIndex, setInChatSlashIndex] = useState(0);
  const [cursorPos, setCursorPos] = useState(0);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionDismissed, setMentionDismissed] = useState(false);
  const [showStudioMenu, setShowStudioMenu] = useState(false);
  const [mentionCategory, setMentionCategory] = useState('all');
  const [isDragging, setIsDragging] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const [availableSkills, setAvailableSkills] = useState(() => loadCustomSkills());
  const [desktopHudRunning, setDesktopHudRunning] = useState(false);
  const [desktopHudBusy, setDesktopHudBusy] = useState(false);
  const [desktopHudNotice, setDesktopHudNotice] = useState('');

  const isDesktopToolActive = Boolean(
    forcedTool?.toolId === 'desktop_control' ||
    forcedTool?.command === '@desktop' ||
    /\B@desktop\b/i.test(String(input || ''))
  );

  useEffect(() => {
    if (!isDesktopToolActive) return undefined;
    let active = true;
    fetch(`${API_BASE_URL}/api/desktop/hud/status`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (active && d && typeof d.running === 'boolean') {
          setDesktopHudRunning(d.running);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [isDesktopToolActive]);

  const handleToggleDesktopHud = useCallback(async () => {
    if (desktopHudBusy) return;
    setDesktopHudBusy(true);
    setDesktopHudNotice('');
    try {
      const endpoint = desktopHudRunning ? '/api/desktop/hud/stop' : '/api/desktop/hud/start';
      const res = await fetch(`${API_BASE_URL}${endpoint}`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        setDesktopHudRunning(false);
        setDesktopHudNotice(data.error || 'Could not launch Floating HUD.');
      } else {
        setDesktopHudRunning(Boolean(data.running));
      }
    } catch (err) {
      setDesktopHudNotice('Unable to reach backend for Floating HUD.');
    } finally {
      setDesktopHudBusy(false);
    }
  }, [desktopHudBusy, desktopHudRunning]);

  const canToggleThinking = supportsToggleableThinking(activeLlmModel?.id || activeLlmModel);
  const isBrowserToolEnabled = enabledTools?.browser_agent !== false;
  const canUseBrowserAgent = supportsBrowserAgent(activeLlmModel);
  const enabledToolCount = useMemo(
    () => LOCAL_TOOL_ITEMS.filter(item => Boolean(enabledTools?.[item.id])).length,
    [enabledTools]
  );

  const isSpeechSupported = useSpeechRecognition({
    input,
    setInput
  }).isSpeechSupported;

  const { isDictating, toggleDictation, stopDictation } = useSpeechRecognition({
    input,
    setInput
  });

  const { t } = useTranslation();
  const composerBoxRef = useRef(null);
  const textareaRef = useRef(null);
  const menuRef = useRef(null);
  const skillMenuRef = useRef(null);
  const toolsMenuRef = useRef(null);

  const hasWallpaper = Boolean(propWallpaper);
  const currentActiveImageModel = useMemo(
    () => activeImageModel || availableModels?.find(m => m.id === activeModelId) || availableModels?.[0],
    [activeImageModel, availableModels, activeModelId]
  );

  const activeCapabilities = useMemo(
    () => resolveActiveModelCapabilities(activeLlmModel, hubModelsMap, llmDownloadStates),
    [activeLlmModel, hubModelsMap, llmDownloadStates]
  );
  const activeSupportsVision = Boolean(activeCapabilities?.vision);
  const hasRichMediaAttached = Array.isArray(mediaAttachments) && mediaAttachments.length > 0;
  const isMediaBlockedByTextOnlyModel = Boolean(hasRichMediaAttached && !activeSupportsVision && mode !== 'image' && mode !== 'video');

  const bestAvailableVisionModel = useMemo(() => {
    // 1. Prefer an already downloaded local Vision model
    const localVision = Object.values(hubModelsMap || {}).find(
      m => m && m.downloaded && (m.capabilities?.vision || m.supports_vision)
    );
    if (localVision) {
      return {
        id: localVision.id,
        name: localVision.name || localVision.id,
        parameters: localVision.parameters || localVision.quantization || '',
        sizeGb: localVision.size_gb,
        supports_vision: true,
        capabilities: localVision.capabilities,
        isCloud: false
      };
    }
    // 2. Otherwise pick a configured Cloud Vision model (Gemini, OpenAI, Anthropic, Grok, OpenRouter)
    const cloudOrder = ['gemini', 'openai', 'anthropic', 'grok', 'openrouter'];
    for (const prov of cloudOrder) {
      const hasKey = Boolean(backendKeyStatus?.[prov] || (apiKeys?.[prov] && String(apiKeys[prov]).trim()));
      if (!hasKey) continue;
      const list = syncedCloudModels?.[prov] || [];
      const found = list.find(m => m && !m.isSpecialized && resolveActiveModelCapabilities(m, hubModelsMap, llmDownloadStates).vision);
      if (found) return { ...found, isCloud: true, providerKey: prov };
    }
    return null;
  }, [hubModelsMap, llmDownloadStates, syncedCloudModels, backendKeyStatus, apiKeys]);

  const handleSwitchToVisionModel = useCallback(() => {
    if (bestAvailableVisionModel && typeof handleSelectLlmModel === 'function') {
      handleSelectLlmModel(bestAvailableVisionModel, { keepModalOpen: false });
      return;
    }
    if (typeof onOpenVisionModelHub === 'function') {
      onOpenVisionModelHub();
    } else if (typeof setIsLlmSelectorOpen === 'function') {
      setIsLlmSelectorOpen(true);
    }
  }, [bestAvailableVisionModel, handleSelectLlmModel, onOpenVisionModelHub, setIsLlmSelectorOpen]);

  const deepResearchActive = Boolean(isDeepResearchMode || useWebSearch || mode === 'research');
  const isMediaMode = mode === 'image' || mode === 'video' || mode === 'music';
  const isReadyToSend = Boolean(
    !isMediaBlockedByTextOnlyModel &&
    (input.trim() || uploadedImage || uploadedFile || selectedFile || firstFrameImage || hasRichMediaAttached)
  );

  // Slash command matching when typing / at start
  const slashMatches = useMemo(() => {
    const val = String(input || '');
    if (!val.startsWith('/') || val.includes(' ') || val.includes('\n')) return [];
    const q = val.toLowerCase();
    return SLASH_COMMANDS.filter(c => c.cmd.startsWith(q));
  }, [input]);

  const showSlashMenu = slashMatches.length > 0 && !showInChatTools;

  useEffect(() => {
    setSlashIndex(0);
  }, [slashMatches.length]);

  useEffect(() => {
    if (showSkillMenu) {
      setAvailableSkills(loadCustomSkills());
    }
  }, [showSkillMenu]);

  const composerPlaceholder = useMemo(() => {
    if (isModelLoading) {
      return `Loading ${modelLoadingTarget?.name || activeLlmModel?.name} into RAM...`;
    }
    if (mode === 'image') return t('chat.placeholder_image', 'Describe the image you want to create...');
    if (mode === 'video') return t('chat.placeholder_video', 'Describe the video clip you want to generate...');
    if (mode === 'music') return t('chat.placeholder_music', 'Describe the music track, mood, or instruments...');
    if (mode === 'file') {
      return selectedFile
        ? `${t('chat.placeholder_file', 'Ask questions about this file...')} (${selectedFile.name})`
        : t('chat.placeholder_file', 'Ask questions about this file...');
    }
    if (mode === 'browser_agent') return 'Describe a web task for Mika Browser Agent...';
    if (deepResearchActive) return t('chat.placeholder_research', 'Ask anything — live web search enabled...');
    return t('chat.placeholder_chat', 'Message Mika... (type / for commands, @ for studios)');
  }, [isModelLoading, modelLoadingTarget, activeLlmModel, mode, selectedFile, deepResearchActive, t]);

  const adjustTextareaHeight = useCallback((el) => {
    const element = el || textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    const nextHeight = Math.min(180, Math.max(44, element.scrollHeight));
    element.style.height = `${nextHeight}px`;
    element.style.overflowY = element.scrollHeight > 180 ? 'auto' : 'hidden';
  }, []);

  useEffect(() => {
    adjustTextareaHeight(textareaRef.current);
  }, [input, adjustTextareaHeight]);

  // Close popovers on outside click & Escape
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target) &&
        !event.target.closest('[data-mode-menu-trigger]')
      ) {
        setShowMenu(false);
      }
      if (
        skillMenuRef.current &&
        !skillMenuRef.current.contains(event.target) &&
        !event.target.closest('[data-skill-menu-trigger]')
      ) {
        setShowSkillMenu(false);
      }
      if (
        toolsMenuRef.current &&
        !toolsMenuRef.current.contains(event.target) &&
        !event.target.closest('[data-tools-menu-trigger]')
      ) {
        setShowToolsMenu(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setShowMenu(false);
        setShowSkillMenu(false);
        setShowToolsMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const executeSlashCommand = useCallback((cmdObj) => {
    if (!cmdObj) return;
    setInput('');
    if (cmdObj.cmd === '/image') setMode('image');
    else if (cmdObj.cmd === '/video') setMode('video');
    else if (cmdObj.cmd === '/music') setMode('music');
    else if (cmdObj.cmd === '/research') {
      if (!internetEnabled) return;
      setUseWebSearch(true);
      try { localStorage.setItem('mika_web_search', 'true'); } catch {}
      setMode('research');
    } else if (cmdObj.cmd === '/browse') {
      if (!internetEnabled || !isBrowserToolEnabled || !canUseBrowserAgent) return;
      setMode('browser_agent');
    } else if (cmdObj.cmd === '/sketch') {
      onOpenSketch?.();
    }
    setTimeout(() => textareaRef.current?.focus(), 20);
  }, [setInput, setMode, setUseWebSearch, onOpenSketch, internetEnabled, isBrowserToolEnabled, canUseBrowserAgent]);

  // Direct Clipboard Paste (Ctrl+V) for images & videos + normalized multiline text paste
  const handlePaste = (e) => {
    const clipboard = e.clipboardData;
    const mediaFiles = [];

    if (clipboard?.items && clipboard.items.length > 0) {
      for (let i = 0; i < clipboard.items.length; i++) {
        const item = clipboard.items[i];
        if (item.kind === 'file' && item.type && (item.type.startsWith('image/') || item.type.startsWith('video/'))) {
          const blob = item.getAsFile();
          if (blob) {
            const isVid = item.type.startsWith('video/');
            const ext = (item.type.split('/')[1] || (isVid ? 'mp4' : 'png')).replace(/[^a-z0-9]/gi, '') || (isVid ? 'mp4' : 'png');
            const name = blob.name && blob.name !== 'image.png' ? blob.name : `pasted-${isVid ? 'video' : 'image'}-${Date.now()}-${i}.${ext}`;
            mediaFiles.push(new File([blob], name, { type: item.type }));
          }
        }
      }
    }

    if (mediaFiles.length === 0 && clipboard?.files && clipboard.files.length > 0) {
      for (let i = 0; i < clipboard.files.length; i++) {
        const f = clipboard.files[i];
        if (f && f.type && (f.type.startsWith('image/') || f.type.startsWith('video/'))) {
          mediaFiles.push(f);
        }
      }
    }

    if (mediaFiles.length > 0) {
      e.preventDefault();
      if (attachFile) {
        mediaFiles.forEach(f => attachFile(f));
      }
      return;
    }

    const pastedText = clipboard?.getData('text/plain');
    if (!pastedText) return;

    if (pastedText.includes('\n')) {
      e.preventDefault();
      const normalized = pastedText.replace(/\r\n/g, '\n');
      const paragraphs = normalized.split(/\n{2,}/);
      const cleanedParagraphs = paragraphs.map(para => {
        const lines = para.split('\n');
        const isListOrCode = lines.some(line => /^\s*([*-]|\d+\.)\s+/.test(line));
        if (isListOrCode) return para;
        return lines.map(l => l.trim()).filter(Boolean).join(' ');
      });
      const cleanedText = cleanedParagraphs.join('\n\n');

      const textarea = textareaRef.current;
      if (textarea) {
        const start = textarea.selectionStart || 0;
        const end = textarea.selectionEnd || 0;
        const currentVal = input || '';
        const updated = currentVal.substring(0, start) + cleanedText + currentVal.substring(end);
        setInput(updated);

        setTimeout(() => {
          if (textareaRef.current) {
            const nextPos = start + cleanedText.length;
            textareaRef.current.selectionStart = nextPos;
            textareaRef.current.selectionEnd = nextPos;
            adjustTextareaHeight(textareaRef.current);
          }
        }, 0);
      } else {
        setInput(prev => (prev ? prev + ' ' + cleanedText : cleanedText));
      }
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
    if (files.length > 0 && attachFile) {
      files.forEach(f => attachFile(f));
    }
  };

  const onSend = () => {
    if (isDictating) stopDictation();
    if (textareaRef.current) {
      textareaRef.current.style.height = '44px';
    }
    setShowMenu(false);
    setShowSkillMenu(false);
    setShowToolsMenu(false);
    handleSend();
  };

  const inChatSlashMatches = useMemo(() => {
    if (showInChatTools) return filterSlashCommands('');
    if (typeof input === 'string' && input.startsWith('/') && !input.includes(' ')) {
      return filterSlashCommands(input);
    }
    return [];
  }, [showInChatTools, input]);

  const isInChatSlashOpen = showInChatTools || (typeof input === 'string' && input.startsWith('/') && !input.includes(' ') && inChatSlashMatches.length > 0);

  const activeAtMention = useMemo(() => {
    if (showInChatTools) return null;
    return extractAtMention(input || '', cursorPos);
  }, [showInChatTools, input, cursorPos]);

  const mentionMatches = useMemo(() => {
    if (!showStudioMenu && !activeAtMention) return [];
    return filterStudioMentions(activeAtMention?.query || '', mentionCategory);
  }, [showStudioMenu, activeAtMention, mentionCategory]);

  const isMentionOpen = Boolean(
    showStudioMenu || (activeAtMention && !mentionDismissed && !showSlashMenu && !isInChatSlashOpen)
  );

  useEffect(() => {
    if (!activeAtMention) {
      setMentionDismissed(false);
      setMentionIndex(0);
    }
  }, [activeAtMention]);

  const handleSelectStudioMention = useCallback((item) => {
    if (!item) return;
    if (!internetEnabled && !item.offlineCapable) return;

    const currentVal = typeof input === 'string' ? input : '';
    const mention = activeAtMention || extractAtMention(currentVal, cursorPos);
    if (mention) {
      const before = currentVal.slice(0, mention.startIndex);
      const after = currentVal.slice(mention.endIndex);
      const cleanedAfter = after.startsWith(' ') ? after.slice(1) : after;
      const nextVal = `${before}${cleanedAfter}`.replace(/^\s+/, '');
      setInput(nextVal);
      const nextCursor = Math.min(before.length, nextVal.length);
      setCursorPos(nextCursor);
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          try {
            textareaRef.current.setSelectionRange(nextCursor, nextCursor);
          } catch {}
          adjustTextareaHeight(textareaRef.current);
        }
      }, 20);
    } else {
      setTimeout(() => textareaRef.current?.focus(), 20);
    }

    setMentionDismissed(false);
    setShowStudioMenu(false);
    setMentionIndex(0);

    if (item.kind === 'action') {
      if (item.action === 'sketch' && onOpenSketch) {
        onOpenSketch();
      } else if (item.action === 'studio' && item.studioId && onOpenStudio) {
        onOpenStudio(item.studioId);
      }
      return;
    }

    if (item.kind === 'mode' && item.mode) {
      if (setMode) setMode(item.mode);
      if (item.mode === 'research' && setUseWebSearch) setUseWebSearch(true);
      if (setForcedTool) setForcedTool(null);
      return;
    }

    if (setForcedTool) {
      setForcedTool({
        ...item,
        command: item.command,
        toolId: item.toolId
      });
    }
  }, [internetEnabled, input, cursorPos, activeAtMention, setInput, onOpenSketch, onOpenStudio, setMode, setUseWebSearch, setForcedTool, adjustTextareaHeight]);

  const handleSelectInChatTool = useCallback((cmdObj) => {
    if (!cmdObj) return;
    if (!internetEnabled && !cmdObj.offlineCapable) return;
    if (setForcedTool) setForcedTool(cmdObj);
    if (typeof input === 'string' && input.startsWith('/')) {
      setInput('');
    }
    setShowInChatTools(false);
    setInChatSlashIndex(0);
    setTimeout(() => textareaRef.current?.focus(), 20);
  }, [internetEnabled, setForcedTool, input, setInput]);

  const handleKeyDown = (e) => {
    if (isMentionOpen) {
      const colStep = typeof window !== 'undefined' && window.innerWidth >= 640 ? 2 : 1;
      if (e.key === 'ArrowRight' && mentionMatches.length > 0) {
        e.preventDefault();
        setMentionIndex((prev) => (prev + 1) % mentionMatches.length);
        return;
      }
      if (e.key === 'ArrowLeft' && mentionMatches.length > 0) {
        e.preventDefault();
        setMentionIndex((prev) => (prev - 1 + mentionMatches.length) % mentionMatches.length);
        return;
      }
      if (e.key === 'ArrowDown' && mentionMatches.length > 0) {
        e.preventDefault();
        setMentionIndex((prev) => (prev + colStep) % mentionMatches.length);
        return;
      }
      if (e.key === 'ArrowUp' && mentionMatches.length > 0) {
        e.preventDefault();
        setMentionIndex((prev) => (prev - colStep + mentionMatches.length) % mentionMatches.length);
        return;
      }
      if (((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') && mentionMatches.length > 0) {
        e.preventDefault();
        const picked = mentionMatches[mentionIndex % mentionMatches.length];
        if (picked && (internetEnabled || picked.offlineCapable)) {
          handleSelectStudioMention(picked);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowStudioMenu(false);
        setMentionDismissed(true);
        return;
      }
    }
    if (e.key === 'Backspace' && !input && forcedTool && setForcedTool) {
      e.preventDefault();
      setForcedTool(null);
      return;
    }
    if (isInChatSlashOpen && inChatSlashMatches.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setInChatSlashIndex((prev) => (prev + 1) % inChatSlashMatches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setInChatSlashIndex((prev) => (prev - 1 + inChatSlashMatches.length) % inChatSlashMatches.length);
        return;
      }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault();
        const picked = inChatSlashMatches[inChatSlashIndex % inChatSlashMatches.length];
        handleSelectInChatTool(picked);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowInChatTools(false);
        if (typeof input === 'string' && input.startsWith('/')) setInput('');
        return;
      }
    }
    if (showSlashMenu) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex(prev => (prev + 1) % slashMatches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex(prev => (prev - 1 + slashMatches.length) % slashMatches.length);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        executeSlashCommand(slashMatches[slashIndex]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setInput('');
        return;
      }
    }

    if (e.key === 'Enter' && !e.nativeEvent?.isComposing) {
      if (sendWithCtrlEnter) {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          if (!isModelLoading && !isLoading && isReadyToSend) {
            onSend();
          }
        }
        return;
      }
      if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      if (!isModelLoading && !isLoading && isReadyToSend) {
        onSend();
      }
    }
  };

  const handleClearMode = () => {
    if (mode === 'file') {
      clearSelectedFile();
      return;
    }
    setMode('chat');
    setUploadedImage(null);
    if (setFirstFrameImage) setFirstFrameImage(null);
    if (setLastFrameImage) setLastFrameImage(null);
    setUploadedFile(null);
  };

  return (
    <div className="max-w-[768px] w-full mx-auto px-3 sm:px-4 pb-3 pt-2">
      <div
        className="relative"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* Mode Selector Popover (+) */}
        <ComposerModeMenu
          showMenu={showMenu}
          setShowMenu={setShowMenu}
          menuRef={menuRef}
          hasWallpaper={hasWallpaper}
          mode={mode}
          activeImageModel={currentActiveImageModel}
          activeVideoModel={activeVideoModel}
          setMode={setMode}
          setUseWebSearch={setUseWebSearch}
          fileInputRef={fileInputRef}
          onOpenLibraryPicker={onOpenLibraryPicker}
          onOpenSketch={onOpenSketch}
          isBrowserToolEnabled={isBrowserToolEnabled}
          canUseBrowserAgent={canUseBrowserAgent}
          internetEnabled={internetEnabled}
          activeSupportsVision={activeSupportsVision}
        />

        {/* Smart Model-Aware Vision Capability Guard Banner */}
        <AnimatePresence>
          {isMediaBlockedByTextOnlyModel && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.14 }}
              className="mb-2 px-3.5 py-2.5 rounded-2xl bg-amber-50 dark:bg-[#231b11] border border-amber-300 dark:border-amber-700/80 shadow-md flex flex-wrap items-center justify-between gap-2.5 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0 text-amber-950 dark:text-amber-100">
                <AlertTriangle size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="font-medium leading-snug">
                  Current model (<span className="font-semibold">{activeLlmModel?.name || 'Text-Only'}</span>) doesn&apos;t support images/video.
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleSwitchToVisionModel}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer"
                >
                  <Eye size={12} />
                  <span>
                    {bestAvailableVisionModel
                      ? `Switch to ${bestAvailableVisionModel.name}`
                      : 'Switch to Vision Model'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => clearMediaAttachments && clearMediaAttachments()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-[#1a1f27] hover:bg-amber-100 dark:hover:bg-[#2a2319] text-amber-900 dark:text-amber-200 border border-amber-300/80 dark:border-amber-700/60 transition-colors cursor-pointer"
                  title="Remove attached media"
                >
                  <X size={12} />
                  <span>Remove</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Slash Command Menu (/) */}
        <AnimatePresence>
          {showSlashMenu && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ duration: 0.12 }}
              className={`absolute bottom-full left-0 mb-2 w-[260px] rounded-2xl p-1.5 z-[9999] shadow-2xl border select-none ${
                hasWallpaper
                  ? 'bg-white dark:bg-[#1a1d24] border-gray-200 dark:border-white/20'
                  : 'bg-white dark:bg-[#1a1d24] border-slate-200 dark:border-slate-700/80'
              }`}
            >
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Commands
              </div>
              {slashMatches.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === slashIndex;
                const isResearchBlocked = item.cmd === '/research' && !internetEnabled;
                const isBrowseBlocked = item.cmd === '/browse' && (!internetEnabled || !isBrowserToolEnabled || !canUseBrowserAgent);
                const isCmdBlocked = isResearchBlocked || isBrowseBlocked;
                const blockedReason = !internetEnabled
                  ? 'Offline Mode is active — switch to Online in the header'
                  : !isBrowserToolEnabled
                  ? 'Live Browser is turned off in Tools & Skills'
                  : 'Requires 7B+ or Cloud model';
                return (
                  <button
                    key={item.cmd}
                    type="button"
                    disabled={isCmdBlocked}
                    title={isCmdBlocked ? blockedReason : undefined}
                    onMouseEnter={() => setSlashIndex(idx)}
                    onClick={() => !isCmdBlocked && executeSlashCommand(item)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors ${
                      isCmdBlocked
                        ? 'opacity-45 cursor-not-allowed text-slate-400'
                        : active
                        ? 'cursor-pointer bg-emerald-500/12 dark:bg-emerald-500/20 text-slate-900 dark:text-white'
                        : 'cursor-pointer text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon size={14} className={`${item.color} shrink-0`} />
                      <span className="text-xs font-medium truncate">{item.label}</span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {isCmdBlocked ? (!internetEnabled ? 'Offline' : !isBrowserToolEnabled ? 'Off' : '7B+') : item.cmd}
                    </span>
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quick Skill Picker Popover */}
        <AnimatePresence>
          {showSkillMenu && (
            <motion.div
              ref={skillMenuRef}
              initial={{ opacity: 0, y: 6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ duration: 0.14 }}
              className={`absolute bottom-full left-0 sm:left-10 mb-2 min-w-[260px] w-max max-w-[min(340px,calc(100vw-2rem))] rounded-2xl p-2 z-[9999] shadow-2xl border select-none ${
                hasWallpaper
                  ? 'bg-white dark:bg-[#1a1d24] border-gray-200 dark:border-white/20'
                  : 'bg-white dark:bg-[#1a1d24] border-slate-200 dark:border-slate-700/80'
              }`}
            >
              <div className="px-2.5 py-1 flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Custom Skills
                </span>
                <span className="text-[10px] text-slate-400">
                  {availableSkills.length}
                </span>
              </div>
              <div className="max-h-60 overflow-y-auto space-y-0.5 mt-1">
                {availableSkills.length === 0 ? (
                  <p className="px-2.5 py-3 text-xs text-slate-500 dark:text-slate-400 text-center">
                    No custom skills yet. Create one in Tools &amp; Skills.
                  </p>
                ) : (
                  availableSkills.map((skill) => {
                    const isCurrent = activeSkill?.id === skill.id;
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => {
                          onSelectSkill?.(skill);
                          setShowSkillMenu(false);
                        }}
                        className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                          isCurrent
                            ? 'bg-emerald-50/90 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-200'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <Sparkles size={14} className="text-emerald-500 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold leading-tight">{skill.name}</div>
                            {skill.description && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                                {skill.description}
                              </div>
                            )}
                          </div>
                        </div>
                        {isCurrent && <Check size={13} className="text-emerald-500 shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>
              {activeSkill && (
                <>
                  <div className="my-1.5 border-t border-slate-200/80 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={() => {
                      onClearSkill?.();
                      setShowSkillMenu(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                  >
                    <X size={13} />
                    <span>Clear active skill</span>
                  </button>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quick Local Tools Popover */}
        <AnimatePresence>
          {showToolsMenu && (
            <motion.div
              ref={toolsMenuRef}
              initial={{ opacity: 0, y: 6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ duration: 0.14 }}
              className={`absolute bottom-full left-0 sm:left-28 mb-2 w-[272px] max-w-[calc(100vw-2rem)] rounded-2xl p-2 z-50 shadow-2xl border select-none ${
                hasWallpaper
                  ? 'bg-white/95 dark:bg-black/80 backdrop-blur-xl border-gray-200/80 dark:border-white/20'
                  : 'bg-white/95 dark:bg-[#161b22]/95 backdrop-blur-xl border-slate-200/90 dark:border-slate-800'
              }`}
            >
              <div className="px-2.5 py-1 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Local Tools
                </span>
                <span className="text-[10px] text-slate-400">
                  {enabledToolCount}/{LOCAL_TOOL_ITEMS.length} active
                </span>
              </div>
              <div className="space-y-0.5 mt-1">
                {LOCAL_TOOL_ITEMS.map((tool) => {
                  const enabled = Boolean(enabledTools?.[tool.id]);
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() => onToggleTool?.(tool.id)}
                      className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold leading-tight">{tool.label}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {tool.desc}
                        </div>
                      </div>
                      <span className={`w-9 h-5 rounded-full relative shrink-0 transition-colors ${enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'}`}>
                        <span className={`absolute top-[2px] w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${enabled ? 'translate-x-[18px]' : 'translate-x-[2px]'}`} />
                      </span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* LM Engine Proactive Model Loading Banner */}
        <ModelLoadingBanners
          isModelLoading={isModelLoading}
          modelLoadingTarget={modelLoadingTarget}
          activeLlmModel={activeLlmModel}
          modelLoadSuccess={modelLoadSuccess}
          setModelLoadSuccess={setModelLoadSuccess}
          modelLoadingError={modelLoadingError}
          setModelLoadingError={setModelLoadingError}
        />

        {/* Two-Row Composer Card */}
        <div
          ref={composerBoxRef}
          className={`mika-composer-shell relative flex flex-col transition-all duration-200 rounded-[24px] overflow-hidden composer-hover-container ${
            isDragging
              ? 'border-2 border-dashed border-[var(--mika-accent)] bg-[var(--mika-accent-soft)] ring-4 ring-[var(--mika-accent-soft)]'
              : hasWallpaper
              ? `bg-white/85 dark:bg-black/50 backdrop-blur-xl shadow-[0_12px_32px_-12px_rgba(15,23,42,0.35)] border ${
                  isInputFocused && !showMenu
                    ? 'border-[var(--mika-accent-border)] ring-4 ring-[var(--mika-accent-soft)]'
                    : 'border-slate-200/80 dark:border-white/15 hover:border-slate-300 dark:hover:border-white/25'
                }`
              : `bg-white dark:bg-[#11151f] shadow-[0_4px_20px_-6px_rgba(15,23,42,0.10)] dark:shadow-[0_4px_24px_-6px_rgba(0,0,0,0.45)] border ${
                  isInputFocused && !showMenu
                    ? 'border-[var(--mika-accent-border)] ring-4 ring-[var(--mika-accent-soft)]'
                    : 'border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`
          }`}
        >
          {/* Drag-and-drop overlay */}
          {isDragging && (
            <div className="absolute inset-0 z-20 flex items-center justify-center gap-2 bg-emerald-50/85 dark:bg-emerald-950/80 backdrop-blur-xs pointer-events-none">
              <Upload size={16} className="text-emerald-600 dark:text-emerald-400" />
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Drop file to attach
              </span>
            </div>
          )}

          {/* Media Mode Settings Bar */}
          <MediaModeSelectors
            mode={mode}
            isLoading={isLoading}
            hasWallpaper={hasWallpaper}
            aspectRatio={aspectRatio}
            outputResolution={outputResolution}
            imageStyle={imageStyle}
            customSteps={customSteps}
            seed={seed}
            activeLoraId={activeLoraId}
            loraScale={loraScale}
            availableModels={availableModels}
            activeModelId={activeModelId}
            setIsImageSettingsOpen={setIsImageSettingsOpen}
            triggerButtonRef={triggerButtonRef}
            videoDuration={videoDuration}
            videoAspectRatio={videoAspectRatio}
            videoResolution={videoResolution}
            activeVideoModel={activeVideoModel}
            firstFrameImage={firstFrameImage}
            setFirstFrameImage={setFirstFrameImage}
            lastFrameImage={lastFrameImage}
            setLastFrameImage={setLastFrameImage}
            setIsVideoSettingsOpen={setIsVideoSettingsOpen}
            musicDuration={musicDuration}
            activeMusicModel={activeMusicModel}
            isMusicSettingsOpen={isMusicSettingsOpen}
            setIsMusicSettingsOpen={setIsMusicSettingsOpen}
            onClearMode={handleClearMode}
          />

          {/* Hidden File Input */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileSelect}
            multiple={mode !== 'video' && mode !== 'image'}
            accept={(mode === 'video' || mode === 'image') ? "image/*" : ".pdf,.txt,.csv,.md,.py,.json,.js,.ts,image/*,video/*,.mp4,.webm,.mov,.mkv"}
            className="hidden"
            disabled={isLoading}
          />

          {/* In-Chat Slash Command & Tools Popover */}
          <SlashCommandMenu
            isOpen={isInChatSlashOpen}
            query={showInChatTools ? '' : input}
            selectedIndex={inChatSlashIndex}
            internetEnabled={internetEnabled}
            anchorRef={composerBoxRef}
            onSelect={handleSelectInChatTool}
            onClose={() => {
              setShowInChatTools(false);
              if (typeof input === 'string' && input.startsWith('/')) setInput('');
            }}
          />

          {/* Animated @ Studio Tool Mention Menu */}
          <StudioMentionMenu
            isOpen={isMentionOpen}
            query={activeAtMention?.query || ''}
            activeCategory={mentionCategory}
            onCategoryChange={(cat) => {
              setMentionCategory(cat);
              setMentionIndex(0);
            }}
            selectedIndex={mentionIndex}
            internetEnabled={internetEnabled}
            hasWallpaper={hasWallpaper}
            anchorRef={composerBoxRef}
            onHoverIndex={setMentionIndex}
            onSelect={handleSelectStudioMention}
            onClose={() => {
              setShowStudioMenu(false);
              setMentionDismissed(true);
            }}
          />

          {/* Active Forced Tool Chip (and @desktop Floating HUD trigger) */}
          {(forcedTool || isDesktopToolActive) && (() => {
            const ChipIcon = (forcedTool?.iconName && STUDIO_MENTION_ICON_MAP[forcedTool.iconName]) || Wrench;
            const chipClasses =
              forcedTool?.chipClass ||
              'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
            return (
              <div className="px-4 pt-2.5 flex items-center gap-2 flex-wrap">
                {forcedTool && (
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${chipClasses}`}>
                    <ChipIcon size={11} className="shrink-0" />
                    <span>{forcedTool.command?.startsWith('@') ? forcedTool.command : forcedTool.label}</span>
                    {forcedTool.command && !forcedTool.command.startsWith('@') && (
                      <code className="text-[10px] opacity-75">{forcedTool.command}</code>
                    )}
                    {forcedTool.needsWorkspace && forcedTool.studioId && onOpenStudio && (
                      <button
                        type="button"
                        title={`Open full ${forcedTool.label} studio workspace`}
                        aria-label={`Open full ${forcedTool.label} studio workspace`}
                        onClick={() => onOpenStudio(forcedTool.studioId)}
                        className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/15 cursor-pointer transition-colors"
                      >
                        <ExternalLink size={10} />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Clear ${forcedTool.label} tool`}
                      onClick={() => setForcedTool && setForcedTool(null)}
                      className="ml-0.5 hover:text-rose-500 cursor-pointer"
                    >
                      <X size={11} />
                    </button>
                  </span>
                )}

                {isDesktopToolActive && (
                  <button
                    type="button"
                    disabled={desktopHudBusy}
                    onClick={handleToggleDesktopHud}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-60 ${
                      desktopHudRunning
                        ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800 hover:bg-rose-100'
                        : 'bg-white dark:bg-[#1a1f27] text-slate-800 dark:text-[#e6edf3] border-[var(--mika-accent-border)] hover:bg-[var(--mika-accent-soft)]'
                    }`}
                    title={desktopHudRunning ? 'Close Floating Desktop Voice HUD' : 'Launch always-on-top Floating Desktop Voice HUD'}
                  >
                    <Monitor size={11} className="shrink-0" style={!desktopHudRunning ? { color: 'var(--mika-accent)' } : undefined} />
                    <span>{desktopHudBusy ? 'Starting...' : desktopHudRunning ? 'Close HUD' : 'Launch Floating HUD'}</span>
                  </button>
                )}

                {desktopHudNotice && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-medium bg-amber-50 dark:bg-[#231b11] text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/80">
                    <AlertTriangle size={11} className="text-amber-600 shrink-0" />
                    <span>{desktopHudNotice}</span>
                    <button
                      type="button"
                      onClick={() => setDesktopHudNotice('')}
                      className="ml-0.5 hover:text-amber-950 cursor-pointer"
                    >
                      <X size={10} />
                    </button>
                  </span>
                )}
              </div>
            );
          })()}

          {/* Row 1: Attachments / Chips + Auto-resizing Textarea */}
          <AttachmentPreview
            mode={mode}
            deepResearchActive={deepResearchActive}
            hasWallpaper={hasWallpaper}
            selectedFile={selectedFile}
            uploadedFile={uploadedFile}
            uploadedImage={uploadedImage}
            setUploadedImage={setUploadedImage}
            firstFrameImage={firstFrameImage}
            setFirstFrameImage={setFirstFrameImage}
            lastFrameImage={lastFrameImage}
            setLastFrameImage={setLastFrameImage}
            mediaAttachments={mediaAttachments}
            onRemoveMediaAttachment={removeMediaAttachment}
            attachmentLimitNotice={attachmentLimitNotice}
            onDismissLimitNotice={() => setAttachmentLimitNotice && setAttachmentLimitNotice('')}
            isLocalVisionModel={Boolean(activeSupportsVision && !(activeLlmModel?.isCloud || activeLlmModel?.is_cloud))}
            isLoading={isLoading}
            onClearMode={handleClearMode}
            isMultiLine={true}
            activeSkill={activeSkill}
            onClearSkill={onClearSkill}
          />

          {/* Decorative Antigravity-style left & right theme-aware mesh overlays */}
          <svg
            aria-hidden="true"
            viewBox="0 0 144 120"
            preserveAspectRatio="none"
            style={{ color: 'var(--mika-accent, #10b981)' }}
            className="absolute inset-y-0 left-0 w-36 h-full pointer-events-none select-none z-0 mika-composer-web-left transition-colors duration-200"
          >
            <defs>
              <radialGradient id="mika-web-glow-l" cx="0%" cy="50%" r="85%">
                <stop offset="0%" stopColor="var(--mika-accent, #10b981)" stopOpacity="0.16" />
                <stop offset="55%" stopColor="var(--mika-accent, #10b981)" stopOpacity="0.06" />
                <stop offset="100%" stopColor="var(--mika-accent, #10b981)" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="144" height="120" fill="url(#mika-web-glow-l)" />
            <g stroke="currentColor" strokeOpacity="0.22" strokeWidth="0.7" fill="none">
              <path d="M0 10 L42 26 L88 18 L132 34" />
              <path d="M0 56 L38 48 L84 62 L128 52" />
              <path d="M0 108 L44 90 L92 98 L136 84" />
              <path d="M0 10 L38 48 L44 90 L0 108" />
              <path d="M42 26 L38 48 L84 62 L88 18 Z" />
              <path d="M38 48 L44 90 L92 98 L84 62" />
              <path d="M88 18 L128 52 L92 98" />
            </g>
            <g fill="currentColor" fillOpacity="0.28">
              <circle cx="42" cy="26" r="1.4" />
              <circle cx="88" cy="18" r="1.2" />
              <circle cx="38" cy="48" r="1.5" />
              <circle cx="84" cy="62" r="1.3" />
              <circle cx="44" cy="90" r="1.4" />
              <circle cx="92" cy="98" r="1.1" />
            </g>
          </svg>

          <svg
            aria-hidden="true"
            viewBox="0 0 144 120"
            preserveAspectRatio="none"
            style={{ color: 'var(--mika-accent, #10b981)' }}
            className="absolute inset-y-0 right-0 w-36 h-full pointer-events-none select-none z-0 mika-composer-web-right transition-colors duration-200"
          >
            <defs>
              <radialGradient id="mika-web-glow-r" cx="100%" cy="50%" r="85%">
                <stop offset="0%" stopColor="var(--mika-accent, #10b981)" stopOpacity="0.16" />
                <stop offset="55%" stopColor="var(--mika-accent, #10b981)" stopOpacity="0.06" />
                <stop offset="100%" stopColor="var(--mika-accent, #10b981)" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="144" height="120" fill="url(#mika-web-glow-r)" />
            <g stroke="currentColor" strokeOpacity="0.22" strokeWidth="0.7" fill="none">
              <path d="M144 10 L102 26 L56 18 L12 34" />
              <path d="M144 56 L106 48 L60 62 L16 52" />
              <path d="M144 108 L100 90 L52 98 L8 84" />
              <path d="M144 10 L106 48 L100 90 L144 108" />
              <path d="M102 26 L106 48 L60 62 L56 18 Z" />
              <path d="M106 48 L100 90 L52 98 L60 62" />
              <path d="M56 18 L16 52 L52 98" />
            </g>
            <g fill="currentColor" fillOpacity="0.28">
              <circle cx="102" cy="26" r="1.4" />
              <circle cx="56" cy="18" r="1.2" />
              <circle cx="106" cy="48" r="1.5" />
              <circle cx="60" cy="62" r="1.3" />
              <circle cx="100" cy="90" r="1.4" />
              <circle cx="52" cy="98" r="1.1" />
            </g>
          </svg>

          <div className="relative z-10 w-full px-4 pt-3 pb-1">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setCursorPos(e.target.selectionStart ?? e.target.value.length);
                setMentionDismissed(false);
                setMentionIndex(0);
                adjustTextareaHeight(e.target);
              }}
              onClick={(e) => setCursorPos(e.target.selectionStart ?? (input || '').length)}
              onKeyUp={(e) => {
                if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
                  setCursorPos(e.target.selectionStart ?? (input || '').length);
                }
              }}
              onPaste={handlePaste}
              onFocus={() => setIsInputFocused(true)}
              onBlur={() => setIsInputFocused(false)}
              onKeyDown={handleKeyDown}
              placeholder={composerPlaceholder}
              className={`mika-composer-textarea w-full bg-transparent border-0 outline-none focus:outline-none focus-visible:outline-none ring-0 focus:ring-0 shadow-none p-0 text-[14px] leading-[22px] resize-none min-h-[44px] max-h-[180px] composer-scrollbar disabled:opacity-50 disabled:cursor-not-allowed ${
                hasWallpaper
                  ? 'text-gray-900 dark:text-white placeholder:text-gray-500 dark:placeholder:text-gray-300'
                  : 'text-gray-900 dark:text-[#e6edf3] placeholder:text-gray-400 dark:placeholder:text-[#8b949e]'
              }`}
              disabled={isLoading || isModelLoading}
            />
          </div>

          {/* Row 2: Balanced Bottom Action Row */}
          <div className="relative z-10 flex items-center justify-between gap-2 px-3 pb-2 pt-0.5 h-9">
            {/* Left: + Menu, Quick Skill Picker, Local Tools Indicator */}
            <div className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                data-mode-menu-trigger="true"
                onClick={() => {
                  setShowSkillMenu(false);
                  setShowToolsMenu(false);
                  setShowMenu(prev => !prev);
                }}
                aria-expanded={showMenu}
                aria-haspopup="menu"
                aria-label={showMenu ? "Close attach menu" : "Attach and modes"}
                className={`w-8 h-8 flex items-center justify-center rounded-full transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                  showMenu
                    ? (hasWallpaper ? 'rotate-45 bg-gray-200 dark:bg-white/20 text-gray-900 dark:text-white' : 'rotate-45 bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-white')
                    : (hasWallpaper ? 'text-gray-600 dark:text-white/80 hover:text-gray-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/15' : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800')
                }`}
                title={showMenu ? "Close menu" : "Attach & modes"}
              >
                <Plus size={16} className="transition-transform duration-150" />
              </button>

              {!isMediaMode && onSelectSkill && (
                <button
                  type="button"
                  data-skill-menu-trigger="true"
                  onClick={() => {
                    setShowMenu(false);
                    setShowToolsMenu(false);
                    setShowSkillMenu(prev => !prev);
                  }}
                  aria-expanded={showSkillMenu}
                  aria-haspopup="menu"
                  className={`h-8 px-2.5 flex items-center gap-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer shrink-0 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                    activeSkill
                      ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                      : hasWallpaper
                      ? 'border-transparent text-gray-600 dark:text-white/80 hover:bg-black/5 dark:hover:bg-white/10'
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  title="Select a Custom Skill"
                >
                  <Sparkles size={13} className={activeSkill ? 'text-emerald-600 dark:text-emerald-400 shrink-0' : 'shrink-0'} />
                  <span className="truncate max-w-[140px]">{activeSkill ? activeSkill.name : 'Skill'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowMenu(false);
                  setShowSkillMenu(false);
                  setShowToolsMenu(false);
                  setInChatSlashIndex(0);
                  setShowInChatTools((prev) => !prev);
                }}
                aria-expanded={showInChatTools}
                aria-haspopup="menu"
                className={`h-8 px-2.5 flex items-center gap-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                  forcedTool || showInChatTools
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                    : hasWallpaper
                      ? 'text-gray-600 dark:text-white/80 hover:bg-black/5 dark:hover:bg-white/10'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="Tools & slash commands (/slides, /sandbox, /sql, ...)"
              >
                <Wrench size={13} className="shrink-0" style={enabledToolCount > 0 || forcedTool ? { color: 'var(--mika-accent-text)' } : undefined} />
                <span className="hidden sm:inline">Tools</span>
                {enabledToolCount > 0 && (
                  <span
                    className="inline-flex items-center justify-center leading-none min-w-[18px] h-[18px] px-1 text-[11px] font-semibold rounded-full shrink-0"
                    style={{
                      backgroundColor: 'var(--mika-accent-soft)',
                      color: 'var(--mika-accent-text)'
                    }}
                  >
                    {enabledToolCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                data-studio-mention-trigger="true"
                onClick={() => {
                  setShowMenu(false);
                  setShowSkillMenu(false);
                  setShowToolsMenu(false);
                  setShowInChatTools(false);
                  setMentionDismissed(false);
                  setMentionIndex(0);
                  setShowStudioMenu((prev) => !prev);
                }}
                aria-expanded={isMentionOpen}
                aria-haspopup="listbox"
                aria-label="Studio Tools (@)"
                title="Studio Tools (@)"
                className={`w-8 h-8 flex items-center justify-center rounded-full text-xs font-semibold transition-all cursor-pointer shrink-0 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                  isMentionOpen
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                    : hasWallpaper
                      ? 'border-transparent text-gray-600 dark:text-white/80 hover:text-gray-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10'
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <AtSign size={14} className={isMentionOpen ? 'text-emerald-600 dark:text-emerald-400 shrink-0' : 'shrink-0'} />
              </button>
            </div>

            {/* Right: Smart Think Toggle, Mic, Send/Stop */}
            <div className="flex items-center gap-1.5 shrink-0">
              {canToggleThinking && mode !== 'image' && mode !== 'video' && mode !== 'music' && toggleThinkMode && (
                <button
                  type="button"
                  onClick={toggleThinkMode}
                  disabled={isLoading || isModelLoading}
                  title={thinkMode ? 'Deep thinking enabled (click to disable)' : 'Enable deep thinking'}
                  aria-pressed={Boolean(thinkMode)}
                  className={`h-8 px-2.5 flex items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-all cursor-pointer shrink-0 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                    thinkMode
                      ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 dark:border-emerald-400/40 shadow-xs'
                      : (hasWallpaper
                          ? 'border-transparent text-gray-600 dark:text-white/80 hover:text-gray-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/15'
                          : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800')
                  } ${isLoading || isModelLoading ? 'opacity-30 cursor-not-allowed' : ''}`}
                >
                  <Lightbulb size={14} className={thinkMode ? 'text-emerald-600 dark:text-emerald-400 shrink-0' : 'shrink-0'} />
                  <span>Think</span>
                </button>
              )}

              {isSpeechSupported && (
                <button
                  type="button"
                  onClick={toggleDictation}
                  disabled={isLoading || isModelLoading}
                  aria-label={isDictating ? t('chat.dictating_stop', 'Listening... Click to stop') : t('chat.dictate', 'Dictate with voice')}
                  className={`relative w-8 h-8 flex items-center justify-center rounded-full transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                    isDictating
                      ? 'bg-red-500 hover:bg-red-600 text-white shadow-md shadow-red-500/30'
                      : (hasWallpaper
                          ? 'text-gray-600 dark:text-white/80 hover:text-gray-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/15'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800')
                  } ${isLoading || isModelLoading ? 'opacity-30 cursor-not-allowed' : ''}`}
                  title={isDictating ? t('chat.dictating_stop', 'Listening... Click to stop') : t('chat.dictate', 'Dictate with voice')}
                >
                  {isDictating && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  )}
                  <Mic size={16} className={`relative z-10 ${isDictating ? 'animate-pulse' : ''}`} />
                </button>
              )}

              {isLoading ? (
                <button
                  type="button"
                  onClick={handleStop}
                  aria-label={t('chat.stop', 'Stop generating')}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-900 dark:bg-white hover:bg-black dark:hover:bg-slate-100 text-white dark:text-slate-900 transition-all shadow-xs cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                  title={t('chat.stop', 'Stop generating')}
                >
                  <Square size={13} fill="currentColor" />
                </button>
              ) : isModelLoading ? (
                <button
                  type="button"
                  disabled={true}
                  aria-label="Loading model"
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-600 border border-amber-200/90 dark:border-amber-800 transition-all shadow-xs cursor-wait shrink-0"
                  title={`Loading ${modelLoadingTarget?.name || activeLlmModel?.name} into RAM...`}
                >
                  <Loader2 size={15} className="animate-spin text-amber-600" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSend}
                  disabled={!isReadyToSend}
                  aria-label={t('chat.send', 'Send message')}
                  className={`w-8 h-8 flex items-center justify-center rounded-full transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                    isReadyToSend
                      ? 'bg-emerald-600 dark:bg-emerald-500 hover:bg-emerald-700 dark:hover:bg-emerald-400 text-white shadow-sm cursor-pointer'
                      : (hasWallpaper
                          ? 'bg-black/10 dark:bg-white/10 text-gray-400 dark:text-white/40 cursor-not-allowed'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed')
                  }`}
                  title={sendWithCtrlEnter ? 'Send message (Ctrl+Enter)' : 'Send message (Enter)'}
                >
                  <ArrowUp size={16} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer Info & Disclaimer */}
        <ComposerFooter
          hasWallpaper={hasWallpaper}
          activeLlmModel={activeLlmModel}
          setSettingsTab={setSettingsTab}
          setIsSettingsOpen={setIsSettingsOpen}
          setIsLlmSelectorOpen={setIsLlmSelectorOpen}
          t={t}
        />
      </div>
    </div>
  );
}
