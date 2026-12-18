import React, { useState, useEffect, useRef } from 'react';
import {
  Globe,
  ExternalLink,
  Square,
  X,
  Trash2,
  Monitor,
  Bot,
  Sparkles,
  ArrowRightLeft
} from 'lucide-react';
import { supportsBrowserAgent } from '../utils/modelCapabilities';
import { formatCleanApiError } from '../utils/errorFormatter';
import { STATUS_META, normalizeInputUrl, formatElapsed } from './live-browser/browserStatusMeta';
import LiveBrowserViewport from './live-browser/LiveBrowserViewport';
import LiveBrowserLogAndCards, { SensitiveApprovalCard } from './live-browser/LiveBrowserLogAndCards';
import LiveBrowserInputBar from './live-browser/LiveBrowserInputBar';

export default function LiveBrowserPanel({
  isOpen,
  onClose,
  browserStatus = {},
  onInstallObscura,
  onPauseInstall,
  onResumeInstall,
  onCancelInstall,
  onUninstallObscura,
  onNavigateUrl,
  onRunAgent,
  onApproveAgent,
  onSendResultToChat,
  onStopBrowser,
  onClearBrowser,
  currentWallpaper = '',
  activeLlmModel = null,
  isBrowserToolEnabled = true,
  internetEnabled = true,
  onEnableInternet = null,
  onSwitchAndRetryAgent = null,
  onOpenSettings = null
}) {
  const {
    installed = false,
    render_capable: renderCapable = true,
    needs_reinstall: needsReinstall = false,
    state: downloadState = 'not_installed',
    active = false,
    status = 'idle',
    current_url: currentUrl = '',
    page_title: pageTitle = '',
    screenshot_b64: screenshotB64 = null,
    error_message: errorMessage = null,
    error_detail: errorDetail = null,
    fallback_used: fallbackUsed = null,
    logs = [],
    agent_mode: agentMode = false,
    goal: activeGoal = '',
    current_step: currentStep = 0,
    max_steps: maxSteps = 10,
    current_thought: currentThought = '',
    pending_approval: pendingApproval = null,
    final_answer: finalAnswer = null,
    started_at: startedAt = null,
    cursor_state: cursorState = null,
    sources = []
  } = browserStatus || {};

  const isEngineReady = Boolean(installed && renderCapable && !needsReinstall);
  const [inputMode, setInputMode] = useState(() => (isEngineReady ? 'agent' : 'url'));
  const [testUrl, setTestUrl] = useState('example.com');
  const [agentGoal, setAgentGoal] = useState('');
  const [agentStartUrl, setAgentStartUrl] = useState('');
  const [logsExpanded, setLogsExpanded] = useState(true);
  const [navError, setNavError] = useState('');
  const [copiedResult, setCopiedResult] = useState(false);
  const [dismissedAnswerKey, setDismissedAnswerKey] = useState(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  const resultKey = finalAnswer ? `${activeGoal || ''}::${finalAnswer}` : null;

  const logContainerRef = useRef(null);
  const prevEngineReadyRef = useRef(isEngineReady);
  const localStartMsRef = useRef(null);

  useEffect(() => {
    if (active) {
      setDismissedAnswerKey(null);
    }
  }, [active]);

  useEffect(() => {
    if (!active) {
      localStartMsRef.current = null;
      setElapsedSec(0);
      return undefined;
    }
    const baseMs = startedAt ? startedAt * 1000 : (localStartMsRef.current || Date.now());
    if (!startedAt && !localStartMsRef.current) {
      localStartMsRef.current = baseMs;
    }
    const updateTick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - baseMs) / 1000)));
    };
    updateTick();
    const timer = setInterval(updateTick, 1000);
    return () => clearInterval(timer);
  }, [active, startedAt]);

  useEffect(() => {
    if (isEngineReady && !prevEngineReadyRef.current) {
      setInputMode('agent');
    }
    prevEngineReadyRef.current = isEngineReady;
  }, [isEngineReady]);

  // Auto-scroll Action Log to newest entry
  useEffect(() => {
    if (!logsExpanded || !logContainerRef.current) return;
    logContainerRef.current.scrollTo({
      top: logContainerRef.current.scrollHeight,
      behavior: 'smooth'
    });
  }, [logs.length, logsExpanded]);

  if (!isOpen) return null;

  const rawStatusMeta = STATUS_META[status] || STATUS_META.idle;
  const statusMeta =
    status === 'starting' && String(currentThought || '').toLowerCase().includes('loading')
      ? { ...rawStatusMeta, label: 'Loading Model' }
      : rawStatusMeta;
  const hasWallpaper = Boolean(currentWallpaper);
  const canRunAgentWithModel = supportsBrowserAgent(activeLlmModel);
  const isAgentBlocked = !isBrowserToolEnabled || !canRunAgentWithModel;
  const isAgentBusy = Boolean((active && agentMode) || status === 'awaiting_approval');
  const showStatusStrip = Boolean(
    active ||
    agentMode ||
    status === 'awaiting_approval' ||
    status === 'stopped' ||
    status === 'error'
  );
  const showDownloadManager =
    !installed ||
    needsReinstall ||
    !renderCapable ||
    downloadState === 'downloading' ||
    downloadState === 'paused' ||
    downloadState === 'extracting' ||
    downloadState === 'error';

  const latestErrorDetail =
    errorMessage ||
    ([...logs].reverse().find(entry => entry.status === 'error')?.detail) ||
    'Navigation failed. Please verify the URL and try again.';
  const formattedViewportError = formatCleanApiError(
    latestErrorDetail,
    activeLlmModel?.name || '',
    errorDetail ? { raw: errorDetail, summary: errorMessage } : null
  );

  const navigateTarget = async (rawUrl) => {
    const normalized = normalizeInputUrl(rawUrl);
    if (!normalized) return;
    setNavError('');
    try {
      const res = await onNavigateUrl?.(normalized);
      if (res && res.error) {
        setNavError(res.error);
      }
    } catch (err) {
      setNavError(err?.message || 'Navigation failed');
    }
  };

  const handleTestNavigate = (e) => {
    if (e) e.preventDefault();
    navigateTarget(testUrl);
  };

  const handleAgentSubmit = async (e) => {
    if (e) e.preventDefault();
    const goalTrimmed = agentGoal.trim();
    if (!goalTrimmed) return;
    setNavError('');
    const startNorm = agentStartUrl.trim() ? normalizeInputUrl(agentStartUrl) : '';
    try {
      const res = await onRunAgent?.({ goal: goalTrimmed, startUrl: startNorm });
      if (res && res.error) {
        setNavError(res.error);
      }
    } catch (err) {
      setNavError(err?.message || 'Failed to start agent');
    }
  };

  const handleRetryAgent = async () => {
    const goalToRun = String(activeGoal || agentGoal || '').trim();
    if (!goalToRun) return;
    setNavError('');
    const startNorm = agentStartUrl.trim() ? normalizeInputUrl(agentStartUrl) : '';
    try {
      const res = await onRunAgent?.({ goal: goalToRun, startUrl: startNorm });
      if (res && res.error) {
        setNavError(res.error);
      }
    } catch (err) {
      setNavError(err?.message || 'Failed to retry agent');
    }
  };

  const canRetryAgent = Boolean(agentMode && String(activeGoal || agentGoal || '').trim() && onRunAgent);

  const handleCopyFinalAnswer = async () => {
    if (!finalAnswer) return;
    try {
      await navigator.clipboard.writeText(finalAnswer);
      setCopiedResult(true);
      setTimeout(() => setCopiedResult(false), 1800);
    } catch {}
  };

  return (
    <aside
      aria-label="Live Browser Panel"
      className={`fixed inset-y-0 right-0 z-40 w-full max-w-md md:static md:w-[46%] md:max-w-[46%] xl:max-w-[540px] shrink-0 h-full flex flex-col overflow-hidden border-l transition-colors duration-200 ${
        hasWallpaper
          ? 'bg-white/85 dark:bg-[#0b0f19]/90 backdrop-blur-xl border-gray-200/70 dark:border-white/10'
          : 'bg-[var(--mika-bg-surface)] border-[var(--mika-border-subtle)]'
      } shadow-xl md:shadow-none`}
    >
      {/* Top Bar (2 clean rows when active/agent, 1 compact row when idle) */}
      <div className="shrink-0 px-3.5 py-2.5 border-b border-[var(--mika-border-subtle)] bg-[var(--mika-bg-elevated)] space-y-2">
        {/* Row 1: Title on left, Stop / Clear / Close on right */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              {agentMode ? <Bot size={15} /> : <Monitor size={15} />}
            </div>
            <span className="text-xs font-semibold text-[var(--mika-text-primary)] truncate">
              Live Browser
            </span>
            {!showStatusStrip && (
              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${statusMeta.pill} shrink-0`}>
                <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                {statusMeta.label}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {active && (
              <button
                type="button"
                onClick={() => onStopBrowser?.()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer"
                title="Stop active browser session"
              >
                <Square size={10} className="fill-current" />
                <span>Stop</span>
              </button>
            )}
            {!active && (screenshotB64 || logs.length > 0 || currentUrl || finalAnswer || status === 'error') && (
              <button
                type="button"
                onClick={() => onClearBrowser?.()}
                className="p-1.5 rounded-lg text-[var(--mika-text-muted)] hover:text-[var(--mika-text-primary)] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="Clear viewport and logs"
                aria-label="Clear viewport and logs"
              >
                <Trash2 size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--mika-text-muted)] hover:text-[var(--mika-text-primary)] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Close Live Browser Panel"
              aria-label="Close Live Browser Panel"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Row 2: Compact Live Status Strip */}
        {showStatusStrip && (
          <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${statusMeta.pill}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                {statusMeta.label}
              </span>
              {agentMode && (active || currentStep > 0) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                  Step {currentStep} / {maxSteps}
                </span>
              )}
              {fallbackUsed?.to_label && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 max-w-[230px] truncate">
                  <ArrowRightLeft size={9} className="shrink-0" />
                  <span className="truncate">Switched to {fallbackUsed.to_label}</span>
                </span>
              )}
            </div>
            {active && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-slate-100 dark:bg-slate-800 text-[var(--mika-text-muted)] shrink-0">
                {formatElapsed(elapsedSec)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Read-Only Address Bar */}
      <div className="shrink-0 px-3.5 py-2 border-b border-[var(--mika-border-subtle)] bg-[var(--mika-bg-canvas)]">
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-surface)]">
          <Globe size={13} className="text-[var(--mika-text-muted)] shrink-0" />
          <input
            type="text"
            readOnly
            value={currentUrl || ''}
            placeholder="No active URL"
            aria-label="Current browser URL"
            className="flex-1 min-w-0 bg-transparent text-xs text-[var(--mika-text-primary)] placeholder:text-[var(--mika-text-muted)] focus:outline-none truncate"
          />
          {currentUrl && (
            <a
              href={currentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--mika-text-muted)] hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors shrink-0"
              title="Open in external browser"
              aria-label="Open in external browser"
            >
              <ExternalLink size={13} />
            </a>
          )}
        </div>
        {pageTitle && (
          <p className="mt-1 px-1 text-[11px] font-medium text-[var(--mika-text-secondary)] truncate">
            {pageTitle}
          </p>
        )}
      </div>

      {/* Fixed Top Banners & Live Viewport Preview (shrink-0, never nested-scrolled) */}
      <div className="shrink-0 px-3.5 pt-2.5 space-y-2.5">
        {/* Live Agent Thought Banner */}
        {agentMode && currentThought && (active || status === 'awaiting_approval') && (
          <div className="px-3 py-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-xs flex items-start gap-2">
            <Sparkles size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <span className="font-semibold text-emerald-800 dark:text-emerald-300">Agent Thought: </span>
              <span className="text-[var(--mika-text-primary)] break-words">{currentThought}</span>
            </div>
          </div>
        )}

        {/* Sensitive Action Approval Card */}
        {status === 'awaiting_approval' && (
          <SensitiveApprovalCard
            pendingApproval={pendingApproval}
            onApproveAgent={onApproveAgent}
          />
        )}

        {/* Live Viewport */}
        <LiveBrowserViewport
          active={active}
          status={status}
          statusMeta={statusMeta}
          agentMode={agentMode}
          installed={installed}
          renderCapable={renderCapable}
          needsReinstall={needsReinstall}
          showDownloadManager={showDownloadManager}
          browserStatus={browserStatus}
          screenshotB64={screenshotB64}
          pageTitle={pageTitle}
          currentUrl={currentUrl}
          cursorState={cursorState}
          formattedViewportError={formattedViewportError}
          canRetryAgent={canRetryAgent}
          activeGoal={activeGoal}
          agentGoal={agentGoal}
          agentStartUrl={agentStartUrl}
          testUrl={testUrl}
          onSwitchAndRetryAgent={onSwitchAndRetryAgent}
          onRetryAgent={handleRetryAgent}
          onNavigateTarget={navigateTarget}
          onOpenSettings={onOpenSettings}
          onInstallObscura={onInstallObscura}
          onPauseInstall={onPauseInstall}
          onResumeInstall={onResumeInstall}
          onCancelInstall={onCancelInstall}
          onUninstallObscura={onUninstallObscura}
        />
      </div>

      {/* Single Scrollable Middle Region: Agent Result + Action Log (no nested scrollbars) */}
      <div
        ref={logContainerRef}
        className="flex-1 min-h-0 overflow-y-auto px-3.5 py-2.5 space-y-2.5"
      >
        <LiveBrowserLogAndCards
          finalAnswer={finalAnswer}
          active={active}
          dismissedAnswerKey={dismissedAnswerKey}
          resultKey={resultKey}
          onDismissAnswer={() => setDismissedAnswerKey(resultKey)}
          copiedResult={copiedResult}
          onCopyFinalAnswer={handleCopyFinalAnswer}
          onSendResultToChat={onSendResultToChat}
          activeGoal={activeGoal}
          sources={sources}
          logs={logs}
          logsExpanded={logsExpanded}
          onToggleLogs={() => setLogsExpanded(prev => !prev)}
        />
      </div>

      {/* Fixed Bottom Input Bar (hidden while agent is running so Action Log gets full vertical room) */}
      {!isAgentBusy && (
        <LiveBrowserInputBar
          internetEnabled={internetEnabled}
          onEnableInternet={onEnableInternet}
          inputMode={inputMode}
          onSelectInputMode={(mode) => { setInputMode(mode); setNavError(''); }}
          isAgentBlocked={isAgentBlocked}
          isBrowserToolEnabled={isBrowserToolEnabled}
          active={active}
          agentGoal={agentGoal}
          onAgentGoalChange={setAgentGoal}
          agentStartUrl={agentStartUrl}
          onAgentStartUrlChange={setAgentStartUrl}
          onAgentSubmit={handleAgentSubmit}
          testUrl={testUrl}
          onTestUrlChange={setTestUrl}
          onTestNavigate={handleTestNavigate}
          navError={navError}
        />
      )}
    </aside>
  );
}
