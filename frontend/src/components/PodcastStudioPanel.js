import React, { useState, useEffect, useRef } from 'react';
import {
  Headphones,
  Loader2,
  Upload,
  Download,
  Copy,
  Check,
  Trash2,
  MessageSquarePlus,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  Clock
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';
import MikaSelect from './common/MikaSelect';
import EngineInstallBanner from './common/EngineInstallBanner';

const STYLE_OPTIONS = [
  { id: 'deep_dive', label: 'Deep Dive' },
  { id: 'quick_brief', label: 'Quick Brief' },
  { id: 'debate', label: 'Debate' },
  { id: 'study_guide', label: 'Study Guide' }
];

const LENGTH_OPTIONS = [
  { id: 'short', label: 'Short' },
  { id: 'medium', label: 'Medium' }
];

function formatTranscriptMarkdown(ep) {
  if (!ep) return '';
  const lines = [`# ${ep.title || 'AI Podcast Overview'}`, ''];
  (ep.dialogue || []).forEach((t) => {
    lines.push(`**${t.name || t.speaker}:** ${t.text}`);
  });
  return lines.join('\n');
}

export default function PodcastStudioPanel({
  hasWallpaper = false,
  internetEnabled = true,
  onEnableInternet = null,
  onSendToChat = null
}) {
  const [status, setStatus] = useState({
    kokoro_available: false,
    ffmpeg_available: false,
    active_tts_engine: 'tone_fallback',
    episodes_count: 0,
    install_hint: 'pip install kokoro soundfile'
  });
  const [sourceTab, setSourceTab] = useState('text'); // 'text' | 'doc' | 'workspace'
  const [title, setTitle] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [docFile, setDocFile] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [workspaceId, setWorkspaceId] = useState('');
  const [style, setStyle] = useState('deep_dive');
  const [length, setLength] = useState('short');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [episodes, setEpisodes] = useState([]);
  const [selectedEp, setSelectedEp] = useState(null);
  const [copiedScript, setCopiedScript] = useState(false);
  const fileRef = useRef(null);

  const fetchStatusAndEpisodes = async () => {
    try {
      const [sRes, eRes, wRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/podcast/status`),
        fetch(`${API_BASE_URL}/api/podcast/episodes`),
        fetch(`${API_BASE_URL}/api/graph/workspaces`)
      ]);
      if (sRes.ok) setStatus(await sRes.json());
      if (eRes.ok) {
        const eData = await eRes.json();
        const list = Array.isArray(eData?.episodes) ? eData.episodes : [];
        setEpisodes(list);
        if (list.length > 0 && !selectedEp) setSelectedEp(list[0]);
      }
      if (wRes.ok) {
        const wData = await wRes.json();
        const ws = Array.isArray(wData?.workspaces) ? wData.workspaces : [];
        setWorkspaces(ws);
        if (ws.length > 0 && !workspaceId) setWorkspaceId(ws[0].id);
      }
    } catch {}
  };

  useEffect(() => {
    fetchStatusAndEpisodes();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleGenerate = async (e) => {
    if (e) e.preventDefault();
    setError('');
    setIsGenerating(true);
    try {
      let res;
      if (sourceTab === 'doc') {
        if (!docFile) {
          setError('Please select a PDF, Markdown, or TXT document first.');
          setIsGenerating(false);
          return;
        }
        const form = new FormData();
        form.append('file', docFile);
        if (title.trim()) form.append('title', title.trim());
        form.append('style', style);
        form.append('length', length);
        res = await fetch(`${API_BASE_URL}/api/podcast/generate`, { method: 'POST', body: form });
      } else {
        const payload = {
          title: title.trim() || undefined,
          source_text: sourceTab === 'text' ? sourceText.trim() : '',
          workspace_id: sourceTab === 'workspace' ? workspaceId : undefined,
          style,
          length
        };
        res = await fetch(`${API_BASE_URL}/api/podcast/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Podcast generation failed (${res.status})`);
      } else {
        setSelectedEp(data);
        fetchStatusAndEpisodes();
      }
    } catch (err) {
      setError(err?.message || 'Network error generating podcast.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDelete = async (id, e) => {
    if (e) e.stopPropagation();
    try {
      const res = await fetch(`${API_BASE_URL}/api/podcast/episodes/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        if (selectedEp?.id === id) setSelectedEp(null);
        fetchStatusAndEpisodes();
      }
    } catch {}
  };

  const handleCopyScript = () => {
    if (!selectedEp) return;
    navigator.clipboard?.writeText(formatTranscriptMarkdown(selectedEp));
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 1800);
  };

  const audioSrc = selectedEp?.audio_url
    ? (selectedEp.audio_url.startsWith('http') ? selectedEp.audio_url : `${API_BASE_URL}${selectedEp.audio_url}`)
    : '';

  return (
    <div
      className={`mt-5 rounded-2xl border p-4 transition-colors ${
        hasWallpaper
          ? 'bg-[var(--mika-surface)]/80 backdrop-blur-md border-[var(--mika-border)]'
          : 'bg-[var(--mika-surface-2)]/70 border-[var(--mika-border)]'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center">
            <Headphones className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--mika-text)]">
              AI Podcast Studio (Offline Kokoro-82M)
            </h3>
            <p className="text-xs text-[var(--mika-text-muted)]">
              NotebookLM-style two-host audio overviews from text, docs, or GraphRAG
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
            status.kokoro_available
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
              : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
          }`}
        >
          {status.kokoro_available ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              Kokoro-82M Ready
            </>
          ) : (
            <>
              <AlertCircle className="w-3.5 h-3.5" />
              Fallback · Install kokoro
            </>
          )}
        </span>
      </div>

      {!status.kokoro_available && (
        <EngineInstallBanner
          engineId="kokoro_tts"
          title="Kokoro-82M Neural Voice not installed (currently using tone fallback)"
          internetEnabled={internetEnabled}
          onGoOnline={onEnableInternet}
          onInstalled={fetchStatusAndEpisodes}
          hasWallpaper={hasWallpaper}
        />
      )}

      {/* Source Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
        {[
          { id: 'text', label: 'Paste Text' },
          { id: 'doc', label: 'Upload Doc (PDF/MD/TXT)' },
          { id: 'workspace', label: 'GraphRAG Workspace' }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSourceTab(t.id)}
            className={`px-2.5 py-1 rounded-xl text-xs font-medium transition-colors ${
              sourceTab === t.id
                ? 'bg-violet-600 text-white'
                : 'bg-[var(--mika-surface)] text-[var(--mika-text-muted)] border border-[var(--mika-border)] hover:text-[var(--mika-text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleGenerate} className="space-y-2.5 mb-3">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Optional episode title..."
          className="w-full px-3 py-1.5 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-1 focus:ring-violet-500"
        />

        {sourceTab === 'text' && (
          <textarea
            rows={3}
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            placeholder="Paste notes, article text, or topic summary to turn into a two-host podcast..."
            className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-1 focus:ring-violet-500 resize-y"
          />
        )}

        {sourceTab === 'doc' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] hover:opacity-85"
            >
              <Upload className="w-3.5 h-3.5" />
              {docFile ? docFile.name : 'Choose PDF / MD / TXT'}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.md,.txt"
              onChange={(e) => setDocFile(e.target.files?.[0] || null)}
              className="hidden"
            />
          </div>
        )}

        {sourceTab === 'workspace' && (
          <MikaSelect
            value={workspaceId}
            onChange={setWorkspaceId}
            options={workspaces.length === 0
              ? [{ value: '', label: 'No workspaces indexed yet' }]
              : workspaces.map((w) => ({ value: w.id, label: `${w.name} (${w.file_count || 0} files)` }))}
          />
        )}

        {/* Style & Length */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStyle(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                  style === opt.id
                    ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/40'
                    : 'bg-[var(--mika-surface)] text-[var(--mika-text-muted)] border-[var(--mika-border)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg bg-[var(--mika-surface)] border border-[var(--mika-border)] p-0.5">
              {LENGTH_OPTIONS.map((len) => (
                <button
                  key={len.id}
                  type="button"
                  onClick={() => setLength(len.id)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                    length === len.id
                      ? 'bg-violet-600 text-white'
                      : 'text-[var(--mika-text-muted)]'
                  }`}
                >
                  {len.label}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={isGenerating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-50 transition-colors"
            >
              {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {isGenerating ? 'Generating...' : 'Generate Podcast'}
            </button>
          </div>
        </div>
      </form>

      {error && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Player + Episodes Library */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        {/* Saved Episodes */}
        <div className="md:col-span-5 max-h-64 overflow-y-auto space-y-1.5 pr-1">
          {episodes.length === 0 ? (
            <div className="text-xs text-[var(--mika-text-muted)] py-6 text-center border border-dashed border-[var(--mika-border)] rounded-xl">
              No podcast episodes generated yet.
            </div>
          ) : (
            episodes.map((ep) => {
              const active = selectedEp?.id === ep.id;
              return (
                <div
                  key={ep.id}
                  onClick={() => setSelectedEp(ep)}
                  className={`group flex items-start justify-between gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    active
                      ? 'bg-violet-500/10 border-violet-500/40'
                      : 'bg-[var(--mika-surface)] border-[var(--mika-border)] hover:border-violet-500/30'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--mika-text)] truncate">
                      {ep.title}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-[10px] text-[var(--mika-text-muted)]">
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="w-2.5 h-2.5" />
                        {ep.duration_sec}s
                      </span>
                      <span>{ep.style}</span>
                      <span>{ep.tts_engine}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDelete(ep.id, e)}
                    title="Delete episode"
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-lg text-[var(--mika-text-muted)] hover:text-rose-500 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Player & Dialogue */}
        <div className="md:col-span-7 rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3 flex flex-col min-h-[220px] max-h-72">
          {!selectedEp ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[var(--mika-text-muted)]">
              Generate an episode to listen and read the two-host script.
            </div>
          ) : (
            <>
              {audioSrc && (
                <audio controls src={audioSrc} className="w-full h-9 mb-2.5 shrink-0" />
              )}

              <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 mb-2 border-b border-[var(--mika-border)] shrink-0">
                <span className="text-xs font-semibold text-[var(--mika-text)] truncate">
                  {selectedEp.title}
                </span>
                <div className="flex items-center gap-1.5">
                  {audioSrc && (
                    <a
                      href={audioSrc}
                      download={selectedEp.audio_filename}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)] hover:opacity-80"
                    >
                      <Download className="w-3 h-3" />
                      Download Audio
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyScript}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)] hover:opacity-80"
                  >
                    {copiedScript ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    {copiedScript ? 'Copied' : 'Copy Script'}
                  </button>
                  {onSendToChat && (
                    <button
                      type="button"
                      onClick={() => onSendToChat(formatTranscriptMarkdown(selectedEp))}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-violet-600 text-white hover:bg-violet-500"
                    >
                      <MessageSquarePlus className="w-3 h-3" />
                      Send to Chat
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto pr-1 space-y-2 text-xs">
                {(selectedEp.dialogue || []).map((turn, idx) => {
                  const isAlex = turn.speaker === 'host_a';
                  return (
                    <div key={idx} className="flex items-start gap-2">
                      <span
                        className={`shrink-0 px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                          isAlex
                            ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            : 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300'
                        }`}
                      >
                        {turn.name || (isAlex ? 'Alex' : 'Maya')}
                      </span>
                      <p className="text-[var(--mika-text)] leading-relaxed">{turn.text}</p>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
