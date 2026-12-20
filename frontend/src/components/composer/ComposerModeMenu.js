import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Image, Globe, Video, Music, Paperclip, Images, PenTool, Check, Bot } from 'lucide-react';

export default function ComposerModeMenu({
  showMenu,
  setShowMenu,
  menuRef,
  hasWallpaper = false,
  mode,
  activeImageModel,
  activeVideoModel,
  setMode,
  setUseWebSearch,
  fileInputRef,
  onOpenLibraryPicker,
  onOpenSketch,
  isBrowserToolEnabled = true,
  canUseBrowserAgent = true,
  internetEnabled = true,
  activeSupportsVision = true
}) {
  const isResearchDisabled = !internetEnabled;
  const isBrowserAgentDisabled = !internetEnabled || !isBrowserToolEnabled || !canUseBrowserAgent;
  const browserAgentTooltip = !internetEnabled
    ? 'Offline Mode is active — switch to Online in the header'
    : !isBrowserToolEnabled
    ? 'Live Browser is turned off in Tools & Skills'
    : !canUseBrowserAgent
    ? 'Requires 7B+ or Cloud model'
    : undefined;
  const isImageDisabled = (mode === 'image' && activeImageModel?.supports_img2img === false);
  const isVideoDisabled = (mode === 'video' && activeVideoModel?.supports_image_to_video === false);
  const isUploadDisabled = isImageDisabled || isVideoDisabled;

  const disabledTooltip = isImageDisabled
    ? "This model only supports Text-to-Image."
    : isVideoDisabled
    ? "This video model only supports Text-to-Video."
    : undefined;

  const uploadLabel = mode === 'image'
    ? 'Upload reference image'
    : mode === 'video'
    ? 'Upload first frame'
    : activeSupportsVision
    ? 'Upload image, video or file'
    : 'Upload file (text-only model)';

  return (
    <AnimatePresence>
      {showMenu && (
        <motion.div
          ref={menuRef}
          initial={{ opacity: 0, scale: 0.96, y: 6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 6 }}
          transition={{ duration: 0.14 }}
          className={`absolute bottom-full left-0 mb-2 rounded-2xl p-1.5 w-[264px] z-50 overflow-hidden shadow-2xl border transition-all select-none ${
            hasWallpaper
              ? 'bg-white/95 dark:bg-black/80 backdrop-blur-xl border-gray-200/80 dark:border-white/20 text-gray-900 dark:text-white'
              : 'bg-white/95 dark:bg-[#161b22]/95 backdrop-blur-xl border-slate-200/90 dark:border-slate-800'
          }`}
        >
          {/* Group 1: Attachments & Sketch */}
          <button
            type="button"
            disabled={isUploadDisabled}
            title={
              disabledTooltip ||
              (activeSupportsVision
                ? 'Upload images, videos, or documents (Ctrl+U)'
                : 'Current model is text-only: documents (.pdf, .txt, .md, .py) work directly; images/videos will prompt to switch to a Vision model')
            }
            onClick={() => {
              if (isUploadDisabled) return;
              setShowMenu(false);
              setTimeout(() => fileInputRef?.current?.click(), 40);
            }}
            className={`flex items-center justify-between gap-2 w-full px-2.5 py-2 rounded-xl text-left transition-colors ${
              isUploadDisabled
                ? 'opacity-45 cursor-not-allowed'
                : 'hover:bg-slate-100/90 dark:hover:bg-slate-800/80 cursor-pointer'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Paperclip size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
              <span className="font-medium text-xs text-slate-800 dark:text-slate-200 truncate">
                {uploadLabel}
              </span>
            </span>
            <span className="text-xs text-slate-400 font-mono shrink-0">Ctrl+U</span>
          </button>

          {onOpenLibraryPicker && (
            <button
              type="button"
              onClick={() => {
                setShowMenu(false);
                onOpenLibraryPicker();
              }}
              className="flex items-center gap-2.5 w-full px-2.5 py-2 rounded-xl hover:bg-slate-100/90 dark:hover:bg-slate-800/80 text-left transition-colors cursor-pointer"
            >
              <Images size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
              <span className="font-medium text-xs text-slate-800 dark:text-slate-200">
                Attach from Library
              </span>
            </button>
          )}

          {onOpenSketch && (
            <button
              type="button"
              onClick={() => {
                setShowMenu(false);
                onOpenSketch();
              }}
              className="flex items-center gap-2.5 w-full px-2.5 py-2 rounded-xl hover:bg-slate-100/90 dark:hover:bg-slate-800/80 text-left transition-colors cursor-pointer"
            >
              <PenTool size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
              <span className="font-medium text-xs text-slate-800 dark:text-slate-200">
                Sketch
              </span>
            </button>
          )}

          <div className="my-1 border-t border-slate-200/80 dark:border-slate-800 mx-1" />

          {/* Group 2: Quick Mode Switches */}
          <button
            type="button"
            onClick={() => { setMode(mode === 'image' ? 'chat' : 'image'); setShowMenu(false); }}
            className={`flex items-center justify-between gap-2 w-full px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer group ${
              mode === 'image'
                ? 'bg-emerald-50/90 dark:bg-emerald-500/15'
                : 'hover:bg-emerald-50/70 dark:hover:bg-emerald-500/10'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Image size={14} className="text-violet-500 dark:text-violet-400 shrink-0" />
              <span className="font-medium text-xs text-slate-800 dark:text-slate-200">Create image</span>
            </span>
            {mode === 'image' && <Check size={13} className="text-emerald-500 shrink-0" />}
          </button>

          <button
            type="button"
            onClick={() => { setMode(mode === 'video' ? 'chat' : 'video'); setShowMenu(false); }}
            className={`flex items-center justify-between gap-2 w-full px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer group ${
              mode === 'video'
                ? 'bg-emerald-50/90 dark:bg-emerald-500/15'
                : 'hover:bg-emerald-50/70 dark:hover:bg-emerald-500/10'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Video size={14} className="text-rose-500 dark:text-rose-400 shrink-0" />
              <span className="font-medium text-xs text-slate-800 dark:text-slate-200">Create video</span>
            </span>
            {mode === 'video' && <Check size={13} className="text-emerald-500 shrink-0" />}
          </button>

          <button
            type="button"
            onClick={() => { setMode(mode === 'music' ? 'chat' : 'music'); setShowMenu(false); }}
            className={`flex items-center justify-between gap-2 w-full px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer group ${
              mode === 'music'
                ? 'bg-emerald-50/90 dark:bg-emerald-500/15'
                : 'hover:bg-emerald-50/70 dark:hover:bg-emerald-500/10'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Music size={14} className="text-emerald-500 dark:text-emerald-400 shrink-0" />
              <span className="font-medium text-xs text-slate-800 dark:text-slate-200">Create music</span>
            </span>
            {mode === 'music' && <Check size={13} className="text-emerald-500 shrink-0" />}
          </button>

          <button
            type="button"
            disabled={isResearchDisabled}
            title={isResearchDisabled ? 'Offline Mode is active — switch to Online in the header' : undefined}
            onClick={() => {
              if (isResearchDisabled) return;
              setMode(mode === 'research' ? 'chat' : 'research');
              setShowMenu(false);
            }}
            className={`flex items-center justify-between gap-2 w-full px-2.5 py-2 rounded-xl text-left transition-colors group ${
              isResearchDisabled
                ? 'opacity-50 cursor-not-allowed'
                : mode === 'research'
                ? 'bg-emerald-50/90 dark:bg-emerald-500/15 cursor-pointer'
                : 'hover:bg-emerald-50/70 dark:hover:bg-emerald-500/10 cursor-pointer'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Globe size={14} className="text-sky-500 dark:text-sky-400 shrink-0" />
              <span className="font-medium text-xs text-slate-800 dark:text-slate-200 truncate">Deep research</span>
            </span>
            {isResearchDisabled ? (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 shrink-0">
                Offline
              </span>
            ) : (
              mode === 'research' && <Check size={13} className="text-emerald-500 shrink-0" />
            )}
          </button>

          <button
            type="button"
            disabled={isBrowserAgentDisabled}
            title={browserAgentTooltip}
            onClick={() => {
              if (isBrowserAgentDisabled) return;
              setMode(mode === 'browser_agent' ? 'chat' : 'browser_agent');
              setShowMenu(false);
            }}
            className={`flex items-center justify-between gap-2 w-full px-2.5 py-2 rounded-xl text-left transition-colors group ${
              isBrowserAgentDisabled
                ? 'opacity-50 cursor-not-allowed'
                : mode === 'browser_agent'
                ? 'bg-emerald-50/90 dark:bg-emerald-500/15 cursor-pointer'
                : 'hover:bg-emerald-50/70 dark:hover:bg-emerald-500/10 cursor-pointer'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Bot size={14} className="text-emerald-500 dark:text-emerald-400 shrink-0" />
              <span className="font-medium text-xs text-slate-800 dark:text-slate-200 truncate">Browser Agent</span>
            </span>
            {isBrowserAgentDisabled ? (
              <span className={`shrink-0 text-[10px] font-semibold ${
                !internetEnabled
                  ? 'px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25'
                  : 'text-slate-400'
              }`}>
                {!internetEnabled ? 'Offline' : !isBrowserToolEnabled ? 'Off' : '7B+ / Cloud'}
              </span>
            ) : (
              mode === 'browser_agent' && <Check size={13} className="text-emerald-500 shrink-0" />
            )}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
