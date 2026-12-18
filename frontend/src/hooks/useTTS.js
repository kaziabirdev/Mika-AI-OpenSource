import { useState, useRef, useEffect, useCallback } from 'react';
import { API_BASE_URL } from '../utils/apiConfig';

/**
 * Strips Markdown formatting, HTML/XML tags, links, and code blocks from text
 * so that Text-to-Speech (TTS) only speaks natural, conversational prose.
 *
 * @param {string} rawText
 * @returns {string} Clean conversational speech text
 */
export function cleanTextForSpeech(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';

  let cleaned = rawText;

  // 1. Strip Mika system status and stream markers (e.g. <!--MIKA_STREAM_START-->)
  cleaned = cleaned.replace(/<!--[\s\S]*?-->/g, '');

  // 2. Completely remove fenced multi-line code blocks (```language ... ```)
  cleaned = cleaned.replace(/```[\s\S]*?```/g, ' ');

  // 3. Convert inline code (`variable`) into plain words
  cleaned = cleaned.replace(/`([^`]+)`/g, '$1');

  // 4. Remove Markdown images ![alt](url)
  cleaned = cleaned.replace(/!\[([^\]]*)\]\([^)]*\)/g, '');

  // 5. Convert Markdown links [label](url) to just the label text
  cleaned = cleaned.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

  // 6. Strip HTML / JSX tags
  cleaned = cleaned.replace(/<[^>]+>/g, '');

  // 7. Remove Markdown headings (# Heading, ## Subheading)
  cleaned = cleaned.replace(/^#{1,6}\s+/gm, '');

  // 8. Remove bold, italic, and strikethrough formatting
  cleaned = cleaned.replace(/(\*\*|__)(.*?)\1/g, '$2');
  cleaned = cleaned.replace(/(\*|_)(.*?)\1/g, '$2');
  cleaned = cleaned.replace(/~~(.*?)~~/g, '$1');

  // 9. Remove blockquote markers (> quote)
  cleaned = cleaned.replace(/^\s*>\s+/gm, '');

  // 10. Remove bullet point list prefixes and numbered list digits
  cleaned = cleaned.replace(/^\s*[-*+]\s+/gm, '');
  cleaned = cleaned.replace(/^\s*\d+\.\s+/gm, '');

  // 11. Remove horizontal rules (---, ***, ___)
  cleaned = cleaned.replace(/^[-*_]{3,}\s*$/gm, '');

  // 12. Normalize whitespace and replace multiple linebreaks with speech pauses
  cleaned = cleaned.replace(/\n+/g, '. ');
  cleaned = cleaned.replace(/\.{2,}/g, '.');
  cleaned = cleaned.replace(/\s+/g, ' ').trim();

  // If text consisted solely of code blocks and is now empty:
  if (!cleaned || cleaned.replace(/[.\s]/g, '').length === 0) {
    return 'Here is the response code you requested.';
  }

  return cleaned;
}

/**
 * Dedicated custom hook for Web Speech Synthesis (TTS).
 * Respects user preferences configured in Settings > VoiceTab (voiceURI, speed, pitch).
 */
export function useTTS() {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState(null);
  const [availableVoices, setAvailableVoices] = useState([]);
  const [neuralVoices, setNeuralVoices] = useState({ offline_voices: [], online_voices: [] });
  const activeUtteranceRef = useRef(null);
  const activeAudioRef = useRef(null);

  // Load browser synthesizer voices + backend neural voice catalog
  useEffect(() => {
    let retryTimer = null;
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      const loadVoices = () => {
        try {
          const voices = window.speechSynthesis.getVoices() || [];
          setAvailableVoices(voices);
        } catch (e) {
          console.warn("TTS getVoices notice:", e);
        }
      };

      loadVoices();
      window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
      retryTimer = setTimeout(loadVoices, 350);

      fetch(`${API_BASE_URL}/api/tts/voices`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) {
            setNeuralVoices({
              offline_voices: Array.isArray(data.offline_voices) ? data.offline_voices : [],
              online_voices: Array.isArray(data.online_voices) ? data.online_voices : [],
            });
          }
        })
        .catch(() => {});

      return () => {
        if (retryTimer) clearTimeout(retryTimer);
        window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
      };
    }
  }, []);

  // Stop currently playing speech synthesis or audio
  const stop = useCallback(() => {
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.src = '';
      } catch (e) {}
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
    }
    activeUtteranceRef.current = null;
    setIsSpeaking(false);
    setSpeakingMessageId(null);
  }, []);

  // Speak cleaned text
  const speak = useCallback(async (text, messageId = null) => {
    if (typeof window === 'undefined') return;

    // Immediately cancel any previous or ongoing speech
    stop();

    const textToSpeak = cleanTextForSpeech(text);
    if (!textToSpeak) return;

    const speed = parseFloat(localStorage.getItem('mika_voice_speed') || '1.0');
    const pitch = parseFloat(localStorage.getItem('mika_voice_pitch') || '1.0');
    const voiceUri = localStorage.getItem('mika_voice_uri') || '';

    // 1. Backend Neural Voice (Kokoro offline or Edge-TTS online)
    if (voiceUri.startsWith('kokoro:') || voiceUri.startsWith('edge:')) {
      try {
        setIsSpeaking(true);
        setSpeakingMessageId(messageId);
        const res = await fetch(`${API_BASE_URL}/api/tts/speak`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: textToSpeak,
            voice: voiceUri,
            rate: !isNaN(speed) ? speed : 1.0,
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Neural TTS failed (${res.status})`);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        activeAudioRef.current = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          activeAudioRef.current = null;
          setIsSpeaking(false);
          setSpeakingMessageId(null);
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          activeAudioRef.current = null;
          setIsSpeaking(false);
          setSpeakingMessageId(null);
        };
        await audio.play();
        return;
      } catch (err) {
        window.dispatchEvent(new CustomEvent('mika_toast', {
          detail: { message: err.message || 'Neural voice unavailable; falling back to system voice.', type: 'error' }
        }));
        setIsSpeaking(false);
        setSpeakingMessageId(null);
      }
    }

    // 2. Browser Web Speech Synthesis
    if (!window.speechSynthesis) return;

    const voices = (window.speechSynthesis.getVoices() || availableVoices);
    if (!voices || voices.length === 0) {
      window.dispatchEvent(new CustomEvent('mika_toast', {
        detail: { message: 'No system browser voices found. Pick a Neural voice in Settings > Voice & Speech.', type: 'error' }
      }));
    }

    try {
      const utterance = new SpeechSynthesisUtterance(textToSpeak);
      activeUtteranceRef.current = utterance;

      if (!isNaN(speed)) utterance.rate = Math.max(0.2, Math.min(2.0, speed));
      if (!isNaN(pitch)) utterance.pitch = Math.max(0.2, Math.min(2.0, pitch));

      if (voiceUri && voices && voices.length > 0) {
        const match = voices.find(v => v.voiceURI === voiceUri || v.name === voiceUri);
        if (match) utterance.voice = match;
      }

      utterance.onstart = () => {
        setIsSpeaking(true);
        setSpeakingMessageId(messageId);
      };

      utterance.onend = () => {
        setIsSpeaking(false);
        setSpeakingMessageId(null);
        activeUtteranceRef.current = null;
      };

      utterance.onerror = (e) => {
        if (e.error !== 'interrupted' && e.error !== 'canceled') {
          console.warn("TTS utterance notice:", e.error);
        }
        setIsSpeaking(false);
        setSpeakingMessageId(null);
        activeUtteranceRef.current = null;
      };

      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.error("Failed to execute TTS speak:", err);
      setIsSpeaking(false);
      setSpeakingMessageId(null);
    }
  }, [availableVoices, stop]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        try {
          window.speechSynthesis.cancel();
        } catch (e) {}
      }
    };
  }, []);

  return {
    isSpeaking,
    speakingMessageId,
    availableVoices,
    neuralVoices,
    speak,
    stop,
    cleanTextForSpeech
  };
}

export default useTTS;
