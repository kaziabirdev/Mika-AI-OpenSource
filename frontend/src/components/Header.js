import React, { useState, useEffect } from 'react';
import {
  PanelLeftOpen,
  SquarePen,
  Volume2,
  VolumeX,
  Globe,
  WifiOff,
  Monitor,
  MessageCircleDashed,
  Columns
} from 'lucide-react';
import ModelSelectDropdown from './ModelSelectDropdown';

export default function Header({
  sidebarOpen,
  setSidebarOpen,
  createNewChat,
  isModelLoading,
  modelLoadingTarget,
  modelLoadingError = null,
  activeLlmModel,
  activeLlmId,
  loadedLlmId,
  modelLoadSuccess,
  handleSelectLlmModel,
  llmModelsCatalog = [],
  cloudModelsRegistry = [],
  llmDownloadStates = {},
  hardwareProfile = null,
  apiKeys = {},
  saveApiKeys,
  onRemoveCloudKey,
  onAutoConnectCloudKey,
  onShowToast,
  backendKeyStatus = {},
  cloudModelHealth = {},
  onRefreshCloudHealth = null,
  autoAgentSupported = true,
  syncedCloudModels = {},
  syncingProviders = {},
  customCloudModels = [],
  onSyncCloudModels,
  onAddCustomCloudModel,
  hasHfToken = false,
  onSaveHfToken,
  onAddHfToken,
  setIsLlmSelectorOpen,
  setSettingsTab,
  setIsSettingsOpen,
  handleDownloadLlm,
  handleCancelLlmDownload,
  handleRetryLlmDownload,
  onDeleteLocalModel,
  currentWallpaper: propWallpaper,
  autoReadAloudEnabled = false,
  isTemporaryMode = false,
  toggleTemporaryMode,
  toggleAutoReadAloud,
  isVoiceModeActive = false,
  toggleVoiceMode,
  internetEnabled = true,
  toggleInternetEnabled,
  isActivelySearching = false,
  isWebSearchAvailable = true,
  isLiveBrowserOpen = false,
  isBrowserActive = false,
  isBrowserToolEnabled = true,
  toggleLiveBrowser,
  isCompareMode = false,
  toggleCompareMode
}) {
  const isAutoReadOn = Boolean(autoReadAloudEnabled || isVoiceModeActive);
  const handleToggleAutoRead = toggleAutoReadAloud || toggleVoiceMode;
  const isTightHeader = Boolean(sidebarOpen && isLiveBrowserOpen);
  // Real-time Wallpaper State for Glassmorphism
  const [activeWallpaper, setActiveWallpaper] = useState(propWallpaper || (() => {
    try { return localStorage.getItem('mika_wallpaper') || ''; } catch { return ''; }
  }));

  useEffect(() => {
    if (typeof propWallpaper !== 'undefined') {
      setActiveWallpaper(propWallpaper);
    }
  }, [propWallpaper]);

  useEffect(() => {
    const handleWp = () => {
      try { setActiveWallpaper(localStorage.getItem('mika_wallpaper') || ''); } catch {}
    };
    window.addEventListener('wallpaperChanged', handleWp);
    return () => window.removeEventListener('wallpaperChanged', handleWp);
  }, []);

  const hasWallpaper = Boolean(activeWallpaper);

  return (
    <header
      className={`w-full h-[56px] min-w-0 px-3 sm:px-6 flex items-center justify-between gap-2 bg-[var(--color-bg)]/90 backdrop-blur-md sticky top-0 shrink-0 z-40 transition-all duration-150 ${
        typeof window !== 'undefined' && window.__mikaChatScrolled
          ? 'border-b border-[var(--color-border)] shadow-[var(--shadow-scroll)]'
          : 'border-b border-transparent'
      }`}
    >
      <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0 pointer-events-auto">
        {!sidebarOpen && (
          <button 
            type="button"
            onClick={() => setSidebarOpen(true)} 
            className={`lg:hidden h-9 w-9 shrink-0 flex items-center justify-center rounded-[var(--radius-control)] transition-all duration-150 active:scale-[0.98] cursor-pointer ${
              hasWallpaper 
                ? "text-gray-700 dark:text-white/90 hover:text-gray-900 dark:hover:text-white bg-white/80 dark:bg-black/40 border border-[var(--color-border)] backdrop-blur-md" 
                : "text-[var(--color-text-secondary)] hover:text-[var(--color-text)] hover:bg-[var(--color-hover-overlay)]"
            }`}
            title="Open sidebar"
            aria-label="Open sidebar"
          >
            <PanelLeftOpen size={18} />
          </button>
        )}
        
        {/* Unified Top-Left Model Selector Dropdown Popover with Search & Locking */}
        <ModelSelectDropdown
          variant="header"
          selectedModelId={activeLlmId}
          onSelectModel={(modelId, modelObj) => {
            if (handleSelectLlmModel) {
              handleSelectLlmModel(modelObj);
            }
          }}
          llmModelsCatalog={llmModelsCatalog}
          cloudModelsRegistry={cloudModelsRegistry}
          llmDownloadStates={llmDownloadStates}
          hardwareProfile={hardwareProfile}
          apiKeys={apiKeys}
          saveApiKeys={saveApiKeys}
          onRemoveCloudKey={onRemoveCloudKey}
          onAutoConnectCloudKey={onAutoConnectCloudKey}
          onShowToast={onShowToast}
          backendKeyStatus={backendKeyStatus}
          cloudModelHealth={cloudModelHealth}
          onRefreshCloudHealth={onRefreshCloudHealth}
          autoAgentSupported={autoAgentSupported}
          syncedCloudModels={syncedCloudModels}
          syncingProviders={syncingProviders}
          customCloudModels={customCloudModels}
          onSyncCloudModels={onSyncCloudModels}
          onAddCustomCloudModel={onAddCustomCloudModel}
          hasHfToken={hasHfToken}
          onSaveHfToken={onSaveHfToken}
          onAddHfToken={onAddHfToken}
          loadedLlmId={loadedLlmId}
          isModelLoading={isModelLoading}
          modelLoadingTarget={modelLoadingTarget}
          modelLoadingError={modelLoadingError}
          onConfigureApiKeys={() => {
            if (setSettingsTab) setSettingsTab('API keys');
            if (setIsSettingsOpen) setIsSettingsOpen(true);
          }}
          onOpenAllSettings={() => {
            if (setSettingsTab) setSettingsTab('Appearance');
            if (setIsSettingsOpen) setIsSettingsOpen(true);
          }}
          onDownloadLocalModel={(m) => {
            if (handleDownloadLlm) {
              handleDownloadLlm(m.id);
            }
          }}
          onCancelDownload={(modelId) => {
            if (handleCancelLlmDownload) handleCancelLlmDownload(modelId);
          }}
          onRetryDownload={(modelId) => {
            if (handleRetryLlmDownload) handleRetryLlmDownload(modelId);
            else if (handleDownloadLlm) handleDownloadLlm(modelId);
          }}
          onDeleteLocalModel={onDeleteLocalModel}
          setIsLlmSelectorOpen={setIsLlmSelectorOpen}
          hasWallpaper={hasWallpaper}
          className="min-w-0 max-w-full"
        />

        {toggleCompareMode && (
          <button
            type="button"
            onClick={() => toggleCompareMode()}
            aria-pressed={isCompareMode}
            title={isCompareMode ? 'Exit Compare Mode and return to Single Chat' : 'Compare 2–4 models side-by-side'}
            aria-label={isCompareMode ? 'Exit Compare Mode' : 'Enter Compare Mode'}
            className={`shrink-0 h-9 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer border shadow-2xs select-none whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
              isCompareMode
                ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700 shadow-sm ring-2 ring-emerald-500/25'
                : hasWallpaper
                ? 'text-gray-700 dark:text-white/85 hover:text-gray-900 dark:hover:text-white bg-white/80 dark:bg-black/30 hover:bg-white dark:hover:bg-black/45 border-gray-200/80 dark:border-white/15 backdrop-blur-md'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-white/90 dark:bg-[#161b22]/90 hover:bg-slate-50 dark:hover:bg-[#1c2128] border-slate-200/90 dark:border-slate-800'
            }`}
          >
            <Columns size={13} className="shrink-0" />
            <span className={isTightHeader ? 'hidden lg:inline' : 'hidden sm:inline'}>Compare</span>
          </button>
        )}
      </div>

      {/* Top-Right: Master Online/Offline Toggle, Auto-Read Aloud, Live Browser, Temporary Chat & Mobile New Chat */}
      <div className="flex items-center justify-end gap-1.5 shrink-0 pointer-events-auto">
        {toggleInternetEnabled && (
          <button
            type="button"
            onClick={() => toggleInternetEnabled()}
            aria-pressed={internetEnabled}
            className={`shrink-0 h-9 ${isTightHeader ? 'px-2.5' : 'px-3'} rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer border shadow-2xs select-none whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
              internetEnabled
                ? isActivelySearching
                  ? hasWallpaper
                    ? 'bg-emerald-500/30 text-emerald-950 dark:text-white border-emerald-400 dark:border-emerald-300 backdrop-blur-md ring-1 ring-emerald-400/50 animate-pulse'
                    : 'bg-emerald-500/15 dark:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 border-emerald-400/80 dark:border-emerald-500/60 ring-1 ring-emerald-500/20 animate-pulse'
                  : hasWallpaper
                  ? 'bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/30 dark:hover:bg-emerald-500/35 border-emerald-500/40 dark:border-emerald-400/40 backdrop-blur-md'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/60 border-emerald-200 dark:border-emerald-800'
                : hasWallpaper
                ? 'bg-amber-500/20 dark:bg-slate-900/75 hover:bg-amber-500/30 dark:hover:bg-slate-900 text-amber-900 dark:text-amber-300 border-amber-400/50 dark:border-amber-500/30 backdrop-blur-md'
                : 'bg-amber-50/90 dark:bg-slate-800/90 hover:bg-amber-100/80 dark:hover:bg-slate-800 text-amber-800 dark:text-amber-300 border-amber-200/90 dark:border-amber-700/50 backdrop-blur-sm'
            }`}
            title={
              !internetEnabled
                ? 'Offline Mode — Web Search, Live Browser, and URL Reader are strictly blocked'
                : !isWebSearchAvailable
                ? 'Online Mode selected (device network appears disconnected)'
                : isActivelySearching
                ? 'Online — Fetching live web results...'
                : 'Internet access enabled — Intent Router can use Web Search, Live Browser & URL Reader'
            }
          >
            <span className="relative flex h-2 w-2 shrink-0">
              {internetEnabled ? (
                isActivelySearching ? (
                  <>
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-90"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </>
                ) : (
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                )
              ) : (
                <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500 dark:bg-amber-400"></span>
              )}
            </span>
            {internetEnabled ? (
              <Globe
                size={13}
                className={`shrink-0 ${
                  isActivelySearching
                    ? 'animate-spin text-emerald-600 dark:text-emerald-300'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              />
            ) : (
              <WifiOff size={13} className="shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <span className={isTightHeader ? 'hidden lg:inline w-[44px] text-center' : 'hidden sm:inline w-[44px] text-center'}>
              {internetEnabled ? 'Online' : 'Offline'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => handleToggleAutoRead && handleToggleAutoRead()}
          className={`h-9 w-9 rounded-xl transition-all cursor-pointer border shadow-2xs flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
            isAutoReadOn
              ? (hasWallpaper
                  ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/20 dark:bg-emerald-500/30 hover:bg-emerald-500/30 dark:hover:bg-emerald-500/40 border-emerald-500/40 dark:border-emerald-400/40 backdrop-blur-md ring-1 ring-emerald-400/40'
                  : 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border-emerald-200 dark:border-emerald-800 ring-1 ring-emerald-500/20')
              : (hasWallpaper
                  ? 'text-gray-600 dark:text-white/75 hover:text-gray-900 dark:hover:text-white bg-white/80 dark:bg-black/25 hover:bg-white dark:hover:bg-black/40 border-gray-200/80 dark:border-white/10 backdrop-blur-md'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-white/80 dark:bg-[#161b22]/80 hover:bg-white dark:hover:bg-[#1c2128] border-slate-200/80 dark:border-slate-800 backdrop-blur-sm')
          }`}
          title={isAutoReadOn ? "Auto-Read Aloud: ON (AI will speak responses)" : "Auto-Read Aloud: OFF (Click to enable spoken responses)"}
          aria-label={isAutoReadOn ? "Disable auto-read aloud" : "Enable auto-read aloud"}
        >
          {isAutoReadOn ? <Volume2 size={16} className="animate-pulse text-emerald-600 dark:text-emerald-400" /> : <VolumeX size={16} />}
        </button>

        {toggleLiveBrowser && (
          <button
            type="button"
            disabled={!isBrowserToolEnabled}
            onClick={() => {
              if (!isBrowserToolEnabled) return;
              toggleLiveBrowser();
            }}
            aria-pressed={isBrowserToolEnabled ? isLiveBrowserOpen : false}
            className={`relative h-9 w-9 rounded-xl transition-all border shadow-2xs flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
              !isBrowserToolEnabled
                ? 'opacity-40 cursor-not-allowed text-slate-400 dark:text-slate-600 bg-slate-100/80 dark:bg-[#161b22]/50 border-slate-200/70 dark:border-slate-800/70'
                : isLiveBrowserOpen
                ? 'cursor-pointer bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700 shadow-sm ring-2 ring-emerald-500/25'
                : (hasWallpaper
                    ? 'cursor-pointer text-gray-600 dark:text-white/75 hover:text-gray-900 dark:hover:text-white bg-white/80 dark:bg-black/25 hover:bg-white dark:hover:bg-black/40 border-gray-200/80 dark:border-white/10 backdrop-blur-md'
                    : 'cursor-pointer text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-white/80 dark:bg-[#161b22]/80 hover:bg-white dark:hover:bg-[#1c2128] border-slate-200/80 dark:border-slate-800 backdrop-blur-sm')
            }`}
            title={isBrowserToolEnabled ? "Live Browser Panel" : "Live Browser is turned off in Tools & Skills"}
            aria-label={isBrowserToolEnabled ? "Live Browser Panel" : "Live Browser is turned off in Tools & Skills"}
          >
            <Monitor size={16} />
            {isBrowserToolEnabled && isBrowserActive && (
              <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-90" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 border border-white dark:border-slate-900" />
              </span>
            )}
          </button>
        )}

        {toggleTemporaryMode && (
          <button
            type="button"
            onClick={() => toggleTemporaryMode()}
            aria-pressed={isTemporaryMode}
            className={`h-9 w-9 rounded-xl transition-all cursor-pointer border shadow-2xs flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60 ${
              isTemporaryMode
                ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800 dark:bg-violet-500 dark:text-white dark:border-violet-400 dark:hover:bg-violet-400 shadow-sm ring-2 ring-violet-500/25'
                : (hasWallpaper
                    ? 'text-gray-600 dark:text-white/75 hover:text-gray-900 dark:hover:text-white bg-white/80 dark:bg-black/25 hover:bg-white dark:hover:bg-black/40 border-gray-200/80 dark:border-white/10 backdrop-blur-md'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-white/80 dark:bg-[#161b22]/80 hover:bg-white dark:hover:bg-[#1c2128] border-slate-200/80 dark:border-slate-800 backdrop-blur-sm')
            }`}
            title={isTemporaryMode ? "Exit temporary chat" : "Start temporary chat"}
            aria-label={isTemporaryMode ? "Exit temporary chat" : "Start temporary chat"}
          >
            <MessageCircleDashed size={16} />
          </button>
        )}

        {!sidebarOpen && (
          <button
            type="button"
            onClick={() => createNewChat && createNewChat()}
            className={`md:hidden h-9 w-9 rounded-xl transition-all cursor-pointer border shadow-2xs flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
              hasWallpaper
                ? 'text-gray-600 dark:text-white/80 hover:text-gray-900 dark:hover:text-white bg-white/80 dark:bg-black/25 hover:bg-white dark:hover:bg-black/40 border-gray-200/80 dark:border-white/10 backdrop-blur-md'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-white/80 dark:bg-[#161b22]/80 hover:bg-white dark:hover:bg-[#1c2128] border-slate-200/80 dark:border-slate-800 backdrop-blur-sm'
            }`}
            title="New chat"
            aria-label="New chat"
          >
            <SquarePen size={16} />
          </button>
        )}
      </div>
    </header>
  );
}
