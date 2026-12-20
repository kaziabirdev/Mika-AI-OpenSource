import { useState, useCallback } from 'react';
import { API_BASE_URL } from '../utils/apiConfig';
import { supportsToggleableThinking } from '../utils/modelCapabilities';

/**
 * Custom hook to handle SSE text generation streaming from /api/chat.
 */
export default function useChatStream({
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
  autoReadAloudEnabled = false,
  isVoiceModeActive = false,
  speakText,
  setVoiceTranscript,
  activeSkill = null,
  enabledTools = null,
  internetEnabled = true,
  onRefreshModelHealth = null,
  onTriggerLiveBrowser = null
}) {
  const [isActivelySearching, setIsActivelySearching] = useState(false);
  const streamChatRequest = useCallback(async ({
    text,
    currentMode = 'chat',
    currentFile = null,
    historyToUse = [],
    fromVoice = false,
    forceWebSearch = false,
    useWebSearch = false,
    thinkMode = false,
    signal,
    modelOverride = null,
    forcedTool = null,
    targetChatId = null,
    updateMessagesOverride = null,
    currentMediaAttachments = [],
    isTemporary = false
  }) => {
    const streamChatId = targetChatId || activeChatId;
    const scopedUpdateMessages = typeof updateMessagesOverride === 'function' ? updateMessagesOverride : updateMessages;
    setIsActivelySearching(false);
    setEstimatedDuration(12);
    const effModel = modelOverride || activeLlmModel;
    const effModelId = modelOverride?.id || activeLlmId || 'phi-4';
    const effModelName = effModel?.name || effModelId || 'Phi-4';
    const effIsCloud = Boolean(effModel?.isCloud || effModel?.is_cloud);
    const effIsAuto = Boolean(effModel?.isAuto || String(effModelId).toLowerCase() === 'auto');
    const effProvider = effModel?.providerKey || undefined;
    const currentModelName = effModelName;
    const currentModelId = effModelId;
    const effectiveInternet = Boolean(internetEnabled);
    const isWebSearchAllowedEff = effectiveInternet;
    const isWebSearchActive = Boolean(effectiveInternet && (forceWebSearch || useWebSearch || currentMode === 'research'));
    const effectiveThinkMode = Boolean(thinkMode && supportsToggleableThinking(currentModelId));

    let initialStatus = effProvider === 'local' ? "Loading local model into RAM..." : "Analyzing request...";
    if (isWebSearchActive) {
      initialStatus = "Searching the web...";
    } else if (currentMode === 'file') {
      initialStatus = "Reading document...";
    } else if (currentMode === 'image') {
      initialStatus = "Creating image...";
    } else if (currentMode === 'video') {
      initialStatus = "Creating video...";
    } else if (effIsAuto) {
      initialStatus = "Selecting best healthy model...";
    } else if (effIsCloud) {
      initialStatus = `Connecting to ${currentModelName}...`;
    }
    setLoadingText(initialStatus);

    const activeStatusTextRef = { current: initialStatus };

    const warmUpTimer = null;

    let response;
    let personalization = null;
    try {
      const raw = localStorage.getItem('mika_personalization');
      if (raw) personalization = JSON.parse(raw);
    } catch {}

    let customInstructions = localStorage.getItem('mika_custom_instructions') || '';
    let userContext = localStorage.getItem('mika_user_context') || '';
    let responseStyle = localStorage.getItem('mika_response_style') || '';

    if (personalization && personalization.enabled) {
      if (personalization.aboutYou && personalization.aboutYou.trim()) {
        userContext = userContext
          ? `${userContext}\n${personalization.aboutYou.trim()}`
          : personalization.aboutYou.trim();
      }
      if (personalization.responseStyle && personalization.responseStyle.trim()) {
        responseStyle = responseStyle
          ? `${responseStyle}\n${personalization.responseStyle.trim()}`
          : personalization.responseStyle.trim();
      }
      const combinedPersonalization = [
        personalization.aboutYou?.trim() ? `About the user: ${personalization.aboutYou.trim()}` : '',
        personalization.responseStyle?.trim() ? `Response preferences: ${personalization.responseStyle.trim()}` : ''
      ].filter(Boolean).join('\n');
      if (combinedPersonalization) {
        customInstructions = customInstructions
          ? `${customInstructions}\n\n${combinedPersonalization}`
          : combinedPersonalization;
      }
    }

    const rawTemp = parseFloat(localStorage.getItem('mika_temperature') || '0.7');
    const temperature = isNaN(rawTemp) ? 0.7 : Math.min(2.0, Math.max(0.0, rawTemp));

    const isLocalTarget = !effProvider || effProvider === 'local' || effProvider === 'auto';
    const CLOUD_TIMEOUT_MS = 60000;
    let routingTimerId = null;
    let elapsedTimerId = null;
    const loadStartTime = Date.now();
    if (isLocalTarget) {
      elapsedTimerId = setInterval(() => {
        const secs = Math.floor((Date.now() - loadStartTime) / 1000);
        const mins = Math.floor(secs / 60);
        const rem = String(secs % 60).padStart(2, '0');
        setLoadingText(`Loading local model into RAM… ${mins}:${rem}`);
      }, 1000);
    }
    const fetchPromise = (currentFile instanceof File || currentFile instanceof Blob)
      ? (() => {
          const formData = new FormData();
          formData.append('message', text);
          formData.append('mode', currentMode || 'file');
          formData.append('internet_enabled', String(effectiveInternet));
          formData.append('useWebSearch', String(isWebSearchActive));
          formData.append('isWebSearchAllowed', String(isWebSearchAllowedEff));
          formData.append('file', currentFile, currentFile.name || 'document');
          formData.append('history', JSON.stringify(historyToUse));
          formData.append('modelId', effModelId);
          formData.append('model', effModelId);
          if (effProvider && effProvider !== 'auto') {
            formData.append('provider', effProvider);
          }
          formData.append('api_keys', JSON.stringify(apiKeys));
          formData.append('custom_instructions', customInstructions);
          formData.append('system_prompt', customInstructions);
          formData.append('user_context', userContext);
          formData.append('response_style', responseStyle);
          formData.append('temperature', String(temperature));
          formData.append('think_mode', String(effectiveThinkMode));
          formData.append('is_temporary', String(Boolean(isTemporary)));
          if (activeSkill && activeSkill.instructions) {
            formData.append('active_skill', JSON.stringify({ name: activeSkill.name, instructions: activeSkill.instructions }));
          }
          if (enabledTools) {
            formData.append('enabled_tools', JSON.stringify(enabledTools));
          }
          if (forcedTool) {
            formData.append('forced_tool', forcedTool);
          }

          return fetch(`${API_BASE_URL}/api/chat`, {
            method: 'POST',
            body: formData,
            signal
          });
        })()
      : (() => {
          const formattedMedia = (Array.isArray(currentMediaAttachments) ? currentMediaAttachments : []).map(item => ({
            type: item.type || 'image',
            name: item.name || '',
            mime: item.mime || '',
            duration: item.durationLabel || '',
            data: item.type === 'image' ? (item.dataUrl || '') : undefined,
            keyframes: item.type === 'video' ? (item.keyframes || []) : undefined,
          }));
          const chatPayload = { 
            message: text, 
            mode: currentMode, 
            internet_enabled: effectiveInternet,
            useWebSearch: isWebSearchActive,
            isWebSearchAllowed: isWebSearchAllowedEff,
            file: currentFile && currentFile.data ? currentFile.data : null, 
            media_attachments: formattedMedia.length > 0 ? formattedMedia : undefined,
            history: historyToUse,
            model: effModelId,
            modelId: effModelId,
            provider: effProvider && effProvider !== 'auto' ? effProvider : undefined,
            api_keys: apiKeys,
            custom_instructions: customInstructions,
            system_prompt: customInstructions,
            user_context: userContext,
            response_style: responseStyle,
            temperature: temperature,
            think_mode: effectiveThinkMode,
            is_temporary: Boolean(isTemporary),
            active_skill: activeSkill && activeSkill.instructions ? { name: activeSkill.name, instructions: activeSkill.instructions } : null,
            enabled_tools: enabledTools || null,
            ...(forcedTool ? { forced_tool: forcedTool } : {})
          };
          return fetch(`${API_BASE_URL}/api/chat`, { 
            method: 'POST', 
            headers: { 'Content-Type': 'application/json' }, 
            body: JSON.stringify(chatPayload), 
            signal 
          });
        })();

    try {
      if (isLocalTarget) {
        response = await fetchPromise;
      } else {
        const cloudTimeoutPromise = new Promise((_, reject) => {
          routingTimerId = setTimeout(() => {
            reject(new Error('Cloud API request timed out after 60s. Please retry or switch models.'));
          }, CLOUD_TIMEOUT_MS);
        });
        response = await Promise.race([fetchPromise, cloudTimeoutPromise]);
      }
    } finally {
      if (routingTimerId) clearTimeout(routingTimerId);
      if (elapsedTimerId) {
        clearInterval(elapsedTimerId);
        elapsedTimerId = null;
      }
    }

    if (!response.ok) {
      clearTimeout(warmUpTimer);
      setIsActivelySearching(false);
      setIsThinking(false);
      setIsLoading(false);
      let errText = `Server error (${response.status} ${response.statusText})`;
      try {
        const errJson = await response.json();
        errText = errJson.error || errJson.message || errText;
      } catch (_) {
        try {
          const raw = await response.text();
          if (raw) errText = raw;
        } catch (__) {}
      }
      console.error("Chat request failed:", response.status, errText);
      throw new Error(errText);
    }

    const responseContentType = response.headers.get('content-type') || '';
    if (responseContentType.includes('application/json')) {
      let jsonResp = null;
      try {
        jsonResp = await response.json();
      } catch (_) {}
      if (jsonResp && jsonResp.action_required === 'enable_web_search') {
        clearTimeout(warmUpTimer);
        setIsThinking(false);
        setIsLoading(false);
        scopedUpdateMessages(prev => [...(prev || []), { 
          role: 'ai', 
          sender: 'ai', 
          actionRequired: 'enable_web_search',
          originalPrompt: text,
          query: jsonResp.query || text,
          content: jsonResp.message || 'To provide accurate, up-to-date information, Mika needs to access the web.', 
          text: jsonResp.message || 'To provide accurate, up-to-date information, Mika needs to access the web.', 
          webSearch: false,
          modelUsed: currentModelName,
          modelId: currentModelId 
        }]);
        return;
      }
    }

    const reader = response.body.getReader(); 
    const decoder = new TextDecoder();
    const currentAiMsgId = `ai-${Date.now()}`;
    scopedUpdateMessages(prev => [...prev, { 
      id: currentAiMsgId,
      role: 'ai', 
      sender: 'ai', 
      content: '', 
      text: '', 
      sources: [],
      webSearch: isWebSearchActive,
      statusText: activeStatusTextRef.current,
      modelUsed: currentModelName,
      modelId: currentModelId 
    }]); 

    let fullResponse = ""; 
    let isFirstChunk = true;
    const hasSearchedRef = { current: false };
    const activeMediaRef = { current: null };
    const activeSourcesRef = { current: [] };
    const activeBrowserStepsRef = { current: [] };
    const activeFallbackRef = { current: null };
    const activeRoutedModelRef = { current: null };
    const activeErrorMetaRef = { current: null };
    const activeToolCallsRef = { current: [] };
    const activeMemoryMetaRef = { current: null };
    const liveBrowserTriggerRef = { current: null };
    try {
      while (true) { 
        const { done, value } = await reader.read(); 
        if (done) break; 
      let chunk = decoder.decode(value, { stream: true }); 
      if (chunk) {
        // Extract and strip all <!--MIKA_STATUS:...--> and <!--MIKA_STREAM_START--> control markers
        if (chunk.includes("<!--MIKA_STATUS:") || chunk.includes("<!--MIKA_STREAM_START-->")) {
          const statusMatches = [...chunk.matchAll(/<!--MIKA_STATUS:([\s\S]*?)-->/g)];
          if (statusMatches.length > 0) {
            const latestStatus = statusMatches[statusMatches.length - 1][1].trim();
            if (latestStatus && latestStatus !== 'SYNTHESIZING') {
              activeStatusTextRef.current = latestStatus;
              setLoadingText(latestStatus);
            }
          }
          chunk = chunk.replace(/<!--MIKA_(?:STATUS:[\s\S]*?|STREAM_START)-->\n?/g, "");
          if (!chunk) continue;
        }
        // Long-Term Memory recalled/updated SSE marker
        let memoryMetaUpdated = false;
        if (chunk.includes("<!--MIKA_MEMORY:") || chunk.includes("event: memory")) {
          const memMatch = chunk.match(/<!--MIKA_MEMORY:(.*?)-->/);
          if (memMatch) {
            try {
              activeMemoryMetaRef.current = JSON.parse(memMatch[1]);
              memoryMetaUpdated = true;
            } catch {}
          }
          chunk = chunk
            .replace(/event:\s*memory\s*\ndata:\s*\{.*?\}\n\n?/gs, "")
            .replace(/<!--MIKA_MEMORY:.*?-->\n?/g, "");
          if (!chunk && !memoryMetaUpdated) continue;
        }

        // Autonomous Intent Router Tool-Call Pills
        let toolCallUpdated = false;
        if (chunk.includes("<!--MIKA_TOOL_CALL:") || chunk.includes("event: tool_call")) {
          const toolMatches = chunk.matchAll(/<!--MIKA_TOOL_CALL:(.*?)-->/g);
          for (const match of toolMatches) {
            try {
              const tcObj = JSON.parse(match[1]);
              if (tcObj && tcObj.tool) {
                toolCallUpdated = true;
                if (tcObj.label) {
                  activeStatusTextRef.current = tcObj.label;
                  setLoadingText(tcObj.label);
                }
                const existingIdx = activeToolCallsRef.current.findIndex(t => t.tool === tcObj.tool);
                if (existingIdx >= 0) {
                  activeToolCallsRef.current[existingIdx] = { ...activeToolCallsRef.current[existingIdx], ...tcObj };
                } else {
                  activeToolCallsRef.current.push(tcObj);
                }
                if (tcObj.tool === 'live_browser' && tcObj.status === 'running') {
                  liveBrowserTriggerRef.current = tcObj;
                }
              }
            } catch {}
          }
          chunk = chunk
            .replace(/event:\s*tool_call\s*\ndata:\s*\{.*?\}\n\n?/gs, "")
            .replace(/<!--MIKA_TOOL_CALL:.*?-->\n?/g, "");
          if (!chunk && !toolCallUpdated) continue;
        }
        // Self-healing failover notice
        if (chunk.includes("<!--MIKA_FALLBACK_USED:") || chunk.includes("event: fallback_used")) {
          const fbMatch = chunk.match(/<!--MIKA_FALLBACK_USED:(.*?)-->/);
          if (fbMatch) {
            try {
              activeFallbackRef.current = JSON.parse(fbMatch[1]);
              if (onRefreshModelHealth) onRefreshModelHealth();
            } catch {}
          }
          chunk = chunk
            .replace(/event:\s*fallback_used\s*\ndata:\s*\{.*?\}\n\n?/gs, "")
            .replace(/<!--MIKA_FALLBACK_USED:.*?-->\n?/g, "");
          if (!chunk) continue;
        }

        // Smart Auto router resolved model notice
        if (chunk.includes("<!--MIKA_MODEL_USED:") || chunk.includes("event: model_used")) {
          const muMatch = chunk.match(/<!--MIKA_MODEL_USED:(.*?)-->/);
          if (muMatch) {
            try {
              activeRoutedModelRef.current = JSON.parse(muMatch[1]);
            } catch {}
          }
          chunk = chunk
            .replace(/event:\s*model_used\s*\ndata:\s*\{.*?\}\n\n?/gs, "")
            .replace(/<!--MIKA_MODEL_USED:.*?-->\n?/g, "");
          if (!chunk) continue;
        }

        // Structured Error metadata (1-line summary + raw details)
        if (chunk.includes("<!--MIKA_ERROR_META:") || chunk.includes("event: error_meta")) {
          const emMatch = chunk.match(/<!--MIKA_ERROR_META:(.*?)-->/);
          if (emMatch) {
            try {
              activeErrorMetaRef.current = JSON.parse(emMatch[1]);
              if (onRefreshModelHealth) onRefreshModelHealth();
            } catch {}
          }
          chunk = chunk
            .replace(/event:\s*error_meta\s*\ndata:\s*\{.*?\}\n\n?/gs, "")
            .replace(/<!--MIKA_ERROR_META:.*?-->\n?/g, "");
          if (!chunk) continue;
        }

        // Agentic Browser Automation Start Event
        if (chunk.includes("BROWSER_START") || (chunk.includes("agent_status") && chunk.includes('"browser_start"'))) {
          clearTimeout(warmUpTimer);
          setIsThinking(true);
          activeStatusTextRef.current = "Browsing the web...";
          setLoadingText("Browsing the web...");
          chunk = chunk
            .replace(/event:\s*agent_status\s*\ndata:\s*\{.*?\}\n\n?/gs, "")
            .replace(/<!--MIKA_AGENT_STATUS:BROWSER_START.*?-->\n?/g, "");
          if (!chunk) continue;
        }

        // Agentic Browser Step Payload
        if (chunk.includes("<!--MIKA_BROWSER_STEP:") || chunk.includes("browser_step")) {
          const stepMatches = chunk.matchAll(/<!--MIKA_BROWSER_STEP:(.*?)-->/g);
          for (const match of stepMatches) {
            try {
              const stepObj = JSON.parse(match[1]);
              const existingIdx = activeBrowserStepsRef.current.findIndex(s => s.step === stepObj.step);
              if (existingIdx >= 0) {
                activeBrowserStepsRef.current[existingIdx] = { ...activeBrowserStepsRef.current[existingIdx], ...stepObj };
              } else {
                activeBrowserStepsRef.current.push(stepObj);
              }
              if (stepObj.description) {
                activeStatusTextRef.current = stepObj.description;
                setLoadingText(stepObj.description);
              }
            } catch (err) {
              console.error("Failed to parse browser step JSON:", err);
            }
          }
          chunk = chunk
            .replace(/event:\s*browser_step\s*\ndata:\s*\{.*?\}\n\n?/gs, "")
            .replace(/<!--MIKA_BROWSER_STEP:.*?-->\n?/g, "");
          if (!chunk) continue;
        }

        // Agentic Media Generation Status Event
        if (chunk.includes("GENERATING_IMAGE") || (chunk.includes("generating_media") && chunk.includes('"image"'))) {
          clearTimeout(warmUpTimer);
          setIsThinking(true);
          activeStatusTextRef.current = "Creating image...";
          setLoadingText("Creating image...");
          chunk = chunk
            .replace(/event:\s*agent_status\s*\ndata:\s*\{.*?\}\n\n?/gs, "")
            .replace(/<!--MIKA_AGENT_STATUS:GENERATING_IMAGE.*?-->\n?/g, "");
          if (!chunk) continue;
        }
        if (chunk.includes("GENERATING_VIDEO") || (chunk.includes("generating_media") && chunk.includes('"video"'))) {
          clearTimeout(warmUpTimer);
          setIsThinking(true);
          activeStatusTextRef.current = "Creating video...";
          setLoadingText("Creating video...");
          chunk = chunk
            .replace(/event:\s*agent_status\s*\ndata:\s*\{.*?\}\n\n?/gs, "")
            .replace(/<!--MIKA_AGENT_STATUS:GENERATING_VIDEO.*?-->\n?/g, "");
          if (!chunk) continue;
        }

        // Agentic Media Result Payload
        if (chunk.includes("<!--MIKA_MEDIA_RESULT:") || chunk.includes("media_result")) {
          const mediaMatch = chunk.match(/<!--MIKA_MEDIA_RESULT:(.*?)-->/);
          if (mediaMatch) {
            try {
              activeMediaRef.current = JSON.parse(mediaMatch[1]);
            } catch (err) {
              console.error("Failed to parse media result JSON:", err);
            }
          }
          chunk = chunk
            .replace(/event:\s*media_result\s*\ndata:\s*\{.*?\}\n\n?/gs, "")
            .replace(/<!--MIKA_MEDIA_RESULT:.*?-->\n?/g, "");
          setIsThinking(false);
          setIsLoading(false);
          if (!chunk) continue;
        }

        // Real-Time Web Sources Payload
        if (chunk.includes("<!--MIKA_SOURCES:") || chunk.includes("event: sources")) {
          const sourcesMatch = chunk.match(/<!--MIKA_SOURCES:(.*?)-->/);
          if (sourcesMatch) {
            try {
              activeSourcesRef.current = JSON.parse(sourcesMatch[1]);
            } catch (err) {
              console.error("Failed to parse sources JSON:", err);
            }
          }
          chunk = chunk
            .replace(/event:\s*sources\s*\ndata:\s*\[.*?\]\n\n?/gs, "")
            .replace(/<!--MIKA_SOURCES:.*?-->\n?/g, "");
          if (!chunk) continue;
        }

        if (chunk.includes("searching_web") || chunk.includes("<!--MIKA_AGENT_STATUS:SEARCHING_WEB-->")) {
          setIsActivelySearching(true);
          hasSearchedRef.current = true;
          clearTimeout(warmUpTimer);
          setIsThinking(true);
          activeStatusTextRef.current = "Searching the web...";
          setLoadingText("Searching the web...");
          chunk = chunk
            .replace(/event:\s*agent_status\s*\ndata:\s*\{"action":\s*"searching_web"\}\n\n?/g, "")
            .replace("<!--MIKA_AGENT_STATUS:SEARCHING_WEB-->\n", "")
            .replace("<!--MIKA_AGENT_STATUS:SEARCHING_WEB-->", "");
          if (!chunk) continue;
        }
        // Keepalive comments
        if (chunk.includes("<!--MIKA_KEEPALIVE-->")) {
          chunk = chunk.replace(/<!--MIKA_KEEPALIVE-->\n?/g, "");
          if (!chunk) continue;
        }

        if (chunk.includes("<!--MIKA_STATUS:SYNTHESIZING-->")) {
          setIsActivelySearching(false);
          hasSearchedRef.current = true;
          activeStatusTextRef.current = "Synthesizing web results...";
          setLoadingText("Synthesizing web results...");
          chunk = chunk.replace("<!--MIKA_STATUS:SYNTHESIZING-->\n", "").replace("<!--MIKA_STATUS:SYNTHESIZING-->", "");
          if (!chunk) continue;
        }
        if (chunk.includes("<!--MIKA_STREAM_START-->")) {
          clearTimeout(warmUpTimer);
          setIsActivelySearching(false);
          activeStatusTextRef.current = "Thinking...";
          setLoadingText("Thinking...");
          chunk = chunk.replace("<!--MIKA_STREAM_START-->\n", "").replace("<!--MIKA_STREAM_START-->", "");
          if (!chunk) continue;
        }
        if (isFirstChunk) {
          clearTimeout(warmUpTimer);
          setIsThinking(false);
          setIsActivelySearching(false);
          isFirstChunk = false;
        }
        if (chunk.includes("[Error:") || chunk.trim().startsWith("Error:")) {
          clearTimeout(warmUpTimer);
          setIsThinking(false);
          setIsLoading(false);
          setIsActivelySearching(false);
        }
        fullResponse += chunk; 
        scopedUpdateMessages(prev => { 
          const msgs = prev || [];
          if (msgs.length === 0) return [{ 
            role: 'ai', 
            sender: 'ai', 
            content: chunk, 
            text: chunk, 
            statusText: activeStatusTextRef.current,
            sources: (activeSourcesRef.current && activeSourcesRef.current.length > 0) ? activeSourcesRef.current : [],
            browserSteps: (activeBrowserStepsRef.current && activeBrowserStepsRef.current.length > 0) ? [...activeBrowserStepsRef.current] : [],
            mediaType: activeMediaRef.current ? activeMediaRef.current.media_type : undefined,
            mediaUrl: activeMediaRef.current ? activeMediaRef.current.media_url : undefined,
            mediaPrompt: activeMediaRef.current ? activeMediaRef.current.prompt : undefined,
            mediaModel: activeMediaRef.current ? activeMediaRef.current.model : undefined,
            mediaRatio: activeMediaRef.current ? activeMediaRef.current.ratio : undefined,
            mediaDuration: activeMediaRef.current ? activeMediaRef.current.duration : undefined,
            webSearch: Boolean(hasSearchedRef.current || currentMode === 'research'),
            modelUsed: (activeMediaRef.current && activeMediaRef.current.model)
              || activeFallbackRef.current?.to_label
              || activeRoutedModelRef.current?.name
              || currentModelName,
            modelId: (activeMediaRef.current && activeMediaRef.current.model_id)
              || activeFallbackRef.current?.to_model
              || activeRoutedModelRef.current?.id
              || currentModelId,
            fallbackUsed: activeFallbackRef.current || undefined,
            routedModel: activeRoutedModelRef.current || undefined,
            errorMeta: activeErrorMetaRef.current || undefined,
            memoryMeta: activeMemoryMetaRef.current || undefined,
            toolCalls: (activeToolCallsRef.current && activeToolCallsRef.current.length > 0) ? [...activeToolCallsRef.current] : []
          }];
          const lastMsg = msgs[msgs.length - 1]; 
          const otherMsgs = msgs.slice(0, -1); 
          const newText = ((lastMsg && (lastMsg.content || lastMsg.text)) || "") + chunk;
          return [...otherMsgs, { 
            ...lastMsg, 
            role: 'ai', 
            sender: 'ai', 
            content: newText, 
            text: newText,
            statusText: activeStatusTextRef.current,
            sources: (activeSourcesRef.current && activeSourcesRef.current.length > 0) ? activeSourcesRef.current : (lastMsg?.sources || []),
            browserSteps: (activeBrowserStepsRef.current && activeBrowserStepsRef.current.length > 0) ? [...activeBrowserStepsRef.current] : (lastMsg?.browserSteps || []),
            mediaType: activeMediaRef.current ? activeMediaRef.current.media_type : lastMsg.mediaType,
            mediaUrl: activeMediaRef.current ? activeMediaRef.current.media_url : lastMsg.mediaUrl,
            mediaPrompt: activeMediaRef.current ? activeMediaRef.current.prompt : lastMsg.mediaPrompt,
            mediaModel: activeMediaRef.current ? activeMediaRef.current.model : lastMsg.mediaModel,
            mediaRatio: activeMediaRef.current ? activeMediaRef.current.ratio : lastMsg.mediaRatio,
            mediaDuration: activeMediaRef.current ? activeMediaRef.current.duration : lastMsg.mediaDuration,
            webSearch: Boolean(hasSearchedRef.current || lastMsg.webSearch || currentMode === 'research'),
            modelUsed: (activeMediaRef.current && activeMediaRef.current.model)
              || activeFallbackRef.current?.to_label
              || activeRoutedModelRef.current?.name
              || lastMsg.modelUsed
              || currentModelName,
            modelId: (activeMediaRef.current && activeMediaRef.current.model_id)
              || activeFallbackRef.current?.to_model
              || activeRoutedModelRef.current?.id
              || lastMsg.modelId
              || currentModelId,
            fallbackUsed: activeFallbackRef.current || lastMsg?.fallbackUsed,
            routedModel: activeRoutedModelRef.current || lastMsg?.routedModel,
            errorMeta: activeErrorMetaRef.current || lastMsg?.errorMeta,
            memoryMeta: activeMemoryMetaRef.current || lastMsg?.memoryMeta,
            toolCalls: (activeToolCallsRef.current && activeToolCallsRef.current.length > 0) ? [...activeToolCallsRef.current] : (lastMsg?.toolCalls || [])
          }]; 
        }); 
      }
      }
    } catch (streamErr) {
      if (streamErr?.name === 'AbortError' || signal?.aborted) {
        throw streamErr;
      }
      // If assistant content already arrived, close gracefully rather than showing a duplicate network error card
      if (fullResponse && fullResponse.trim().length > 0) {
        console.warn('Stream closed after assistant content was received:', streamErr);
      } else {
        throw streamErr;
      }
    }
    clearTimeout(warmUpTimer);

    // If router handed off to Live Browser, invoke runBrowserAgentForChat and return cleanly
    if (liveBrowserTriggerRef.current && typeof onTriggerLiveBrowser === 'function') {
      const tc = liveBrowserTriggerRef.current;
      await onTriggerLiveBrowser({
        goal: tc?.args?.goal || text,
        startUrl: tc?.args?.start_url || '',
        messageId: currentAiMsgId,
        originalPrompt: text,
        modelOverride,
        signal
      });
      return fullResponse;
    }

    if (fullResponse.trim() === "Error" || fullResponse.trim().startsWith("Error:") || fullResponse.includes("[Error:")) {
      console.error("Chat stream returned error from server:", fullResponse);
      if (onRefreshModelHealth) onRefreshModelHealth();
      setIsThinking(false);
      setIsLoading(false);
    }

    setIsActivelySearching(false);
    setIsThinking(false);
    setIsLoading(false); 

    // Auto-title conversation after the first reply arrives
    setChats(prevChats => (prevChats || []).map(c => {
      if (c.id === streamChatId) {
        const currentT = (c.title || "").toLowerCase().trim();
        const isGeneric = !c.title || currentT === 'new chat' || currentT === 'new conversation' || currentT === 'hi' || currentT === 'hello';
        if (isGeneric && fullResponse && fullResponse.length > 0) {
          const allMsgs = [...(c.messages || [])];
          const derivedTitle = deriveChatTitleFromMessages(allMsgs, text, fullResponse, currentMode);
          return { ...c, title: derivedTitle };
        }
      }
      return c;
    }));

    // Auto-Read Aloud on generation completion if enabled
    const isErrorResp = fullResponse.trim().startsWith("Error:") || fullResponse.includes("[Error:");
    const shouldAutoRead = Boolean(autoReadAloudEnabled || isVoiceModeActive || (fromVoice && isVoiceOpen));
    if (!isErrorResp && shouldAutoRead && typeof speakText === 'function') {
      if (typeof setVoiceTranscript === 'function') {
        setVoiceTranscript(fullResponse.substring(0, 100) + "...");
      }
      speakText(fullResponse, currentAiMsgId);
    }

    return fullResponse;
  }, [
    activeLlmId,
    activeLlmModel,
    apiKeys,
    activeChatId,
    autoReadAloudEnabled,
    deriveChatTitleFromMessages,
    isVoiceOpen,
    isVoiceModeActive,
    setChats,
    activeSkill,
    enabledTools,
    internetEnabled,
    onRefreshModelHealth,
    onTriggerLiveBrowser,
    setEstimatedDuration,
    setIsLoading,
    setIsThinking,
    setLoadingText,
    setVoiceTranscript,
    speakText,
    updateMessages
  ]);

  return { streamChatRequest, isActivelySearching };
}
