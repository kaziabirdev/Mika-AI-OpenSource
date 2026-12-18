import React from 'react';
import { motion } from 'framer-motion';
import logo from '../../assets/logo.png';
import MikaThinkingIndicator from '../common/MikaThinkingIndicator';

/**
 * Formats raw status strings into clean, professional UI labels like ChatGPT.
 */
function formatStatusText(rawText) {
  if (!rawText || typeof rawText !== 'string') return 'Thinking...';
  const lower = rawText.toLowerCase();
  if (lower.includes('searching') || lower.includes('search')) return 'Searching the web...';
  if (lower.includes('synthesiz')) return 'Synthesizing web results...';
  if (lower.includes('painting') || lower.includes('image')) return 'Creating image...';
  if (lower.includes('video')) return 'Creating video...';
  if (lower.includes('media')) return 'Creating media...';
  if (lower.includes('chromium') || lower.includes('browser') || lower.includes('browsing')) return 'Browsing the web...';
  if (lower.includes('weights') || lower.includes('ram')) return 'Loading model weights...';
  if (lower.includes('connecting') || lower.includes('cloud api')) return 'Connecting to API...';
  if (lower.includes('reading')) return 'Reading document...';
  if (lower.includes('thinking')) return 'Thinking...';

  // Strip leading emoji or symbols if custom message provided
  const cleaned = rawText.replace(/^[^\w\s]+/, '').trim();
  return cleaned || 'Thinking...';
}

export default function ThinkingIndicator({
  statusText = 'Thinking...',
  loadingText = '',
  currentWallpaper = '',
  mode = 'chat',
  progress = 0,
  asBubbleContent = false,
}) {
  const rawStatus = (statusText && statusText.trim().length > 0)
    ? statusText
    : (loadingText || 'Thinking...');

  const displayStatus = formatStatusText(rawStatus);

  const innerContent = <MikaThinkingIndicator statusText={displayStatus} size={20} />;

  const mediaProgress = (mode === 'image' || mode === 'video') && progress > 0 ? (
    <div className="flex items-center gap-2 px-1 mt-1">
      <div className="w-48 h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden border border-gray-200 dark:border-gray-700">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.5 }}
          className="h-full rounded-full bg-gradient-to-r from-teal-400 to-emerald-500"
        />
      </div>
      <span className="text-xs text-gray-500 dark:text-gray-400 font-medium w-8">
        {Math.round(progress)}%
      </span>
    </div>
  ) : null;

  // If rendered inside an existing MessageBubble container
  if (asBubbleContent) {
    return (
      <div className="flex flex-col gap-1.5 py-0.5">
        {innerContent}
        {mediaProgress}
      </div>
    );
  }

  // Standalone row layout (single assistant avatar + ultra-subtle glass status)
  return (
    <div className="w-full flex gap-3 items-start justify-start select-none">
      {/* AI Avatar */}
      <div className={`w-7 h-7 rounded-lg border shadow-xs overflow-hidden flex-shrink-0 min-w-[28px] min-h-[28px] mt-0.5 flex items-center justify-center ${
        currentWallpaper
          ? 'bg-white/90 dark:bg-black/40 border-gray-200/80 dark:border-white/15 backdrop-blur-sm'
          : 'bg-white dark:bg-[#161b22] border-gray-100 dark:border-[#2a3038]'
      }`}>
        <img src={logo} alt="Mika AI" className="w-full h-full object-cover flex-shrink-0" />
      </div>

      {/* Ultra-subtle glass status container */}
      <div className="flex flex-col gap-2 items-start max-w-full">
        <div className={`relative px-4 py-2.5 rounded-2xl rounded-tl-sm flex items-center transition-colors duration-200 min-h-[42px] ${
          currentWallpaper
            ? 'bg-white/80 dark:bg-black/35 backdrop-blur-md border border-white/30 dark:border-white/10 shadow-xs'
            : 'bg-[var(--mika-surface)]/85 backdrop-blur-sm border border-[var(--mika-border)]/70 shadow-xs'
        }`}>
          {innerContent}
        </div>

        {mediaProgress}
      </div>
    </div>
  );
}
