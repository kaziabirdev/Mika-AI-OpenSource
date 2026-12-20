import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { API_BASE_URL } from './utils/apiConfig';
import { motion, AnimatePresence } from 'framer-motion';

import {
  VIDEO_SUB_NAV_ITEMS,
  BUILTIN_VIDEO_PRESETS,
  VIDEO_RATIO_PREVIEWS,
  VIDEO_RESOLUTION_DETAILS,
  VIDEO_DURATION_DETAILS
} from './components/VideoSettingsModal';
import Sidebar from './components/Sidebar';
import ChatComposer from './components/ChatComposer';
import ChatArea from './components/ChatArea';
import CompareView from './components/chat/CompareView';
import Header from './components/Header';
import {
  MascotRenderer,
  applyAccentThemeToDom,
  getStoredAccentTheme,
  getStoredMascotConfig
} from './components/welcome/MascotRegistry';
import MediaLibrary, { extractMediaAssets } from './components/MediaLibrary';
import SkillsHub, { loadEnabledTools } from './components/SkillsHub';
import ScheduledTasks from './components/ScheduledTasks';
import LiveBrowserPanel from './components/LiveBrowserPanel';
import ArtifactsCanvasPanel from './components/artifacts/ArtifactsCanvasPanel';
import { parseToolCards } from './components/chat/InlineToolCard';
import ExploreStudiosView from './components/studios/ExploreStudiosView';
import StudioHostView from './components/studios/StudioHostView';
import {
  PINNED_STORAGE_KEY,
  loadPinnedStudios
} from './components/studios/studioRegistry';
import RootModals from './components/RootModals';

import { useModels } from './hooks/useModels';
import { useImageModels } from './hooks/useImageModels';
import { useChatLogic } from './hooks/useChatLogic';
import useCompareMode from './hooks/useCompareMode';
import useTTS from './hooks/useTTS';
import { useBrowserPanel } from './hooks/useBrowserPanel';
import { useVoiceDictation } from './hooks/useVoiceDictation';

import {
  LLM_MODELS_CATALOG,
  CLOUD_MODELS_REGISTRY,
  DEFAULT_VIDEO_DURATIONS,
  DEFAULT_VIDEO_RATIOS,
  DEFAULT_VIDEO_RESOLUTIONS,
  DEFAULT_VIDEO_MODEL_CAPABILITIES,
  VIDEO_MODEL_ALIASES,
  VIDEO_MODELS_REGISTRY,
  MUSIC_MODELS_CATALOG,
  INITIAL_IMAGE_MODELS_CATALOG,
  INITIAL_MODELS_CATALOG
} from './constants/models';

import {
  resolveVideoSettings,
  isCrashRisk,
  isModelHardwareLocked
} from './utils/modelCapabilities';

const APP_VERSION = "1.0.0";
const buyMeCoffeeLink = "https://www.buymeacoffee.com/kaziabir";

export {
  LLM_MODELS_CATALOG,
  CLOUD_MODELS_REGISTRY,
  DEFAULT_VIDEO_DURATIONS,
  DEFAULT_VIDEO_RATIOS,
  DEFAULT_VIDEO_RESOLUTIONS,
  DEFAULT_VIDEO_MODEL_CAPABILITIES,
  VIDEO_MODEL_ALIASES,
  VIDEO_MODELS_REGISTRY,
  INITIAL_IMAGE_MODELS_CATALOG,
  INITIAL_MODELS_CATALOG,
  resolveVideoSettings,
  isCrashRisk,
  isModelHardwareLocked,
  VIDEO_SUB_NAV_ITEMS,
  BUILTIN_VIDEO_PRESETS,
  VIDEO_RATIO_PREVIEWS,
  VIDEO_RESOLUTION_DETAILS,
  VIDEO_DURATION_DETAILS
};

