import { useState, useRef, useEffect, useMemo, useCallback } from 'react';

/**
 * Custom hook for Web Speech API (Voice-to-Text dictation).
 *
 * @param {Object} params
 * @param {string} params.input - Current input text
 * @param {Function} params.setInput - State setter for input text
 * @param {boolean} [params.isVoiceOpen] - If voice modal is open, stops dictation
 * @returns {{
 *   isSpeechSupported: boolean,
 *   isDictating: boolean,
 *   toggleDictation: Function,
 *   stopDictation: Function
 * }}
 */
export default function useSpeechRecognition({ input, setInput, isVoiceOpen = false }) {
  const [isDictating, setIsDictating] = useState(false);
  const recognitionRef = useRef(null);
  const isDictatingRef = useRef(false);
  const textBeforeSpeechRef = useRef('');

  // Check if browser supports Web Speech API
  const isSpeechSupported = useMemo(() => {
    return typeof window !== 'undefined' && Boolean(
      window.SpeechRecognition || window.webkitSpeechRecognition
    );
  }, []);

  // Cleanup speech recognition on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch (e) {}
      }
    };
  }, []);

  // Stop dictation helper
  const stopDictation = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    }
    setIsDictating(false);
    isDictatingRef.current = false;
  }, []);

  // Stop dictation if voice modal is opened
  useEffect(() => {
    if (isVoiceOpen && isDictatingRef.current) {
      stopDictation();
    }
  }, [isVoiceOpen, stopDictation]);

  const toggleDictation = useCallback(() => {
    if (!isSpeechSupported) {
      alert('Speech recognition is not supported in this browser. Please use Google Chrome, Microsoft Edge, or Safari.');
      return;
    }

    if (isDictatingRef.current) {
      stopDictation();
      return;
    }

    try {
      if (window.speechSynthesis && window.speechSynthesis.speaking) {
        window.speechSynthesis.cancel();
      }
    } catch (e) {}

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;

    recognition.continuous = false;
    recognition.interimResults = true;
    try {
      recognition.lang = localStorage.getItem('mika_language') || 'en-US';
    } catch (e) {
      recognition.lang = 'en-US';
    }

    textBeforeSpeechRef.current = input || '';

    recognition.onstart = () => {
      setIsDictating(true);
      isDictatingRef.current = true;
    };

    recognition.onresult = (event) => {
      let interim = '';
      let final = '';

      for (let i = 0; i < event.results.length; ++i) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          final += transcript;
        } else {
          interim += transcript;
        }
      }

      const speechText = (final + (final && interim ? ' ' : '') + interim).trimStart();
      const base = textBeforeSpeechRef.current;

      if (speechText) {
        if (base && base.trim()) {
          const needsSpace = !base.endsWith(' ') && !speechText.startsWith(' ');
          setInput(base + (needsSpace ? ' ' : '') + speechText);
        } else {
          setInput(speechText);
        }
      }
    };

    recognition.onerror = (event) => {
      console.warn('Speech recognition error:', event.error);
      setIsDictating(false);
      isDictatingRef.current = false;
    };

    recognition.onend = () => {
      setIsDictating(false);
      isDictatingRef.current = false;
    };

    try {
      recognition.start();
    } catch (err) {
      console.warn('Speech recognition start failed:', err);
      setIsDictating(false);
      isDictatingRef.current = false;
    }
  }, [input, isSpeechSupported, setInput, stopDictation]);

  return {
    isSpeechSupported,
    isDictating,
    toggleDictation,
    stopDictation
  };
}
