import { useState, useRef, useEffect, useCallback } from 'react';
import { API_BASE_URL } from '../utils/apiConfig';
import { formatBrowserAnswerWithSources } from '../utils/browserSources';

export function useBrowserPanel({
  models,
  isBrowserToolEnabled,
  activeView,
  enabledTools,
  internetEnabledRef,
  chatBridgeRef,
  isChatLoading = false,
  setActiveView,
  triggerToast
}) {
  const [isLiveBrowserOpen, setIsLiveBrowserOpen] = useState(false);
  const [browserStatus, setBrowserStatus] = useState({
    installed: false,
    installing: false,
    active: false,
    status: 'idle',
    current_url: '',
    page_title: '',
    screenshot_b64: null,
    logs: []
  });
  const prevBrowserActiveRef = useRef(false);

  const runBrowserAgentForChat = useCallback(async ({ text, startUrl: explicitStartUrl = '', signal, modelOverride = null }) => {
    if (!isBrowserToolEnabled) {
      return { error: 'Live Browser is turned off in Tools & Skills.' };
    }
    setIsLiveBrowserOpen(true);
    const urlMatch = String(text || '').match(/https?:\/\/[^\s<>"')]+/i);
    const startUrl = String(explicitStartUrl || '').trim() || (urlMatch ? urlMatch[0].replace(/[.,;:!?]+$/, '') : '');

    const effModel = modelOverride || models.activeLlmModel;
    const effModelId = modelOverride?.id || models.activeLlmId || '';
    const isAuto = Boolean(effModel?.isAuto || String(effModelId).toLowerCase() === 'auto');
    const activeIsCloud = Boolean(effModel?.isCloud || effModel?.is_cloud);
    const activeProvider = isAuto
      ? 'auto'
      : activeIsCloud
      ? (effModel?.providerKey || '')
      : 'local';
    const reqBody = {
      goal: text,
      start_url: startUrl,
      model: effModelId,
      provider: activeProvider,
      max_steps: 10,
      internet_enabled: Boolean(internetEnabledRef.current)
    };
    if (!isAuto) {
      reqBody.is_cloud = activeIsCloud;
    }

    let runRes;
    try {
      runRes = await fetch(`${API_BASE_URL}/api/browser/agent/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reqBody)
      });
    } catch (netErr) {
      return { error: netErr?.message || 'Unable to reach backend server.' };
    }

    const runData = await runRes.json().catch(() => ({}));
    if (!runRes.ok) {
      return { error: runData?.error || runData?.message || `HTTP ${runRes.status}: ${runRes.statusText || 'Browser agent request failed'}` };
    }

    await new Promise(r => setTimeout(r, 350));

    while (true) {
      if (signal?.aborted) {
        try { await fetch(`${API_BASE_URL}/api/browser/stop`, { method: 'POST' }); } catch {}
        return { cancelled: true };
      }
      try {
        const stRes = await fetch(`${API_BASE_URL}/api/browser/status`);
        if (stRes.ok) {
          const stData = await stRes.json();
          setBrowserStatus(stData);
          if (!stData.active && stData.status !== 'awaiting_approval') {
            if (stData.status === 'error' || stData.fallback_used) {
              models.refreshCloudModelHealth?.();
            }
            return {
              finalAnswer: stData.final_answer || '',
              sources: stData.sources || [],
              fallbackUsed: stData.fallback_used || null,
              activeModelUsed: stData.active_model_used || null,
              error: stData.error_message || null,
              cancelled: stData.status === 'stopped'
            };
          }
        }
      } catch {}
      await new Promise(r => setTimeout(r, 550));
    }
  }, [models, isBrowserToolEnabled, internetEnabledRef]);

  const fetchBrowserStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/browser/status`);
      if (!res.ok) return;
      const data = await res.json();
      if (data && typeof data === 'object') {
        if (data.active && !prevBrowserActiveRef.current && isBrowserToolEnabled) {
          setIsLiveBrowserOpen(true);
        }
        prevBrowserActiveRef.current = Boolean(data.active);
        setBrowserStatus(data);
      }
    } catch {}
  }, [isBrowserToolEnabled]);

  useEffect(() => {
    fetchBrowserStatus();
  }, [fetchBrowserStatus]);

  useEffect(() => {
    const shouldPoll = Boolean(
      isLiveBrowserOpen ||
      browserStatus?.installing ||
      browserStatus?.active ||
      browserStatus?.status === 'awaiting_approval' ||
      activeView === 'skills' ||
      (isChatLoading && (enabledTools.browser_agent || enabledTools.url_reader))
    );
    if (!shouldPoll) return undefined;
    const intervalMs = (browserStatus?.active && browserStatus?.agent_mode)
      ? 550
      : (browserStatus?.active || browserStatus?.installing)
      ? 1000
      : 1500;
    const timer = setInterval(fetchBrowserStatus, intervalMs);
    return () => clearInterval(timer);
  }, [
    isLiveBrowserOpen,
    browserStatus?.installing,
    browserStatus?.active,
    browserStatus?.agent_mode,
    browserStatus?.status,
    activeView,
    isChatLoading,
    enabledTools.browser_agent,
    enabledTools.url_reader,
    fetchBrowserStatus
  ]);

  const handleInstallObscura = useCallback(async ({ forceFresh = false } = {}) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/browser/install`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force_fresh: Boolean(forceFresh) })
      });
      const data = await res.json().catch(() => ({}));
      if (data?.status) {
        setBrowserStatus(prev => ({ ...prev, ...data.status }));
      }
      fetchBrowserStatus();
    } catch {}
  }, [fetchBrowserStatus]);

  const handlePauseObscuraInstall = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/browser/install/pause`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (data?.status) {
        setBrowserStatus(prev => ({ ...prev, ...data.status }));
      }
      fetchBrowserStatus();
    } catch {}
  }, [fetchBrowserStatus]);

  const handleResumeObscuraInstall = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/browser/install/resume`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (data?.status) {
        setBrowserStatus(prev => ({ ...prev, ...data.status }));
      }
      fetchBrowserStatus();
    } catch {}
  }, [fetchBrowserStatus]);

  const handleCancelObscuraInstall = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/browser/install/cancel`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (data?.status) {
        setBrowserStatus(prev => ({ ...prev, ...data.status }));
      }
      fetchBrowserStatus();
    } catch {}
  }, [fetchBrowserStatus]);

  const handleUninstallObscura = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/browser/install`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (data?.status) {
        setBrowserStatus(prev => ({ ...prev, ...data.status }));
      }
      fetchBrowserStatus();
    } catch {}
  }, [fetchBrowserStatus]);

  const handleNavigateBrowser = useCallback(async (url) => {
    if (!isBrowserToolEnabled) {
      return { error: 'Live Browser is turned off in Tools & Skills.' };
    }
    if (!internetEnabledRef.current) {
      return { error: 'Offline Mode is active. Switch to Online in the header to use Live Browser.' };
    }
    try {
      const res = await fetch(`${API_BASE_URL}/api/browser/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, internet_enabled: Boolean(internetEnabledRef.current) })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { error: data?.error || data?.message || `HTTP ${res.status}: ${res.statusText || 'Navigation failed'}` };
      }
      setIsLiveBrowserOpen(true);
      fetchBrowserStatus();
      return data;
    } catch (err) {
      return { error: err?.message || 'Unable to reach backend server.' };
    }
  }, [fetchBrowserStatus, isBrowserToolEnabled, internetEnabledRef]);

  const handleStopBrowser = useCallback(async () => {
    try {
      await fetch(`${API_BASE_URL}/api/browser/stop`, { method: 'POST' });
      fetchBrowserStatus();
    } catch {}
  }, [fetchBrowserStatus]);

  const handleClearBrowser = useCallback(async () => {
    try {
      await fetch(`${API_BASE_URL}/api/browser/clear`, { method: 'POST' });
      fetchBrowserStatus();
    } catch {}
  }, [fetchBrowserStatus]);

  const handleRunBrowserAgent = useCallback(async ({ goal, startUrl = '', modelOverride = null }) => {
    if (!isBrowserToolEnabled) {
      return { error: 'Live Browser is turned off in Tools & Skills.' };
    }
    if (!internetEnabledRef.current) {
      return { error: 'Offline Mode is active. Switch to Online in the header to use Live Browser.' };
    }
    const effModel = modelOverride || models.activeLlmModel;
    const effModelId = modelOverride?.id || models.activeLlmId || '';
    const isAuto = Boolean(effModel?.isAuto || String(effModelId).toLowerCase() === 'auto');
    const activeIsCloud = Boolean(effModel?.isCloud || effModel?.is_cloud);
    const activeProvider = isAuto
      ? 'auto'
      : activeIsCloud
      ? (effModel?.providerKey || '')
      : 'local';
    const reqBody = {
      goal,
      start_url: startUrl,
      model: effModelId,
      provider: activeProvider,
      max_steps: 10,
      internet_enabled: Boolean(internetEnabledRef.current)
    };
    if (!isAuto) {
      reqBody.is_cloud = activeIsCloud;
    }
    try {
      const res = await fetch(`${API_BASE_URL}/api/browser/agent/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reqBody)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { error: data?.error || data?.message || `HTTP ${res.status}: ${res.statusText || 'Browser agent failed to start'}` };
      }
      setIsLiveBrowserOpen(true);
      fetchBrowserStatus();
      return data;
    } catch (err) {
      return { error: err?.message || 'Unable to reach backend server.' };
    }
  }, [models.activeLlmId, models.activeLlmModel, fetchBrowserStatus, isBrowserToolEnabled, internetEnabledRef]);

  const handleSwitchBrowserModelAndRetry = useCallback(async ({ goal = '', startUrl = '', retryAgent = false } = {}) => {
    const nextModel = await models.switchToWorkingModel?.(models.activeLlmId, true);
    if (nextModel) {
      triggerToast(`Switched to ${nextModel.name}`);
      if (retryAgent && goal) {
        await handleRunBrowserAgent({ goal, startUrl, modelOverride: nextModel });
      }
    }
  }, [models, handleRunBrowserAgent, triggerToast]);

  const handleApproveBrowserAgent = useCallback(async (approved) => {
    try {
      await fetch(`${API_BASE_URL}/api/browser/agent/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approved: Boolean(approved) })
      });
      fetchBrowserStatus();
    } catch {}
  }, [fetchBrowserStatus]);

  const handleSendBrowserResultToChat = useCallback((answerText, goalText = '', resultSources = null) => {
    if (!answerText) return;
    const formattedAnswer = formatBrowserAnswerWithSources(
      answerText,
      Array.isArray(resultSources) ? resultSources : (browserStatus?.sources || [])
    );
    setActiveView('chat');
    chatBridgeRef.current.updateMessages?.(prev => {
      const next = [...(prev || [])];
      if (goalText) {
        next.push({
          role: 'user',
          sender: 'user',
          content: goalText,
          text: goalText,
          mode: 'browser_agent'
        });
      }
      next.push({
        role: 'ai',
        sender: 'ai',
        content: formattedAnswer,
        text: formattedAnswer,
        modelUsed: models.activeLlmModel?.name || 'Browser Agent',
        modelId: models.activeLlmId || 'browser-agent'
      });
      return next;
    });
    triggerToast('Sent browser agent result to chat');
  }, [chatBridgeRef, browserStatus?.sources, models.activeLlmId, models.activeLlmModel, setActiveView, triggerToast]);

  return {
    isLiveBrowserOpen,
    setIsLiveBrowserOpen,
    browserStatus,
    setBrowserStatus,
    fetchBrowserStatus,
    handleInstallObscura,
    handlePauseObscuraInstall,
    handleResumeObscuraInstall,
    handleCancelObscuraInstall,
    handleUninstallObscura,
    handleNavigateBrowser,
    handleStopBrowser,
    handleClearBrowser,
    handleRunBrowserAgent,
    runBrowserAgentForChat,
    handleSwitchBrowserModelAndRetry,
    handleApproveBrowserAgent,
    handleSendBrowserResultToChat
  };
}
