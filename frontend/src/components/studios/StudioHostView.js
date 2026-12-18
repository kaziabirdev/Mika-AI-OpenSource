import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from '../../utils/apiConfig';
import { ArrowLeft, Pin, PinOff, ShieldCheck, Globe } from 'lucide-react';
import { STUDIO_CATEGORIES, getStudioById } from './studioRegistry';
import StudioIcon from './StudioIcon';

import KnowledgeBrainPanel from '../KnowledgeBrainPanel';
import SqlAnalystPanel from '../SqlAnalystPanel';
import DocParserPanel from '../DocParserPanel';
import WebMarkdownTool from '../WebMarkdownTool';
import PodcastStudioPanel from '../PodcastStudioPanel';
import TextToSpeechPanel from '../TextToSpeechPanel';
import MotionVideoStudio from '../MotionVideoStudio';
import SlideDeckPanel from '../SlideDeckPanel';
import VideoStudioPanel from '../VideoStudioPanel';
import AudioNotesPanel from '../AudioNotesPanel';
import ModelArenaPanel from '../arena/ModelArenaPanel';
import EvalSuitePanel from '../evals/EvalSuitePanel';
import WorkflowStudioPanel from '../workflows/WorkflowStudioPanel';
import GitReviewerPanel from '../GitReviewerPanel';
import ScreenVisionPanel from '../ScreenVisionPanel';
import OpenAIGatewayPanel from '../OpenAIGatewayPanel';

