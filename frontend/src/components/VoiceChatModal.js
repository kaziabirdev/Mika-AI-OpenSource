import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Mic, MicOff, Volume2, Loader2, Square, Keyboard } from 'lucide-react';

export default function VoiceChatModal({
  isOpen,
  onClose,
  isSpeaking = false,
  isListening = false,
  isLoading = false,
  toggleListening = () => {},
  voiceTranscript = '',
  onStopSpeaking = () => {},
  onOpenKeyboard = () => {},
  permissionDenied = false
}) {
  // Esc key listener
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Determine current voice state
  const isThinking = Boolean(isLoading && !isSpeaking && !isListening);

  // Subtitle text based on state
  const getSubtitle = () => {
    if (permissionDenied) {
      return 'Microphone access blocked · Open browser settings';
    }
    if (isThinking) {
      return 'Thinking…';
    }
    if (isSpeaking) {
      return 'Speaking…';
    }
    if (isListening) {
      return 'Listening to you…';
    }
    return 'Tap mic to speak';
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }} 
            animate={{ opacity: 1, scale: 1 }} 
            exit={{ opacity: 0, scale: 0.95 }} 
            transition={{ duration: 0.15 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="voice-chat-dialog-title"
            className="bg-white dark:bg-[#1a1f27] rounded-2xl p-6 shadow-2xl flex flex-col items-center gap-5 w-[360px] max-w-[calc(100vw-32px)] relative border border-gray-200 dark:border-[#2a3038] text-gray-900 dark:text-[#e6edf3] select-none"
          >
            {/* Plain Close Button matching product standard */}
            <button 
              type="button"
              onClick={onClose} 
              className="absolute top-4 right-4 w-8 h-8 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-[#232a33] transition-colors cursor-pointer flex items-center justify-center select-none"
              title="Close (Esc)"
              aria-label="Close"
            >
              <X size={18} />
            </button>

            {/* Header: Title + Dynamic Subtitle */}
            <div className="text-center pt-1 px-4"> 
              <h3 id="voice-chat-dialog-title" className="text-base font-semibold text-gray-900 dark:text-[#e6edf3] leading-tight">
                Voice chat
              </h3> 
              <p className={`text-xs mt-1 leading-normal ${
                permissionDenied ? 'text-amber-700 font-medium' : 'text-gray-500 dark:text-[#8b949e] font-normal'
              }`}>
                {getSubtitle()}
              </p> 
            </div>

            {/* Interactive Mic Button with Emerald Accent & Pulsing Ring */}
            <div className="relative flex flex-col items-center justify-center my-1">
              {/* Soft Pulsing Emerald Rings when Listening */}
              {isListening && (
                <>
                  <div className="absolute -inset-3 bg-emerald-400/20 rounded-full animate-ping pointer-events-none" />
                  <div className="absolute -inset-1.5 bg-emerald-500/25 rounded-full animate-pulse pointer-events-none" />
                </>
              )}

              {/* Pulsing ring when speaking */}
              {isSpeaking && (
                <div className="absolute -inset-2 bg-emerald-400/20 rounded-full animate-pulse pointer-events-none" />
              )}

              <button
                type="button"
                onClick={toggleListening}
                disabled={permissionDenied || isThinking}
                className={`relative w-24 h-24 rounded-full flex items-center justify-center shadow-md transition-all duration-200 select-none cursor-pointer ${
                  permissionDenied
                    ? 'bg-amber-50 border border-amber-200 text-amber-600 cursor-not-allowed'
                    : isListening
                      ? 'bg-emerald-600 text-white shadow-emerald-600/30 hover:bg-emerald-700'
                      : isSpeaking
                        ? 'bg-emerald-600 text-white shadow-emerald-600/30'
                        : isThinking
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-600 cursor-wait'
                          : 'bg-gray-100 dark:bg-gray-800 hover:bg-gray-200/80 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 border border-gray-200/60 dark:border-gray-700'
                }`}
                title={permissionDenied ? 'Microphone blocked' : isListening ? 'Stop listening' : 'Start talking'}
              >
                {permissionDenied ? (
                  <MicOff size={36} className="text-amber-600" />
                ) : isThinking ? (
                  <Loader2 size={36} className="animate-spin text-emerald-600" />
                ) : isSpeaking ? (
                  <Volume2 size={36} />
                ) : (
                  /* Idle: Standard Mic in gray (NOT slashed) */
                  <Mic size={36} className={isListening ? 'text-white' : 'text-gray-600 dark:text-gray-300'} />
                )}
              </button>

              {/* Visual Audio Level: 5 responsive bars under the mic */}
              <div className="mt-3 h-5 flex items-center justify-center gap-1.5">
                {[0.6, 1.0, 0.75, 0.9, 0.5].map((factor, idx) => (
                  <motion.span
                    key={idx}
                    animate={{
                      scaleY: isListening
                        ? [0.25 * factor, 1.3 * factor, 0.35 * factor, 0.95 * factor, 0.25 * factor]
                        : isSpeaking
                          ? [0.3 * factor, 1.1 * factor, 0.3 * factor, 0.8 * factor, 0.3 * factor]
                          : 0.2,
                    }}
                    transition={{
                      repeat: Infinity,
                      duration: 0.5 + idx * 0.1,
                      ease: 'easeInOut',
                    }}
                    className={`w-1 rounded-full transition-colors ${
                      isListening || isSpeaking ? 'bg-emerald-500' : 'bg-gray-200 dark:bg-gray-700'
                    }`}
                    style={{ height: '16px', transformOrigin: 'center' }}
                  />
                ))}
              </div>

              {/* Stop button when Mika is speaking */}
              {isSpeaking && (
                <button
                  type="button"
                  onClick={onStopSpeaking}
                  className="mt-2.5 px-3 py-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-medium rounded-full flex items-center gap-1.5 transition-colors cursor-pointer select-none"
                >
                  <Square size={10} fill="currentColor" />
                  <span>Stop</span>
                </button>
              )}
            </div>

            {/* Live Transcript Space (Muted text that fills in as recognized) */}
            <div className="w-full text-center min-h-[44px] max-h-[88px] overflow-y-auto px-2 select-none flex items-center justify-center">
              {voiceTranscript ? (
                <p className="text-xs text-gray-600 dark:text-gray-300 font-normal leading-relaxed italic animate-in fade-in duration-150 line-clamp-3">
                  "{voiceTranscript}"
                </p>
              ) : (
                <span className="text-xs text-transparent select-none">...</span>
              )}
            </div>

            {/* Footer Actions: Esc to close & Keyboard fallback */}
            <div className="pt-3 border-t border-gray-100 dark:border-[#2a3038] w-full flex items-center justify-between text-[11px] text-gray-400 dark:text-[#8b949e] select-none">
              <span>Esc to close</span>
              <button
                type="button"
                onClick={onOpenKeyboard}
                className="text-gray-500 dark:text-[#8b949e] hover:text-emerald-700 dark:hover:text-emerald-400 font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Switch to typing"
              >
                <Keyboard size={13} />
                <span>Type instead</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
