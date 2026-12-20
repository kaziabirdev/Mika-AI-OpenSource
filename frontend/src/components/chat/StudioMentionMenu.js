import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Sparkles,
  Image,
  Video,
  Music,
  Globe,
  Bot,
  Network,
  Database,
  FileText,
  Volume2,
  Headphones,
  Film,
  Presentation,
  Clapperboard,
  FileAudio,
  Code2,
  Swords,
  Layers3,
  Workflow,
  GitBranch,
  ScanEye,
  Plug,
  WifiOff,
  AtSign,
  PenTool,
  MousePointerClick
} from 'lucide-react';

export const STUDIO_MENTION_ICON_MAP = {
  Image,
  Video,
  Music,
  Globe,
  Bot,
  PenTool,
  MousePointerClick,
  Network,
  Database,
  FileText,
  Volume2,
  Headphones,
  Film,
  Presentation,
  Clapperboard,
  FileAudio,
  Code2,
  Swords,
  Layers3,
  Workflow,
  GitBranch,
  ScanEye,
  Plug,
  Sparkles
};

export const STUDIO_MENTION_CATEGORIES = [
  { id: 'core', label: 'Core Chat Tools', shortLabel: 'Core' },
  { id: 'creative', label: 'Creative Studio', shortLabel: 'Creative' },
  { id: 'knowledge', label: 'Knowledge & Data', shortLabel: 'Knowledge' },
  { id: 'dev_eval', label: 'Dev & Eval', shortLabel: 'Dev' }
];

const FILTER_PILLS = [
  { id: 'all', label: 'All' },
  { id: 'core', label: 'Core' },
  { id: 'creative', label: 'Creative' },
  { id: 'knowledge', label: 'Knowledge' },
  { id: 'dev_eval', label: 'Dev' }
];

