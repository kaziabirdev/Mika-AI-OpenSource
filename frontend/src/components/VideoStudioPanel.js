import React, { useState, useEffect, useRef } from 'react';
import {
  Clapperboard,
  Upload,
  Loader2,
  Download,
  Copy,
  Check,
  Trash2,
  MessageSquarePlus,
  AlertCircle,
  Clock,
  Subtitles,
  Volume2
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';
import EngineInstallBanner from './common/EngineInstallBanner';

const TARGET_LANGS = [
  { id: 'en', label: 'English' },
  { id: 'bn', label: 'Bengali' },
  { id: 'hi', label: 'Hindi' },
  { id: 'es', label: 'Spanish' },
  { id: 'fr', label: 'French' },
  { id: 'ja', label: 'Japanese' }
];

export default function VideoStudioPanel({
  hasWallpaper = false,
  internetEnabled = true,
  onEnableInternet = null,
  onSendToChat = null
}) {
  const [status, setStatus] = useState({
    ffmpeg_available: false,
    whisper_backend: null,
    tts_engine: 'tone_fallback',
    ready: false,
    jobs_count: 0
  });
  const [jobs, setJobs] = useState([]);
  const [selectedJob, setSelectedJob] = useState(null);
  const [mediaFile, setMediaFile] = useState(null);
  const [titleInput, setTitleInput] = useState('');
  const [enableDubbing, setEnableDubbing] = useState(false);
  const [targetLang, setTargetLang] = useState('en');
  const [voice, setVoice] = useState('host_b');
  const [activeTab, setActiveTab] = useState('chapters'); // 'chapters' | 'subtitles' | 'dubbed'
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');
  const [copiedSrt, setCopiedSrt] = useState(false);
  const fileRef = useRef(null);

  const fetchStatusAndJobs = async () => {
    try {
      const [sRes, jRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/video-studio/status`),
        fetch(`${API_BASE_URL}/api/video-studio/jobs`)
      ]);
      if (sRes.ok) setStatus(await sRes.json());
      if (jRes.ok) {
        const data = await jRes.json();
        const list = Array.isArray(data?.jobs) ? data.jobs : [];
        setJobs(list);
        if (list.length > 0 && !selectedJob) setSelectedJob(list[0]);
      }
    } catch {}
  };

  useEffect(() => {
    fetchStatusAndJobs();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleProcess = async (e) => {
    if (e) e.preventDefault();
    if (!mediaFile) return;
    setError('');
    setIsProcessing(true);
    try {
      const form = new FormData();
      form.append('media', mediaFile);
      if (titleInput.trim()) form.append('title', titleInput.trim());
      form.append('enable_dubbing', enableDubbing ? 'true' : 'false');
      form.append('target_language', targetLang);
      form.append('voice', voice);

      const res = await fetch(`${API_BASE_URL}/api/video-studio/process`, {
        method: 'POST',
        body: form
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Video processing failed (${res.status})`);
      } else {
        setSelectedJob(data);
        setMediaFile(null);
        setTitleInput('');
        setActiveTab(data.dubbed_url ? 'dubbed' : 'chapters');
        fetchStatusAndJobs();
      }
    } catch (err) {
      setError(err?.message || 'Network error processing media.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDeleteJob = async (id, e) => {
    if (e) e.stopPropagation();
    try {
      const res = await fetch(`${API_BASE_URL}/api/video-studio/jobs/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        if (selectedJob?.id === id) setSelectedJob(null);
        fetchStatusAndJobs();
      }
    } catch {}
  };

  const handleCopySrt = () => {
    if (!selectedJob?.srt_preview) return;
    navigator.clipboard?.writeText(selectedJob.srt_preview);
    setCopiedSrt(true);
    setTimeout(() => setCopiedSrt(false), 1800);
  };

  const handleSendSummary = () => {
    if (!selectedJob || !onSendToChat) return;
    const chaps = (selectedJob.chapters || []).map((c) => `- **${c.timestamp}** ${c.title}`).join('\n');
    onSendToChat(`# ${selectedJob.title}\n\n## Summary\n${selectedJob.summary}\n\n## Chapters\n${chaps}`);
  };

  const fullUrl = (u) => (!u ? '' : u.startsWith('http') ? u : `${API_BASE_URL}${u}`);

  return (
    <div
      className={`mt-5 rounded-2xl border p-4 transition-colors ${
        hasWallpaper
          ? 'bg-[var(--mika-surface)]/80 backdrop-blur-md border-[var(--mika-border)]'
          : 'bg-[var(--mika-surface-2)]/70 border-[var(--mika-border)]'
      }`}
    >
      {/* Header + Engine Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <Clapperboard className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--mika-text)]">
              Subtitle, Video Summary & Auto-Dubbing Studio
            </h3>
            <p className="text-xs text-[var(--mika-text-muted)]">
              Offline .SRT/.VTT subtitles, chapter summaries, and Kokoro TTS dubbing
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-medium">
          <span className={`px-2 py-0.5 rounded-full border ${status.ffmpeg_available ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border-emerald-500/30' : 'bg-amber-500/10 text-amber-600 border-amber-500/30'}`}>
            FFmpeg: {status.ffmpeg_available ? 'Ready' : 'Missing'}
          </span>
          <span className={`px-2 py-0.5 rounded-full border ${status.whisper_backend ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border-emerald-500/30' : 'bg-amber-500/10 text-amber-600 border-amber-500/30'}`}>
            Whisper: {status.whisper_backend || 'Not installed'}
          </span>
          <span className="px-2 py-0.5 rounded-full border bg-[var(--mika-surface)] text-[var(--mika-text-muted)] border-[var(--mika-border)]">
            TTS: {status.tts_engine}
          </span>
        </div>
      </div>

      {/* Upload & Options Form */}
      {!status.whisper_backend && (
        <EngineInstallBanner
          engineId="whisper_base"
          title="Whisper Base (STT) is required for offline subtitles & chapters"
          internetEnabled={internetEnabled}
          onGoOnline={onEnableInternet}
          onInstalled={fetchStatusAndJobs}
          hasWallpaper={hasWallpaper}
        />
      )}
      {status.tts_engine !== 'kokoro' && status.tts_engine !== 'kokoro_onnx' && (
        <EngineInstallBanner
          engineId="kokoro_tts"
          title="Kokoro-82M Neural Voice (TTS) for natural auto-dubbing"
          internetEnabled={internetEnabled}
          onGoOnline={onEnableInternet}
          onInstalled={fetchStatusAndJobs}
          hasWallpaper={hasWallpaper}
        />
      )}
      <form onSubmit={handleProcess} className="space-y-2.5 mb-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] hover:border-rose-500/40 truncate"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{mediaFile ? mediaFile.name : 'Choose Video / Audio (.mp4, .mkv, .mp3, .wav)'}</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".mp4,.mkv,.mov,.webm,.avi,.mp3,.wav,.m4a,.ogg"
            onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
            className="hidden"
          />

          <input
            type="text"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            placeholder="Optional video title..."
            className="px-3 py-2 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--mika-text)] cursor-pointer">
              <input
                type="checkbox"
                checked={enableDubbing}
                onChange={(e) => setEnableDubbing(e.target.checked)}
                className="rounded border-[var(--mika-border)]"
              />
              Auto-Dubbing (Kokoro TTS)
            </label>

            {enableDubbing && (
              <>
                <select
                  value={targetLang}
                  onChange={(e) => setTargetLang(e.target.value)}
                  className="px-2 py-1 text-xs rounded-lg bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)]"
                >
                  {TARGET_LANGS.map((l) => (
                    <option key={l.id} value={l.id}>{l.label}</option>
                  ))}
                </select>
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value)}
                  className="px-2 py-1 text-xs rounded-lg bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)]"
                >
                  <option value="host_b">Alex (Male)</option>
                  <option value="host_a">Maya (Female)</option>
                </select>
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={isProcessing || !mediaFile}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
          >
            {isProcessing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clapperboard className="w-3.5 h-3.5" />}
            {isProcessing ? 'Processing...' : 'Process Video'}
          </button>
        </div>
      </form>

      {error && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Results + Jobs History */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-4 max-h-60 overflow-y-auto space-y-1.5 pr-1">
          {jobs.length === 0 ? (
            <div className="text-xs text-[var(--mika-text-muted)] py-6 text-center border border-dashed border-[var(--mika-border)] rounded-xl">
              No processed videos yet.
            </div>
          ) : (
            jobs.map((j) => (
              <div
                key={j.id}
                onClick={() => setSelectedJob(j)}
                className={`group flex items-start justify-between gap-2 p-2 rounded-xl border cursor-pointer text-xs ${
                  selectedJob?.id === j.id
                    ? 'bg-rose-500/10 border-rose-500/40'
                    : 'bg-[var(--mika-surface)] border-[var(--mika-border)] hover:border-rose-500/30'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-medium text-[var(--mika-text)] truncate">{j.title}</div>
                  <div className="flex items-center gap-1.5 text-[10px] text-[var(--mika-text-muted)]">
                    <Clock className="w-2.5 h-2.5" />
                    <span>{j.duration_sec}s</span>
                    {j.dubbed_url && <span>· Dubbed</span>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDeleteJob(j.id, e)}
                  className="opacity-0 group-hover:opacity-100 p-0.5 text-[var(--mika-text-muted)] hover:text-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="md:col-span-8 rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3 flex flex-col min-h-[220px] max-h-72">
          {!selectedJob ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[var(--mika-text-muted)]">
              Upload a video or audio file to generate subtitles, chapters, and dubbing.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-[var(--mika-border)] shrink-0">
                <div className="flex items-center gap-1">
                  {[
                    { id: 'chapters', label: 'Chapters & Summary' },
                    { id: 'subtitles', label: 'Subtitles (.SRT / .VTT)' },
                    { id: 'dubbed', label: 'Dubbed Output' }
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-medium ${
                        activeTab === t.id
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                          : 'text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {onSendToChat && (
                  <button
                    type="button"
                    onClick={handleSendSummary}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-rose-600 text-white hover:bg-rose-500"
                  >
                    <MessageSquarePlus className="w-3 h-3" />
                    Send to Chat
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto pr-1 text-xs text-[var(--mika-text)]">
                {activeTab === 'chapters' && (
                  <div className="space-y-2.5">
                    <p className="leading-relaxed">{selectedJob.summary}</p>
                    {(selectedJob.chapters || []).map((ch, idx) => (
                      <div key={idx} className="p-2 rounded-lg bg-[var(--mika-surface-2)]/60 border border-[var(--mika-border)]">
                        <div className="font-semibold">
                          <span className="font-mono text-rose-600 dark:text-rose-400 mr-2">{ch.timestamp}</span>
                          {ch.title}
                        </div>
                        {ch.highlights?.length > 0 && (
                          <ul className="list-disc pl-4 mt-1 text-[11px] text-[var(--mika-text-muted)]">
                            {ch.highlights.map((h, hi) => <li key={hi}>{h}</li>)}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {activeTab === 'subtitles' && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedJob.srt_url && (
                        <a href={fullUrl(selectedJob.srt_url)} download={selectedJob.srt_filename} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)]">
                          <Download className="w-3 h-3" />
                          Download .SRT
                        </a>
                      )}
                      {selectedJob.vtt_url && (
                        <a href={fullUrl(selectedJob.vtt_url)} download={selectedJob.vtt_filename} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)]">
                          <Subtitles className="w-3 h-3" />
                          Download .VTT
                        </a>
                      )}
                      <button type="button" onClick={handleCopySrt} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)]">
                        {copiedSrt ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        {copiedSrt ? 'Copied' : 'Copy SRT'}
                      </button>
                    </div>
                    <pre className="p-2.5 rounded-lg bg-[var(--mika-surface-2)]/60 border border-[var(--mika-border)] font-mono text-[11px] whitespace-pre-wrap">
                      {selectedJob.srt_preview || '(Empty SRT)'}
                    </pre>
                  </div>
                )}

                {activeTab === 'dubbed' && (
                  <div className="space-y-2">
                    {selectedJob.dubbed_url ? (
                      <>
                        {selectedJob.dubbed_format === 'mp4' ? (
                          <video controls src={fullUrl(selectedJob.dubbed_url)} className="w-full max-h-44 rounded-lg bg-black" />
                        ) : (
                          <audio controls src={fullUrl(selectedJob.dubbed_url)} className="w-full" />
                        )}
                        <a href={fullUrl(selectedJob.dubbed_url)} download={selectedJob.dubbed_filename} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] bg-rose-600 text-white hover:bg-rose-500">
                          <Volume2 className="w-3.5 h-3.5" />
                          Download Dubbed ({selectedJob.dubbed_format?.toUpperCase()})
                        </a>
                      </>
                    ) : (
                      <div className="text-[var(--mika-text-muted)] py-6 text-center">
                        Auto-Dubbing was not enabled for this job.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
