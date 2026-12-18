import React, { useState, useEffect } from 'react';
import {
  Film,
  Loader2,
  Download,
  MessageSquarePlus,
  Code2,
  Copy,
  Check,
  Trash2,
  AlertCircle,
  Sparkles,
  Play
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';
import MikaSelect from './common/MikaSelect';

const THEME_OPTIONS = [
  { id: 'midnight', label: 'Midnight' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'neon', label: 'Neon' },
  { id: 'minimal_light', label: 'Minimal Light' }
];

const RATIO_OPTIONS = ['16:9', '9:16', '1:1'];
const DURATION_OPTIONS = [4, 6, 10];

export default function MotionVideoStudio({
  hasWallpaper = false,
  onSendToChat = null
}) {
  const [prompt, setPrompt] = useState('');
  const [theme, setTheme] = useState('midnight');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [durationSec, setDurationSec] = useState(6);
  const [isRendering, setIsRendering] = useState(false);
  const [error, setError] = useState('');
  const [renderResult, setRenderResult] = useState(null);
  const [outputTab, setOutputTab] = useState('video'); // 'video' | 'html'
  const [copiedHtml, setCopiedHtml] = useState(false);
  const [recentVideos, setRecentVideos] = useState([]);

  const fetchStatus = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/motion-video/status`);
      if (res.ok) {
        const data = await res.json();
        setRecentVideos(Array.isArray(data?.videos) ? data.videos : []);
      }
    } catch {}
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleRender = async (e) => {
    if (e) e.preventDefault();
    if (!prompt.trim()) return;
    setIsRendering(true);
    setError('');
    setCopiedHtml(false);
    try {
      const res = await fetch(`${API_BASE_URL}/api/motion-video/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          theme,
          aspect_ratio: aspectRatio,
          duration_sec: durationSec,
          fps: 24
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Render failed (${res.status})`);
      } else {
        setRenderResult(data);
        setOutputTab('video');
        fetchStatus();
      }
    } catch (err) {
      setError(err?.message || 'Unable to reach backend server.');
    } finally {
      setIsRendering(false);
    }
  };

  const handleCopyHtml = async () => {
    if (!renderResult?.preview_html) return;
    try {
      await navigator.clipboard.writeText(renderResult.preview_html);
      setCopiedHtml(true);
      setTimeout(() => setCopiedHtml(false), 1800);
    } catch {}
  };

  const handleDeleteVideo = async (filename) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/motion-video/files/${encodeURIComponent(filename)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        if (renderResult?.filename === filename) setRenderResult(null);
        fetchStatus();
      }
    } catch {}
  };

  const resolveMediaUrl = (urlPath) => {
    if (!urlPath) return '';
    return urlPath.startsWith('http') ? urlPath : `${API_BASE_URL}${urlPath}`;
  };

  return (
    <div
      className={`rounded-2xl border p-4 space-y-3 ${
        hasWallpaper
          ? 'bg-white/85 dark:bg-white/[0.06] border-gray-200/80 dark:border-white/10 backdrop-blur-md'
          : 'bg-[var(--mika-bg-surface)] border-[var(--mika-border-subtle)]'
      }`}
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20 flex items-center justify-center shrink-0">
            <Film size={16} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-[var(--mika-text-primary)]">
                Motion Graphics Studio (Code-to-Video)
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                <Sparkles size={10} />
                <span>Zero-GPU Offline</span>
              </span>
            </div>
            <p className="text-xs text-[var(--mika-text-secondary)] mt-0.5 leading-relaxed">
              Compile prompts into Hyperframes-style kinetic typography &amp; motion-graphics MP4 videos locally.
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleRender} className="space-y-2.5">
        <textarea
          rows={2}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          disabled={isRendering}
          placeholder="Describe your motion video (e.g., Mika AI Launch: 100% Private, Local GraphRAG, Autonomous Browser)..."
          aria-label="Motion video prompt"
          className="w-full px-3 py-2 rounded-xl text-xs border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-canvas)] text-[var(--mika-text-primary)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-2 focus:ring-emerald-500/40 resize-none disabled:opacity-50"
        />

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Theme Selector */}
            <div className="w-40">
              <MikaSelect
                value={theme}
                onChange={setTheme}
                options={THEME_OPTIONS.map((t) => ({ value: t.id, label: t.label }))}
              />
            </div>

            {/* Aspect Ratio Chips */}
            <div className="inline-flex rounded-lg p-0.5 bg-[var(--mika-bg-elevated)] border border-[var(--mika-border-subtle)]">
              {RATIO_OPTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAspectRatio(r)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    aspectRatio === r
                      ? 'bg-emerald-600 text-white'
                      : 'text-[var(--mika-text-secondary)] hover:text-[var(--mika-text-primary)]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            {/* Duration Chips */}
            <div className="inline-flex rounded-lg p-0.5 bg-[var(--mika-bg-elevated)] border border-[var(--mika-border-subtle)]">
              {DURATION_OPTIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDurationSec(d)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    durationSec === d
                      ? 'bg-emerald-600 text-white'
                      : 'text-[var(--mika-text-secondary)] hover:text-[var(--mika-text-primary)]'
                  }`}
                >
                  {d}s
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={isRendering || !prompt.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer shrink-0"
          >
            {isRendering ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Rendering...</span>
              </>
            ) : (
              <>
                <Play size={12} />
                <span>Render Video</span>
              </>
            )}
          </button>
        </div>
      </form>

      {error && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <span className="break-words">{error}</span>
        </div>
      )}

      {renderResult && (
        <div className="rounded-xl border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-canvas)] overflow-hidden">
          <div className="px-3 py-2 border-b border-[var(--mika-border-subtle)] bg-[var(--mika-bg-elevated)] flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex rounded-lg p-0.5 bg-[var(--mika-bg-surface)] border border-[var(--mika-border-subtle)]">
              <button
                type="button"
                onClick={() => setOutputTab('video')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  outputTab === 'video'
                    ? 'bg-emerald-600 text-white'
                    : 'text-[var(--mika-text-secondary)] hover:text-[var(--mika-text-primary)]'
                }`}
              >
                Rendered Video
              </button>
              <button
                type="button"
                onClick={() => setOutputTab('html')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  outputTab === 'html'
                    ? 'bg-emerald-600 text-white'
                    : 'text-[var(--mika-text-secondary)] hover:text-[var(--mika-text-primary)]'
                }`}
              >
                <Code2 size={11} />
                <span>Live HTML Preview</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {outputTab === 'html' && (
                <button
                  type="button"
                  onClick={handleCopyHtml}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-[var(--mika-bg-surface)] hover:bg-slate-100 dark:hover:bg-slate-800 text-[var(--mika-text-primary)] border border-[var(--mika-border-subtle)] cursor-pointer"
                >
                  {copiedHtml ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                  <span>{copiedHtml ? 'Copied' : 'Copy HTML'}</span>
                </button>
              )}
              <a
                href={resolveMediaUrl(renderResult.video_url)}
                download={renderResult.filename}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-[var(--mika-bg-surface)] hover:bg-slate-100 dark:hover:bg-slate-800 text-[var(--mika-text-primary)] border border-[var(--mika-border-subtle)]"
              >
                <Download size={11} />
                <span>Download</span>
              </a>
              {onSendToChat && (
                <button
                  type="button"
                  onClick={() => onSendToChat(`Create a motion graphics video about: ${prompt.trim()}`)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                >
                  <MessageSquarePlus size={11} />
                  <span>Send to Chat</span>
                </button>
              )}
            </div>
          </div>

          <div className="p-3 bg-black/5 dark:bg-black/30 flex items-center justify-center">
            {outputTab === 'video' ? (
              renderResult.format === 'mp4' ? (
                <video
                  src={resolveMediaUrl(renderResult.video_url)}
                  controls
                  loop
                  playsInline
                  className="max-h-72 rounded-xl border border-[var(--mika-border-subtle)] bg-black shadow-md"
                />
              ) : (
                <img
                  src={resolveMediaUrl(renderResult.video_url)}
                  alt={renderResult.filename}
                  className="max-h-72 rounded-xl border border-[var(--mika-border-subtle)] shadow-md"
                />
              )
            ) : (
              <iframe
                title="Motion Graphics Live HTML Preview"
                sandbox="allow-scripts"
                srcDoc={renderResult.preview_html || ''}
                className="w-full h-64 rounded-xl border border-[var(--mika-border-subtle)] bg-black"
              />
            )}
          </div>
        </div>
      )}

      {recentVideos.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--mika-text-muted)]">
            Recent Motion Renders ({recentVideos.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {recentVideos.slice(0, 4).map((v) => (
              <div
                key={v.filename}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-canvas)] text-[11px]"
              >
                <span className="truncate font-mono text-[var(--mika-text-primary)]">
                  {v.filename}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="uppercase text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[var(--mika-text-muted)]">
                    {v.format}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteVideo(v.filename)}
                    className="p-1 rounded-md text-[var(--mika-text-muted)] hover:text-rose-500 cursor-pointer"
                    aria-label={`Delete ${v.filename}`}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