export const STUDIO_MENTION_ITEMS = [
  // Core Chat Tools
  {
    id: 'core_image',
    kind: 'mode',
    mode: 'image',
    toolId: null,
    studioId: null,
    command: '@image',
    label: 'Create Image',
    category: 'core',
    description: 'Generate visuals from your prompt inline.',
    keywords: ['img', 'image', 'picture', 'art', 'draw', 'photo', 'flux', 'sd'],
    offlineCapable: true,
    iconName: 'Image',
    accent: 'text-violet-600 dark:text-violet-400 bg-violet-500/15',
    chipClass: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/30',
    placeholder: 'Describe the image you want to create...',
    needsWorkspace: false
  },
  {
    id: 'core_video',
    kind: 'mode',
    mode: 'video',
    toolId: null,
    studioId: null,
    command: '@video',
    label: 'Create Video',
    category: 'core',
    description: 'Generate short AI video clips from text or frames.',
    keywords: ['vid', 'video', 'clip', 'movie', 'animate'],
    offlineCapable: true,
    iconName: 'Video',
    accent: 'text-rose-600 dark:text-rose-400 bg-rose-500/15',
    chipClass: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
    placeholder: 'Describe the video scene you want to generate...',
    needsWorkspace: false
  },
  {
    id: 'core_music',
    kind: 'mode',
    mode: 'music',
    toolId: null,
    studioId: null,
    command: '@music',
    label: 'Create Music',
    category: 'core',
    description: 'Compose original audio tracks and melodies.',
    keywords: ['music', 'song', 'audio', 'beat', 'sound', 'musicgen'],
    offlineCapable: true,
    iconName: 'Music',
    accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/15',
    chipClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    placeholder: 'Describe the mood, instruments, or style of music...',
    needsWorkspace: false
  },
  {
    id: 'core_research',
    kind: 'mode',
    mode: 'research',
    toolId: null,
    studioId: null,
    command: '@research',
    label: 'Deep Research',
    category: 'core',
    description: 'Search the live web and synthesize cited answers.',
    keywords: ['research', 'search', 'web', 'online', 'sources', 'deep'],
    offlineCapable: false,
    iconName: 'Globe',
    accent: 'text-sky-600 dark:text-sky-400 bg-sky-500/15',
    chipClass: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30',
    placeholder: 'What topic should I research deeply?',
    needsWorkspace: false
  },
  {
    id: 'core_browser',
    kind: 'tool',
    mode: 'chat',
    toolId: 'browser_agent',
    studioId: null,
    command: '@browser',
    label: 'Browser Agent',
    category: 'core',
    description: 'Run autonomous live web browsing tasks.',
    keywords: ['browser', 'browse', 'agent', 'navigate', 'click', 'site'],
    offlineCapable: false,
    iconName: 'Bot',
    accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/15',
    chipClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    placeholder: 'Give the browser agent a web task...',
    needsWorkspace: false
  },
  {
    id: 'desktop_control',
    kind: 'tool',
    mode: 'chat',
    toolId: 'desktop_control',
    studioId: 'desktop_control',
    command: '@desktop',
    label: 'Desktop Control',
    category: 'core',
    description: 'Control desktop apps with screen vision & safe clicks.',
    keywords: ['desktop', 'deskdive', 'gui', 'mouse', 'click', 'screen', 'os', 'computer'],
    offlineCapable: true,
    iconName: 'MousePointerClick',
    accent: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/15',
    chipClass: 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
    placeholder: 'Describe the desktop task for DeskDive...',
    needsWorkspace: false
  },
  {
    id: 'core_sketch',
    kind: 'action',
    action: 'sketch',
    toolId: null,
    studioId: null,
    command: '@sketch',
    label: 'Sketch Pad',
    category: 'core',
    description: 'Draw a quick diagram or wireframe to attach.',
    keywords: ['sketch', 'draw', 'canvas', 'wireframe', 'diagram'],
    offlineCapable: true,
    iconName: 'PenTool',
    accent: 'text-amber-600 dark:text-amber-400 bg-amber-500/15',
    chipClass: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
    placeholder: '',
    needsWorkspace: false
  },

  // Creative Studio
  {
    id: 'text-to-speech',
    kind: 'tool',
    mode: 'chat',
    toolId: 'text_to_speech',
    studioId: 'text-to-speech',
    command: '@tts',
    label: 'Text to Speech',
    category: 'creative',
    description: 'Generate natural voiceovers in 100+ languages.',
    keywords: ['tts', 'voice', 'speak', 'speech', 'voiceover', 'mp3', 'wav'],
    offlineCapable: true,
    iconName: 'Volume2',
    accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/15',
    chipClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    placeholder: 'Paste text to convert into natural speech...',
    needsWorkspace: true
  },
  {
    id: 'podcast_studio',
    kind: 'tool',
    mode: 'chat',
    toolId: 'podcast_overview',
    studioId: 'podcast_studio',
    command: '@podcast',
    label: 'Podcast Studio',
    category: 'creative',
    description: 'Turn notes or docs into two-host Kokoro audio.',
    keywords: ['podcast', 'kokoro', 'hosts', 'audio', 'overview'],
    offlineCapable: true,
    iconName: 'Headphones',
    accent: 'text-violet-600 dark:text-violet-400 bg-violet-500/15',
    chipClass: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/30',
    placeholder: 'Topic or source text for your AI podcast...',
    needsWorkspace: true
  },
  {
    id: 'motion_video',
    kind: 'tool',
    mode: 'chat',
    toolId: 'motion_video',
    studioId: 'motion_video',
    command: '@motion',
    label: 'Motion Video',
    category: 'creative',
    description: 'Render animated MP4/WebP motion graphics.',
    keywords: ['motion', 'animation', 'graphics', 'mp4', 'webp', 'promo'],
    offlineCapable: true,
    iconName: 'Film',
    accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/15',
    chipClass: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
    placeholder: 'Describe the motion graphics animation...',
    needsWorkspace: true
  },
  {
    id: 'slide_deck',
    kind: 'tool',
    mode: 'chat',
    toolId: 'slide_deck',
    studioId: 'slide_deck',
    command: '@slides',
    label: 'Slide Deck Studio',
    category: 'creative',
    description: 'Build interactive HTML slides & export .PPTX.',
    keywords: ['slides', 'slide', 'ppt', 'pptx', 'deck', 'presentation'],
    offlineCapable: true,
    iconName: 'Presentation',
    accent: 'text-blue-600 dark:text-blue-400 bg-blue-500/15',
    chipClass: 'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/30',
    placeholder: 'Topic or outline for your slide deck...',
    needsWorkspace: true
  },
  {
    id: 'video_studio',
    kind: 'tool',
    mode: 'chat',
    toolId: 'video_studio',
    studioId: 'video_studio',
    command: '@dub',
    label: 'Video & Dub Studio',
    category: 'creative',
    description: 'Generate .SRT/.VTT subtitles, chapters & dubs.',
    keywords: ['subtitle', 'srt', 'vtt', 'dub', 'dubbing', 'chapters', 'video studio'],
    offlineCapable: true,
    iconName: 'Clapperboard',
    accent: 'text-rose-600 dark:text-rose-400 bg-rose-500/15',
    chipClass: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
    placeholder: 'Video/audio file path or subtitling task...',
    needsWorkspace: true
  },
  {
    id: 'audio_notes',
    kind: 'tool',
    mode: 'chat',
    toolId: 'audio_notes',
    studioId: 'audio_notes',
    command: '@notes',
    label: 'Audio Notes',
    category: 'creative',
    description: 'Whisper transcription & meeting action items.',
    keywords: ['notes', 'meeting', 'whisper', 'transcribe', 'audio', 'summary'],
    offlineCapable: true,
    iconName: 'FileAudio',
    accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/15',
    chipClass: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
    placeholder: 'Audio file path or meeting notes task...',
    needsWorkspace: true
  },

  // Knowledge & Data
  {
    id: 'graph_rag',
    kind: 'tool',
    mode: 'chat',
    toolId: 'knowledge_graph',
    studioId: 'graph_rag',
    command: '@brain',
    label: 'Knowledge Brain',
    category: 'knowledge',
    description: 'Search indexed codebases & GraphRAG docs.',
    keywords: ['brain', 'graph', 'rag', 'graphrag', 'knowledge', 'docs', 'codebase', 'index'],
    offlineCapable: true,
    iconName: 'Network',
    accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/15',
    chipClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    placeholder: 'Ask a question about your indexed docs or code...',
    needsWorkspace: true
  },
  {
    id: 'sql_analyst',
    kind: 'tool',
    mode: 'chat',
    toolId: 'sql_analyst',
    studioId: 'sql_analyst',
    command: '@sql',
    label: 'SQL Analyst',
    category: 'knowledge',
    description: 'Query CSV, TSV, SQLite & Parquet read-only.',
    keywords: ['sql', 'csv', 'tsv', 'sqlite', 'parquet', 'data', 'query', 'table', 'database'],
    offlineCapable: true,
    iconName: 'Database',
    accent: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/15',
    chipClass: 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
    placeholder: 'Ask a data question or write a SELECT query...',
    needsWorkspace: true
  },
  {
    id: 'doc_parser',
    kind: 'tool',
    mode: 'chat',
    toolId: 'pro_doc_parser',
    studioId: 'doc_parser',
    command: '@doc',
    label: 'Doc & OCR Parser',
    category: 'knowledge',
    description: 'Extract tables & Markdown from PDF/DOCX/images.',
    keywords: ['doc', 'pdf', 'docx', 'ocr', 'parse', 'scan', 'table', 'markdown'],
    offlineCapable: true,
    iconName: 'FileText',
    accent: 'text-amber-600 dark:text-amber-400 bg-amber-500/15',
    chipClass: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
    placeholder: 'Local file path or document extraction task...',
    needsWorkspace: true
  },
  {
    id: 'web_markdown',
    kind: 'tool',
    mode: 'chat',
    toolId: 'web_markdown',
    studioId: 'web_markdown',
    command: '@web',
    label: 'Web Crawler',
    category: 'knowledge',
    description: 'Extract clean Markdown from web URLs & docs.',
    keywords: ['web', 'crawl', 'crawler', 'scrape', 'markdown', 'url', 'html'],
    offlineCapable: false,
    iconName: 'Globe',
    accent: 'text-blue-600 dark:text-blue-400 bg-blue-500/15',
    chipClass: 'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/30',
    placeholder: 'https://example.com/docs ...',
    needsWorkspace: true
  },

  // Dev & Eval
  {
    id: 'artifacts_sandbox',
    kind: 'tool',
    mode: 'chat',
    toolId: 'python_sandbox',
    studioId: 'artifacts_sandbox',
    command: '@sandbox',
    label: 'Python Sandbox',
    category: 'dev_eval',
    description: 'Run AST-guarded Python code & live artifacts.',
    keywords: ['python', 'py', 'sandbox', 'code', 'run', 'matplotlib', 'chart', 'artifact'],
    offlineCapable: true,
    iconName: 'Code2',
    accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/15',
    chipClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    placeholder: 'Python code or data analysis to run...',
    needsWorkspace: true
  },
  {
    id: 'model_arena',
    kind: 'action',
    action: 'studio',
    toolId: null,
    studioId: 'model_arena',
    command: '@arena',
    label: 'Model Arena',
    category: 'dev_eval',
    description: 'Sequential model benchmark with RAM unloading.',
    keywords: ['arena', 'benchmark', 'compare', 'eval', 'versus'],
    offlineCapable: true,
    iconName: 'Swords',
    accent: 'text-amber-600 dark:text-amber-400 bg-amber-500/15',
    chipClass: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
    placeholder: '',
    needsWorkspace: true
  },
  {
    id: 'eval_suite',
    kind: 'action',
    action: 'studio',
    toolId: null,
    studioId: 'eval_suite',
    command: '@eval',
    label: 'Eval Suite',
    category: 'dev_eval',
    description: 'Deterministic JSON, math & code eval matrices.',
    keywords: ['eval', 'suite', 'test', 'matrix', 'benchmark', 'score'],
    offlineCapable: true,
    iconName: 'Layers3',
    accent: 'text-violet-600 dark:text-violet-400 bg-violet-500/15',
    chipClass: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/30',
    placeholder: '',
    needsWorkspace: true
  },
  {
    id: 'workflows',
    kind: 'tool',
    mode: 'chat',
    toolId: 'agent_workflow',
    studioId: 'workflows',
    command: '@workflow',
    label: 'Agent Workflows',
    category: 'dev_eval',
    description: 'Chain Mika tools into multi-agent crews.',
    keywords: ['workflow', 'crew', 'pipeline', 'multi-agent', 'chain'],
    offlineCapable: true,
    iconName: 'Workflow',
    accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/15',
    chipClass: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
    placeholder: 'Goal or topic for the multi-agent crew...',
    needsWorkspace: true
  },
  {
    id: 'git_reviewer',
    kind: 'tool',
    mode: 'chat',
    toolId: 'git_reviewer',
    studioId: 'git_reviewer',
    command: '@git',
    label: 'Git Reviewer',
    category: 'dev_eval',
    description: 'Read-only Git diff scanner & commit helper.',
    keywords: ['git', 'diff', 'review', 'pr', 'commit', 'secrets'],
    offlineCapable: true,
    iconName: 'GitBranch',
    accent: 'text-amber-600 dark:text-amber-400 bg-amber-500/15',
    chipClass: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
    placeholder: 'Optional repo path or review focus...',
    needsWorkspace: true
  },
  {
    id: 'screen_vision',
    kind: 'tool',
    mode: 'chat',
    toolId: 'screen_vision',
    studioId: 'screen_vision',
    command: '@screen',
    label: 'Screen Vision',
    category: 'dev_eval',
    description: 'Capture desktop screen with offline OCR.',
    keywords: ['screen', 'vision', 'ocr', 'capture', 'screenshot', 'stack'],
    offlineCapable: true,
    iconName: 'ScanEye',
    accent: 'text-teal-600 dark:text-teal-400 bg-teal-500/15',
    chipClass: 'bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/30',
    placeholder: 'What should I inspect on your screen?',
    needsWorkspace: true
  },
  {
    id: 'openai_gateway',
    kind: 'action',
    action: 'studio',
    toolId: null,
    studioId: 'openai_gateway',
    command: '@gateway',
    label: 'OpenAI Gateway',
    category: 'dev_eval',
    description: 'Manage local OpenAI-compatible API keys.',
    keywords: ['gateway', 'openai', 'api', 'key', 'endpoint', 'proxy'],
    offlineCapable: true,
    iconName: 'Plug',
    accent: 'text-slate-600 dark:text-slate-300 bg-slate-500/15',
    chipClass: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/30',
    placeholder: '',
    needsWorkspace: true
  }
];

