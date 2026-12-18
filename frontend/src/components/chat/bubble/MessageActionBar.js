import React from 'react';
import {
  RotateCcw,
  Check,
  Copy,
  Globe,
  Volume2,
  Square
} from 'lucide-react';

export default function MessageActionBar({
  msg,
  index,
  textToCopy,
  currentWallpaper = '',
  isLoading = false,
  copiedMessageIndex,
  copyMessageText,
  regenerateResponse,
  isThisMessageSpeaking = false,
  handleReadAloud
}) {
  return (
    <div className={`flex items-center gap-2.5 mt-1.5 ml-1 text-xs transition-opacity ${
      isThisMessageSpeaking ? 'opacity-100' : 'opacity-0 group-hover/msg:opacity-100'
    } ${currentWallpaper ? 'text-gray-500 dark:text-gray-300' : 'text-gray-400 dark:text-gray-500'}`}>
      <button
        type="button"
        onClick={() => copyMessageText && copyMessageText(textToCopy, index)}
        className={`inline-flex items-center gap-1 text-xs transition-colors cursor-pointer ${
          currentWallpaper ? 'text-gray-500 dark:text-gray-300 hover:text-gray-800 dark:hover:text-white' : 'text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
        }`}
        title="Copy message to clipboard"
      >
        {copiedMessageIndex === index ? (
          <>
            <Check size={12} className="text-emerald-500" />
            <span className="text-emerald-500 font-medium">Copied</span>
          </>
        ) : (
          <>
            <Copy size={12} />
            <span>Copy</span>
          </>
        )}
      </button>
      <button
        type="button"
        onClick={() => regenerateResponse && regenerateResponse(index)}
        disabled={isLoading}
        className={`inline-flex items-center gap-1 text-xs transition-colors cursor-pointer ${
          currentWallpaper ? 'text-gray-500 dark:text-gray-300 hover:text-gray-800 dark:hover:text-white' : 'text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
        } ${isLoading ? 'opacity-40 cursor-not-allowed' : ''}`}
        title="Regenerate this response"
      >
        <RotateCcw size={12} />
        <span>Regenerate</span>
      </button>
      <button
        type="button"
        onClick={handleReadAloud}
        className={`inline-flex items-center gap-1 text-xs transition-colors cursor-pointer ${
          isThisMessageSpeaking
            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
            : (currentWallpaper ? 'text-gray-500 dark:text-gray-300 hover:text-gray-800 dark:hover:text-white' : 'text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300')
        }`}
        title={isThisMessageSpeaking ? "Stop reading aloud" : "Read response aloud"}
      >
        {isThisMessageSpeaking ? (
          <>
            <Square size={10} className="fill-current text-rose-500 dark:text-rose-400" />
            <span>Stop</span>
          </>
        ) : (
          <>
            <Volume2 size={12} />
            <span>Read aloud</span>
          </>
        )}
      </button>
      <span className={currentWallpaper ? 'text-gray-400 dark:text-gray-500' : 'text-gray-300 dark:text-gray-600'}>·</span>
      <span className={`text-xs select-none ${currentWallpaper ? 'text-gray-600 dark:text-gray-300' : 'text-gray-400 dark:text-gray-500'}`}>
        {msg.modelUsed || msg.model || 'Phi-4'}
      </span>
      {msg.webSearch && (
        <>
          <span className={currentWallpaper ? 'text-gray-400 dark:text-gray-500' : 'text-gray-300 dark:text-gray-600'}>·</span>
          <span className={`inline-flex items-center gap-1 text-[11px] px-1.5 py-0.2 rounded font-medium select-none ${
            currentWallpaper 
              ? 'text-sky-800 dark:text-sky-300 bg-sky-100/80 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-400/30' 
              : 'text-sky-700 bg-sky-50 border border-sky-200/70'
          }`} title="Real-time web search results synthesized">
            <Globe size={10} className={currentWallpaper ? "text-sky-600 dark:text-sky-300" : "text-sky-600"} />
            Web Search
          </span>
        </>
      )}
    </div>
  );
}
