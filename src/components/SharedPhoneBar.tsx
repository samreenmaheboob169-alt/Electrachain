import React, { useState } from 'react';
import { 
  Smartphone, 
  Users, 
  ShieldCheck, 
  Lock, 
  RotateCcw, 
  Volume2, 
  CheckCircle2, 
  AlertCircle,
  HelpCircle,
  UserPlus,
  ArrowRight,
  Info
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';
import { Voter, SupportedLanguage } from '../types';
import { speakText } from '../services/audio';

import { translations } from '../data/translations';

interface SharedPhoneBarProps {
  currentUser: Voter | null;
  setCurrentTab: (tab: string) => void;
  language: SupportedLanguage;
}

export const SharedPhoneBar: React.FC<SharedPhoneBarProps> = ({
  currentUser,
  setCurrentTab,
  language
}) => {
  const [isSharedModeActive, setIsSharedModeActive] = useState(false);
  const [voterCountOnThisDevice, setVoterCountOnThisDevice] = useState(0);

  const handleNextCitizen = async () => {
    // Completely invalidate server session so the next voter can enter their own ID cleanly
    await ElectraChainStore.logout();
    setVoterCountOnThisDevice(prev => prev + 1);
    setCurrentTab('vote');

    const spokenPrompt = (translations[language] || translations.en).sharedPhoneSpeech;
    speakText(spokenPrompt, language);
  };

  const handleToggleSharedMode = () => {
    setIsSharedModeActive(!isSharedModeActive);
    if (!isSharedModeActive) {
      const spokenPrompt = (translations[language] || translations.en).guideSpeech;
      speakText(spokenPrompt, language);
    }
  };

  return (
    <div className="w-full bg-gradient-to-r from-amber-50 via-white to-blue-50 dark:from-amber-950/70 dark:via-slate-900 dark:to-blue-950/70 border-b border-amber-200 dark:border-amber-500/30 px-4 py-2 text-xs transition-colors">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
        
        {/* Left explanation badge */}
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center flex-shrink-0">
            <Smartphone className="w-3.5 h-3.5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-900 dark:text-slate-100">Shared Phone Mode:</span>
              <span className="text-amber-800 dark:text-amber-300 font-semibold">
                {language === 'hi' ? 'बिना मोबाइल वाले नागरिक दूसरे के फोन से वोट दें' : 'Vote on Friend / Family / Shared Mobile'}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 hidden sm:block">
              Absolute privacy guaranteed: the phone owner cannot see your candidate selection.
            </p>
          </div>
        </div>

        {/* Right Action Buttons */}
        <div className="flex items-center gap-2">
          
          {currentUser ? (
            <button
              type="button"
              onClick={handleNextCitizen}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-sm shadow-amber-500/20 transition-all active:scale-95"
              title="Immediately wipes session and readies phone for next family member or neighbor"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear Phone for Next Voter</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCurrentTab('vote')}
              className="px-3 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold text-xs flex items-center gap-1.5 transition-all"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Enter New Voter ID</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleSharedMode}
            className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              isSharedModeActive 
                ? 'bg-emerald-50 dark:bg-emerald-500/20 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300 font-semibold' 
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            {isSharedModeActive ? '✓ Community Kiosk ON' : 'Turn On Kiosk Mode'}
          </button>
        </div>

      </div>
    </div>
  );
};
