import React, { useState, useRef } from 'react';

/**
 * HfTokenTab Component
 * Renders the Hugging Face Token & Custom Checkpoints / Local Storage sub-tab
 * within Image Settings Model Manager.
 */
export default function HfTokenTab({
  hfToken = '',
  setHfToken = () => {},
  hasHfToken = false,
  hfTokenMasked = '',
  isSavingHfToken = false,
  hfTokenVisibility: propHfTokenVisibility,
  setHfTokenVisibility: propSetHfTokenVisibility,
  hfTokenStatusMsg = null,
  handleSaveHfToken = () => {},
  handleClearHfToken = () => {},
  customModelsFolder = '',
  totalStorageUsed = '0.00 GB',
  isUploadingCustom = false,
  customUploadProgress = 0,
  handleUploadCustomModel = () => {},
  handleOpenModelsFolder = () => {},
  fetchModels = () => {},
  hfTokenCardRef,
  hfTokenInputRef: externalHfTokenInputRef,
  customFileInputRef: externalCustomFileInputRef
}) {
  const [localVisibility, setLocalVisibility] = useState(false);
  const [localEditingToken, setLocalEditingToken] = useState(false);
  const [pathCopied, setPathCopied] = useState(false);

  const localHfTokenInputRef = useRef(null);
  const localCustomFileInputRef = useRef(null);

  const hfTokenInputRef = externalHfTokenInputRef || localHfTokenInputRef;
  const customFileInputRef = externalCustomFileInputRef || localCustomFileInputRef;

  const hfTokenVisibility = propHfTokenVisibility !== undefined ? propHfTokenVisibility : localVisibility;
  const setHfTokenVisibility = propSetHfTokenVisibility || setLocalVisibility;

  const copyFolderPath = () => {
    if (!customModelsFolder) return;
    navigator.clipboard?.writeText(customModelsFolder);
    setPathCopied(true);
    setTimeout(() => setPathCopied(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Hugging Face Token Card */}
      <div 
        ref={hfTokenCardRef}
        className="p-5 bg-white border border-[#E4E4E7] rounded-[12px] space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E4E4E7]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[8px] bg-[#F4F4F5] text-[#18181B] flex items-center justify-center shrink-0 border border-[#E4E4E7]">
              <span className="material-symbols-rounded text-[20px]">key</span>
            </div>
            <div>
              <div className="text-[14px] font-semibold text-[#18181B] flex items-center gap-2">
                <span>Hugging Face Access Token</span>
                {hasHfToken ? (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium border border-emerald-200 flex items-center gap-1">
                    <span className="material-symbols-rounded text-[13px]">check_circle</span>
                    <span>Token configured</span>
                  </span>
                ) : (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#F4F4F5] text-[#71717A] font-medium border border-[#E4E4E7]">
                    No token configured
                  </span>
                )}
              </div>
              <p className="text-[13px] text-[#52525B] mt-0.5">
                Required for downloading gated models (e.g. FLUX.1, SD 3.5 Large). Stored locally in <code className="bg-[#F4F4F5] px-1 py-0.5 rounded font-mono text-[11px]">backend/.env</code>.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a 
              href="https://huggingface.co/settings/tokens" 
              target="_blank" 
              rel="noopener noreferrer"
              className="px-3 py-1.5 text-[#52525B] hover:text-[#18181B] bg-white hover:bg-[#F4F4F5] border border-[#E4E4E7] rounded-[8px] text-[13px] font-medium transition-colors flex items-center gap-1 cursor-pointer"
            >
              <span>Open Hugging Face</span>
              <span className="material-symbols-rounded text-[14px]">open_in_new</span>
            </a>
            {hasHfToken && (
              <>
                <button
                  type="button"
                  onClick={() => setLocalEditingToken(!localEditingToken)}
                  className="px-3 py-1.5 text-[#52525B] hover:text-[#18181B] bg-white hover:bg-[#F4F4F5] border border-[#E4E4E7] rounded-[8px] text-[13px] font-medium transition-colors cursor-pointer"
                >
                  {localEditingToken ? 'Cancel' : 'Update token'}
                </button>
                <button
                  type="button"
                  onClick={handleClearHfToken}
                  disabled={isSavingHfToken}
                  className="px-3 py-1.5 text-red-600 hover:text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-[8px] text-[13px] font-medium transition-colors cursor-pointer"
                >
                  Remove token
                </button>
              </>
            )}
          </div>
        </div>

        {/* Token Form when editing or not configured */}
        {(localEditingToken || !hasHfToken) && (
          <div className="flex items-center gap-2 pt-1">
            <div className="relative flex-1">
              <span className="material-symbols-rounded absolute left-3 top-1/2 -translate-y-1/2 text-[16px] text-[#71717A] pointer-events-none">
                key
              </span>
              <input
                ref={hfTokenInputRef}
                type={hfTokenVisibility ? "text" : "password"}
                value={hfToken}
                onChange={(e) => setHfToken(e.target.value)}
                placeholder="Paste Hugging Face user access token (hf_...)"
                autoComplete="new-password"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                className="w-full pl-9 pr-9 py-2 bg-white border border-[#E4E4E7] rounded-[8px] text-[13px] font-mono text-[#18181B] placeholder-[#A1A1AA] outline-none focus:border-[#6D5EF5] focus:ring-1 focus:ring-[#6D5EF5]"
              />
              <button
                type="button"
                onClick={() => setHfTokenVisibility(!hfTokenVisibility)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#18181B] p-0.5 rounded cursor-pointer"
                title={hfTokenVisibility ? "Hide token" : "Show token"}
              >
                <span className="material-symbols-rounded text-[16px]">
                  {hfTokenVisibility ? "visibility_off" : "visibility"}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={async () => {
                await handleSaveHfToken(hfToken);
                setLocalEditingToken(false);
              }}
              disabled={isSavingHfToken || !hfToken.trim()}
              style={{ backgroundColor: '#6D5EF5', color: '#ffffff' }}
              className="px-4 py-2 rounded-[8px] text-[13px] font-medium transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 hover:bg-[#5B4EE0]"
            >
              {isSavingHfToken ? (
                <span className="material-symbols-rounded text-[14px] animate-spin">sync</span>
              ) : (
                <span className="material-symbols-rounded text-[14px]">save</span>
              )}
              <span>{isSavingHfToken ? "Saving..." : "Save Token"}</span>
            </button>
          </div>
        )}

        {/* Token Status Feedback */}
        {hfTokenStatusMsg && (
          <div className={`text-[12px] font-medium px-3 py-1.5 rounded-[8px] flex items-center gap-1.5 ${hfTokenStatusMsg.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-800 border border-red-200'}`}>
            <span className="material-symbols-rounded text-[14px]">
              {hfTokenStatusMsg.type === 'success' ? 'check_circle' : 'error'}
            </span>
            <span>{hfTokenStatusMsg.text}</span>
          </div>
        )}
      </div>

      {/* Custom Checkpoints & Storage Card */}
      <div className="p-5 bg-white border border-[#E4E4E7] rounded-[12px] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E4E4E7]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[8px] bg-[#F4F4F5] text-[#18181B] flex items-center justify-center shrink-0 border border-[#E4E4E7]">
              <span className="material-symbols-rounded text-[20px]">inventory_2</span>
            </div>
            <div>
              <div className="text-[14px] font-semibold text-[#18181B]">
                Custom Checkpoints
              </div>
              <p className="text-[13px] text-[#52525B] mt-0.5">
                Load custom <code className="bg-[#F4F4F5] px-1 py-0.5 rounded font-mono text-[11px]">.safetensors</code> foundation weights directly from your local storage. Safe tensor format ensures memory-mapped loading without arbitrary code execution.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input 
              type="file" 
              ref={customFileInputRef} 
              onChange={handleUploadCustomModel} 
              accept=".safetensors,.ckpt" 
              className="hidden" 
            />
            <button 
              type="button" 
              onClick={() => customFileInputRef.current?.click()}
              disabled={isUploadingCustom}
              style={{ backgroundColor: '#6D5EF5', color: '#ffffff' }}
              className="px-3.5 py-1.5 rounded-[8px] text-[13px] font-medium transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 hover:bg-[#5B4EE0]"
            >
              {isUploadingCustom ? <span className="material-symbols-rounded text-[14px] animate-spin">refresh</span> : <span className="material-symbols-rounded text-[14px]">upload</span>}
              <span>{isUploadingCustom ? `Uploading (${customUploadProgress}%)` : "Choose File"}</span>
            </button>
          </div>
        </div>

        {/* Folder Path Bar with Copy & Open Explorer Button */}
        <div className="flex items-center justify-between gap-2 p-2.5 bg-[#F4F4F5] rounded-[8px] border border-[#E4E4E7] text-[12px] text-[#52525B]">
          <div className="flex items-center gap-2 min-w-0 flex-1 font-mono text-[11px] text-[#71717A] truncate select-all">
            <span className="material-symbols-rounded text-[16px] text-[#71717A] shrink-0">folder</span>
            <span className="truncate">{customModelsFolder || "backend/models/custom"}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={copyFolderPath}
              className="px-2.5 py-1 bg-white hover:bg-[#F4F4F5] text-[#18181B] border border-[#E4E4E7] rounded-[6px] text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-rounded text-[13px]">{pathCopied ? "check" : "content_copy"}</span>
              <span>{pathCopied ? "Copied" : "Copy path"}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenModelsFolder}
              className="px-2.5 py-1 bg-white hover:bg-[#F4F4F5] text-[#18181B] border border-[#E4E4E7] rounded-[6px] text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-rounded text-[13px]">folder_open</span>
              <span>Open folder</span>
            </button>
            <button
              type="button"
              onClick={fetchModels}
              className="px-2 py-1 bg-white hover:bg-[#F4F4F5] text-[#18181B] border border-[#E4E4E7] rounded-[6px] text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer"
              title="Rescan models"
            >
              <span className="material-symbols-rounded text-[13px]">refresh</span>
            </button>
          </div>
        </div>

        {/* Upload Progress */}
        {isUploadingCustom && (
          <div className="space-y-1 pt-1">
            <div className="flex justify-between text-[11px] font-medium text-[#6D5EF5]">
              <span>Importing model file into custom directory...</span>
              <span>{customUploadProgress}%</span>
            </div>
            <div className="w-full h-1.5 bg-[#F4F4F5] rounded-full overflow-hidden">
              <div className="h-full bg-[#6D5EF5] transition-all duration-200 rounded-full" style={{ width: `${customUploadProgress}%` }}></div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
