import React, { useState, useEffect, useRef } from 'react';
import { Image, Globe, FileText, Video, MessageCircleDashed, ArrowRight } from 'lucide-react';
import {
  MascotRenderer,
  MikaBrandLogoMark,
  getStoredMascotConfig,
  getStoredWelcomeIconMode
} from '../welcome/MascotRegistry';

const CATEGORY_STARTERS = {
  image: [
    'Cinematic studio product shot of a matte-black mechanical keyboard on warm walnut wood',
    'Minimalist flat-vector app icon for a local AI assistant, emerald and slate palette',
    'Futuristic sustainable glass-and-timber library pavilion in morning mist',
    'Soft watercolor landscape of a quiet coastal village at golden hour',
  ],
  research: [
    'Compare local LLM quantization formats (Q4_K_M vs Q5_K_M vs Q8_0) for speed and quality',
    'Summarize the latest breakthroughs in solid-state battery energy density and safety',
    'Analyze indie SaaS pricing models: usage-based vs flat-rate tiers in 2026',
    'Summarize recent WebGPU inference benchmarks for browser-based AI models',
  ],
  file: [
    'Extract key takeaways, risks, and action items from this PDF',
    'Find revenue anomalies and top-performing regions in this CSV sales sheet',
    'Review this codebase file for security bugs, race conditions, and edge cases',
    'Turn these raw meeting notes into a clean owner-and-deadline table',
  ],
  video: [
    '15-second cinematic product reveal storyboard with camera angles and lighting cues',
    'Smooth macro nature b-roll prompt: dewdrops on emerald leaves in slow motion',
    'Animated UI showcase script highlighting a sleek dark-mode AI workspace',
    'Moody sci-fi trailer shot list with atmospheric synth pacing and transitions',
  ],
};

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function WelcomeScreen({
  showMascot = true,
  isDarkMode = false,
  currentWallpaper = '',
  t,
  setMode,
  mode = 'chat',
  setInput,
  setUseWebSearch,
  userName = '',
  isTemporaryMode = false,
  onOpenMascotPicker = null,
}) {
  const firstName = String(userName || '').trim().split(/\s+/)[0] || '';
  const greeting = getTimeGreeting();
  const [activeCategory, setActiveCategory] = useState(null);
  const [mascotConfig, setMascotConfig] = useState(() => getStoredMascotConfig());
  const [iconMode, setIconMode] = useState(() => {
    const stored = getStoredWelcomeIconMode();
    if (!showMascot && stored === 'mascot') return 'none';
    return stored;
  });
  const containerRef = useRef(null);

  useEffect(() => {
    const onMascotChange = (e) => {
      if (e?.detail) setMascotConfig(e.detail);
      else setMascotConfig(getStoredMascotConfig());
    };
    const onModeChange = (e) => {
      if (e?.detail?.mode) setIconMode(e.detail.mode);
      else setIconMode(getStoredWelcomeIconMode());
    };
    window.addEventListener('mika_mascot_change', onMascotChange);
    window.addEventListener('mika_welcome_icon_mode_change', onModeChange);
    return () => {
      window.removeEventListener('mika_mascot_change', onMascotChange);
      window.removeEventListener('mika_welcome_icon_mode_change', onModeChange);
    };
  }, []);

  useEffect(() => {
    if (!activeCategory) return undefined;
    const onOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setActiveCategory(null);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setActiveCategory(null);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [activeCategory]);

  const handleSelectStarter = (categoryKey, promptText) => {
    if (categoryKey === 'image' && setMode) setMode('image');
    else if (categoryKey === 'video' && setMode) setMode('video');
    else if (categoryKey === 'research' && setUseWebSearch) setUseWebSearch(true);
    else if (setMode && mode !== 'chat') setMode('chat');
    if (setInput) setInput(promptText);
    setActiveCategory(null);
  };

  const quickChips = [
    {
      key: 'image',
      icon: Image,
      label: t ? t('chat.feature_image_title', 'Generate image') : 'Generate image',
    },
    {
      key: 'research',
      icon: Globe,
      label: t ? t('chat.feature_research_title', 'Deep research') : 'Deep research',
    },
    {
      key: 'file',
      icon: FileText,
      label: t ? t('chat.feature_file_title', 'Analyze file') : 'Analyze file',
    },
    {
      key: 'video',
      icon: Video,
      label: t ? t('chat.feature_video_title', 'Generate video') : 'Generate video',
    },
  ];

  return (
    <div className="flex flex-col items-center justify-center text-center my-auto max-w-[768px] mx-auto w-full px-4 py-6">
      {iconMode !== 'none' && (
        <button
          type="button"
          onClick={() => onOpenMascotPicker && onOpenMascotPicker()}
          title={iconMode === 'logo' ? 'Click to customize welcome icon' : 'Click to customize mascot'}
          className={`hidden sm:flex justify-center items-center mb-3 ${
            iconMode === 'mascot' ? 'animate-mika-float' : ''
          } overflow-visible rounded-2xl p-1 transition-transform hover:scale-105 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mika-accent)] ${
            isDarkMode ? 'drop-shadow-[0_12px_24px_rgba(0,0,0,0.5)]' : ''
          }`}
        >
          <div className="flex items-center justify-center overflow-visible">
            {iconMode === 'logo' ? (
              <MikaBrandLogoMark size={48} />
            ) : (
              <MascotRenderer
                mascotId={mascotConfig.id}
                customDataUrl={mascotConfig.customDataUrl}
                size={58}
                isDarkMode={isDarkMode}
              />
            )}
          </div>
        </button>
      )}

      <h1
        className={`text-2xl sm:text-[28px] font-semibold tracking-tight leading-tight mb-2 ${
          currentWallpaper ? 'text-gray-900 dark:text-white drop-shadow-sm' : 'text-[var(--color-text)]'
        }`}
      >
        {firstName ? `${greeting}, ${firstName}` : `${greeting}`}
      </h1>

      <p
        className={`text-[15px] font-normal mb-6 max-w-md ${
          currentWallpaper ? 'text-slate-700 dark:text-slate-200 drop-shadow-xs' : 'text-[var(--color-text-muted)]'
        }`}
      >
        {t ? t('chat.welcome_subtitle', 'Ask, create, research, or analyze — all in one place.') : 'Ask, create, research, or analyze — all in one place.'}
      </p>

      {isTemporaryMode && (
        <div className="mb-5 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-dashed border-violet-300 dark:border-violet-700/70 bg-violet-50/80 dark:bg-violet-950/35 text-violet-900 dark:text-violet-200 text-xs max-w-md">
          <MessageCircleDashed size={14} className="text-violet-600 dark:text-violet-400 shrink-0" />
          <span>
            <span className="font-semibold">Temporary Chat</span> — Won&apos;t be saved to history.
          </span>
        </div>
      )}

      {/* 4 Clean Single-Row Suggestion Chips + Dynamic Starter Prompts */}
      <div ref={containerRef} className="flex flex-col items-center w-full max-w-[680px]">
        <div className="flex flex-wrap items-center justify-center gap-2">
          {quickChips.map((chip) => {
            const Icon = chip.icon;
            const isActive = activeCategory === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                aria-expanded={isActive}
                onClick={() => setActiveCategory((prev) => (prev === chip.key ? null : chip.key))}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-medium border transition-all duration-150 active:scale-[0.98] cursor-pointer shadow-[var(--shadow-sm)] ${
                  isActive
                    ? 'bg-emerald-50/80 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800/60 dark:text-emerald-300'
                    : 'bg-[var(--color-surface)] hover:bg-[var(--color-hover-overlay)] text-[var(--color-text-secondary)] hover:text-[var(--color-text)] border-[var(--color-border)]'
                }`}
              >
                <Icon size={15} className={isActive ? 'text-emerald-600 dark:text-emerald-400 shrink-0' : 'text-[var(--color-primary)] shrink-0'} />
                <span>{chip.label}</span>
              </button>
            );
          })}
        </div>

        {activeCategory && CATEGORY_STARTERS[activeCategory] && (
          <div className="mt-3 w-full max-w-[540px] rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] divide-y divide-[var(--color-border)] overflow-hidden shadow-[var(--shadow-sm)] text-left">
            {CATEGORY_STARTERS[activeCategory].map((promptText, idx) => (
              <button
                key={`${activeCategory}-${idx}`}
                type="button"
                onClick={() => handleSelectStarter(activeCategory, promptText)}
                className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-[13px] text-[var(--color-text-secondary)] hover:text-[var(--color-text)] hover:bg-[var(--color-hover-overlay)] transition-colors cursor-pointer group"
              >
                <span className="truncate">{promptText}</span>
                <ArrowRight size={14} className="shrink-0 text-[var(--color-text-muted)] group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
