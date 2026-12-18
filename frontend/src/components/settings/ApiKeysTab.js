import React, { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../utils/apiConfig';
import { ExternalLink, Eye, EyeOff, X } from 'lucide-react';

export const CLOUD_PROVIDERS_CONFIG = [
  {
    key: 'gemini',
    name: 'Google Gemini',
    models: 'gemini-4-carbon, gemini-4-neon, gemini-3.8-flash',
    placeholder: 'AIzaSy...',
    docsUrl: 'https://aistudio.google.com/app/apikey',
    description: 'Access Gemini 4 Carbon, Gemini 4 Neon, and Gemini 3.8 Flash via Google AI Studio.'
  },
  {
    key: 'openai',
    name: 'OpenAI',
    models: 'gpt-6.2-sol, gpt-6.1-terra, gpt-6-luna',
    placeholder: 'sk-...',
    docsUrl: 'https://platform.openai.com/api-keys',
    description: 'Access GPT-6.2 Sol, GPT-6.1 Terra, and GPT-6 Luna with your OpenAI account.'
  },
  {
    key: 'anthropic',
    name: 'Anthropic Claude',
    models: 'claude-fable-5-2, claude-opus-5-5, claude-sonnet-5-5',
    placeholder: 'sk-ant-api03-...',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    description: 'Access Claude Fable 5.2, Opus 5.5, and Sonnet 5.5 for frontier reasoning and coding.'
  },
  {
    key: 'grok',
    name: 'xAI Grok',
    models: 'grok-3, grok-2',
    placeholder: 'xai-...',
    docsUrl: 'https://console.x.ai/',
    description: 'Access Grok 3 frontier intelligence directly from xAI.'
  },
  {
    key: 'openrouter',
    name: 'OpenRouter',
    models: 'openrouter/auto, deepseek, llama-3',
    placeholder: 'sk-or-v1-...',
    docsUrl: 'https://openrouter.ai/keys',
    description: 'Unified key to access top open and proprietary models via a single API endpoint.'
  },
  {
    key: 'fal',
    name: 'fal.ai',
    models: 'LTX-Video, MusicGen',
    placeholder: 'fal_...',
    docsUrl: 'https://fal.ai/dashboard/keys',
    description: 'Cloud Video (LTX-Video) and Music (MusicGen) generation via fal.ai.'
  },
  {
    key: 'replicate',
    name: 'Replicate',
    models: 'LTX-Video, MusicGen',
    placeholder: 'r8_...',
    docsUrl: 'https://replicate.com/account/api-tokens',
    description: 'Cloud Video and Music generation hosted on Replicate.'
  }
];

export default function ApiKeysTab({
  apiKeys = {},
  saveApiKeys,
  showKeyVisibility = {},
  setShowKeyVisibility,
  cloudProviders = CLOUD_PROVIDERS_CONFIG
}) {
  const [vaultConfigured, setVaultConfigured] = useState({});

  useEffect(() => {
    fetch(`${API_BASE_URL}/api/settings/keys`)
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data?.configured) {
          setVaultConfigured(data.configured);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 -mt-4 mb-4">
        Configure cloud API keys to access frontier models. Keys are synced to your local encrypted backend vault and browser.
      </p>

      <div className="space-y-4">
        {cloudProviders.map(prov => {
          const isConfigured = Boolean((apiKeys[prov.key] && apiKeys[prov.key].trim()) || vaultConfigured[prov.key]);
          const isVisible = Boolean(showKeyVisibility[prov.key]);
          return (
            <div key={prov.key} className="space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-gray-800 dark:text-[#e6edf3]">{prov.name}</span>
                  {isConfigured ? (
                    <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 px-2 py-0.5 rounded-full">
                      Connected
                    </span>
                  ) : (
                    <span className="text-[10px] font-medium text-gray-500 dark:text-[#8b949e] bg-gray-100 dark:bg-[#232a33] border border-transparent dark:border-[#2e3640] px-2 py-0.5 rounded-full">
                      Not connected
                    </span>
                  )}
                </div>
                <a
                  href={prov.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-gray-500 dark:text-[#8b949e] hover:text-emerald-600 dark:hover:text-emerald-400 inline-flex items-center gap-1 transition-colors"
                >
                  <span>Get key</span>
                  <ExternalLink size={11} />
                </a>
              </div>

              <p className="text-[11px] text-gray-500 dark:text-[#8b949e]">{prov.description}</p>

              <div className="relative flex items-center">
                <input
                  type={isVisible ? 'text' : 'password'}
                  value={apiKeys[prov.key] || ''}
                  onChange={(e) => {
                    const next = { ...apiKeys, [prov.key]: e.target.value.trim() };
                    if (saveApiKeys) saveApiKeys(next);
                  }}
                  placeholder={prov.placeholder}
                  autoComplete="new-password"
                  spellCheck={false}
                  data-lpignore="true"
                  data-1p-ignore="true"
                  className="w-full text-xs px-3 py-2 bg-white dark:bg-[#1c2128] border border-gray-200 dark:border-[#2a3038] rounded-lg outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 pr-16 text-gray-800 dark:text-[#e6edf3] placeholder-gray-400 dark:placeholder-gray-500 transition-all"
                />
                <div className="absolute right-2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowKeyVisibility(prev => ({ ...prev, [prov.key]: !prev[prov.key] }))}
                    className="p-1 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 cursor-pointer"
                    title={isVisible ? "Hide key" : "Show key"}
                  >
                    {isVisible ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  {isConfigured && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = { ...apiKeys, [prov.key]: '' };
                        setVaultConfigured(prev => ({ ...prev, [prov.key]: false }));
                        if (saveApiKeys) saveApiKeys(next, true);
                      }}
                      className="p-1 text-gray-400 hover:text-red-600 cursor-pointer"
                      title="Clear key"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="pt-2 flex justify-end">
        <button
          type="button"
          onClick={() => {
            const cleared = { openai: '', anthropic: '', gemini: '', grok: '', openrouter: '', fal: '', replicate: '' };
            setVaultConfigured({});
            if (saveApiKeys) saveApiKeys(cleared, true);
          }}
          className="text-xs text-gray-400 hover:text-red-600 cursor-pointer transition-colors"
        >
          Clear all keys
        </button>
      </div>
    </div>
  );
}
