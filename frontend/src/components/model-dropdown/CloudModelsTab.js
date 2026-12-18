import React from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ChevronRight,
  Check,
  Cloud,
  Key,
  Loader2,
  Eye,
  EyeOff,
  Pencil,
  RefreshCw,
  Plus,
  Trash2,
  Clock
} from 'lucide-react';
import { formatDurationCompact, getLiveHealthRemainingSec } from '../../utils/errorFormatter';
import { CLOUD_PROVIDERS_LIST, normalizeModelId } from './modelDropdownConstants';

export function CloudModelRow({
  model,
  selectedModelId,
  isCloudModelReady,
  cloudModelHealth,
  onSelectModel,
  setIsOpen,
  setEditingProvider,
  setProviderKeyInput,
  setShowProviderKey,
  setProviderKeyError
}) {
  const m = model;
  const isSelected = normalizeModelId(selectedModelId) === normalizeModelId(m.id);
  const isConnected = isCloudModelReady(m);
  const isActive = isSelected && isConnected;
  const healthEntry = cloudModelHealth?.[m.id] || cloudModelHealth?.[String(m.id || '').toLowerCase()];
  const cooldownSec = getLiveHealthRemainingSec(healthEntry);
  const inCooldown = cooldownSec > 0;
  const cooldownLabel = healthEntry?.status === 'quota_limit'
    ? 'Quota Limit'
    : `Cooldown ${formatDurationCompact(cooldownSec)}`;

  return (
    <div
      key={m.id}
      onClick={() => {
        if (isConnected) {
          if (onSelectModel) onSelectModel(m.id, m);
          setIsOpen(false);
          return;
        }
        setEditingProvider({ provider: m.provider, providerKey: m.providerKey });
        setProviderKeyInput('');
        setShowProviderKey(false);
        setProviderKeyError(null);
      }}
      className={`w-full flex items-center justify-between px-2.5 py-2 min-h-[44px] rounded-xl text-left transition-colors cursor-pointer select-none ${
        isActive
          ? 'bg-emerald-50/85 dark:bg-emerald-500/10 text-gray-950 dark:text-gray-100 ring-1 ring-emerald-500/25'
          : isConnected
          ? 'hover:bg-slate-100/80 dark:hover:bg-slate-800/70 text-gray-800 dark:text-gray-200'
          : 'hover:bg-slate-100/60 dark:hover:bg-slate-800/50 text-gray-600 dark:text-gray-400'
      }`}
    >
      <div className="min-w-0 pr-2 flex-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className={`text-xs font-semibold truncate ${
            inCooldown
              ? 'text-slate-500 dark:text-slate-400'
              : isConnected
              ? 'text-gray-900 dark:text-[#e6edf3]'
              : 'text-slate-600 dark:text-slate-300'
          }`}>
            {m.name}
          </span>
          {m.badge && (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0 leading-none">
              {m.badge}
            </span>
          )}
          {inCooldown && (
            <span
              title={healthEntry?.short_summary || healthEntry?.reason || 'Temporarily in cooldown'}
              className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/70 shrink-0 leading-none"
            >
              <Clock size={9} />
              <span>{cooldownLabel}</span>
            </span>
          )}
        </div>
        {!isConnected && (
          <div className="text-[11px] text-slate-400 dark:text-slate-500 leading-tight mt-0.5">
            Requires API connection
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {isActive ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800 px-2.5 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>Active</span>
            <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
          </span>
        ) : isConnected ? (
          <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
            Select
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function SpecializedFlyoutPortal({
  isOpen,
  isSearching,
  activeTab,
  specializedFlyout,
  specializedFlyoutRef,
  clearSpecializedCloseTimer,
  scheduleCloseSpecializedFlyout,
  setSpecializedFlyout,
  rowProps
}) {
  if (
    !isOpen ||
    isSearching ||
    activeTab !== 'cloud' ||
    !specializedFlyout ||
    !specializedFlyout.models?.length ||
    typeof document === 'undefined'
  ) {
    return null;
  }

  return createPortal(
    <div
      ref={specializedFlyoutRef}
      role="menu"
      aria-label={`${specializedFlyout.provider} specialized models`}
      onMouseEnter={clearSpecializedCloseTimer}
      onMouseLeave={scheduleCloseSpecializedFlyout}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        top: `${specializedFlyout.top}px`,
        left: `${specializedFlyout.left}px`,
        width: `${specializedFlyout.width}px`,
        maxHeight: `${specializedFlyout.maxHeight}px`,
        zIndex: 80
      }}
      className="flex flex-col rounded-2xl shadow-2xl border border-[var(--mika-border-subtle)] bg-[var(--mika-bg-surface)] text-[var(--mika-text-primary)] backdrop-blur-xl"
    >
      {/* Invisible hover bridge across the gap between main dropdown and flyout */}
      <div
        aria-hidden="true"
        className="absolute -left-3 inset-y-0 w-3"
        onMouseEnter={clearSpecializedCloseTimer}
      />

      <div className="px-3.5 py-2.5 border-b border-[var(--mika-border-subtle)] bg-[var(--mika-bg-elevated)] rounded-t-2xl flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--mika-text-primary)] truncate">
            {specializedFlyout.provider}
          </span>
          <span className="text-[10px] font-medium text-[var(--mika-text-muted)] shrink-0">
            · Specialized
          </span>
          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 leading-none shrink-0">
            {specializedFlyout.models.length}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setSpecializedFlyout(null)}
          aria-label="Close specialized models flyout"
          className="p-1 rounded-lg text-[var(--mika-text-muted)] hover:text-[var(--mika-text-primary)] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          title="Close"
        >
          <X size={13} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-300 dark:[&::-webkit-scrollbar-thumb]:bg-gray-700 [&::-webkit-scrollbar-track]:bg-transparent [scrollbar-width:thin]">
        {specializedFlyout.models.map((m) => (
          <CloudModelRow key={m.id} model={m} {...rowProps} />
        ))}
      </div>
    </div>,
    document.body
  );
}

export default function CloudModelsTab({
  isSearching,
  primaryCloudModelCount,
  connectedCloudGroups,
  universalKeyInput,
  setUniversalKeyInput,
  showUniversalKey,
  setShowUniversalKey,
  isConnectingUniversalKey,
  universalKeyError,
  setUniversalKeyError,
  needsManualProvider,
  manualProviderChoice,
  setManualProviderChoice,
  handleConnectUniversalKey,
  editingProvider,
  setEditingProvider,
  providerKeyInput,
  setProviderKeyInput,
  showProviderKey,
  setShowProviderKey,
  isSavingProviderKey,
  providerKeyError,
  setProviderKeyError,
  confirmRemoveProvider,
  setConfirmRemoveProvider,
  removingProvider,
  handleSaveInlineProviderKey,
  handleRemoveInlineProviderKey,
  syncingProviders,
  onSyncCloudModels,
  specializedFlyout,
  expandedSpecialized,
  openSpecializedFlyoutForGroup,
  scheduleCloseSpecializedFlyout,
  addingCustomProvider,
  setAddingCustomProvider,
  customModelIdInput,
  setCustomModelIdInput,
  handleAddInlineCustomModel,
  rowProps
}) {
  return (
    <div className="space-y-3">
      {isSearching && (
        <div className="px-2 pt-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 select-none">
          <span className="flex items-center gap-1.5">
            <Cloud size={11} />
            <span>Cloud API</span>
          </span>
          <span>{primaryCloudModelCount}</span>
        </div>
      )}

      {/* Universal Smart API Key Box (minimalist single key input) */}
      {!isSearching && (
        <div
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="mx-1 p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-2"
        >
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <input
                type={showUniversalKey ? 'text' : 'password'}
                value={universalKeyInput}
                onChange={(e) => {
                  setUniversalKeyInput(e.target.value);
                  if (universalKeyError) setUniversalKeyError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleConnectUniversalKey();
                  }
                }}
                placeholder="Paste any API key (Gemini, OpenAI, Claude, DeepSeek, Groq...)"
                aria-label="Universal Cloud API key"
                autoComplete="new-password"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                className="w-full pl-2.5 pr-8 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#0d121b] border border-slate-200 dark:border-slate-700 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => setShowUniversalKey(prev => !prev)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                title={showUniversalKey ? 'Hide API key' : 'Show API key'}
                aria-label={showUniversalKey ? 'Hide API key' : 'Show API key'}
              >
                {showUniversalKey ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>
            <button
              type="button"
              disabled={isConnectingUniversalKey || !universalKeyInput.trim()}
              onClick={handleConnectUniversalKey}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer shrink-0"
            >
              {isConnectingUniversalKey ? (
                <>
                  <Loader2 size={12} className="animate-spin" />
                  <span>Detecting...</span>
                </>
              ) : (
                <>
                  <Key size={11} />
                  <span>Connect</span>
                </>
              )}
            </button>
          </div>

          {needsManualProvider && (
            <div className="flex items-center gap-2 pt-0.5">
              <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 shrink-0">
                Choose provider:
              </label>
              <select
                value={manualProviderChoice}
                onChange={(e) => setManualProviderChoice(e.target.value)}
                aria-label="Choose cloud provider"
                className="flex-1 min-w-0 px-2 py-1 text-xs rounded-lg bg-white dark:bg-[#0d121b] border border-slate-200 dark:border-slate-700 text-gray-900 dark:text-white outline-none focus:border-emerald-500"
              >
                {CLOUD_PROVIDERS_LIST.map(p => (
                  <option key={p.providerKey} value={p.providerKey}>
                    {p.provider}
                  </option>
                ))}
              </select>
            </div>
          )}

          {universalKeyError && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium leading-snug">
              {universalKeyError}
            </p>
          )}
        </div>
      )}

      {/* Minimal empty state when no provider is connected yet */}
      {connectedCloudGroups.length === 0 && !isSearching && (
        <div className="mx-1 px-3.5 py-5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30 text-center space-y-1">
          <div className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 mb-0.5">
            <Cloud size={15} />
          </div>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
            No cloud API connected yet. Paste any provider API key above to auto-detect models.
          </p>
        </div>
      )}

      {/* Section A: Connected Providers (Live Auto-Detected + Custom Models) */}
      {connectedCloudGroups.map(group => {
        const isEditingThisProvider = editingProvider?.providerKey === group.providerKey;
        const isConfirmingRemove = confirmRemoveProvider === group.providerKey;
        const isSyncingThis = Boolean(syncingProviders?.[group.providerKey]);
        const isFlyoutForGroup = specializedFlyout?.providerKey === group.providerKey;
        const isSpecializedInlineOpen = Boolean(
          !isFlyoutForGroup &&
          (expandedSpecialized?.[group.providerKey] || (isSearching && group.specializedModels.length > 0))
        );
        const isSpecializedExpanded = isFlyoutForGroup || isSpecializedInlineOpen;

        return (
          <div key={group.providerKey} className="space-y-1">
            {/* Connected Provider Header with Sync / Edit / Remove */}
            <div className="px-2 py-1 flex items-center justify-between gap-2 select-none">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 truncate">
                  {group.provider}
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/70 px-1.5 py-0.5 rounded-full leading-none shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                  <span>Connected</span>
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {onSyncCloudModels && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSyncCloudModels(group.providerKey, true);
                    }}
                    disabled={isSyncingThis}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-60"
                    title={`Sync live models from ${group.provider}`}
                    aria-label={`Sync live models from ${group.provider}`}
                  >
                    <RefreshCw
                      size={10}
                      className={isSyncingThis ? 'animate-spin text-emerald-500' : ''}
                    />
                    <span>Sync</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmRemoveProvider(null);
                    setEditingProvider(prev =>
                      prev?.providerKey === group.providerKey
                        ? null
                        : { provider: group.provider, providerKey: group.providerKey, placeholder: group.placeholder }
                    );
                    setProviderKeyInput('');
                    setShowProviderKey(false);
                    setProviderKeyError(null);
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  title={`Edit ${group.provider} API key`}
                  aria-label={`Edit ${group.provider} API key`}
                >
                  <Pencil size={10} />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingProvider(null);
                    setConfirmRemoveProvider(prev => prev === group.providerKey ? null : group.providerKey);
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                  title={`Remove ${group.provider} API key`}
                  aria-label={`Remove ${group.provider} API key`}
                >
                  <Trash2 size={10} />
                  <span>Remove</span>
                </button>
              </div>
            </div>

            {/* Brief Inline Remove Confirmation */}
            {isConfirmingRemove && (
              <div
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                className="mx-1 px-2.5 py-2 rounded-xl bg-rose-50/90 dark:bg-rose-950/35 border border-rose-200/80 dark:border-rose-800/70 flex items-center justify-between gap-2"
              >
                <span className="text-[11px] font-medium text-rose-800 dark:text-rose-200">
                  Remove {group.provider} key?
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={removingProvider === group.providerKey}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveInlineProviderKey(group.providerKey, group.provider);
                    }}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white transition-colors cursor-pointer"
                  >
                    {removingProvider === group.providerKey ? 'Removing...' : 'Yes'}
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmRemoveProvider(null);
                    }}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Inline Provider API Key Entry Drawer */}
            {isEditingThisProvider && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mx-1 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/90 dark:border-slate-700 space-y-1.5"
              >
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <input
                      type={showProviderKey ? 'text' : 'password'}
                      value={providerKeyInput}
                      onChange={(e) => setProviderKeyInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setEditingProvider(null);
                          setProviderKeyInput('');
                          setShowProviderKey(false);
                          setProviderKeyError(null);
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveInlineProviderKey(group.providerKey);
                        }
                      }}
                      autoFocus
                      placeholder={`Replace ${group.provider} API key (${group.placeholder || 'paste key'})...`}
                      autoComplete="new-password"
                      spellCheck={false}
                      data-lpignore="true"
                      data-1p-ignore="true"
                      className="w-full pl-2.5 pr-8 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#0d121b] border border-slate-200 dark:border-slate-700 text-gray-900 dark:text-white placeholder:text-gray-400 outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowProviderKey(prev => !prev)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      title={showProviderKey ? 'Hide API key' : 'Show API key'}
                    >
                      {showProviderKey ? <EyeOff size={13} /> : <Eye size={13} />}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={isSavingProviderKey || !providerKeyInput.trim()}
                    onClick={() => handleSaveInlineProviderKey(group.providerKey)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer shrink-0"
                  >
                    {isSavingProviderKey ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProvider(null);
                      setProviderKeyInput('');
                      setShowProviderKey(false);
                      setProviderKeyError(null);
                    }}
                    className="px-2 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer shrink-0"
                  >
                    Cancel
                  </button>
                </div>
                {providerKeyError && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">{providerKeyError}</p>
                )}
              </div>
            )}

            {/* Primary Chat & Reasoning Models */}
            {isSyncingThis && group.primaryModels.length === 0 && group.specializedModels.length === 0 ? (
              <div className="px-3 py-2 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <Loader2 size={12} className="animate-spin text-emerald-500" />
                <span>Detecting models from {group.provider}...</span>
              </div>
            ) : (
              <div className="space-y-0.5">
                {group.primaryModels.map((m) => (
                  <CloudModelRow key={m.id} model={m} {...rowProps} />
                ))}
              </div>
            )}

            {/* Cascading Right-Side Flyout Trigger for Specialized / Audio / Other Models */}
            {group.specializedModels.length > 0 && (
              <div className="px-1 pt-0.5">
                <button
                  type="button"
                  onMouseEnter={(e) => {
                    if (!isSearching) {
                      openSpecializedFlyoutForGroup(group, e.currentTarget, false);
                    }
                  }}
                  onMouseLeave={() => {
                    if (!isSearching) {
                      scheduleCloseSpecializedFlyout();
                    }
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    openSpecializedFlyoutForGroup(group, e.currentTarget, true);
                  }}
                  aria-expanded={isSpecializedExpanded}
                  aria-haspopup="menu"
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    isFlyoutForGroup
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <span>Specialized / Audio / Other ({group.specializedModels.length})</span>
                  <ChevronRight
                    size={12}
                    className={`transition-transform duration-150 ${
                      isSpecializedInlineOpen
                        ? 'rotate-90'
                        : isFlyoutForGroup
                        ? 'translate-x-0.5 text-emerald-600 dark:text-emerald-400'
                        : ''
                    }`}
                  />
                </button>
                {isSpecializedInlineOpen && (
                  <div className="mt-0.5 space-y-0.5 pl-1 border-l border-slate-200/80 dark:border-slate-800 ml-2">
                    {group.specializedModels.map((m) => (
                      <CloudModelRow key={m.id} model={m} {...rowProps} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Compact + Custom model ID action under connected providers */}
            <div className="px-2 pt-0.5">
              {addingCustomProvider?.providerKey === group.providerKey ? (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/90 dark:border-slate-700 flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={customModelIdInput}
                    onChange={(e) => setCustomModelIdInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setAddingCustomProvider(null);
                        setCustomModelIdInput('');
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddInlineCustomModel(group.providerKey, group.provider);
                      }
                    }}
                    autoFocus
                    placeholder={`Enter model ID (e.g. ${group.providerKey === 'anthropic' ? 'claude-sonnet-4-5' : group.providerKey === 'gemini' ? 'gemini-2.5-pro' : 'gpt-4o'})`}
                    className="flex-1 min-w-0 px-2.5 py-1 text-xs font-mono rounded-lg bg-white dark:bg-[#0d121b] border border-slate-200 dark:border-slate-700 text-gray-900 dark:text-white placeholder:text-gray-400 outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    disabled={!customModelIdInput.trim()}
                    onClick={() => handleAddInlineCustomModel(group.providerKey, group.provider)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white transition-colors cursor-pointer shrink-0"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingCustomProvider(null);
                      setCustomModelIdInput('');
                    }}
                    className="px-2 py-1 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setAddingCustomProvider({ provider: group.provider, providerKey: group.providerKey });
                    setCustomModelIdInput('');
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                >
                  <Plus size={11} />
                  <span>Custom model ID</span>
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
