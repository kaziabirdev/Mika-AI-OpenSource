import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import logo from '../assets/logo.png';
import { LLM_MODELS_CATALOG, CLOUD_MODELS_REGISTRY } from '../constants/models';
import { isBackendRouterModel } from '../utils/backendRouterModel';
import { WALLPAPERS } from '../constants/wallpapers';
import { useTranslation } from '../context/LanguageContext';
import {
  X,
  Check,
  Bot,
  Sparkles,
  Database,
  User,
  Palette,
  Brain,
  KeyRound
} from 'lucide-react';
import MemoryPanel from './MemoryPanel';
import OfflineEnginesTab from './settings/OfflineEnginesTab';
import MikaSelect from './common/MikaSelect';
import {
  AppearanceTab,
  ModelsTab,
  CloudApisTab,
  VoiceTab,
  DataTab,
  ProfileTab,
  AboutTab,
  CLOUD_PROVIDERS_CONFIG,
  INSTRUCTION_PRESETS
} from './settings';

export const APP_VERSION = "1.0.0";
export const buyMeCoffeeLink = "https://www.buymeacoffee.com/kaziabir";
export { CLOUD_PROVIDERS_CONFIG, INSTRUCTION_PRESETS };

export const SETTINGS_TABS = [
  'General',
  'Models',
  'Cloud APIs',
  'Personalization',
  'Voice & Speech',
  'Data & Privacy',
  'Advanced'
];

export const TAB_ICONS = {
  'General': Palette,
  'Models': Bot,
  'Cloud APIs': KeyRound,
  'Personalization': User,
  'Voice & Speech': Sparkles,
  'Data & Privacy': Database,
  'Advanced': Brain
};

