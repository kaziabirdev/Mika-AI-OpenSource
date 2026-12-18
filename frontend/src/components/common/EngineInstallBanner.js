import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Download, Globe, Loader2, WifiOff, X } from 'lucide-react';
import { API_BASE_URL } from '../../utils/apiConfig';

export default function EngineInstallBanner({
  engineId,
  title = '',
  internetEnabled = true,
  onGoOnline = null,
  onInstalled = null,
  hasWallpaper = false,
}) {
  const [engine, setEngine] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const wasInstalledRef = useRef(false);

  const fetchEngine = useCallback(async () => {
    if (!engineId) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/engines/status`);
      if (!res.ok) return;
      const data = await res.json();
      const found = (data?.engines || []).find((e) => e.id === engineId) || null;
      setEngine(found);
      if (found?.installed && !wasInstalledRef.current) {
        wasInstalledRef.current = true;
        if (onInstalled) onInstalled(found);
      } else if (found && !found.installed) {
        wasInstalledRef.current = false;
      }
    } catch {
      // Non-fatal
    } finally {
      setLoaded(true);
    }
  }, [engineId, onInstalled]);

  useEffect(() => {
    fetchEngine();
  }, [fetchEngine]);

  const isInstalling = Boolean(
    engine && ['queued', 'installing_pkg', 'downloading_weights'].includes(engine.state)
  );

  useEffect(() => {
    if (!isInstalling) return undefined;
    const timer = setInterval(fetchEngine, 1000);
    return () => clearInterval(timer);
  }, [isInstalling, fetchEngine]);

  if (!loaded || !engine || engine.installed) {
    return null;
  }

  const handleDownload = async () => {
    setError('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/engines/${encodeURIComponent(engineId)}/install`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ internet_enabled: internetEnabled }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Failed to start install (${res.status})`);
        return;
      }
      await fetchEngine();
    } catch (err) {
      setError(err?.message || 'Network error starting install.');
    }
  };

  const handleCancel = async () => {
    try {
      await fetch(`${API_BASE_URL}/api/engines/${encodeURIComponent(engineId)}/cancel`, {
        method: 'POST',
      });
      await fetchEngine();
    } catch {}
  };

  const displayTitle = title || `${engine.name} is not downloaded yet`;

  return (
    <div
      className={`mb-3 rounded-xl border px-3 py-2.5 transition-colors ${
        hasWallpaper
          ? 'bg-amber-500/10 backdrop-blur-sm border-amber-500/30'
          : 'bg-amber-500/10 border-amber-500/30'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {internetEnabled ? (
            <Download size={14} className="text-amber-600 dark:text-amber-300 shrink-0" />
          ) : (
            <WifiOff size={14} className="text-amber-600 dark:text-amber-300 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[var(--mika-text)] leading-snug">
              {displayTitle}
            </div>
            <div className="text-[11px] text-[var(--mika-text-muted)] leading-snug">
              {isInstalling
                ? `${engine.stage_label || 'Downloading...'} (${engine.progress_pct || 0}%)`
                : engine.description}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isInstalling ? (
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border border-rose-500/30 cursor-pointer"
            >
              <X size={12} />
              Cancel
            </button>
          ) : internetEnabled ? (
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
            >
              <Download size={12} />
              Download Now (~{engine.estimated_mb} MB)
            </button>
          ) : onGoOnline ? (
            <button
              type="button"
              onClick={onGoOnline}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-semibold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
            >
              <Globe size={12} />
              Go Online to Download
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300">
              <WifiOff size={11} />
              Go Online to Download
            </span>
          )}
        </div>
      </div>

      {isInstalling && (
        <div className="mt-2 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-[var(--mika-text-muted)]">
            <span className="inline-flex items-center gap-1">
              <Loader2 size={10} className="animate-spin text-emerald-600" />
              {engine.stage_label || 'Installing...'}
            </span>
            <span>{engine.progress_pct || 0}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all duration-300 rounded-full"
              style={{ width: `${Math.max(5, engine.progress_pct || 0)}%` }}
            />
          </div>
        </div>
      )}

      {(error || (engine.state === 'error' && engine.error)) && (
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-rose-600 dark:text-rose-400">
          <AlertCircle size={12} className="shrink-0" />
          <span>{error || engine.error}</span>
        </div>
      )}
    </div>
  );
}
