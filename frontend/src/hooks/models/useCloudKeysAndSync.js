import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { API_BASE_URL } from '../../utils/apiConfig';
import { LLM_MODELS_CATALOG, CLOUD_MODELS_REGISTRY } from '../../constants/models';
import { isModelSupported } from '../../utils/modelCapabilities';
import { isBackendRouterModel } from '../../utils/backendRouterModel';

export const PROVIDER_KEY_ALIASES = {
  google: 'gemini',
  xai: 'grok',
  claude: 'anthropic'
};

export const normalizeProviderKey = (providerKey) => {
  const low = String(providerKey || '').trim().toLowerCase();
  return PROVIDER_KEY_ALIASES[low] || low;
};

export function useCloudKeysAndSync({
  activeLlmId,
  setActiveLlmId,
  hardwareProfile,
  llmDownloadStates,
  refreshRouterStatus
}) {
  // BYOK Provider API Keys State
  const [apiKeys, setApiKeys] = useState(() => {
    try {
      const saved = localStorage.getItem('mika_api_keys');
      return saved ? JSON.parse(saved) : {
        openai: '',
        anthropic: '',
        gemini: '',
        grok: '',
        openrouter: '',
        groq: '',
        deepseek: '',
        fal: '',
        replicate: ''
      };
    } catch {
      return {
        openai: '',
        anthropic: '',
        gemini: '',
        grok: '',
        openrouter: '',
        groq: '',
        deepseek: '',
        fal: '',
        replicate: ''
      };
    }
  });

  const [backendKeyStatus, setBackendKeyStatus] = useState({});
  const [cloudModelHealth, setCloudModelHealth] = useState({});
  const [syncedCloudModels, setSyncedCloudModels] = useState(() => {
    try {
      const saved = localStorage.getItem('mika_synced_cloud_models');
      const parsed = saved ? JSON.parse(saved) : {};
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  });
  const [syncingProviders, setSyncingProviders] = useState({});
  const [customCloudModels, setCustomCloudModels] = useState(() => {
    try {
      const saved = localStorage.getItem('mika_custom_cloud_models');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const apiKeysRef = useRef(apiKeys);
  useEffect(() => {
    apiKeysRef.current = apiKeys;
  }, [apiKeys]);

  const refreshCloudModelHealth = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/cloud/models/health`);
      if (!res.ok) return {};
      const data = await res.json().catch(() => ({}));
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        setCloudModelHealth(data);
        return data;
      }
    } catch {}
    return {};
  }, []);

  useEffect(() => {
    refreshCloudModelHealth();
  }, [refreshCloudModelHealth]);

  const syncCloudModels = useCallback(async (providerKey, forceRefresh = false, overrideKey = null) => {
    const prov = String(providerKey || '').trim().toLowerCase();
    if (!prov) return [];
    setSyncingProviders(prev => ({ ...prev, [prov]: true }));
    try {
      const headers = {};
      const localKey = String(overrideKey || apiKeysRef.current?.[prov] || '').trim();
      if (localKey) {
        headers['X-API-Key'] = localKey;
      }
      const res = await fetch(
        `${API_BASE_URL}/api/models/cloud/sync?provider=${encodeURIComponent(prov)}${forceRefresh ? '&refresh=1' : ''}`,
        { headers }
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.models)) {
          setSyncedCloudModels(prev => {
            const next = { ...prev, [prov]: data.models };
            try { localStorage.setItem('mika_synced_cloud_models', JSON.stringify(next)); } catch (_) {}
            return next;
          });
          return data.models;
        }
      }
    } catch (err) {
      console.warn(`Live model sync failed for ${prov}:`, err);
    } finally {
      setSyncingProviders(prev => ({ ...prev, [prov]: false }));
    }
    return [];
  }, []);

  const addCustomCloudModel = useCallback((providerKey, providerName, rawModelId) => {
    const cleanId = String(rawModelId || '').trim();
    const prov = String(providerKey || '').trim().toLowerCase();
    if (!cleanId || !prov) return null;

    const newEntry = {
      id: cleanId,
      name: cleanId,
      provider: providerName || prov,
      providerKey: prov,
      badge: 'Custom',
      isCloud: true,
      isCustom: true
    };

    setCustomCloudModels(prev => {
      const filtered = (prev || []).filter(m => !(m.id.toLowerCase() === cleanId.toLowerCase() && m.providerKey === prov));
      const next = [newEntry, ...filtered];
      try {
        localStorage.setItem('mika_custom_cloud_models', JSON.stringify(next));
      } catch (_) {}
      return next;
    });
    return newEntry;
  }, []);

  const saveApiKeys = async (newKeys) => {
    setApiKeys(newKeys);
    try {
      localStorage.setItem('mika_api_keys', JSON.stringify(newKeys));
    } catch (e) {
      console.warn("Failed saving API keys:", e);
    }

    // Sync each provider key with backend vault (/api/settings/keys)
    const providers = Object.keys(newKeys || {});
    for (const provider of providers) {
      const val = (newKeys[provider] || '').trim();
      const prevVal = (apiKeys[provider] || '').trim();
      if (val === prevVal && val === '') continue;
      if (!val && prevVal) {
        try {
          const res = await fetch(`${API_BASE_URL}/api/cloud/keys/${encodeURIComponent(provider)}`, {
            method: 'DELETE'
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.configured) setBackendKeyStatus(data.configured);
            refreshRouterStatus();
          }
        } catch (_) {}
        setSyncedCloudModels(prev => {
          const next = { ...prev };
          delete next[provider];
          try { localStorage.setItem('mika_synced_cloud_models', JSON.stringify(next)); } catch (_) {}
          return next;
        });
      } else if (val && val !== prevVal) {
        try {
          const res = await fetch(`${API_BASE_URL}/api/settings/keys`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ provider, key: val, action: 'save' })
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.configured) setBackendKeyStatus(data.configured);
            // Auto-fetch live models for the newly connected provider
            syncCloudModels(provider, true, val);
            refreshRouterStatus();
          } else {
            const errData = await res.json().catch(() => ({}));
            return { ok: false, error: errData.error || `Failed to save ${provider} key` };
          }
        } catch (err) {
          return { ok: false, error: err?.message || 'Network error saving key' };
        }
      }
    }
    return { ok: true };
  };

  const allCloudModels = useMemo(() => {
    const syncedFlat = Object.values(syncedCloudModels || {}).flat();
    const map = new Map();
    for (const m of CLOUD_MODELS_REGISTRY) {
      if (m?.id) map.set(m.id.toLowerCase(), m);
    }
    for (const m of syncedFlat) {
      if (m?.id && !map.has(m.id.toLowerCase())) {
        map.set(m.id.toLowerCase(), m);
      }
    }
    for (const m of customCloudModels) {
      if (m?.id) map.set(m.id.toLowerCase(), m);
    }
    return Array.from(map.values());
  }, [syncedCloudModels, customCloudModels]);

  const removeCloudApiKey = useCallback(async (providerKey) => {
    const prov = normalizeProviderKey(providerKey);
    if (!prov) return { ok: false, error: 'Invalid provider' };

    try {
      const res = await fetch(`${API_BASE_URL}/api/cloud/keys/${encodeURIComponent(prov)}`, {
        method: 'DELETE'
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        return { ok: false, error: errData.error || `Failed to remove ${prov} API key` };
      }
      const data = await res.json().catch(() => ({}));
      if (data?.configured) {
        setBackendKeyStatus(data.configured);
      } else {
        setBackendKeyStatus(prev => ({ ...prev, [prov]: false }));
      }
      refreshRouterStatus();
    } catch (err) {
      return { ok: false, error: err?.message || 'Network error removing API key' };
    }

    const purgeAliases = (obj) => {
      const next = { ...(obj || {}) };
      delete next[prov];
      Object.entries(PROVIDER_KEY_ALIASES).forEach(([alias, canonical]) => {
        if (canonical === prov) delete next[alias];
      });
      return next;
    };

    setApiKeys(prev => {
      const next = purgeAliases(prev);
      next[prov] = '';
      try { localStorage.setItem('mika_api_keys', JSON.stringify(next)); } catch (_) {}
      return next;
    });

    const prevProviderModels = syncedCloudModels?.[prov] || [];
    setSyncedCloudModels(prev => {
      const next = purgeAliases(prev);
      try { localStorage.setItem('mika_synced_cloud_models', JSON.stringify(next)); } catch (_) {}
      return next;
    });

    const normActive = String(activeLlmId || '').trim().toLowerCase();
    const matchesPrevSynced = prevProviderModels.some(m => String(m?.id || '').toLowerCase() === normActive);
    const matchesRegistry = CLOUD_MODELS_REGISTRY.some(m => String(m?.id || '').toLowerCase() === normActive && normalizeProviderKey(m.providerKey) === prov);
    const matchesCustom = (customCloudModels || []).some(m => String(m?.id || '').toLowerCase() === normActive && normalizeProviderKey(m.providerKey) === prov);
    const matchesPrefix =
      (prov === 'openai' && /^(gpt-|o1|o3|o4|chatgpt-)/.test(normActive)) ||
      (prov === 'anthropic' && normActive.startsWith('claude-')) ||
      (prov === 'gemini' && normActive.startsWith('gemini-')) ||
      (prov === 'grok' && normActive.startsWith('grok-')) ||
      (prov === 'openrouter' && normActive.startsWith('openrouter/')) ||
      (prov === 'deepseek' && (normActive === 'deepseek-chat' || normActive === 'deepseek-reasoner'));

    let resetToModelId = null;
    if (matchesPrevSynced || matchesRegistry || matchesCustom || matchesPrefix) {
      const readyLocalCandidates = LLM_MODELS_CATALOG.filter(m =>
        llmDownloadStates?.[m.id]?.status === 'downloaded' && isModelSupported(m, hardwareProfile)
      );
      // Prefer a real chat model; never fall back to the backend-only router.
      const readyLocal = readyLocalCandidates.find(m => !isBackendRouterModel(m)) || null;
      const fallbackId = readyLocal?.id || 'phi-4';
      setActiveLlmId(fallbackId);
      try { localStorage.setItem('mika_active_llm', fallbackId); } catch (_) {}
      resetToModelId = fallbackId;
    }

    return { ok: true, provider: prov, resetToModelId };
  }, [activeLlmId, setActiveLlmId, customCloudModels, hardwareProfile, llmDownloadStates, syncedCloudModels, refreshRouterStatus]);

  const connectAutoApiKey = useCallback(async (rawKey, providerOverride = null) => {
    const trimmed = String(rawKey || '').trim();
    if (!trimmed) {
      return { ok: false, error: 'Please paste an API key.', needs_manual_provider: false };
    }

    try {
      const body = { key: trimmed };
      if (providerOverride) body.provider = normalizeProviderKey(providerOverride);
      const res = await fetch(`${API_BASE_URL}/api/cloud/keys/auto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          error: data?.error || `Failed to connect API key (${res.status})`,
          needs_manual_provider: Boolean(data?.needs_manual_provider)
        };
      }

      const prov = normalizeProviderKey(data.provider);
      setApiKeys(prev => {
        const next = { ...(prev || {}), [prov]: trimmed };
        try { localStorage.setItem('mika_api_keys', JSON.stringify(next)); } catch (_) {}
        return next;
      });
      if (data.configured) {
        setBackendKeyStatus(data.configured);
      } else {
        setBackendKeyStatus(prev => ({ ...prev, [prov]: true }));
      }
      refreshRouterStatus();
      if (Array.isArray(data.models)) {
        setSyncedCloudModels(prev => {
          const next = { ...(prev || {}), [prov]: data.models };
          try { localStorage.setItem('mika_synced_cloud_models', JSON.stringify(next)); } catch (_) {}
          return next;
        });
      }

      return {
        ok: true,
        provider: prov,
        provider_label: data.provider_label || prov,
        models: data.models || []
      };
    } catch (err) {
      return {
        ok: false,
        error: err?.message || 'Network error validating API key.',
        needs_manual_provider: false
      };
    }
  }, [refreshRouterStatus]);

  const anyConnectedCloudProvider = useMemo(() => {
    const provs = ['openai', 'anthropic', 'gemini', 'grok', 'openrouter', 'groq', 'deepseek'];
    return provs.some((p) => Boolean(backendKeyStatus?.[p]));
  }, [backendKeyStatus]);

  // Load configured cloud API key status from backend vault, prune stale caches, and sync connected providers
  useEffect(() => {
    fetch(`${API_BASE_URL}/api/settings/keys`)
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data?.configured) {
          setBackendKeyStatus(data.configured);

          const isConfiguredOnBackend = (rawKey) => {
            const norm = normalizeProviderKey(rawKey);
            if (Object.prototype.hasOwnProperty.call(data.configured, norm)) {
              return Boolean(data.configured[norm]);
            }
            if (Object.prototype.hasOwnProperty.call(data.configured, rawKey)) {
              return Boolean(data.configured[rawKey]);
            }
            return null;
          };

          setSyncedCloudModels(prev => {
            if (!prev || typeof prev !== 'object') return prev;
            let changed = false;
            const next = { ...prev };
            Object.keys(next).forEach((k) => {
              if (isConfiguredOnBackend(k) === false) {
                delete next[k];
                changed = true;
              }
            });
            if (changed) {
              try { localStorage.setItem('mika_synced_cloud_models', JSON.stringify(next)); } catch (_) {}
              return next;
            }
            return prev;
          });

          setApiKeys(prev => {
            if (!prev || typeof prev !== 'object') return prev;
            let changed = false;
            const next = { ...prev };
            Object.keys(next).forEach((k) => {
              if (isConfiguredOnBackend(k) === false && next[k]) {
                next[k] = '';
                changed = true;
              }
            });
            if (changed) {
              try { localStorage.setItem('mika_api_keys', JSON.stringify(next)); } catch (_) {}
              return next;
            }
            return prev;
          });

          Object.entries(data.configured).forEach(([prov, isConfigured]) => {
            if (isConfigured && ['openai', 'anthropic', 'gemini', 'grok', 'openrouter', 'groq', 'deepseek'].includes(prov)) {
              syncCloudModels(prov, false);
            }
          });
        }
      })
      .catch(() => {});
  }, [syncCloudModels]);

  return {
    apiKeys,
    setApiKeys,
    backendKeyStatus,
    cloudModelHealth,
    refreshCloudModelHealth,
    syncedCloudModels,
    syncingProviders,
    customCloudModels,
    allCloudModels,
    anyConnectedCloudProvider,
    syncCloudModels,
    addCustomCloudModel,
    saveApiKeys,
    removeCloudApiKey,
    connectAutoApiKey
  };
}
