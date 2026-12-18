import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Blocks,
  Sparkles,
  Wrench,
  Search,
  Plus,
  Edit3,
  Trash2,
  RotateCcw,
  Check,
  X,
  Link2,
  Calculator,
  Cpu,
  Play,
  Monitor,
  FileText,
  ArrowUpRight,
  Workflow,
  ScanEye,
  Database,
  Clapperboard,
  Presentation,
  GitBranch,
  Compass
} from 'lucide-react';
import ObscuraDownloadControls from './ObscuraDownloadControls';
import MCPHubPanel from './MCPHubPanel';

export const BUILTIN_SKILLS = [
  {
    id: 'builtin_code_reviewer',
    name: 'Senior Code Reviewer',
    description: 'Architecture, bugs, security vulnerabilities & clean refactoring.',
    color: 'emerald',
    isBuiltin: true,
    instructions:
      'Act as a principal software engineer conducting a thorough code review. Prioritize correctness, security, edge cases, maintainability, and clean architecture. Point out concrete issues with concise explanations and provide clean refactored code.'
  },
  {
    id: 'builtin_youtube_script',
    name: 'YouTube Script Writer',
    description: 'Hooks, pacing, storytelling & high-retention video structure.',
    color: 'rose',
    isBuiltin: true,
    instructions:
      'Act as an expert YouTube scriptwriter. Structure scripts with a compelling 15-second hook, clear narrative beats, pattern interrupts, visual B-roll cues in [brackets], and a natural call-to-action.'
  },
  {
    id: 'builtin_deep_analyst',
    name: 'Deep Research Analyst',
    description: 'Structured synthesis, pros/cons, trade-offs & clear takeaways.',
    color: 'blue',
    isBuiltin: true,
    instructions:
      'Act as a rigorous research analyst. Break complex topics into structured sections: Executive Summary, Key Findings, Trade-offs / Pros & Cons, and Actionable Takeaways. Distinguish facts from assumptions.'
  },
  {
    id: 'builtin_bn_en_translator',
    name: 'Bangla ↔ English Translator',
    description: 'Natural, idiomatic translation preserving tone and nuance.',
    color: 'violet',
    isBuiltin: true,
    instructions:
      'Act as a bilingual Bengali and English translator. Automatically detect the source language and translate it naturally into the other language, preserving tone, idioms, and cultural nuance rather than translating word-for-word.'
  }
];

export const DEFAULT_ENABLED_TOOLS = {
  url_reader: true,
  browser_agent: true,
  calculator: true,
  system_info: true,
  pro_doc_parser: true,
  agent_workflow: true,
  screen_vision: true,
  sql_analyst: true,
  video_studio: true,
  slide_deck: true,
  git_reviewer: true
};

