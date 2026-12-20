import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import logo from '../../assets/logo.png';
import {
  Check,
  Copy,
  Edit2,
  Download,
  FileText,
  Globe,
  Square,
  Play,
  Film,
  X
} from 'lucide-react';
import ThinkingIndicator from './ThinkingIndicator';
import { formatCleanApiError } from '../../utils/errorFormatter';
import { parseThinkContent, extractDomain, cleanTextForSpeech, normalizeLatexDelimiters } from './bubble/messageParsers';
import MessageStatusBanners from './bubble/MessageStatusBanners';
import MessageErrorCard from './bubble/MessageErrorCard';
import MessageActionBar from './bubble/MessageActionBar';
import { normalizeArtifactLanguage, extractArtifactTitle } from '../artifacts/artifactDetector';
import InlineToolCard, { parseToolCards } from './InlineToolCard';
import ThinkingAccordion from './ThinkingAccordion';
import SourcesPill from './SourcesPill';

export { parseThinkContent, extractDomain, cleanTextForSpeech };

function CodeBlock({ children, codeClass, rawCode, artifactType, onOpenArtifact, ...props }) {
  const [copied, setCopied] = useState(false);
  const langMatch = /language-([^\s]+)/.exec(codeClass || '');
  const langLabel = langMatch ? langMatch[1] : (artifactType || 'text');

  const handleCopy = () => {
    const text = rawCode.replace(/\n$/, '');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }).catch(() => {});
    }
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-[var(--mika-border)] bg-gray-900 dark:bg-[#0d1117] max-w-full">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-gray-800/90 border-b border-gray-800 text-[11px] text-gray-300">
        <span className="uppercase tracking-wider font-mono text-[10px] text-gray-400 truncate">
          {langLabel}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {artifactType && onOpenArtifact && (
            <button
              type="button"
              onClick={() => onOpenArtifact({
                type: artifactType,
                title: extractArtifactTitle(rawCode, artifactType),
                code: rawCode.replace(/\n$/, ''),
              })}
              className="px-2 py-0.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 font-medium transition-colors cursor-pointer"
            >
              {artifactType === 'python' ? 'Run in Sandbox' : 'Open in Canvas'}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white font-medium transition-colors cursor-pointer"
            title="Copy code"
          >
            {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
      <pre className="overflow-x-auto max-w-full p-3.5 text-gray-100 text-[13px] font-mono leading-relaxed" {...props}>
        {children}
      </pre>
    </div>
  );
}

export default function MessageBubble({
  msg,
  index,
  isLoading = false,
  loadingText = '',
  currentWallpaper = '',
  activeLlmModel,
  openEditModal,
  regenerateResponse,
  handleEnableWebSearchAndRetry,
  setSettingsTab,
  setIsSettingsOpen,
  copiedMessageIndex,
  copyMessageText,
  isLastMessage = false,
  isSpeaking = false,
  speakingMessageId = null,
  speakMessage,
  stopSpeaking,
  userAvatar = null,
  userName = '',
  onSwitchModelAndRetry = null,
  onOpenArtifact = null,
  onOpenStudio = null
}) {
  const isUser = msg.role === 'user' || msg.sender === 'user';
  const { cards: toolCards, cleanedText: textWithoutToolCards } = useMemo(
    () => parseToolCards(msg.content || msg.text || ''),
    [msg.content, msg.text]
  );
  const messageText = textWithoutToolCards
    .replace(/<!--MIKA_(?:STATUS:[\s\S]*?|STREAM_START)-->\n?/g, '')
    .replace(/^\s+/, '');

  const parsedThink = useMemo(() => {
    if (isUser) {
      return { hasThink: false, thinking: '', answer: messageText, isClosed: true };
    }
    return parseThinkContent(messageText);
  }, [isUser, messageText]);

  const isThinkingStreaming = !isUser && parsedThink.hasThink && !parsedThink.isClosed && isLoading && isLastMessage;

  const isErrorMessage = !isUser && (
    Boolean(msg.isError) ||
    messageText.trim().startsWith("Error:") ||
    messageText.trim().startsWith("❌") ||
    /^Error\s*(\([0-9/]+\)|[0-9]+|:)/i.test(messageText.trim()) ||
    messageText.includes("API_KEY_INVALID") ||
    messageText.includes("API key not valid") ||
    messageText.includes("API Key invalid") ||
    messageText.includes("API key is required")
  );

  const cleanError = useMemo(() => {
    if (!isErrorMessage) return null;
    return formatCleanApiError(
      messageText,
      msg.modelUsed || msg.model || activeLlmModel?.name || 'Cloud model',
      msg.errorMeta || null
    );
  }, [isErrorMessage, messageText, msg.modelUsed, msg.model, msg.errorMeta, activeLlmModel?.name]);

  // Local state for tracking speech playback when operating per-message
  const [localIsSpeaking, setLocalIsSpeaking] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState(null);
  const [lightboxVideo, setLightboxVideo] = useState(null);
  const activeUtteranceRef = useRef(null);

  useEffect(() => {
    if (!lightboxMedia && !lightboxVideo) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setLightboxMedia(null);
        setLightboxVideo(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxMedia, lightboxVideo]);

  // Check if this specific message is currently speaking (via local state or parent TTS hook)
  const isThisMessageSpeaking = localIsSpeaking || (isSpeaking && (
    speakingMessageId === msg.id ||
    speakingMessageId === index ||
    speakingMessageId === `ai-${index}`
  ));

  const effectiveAvatar = userAvatar || (() => {
    try {
      return localStorage.getItem('mika_user_avatar') || localStorage.getItem('mika_avatar') || null;
    } catch {
      return null;
    }
  })();

  const effectiveName = userName || (() => {
    try {
      return localStorage.getItem('mika_username') || 'User';
    } catch {
      return 'User';
    }
  })();

  // Auto-reset local state when speech ends or parent stops speaking
  useEffect(() => {
    if (!isSpeaking && localIsSpeaking && (!window.speechSynthesis || !window.speechSynthesis.speaking)) {
      setLocalIsSpeaking(false);
    }
  }, [isSpeaking, localIsSpeaking]);

  // Cleanup on unmount: stop active synthesis if this message unmounts while speaking
  useEffect(() => {
    return () => {
      if (localIsSpeaking && typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, [localIsSpeaking]);

  // Read Aloud / Stop Handler
  const handleReadAloud = useCallback(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;

    // 1. If this message is already playing, stop/cancel speech synthesis
    if (isThisMessageSpeaking || (window.speechSynthesis.speaking && localIsSpeaking)) {
      window.speechSynthesis.cancel();
      setLocalIsSpeaking(false);
      activeUtteranceRef.current = null;
      if (typeof stopSpeaking === 'function') {
        stopSpeaking();
      }
      return;
    }

    // 2. Stop any other audio that may already be playing
    window.speechSynthesis.cancel();
    if (typeof stopSpeaking === 'function') {
      stopSpeaking();
    }

    // 3. Clean text: completely remove code blocks & strip markdown formatting
    const rawContent = msg.content || msg.text || '';
    const textToSpeak = cleanTextForSpeech(rawContent);
    if (!textToSpeak) return;

    // 4. Delegate to parent hook if available
    if (typeof speakMessage === 'function') {
      speakMessage(rawContent, msg.id || index);
      setLocalIsSpeaking(true);
      return;
    }

    // 5. Standalone SpeechSynthesis fallback
    try {
      const utterance = new SpeechSynthesisUtterance(textToSpeak);
      activeUtteranceRef.current = utterance;

      // Fetch user's selected Voice URI, Pitch, and Speed Rate from localStorage
      const speed = parseFloat(localStorage.getItem('mika_voice_speed') || '1.0');
      const pitch = parseFloat(localStorage.getItem('mika_voice_pitch') || '1.0');
      if (!isNaN(speed)) utterance.rate = Math.max(0.2, Math.min(2.0, speed));
      if (!isNaN(pitch)) utterance.pitch = Math.max(0.2, Math.min(2.0, pitch));

      const voiceUri = localStorage.getItem('mika_voice_uri');
      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      if (voiceUri && voices && voices.length > 0) {
        const matchedVoice = voices.find(v => v.voiceURI === voiceUri || v.name === voiceUri);
        if (matchedVoice) utterance.voice = matchedVoice;
      }

      utterance.onstart = () => {
        setLocalIsSpeaking(true);
      };

      utterance.onend = () => {
        setLocalIsSpeaking(false);
        activeUtteranceRef.current = null;
      };

      utterance.onerror = (e) => {
        if (e.error !== 'interrupted' && e.error !== 'canceled') {
          console.warn("TTS utterance notice:", e.error);
        }
        setLocalIsSpeaking(false);
        activeUtteranceRef.current = null;
      };

      setLocalIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.error("Failed to read message aloud:", err);
      setLocalIsSpeaking(false);
      activeUtteranceRef.current = null;
    }
  }, [isThisMessageSpeaking, localIsSpeaking, msg, index, speakMessage, stopSpeaking]);

  const isPendingAssistant = !isUser && isLoading && isLastMessage;
  // Avoid rendering an empty AI bubble placeholder unless it is the active streaming turn,
  // which renders its own single avatar + thinking indicator inside the bubble.
  if (!isUser && messageText.length === 0 && !msg.image && !msg.file && !msg.actionRequired && !msg.mediaUrl && !isPendingAssistant) {
    return null;
  }

  const isActiveAssistant = !isUser && isLoading && isLastMessage && !isErrorMessage;

  const isCompletedAI = (msg.sender === 'ai' || msg.role === 'ai' || msg.role === 'assistant') &&
    (Boolean(messageText) || Boolean(msg.mediaUrl)) &&
    (!isLoading || !isLastMessage) &&
    msg.role !== 'image' &&
    msg.role !== 'video' &&
    msg.role !== 'music' &&
    msg.actionRequired !== 'enable_web_search' &&
    !isErrorMessage;

  return (
    <div className={`w-full flex gap-3 items-start group/msg ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && !isErrorMessage && (
        <div className={`w-7 h-7 rounded-lg border shadow-xs overflow-hidden flex-shrink-0 min-w-[28px] min-h-[28px] mt-0.5 flex items-center justify-center transition-shadow ${
          currentWallpaper ? 'bg-white/90 dark:bg-black/40 border-gray-200/80 dark:border-white/15 backdrop-blur-sm' : 'bg-white dark:bg-[#161b22] border-gray-100 dark:border-[#2a3038]'
        } ${isActiveAssistant ? 'ring-2 ring-emerald-400/50 dark:ring-emerald-400/35 animate-pulse' : ''}`}>
          <img src={logo} alt="Mika AI" className="w-full h-full object-cover flex-shrink-0" />
        </div>
      )}
      <div className={`flex flex-col ${isUser ? 'max-w-[78%] items-end' : 'flex-1 min-w-0 max-w-full items-start'}`}>
        {isErrorMessage ? (
          <MessageErrorCard
            msg={msg}
            index={index}
            messageText={messageText}
            cleanError={cleanError}
            activeLlmModel={activeLlmModel}
            isLoading={isLoading}
            regenerateResponse={regenerateResponse}
            setSettingsTab={setSettingsTab}
            setIsSettingsOpen={setIsSettingsOpen}
            onSwitchModelAndRetry={onSwitchModelAndRetry}
          />
        ) : (
          <div className={`relative min-w-0 max-w-full overflow-x-hidden px-4 py-2.5 rounded-2xl text-[14.5px] leading-relaxed shadow-xs group transition-colors duration-200 ${
            isUser 
              ? (currentWallpaper 
                  ? 'bg-emerald-600/90 dark:bg-emerald-600/85 backdrop-blur-md text-white border border-emerald-400/30 rounded-tr-sm shadow-md' 
                  : 'bg-[#e6f4ea] dark:bg-emerald-950/40 dark:border dark:border-emerald-800/40 text-gray-900 dark:text-[#e6edf3] rounded-tr-sm') 
              : (currentWallpaper 
                  ? 'bg-white/90 dark:bg-black/40 backdrop-blur-md text-gray-800 dark:text-[#e6edf3] border border-gray-200/80 dark:border-white/15 rounded-tl-sm shadow-md' 
                  : 'bg-white dark:bg-[#161b22] border border-gray-100 dark:border-[#2a3038] text-gray-800 dark:text-[#e6edf3] rounded-tl-sm')
          }`}>
            {isUser && !isLoading && openEditModal && (
              <button
                type="button"
                onClick={() => openEditModal(msg, index)}
                className={`opacity-0 group-hover:opacity-100 transition-opacity absolute -top-2.5 right-2 p-1 rounded-full border shadow-xs cursor-pointer z-10 ${
                  currentWallpaper 
                    ? 'bg-white/90 dark:bg-gray-800 border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-700' 
                    : 'bg-white dark:bg-gray-800 border-gray-200/90 dark:border-gray-700 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700'
                }`}
                title="Edit message"
              >
                <Edit2 size={11} />
              </button>
            )}
            {msg.file && (
              <div className="mb-2 flex items-center gap-2 p-2 bg-orange-50 border border-orange-100 rounded-lg text-orange-700">
                <FileText size={16} />
                <span className="text-xs font-semibold">{msg.file.name || "Document.pdf"}</span>
              </div>
            )}
            {Array.isArray(msg.media_attachments) && msg.media_attachments.length > 0 && (
              <div className="mb-2 flex items-center gap-2 flex-wrap">
                {msg.media_attachments.map((att, attIdx) => {
                  const isVid = att.type === 'video';
                  const src = isVid ? att.thumbnailDataUrl : att.dataUrl;
                  return isVid ? (
                    <button
                      key={att.id || attIdx}
                      type="button"
                      onClick={() => {
                        const vidUrl = att.previewUrl || att.videoUrl || '';
                        if (vidUrl) {
                          setLightboxVideo({
                            url: vidUrl,
                            name: att.name || 'Attached video',
                            duration: att.durationLabel || ''
                          });
                        }
                      }}
                      className="relative w-32 h-24 rounded-xl overflow-hidden border border-black/15 dark:border-white/15 bg-slate-900 shadow-xs shrink-0 cursor-pointer group/vid focus:outline-none text-left"
                      title={att.previewUrl ? `Play ${att.name || 'video'}` : (att.name || 'Attached video')}
                    >
                      {src ? (
                        <img src={src} alt={att.name || 'Video preview'} className="w-full h-full object-cover opacity-90 group-hover/vid:opacity-100 transition-opacity" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Film size={20} className="text-slate-400" />
                        </div>
                      )}
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span className="w-7 h-7 rounded-full bg-black/70 group-hover/vid:bg-emerald-600/90 text-white flex items-center justify-center transition-colors shadow-sm">
                          <Play size={12} className="ml-0.5 fill-current" />
                        </span>
                      </div>
                      <div className="absolute bottom-1 inset-x-1 flex items-center justify-between gap-1 px-1.5 py-0.5 rounded bg-black/70 text-[10px] text-white">
                        <span className="truncate">{att.name || 'Video'}</span>
                        {att.durationLabel && <span className="shrink-0 font-semibold">{att.durationLabel}</span>}
                      </div>
                    </button>
                  ) : (
                    <button
                      key={att.id || attIdx}
                      type="button"
                      onClick={() => setLightboxMedia({ src, name: att.name })}
                      className="rounded-xl overflow-hidden border border-black/15 dark:border-white/15 shadow-xs max-w-[180px] max-h-[140px] cursor-zoom-in block focus:outline-none"
                      title={`View ${att.name || 'image'}`}
                    >
                      <img src={src} className="w-full h-full max-h-[140px] object-cover hover:opacity-95 transition-opacity" alt={att.name || 'Attached image'} />
                    </button>
                  );
                })}
              </div>
            )}
            {msg.mode === 'video' && (msg.first_frame || msg.last_frame) ? (
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                {msg.first_frame && (
                  <div className="rounded-lg overflow-hidden border border-emerald-300 dark:border-emerald-600 shadow-xs max-w-[140px] relative">
                    <img src={msg.first_frame} className="w-full h-24 object-cover" alt="First Frame" />
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-black/70 text-emerald-400">
                      1st Frame
                    </span>
                  </div>
                )}
                {msg.last_frame && (
                  <div className="rounded-lg overflow-hidden border border-gray-300 dark:border-gray-600 shadow-xs max-w-[140px] relative">
                    <img src={msg.last_frame} className="w-full h-24 object-cover" alt="Last Frame" />
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-black/70 text-gray-200">
                      Last Frame
                    </span>
                  </div>
                )}
              </div>
            ) : msg.image ? (
              <button
                type="button"
                onClick={() => setLightboxMedia({ src: msg.image, name: 'Attached image' })}
                className="mb-2 rounded-xl overflow-hidden border border-green-200 dark:border-emerald-800 shadow-sm max-w-[200px] cursor-zoom-in block focus:outline-none"
              >
                <img src={msg.image} className="w-full h-full object-cover" alt="User Upload" />
              </button>
            ) : null}
            {lightboxMedia && typeof document !== 'undefined' && createPortal(
              <div
                className="fixed inset-0 z-[9999] bg-black/85 flex items-center justify-center p-4"
                onClick={() => setLightboxMedia(null)}
              >
                <div
                  className="relative max-w-[90vw] max-h-[88vh] flex flex-col items-center gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => setLightboxMedia(null)}
                    className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-white dark:bg-[#1a1f27] text-slate-900 dark:text-white shadow-lg flex items-center justify-center cursor-pointer"
                    title="Close preview (Esc)"
                  >
                    <X size={16} />
                  </button>
                  <img
                    src={lightboxMedia.src}
                    alt={lightboxMedia.name || 'Preview'}
                    className="max-w-[88vw] max-h-[82vh] rounded-2xl object-contain shadow-2xl border border-white/15"
                  />
                  {lightboxMedia.name && (
                    <span className="text-xs text-slate-300 font-medium">{lightboxMedia.name}</span>
                  )}
                </div>
              </div>,
              document.body
            )}
            {lightboxVideo && typeof document !== 'undefined' && createPortal(
              <div
                className="fixed inset-0 z-[9999] bg-black/85 flex items-center justify-center p-4"
                onClick={() => setLightboxVideo(null)}
              >
                <div
                  className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-[#2a3038] rounded-2xl shadow-2xl overflow-hidden max-w-[92vw] flex flex-col"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#2a3038] flex items-center justify-between gap-4 bg-white dark:bg-[#1a1f27]">
                    <div className="flex items-center gap-2 min-w-0">
                      <Film size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="text-xs font-semibold text-slate-900 dark:text-[#e6edf3] truncate max-w-[60vw]">
                        {lightboxVideo.name}
                      </span>
                      {lightboxVideo.duration && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-[#232a33] text-slate-600 dark:text-slate-300 shrink-0">
                          {lightboxVideo.duration}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setLightboxVideo(null)}
                      className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#232a33] transition-colors cursor-pointer shrink-0"
                      title="Close video player (Esc)"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <div className="p-2 bg-black flex items-center justify-center">
                    <video
                      src={lightboxVideo.url}
                      controls
                      autoPlay
                      playsInline
                      className="max-h-[80vh] max-w-[90vw] rounded-xl bg-black"
                    />
                  </div>
                </div>
              </div>,
              document.body
            )}
            {msg.role === 'image' ? (
              <div className="space-y-2"> 
                <img src={msg.content} alt="AI Art" className="rounded-xl w-full shadow-md border border-gray-100" /> 
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {msg.resolution && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200/60">
                        {msg.resolution.split(' ')[0]}
                      </span>
                    )}
                    {msg.ratio && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-gray-100 text-gray-600">
                        {msg.ratio}
                      </span>
                    )}
                    {msg.model && (
                      <span className="text-[10px] text-gray-400 font-medium truncate max-w-[140px]" title={msg.model}>
                        {msg.model}
                      </span>
                    )}
                  </div>
                  <a
                    href={msg.content}
                    download={`mika-image-${Date.now()}.png`}
                    target="_blank"
                    rel="noreferrer"
                    className="p-1.5 bg-white dark:bg-gray-800 rounded-full shadow hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 border border-gray-100 dark:border-gray-700 transition-colors"
                    title="Download Image"
                  >
                    <Download size={14} />
                  </a>
                </div> 
              </div>
            ) : msg.role === 'music' ? (
              <div className="space-y-2">
                <audio controls src={msg.content} className="w-full">
                  Your browser does not support the audio element.
                </audio>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] text-gray-400 italic">{msg.model || 'MusicGen'}</span>
                    {msg.duration && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                        {msg.duration}s
                      </span>
                    )}
                  </div>
                  <a
                    href={msg.content}
                    download={`mika-music-${Date.now()}.wav`}
                    target="_blank"
                    rel="noreferrer"
                    className="p-1.5 bg-white dark:bg-gray-800 rounded-full shadow hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 border border-gray-100 dark:border-gray-700"
                    title="Download Audio"
                  >
                    <Download size={14} />
                  </a>
                </div>
              </div>
            ) : msg.role === 'video' ? (
              <div className="space-y-2"> 
                {/\.(mp4|webm)(\?|$)/i.test(String(msg.content || '')) ? (
                  <video
                    src={msg.content}
                    controls
                    playsInline
                    className="rounded-xl w-full shadow-md border border-gray-200 dark:border-gray-700 bg-black"
                  >
                    Your browser does not support the video element.
                  </video>
                ) : (
                  <img src={msg.content} alt="AI Video" className="rounded-xl w-full shadow-md border border-gray-200" />
                )}
                <div className="flex items-center justify-between"> 
                  <span className="text-[10px] text-gray-400 italic">Mika AI Video</span> 
                  <a
                    href={msg.content}
                    download={`mika-video-${Date.now()}.${/\.(mp4|webm)(\?|$)/i.test(String(msg.content || '')) ? 'mp4' : 'gif'}`}
                    target="_blank"
                    rel="noreferrer"
                    className="p-1.5 bg-white dark:bg-gray-800 rounded-full shadow hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 border border-gray-100 dark:border-gray-700"
                    title="Download"
                  >
                    <Download size={14} />
                  </a> 
                </div> 
              </div>
            ) : msg.actionRequired === 'enable_web_search' ? (
              <div className="py-1 min-w-[280px] sm:min-w-[360px] max-w-full space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800 flex items-center justify-center flex-shrink-0 text-emerald-600 dark:text-emerald-400 shadow-2xs mt-0.5">
                    <Globe size={18} className="animate-pulse" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-gray-900 dark:text-[#e6edf3] tracking-tight">Real-Time Search Required</span>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/90 dark:border-emerald-800 select-none">
                        Live Web
                      </span>
                    </div>
                    <p className="text-[13px] text-gray-600 dark:text-gray-300 mt-1 leading-relaxed">
                      {msg.content || "To provide accurate, up-to-date information, Mika needs to access the web."}
                    </p>
                  </div>
                </div>

                {msg.query && (
                  <div className="text-[11px] text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/80 border border-gray-200/70 dark:border-gray-700 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5 truncate">
                    <span className="font-medium text-gray-400">Target Query:</span>
                    <span className="text-gray-700 dark:text-gray-200 font-medium truncate">"{msg.query}"</span>
                  </div>
                )}

                <div className="pt-0.5 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => handleEnableWebSearchAndRetry && handleEnableWebSearchAndRetry(msg.originalPrompt || msg.query, index)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 transition-all shadow-xs hover:shadow cursor-pointer select-none disabled:opacity-50"
                  >
                    <Globe size={14} className="text-emerald-100" />
                    <span>Turn on Web Search & Retry</span>
                  </button>
                </div>
              </div>
            ) : (
              <div>
                {!isUser && isThisMessageSpeaking && (
                  <div className="inline-flex items-center gap-2 px-3 py-1 mb-2.5 rounded-full bg-[var(--mika-surface)] border border-emerald-500/25 text-[var(--mika-text)] text-xs font-medium select-none shadow-sm backdrop-blur-sm">
                    <span className="inline-flex items-end gap-0.5 h-3 shrink-0" aria-hidden="true">
                      <span className="w-0.5 h-2 rounded-full bg-emerald-500 mika-speaking-bar" style={{ animationDelay: '0ms' }} />
                      <span className="w-0.5 h-3 rounded-full bg-emerald-400 mika-speaking-bar" style={{ animationDelay: '150ms' }} />
                      <span className="w-0.5 h-2.5 rounded-full bg-teal-500 mika-speaking-bar" style={{ animationDelay: '300ms' }} />
                      <span className="w-0.5 h-1.5 rounded-full bg-emerald-500 mika-speaking-bar" style={{ animationDelay: '450ms' }} />
                    </span>
                    <span>Speaking</span>
                    <div className="w-[1px] h-3 bg-[var(--mika-border)] mx-0.5" />
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleReadAloud(); }}
                      aria-label="Stop audio playback"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer text-[11px] font-medium"
                      title="Stop audio playback"
                    >
                      <Square size={8} className="fill-current" />
                      <span>Stop</span>
                    </button>
                  </div>
                )}
                {isUser ? (
                  <div className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] min-w-0 max-w-full">{messageText}</div>
                ) : (
                  <div>
                    {toolCards.map((card, cIdx) => (
                      <InlineToolCard
                        key={`tool-card-${cIdx}`}
                        card={card}
                        onOpenStudio={onOpenStudio}
                        onOpenArtifact={onOpenArtifact}
                      />
                    ))}

                    <MessageStatusBanners
                      msg={msg}
                      currentWallpaper={currentWallpaper}
                      setSettingsTab={setSettingsTab}
                      setIsSettingsOpen={setIsSettingsOpen}
                    />

                    {(!messageText || messageText.trim().length === 0) && !msg.mediaUrl && isLoading && isLastMessage ? (
                      <ThinkingIndicator
                        statusText={loadingText || msg.statusText || "Thinking..."}
                        loadingText={loadingText}
                        currentWallpaper={currentWallpaper}
                        mode={msg.mode}
                        progress={msg.progress}
                        asBubbleContent={true}
                      />
                    ) : (
                      <>
                        {parsedThink.hasThink && (
                          <ThinkingAccordion
                            thinking={parsedThink.thinking}
                            isLive={isThinkingStreaming}
                          />
                        )}

                        {parsedThink.answer && (
                          <div className="chat-markdown max-w-full min-w-0 break-words [overflow-wrap:anywhere] text-[14px] leading-relaxed overflow-x-hidden">
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm, remarkMath]}
                              rehypePlugins={[rehypeKatex]}
                              components={{
                                strong: ({ node, children, ...props }) => <strong className="font-semibold text-gray-900 dark:text-white" {...props}>{children}</strong>,
                                em: ({ node, children, ...props }) => <em className="italic" {...props}>{children}</em>,
                                h1: ({ node, children, ...props }) => <h1 className="text-xl font-bold mt-3 mb-1.5 text-gray-900 dark:text-white" {...props}>{children}</h1>,
                                h2: ({ node, children, ...props }) => <h2 className="text-lg font-bold mt-2.5 mb-1 text-gray-900 dark:text-white" {...props}>{children}</h2>,
                                h3: ({ node, children, ...props }) => <h3 className="text-base font-semibold mt-2 mb-1 text-gray-900 dark:text-white" {...props}>{children}</h3>,
                                h4: ({ node, children, ...props }) => <h4 className="text-sm font-semibold mt-1.5 mb-0.5 text-gray-900 dark:text-white" {...props}>{children}</h4>,
                                p: ({ node, children, ...props }) => <p className="mb-2 last:mb-0 leading-relaxed" {...props}>{children}</p>,
                                ul: ({ node, children, ...props }) => <ul className="list-disc pl-5 my-2 space-y-1" {...props}>{children}</ul>,
                                ol: ({ node, children, ...props }) => <ol className="list-decimal pl-5 my-2 space-y-1" {...props}>{children}</ol>,
                                li: ({ node, children, ...props }) => <li className="leading-relaxed" {...props}>{children}</li>,
                                blockquote: ({ node, ...props }) => (
                                  <blockquote className="border-l-4 border-emerald-500/70 pl-3 my-2 text-gray-600 dark:text-gray-300 italic bg-gray-50/50 dark:bg-gray-800/30 py-1 rounded-r-lg" {...props} />
                                ),
                                table: ({ node, ...props }) => (
                                  <div className="overflow-x-auto my-2 rounded-lg border border-gray-200 dark:border-gray-700">
                                    <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700 text-xs" {...props} />
                                  </div>
                                ),
                                thead: ({ node, ...props }) => <thead className="bg-gray-100 dark:bg-gray-800" {...props} />,
                                tbody: ({ node, ...props }) => <tbody className="divide-y divide-gray-200 dark:divide-gray-700 bg-transparent" {...props} />,
                                th: ({ node, ...props }) => <th className="px-3 py-2 text-left font-semibold text-gray-900 dark:text-white uppercase tracking-wider text-[11px]" {...props} />,
                                td: ({ node, ...props }) => <td className="px-3 py-1.5 whitespace-normal break-words text-gray-700 dark:text-gray-200" {...props} />,
                                hr: ({ node, ...props }) => <hr className="my-3 border-gray-200 dark:border-gray-700/80" {...props} />,
                                a: ({ node, href, children, ...props }) => (
                                  <a
                                    href={href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-emerald-600 dark:text-emerald-400 underline hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors break-all"
                                    {...props}
                                  >
                                    {children}
                                  </a>
                                ),
                                pre: ({ node, children, ...props }) => {
                                  const childArr = React.Children.toArray(children);
                                  const codeEl = childArr[0];
                                  const codeClass = codeEl?.props?.className || '';
                                  const artifactType = normalizeArtifactLanguage(codeClass);
                                  const rawCode = Array.isArray(codeEl?.props?.children)
                                    ? codeEl.props.children.join('')
                                    : String(codeEl?.props?.children || '');
                                  return (
                                    <CodeBlock
                                      codeClass={codeClass}
                                      rawCode={rawCode}
                                      artifactType={artifactType}
                                      onOpenArtifact={onOpenArtifact}
                                      {...props}
                                    >
                                      {children}
                                    </CodeBlock>
                                  );
                                },
                                code: ({ node, inline, className, children, ...props }) => {
                                  const hasNewline = String(children).includes('\n');
                                  if (hasNewline) {
                                    return (
                                      <code className={className} {...props}>
                                        {children}
                                      </code>
                                    );
                                  }
                                  return (
                                    <code className="bg-gray-100 dark:bg-gray-800 text-emerald-600 dark:text-emerald-400 px-1.5 py-0.5 rounded text-[13px] font-mono" {...props}>
                                      {children}
                                    </code>
                                  );
                                }
                              }}
                            >
                            {normalizeLatexDelimiters(parsedThink.answer)}
                            </ReactMarkdown>
                          </div>
                        )}
                      </>
                    )}

                    {/* Agentic Generated Media Attachment in AI Bubble */}
                    {!isUser && msg.mediaUrl && (
                      <div className="mt-3 space-y-2 rounded-xl overflow-hidden border border-gray-200/90 dark:border-gray-700/80 bg-black/5 dark:bg-white/5 p-2 max-w-2xl sm:max-w-3xl">
                        {msg.mediaType === 'music' ? (
                          <audio
                            src={msg.mediaUrl}
                            controls
                            className="w-full rounded-lg"
                          >
                            Your browser does not support the audio element.
                          </audio>
                        ) : msg.mediaType === 'video' && (msg.mediaUrl.endsWith('.mp4') || msg.mediaUrl.endsWith('.webm')) ? (
                          <video
                            src={msg.mediaUrl}
                            controls
                            autoPlay
                            loop
                            muted
                            playsInline
                            className="rounded-lg w-full shadow-xs object-cover border border-gray-200/60 dark:border-gray-700/60"
                          />
                        ) : (
                          <img
                            src={msg.mediaUrl}
                            alt={msg.mediaPrompt || (msg.mediaType === 'video' ? "Generated Video" : "Generated Image")}
                            className="rounded-lg w-full shadow-xs object-cover border border-gray-200/60 dark:border-gray-700/60"
                          />
                        )}
                        <div className="flex items-center justify-between pt-1 px-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {msg.mediaModel && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800">
                                {msg.mediaModel}
                              </span>
                            )}
                            {msg.mediaRatio && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                                {msg.mediaRatio}
                              </span>
                            )}
                            {msg.mediaDuration && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                                {msg.mediaDuration}s
                              </span>
                            )}
                          </div>
                          <a
                            href={msg.mediaUrl}
                            download={`mika-${msg.mediaType || 'media'}-${Date.now()}.${msg.mediaType === 'music' ? 'wav' : msg.mediaType === 'video' ? (msg.mediaUrl.endsWith('.mp4') ? 'mp4' : 'gif') : 'png'}`}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 bg-white dark:bg-gray-800 rounded-full shadow-xs hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 transition-colors cursor-pointer"
                            title={`Download ${msg.mediaType === 'music' ? 'Audio' : msg.mediaType === 'video' ? 'Video' : 'Image'}`}
                          >
                            <Download size={13} />
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {!isUser && Array.isArray(msg.sources) && msg.sources.length > 0 && (
          <SourcesPill
            sources={msg.sources}
            internetEnabled={typeof window !== 'undefined' ? localStorage.getItem('mika_internet_enabled') !== 'false' : true}
          />
        )}

        {/* Small action bar rendered below the chat bubble for completed AI messages */}
        {isCompletedAI && (
          <MessageActionBar
            msg={msg}
            index={index}
            textToCopy={parsedThink.answer || messageText}
            currentWallpaper={currentWallpaper}
            isLoading={isLoading}
            copiedMessageIndex={copiedMessageIndex}
            copyMessageText={copyMessageText}
            regenerateResponse={regenerateResponse}
            isThisMessageSpeaking={isThisMessageSpeaking}
            handleReadAloud={handleReadAloud}
          />
        )}
      </div>

      {false && isUser && (
        <div className={`w-7 h-7 rounded-lg border shadow-xs overflow-hidden flex-shrink-0 min-w-[28px] min-h-[28px] mt-0.5 flex items-center justify-center select-none ${
          currentWallpaper
            ? 'bg-emerald-600/70 border-emerald-400/40 text-white backdrop-blur-sm'
            : 'bg-emerald-100 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
        }`}>
          {effectiveAvatar ? (
            <img src={effectiveAvatar} alt={effectiveName} className="w-full h-full object-cover" />
          ) : (
            <span className="font-semibold text-xs">{effectiveName.charAt(0).toUpperCase()}</span>
          )}
        </div>
      )}
    </div>
  );
}
