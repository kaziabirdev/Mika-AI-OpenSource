import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from '../context/LanguageContext';
import WelcomeScreen from './chat/WelcomeScreen';
import MessageBubble from './chat/MessageBubble';
import ThinkingIndicator from './chat/ThinkingIndicator';

export default function ChatArea({
  activeChat,
  messages: propMessages,
  activeChatId,
  isLoading = false,
  loadingText = '',
  activeLlmModel,
  mode = 'chat',
  progress = 0,
  setMode,
  input = '',
  setInput,
  setUseWebSearch,
  setSettingsTab,
  setIsSettingsOpen,
  openEditModal,
  regenerateResponse,
  handleEnableWebSearchAndRetry,
  currentWallpaper = '',
  showMascot = true,
  isSpeaking = false,
  speakingMessageId = null,
  speakMessage,
  stopSpeaking,
  userAvatar = null,
  userName = '',
  isTemporaryMode = false,
  isBrowserPanelOpen = false,
  onOpenMascotPicker = null,
  onSwitchModelAndRetry = null,
  onOpenArtifact = null,
  onOpenStudio = null
}) {
  const { t } = useTranslation();
  const scrollContainerRef = useRef(null);
  const bottomAnchorRef = useRef(null);
  const [copiedMessageIndex, setCopiedMessageIndex] = useState(null);
  const [isDarkMode, setIsDarkMode] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    const updateDark = () => {
      setIsDarkMode(document.documentElement.classList.contains('dark'));
    };
    updateDark();
    const observer = new MutationObserver(updateDark);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('themeChanged', updateDark);
    return () => {
      observer.disconnect();
      window.removeEventListener('themeChanged', updateDark);
    };
  }, []);

  const messages = propMessages || activeChat?.messages || [];
  const hasMessages = Array.isArray(messages) && messages.length > 0;
  const isComposing = Boolean(input && input.trim().length > 0);

  useEffect(() => {
    if (bottomAnchorRef.current) {
      bottomAnchorRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, isLoading, activeChatId]);

  const copyMessageText = useCallback(async (text, idx) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMessageIndex(idx);
      setTimeout(() => {
        setCopiedMessageIndex(prev => (prev === idx ? null : prev));
      }, 2000);
    } catch (e) {
      console.error('Copy failed:', e);
    }
  }, []);

  const lastMsg = hasMessages ? messages[messages.length - 1] : null;
  // Any assistant message already in the list (pending placeholder or streaming)
  // renders its own single avatar row, so the standalone indicator must stay hidden.
  const lastMsgIsAssistant = Boolean(
    lastMsg && !(lastMsg.role === 'user' || lastMsg.sender === 'user')
  );

  return (
    <main
      ref={scrollContainerRef}
      className={`flex-1 flex flex-col px-4 pt-2 transition-colors duration-200 ${
        currentWallpaper ? 'bg-transparent' : 'bg-[var(--color-bg)]'
      }`}
    >
      {!hasMessages ? (
        <div className="flex-1 flex flex-col items-center justify-center py-4">
          <WelcomeScreen
            isComposing={isComposing}
            showMascot={showMascot}
            isDarkMode={isDarkMode}
            currentWallpaper={currentWallpaper}
            t={t}
            mode={mode}
            setMode={setMode}
            setInput={setInput}
            setUseWebSearch={setUseWebSearch}
            userName={userName}
            isTemporaryMode={isTemporaryMode}
            isBrowserPanelOpen={isBrowserPanelOpen}
            onOpenMascotPicker={onOpenMascotPicker}
          />
        </div>
      ) : (
        <div className="max-w-[768px] mx-auto w-full space-y-5 pt-2 pb-6 flex-1">
          {messages.map((msg, idx) => (
            <MessageBubble
              key={msg.id || `${activeChatId}-${idx}`}
              msg={msg}
              index={idx}
              isLoading={isLoading}
              loadingText={loadingText}
              currentWallpaper={currentWallpaper}
              activeLlmModel={activeLlmModel}
              openEditModal={openEditModal}
              regenerateResponse={regenerateResponse}
              handleEnableWebSearchAndRetry={handleEnableWebSearchAndRetry}
              setSettingsTab={setSettingsTab}
              setIsSettingsOpen={setIsSettingsOpen}
              copiedMessageIndex={copiedMessageIndex}
              copyMessageText={copyMessageText}
              isLastMessage={idx === messages.length - 1}
              isSpeaking={isSpeaking}
              speakingMessageId={speakingMessageId}
              speakMessage={speakMessage}
              stopSpeaking={stopSpeaking}
              userAvatar={userAvatar}
              userName={userName}
              onSwitchModelAndRetry={onSwitchModelAndRetry}
              onOpenArtifact={onOpenArtifact}
              onOpenStudio={onOpenStudio}
            />
          ))}

          {isLoading && !lastMsgIsAssistant && (
            <ThinkingIndicator
              statusText={loadingText || t('chat.thinking', 'Thinking...')}
              loadingText={loadingText}
              currentWallpaper={currentWallpaper}
              mode={mode}
              progress={progress}
            />
          )}

          <div ref={bottomAnchorRef} className="h-2" />
        </div>
      )}
    </main>
  );
}
