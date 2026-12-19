import { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { API_BASE_URL } from '../utils/apiConfig';

const MAX_COMPARE_MODELS = 4;
const MIN_COMPARE_MODELS = 2;
const STORAGE_KEY = 'mika_compare_models_v1';

export function isIntentRouterModel(m) {
  if (!m) return false;
  if (m.isRouter || m.role === 'router') return true;
  const id = String(m.id || '').toLowerCase();
  const name = String(m.name || m.label || '').toLowerCase();
  return (
    id.includes('router') ||
    name.includes('router') ||
    name.includes('intent router')
  );
}

/**
 * Strip all Mika internal SSE HTML-comment markers from streamed text.
 * Returns { cleaned, latestStatus }.
 */
export function stripMikaMarkers(raw = '') {
  if (!raw || typeof raw !== 'string') return { cleaned: '', latestStatus: null };
  let latestStatus = null;

  const toolMatches = [...raw.matchAll(/<!--MIKA_TOOL_CALL:([\s\S]*?)-->/g)];
  if (toolMatches.length > 0) {
    for (const match of toolMatches) {
      try {
        const tc = JSON.parse(match[1]);
        if (tc && tc.tool && tc.status !== 'done' && tc.status !== 'error') {
          latestStatus = tc.label || `Using ${tc.tool}...`;
        }
      } catch {}
    }
  }

  const statusMatches = [...raw.matchAll(/<!--MIKA_STATUS:([\s\S]*?)-->/g)];
  if (statusMatches.length > 0) {
    const s = statusMatches[statusMatches.length - 1][1].trim();
    if (s && s !== 'SYNTHESIZING') latestStatus = s;
  }

  let cleaned = raw
    .replace(/event:\s*(?:memory|tool_call|fallback_used|model_used|error_meta|agent_status|browser_step|sources|generating_media|media)\s*\ndata:\s*\{[\s\S]*?\}\n\n?/g, '')
    .replace(/<!--MIKA_(?:STATUS|STREAM_START|MEMORY|TOOL_CALL|FALLBACK_USED|MODEL_USED|ERROR_META|AGENT_STATUS|BROWSER_STEP|SOURCES|MEDIA|DONE)(?::[\s\S]*?)?-->\n?/g, '');

  // Catch any partial trailing <!--MIKA_ marker still mid-chunk
  cleaned = cleaned.replace(/<!--MIKA_[A-Z_]*$/g, '');

  return { cleaned, latestStatus };
}

export function getCompareModelKey(model) {
  if (!model) return '';
  const provider = model.providerKey || (model.isCloud ? 'cloud' : 'local');
  return `${provider}::${model.id}`;
}

export function isModelCloud(model) {
  return Boolean(model?.isCloud || model?.is_cloud || (model?.providerKey && model.providerKey !== 'local'));
}

function normalizeModelOption(m) {
  if (!m || !m.id) return null;
  const cloud = isModelCloud(m);
  const providerKey = m.providerKey || (cloud ? 'cloud' : 'local');
  return {
    id: m.id,
    name: m.name || m.label || m.id,
    providerKey,
    providerLabel: m.provider || m.providerLabel || (cloud ? providerKey : 'Local'),
    isCloud: cloud,
    key: `${providerKey}::${m.id}`
  };
}

/**
 * Stream a single /api/chat request and push incremental updates via callbacks.
 */
async function streamSingleModelChat({
  prompt,
  model,
  apiKeys,
  internetEnabled,
  useWebSearch = false,
  mode = 'chat',
  thinkMode = false,
  activeSkill = null,
  enabledTools = null,
  forcedTool = null,
  currentFile = null,
  signal,
  onStatus,
  onDelta
}) {
  const effectiveInternet = Boolean(internetEnabled);
  const isWebSearchActive = Boolean(effectiveInternet && (useWebSearch || mode === 'research'));
  const temperature = (() => {
    try {
      const t = parseFloat(localStorage.getItem('mika_temperature') || '0.7');
      return Number.isNaN(t) ? 0.7 : Math.min(2.0, Math.max(0.0, t));
    } catch {
      return 0.7;
    }
  })();
  const providerVal =
    model.isCloud && model.providerKey && model.providerKey !== 'auto'
      ? model.providerKey
      : undefined;

  let response;
  if (currentFile instanceof File || currentFile instanceof Blob) {
    const formData = new FormData();
    formData.append('message', prompt);
    formData.append('mode', mode || 'file');
    formData.append('internet_enabled', String(effectiveInternet));
    formData.append('useWebSearch', String(isWebSearchActive));
    formData.append('isWebSearchAllowed', String(effectiveInternet));
    formData.append('file', currentFile, currentFile.name || 'document');
    formData.append('history', JSON.stringify([]));
    formData.append('model', model.id);
    formData.append('modelId', model.id);
    if (providerVal) formData.append('provider', providerVal);
    formData.append('api_keys', JSON.stringify(apiKeys || {}));
    formData.append('temperature', String(temperature));
    formData.append('think_mode', String(Boolean(thinkMode)));
    if (activeSkill && activeSkill.instructions) {
      formData.append(
        'active_skill',
        JSON.stringify({ name: activeSkill.name, instructions: activeSkill.instructions })
      );
    }
    if (enabledTools) {
      formData.append('enabled_tools', JSON.stringify(enabledTools));
    }
    if (forcedTool) {
      const ft = typeof forcedTool === 'string' ? forcedTool : forcedTool?.toolId;
      if (ft) formData.append('forced_tool', ft);
    }
    response = await fetch(`${API_BASE_URL}/api/chat`, {
      method: 'POST',
      body: formData,
      signal
    });
  } else {
    const payload = {
      message: prompt,
      mode: mode || 'chat',
      internet_enabled: effectiveInternet,
      useWebSearch: isWebSearchActive,
      isWebSearchAllowed: effectiveInternet,
      file: currentFile && currentFile.data ? currentFile.data : null,
      history: [],
      model: model.id,
      modelId: model.id,
      provider: providerVal,
      api_keys: apiKeys || {},
      temperature,
      think_mode: Boolean(thinkMode),
      active_skill:
        activeSkill && activeSkill.instructions
          ? { name: activeSkill.name, instructions: activeSkill.instructions }
          : null,
      enabled_tools: enabledTools || null,
      ...(forcedTool && (typeof forcedTool === 'string' ? forcedTool : forcedTool?.toolId)
        ? { forced_tool: typeof forcedTool === 'string' ? forcedTool : forcedTool.toolId }
        : {})
    };

    response = await fetch(`${API_BASE_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });
  }

  if (!response.ok) {
    let errText = `Server error (${response.status})`;
    try {
      const errJson = await response.json();
      errText = errJson.error || errJson.message || errText;
    } catch {
      try {
        const raw = await response.text();
        if (raw) errText = raw;
      } catch {}
    }
    throw new Error(errText);
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const jsonResp = await response.json().catch(() => null);
    if (jsonResp?.message) {
      onDelta(jsonResp.message);
      return jsonResp.message;
    }
    if (jsonResp?.error) {
      throw new Error(jsonResp.error);
    }
    return '';
  }

  if (!response.body) {
    throw new Error('Empty response stream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let accumulated = '';
  let rawPending = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    if (!chunk) continue;

    rawPending += chunk;

    // Wait only if we appear to be right inside an unclosed <!--MIKA_... comment
    const lastOpen = rawPending.lastIndexOf('<!--MIKA_');
    const lastClose = rawPending.lastIndexOf('-->');
    if (lastOpen !== -1 && lastOpen > lastClose && rawPending.length - lastOpen < 4000) {
      continue;
    }

    const { cleaned, latestStatus } = stripMikaMarkers(rawPending);
    rawPending = '';

    if (latestStatus && onStatus) {
      onStatus(latestStatus);
    }
    if (cleaned) {
      accumulated += cleaned;
      if (onDelta) onDelta(accumulated);
    }
  }

  if (rawPending) {
    const { cleaned } = stripMikaMarkers(rawPending);
    if (cleaned) {
      accumulated += cleaned;
      if (onDelta) onDelta(accumulated);
    }
  }

  return accumulated;
}

export default function useCompareMode({
  llmModelsCatalog = [],
  cloudModelsRegistry = [],
  syncedCloudModels = {},
  customCloudModels = [],
  llmDownloadStates = {},
  apiKeys = {},
  backendKeyStatus = {},
  activeLlmModel = null,
  internetEnabled = true,
  useWebSearch = false,
  mode = 'chat',
  thinkMode = false,
  activeSkill = null,
  enabledTools = null,
  forcedTool = null,
  selectedFile = null
}) {
  const [isCompareMode, setIsCompareMode] = useState(false);
  const [compareViewMode, setCompareViewMode] = useState('compare'); // 'compare' | 'focus'
  const [focusedModelKey, setFocusedModelKey] = useState('');
  const [turns, setTurns] = useState([]);
  const hasUserEditedSelectionRef = useRef(false);
  const [selectedModels, setSelectedModels] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          hasUserEditedSelectionRef.current = true;
          return parsed.slice(0, MAX_COMPARE_MODELS).map(normalizeModelOption).filter(Boolean);
        }
      }
    } catch {}
    return [];
  });

  const abortControllersRef = useRef(new Set());
  const cancelledRef = useRef(false);
  const localQueueBusyRef = useRef(false);

  // Build available model list from downloaded local GGUFs + connected cloud models
  const availableModels = useMemo(() => {
    const localList = [];
    const seen = new Set();

    (llmModelsCatalog || []).forEach((m) => {
      if (!m || !m.id || m.id === 'auto' || m.isAuto) return;
      const dl = llmDownloadStates?.[m.id];
      if (dl?.status !== 'downloaded') return;
      const norm = normalizeModelOption({
        id: m.id,
        name: m.name || m.id,
        providerKey: 'local',
        provider: 'Local GGUF',
        isCloud: false
      });
      if (norm && !seen.has(norm.key)) {
        seen.add(norm.key);
        localList.push(norm);
      }
    });

    const isProviderReady = (providerKey) => {
      if (!providerKey || providerKey === 'local') return true;
      const pk = String(providerKey).toLowerCase();
      if (apiKeys && typeof apiKeys[pk] === 'string' && apiKeys[pk].trim().length > 0) return true;
      if (backendKeyStatus && (backendKeyStatus[pk]?.configured || backendKeyStatus[pk]?.connected || backendKeyStatus[pk] === true)) return true;
      return false;
    };

    const cloudList = [];
    const allCloudCandidates = [
      ...(cloudModelsRegistry || []),
      ...Object.values(syncedCloudModels || {}).flat(),
      ...(customCloudModels || [])
    ];

    allCloudCandidates.forEach((m) => {
      if (!m || !m.id || m.id === 'auto' || m.isAuto) return;
      const pk = (m.providerKey || m.provider || '').toLowerCase();
      if (!pk || pk === 'local') return;
      if (!isProviderReady(pk)) return;
      const norm = normalizeModelOption({
        id: m.id,
        name: m.name || m.label || m.id,
        providerKey: pk,
        provider: m.providerName || m.provider || pk,
        isCloud: true
      });
      if (norm && !seen.has(norm.key)) {
        seen.add(norm.key);
        cloudList.push(norm);
      }
    });

    return {
      local: localList,
      cloud: cloudList,
      all: [...cloudList, ...localList]
    };
  }, [llmModelsCatalog, cloudModelsRegistry, syncedCloudModels, customCloudModels, llmDownloadStates, apiKeys, backendKeyStatus]);

  // Seed default 2 models once availableModels loads (only if user hasn't customized selection)
  // Always exclude internal intent-router models from default auto-selection.
  useEffect(() => {
    if (hasUserEditedSelectionRef.current) return;
    if (selectedModels.length >= MIN_COMPARE_MODELS) return;
    if (availableModels.all.length === 0) return;

    const selectable = availableModels.all.filter((m) => !isIntentRouterModel(m));
    if (selectable.length === 0) return;

    const initial = [];
    const addUnique = (m) => {
      if (!m || isIntentRouterModel(m) || initial.some((x) => x.key === m.key)) return;
      if (initial.length < MIN_COMPARE_MODELS) initial.push(m);
    };

    if (activeLlmModel && activeLlmModel.id && activeLlmModel.id !== 'auto') {
      const match = selectable.find((m) => m.id === activeLlmModel.id);
      if (match) addUnique(match);
    }

    selectable.forEach(addUnique);

    if (initial.length > 0) {
      setSelectedModels(initial);
    }
  }, [availableModels.all, activeLlmModel, selectedModels.length]);

  // Keep focusedModelKey valid
  useEffect(() => {
    if (selectedModels.length === 0) {
      if (focusedModelKey) setFocusedModelKey('');
      return;
    }
    if (!focusedModelKey || !selectedModels.some((m) => m.key === focusedModelKey)) {
      setFocusedModelKey(selectedModels[0].key);
    }
  }, [selectedModels, focusedModelKey]);

  // Persist selected compare models (including empty array once user edits)
  useEffect(() => {
    if (hasUserEditedSelectionRef.current || selectedModels.length >= MIN_COMPARE_MODELS) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(selectedModels));
      } catch {}
    }
  }, [selectedModels]);

  const addCompareModel = useCallback((model) => {
    const norm = normalizeModelOption(model);
    if (!norm) return;
    hasUserEditedSelectionRef.current = true;
    setSelectedModels((prev) => {
      if (prev.length >= MAX_COMPARE_MODELS) return prev;
      if (prev.some((m) => m.key === norm.key)) return prev;
      return [...prev, norm];
    });
  }, []);

  const removeCompareModel = useCallback((modelKey) => {
    hasUserEditedSelectionRef.current = true;
    setSelectedModels((prev) => prev.filter((m) => m.key !== modelKey));
  }, []);

  const replaceCompareModel = useCallback((oldKey, nextModel) => {
    const norm = normalizeModelOption(nextModel);
    if (!norm) return;
    hasUserEditedSelectionRef.current = true;
    setSelectedModels((prev) => {
      if (prev.some((m) => m.key === norm.key && m.key !== oldKey)) return prev;
      return prev.map((m) => (m.key === oldKey ? norm : m));
    });
  }, []);

  const updateTurnResponse = useCallback((turnId, modelKey, updater) => {
    setTurns((prev) =>
      prev.map((turn) => {
        if (turn.id !== turnId) return turn;
        const current = turn.responses[modelKey];
        if (!current) return turn;
        const next = typeof updater === 'function' ? updater(current) : { ...current, ...updater };
        return {
          ...turn,
          responses: {
            ...turn.responses,
            [modelKey]: next
          }
        };
      })
    );
  }, []);

  const runModelIntoTurn = useCallback(
    async ({ turnId, prompt, model, isQueued = false }) => {
      if (cancelledRef.current) {
        updateTurnResponse(turnId, model.key, {
          status: 'stopped',
          statusText: 'Stopped'
        });
        return;
      }

      const controller = new AbortController();
      abortControllersRef.current.add(controller);
      const startedAt = Date.now();

      updateTurnResponse(turnId, model.key, {
        status: 'loading',
        statusText: model.isCloud ? `Connecting to ${model.name}...` : 'Loading local model...',
        text: '',
        error: null,
        startedAt,
        completedAt: null,
        elapsedMs: null
      });

      try {
        let gotFirstToken = false;
        const finalText = await streamSingleModelChat({
          prompt,
          model,
          apiKeys,
          internetEnabled,
          useWebSearch,
          mode,
          thinkMode,
          activeSkill,
          enabledTools,
          forcedTool,
          currentFile: selectedFile,
          signal: controller.signal,
          onStatus: (statusStr) => {
            if (!gotFirstToken) {
              updateTurnResponse(turnId, model.key, {
                status: 'loading',
                statusText: statusStr
              });
            }
          },
          onDelta: (accumulated) => {
            if (!gotFirstToken && accumulated.trim().length > 0) {
              gotFirstToken = true;
            }
            updateTurnResponse(turnId, model.key, {
              status: 'streaming',
              statusText: 'Streaming...',
              text: accumulated
            });
          }
        });

        const completedAt = Date.now();
        updateTurnResponse(turnId, model.key, {
          status: 'done',
          statusText: 'Done',
          text: finalText,
          error: null,
          completedAt,
          elapsedMs: completedAt - startedAt
        });
      } catch (err) {
        const isAbort = err?.name === 'AbortError' || controller.signal.aborted;
        const completedAt = Date.now();
        updateTurnResponse(turnId, model.key, (prev) => ({
          ...prev,
          status: isAbort ? 'stopped' : 'error',
          statusText: isAbort ? 'Stopped' : 'Error',
          error: isAbort ? null : (err?.message || 'Request failed'),
          completedAt,
          elapsedMs: completedAt - startedAt
        }));
      } finally {
        abortControllersRef.current.delete(controller);
      }
    },
    [apiKeys, internetEnabled, useWebSearch, mode, thinkMode, activeSkill, enabledTools, forcedTool, selectedFile, updateTurnResponse]
  );

  const sendComparePrompt = useCallback(
    async (rawPrompt) => {
      const prompt = (rawPrompt || '').trim();
      if (!prompt || selectedModels.length < MIN_COMPARE_MODELS) return;

      cancelledRef.current = false;
      const turnId = `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const modelsSnapshot = [...selectedModels];

      const initialResponses = {};
      modelsSnapshot.forEach((m) => {
        initialResponses[m.key] = {
          model: m,
          status: m.isCloud ? 'loading' : 'queued',
          statusText: m.isCloud
            ? `Connecting to ${m.name}...`
            : 'Queued (waiting for local engine)...',
          text: '',
          error: null,
          startedAt: null,
          completedAt: null,
          elapsedMs: null
        };
      });

      const newTurn = {
        id: turnId,
        prompt,
        timestamp: Date.now(),
        models: modelsSnapshot,
        responses: initialResponses,
        bestKey: null,
        consensus: null
      };

      setTurns((prev) => [...prev, newTurn]);

      const cloudModels = modelsSnapshot.filter((m) => m.isCloud);
      const localModels = modelsSnapshot.filter((m) => !m.isCloud);

      // Cloud models run in parallel
      const cloudPromise = Promise.allSettled(
        cloudModels.map((m) => runModelIntoTurn({ turnId, prompt, model: m }))
      );

      // Local GGUF models run safely one at a time
      const localPromise = (async () => {
        if (localModels.length === 0) return;
        localQueueBusyRef.current = true;
        try {
          for (let i = 0; i < localModels.length; i++) {
            if (cancelledRef.current) {
              for (let j = i; j < localModels.length; j++) {
                updateTurnResponse(turnId, localModels[j].key, {
                  status: 'stopped',
                  statusText: 'Stopped'
                });
              }
              break;
            }
            const m = localModels[i];
            await runModelIntoTurn({ turnId, prompt, model: m, isQueued: i > 0 });
          }
        } finally {
          localQueueBusyRef.current = false;
        }
      })();

      await Promise.allSettled([cloudPromise, localPromise]);
    },
    [selectedModels, runModelIntoTurn, updateTurnResponse]
  );

  const regenerateModel = useCallback(
    async (turnId, modelKey) => {
      const turn = turns.find((t) => t.id === turnId);
      if (!turn) return;
      const entry = turn.responses[modelKey];
      if (!entry) return;

      cancelledRef.current = false;
      await runModelIntoTurn({ turnId, prompt: turn.prompt, model: entry.model });
    },
    [turns, runModelIntoTurn]
  );

  const stopCompare = useCallback(() => {
    cancelledRef.current = true;
    abortControllersRef.current.forEach((ctrl) => {
      try {
        ctrl.abort();
      } catch {}
    });
    abortControllersRef.current.clear();

    setTurns((prev) =>
      prev.map((turn) => {
        let changed = false;
        const nextResponses = { ...turn.responses };
        Object.entries(nextResponses).forEach(([key, resp]) => {
          if (resp.status === 'queued' || resp.status === 'loading' || resp.status === 'streaming') {
            nextResponses[key] = {
              ...resp,
              status: 'stopped',
              statusText: 'Stopped'
            };
            changed = true;
          }
        });
        let nextConsensus = turn.consensus;
        if (nextConsensus && (nextConsensus.status === 'loading' || nextConsensus.status === 'streaming')) {
          nextConsensus = { ...nextConsensus, status: 'stopped', statusText: 'Stopped' };
          changed = true;
        }
        return changed ? { ...turn, responses: nextResponses, consensus: nextConsensus } : turn;
      })
    );
  }, []);

  const selectBestAnswer = useCallback((turnId, modelKey) => {
    setTurns((prev) =>
      prev.map((turn) =>
        turn.id === turnId
          ? { ...turn, bestKey: turn.bestKey === modelKey ? null : modelKey }
          : turn
      )
    );
  }, []);

  const generateConsensus = useCallback(
    async (turnId, customModel = null) => {
      const turn = turns.find((t) => t.id === turnId);
      if (!turn) return;

      const completedEntries = Object.values(turn.responses).filter(
        (r) => r.status === 'done' && r.text && r.text.trim().length > 0
      );
      if (completedEntries.length < 2) return;

      // Pick fastest completed cloud model first, or customModel, or fastest overall
      const synthModel =
        (customModel ? normalizeModelOption(customModel) : null) ||
        [...completedEntries]
          .sort((a, b) => {
            if (a.model.isCloud !== b.model.isCloud) return a.model.isCloud ? -1 : 1;
            return (a.elapsedMs || 999999) - (b.elapsedMs || 999999);
          })[0]?.model;

      if (!synthModel) return;

      cancelledRef.current = false;
      const controller = new AbortController();
      abortControllersRef.current.add(controller);
      const startedAt = Date.now();

      const sections = completedEntries
        .map(
          (entry, idx) =>
            `### Response ${idx + 1} (${entry.model.name} — ${entry.model.isCloud ? 'Cloud' : 'Local'}):\n${entry.text.trim()}`
        )
        .join('\n\n---\n\n');

      const synthesisPrompt = [
        `You are synthesizing the single best, most accurate, and well-structured answer by combining multiple AI model responses to the same user prompt.`,
        ``,
        `Original User Prompt:`,
        `"""${turn.prompt}"""`,
        ``,
        `Model Responses to Synthesize:`,
        sections,
        ``,
        `Instructions:`,
        `- Produce ONE clear, unified "best-of-all-models" answer directly addressing the user's prompt.`,
        `- Merge the strongest insights, fix any inaccuracies or contradictions, and avoid redundant repetition.`,
        `- Briefly note any meaningful disagreement between models only if relevant.`,
        `- Do not talk about yourself as a judge; just deliver the superior combined answer cleanly.`
      ].join('\n');

      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? {
                ...t,
                consensus: {
                  status: 'loading',
                  statusText: `Synthesizing with ${synthModel.name}...`,
                  model: synthModel,
                  text: '',
                  error: null,
                  elapsedMs: null
                }
              }
            : t
        )
      );

      try {
        const finalText = await streamSingleModelChat({
          prompt: synthesisPrompt,
          model: synthModel,
          apiKeys,
          internetEnabled: false,
          signal: controller.signal,
          onStatus: (statusStr) => {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId && t.consensus
                  ? { ...t, consensus: { ...t.consensus, statusText: statusStr } }
                  : t
              )
            );
          },
          onDelta: (accumulated) => {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId && t.consensus
                  ? {
                      ...t,
                      consensus: {
                        ...t.consensus,
                        status: 'streaming',
                        statusText: 'Synthesizing...',
                        text: accumulated
                      }
                    }
                  : t
              )
            );
          }
        });

        setTurns((prev) =>
          prev.map((t) =>
            t.id === turnId && t.consensus
              ? {
                  ...t,
                  consensus: {
                    ...t.consensus,
                    status: 'done',
                    statusText: 'Done',
                    text: finalText,
                    error: null,
                    elapsedMs: Date.now() - startedAt
                  }
                }
              : t
          )
        );
      } catch (err) {
        const isAbort = err?.name === 'AbortError' || controller.signal.aborted;
        setTurns((prev) =>
          prev.map((t) =>
            t.id === turnId && t.consensus
              ? {
                  ...t,
                  consensus: {
                    ...t.consensus,
                    status: isAbort ? 'stopped' : 'error',
                    statusText: isAbort ? 'Stopped' : 'Error',
                    error: isAbort ? null : (err?.message || 'Consensus synthesis failed.'),
                    elapsedMs: Date.now() - startedAt
                  }
                }
              : t
          )
        );
      } finally {
        abortControllersRef.current.delete(controller);
      }
    },
    [turns, apiKeys]
  );

  const clearCompareTurns = useCallback(() => {
    stopCompare();
    setTurns([]);
  }, [stopCompare]);

  const isComparing = useMemo(() => {
    return turns.some((turn) => {
      const anyModelActive = Object.values(turn.responses || {}).some(
        (r) => r.status === 'queued' || r.status === 'loading' || r.status === 'streaming'
      );
      const consensusActive =
        turn.consensus &&
        (turn.consensus.status === 'loading' || turn.consensus.status === 'streaming');
      return anyModelActive || Boolean(consensusActive);
    });
  }, [turns]);

  return {
    isCompareMode,
    setIsCompareMode,
    toggleCompareMode: () => setIsCompareMode((v) => !v),
    compareViewMode,
    setCompareViewMode,
    focusedModelKey,
    setFocusedModelKey,
    selectedModels,
    availableModels,
    addCompareModel,
    removeCompareModel,
    replaceCompareModel,
    turns,
    isComparing,
    sendComparePrompt,
    regenerateModel,
    stopCompare,
    selectBestAnswer,
    generateConsensus,
    clearCompareTurns
  };
}
