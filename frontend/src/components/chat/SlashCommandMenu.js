import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { WifiOff, Wrench } from 'lucide-react';

export const SLASH_COMMANDS = [
  {
    command: '/slides',
    toolId: 'slide_deck',
    studioId: 'slide_deck',
    label: 'Slide Deck',
    description: 'Generate interactive HTML slides & .PPTX',
    offlineCapable: true,
    placeholder: 'Topic or outline for your presentation...',
  },
  {
    command: '/sandbox',
    toolId: 'python_sandbox',
    studioId: 'artifacts_sandbox',
    label: 'Python Sandbox',
    description: 'Run Python code & generate matplotlib charts',
    offlineCapable: true,
    placeholder: 'Python code or calculation to run...',
  },
  {
    command: '/sql',
    toolId: 'sql_analyst',
    studioId: 'sql_analyst',
    label: 'SQL Analyst',
    description: 'Query uploaded CSV/SQLite datasets read-only',
    offlineCapable: true,
    placeholder: 'Natural language question or SELECT query...',
  },
  {
    command: '/podcast',
    toolId: 'podcast_overview',
    studioId: 'podcast_studio',
    label: 'AI Podcast',
    description: 'Two-host Kokoro-82M audio overview',
    offlineCapable: true,
    placeholder: 'Topic or source text for podcast...',
  },
  {
    command: '/git',
    toolId: 'git_reviewer',
    studioId: 'git_reviewer',
    label: 'Git Reviewer',
    description: 'Read-only diff review & commit message',
    offlineCapable: true,
    placeholder: 'Optional repo path or focus area...',
  },
  {
    command: '/screen',
    toolId: 'screen_vision',
    studioId: 'screen_vision',
    label: 'Screen Vision',
    description: 'Capture & OCR desktop screen offline',
    offlineCapable: true,
    placeholder: 'What should I look for on screen?',
  },
  {
    command: '/workflow',
    toolId: 'agent_workflow',
    studioId: 'workflows',
    label: 'Workflow Crew',
    description: 'Run multi-agent sequential pipeline',
    offlineCapable: true,
    placeholder: 'Goal or topic for the workflow crew...',
  },
  {
    command: '/doc',
    toolId: 'pro_doc_parser',
    studioId: 'doc_parser',
    label: 'Doc Parser',
    description: 'Parse local PDF/DOCX/image with OCR',
    offlineCapable: true,
    placeholder: 'Local file path to parse...',
  },
  {
    command: '/video',
    toolId: 'video_studio',
    studioId: 'video_studio',
    label: 'Video Studio',
    description: 'Subtitles (.SRT/.VTT), chapters & dubbing',
    offlineCapable: true,
    placeholder: 'Video/audio file path or task...',
  },
  {
    command: '/graph',
    toolId: 'knowledge_graph',
    studioId: 'graph_rag',
    label: 'Knowledge Brain',
    description: 'Query indexed GraphRAG workspaces',
    offlineCapable: true,
    placeholder: 'Question about your indexed docs/code...',
  },
  {
    command: '/web',
    toolId: 'web_markdown',
    studioId: 'web_markdown',
    label: 'Web to Markdown',
    description: 'Scrape & extract clean Markdown from a URL',
    offlineCapable: false,
    placeholder: 'https://example.com/docs ...',
  },
  {
    command: '/motion',
    toolId: 'motion_video',
    studioId: 'motion_video',
    label: 'Motion Graphics',
    description: 'Render animated HTML5/MP4 motion video',
    offlineCapable: true,
    placeholder: 'Describe the motion graphics video...',
  },
];

export function filterSlashCommands(query = '') {
  const q = String(query || '').trim().toLowerCase();
  if (!q || q === '/') return SLASH_COMMANDS;
  return SLASH_COMMANDS.filter(
    (item) =>
      item.command.includes(q) ||
      item.label.toLowerCase().includes(q.replace(/^\//, '')) ||
      item.toolId.includes(q.replace(/^\//, ''))
  );
}

export default function SlashCommandMenu({
  isOpen = false,
  query = '',
  selectedIndex = 0,
  internetEnabled = true,
  anchorRef = null,
  onSelect,
  onClose,
}) {
  const listRef = useRef(null);
  const items = useMemo(() => filterSlashCommands(query), [query]);
  const [pos, setPos] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    const updatePos = () => {
      const el = anchorRef?.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setPos({
        left: Math.max(8, rect.left),
        bottom: Math.max(8, window.innerHeight - rect.top + 8),
        width: Math.min(448, Math.max(260, rect.width)),
      });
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
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector(`[data-slash-idx="${selectedIndex}"]`);
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, selectedIndex]);

  if (!isOpen || items.length === 0) return null;

  const menuNode = (
    <div
      role="listbox"
      aria-label="In-Chat Tools"
      style={
        pos
          ? { position: 'fixed', left: `${pos.left}px`, bottom: `${pos.bottom}px`, width: `${pos.width}px` }
          : undefined
      }
      className={`${pos ? '' : 'absolute bottom-full left-0 mb-2 w-full max-w-md'} rounded-2xl border border-[var(--mika-border)] bg-[var(--mika-surface)] shadow-xl overflow-hidden z-[70]`}
    >
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--mika-border)] bg-[var(--mika-surface-2)]/70">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--mika-text-muted)]">
          <Wrench size={11} />
          In-Chat Tools
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-[10px] text-[var(--mika-text-muted)] hover:text-[var(--mika-text)] cursor-pointer"
        >
          Esc to close
        </button>
      </div>

      <div ref={listRef} className="max-h-64 overflow-y-auto p-1.5 space-y-0.5">
        {items.map((item, idx) => {
          const disabled = !internetEnabled && !item.offlineCapable;
          const isSelected = idx === selectedIndex;
          return (
            <button
              key={item.command}
              type="button"
              role="option"
              aria-selected={isSelected}
              data-slash-idx={idx}
              disabled={disabled}
              title={disabled ? 'Offline Mode is active — go Online to use this tool' : item.description}
              onClick={() => !disabled && onSelect && onSelect(item)}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors ${
                disabled
                  ? 'opacity-45 cursor-not-allowed'
                  : isSelected
                    ? 'bg-emerald-500/15 text-[var(--mika-text)]'
                    : 'hover:bg-[var(--mika-surface-2)] text-[var(--mika-text)] cursor-pointer'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <code className="text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {item.command}
                  </code>
                  <span className="text-xs font-medium truncate">{item.label}</span>
                </div>
                <p className="text-[11px] text-[var(--mika-text-muted)] truncate mt-0.5">
                  {item.description}
                </p>
              </div>
              {!item.offlineCapable && !internetEnabled ? (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0">
                  <WifiOff size={10} />
                  Offline
                </span>
              ) : (
                item.offlineCapable && (
                  <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 shrink-0">
                    Offline
                  </span>
                )
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && pos) {
    return createPortal(menuNode, document.body);
  }
  return menuNode;
}
