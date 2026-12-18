import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  Square,
  Upload,
  Search,
  Trash2,
  Copy,
  Check,
  MessageSquarePlus,
  Loader2,
  AlertCircle,
  CheckCircle2,
  FileAudio,
  ListChecks,
  Clock
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';
import EngineInstallBanner from './common/EngineInstallBanner';

function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function buildMarkdownFromNote(note) {
  if (!note) return '';
  const lines = [`# ${note.title || 'Meeting Notes'}`, ''];
  if (note.summary) {
    lines.push('## Executive Summary', note.summary, '');
  }
  if (Array.isArray(note.key_points) && note.key_points.length > 0) {
    lines.push('## Key Points', ...note.key_points.map((p) => `- ${p}`), '');
  }
  if (Array.isArray(note.action_items) && note.action_items.length > 0) {
    lines.push('## Action Items', ...note.action_items.map((a) => `- [ ] ${a}`), '');
  }
  if (Array.isArray(note.decisions) && note.decisions.length > 0) {
    lines.push('## Decisions', ...note.decisions.map((d) => `- ${d}`), '');
  }
  if (note.transcript) {
    lines.push('## Transcript', note.transcript);
  }
  return lines.join('\n');
}

export default function AudioNotesPanel({
  hasWallpaper = false,
  internetEnabled = true,
  onEnableInternet = null,
  onSendToChat = null
}) {
  const [status, setStatus] = useState({ ffmpeg_available: false, whisper_backend: null, ready: false, notes_count: 0 });
  const [notes, setNotes] = useState([]);
  const [selectedNote, setSelectedNote] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [languageInput, setLanguageInput] = useState('');
  const [detailTab, setDetailTab] = useState('summary'); // 'summary' | 'transcript'
  const [checkedActions, setCheckedActions] = useState({});
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [error, setError] = useState('');
  const [copiedMd, setCopiedMd] = useState(false);

  const fileInputRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);

  const fetchStatus = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/audio-notes/status`);
      if (res.ok) {
        const data = await res.json();
        setStatus(data);
      }
    } catch {}
  };

  const fetchNotes = async (q = '') => {
    try {
      const url = q.trim()
        ? `${API_BASE_URL}/api/audio-notes?q=${encodeURIComponent(q.trim())}`
        : `${API_BASE_URL}/api/audio-notes`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data?.notes) ? data.notes : [];
        setNotes(list);
        if (list.length > 0 && !selectedNote) {
          setSelectedNote(list[0]);
        }
      }
    } catch {}
  };

  useEffect(() => {
    fetchStatus();
    fetchNotes();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try { recorderRef.current.stop(); } catch {}
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const uploadAndTranscribe = async (fileOrBlob, filename) => {
    setIsTranscribing(true);
    setError('');
    try {
      const form = new FormData();
      form.append('audio', fileOrBlob, filename);
      if (titleInput.trim()) form.append('title', titleInput.trim());
      if (languageInput.trim()) form.append('language', languageInput.trim());

      const res = await fetch(`${API_BASE_URL}/api/audio-notes/transcribe`, {
        method: 'POST',
        body: form
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Transcription failed (${res.status})`);
      } else {
        setSelectedNote(data);
        setTitleInput('');
        setDetailTab('summary');
        fetchStatus();
        fetchNotes(searchQuery);
      }
    } catch (err) {
      setError(err?.message || 'Network error while transcribing audio.');
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleStartRecording = async () => {
    setError('');
    if (!navigator?.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone recording is not supported in this browser environment.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) clearInterval(timerRef.current);
        setIsRecording(false);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 0) {
          uploadAndTranscribe(blob, `mic_recording_${Date.now()}.webm`);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecordSeconds(0);
      setIsRecording(true);
      timerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch (err) {
      setError(err?.message || 'Microphone access was denied.');
    }
  };

  const handleStopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadAndTranscribe(file, file.name);
    }
    e.target.value = '';
  };

  const handleDeleteNote = async (id, e) => {
    if (e) e.stopPropagation();
    try {
      const res = await fetch(`${API_BASE_URL}/api/audio-notes/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        if (selectedNote?.id === id) setSelectedNote(null);
        fetchStatus();
        fetchNotes(searchQuery);
      }
    } catch {}
  };

  const handleCopyMarkdown = () => {
    if (!selectedNote) return;
    navigator.clipboard?.writeText(buildMarkdownFromNote(selectedNote));
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 1800);
  };

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    fetchNotes(val);
  };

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
          <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <FileAudio className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--mika-text)]">
              Meeting & Audio Notes (Offline Whisper)
            </h3>
            <p className="text-xs text-[var(--mika-text-muted)]">
              100% local transcription, summaries, action items &amp; instant full-text search
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
            status.ready
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
              : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
          }`}
        >
          {status.ready ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              Whisper Ready ({status.whisper_backend})
            </>
          ) : (
            <>
              <AlertCircle className="w-3.5 h-3.5" />
              Install faster-whisper
            </>
          )}
        </span>
      </div>

      {/* Capture Controls */}
      {!status.ready && (
        <EngineInstallBanner
          engineId="whisper_base"
          title="Whisper Base (STT) is needed for offline audio transcription"
          internetEnabled={internetEnabled}
          onGoOnline={onEnableInternet}
          onInstalled={fetchStatus}
          hasWallpaper={hasWallpaper}
        />
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
        <input
          type="text"
          value={titleInput}
          onChange={(e) => setTitleInput(e.target.value)}
          placeholder="Optional meeting / lecture title..."
          className="px-3 py-1.5 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--mika-accent)]"
        />
        <input
          type="text"
          value={languageInput}
          onChange={(e) => setLanguageInput(e.target.value)}
          placeholder="Language (auto, en, bn, es...)"
          className="px-3 py-1.5 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--mika-accent)]"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        {!isRecording ? (
          <button
            type="button"
            disabled={isTranscribing}
            onClick={handleStartRecording}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 transition-colors"
          >
            <Mic className="w-3.5 h-3.5" />
            Record Microphone
          </button>
        ) : (
          <button
            type="button"
            onClick={handleStopRecording}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white animate-pulse transition-colors"
          >
            <Square className="w-3.5 h-3.5" />
            Stop & Transcribe ({formatDuration(recordSeconds)})
          </button>
        )}

        <button
          type="button"
          disabled={isTranscribing || isRecording}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--mika-surface)] hover:bg-[var(--mika-surface-2)] text-[var(--mika-text)] border border-[var(--mika-border)] disabled:opacity-50 transition-colors"
        >
          <Upload className="w-3.5 h-3.5" />
          Upload Audio/Video
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".mp3,.wav,.m4a,.webm,.ogg,.flac,.mp4"
          onChange={handleFileChange}
          className="hidden"
        />

        {isTranscribing && (
          <span className="inline-flex items-center gap-1.5 text-xs text-indigo-600 dark:text-indigo-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Transcribing & synthesizing notes locally...
          </span>
        )}
      </div>

      {error && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Search + Library + Detail Viewer */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        {/* Saved Notes List */}
        <div className="md:col-span-5 flex flex-col gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--mika-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder="Search meeting notes..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--mika-accent)]"
            />
          </div>

          <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
            {notes.length === 0 ? (
              <div className="text-xs text-[var(--mika-text-muted)] py-6 text-center border border-dashed border-[var(--mika-border)] rounded-xl">
                No saved meeting notes yet.
              </div>
            ) : (
              notes.map((n) => {
                const active = selectedNote?.id === n.id;
                return (
                  <div
                    key={n.id}
                    onClick={() => setSelectedNote(n)}
                    className={`group flex items-start justify-between gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      active
                        ? 'bg-indigo-500/10 border-indigo-500/40'
                        : 'bg-[var(--mika-surface)] border-[var(--mika-border)] hover:border-indigo-500/30'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--mika-text)] truncate">
                        {n.title}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-[10px] text-[var(--mika-text-muted)]">
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="w-2.5 h-2.5" />
                          {formatDuration(n.duration_sec)}
                        </span>
                        <span>{(n.created_at || '').slice(0, 10)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteNote(n.id, e)}
                      title="Delete note"
                      className="opacity-0 group-hover:opacity-100 p-1 rounded-lg text-[var(--mika-text-muted)] hover:text-rose-500 transition-opacity"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Detail Viewer */}
        <div className="md:col-span-7 rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3 flex flex-col min-h-[220px] max-h-72">
          {!selectedNote ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[var(--mika-text-muted)]">
              Record or upload audio to generate structured notes.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-[var(--mika-border)]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDetailTab('summary')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                      detailTab === 'summary'
                        ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                        : 'text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]'
                    }`}
                  >
                    Summary & Actions
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab('transcript')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                      detailTab === 'transcript'
                        ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                        : 'text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]'
                    }`}
                  >
                    Transcript
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyMarkdown}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)] hover:opacity-80"
                  >
                    {copiedMd ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    {copiedMd ? 'Copied' : 'Copy Markdown'}
                  </button>
                  {onSendToChat && (
                    <button
                      type="button"
                      onClick={() => onSendToChat(buildMarkdownFromNote(selectedNote))}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-indigo-600 text-white hover:bg-indigo-500"
                    >
                      <MessageSquarePlus className="w-3 h-3" />
                      Send to Chat
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto pr-1 space-y-2.5 text-xs text-[var(--mika-text)]">
                {detailTab === 'summary' ? (
                  <>
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mika-text-muted)] mb-1">
                        Executive Summary
                      </div>
                      <p className="leading-relaxed">{selectedNote.summary}</p>
                    </div>

                    {selectedNote.key_points?.length > 0 && (
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mika-text-muted)] mb-1">
                          Key Points
                        </div>
                        <ul className="list-disc pl-4 space-y-1">
                          {selectedNote.key_points.map((pt, idx) => (
                            <li key={idx}>{pt}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {selectedNote.action_items?.length > 0 && (
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mika-text-muted)] mb-1 flex items-center gap-1">
                          <ListChecks className="w-3.5 h-3.5" />
                          Action Items
                        </div>
                        <div className="space-y-1">
                          {selectedNote.action_items.map((act, idx) => {
                            const k = `${selectedNote.id}_${idx}`;
                            const checked = !!checkedActions[k];
                            return (
                              <label key={k} className="flex items-start gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => setCheckedActions((prev) => ({ ...prev, [k]: !prev[k] }))}
                                  className="mt-0.5 rounded border-[var(--mika-border)]"
                                />
                                <span className={checked ? 'line-through text-[var(--mika-text-muted)]' : ''}>
                                  {act}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {selectedNote.decisions?.length > 0 && (
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mika-text-muted)] mb-1">
                          Decisions
                        </div>
                        <ul className="list-disc pl-4 space-y-1">
                          {selectedNote.decisions.map((dec, idx) => (
                            <li key={idx}>{dec}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-1.5">
                    {selectedNote.segments?.length > 0 ? (
                      selectedNote.segments.map((seg, idx) => (
                        <div key={idx} className="flex items-start gap-2">
                          <span className="shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--mika-surface-2)] text-[var(--mika-text-muted)]">
                            {formatDuration(seg.start)}
                          </span>
                          <span>{seg.text}</span>
                        </div>
                      ))
                    ) : (
                      <p className="whitespace-pre-wrap">{selectedNote.transcript}</p>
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
