import { useState, useRef, useEffect, useCallback } from 'react';

export function useVoiceDictation({ tts, triggerToast, handleSendRef }) {
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [voicePermissionDenied, setVoicePermissionDenied] = useState(false);
  const recognitionRef = useRef(null);

  const [autoReadAloudEnabled, setAutoReadAloudEnabled] = useState(() => {
    try {
      return (
        localStorage.getItem('mika_auto_read_aloud') === 'true' ||
        localStorage.getItem('mika_voice_mode') === 'true' ||
        localStorage.getItem('mika_voice_mode_active') === 'true'
      );
    } catch {
      return false;
    }
  });

  const toggleAutoReadAloud = useCallback((forceVal) => {
    setAutoReadAloudEnabled(prev => {
      const nextVal = typeof forceVal === 'boolean' ? forceVal : !prev;
      try {
        localStorage.setItem('mika_auto_read_aloud', String(nextVal));
        localStorage.setItem('mika_voice_mode', String(nextVal));
        localStorage.setItem('mika_voice_mode_active', String(nextVal));
      } catch (e) {}
      if (!nextVal) {
        tts.stop();
      }
      triggerToast(nextVal ? "Auto-read enabled: AI will read responses" : "Auto-read disabled", {
        type: nextVal ? 'emerald' : 'settings',
        icon: nextVal ? 'volume_up' : 'volume_off',
        iconColor: nextVal ? 'text-emerald-400' : 'text-gray-400'
      });
      return nextVal;
    });
  }, [tts, triggerToast]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch (e) {}
      }
      setIsListening(false);
    } else {
      setVoiceTranscript("");
      setVoicePermissionDenied(false);
      tts.stop();
      try {
        if (recognitionRef.current) recognitionRef.current.start();
        setIsListening(true);
      } catch (e) {
        setIsListening(false);
      }
    }
  }, [isListening, tts]);

  const closeVoiceMode = useCallback(() => {
    setIsVoiceOpen(false);
    tts.stop();
    setIsListening(false);
  }, [tts]);

  useEffect(() => {
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = false;
      recognitionRef.current.interimResults = true;
      recognitionRef.current.lang = 'en-US';
      recognitionRef.current.onresult = (event) => {
        let interimText = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalText += event.results[i][0].transcript;
          } else {
            interimText += event.results[i][0].transcript;
          }
        }
        const text = finalText || interimText;
        if (text) {
          setVoiceTranscript(text);
        }
        if (finalText && handleSendRef.current) {
          handleSendRef.current(finalText, true);
        }
      };
      recognitionRef.current.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoicePermissionDenied(true);
        }
        setIsListening(false);
      };
      recognitionRef.current.onend = () => setIsListening(false);
    }
  }, [handleSendRef]);

  return {
    isVoiceOpen,
    setIsVoiceOpen,
    isListening,
    voiceTranscript,
    setVoiceTranscript,
    voicePermissionDenied,
    autoReadAloudEnabled,
    toggleAutoReadAloud,
    toggleListening,
    closeVoiceMode
  };
}
