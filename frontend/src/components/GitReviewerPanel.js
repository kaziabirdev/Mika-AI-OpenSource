import React, { useState, useEffect } from 'react';
import {
  GitBranch,
  Search,
  ShieldAlert,
  Copy,
  Check,
  Trash2,
  MessageSquarePlus,
  Loader2,
  AlertCircle,
  AlertTriangle,
  Info,
  History,
  ChevronDown,
  ChevronRight
} from 'lucide-react';
import { API_BASE_URL } from '../utils/apiConfig';

const SCOPE_OPTIONS = [
  { id: 'working_tree', label: 'Working Tree' },
  { id: 'staged', label: 'Staged' },
  { id: 'unstaged', label: 'Unstaged' },
  { id: 'last_commit', label: 'Last Commit' }
];

const RISK_STYLE = {
  low: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  medium: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
  high: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30'
};

export default function GitReviewerPanel({
  hasWallpaper = false,
  onSendToChat = null
}) {
  const [repoPath, setRepoPath] = useState('.');
  const [scope, setScope] = useState('working_tree');
  const [isInspecting, setIsInspecting] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const [inspectData, setInspectData] = useState(null);
  const [reviewData, setReviewData] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [activeTab, setActiveTab] = useState('findings'); // 'findings' | 'commit' | 'pr'
  const [showHistory, setShowHistory] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [error, setError] = useState('');

  const fetchReviews = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/git-reviewer/reviews`);
      if (res.ok) {
        const data = await res.json();
        setReviews(Array.isArray(data?.reviews) ? data.reviews : []);
      }
    } catch {}
  };

  useEffect(() => {
    fetchReviews();
  }, []);

  const handleInspect = async () => {
    setError('');
    setIsInspecting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/git-reviewer/inspect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo_path: repoPath.trim(), scope })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Inspect failed (${res.status})`);
      } else {
        setInspectData(data);
      }
    } catch (err) {
      setError(err?.message || 'Network error inspecting repository.');
    } finally {
      setIsInspecting(false);
    }
  };

  const handleReview = async (e) => {
    if (e) e.preventDefault();
    setError('');
    setIsReviewing(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/git-reviewer/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo_path: repoPath.trim(), scope })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Review failed (${res.status})`);
      } else {
        setReviewData(data);
        setActiveTab('findings');
        fetchReviews();
      }
    } catch (err) {
      setError(err?.message || 'Network error running code review.');
    } finally {
      setIsReviewing(false);
    }
  };

  const handleDeleteReview = async (id, e) => {
    e.stopPropagation();
    try {
      const res = await fetch(`${API_BASE_URL}/api/git-reviewer/reviews/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        if (reviewData?.id === id) setReviewData(null);
        fetchReviews();
      }
    } catch {}
  };

  const copyText = (key, text) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleSendReviewToChat = () => {
    if (!reviewData || !onSendToChat) return;
    const fLines = (reviewData.findings || [])
      .map((f) => `- **[${f.severity}]** \`${f.file}:${f.line}\` ${f.title} — ${f.suggestion}`)
      .join('\n');
    onSendToChat(
      `### Git Review (${reviewData.branch} · ${reviewData.risk_level} risk)\n${reviewData.summary}\n\n` +
      (fLines ? `**Findings:**\n${fLines}\n\n` : '') +
      `**Suggested Commit:** \`${reviewData.commit_message}\``
    );
  };

  const branchLabel = reviewData?.branch || inspectData?.branch;
  const filesChanged = reviewData?.files_changed ?? inspectData?.files_changed;
  const insCount = reviewData?.insertions ?? inspectData?.insertions;
  const delCount = reviewData?.deletions ?? inspectData?.deletions;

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
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <GitBranch className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--mika-text)]">
              Local Git & Code Reviewer (Offline)
            </h3>
            <p className="text-xs text-[var(--mika-text-muted)]">
              Read-only diff inspection, secret/bug static scan, commit & PR drafts
            </p>
          </div>
        </div>
      </div>

      {/* Repo & Scope Bar */}
      <form onSubmit={handleReview} className="space-y-2 mb-3">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <input
            type="text"
            value={repoPath}
            onChange={(e) => setRepoPath(e.target.value)}
            placeholder="Local Git repository path (e.g., . or /path/to/repo)"
            className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)]"
          />
          <button
            type="button"
            disabled={isInspecting || !repoPath.trim()}
            onClick={handleInspect}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] hover:border-amber-500/40 disabled:opacity-50"
          >
            {isInspecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            Inspect Diff
          </button>
          <button
            type="submit"
            disabled={isReviewing || !repoPath.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-amber-600 hover:bg-amber-500 text-white disabled:opacity-50"
          >
            {isReviewing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldAlert className="w-3.5 h-3.5" />}
            Run Code Review
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SCOPE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setScope(opt.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                scope === opt.id
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                  : 'bg-[var(--mika-surface)] text-[var(--mika-text-muted)] border-[var(--mika-border)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Header */}
      {(reviewData || inspectData) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] mb-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {branchLabel && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--mika-surface-2)] font-mono text-[11px] text-[var(--mika-text)]">
                <GitBranch className="w-3 h-3" />
                {branchLabel}
              </span>
            )}
            {reviewData?.risk_level && (
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium border uppercase ${RISK_STYLE[reviewData.risk_level] || RISK_STYLE.low}`}>
                {reviewData.risk_level} risk
              </span>
            )}
            <span className="text-[11px] text-[var(--mika-text-muted)]">
              {filesChanged ?? 0} files · <span className="text-emerald-600 dark:text-emerald-400">+{insCount ?? 0}</span> / <span className="text-rose-600 dark:text-rose-400">-{delCount ?? 0}</span>
            </span>
          </div>

          {reviewData && onSendToChat && (
            <button
              type="button"
              onClick={handleSendReviewToChat}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] bg-amber-600 text-white hover:bg-amber-500"
            >
              <MessageSquarePlus className="w-3 h-3" />
              Send to Chat
            </button>
          )}
        </div>
      )}

      {/* Review Results Tabs */}
      {reviewData && (
        <div className="rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface)] p-3 space-y-2.5 mb-3">
          <div className="flex items-center gap-1.5 border-b border-[var(--mika-border)] pb-2">
            {[
              { id: 'findings', label: `Review Findings (${reviewData.findings?.length || 0})` },
              { id: 'commit', label: 'Commit Message' },
              { id: 'pr', label: 'PR Description' }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium ${
                  activeTab === t.id
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeTab === 'findings' && (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1 text-xs">
              <p className="text-[var(--mika-text)] leading-relaxed">{reviewData.summary}</p>
              {(reviewData.findings || []).length === 0 ? (
                <div className="text-emerald-600 dark:text-emerald-400 py-2">
                  No static security or debug findings detected in this diff.
                </div>
              ) : (
                reviewData.findings.map((f, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl border border-[var(--mika-border)] bg-[var(--mika-surface-2)]/60 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--mika-text)]">
                        {f.severity === 'critical' ? (
                          <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                        ) : f.severity === 'warning' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                        ) : (
                          <Info className="w-3.5 h-3.5 text-sky-500" />
                        )}
                        {f.title}
                      </span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--mika-surface)] text-[var(--mika-text-muted)]">
                        {f.file}:{f.line}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--mika-text-muted)]">{f.suggestion}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'commit' && (
            <div className="space-y-2 text-xs">
              <div className="p-2.5 rounded-xl bg-[var(--mika-surface-2)] border border-[var(--mika-border)] font-mono text-[var(--mika-text)]">
                {reviewData.commit_message}
              </div>
              <button
                type="button"
                onClick={() => copyText('commit', reviewData.commit_message)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)]"
              >
                {copiedKey === 'commit' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                {copiedKey === 'commit' ? 'Copied' : 'Copy Commit'}
              </button>
            </div>
          )}

          {activeTab === 'pr' && (
            <div className="space-y-2 text-xs">
              <pre className="p-2.5 rounded-xl bg-[var(--mika-surface-2)] border border-[var(--mika-border)] whitespace-pre-wrap max-h-52 overflow-y-auto text-[var(--mika-text)]">
                {reviewData.pr_description}
              </pre>
              <button
                type="button"
                onClick={() => copyText('pr', reviewData.pr_description)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] bg-[var(--mika-surface-2)] text-[var(--mika-text)]"
              >
                {copiedKey === 'pr' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                {copiedKey === 'pr' ? 'Copied' : 'Copy PR'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Recent Reviews */}
      {reviews.length > 0 && (
        <div className="pt-2 border-t border-[var(--mika-border)]">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mika-text-muted)] hover:text-[var(--mika-text)]"
          >
            <History className="w-3.5 h-3.5" />
            Recent Reviews ({reviews.length})
            {showHistory ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>

          {showHistory && (
            <div className="mt-2 space-y-1.5 max-h-36 overflow-y-auto pr-1">
              {reviews.map((r) => (
                <div
                  key={r.id}
                  onClick={() => setReviewData(r)}
                  className="group flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--mika-surface)] border border-[var(--mika-border)] cursor-pointer hover:border-amber-500/30 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-medium text-[var(--mika-text)]">{r.branch}</span>
                    <span className="text-[var(--mika-text-muted)] ml-2 truncate">
                      {r.commit_message}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] uppercase text-[var(--mika-text-muted)]">{r.risk_level}</span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteReview(r.id, e)}
                      title="Delete review"
                      aria-label={`Delete review ${r.branch}`}
                      className="opacity-70 group-hover:opacity-100 p-0.5 text-[var(--mika-text-muted)] hover:text-rose-500 transition-opacity"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