const SKILL_COLORS = [
  { id: 'emerald', label: 'Emerald', dot: 'bg-emerald-500', badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30', icon: 'text-emerald-600 dark:text-emerald-400' },
  { id: 'blue', label: 'Blue', dot: 'bg-blue-500', badge: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30', icon: 'text-blue-600 dark:text-blue-400' },
  { id: 'violet', label: 'Violet', dot: 'bg-violet-500', badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30', icon: 'text-violet-600 dark:text-violet-400' },
  { id: 'amber', label: 'Amber', dot: 'bg-amber-500', badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30', icon: 'text-amber-600 dark:text-amber-400' },
  { id: 'rose', label: 'Rose', dot: 'bg-rose-500', badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30', icon: 'text-rose-600 dark:text-rose-400' },
  { id: 'slate', label: 'Slate', dot: 'bg-slate-500', badge: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30', icon: 'text-slate-600 dark:text-slate-400' }
];

const getColorMeta = (colorId) => SKILL_COLORS.find(c => c.id === colorId) || SKILL_COLORS[0];

export function loadCustomSkills() {
  try {
    const raw = localStorage.getItem('mika_custom_skills');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {}
  return BUILTIN_SKILLS;
}

export function loadEnabledTools() {
  try {
    const raw = localStorage.getItem('mika_enabled_tools');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return { ...DEFAULT_ENABLED_TOOLS, ...parsed };
      }
    }
  } catch {}
  return { ...DEFAULT_ENABLED_TOOLS };
}

const LOCAL_TOOLS_CATALOG = [
  {
    id: 'browser_agent',
    name: 'Live Browser',
    description: 'Renders JavaScript-heavy websites in a live headless browser with real-time viewport streaming.',
    icon: Monitor
  },
  {
    id: 'url_reader',
    name: 'URL Page Reader & Crawler',
    description: 'Automatically fetches and extracts clean Markdown when you paste a public http(s):// link in chat.',
    icon: Link2,
    studioId: 'web_markdown'
  },
  {
    id: 'calculator',
    name: 'Exact Math Engine',
    description: 'Evaluates mathematical expressions deterministically in Python so local and cloud models never make arithmetic mistakes.',
    icon: Calculator
  },
  {
    id: 'system_info',
    name: 'Live PC & Time Context',
    description: 'Shares current local date/time, OS, CPU cores, and RAM status with Mika when helpful.',
    icon: Cpu
  },
  {
    id: 'pro_doc_parser',
    name: 'Pro Doc Parser (Offline OCR)',
    description: 'Parses local PDF/DOCX/images into Markdown with complex tables and 100% offline OCR.',
    icon: FileText,
    studioId: 'doc_parser'
  },
  {
    id: 'agent_workflow',
    name: 'Multi-Agent Workflows',
    description: 'Chains Knowledge Brain, Python Sandbox, Podcast & Motion into sequential crews when requested in chat.',
    icon: Workflow,
    studioId: 'workflows'
  },
  {
    id: 'screen_vision',
    name: 'Screen Vision & OCR (On-Demand)',
    description: 'Captures a single on-demand frame and reads errors/terminal logs offline when asked.',
    icon: ScanEye,
    studioId: 'screen_vision'
  },
  {
    id: 'sql_analyst',
    name: 'SQL & CSV Data Analyst',
    description: 'Runs Read-Only SQL queries over uploaded CSV, TSV, SQLite, or Parquet datasets.',
    icon: Database,
    studioId: 'sql_analyst'
  },
  {
    id: 'video_studio',
    name: 'Subtitle, Video Summary & Dubbing',
    description: 'Generates offline .SRT/.VTT subtitles, chapters, and Kokoro TTS dubbed audio.',
    icon: Clapperboard,
    studioId: 'video_studio'
  },
  {
    id: 'slide_deck',
    name: 'Slide Deck & PowerPoint (.pptx)',
    description: 'Creates interactive HTML5 presentations and downloadable PowerPoint decks offline.',
    icon: Presentation,
    studioId: 'slide_deck'
  },
  {
    id: 'git_reviewer',
    name: 'Local Git & Code Reviewer',
    description: 'Inspects local Git diffs read-only for secrets/bugs and drafts Conventional Commits.',
    icon: GitBranch,
    studioId: 'git_reviewer'
  }
];

export default function SkillsHub({
  activeSkill,
  onUseSkill,
  enabledTools = DEFAULT_ENABLED_TOOLS,
  onToggleTool,
  currentWallpaper = '',
  browserStatus = {},
  onInstallObscura,
  onPauseInstall,
  onResumeInstall,
  onCancelInstall,
  onUninstallObscura,
  internetEnabled = true,
  onOpenStudio = null,
  onOpenExploreStudios = null
}) {
  const [activeTab, setActiveTab] = useState('skills'); // 'skills' | 'tools'
  const [searchQuery, setSearchQuery] = useState('');
  const [skills, setSkills] = useState(() => loadCustomSkills());
  const [editingSkill, setEditingSkill] = useState(null); // null | { ... }
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formColor, setFormColor] = useState('emerald');
  const [formInstructions, setFormInstructions] = useState('');

  const hasWallpaper = Boolean(currentWallpaper);

  useEffect(() => {
    try {
      localStorage.setItem('mika_custom_skills', JSON.stringify(skills));
    } catch {}
  }, [skills]);

  useEffect(() => {
    if (!isModalOpen) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc, true);
    return () => window.removeEventListener('keydown', handleEsc, true);
  }, [isModalOpen]);

  const openCreateModal = () => {
    setEditingSkill(null);
    setFormName('');
    setFormDesc('');
    setFormColor('emerald');
    setFormInstructions('');
    setIsModalOpen(true);
  };

  const openEditModal = (skill) => {
    setEditingSkill(skill);
    setFormName(skill.name || '');
    setFormDesc(skill.description || '');
    setFormColor(skill.color || 'emerald');
    setFormInstructions(skill.instructions || '');
    setIsModalOpen(true);
  };

  const handleSaveSkill = (e) => {
    if (e) e.preventDefault();
    const trimmedName = formName.trim();
    const trimmedInst = formInstructions.trim();
    if (!trimmedName || !trimmedInst) return;

    if (editingSkill) {
      setSkills(prev =>
        prev.map(s =>
          s.id === editingSkill.id
            ? {
                ...s,
                name: trimmedName,
                description: formDesc.trim(),
                color: formColor,
                instructions: trimmedInst
              }
            : s
        )
      );
    } else {
      const newSkill = {
        id: `skill_${Date.now()}`,
        name: trimmedName,
        description: formDesc.trim(),
        color: formColor,
        instructions: trimmedInst,
        isBuiltin: false
      };
      setSkills(prev => [newSkill, ...prev]);
    }
    setIsModalOpen(false);
  };

  const handleDeleteSkill = (skillId) => {
    setSkills(prev => prev.filter(s => s.id !== skillId));
  };

  const handleResetBuiltin = (skillId) => {
    const original = BUILTIN_SKILLS.find(b => b.id === skillId);
    if (!original) return;
    setSkills(prev => prev.map(s => (s.id === skillId ? { ...original } : s)));
  };

  const filteredSkills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return skills;
    return skills.filter(
      s =>
        (s.name || '').toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q)
    );
  }, [skills, searchQuery]);

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return LOCAL_TOOLS_CATALOG;
    return LOCAL_TOOLS_CATALOG.filter(
      t =>
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  return (
    <div className={`flex-1 min-h-0 flex flex-col overflow-hidden ${
      hasWallpaper ? 'bg-transparent' : 'bg-white dark:bg-[#0B0F19]'
    }`}>
      {/* Header */}
      <div className={`px-6 pt-16 pb-4 border-b shrink-0 ${
        hasWallpaper
          ? 'border-gray-200/60 dark:border-white/10 bg-white/40 dark:bg-black/25 backdrop-blur-md'
          : 'border-slate-200/80 dark:border-slate-800/80'
      }`}>
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Blocks size={17} />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                Tools &amp; Skills
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Reusable AI personas &amp; deterministic local capabilities
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            {/* Tabs */}
            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70">
              <button
                type="button"
                onClick={() => setActiveTab('skills')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  activeTab === 'skills'
                    ? 'bg-white dark:bg-[#1a2232] text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Sparkles size={12} />
                <span>Custom Skills</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('tools')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  activeTab === 'tools'
                    ? 'bg-white dark:bg-[#1a2232] text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Wrench size={12} />
                <span>Local Tools</span>
              </button>
            </div>

            {/* Search */}
            <div className="relative flex items-center min-w-0 flex-1 sm:flex-initial">
              <Search size={13} className="absolute left-2.5 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={activeTab === 'skills' ? 'Search skills...' : 'Search tools...'}
                className="w-full sm:w-44 pl-8 pr-7 py-1.5 rounded-xl text-xs bg-white dark:bg-[#11151f] border border-slate-200/90 dark:border-slate-700/80 text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {activeTab === 'skills' && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-xs cursor-pointer"
              >
                <Plus size={13} />
                <span>Create Skill</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-6">
        <div className="max-w-5xl mx-auto">
          {activeTab === 'skills' ? (
            filteredSkills.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-400 dark:text-slate-500">
                No matching skills found
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredSkills.map((skill) => {
                  const colorMeta = getColorMeta(skill.color);
                  const isActive = activeSkill?.id === skill.id;
                  return (
                    <div
                      key={skill.id}
                      className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                        isActive
                          ? 'border-emerald-500/60 bg-emerald-50/40 dark:bg-emerald-950/20 shadow-sm'
                          : hasWallpaper
                          ? 'bg-white/75 dark:bg-black/35 backdrop-blur-md border-gray-200/70 dark:border-white/15'
                          : 'bg-white dark:bg-[#11151f] border-slate-200/80 dark:border-slate-800'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorMeta.dot}`} />
                            <h3 title={skill.name} className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                              {skill.name}
                            </h3>
                            {skill.isBuiltin && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0">
                                Built-in
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditModal(skill)}
                              title="Edit skill"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <Edit3 size={13} />
                            </button>
                            {skill.isBuiltin ? (
                              <button
                                type="button"
                                onClick={() => handleResetBuiltin(skill.id)}
                                title="Reset to default"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <RotateCcw size={13} />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleDeleteSkill(skill.id)}
                                title="Delete skill"
                                className="p-1.5 rounded-lg text-rose-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {skill.description || 'Custom AI skill instructions'}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-400 truncate">
                          {isActive ? 'Currently active in chat' : 'Ready to use'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUseSkill?.(skill)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                            isActive
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <Play size={11} />
                          <span>Use in chat</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-3">
              {onOpenExploreStudios && (
                <div
                  className={`rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                    hasWallpaper
                      ? 'bg-emerald-500/10 backdrop-blur-md border-emerald-500/30'
                      : 'bg-emerald-500/5 border-emerald-500/25'
                  }`}
                >
                  <div className="text-xs text-slate-700 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-white">Dedicated Studios</span>
                    {' '}— Open full-screen interactive workspaces (GraphRAG, Podcast, Model Arena, SQL Analyst &amp; more) from the Sidebar or Explore Studios.
                  </div>
                  <button
                    type="button"
                    onClick={onOpenExploreStudios}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer shrink-0"
                  >
                    <Compass size={13} />
                    <span>Explore Studios</span>
                  </button>
                </div>
              )}

              {filteredTools.map((tool) => {
                const Icon = tool.icon;
                const enabled = Boolean(enabledTools[tool.id]);
                return (
                  <div
                    key={tool.id}
                    className={`rounded-2xl border p-4 flex items-center justify-between gap-4 transition-all ${
                      hasWallpaper
                        ? 'bg-white/75 dark:bg-black/35 backdrop-blur-md border-gray-200/70 dark:border-white/15'
                        : 'bg-white dark:bg-[#11151f] border-slate-200/80 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        enabled
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                      }`}>
                        <Icon size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                            {tool.name}
                          </h3>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700">
                            Local
                          </span>
                          {tool.studioId && onOpenStudio && (
                            <button
                              type="button"
                              onClick={() => onOpenStudio(tool.studioId)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 hover:bg-emerald-500/20 transition-colors cursor-pointer"
                            >
                              <span>Open Studio</span>
                              <ArrowUpRight size={11} />
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                          {tool.description}
                        </p>
                        {tool.id === 'browser_agent' && (
                          <ObscuraDownloadControls
                            browserStatus={browserStatus}
                            onInstallObscura={onInstallObscura}
                            onPauseInstall={onPauseInstall}
                            onResumeInstall={onResumeInstall}
                            onCancelInstall={onCancelInstall}
                            onUninstallObscura={onUninstallObscura}
                          />
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={`Toggle ${tool.name}`}
                      onClick={() => onToggleTool?.(tool.id)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-xs ${
                          enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}

              <MCPHubPanel
                searchQuery={searchQuery}
                hasWallpaper={hasWallpaper}
                internetEnabled={internetEnabled}
              />
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Skill Modal */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {isModalOpen && (
            <motion.div
              key="skill-editor-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              onClick={(e) => {
                if (e.target === e.currentTarget) setIsModalOpen(false);
              }}
              className="fixed inset-0 z-[130] bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <motion.form
                onSubmit={handleSaveSkill}
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.15 }}
                role="dialog"
                aria-modal="true"
                aria-label={editingSkill ? 'Edit skill' : 'Create skill'}
                className="w-full max-w-lg rounded-2xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col"
              >
                <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                      <Sparkles size={16} />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {editingSkill ? 'Edit Skill' : 'Create Skill'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    aria-label="Close"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                </div>

                <div className="p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Name
                    </label>
                    <input
                      type="text"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="e.g. SQL Query Optimizer"
                      autoFocus
                      className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:border-emerald-500 outline-none text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Short description
                    </label>
                    <input
                      type="text"
                      value={formDesc}
                      onChange={(e) => setFormDesc(e.target.value)}
                      placeholder="e.g. Analyzes indexes, joins, and query execution plans."
                      className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:border-emerald-500 outline-none text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                      Accent color
                    </span>
                    <div className="flex items-center gap-2.5">
                      {SKILL_COLORS.map((col) => {
                        const selected = formColor === col.id;
                        return (
                          <button
                            key={col.id}
                            type="button"
                            onClick={() => setFormColor(col.id)}
                            title={col.label}
                            className={`w-6 h-6 rounded-full ${col.dot} transition-transform cursor-pointer flex items-center justify-center ${
                              selected ? 'scale-110 ring-2 ring-emerald-500/50 ring-offset-2 ring-offset-white dark:ring-offset-[#0F172A]' : 'opacity-75 hover:opacity-100'
                            }`}
                          >
                            {selected && <Check size={12} className="text-white" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      System instructions
                    </label>
                    <textarea
                      rows={4}
                      value={formInstructions}
                      onChange={(e) => setFormInstructions(e.target.value)}
                      placeholder="Describe the role, tone, formatting rules, and expertise..."
                      className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-700 focus:border-emerald-500 outline-none text-slate-900 dark:text-white resize-none"
                    />
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!formName.trim() || !formInstructions.trim()}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm cursor-pointer"
                  >
                    {editingSkill ? 'Save changes' : 'Create skill'}
                  </button>
                </div>
              </motion.form>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}
