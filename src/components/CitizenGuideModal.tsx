import React, { useState } from 'react';
import { 
  HelpCircle, 
  X, 
  Volume2, 
  VolumeX, 
  Smartphone, 
  Users, 
  Vote, 
  CheckCircle2, 
  ShieldCheck, 
  Lock, 
  CreditCard,
  ArrowRight,
  Sparkles,
  PhoneCall
} from 'lucide-react';
import { speakText, stopSpeaking } from '../services/audio';
import { SupportedLanguage } from '../types';

import { translations } from '../data/translations';

interface CitizenGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: SupportedLanguage;
  onOpenSharedPhoneMode: () => void;
  onSelectLanguage?: (lang: SupportedLanguage) => void;
}

export const CitizenGuideModal: React.FC<CitizenGuideModalProps> = ({
  isOpen,
  onClose,
  language,
  onOpenSharedPhoneMode,
  onSelectLanguage
}) => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>(language);

  if (!isOpen) return null;

  const currentDict = translations[selectedLang] || translations.en;
  const audioScript = currentDict.guideSpeech;

  const handleToggleVoice = () => {
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
    } else {
      speakText(audioScript, selectedLang);
      setIsSpeaking(true);
    }
  };

  const handleLanguageChange = (newLang: SupportedLanguage) => {
    setSelectedLang(newLang);
    if (onSelectLanguage) {
      onSelectLanguage(newLang);
    }
    // Automatically speak in the newly selected mother language!
    speakText(translations[newLang].guideSpeech, newLang);
    setIsSpeaking(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-slate-950/85 backdrop-blur-md animate-fade-in">
      <div className="bg-white dark:bg-slate-900 border-2 border-amber-300 dark:border-amber-500/40 rounded-3xl max-w-2xl w-full p-6 sm:p-8 space-y-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                Simple Citizen Voting Guide
              </h2>
              <p className="text-xs text-amber-700 dark:text-amber-300 font-medium">
                {language === 'hi' ? 'सभी नागरिकों के लिए आसान गाइड • सरल भाषा में' : 'Easy Guide for All Citizens • In Simple Words'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleVoice}
              className={`p-2.5 rounded-xl border flex items-center gap-1.5 text-xs font-semibold transition-all ${
                isSpeaking 
                  ? 'bg-amber-500 text-slate-950 border-amber-400 animate-pulse' 
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
              title="Listen aloud (Text-to-Speech)"
            >
              {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
              <span className="hidden sm:inline">{isSpeaking ? 'Stop Voice' : 'Listen Aloud 🔊'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                onClose();
              }}
              className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mother Language Selector Bar */}
        <div className="bg-slate-50 dark:bg-slate-950 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-amber-800 dark:text-amber-400 flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5" />
              <span>अपनी मातृभाषा चुनें / Select Your Mother Tongue to Listen:</span>
            </span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">12 Indian Languages Supported</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(translations) as SupportedLanguage[]).map((langKey) => (
              <button
                key={langKey}
                type="button"
                onClick={() => handleLanguageChange(langKey)}
                className={`px-3 py-1.5 rounded-xl text-xs transition-all flex items-center gap-1.5 ${
                  selectedLang === langKey
                    ? 'bg-amber-500 text-slate-950 font-extrabold shadow-md shadow-amber-500/20'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800'
                }`}
              >
                <span>{translations[langKey].nativeName}</span>
                <span className="text-[10px] opacity-75 font-mono">({langKey.toUpperCase()})</span>
                {selectedLang === langKey && <span className="text-[10px] animate-pulse">🔊</span>}
              </button>
            ))}
          </div>
        </div>

        {/* Big Plain-Language Highlight */}
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/60 dark:to-indigo-950/60 border border-blue-200 dark:border-blue-500/30 rounded-2xl p-5 space-y-2">
          <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
            <span>What is this website? (यह वेबसाइट क्या करती है?)</span>
          </h3>
          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            Just like a real polling booth on election day, this system lets you cast your official vote from your house or village. 
            <strong className="text-slate-900 dark:text-white"> Nobody can change your vote, and nobody can see who you voted for.</strong>
          </p>
        </div>

        {/* 4 Simple Steps */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 font-mono">
            How to Vote in 4 Simple Steps:
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 font-bold text-sm">
                <span className="w-6 h-6 rounded-lg bg-blue-100 dark:bg-blue-500/20 flex items-center justify-center font-mono">1</span>
                <span>Enter Voter ID Number</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Take your physical Voter Card (EPIC) and type your card number (e.g., <code className="text-slate-900 dark:text-slate-200 font-semibold">IND7849102</code>).
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold text-sm">
                <span className="w-6 h-6 rounded-lg bg-amber-100 dark:bg-amber-500/20 flex items-center justify-center font-mono">2</span>
                <span>Recognize Symbol & Photo</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Look at the candidate pictures and party election symbols (like 🌅 Rising Sun, 🔥 Torch, 🌳 Tree).
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-sm">
                <span className="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center font-mono">3</span>
                <span>Press the Big Blue EVM Button</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Press the blue button next to your candidate. You will hear the familiar voting machine <strong className="text-slate-900 dark:text-white">"BEEP!"</strong> sound.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center gap-2 text-purple-700 dark:text-purple-400 font-bold text-sm">
                <span className="w-6 h-6 rounded-lg bg-purple-100 dark:bg-purple-500/20 flex items-center justify-center font-mono">4</span>
                <span>Get Your Digital Slip</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                You will receive a voting receipt slip showing your vote has been safely sealed onto the blockchain.
              </p>
            </div>

          </div>
        </div>

        {/* Crucial Section: Voting on Someone Else's Phone */}
        <div className="bg-gradient-to-r from-amber-50 via-white to-amber-50 dark:from-amber-950/40 dark:via-slate-950 dark:to-amber-950/40 border-2 border-amber-300 dark:border-amber-500/40 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-sm sm:text-base">
            <Smartphone className="w-5 h-5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
            <span>Don't Have a Smartphone? (यदि आपके पास मोबाइल नहीं है?)</span>
          </div>

          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            You can vote using <strong className="text-slate-900 dark:text-white">any smartphone</strong> — belonging to your child, spouse, neighbor, or a Common Service Center (CSC / Panchayat Sahayak):
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-slate-700 dark:text-slate-300 pt-1">
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-2 shadow-sm">
              <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span><strong className="text-slate-900 dark:text-white">100% Secret:</strong> The phone owner cannot see your vote.</span>
            </div>
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-2 shadow-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span><strong className="text-slate-900 dark:text-white">Auto-Logout:</strong> Leaves zero trace on their phone.</span>
            </div>
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-2 shadow-sm">
              <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span><strong className="text-slate-900 dark:text-white">Unlimited Voters:</strong> Multiple people can vote one by one.</span>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                onClose();
                onOpenSharedPhoneMode();
              }}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 transition-all"
            >
              <Smartphone className="w-4 h-4" />
              <span>Open Shared Phone / Community Voting Mode</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Footer Close */}
        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              onClose();
            }}
            className="px-6 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold text-xs transition-colors"
          >
            I Understand! Take Me to the App
          </button>
        </div>

      </div>
    </div>
  );
};
