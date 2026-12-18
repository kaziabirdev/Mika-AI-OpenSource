import React from 'react';

export const FeatureCard = ({
  icon: Icon,
  label,
  desc,
  onClick,
  hasWallpaper,
  isDark,
  isActive = false,
  iconTint = 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
}) => (
  <button 
    type="button"
    onClick={onClick} 
    aria-pressed={isActive}
    className={`flex flex-col items-start justify-between p-4 rounded-xl h-full min-h-[112px] w-full text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 select-none ${
      isActive
        ? 'bg-emerald-50/75 dark:bg-emerald-950/35 border border-emerald-500/70 dark:border-emerald-400/60 ring-2 ring-emerald-500/25 shadow-sm'
        : hasWallpaper
        ? 'bg-white/80 dark:bg-black/40 hover:bg-white/95 dark:hover:bg-white/15 border border-gray-200/80 dark:border-white/15 hover:border-slate-300 dark:hover:border-slate-700 text-gray-900 dark:text-white backdrop-blur-lg shadow-md'
        : (isDark
            ? 'bg-[#111827]/90 hover:bg-[#162032] border border-slate-800 hover:border-slate-700 text-white shadow-sm'
            : 'bg-white dark:bg-[#161b22] border border-slate-200/85 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/60 dark:hover:bg-[#1c2128] text-slate-900 dark:text-[#e6edf3] shadow-2xs')
    }`}
  >
    <div className={`p-2 rounded-lg transition-colors ${iconTint}`}>
      <Icon size={18} />
    </div>
    <div className="mt-3 w-full">
      <div className={`text-[13px] font-semibold transition-colors leading-snug ${
        hasWallpaper
          ? 'text-gray-900 dark:text-white'
          : (isDark ? 'text-white' : 'text-slate-900 dark:text-[#e6edf3]')
      }`}>
        {label}
      </div>
      {desc && (
        <div className={`text-xs font-normal mt-0.5 leading-snug ${
          hasWallpaper
            ? 'text-slate-600 dark:text-slate-300'
            : (isDark ? 'text-slate-300' : 'text-slate-600 dark:text-slate-400')
        }`}>
          {desc}
        </div>
      )}
    </div>
  </button>
);

export default FeatureCard;
