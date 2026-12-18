import React from 'react';
import {
  Globe,
  ExternalLink,
  Brain,
  Sparkles,
  ArrowRightLeft,
  Wrench,
  Loader2
} from 'lucide-react';
import { extractDomain } from './messageParsers';

export default function MessageStatusBanners({
  msg,
  currentWallpaper = '',
  setSettingsTab,
  setIsSettingsOpen
}) {
  return (
    <>
      {/* Subtle Self-Healing Failover / Smart Auto Routing Notice */}
      {(msg.fallbackUsed || msg.routedModel) && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 select-none">
          {msg.fallbackUsed ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
              <ArrowRightLeft size={11} className="shrink-0" />
              <span>
                Switched to <strong>{msg.fallbackUsed.to_label || msg.fallbackUsed.to_model}</strong>
                {msg.fallbackUsed.reason ? ` · ${msg.fallbackUsed.reason}` : ''}
              </span>
            </span>
          ) : msg.routedModel?.name ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/70">
              <Sparkles size={10} className="text-emerald-500 shrink-0" />
              <span>Auto → {msg.routedModel.name}</span>
            </span>
          ) : null}
        </div>
      )}

      {/* Long-Term Memory Recall / Update Pill */}
      {msg.memoryMeta && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 select-none">
          <button
            type="button"
            onClick={() => {
              setSettingsTab?.('Memory');
              setIsSettingsOpen?.(true);
            }}
            title="Open Memory Manager"
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-violet-500/10 hover:bg-violet-500/20 text-violet-700 dark:text-violet-300 border border-violet-500/25 transition-colors cursor-pointer"
          >
            <Brain size={11} className="shrink-0" />
            <span>
              {msg.memoryMeta.action === 'updated'
                ? 'Memory updated'
                : `Recalled ${msg.memoryMeta.count || 1} ${Number(msg.memoryMeta.count || 1) === 1 ? 'memory' : 'memories'}`}
            </span>
          </button>
        </div>
      )}

      {/* Autonomous Intent Router Tool Call Status Pills */}
      {msg.toolCalls && Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0 && (
        <div className="mb-2.5 flex flex-wrap items-center gap-1.5 select-none">
          {msg.toolCalls.map((tc, tcIdx) => {
            const isRunning = tc.status === 'running';
            return (
              <span
                key={`${tc.tool}-${tcIdx}`}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                  isRunning
                    ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30'
                    : 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/70'
                }`}
              >
                {isRunning ? (
                  <Loader2 size={11} className="animate-spin shrink-0 text-sky-500" />
                ) : (
                  <Wrench size={11} className="shrink-0 text-emerald-500" />
                )}
                <span>{tc.label || tc.tool}</span>
              </span>
            );
          })}
        </div>
      )}

      {/* Real-Time Web Search Sources & Citations */}
      {msg.sources && Array.isArray(msg.sources) && msg.sources.length > 0 && (
        <div className={`mb-3 pb-2.5 border-b ${currentWallpaper ? 'border-gray-200/60 dark:border-white/10' : 'border-gray-100 dark:border-gray-800/80'}`}>
          <div className="flex items-center gap-1.5 mb-2 text-[11px] font-semibold text-gray-500 dark:text-gray-400 select-none">
            <Globe size={13} className="text-emerald-500 shrink-0" />
            <span className={currentWallpaper ? 'text-gray-600 dark:text-gray-300' : 'text-gray-600 dark:text-gray-400'}>
              Sources ({msg.sources.length})
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {msg.sources.map((src, sIdx) => {
              const domain = src.domain || (src.url ? extractDomain(src.url) : 'web');
              const title = src.title || domain;
              return (
                <a
                  key={src.url || sIdx}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`${title}\n${src.url}`}
                  className={`group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs transition-all shadow-2xs max-w-[240px] truncate select-none cursor-pointer border ${
                    currentWallpaper
                      ? 'bg-white/80 dark:bg-black/35 hover:bg-white dark:hover:bg-black/50 border-gray-200/80 dark:border-white/15 hover:border-emerald-500 dark:hover:border-emerald-400/40 text-gray-800 dark:text-gray-200 hover:text-emerald-700 dark:hover:text-white backdrop-blur-md'
                      : 'bg-gray-100/80 dark:bg-gray-800/80 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border-gray-200/70 dark:border-gray-700/80 hover:border-emerald-300 dark:hover:border-emerald-700/60 text-gray-700 dark:text-gray-200 hover:text-emerald-700 dark:hover:text-emerald-300'
                  }`}
                >
                  <img
                    src={`https://www.google.com/s2/favicons?domain=${domain}&sz=32`}
                    alt=""
                    className="w-3.5 h-3.5 rounded-xs shrink-0 object-contain"
                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                  />
                  <span className="font-medium truncate text-[11px]">{domain}</span>
                  <ExternalLink size={10} className="shrink-0 opacity-50 group-hover:opacity-100 transition-opacity ml-0.5" />
                </a>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
