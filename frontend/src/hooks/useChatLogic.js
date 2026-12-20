import { useState, useRef, useEffect, useCallback } from 'react';
import { API_BASE_URL } from '../utils/apiConfig';
import useChatStorage from './useChatStorage';
import useChatStream from './useChatStream';
import useChatMedia from './useChatMedia';
import {
  MAX_ATTACHMENTS,
  MAX_VIDEO_ATTACHMENTS,
  isImageFile,
  isVideoFile,
  processImageAttachment,
  processVideoAttachment,
  revokeMediaAttachmentUrl
} from '../utils/mediaAttachments';
import { supportsToggleableThinking, supportsBrowserAgent } from '../utils/modelCapabilities';
import { formatBrowserAnswerWithSources } from '../utils/browserSources';
import { formatCleanApiError } from '../utils/errorFormatter';

export function useChatLogic({
  activeLlmId,
  activeLlmModel,
  apiKeys,
  activeModel,
  activeModelId,
  activeStepProfile,
  outputResolution,
  customSteps,
  imageStyle,
  negativePrompt,
  seed,
  activeLoraId,
  loraScale,
  videoDuration,
  videoAspectRatio,
  videoResolution,
  selectedVideoModel,
  hasGpu = false,
  musicDuration = 10,
  musicModelId = 'musicgen-small',
  musicTemperature = 1.0,
  musicGuidanceScale = 3.0,
  aspectRatio,
  isVoiceOpen,
  autoReadAloudEnabled = false,
  isVoiceModeActive = false,
  speakText,
  stopSpeaking,
  setVoiceTranscript,
  isModelLoading,
  activeSkill = null,
  enabledTools = null,
  onRunBrowserAgent = null,
  onRefreshModelHealth = null
}) {
  const isAutoReadOn = Boolean(autoReadAloudEnabled || isVoiceModeActive);
  const [forcedTool, setForcedTool] = useState(null);
  const [internetEnabled, setInternetEnabled] = useState(() => {
    try {
      if (localStorage.getItem('mika_start_offline') === 'true') return false;
      const saved = localStorage.getItem('mika_internet_enabled');
      if (saved !== null) return saved === 'true';
      return true;
    } catch {
      return true;
    }
  });
  const [useWebSearch, setUseWebSearch] = useState(() => {
    try {
      const allowed = localStorage.getItem('mika_web_search_allowed');
      if (allowed !== null) return allowed === 'true';
      return localStorage.getItem('mika_web_search') === 'true';
    } catch {
      return false;
    }
  });
  const [mode, setModeRaw] = useState('chat');
  const autoEnabledWebSearchRef = useRef(false);
  const [thinkMode, setThinkMode] = useState(() => {
    try {
      return localStorage.getItem('mika_think_mode') === 'true';
    } catch {
      return false;
    }
  });
  const isDeepResearchMode = mode === 'research';

  const setMode = useCallback((nextModeOrUpdater) => {
    setModeRaw(prevMode => {
      const nextMode = typeof nextModeOrUpdater === 'function' ? nextModeOrUpdater(prevMode) : nextModeOrUpdater;
      if (nextMode === 'research' && prevMode !== 'research') {
        if (!useWebSearch) {
          autoEnabledWebSearchRef.current = true;
          setUseWebSearch(true);
          try {
            localStorage.setItem('mika_web_search', 'true');
            localStorage.setItem('mika_web_search_allowed', 'true');
          } catch (e) {}
        } else {
          autoEnabledWebSearchRef.current = false;
        }
      } else if (prevMode === 'research' && nextMode !== 'research') {
        if (autoEnabledWebSearchRef.current) {
          autoEnabledWebSearchRef.current = false;
          setUseWebSearch(false);
          try {
            localStorage.setItem('mika_web_search', 'false');
            localStorage.setItem('mika_web_search_allowed', 'false');
          } catch (e) {}
        }
      }
      return nextMode;
    });
  }, [useWebSearch]);

  const toggleThinkMode = () => {
    setThinkMode(prev => {
      const nextVal = !prev;
      try {
        localStorage.setItem('mika_think_mode', String(nextVal));
      } catch (e) {}
      return nextVal;
    });
  };

  const toggleWebSearch = () => {
    autoEnabledWebSearchRef.current = false;
    setUseWebSearch(prev => {
      const nextVal = !prev;
      try {
        localStorage.setItem('mika_web_search', String(nextVal));
        localStorage.setItem('mika_web_search_allowed', String(nextVal));
      } catch (e) {}
      if (!nextVal && mode === 'research') {
        setMode('chat');
      }
      return nextVal;
    });
  };

  const toggleInternetEnabled = useCallback((forcedValue = null) => {
    setInternetEnabled(prev => {
      const nextVal = typeof forcedValue === 'boolean' ? forcedValue : !prev;
      try {
        localStorage.setItem('mika_internet_enabled', String(nextVal));
      } catch (e) {}
      if (!nextVal && (mode === 'research' || mode === 'browser_agent')) {
        setMode('chat');
      }
      return nextVal;
    });
  }, [mode, setMode]);

  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [loadingText, setLoadingText] = useState("Thinking...");
  const [progress, setProgress] = useState(0);
  const [estimatedDuration, setEstimatedDuration] = useState(10);

  const [uploadedImage, setUploadedImage] = useState(null);
  const [firstFrameImage, setFirstFrameImage] = useState(null);
  const [lastFrameImage, setLastFrameImage] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadedFile, setUploadedFile] = useState(null);
  const [mediaAttachments, setMediaAttachments] = useState([]);
  const [attachmentLimitNotice, setAttachmentLimitNotice] = useState('');
  const mediaAttachmentsRef = useRef([]);
  const sentMediaUrlsRef = useRef([]);
  mediaAttachmentsRef.current = mediaAttachments;

  useEffect(() => {
    return () => {
      (mediaAttachmentsRef.current || []).forEach(revokeMediaAttachmentUrl);
      (sentMediaUrlsRef.current || []).forEach(url => {
        try { URL.revokeObjectURL(url); } catch {}
      });
      sentMediaUrlsRef.current = [];
    };
  }, []);

  const removeMediaAttachment = useCallback((attachmentId) => {
    setAttachmentLimitNotice('');
    setMediaAttachments(prev => {
      const target = prev.find(item => item.id === attachmentId);
      if (target) revokeMediaAttachmentUrl(target);
      return prev.filter(item => item.id !== attachmentId);
    });
  }, []);

  const clearMediaAttachments = useCallback((options = {}) => {
    const preserveSentUrls = Boolean(options?.preserveSentUrls);
    setAttachmentLimitNotice('');
    setMediaAttachments(prev => {
      if (preserveSentUrls) {
        prev.forEach(item => {
          if (item?.previewUrl && item.type === 'video') {
            sentMediaUrlsRef.current.push(item.previewUrl);
          } else {
            revokeMediaAttachmentUrl(item);
          }
        });
      } else {
        prev.forEach(revokeMediaAttachmentUrl);
      }
      return [];
    });
  }, []);
  const [editingMessage, setEditingMessage] = useState(null);

  const fileInputRef = useRef(null);
  const activeStreamsRef = useRef(new Map());
  const [streamingChatIds, setStreamingChatIds] = useState(() => new Set());
  const activeChatIdRef = useRef(null);

  const markChatStreaming = useCallback((chatId, entry) => {
    if (!chatId) return;
    activeStreamsRef.current.set(chatId, entry);
    setStreamingChatIds(new Set(activeStreamsRef.current.keys()));
  }, []);

  const clearChatStreaming = useCallback((chatId) => {
    if (!chatId) return;
    activeStreamsRef.current.delete(chatId);
    setStreamingChatIds(new Set(activeStreamsRef.current.keys()));
  }, []);

  // Hook 1: Storage & Chat Persistence
  const {
    chats,
    setChats,
    projects,
    activeChatId,
    setActiveChatId,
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
    deriveChatTitleFromMessages
  } = useChatStorage({
    onResetMode: () => {
      setMode('chat');
      setUploadedImage(null);
      setFirstFrameImage(null);
      setLastFrameImage(null);
      setUploadedFile(null);
    },
    onResetInputs: () => {
      setUploadedImage(null);
      setFirstFrameImage(null);
      setLastFrameImage(null);
      setUploadedFile(null);
      setSelectedFile(null);
      setInput('');
    }
  });

  // Simulated progress incrementer for text inference
  useEffect(() => {
    let interval;
    if (isLoading && mode !== 'image' && mode !== 'video' && mode !== 'music') {
      setProgress((prev) => (prev === 0 ? 5 : prev));
      const incrementPerSecond = 100 / estimatedDuration;
      interval = setInterval(() => {
        setProgress((prev) => {
          if (prev >= 100) return 100;
          if (prev >= 95) return prev;
          return Math.min(95, prev + incrementPerSecond);
        });
      }, 1000);
    } else if (!isLoading) {
      setProgress(0);
    }
    return () => clearInterval(interval);
  }, [isLoading, estimatedDuration, mode]);

  // Hook 2: SSE Chat Stream Handler
  const handleRouterLiveBrowser = useCallback(async ({ goal, startUrl, messageId, originalPrompt, modelOverride, signal }) => {
    const effModel = modelOverride || activeLlmModel;
    const effModelId = modelOverride?.id || activeLlmId || 'phi-4';
    const effModelName = effModel?.name || effModelId || 'Live Browser';

    if (!internetEnabled) {
      updateMessages(prev => (prev || []).map(m => m.id === messageId ? {
        ...m,
        isError: true,
        content: 'Error: Offline Mode is active. Switch to Online in the header to use Live Browser.',
        text: 'Error: Offline Mode is active. Switch to Online in the header to use Live Browser.',
        toolCalls: (m.toolCalls || []).map(tc => tc.tool === 'live_browser' ? { ...tc, status: 'done', label: 'Blocked in Offline Mode' } : tc)
      } : m));
      setIsThinking(false);
      setIsLoading(false);
      return;
    }

    if (typeof onRunBrowserAgent !== 'function') {
      updateMessages(prev => (prev || []).map(m => m.id === messageId ? {
        ...m,
        isError: true,
        content: 'Error: Live Browser handler unavailable.',
        text: 'Error: Live Browser handler unavailable.'
      } : m));
      setIsThinking(false);
      setIsLoading(false);
      return;
    }

    if (enabledTools && enabledTools.browser_agent === false) {
      updateMessages(prev => (prev || []).map(m => m.id === messageId ? {
        ...m,
        isError: true,
        content: 'Error: Live Browser is turned off in Tools & Skills.',
        text: 'Error: Live Browser is turned off in Tools & Skills.',
        toolCalls: (m.toolCalls || []).map(tc => tc.tool === 'live_browser' ? { ...tc, status: 'done', label: 'Live Browser disabled' } : tc)
      } : m));
      setIsThinking(false);
      setIsLoading(false);
      return;
    }

    if (!supportsBrowserAgent(effModel || effModelId)) {
      const msgTxt = 'Current model cannot run autonomous browser tasks. Switch to a 7B+ local or Cloud model.';
      updateMessages(prev => (prev || []).map(m => m.id === messageId ? {
        ...m,
        isError: true,
        content: `Error: ${msgTxt}`,
        text: `Error: ${msgTxt}`,
        toolCalls: (m.toolCalls || []).map(tc => tc.tool === 'live_browser' ? { ...tc, status: 'done', label: 'Requires 7B+ or Cloud model' } : tc)
      } : m));
      setIsThinking(false);
      setIsLoading(false);
      return;
    }

    setLoadingText('Running Live Browser...');
    const res = await onRunBrowserAgent({
      text: goal || originalPrompt,
      startUrl: startUrl || '',
      signal,
      modelOverride
    });
    setIsThinking(false);
    setIsLoading(false);

    if (res && !res.cancelled) {
      if (res.error && !res.finalAnswer) {
        const formatted = formatCleanApiError(res.error, effModelName);
        updateMessages(prev => (prev || []).map(m => m.id === messageId ? {
          ...m,
          isError: true,
          content: `Error: ${formatted.summary}`,
          text: `Error: ${formatted.summary}`,
          errorMeta: { summary: formatted.summary, raw: formatted.raw, model: effModelName, model_id: effModelId },
          toolCalls: (m.toolCalls || []).map(tc => tc.tool === 'live_browser' ? { ...tc, status: 'done', label: 'Live Browser failed' } : tc)
        } : m));
        return;
      }

      const replyText = formatBrowserAnswerWithSources(
        res.finalAnswer || 'Live Browser completed.',
        res.sources || []
      );
      updateMessages(prev => (prev || []).map(m => m.id === messageId ? {
        ...m,
        content: replyText,
        text: replyText,
        sources: res.sources || m.sources || [],
        fallbackUsed: res.fallbackUsed || m.fallbackUsed,
        modelUsed: res.fallbackUsed?.to_label || res.activeModelUsed || effModelName,
        modelId: res.fallbackUsed?.to_model || effModelId,
        toolCalls: (m.toolCalls || []).map(tc => tc.tool === 'live_browser' ? { ...tc, status: 'done', label: 'Live Browser finished' } : tc)
      } : m));
    } else if (res?.cancelled) {
      updateMessages(prev => (prev || []).map(m => m.id === messageId ? {
        ...m,
        content: 'Live Browser stopped.',
        text: 'Live Browser stopped.',
        toolCalls: (m.toolCalls || []).map(tc => tc.tool === 'live_browser' ? { ...tc, status: 'done', label: 'Live Browser stopped' } : tc)
      } : m));
    }
  }, [activeLlmId, activeLlmModel, enabledTools, internetEnabled, onRunBrowserAgent, updateMessages]);

  const { streamChatRequest, isActivelySearching } = useChatStream({
    activeLlmId,
    activeLlmModel,
    apiKeys,
    setIsLoading,
    setIsThinking,
    setLoadingText,
    setEstimatedDuration,
    updateMessages,
    setChats,
    activeChatId,
    deriveChatTitleFromMessages,
    isVoiceOpen,
    autoReadAloudEnabled: isAutoReadOn,
    isVoiceModeActive: isAutoReadOn,
    speakText,
    setVoiceTranscript,
    activeSkill,
    enabledTools,
    internetEnabled,
    onRefreshModelHealth,
    onTriggerLiveBrowser: handleRouterLiveBrowser
  });

  // Hook 3: Image / Video / Research Media Dispatchers
  const {
    handleImageGeneration,
    handleVideoGeneration,
    handleMusicGeneration,
    handleResearchRequest
  } = useChatMedia({
    activeLlmId,
    activeLlmModel,
    apiKeys,
    activeModel,
    activeModelId,
    activeStepProfile,
    outputResolution,
    customSteps,
    imageStyle,
    negativePrompt,
    seed,
    activeLoraId,
    loraScale,
    videoDuration,
    videoAspectRatio,
    videoResolution,
    selectedVideoModel,
    hasGpu,
    musicDuration,
    musicModelId,
    musicTemperature,
    musicGuidanceScale,
    setIsLoading,
    setIsThinking,
    setLoadingText,
    setProgress,
    setEstimatedDuration,
    updateMessages,
    setChats,
    activeChatId,
    deriveChatTitleFromMessages,
    isVoiceOpen,
    autoReadAloudEnabled: isAutoReadOn,
    isVoiceModeActive: isAutoReadOn,
    speakText,
    setVoiceTranscript,
    activeSkill,
    enabledTools,
    onRefreshModelHealth
  });

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  const handleStop = async () => {
    const targetId = activeChatIdRef.current || activeChatId;
    const activeEntry = targetId ? activeStreamsRef.current.get(targetId) : null;
    if (activeEntry?.controller) {
      activeEntry.controller.abort();
      clearChatStreaming(targetId);
    }
    if (typeof stopSpeaking === 'function') {
      stopSpeaking();
    }
    if (activeStreamsRef.current.size === 0) {
      setIsLoading(false);
      setIsThinking(false);
      setProgress(0);
      setLoadingText("Stopped");
    }
    try { await fetch(`${API_BASE_URL}/stop`, { method: 'POST' }); } catch (e) {}
  };

  const attachFile = async (file) => {
    if (!file) return;

    if ((mode === 'video' || mode === 'image') && isImageFile(file)) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setUploadedImage(reader.result);
        if (mode === 'video') {
          setFirstFrameImage(reader.result);
        }
      };
      reader.readAsDataURL(file);
      return;
    }

    if (isImageFile(file)) {
      if (file.size > 20 * 1024 * 1024) {
        alert("Image size exceeds 20MB limit. Please choose a smaller image.");
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }
      if (mediaAttachmentsRef.current.length >= MAX_ATTACHMENTS) {
        setAttachmentLimitNotice(`Maximum ${MAX_ATTACHMENTS} attachments per message`);
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }
      try {
        const processed = await processImageAttachment(file);
        setMediaAttachments(prev => {
          if (prev.length >= MAX_ATTACHMENTS) {
            revokeMediaAttachmentUrl(processed);
            setAttachmentLimitNotice(`Maximum ${MAX_ATTACHMENTS} attachments per message`);
            return prev;
          }
          setAttachmentLimitNotice('');
          return [...prev, processed];
        });
      } catch (err) {
        console.warn("Could not process image attachment:", err);
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (isVideoFile(file)) {
      if (file.size > 100 * 1024 * 1024) {
        alert("Video size exceeds 100MB limit. Please choose a shorter clip.");
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }
      const currentList = mediaAttachmentsRef.current || [];
      if (currentList.length >= MAX_ATTACHMENTS) {
        setAttachmentLimitNotice(`Maximum ${MAX_ATTACHMENTS} attachments per message`);
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }
      const currentVideoCount = currentList.filter(item => item.type === 'video').length;
      if (currentVideoCount >= MAX_VIDEO_ATTACHMENTS) {
        setAttachmentLimitNotice(`Maximum ${MAX_VIDEO_ATTACHMENTS} videos per message`);
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }
      try {
        const processed = await processVideoAttachment(file, 5);
        setMediaAttachments(prev => {
          if (prev.length >= MAX_ATTACHMENTS) {
            revokeMediaAttachmentUrl(processed);
            setAttachmentLimitNotice(`Maximum ${MAX_ATTACHMENTS} attachments per message`);
            return prev;
          }
          if (prev.filter(i => i.type === 'video').length >= MAX_VIDEO_ATTACHMENTS) {
            revokeMediaAttachmentUrl(processed);
            setAttachmentLimitNotice(`Maximum ${MAX_VIDEO_ATTACHMENTS} videos per message`);
            return prev;
          }
          setAttachmentLimitNotice('');
          return [...prev, processed];
        });
      } catch (err) {
        console.warn("Could not process video attachment:", err);
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      alert("File size exceeds 25MB limit. Please choose a smaller document.");
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setSelectedFile(file);
    setUploadedFile({ name: file.name, size: file.size, type: file.type });
    setMode('file');
  };

  const handleFileSelect = (e) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (!files.length) return;
    files.forEach(f => attachFile(f));
  };

  const clearSelectedFile = () => {
    setSelectedFile(null);
    setUploadedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setMode('chat');
  };

  const handleFileUpload = (e) => {
    handleFileSelect(e);
  };

  const processRequest = async (text, currentMode, currentRatio, currentImage, currentFile, historyToUse, fromVoice = false, forceWebSearch = false, currentFirstFrame = null, currentLastFrame = null, overrideModel = null, currentMediaAttachments = []) => {
    const streamChatId = activeChatId;
    const streamController = new AbortController();
    const signal = streamController.signal;
    const effModel = overrideModel || activeLlmModel;
    const effModelId = overrideModel?.id || activeLlmId || 'phi-4';
    const effModelName = effModel?.name || effModelId || 'Phi-4';
    const scopedUpdateMessages = (updater) => updateMessagesForChat(streamChatId, updater);

    markChatStreaming(streamChatId, {
      controller: streamController,
      startedAt: Date.now(),
      modelId: effModelId
    });
    setIsLoading(true);
    setIsThinking(true);

    try {
      if (currentMode === 'image') {
        await handleImageGeneration({ text, currentRatio, currentImage, signal });
      } else if (currentMode === 'video') {
        await handleVideoGeneration({
          text,
          currentImage,
          firstFrameImage: currentFirstFrame || currentImage,
          lastFrameImage: currentLastFrame,
          signal
        });
      } else if (currentMode === 'music') {
        await handleMusicGeneration({ text, signal });
      } else if (currentMode === 'research' && !overrideModel) {
        if (!internetEnabled) {
          throw new Error('Offline Mode is active. Switch to Online in the header to run Deep Research.');
        }
        await handleResearchRequest({ text, historyToUse, fromVoice, signal });
      } else if (currentMode === 'browser_agent' && typeof onRunBrowserAgent === 'function') {
        if (!internetEnabled) {
          throw new Error('Offline Mode is active. Switch to Online in the header to use Live Browser.');
        }
        if (enabledTools && enabledTools.browser_agent === false) {
          throw new Error('Live Browser is turned off in Tools & Skills.');
        }
        if (!supportsBrowserAgent(effModel || effModelId)) {
          throw new Error('Current model cannot run autonomous browser tasks. Switch to a 7B+ local or Cloud model.');
        }
        setLoadingText('Running Browser Agent...');
        const res = await onRunBrowserAgent({ text, signal, modelOverride: overrideModel });
        setIsThinking(false);
        setIsLoading(false);
        if (res && !res.cancelled) {
          if (res.error && !res.finalAnswer) {
            throw new Error(res.error);
          }
          const replyText = formatBrowserAnswerWithSources(
            res.finalAnswer || 'Browser agent completed.',
            res.sources || []
          );
          updateMessages(prev => [
            ...(prev || []),
            {
              role: 'ai',
              sender: 'ai',
              content: replyText,
              text: replyText,
              fallbackUsed: res.fallbackUsed || undefined,
              modelUsed: res.fallbackUsed?.to_label || res.activeModelUsed || effModelName || 'Browser Agent',
              modelId: res.fallbackUsed?.to_model || effModelId || 'browser-agent'
            }
          ]);
        }
      } else {
        await streamChatRequest({
          text,
          currentMode,
          currentFile,
          currentMediaAttachments,
          isTemporary: Boolean(isTemporaryMode),
          historyToUse,
          fromVoice,
          forceWebSearch,
          useWebSearch,
          thinkMode: supportsToggleableThinking(effModelId) ? thinkMode : false,
          signal,
          modelOverride: overrideModel,
          forcedTool: forcedTool?.toolId || null,
          targetChatId: streamChatId,
          updateMessagesOverride: scopedUpdateMessages
        });
        setForcedTool(null);
      }
    } catch (error) { 
      console.error("Error in processRequest:", error);
      if (onRefreshModelHealth) onRefreshModelHealth();
      if (error.name !== 'AbortError') { 
        const rawErr = error.message || (typeof error === 'string' ? error : "Something went wrong.");
        const formatted = formatCleanApiError(rawErr, effModelName);
        const errorMeta = { summary: formatted.summary, raw: formatted.raw, model: effModelName, model_id: effModelId };
        scopedUpdateMessages(prev => {
          const msgs = prev || [];
          if (msgs.length > 0 && msgs[msgs.length - 1].role === 'ai' && !msgs[msgs.length - 1].content) {
            const other = msgs.slice(0, -1);
            return [...other, { 
              role: 'ai', 
              sender: 'ai', 
              isError: true,
              content: `Error: ${formatted.summary}`, 
              text: `Error: ${formatted.summary}`, 
              errorMeta,
              modelUsed: effModelName, 
              modelId: effModelId 
            }];
          }
          return [...msgs, { 
            role: 'ai', 
            sender: 'ai', 
            isError: true,
            content: `Error: ${formatted.summary}`, 
            text: `Error: ${formatted.summary}`, 
            errorMeta,
            modelUsed: effModelName, 
            modelId: effModelId 
          }];
        }); 
        if (fromVoice && isVoiceOpen && typeof speakText === 'function') speakText("Error occurred."); 
      } 
    } finally {
      clearChatStreaming(streamChatId);
      if (activeStreamsRef.current.size === 0) {
        setIsThinking(false);
        setIsLoading(false);
      }
    }
  };

  const handleSend = async (manualInput = null, fromVoice = false) => {
    if (isModelLoading) return;
    const actualInput = (typeof manualInput === 'string') ? manualInput : input;
    const textToSend = actualInput || "";

    if (!textToSend.trim() && !uploadedImage && !uploadedFile && !selectedFile && !firstFrameImage && mediaAttachments.length === 0) return;
    
    if (activeChat && (!activeChat.title || activeChat.title === 'New chat' || activeChat.title === 'New conversation' || activeChat.title.toLowerCase() === 'hi' || !activeChat.messages || activeChat.messages.length === 0)) {
      const promptToUse = textToSend || (selectedFile ? `File: ${selectedFile.name}` : (mediaAttachments.length > 0 ? `Media: ${mediaAttachments[0].name}` : (firstFrameImage ? "Video frame conditioning" : "File analysis")));
      const newTitle = deriveChatTitleFromMessages(activeChat.messages, promptToUse, "", mode);
      setChats(prev => (prev || []).map(c => c.id === activeChatId ? { ...c, title: newTitle, createdAt: c.createdAt || Date.now() } : c));
    }
    const fileInfo = selectedFile ? { name: selectedFile.name, size: selectedFile.size, type: selectedFile.type } : uploadedFile;
    const mediaSnapshot = mediaAttachments.map(item => ({
      id: item.id,
      type: item.type,
      name: item.name,
      mime: item.mime,
      durationLabel: item.durationLabel || '',
      dataUrl: item.dataUrl || '',
      previewUrl: item.type === 'video' ? (item.previewUrl || '') : '',
      thumbnailDataUrl: item.thumbnailDataUrl || '',
      keyframes: Array.isArray(item.keyframes) ? item.keyframes : []
    }));
    const userMessage = {
      role: 'user',
      sender: 'user',
      content: textToSend,
      text: textToSend,
      mode: mode,
      image: uploadedImage,
      first_frame: firstFrameImage,
      last_frame: lastFrameImage,
      file: fileInfo,
      media_attachments: mediaSnapshot.length > 0 ? mediaSnapshot : undefined,
      ratio: aspectRatio
    };
    updateMessages(prev => [...(prev || []), userMessage]);

    const fileToSend = selectedFile || uploadedFile;
    const firstFrameToSend = firstFrameImage;
    const lastFrameToSend = lastFrameImage;
    const mediaToSend = mediaSnapshot;
    setInput(""); 
    setUploadedImage(null); 
    setFirstFrameImage(null);
    setLastFrameImage(null);
    setUploadedFile(null); 
    setSelectedFile(null);
    clearMediaAttachments({ preserveSentUrls: true });
    if (fileInputRef.current) fileInputRef.current.value = '';

    const historySnapshot = (activeChat && activeChat.messages) ? [...activeChat.messages] : [];
    await processRequest(textToSend, mode, aspectRatio, uploadedImage, fileToSend, historySnapshot, fromVoice, false, firstFrameToSend, lastFrameToSend, null, mediaToSend);
    if (mode === 'image' || mode === 'video' || mode === 'music' || mode === 'browser_agent') setMode('chat');
  };

  const handleEnableWebSearchAndRetry = async (promptToRetry, msgIndex) => {
    if (isLoading) return;
    setUseWebSearch(true);
    try { localStorage.setItem('mika_web_search', 'true'); } catch (e) {}

    const currentMessages = activeChat?.messages || [];
    let queryText = promptToRetry;
    let newHistory = [];

    if (msgIndex >= 0 && msgIndex < currentMessages.length) {
      let userIdx = -1;
      for (let i = msgIndex - 1; i >= 0; i--) {
        if (currentMessages[i]?.role === 'user' || currentMessages[i]?.sender === 'user') {
          userIdx = i;
          break;
        }
      }
      if (userIdx !== -1) {
        queryText = queryText || currentMessages[userIdx]?.content || currentMessages[userIdx]?.text;
        newHistory = currentMessages.slice(0, userIdx + 1);
        setChats(prev => (prev || []).map(c => c.id === activeChatId ? { ...c, messages: newHistory } : c));
      } else {
        newHistory = currentMessages.filter((_, idx) => idx !== msgIndex);
        setChats(prev => (prev || []).map(c => c.id === activeChatId ? { ...c, messages: newHistory } : c));
      }
    }

    if (!queryText) return;

    const priorHistory = newHistory.length > 0 ? newHistory.slice(0, -1) : [];
    await processRequest(
      queryText,
      'chat',
      aspectRatio,
      null,
      null,
      priorHistory,
      false,
      true
    );
  };

  const openEditModal = (msg, index) => setEditingMessage({ index, text: msg.content || msg.text, mode: msg.mode || 'chat', ratio: msg.ratio || 'Square', image: msg.image || null, file: msg.file || null });
  
  const submitEdit = async () => {
    if (!editingMessage) return;
    const truncatedHistory = activeChat.messages.slice(0, editingMessage.index);
    const newMessage = { role: 'user', sender: 'user', content: editingMessage.text, text: editingMessage.text, mode: editingMessage.mode, image: editingMessage.image, file: editingMessage.file, ratio: editingMessage.ratio };
    setChats(prev => prev.map(c => c.id === activeChatId ? { ...c, messages: [...truncatedHistory, newMessage] } : c));
    const temp = { ...editingMessage };
    setEditingMessage(null);
    await processRequest(temp.text, temp.mode, temp.ratio, temp.image, temp.file, truncatedHistory, false);
  };

  const regenerateResponse = async (aiIndex, overrideModel = null) => {
    if (isLoading) return;
    const currentMessages = activeChat?.messages || [];
    
    let userIndex = -1;
    for (let i = aiIndex - 1; i >= 0; i--) {
      if (currentMessages[i]?.role === 'user' || currentMessages[i]?.sender === 'user') {
        userIndex = i;
        break;
      }
    }
    if (userIndex === -1) return;

    const userMsg = currentMessages[userIndex];
    const textToResend = userMsg.content || userMsg.text || "";
    const modeToUse = userMsg.mode || 'chat';
    const ratioToUse = userMsg.ratio || aspectRatio;
    const imageToUse = userMsg.image || null;
    const fileToUse = userMsg.file || null;

    const historyBeforeUser = currentMessages.slice(0, userIndex);
    const keptMessages = currentMessages.slice(0, userIndex + 1);

    setChats(prev => (prev || []).map(c => 
      c.id === activeChatId ? { ...c, messages: keptMessages } : c
    ));

    await processRequest(
      textToResend,
      modeToUse,
      ratioToUse,
      imageToUse,
      fileToUse,
      historyBeforeUser,
      false,
      false,
      null,
      null,
      overrideModel
    );
  };

  return {
    internetEnabled,
    setInternetEnabled,
    toggleInternetEnabled,
    useWebSearch,
    isWebSearchAllowed: Boolean(internetEnabled && useWebSearch),
    isActivelySearching,
    setUseWebSearch,
    toggleWebSearch,
    mode,
    setMode,
    thinkMode,
    setThinkMode,
    toggleThinkMode,
    isDeepResearchMode,
    input,
    setInput,
    isLoading: Boolean(activeChatId ? streamingChatIds.has(activeChatId) : isLoading),
    streamingChatIds,
    setIsLoading,
    isThinking,
    setIsThinking,
    loadingText,
    setLoadingText,
    progress,
    setProgress,
    estimatedDuration,
    setEstimatedDuration,
    uploadedImage,
    setUploadedImage,
    firstFrameImage,
    setFirstFrameImage,
    lastFrameImage,
    setLastFrameImage,
    selectedFile,
    setSelectedFile,
    uploadedFile,
    setUploadedFile,
    mediaAttachments,
    attachmentLimitNotice,
    setAttachmentLimitNotice,
    removeMediaAttachment,
    clearMediaAttachments,
    editingMessage,
    setEditingMessage,
    fileInputRef,
    chats,
    setChats,
    projects,
    activeChatId,
    setActiveChatId,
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
    handleStop,
    attachFile,
    handleFileSelect,
    clearSelectedFile,
    handleFileUpload,
    processRequest,
    handleSend,
    handleEnableWebSearchAndRetry,
    openEditModal,
    submitEdit,
    regenerateResponse,
    forcedTool,
    setForcedTool
  };
}
