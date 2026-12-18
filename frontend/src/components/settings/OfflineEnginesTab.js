import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  Loader2,
  Trash2,
  WifiOff,
  X,
  AlertCircle,
} from 'lucide-react';
import { API_BASE_URL } from '../../utils/apiConfig';

const STUDIO_LABELS = {
  audio_notes: 'Audio Notes',
  video_studio: 'Video Studio',
  podcast_studio: 'AI Podcast',
  doc_parser: 'Doc Parser',
  screen_vision: 'Screen Vision',
};

const GROUP_ORDER = ['stt', 'tts', 'ocr'];

export default function OfflineEnginesTab({
  internetEnabled = true,
  triggerToast = null,
}) {
  const [engines, setEngines] = useState([]);
  const [totalDiskMb, setTotalDiskMb] = useState(0);
  const [anyInstalling, setAnyInstalling] = useState(false);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState('');

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/engines/status`);
      if (!res.ok) return;
      const data = await res.json();
      setEngines(Array.isArray(data?.engines) ? data.engines : []);
      setTotalDiskMb(Number(data?.total_disk_mb || 0));
      setAnyInstalling(Boolean(data?.any_installing));
    } catch {
      // Ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    if (!anyInstalling) return undefined;
    const timer = setInterval(fetchStatus, 1000);
    return () => clearInterval(timer);
  }, [anyInstalling, fetchStatus]);

  const handleInstall = async (engineId) => {
    setActionError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/engines/${encodeURIComponent(engineId)}/install`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ internet_enabled: internetEnabled }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.error || `Install failed (${res.status})`;
        setActionError(msg);
        if (triggerToast) triggerToast(msg);
        return;
      }
      setAnyInstalling(true);
      await fetchStatus();
    } catch (err) {
      setActionError(err?.message || 'Failed to start download.');
    }
  };

  const handleCancel = async (engineId) => {
    setActionError('');
    try {
      await fetch(`${API_BASE_URL}/api/engines/${encodeURIComponent(engineId)}/cancel`, {
        method: 'POST',
      });
      await fetchStatus();
    } catch {}
  };

  const handleDelete = async (engine) => {
    setActionError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/engines/${encodeURIComponent(engine.id)}`, {
        method: 'DELETE',
      });
      if (res.ok && triggerToast) {
        triggerToast(`Removed local weights for ${engine.name}`);
      }
      await fetchStatus();
    } catch (err) {
      setActionError(err?.message || 'Failed to delete weights.');
    }
  };

  const grouped = useMemo(() => {
    const map = new Map();
    GROUP_ORDER.forEach((g) => map.set(g, []));
    engines.forEach((eng) => {
      const key = eng.group || 'other';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(eng);
    });
    return Array.from(map.entries()).filter(([, items]) => items.length > 0);
  }, [engines]);

  return (
    <div className="pt-4 border-t border-gray-100 dark:border-gray-800 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <Cpu size={13} className="text-emerald-600 dark:text-emerald-400" />
            <h4 className="text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider">
              Offline Studio Engines
            </h4>
          </div>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
            1-click local Whisper STT, Kokoro-82M TTS, and RapidOCR weights.
          </p>
        </div>

        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700">
          <HardDrive size={11} />
          {totalDiskMb.toFixed(1)} MB used
        </span>
      </div>

      {!internetEnabled && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-700 dark:text-amber-300">
          <WifiOff size={13} className="shrink-0" />
          <span>Offline Mode is active — switch to Online Mode to download new engines. Deleting weights works offline.</span>
        </div>
      )}

      {actionError && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-700 dark:text-rose-300">
          <AlertCircle size={13} className="shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-gray-500 py-3">
          <Loader2 size={14} className="animate-spin" />
          Checking local offline engines...
        </div>
      ) : (
        <div className="space-y-3">
          {grouped.map(([groupKey, items]) => (
            <div key={groupKey} className="space-y-1.5">
              <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                {items[0]?.group_label || groupKey}
              </div>
              <div className="space-y-1.5">
                {items.map((eng) => {
                  const isInstalling = ['queued', 'installing_pkg', 'downloading_weights'].includes(eng.state);
                  const isReady = Boolean(eng.installed);
                  return (
                    <div
                      key={eng.id}
                      className="rounded-xl border border-gray-200 dark:border-gray-700/80 bg-white dark:bg-gray-800/60 px-3 py-2.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-gray-800 dark:text-gray-100">
                              {eng.name}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-gray-700/70 text-gray-600 dark:text-gray-300">
                              ~{eng.estimated_mb} MB
                            </span>
                            {isReady && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                                <CheckCircle2 size={10} />
                                Ready
                                {eng.size_on_disk_mb > 0 ? ` (${eng.size_on_disk_mb} MB)` : ''}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 leading-snug">
                            {eng.description}
                          </p>
                          <div className="flex flex-wrap items-center gap-1 mt-1.5">
                            {(eng.used_by || []).map((sid) => (
                              <span
                                key={sid}
                                className="text-[10px] px-1.5 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700/50 text-gray-600 dark:text-gray-300"
                              >
                                {STUDIO_LABELS[sid] || sid}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isInstalling ? (
                            <button
                              type="button"
                              onClick={() => handleCancel(eng.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/30 cursor-pointer"
                            >
                              <X size={12} />
                              Cancel
                            </button>
                          ) : (
                            <>
                              {!isReady && (
                                <button
                                  type="button"
                                  disabled={!internetEnabled}
                                  title={internetEnabled ? `Download ${eng.name}` : 'Go Online to download'}
                                  onClick={() => handleInstall(eng.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white cursor-pointer"
                                >
                                  <Download size={12} />
                                  Download
                                </button>
                              )}
                              {(isReady || eng.weights_downloaded || eng.size_on_disk_mb > 0) && (
                                <button
                                  type="button"
                                  aria-label={`Delete ${eng.name} weights`}
                                  title={`Delete ${eng.name} local weights`}
                                  onClick={() => handleDelete(eng)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-gray-100 hover:bg-rose-500/15 dark:bg-gray-700/70 dark:hover:bg-rose-500/20 text-gray-600 hover:text-rose-600 dark:text-gray-300 dark:hover:text-rose-300 cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                  Delete
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {isInstalling && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-gray-500 dark:text-gray-400">
                            <span className="inline-flex items-center gap-1">
                              <Loader2 size={10} className="animate-spin text-emerald-600" />
                              {eng.stage_label || 'Installing...'}
                            </span>
                            <span>{eng.progress_pct || 0}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                            <div
                              className="h-full bg-emerald-600 transition-all duration-300 rounded-full"
                              style={{ width: `${Math.max(5, eng.progress_pct || 0)}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {eng.state === 'error' && eng.error && (
                        <div className="text-[11px] text-rose-600 dark:text-rose-400 leading-snug">
                          {eng.error}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
