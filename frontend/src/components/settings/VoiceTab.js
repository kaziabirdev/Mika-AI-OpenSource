import React, { useState, useEffect } from 'react';
import { Volume2 } from 'lucide-react';
import { API_BASE_URL } from '../../utils/apiConfig';
import MikaSelect from '../common/MikaSelect';

export default function VoiceTab({
  t,
  voiceUri,
  setVoiceUri,
  availableVoices = [],
  voiceSpeed = 1.0,
  setVoiceSpeed,
  voicePitch = 1.0,
  setVoicePitch,
  handleTestVoice,
  isTestingVoice = false,
  speechAutoSend = true,
  setSpeechAutoSend
}) {
  const [neuralVoices, setNeuralVoices] = useState({ offline_voices: [], online_voices: [] });
  const isOnline = typeof window !== 'undefined' ? localStorage.getItem('mika_internet_enabled') !== 'false' : true;

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}/api/tts/voices`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setNeuralVoices({
          offline_voices: Array.isArray(data.offline_voices) ? data.offline_voices : [],
          online_voices: Array.isArray(data.online_voices) ? data.online_voices : [],
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="space-y-6">
      {/* Voice Output */}
      <div className="space-y-4">
        <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider">
          {t('settings.voice.accent_and_voice', 'VOICE OUTPUT')}
        </label>

        {/* Voice Selection */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-gray-700 dark:text-gray-300">Synthesizer Voice</span>
          </div>
          <MikaSelect
            value={voiceUri}
            onChange={(val) => {
              setVoiceUri(val);
              try {
                localStorage.setItem('mika_voice_uri', val);
              } catch (err) {}
            }}
            groups={[
              { label: null, options: [{ value: '', label: 'Default System Voice' }] },
              ...(neuralVoices.offline_voices.length > 0
                ? [{
                    label: 'Mika Neural (Offline)',
                    options: neuralVoices.offline_voices.map((v) => ({
                      value: v.id,
                      label: `${v.name}${v.installed ? '' : ' (Install in Advanced)'}`,
                    })),
                  }]
                : []),
              ...(isOnline && neuralVoices.online_voices.length > 0
                ? [{
                    label: 'Natural Voices (Online · Free)',
                    options: neuralVoices.online_voices.map((v) => ({
                      value: v.id,
                      label: `${v.name} · ${v.lang}`,
                    })),
                  }]
                : []),
              ...(availableVoices.length > 0
                ? [{
                    label: 'System Browser Voices',
                    options: availableVoices.map((v) => ({
                      value: v.voiceURI || v.name,
                      label: `${v.name} (${v.lang}) ${v.default ? '· Recommended' : ''}`,
                    })),
                  }]
                : []),
            ]}
          />
        </div>

        {/* Speech Rate & Pitch - merged borderless row of 2 sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{t('settings.voice.speaking_rate', 'Speech Rate')}</span>
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">{typeof voiceSpeed === 'number' ? voiceSpeed.toFixed(2) : voiceSpeed}x</span>
            </div>
            <input 
              type="range"
              min="0.75"
              max="1.5"
              step="0.05"
              value={voiceSpeed}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setVoiceSpeed(val);
                try {
                  localStorage.setItem('mika_voice_speed', String(val));
                } catch (err) {}
              }}
              className="w-full accent-emerald-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-gray-400 mt-1">
              <span>0.75x</span>
              <span>1.0x</span>
              <span>1.5x</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{t('settings.voice.voice_pitch', 'Voice Pitch')}</span>
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">{typeof voicePitch === 'number' ? voicePitch.toFixed(2) : voicePitch}</span>
            </div>
            <input 
              type="range"
              min="0.8"
              max="1.3"
              step="0.05"
              value={voicePitch}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setVoicePitch(val);
                try {
                  localStorage.setItem('mika_voice_pitch', String(val));
                } catch (err) {}
              }}
              className="w-full accent-emerald-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-gray-400 mt-1">
              <span>0.8</span>
              <span>1.0</span>
              <span>1.3</span>
            </div>
          </div>
        </div>

        {/* Test Voice Button */}
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={handleTestVoice}
            disabled={isTestingVoice}
            className="px-3.5 py-1.5 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 border border-gray-200 dark:border-gray-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Volume2 size={13} className={isTestingVoice ? "animate-pulse text-emerald-600" : ""} />
            {isTestingVoice ? "Speaking..." : t('settings.voice.test_voice', 'Test Voice')}
          </button>
        </div>
      </div>

      {/* Speech Input */}
      <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
        <label className="block text-xs font-bold text-gray-500 dark:text-[#8b949e] uppercase tracking-wider mb-2">
          {t('settings.voice.speech_autosend', 'SPEECH INPUT')}
        </label>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-gray-800 dark:text-gray-200">{t('settings.voice.speech_autosend', 'Auto-send on Speech Pause')}</p>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {t('settings.voice.speech_autosend_desc', 'Automatically send your message when voice pause or silence is detected.')}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={speechAutoSend}
            onClick={() => {
              const next = !speechAutoSend;
              setSpeechAutoSend(next);
              try {
                localStorage.setItem('mika_speech_autosend', String(next));
              } catch (err) {}
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              speechAutoSend ? 'bg-emerald-600' : 'bg-gray-300 dark:bg-gray-700'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                speechAutoSend ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
}
