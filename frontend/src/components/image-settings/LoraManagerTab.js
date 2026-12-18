import React, { useRef } from 'react';

/**
 * LoraManagerTab Component
 * Renders the LoRA adapters manager sub-tab within Image Settings Model Manager.
 */
export default function LoraManagerTab({
  availableLoras = [],
  activeLoraId = 'none',
  setActiveLoraId = () => {},
  loraScale = 0.75,
  setLoraScale = () => {},
  isUploadingLora = false,
  loraUploadProgress = 0,
  handleUploadLora = () => {},
  handleOpenLorasFolder = () => {},
  fetchLoras = () => {},
  loraFileInputRef: externalLoraFileInputRef
}) {
  const localLoraFileInputRef = useRef(null);
  const fileInputRef = externalLoraFileInputRef || localLoraFileInputRef;

  return (
    <div className="space-y-4">
      <div className="p-5 bg-white dark:bg-[#161b22] border border-[#E4E4E7] dark:border-[#2e3640] rounded-[12px] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E4E4E7] dark:border-[#2e3640]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[8px] bg-[#F4F4F5] dark:bg-[#232a33] text-[#18181B] dark:text-[#e6edf3] flex items-center justify-center shrink-0 border border-[#E4E4E7] dark:border-[#2e3640]">
              <span className="material-symbols-rounded text-[20px]">genetics</span>
            </div>
            <div>
              <div className="text-[14px] font-semibold text-[#18181B] dark:text-[#e6edf3] flex items-center gap-2.5 flex-wrap">
                <span className="leading-tight">LoRA Adapters</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#F4F4F5] dark:bg-[#232a33] text-[#52525B] dark:text-[#c9d1d9] font-medium border border-[#E4E4E7] dark:border-[#2e3640] whitespace-nowrap leading-none shrink-0">
                  {availableLoras.length} available
                </span>
              </div>
              <p className="text-[13px] text-[#52525B] dark:text-[#8b949e] mt-0.5">
                Inject fine-tuned visual concepts, characters, and styles without altering foundation model weights.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleUploadLora} 
              accept=".safetensors,.bin" 
              className="hidden" 
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingLora}
              style={{ backgroundColor: '#6D5EF5', color: '#ffffff' }}
              className="px-3.5 py-1.5 rounded-[8px] text-[13px] font-medium transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 hover:bg-[#5B4EE0]"
            >
              <span className="material-symbols-rounded text-[16px]">upload_file</span>
              <span>{isUploadingLora ? `Importing (${loraUploadProgress}%)` : 'Import LoRA'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenLorasFolder}
              aria-label="Open LoRA folder"
              className="p-1.5 text-[#52525B] hover:text-[#18181B] bg-white hover:bg-[#F4F4F5] border border-[#E4E4E7] rounded-[8px] transition-colors cursor-pointer"
              title="Open LoRA folder in Windows Explorer"
            >
              <span className="material-symbols-rounded text-[18px]">folder_open</span>
            </button>
            <button
              type="button"
              onClick={fetchLoras}
              aria-label="Refresh LoRAs"
              className="p-1.5 text-[#52525B] hover:text-[#18181B] bg-white hover:bg-[#F4F4F5] border border-[#E4E4E7] rounded-[8px] transition-colors cursor-pointer"
              title="Refresh LoRAs"
            >
              <span className="material-symbols-rounded text-[18px]">refresh</span>
            </button>
          </div>
        </div>

        {/* LoRA Upload Progress */}
        {isUploadingLora && (
          <div className="w-full bg-[#F4F4F5] rounded-full h-1.5 overflow-hidden">
            <div className="bg-[#6D5EF5] h-1.5 rounded-full transition-all duration-200" style={{ width: `${loraUploadProgress}%` }}></div>
          </div>
        )}

        {/* Adapter Selector & Weight Slider */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div>
            <label className="block text-[13px] font-medium text-[#18181B] mb-1.5">
              Active adapter
            </label>
            <div className="relative">
              <select
                value={activeLoraId}
                onChange={(e) => setActiveLoraId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#E4E4E7] rounded-[8px] text-[13px] font-medium text-[#18181B] outline-none focus:border-[#6D5EF5] focus:ring-1 focus:ring-[#6D5EF5] appearance-none cursor-pointer pr-8"
              >
                <option value="none">None (Standard Base Model Only)</option>
                {availableLoras.map(lora => (
                  <option key={lora.id} value={lora.id}>
                    {lora.name} ({lora.size})
                  </option>
                ))}
              </select>
              <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-[#71717A] flex items-center">
                <span className="material-symbols-rounded text-[16px]">expand_more</span>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[13px] font-medium text-[#18181B]">
                Adapter weight
              </label>
              <span className="text-[12px] font-medium text-[#6D5EF5] bg-[#F5F3FF] px-2 py-0.5 rounded-[4px] border border-[#DDD6FE]">
                {activeLoraId === 'none' ? '0.00' : loraScale.toFixed(2)}
              </span>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <span className="text-[11px] font-medium text-[#A1A1AA] select-none">0.1</span>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                disabled={activeLoraId === 'none'}
                value={loraScale}
                onChange={(e) => setLoraScale(parseFloat(e.target.value))}
                className={`w-full h-1.5 bg-[#E4E4E7] rounded-lg cursor-pointer ${activeLoraId === 'none' ? 'opacity-40 cursor-not-allowed' : ''}`}
                style={{ accentColor: '#6D5EF5' }}
              />
              <span className="text-[11px] font-medium text-[#A1A1AA] select-none">1.0</span>
            </div>
            {activeLoraId === 'none' && (
              <p className="text-[12px] text-[#71717A] mt-1.5">
                Select an adapter above to adjust weight.
              </p>
            )}
          </div>
        </div>

        {/* Active Adapter Status */}
        {activeLoraId !== 'none' && (
          <div className="text-[12px] text-[#18181B] bg-[#F4F4F5] border border-[#E4E4E7] rounded-[8px] p-2.5 flex items-center justify-between">
            <span className="flex items-center gap-2">
              <span className="material-symbols-rounded text-[16px] text-emerald-600">check_circle</span>
              <span>Applied: <strong>{availableLoras.find(l => l.id === activeLoraId)?.name || activeLoraId}</strong> (Weight: <b>{loraScale.toFixed(2)}</b>)</span>
            </span>
            <button
              type="button"
              onClick={() => setActiveLoraId('none')}
              className="text-[12px] text-[#71717A] hover:text-red-600 font-medium cursor-pointer transition-colors"
            >
              Unload
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
