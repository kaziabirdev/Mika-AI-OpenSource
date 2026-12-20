import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Image, Video, Music, FileText, Globe, X, Sparkles, Bot, Play, Film } from 'lucide-react';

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
  mediaAttachments = [],
  onRemoveMediaAttachment = null,
  isLoading = false,
  onClearMode,
  isMultiLine = false,
  activeSkill = null,
  onClearSkill
}) {
  const [lightboxImage, setLightboxImage] = useState(null);

  const showsModeBadge = mode === 'file' || mode === 'research' || mode === 'browser_agent';
  const hasRichMedia = Array.isArray(mediaAttachments) && mediaAttachments.length > 0;

  if (!showsModeBadge && !uploadedImage && !firstFrameImage && !lastFrameImage && !activeSkill && !hasRichMedia) {
    return null;
  }

  const content = (
    <div className="flex flex-col gap-2">
      {/* Gemini-style 68x68px Rounded-Square Rich Media Thumbnail Strip */}
      {hasRichMedia && (
        <div className="px-3.5 pt-3 pb-0.5 flex items-center gap-2.5 overflow-x-auto select-none">
          {mediaAttachments.map((item) => {
            const isVid = item.type === 'video';
            const thumbSrc = isVid ? item.thumbnailDataUrl : (item.previewUrl || item.dataUrl);
            return (
              <div
                key={item.id}
                className="relative group shrink-0 w-[68px] h-[68px] rounded-xl overflow-hidden border border-slate-200 dark:border-[#343d4b] bg-slate-100 dark:bg-[#1a1f27] shadow-xs"
              >
                {isVid ? (
                  <div
                    className="w-full h-full relative flex items-center justify-center bg-slate-900"
                    title={`${item.name}${item.durationLabel ? ` (${item.durationLabel})` : ''} · ${item.keyframes?.length || 0} keyframes ready`}
                  >
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={item.name || 'Attached video'}
                        className="w-full h-full object-cover opacity-90"
                      />
                    ) : (
                      <Film size={22} className="text-slate-400" />
                    )}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <span className="w-6 h-6 rounded-full bg-black/65 text-white flex items-center justify-center shadow-sm">
                        <Play size={11} className="ml-0.5 fill-current" />
                      </span>
                    </div>
                    {item.durationLabel && (
                      <span className="absolute bottom-1 right-1 px-1 py-0.2 rounded text-[9px] font-semibold bg-black/75 text-white leading-tight">
                        {item.durationLabel}
                      </span>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLightboxImage({ src: item.dataUrl || item.previewUrl, name: item.name })}
                    className="w-full h-full block cursor-zoom-in focus:outline-none"
                    title={`Preview ${item.name || 'image'}`}
                  >
                    <img
                      src={thumbSrc}
                      alt={item.name || 'Attached image'}
                      className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-105"
                    />
                  </button>
                )}

                {!isLoading && onRemoveMediaAttachment && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveMediaAttachment(item.id);
                    }}
                    aria-label={`Remove ${item.name || 'attachment'}`}
                    title="Remove attachment"
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 hover:bg-rose-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer shadow-xs"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Mode / Document / Skill / Video-Mode Frame Badges */}
      {(showsModeBadge || activeSkill || uploadedImage || firstFrameImage || lastFrameImage) && (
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
                      ? 'bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-900 dark:text-emerald-200 border border-emerald-400/50 dark:border-emerald-400/40 backdrop-blur-sm shadow-xs'
                      : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30'
                    : hasWallpaper
                    ? 'bg-black/5 dark:bg-white/20 text-gray-800 dark:text-white border border-black/10 dark:border-white/25 backdrop-blur-sm shadow-xs'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700'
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

          {/* Video Generation Mode Frame Previews */}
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
            uploadedImage && (
              <div className="relative group shrink-0">
                <img
                  src={uploadedImage}
                  className="h-[68px] w-[68px] rounded-xl object-cover border border-gray-300 dark:border-gray-700 cursor-zoom-in"
                  alt="Upload preview"
                  onClick={() => setLightboxImage({ src: uploadedImage, name: 'Attached image' })}
                />
                {!isLoading && (
                  <button
                    type="button"
                    onClick={() => setUploadedImage && setUploadedImage(null)}
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 hover:bg-rose-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                    title="Remove image"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            )
          )}
        </div>
      )}

      {/* Full-Size Image Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[10000] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-[90vw] max-h-[88vh] flex flex-col items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-white dark:bg-[#1a1f27] text-slate-900 dark:text-white shadow-lg flex items-center justify-center cursor-pointer hover:bg-slate-100 dark:hover:bg-[#2a323e]"
              title="Close preview"
            >
              <X size={16} />
            </button>
            <img
              src={lightboxImage.src}
              alt={lightboxImage.name || 'Preview'}
              className="max-w-[88vw] max-h-[82vh] rounded-2xl object-contain shadow-2xl border border-white/15"
            />
            {lightboxImage.name && (
              <span className="text-xs text-slate-300 font-medium truncate max-w-[80vw]">
                {lightboxImage.name}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );

  return content;
}