export default function SettingsModal({
  isSettingsOpen,
  setIsSettingsOpen,
  settingsTab = 'Appearance',
  setSettingsTab,
  theme: propTheme,
  setTheme: propSetTheme,
  userName,
  setUserName,
  userAvatar,
  setUserAvatar,
  apiKeys = {},
  saveApiKeys,
  pcStats = { cpu: 0, ram: 0 },
  appVersion = APP_VERSION,
  handleCoffeeClick,
  activeLlmId,
  setActiveLlmId,
  clearAllChats,
  showMascot: propShowMascot,
  setShowMascot: propSetShowMascot,
  customInstructions: propCustomInstructions,
  setCustomInstructions: propSetCustomInstructions,
  onSelectDefaultModel,
  llmDownloadStates = {},
  hardwareProfile = null,
  backendKeyStatus = {},
  cloudModelHealth = {},
  onRefreshCloudHealth = null,
  autoAgentSupported = true,
  syncedCloudModels = {},
  syncingProviders = {},
  customCloudModels = [],
  onSyncCloudModels,
  onAddCustomCloudModel,
  onRemoveCloudKey,
  onAutoConnectCloudKey,
  hasHfToken = false,
  onSaveHfToken,
  handleDownloadLlm,
  handlePauseLlmDownload,
  handleCancelLlmDownload,
  handleRetryLlmDownload,
  handleDeleteLlmModel,
  handleSelectLlmModel,
  handleStartHfDownload,
  handleImportLocalModel,
  modelHubFamilies = [],
  customHubModels = [],
  hubHardware = null,
  refreshLlmModels,
  onDeleteLocalModel,
  setIsLlmSelectorOpen,
  loadedLlmId,
  llmModelsCatalog = LLM_MODELS_CATALOG,
  cloudModelsRegistry = CLOUD_MODELS_REGISTRY,
  triggerToast
}) {
  const [showKeyVisibility, setShowKeyVisibility] = useState({});
  const [showAllWallpapers, setShowAllWallpapers] = useState(false);
  const profileInputRef = useRef(null);
  const contentScrollRef = useRef(null);

  // Debounce refs for smooth toast notifications
  const promptDebounceRef = useRef(null);
  const tempDebounceRef = useRef(null);
  const apiKeyDebounceRef = useRef(null);

  // Unified toast helper using the sleek black toast style
  const notifyToast = (message, options = {}) => {
    if (triggerToast) {
      triggerToast(message, options);
    } else {
      window.dispatchEvent(new CustomEvent('mika_toast', { detail: { message, ...options } }));
    }
  };

  // Normalize active tab for backward compatibility
  const activeTab = useMemo(() => {
    if (!settingsTab) return 'General';
    const s = settingsTab.toLowerCase().trim();
    if (s === 'general' || s.includes('appearance')) return 'General';
    if (s.includes('api') || s.includes('key') || s.includes('cloud')) return 'Cloud APIs';
    if (s.includes('model') || s.includes('ai & model')) return 'Models';
    if (s.includes('personalization') || s.includes('profile') || s.includes('memory')) return 'Personalization';
    if (s.includes('voice') || s.includes('companion') || s.includes('speech')) return 'Voice & Speech';
    if (s.includes('data') || s.includes('privacy') || s.includes('legal') || s.includes('about') || s.includes('safety')) return 'Data & Privacy';
    if (s.includes('advanced') || s.includes('engine')) return 'Advanced';
    return SETTINGS_TABS.includes(settingsTab) ? settingsTab : 'General';
  }, [settingsTab]);

  const connectedCloudKeyCount = useMemo(() => {
    return CLOUD_PROVIDERS_CONFIG.reduce((acc, prov) => {
      const hasLocal = Boolean(apiKeys?.[prov.key] && String(apiKeys[prov.key]).trim().length > 0);
      const hasBackend = Boolean(backendKeyStatus?.[prov.key]);
      return acc + (hasLocal || hasBackend ? 1 : 0);
    }, 0);
  }, [apiKeys, backendKeyStatus]);

  // 1. Theme & Language State
  const [theme, setTheme] = useState(() => {
    if (propTheme) return propTheme;
    try {
      return localStorage.getItem('mika_theme') || 'system';
    } catch {
      return 'system';
    }
  });

  useEffect(() => {
    if (propTheme) {
      setTheme(propTheme);
    }
  }, [propTheme]);

  const handleThemeChange = (newTheme) => {
    setTheme(newTheme);
    try {
      localStorage.setItem('mika_theme', newTheme);
    } catch (e) {}
    if (propSetTheme) propSetTheme(newTheme);
    window.dispatchEvent(new Event('themeChanged'));
    const themeName = newTheme === 'dark' ? 'Dark theme' : newTheme === 'light' ? 'Light theme' : 'System theme';
    notifyToast(`${themeName} applied`);
  };

  const { t, language, setLanguage } = useTranslation();

  const handleLanguageChange = (newLang) => {
    setLanguage(newLang);
    notifyToast("Language preference saved");
  };

  // 2. Wallpaper State & Global Dispatch
  const [selectedWallpaper, setSelectedWallpaper] = useState(() => {
    try {
      return localStorage.getItem('mika_wallpaper') || '';
    } catch {
      return '';
    }
  });

  const handleWallpaperChange = (path) => {
    const cleanPath = path || '';
    setSelectedWallpaper(cleanPath);
    try {
      localStorage.setItem('mika_wallpaper', cleanPath);
    } catch (e) {}
    window.dispatchEvent(new Event('wallpaperChanged'));
    notifyToast(cleanPath ? "Wallpaper updated" : "Default background restored");
  };

  const actualWallpapers = useMemo(() => WALLPAPERS.filter(wp => Boolean(wp.path)), []);

  // 3. Default Startup Model State
  const [defaultModel, setDefaultModel] = useState(() => {
    try {
      return activeLlmId || localStorage.getItem('mika_default_model') || localStorage.getItem('mika_active_llm') || 'phi-4';
    } catch {
      return 'phi-4';
    }
  });

  useEffect(() => {
    if (activeLlmId) {
      setDefaultModel(activeLlmId);
    }
  }, [activeLlmId]);

  const handleDefaultModelChange = (modelId) => {
    const foundModel = llmModelsCatalog.find(m => m.id === modelId) || (cloudModelsRegistry && cloudModelsRegistry[modelId]);
    // The backend-only Intent Router stays manageable in Settings → Models
    // (download / inspect / delete) but can never become the chat model.
    if (isBackendRouterModel(foundModel || { id: modelId })) {
      notifyToast('Gemma 4 E2B (Intent Router) runs in the backend — choose a chat model instead.');
      return;
    }
    setDefaultModel(modelId);
    try {
      localStorage.setItem('mika_default_model', modelId);
      localStorage.setItem('mika_active_llm', modelId);
    } catch (e) {}
    if (setActiveLlmId) setActiveLlmId(modelId);
    if (onSelectDefaultModel) onSelectDefaultModel(modelId);
    window.dispatchEvent(new CustomEvent('mika_default_model_changed', { detail: { modelId } }));
    const name = foundModel ? (foundModel.name || modelId) : modelId;
    notifyToast(`Default model set to ${name}`);
  };

  // 4. Custom Instructions (System Prompt) State
  const [customInstructions, setCustomInstructions] = useState(() => {
    if (typeof propCustomInstructions === 'string') return propCustomInstructions;
    try {
      return localStorage.getItem('mika_custom_instructions') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    if (typeof propCustomInstructions === 'string') {
      setCustomInstructions(propCustomInstructions);
    }
  }, [propCustomInstructions]);

  const handleInstructionsChange = (e) => {
    const val = e.target.value;
    setCustomInstructions(val);
    try {
      localStorage.setItem('mika_custom_instructions', val);
    } catch (err) {}
    if (propSetCustomInstructions) propSetCustomInstructions(val);

    if (promptDebounceRef.current) clearTimeout(promptDebounceRef.current);
    promptDebounceRef.current = setTimeout(() => {
      notifyToast("System prompt saved successfully");
    }, 1200);
  };

  const handleInstructionsBlur = () => {
    if (promptDebounceRef.current) {
      clearTimeout(promptDebounceRef.current);
      promptDebounceRef.current = null;
      notifyToast("System prompt saved successfully");
    }
  };

  const applyPreset = (presetText, presetTitle) => {
    if (promptDebounceRef.current) clearTimeout(promptDebounceRef.current);
    setCustomInstructions(presetText);
    try {
      localStorage.setItem('mika_custom_instructions', presetText);
    } catch (e) {}
    if (propSetCustomInstructions) propSetCustomInstructions(presetText);
    notifyToast(presetTitle ? `System prompt applied: ${presetTitle}` : "System prompt preset applied");
  };

  // 5. Temperature Parameter State
  const [temperature, setTemperature] = useState(() => {
    try {
      const v = parseFloat(localStorage.getItem('mika_temperature') || '0.7');
      return isNaN(v) ? 0.7 : v;
    } catch {
      return 0.7;
    }
  });

  const handleTemperatureChange = (val) => {
    const v = parseFloat(val);
    setTemperature(v);
    try {
      localStorage.setItem('mika_temperature', String(v));
    } catch (e) {}
    if (tempDebounceRef.current) clearTimeout(tempDebounceRef.current);
    tempDebounceRef.current = setTimeout(() => {
      notifyToast(`Temperature set to ${v.toFixed(2)}`);
    }, 600);
  };

  // 5b. Auto-load on Startup Toggle State
  const [autoLoadStartup, setAutoLoadStartup] = useState(() => {
    try {
      return localStorage.getItem('mika_autoload_on_startup') !== 'false';
    } catch {
      return true;
    }
  });

  const handleAutoLoadToggle = () => {
    setAutoLoadStartup(prev => {
      const next = !prev;
      try {
        localStorage.setItem('mika_autoload_on_startup', String(next));
      } catch (e) {}
      notifyToast(next ? "Auto-load on startup enabled" : "Auto-load on startup disabled");
      return next;
    });
  };

  // 5c. API Keys Handler with Toast
  const handleSaveApiKeysWithToast = (newKeys, isClear = false) => {
    if (saveApiKeys) saveApiKeys(newKeys);
    if (apiKeyDebounceRef.current) clearTimeout(apiKeyDebounceRef.current);
    if (isClear) {
      notifyToast("API keys cleared");
    } else {
      apiKeyDebounceRef.current = setTimeout(() => {
        notifyToast("API keys saved successfully");
      }, 800);
    }
  };

  // 6. Mascot Toggle State (Moved to Appearance)
  const [showMascot, setShowMascot] = useState(() => {
    if (typeof propShowMascot === 'boolean') return propShowMascot;
    try {
      return localStorage.getItem('mika_show_mascot') !== 'false';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (typeof propShowMascot === 'boolean') {
      setShowMascot(propShowMascot);
    }
  }, [propShowMascot]);

  const handleMascotToggle = () => {
    const next = !showMascot;
    setShowMascot(next);
    try {
      localStorage.setItem('mika_show_mascot', String(next));
    } catch (e) {}
    if (propSetShowMascot) propSetShowMascot(next);
    window.dispatchEvent(new CustomEvent('mika_mascot_toggle', { detail: { showMascot: next } }));
  };

  // 7. Voice & Audio Configurations
  const [voiceSpeed, setVoiceSpeed] = useState(() => {
    try {
      const v = parseFloat(localStorage.getItem('mika_voice_speed') || '1.0');
      return isNaN(v) ? 1.0 : v;
    } catch {
      return 1.0;
    }
  });

  const [voicePitch, setVoicePitch] = useState(() => {
    try {
      const v = parseFloat(localStorage.getItem('mika_voice_pitch') || '1.0');
      return isNaN(v) ? 1.0 : v;
    } catch {
      return 1.0;
    }
  });

  const [voiceUri, setVoiceUri] = useState(() => {
    try {
      return localStorage.getItem('mika_voice_uri') || '';
    } catch {
      return '';
    }
  });

  const [speechAutoSend, setSpeechAutoSend] = useState(() => {
    try {
      return localStorage.getItem('mika_speech_autosend') !== 'false';
    } catch {
      return true;
    }
  });

  const [availableVoices, setAvailableVoices] = useState([]);
  const [isTestingVoice, setIsTestingVoice] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (voices && voices.length > 0) {
        setAvailableVoices(voices);
      }
    };
    loadVoices();
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }, []);

  const handleTestVoice = async () => {
    if (typeof window === 'undefined') return;
    const sampleText = "Hello! I am Mika, your personal AI assistant.";

    if (voiceUri && (voiceUri.startsWith('kokoro:') || voiceUri.startsWith('edge:'))) {
      try {
        setIsTestingVoice(true);
        const res = await fetch('/api/tts/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: sampleText, voice: voiceUri, rate: voiceSpeed }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Neural voice failed (${res.status})`);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setIsTestingVoice(false);
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          setIsTestingVoice(false);
        };
        await audio.play();
        return;
      } catch (err) {
        notifyToast(err.message || 'Neural voice unavailable; falling back to system voice.', { type: 'error' });
        setIsTestingVoice(false);
      }
    }

    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    if (availableVoices.length === 0) {
      notifyToast('No system browser voices found. Pick a Neural voice above.', { type: 'error' });
    }
    const utterance = new SpeechSynthesisUtterance(sampleText);
    if (voiceUri && availableVoices.length > 0) {
      const match = availableVoices.find(v => v.voiceURI === voiceUri || v.name === voiceUri);
      if (match) utterance.voice = match;
    }
    utterance.rate = voiceSpeed;
    utterance.pitch = voicePitch;
    utterance.onstart = () => setIsTestingVoice(true);
    utterance.onend = () => setIsTestingVoice(false);
    utterance.onerror = () => setIsTestingVoice(false);
    window.speechSynthesis.speak(utterance);
  };

  const [autoUnloadMinutes, setAutoUnloadMinutes] = useState(10);
  const [isUnloadingModel, setIsUnloadingModel] = useState(false);
  const [storageInfo, setStorageInfo] = useState(null);
  const [modelsDirInput, setModelsDirInput] = useState('');
  const [isSavingStorage, setIsSavingStorage] = useState(false);

  useEffect(() => {
    if (!isSettingsOpen) return;
    fetch('/api/llm/memory-settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.auto_unload_minutes === 'number') {
          setAutoUnloadMinutes(data.auto_unload_minutes);
        }
      })
      .catch(() => {});
    fetch('/api/llm/storage-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.models_dir) {
          setStorageInfo(data);
          setModelsDirInput(data.models_dir);
        }
      })
      .catch(() => {});
  }, [isSettingsOpen]);

  const handleSaveModelsDir = async () => {
    setIsSavingStorage(true);
    try {
      const res = await fetch('/api/llm/storage-info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ models_dir: modelsDirInput }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notifyToast(data.error || 'Invalid models folder path', { type: 'error' });
        return;
      }
      setStorageInfo(data);
      setModelsDirInput(data.models_dir || modelsDirInput);
      notifyToast('Models storage folder updated');
    } catch {
      notifyToast('Failed to update models folder', { type: 'error' });
    } finally {
      setIsSavingStorage(false);
    }
  };

  const handleResetModelsDir = async () => {
    setIsSavingStorage(true);
    try {
      const res = await fetch('/api/llm/storage-info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reset: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.models_dir) {
        setStorageInfo(data);
        setModelsDirInput(data.models_dir);
        notifyToast('Reverted to default models folder');
      }
    } catch {
      notifyToast('Failed to reset models folder', { type: 'error' });
    } finally {
      setIsSavingStorage(false);
    }
  };

  const handleAutoUnloadChange = async (val) => {
    const minutes = Number(val);
    setAutoUnloadMinutes(minutes);
    try {
      const res = await fetch('/api/llm/memory-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ auto_unload_minutes: minutes }),
      });
      if (res.ok) {
        notifyToast(
          minutes === 0
            ? 'Auto-unload disabled (model stays in RAM)'
            : `Auto-unload set to ${minutes} minutes`
        );
      }
    } catch {}
  };

  const handleUnloadModelNow = async () => {
    setIsUnloadingModel(true);
    try {
      const res = await fetch('/api/llm/unload', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.unloaded) {
        notifyToast(`Unloaded ${data.freed_model || 'local model'} — RAM freed`);
      } else {
        notifyToast('No local model currently loaded in RAM');
      }
    } catch {
      notifyToast('Failed to unload local model', { type: 'error' });
    } finally {
      setIsUnloadingModel(false);
    }
  };

  // 8. Data Controls State
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [clearSuccess, setClearSuccess] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);

  const handleConfirmClearAllChats = () => {
    try {
      const fresh = [{ id: Date.now(), createdAt: Date.now(), title: "New chat", isPinned: false, messages: [] }];
      localStorage.setItem('mika_chats', JSON.stringify(fresh));
      localStorage.setItem('mika_active_id', String(fresh[0].id));
    } catch (e) {}
    if (clearAllChats) {
      clearAllChats();
    } else {
      window.dispatchEvent(new Event('mika_clear_chats'));
    }
    setShowClearConfirm(false);
    setClearSuccess(true);
    setTimeout(() => setClearSuccess(false), 2500);
  };

  const handleResetSettings = () => {
    try {
      localStorage.removeItem('mika_wallpaper');
      localStorage.removeItem('mika_custom_instructions');
      localStorage.removeItem('mika_default_model');
      localStorage.removeItem('mika_show_mascot');
      localStorage.removeItem('mika_voice_speed');
      localStorage.removeItem('mika_voice_pitch');
      localStorage.removeItem('mika_voice_uri');
      localStorage.removeItem('mika_speech_autosend');
      localStorage.removeItem('mika_temperature');
      localStorage.removeItem('mika_autoload_on_startup');
      localStorage.removeItem('mika_theme');
      localStorage.removeItem('mika_language');

      setSelectedWallpaper('');
      setCustomInstructions('');
      setShowMascot(true);
      setVoiceSpeed(1.0);
      setVoicePitch(1.0);
      setVoiceUri('');
      setSpeechAutoSend(true);
      setTemperature(0.7);
      setAutoLoadStartup(true);
      setTheme('system');
      if (propSetTheme) propSetTheme('system');
      window.dispatchEvent(new Event('themeChanged'));
      setLanguage('en');
      setDefaultModel('phi-4');

      window.dispatchEvent(new Event('wallpaperChanged'));
      window.dispatchEvent(new CustomEvent('mika_mascot_toggle', { detail: { showMascot: true } }));
      if (propSetShowMascot) propSetShowMascot(true);
      if (propSetCustomInstructions) propSetCustomInstructions('');
      if (setActiveLlmId) setActiveLlmId('phi-4');

      setShowResetConfirm(false);
      setResetSuccess(true);
      setTimeout(() => setResetSuccess(false), 2500);
    } catch (err) {
      console.error("Reset settings error:", err);
    }
  };

  // Local Storage Footprint Calculation
  const storageStats = useMemo(() => {
    try {
      const chatsRaw = localStorage.getItem('mika_chats');
      const chats = chatsRaw ? JSON.parse(chatsRaw) : [];
      let totalMessages = 0;
      if (Array.isArray(chats)) {
        chats.forEach(c => {
          if (Array.isArray(c?.messages)) totalMessages += c.messages.length;
        });
      }
      let totalBytes = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        const v = localStorage.getItem(k);
        if (k && v) {
          totalBytes += (k.length + v.length) * 2;
        }
      }
      const kb = (totalBytes / 1024).toFixed(1);
      return {
        conversations: Array.isArray(chats) ? chats.length : 0,
        messages: totalMessages,
        sizeKb: kb
      };
    } catch {
      return { conversations: 0, messages: 0, sizeKb: '0' };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearSuccess, resetSuccess, isSettingsOpen]);

  const handleExportChats = () => {
    try {
      const chatsRaw = localStorage.getItem('mika_chats') || '[]';
      const blob = new Blob([chatsRaw], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mika-chats-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("Export chats error:", e);
    }
  };

  useEffect(() => {
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  // Close on Escape key press
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isSettingsOpen) {
        setIsSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSettingsOpen, setIsSettingsOpen]);

  const handleProfileUpload = (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (setUserAvatar) {
          setUserAvatar(reader.result);
          try {
            localStorage.setItem('mika_avatar', reader.result);
          } catch (err) {}
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const onCoffeeClick = () => {
    if (handleCoffeeClick) {
      handleCoffeeClick();
    } else {
      window.open(buyMeCoffeeLink, '_blank');
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isSettingsOpen && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[120] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsSettingsOpen(false);
          }}
        >
          <motion.div 
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-modal-title"
            initial={{ opacity: 0, scale: 0.95 }} 
            animate={{ opacity: 1, scale: 1 }} 
            exit={{ opacity: 0, scale: 0.95 }} 
            className="relative bg-white dark:bg-[#161b22] border border-transparent dark:border-[#2a3038] rounded-2xl shadow-2xl w-[94vw] max-w-[1080px] h-[86vh] max-h-[820px] overflow-hidden flex flex-col md:flex-row text-gray-800 dark:text-[#e6edf3]"
          >
            <button 
              type="button"
              onClick={() => setIsSettingsOpen(false)} 
              className="absolute top-3.5 right-3.5 p-1.5 bg-white/90 dark:bg-gray-900/90 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full text-gray-400 hover:text-black dark:hover:text-white cursor-pointer transition-colors z-30 shadow-xs"
              title={t('common.close', 'Close settings')}
              aria-label={t('common.close', 'Close settings')}
            >
              <X size={18} />
            </button>
            {/* Sidebar navigation tabs (horizontal scroll on <768px, left sidebar on md+) */}
            <div className="w-full md:w-56 bg-gray-50/90 dark:bg-[#0f1419] border-b md:border-b-0 md:border-r border-gray-100 dark:border-[#2a3038] p-2.5 md:p-3 flex flex-row md:flex-col gap-1 shrink-0 overflow-x-auto md:overflow-y-auto">
              <div className="hidden md:flex items-center gap-2.5 px-2 py-2 mb-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shadow-xs">
                  M
                </div>
                <div>
                  <h3 id="settings-modal-title" className="text-xs font-bold text-gray-900 dark:text-[#e6edf3] tracking-tight leading-none">{t('settings.title', 'Settings')}</h3>
                </div>
              </div>

              {SETTINGS_TABS.map(tab => {
                const Icon = TAB_ICONS[tab] || Sparkles;
                const isSelected = activeTab === tab;
                const tabKey = tab.toLowerCase().replace(' ', '_');
                return (
                  <button 
                    key={tab} 
                    type="button"
                    onClick={() => setSettingsTab && setSettingsTab(tab)} 
                    className={`flex items-center gap-2 text-left px-3 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer shrink-0 ${
                      isSelected 
                        ? 'bg-white dark:bg-gray-900 shadow-xs text-emerald-800 dark:text-emerald-400 border border-gray-200/90 dark:border-gray-700 font-semibold' 
                        : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100/80 dark:hover:bg-gray-900/60 hover:text-gray-800 dark:hover:text-gray-200'
                    }`}
                  >
                    <Icon size={15} className={isSelected ? 'text-emerald-600' : 'text-gray-400'} />
                    <span className="truncate flex-1">{t(`settings.tabs.${tabKey}`, tab)}</span>
                    {tab === 'Cloud APIs' && connectedCloudKeyCount > 0 && (
                      <span
                        className="inline-flex items-center justify-center leading-none min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-semibold shrink-0"
                        style={{
                          backgroundColor: 'var(--mika-accent-soft)',
                          color: 'var(--mika-accent-text)'
                        }}
                        title={`${connectedCloudKeyCount} cloud provider${connectedCloudKeyCount === 1 ? '' : 's'} connected`}
                      >
                        {connectedCloudKeyCount}
                      </span>
                    )}
                  </button>
                );
              })}

              <div className="mt-auto pt-3 border-t border-gray-200/60 dark:border-gray-800 px-2">
                <div className="flex items-center justify-between text-[11px] text-gray-400 dark:text-gray-500 font-medium">
                  <span>Mika AI v{appVersion}</span>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                </div>
              </div>
            </div>

            {/* Main tab content */}
            <div ref={contentScrollRef} className="flex-1 p-6 relative flex flex-col overflow-y-auto bg-white dark:bg-gray-900">
              <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100 mb-6 pr-8">
                {t(`settings.tabs.${activeTab.toLowerCase().replace(' ', '_')}`, activeTab)}
              </h2>

              <div className="flex-1">
                {/* TAB 1: General */}
                {activeTab === 'General' && (
                  <AppearanceTab
                    theme={theme}
                    handleThemeChange={handleThemeChange}
                    language={language}
                    handleLanguageChange={handleLanguageChange}
                    selectedWallpaper={selectedWallpaper}
                    handleWallpaperChange={handleWallpaperChange}
                    actualWallpapers={actualWallpapers}
                    showAllWallpapers={showAllWallpapers}
                    setShowAllWallpapers={setShowAllWallpapers}
                    showMascot={showMascot}
                    handleMascotToggle={handleMascotToggle}
                    t={t}
                  />
                )}

                {/* TAB 2: Models (Local + Cloud API Keys) */}
                {activeTab === 'Models' && (
                  <div className="space-y-8">
                    <ModelsTab
                      t={t}
                      defaultModel={defaultModel}
                      handleDefaultModelChange={handleDefaultModelChange}
                      llmModelsCatalog={llmModelsCatalog}
                      cloudModelsRegistry={cloudModelsRegistry}
                      llmDownloadStates={llmDownloadStates}
                      hardwareProfile={hardwareProfile}
                      apiKeys={apiKeys}
                      saveApiKeys={saveApiKeys}
                      backendKeyStatus={backendKeyStatus}
                      cloudModelHealth={cloudModelHealth}
                      onRefreshCloudHealth={onRefreshCloudHealth}
                      autoAgentSupported={autoAgentSupported}
                      syncedCloudModels={syncedCloudModels}
                      syncingProviders={syncingProviders}
                      customCloudModels={customCloudModels}
                      onSyncCloudModels={onSyncCloudModels}
                      onAddCustomCloudModel={onAddCustomCloudModel}
                      onRemoveCloudKey={onRemoveCloudKey}
                      onAutoConnectCloudKey={onAutoConnectCloudKey}
                      triggerToast={triggerToast}
                      hasHfToken={hasHfToken}
                      onSaveHfToken={onSaveHfToken}
                      loadedLlmId={loadedLlmId}
                      setSettingsTab={setSettingsTab}
                      handleDownloadLlm={handleDownloadLlm}
                      handlePauseLlmDownload={handlePauseLlmDownload}
                      handleCancelLlmDownload={handleCancelLlmDownload}
                      handleRetryLlmDownload={handleRetryLlmDownload}
                      handleDeleteLlmModel={handleDeleteLlmModel}
                      handleSelectLlmModel={handleSelectLlmModel}
                      handleStartHfDownload={handleStartHfDownload}
                      handleImportLocalModel={handleImportLocalModel}
                      modelHubFamilies={modelHubFamilies}
                      customHubModels={customHubModels}
                      hubHardware={hubHardware}
                      refreshLlmModels={refreshLlmModels}
                      activeLlmId={activeLlmId}
                      onDeleteLocalModel={onDeleteLocalModel}
                      setIsLlmSelectorOpen={setIsLlmSelectorOpen}
                      selectedWallpaper={selectedWallpaper}
                      autoLoadStartup={autoLoadStartup}
                      handleAutoLoadToggle={handleAutoLoadToggle}
                      temperature={temperature}
                      handleTemperatureChange={handleTemperatureChange}
                      customInstructions={customInstructions}
                      handleInstructionsChange={handleInstructionsChange}
                      handleInstructionsBlur={handleInstructionsBlur}
                      applyPreset={applyPreset}
                    />
                  </div>
                )}

                {/* TAB 2B: Cloud APIs (Dedicated Provider Key Management) */}
                {activeTab === 'Cloud APIs' && (
                  <CloudApisTab
                    apiKeys={apiKeys}
                    saveApiKeys={handleSaveApiKeysWithToast}
                    showKeyVisibility={showKeyVisibility}
                    setShowKeyVisibility={setShowKeyVisibility}
                  />
                )}

                {/* TAB 3: Personalization (Profile + Custom Instructions + Memory) */}
                {activeTab === 'Personalization' && (
                  <div className="space-y-8">
                    <ProfileTab
                      t={t}
                      userName={userName}
                      setUserName={setUserName}
                      userAvatar={userAvatar}
                      setUserAvatar={setUserAvatar}
                      profileInputRef={profileInputRef}
                      handleProfileUpload={handleProfileUpload}
                      triggerToast={triggerToast}
                    />
                    <div className="pt-6 border-t border-gray-200 dark:border-gray-800">
                      <MemoryPanel triggerToast={notifyToast} />
                    </div>
                  </div>
                )}

                {/* TAB 4: Voice & Speech */}
                {activeTab === 'Voice & Speech' && (
                  <VoiceTab
                    t={t}
                    voiceUri={voiceUri}
                    setVoiceUri={setVoiceUri}
                    availableVoices={availableVoices}
                    voiceSpeed={voiceSpeed}
                    setVoiceSpeed={setVoiceSpeed}
                    voicePitch={voicePitch}
                    setVoicePitch={setVoicePitch}
                    handleTestVoice={handleTestVoice}
                    isTestingVoice={isTestingVoice}
                    speechAutoSend={speechAutoSend}
                    setSpeechAutoSend={setSpeechAutoSend}
                  />
                )}

                {/* TAB 5: Data & Privacy */}
                {activeTab === 'Data & Privacy' && (
                  <div className="space-y-8">
                    <DataTab
                      t={t}
                      storageStats={storageStats}
                      handleExportChats={handleExportChats}
                      showClearConfirm={showClearConfirm}
                      setShowClearConfirm={setShowClearConfirm}
                      handleConfirmClearAllChats={handleConfirmClearAllChats}
                      clearSuccess={clearSuccess}
                      showResetConfirm={showResetConfirm}
                      setShowResetConfirm={setShowResetConfirm}
                      handleResetSettings={handleResetSettings}
                      resetSuccess={resetSuccess}
                    />
                    <div className="pt-6 border-t border-gray-200 dark:border-gray-800">
                      <AboutTab
                        t={t}
                        appVersion={appVersion || APP_VERSION}
                        logo={logo}
                        onCoffeeClick={onCoffeeClick}
                      />
                    </div>
                  </div>
                )}

                {/* TAB 6: Advanced (Inference & Offline Studio Engines) */}
                {activeTab === 'Advanced' && (
                  <div className="space-y-6">
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Power-user inference tuning, memory management, and offline local engine weights.
                    </p>

                    <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/40 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-gray-900 dark:text-[#e6edf3]">Memory Management</div>
                          <div className="text-[11px] text-gray-500 dark:text-gray-400">
                            Automatically free RAM when your local model is idle.
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleUnloadModelNow}
                          disabled={isUnloadingModel}
                          className="px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-emerald-500/40 text-xs font-medium text-gray-800 dark:text-gray-200 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          {isUnloadingModel ? 'Unloading…' : 'Unload Model Now'}
                        </button>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1.5">
                          Auto-Unload Idle Model
                        </label>
                        <MikaSelect
                          value={autoUnloadMinutes}
                          onChange={handleAutoUnloadChange}
                          options={[
                            { value: 0, label: 'Never (Keep loaded in RAM)' },
                            { value: 5, label: 'After 5 minutes' },
                            { value: 10, label: 'After 10 minutes (Recommended)' },
                            { value: 15, label: 'After 15 minutes' },
                            { value: 30, label: 'After 30 minutes' },
                          ]}
                        />
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/40 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-gray-900 dark:text-[#e6edf3]">Model Storage &amp; Disk Usage</div>
                          <div className="text-[11px] text-gray-500 dark:text-gray-400">
                            {storageInfo
                              ? `${storageInfo.model_count} models · ${storageInfo.total_models_gb} GB used · ${storageInfo.disk_free_gb} GB free on drive`
                              : 'Loading storage telemetry…'}
                          </div>
                        </div>
                        {storageInfo?.is_custom && (
                          <button
                            type="button"
                            onClick={handleResetModelsDir}
                            disabled={isSavingStorage}
                            className="px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 text-[11px] font-medium text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white cursor-pointer disabled:opacity-50"
                          >
                            Reset to Default
                          </button>
                        )}
                      </div>

                      {storageInfo && storageInfo.disk_total_gb > 0 && (
                        <div className="h-1.5 rounded-full bg-gray-200 dark:bg-gray-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-[width] duration-300"
                            style={{
                              width: `${Math.min(100, Math.max(2, ((storageInfo.disk_total_gb - storageInfo.disk_free_gb) / storageInfo.disk_total_gb) * 100))}%`,
                            }}
                          />
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400">
                          Models Folder Path
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={modelsDirInput}
                            onChange={(e) => setModelsDirInput(e.target.value)}
                            placeholder="/path/to/models"
                            className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs text-gray-900 dark:text-gray-100 outline-none focus:border-emerald-500"
                          />
                          <button
                            type="button"
                            onClick={handleSaveModelsDir}
                            disabled={isSavingStorage || !modelsDirInput.trim()}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                          >
                            {isSavingStorage ? 'Saving…' : 'Save Folder'}
                          </button>
                        </div>
                        <p className="text-[11px] text-gray-400 dark:text-gray-500">
                          New model downloads will be saved here. Existing files in the previous folder remain untouched.
                        </p>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/40 space-y-2">
                      <div className="flex items-center justify-between text-xs font-medium text-gray-800 dark:text-gray-200">
                        <span>Temperature (Creativity)</span>
                        <span className="font-mono text-emerald-600 dark:text-emerald-400">{Number(temperature).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="2"
                        step="0.05"
                        value={temperature}
                        onChange={handleTemperatureChange}
                        className="w-full accent-emerald-600 cursor-pointer"
                      />
                      <div className="flex justify-between text-[11px] text-gray-400">
                        <span>Precise (0.0)</span>
                        <span>Balanced (0.7)</span>
                        <span>Creative (2.0)</span>
                      </div>
                    </div>

                    <OfflineEnginesTab t={t} triggerToast={notifyToast} />
                  </div>
                )}
              </div>

              {/* Modal footer: Single save indicator */}
              <div className="mt-6 pt-4 border-t border-gray-100 dark:border-[#2a3038] flex items-center justify-between text-xs text-gray-400 dark:text-[#8b949e]">
                <span className="flex items-center gap-1.5">
                  <Check size={12} className="text-emerald-600" /> Changes save automatically
                </span>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
