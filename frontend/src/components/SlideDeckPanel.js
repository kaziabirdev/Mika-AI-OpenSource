import React, { useState, useEffect } from 'react';
import {
  Presentation,
  Loader2,
  Download,
  Copy,
  Check,
  Trash2,
  MessageSquarePlus,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Sparkles
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';
import MikaSelect from './common/MikaSelect';

const THEME_CHIPS = [
  { id: 'midnight', label: 'Midnight' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'corporate_light', label: 'Corporate Light' },
  { id: 'emerald', label: 'Emerald' }
];

const SLIDE_COUNTS = [5, 8, 12];

function formatOutlineMarkdown(deck) {
  if (!deck) return '';
  const slides = deck.deck_plan?.slides || [];
  const lines = [`# ${deck.title || 'Presentation'}`, ''];
  slides.forEach((s, idx) => {
    lines.push(`## ${idx + 1}. ${s.heading}`);
    if (s.subheading) lines.push(`*${s.subheading}*`);
    (s.bullets || []).forEach((b) => lines.push(`- ${b}`));
    if (s.speaker_notes) lines.push(`> Notes: ${s.speaker_notes}`);
    lines.push('');
  });
  return lines.join('\n');
}

export default function SlideDeckPanel({
  hasWallpaper = false,
  onSendToChat = null
}) {
  const [status, setStatus] = useState({ exporter_engine: 'stdlib_ooxml', decks_count: 0 });
  const [sourceTab, setSourceTab] = useState('prompt'); // 'prompt' | 'notes' | 'workspace'
  const [prompt, setPrompt] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [workspaces, setWorkspaces] = useState([]);
  const [workspaceId, setWorkspaceId] = useState('');
  const [theme, setTheme] = useState('midnight');
  const [slideCount, setSlideCount] = useState(5);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [decks, setDecks] = useState([]);
  const [selectedDeck, setSelectedDeck] = useState(null);
  const [showOutline, setShowOutline] = useState(false);
  const [copiedOutline, setCopiedOutline] = useState(false);

  const fetchAll = async () => {
    try {
      const [sRes, dRes, wRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/slides/status`),
        fetch(`${API_BASE_URL}/api/slides/decks`),
        fetch(`${API_BASE_URL}/api/graph/workspaces`)
      ]);
      if (sRes.ok) setStatus(await sRes.json());
      if (dRes.ok) {
        const dData = await dRes.json();
        const list = Array.isArray(dData?.decks) ? dData.decks : [];
        setDecks(list);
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
    fetchAll();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectDeck = async (id) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/slides/decks/${encodeURIComponent(id)}`);
      if (res.ok) setSelectedDeck(await res.json());
    } catch {}
  };

  const handleGenerate = async (e) => {
    if (e) e.preventDefault();
    setError('');
    setIsGenerating(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/slides/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim() || (sourceTab === 'workspace' ? 'Architecture & Key Insights' : 'Presentation'),
          source_text: sourceTab === 'notes' ? sourceText.trim() : '',
          workspace_id: sourceTab === 'workspace' ? workspaceId : '',
          slide_count: slideCount,
          theme
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Generation failed (${res.status})`);
      } else {
        setSelectedDeck(data);
        fetchAll();
      }
    } catch (err) {
      setError(err?.message || 'Network error generating slides.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDeleteDeck = async (id, e) => {
    e.stopPropagation();
    try {
      const res = await fetch(`${API_BASE_URL}/api/slides/decks/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        if (selectedDeck?.id === id) setSelectedDeck(null);
        fetchAll();
      }
    } catch {}
  };

  const handleCopyOutline = () => {
    if (!selectedDeck) return;
    navigator.clipboard?.writeText(formatOutlineMarkdown(selectedDeck));
    setCopiedOutline(true);
    setTimeout(() => setCopiedOutline(false), 1800);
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
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Presentation className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--mika-text)]">
              Slide Deck & PowerPoint Generator
            </h3>
            <p className="text-xs text-[var(--mika-text-muted)]">
              Interactive HTML5 slides & downloadable .pptx PowerPoint (100% offline)
            </p>
          </div>
        </div>

        <span className="px-2.5 py-1 rounded-full text-[11px] font-medium border bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
          Exporter: {status.exporter_engine}
        </span>
      </div>

      {/* Source Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
        {[
          { id: 'prompt', label: 'Topic Prompt' },
          { id: 'notes', label: 'Paste Notes' },
          { id: 'workspace', label: 'GraphRAG Workspace' }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSourceTab(t.id)}
            className={`px-2.5 py-1 rounded-xl text-xs font-medium ${
              sourceTab === t.id
                ? 'bg-blue-600 text-white'
                : 'bg-[var(--mika-surface)] text-[var(--mika-text-muted)] border border-[var(--mika-border)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleGenerate} className="space-y-2.5 mb-3">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Presentation topic or title..."
          className="w-full px-3 py-1.5 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)]"
        />

        {sourceTab === 'notes' && (
          <textarea
            rows={3}
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            placeholder="Paste outline, report, or notes to convert into slides..."
            className="w-full px-3 py-2 text-xs rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] resize-y"
          />
        )}

        {sourceTab === 'workspace' && (
          <MikaSelect
            value={workspaceId}
            onChange={setWorkspaceId}
            options={workspaces.length === 0
              ? [{ value: '', label: 'No workspaces indexed yet' }]
              : workspaces.map((w) => ({ value: w.id, label: w.name }))}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {THEME_CHIPS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setTheme(c.id)}
                className={`px-2 py-1 rounded-lg text-[11px] border ${
                  theme === c.id
                    ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/40'
                    : 'bg-[var(--mika-surface)] text-[var(--mika-text-muted)] border-[var(--mika-border)]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg bg-[var(--mika-surface)] border border-[var(--mika-border)] p-0.5">
              {SLIDE_COUNTS.map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setSlideCount(cnt)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                    slideCount === cnt ? 'bg-blue-600 text-white' : 'text-[var(--mika-text-muted)]'
                  }`}
                >
                  {cnt} slides
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={isGenerating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50"
            >
              {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {isGenerating ? 'Generating...' : 'Generate Slides'}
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

      {/* Live Deck Viewer */}
      {selectedDeck && (
        <div className="rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3 space-y-2.5 mb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--mika-text)] truncate">
              {selectedDeck.title} ({selectedDeck.slide_count} slides)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedDeck.pptx_url && (
                <a href={fullUrl(selectedDeck.pptx_url)} download={selectedDeck.pptx_filename} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-blue-600 text-white hover:bg-blue-500">
                  <Download className="w-3 h-3" />
                  Download .PPTX
                </a>
              )}
              {selectedDeck.html_url && (
                <a href={fullUrl(selectedDeck.html_url)} download={selectedDeck.html_filename} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)]">
                  <Download className="w-3 h-3" />
                  Download HTML
                </a>
              )}
              <button type="button" onClick={handleCopyOutline} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)]">
                {copiedOutline ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                {copiedOutline ? 'Copied' : 'Copy Outline'}
              </button>
              {onSendToChat && (
                <button type="button" onClick={() => onSendToChat(formatOutlineMarkdown(selectedDeck))} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)]">
                  <MessageSquarePlus className="w-3 h-3" />
                  Send to Chat
                </button>
              )}
            </div>
          </div>

          {selectedDeck.preview_html && (
            <iframe
              title="Interactive Slide Deck Preview"
              sandbox="allow-scripts"
              srcDoc={selectedDeck.preview_html}
              className="w-full h-72 rounded-xl border border-[var(--mika-border)] bg-slate-950"
            />
          )}

          <div>
            <button
              type="button"
              onClick={() => setShowOutline((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]"
            >
              {showOutline ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              Slide Outline & Speaker Notes
            </button>
            {showOutline && (
              <div className="mt-2 max-h-40 overflow-y-auto space-y-1.5 pr-1 text-xs">
                {(selectedDeck.deck_plan?.slides || []).map((s, idx) => (
                  <div key={idx} className="p-2 rounded-lg bg-[var(--mika-surface-2)]/60 border border-[var(--mika-border)]">
                    <div className="font-semibold text-[var(--mika-text)]">{idx + 1}. {s.heading}</div>
                    {s.speaker_notes && <div className="text-[11px] text-[var(--mika-text-muted)] mt-0.5">{s.speaker_notes}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Saved Decks */}
      {decks.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--mika-border)]">
          {decks.map((d) => (
            <div
              key={d.id}
              onClick={() => handleSelectDeck(d.id)}
              className={`group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs border cursor-pointer ${
                selectedDeck?.id === d.id
                  ? 'bg-blue-500/15 border-blue-500/40 text-blue-700 dark:text-blue-300'
                  : 'bg-[var(--mika-surface)] border-[var(--mika-border)] text-[var(--mika-text)]'
              }`}
            >
              <span className="truncate max-w-[160px]">{d.title}</span>
              <span className="text-[10px] text-[var(--mika-text-muted)]">({d.slide_count})</span>
              <button
                type="button"
                onClick={(e) => handleDeleteDeck(d.id, e)}
                title="Delete slide deck"
                aria-label={`Delete deck ${d.title}`}
                className="opacity-70 group-hover:opacity-100 hover:text-rose-500 transition-opacity"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