/**
 * Detect an active @mention token at or before cursorPos.
 * Triggers when '@' is at index 0 or immediately preceded by whitespace,
 * and contains no whitespace between '@' and the cursor.
 */
export function extractAtMention(text = '', cursorPos = null) {
  if (!text || typeof text !== 'string') return null;
  const pos = typeof cursorPos === 'number' && cursorPos >= 0 ? cursorPos : text.length;
  const beforeCursor = text.slice(0, pos);
  const match = beforeCursor.match(/(?:^|\s)(@[^\s@]*)$/);
  if (!match) return null;
  const token = match[1];
  const startIndex = beforeCursor.length - token.length;
  return {
    token,
    query: token.slice(1),
    startIndex,
    endIndex: pos
  };
}

export function filterStudioMentions(query = '', category = 'all') {
  const q = String(query || '').trim().toLowerCase().replace(/^@/, '');
  if (q) {
    // When actively typing a @query, search across all categories so matches are never hidden
    return STUDIO_MENTION_ITEMS.filter((item) => {
      const catObj = STUDIO_MENTION_CATEGORIES.find((c) => c.id === item.category);
      const catLabel = catObj ? catObj.label.toLowerCase() : '';
      return (
        item.label.toLowerCase().includes(q) ||
        item.command.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (item.toolId && item.toolId.toLowerCase().includes(q)) ||
        (item.studioId && item.studioId.toLowerCase().includes(q)) ||
        catLabel.includes(q) ||
        (item.keywords || []).some((k) => k.toLowerCase().includes(q))
      );
    });
  }
  if (category && category !== 'all') {
    return STUDIO_MENTION_ITEMS.filter((item) => item.category === category);
  }
  return STUDIO_MENTION_ITEMS;
}

