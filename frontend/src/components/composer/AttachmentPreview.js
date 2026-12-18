import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Image, Video, Music, FileText, Globe, X, Sparkles, Bot } from 'lucide-react';

export default function AttachmentPreview({
  mode,
  deepResearchActive = false,
  hasWallpaper = false,
  selectedFile,
  uploadedFile,
  uploadedImage,
  setUploadedImage,
  firstFrameImage = null,
  setFirstFrameImage,
  lastFrameImage = null,
  setLastFrameImage,
  isLoading = false,
  onClearMode,
  isMultiLine = false,
  activeSkill = null,
  onClearSkill
}) {
  const showsModeBadge = mode === 'file' || mode === 'research' || mode === 'browser_agent';
  if (!showsModeBadge && !uploadedImage && !firstFrameImage && !lastFrameImage && !activeSkill) {
    return null;
  }

  const badgeContent = (
    <div className={`flex items-center gap-2 ${isMultiLine ? 'px-3 pt-2 pb-0.5 overflow-x-auto select-none' : 'shrink-0'}`}>
      <AnimatePresence>
        {showsModeBadge && ( 
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 'auto', opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            className={`flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
              mode === 'music'
                ? hasWallpaper
                  ? "bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-900 dark:text-emerald-200 border border-emerald-400/50 dark:border-emerald-400/40 backdrop-blur-sm shadow-xs"
                  : "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30"
                : hasWallpaper
                ? "bg-black/5 dark:bg-white/20 text-gray-800 dark:text-white border border-black/10 dark:border-white/25 backdrop-blur-sm shadow-xs"
                : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700"
            }`}
          >
            {mode === 'image' && <Image size={13} className="text-emerald-600 dark:text-emerald-400" />} 
            {mode === 'video' && <Video size={13} className="text-emerald-600 dark:text-emerald-400" />} 
            {mode === 'music' && <Music size={13} className="text-emerald-600 dark:text-emerald-400" />}
            {mode === 'file' && <FileText size={13} className="text-emerald-600 dark:text-emerald-400" />} 
            {mode === 'research' && <Globe size={13} className="text-emerald-600 dark:text-emerald-400" />} 
            {mode === 'browser_agent' && <Bot size={13} className="text-emerald-600 dark:text-emerald-400" />} 
            <span className={`${isMultiLine ? 'max-w-[150px]' : 'max-w-[130px]'} truncate`}>
              {mode === 'image' 
                ? (uploadedImage ? 'Image-to-Image' : 'Image') 
                : mode === 'video' 
                ? (firstFrameImage ? 'Image-to-Video' : 'Video') 
                : mode === 'music'
                ? 'Music'
                : mode === 'file' 
                ? (selectedFile ? selectedFile.name : uploadedFile?.name || 'Analyze file') 
                : mode === 'browser_agent'
                ? 'Browser Agent'
                : 'Research'}
            </span>
            <button 
              type="button"
              onClick={onClearMode} 
              className="ml-0.5 p-0.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition-colors cursor-pointer"
              title="Remove mode"
            >
              <X size={12} />
            </button> 
          </motion.div> 
        )}

        {activeSkill && (
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 'auto', opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            className={`flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
              hasWallpaper
                ? 'bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-950 dark:text-emerald-200 border border-emerald-400/50 dark:border-emerald-400/40 backdrop-blur-sm shadow-xs'
                : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30'
            }`}
          >
            <Sparkles size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{activeSkill.name}</span>
            {onClearSkill && (
              <button
                type="button"
                onClick={onClearSkill}
                className="ml-0.5 p-0.5 text-emerald-600/70 dark:text-emerald-300/70 hover:text-emerald-900 dark:hover:text-white rounded-md hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                title="Clear skill"
                aria-label="Clear active skill"
              >
                <X size={12} />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Video Mode Frame Previews */}
      {mode === 'video' ? (
        <>
          {firstFrameImage && (
            <div className="relative group shrink-0 flex items-center gap-1 bg-black/5 dark:bg-white/5 pr-1.5 rounded-lg border border-gray-200 dark:border-gray-700">
              <img
                src={firstFrameImage}
                className="h-7 w-7 rounded-lg object-cover"
                alt="First Frame thumbnail"
              />
              <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 pl-0.5">1st Frame</span>
              {!isLoading && (
                <button
                  type="button"
                  onClick={() => {
                    if (setFirstFrameImage) setFirstFrameImage(null);
                    if (uploadedImage === firstFrameImage && setUploadedImage) setUploadedImage(null);
                  }}
                  className="p-0.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded text-gray-500 hover:text-gray-800 dark:hover:text-white transition-colors cursor-pointer"
                  title="Remove first frame"
                >
                  <X size={10} />
                </button>
              )}
            </div>
          )}

          {lastFrameImage && (
            <div className="relative group shrink-0 flex items-center gap-1 bg-black/5 dark:bg-white/5 pr-1.5 rounded-lg border border-gray-200 dark:border-gray-700">
              <img
                src={lastFrameImage}
                className="h-7 w-7 rounded-lg object-cover"
                alt="Last Frame thumbnail"
              />
              <span className="text-[10px] font-semibold text-gray-600 dark:text-gray-300 pl-0.5">Last Frame</span>
              {!isLoading && (
                <button
                  type="button"
                  onClick={() => {
                    if (setLastFrameImage) setLastFrameImage(null);
                  }}
                  className="p-0.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded text-gray-500 hover:text-gray-800 dark:hover:text-white transition-colors cursor-pointer"
                  title="Remove last frame"
                >
                  <X size={10} />
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        /* Image / File Upload Preview */
        uploadedImage && ( 
          <div className="relative group shrink-0"> 
            <img
              src={uploadedImage}
              className="h-7 w-7 rounded-lg object-cover border border-gray-300 dark:border-gray-700"
              alt="Upload thumbnail"
            /> 
            {!isLoading && ( 
              <button
                type="button"
                onClick={() => setUploadedImage && setUploadedImage(null)}
                className="absolute -top-1 -right-1 bg-black text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                title="Remove image"
              >
                <X size={8} />
              </button> 
            )} 
          </div> 
        )
      )}
    </div>
  );

  return badgeContent;
}
