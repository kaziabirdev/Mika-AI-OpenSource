import React, { useState } from 'react';
import {
  FileText,
  Globe,
  Loader2,
  Copy,
  Check,
  MessageSquarePlus,
  AlertCircle,
  Layers,
  Sparkles,
  WifiOff
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';

export default function WebMarkdownTool({
  hasWallpaper = false,
  internetEnabled = true,
  onEnableInternet = null,
  onSendToChat = null
}) {
  const [urlInput, setUrlInput] = useState('');
  const [crawlMode, setCrawlMode] = useState('single'); // 'single' | 'crawl'
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);

  const handleExtract = async (e) => {
    if (e) e.preventDefault();
    const raw = urlInput.trim();
    if (!raw || !internetEnabled) return;
    const normalized = raw.includes('://') ? raw : `https://${raw}`;
    setIsLoading(true);
    setError('');
    setCopied(false);

    try {
      const endpoint = crawlMode === 'crawl' ? '/api/web/crawl' : '/api/web/scrape';
      const body = crawlMode === 'crawl'
        ? { url: normalized, max_pages: 5, include_links: true, internet_enabled: true }
        : { url: normalized, include_links: true, internet_enabled: true };

      const res = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Request failed (${res.status})`);
        setResult(null);
      } else {
        const mdText = crawlMode === 'crawl'
          ? (data.combined_markdown || '')
          : (data.markdown || '');
        const title = crawlMode === 'crawl'
          ? `${data.pages_crawled || 1} pages crawled`
          : (data.title || normalized);
        const words = crawlMode === 'crawl'
          ? (data.total_words || 0)
          : (data.word_count || 0);
        setResult({
          title,
          url: data.final_url || data.start_url || normalized,
          words,
          elapsedMs: data.elapsed_ms ?? 0,
          cached: Boolean(data.cached),
          pagesCrawled: data.pages_crawled || 1,
          markdown: mdText
        });
      }
    } catch (err) {
      setError(err?.message || 'Unable to reach backend server.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!result?.markdown) return;
    try {
      await navigator.clipboard.writeText(result.markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const handleSendToChat = () => {
    if (!result?.markdown || !onSendToChat) return;
    const capped = result.markdown.length > 14000
      ? `${result.markdown.slice(0, 14000)}\n\n...[truncated]`
      : result.markdown;
    const promptText = `Here is the extracted Markdown from ${result.url} (${result.title}):\n\n${capped}\n\nPlease analyze or summarize this content.`;
    onSendToChat(promptText);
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
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
            <FileText size={16} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-[var(--mika-text-primary)]">
                Web to Markdown (Firecrawl-Style)
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                <Sparkles size={10} />
                <span>Zero-Key Local Engine</span>
              </span>
            </div>
            <p className="text-xs text-[var(--mika-text-secondary)] mt-0.5 leading-relaxed">
              Strip ads/nav boilerplate and convert any public webpage or multi-page docs site into clean LLM-ready Markdown.
            </p>
          </div>
        </div>

        {/* Mode Toggle */}
        <div className="inline-flex rounded-xl p-0.5 bg-[var(--mika-bg-elevated)] border border-[var(--mika-border-subtle)] shrink-0">
          <button
            type="button"
            onClick={() => setCrawlMode('single')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              crawlMode === 'single'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-[var(--mika-text-secondary)] hover:text-[var(--mika-text-primary)]'
            }`}
          >
            <Globe size={11} />
            <span>Single Page</span>
          </button>
          <button
            type="button"
            onClick={() => setCrawlMode('crawl')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              crawlMode === 'crawl'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-[var(--mika-text-secondary)] hover:text-[var(--mika-text-primary)]'
            }`}
          >
            <Layers size={11} />
            <span>Crawl Docs (5p)</span>
          </button>
        </div>
      </div>

      {!internetEnabled && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs">
          <span className="inline-flex items-center gap-1.5 truncate font-medium">
            <WifiOff size={13} className="shrink-0" />
            <span>Offline Mode is active — Web-to-Markdown is paused.</span>
          </span>
          {onEnableInternet && (
            <button
              type="button"
              onClick={() => onEnableInternet()}
              className="shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
            >
              Go Online
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleExtract} className="flex items-center gap-2">
        <input
          type="text"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          disabled={!internetEnabled || isLoading}
          placeholder={crawlMode === 'crawl' ? 'docs.python.org/3/tutorial/' : 'example.com or https://...'}
          aria-label="URL to extract as Markdown"
          className="flex-1 min-w-0 px-3 py-2 rounded-xl text-xs border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-canvas)] text-[var(--mika-text-primary)] placeholder:text-[var(--mika-text-muted)] focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!internetEnabled || isLoading || !urlInput.trim()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors cursor-pointer shrink-0"
        >
          {isLoading ? (
            <>
              <Loader2 size={13} className="animate-spin" />
              <span>{crawlMode === 'crawl' ? 'Crawling...' : 'Extracting...'}</span>
            </>
          ) : (
            <>
              <FileText size={13} />
              <span>Extract Markdown</span>
            </>
          )}
        </button>
      </form>

      {error && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <span className="break-words">{error}</span>
        </div>
      )}

      {result && (
        <div className="rounded-xl border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-canvas)] overflow-hidden">
          <div className="px-3 py-2 border-b border-[var(--mika-border-subtle)] bg-[var(--mika-bg-elevated)] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0 text-[11px]">
              <span className="font-semibold text-[var(--mika-text-primary)] truncate max-w-[210px]">
                {result.title}
              </span>
              <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[var(--mika-text-secondary)] font-mono text-[10px]">
                {result.words} words
              </span>
              <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[var(--mika-text-secondary)] font-mono text-[10px]">
                {result.elapsedMs}ms
              </span>
              {result.cached && (
                <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold text-[10px]">
                  Cached
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-[var(--mika-bg-surface)] hover:bg-slate-100 dark:hover:bg-slate-800 text-[var(--mika-text-primary)] border border-[var(--mika-border-subtle)] transition-colors cursor-pointer"
              >
                {copied ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                <span>{copied ? 'Copied' : 'Copy Markdown'}</span>
              </button>
              {onSendToChat && (
                <button
                  type="button"
                  onClick={handleSendToChat}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                >
                  <MessageSquarePlus size={11} />
                  <span>Send to Chat</span>
                </button>
              )}
            </div>
          </div>

          <pre className="p-3 text-[11px] font-mono text-[var(--mika-text-secondary)] whitespace-pre-wrap break-words max-h-60 overflow-y-auto leading-relaxed">
            {result.markdown || 'No readable content extracted.'}
          </pre>
        </div>
      )}
    </div>
  );
}
