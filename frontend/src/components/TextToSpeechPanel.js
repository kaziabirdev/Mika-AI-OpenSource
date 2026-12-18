import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Volume2, Download, Loader2, Trash2, AlertCircle, Sparkles, Copy, Check } from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';
import MikaSelect from './common/MikaSelect';

const MAX_CHARS = 5000;
const SAMPLES = [
  {
    label: 'English',
    text: 'Welcome to Mika AI. Everything runs locally on your machine with natural neural voices and zero cloud lock-in.'
  },
  {
    label: 'বাংলা',
    text: 'নমস্কার! আমি মিকা এআই। আপনার যেকোনো প্রশ্ন বা ভয়েসওভারের জন্য আমি প্রস্তুত।'
  },
  {
    label: 'हिन्दी',
    text: 'नमस्ते! मैं मीका एआई हूँ। मैं आपकी किसी भी स्क्रिप्ट को प्राकृतिक आवाज़ में बदल सकती हूँ।'
  }
];

export default function TextToSpeechPanel({ internetEnabled = true }) {
  const [text, setText] = useState(SAMPLES[0].text);
  const [voices, setVoices] = useState({ offline_voices: [], online_voices: [] });
  const [selectedEngine, setSelectedEngine] = useState('all');
  const [selectedLanguage, setSelectedLanguage] = useState('All');
  const [selectedVoice, setSelectedVoice] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);
  const [rate, setRate] = useState(1.0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [clips, setClips] = useState([]);
  const [activeClip, setActiveClip] = useState(null);
  const clipsRef = useRef([]);

  useEffect(() => {
    clipsRef.current = clips;
  }, [clips]);

  useEffect(() => {
    return () => {
      clipsRef.current.forEach((c) => {
        try { URL.revokeObjectURL(c.url); } catch {}
      });
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}/api/tts/voices`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const offline = Array.isArray(data.offline_voices) ? data.offline_voices : [];
        const online = Array.isArray(data.online_voices) ? data.online_voices : [];
        setVoices({ offline_voices: offline, online_voices: online });
        const firstInstalled = offline.find((v) => v.installed);
        if (firstInstalled) {
          setSelectedVoice(firstInstalled.id);
        } else if (internetEnabled && online.length > 0) {
          setSelectedVoice(online[0].id);
        } else if (offline.length > 0) {
          setSelectedVoice(offline[0].id);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [internetEnabled]);

  const availableLanguages = useMemo(() => {
    const set = new Set();
    if (selectedEngine !== 'edge') {
      voices.offline_voices.forEach((v) => v.language && set.add(v.language));
    }
    if (internetEnabled && selectedEngine !== 'kokoro') {
      voices.online_voices.forEach((v) => v.language && set.add(v.language));
    }
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [voices, internetEnabled, selectedEngine]);

  const filteredOffline = useMemo(
    () => selectedEngine === 'edge'
      ? []
      : selectedLanguage === 'All'
      ? voices.offline_voices
      : voices.offline_voices.filter((v) => v.language === selectedLanguage),
    [voices.offline_voices, selectedLanguage, selectedEngine]
  );

  const filteredOnline = useMemo(
    () => (!internetEnabled || selectedEngine === 'kokoro')
      ? []
      : selectedLanguage === 'All'
      ? voices.online_voices
      : voices.online_voices.filter((v) => v.language === selectedLanguage),
    [voices.online_voices, selectedLanguage, internetEnabled, selectedEngine]
  );

  const outputFormat = selectedVoice.startsWith('kokoro:') ? 'WAV' : 'MP3';

  useEffect(() => {
    const combined = [...filteredOffline, ...filteredOnline];
    if (combined.length > 0 && !combined.some((v) => v.id === selectedVoice)) {
      const preferred = combined.find((v) => v.installed) || combined[0];
      setSelectedVoice(preferred.id);
    }
  }, [filteredOffline, filteredOnline, selectedVoice]);

  const handleGenerate = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setError('Please enter some text to synthesize.');
      return;
    }
    if (trimmed.length > MAX_CHARS) {
      setError(`Text exceeds the ${MAX_CHARS.toLocaleString()} character limit.`);
      return;
    }
    if (selectedVoice.startsWith('edge:') && !internetEnabled) {
      setError('Online voices require internet access. Enable Online mode or choose an offline Kokoro voice.');
      return;
    }

    setError('');
    setIsGenerating(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/tts/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: trimmed, voice: selectedVoice, rate })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Speech synthesis failed (${res.status})`);
      }
      const contentType = res.headers.get('content-type') || 'audio/mpeg';
      const ext = contentType.includes('wav') ? 'wav' : 'mp3';
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);

      const allVoices = [...voices.offline_voices, ...voices.online_voices];
      const voiceMeta = allVoices.find((v) => v.id === selectedVoice);
      const newClip = {
        id: Date.now(),
        url,
        ext,
        voiceName: voiceMeta ? voiceMeta.name : selectedVoice,
        language: voiceMeta?.language || 'Multi-language',
        rate,
        preview: trimmed.slice(0, 64) + (trimmed.length > 64 ? '…' : ''),
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setActiveClip(newClip);
      setClips((prev) => [newClip, ...prev.slice(0, 9)]);
    } catch (err) {
      setError(err.message || 'Failed to generate speech.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = (clip) => {
    if (!clip?.url) return;
    const a = document.createElement('a');
    a.href = clip.url;
    a.download = `mika-voiceover-${clip.id}.${clip.ext}`;
    a.click();
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--mika-bg)] text-[var(--mika-text)] p-4 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Script Editor */}
        <div className="rounded-2xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-emerald-600 dark:text-emerald-400" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--mika-text-muted)]">
                Script Editor
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {SAMPLES.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => { setText(s.text); setError(''); }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-[var(--mika-border)] bg-[var(--mika-surface-2)] hover:border-emerald-500/40 text-[var(--mika-text)] transition-colors cursor-pointer"
                >
                  {s.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  if (!text) return;
                  navigator.clipboard?.writeText(text).then(() => {
                    setCopiedScript(true);
                    setTimeout(() => setCopiedScript(false), 1800);
                  }).catch(() => {});
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-[var(--mika-border)] text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] transition-colors cursor-pointer"
                title="Copy script"
              >
                {copiedScript ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                {copiedScript ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => { setText(''); setError(''); }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-[var(--mika-border)] text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] transition-colors cursor-pointer"
                title="Clear script"
              >
                <Trash2 size={12} />
                Clear
              </button>
            </div>
          </div>

          <textarea
            rows={6}
            maxLength={MAX_CHARS}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                if (!isGenerating && text.trim()) handleGenerate();
              }
            }}
            placeholder="Type or paste your script here in any language... (Ctrl+Enter to generate)"
            className="w-full rounded-xl border border-[var(--mika-border)] bg-[var(--mika-bg)] p-3.5 text-sm leading-relaxed text-[var(--mika-text)] placeholder:text-[var(--mika-text-muted)] outline-none focus:border-emerald-500 resize-y"
          />

          <div className="flex items-center justify-between text-[11px] text-[var(--mika-text-muted)]">
            <span>100+ languages · Offline Kokoro &amp; Online Neural voices</span>
            <span className="tabular-nums font-medium">
              {text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Engine, Language, Voice & Controls Bar */}
        <div className="rounded-2xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end shadow-xs">
          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--mika-text-muted)] mb-1.5">
              Engine / Model
            </label>
            <MikaSelect
              value={selectedEngine}
              onChange={setSelectedEngine}
              options={[
                { value: 'all', label: 'All Engines (Auto)' },
                { value: 'kokoro', label: 'Kokoro-82M (Offline · WAV)' },
                { value: 'edge', label: 'Edge Neural (Online · MP3)', disabled: !internetEnabled },
              ]}
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--mika-text-muted)] mb-1.5">
              Language
            </label>
            <MikaSelect
              value={selectedLanguage}
              onChange={setSelectedLanguage}
              searchable={availableLanguages.length > 8}
              options={availableLanguages.map((lang) => ({
                value: lang,
                label: lang === 'All' ? 'All Languages' : lang,
              }))}
            />
          </div>

          <div className="md:col-span-3">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--mika-text-muted)]">
                Voice
              </label>
              <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                {outputFormat}
              </span>
            </div>
            <MikaSelect
              value={selectedVoice}
              onChange={setSelectedVoice}
              groups={[
                ...(filteredOffline.length > 0
                  ? [{
                      label: 'Mika Neural (Offline · Kokoro)',
                      options: filteredOffline.map((v) => ({
                        value: v.id,
                        label: `${v.name}${v.installed ? '' : ' (Setup in Advanced)'}`,
                      })),
                    }]
                  : []),
                ...(filteredOnline.length > 0
                  ? [{
                      label: 'Natural Voices (Online · Free)',
                      options: filteredOnline.map((v) => ({
                        value: v.id,
                        label: `${v.name} · ${v.language}`,
                      })),
                    }]
                  : []),
              ]}
            />
          </div>

          <div className="md:col-span-2">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--mika-text-muted)] mb-1.5">
              <span>Rate</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-mono">{rate.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min="0.75"
              max="1.5"
              step="0.05"
              value={rate}
              onChange={(e) => setRate(parseFloat(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
          </div>

          <div className="md:col-span-2 flex justify-end">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating || !text.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs"
            >
              {isGenerating ? <Loader2 size={15} className="animate-spin" /> : <Volume2 size={15} />}
              <span>{isGenerating ? 'Generating…' : 'Generate Speech'}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Active Audio Output */}
        {activeClip && (
          <div className="rounded-2xl border border-emerald-500/30 bg-[var(--mika-surface)] p-4 sm:p-5 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[var(--mika-text)]">{activeClip.voiceName}</div>
                <div className="text-[11px] text-[var(--mika-text-muted)]">
                  {activeClip.language} · {activeClip.rate.toFixed(2)}x · {activeClip.ext.toUpperCase()} · {activeClip.createdAt}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleDownload(activeClip)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Download size={13} />
                Download Audio
              </button>
            </div>
            <audio controls src={activeClip.url} className="w-full h-10" />
          </div>
        )}

        {/* Recent Clips */}
        {clips.length > 0 && (
          <div className="rounded-2xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-4 sm:p-5 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--mika-text-muted)]">
              Recent Clips ({clips.length})
            </h3>
            <div className="divide-y divide-[var(--mika-border)]">
              {clips.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveClip(c)}
                    className="min-w-0 flex-1 text-left cursor-pointer hover:opacity-80"
                  >
                    <div className="text-xs font-medium text-[var(--mika-text)] truncate">{c.preview}</div>
                    <div className="text-[11px] text-[var(--mika-text-muted)]">
                      {c.voiceName} · {c.language} · {c.rate.toFixed(2)}x · {c.createdAt}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(c)}
                    className="p-2 rounded-lg border border-[var(--mika-border)] text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] cursor-pointer shrink-0"
                    title="Download"
                  >
                    <Download size={14} />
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
