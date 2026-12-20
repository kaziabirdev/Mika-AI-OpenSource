import React from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import VideoSettingsModal from './VideoSettingsModal';
import ImageSettingsModal from './ImageSettingsModal';
import MusicSettingsModal from './MusicSettingsModal';
import SettingsModal from './SettingsModal';
import LlmSelectorModal from './LlmSelectorModal';
import DeleteLlmModal from './DeleteLlmModal';
import DeleteImageModelModal from './DeleteImageModelModal';
import CrashPreventionModal from './CrashPreventionModal';
import VoiceChatModal from './VoiceChatModal';
import EditRequestModal from './EditRequestModal';
import SearchModal from './SearchModal';
import SketchModal from './SketchModal';
import LibraryPickerModal from './LibraryPickerModal';
import PersonalizationModal from './PersonalizationModal';
import ShortcutsModal from './ShortcutsModal';
import RouterSetupGate from './RouterSetupGate';
import {
  LLM_MODELS_CATALOG,
  CLOUD_MODELS_REGISTRY,
  VIDEO_MODELS_REGISTRY,
  MUSIC_MODELS_CATALOG
} from '../constants/models';

export default function RootModals({
  appVersion,
  toasts = [],
  onDismissToast,
  isSettingsOpen,
  setIsSettingsOpen,
  settingsTab,
  setSettingsTab,
  theme,
  setTheme,
  userName,
  setUserName,
  userAvatar,
  setUserAvatar,
  pcStats,
  handleCoffeeClick,
  showMascot,
  setShowMascot,
  triggerToast,
  toastTimerRef,
  models,
  imageModels,
  chat,
  tts,
  voice,
  musicDuration,
  setMusicDuration,
  musicModelId,
  setMusicModelId,
  musicTemperature,
  setMusicTemperature,
  musicGuidanceScale,
  setMusicGuidanceScale,
  isMusicSettingsOpen,
  setIsMusicSettingsOpen,
  imageSettingsInitialTab,
  setImageSettingsInitialTab,
  isSearchModalOpen,
  setIsSearchModalOpen,
  isSketchOpen,
  setIsSketchOpen,
  isLibraryPickerOpen,
  setIsLibraryPickerOpen,
  isPersonalizationOpen,
  setIsPersonalizationOpen,
  isShortcutsOpen,
  setIsShortcutsOpen,
  setActiveView,
  setSidebarOpen
}) {
  return (
    <>
      <SettingsModal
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
        apiKeys={models.apiKeys}
        saveApiKeys={models.saveApiKeys}
        onRemoveCloudKey={models.removeCloudApiKey}
        onAutoConnectCloudKey={models.connectAutoApiKey}
        pcStats={pcStats}
        appVersion={appVersion}
        handleCoffeeClick={handleCoffeeClick}
        activeLlmId={models.activeLlmId}
        setActiveLlmId={models.setActiveLlmId}
        clearAllChats={chat.clearAllChats}
        showMascot={showMascot}
        setShowMascot={setShowMascot}
        llmDownloadStates={models.llmDownloadStates}
        hardwareProfile={models.hardwareProfile}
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
        handleDownloadLlm={models.handleDownloadLlm}
        handlePauseLlmDownload={models.handlePauseLlmDownload}
        handleCancelLlmDownload={models.handleCancelLlmDownload}
        handleRetryLlmDownload={models.handleRetryLlmDownload}
        handleDeleteLlmModel={models.handleDeleteLlmModel}
        handleSelectLlmModel={models.handleSelectLlmModel}
        handleStartHfDownload={models.handleStartHfDownload}
        handleImportLocalModel={models.handleImportLocalModel}
        modelHubFamilies={models.modelHubFamilies}
        customHubModels={models.customHubModels}
        hubHardware={models.hubHardware}
        refreshLlmModels={models.refreshLlmModels}
        onDeleteLocalModel={models.setDeleteTargetModel}
        setIsLlmSelectorOpen={models.setIsLlmSelectorOpen}
        loadedLlmId={models.loadedLlmId}
        llmModelsCatalog={LLM_MODELS_CATALOG}
        cloudModelsRegistry={CLOUD_MODELS_REGISTRY}
        triggerToast={triggerToast}
      />

      {/* --- LANGUAGE MODEL SELECTOR MODAL --- */}
      <LlmSelectorModal
        isOpen={models.isLlmSelectorOpen}
        onClose={() => models.setIsLlmSelectorOpen(false)}
        llmFilter={models.llmFilter}
        setLlmFilter={models.setLlmFilter}
        hardwareProfile={models.hardwareProfile}
        llmLockWarning={models.llmLockWarning}
        setLlmLockWarning={models.setLlmLockWarning}
        llmNotification={models.llmNotification}
        setLlmNotification={models.setLlmNotification}
        llmModelsCatalog={LLM_MODELS_CATALOG}
        recommendedModelId={models.recommendedModelId}
        activeLlmId={models.activeLlmId}
        llmDownloadStates={models.llmDownloadStates}
        modelHubFamilies={models.modelHubFamilies}
        customHubModels={models.customHubModels}
        hubHardware={models.hubHardware}
        refreshLlmModels={models.refreshLlmModels}
        handlePauseLlmDownload={models.handlePauseLlmDownload}
        handleCancelLlmDownload={models.handleCancelLlmDownload}
        handleRetryLlmDownload={models.handleRetryLlmDownload}
        handleDeleteLlmModel={models.handleDeleteLlmModel}
        handleStartHfDownload={models.handleStartHfDownload}
        handleImportLocalModel={models.handleImportLocalModel}
        setCrashPreventionModal={models.setCrashPreventionModal}
        setDeleteTargetModel={models.setDeleteTargetModel}
        handleSelectLlmModel={models.handleSelectLlmModel}
        handleDownloadLlm={models.handleDownloadLlm}
        activeLlmModel={models.activeLlmModel}
        isModelLoading={models.isModelLoading}
        loadedLlmId={models.loadedLlmId}
        hasHfToken={imageModels.hasHfToken}
        onAddHfToken={() => {
          models.setIsLlmSelectorOpen(false);
          setImageSettingsInitialTab('hf');
          imageModels.setIsImageSettingsOpen(true);
        }}
      />

      {/* --- DELETE LLM MODEL CONFIRMATION MODAL --- */}
      <DeleteLlmModal
        deleteTargetModel={models.deleteTargetModel}
        onClose={() => models.setDeleteTargetModel(null)}
        handleDeleteLlmModel={models.handleDeleteLlmModel}
      />

      {/* --- SLEEK HARDWARE LIMIT & LOCK DETAILS MODAL --- */}
      <CrashPreventionModal
        crashPreventionModal={models.crashPreventionModal}
        onClose={() => models.setCrashPreventionModal(null)}
        recommendedModelObj={models.recommendedModelObj}
        onConfigureCloudApi={() => {
          models.setIsLlmSelectorOpen(false);
          setSettingsTab('API keys');
          setIsSettingsOpen(true);
        }}
        handleSelectLlmModel={models.handleSelectLlmModel}
      />

      {/* --- VIDEO GENERATION SETTINGS MODAL --- */}
      <VideoSettingsModal
        isOpen={models.isVideoSettingsOpen}
        onClose={() => models.setIsVideoSettingsOpen(false)}
        hasGpu={models.hasGpu}
        models={VIDEO_MODELS_REGISTRY}
        selectedModel={models.selectedVideoModel}
        onModelChange={models.handleVideoModelChange}
        aspectRatio={models.videoAspectRatio}
        onRatioChange={models.handleVideoRatioChange}
        resolution={models.videoResolution}
        onResolutionChange={models.handleVideoResolutionChange}
        duration={models.videoDuration}
        onDurationChange={models.handleVideoDurationChange}
        capabilities={models.videoCapabilities}
        allowedRatios={models.allowedRatios}
        allowedResolutions={models.allowedResolutions}
        allowedDurations={models.allowedDurations}
        modelSupportedRatios={models.modelSupportedRatios}
        modelSupportedResolutions={models.modelSupportedResolutions}
        modelSupportedDurations={models.modelSupportedDurations}
        activeVideoModel={models.activeVideoModel}
        onResetDefaults={models.handleResetVideoDefaults}
        onApplyPreset={models.handleApplyVideoPreset}
      />

      {/* --- MUSIC GENERATION SETTINGS MODAL --- */}
      <MusicSettingsModal
        isOpen={isMusicSettingsOpen}
        onClose={() => setIsMusicSettingsOpen(false)}
        models={MUSIC_MODELS_CATALOG}
        selectedModelId={musicModelId}
        onModelChange={setMusicModelId}
        duration={musicDuration}
        onDurationChange={setMusicDuration}
        temperature={musicTemperature}
        onTemperatureChange={setMusicTemperature}
        guidanceScale={musicGuidanceScale}
        onGuidanceScaleChange={setMusicGuidanceScale}
        hasGpu={models.hasGpu}
        onOpenApiKeys={() => {
          setIsMusicSettingsOpen(false);
          setSettingsTab('API keys');
          setIsSettingsOpen(true);
        }}
      />

      {/* --- CENTERED IMAGE SETTINGS & MODEL MANAGER MODAL --- */}
      <ImageSettingsModal
        isOpen={imageModels.isImageSettingsOpen}
        onClose={() => {
          imageModels.setIsImageSettingsOpen(false);
          setImageSettingsInitialTab('controls');
        }}
        initialSettingsTab={imageSettingsInitialTab}
        aspectRatio={imageModels.aspectRatio}
        setAspectRatio={imageModels.setAspectRatio}
        outputResolution={imageModels.outputResolution}
        setOutputResolution={imageModels.setOutputResolution}
        imageStyle={imageModels.imageStyle}
        setImageStyle={imageModels.setImageStyle}
        imageQuality={imageModels.imageQuality}
        setImageQuality={imageModels.setImageQuality}
        customSteps={imageModels.customSteps}
        setCustomSteps={imageModels.setCustomSteps}
        negativePrompt={imageModels.negativePrompt}
        setNegativePrompt={imageModels.setNegativePrompt}
        seed={imageModels.seed}
        setSeed={imageModels.setSeed}
        activeLoraId={imageModels.activeLoraId}
        setActiveLoraId={imageModels.setActiveLoraId}
        loraScale={imageModels.loraScale}
        setLoraScale={imageModels.setLoraScale}
        availableModels={imageModels.availableModels}
        setAvailableModels={imageModels.setAvailableModels}
        activeModelId={imageModels.activeModelId}
        setActiveModelId={imageModels.setActiveModelId}
        activeModel={imageModels.activeModel}
        activeCapabilities={imageModels.activeCapabilities}
        activeStepProfile={imageModels.activeStepProfile}
        supportedRatios={imageModels.supportedRatios}
        supportsNegativePrompt={imageModels.supportsNegativePrompt}
        modelSwitchNotice={imageModels.modelSwitchNotice}
        setModelSwitchNotice={imageModels.setModelSwitchNotice}
        modelLoading={imageModels.modelLoading}
        handleSelectModel={imageModels.handleSelectModel}
        downloadState={imageModels.downloadState}
        handleDownloadModel={imageModels.handleDownloadModel}
        handleCancelDownload={imageModels.handleCancelDownload}
        handleDeleteModel={imageModels.handleDeleteModel}
        isDeletingModel={imageModels.isDeletingModel}
        inlineDeleteId={imageModels.inlineDeleteId}
        setInlineDeleteId={imageModels.setInlineDeleteId}
        modelToDelete={imageModels.modelToDelete}
        setModelToDelete={imageModels.setModelToDelete}
        modelErrorAlert={imageModels.modelErrorAlert}
        setModelErrorAlert={imageModels.setModelErrorAlert}
        failedLogos={imageModels.failedLogos}
        setFailedLogos={imageModels.setFailedLogos}
        fetchModels={imageModels.fetchModels}
        customModelsFolder={imageModels.customModelsFolder}
        totalStorageUsed={imageModels.totalStorageUsed}
        isUploadingCustom={imageModels.isUploadingCustom}
        customUploadProgress={imageModels.customUploadProgress}
        handleUploadCustomModel={imageModels.handleUploadCustomModel}
        handleOpenModelsFolder={imageModels.handleOpenModelsFolder}
        availableLoras={imageModels.availableLoras}
        isUploadingLora={imageModels.isUploadingLora}
        loraUploadProgress={imageModels.loraUploadProgress}
        handleUploadLora={imageModels.handleUploadLora}
        handleOpenLorasFolder={imageModels.handleOpenLorasFolder}
        fetchLoras={imageModels.fetchLoras}
        hfToken={imageModels.hfToken}
        setHfToken={imageModels.setHfToken}
        hasHfToken={imageModels.hasHfToken}
        hfTokenMasked={imageModels.hfTokenMasked}
        isSavingHfToken={imageModels.isSavingHfToken}
        hfTokenVisibility={imageModels.hfTokenVisibility}
        setHfTokenVisibility={imageModels.setHfTokenVisibility}
        hfTokenStatusMsg={imageModels.hfTokenStatusMsg}
        handleSaveHfToken={imageModels.handleSaveHfToken}
        handleClearHfToken={imageModels.handleClearHfToken}
        systemInfo={imageModels.systemInfo}
        hasGpu={models.hasGpu}
        savedUserPresets={imageModels.savedUserPresets}
        setSavedUserPresets={imageModels.setSavedUserPresets}
        setShowSettingsToast={imageModels.setShowSettingsToast}
        triggerButtonRef={imageModels.triggerButtonRef}
      />

      {/* --- SETTINGS SAVED CUTE TOAST --- */}
      <AnimatePresence>
        {imageModels.showSettingsToast && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] px-4 py-2.5 bg-gray-900/90 text-white text-xs font-bold rounded-2xl shadow-xl flex items-center gap-2 backdrop-blur-md border border-white/10 select-none"
            style={{ zIndex: 9999, pointerEvents: 'none' }}
          >
            <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
            <span>Settings applied</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- PROMINENT RED TOAST FOR MODEL MEMORY / ACTIVATION ERROR --- */}
      <AnimatePresence>
        {imageModels.modelErrorAlert && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-[10000] max-w-md w-[92%] px-4 py-3 bg-red-600 text-white text-xs font-semibold rounded-2xl shadow-2xl flex items-center justify-between gap-3 backdrop-blur-md border border-red-400/40"
            style={{ zIndex: 10000 }}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <AlertCircle size={18} className="text-white shrink-0" />
              <span className="leading-snug truncate">{imageModels.modelErrorAlert}</span>
            </div>
            <button
              type="button"
              onClick={() => imageModels.setModelErrorAlert(null)}
              className="p-1 hover:bg-white/20 rounded-lg text-white transition-colors cursor-pointer shrink-0"
              title="Dismiss"
            >
              <X size={15} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- STACKED GLOBAL TOAST QUEUE (Sonner / Linear style) --- */}
      <div className="fixed top-16 right-4 z-[90] flex flex-col items-end gap-2 pointer-events-none">
        <AnimatePresence mode="popLayout">
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: -10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-auto min-w-[240px] max-w-[360px] px-3.5 py-2.5 rounded-xl text-[13px] font-medium flex items-center justify-between gap-3 bg-white text-zinc-800 border border-zinc-200/90 shadow-[0_8px_30px_rgba(0,0,0,0.08)] dark:bg-[#18181b] dark:text-zinc-100 dark:border-zinc-800 dark:shadow-[0_10px_32px_rgba(0,0,0,0.45)]"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span
                  className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                    t.type === 'error'
                      ? 'bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400'
                      : t.type === 'warning'
                      ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400'
                      : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400'
                  }`}
                >
                  {t.type === 'error' ? (
                    <AlertCircle size={15} />
                  ) : (
                    <CheckCircle2 size={15} />
                  )}
                </span>
                <span className="leading-snug truncate">{t.message}</span>
              </div>
              <button
                type="button"
                onClick={() => onDismissToast?.(t.id)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0 ml-1"
                title="Dismiss"
              >
                <X size={14} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* --- DELETE IMAGE MODEL CONFIRMATION MODAL --- */}
      <DeleteImageModelModal
        modelToDelete={imageModels.modelToDelete}
        setModelToDelete={imageModels.setModelToDelete}
        isDeletingModel={imageModels.isDeletingModel}
        handleDeleteModel={imageModels.handleDeleteModel}
      />

      <EditRequestModal
        editingMessage={chat.editingMessage}
        setEditingMessage={chat.setEditingMessage}
        submitEdit={chat.submitEdit}
      />

      {/* --- VOICE CHAT POPUP --- */}
      <VoiceChatModal
        isOpen={voice.isVoiceOpen}
        onClose={voice.closeVoiceMode}
        isSpeaking={tts.isSpeaking}
        isListening={voice.isListening}
        isLoading={chat.isLoading}
        toggleListening={voice.toggleListening}
        voiceTranscript={voice.voiceTranscript}
        onStopSpeaking={tts.stop}
        onOpenKeyboard={() => {
          voice.closeVoiceMode();
          setTimeout(() => {
            const textarea = document.querySelector('textarea');
            if (textarea) textarea.focus();
          }, 100);
        }}
        permissionDenied={voice.voicePermissionDenied}
      />

      <SearchModal
        isOpen={isSearchModalOpen}
        onClose={() => setIsSearchModalOpen(false)}
        chats={chat.chats}
        projects={chat.projects}
        activeChatId={chat.activeChatId}
        onSelectChat={(chatId) => {
          setActiveView('chat');
          chat.setActiveChatId(chatId);
          setSidebarOpen(true);
        }}
        onSelectProject={(projectId) => {
          setActiveView('chat');
          const projectChats = (chat.chats || [])
            .filter(c => !c.archived && c.projectId === projectId)
            .sort((a, b) => (b.createdAt || b.id || 0) - (a.createdAt || a.id || 0));
          if (projectChats.length > 0) {
            chat.setActiveChatId(projectChats[0].id);
          } else if (chat.createNewChatInProject) {
            chat.createNewChatInProject(projectId);
          }
          setSidebarOpen(true);
        }}
      />

      <SketchModal
        isOpen={isSketchOpen}
        onClose={() => setIsSketchOpen(false)}
        onAttachSketch={(file) => chat.attachFile?.(file)}
      />

      <LibraryPickerModal
        isOpen={isLibraryPickerOpen}
        onClose={() => setIsLibraryPickerOpen(false)}
        chats={chat.chats}
        onSelectImage={(file) => chat.attachFile?.(file)}
      />

      <PersonalizationModal
        isOpen={isPersonalizationOpen}
        onClose={() => setIsPersonalizationOpen(false)}
        triggerToast={triggerToast}
      />

      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      <RouterSetupGate
        isOpen={Boolean((models.routerStatusLoaded && !models.routerStatus?.app_unlocked) || models.offlineRouterGuardModel)}
        canDismiss={Boolean(models.routerStatus?.app_unlocked)}
        onClose={() => models.setOfflineRouterGuardModel(null)}
        routerModel={LLM_MODELS_CATALOG.find(m => m.id === 'gemma-4-e2b-router')}
        routerDownloadState={models.llmDownloadStates?.['gemma-4-e2b-router'] || {}}
        onDownloadRouter={(mId) => models.handleDownloadLlm(mId || 'gemma-4-e2b-router')}
        onPauseRouterDownload={(mId) => models.handlePauseLlmDownload?.(mId || 'gemma-4-e2b-router')}
        onCancelRouterDownload={(mId) => models.handleCancelLlmDownload?.(mId || 'gemma-4-e2b-router')}
        onAutoConnectCloudKey={models.connectAutoApiKey}
        pendingLocalModelName={models.offlineRouterGuardModel?.name || ''}
        hasCloudKey={Boolean(models.routerStatus?.has_cloud_key)}
      />
    </>
  );
}