export default function StudioHostView({
  studioId,
  pinnedStudioIds = [],
  onTogglePinStudio,
  onBackToChat,
  onSendToChat,
  onOpenArtifact,
  currentWallpaper = '',
  internetEnabled = true,
  onEnableInternet = null
}) {
  const studio = getStudioById(studioId);
  const hasWallpaper = Boolean(currentWallpaper);
  const isPinned = pinnedStudioIds.includes(studioId);
  const [missingEngine, setMissingEngine] = useState(false);

  useEffect(() => {
    const reqMap = {
      'text-to-speech': 'kokoro',
      'podcast-studio': 'kokoro',
      'video-dub-studio': 'whisper',
      'audio-notes': 'whisper',
      'doc-parser': 'rapidocr',
      'screen-vision': 'rapidocr'
    };
    const req = reqMap[studioId];
    if (!req) {
      setMissingEngine(false);
      return;
    }
    let cancelled = false;
    fetch(`${API_BASE_URL}/api/engines/status`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const engines = data.engines || data;
        const installed = Boolean(engines?.[req]?.installed ?? engines?.[req]?.ready ?? true);
        setMissingEngine(!installed);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [studioId]);

  if (!studio) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <p className="text-sm text-[var(--mika-text-muted)] mb-3">Studio not found.</p>
        <button
          type="button"
          onClick={onBackToChat}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-emerald-600 text-white"
        >
          <ArrowLeft size={13} />
          Back to Chat
        </button>
      </div>
    );
  }

  const categoryLabel = STUDIO_CATEGORIES.find((c) => c.id === studio.category)?.label || studio.category;

  const renderPanel = () => {
    switch (studio.id) {
      case 'graph_rag':
        return <KnowledgeBrainPanel hasWallpaper={hasWallpaper} onAskInChat={onSendToChat} />;
      case 'sql_analyst':
        return <SqlAnalystPanel hasWallpaper={hasWallpaper} onSendToChat={onSendToChat} />;
      case 'doc_parser':
        return (
          <DocParserPanel
            hasWallpaper={hasWallpaper}
            internetEnabled={internetEnabled}
            onEnableInternet={onEnableInternet}
            onSendToChat={onSendToChat}
          />
        );
      case 'web_markdown':
        return (
          <WebMarkdownTool
            hasWallpaper={hasWallpaper}
            internetEnabled={internetEnabled}
            onEnableInternet={onEnableInternet}
            onSendToChat={onSendToChat}
          />
        );
      case 'text-to-speech':
        return <TextToSpeechPanel internetEnabled={internetEnabled} />;
      case 'podcast_studio':
        return (
          <PodcastStudioPanel
            hasWallpaper={hasWallpaper}
            internetEnabled={internetEnabled}
            onEnableInternet={onEnableInternet}
            onSendToChat={onSendToChat}
          />
        );
      case 'motion_video':
        return <MotionVideoStudio hasWallpaper={hasWallpaper} onSendToChat={onSendToChat} />;
      case 'slide_deck':
        return <SlideDeckPanel hasWallpaper={hasWallpaper} onSendToChat={onSendToChat} />;
      case 'video_studio':
        return (
          <VideoStudioPanel
            hasWallpaper={hasWallpaper}
            internetEnabled={internetEnabled}
            onEnableInternet={onEnableInternet}
            onSendToChat={onSendToChat}
          />
        );
      case 'audio_notes':
        return (
          <AudioNotesPanel
            hasWallpaper={hasWallpaper}
            internetEnabled={internetEnabled}
            onEnableInternet={onEnableInternet}
            onSendToChat={onSendToChat}
          />
        );
      case 'model_arena':
        return (
          <ModelArenaPanel
            hasWallpaper={hasWallpaper}
            internetEnabled={internetEnabled}
            onSendToChat={onSendToChat}
          />
        );
      case 'eval_suite':
        return (
          <EvalSuitePanel
            hasWallpaper={hasWallpaper}
            internetEnabled={internetEnabled}
            onSendToChat={onSendToChat}
          />
        );
      case 'workflows':
        return (
          <WorkflowStudioPanel
            hasWallpaper={hasWallpaper}
            internetEnabled={internetEnabled}
            onSendToChat={onSendToChat}
          />
        );
      case 'git_reviewer':
        return <GitReviewerPanel hasWallpaper={hasWallpaper} onSendToChat={onSendToChat} />;
      case 'screen_vision':
        return (
          <ScreenVisionPanel
            hasWallpaper={hasWallpaper}
            internetEnabled={internetEnabled}
            onEnableInternet={onEnableInternet}
            onSendToChat={onSendToChat}
          />
        );
      case 'openai_gateway':
        return <OpenAIGatewayPanel hasWallpaper={hasWallpaper} />;
      case 'artifacts_sandbox':
        return (
          <div
            className={`rounded-2xl border p-6 space-y-4 ${
              hasWallpaper
                ? 'bg-white/75 dark:bg-black/35 backdrop-blur-md border-gray-200/70 dark:border-white/15'
                : 'bg-[var(--mika-surface)] border-[var(--mika-border)]'
            }`}
          >
            <div>
              <h2 className="text-base font-semibold text-[var(--mika-text)]">
                Live Artifacts &amp; Local Python Data Sandbox
              </h2>
              <p className="text-xs text-[var(--mika-text-muted)] mt-1">
                Launch the split-pane sandbox directly alongside chat to run AST-guarded Python/CSV scripts or live HTML/SVG/React previews.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onOpenArtifact?.({
                  type: 'python',
                  title: 'Python Data Sandbox',
                  code: '# Isolated Python Sandbox (numpy, pandas, matplotlib)\nvalues = [12, 19, 27, 35, 42]\nprint("Mean:", sum(values) / len(values))\n'
                })}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                Launch Python Data Sandbox
              </button>
              <button
                type="button"
                onClick={() => onOpenArtifact?.({
                  type: 'html',
                  title: 'HTML Live Canvas',
                  code: '<!doctype html>\n<html>\n<body style="font-family: system-ui; padding: 24px;">\n  <h2>Mika Live Canvas</h2>\n  <p>Edit code in the Code tab to preview live.</p>\n</body>\n</html>'
                })}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--mika-surface-2)] border border-[var(--mika-border)] text-[var(--mika-text)] hover:border-emerald-500/40 cursor-pointer"
              >
                Launch HTML Live Canvas
              </button>
            </div>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div
      className={`flex-1 min-h-0 flex flex-col overflow-hidden ${
        hasWallpaper ? 'bg-transparent' : 'bg-[var(--mika-bg)] dark:bg-[#0B0F19]'
      }`}
    >
      {/* Sticky Top Header Bar */}
      <div
        className={`px-6 pt-16 pb-3.5 border-b shrink-0 ${
          hasWallpaper
            ? 'border-gray-200/60 dark:border-white/10 bg-white/40 dark:bg-black/25 backdrop-blur-md'
            : 'border-[var(--mika-border)]'
        }`}
      >
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${studio.accent}`}>
              <StudioIcon name={studio.iconName} size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-semibold tracking-tight text-[var(--mika-text)] truncate">
                  {studio.name}
                </h1>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--mika-surface-2)] text-[var(--mika-text-muted)] border border-[var(--mika-border)]">
                  {categoryLabel}
                </span>
                {studio.offlineCapable ? (
                  missingEngine ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                      Setup Needed
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                      <ShieldCheck size={11} />
                      Offline Ready
                    </span>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/30">
                    <Globe size={11} />
                    Online
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--mika-text-muted)] truncate mt-0.5">
                {studio.description}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onTogglePinStudio && (
              <button
                type="button"
                onClick={() => onTogglePinStudio(studio.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                  isPinned
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                    : 'bg-[var(--mika-surface)] text-[var(--mika-text)] border-[var(--mika-border)] hover:border-emerald-500/40'
                }`}
              >
                {isPinned ? <PinOff size={13} /> : <Pin size={13} />}
                <span>{isPinned ? 'Pinned' : 'Pin to Sidebar'}</span>
              </button>
            )}

            {onBackToChat && (
              <button
                type="button"
                onClick={onBackToChat}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[var(--mika-surface)] border border-[var(--mika-border)] text-[var(--mika-text)] hover:border-emerald-500/40 cursor-pointer"
              >
                <ArrowLeft size={13} />
                <span>Back to Chat</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Single Scroll Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
        <div className="max-w-5xl mx-auto">
          {renderPanel()}
        </div>
      </div>
    </div>
  );
}
