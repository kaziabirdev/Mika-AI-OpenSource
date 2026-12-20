import React from 'react';
import ApiKeysTab, { CLOUD_PROVIDERS_CONFIG } from './ApiKeysTab';

export { CLOUD_PROVIDERS_CONFIG };

/**
 * Dedicated Cloud APIs tab (Google Gemini, OpenAI, Anthropic Claude,
 * xAI Grok, OpenRouter, fal.ai, Replicate) in the Settings sidebar.
 */
export default function CloudApisTab({
  apiKeys = {},
  saveApiKeys,
  showKeyVisibility = {},
  setShowKeyVisibility,
  cloudProviders = CLOUD_PROVIDERS_CONFIG
}) {
  return (
    <div className="space-y-6">
      <ApiKeysTab
        apiKeys={apiKeys}
        saveApiKeys={saveApiKeys}
        showKeyVisibility={showKeyVisibility}
        setShowKeyVisibility={setShowKeyVisibility}
        cloudProviders={cloudProviders}
      />
    </div>
  );
}
