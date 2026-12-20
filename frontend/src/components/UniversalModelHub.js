import React, { useState, useMemo, useEffect } from 'react';
import {
  Eye,
  Mic,
  Brain,
  Cpu,
  Download,
  Pause,
  Play,
  X,
  Trash2,
  Check,
  RefreshCw,
  AlertTriangle,
  RotateCcw,
  FolderOpen,
  Globe,
  HardDrive,
  Sparkles,
  Key,
  Layers,
  Search
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';

const CATEGORY_TABS = [
  { id: 'all', label: 'All' },
  { id: 'vision', label: 'Vision & Desktop' },
  { id: 'voice', label: 'Voice / STT' },
  { id: 'reasoning_chat', label: 'Reasoning & Chat' },
  { id: 'custom', label: 'Custom / Imported' }
];

const CATEGORY_BADGE_STYLES = {
  vision: {
    label: 'Vision & Desktop',
    cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
  },
  voice: {
    label: 'Voice / STT',
    cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800'
  },
  reasoning: {
    label: 'Reasoning',
    cls: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800'
  },
  chat: {
    label: 'Chat',
    cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-[#1c2330] dark:text-slate-300 dark:border-[#2e3640]'
  },
  custom: {
    label: 'Custom',
    cls: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800'
  }
};

function HardwareFitPill({ fit }) {
  if (!fit) return null;
  const tier = fit.tier || 'fits';
  const title = fit.label || (tier === 'fits' ? 'Fits Your PC' : tier === 'tight' ? 'Tight Fit' : 'High-End Hardware');
  if (tier === 'fits') {
    return (
      <span
        title={title}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 whitespace-nowrap"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
        Fits Your PC
      </span>
    );
  }
  if (tier === 'tight') {
    return (
      <span
        title={title}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
        Tight Fit
      </span>
    );
  }
  return (
    <span
      title={title}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800 whitespace-nowrap"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
      {fit.short_label || 'High-End'}
    </span>
  );
}

export default function UniversalModelHub({
  variant = 'modal',
  initialCategory = 'all',
  families = [],
  customModels = [],
  hubHardware = null,
  hardwareProfile = null,
  llmDownloadStates = {},
  activeLlmId = null,
  loadedLlmId = null,
  hasHfToken = false,
  onAddHfToken = null,
  onRefreshModels = null,
  handleDownloadLlm,
  handlePauseLlmDownload,
  handleCancelLlmDownload,
  handleRetryLlmDownload,
  handleDeleteLlmModel,
  handleSelectLlmModel,
  handleStartHfDownload,
  handleImportLocalModel,
  setDeleteTargetModel = null
}) {
  const [categoryTab, setCategoryTab] = useState(initialCategory || 'all');

  useEffect(() => {
    if (initialCategory && ['all', 'vision', 'voice', 'reasoning_chat', 'custom'].includes(initialCategory)) {
      setCategoryTab(initialCategory);
    }
  }, [initialCategory]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedVersions, setSelectedVersions] = useState({});
  const [activeToolPanel, setActiveToolPanel] = useState(null); // null | 'hf' | 'import'

  // --- Hugging Face Live Inspector state ---
  const [hfRepoInput, setHfRepoInput] = useState('');
  const [hfLoading, setHfLoading] = useState(false);
  const [hfError, setHfError] = useState('');
  const [hfResult, setHfResult] = useState(null);
  const [hfIncludeMmproj, setHfIncludeMmproj] = useState(true);
  const [hfSelectedMmprojIdx, setHfSelectedMmprojIdx] = useState(0);
  const [hfDownloadingFile, setHfDownloadingFile] = useState(null);

  // --- Local .gguf Import state ---
  const [localPath, setLocalPath] = useState('');
  const [localMmprojPath, setLocalMmprojPath] = useState('');
  const [localName, setLocalName] = useState('');
  const [localCategory, setLocalCategory] = useState('custom');
  const [localMode, setLocalMode] = useState('reference');
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const [localError, setLocalError] = useState('');
  const [localSuccess, setLocalSuccess] = useState('');

  // Ensure fresh catalog when mounted
  useEffect(() => {
    if (families.length === 0 && typeof onRefreshModels === 'function') {
      onRefreshModels();
    }
  }, [families.length, onRefreshModels]);

  const hw = hubHardware || hardwareProfile || null;

  const getSelectedVersionForFamily = (fam) => {
    const versions = Array.isArray(fam.versions) ? fam.versions : [];
    if (versions.length === 0) return null;
    const chosenId = selectedVersions[fam.id];
    if (chosenId) {
      const found = versions.find(v => v.id === chosenId);
      if (found) return found;
    }
    // Prefer an already downloaded or currently active version
    const downloaded = versions.find(v => (llmDownloadStates[v.id]?.status === 'downloaded') || v.downloaded);
    if (downloaded) return downloaded;
    const def = versions.find(v => v.id === fam.default_version);
    return def || versions[0];
  };

  const filteredFamilies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (categoryTab === 'custom') return [];
    return families.filter(fam => {
      if (categoryTab === 'vision' && fam.category !== 'vision') return false;
      if (categoryTab === 'voice' && fam.category !== 'voice') return false;
      if (categoryTab === 'reasoning_chat' && fam.category !== 'reasoning' && fam.category !== 'chat') return false;
      if (!q) return true;
      const hay = `${fam.name} ${fam.provider} ${fam.description} ${(fam.versions || []).map(v => `${v.name} ${v.version_label} ${v.quantization}`).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [families, categoryTab, searchQuery]);

  const filteredCustomModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customModels.filter(m => {
      if (categoryTab === 'vision' && !m.supports_vision && m.category !== 'vision') return false;
      if (categoryTab === 'voice' && m.category !== 'voice') return false;
      if (categoryTab === 'reasoning_chat' && m.category !== 'reasoning' && m.category !== 'chat') return false;
      if (!q) return true;
      const hay = `${m.name} ${m.filename} ${m.repo_id || ''} ${m.quantization || ''} ${m.category || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [customModels, categoryTab, searchQuery]);

  const handleInspectHf = async (repoOverride = null) => {
    const target = (repoOverride ?? hfRepoInput).trim();
    if (!target) {
      setHfError('Enter a Hugging Face repo ID (e.g. ggml-org/Qwen2.5-VL-3B-Instruct-GGUF) or URL.');
      return;
    }
    if (repoOverride) setHfRepoInput(repoOverride);
    setHfLoading(true);
    setHfError('');
    setHfResult(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/llm/hf/inspect?repo=${encodeURIComponent(target)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Failed to inspect repo (HTTP ${res.status})`);
      }
      setHfResult(data);
      setHfIncludeMmproj(Boolean(data.mmproj_files && data.mmproj_files.length > 0));
      setHfSelectedMmprojIdx(0);
    } catch (err) {
      setHfError(err.message || 'Could not inspect Hugging Face repository.');
    } finally {
      setHfLoading(false);
    }
  };

  const handleDownloadHfFile = async (fileItem) => {
    if (!hfResult || !fileItem) return;
    setHfDownloadingFile(fileItem.filename);
    setHfError('');
    try {
      const chosenMmproj =
        hfIncludeMmproj && hfResult.mmproj_files && hfResult.mmproj_files.length > 0
          ? hfResult.mmproj_files[hfSelectedMmprojIdx] || hfResult.mmproj_files[0]
          : null;

      const payload = {
        repo: hfResult.repo,
        filename: fileItem.filename,
        path: fileItem.path,
        size_bytes: fileItem.size_bytes,
        size_gb: fileItem.size_gb,
        download_url: fileItem.download_url,
        quantization: fileItem.quantization,
        category: chosenMmproj ? 'vision' : (hfResult.category || 'custom'),
        supports_vision: Boolean(chosenMmproj || hfResult.supports_vision),
        include_mmproj: Boolean(chosenMmproj),
        mmproj_filename: chosenMmproj?.filename || null,
        mmproj_path: chosenMmproj?.path || null,
        mmproj_url: chosenMmproj?.download_url || null,
        mmproj_size_bytes: chosenMmproj?.size_bytes || 0,
        mmproj_size_gb: chosenMmproj?.size_gb || 0,
        name: `${hfResult.repo.split('/').pop().replace(/-GGUF$/i, '')} (${fileItem.quantization})`
      };

      if (typeof handleStartHfDownload === 'function') {
        await handleStartHfDownload(payload);
      } else {
        const res = await fetch(`${API_BASE_URL}/api/llm/hf/download`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Failed to enqueue download');
        if (typeof onRefreshModels === 'function') await onRefreshModels();
      }
      setCategoryTab('custom');
    } catch (err) {
      setHfError(err.message || 'Failed to start Hugging Face download.');
    } finally {
      setHfDownloadingFile(null);
    }
  };

  const handleSubmitLocalImport = async (e) => {
    e.preventDefault();
    setLocalError('');
    setLocalSuccess('');
    if (!localPath.trim()) {
      setLocalError('Enter the full local path to a .gguf file.');
      return;
    }
    setLocalSubmitting(true);
    try {
      const payload = {
        path: localPath.trim(),
        mmproj_path: localMmprojPath.trim() || undefined,
        name: localName.trim() || undefined,
        category: localCategory,
        mode: localMode
      };
      if (typeof handleImportLocalModel === 'function') {
        await handleImportLocalModel(payload);
      } else {
        const res = await fetch(`${API_BASE_URL}/api/llm/import-local`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Import failed');
        if (typeof onRefreshModels === 'function') await onRefreshModels();
      }
      setLocalSuccess('Local model imported successfully!');
      setLocalPath('');
      setLocalMmprojPath('');
      setLocalName('');
      setCategoryTab('custom');
    } catch (err) {
      setLocalError(err.message || 'Failed to import local .gguf model.');
    } finally {
      setLocalSubmitting(false);
    }
  };

  const renderModelActionFooter = (ver) => {
    const dl = llmDownloadStates[ver.id] || {};
    const status = dl.status || (ver.downloaded ? 'downloaded' : ver.is_queued ? 'queued' : ver.is_downloading ? 'downloading' : ver.has_partial ? 'paused' : 'not_downloaded');
    const isDownloaded = status === 'downloaded' || Boolean(ver.downloaded);
    const isDownloading = status === 'downloading' || Boolean(ver.is_downloading);
    const isQueued = status === 'queued' || Boolean(ver.is_queued);
    const isPaused = status === 'paused' || (!isDownloaded && !isDownloading && !isQueued && Boolean(dl.has_partial || ver.has_partial));
    const isError = status === 'error';
    const isVoice = ver.category === 'voice';
    const isActive = activeLlmId === ver.id && isDownloaded;
    const isLoaded = loadedLlmId === ver.id && isDownloaded;
    const needsHfToken = Boolean(ver.requires_hf_token && !hasHfToken);
    const qPos = dl.queue_position || ver.queue_position || 1;
    const pct = dl.percent ?? ver.download_percent ?? 0;

    return (
      <div className="mt-auto pt-3 border-t border-slate-200/80 dark:border-[#2a3038] flex flex-col gap-2">
        {/* Progress bar for Downloading / Paused / Queued */}
        {(isDownloading || isPaused) && (
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#141923] border border-slate-200 dark:border-[#2a3038] space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-800 dark:text-slate-200">
              <span className="flex items-center gap-1.5 truncate">
                {isDownloading ? (
                  <RefreshCw size={11} className="animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
                ) : (
                  <Pause size={11} className="text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <span className="truncate">
                  {isDownloading ? `Downloading ${pct}%` : `Paused at ${pct}%`}
                </span>
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                {dl.downloaded || ver.download_downloaded || '0 MB'} / {dl.total || ver.download_total || `${ver.size_gb} GB`}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-[#232a33] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ${isPaused ? 'bg-amber-500' : 'bg-blue-600'}`}
                style={{ width: `${Math.max(2, Math.min(100, pct))}%` }}
              />
            </div>
            {isDownloading && (dl.speed || ver.download_speed) && (
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                {dl.speed || ver.download_speed}
              </div>
            )}
          </div>
        )}

        {isError && (
          <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 min-w-0">
              <AlertTriangle size={12} className="text-amber-600 shrink-0" />
              <span className="truncate">{dl.error || 'Download failed'}</span>
            </span>
          </div>
        )}

        {/* Action buttons row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500 dark:text-[#8b949e] min-w-0">
            <span>{ver.size_gb} GB</span>
            {ver.supports_vision && ver.mmproj_size_gb > 0 && (
              <span className="ml-1 text-indigo-600 dark:text-indigo-400">
                + {ver.mmproj_size_gb} GB mmproj
              </span>
            )}
            {ver.mmproj_downloading && (
              <span className="ml-1.5 text-blue-600 dark:text-blue-400 font-medium">· mmproj queued</span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isDownloading ? (
              <>
                {handlePauseLlmDownload && (
                  <button
                    type="button"
                    onClick={() => handlePauseLlmDownload(ver.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 dark:text-amber-200 border border-amber-200 dark:border-amber-800 transition-colors cursor-pointer"
                    title="Pause download (keeps .part file for resume)"
                  >
                    <Pause size={11} /> Pause
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCancelLlmDownload && handleCancelLlmDownload(ver.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:hover:bg-rose-900/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer"
                  title="Cancel download"
                >
                  <X size={11} /> Cancel
                </button>
              </>
            ) : isQueued ? (
              <>
                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                  Queued (#{qPos})
                </span>
                <button
                  type="button"
                  onClick={() => handleCancelLlmDownload && handleCancelLlmDownload(ver.id)}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer"
                  title="Remove from queue"
                >
                  <X size={11} />
                </button>
              </>
            ) : isPaused ? (
              <>
                <button
                  type="button"
                  onClick={() => handleDownloadLlm && handleDownloadLlm(ver.id, { allowHeavy: true })}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer shadow-xs"
                >
                  <Play size={11} /> Resume
                </button>
                <button
                  type="button"
                  onClick={() => handleCancelLlmDownload && handleCancelLlmDownload(ver.id)}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 dark:bg-[#1c2128] dark:text-slate-300 dark:hover:text-rose-400 border border-slate-200 dark:border-[#2e3640] transition-colors cursor-pointer"
                  title="Discard partial file"
                >
                  <X size={11} />
                </button>
              </>
            ) : isError ? (
              <>
                <button
                  type="button"
                  onClick={() => (handleRetryLlmDownload ? handleRetryLlmDownload(ver.id) : handleDownloadLlm && handleDownloadLlm(ver.id, { allowHeavy: true }))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer"
                >
                  <RotateCcw size={11} /> Retry
                </button>
                <button
                  type="button"
                  onClick={() => handleCancelLlmDownload && handleCancelLlmDownload(ver.id)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                  title="Dismiss"
                >
                  <X size={12} />
                </button>
              </>
            ) : isDownloaded ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (setDeleteTargetModel) {
                      setDeleteTargetModel({ id: ver.id, name: ver.name, sizeGb: ver.size_gb });
                    } else if (handleDeleteLlmModel) {
                      handleDeleteLlmModel(ver.id);
                    }
                  }}
                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                  title={`Delete ${ver.name}`}
                >
                  <Trash2 size={13} />
                </button>
                {isVoice ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <Check size={12} /> Ready
                  </span>
                ) : isActive ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <Check size={12} /> {isLoaded ? 'Loaded' : 'Active'}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      handleSelectLlmModel &&
                      handleSelectLlmModel(
                        {
                          id: ver.id,
                          name: ver.name,
                          parameters: ver.parameters || ver.quantization,
                          sizeGb: ver.size_gb,
                          supports_vision: ver.supports_vision,
                          isCloud: false
                        },
                        { keepModalOpen: true }
                      )
                    }
                    className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-800 dark:text-[#e6edf3] bg-white dark:bg-[#1c2128] hover:bg-slate-50 dark:hover:bg-[#2a323e] border border-slate-300 dark:border-[#343d4b] transition-colors cursor-pointer shadow-2xs"
                  >
                    Use Model
                  </button>
                )}
              </>
            ) : needsHfToken && onAddHfToken ? (
              <button
                type="button"
                onClick={onAddHfToken}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer"
                title="This gated model requires a Hugging Face read token"
              >
                <Key size={12} /> Add HF Token
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleDownloadLlm && handleDownloadLlm(ver.id, { allowHeavy: true })}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer shadow-xs"
              >
                <Download size={12} /> Download
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const isEmbedded = variant === 'embedded';

  return (
    <div className={`flex flex-col ${isEmbedded ? 'gap-4' : 'h-full min-h-0'}`}>
      {/* Top Toolbar: Category Filter Tabs + Search + HF / Local Import buttons */}
      <div className={`${isEmbedded ? 'rounded-2xl border border-slate-200 dark:border-[#2a3038] p-3.5' : 'px-6 py-3 border-b border-slate-200 dark:border-[#2a3038]'} bg-slate-50 dark:bg-[#0f141e] flex flex-col gap-3 shrink-0`}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Category Filter Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {CATEGORY_TABS.map(tab => {
              const active = categoryTab === tab.id;
              const badgeCount = tab.id === 'custom' && customModels.length > 0 ? customModels.length : null;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-white dark:bg-[#232a33] text-slate-900 dark:text-[#e6edf3] shadow-xs border border-slate-200 dark:border-[#343d4b]'
                      : 'text-slate-600 dark:text-[#8b949e] hover:text-slate-900 dark:hover:text-[#e6edf3] hover:bg-slate-200/60 dark:hover:bg-[#1a202c]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {badgeCount !== null && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-200">
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Action Buttons: Add from HF & Import Local .gguf */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveToolPanel(prev => (prev === 'hf' ? null : 'hf'))}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                activeToolPanel === 'hf'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white dark:bg-[#1a1f27] text-slate-800 dark:text-[#e6edf3] border-slate-200 dark:border-[#2e3640] hover:border-indigo-400 dark:hover:border-indigo-600'
              }`}
            >
              <Globe size={13} />
              <span>Add from Hugging Face</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveToolPanel(prev => (prev === 'import' ? null : 'import'))}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                activeToolPanel === 'import'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white dark:bg-[#1a1f27] text-slate-800 dark:text-[#e6edf3] border-slate-200 dark:border-[#2e3640] hover:border-emerald-400 dark:hover:border-emerald-600'
              }`}
            >
              <FolderOpen size={13} />
              <span>Import Local .gguf</span>
            </button>
          </div>
        </div>

        {/* Second Row: Search + Host Hardware Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter models, sizes, quants..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs bg-white dark:bg-[#1a1f27] border border-slate-200 dark:border-[#2e3640] text-slate-900 dark:text-[#e6edf3] placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          {hw && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-white dark:bg-[#1a1f27] border border-slate-200 dark:border-[#2e3640] px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-[#c9d1d9]">
                <Cpu size={11} className="text-emerald-500 shrink-0" />
                {hw.has_gpu ? `${hw.gpu_name || 'GPU'} (${hw.vram_gb || hw.gpu_vram_gb || 0} GB VRAM)` : `CPU · ${hw.cpu_cores || 4} Cores`}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-white dark:bg-[#1a1f27] border border-slate-200 dark:border-[#2e3640] px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-[#c9d1d9]">
                <HardDrive size={11} className="text-sky-500 shrink-0" />
                {hw.total_ram_gb || hw.ram_gb || 16} GB RAM
                {(hw.available_ram_gb || hw.ram_available_gb) ? ` (${hw.available_ram_gb || hw.ram_available_gb} GB free)` : ''}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Expandable Panel: Add from Hugging Face */}
      {activeToolPanel === 'hf' && (
        <div className={`${isEmbedded ? 'rounded-2xl border border-indigo-200 dark:border-indigo-800/80' : 'mx-6 mt-4 rounded-2xl border border-indigo-200 dark:border-indigo-800/80'} bg-white dark:bg-[#161c27] p-4 space-y-3 shadow-sm shrink-0`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe size={15} className="text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-xs font-bold text-slate-900 dark:text-[#e6edf3]">
                Add Any GGUF Model from Hugging Face
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveToolPanel(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={hfRepoInput}
              onChange={(e) => setHfRepoInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleInspectHf();
                }
              }}
              placeholder="e.g. ggml-org/Qwen2.5-VL-3B-Instruct-GGUF or https://huggingface.co/..."
              className="flex-1 px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#0f141e] border border-slate-200 dark:border-[#2e3640] text-slate-900 dark:text-[#e6edf3] focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            <button
              type="button"
              disabled={hfLoading}
              onClick={() => handleInspectHf()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white transition-colors cursor-pointer shrink-0"
            >
              {hfLoading ? <RefreshCw size={12} className="animate-spin" /> : <Sparkles size={12} />}
              <span>{hfLoading ? 'Fetching...' : 'Fetch Versions'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#8b949e]">
            <span>Try:</span>
            {[
              'ggml-org/Qwen2.5-VL-3B-Instruct-GGUF',
              'bartowski/phi-4-GGUF',
              'ggml-org/gemma-3-4b-it-GGUF'
            ].map(example => (
              <button
                key={example}
                type="button"
                onClick={() => handleInspectHf(example)}
                className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#1f2633] hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#2e3640] transition-colors cursor-pointer"
              >
                {example}
              </button>
            ))}
          </div>

          {hfError && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertTriangle size={13} className="shrink-0" />
              <span>{hfError}</span>
            </div>
          )}

          {hfResult && (
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900 dark:text-[#e6edf3]">{hfResult.repo}</span>
                  <span className="text-[11px] text-slate-500 dark:text-[#8b949e]">
                    {hfResult.total_gguf_count} GGUF version{hfResult.total_gguf_count === 1 ? '' : 's'}
                  </span>
                  {hfResult.supports_vision && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                      <Eye size={10} /> Vision
                    </span>
                  )}
                </div>
              </div>

              {/* Auto-detected mmproj checkbox */}
              {hfResult.mmproj_files && hfResult.mmproj_files.length > 0 && (
                <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/80 flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-indigo-900 dark:text-indigo-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hfIncludeMmproj}
                      onChange={(e) => setHfIncludeMmproj(e.target.checked)}
                      className="rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Auto-download paired Vision projector (`mmproj`) for `@desktop`</span>
                  </label>
                  {hfResult.mmproj_files.length > 1 ? (
                    <select
                      value={hfSelectedMmprojIdx}
                      onChange={(e) => setHfSelectedMmprojIdx(Number(e.target.value))}
                      className="px-2 py-1 rounded-lg text-[11px] bg-white dark:bg-[#11151f] border border-indigo-200 dark:border-indigo-800 text-slate-800 dark:text-slate-200"
                    >
                      {hfResult.mmproj_files.map((mm, idx) => (
                        <option key={mm.path} value={idx}>
                          {mm.filename} ({mm.size_human})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-[11px] text-indigo-700 dark:text-indigo-300 font-mono">
                      {hfResult.mmproj_files[0].filename} ({hfResult.mmproj_files[0].size_human})
                    </span>
                  )}
                </div>
              )}

              {/* Live .gguf file list */}
              {hfResult.files && hfResult.files.length > 0 ? (
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-200/80 dark:divide-[#2a3038] rounded-xl border border-slate-200 dark:border-[#2a3038] bg-slate-50 dark:bg-[#11151f]">
                  {hfResult.files.map(file => (
                    <div
                      key={file.path}
                      className="px-3 py-2 flex items-center justify-between gap-3 text-xs hover:bg-white dark:hover:bg-[#1a202c] transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200/80 dark:bg-[#232a33] text-slate-800 dark:text-slate-200 shrink-0">
                            {file.quantization}
                          </span>
                          <span className="font-medium text-slate-800 dark:text-[#e6edf3] truncate" title={file.filename}>
                            {file.filename}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] font-medium text-slate-600 dark:text-[#8b949e] whitespace-nowrap">
                          {file.size_human}
                        </span>
                        <HardwareFitPill fit={file.hardware_fit} />
                        <button
                          type="button"
                          disabled={hfDownloadingFile === file.filename}
                          onClick={() => handleDownloadHfFile(file)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white transition-colors cursor-pointer"
                        >
                          <Download size={11} />
                          <span>{hfDownloadingFile === file.filename ? 'Queuing...' : 'Download'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-[#8b949e]">
                  No `.gguf` files were found in this repository.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Expandable Panel: Import Local .gguf */}
      {activeToolPanel === 'import' && (
        <form
          onSubmit={handleSubmitLocalImport}
          className={`${isEmbedded ? 'rounded-2xl border border-emerald-200 dark:border-emerald-800/80' : 'mx-6 mt-4 rounded-2xl border border-emerald-200 dark:border-emerald-800/80'} bg-white dark:bg-[#161c27] p-4 space-y-3 shadow-sm shrink-0`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FolderOpen size={15} className="text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-xs font-bold text-slate-900 dark:text-[#e6edf3]">
                Import Existing Local .gguf Model
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveToolPanel(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#8b949e] mb-1">
                Model File Path (.gguf) *
              </label>
              <input
                type="text"
                value={localPath}
                onChange={(e) => setLocalPath(e.target.value)}
                placeholder="/home/user/models/model-Q4_K_M.gguf or C:\Models\model.gguf"
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#0f141e] border border-slate-200 dark:border-[#2e3640] text-slate-900 dark:text-[#e6edf3] focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#8b949e] mb-1">
                Optional Vision Projector Path (`mmproj*.gguf`) — enables Vision & `@desktop`
              </label>
              <input
                type="text"
                value={localMmprojPath}
                onChange={(e) => setLocalMmprojPath(e.target.value)}
                placeholder="Optional: /path/to/mmproj-model-f16.gguf"
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#0f141e] border border-slate-200 dark:border-[#2e3640] text-slate-900 dark:text-[#e6edf3] focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#8b949e] mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={localName}
                onChange={(e) => setLocalName(e.target.value)}
                placeholder="Optional custom name"
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#0f141e] border border-slate-200 dark:border-[#2e3640] text-slate-900 dark:text-[#e6edf3] focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#8b949e] mb-1">
                  Category
                </label>
                <select
                  value={localCategory}
                  onChange={(e) => setLocalCategory(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#0f141e] border border-slate-200 dark:border-[#2e3640] text-slate-900 dark:text-[#e6edf3]"
                >
                  <option value="custom">Custom / Imported</option>
                  <option value="vision">Vision & Desktop</option>
                  <option value="reasoning">Reasoning</option>
                  <option value="chat">Chat</option>
                  <option value="voice">Voice / STT</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#8b949e] mb-1">
                  Storage Mode
                </label>
                <select
                  value={localMode}
                  onChange={(e) => setLocalMode(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#0f141e] border border-slate-200 dark:border-[#2e3640] text-slate-900 dark:text-[#e6edf3]"
                >
                  <option value="reference">Reference in place</option>
                  <option value="copy">Copy to Models dir</option>
                </select>
              </div>
            </div>
          </div>

          {localError && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertTriangle size={13} className="shrink-0" />
              <span>{localError}</span>
            </div>
          )}
          {localSuccess && (
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <Check size={13} className="shrink-0" />
              <span>{localSuccess}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={localSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white transition-colors cursor-pointer"
            >
              <FolderOpen size={12} />
              <span>{localSubmitting ? 'Importing...' : 'Import Model'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Main Model Cards Grid */}
      <div className={`${isEmbedded ? 'grid grid-cols-1 md:grid-cols-2 gap-3.5' : 'p-6 overflow-y-auto flex-1 grid grid-cols-1 md:grid-cols-2 gap-3.5 content-start'}`}>
        {/* Curated Model Family Cards */}
        {filteredFamilies.map(fam => {
          const ver = getSelectedVersionForFamily(fam);
          if (!ver) return null;
          const catBadge = CATEGORY_BADGE_STYLES[fam.category] || CATEGORY_BADGE_STYLES.chat;
          const dl = llmDownloadStates[ver.id] || {};
          const isDownloaded = dl.status === 'downloaded' || Boolean(ver.downloaded);
          const isActive = activeLlmId === ver.id && isDownloaded;

          return (
            <div
              key={fam.id}
              className={`flex flex-col justify-between p-4 rounded-2xl border bg-white dark:bg-[#1a1f27] transition-all shadow-xs ${
                isActive
                  ? 'border-emerald-600 ring-1 ring-emerald-600'
                  : 'border-slate-200 dark:border-[#2a3038] hover:border-slate-300 dark:hover:border-[#3a4452]'
              }`}
            >
              <div className="flex flex-col gap-2.5 mb-3">
                {/* Header Row: Family Name + Badges */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-[#e6edf3] truncate">
                        {fam.name}
                      </h3>
                      {fam.supports_vision && (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800"
                          title="Supports Vision & @desktop DeskDive with paired mmproj"
                        >
                          <Eye size={10} /> Vision
                        </span>
                      )}
                      {fam.category === 'voice' && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800">
                          <Mic size={10} /> STT
                        </span>
                      )}
                      {fam.category === 'reasoning' && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-violet-50 text-violet-700 border border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800">
                          <Brain size={10} /> Reasoning
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-[#8b949e] mt-0.5">
                      {fam.provider}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${catBadge.cls}`}>
                      {catBadge.label}
                    </span>
                    <HardwareFitPill fit={ver.hardware_fit || dl.hardware_fit} />
                  </div>
                </div>

                {/* Description */}
                <p className="text-xs text-slate-600 dark:text-[#9ca3af] leading-relaxed line-clamp-2">
                  {fam.description}
                </p>

                {/* Version / Quantization Picker */}
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-semibold text-slate-500 dark:text-[#8b949e] shrink-0 flex items-center gap-1">
                    <Layers size={11} /> Version:
                  </label>
                  <select
                    value={ver.id}
                    onChange={(e) => setSelectedVersions(prev => ({ ...prev, [fam.id]: e.target.value }))}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-slate-50 dark:bg-[#11151f] border border-slate-200 dark:border-[#2e3640] text-slate-900 dark:text-[#e6edf3] focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                  >
                    {(fam.versions || []).map(v => {
                      const vDl = llmDownloadStates[v.id]?.status === 'downloaded' || v.downloaded;
                      return (
                        <option key={v.id} value={v.id}>
                          {v.version_label || v.name} — {v.size_gb} GB{vDl ? ' ✓' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {renderModelActionFooter(ver)}
            </div>
          );
        })}

        {/* Custom / Imported Model Cards */}
        {filteredCustomModels.map(m => {
          const catBadge = CATEGORY_BADGE_STYLES[m.category] || CATEGORY_BADGE_STYLES.custom;
          const dl = llmDownloadStates[m.id] || {};
          const isDownloaded = dl.status === 'downloaded' || Boolean(m.downloaded);
          const isActive = activeLlmId === m.id && isDownloaded;

          return (
            <div
              key={m.id}
              className={`flex flex-col justify-between p-4 rounded-2xl border bg-white dark:bg-[#1a1f27] transition-all shadow-xs ${
                isActive
                  ? 'border-emerald-600 ring-1 ring-emerald-600'
                  : 'border-slate-200 dark:border-[#2a3038] hover:border-slate-300 dark:hover:border-[#3a4452]'
              }`}
            >
              <div className="flex flex-col gap-2.5 mb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-[#e6edf3] truncate" title={m.name}>
                        {m.name}
                      </h3>
                      {m.supports_vision && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800">
                          <Eye size={10} /> Vision
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-[#8b949e] mt-0.5 truncate" title={m.filename}>
                      {m.source === 'local_import' ? 'Local Import' : (m.repo_id || 'Hugging Face')} · {m.quantization || 'GGUF'}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${catBadge.cls}`}>
                      {m.source === 'local_import' ? 'Imported' : catBadge.label}
                    </span>
                    <HardwareFitPill fit={m.hardware_fit || dl.hardware_fit} />
                  </div>
                </div>

                <p className="text-xs text-slate-600 dark:text-[#9ca3af] leading-relaxed line-clamp-2">
                  {m.description || m.filename}
                </p>
              </div>

              {renderModelActionFooter(m)}
            </div>
          );
        })}

        {/* Empty State */}
        {filteredFamilies.length === 0 && filteredCustomModels.length === 0 && (
          <div className="col-span-full py-12 px-6 rounded-2xl border border-dashed border-slate-300 dark:border-[#2e3640] bg-slate-50 dark:bg-[#141923] text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800 dark:text-[#e6edf3]">
              {categoryTab === 'custom' ? 'No custom or imported models yet' : 'No matching models found'}
            </p>
            <p className="text-xs text-slate-500 dark:text-[#8b949e]">
              {categoryTab === 'custom'
                ? 'Use "Add from Hugging Face" to fetch any GGUF repo or "Import Local .gguf" to register a model already on disk.'
                : 'Try another category tab or search keyword.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