function App() {
  const [userName, setUserName] = useState(() => localStorage.getItem('mika_username') || "Abir");
  const [userAvatar, setUserAvatar] = useState(() => {
    try {
      return localStorage.getItem('mika_user_avatar') || localStorage.getItem('mika_avatar') || null;
    } catch {
      return null;
    }
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('Appearance');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeView, setActiveView] = useState('chat');
  const [activeStudioId, setActiveStudioId] = useState(null);
  const [pinnedStudioIds, setPinnedStudioIds] = useState(() => loadPinnedStudios());
  const togglePinStudio = useCallback((studioId) => {
    setPinnedStudioIds((prev) => {
      const next = prev.includes(studioId)
        ? prev.filter((id) => id !== studioId)
        : [...prev, studioId];
      try { localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);

  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [isSketchOpen, setIsSketchOpen] = useState(false);
  const [isLibraryPickerOpen, setIsLibraryPickerOpen] = useState(false);
  const [isPersonalizationOpen, setIsPersonalizationOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [activeSkill, setActiveSkill] = useState(null);
  const [activeArtifact, setActiveArtifact] = useState(null);
  const [autoCanvas, setAutoCanvas] = useState(() => {
    try {
      return localStorage.getItem('mika_auto_canvas') !== 'false';
    } catch {
      return true;
    }
  });
  const wasLoadingRef = useRef(false);
  const [enabledTools, setEnabledTools] = useState(() => loadEnabledTools());
  const [scheduledCount, setScheduledCount] = useState(0);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [pcStats, setPcStats] = useState(null);
  const [imageSettingsInitialTab, setImageSettingsInitialTab] = useState('controls');

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Music Generation Settings State
  const [isMusicSettingsOpen, setIsMusicSettingsOpen] = useState(false);
  const [musicDuration, setMusicDuration] = useState(() => {
    try {
      const raw = parseInt(localStorage.getItem('mika_music_duration') || '10', 10);
      return [5, 10, 15, 30].includes(raw) ? raw : 10;
    } catch { return 10; }
  });
  const [musicModelId, setMusicModelId] = useState(() => {
    try {
      const saved = localStorage.getItem('mika_music_model') || 'musicgen-small';
      return MUSIC_MODELS_CATALOG.some(m => m.id === saved) ? saved : 'musicgen-small';
    } catch { return 'musicgen-small'; }
  });
  const [musicTemperature, setMusicTemperature] = useState(() => {
    try {
      const v = parseFloat(localStorage.getItem('mika_music_temperature'));
      return isNaN(v) ? 1.0 : Math.min(2.0, Math.max(0.1, v));
    } catch { return 1.0; }
  });
  const [musicGuidanceScale, setMusicGuidanceScale] = useState(() => {
    try {
      const v = parseFloat(localStorage.getItem('mika_music_guidance'));
      return isNaN(v) ? 3.0 : Math.min(10, Math.max(1, v));
    } catch { return 3.0; }
  });

  useEffect(() => {
    try { localStorage.setItem('mika_music_duration', String(musicDuration)); } catch (e) {}
  }, [musicDuration]);
  useEffect(() => {
    try { localStorage.setItem('mika_music_model', String(musicModelId)); } catch (e) {}
  }, [musicModelId]);
  useEffect(() => {
    try { localStorage.setItem('mika_music_temperature', String(musicTemperature)); } catch (e) {}
  }, [musicTemperature]);
  useEffect(() => {
    try { localStorage.setItem('mika_music_guidance', String(musicGuidanceScale)); } catch (e) {}
  }, [musicGuidanceScale]);

  // Encapsulated Custom Hooks
  const imageModels = useImageModels();
  const models = useModels({ setSystemInfo: imageModels.setSystemInfo });
  const activeMusicModel = MUSIC_MODELS_CATALOG.find(m => m.id === musicModelId) || MUSIC_MODELS_CATALOG[0];

  // Sleek Global Stacked Toast Notification System (Sonner / Linear style)
  const [toasts, setToasts] = useState([]);
  const toastTimersRef = useRef({});
  const dismissToast = useCallback((id) => {
    if (toastTimersRef.current[id]) {
      clearTimeout(toastTimersRef.current[id]);
      delete toastTimersRef.current[id];
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const triggerToast = useCallback((message, options = {}) => {
    if (!message) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const type = options.type || 'settings';
    const icon = options.icon || (type === 'error' ? 'error' : 'check_circle');
    const iconColor = options.iconColor || (type === 'error' ? 'text-rose-400' : 'text-emerald-400');
    const duration = options.duration || 3200;

    setToasts((prev) => {
      const next = [...prev, { id, type, icon, iconColor, message }];
      if (next.length > 3) {
        const dropped = next.slice(0, next.length - 3);
        dropped.forEach((d) => {
          if (toastTimersRef.current[d.id]) {
            clearTimeout(toastTimersRef.current[d.id]);
            delete toastTimersRef.current[d.id];
          }
        });
        return next.slice(-3);
      }
      return next;
    });

    toastTimersRef.current[id] = setTimeout(() => {
      dismissToast(id);
    }, duration);
  }, [dismissToast]);

  useEffect(() => {
    const handleMikaToast = (e) => {
      if (!e || !e.detail) return;
      if (typeof e.detail === 'string') {
        triggerToast(e.detail);
      } else {
        triggerToast(e.detail.message, e.detail);
      }
    };
    window.addEventListener('mika_toast', handleMikaToast);
    return () => window.removeEventListener('mika_toast', handleMikaToast);
  }, [triggerToast]);

  // Voice Chat & TTS Hook
  const tts = useTTS();
  const handleSendRef = useRef(null);
  const voice = useVoiceDictation({ tts, triggerToast, handleSendRef });

  // Live Browser Panel Hook
  const internetEnabledRef = useRef(true);
  const chatBridgeRef = useRef({ updateMessages: null });
  const [isChatLoadingForBrowser, setIsChatLoadingForBrowser] = useState(false);
  const isBrowserToolEnabled = enabledTools?.browser_agent !== false;

  const browser = useBrowserPanel({
    models,
    isBrowserToolEnabled,
    activeView,
    enabledTools,
    internetEnabledRef,
    chatBridgeRef,
    isChatLoading: isChatLoadingForBrowser,
    setActiveView,
    triggerToast
  });

  const { setIsLiveBrowserOpen, runBrowserAgentForChat } = browser;

  const chat = useChatLogic({
    activeLlmId: models.activeLlmId,
    activeLlmModel: models.activeLlmModel,
    apiKeys: models.apiKeys,
    activeModel: imageModels.activeModel,
    activeModelId: imageModels.activeModelId,
    activeStepProfile: imageModels.activeStepProfile,
    outputResolution: imageModels.outputResolution,
    customSteps: imageModels.customSteps,
    imageStyle: imageModels.imageStyle,
    negativePrompt: imageModels.negativePrompt,
    seed: imageModels.seed,
    activeLoraId: imageModels.activeLoraId,
    loraScale: imageModels.loraScale,
    videoDuration: models.videoDuration,
    videoAspectRatio: models.videoAspectRatio,
    videoResolution: models.videoResolution,
    selectedVideoModel: models.selectedVideoModel,
    hasGpu: models.hasGpu,
    musicDuration,
    musicModelId,
    musicTemperature,
    musicGuidanceScale,
    aspectRatio: imageModels.aspectRatio,
    isVoiceOpen: voice.isVoiceOpen,
    autoReadAloudEnabled: voice.autoReadAloudEnabled,
    isVoiceModeActive: voice.autoReadAloudEnabled,
    speakText: tts.speak,
    stopSpeaking: tts.stop,
    setVoiceTranscript: voice.setVoiceTranscript,
    isModelLoading: models.isModelLoading,
    activeSkill,
    enabledTools,
    onRunBrowserAgent: runBrowserAgentForChat,
    onRefreshModelHealth: models.refreshCloudModelHealth
  });

  useEffect(() => {
    handleSendRef.current = chat.handleSend;
  }, [chat.handleSend]);

  const compare = useCompareMode({
    llmModelsCatalog: LLM_MODELS_CATALOG,
    cloudModelsRegistry: CLOUD_MODELS_REGISTRY,
    syncedCloudModels: models.syncedCloudModels,
    customCloudModels: models.customCloudModels,
    llmDownloadStates: models.llmDownloadStates,
    apiKeys: models.apiKeys,
    backendKeyStatus: models.backendKeyStatus,
    activeLlmModel: models.activeLlmModel,
    internetEnabled: chat.internetEnabled,
    useWebSearch: chat.useWebSearch,
    mode: chat.mode,
    thinkMode: chat.thinkMode,
    activeSkill,
    enabledTools,
    forcedTool: chat.forcedTool,
    selectedFile: chat.selectedFile
  });

  const handleComposerSend = useCallback((overrideText) => {
    if (compare.isCompareMode) {
      if (compare.selectedModels.length < 2) {
        triggerToast?.('Select at least 2 models to compare');
        return;
      }
      const textToSend = typeof overrideText === 'string' ? overrideText : chat.input;
      if (!textToSend || !textToSend.trim()) return;
      compare.sendComparePrompt(textToSend);
      chat.setInput('');
      return;
    }
    return chat.handleSend(overrideText);
  }, [compare, chat, triggerToast]);

  const handleComposerStop = useCallback(() => {
    if (compare.isCompareMode) {
      compare.stopCompare();
      return;
    }
    return chat.handleStop();
  }, [compare, chat]);

  const { exitTemporaryMode } = chat;
  const isSplitPaneOpen = Boolean((browser.isLiveBrowserOpen && isBrowserToolEnabled) || activeArtifact);

  useEffect(() => {
    if (isSplitPaneOpen && typeof window !== 'undefined' && window.innerWidth < 1440) {
      setSidebarOpen(false);
    }
  }, [isSplitPaneOpen]);

  useEffect(() => {
    const wasLoading = wasLoadingRef.current;
    wasLoadingRef.current = Boolean(chat.isLoading);
    if (!wasLoading || chat.isLoading || !autoCanvas) return;

    const msgs = chat.activeChat?.messages || [];
    const lastMsg = msgs[msgs.length - 1];
    if (!lastMsg || (lastMsg.role !== 'assistant' && lastMsg.sender !== 'ai' && lastMsg.sender !== 'assistant')) {
      return;
    }

    const rawText = String(lastMsg.content || lastMsg.text || '');
    const { cards, cleanedText } = parseToolCards(rawText);
    const slideCard = cards.find((c) => c.type === 'slide_deck' && c.preview_html);
    if (slideCard) {
      browser.setIsLiveBrowserOpen(false);
      setActiveArtifact({ id: Date.now(), title: slideCard.title || 'Slide Deck', type: 'html', code: slideCard.preview_html });
      return;
    }
    const sandboxCard = cards.find((c) => c.type === 'python_sandbox' && c.code);
    if (sandboxCard) {
      browser.setIsLiveBrowserOpen(false);
      setActiveArtifact({ id: Date.now(), title: 'Python Sandbox', type: 'python', code: sandboxCard.code });
      return;
    }
    const codeMatch = cleanedText.match(/```(html|svg|mermaid|react|jsx)\s*\n([\s\S]*?)```/i);
    if (codeMatch && codeMatch[2]?.trim()) {
      const lang = codeMatch[1].toLowerCase() === 'jsx' ? 'react' : codeMatch[1].toLowerCase();
      browser.setIsLiveBrowserOpen(false);
      setActiveArtifact({ id: Date.now(), title: `${lang.toUpperCase()} Preview`, type: lang, code: codeMatch[2].trim() });
    }
  }, [chat.isLoading, chat.activeChat?.messages, autoCanvas, browser]);
  const openStudio = useCallback((studioId) => {
    exitTemporaryMode?.();
    if (studioId === 'artifacts_sandbox') {
      setIsLiveBrowserOpen(false);
      setActiveArtifact((prev) => prev || {
        id: Date.now(),
        type: 'python',
        title: 'Python Data Sandbox',
        code: '# Isolated Python Sandbox (numpy, pandas, matplotlib)\nvalues = [12, 19, 27, 35, 42]\nprint("Mean:", sum(values) / len(values))\n'
      });
      setActiveStudioId(null);
      setActiveView('chat');
      return;
    }
    setActiveStudioId(studioId);
    setActiveView('studio');
  }, [exitTemporaryMode, setIsLiveBrowserOpen]);

  useEffect(() => {
    chatBridgeRef.current.updateMessages = chat.updateMessages;
  }, [chat.updateMessages]);

  useEffect(() => {
    setIsChatLoadingForBrowser(Boolean(chat.isLoading));
  }, [chat.isLoading]);

  const mediaCount = useMemo(() => extractMediaAssets(chat.chats).length, [chat.chats]);

  const { mode: chatMode, setMode: setChatMode, internetEnabled } = chat;
  useEffect(() => {
    internetEnabledRef.current = Boolean(internetEnabled);
  }, [internetEnabled]);
  useEffect(() => {
    if (!isBrowserToolEnabled) {
      setIsLiveBrowserOpen(false);
      if (chatMode === 'browser_agent') {
        setChatMode('chat');
      }
    }
  }, [isBrowserToolEnabled, chatMode, setChatMode, setIsLiveBrowserOpen]);

  const handleSwitchModelAndRetryChat = useCallback(async (msgIndex, failedModelId = null, requireAgent = false) => {
    const nextModel = await models.switchToWorkingModel?.(failedModelId || models.activeLlmId, Boolean(requireAgent));
    if (nextModel) {
      triggerToast(`Switched to ${nextModel.name}`);
      await chat.regenerateResponse(msgIndex, nextModel);
    }
  }, [models, chat, triggerToast]);

  useEffect(() => {
    fetch(`${API_BASE_URL}/api/tasks`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data && Array.isArray(data.tasks)) {
          setScheduledCount(data.tasks.filter(t => t.enabled).length);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchModalOpen(prev => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'u') {
        if (activeView === 'chat') {
          e.preventDefault();
          chat.fileInputRef?.current?.click();
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [activeView, chat.fileInputRef]);

  const handleCoffeeClick = () => {
    window.open(buyMeCoffeeLink, '_blank');
  };

  // Hardware polling and download watchdog
  const { setLoadedLlmId } = models;
  useEffect(() => {
    const interval = setInterval(() => {
      fetch(`${API_BASE_URL}/stats`)
        .then(res => res.json())
        .then(data => {
          setPcStats(data);
          if (data && Object.prototype.hasOwnProperty.call(data, 'loaded_llm_id')) {
            const nextLoadedId = data.loaded_llm_id || null;
            setLoadedLlmId(prev => (prev === nextLoadedId ? prev : nextLoadedId));
          }
          if (data && data.download) {
            if (data.download.active) {
              imageModels.hasFetchedCompletedRef.current = false;
            }
            if (imageModels.downloadTimeoutRef.current && (data.download.percent > 0 || !data.download.active)) {
              clearTimeout(imageModels.downloadTimeoutRef.current);
              imageModels.downloadTimeoutRef.current = null;
            }
            imageModels.setDownloadState(data.download);
            if (data.download.status === 'completed' && !data.download.active && !imageModels.hasFetchedCompletedRef.current) {
              imageModels.hasFetchedCompletedRef.current = true;
              imageModels.fetchModels();
            }
          }
          if (data && data.progress && data.progress.active) {
            const step = data.progress.step;
            const total = data.progress.total;
            const calculatedPercent = total > 0 ? Math.round((step / total) * 100) : 0;
            chat.setProgress(calculatedPercent);
            const m = data.progress.mode === 'video' ? 'Video' : data.progress.mode === 'music' ? 'Music' : 'Art';
            chat.setLoadingText(`Generating ${m} (${step}/${total} Steps • ${calculatedPercent}%)...`);
          }
        })
        .catch(() => setPcStats({ cpu: 0, ram: 0 }));
    }, 400);

    return () => {
      clearInterval(interval);
      if (imageModels.downloadTimeoutRef.current) {
        clearTimeout(imageModels.downloadTimeoutRef.current);
        imageModels.downloadTimeoutRef.current = null;
      }
    };
  }, [chat, imageModels, setLoadedLlmId]);

  // User Profile persistence & synchronization
  useEffect(() => {
    try {
      localStorage.setItem('mika_username', userName);
      if (userAvatar) {
        localStorage.setItem('mika_user_avatar', userAvatar);
        localStorage.setItem('mika_avatar', userAvatar);
      } else {
        localStorage.removeItem('mika_user_avatar');
        localStorage.removeItem('mika_avatar');
      }
    } catch (e) {}
  }, [userName, userAvatar]);

  // Real-time synchronization for avatar changes across tabs or dialogs
  useEffect(() => {
    const handleAvatarSync = () => {
      try {
        const cached = localStorage.getItem('mika_user_avatar') || localStorage.getItem('mika_avatar') || null;
        setUserAvatar(cached);
      } catch {}
    };
    window.addEventListener('avatarChanged', handleAvatarSync);
    return () => window.removeEventListener('avatarChanged', handleAvatarSync);
  }, []);

  // Wallpaper State & Real-time Synchronization
  const [currentWallpaper, setCurrentWallpaper] = useState(() => {
    try {
      return localStorage.getItem('mika_wallpaper') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    const onWallpaperChange = () => {
      try {
        setCurrentWallpaper(localStorage.getItem('mika_wallpaper') || '');
      } catch {}
    };
    window.addEventListener('wallpaperChanged', onWallpaperChange);
    return () => window.removeEventListener('wallpaperChanged', onWallpaperChange);
  }, []);

  // Mascot Visibility State & Real-time Synchronization
  const [showMascot, setShowMascot] = useState(() => {
    try {
      return localStorage.getItem('mika_show_mascot') !== 'false';
    } catch {
      return true;
    }
  });
  const [mascotConfig, setMascotConfig] = useState(() => getStoredMascotConfig());

  useEffect(() => {
    applyAccentThemeToDom(getStoredAccentTheme());
    const onMascotChange = (e) => {
      setMascotConfig(e?.detail || getStoredMascotConfig());
    };
    window.addEventListener('mika_mascot_change', onMascotChange);
    return () => window.removeEventListener('mika_mascot_change', onMascotChange);
  }, []);

  useEffect(() => {
    const handleToggle = (e) => {
      if (e?.detail && typeof e.detail.showMascot === 'boolean') {
        setShowMascot(e.detail.showMascot);
      } else {
        try {
          setShowMascot(localStorage.getItem('mika_show_mascot') !== 'false');
        } catch {}
      }
    };
    window.addEventListener('mika_mascot_toggle', handleToggle);
    return () => window.removeEventListener('mika_mascot_toggle', handleToggle);
  }, []);

  // Theme State & Real-time Class-based Dark Mode (Light / Dark / System)
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('mika_theme') || 'system';
    } catch {
      return 'system';
    }
  });

  useEffect(() => {
    const applyTheme = (t) => {
      const root = document.documentElement;
      if (t === 'dark') {
        root.classList.add('dark');
      } else if (t === 'light') {
        root.classList.remove('dark');
      } else {
        const systemPrefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        if (systemPrefersDark) {
          root.classList.add('dark');
        } else {
          root.classList.remove('dark');
        }
      }
    };

    applyTheme(theme);

    const mediaQuery = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = (e) => {
      const currentStored = localStorage.getItem('mika_theme') || 'system';
      if (currentStored === 'system') {
        if (e.matches) {
          document.documentElement.classList.add('dark');
        } else {
          document.documentElement.classList.remove('dark');
        }
      }
    };

    if (mediaQuery) {
      if (mediaQuery.addEventListener) {
        mediaQuery.addEventListener('change', handleMediaChange);
      } else if (mediaQuery.addListener) {
        mediaQuery.addListener(handleMediaChange);
      }
    }

    const onThemeChange = () => {
      try {
        const stored = localStorage.getItem('mika_theme') || 'system';
        setTheme(stored);
        applyTheme(stored);
      } catch {}
    };

    window.addEventListener('themeChanged', onThemeChange);

    return () => {
      if (mediaQuery) {
        if (mediaQuery.removeEventListener) {
          mediaQuery.removeEventListener('change', handleMediaChange);
        } else if (mediaQuery.removeListener) {
          mediaQuery.removeListener(handleMediaChange);
        }
      }
      window.removeEventListener('themeChanged', onThemeChange);
    };
  }, [theme]);

  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = (e) => {
      setIsCompactViewport(e.matches);
      if (e.matches) setSidebarOpen(false);
    };
    setIsCompactViewport(mq.matches);
    if (mq.matches) setSidebarOpen(false);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Real-time Dark Mode detection for Mascot sprite selection
  const [isDarkMode, setIsDarkMode] = useState(() => {
    return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  });

  useEffect(() => {
    const updateDarkMode = () => {
      setIsDarkMode(document.documentElement.classList.contains('dark'));
    };
    updateDarkMode();
    const observer = new MutationObserver(updateDarkMode);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('themeChanged', updateDarkMode);
    return () => {
      observer.disconnect();
      window.removeEventListener('themeChanged', updateDarkMode);
    };
  }, []);

  return (
    <div
      data-temp-chat={chat.isTemporaryMode ? 'true' : undefined}
      className={`flex h-[100dvh] w-full font-sans text-gray-900 dark:text-[#e6edf3] bg-white dark:bg-[#0B0F19] overflow-hidden text-sm relative transition-colors duration-200 ${chat.isTemporaryMode ? 'mika-temp-chat' : ''}`}
      style={{
        backgroundImage: currentWallpaper ? `url(${currentWallpaper})` : undefined,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundAttachment: 'fixed',
        backgroundRepeat: 'no-repeat',
        backgroundColor: currentWallpaper ? 'transparent' : undefined
      }}
    >
      {/* Theme-aware background overlay over wallpaper for contrast */}
      {currentWallpaper && (
        <div className="fixed inset-0 bg-white/20 dark:bg-black/50 pointer-events-none z-0 transition-opacity duration-300 backdrop-blur-[0.5px]" />
      )}

      {/* Sidebar Navigation Panel */}
      {isCompactViewport && sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/45 z-[25] lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onOpen={() => setSidebarOpen(true)}
        chats={chat.chats}
        setChats={chat.setChats}
        projects={chat.projects}
        activeChatId={chat.activeChatId}
        streamingChatIds={chat.streamingChatIds}
        setActiveChatId={(id) => {
          setActiveView('chat');
          chat.setActiveChatId(id);
        }}
        createNewChat={() => {
          setActiveView('chat');
          chat.createNewChat();
        }}
        deleteChat={chat.deleteChat}
        togglePinChat={chat.togglePinChat}
        toggleLockChat={chat.toggleLockChat}
        archiveChat={chat.archiveChat}
        unarchiveChat={chat.unarchiveChat}
        createProject={chat.createProject}
        renameProject={chat.renameProject}
        deleteProject={chat.deleteProject}
        moveChatToProject={chat.moveChatToProject}
        createNewChatInProject={(pid) => {
          setActiveView('chat');
          chat.createNewChatInProject(pid);
        }}
        onOpenSearch={() => setIsSearchModalOpen(true)}
        activeView={activeView}
        activeStudioId={activeStudioId}
        pinnedStudioIds={pinnedStudioIds}
        onTogglePinStudio={togglePinStudio}
        onOpenStudio={openStudio}
        onOpenExploreStudios={() => {
          chat.exitTemporaryMode?.();
          setActiveView('explore_studios');
        }}
        onOpenLibrary={() => {
          chat.exitTemporaryMode?.();
          setActiveView('library');
        }}
        mediaCount={mediaCount}
        onOpenSkillsHub={() => {
          chat.exitTemporaryMode?.();
          setActiveView('skills');
        }}
        onOpenScheduledTasks={() => {
          chat.exitTemporaryMode?.();
          setActiveView('tasks');
        }}
        scheduledCount={scheduledCount}
        onOpenPersonalization={() => setIsPersonalizationOpen(true)}
        onOpenShortcuts={() => setIsShortcutsOpen(true)}
        triggerToast={triggerToast}
        userAvatar={userAvatar}
        userName={userName}
        setIsSettingsOpen={setIsSettingsOpen}
        setSettingsTab={setSettingsTab}
        handleCoffeeClick={handleCoffeeClick}
        currentWallpaper={currentWallpaper}
        pcStats={pcStats}
        hardwareProfile={models.hardwareProfile}
        hasGpu={models.hasGpu}
        loadedLlmId={models.loadedLlmId}
        activeLlmModel={models.activeLlmModel}
      />

      <div className={`mika-main-canvas flex-1 flex flex-col h-full min-h-0 min-w-0 overflow-hidden relative z-10 transition-colors duration-200 ${currentWallpaper ? 'bg-transparent text-gray-900 dark:text-[#e6edf3]' : 'bg-white dark:bg-[#0B0F19] text-gray-900 dark:text-[#e6edf3]'}`}>
        <Header
          sidebarOpen={sidebarOpen}
          setSidebarOpen={setSidebarOpen}
          createNewChat={() => {
            setActiveView('chat');
            compare.setIsCompareMode(false);
            chat.createNewChat();
          }}
          isModelLoading={models.isModelLoading}
          modelLoadingTarget={models.modelLoadingTarget}
          modelLoadingError={models.modelLoadingError}
          activeLlmModel={models.activeLlmModel}
          activeLlmId={models.activeLlmId}
          loadedLlmId={models.loadedLlmId}
          modelLoadSuccess={models.modelLoadSuccess}
          handleSelectLlmModel={models.handleSelectLlmModel}
          llmModelsCatalog={LLM_MODELS_CATALOG}
          cloudModelsRegistry={CLOUD_MODELS_REGISTRY}
          llmDownloadStates={models.llmDownloadStates}
          hardwareProfile={models.hardwareProfile}
          apiKeys={models.apiKeys}
          saveApiKeys={models.saveApiKeys}
          onRemoveCloudKey={models.removeCloudApiKey}
          onAutoConnectCloudKey={models.connectAutoApiKey}
          onShowToast={triggerToast}
          backendKeyStatus={models.backendKeyStatus}
          cloudModelHealth={models.cloudModelHealth}
          onRefreshCloudHealth={models.refreshCloudModelHealth}
          autoAgentSupported={models.autoAgentSupported}
          syncedCloudModels={models.syncedCloudModels}
          syncingProviders={models.syncingProviders}
          customCloudModels={models.customCloudModels}
          onSyncCloudModels={models.syncCloudModels}
          onAddCustomCloudModel={models.addCustomCloudModel}
          hasHfToken={imageModels.hasHfToken}
          onSaveHfToken={imageModels.handleSaveHfToken}
          onAddHfToken={() => {
            models.setIsLlmSelectorOpen(false);
            setImageSettingsInitialTab('hf');
            imageModels.setIsImageSettingsOpen(true);
          }}
          setIsLlmSelectorOpen={models.setIsLlmSelectorOpen}
          setSettingsTab={setSettingsTab}
          setIsSettingsOpen={setIsSettingsOpen}
          handleDownloadLlm={models.handleDownloadLlm}
          handleCancelLlmDownload={models.handleCancelLlmDownload}
          handleRetryLlmDownload={models.handleRetryLlmDownload}
          onDeleteLocalModel={models.setDeleteTargetModel}
          currentWallpaper={currentWallpaper}
          hasMessages={Boolean((chat.activeChat?.messages?.length || 0) > 0)}
          isLoading={chat.isLoading}
          showMascot={showMascot}
          autoReadAloudEnabled={voice.autoReadAloudEnabled}
          toggleAutoReadAloud={voice.toggleAutoReadAloud}
          internetEnabled={chat.internetEnabled}
          toggleInternetEnabled={chat.toggleInternetEnabled}
          isActivelySearching={chat.isActivelySearching}
          isWebSearchAvailable={isOnline}
          isTemporaryMode={chat.isTemporaryMode}
          toggleTemporaryMode={() => {
            setActiveView('chat');
            chat.toggleTemporaryMode();
          }}
          isLiveBrowserOpen={browser.isLiveBrowserOpen}
          isBrowserActive={Boolean(browser.browserStatus?.active)}
          isBrowserToolEnabled={isBrowserToolEnabled}
          toggleLiveBrowser={() => {
            if (!isBrowserToolEnabled) return;
            browser.setIsLiveBrowserOpen(prev => !prev);
          }}
          isCompareMode={compare.isCompareMode}
          toggleCompareMode={() => {
            setActiveView('chat');
            compare.toggleCompareMode();
          }}
        />

        {activeView === 'library' ? (
          <MediaLibrary
            chats={chat.chats}
            currentWallpaper={currentWallpaper}
            triggerToast={triggerToast}
            onJumpToChat={(chatId) => {
              setActiveView('chat');
              chat.setActiveChatId(chatId);
            }}
            onStartGeneration={(genMode) => {
              setActiveView('chat');
              chat.createNewChat();
              chat.setMode(genMode);
            }}
          />
        ) : activeView === 'skills' ? (
          <SkillsHub
            activeSkill={activeSkill}
            currentWallpaper={currentWallpaper}
            enabledTools={enabledTools}
            browserStatus={browser.browserStatus}
            internetEnabled={chat.internetEnabled}
            onEnableInternet={() => chat.toggleInternetEnabled(true)}
            onSendMarkdownToChat={(mdPrompt) => {
              chat.setInput(mdPrompt);
              setActiveView('chat');
            }}
            onInstallObscura={browser.handleInstallObscura}
            onPauseInstall={browser.handlePauseObscuraInstall}
            onResumeInstall={browser.handleResumeObscuraInstall}
            onCancelInstall={browser.handleCancelObscuraInstall}
            onUninstallObscura={browser.handleUninstallObscura}
            onToggleTool={(toolId) => {
              setEnabledTools(prev => {
                const next = { ...prev, [toolId]: !prev[toolId] };
                try { localStorage.setItem('mika_enabled_tools', JSON.stringify(next)); } catch {}
                return next;
              });
            }}
            onUseSkill={(skill) => {
              setActiveSkill(skill);
              setActiveView('chat');
              triggerToast(`Skill activated: ${skill.name}`);
            }}
            onOpenStudio={openStudio}
            onOpenExploreStudios={() => {
              chat.exitTemporaryMode?.();
              setActiveView('explore_studios');
            }}
          />
        ) : activeView === 'explore_studios' ? (
          <ExploreStudiosView
            pinnedStudioIds={pinnedStudioIds}
            onTogglePinStudio={togglePinStudio}
            onOpenStudio={openStudio}
            onBackToChat={() => setActiveView('chat')}
            currentWallpaper={currentWallpaper}
            internetEnabled={chat.internetEnabled}
          />
        ) : activeView === 'studio' ? (
          <StudioHostView
            studioId={activeStudioId}
            pinnedStudioIds={pinnedStudioIds}
            onTogglePinStudio={togglePinStudio}
            onBackToChat={() => setActiveView('chat')}
            onSendToChat={(mdPrompt) => {
              chat.setInput(mdPrompt);
              setActiveView('chat');
            }}
            onOpenArtifact={(artifact) => {
              browser.setIsLiveBrowserOpen(false);
              setActiveArtifact({ id: Date.now(), ...artifact });
              setActiveView('chat');
            }}
            currentWallpaper={currentWallpaper}
            internetEnabled={chat.internetEnabled}
            onEnableInternet={() => chat.toggleInternetEnabled(true)}
          />
        ) : activeView === 'tasks' ? (
          <ScheduledTasks
            activeLlmId={models.activeLlmId}
            availableModels={[...(LLM_MODELS_CATALOG || []), ...(CLOUD_MODELS_REGISTRY || [])]}
            currentWallpaper={currentWallpaper}
            triggerToast={triggerToast}
            onTasksCountChange={setScheduledCount}
            onOpenInChat={(task, run) => {
              chat.openChatWithSeed?.(task.name, task.prompt, run?.output || '', run?.model || '');
              setActiveView('chat');
            }}
          />
        ) : (
          <>
            <div className="chat-scroll flex flex-col relative">
              {compare.isCompareMode ? (
                <CompareView
                  compareViewMode={compare.compareViewMode}
                  setCompareViewMode={compare.setCompareViewMode}
                  focusedModelKey={compare.focusedModelKey}
                  setFocusedModelKey={compare.setFocusedModelKey}
                  selectedModels={compare.selectedModels}
                  availableModels={compare.availableModels}
                  addCompareModel={compare.addCompareModel}
                  removeCompareModel={compare.removeCompareModel}
                  replaceCompareModel={compare.replaceCompareModel}
                  turns={compare.turns}
                  isComparing={compare.isComparing}
                  regenerateModel={compare.regenerateModel}
                  selectBestAnswer={compare.selectBestAnswer}
                  generateConsensus={compare.generateConsensus}
                  clearCompareTurns={compare.clearCompareTurns}
                  currentWallpaper={currentWallpaper}
                />
              ) : (
                <ChatArea
                  activeChat={chat.activeChat}
                  messages={chat.activeChat?.messages}
                  activeChatId={chat.activeChatId}
        streamingChatIds={chat.streamingChatIds}
                  isLoading={chat.isLoading}
                  loadingText={chat.loadingText}
                  activeLlmModel={models.activeLlmModel}
                  mode={chat.mode}
                  progress={chat.progress}
                  setMode={chat.setMode}
                  input={chat.input}
                  setInput={chat.setInput}
                  setUseWebSearch={chat.setUseWebSearch}
                  setSettingsTab={setSettingsTab}
                  setIsSettingsOpen={setIsSettingsOpen}
                  openEditModal={chat.openEditModal}
                  regenerateResponse={chat.regenerateResponse}
                  handleEnableWebSearchAndRetry={chat.handleEnableWebSearchAndRetry}
                  currentWallpaper={currentWallpaper}
                  showMascot={showMascot}
                  isSpeaking={tts.isSpeaking}
                  speakingMessageId={tts.speakingMessageId}
                  speakMessage={tts.speak}
                  stopSpeaking={tts.stop}
                  userAvatar={userAvatar}
                  userName={userName}
                  isTemporaryMode={chat.isTemporaryMode}
                  isBrowserPanelOpen={browser.isLiveBrowserOpen || Boolean(activeArtifact)}
                  onOpenMascotPicker={() => {
                    setSettingsTab('General');
                    setIsSettingsOpen(true);
                  }}
                  onSwitchModelAndRetry={handleSwitchModelAndRetryChat}
                  onOpenArtifact={(artifact) => {
                    browser.setIsLiveBrowserOpen(false);
                    setActiveArtifact({ id: Date.now(), ...artifact });
                  }}
                  onOpenStudio={openStudio}
                />
              )}
            </div>
            <div
              className="composer-wrap"
              ref={(el) => {
                if (!el || el.__mikaRo) return;
                const ro = new ResizeObserver((entries) => {
                  for (const entry of entries) {
                    document.documentElement.style.setProperty('--composer-h', `${Math.ceil(entry.contentRect.height)}px`);
                  }
                });
                ro.observe(el);
                el.__mikaRo = ro;
              }}
            >
              <ChatComposer
              forcedTool={chat.forcedTool}
              setForcedTool={chat.setForcedTool}
              onOpenStudio={openStudio}
              mode={chat.mode}
              setMode={chat.setMode}
              isDeepResearchMode={chat.isDeepResearchMode}
              internetEnabled={chat.internetEnabled}
              useWebSearch={chat.useWebSearch}
              isWebSearchAllowed={chat.isWebSearchAllowed}
              isActivelySearching={chat.isActivelySearching}
              setUseWebSearch={chat.setUseWebSearch}
              toggleWebSearch={chat.toggleWebSearch}
              thinkMode={chat.thinkMode}
              toggleThinkMode={chat.toggleThinkMode}
              input={chat.input}
              setInput={chat.setInput}
              handleSend={handleComposerSend}
              handleStop={handleComposerStop}
              isLoading={compare.isCompareMode ? compare.isComparing : chat.isLoading}
              isModelLoading={models.isModelLoading}
              modelLoadingTarget={models.modelLoadingTarget}
              activeLlmModel={models.activeLlmModel}
              modelLoadSuccess={models.modelLoadSuccess}
              setModelLoadSuccess={models.setModelLoadSuccess}
              modelLoadingError={models.modelLoadingError}
              setModelLoadingError={models.setModelLoadingError}
              fileInputRef={chat.fileInputRef}
              handleFileSelect={chat.handleFileSelect}
              attachFile={chat.attachFile}
              selectedFile={chat.selectedFile}
              clearSelectedFile={chat.clearSelectedFile}
              uploadedFile={chat.uploadedFile}
              setUploadedFile={chat.setUploadedFile}
              uploadedImage={chat.uploadedImage}
              setUploadedImage={chat.setUploadedImage}
              firstFrameImage={chat.firstFrameImage}
              setFirstFrameImage={chat.setFirstFrameImage}
              lastFrameImage={chat.lastFrameImage}
              setLastFrameImage={chat.setLastFrameImage}
              mediaAttachments={chat.mediaAttachments}
              attachmentLimitNotice={chat.attachmentLimitNotice}
              setAttachmentLimitNotice={chat.setAttachmentLimitNotice}
              removeMediaAttachment={chat.removeMediaAttachment}
              clearMediaAttachments={chat.clearMediaAttachments}
              hubModelsMap={models.hubModelsMap}
              llmDownloadStates={models.llmDownloadStates}
              syncedCloudModels={models.syncedCloudModels}
              backendKeyStatus={models.backendKeyStatus}
              apiKeys={models.apiKeys}
              handleSelectLlmModel={models.handleSelectLlmModel}
              onOpenVisionModelHub={() => {
                models.setLlmFilter('vision');
                models.setIsLlmSelectorOpen(true);
              }}
              setSettingsTab={setSettingsTab}
              setIsSettingsOpen={setIsSettingsOpen}
              setIsLlmSelectorOpen={models.setIsLlmSelectorOpen}
              triggerButtonRef={imageModels.triggerButtonRef}
              isImageSettingsOpen={imageModels.isImageSettingsOpen}
              setIsImageSettingsOpen={imageModels.setIsImageSettingsOpen}
              aspectRatio={imageModels.aspectRatio}
              outputResolution={imageModels.outputResolution}
              imageStyle={imageModels.imageStyle}
              customSteps={imageModels.customSteps}
              seed={imageModels.seed}
              activeLoraId={imageModels.activeLoraId}
              loraScale={imageModels.loraScale}
              availableModels={imageModels.availableModels}
              activeModelId={imageModels.activeModelId}
              activeImageModel={imageModels.activeModel}
              isVideoSettingsOpen={models.isVideoSettingsOpen}
              setIsVideoSettingsOpen={models.setIsVideoSettingsOpen}
              videoDuration={models.videoDuration}
              videoAspectRatio={models.videoAspectRatio}
              videoResolution={models.videoResolution}
              activeVideoModel={models.activeVideoModel}
              hasGpu={models.hasGpu}
              musicDuration={musicDuration}
              activeMusicModel={activeMusicModel}
              isMusicSettingsOpen={isMusicSettingsOpen}
              setIsMusicSettingsOpen={setIsMusicSettingsOpen}
              currentWallpaper={currentWallpaper}
              onOpenSketch={() => setIsSketchOpen(true)}
              onOpenLibraryPicker={() => setIsLibraryPickerOpen(true)}
              activeSkill={activeSkill}
              onSelectSkill={setActiveSkill}
              onClearSkill={() => setActiveSkill(null)}
              enabledTools={enabledTools}
              onToggleTool={(toolId) => {
                setEnabledTools(prev => {
                  const next = { ...prev, [toolId]: !prev[toolId] };
                  try { localStorage.setItem('mika_enabled_tools', JSON.stringify(next)); } catch {}
                  return next;
                });
              }}
            />
            </div>
          </>
        )}

        {/* Floating Animated Mascot Companion */}
        <AnimatePresence>
          {Boolean(showMascot && activeView === 'chat' && !isSplitPaneOpen && (chat.activeChat?.messages?.length || 0) > 0) && (
            <motion.div
              key="floating-companion-mascot"
              initial={{ opacity: 0, scale: 0.7, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.7, y: 12 }}
              transition={{ type: "spring", stiffness: 350, damping: 22 }}
              className="absolute bottom-36 right-6 z-30 select-none pointer-events-auto"
            >
              <div
                className="relative group cursor-pointer"
                title={chat.isLoading ? "Mika is generating a response..." : "Mika companion (Click to boop!)"}
              >
                <div className={`overflow-visible mascot-container transition-transform duration-200 group-hover:scale-105 ${
                  isDarkMode ? 'drop-shadow-[0_4px_12px_rgba(0,0,0,0.55)]' : 'drop-shadow-[0_2px_8px_rgba(0,0,0,0.15)]'
                }`}>
                  <MascotRenderer
                    mascotId={mascotConfig.id}
                    customDataUrl={mascotConfig.customDataUrl}
                    size={40}
                    isDarkMode={isDarkMode}
                  />
                </div>

                {/* Tiny Status Dot in corner */}
                <span className="absolute -bottom-0.5 -right-0.5 flex h-2 w-2 pointer-events-none">
                  {chat.isLoading && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  )}
                  <span className={`relative inline-flex rounded-full h-2 w-2 ${
                    chat.isLoading ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]' : 'bg-emerald-500/80'
                  } border border-white dark:border-[#0f1419]`}></span>
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <LiveBrowserPanel
        isOpen={browser.isLiveBrowserOpen && isBrowserToolEnabled}
        onClose={() => browser.setIsLiveBrowserOpen(false)}
        browserStatus={browser.browserStatus}
        activeLlmModel={models.activeLlmModel}
        isBrowserToolEnabled={isBrowserToolEnabled}
        internetEnabled={chat.internetEnabled}
        onEnableInternet={() => chat.toggleInternetEnabled(true)}
        onInstallObscura={browser.handleInstallObscura}
        onPauseInstall={browser.handlePauseObscuraInstall}
        onResumeInstall={browser.handleResumeObscuraInstall}
        onCancelInstall={browser.handleCancelObscuraInstall}
        onUninstallObscura={browser.handleUninstallObscura}
        onNavigateUrl={browser.handleNavigateBrowser}
        onRunAgent={browser.handleRunBrowserAgent}
        onApproveAgent={browser.handleApproveBrowserAgent}
        onSendResultToChat={browser.handleSendBrowserResultToChat}
        onStopBrowser={browser.handleStopBrowser}
        onClearBrowser={browser.handleClearBrowser}
        onSwitchAndRetryAgent={browser.handleSwitchBrowserModelAndRetry}
        onOpenSettings={() => {
          setSettingsTab('API keys');
          setIsSettingsOpen(true);
        }}
        currentWallpaper={currentWallpaper}
      />

      {!(browser.isLiveBrowserOpen && isBrowserToolEnabled) && (
        <ArtifactsCanvasPanel
          artifact={activeArtifact}
          autoCanvas={autoCanvas}
          onToggleAutoCanvas={() => {
            setAutoCanvas((prev) => {
              const next = !prev;
              try { localStorage.setItem('mika_auto_canvas', String(next)); } catch {}
              return next;
            });
          }}
          onClose={() => setActiveArtifact(null)}
          onUpdateCode={(nextCode) => setActiveArtifact((prev) => (prev ? { ...prev, code: nextCode } : prev))}
          currentWallpaper={currentWallpaper}
        />
      )}

      <RootModals
        appVersion={APP_VERSION}
        toasts={toasts}
        onDismissToast={dismissToast}
        isSettingsOpen={isSettingsOpen}
        setIsSettingsOpen={setIsSettingsOpen}
        settingsTab={settingsTab}
        setSettingsTab={setSettingsTab}
        theme={theme}
        setTheme={setTheme}
        userName={userName}
        setUserName={setUserName}
        userAvatar={userAvatar}
        setUserAvatar={setUserAvatar}
        pcStats={pcStats}
        handleCoffeeClick={handleCoffeeClick}
        showMascot={showMascot}
        setShowMascot={setShowMascot}
        triggerToast={triggerToast}
        models={models}
        imageModels={imageModels}
        chat={chat}
        tts={tts}
        voice={voice}
        musicDuration={musicDuration}
        setMusicDuration={setMusicDuration}
        musicModelId={musicModelId}
        setMusicModelId={setMusicModelId}
        musicTemperature={musicTemperature}
        setMusicTemperature={setMusicTemperature}
        musicGuidanceScale={musicGuidanceScale}
        setMusicGuidanceScale={setMusicGuidanceScale}
        isMusicSettingsOpen={isMusicSettingsOpen}
        setIsMusicSettingsOpen={setIsMusicSettingsOpen}
        imageSettingsInitialTab={imageSettingsInitialTab}
        setImageSettingsInitialTab={setImageSettingsInitialTab}
        isSearchModalOpen={isSearchModalOpen}
        setIsSearchModalOpen={setIsSearchModalOpen}
        isSketchOpen={isSketchOpen}
        setIsSketchOpen={setIsSketchOpen}
        isLibraryPickerOpen={isLibraryPickerOpen}
        setIsLibraryPickerOpen={setIsLibraryPickerOpen}
        isPersonalizationOpen={isPersonalizationOpen}
        setIsPersonalizationOpen={setIsPersonalizationOpen}
        isShortcutsOpen={isShortcutsOpen}
        setIsShortcutsOpen={setIsShortcutsOpen}
        setActiveView={setActiveView}
        setSidebarOpen={setSidebarOpen}
      />
    </div>
  );
}

export default App;
