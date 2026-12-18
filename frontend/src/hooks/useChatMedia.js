import { useCallback } from 'react';
import { API_BASE_URL } from '../utils/apiConfig';
import { STYLE_PROMPTS, VIDEO_MODELS_REGISTRY, VIDEO_MODEL_ALIASES } from '../constants/models';
import {
  getModelCapabilities,
  isRatioOptionAllowed,
  isResolutionOptionAllowed,
  getClosestSupportedResolution,
  calculateResolutionDimensions
} from '../utils/modelCapabilities';

/**
 * Custom hook to handle dispatching and streaming for Image generation,
 * Video generation, and Deep Research.
 */
export default function useChatMedia({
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
  autoReadAloudEnabled = false,
  isVoiceModeActive = false,
  speakText,
  setVoiceTranscript
}) {
  const handleImageGeneration = useCallback(async ({
    text,
    currentRatio = 'Square',
    currentImage = null,
    signal
  }) => {
    let promptToSend = text;
    if (imageStyle && imageStyle !== 'Auto' && STYLE_PROMPTS[imageStyle]) {
      promptToSend += STYLE_PROMPTS[imageStyle];
    }

    const numericSeed = (seed === '' || isNaN(seed)) ? -1 : parseInt(seed, 10);
    const modelToUseId = activeModel?.id || activeModelId || 'sd-1-5';

    const modelCaps = getModelCapabilities(activeModel);
    let enforcedRatio = currentRatio;
    if (!isRatioOptionAllowed(enforcedRatio, modelCaps)) {
      enforcedRatio = modelCaps.allowedRatios[0] || 'Square';
    }
    let enforcedRes = outputResolution;
    if (!isResolutionOptionAllowed(enforcedRes, modelCaps)) {
      enforcedRes = getClosestSupportedResolution(enforcedRes, modelCaps.allowedResolutions);
    }
    const enforcedSteps = Math.min(Math.max(modelCaps.minSteps || 1, customSteps), modelCaps.maxSteps);
    const calculatedDims = calculateResolutionDimensions(enforcedRatio, enforcedRes);

    const payload = { 
      prompt: promptToSend, 
      negative_prompt: (modelCaps.maxSteps <= 4 && activeStepProfile?.type === 'Turbo') ? null : (negativePrompt ? negativePrompt.trim() : null),
      ratio: enforcedRatio, 
      width: calculatedDims.width,
      height: calculatedDims.height,
      resolution: enforcedRes,
      image: currentImage, 
      init_image: currentImage,
      base_image: currentImage,
      custom_steps: enforcedSteps,
      style: imageStyle,
      seed: numericSeed,
      lora_path: (activeLoraId && activeLoraId !== 'none') ? activeLoraId : null,
      lora_scale: loraScale,
      model_id: modelToUseId
    };

    setProgress(0);
    const estTime = enforcedSteps * 5;
    setEstimatedDuration(estTime); 
    setLoadingText(`Generating Art (0/${enforcedSteps} Steps • 0%)...`);
    
    const response = await fetch(`${API_BASE_URL}/generate-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });
    const data = await response.json(); 
    if (data.image) { 
      setProgress(100);
      setLoadingText("Generation Complete! (100%)");
      setTimeout(() => { 
        updateMessages(prev => [...prev, { 
          role: 'image', 
          content: data.image, 
          prompt: text, 
          style: imageStyle, 
          steps: customSteps, 
          ratio: currentRatio,
          resolution: data.resolution || outputResolution,
          seed: data.seed !== undefined ? data.seed : numericSeed,
          lora: (activeLoraId && activeLoraId !== 'none') ? activeLoraId : null,
          model: data.model_name || activeModel?.name || 'Stable Diffusion v1.5',
          mode: data.mode || (currentImage ? 'img2img' : 'image'),
          strength: data.strength,
          init_image: currentImage
        }]); 
        setIsLoading(false); 
        setIsThinking(false);
        setProgress(0);

        // Auto-title image chat
        setChats(prevChats => (prevChats || []).map(c => {
          if (c.id === activeChatId) {
            const currentT = (c.title || "").toLowerCase().trim();
            if (!c.title || currentT === 'new chat' || currentT === 'new conversation' || currentT === 'hi') {
              return { ...c, title: deriveChatTitleFromMessages(c.messages, text, '', 'image') };
            }
          }
          return c;
        }));
      }, 1000); 
    } else {
      throw new Error(data.error || "Failed");
    }
  }, [
    activeChatId,
    activeLoraId,
    activeModel,
    activeModelId,
    activeStepProfile,
    customSteps,
    deriveChatTitleFromMessages,
    imageStyle,
    loraScale,
    negativePrompt,
    outputResolution,
    seed,
    setChats,
    setEstimatedDuration,
    setIsLoading,
    setIsThinking,
    setLoadingText,
    setProgress,
    updateMessages
  ]);

  const handleVideoGeneration = useCallback(async ({
    text,
    currentImage = null,
    firstFrameImage = null,
    lastFrameImage = null,
    signal
  }) => {
    const frame1 = firstFrameImage || currentImage;
    const frame2 = lastFrameImage || null;
    const canonicalVideoId = VIDEO_MODEL_ALIASES[selectedVideoModel] || selectedVideoModel;
    const selectedVideoObj = VIDEO_MODELS_REGISTRY.find(m => m.id === canonicalVideoId);
    const isSelectedGpuLocked = Boolean(
      selectedVideoObj &&
      !(selectedVideoObj.isCloud || selectedVideoObj.is_cloud) &&
      (selectedVideoObj.requiresGpu || selectedVideoObj.requires_gpu) &&
      !hasGpu
    );
    const cloudVideoFallback = VIDEO_MODELS_REGISTRY.find(m => m.isCloud || m.is_cloud);
    const effectiveVideoModel = isSelectedGpuLocked && cloudVideoFallback
      ? cloudVideoFallback.id
      : (canonicalVideoId || (!hasGpu && cloudVideoFallback ? cloudVideoFallback.id : 'ltx-video'));

    const payload = {
      prompt: text,
      image: frame1,
      first_frame_image: frame1,
      last_frame_image: frame2,
      duration: videoDuration,
      video_duration: videoDuration,
      video_duration_seconds: parseInt(String(videoDuration).replace(/\D/g, ''), 10) || 4,
      video_aspect_ratio: videoAspectRatio,
      video_resolution: videoResolution,
      video_model: effectiveVideoModel,
      api_keys: apiKeys || {}
    };

    setProgress(0);
    const estTime = (customSteps || 25) * 15; 
    setEstimatedDuration(estTime); 
    setLoadingText(`Creating Video (0/${customSteps || 25} Steps • 0%)...`);
    
    const response = await fetch(`${API_BASE_URL}/generate-video`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });
    const data = await response.json(); 
    if (data.video) { 
      setProgress(100);
      setLoadingText("Video Complete! (100%)");
      setTimeout(() => { 
        updateMessages(prev => [...prev, { 
          role: 'video', 
          content: data.video, 
          prompt: text,
          first_frame_image: frame1,
          last_frame_image: frame2,
          mode: data.mode || (frame1 ? 'image-to-video' : 'text-to-video')
        }]); 
        setIsLoading(false); 
        setIsThinking(false);
        setProgress(0);

        // Auto-title video chat
        setChats(prevChats => (prevChats || []).map(c => {
          if (c.id === activeChatId) {
            const currentT = (c.title || "").toLowerCase().trim();
            if (!c.title || currentT === 'new chat' || currentT === 'new conversation' || currentT === 'hi') {
              return { ...c, title: deriveChatTitleFromMessages(c.messages, text, '', 'video') };
            }
          }
          return c;
        }));
      }, 1000); 
    } else {
      throw new Error(data.error || "Video Failed");
    }
  }, [
    activeChatId,
    apiKeys,
    customSteps,
    deriveChatTitleFromMessages,
    hasGpu,
    selectedVideoModel,
    setChats,
    setEstimatedDuration,
    setIsLoading,
    setIsThinking,
    setLoadingText,
    setProgress,
    updateMessages,
    videoAspectRatio,
    videoDuration,
    videoResolution
  ]);

  const handleMusicGeneration = useCallback(async ({
    text,
    signal
  }) => {
    const parsedDuration = parseInt(String(musicDuration).replace(/\D/g, ''), 10) || 10;
    const payload = {
      prompt: text,
      model_id: musicModelId || 'musicgen-small',
      duration_sec: parsedDuration,
      temperature: musicTemperature,
      guidance_scale: musicGuidanceScale,
      api_keys: apiKeys || {}
    };

    setProgress(0);
    setEstimatedDuration(Math.max(5, parsedDuration));
    setLoadingText(`Composing Music (${parsedDuration}s)...`);

    const response = await fetch(`${API_BASE_URL}/api/music/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });

    let data = {};
    try { data = await response.json(); } catch (_) {}
    if (response.ok && data.audio) {
      setProgress(100);
      setLoadingText("Music Complete! (100%)");
      setTimeout(() => {
        updateMessages(prev => [...prev, {
          role: 'music',
          content: data.audio,
          prompt: text,
          model: data.model_name || data.model || 'MusicGen',
          modelId: data.model,
          duration: data.duration,
          mode: 'music'
        }]);
        setIsLoading(false);
        setIsThinking(false);
        setProgress(0);

        setChats(prevChats => (prevChats || []).map(c => {
          if (c.id === activeChatId) {
            const currentT = (c.title || "").toLowerCase().trim();
            if (!c.title || currentT === 'new chat' || currentT === 'new conversation' || currentT === 'hi') {
              return { ...c, title: deriveChatTitleFromMessages(c.messages, text, '', 'music') };
            }
          }
          return c;
        }));
      }, 500);
    } else {
      throw new Error(data.error || `Music generation failed (${response.status})`);
    }
  }, [
    activeChatId,
    apiKeys,
    deriveChatTitleFromMessages,
    musicDuration,
    musicGuidanceScale,
    musicModelId,
    musicTemperature,
    setChats,
    setEstimatedDuration,
    setIsLoading,
    setIsThinking,
    setLoadingText,
    setProgress,
    updateMessages
  ]);

  const handleResearchRequest = useCallback(async ({
    text,
    historyToUse = [],
    fromVoice = false,
    signal
  }) => {
    setEstimatedDuration(6);
    setLoadingText("Conducting Deep Research...");
    const customInstructions = localStorage.getItem('mika_custom_instructions') || '';
    const userContext = localStorage.getItem('mika_user_context') || '';
    const responseStyle = localStorage.getItem('mika_response_style') || '';
    const rawTemp = parseFloat(localStorage.getItem('mika_temperature') || '0.7');
    const temperature = isNaN(rawTemp) ? 0.7 : Math.min(2.0, Math.max(0.0, rawTemp));

    const researchPayload = { 
      query: text, 
      message: text, 
      mode: 'research', 
      history: historyToUse,
      model: activeLlmId,
      modelId: activeLlmId,
      provider: activeLlmModel?.providerKey || undefined,
      api_keys: apiKeys,
      custom_instructions: customInstructions,
      system_prompt: customInstructions,
      user_context: userContext,
      response_style: responseStyle,
      temperature: temperature
    };
    const response = await fetch(`${API_BASE_URL}/research`, { 
      method: 'POST', 
      headers: { 'Content-Type': 'application/json' }, 
      body: JSON.stringify(researchPayload), 
      signal 
    });

    if (!response.ok) {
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
      console.error("Deep Research request failed:", response.status, errText);
      throw new Error(errText);
    }

    const researchModelName = activeLlmModel ? `${activeLlmModel.name} (Research)` : 'Deep Research';
    const currentModelId = activeLlmId || 'phi-4';

    const reader = response.body.getReader(); 
    const decoder = new TextDecoder();
    const currentAiMsgId = `ai-research-${Date.now()}`;
    updateMessages(prev => [...prev, { 
      id: currentAiMsgId,
      role: 'ai', 
      sender: 'ai', 
      content: '', 
      text: '', 
      modelUsed: researchModelName,
      modelId: currentModelId 
    }]); 

    let fullResponse = ""; 
    let isFirstChunk = true;
    while (true) { 
      const { done, value } = await reader.read(); 
      if (done) break; 
      const chunk = decoder.decode(value, { stream: true }); 
      if (chunk) {
        if (isFirstChunk) {
          setIsThinking(false);
          isFirstChunk = false;
        }
        fullResponse += chunk; 
        updateMessages(prev => { 
          const msgs = prev || [];
          if (msgs.length === 0) return [{ 
            role: 'ai', 
            sender: 'ai', 
            content: chunk, 
            text: chunk, 
            modelUsed: researchModelName,
            modelId: currentModelId 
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
            modelUsed: lastMsg.modelUsed || researchModelName,
            modelId: lastMsg.modelId || currentModelId 
          }]; 
        }); 
      }
    }

    if (fullResponse.trim() === "Error") {
      console.error("Research stream returned generic 'Error' response from server");
      const errorMsg = "Deep Research encountered an unexpected error on the backend. Please check server logs.";
      updateMessages(prev => {
        const msgs = prev || [];
        if (msgs.length === 0) return [{ role: 'ai', content: `Error: ${errorMsg}`, modelUsed: researchModelName, modelId: currentModelId }];
        const otherMsgs = msgs.slice(0, -1);
        return [...otherMsgs, { role: 'ai', content: `Error: ${errorMsg}`, modelUsed: researchModelName, modelId: currentModelId }];
      });
    }

    setIsThinking(false);
    setIsLoading(false); 

    // Auto-title the research conversation after the first reply arrives
    setChats(prevChats => (prevChats || []).map(c => {
      if (c.id === activeChatId) {
        const currentT = (c.title || "").toLowerCase().trim();
        const isGeneric = !c.title || currentT === 'new chat' || currentT === 'new conversation' || currentT === 'hi' || currentT === 'hello';
        if (isGeneric && fullResponse && fullResponse.length > 0) {
          const allMsgs = [...(c.messages || [])];
          const derivedTitle = deriveChatTitleFromMessages(allMsgs, text, fullResponse, 'research');
          return { ...c, title: derivedTitle };
        }
      }
      return c;
    }));

    // Auto-Read Aloud on Deep Research completion if enabled
    const isErrorResp = fullResponse.trim() === "Error" || fullResponse.trim().startsWith("Error:");
    const shouldAutoRead = Boolean(autoReadAloudEnabled || isVoiceModeActive || (fromVoice && isVoiceOpen));
    if (!isErrorResp && shouldAutoRead && typeof speakText === 'function') {
      if (typeof setVoiceTranscript === 'function') setVoiceTranscript(fullResponse.substring(0, 100) + "...");
      speakText(fullResponse, currentAiMsgId);
    }

    return fullResponse;
  }, [
    activeChatId,
    activeLlmId,
    activeLlmModel,
    apiKeys,
    autoReadAloudEnabled,
    deriveChatTitleFromMessages,
    isVoiceOpen,
    isVoiceModeActive,
    setChats,
    setEstimatedDuration,
    setIsLoading,
    setIsThinking,
    setLoadingText,
    setVoiceTranscript,
    speakText,
    updateMessages
  ]);

  return {
    handleImageGeneration,
    handleVideoGeneration,
    handleMusicGeneration,
    handleResearchRequest
  };
}
