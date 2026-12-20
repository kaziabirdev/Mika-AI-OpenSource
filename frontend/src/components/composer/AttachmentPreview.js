import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Image, Video, Music, FileText, Globe, X, Sparkles, Bot, Play, Film, AlertTriangle, Info } from 'lucide-react';
import { MAX_ATTACHMENTS } from '../../utils/mediaAttachments';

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
  attachmentLimitNotice = '',
  onDismissLimitNotice = null,
  isLocalVisionModel = false,
  isLoading = false,
  onClearMode,
  isMultiLine = false,
  activeSkill = null,
  onClearSkill
}) {
  const [lightboxImage, setLightboxImage] = useState(null);
  const [lightboxVideo, setLightboxVideo] = useState(null);

  useEffect(() => {
    if (!lightboxImage && !lightboxVideo) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setLightboxImage(null);
        setLightboxVideo(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage, lightboxVideo]);

  const showsModeBadge = mode === 'file' || mode === 'research' || mode === 'browser_agent';
  const hasRichMedia = Array.isArray(mediaAttachments) && mediaAttachments.length > 0;
  const showLocalSlowHint = Boolean(isLocalVisionModel && mediaAttachments.length > 6);

  if (!showsModeBadge && !uploadedImage && !firstFrameImage && !lastFrameImage && !activeSkill && !hasRichMedia && !attachmentLimitNotice) {
    return null;
  }

  const content = (
    <div className="flex flex-col gap-1.5">
      {/* Inline Attachment Limit Notice (e.g., Maximum 20 attachments per message) */}
      {attachmentLimitNotice && (
        <div className="mx-3.5 mt-2.5 px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-[#231b11] border border-amber-300 dark:border-amber-700/80 text-[11px] font-medium text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle size={12} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="truncate">{attachmentLimitNotice}</span>
          </span>
          {onDismissLimitNotice && (
            <button
              type="button"
              onClick={onDismissLimitNotice}
              className="p-0.5 rounded hover:bg-amber-200/60 dark:hover:bg-amber-800/40 cursor-pointer shrink-0"
              title="Dismiss"
            >
              <X size={11} />
            </button>
          )}
        </div>
      )}

      {/* Gemini-style 68x68px Rounded-Square Rich Media Thumbnail Strip */}
      {hasRichMedia && (
        <div className="px-3.5 pt-3 pb-0.5 flex flex-col gap-1.5 select-none">
          <div className="flex items-center gap-2.5 overflow-x-auto pb-1 scroll-smooth">
            {mediaAttachments.map((item) => {
              const isVid = item.type === 'video';
              const thumbSrc = isVid ? item.thumbnailDataUrl : (item.previewUrl || item.dataUrl);
              const playableUrl = isVid ? (item.previewUrl || '') : '';
              return (
                <div
                  key={item.id}
                  className="relative group shrink-0 w-[68px] h-[68px] rounded-xl overflow-hidden border border-slate-200 dark:border-[#343d4b] bg-slate-100 dark:bg-[#1a1f27] shadow-xs"
                >
                  {isVid ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (playableUrl) {
                          setLightboxVideo({
                            url: playableUrl,
                            name: item.name || 'Attached video',
                            duration: item.durationLabel || ''
                          });
                        }
                      }}
                      className="w-full h-full relative flex items-center justify-center bg-slate-900 cursor-pointer focus:outline-none"
                      title={`Play ${item.name || 'video'}${item.durationLabel ? ` (${item.durationLabel})` : ''}`}
                    >
                      {thumbSrc ? (
                        <img
                          src={thumbSrc}
                          alt={item.name || 'Attached video'}
                          className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
                        />
                      ) : (
                        <Film size={22} className="text-slate-400" />
                      )}
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span className="w-6 h-6 rounded-full bg-black/70 group-hover:bg-emerald-600/90 text-white flex items-center justify-center shadow-sm transition-colors">
                          <Play size={11} className="ml-0.5 fill-current" />
                        </span>
                      </div>
                      {item.durationLabel && (
                        <span className="absolute bottom-1 right-1 px-1 py-0.2 rounded text-[9px] font-semibold bg-black/75 text-white leading-tight">
                          {item.durationLabel}
                        </span>
                      )}
                    </button>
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

          {/* Counter badge (2+ items) & Local Vision performance hint (6+ items) */}
          {(mediaAttachments.length >= 2 || showLocalSlowHint) && (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              {mediaAttachments.length >= 2 ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-[#1c2330] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#2e3640]">
                  {mediaAttachments.length} / {MAX_ATTACHMENTS}
                </span>
              ) : (
                <span />
              )}
              {showLocalSlowHint && (
                <span className="inline-flex items-center gap-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                  <Info size={11} className="shrink-0 text-amber-500" />
                  <span>Tip: Local models may run slower with 6+ visual items</span>
                </span>
              )}
            </div>
          )}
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

      {/* Full-Size Image Lightbox Portal */}
      {lightboxImage && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[9999] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-[92vw] max-h-[90vh] flex flex-col items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-white dark:bg-[#1a1f27] text-slate-900 dark:text-white shadow-lg flex items-center justify-center cursor-pointer hover:bg-slate-100 dark:hover:bg-[#2a323e]"
              title="Close preview (Esc)"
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
        </div>,
        document.body
      )}

      {/* In-App Video Player Lightbox Portal */}
      {lightboxVideo && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[9999] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxVideo(null)}
        >
          <div
            className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-[#2a3038] rounded-2xl shadow-2xl overflow-hidden max-w-[92vw] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#2a3038] flex items-center justify-between gap-4 bg-white dark:bg-[#1a1f27]">
              <div className="flex items-center gap-2 min-w-0">
                <Film size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold text-slate-900 dark:text-[#e6edf3] truncate max-w-[60vw]">
                  {lightboxVideo.name}
                </span>
                {lightboxVideo.duration && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-[#232a33] text-slate-600 dark:text-slate-300 shrink-0">
                    {lightboxVideo.duration}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightboxVideo(null)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#232a33] transition-colors cursor-pointer shrink-0"
                title="Close video player (Esc)"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-2 bg-black flex items-center justify-center">
              <video
                src={lightboxVideo.url}
                controls
                autoPlay
                playsInline
                className="max-h-[80vh] max-w-[90vw] rounded-xl bg-black"
              />
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );

  return content;
}
