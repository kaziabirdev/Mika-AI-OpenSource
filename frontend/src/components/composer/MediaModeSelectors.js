import React, { useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, SlidersHorizontal, ImagePlus, X, Image, Video, Music } from 'lucide-react';

export default function MediaModeSelectors({
  mode,
  isLoading = false,
  hasWallpaper = false,
  aspectRatio,
  outputResolution,
  imageStyle,
  customSteps,
  seed,
  activeLoraId,
  loraScale,
  availableModels = [],
  activeModelId,
  setIsImageSettingsOpen,
  triggerButtonRef,
  videoDuration,
  videoAspectRatio,
  videoResolution,
  activeVideoModel,
  setIsVideoSettingsOpen,
  firstFrameImage = null,
  setFirstFrameImage,
  lastFrameImage = null,
  setLastFrameImage,
  musicDuration = 10,
  activeMusicModel = null,
  setIsMusicSettingsOpen,
  onClearMode
}) {
  const firstFrameInputRef = useRef(null);
  const lastFrameInputRef = useRef(null);

  const handleFirstFrameUpload = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      if (setFirstFrameImage) setFirstFrameImage(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleLastFrameUpload = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      if (setLastFrameImage) setLastFrameImage(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const supportsI2V = activeVideoModel?.supports_image_to_video !== false;
  const shortRatio = useMemo(() => {
    if (!aspectRatio) return 'Square';
    return aspectRatio.split(' ')[0] || 'Square';
  }, [aspectRatio]);

  const shortResolution = useMemo(() => {
    if (!outputResolution) return '768px';
    const match = outputResolution.match(/(\d+px|\d+)/);
    if (match) return match[1].includes('px') ? match[1] : `${match[1]}px`;
    return outputResolution;
  }, [outputResolution]);

  const shortModel = useMemo(() => {
    const activeM = availableModels?.find(m => m.id === activeModelId);
    if (!activeM) return 'SD 1.5';
    if (activeM.is_custom) return activeM.name;
    return activeM.name
      .replace('Stable Diffusion', 'SD')
      .replace('v1.5', '1.5')
      .replace('(Real-Time)', '')
      .replace('(4-Step)', '')
      .replace('(Anime/Art)', '')
      .trim();
  }, [availableModels, activeModelId]);

  return (
    <AnimatePresence>
      {!isLoading && (mode === 'image' || mode === 'video' || mode === 'music') && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.15 }}
          className={`overflow-hidden ${
            hasWallpaper
              ? 'border-b border-black/10 dark:border-white/10 bg-black/5 dark:bg-black/20 backdrop-blur-md'
              : 'border-b border-gray-100 dark:border-[#2a3038] bg-gray-50/50 dark:bg-transparent'
          }`}
        >
          <div className="flex items-center justify-between px-3 py-1.5 min-h-[36px]">
            <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto scrollbar-none py-0.5 select-none min-w-0 flex-1">
              {onClearMode && (
                <div className={`h-7 pl-2 pr-1 rounded-md text-xs font-semibold flex items-center gap-1.5 shrink-0 border ${
                  hasWallpaper
                    ? 'bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-950 dark:text-emerald-200 border-emerald-400/40'
                    : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-500/30'
                }`}>
                  {mode === 'image' && <Image size={12} className="shrink-0" />}
                  {mode === 'video' && <Video size={12} className="shrink-0" />}
                  {mode === 'music' && <Music size={12} className="shrink-0" />}
                  <span>{mode === 'image' ? 'Image' : mode === 'video' ? 'Video' : 'Music'}</span>
                  <button
                    type="button"
                    onClick={onClearMode}
                    className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/15 transition-colors cursor-pointer"
                    title="Exit mode"
                    aria-label="Exit mode"
                  >
                    <X size={11} />
                  </button>
                </div>
              )}
              <div className="h-4 w-px bg-gray-200 dark:bg-[#2a3038] mx-0.5 shrink-0" />
            {mode === 'image' && (
              <div className="flex items-center gap-1.5 flex-nowrap py-0.5 select-none">
                {/* 1. Ratio */}
                <button
                  type="button"
                  onClick={() => setIsImageSettingsOpen && setIsImageSettingsOpen(true)}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 group ${hasWallpaper ? "bg-black/5 hover:bg-black/10 dark:bg-white/15 dark:hover:bg-white/25 text-gray-800 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-sm" : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"}`}
                  title="Aspect ratio"
                >
                  <span>{shortRatio}</span>
                  <ChevronDown size={11} className="text-gray-400 dark:text-[#8b949e] group-hover:text-gray-600 dark:group-hover:text-[#e6edf3] transition-colors" />
                </button>

                {/* 2. Resolution */}
                <button
                  type="button"
                  onClick={() => setIsImageSettingsOpen && setIsImageSettingsOpen(true)}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 group ${hasWallpaper ? "bg-black/5 hover:bg-black/10 dark:bg-white/15 dark:hover:bg-white/25 text-gray-800 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-sm" : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"}`}
                  title="Output resolution"
                >
                  <span>{shortResolution}</span>
                  <ChevronDown size={11} className="text-gray-400 dark:text-[#8b949e] group-hover:text-gray-600 dark:group-hover:text-[#e6edf3] transition-colors" />
                </button>

                {/* 3. Style */}
                <button
                  type="button"
                  onClick={() => setIsImageSettingsOpen && setIsImageSettingsOpen(true)}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 group ${hasWallpaper ? "bg-black/5 hover:bg-black/10 dark:bg-white/15 dark:hover:bg-white/25 text-gray-800 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-sm" : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"}`}
                  title="Style preset"
                >
                  <span>{imageStyle || 'Auto'}</span>
                  <ChevronDown size={11} className="text-gray-400 dark:text-[#8b949e] group-hover:text-gray-600 dark:group-hover:text-[#e6edf3] transition-colors" />
                </button>

                {/* 4. Steps */}
                <button
                  type="button"
                  onClick={() => setIsImageSettingsOpen && setIsImageSettingsOpen(true)}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 group ${hasWallpaper ? "bg-black/5 hover:bg-black/10 dark:bg-white/15 dark:hover:bg-white/25 text-gray-800 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-sm" : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"}`}
                  title="Generation steps"
                >
                  <span>{customSteps || 25} steps</span>
                  <ChevronDown size={11} className="text-gray-400 dark:text-[#8b949e] group-hover:text-gray-600 dark:group-hover:text-[#e6edf3] transition-colors" />
                </button>

                {/* Optional Seed if set */}
                {seed !== -1 && seed !== '-1' && seed !== '' && (
                  <button
                    type="button"
                    onClick={() => setIsImageSettingsOpen && setIsImageSettingsOpen(true)}
                    className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 group ${hasWallpaper ? "bg-black/5 hover:bg-black/10 dark:bg-white/15 dark:hover:bg-white/25 text-gray-800 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-sm" : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"}`}
                    title="Seed"
                  >
                    <span>Seed {seed}</span>
                    <ChevronDown size={11} className="text-gray-400 dark:text-[#8b949e] group-hover:text-gray-600 dark:group-hover:text-[#e6edf3] transition-colors" />
                  </button>
                )}

                {/* Optional LoRA if active */}
                {activeLoraId !== 'none' && (
                  <button
                    type="button"
                    onClick={() => setIsImageSettingsOpen && setIsImageSettingsOpen(true)}
                    className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 group ${hasWallpaper ? "bg-black/5 hover:bg-black/10 dark:bg-white/15 dark:hover:bg-white/25 text-gray-800 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-sm" : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"}`}
                    title="LoRA"
                  >
                    <span>LoRA ({loraScale})</span>
                    <ChevronDown size={11} className="text-gray-400 dark:text-[#8b949e] group-hover:text-gray-600 dark:group-hover:text-[#e6edf3] transition-colors" />
                  </button>
                )}

                {/* 5. Model */}
                <button
                  type="button"
                  onClick={() => setIsImageSettingsOpen && setIsImageSettingsOpen(true)}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 group ${hasWallpaper ? "bg-black/5 hover:bg-black/10 dark:bg-white/15 dark:hover:bg-white/25 text-gray-800 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-sm" : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"}`}
                  title="Image model"
                >
                  <span>{shortModel}</span>
                  <ChevronDown size={11} className="text-gray-400 dark:text-[#8b949e] group-hover:text-gray-600 dark:group-hover:text-[#e6edf3] transition-colors" />
                </button>
              </div>
            )}

            {mode === 'video' && (
              <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto scrollbar-none py-0.5 select-none">
                <button
                  type="button"
                  onClick={() => setIsVideoSettingsOpen && setIsVideoSettingsOpen(true)}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 group ${hasWallpaper ? "bg-black/5 hover:bg-black/10 dark:bg-white/15 dark:hover:bg-white/25 text-gray-800 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-sm" : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"}`}
                >
                  <span>{videoDuration || '5s'}</span>
                  <ChevronDown size={11} className="text-gray-400 dark:text-[#8b949e] group-hover:text-gray-600 dark:group-hover:text-[#e6edf3] transition-colors" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsVideoSettingsOpen && setIsVideoSettingsOpen(true)}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 group ${hasWallpaper ? "bg-black/5 hover:bg-black/10 dark:bg-white/15 dark:hover:bg-white/25 text-gray-800 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-sm" : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"}`}
                >
                  <span>{videoAspectRatio || '16:9'}</span>
                  <ChevronDown size={11} className="text-gray-400 dark:text-[#8b949e] group-hover:text-gray-600 dark:group-hover:text-[#e6edf3] transition-colors" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsVideoSettingsOpen && setIsVideoSettingsOpen(true)}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 group ${hasWallpaper ? "bg-black/5 hover:bg-black/10 dark:bg-white/15 dark:hover:bg-white/25 text-gray-800 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-sm" : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"}`}
                >
                  <span>{videoResolution || '720p'}</span>
                  <ChevronDown size={11} className="text-gray-400 dark:text-[#8b949e] group-hover:text-gray-600 dark:group-hover:text-[#e6edf3] transition-colors" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsVideoSettingsOpen && setIsVideoSettingsOpen(true)}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 group ${hasWallpaper ? "bg-black/5 hover:bg-black/10 dark:bg-white/15 dark:hover:bg-white/25 text-gray-800 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-sm" : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"}`}
                >
                  <span>{activeVideoModel?.name || 'LTX-Video'}</span>
                  <ChevronDown size={11} className="text-gray-400 dark:text-[#8b949e] group-hover:text-gray-600 dark:group-hover:text-[#e6edf3] transition-colors" />
                </button>

                {/* Dual-upload UI: First Frame & Last Frame Conditioning */}
                {supportsI2V ? (
                  <>
                    <div className="h-4 w-px bg-gray-200 dark:bg-[#2a3038] mx-0.5 shrink-0" />

                    {/* Hidden Inputs */}
                    <input
                      type="file"
                      ref={firstFrameInputRef}
                      onChange={handleFirstFrameUpload}
                      accept="image/*"
                      className="hidden"
                    />
                    <input
                      type="file"
                      ref={lastFrameInputRef}
                      onChange={handleLastFrameUpload}
                      accept="image/*"
                      className="hidden"
                    />

                    {/* Slot 1: First Frame */}
                    {firstFrameImage ? (
                      <div className="h-7 px-1.5 pl-1 rounded-md text-xs font-medium flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30 shrink-0">
                        <img
                          src={firstFrameImage}
                          alt="First Frame"
                          className="w-5 h-5 rounded object-cover border border-emerald-300 dark:border-emerald-600"
                        />
                        <span className="text-[11px] font-semibold">First Frame</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (setFirstFrameImage) setFirstFrameImage(null);
                            if (firstFrameInputRef.current) firstFrameInputRef.current.value = '';
                          }}
                          className="p-0.5 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 rounded text-emerald-600 dark:text-emerald-300 cursor-pointer"
                          title="Remove first frame"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => firstFrameInputRef.current?.click()}
                        className={`h-7 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 ${
                          hasWallpaper
                            ? "bg-white/15 hover:bg-white/25 text-white border border-white/15 backdrop-blur-sm"
                            : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"
                        }`}
                        title="Upload First Frame (Starting image)"
                      >
                        <ImagePlus size={12} className="text-emerald-600 dark:text-emerald-400" />
                        <span className="text-[11px]">First Frame</span>
                      </button>
                    )}

                    {/* Slot 2: Last Frame (Optional) */}
                    {lastFrameImage ? (
                      <div className="h-7 px-1.5 pl-1 rounded-md text-xs font-medium flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30 shrink-0">
                        <img
                          src={lastFrameImage}
                          alt="Last Frame"
                          className="w-5 h-5 rounded object-cover border border-emerald-300 dark:border-emerald-600"
                        />
                        <span className="text-[11px] font-semibold">Last Frame</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (setLastFrameImage) setLastFrameImage(null);
                            if (lastFrameInputRef.current) lastFrameInputRef.current.value = '';
                          }}
                          className="p-0.5 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 rounded text-emerald-600 dark:text-emerald-300 cursor-pointer"
                          title="Remove last frame"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => lastFrameInputRef.current?.click()}
                        className={`h-7 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 ${
                          hasWallpaper
                            ? "bg-white/15 hover:bg-white/25 text-white border border-white/15 backdrop-blur-sm"
                            : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"
                        }`}
                        title="Upload Last Frame (Ending image - optional)"
                      >
                        <ImagePlus size={12} className="text-gray-400 dark:text-[#8b949e]" />
                        <span className="text-[11px] text-gray-500 dark:text-[#8b949e]">Last Frame</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <div className="h-4 w-px bg-gray-200 dark:bg-[#2a3038] mx-0.5 shrink-0" />
                    <span
                      title="This video model only supports Text-to-Video."
                      className="h-7 px-2 rounded-md text-[11px] font-medium text-gray-400 dark:text-[#8b949e] bg-gray-100/70 dark:bg-[#232a33]/70 flex items-center gap-1 select-none border border-transparent shrink-0 cursor-default"
                    >
                      <span>Text-to-Video only</span>
                    </span>
                  </>
                )}
              </div>
            )}

            {mode === 'music' && (
              <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto scrollbar-none py-0.5 select-none">
                <button
                  type="button"
                  onClick={() => setIsMusicSettingsOpen && setIsMusicSettingsOpen(true)}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 group ${hasWallpaper ? "bg-black/5 hover:bg-black/10 dark:bg-white/15 dark:hover:bg-white/25 text-gray-800 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-sm" : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"}`}
                  title="Music duration"
                >
                  <span>{musicDuration || 10}s</span>
                  <ChevronDown size={11} className="text-gray-400 dark:text-[#8b949e] group-hover:text-gray-600 dark:group-hover:text-[#e6edf3] transition-colors" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsMusicSettingsOpen && setIsMusicSettingsOpen(true)}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1 shrink-0 group ${hasWallpaper ? "bg-black/5 hover:bg-black/10 dark:bg-white/15 dark:hover:bg-white/25 text-gray-800 dark:text-white border border-black/10 dark:border-white/15 backdrop-blur-sm" : "bg-gray-100 dark:bg-[#232a33] hover:bg-gray-200/80 dark:hover:bg-[#2e3640] text-gray-700 dark:text-[#e6edf3] border border-transparent dark:border-white/[0.06]"}`}
                  title="Music model"
                >
                  <span>{activeMusicModel?.name || 'MusicGen Small'}</span>
                  {activeMusicModel?.isCloud && (
                    <span className="text-[9px] font-semibold px-1 rounded bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">Cloud</span>
                  )}
                  {activeMusicModel && !activeMusicModel.isCloud && activeMusicModel.requiresGpu && (
                    <span className="text-[9px] font-semibold px-1 rounded bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">GPU</span>
                  )}
                  <ChevronDown size={11} className="text-gray-400 dark:text-[#8b949e] group-hover:text-gray-600 dark:group-hover:text-[#e6edf3] transition-colors" />
                </button>
              </div>
            )}
            </div>

            {/* Single Sliders Settings Button at Right End */}
            <button
              type="button"
              ref={triggerButtonRef}
              onClick={() => {
                if (mode === 'music') setIsMusicSettingsOpen && setIsMusicSettingsOpen(true);
                else if (mode === 'image') setIsImageSettingsOpen && setIsImageSettingsOpen(true);
                else setIsVideoSettingsOpen && setIsVideoSettingsOpen(true);
              }}
              className="p-1.5 text-gray-500 dark:text-gray-300 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-[#232a33] rounded-md transition-colors ml-2 shrink-0 cursor-pointer"
              title={mode === 'image' ? "Open image settings" : mode === 'music' ? "Open music settings" : "Open video settings"}
            >
              <SlidersHorizontal size={14} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
