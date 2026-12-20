/**
 * Audio service for ElectraChain:
 * 1. Realistic EVM (Electronic Voting Machine) confirmation beep using Web Audio API
 * 2. Multi-lingual Text-to-Speech synthesizer supporting all 12 major mother languages of India
 * 3. Reactive speech state listener for visual voice waves and native script subtitles
 */

import { SupportedLanguage } from '../types';

export interface ActiveSpeechState {
  isSpeaking: boolean;
  text: string;
  language: SupportedLanguage;
}

type SpeechListener = (state: ActiveSpeechState) => void;

let speechListeners: SpeechListener[] = [];
let cachedVoices: SpeechSynthesisVoice[] = [];

// Initialize voices as soon as available in the browser
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  const loadVoices = () => {
    cachedVoices = window.speechSynthesis.getVoices();
  };
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

export function subscribeSpeechState(listener: SpeechListener) {
  speechListeners.push(listener);
  return () => {
    speechListeners = speechListeners.filter(l => l !== listener);
  };
}

function notifySpeechState(state: ActiveSpeechState) {
  speechListeners.forEach(listener => listener(state));
}

// Synthesize authentic EVM voting machine beep sound (850Hz pure tone for 1.2 seconds)
export function playEvmBeep(): void {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(850, ctx.currentTime); // Standard Indian EVM pitch

    gain.gain.setValueAtTime(0.35, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 1.2);
  } catch (err) {
    console.warn('Audio context playback error:', err);
  }
}

// Play short tactile click / tap sound
export function playClickSound(): void {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, ctx.currentTime);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  } catch {
    // ignore
  }
}

/**
 * Maps application language code to standard BCP-47 locale tags for Indian languages
 */
export const BCP47_MAP: Record<SupportedLanguage, string[]> = {
  hi: ['hi-IN', 'hi_IN', 'hi'],
  bn: ['bn-IN', 'bn-BD', 'bn_IN', 'bn'],
  te: ['te-IN', 'te_IN', 'te'],
  mr: ['mr-IN', 'mr_IN', 'mr'],
  ta: ['ta-IN', 'ta-LK', 'ta_IN', 'ta'],
  gu: ['gu-IN', 'gu_IN', 'gu'],
  kn: ['kn-IN', 'kn_IN', 'kn'],
  ml: ['ml-IN', 'ml_IN', 'ml'],
  pa: ['pa-IN', 'pa_IN', 'pa'],
  ur: ['ur-IN', 'ur-PK', 'ur_IN', 'ur'],
  or: ['or-IN', 'or_IN', 'or', 'od-IN'],
  en: ['en-IN', 'en-US', 'en-GB']
};

/**
 * Speaks text in the chosen Indian mother language
 */
export function speakText(text: string, lang: SupportedLanguage = 'en'): void {
  if (typeof window === 'undefined' || !window.speechSynthesis) return;

  try {
    window.speechSynthesis.cancel(); // Stop any ongoing utterance

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.92; // Clear, measured pace for uneducated or elderly electors
    utterance.pitch = 1.0;

    const targetLocales = BCP47_MAP[lang] || ['en-IN', 'en-US'];
    utterance.lang = targetLocales[0];

    // Reload voices if cache was empty initially
    if (cachedVoices.length === 0) {
      cachedVoices = window.speechSynthesis.getVoices();
    }

    // Try finding exact match in installed voices
    let matchedVoice = cachedVoices.find(v => 
      targetLocales.some(loc => v.lang.toLowerCase().replace('_', '-') === loc.toLowerCase())
    );

    // Secondary heuristic: match language prefix or Indian voice names
    if (!matchedVoice) {
      const langPrefix = lang.toLowerCase();
      matchedVoice = cachedVoices.find(v => 
        v.lang.toLowerCase().startsWith(langPrefix) ||
        v.name.toLowerCase().includes(langPrefix)
      );
    }

    // Fallback: any Indian English or Indian locale voice rather than Western accent
    if (!matchedVoice && lang !== 'en') {
      matchedVoice = cachedVoices.find(v => 
        v.lang.includes('IN') || v.name.toLowerCase().includes('india') || v.name.toLowerCase().includes('hindi')
      );
    }

    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }

    utterance.onstart = () => {
      notifySpeechState({ isSpeaking: true, text, language: lang });
    };

    utterance.onend = () => {
      notifySpeechState({ isSpeaking: false, text: '', language: lang });
    };

    utterance.onerror = (e) => {
      console.warn('Speech synthesis event error:', e);
      notifySpeechState({ isSpeaking: false, text: '', language: lang });
    };

    window.speechSynthesis.speak(utterance);
    // Instant notification in case onstart takes time
    notifySpeechState({ isSpeaking: true, text, language: lang });
  } catch (err) {
    console.warn('Text-to-speech error:', err);
    notifySpeechState({ isSpeaking: false, text: '', language: lang });
  }
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    window.speechSynthesis.cancel();
    notifySpeechState({ isSpeaking: false, text: '', language: 'en' });
  }
}
