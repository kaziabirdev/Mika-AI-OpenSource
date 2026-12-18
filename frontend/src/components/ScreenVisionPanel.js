import React, { useState, useEffect, useRef } from 'react';
import {
  ScanEye,
  Monitor,
  AppWindow,
  Upload,
  Search,
  Copy,
  Check,
  Trash2,
  MessageSquarePlus,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  Loader2,
  ChevronDown,
  ChevronRight
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';
import EngineInstallBanner from './common/EngineInstallBanner';

export default function ScreenVisionPanel({
  hasWallpaper = false,
  internetEnabled = true,
  onEnableInternet = null,
  onSendToChat = null
}) {
  const [status, setStatus] = useState({
    desktop_capture_ready: false,
    capture_backends: [],
    ocr_engine: 'unavailable',
    ocr_ready: false,
    captures_count: 0,
    privacy_mode: 'on_demand_only'
  });
  const [captures, setCaptures] = useState([]);
  const [selected, setSelected] = useState(null);
  const [searchQ, setSearchQ] = useState('');
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState('');
  const [copiedOcr, setCopiedOcr] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const fileRef = useRef(null);

  const fetchStatusAndCaptures = async (q = searchQ) => {
    try {
      const [sRes, cRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/screen-vision/status`),
        fetch(
          q?.trim()
            ? `${API_BASE_URL}/api/screen-vision/captures?q=${encodeURIComponent(q.trim())}`
            : `${API_BASE_URL}/api/screen-vision/captures`
        )
      ]);
      if (sRes.ok) setStatus(await sRes.json());
      if (cRes.ok) {
        const data = await cRes.json();
        const list = Array.isArray(data?.captures) ? data.captures : [];
        setCaptures(list);
        if (list.length > 0 && !selected) setSelected(list[0]);
      }
    } catch {}
  };

  useEffect(() => {
    fetchStatusAndCaptures('');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCaptureDesktop = async () => {
    setError('');
    setIsWorking(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/screen-vision/capture`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Capture failed (${res.status})`);
      } else {
        setSelected(data);
        fetchStatusAndCaptures();
      }
    } catch (err) {
      setError(err?.message || 'Failed to capture desktop.');
    } finally {
      setIsWorking(false);
    }
  };

  const handlePickWindow = async () => {
    setError('');
    if (!navigator?.mediaDevices?.getDisplayMedia) {
      setError('Browser window/tab picker is not supported in this environment.');
      return;
    }
    setIsWorking(true);
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = stream.getVideoTracks()[0];
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();

      const w = video.videoWidth || 1280;
      const h = video.videoHeight || 720;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, w, h);

      // Immediately stop all tracks so the browser share indicator turns off right away
      stream.getTracks().forEach((t) => t.stop());
      if (track) track.stop();
      stream = null;

      const dataUrl = canvas.toDataURL('image/png');
      const res = await fetch(`${API_BASE_URL}/api/screen-vision/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: dataUrl,
          source: 'window_picker',
          filename: `window_${Date.now()}.png`
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Analysis failed (${res.status})`);
      } else {
        setSelected(data);
        fetchStatusAndCaptures();
      }
    } catch (err) {
      setError(err?.message || 'Window/tab selection was cancelled.');
    } finally {
      if (stream) {
        try { stream.getTracks().forEach((t) => t.stop()); } catch {}
      }
      setIsWorking(false);
    }
  };

  const handleUploadFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setIsWorking(true);
    try {
      const form = new FormData();
      form.append('image', file);
      form.append('source', 'upload');
      const res = await fetch(`${API_BASE_URL}/api/screen-vision/analyze`, {
        method: 'POST',
        body: form
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Upload analysis failed (${res.status})`);
      } else {
        setSelected(data);
        fetchStatusAndCaptures();
      }
    } catch (err) {
      setError(err?.message || 'Network error uploading screenshot.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleDelete = async (id, e) => {
    if (e) e.stopPropagation();
    try {
      const res = await fetch(`${API_BASE_URL}/api/screen-vision/captures/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        if (selected?.id === id) setSelected(null);
        fetchStatusAndCaptures();
      }
    } catch {}
  };

  const handleClearAll = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/screen-vision/captures`, { method: 'DELETE' });
      if (res.ok) {
        setSelected(null);
        setCaptures([]);
        fetchStatusAndCaptures('');
      }
    } catch {}
  };

  const handleCopyOcr = () => {
    if (!selected?.ocr_text) return;
    navigator.clipboard?.writeText(selected.ocr_text);
    setCopiedOcr(true);
    setTimeout(() => setCopiedOcr(false), 1800);
  };

  const handleExplainInChat = () => {
    if (!selected || !onSendToChat) return;
    const sigText = (selected.signals || []).map((s) => `[${s.label}] ${s.line}`).join('\n');
    const prompt = [
      'Please explain what is on this screen capture and fix any errors shown:',
      sigText ? `\nDetected Signals:\n${sigText}` : '',
      `\nExtracted OCR Text:\n\`\`\`\n${selected.ocr_text || '(empty)'}\n\`\`\``
    ].join('\n');
    onSendToChat(prompt);
  };

  const imgSrc = selected?.image_url
    ? (selected.image_url.startsWith('http') ? selected.image_url : `${API_BASE_URL}${selected.image_url}`)
    : '';

  return (
    <div
      className={`mt-5 rounded-2xl border p-4 transition-colors ${
        hasWallpaper
          ? 'bg-[var(--mika-surface)]/80 backdrop-blur-md border-[var(--mika-border)]'
          : 'bg-[var(--mika-surface-2)]/70 border-[var(--mika-border)]'
      }`}
    >
      {/* Header + Privacy Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
            <ScanEye className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--mika-text)]">
              On-Demand Screen Vision & OCR
            </h3>
            <p className="text-xs text-[var(--mika-text-muted)]">
              Read errors, terminal logs, or UI screenshots 100% offline
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
            <ShieldCheck className="w-3.5 h-3.5" />
            On-Demand Only · Zero Background Recording
          </span>
          <span
            className={`px-2 py-1 rounded-full text-[11px] font-medium border ${
              status.ocr_ready
                ? 'bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/30'
                : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
            }`}
          >
            OCR: {status.ocr_engine}
          </span>
        </div>
      </div>

      {/* Capture Actions */}
      {!status.ocr_ready && (
        <EngineInstallBanner
          engineId="rapid_ocr"
          title="RapidOCR Offline Vision is not installed (needed to read screenshots)"
          internetEnabled={internetEnabled}
          onGoOnline={onEnableInternet}
          onInstalled={() => fetchStatusAndCaptures()}
          hasWallpaper={hasWallpaper}
        />
      )}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <button
          type="button"
          disabled={isWorking}
          onClick={handleCaptureDesktop}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-teal-600 hover:bg-teal-500 text-white disabled:opacity-50"
        >
          {isWorking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Monitor className="w-3.5 h-3.5" />}
          Capture Desktop
        </button>

        <button
          type="button"
          disabled={isWorking}
          onClick={handlePickWindow}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] hover:border-teal-500/40 disabled:opacity-50"
        >
          <AppWindow className="w-3.5 h-3.5" />
          Pick Window / Tab
        </button>

        <button
          type="button"
          disabled={isWorking}
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] hover:border-teal-500/40 disabled:opacity-50"
        >
          <Upload className="w-3.5 h-3.5" />
          Upload Screenshot
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp"
          onChange={handleUploadFile}
          className="hidden"
        />
      </div>

      {error && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Analysis Viewer */}
      {selected && (
        <div className="rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3 space-y-2.5 mb-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              {imgSrc && (
                <img
                  src={imgSrc}
                  alt="Captured screen"
                  className="w-full max-h-44 object-contain rounded-lg border border-[var(--mika-border)] bg-black/5 dark:bg-white/5"
                />
              )}
              <div className="mt-1.5 text-[10px] text-[var(--mika-text-muted)]">
                {selected.width}×{selected.height} · {selected.source} · {selected.word_count} words
              </div>
            </div>

            <div className="md:col-span-7 flex flex-col gap-2">
              {Array.isArray(selected.signals) && selected.signals.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {selected.signals.map((sig, i) => (
                    <span
                      key={i}
                      title={sig.line}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-rose-500/10 text-rose-600 dark:text-rose-300 border border-rose-500/30"
                    >
                      <AlertTriangle className="w-3 h-3" />
                      {sig.label}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex-1 max-h-36 overflow-y-auto rounded-lg bg-[var(--mika-surface-2)]/60 border border-[var(--mika-border)] p-2 text-xs font-mono text-[var(--mika-text)] whitespace-pre-wrap">
                {selected.ocr_text || '(No text recognized in this capture)'}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyOcr}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)] hover:opacity-80"
                >
                  {copiedOcr ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  {copiedOcr ? 'Copied' : 'Copy OCR'}
                </button>
                {onSendToChat && (
                  <button
                    type="button"
                    onClick={handleExplainInChat}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] bg-teal-600 text-white hover:bg-teal-500"
                  >
                    <MessageSquarePlus className="w-3 h-3" />
                    Explain & Fix in Chat
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Recent Captures */}
      <div className="pt-2 border-t border-[var(--mika-border)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]"
          >
            {showHistory ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            Recent Captures ({captures.length})
          </button>

          {showHistory && captures.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="text-[11px] text-rose-500 hover:underline"
            >
              Clear All
            </button>
          )}
        </div>

        {showHistory && (
          <div className="mt-2 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--mika-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQ(val);
                  fetchStatusAndCaptures(val);
                }}
                placeholder="Search OCR text across captures..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)]"
              />
            </div>

            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              {captures.map((c) => (
                <div
                  key={c.id}
                  onClick={() => setSelected(c)}
                  className="group flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] cursor-pointer hover:border-teal-500/30 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[var(--mika-text)]">{c.source}</span>
                    <span className="text-[var(--mika-text-muted)] ml-2 truncate">
                      {(c.ocr_text || '').slice(0, 60) || '(no text)'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDelete(c.id, e)}
                    className="opacity-0 group-hover:opacity-100 p-0.5 text-[var(--mika-text-muted)] hover:text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
