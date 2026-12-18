import React from 'react';

export default function ComposerFooter({ hasWallpaper = false }) {
  return (
    <div
      className={`text-center text-xs mt-2 select-none tracking-tight ${
        hasWallpaper
          ? 'text-slate-700 dark:text-slate-200 drop-shadow-xs'
          : 'text-slate-500 dark:text-slate-400'
      }`}
    >
      Mika AI can make mistakes. Check important info.
    </div>
  );
}
