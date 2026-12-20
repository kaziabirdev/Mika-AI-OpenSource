import React from 'react';
import ModelSelectDropdown from '../ModelSelectDropdown';
import UniversalModelHub from '../UniversalModelHub';

export const INSTRUCTION_PRESETS = [
  {
    title: "Concise & Direct",
    text: "Be concise, direct, and actionable. Skip pleasantries and repeat questions. Avoid unsolicited moral disclaimers at the end."
  },
  {
    title: "Senior Engineer",
    text: "Act as a Senior Principal Software Engineer. Provide modern, clean, production-ready code with complete types and architectural trade-offs."
  },
  {
    title: "Creative Writer",
    text: "Write with vivid sensory descriptions, poetic prose, and engaging pacing. Avoid cliché tropes."
  },
  {
    title: "Academic Scholar",
    text: "Provide nuanced, logically structured analysis. Cite theories and counterarguments where appropriate, maintaining an objective scientific tone."
  }
];

export default function ModelsTab({
  t,
  defaultModel,
  handleDefaultModelChange,
  llmModelsCatalog,
  cloudModelsRegistry,
  llmDownloadStates = {},
  hardwareProfile = null,
  apiKeys = {},
  saveApiKeys,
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
  triggerToast,
  hasHfToken = false,
  onSaveHfToken,
  loadedLlmId,
  activeLlmId,
  setSettingsTab,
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
  autoLoadStartup,
  handleAutoLoadToggle
}) {
  return (
    <div className="space-y-6">
      {/* Default Startup Model */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider">
            {t('settings.models.default_model', 'DEFAULT MODEL')}
          </label>
        </div>
        <ModelSelectDropdown
          variant="settings"
          selectedModelId={defaultModel}
          onSelectModel={(modelId) => handleDefaultModelChange(modelId)}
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
          onShowToast={triggerToast}
          hasHfToken={hasHfToken}
          onSaveHfToken={onSaveHfToken}
          loadedLlmId={loadedLlmId}
          onConfigureApiKeys={() => setSettingsTab && setSettingsTab('API keys')}
          onDownloadLocalModel={(m) => {
            if (handleDownloadLlm) handleDownloadLlm(m.id);
            else if (setIsLlmSelectorOpen) setIsLlmSelectorOpen(true);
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
          hasWallpaper={false}
        />
        <div className="flex items-center justify-between mt-2 pt-1 text-xs">
          <span className="text-[11px] text-gray-500 dark:text-gray-400 font-normal">
            Auto-load on startup
          </span>
          <button
            type="button"
            onClick={() => handleAutoLoadToggle()}
            className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${autoLoadStartup ? 'bg-emerald-600' : 'bg-gray-300 dark:bg-gray-700'}`}
            role="switch"
            aria-checked={autoLoadStartup}
            title="Auto-load model on startup"
          >
            <span className={`pointer-events-none inline-block h-3 w-3 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${autoLoadStartup ? 'translate-x-3' : 'translate-x-0'}`} />
          </button>
        </div>
      </div>

      {/* Universal Local Model Hub */}
      <div className="pt-4 border-t border-gray-200 dark:border-[#2a3038] space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold text-gray-600 dark:text-[#8b949e] uppercase tracking-wider">
              Universal Local Model Hub
            </h3>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
              Download Vision (`@desktop`), Whisper STT, Reasoning & Chat models, fetch any Hugging Face GGUF repo, or import local files.
            </p>
          </div>
        </div>
        <UniversalModelHub
          variant="embedded"
          families={modelHubFamilies}
          customModels={customHubModels}
          hubHardware={hubHardware}
          hardwareProfile={hardwareProfile}
          llmDownloadStates={llmDownloadStates}
          activeLlmId={activeLlmId || defaultModel}
          loadedLlmId={loadedLlmId}
          hasHfToken={hasHfToken}
          onRefreshModels={refreshLlmModels}
          handleDownloadLlm={handleDownloadLlm}
          handlePauseLlmDownload={handlePauseLlmDownload}
          handleCancelLlmDownload={handleCancelLlmDownload}
          handleRetryLlmDownload={handleRetryLlmDownload}
          handleDeleteLlmModel={handleDeleteLlmModel}
          handleSelectLlmModel={handleSelectLlmModel}
          handleStartHfDownload={handleStartHfDownload}
          handleImportLocalModel={handleImportLocalModel}
          setDeleteTargetModel={onDeleteLocalModel}
        />
      </div>
    </div>
  );
}
