import React, { useState, useEffect } from 'react';
import { Volume2, VolumeX, RotateCcw, Sparkles } from 'lucide-react';
import { subscribeSpeechState, stopSpeaking, speakText, ActiveSpeechState } from '../services/audio';
import { translations } from '../data/translations';
import { SupportedLanguage } from '../types';

export const VoiceAssistantBanner: React.FC = () => {
  const [speechState, setSpeechState] = useState<ActiveSpeechState>({
    isSpeaking: false,
    text: '',
    language: 'en'
  });

  useEffect(() => {
    const unsubscribe = subscribeSpeechState((state) => {
      setSpeechState(state);
    });
    return unsubscribe;
  }, []);

  if (!speechState.isSpeaking || !speechState.text) return null;

  const currentDict = translations[speechState.language] || translations.en;

  const handleStop = () => {
    stopSpeaking();
  };

  const handleReplay = () => {
    speakText(speechState.text, speechState.language);
  };

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-50 animate-bounce-short">
      <div className="bg-white/95 dark:bg-slate-900/95 border-2 border-amber-500 dark:border-amber-400 rounded-2xl p-4 shadow-xl dark:shadow-2xl backdrop-blur-md flex flex-col gap-2 glow-gold">
        
        {/* Header bar */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500"></span>
            </span>
            <span className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1">
              <Volume2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>नागरिक वाणी • Citizen Voice ({currentDict.nativeName})</span>
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleReplay}
              className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 text-xs"
              title="Repeat Speech"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleStop}
              className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs"
              title="Stop Speech"
            >
              <VolumeX className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Live speech subtitles in citizen's mother language */}
        <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-relaxed">
          "{speechState.text}"
        </p>

        {/* Audio waveform visualization */}
        <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 font-mono pt-1">
          <div className="flex items-center gap-1">
            <span className="w-1 h-3 bg-amber-500 dark:bg-amber-400 rounded-full animate-pulse" />
            <span className="w-1 h-5 bg-amber-500 dark:bg-amber-400 rounded-full animate-pulse delay-75" />
            <span className="w-1 h-2 bg-amber-500 dark:bg-amber-400 rounded-full animate-pulse delay-150" />
            <span className="w-1 h-4 bg-amber-500 dark:bg-amber-400 rounded-full animate-pulse delay-200" />
            <span className="text-amber-700 dark:text-amber-300 font-semibold ml-1">Speaking in Mother Tongue...</span>
          </div>
          <button
            type="button"
            onClick={handleStop}
            className="text-amber-700 dark:text-amber-400 hover:underline font-sans font-semibold text-[11px]"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
};
