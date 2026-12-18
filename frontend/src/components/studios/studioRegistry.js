/**
 * Central Studio Registry: single source of truth for Mika AI's 16 standalone studios.
 */

export const STUDIO_CATEGORIES = [
  {
    id: 'knowledge',
    label: 'Knowledge & Data',
    description: 'Index codebases, query CSV/SQLite tables, parse docs, and crawl web pages.'
  },
  {
    id: 'creative',
    label: 'Creative Studio',
    description: 'Produce podcasts, motion graphics, slide decks, subtitles, and meeting notes.'
  },
  {
    id: 'dev_eval',
    label: 'Dev & Eval',
    description: 'Run Python code, benchmark models, orchestrate crews, and review local Git diffs.'
  }
];

export const DEFAULT_PINNED_STUDIOS = [
  'graph_rag',
  'artifacts_sandbox',
  'podcast_studio',
  'model_arena'
];

export const PINNED_STORAGE_KEY = 'mika_pinned_studios';
export const EXPANDED_CATEGORIES_STORAGE_KEY = 'mika_expanded_studio_categories';

export const STUDIOS_REGISTRY = [
  // Category 1: Knowledge & Data
  {
    id: 'graph_rag',
    name: 'Knowledge Brain (GraphRAG)',
    shortName: 'Knowledge Brain',
    category: 'knowledge',
    description: 'Smart code & document graph with instant full-text search across codebases and documents.',
    offlineCapable: true,
    iconName: 'Network',
    accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/15'
  },
  {
    id: 'sql_analyst',
    name: 'SQL & CSV Analyst',
    shortName: 'SQL Analyst',
    category: 'knowledge',
    description: 'Upload CSV, TSV, SQLite, or Parquet datasets and query safely with Read-Only SQL.',
    offlineCapable: true,
    iconName: 'Database',
    accent: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/15'
  },
  {
    id: 'doc_parser',
    name: 'Pro Doc & OCR Parser',
    shortName: 'Doc & OCR Parser',
    category: 'knowledge',
    description: 'Extract text, structured tables, and Markdown from PDFs, DOCX, and scanned images.',
    offlineCapable: true,
    iconName: 'FileText',
    accent: 'text-amber-600 dark:text-amber-400 bg-amber-500/15'
  },
  {
    id: 'web_markdown',
    name: 'Web-to-Markdown Crawler',
    shortName: 'Web Crawler',
    category: 'knowledge',
    description: 'Clean HTML-to-Markdown extraction and multi-page documentation crawler.',
    offlineCapable: false,
    iconName: 'Globe',
    accent: 'text-blue-600 dark:text-blue-400 bg-blue-500/15'
  },

  // Category 2: Creative Studio
  {
    id: 'text-to-speech',
    name: 'Text to Speech',
    shortName: 'Text to Speech',
    category: 'creative',
    description: 'Generate natural multi-language voiceovers (100+ languages) and download MP3/WAV audio.',
    offlineCapable: true,
    iconName: 'Volume2',
    accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/15'
  },
  {
    id: 'podcast_studio',
    name: 'AI Podcast Studio',
    shortName: 'Podcast Studio',
    category: 'creative',
    description: 'Turn notes, documents, or GraphRAG workspaces into two-host Kokoro-82M audio.',
    offlineCapable: true,
    iconName: 'Headphones',
    accent: 'text-violet-600 dark:text-violet-400 bg-violet-500/15'
  },
  {
    id: 'motion_video',
    name: 'Motion Graphics Video',
    shortName: 'Motion Video',
    category: 'creative',
    description: 'Render animated MP4/WebP motion-graphics clips from prompts with zero GPU.',
    offlineCapable: true,
    iconName: 'Film',
    accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/15'
  },
  {
    id: 'slide_deck',
    name: 'Slide Deck & .PPTX Studio',
    shortName: 'Slide Deck Studio',
    category: 'creative',
    description: 'Build interactive HTML5 presentations and export downloadable .pptx decks.',
    offlineCapable: true,
    iconName: 'Presentation',
    accent: 'text-blue-600 dark:text-blue-400 bg-blue-500/15'
  },
  {
    id: 'video_studio',
    name: 'Subtitle & Auto-Dubbing',
    shortName: 'Video & Dub Studio',
    category: 'creative',
    description: 'Generate .SRT/.VTT subtitles, chapter summaries, and Kokoro TTS dubbed tracks.',
    offlineCapable: true,
    iconName: 'Clapperboard',
    accent: 'text-rose-600 dark:text-rose-400 bg-rose-500/15'
  },
  {
    id: 'audio_notes',
    name: 'Meeting & Audio Notes',
    shortName: 'Audio Notes',
    category: 'creative',
    description: 'Record mic or upload audio for offline Whisper transcription and action items.',
    offlineCapable: true,
    iconName: 'FileAudio',
    accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/15'
  },

  // Category 3: Dev & Eval
  {
    id: 'artifacts_sandbox',
    name: 'Python Sandbox & Canvas',
    shortName: 'Python Sandbox',
    category: 'dev_eval',
    description: 'Run AST-guarded Python/CSV analysis or preview live HTML/SVG/React artifacts.',
    offlineCapable: true,
    iconName: 'Code2',
    accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/15'
  },
  {
    id: 'model_arena',
    name: 'Model Arena (Sequential)',
    shortName: 'Model Arena',
    category: 'dev_eval',
    description: 'Compare 2–6 Local & Cloud models sequentially with automatic RAM unloading.',
    offlineCapable: true,
    iconName: 'Swords',
    accent: 'text-amber-600 dark:text-amber-400 bg-amber-500/15'
  },
  {
    id: 'eval_suite',
    name: 'Prompt & Model Eval Suite',
    shortName: 'Eval Suite',
    category: 'dev_eval',
    description: 'Run deterministic JSON/math/code evaluation matrices across multiple models.',
    offlineCapable: true,
    iconName: 'Layers3',
    accent: 'text-violet-600 dark:text-violet-400 bg-violet-500/15'
  },
  {
    id: 'workflows',
    name: 'Multi-Agent Workflows',
    shortName: 'Agent Workflows',
    category: 'dev_eval',
    description: 'Chain Mika tools into sequential multi-agent crews with live SSE streaming.',
    offlineCapable: true,
    iconName: 'Workflow',
    accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/15'
  },
  {
    id: 'git_reviewer',
    name: 'Local Git & Code Reviewer',
    shortName: 'Git Reviewer',
    category: 'dev_eval',
    description: 'Read-only Git diff scanner for secrets/bugs, Conventional Commits & PR drafts.',
    offlineCapable: true,
    iconName: 'GitBranch',
    accent: 'text-amber-600 dark:text-amber-400 bg-amber-500/15'
  },
  {
    id: 'screen_vision',
    name: 'Screen Vision & OCR',
    shortName: 'Screen Vision',
    category: 'dev_eval',
    description: 'On-demand desktop/window capture with offline OCR and stack-trace detection.',
    offlineCapable: true,
    iconName: 'ScanEye',
    accent: 'text-teal-600 dark:text-teal-400 bg-teal-500/15'
  },
  {
    id: 'openai_gateway',
    name: 'OpenAI API Gateway',
    shortName: 'OpenAI Gateway',
    category: 'dev_eval',
    description: 'Manage local OpenAI-compatible API keys and connect external coding clients.',
    offlineCapable: true,
    iconName: 'Plug',
    accent: 'text-slate-600 dark:text-slate-300 bg-slate-500/15'
  }
];

export function getStudioById(studioId) {
  return STUDIOS_REGISTRY.find((s) => s.id === studioId) || null;
}

export function loadPinnedStudios() {
  try {
    const raw = localStorage.getItem(PINNED_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const validIds = new Set(STUDIOS_REGISTRY.map((s) => s.id));
        return parsed.filter((id) => validIds.has(id));
      }
    }
  } catch {}
  return [...DEFAULT_PINNED_STUDIOS];
}