export default function StudioMentionMenu({
  isOpen = false,
  query = '',
  activeCategory = 'all',
  onCategoryChange,
  selectedIndex = 0,
  internetEnabled = true,
  hasWallpaper = false,
  anchorRef = null,
  onSelect,
  onClose,
  onHoverIndex
}) {
  const listRef = useRef(null);
  const menuRef = useRef(null);
  const hasQuery = Boolean(String(query || '').trim());
  const items = useMemo(() => filterStudioMentions(query, activeCategory), [query, activeCategory]);
  const [pos, setPos] = useState(null);

  const reduceMotion = useMemo(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('mika-reduce-motion');
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const updatePos = () => {
      const el =
        anchorRef?.current ||
        (typeof document !== 'undefined' ? document.querySelector('.mika-composer-textarea') : null);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const openDownward = spaceBelow >= 280;
      // Match exact chatbox width edge-to-edge, clamped safely on small screens
      const width = Math.min(rect.width, window.innerWidth - 16);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));

      if (openDownward) {
        const availableHeight = Math.max(240, window.innerHeight - (rect.bottom + 8) - 16);
        const top = Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - 200));
        setPos({
          direction: 'down',
          left,
          top,
          bottom: undefined,
          width,
          bodyHeight: Math.min(304, Math.max(200, availableHeight - 84))
        });
      } else {
        const availableHeight = Math.max(240, spaceAbove - 20);
        const bottom = Math.max(8, Math.min(window.innerHeight - rect.top + 8, window.innerHeight - 200));
        setPos({
          direction: 'up',
          left,
          top: undefined,
          bottom,
          width,
          bodyHeight: Math.min(304, Math.max(200, availableHeight - 84))
        });
      }
    };

    updatePos();
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [isOpen, anchorRef]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = 0;
    }
  }, [activeCategory]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e) => {
      if (e.target?.closest?.('[data-studio-mention-trigger="true"]')) return;
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target) &&
        anchorRef?.current &&
        !anchorRef.current.contains(e.target)
      ) {
        onClose?.();
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose?.();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [isOpen, anchorRef, onClose]);

  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector(`[data-mention-idx="${selectedIndex}"]`);
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, selectedIndex]);

  const isDown = pos?.direction === 'down';
  const motionInitial = reduceMotion
    ? { opacity: 0 }
    : { opacity: 0, y: isDown ? -8 : 8, scale: 0.985 };
  const motionAnimate = reduceMotion
    ? { opacity: 1 }
    : { opacity: 1, y: 0, scale: 1 };
  const motionExit = reduceMotion
    ? { opacity: 0 }
    : { opacity: 0, y: isDown ? -6 : 6, scale: 0.99 };

  const menuContent = (
    <AnimatePresence>
      {isOpen && pos && (
        <motion.div
          ref={menuRef}
          role="listbox"
          aria-label="Studio Tool Mentions"
          initial={motionInitial}
          animate={motionAnimate}
          exit={motionExit}
          transition={{ duration: reduceMotion ? 0.08 : 0.16, ease: [0.16, 1, 0.3, 1] }}
          style={{
            position: 'fixed',
            left: `${pos.left}px`,
            top: pos.top !== undefined ? `${pos.top}px` : undefined,
            bottom: pos.bottom !== undefined ? `${pos.bottom}px` : undefined,
            width: `${pos.width}px`,
            transformOrigin: isDown ? 'top center' : 'bottom center'
          }}
          className={`flex flex-col rounded-2xl border shadow-2xl overflow-hidden z-[9999] select-none ${
            hasWallpaper
              ? 'bg-white/95 dark:bg-[#0d1320]/92 backdrop-blur-xl border-gray-200/80 dark:border-white/15'
              : 'bg-white/98 dark:bg-[#111827]/98 backdrop-blur-xl border-slate-200/90 dark:border-slate-800'
          }`}
        >
          {/* Compact Header */}
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--color-border)] bg-slate-50/80 dark:bg-slate-900/60">
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
              <AtSign size={12.5} className="text-emerald-600 dark:text-emerald-400" />
              <span>Studio Tools</span>
              {hasQuery && (
                <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-300 bg-emerald-500/12 px-1.5 py-0.5 rounded-md">
                  @{query}
                </span>
              )}
            </span>
            <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
              ↑↓ · Enter · Esc
            </span>
          </div>

          {/* Category Filter Pills */}
          <div className="shrink-0 flex items-center gap-1 px-2.5 py-2 border-b border-[var(--color-border)] overflow-x-auto bg-slate-50/40 dark:bg-slate-900/30">
            {FILTER_PILLS.map((pill) => {
              const isActive = !hasQuery && activeCategory === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => onCategoryChange?.(pill.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-all cursor-pointer border ${
                    isActive
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-white/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-[var(--color-border)] hover:border-emerald-500/40 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
            {hasQuery && (
              <span className="ml-auto text-[10px] text-slate-400 whitespace-nowrap pl-2">
                {items.length} match{items.length === 1 ? '' : 'es'} across all
              </span>
            )}
          </div>

          {/* Responsive 2-Column Modern Card Grid (Fixed Height to Prevent Layout Shift) */}
          <div
            ref={listRef}
            style={{
              height: `${pos.bodyHeight}px`,
              scrollbarGutter: 'stable'
            }}
            className="flex-none overflow-y-auto p-2 composer-scrollbar"
          >
            {items.length === 0 ? (
              <div className="h-full flex items-center justify-center px-3 text-center text-xs text-slate-400">
                <span>
                  No studio tool matches <span className="font-mono">@{query}</span>
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 content-start items-start">
                {items.map((item, idx) => {
                  const Icon = STUDIO_MENTION_ICON_MAP[item.iconName] || Sparkles;
                  const disabled = !internetEnabled && !item.offlineCapable;
                  const isSelected = idx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-mention-idx={idx}
                      disabled={disabled}
                      onMouseEnter={() => onHoverIndex?.(idx)}
                      onClick={() => !disabled && onSelect?.(item)}
                      className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-xl border text-left transition-all ${
                        disabled
                          ? 'opacity-45 cursor-not-allowed border-transparent bg-slate-50/40 dark:bg-slate-900/30'
                          : isSelected
                          ? 'bg-emerald-500/10 dark:bg-emerald-500/18 border-emerald-500/40 text-slate-900 dark:text-white cursor-pointer shadow-xs'
                          : 'border-transparent bg-slate-50/60 dark:bg-slate-800/35 hover:bg-slate-100/90 dark:hover:bg-slate-800/75 hover:border-slate-200/80 dark:hover:border-slate-700/70 text-slate-800 dark:text-slate-100 cursor-pointer'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${item.accent}`}
                      >
                        <Icon size={15} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[12px] font-semibold truncate">{item.label}</span>
                          <code className="text-[10px] font-mono px-1.5 py-0.2 rounded-md bg-slate-200/70 dark:bg-slate-700/60 text-slate-500 dark:text-slate-300 shrink-0">
                            {item.command}
                          </code>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                          {item.description}
                        </p>
                      </div>
                      {disabled && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0">
                          <WifiOff size={10} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(menuContent, document.body);
  }
  return menuContent;
}
