import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { API_BASE_URL } from '../../utils/apiConfig';
import { isModelSupported, getModelUnsupportedReason } from '../../utils/modelCapabilities';
import {
  CLOUD_PROVIDERS_LIST,
  PROVIDER_KEY_ALIASES,
  normalizeProviderKey,
  isSpecializedCloudModel,
  normalizeModelId,
  getDisplayModelName
} from './modelDropdownConstants';

export function useDropdownKeysAndFlyout({
  isOpen,
  setIsOpen,
  activeTab,
  setActiveTab,
  showIncompatible,
  setShowIncompatible,
  setSearchQuery,
  selectedModelId,
  onSelectModel,
  llmModelsCatalog,
  cloudModelsRegistry,
  llmDownloadStates,
  hardwareProfile,
  apiKeys,
  saveApiKeys,
  onRemoveCloudKey,
  onAutoConnectCloudKey,
  onShowToast,
  backendKeyStatus,
  onRefreshCloudHealth,
  autoAgentSupported,
  syncedCloudModels,
  syncingProviders,
  customCloudModels,
  onSyncCloudModels,
  onAddCustomCloudModel,
  hasHfToken,
  onSaveHfToken,
  onDownloadLocalModel
}) {
  const [isWideViewport, setIsWideViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true
  );

  // Inline Cloud API Key Entry State
  const [editingProvider, setEditingProvider] = useState(null); // { provider, providerKey }
  const [providerKeyInput, setProviderKeyInput] = useState('');
  const [showProviderKey, setShowProviderKey] = useState(false);
  const [isSavingProviderKey, setIsSavingProviderKey] = useState(false);
  const [providerKeyError, setProviderKeyError] = useState(null);
  const [localSavedProviders, setLocalSavedProviders] = useState({});
  const [confirmRemoveProvider, setConfirmRemoveProvider] = useState(null); // providerKey
  const [removingProvider, setRemovingProvider] = useState(null);
  const [expandedSpecialized, setExpandedSpecialized] = useState({});
  const [specializedFlyout, setSpecializedFlyout] = useState(null);
  const autoSyncedOnOpenRef = useRef({});
  const prevIsOpenRef = useRef(false);

  // Universal Smart API Key Box State
  const [universalKeyInput, setUniversalKeyInput] = useState('');
  const [showUniversalKey, setShowUniversalKey] = useState(false);
  const [isConnectingUniversalKey, setIsConnectingUniversalKey] = useState(false);
  const [universalKeyError, setUniversalKeyError] = useState(null);
  const [needsManualProvider, setNeedsManualProvider] = useState(false);
  const [manualProviderChoice, setManualProviderChoice] = useState('openai');

  // Inline Custom Cloud Model ID Entry State
  const [addingCustomProvider, setAddingCustomProvider] = useState(null);
  const [customModelIdInput, setCustomModelIdInput] = useState('');
  const [localCustomCloudModels, setLocalCustomCloudModels] = useState(() => {
    try {
      const saved = localStorage.getItem('mika_custom_cloud_models');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // Inline HF Token Entry State
  const [editingHfModelId, setEditingHfModelId] = useState(null);
  const [hfTokenInput, setHfTokenInput] = useState('');
  const [showHfToken, setShowHfToken] = useState(false);
  const [isSavingHfToken, setIsSavingHfToken] = useState(false);
  const [hfTokenError, setHfTokenError] = useState(null);
  const [localHfTokenSaved, setLocalHfTokenSaved] = useState(false);

  const dropdownRef = useRef(null);
  const dropdownPanelRef = useRef(null);
  const specializedFlyoutRef = useRef(null);
  const specializedCloseTimerRef = useRef(null);
  const searchInputRef = useRef(null);

  const clearSpecializedCloseTimer = useCallback(() => {
    if (specializedCloseTimerRef.current) {
      clearTimeout(specializedCloseTimerRef.current);
      specializedCloseTimerRef.current = null;
    }
  }, []);

  const scheduleCloseSpecializedFlyout = useCallback(() => {
    clearSpecializedCloseTimer();
    specializedCloseTimerRef.current = setTimeout(() => {
      setSpecializedFlyout(null);
    }, 170);
  }, [clearSpecializedCloseTimer]);

  const getRightFlyoutGeometry = useCallback((triggerEl, modelCount) => {
    if (typeof window === 'undefined' || !triggerEl) return { canFlyout: false };
    const panelRect = dropdownPanelRef.current?.getBoundingClientRect();
    const triggerRect = triggerEl.getBoundingClientRect();
    const anchorRight = panelRect ? panelRect.right : triggerRect.right;
    const liveBrowserAside = document.querySelector('aside[aria-label="Live Browser Panel"]');
    const browserLeft = liveBrowserAside ? liveBrowserAside.getBoundingClientRect().left : window.innerWidth;
    const rightBoundary = Math.min(window.innerWidth, browserLeft > 0 ? browserLeft : window.innerWidth);
    const availableRight = rightBoundary - anchorRight - 10;
    if (availableRight < 280) {
      return { canFlyout: false };
    }
    const width = Math.min(316, Math.max(264, availableRight));
    const maxHeight = Math.min(400, window.innerHeight - 24);
    const estimatedHeight = Math.min(maxHeight, 56 + Math.max(1, modelCount || 1) * 52);
    const left = anchorRight + 8;
    const top = Math.max(12, Math.min(triggerRect.top - 8, window.innerHeight - estimatedHeight - 12));
    return { canFlyout: true, top, left, width, maxHeight };
  }, []);

  const openSpecializedFlyoutForGroup = useCallback((group, triggerEl, fromClick = false) => {
    clearSpecializedCloseTimer();
    if (!group || !triggerEl) return;
    const geo = getRightFlyoutGeometry(triggerEl, group.specializedModels?.length || 1);
    if (!geo.canFlyout) {
      setSpecializedFlyout(null);
      if (fromClick) {
        setExpandedSpecialized(prev => ({
          ...prev,
          [group.providerKey]: !prev?.[group.providerKey]
        }));
      }
      return;
    }

    setShowIncompatible(false);
    setSpecializedFlyout(prev => {
      if (
        fromClick &&
        prev?.providerKey === group.providerKey &&
        Date.now() - (prev.openedAt || 0) > 250
      ) {
        return null;
      }
      return {
        providerKey: group.providerKey,
        provider: group.provider,
        models: group.specializedModels || [],
        top: geo.top,
        left: geo.left,
        width: geo.width,
        maxHeight: geo.maxHeight,
        openedAt: prev?.providerKey === group.providerKey ? (prev.openedAt || Date.now()) : Date.now()
      };
    });
  }, [clearSpecializedCloseTimer, getRightFlyoutGeometry, setShowIncompatible]);

  useEffect(() => () => clearSpecializedCloseTimer(), [clearSpecializedCloseTimer]);

  const effectiveHasHfToken = Boolean(hasHfToken || localHfTokenSaved);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target) &&
        (!specializedFlyoutRef.current || !specializedFlyoutRef.current.contains(e.target))
      ) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, setIsOpen]);

  // Track >= 900px viewport for Side Flyout vs. inline narrow-window fallback
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 900px)');
    const update = () => setIsWideViewport(mq.matches);
    update();
    if (mq.addEventListener) {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  // Handle Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        if (editingProvider) {
          setEditingProvider(null);
          setProviderKeyInput('');
          setShowProviderKey(false);
          setProviderKeyError(null);
          return;
        }
        if (addingCustomProvider) {
          setAddingCustomProvider(null);
          setCustomModelIdInput('');
          return;
        }
        if (editingHfModelId) {
          setEditingHfModelId(null);
          setHfTokenInput('');
          setShowHfToken(false);
          setHfTokenError(null);
          return;
        }
        if (specializedFlyout) {
          setSpecializedFlyout(null);
          return;
        }
        if (showIncompatible) {
          setShowIncompatible(false);
          return;
        }
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, editingProvider, addingCustomProvider, editingHfModelId, specializedFlyout, showIncompatible, setShowIncompatible, setIsOpen]);

  // Helper: check if a local model is downloaded & installed
  const isLocalModelReady = useCallback((m) => {
    if (!m) return false;
    const downloadState = llmDownloadStates[m.id] || llmDownloadStates[normalizeModelId(m.id)];
    return Boolean(
      downloadState?.status === 'downloaded' ||
      downloadState?.downloaded === true
    );
  }, [llmDownloadStates]);

  // Helper: check if a local model is supported by hardware
  const isLocalModelCompatible = useCallback((m) => {
    if (!m) return false;
    if (m.isCloud || m.is_cloud) return true;
    const downloadState = llmDownloadStates[m.id] || llmDownloadStates[normalizeModelId(m.id)];
    if (typeof downloadState?.compatible === 'boolean') {
      return downloadState.compatible;
    }
    if (typeof downloadState?.is_supported === 'boolean') {
      return downloadState.is_supported;
    }
    if (typeof m.is_supported === 'boolean') {
      return m.is_supported;
    }
    return isModelSupported(m, hardwareProfile);
  }, [llmDownloadStates, hardwareProfile]);

  // Helper: get unsupported reason string
  const getLocalModelReason = useCallback((m) => {
    if (!m) return '';
    const downloadState = llmDownloadStates[m.id] || llmDownloadStates[normalizeModelId(m.id)];
    return downloadState?.incompatibility_reason || downloadState?.lock_reason || downloadState?.unsupported_reason || m.incompatibility_reason || m.lock_reason || m.unsupported_reason || getModelUnsupportedReason(m, hardwareProfile);
  }, [llmDownloadStates, hardwareProfile]);

  useEffect(() => {
    setLocalSavedProviders({});
  }, [backendKeyStatus]);

  // Helper: check if a cloud provider has a valid API key confirmed by the backend vault
  const isProviderConnected = useCallback((providerKey) => {
    const prov = normalizeProviderKey(providerKey);
    if (!prov) return false;
    if (localSavedProviders[prov] === true) return true;
    if (localSavedProviders[prov] === false) return false;

    const keysToCheck = [prov];
    Object.entries(PROVIDER_KEY_ALIASES).forEach(([alias, canonical]) => {
      if (canonical === prov) keysToCheck.push(alias);
    });

    if (backendKeyStatus && typeof backendKeyStatus === 'object') {
      return keysToCheck.some(k => Boolean(backendKeyStatus[k]));
    }
    return false;
  }, [backendKeyStatus, localSavedProviders]);

  const isCloudModelReady = useCallback((m) => {
    if (!m) return false;
    return isProviderConnected(m.providerKey);
  }, [isProviderConnected]);

  // Deduplicate local models strictly by normalized ID and display signature
  const deduplicatedLocalModels = useMemo(() => {
    const bySignature = new Map();

    const scoreModel = (m) => {
      let score = 0;
      if (isLocalModelReady(m)) score += 8;
      if (isLocalModelCompatible(m)) score += 4;
      if (m.description) score += 1;
      return score;
    };

    for (const m of llmModelsCatalog) {
      if (!m || m.isCloud || m.is_cloud) continue;
      const normId = normalizeModelId(m.id);
      const signature = `${getDisplayModelName(m.name, m.parameters).toLowerCase()}::${String(m.parameters || '').trim().toLowerCase()}`;
      const existing = bySignature.get(signature);

      if (!existing || scoreModel(m) > scoreModel(existing)) {
        bySignature.set(signature, { ...m, _normId: normId });
      }
    }

    const seenIds = new Set();
    const seenSignatures = new Set();
    const result = [];
    for (const [sig, m] of bySignature.entries()) {
      if (!seenIds.has(m._normId) && !seenSignatures.has(sig)) {
        seenIds.add(m._normId);
        seenSignatures.add(sig);
        result.push(m);
      }
    }
    return result;
  }, [llmModelsCatalog, isLocalModelReady, isLocalModelCompatible]);

  // Connected providers expose ONLY live auto-detected models + user custom model IDs.
  const deduplicatedCloudModels = useMemo(() => {
    const seen = new Set();
    const result = [];
    const mergedCustom = [...(customCloudModels || []), ...(localCustomCloudModels || [])];

    const addIfNew = (m) => {
      if (!m || !m.id) return;
      const normId = normalizeModelId(m.id);
      if (!seen.has(normId)) {
        seen.add(normId);
        result.push(m);
      }
    };

    for (const p of CLOUD_PROVIDERS_LIST) {
      if (!isProviderConnected(p.providerKey)) continue;
      for (const m of mergedCustom) {
        if (m?.providerKey === p.providerKey) addIfNew(m);
      }
      for (const m of (syncedCloudModels?.[p.providerKey] || [])) {
        addIfNew(m);
      }
    }
    return result;
  }, [syncedCloudModels, customCloudModels, localCustomCloudModels, isProviderConnected]);

  const autoSmartModel = useMemo(() => ({
    id: 'auto',
    name: 'Auto (Smart)',
    provider: 'Smart Router',
    providerKey: 'auto',
    badge: 'Self-Healing',
    isAuto: true,
    isCloud: false,
    autoAgentSupported
  }), [autoAgentSupported]);

  // Resolve currently active / selected model object
  const activeModelObj = useMemo(() => {
    const normSelected = normalizeModelId(selectedModelId);
    if (normSelected === 'auto') {
      return autoSmartModel;
    }
    const local = deduplicatedLocalModels.find(m => normalizeModelId(m.id) === normSelected);
    if (local) return { ...local, isLocal: true };
    const cloud = deduplicatedCloudModels.find(m => normalizeModelId(m.id) === normSelected)
      || Object.values(syncedCloudModels || {}).flat().find(m => m?.id && normalizeModelId(m.id) === normSelected)
      || [...(customCloudModels || []), ...(localCustomCloudModels || [])].find(m => m?.id && normalizeModelId(m.id) === normSelected)
      || cloudModelsRegistry.find(m => m?.id && normalizeModelId(m.id) === normSelected);
    if (cloud) return { ...cloud, isCloud: true };
    return { ...(deduplicatedLocalModels[0] || llmModelsCatalog[0]), isLocal: true };
  }, [selectedModelId, autoSmartModel, deduplicatedLocalModels, deduplicatedCloudModels, syncedCloudModels, customCloudModels, localCustomCloudModels, cloudModelsRegistry, llmModelsCatalog]);

  // Auto-sync connected providers that don't have cached models yet when opening Cloud API tab
  useEffect(() => {
    if (!isOpen || activeTab !== 'cloud' || typeof onSyncCloudModels !== 'function') return;
    for (const p of CLOUD_PROVIDERS_LIST) {
      if (!isProviderConnected(p.providerKey)) continue;
      const hasCached = Array.isArray(syncedCloudModels?.[p.providerKey]) && syncedCloudModels[p.providerKey].length > 0;
      const isSyncing = Boolean(syncingProviders?.[p.providerKey]);
      if (!hasCached && !isSyncing && !autoSyncedOnOpenRef.current[p.providerKey]) {
        autoSyncedOnOpenRef.current[p.providerKey] = true;
        onSyncCloudModels(p.providerKey, false);
      }
    }
  }, [isOpen, activeTab, isProviderConnected, syncedCloudModels, syncingProviders, onSyncCloudModels]);

  // Reset inline UI states ONLY when dropdown opens/closes
  useEffect(() => {
    const wasOpen = prevIsOpenRef.current;
    prevIsOpenRef.current = isOpen;
    if (isOpen && !wasOpen) {
      if (typeof onRefreshCloudHealth === 'function') {
        onRefreshCloudHealth();
      }
      setActiveTab(activeModelObj?.isCloud ? 'cloud' : 'local');
      setShowIncompatible(false);
      setSpecializedFlyout(null);
      setExpandedSpecialized({});
      setEditingProvider(null);
      setConfirmRemoveProvider(null);
      setProviderKeyInput('');
      setShowProviderKey(false);
      setProviderKeyError(null);
      setUniversalKeyInput('');
      setShowUniversalKey(false);
      setUniversalKeyError(null);
      setNeedsManualProvider(false);
      setAddingCustomProvider(null);
      setCustomModelIdInput('');
      setEditingHfModelId(null);
      setHfTokenInput('');
      setShowHfToken(false);
      setHfTokenError(null);
      setTimeout(() => {
        if (searchInputRef.current) {
          searchInputRef.current.focus();
        }
      }, 50);
    } else if (!isOpen && wasOpen) {
      setSearchQuery('');
      setShowIncompatible(false);
      setSpecializedFlyout(null);
      setExpandedSpecialized({});
      clearSpecializedCloseTimer();
      setEditingProvider(null);
      setConfirmRemoveProvider(null);
      setProviderKeyInput('');
      setShowProviderKey(false);
      setProviderKeyError(null);
      setUniversalKeyInput('');
      setShowUniversalKey(false);
      setUniversalKeyError(null);
      setNeedsManualProvider(false);
      setAddingCustomProvider(null);
      setCustomModelIdInput('');
      setEditingHfModelId(null);
      setHfTokenInput('');
      setShowHfToken(false);
      setHfTokenError(null);
      autoSyncedOnOpenRef.current = {};
    }
  }, [isOpen, activeModelObj?.isCloud, clearSpecializedCloseTimer, onRefreshCloudHealth, setActiveTab, setShowIncompatible, setSearchQuery]);

  const handleConnectUniversalKey = async () => {
    const trimmed = universalKeyInput.trim();
    if (!trimmed) return;
    setIsConnectingUniversalKey(true);
    setUniversalKeyError(null);

    try {
      let res;
      if (typeof onAutoConnectCloudKey === 'function') {
        res = await onAutoConnectCloudKey(trimmed, needsManualProvider ? manualProviderChoice : null);
      } else {
        const body = { key: trimmed };
        if (needsManualProvider && manualProviderChoice) {
          body.provider = manualProviderChoice;
        }
        const httpRes = await fetch(`${API_BASE_URL}/api/cloud/keys/auto`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        const data = await httpRes.json().catch(() => ({}));
        res = (httpRes.ok && data?.ok)
          ? { ok: true, provider: normalizeProviderKey(data.provider), provider_label: data.provider_label, models: data.models || [] }
          : { ok: false, error: data?.error || `Failed to connect key (${httpRes.status})`, needs_manual_provider: Boolean(data?.needs_manual_provider) };
      }

      if (!res?.ok) {
        setUniversalKeyError(res?.error || 'Could not validate API key.');
        if (res?.needs_manual_provider) {
          setNeedsManualProvider(true);
        }
        return;
      }

      const prov = normalizeProviderKey(res.provider);
      setLocalSavedProviders(prev => ({ ...prev, [prov]: true }));
      setUniversalKeyInput('');
      setShowUniversalKey(false);
      setUniversalKeyError(null);
      setNeedsManualProvider(false);

      const primaryDetected = (res.models || []).filter(m => !isSpecializedCloudModel(m)).length;
      const totalDetected = primaryDetected > 0 ? primaryDetected : (res.models || []).length;
      if (typeof onShowToast === 'function') {
        onShowToast(`Connected ${res.provider_label || prov} — ${totalDetected} model${totalDetected === 1 ? '' : 's'} detected`);
      }
    } catch (err) {
      setUniversalKeyError(err?.message || 'Failed to connect API key.');
    } finally {
      setIsConnectingUniversalKey(false);
    }
  };

  // Inline Cloud API Key Save (syncs localStorage + /api/settings/keys + useModels state)
  const handleSaveInlineProviderKey = async (providerKey) => {
    const trimmed = providerKeyInput.trim();
    if (!trimmed || !providerKey) return;
    setIsSavingProviderKey(true);
    setProviderKeyError(null);

    try {
      let existingKeys = {};
      try {
        existingKeys = JSON.parse(localStorage.getItem('mika_api_keys') || '{}');
      } catch (_) {}

      const mergedKeys = {
        ...existingKeys,
        ...(apiKeys || {}),
        [providerKey]: trimmed
      };

      try {
        localStorage.setItem('mika_api_keys', JSON.stringify(mergedKeys));
      } catch (_) {}

      if (typeof saveApiKeys === 'function') {
        const result = await saveApiKeys(mergedKeys);
        if (result && result.ok === false) {
          throw new Error(result.error || 'Failed to save API key.');
        }
      } else {
        const res = await fetch(`${API_BASE_URL}/api/settings/keys`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider: providerKey, key: trimmed, action: 'save' })
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `Failed to save API key (${res.status})`);
        }
      }

      setLocalSavedProviders(prev => ({ ...prev, [providerKey]: true }));
      setEditingProvider(null);
      setConfirmRemoveProvider(null);
      setProviderKeyInput('');
      setShowProviderKey(false);
      if (typeof saveApiKeys !== 'function' && typeof onSyncCloudModels === 'function') {
        onSyncCloudModels(providerKey, true, trimmed);
      }
      if (typeof onShowToast === 'function') {
        const provLabel = CLOUD_PROVIDERS_LIST.find(p => p.providerKey === providerKey)?.provider || providerKey;
        onShowToast(`${provLabel} API key saved — syncing models`);
      }
    } catch (err) {
      setProviderKeyError(err?.message || 'Failed to save API key.');
    } finally {
      setIsSavingProviderKey(false);
    }
  };

  const handleRemoveInlineProviderKey = async (providerKey, providerName) => {
    const prov = normalizeProviderKey(providerKey);
    if (!prov) return;
    setRemovingProvider(prov);
    setProviderKeyError(null);
    try {
      if (typeof onRemoveCloudKey === 'function') {
        const res = await onRemoveCloudKey(prov);
        if (res && res.ok === false) {
          throw new Error(res.error || 'Failed to remove API key.');
        }
      } else {
        const res = await fetch(`${API_BASE_URL}/api/cloud/keys/${encodeURIComponent(prov)}`, {
          method: 'DELETE'
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `Failed to remove API key (${res.status})`);
        }
        try {
          const existingKeys = JSON.parse(localStorage.getItem('mika_api_keys') || '{}');
          delete existingKeys[prov];
          Object.entries(PROVIDER_KEY_ALIASES).forEach(([alias, canonical]) => {
            if (canonical === prov) delete existingKeys[alias];
          });
          localStorage.setItem('mika_api_keys', JSON.stringify(existingKeys));
          const existingSynced = JSON.parse(localStorage.getItem('mika_synced_cloud_models') || '{}');
          delete existingSynced[prov];
          localStorage.setItem('mika_synced_cloud_models', JSON.stringify(existingSynced));
        } catch (_) {}
      }

      setLocalSavedProviders(prev => {
        const next = { ...prev, [prov]: false };
        Object.entries(PROVIDER_KEY_ALIASES).forEach(([alias, canonical]) => {
          if (canonical === prov) next[alias] = false;
        });
        return next;
      });
      setConfirmRemoveProvider(null);
      if (normalizeProviderKey(editingProvider?.providerKey) === prov) {
        setEditingProvider(null);
        setProviderKeyInput('');
      }
      if (typeof onShowToast === 'function') {
        onShowToast(`${providerName || prov} API key removed`);
      }
    } catch (err) {
      const msg = err?.message || 'Failed to remove API key.';
      setProviderKeyError(msg);
      if (typeof onShowToast === 'function') {
        onShowToast(msg);
      }
    } finally {
      setRemovingProvider(null);
    }
  };

  // Inline Hugging Face Token Save (syncs backend .env + app hasHfToken state)
  const handleSaveInlineHfToken = async (model) => {
    const trimmed = hfTokenInput.trim();
    if (!trimmed) return;
    setIsSavingHfToken(true);
    setHfTokenError(null);

    try {
      if (typeof onSaveHfToken === 'function') {
        await onSaveHfToken(trimmed);
      } else {
        const res = await fetch(`${API_BASE_URL}/api/save-token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: trimmed })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.status !== 'success') {
          throw new Error(data.error || 'Failed to save Hugging Face token.');
        }
      }

      setLocalHfTokenSaved(true);
      setEditingHfModelId(null);
      setHfTokenInput('');
      setShowHfToken(false);

      if (model && onDownloadLocalModel) {
        onDownloadLocalModel(model);
      }
    } catch (err) {
      setHfTokenError(err?.message || 'Failed to save Hugging Face token.');
    } finally {
      setIsSavingHfToken(false);
    }
  };

  const handleAddInlineCustomModel = (providerKey, providerName) => {
    const cleanId = customModelIdInput.trim();
    if (!cleanId || !providerKey) return;

    let added = null;
    if (typeof onAddCustomCloudModel === 'function') {
      added = onAddCustomCloudModel(providerKey, providerName, cleanId);
    } else {
      added = {
        id: cleanId,
        name: cleanId,
        provider: providerName || providerKey,
        providerKey,
        badge: 'Custom',
        isCloud: true,
        isCustom: true
      };
      setLocalCustomCloudModels(prev => {
        const filtered = (prev || []).filter(m => !(m.id.toLowerCase() === cleanId.toLowerCase() && m.providerKey === providerKey));
        const next = [added, ...filtered];
        try { localStorage.setItem('mika_custom_cloud_models', JSON.stringify(next)); } catch (_) {}
        return next;
      });
    }

    setAddingCustomProvider(null);
    setCustomModelIdInput('');
    if (added && onSelectModel) {
      onSelectModel(added.id, added);
      setIsOpen(false);
    }
  };

  return {
    isWideViewport,
    editingProvider,
    setEditingProvider,
    providerKeyInput,
    setProviderKeyInput,
    showProviderKey,
    setShowProviderKey,
    isSavingProviderKey,
    providerKeyError,
    setProviderKeyError,
    confirmRemoveProvider,
    setConfirmRemoveProvider,
    removingProvider,
    expandedSpecialized,
    specializedFlyout,
    setSpecializedFlyout,
    universalKeyInput,
    setUniversalKeyInput,
    showUniversalKey,
    setShowUniversalKey,
    isConnectingUniversalKey,
    universalKeyError,
    setUniversalKeyError,
    needsManualProvider,
    manualProviderChoice,
    setManualProviderChoice,
    addingCustomProvider,
    setAddingCustomProvider,
    customModelIdInput,
    setCustomModelIdInput,
    editingHfModelId,
    setEditingHfModelId,
    hfTokenInput,
    setHfTokenInput,
    showHfToken,
    setShowHfToken,
    isSavingHfToken,
    hfTokenError,
    setHfTokenError,
    effectiveHasHfToken,
    dropdownRef,
    dropdownPanelRef,
    specializedFlyoutRef,
    searchInputRef,
    clearSpecializedCloseTimer,
    scheduleCloseSpecializedFlyout,
    openSpecializedFlyoutForGroup,
    isLocalModelReady,
    isLocalModelCompatible,
    getLocalModelReason,
    isProviderConnected,
    isCloudModelReady,
    deduplicatedLocalModels,
    deduplicatedCloudModels,
    autoSmartModel,
    activeModelObj,
    handleConnectUniversalKey,
    handleSaveInlineProviderKey,
    handleRemoveInlineProviderKey,
    handleSaveInlineHfToken,
    handleAddInlineCustomModel
  };
}
