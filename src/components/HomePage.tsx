import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Vote, 
  KeyRound, 
  Lock, 
  Fingerprint, 
  Blocks, 
  Search, 
  CheckCircle2, 
  ArrowRight, 
  Cpu, 
  EyeOff, 
  FileCheck2, 
  Sparkles, 
  Users, 
  Clock, 
  AlertCircle, 
  Building2, 
  ChevronRight, 
  ShieldAlert, 
  Coins,
  Smartphone,
  Volume2,
  HelpCircle
} from 'lucide-react';
import { ElectraChainStore, findMatchingElectionForUser } from '../services/store';
import { Voter, Election, SupportedLanguage } from '../types';
import { translations } from '../data/translations';

interface HomePageProps {
  setCurrentTab: (tab: string) => void;
  currentUser: Voter | null;
  language: SupportedLanguage;
  onOpenCitizenGuide?: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({ 
  setCurrentTab, 
  currentUser, 
  language,
  onOpenCitizenGuide 
}) => {
  const t = translations[language] || translations.en;
  const elections = ElectraChainStore.getElections();
  const blocks = ElectraChainStore.getBlocks();
  const ledgerStats = ElectraChainStore.getLedgerStats();

  const activeElection = findMatchingElectionForUser(elections, currentUser);

  // Countdown timer calculation for active election
  const [timeLeft, setTimeLeft] = useState<{ days: number; hours: number; minutes: number; seconds: number }>({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0
  });

  const activeElectionEndDate = activeElection?.endDate;

  useEffect(() => {
    if (!activeElectionEndDate) return;

    const calculateTime = () => {
      const end = new Date(activeElectionEndDate).getTime();
      const now = Date.now();
      const diff = Math.max(0, end - now);

      setTimeLeft({
        days: Math.floor(diff / (1000 * 60 * 60 * 24)),
        hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
        minutes: Math.floor((diff / 1000 / 60) % 60),
        seconds: Math.floor((diff / 1000) % 60)
      });
    };

    calculateTime();
    const interval = setInterval(calculateTime, 1000);
    return () => clearInterval(interval);
  }, [activeElectionEndDate]);

  const totalVotesAcrossAll = ledgerStats.totalBallotsMined;

  return (
    <div className="space-y-16 py-6 pb-20">
      
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-white via-blue-50/70 to-amber-50/40 dark:from-slate-900 dark:via-blue-950/70 dark:to-slate-900 border border-slate-200 dark:border-slate-800 p-8 sm:p-12 lg:p-16 shadow-sm dark:shadow-2xl">
        {/* Subtle decorative glow */}
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-blue-500/10 dark:bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-amber-400/10 dark:bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-4xl space-y-6">
          
          {/* Tagline Badge */}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-400/25 text-blue-800 dark:text-blue-300 text-xs font-medium">
            <span className="flex h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400 animate-pulse" />
            <span>For Citizens of India (18+) • Presidential, Lok Sabha, Rajya Sabha, Vidhan Sabha &amp; Panchayat Elections</span>
          </div>

          {/* Headline */}
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
            Decentralized, Secure &{' '}
            <span className="bg-gradient-to-r from-blue-700 via-indigo-700 to-amber-600 dark:from-blue-400 dark:via-indigo-300 dark:to-amber-300 bg-clip-text text-transparent">
              Verifiable Indian Voting
            </span>
          </h1>

          {/* Subtitle */}
          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl font-normal dark:font-light">
            Built exclusively for <strong className="font-semibold text-slate-900 dark:text-white">Citizens of India</strong> with pre-loaded official candidates across Lok Sabha, Rajya Sabha, Presidential, Vidhan Sabha, Vidhan Parishad, Zila Panchayat, Panchayat, and Gram Panchayat elections — protecting{' '}
            <strong className="font-semibold text-slate-900 dark:text-white">ballot secrecy</strong> on a{' '}
            <strong className="font-semibold text-slate-900 dark:text-white">tamper-evident Merkle blockchain</strong>.
          </p>

          {/* CTA Buttons */}
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              onClick={() => setCurrentTab('vote')}
              className="flex items-center gap-2.5 px-6 py-3 rounded-xl bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 text-white font-semibold text-sm shadow-md shadow-blue-700/20 hover:from-blue-600 hover:to-indigo-600 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <Vote className="w-4 h-4 text-amber-300" />
              <span>Cast Your Vote</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => setCurrentTab('verify-voter')}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-medium text-sm shadow-xs transition-all"
            >
              <Fingerprint className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>Verify Voter ID</span>
            </button>

            <button
              onClick={() => onOpenCitizenGuide && onOpenCitizenGuide()}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-50 dark:bg-amber-500/20 hover:bg-amber-100 dark:hover:bg-amber-500/30 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-300 font-bold text-sm transition-all"
            >
              <Volume2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Easy Citizen Guide (नागरिक सहायता) 🔊</span>
            </button>

            <button
              onClick={() => setCurrentTab('explorer')}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white/90 dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 font-medium text-sm transition-all"
            >
              <Blocks className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Block Explorer</span>
            </button>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-8 border-t border-slate-200 dark:border-slate-800/80">
            <div>
              <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white font-mono">100%</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">Cryptographic Secrecy</p>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-extrabold text-blue-700 dark:text-blue-400 font-mono">#{blocks.length - 1}</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">Blocks Mined</p>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-extrabold text-amber-700 dark:text-amber-400 font-mono">{totalVotesAcrossAll.toLocaleString()}</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">Total Ballots Cast</p>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-extrabold text-emerald-700 dark:text-emerald-400 font-mono">0</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">Duplicate Votes Allowed</p>
            </div>
          </div>

        </div>
      </section>

      {/* Plain Language Citizen Explanation Section (Educated & Uneducated Friendly) */}
      <section className="bg-gradient-to-r from-white via-amber-50/50 to-white dark:from-slate-900 dark:via-amber-950/20 dark:to-slate-900 rounded-3xl border-2 border-amber-300 dark:border-amber-500/30 p-6 sm:p-8 space-y-6 shadow-sm dark:shadow-xl">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center font-bold">
              ℹ️
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                How It Works in Simple Words (नागरिकों के लिए सरल भाषा में)
              </h2>
              <p className="text-xs text-amber-800 dark:text-amber-300 font-medium">
                No technical computer knowledge needed • Designed for every voter
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenCitizenGuide && onOpenCitizenGuide()}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-sm shadow-amber-500/20 transition-all"
          >
            <Volume2 className="w-4 h-4" />
            <span>Open Voice Assistant Guide 🔊</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          
          {/* Card 1: What is this? */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 font-bold text-sm">
              <Vote className="w-5 h-5 flex-shrink-0" />
              <span>1. What is this website?</span>
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-xs">
              It is an <strong className="text-slate-900 dark:text-white">Electronic Voting Machine (EVM) on your screen</strong>. You can cast your vote without traveling or standing in hot queues on election day.
            </p>
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
              ✓ Fast, free, and approved for remote balloting.
            </p>
          </div>

          {/* Card 2: Don't have a phone? */}
          <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-slate-950 border-2 border-amber-300 dark:border-amber-500/30 space-y-2.5">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-400 font-bold text-sm">
              <Smartphone className="w-5 h-5 flex-shrink-0" />
              <span>2. Don't have your own phone?</span>
            </div>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-xs">
              <strong className="text-slate-900 dark:text-white">You can vote on anyone's mobile phone</strong> (family, neighbor, or Gram Panchayat helper). The phone owner <strong className="text-slate-900 dark:text-white">can NEVER see</strong> who you voted for!
            </p>
            <p className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">
              ✓ Device auto-wipes session after voting for privacy.
            </p>
          </div>

          {/* Card 3: Can't read English? */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-sm">
              <Volume2 className="w-5 h-5 flex-shrink-0" />
              <span>3. Need Voice / Picture help?</span>
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-xs">
              Every candidate has a <strong className="text-slate-900 dark:text-white">big photograph and recognizable symbol</strong> (Sun, Torch, Tree). Tap the <strong className="text-slate-900 dark:text-white">Speaker 🔊</strong> button next to any candidate to hear their name read aloud!
            </p>
            <p className="text-[11px] text-blue-700 dark:text-blue-300 font-medium">
              ✓ Audible EVM Beep confirms vote submission.
            </p>
          </div>

        </div>
      </section>

      {/* Live Active Election Spotlight with Countdown */}
      {activeElection && (
        <section className="bg-gradient-to-r from-blue-50 via-white to-indigo-50 dark:from-blue-950/40 dark:via-slate-900 dark:to-indigo-950/40 rounded-2xl border border-blue-200 dark:border-blue-500/20 p-6 sm:p-8 shadow-sm dark:shadow-xl">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            
            <div className="space-y-2 max-w-xl">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-ping" />
                <span>Live Active Election</span>
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                {activeElection.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Constituency: <span className="text-slate-900 dark:text-slate-200 font-medium">{activeElection.constituency}</span>
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Voter Participation: <span className="text-amber-700 dark:text-amber-400 font-mono font-bold">
                  {(() => {
                    const hasRealEligible = (activeElection.registeredEligibleVoters ?? 0) > 0;
                    const eligibleCount = hasRealEligible
                      ? Number(activeElection.registeredEligibleVoters)
                      : Number(activeElection.totalEligibleVoters || 0);
                    const votedCount = hasRealEligible && activeElection.uniqueVotersVoted !== undefined
                      ? Number(activeElection.uniqueVotersVoted)
                      : Number(activeElection.confirmedBallots ?? activeElection.totalVotesCast ?? 0);
                    const pct = eligibleCount > 0 ? Math.min(100, (votedCount / eligibleCount) * 100) : 0;
                    return `${pct.toFixed(1)}%`;
                  })()}
                </span> ({(activeElection.confirmedBallots ?? activeElection.totalVotesCast).toLocaleString()} confirmed ballots • {((activeElection.registeredEligibleVoters ?? 0) > 0 ? Number(activeElection.registeredEligibleVoters) : activeElection.totalEligibleVoters).toLocaleString()} eligible electors)
              </p>
            </div>

            {/* Countdown Box */}
            <div className="flex flex-col sm:flex-row items-center gap-4 w-full lg:w-auto">
              <div className="bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center gap-3 shadow-xs">
                <Clock className="w-6 h-6 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                <div className="text-center">
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono tracking-wider">Voting Window Closes In</p>
                  <div className="flex items-center gap-2 text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white font-mono mt-0.5">
                    <span className="bg-slate-100 dark:bg-slate-900 px-2 py-1 rounded border border-slate-200 dark:border-slate-800">{String(timeLeft.days).padStart(2, '0')}d</span>
                    <span>:</span>
                    <span className="bg-slate-100 dark:bg-slate-900 px-2 py-1 rounded border border-slate-200 dark:border-slate-800">{String(timeLeft.hours).padStart(2, '0')}h</span>
                    <span>:</span>
                    <span className="bg-slate-100 dark:bg-slate-900 px-2 py-1 rounded border border-slate-200 dark:border-slate-800">{String(timeLeft.minutes).padStart(2, '0')}m</span>
                    <span>:</span>
                    <span className="bg-amber-50 dark:bg-slate-900 px-2 py-1 rounded border border-amber-200 dark:border-slate-800 text-amber-700 dark:text-amber-400">{String(timeLeft.seconds).padStart(2, '0')}s</span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setCurrentTab('vote')}
                className="w-full sm:w-auto px-5 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 transition-all"
              >
                <span>Vote In This Election</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

          </div>
        </section>
      )}

      {/* How It Works: Interactive 5-Step Blockchain Voting Architecture */}
      <section className="space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            How Online Blockchain Voting Works
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            A step-by-step cryptographic pipeline ensuring privacy, auditability, and fraud prevention.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          
          {/* Step 1 */}
          <div className="relative rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-5 space-y-3 hover:border-blue-400 dark:hover:border-blue-500/40 shadow-sm transition-colors">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center text-blue-700 dark:text-blue-400 font-bold font-mono">
              01
            </div>
            <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Voter ID Verification</h4>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Voter registers with their EPIC number and demographic credentials. Verified against the test electoral registry.
            </p>
          </div>

          {/* Step 2 */}
          <div className="relative rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-5 space-y-3 hover:border-indigo-400 dark:hover:border-indigo-500/40 shadow-sm transition-colors">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center text-indigo-700 dark:text-indigo-400 font-bold font-mono">
              02
            </div>
            <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Blinded Nullifier Token</h4>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              System generates a zero-knowledge nullifier hash. Separates voter identity from the candidate ballot completely.
            </p>
          </div>

          {/* Step 3 */}
          <div className="relative rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-5 space-y-3 hover:border-amber-400 dark:hover:border-amber-500/40 shadow-sm transition-colors">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center text-amber-700 dark:text-amber-400 font-bold font-mono">
              03
            </div>
            <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Confidential Vote Cast</h4>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Voter selects candidate in private booth. Confirmation modal prevents unintentional submission.
            </p>
          </div>

          {/* Step 4 */}
          <div className="relative rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-5 space-y-3 hover:border-emerald-400 dark:hover:border-emerald-500/40 shadow-sm transition-colors">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400 font-bold font-mono">
              04
            </div>
            <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Block Mining & Merkle Seal</h4>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Consensus validator node calculates SHA-256 Merkle root, mints new block, and seals the tamper-evident chain.
            </p>
          </div>

          {/* Step 5 */}
          <div className="relative rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-5 space-y-3 hover:border-purple-400 dark:hover:border-purple-500/40 shadow-sm transition-colors">
            <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/30 flex items-center justify-center text-purple-700 dark:text-purple-400 font-bold font-mono">
              05
            </div>
            <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Verifiable Receipt</h4>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Voter receives unique cryptographic receipt hash (<span className="font-mono text-purple-700 dark:text-purple-300 font-semibold">VR-XXXX</span>) to verify inclusion on ledger anytime.
            </p>
          </div>

        </div>
      </section>

      {/* Key Cybersecurity & Architectural Features */}
      <section className="space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Core Cybersecurity Mechanisms
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            Engineered with multi-layered defensive controls to prevent fraud, coercion, and manipulation.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          
          <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-6 space-y-3 shadow-sm">
            <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 flex items-center justify-center text-blue-700 dark:text-blue-400">
              <EyeOff className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Anonymous Ballot Separation</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Voter identity verification is strictly isolated from ballot records. The public ledger contains only random ballot hashes, eliminating any ability to trace who voted for whom.
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-6 space-y-3 shadow-sm">
            <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 flex items-center justify-center text-amber-700 dark:text-amber-400">
              <Lock className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Duplicate Vote Prevention</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              A cryptographic nullifier is generated upon registration. If a voter attempts to submit a second ballot in the same election, the smart contract consensus immediately terminates the transaction.
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-6 space-y-3 shadow-sm">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Tamper-Evident Merkle Ledger</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Every block stores a SHA-256 Merkle root and pointer to the previous block hash. Any unauthorized modification to an earlier vote breaks the cryptographic chain immediately.
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-6 space-y-3 shadow-sm">
            <div className="w-12 h-12 rounded-xl bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/20 flex items-center justify-center text-purple-700 dark:text-purple-400">
              <FileCheck2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Proof-of-Inclusion Receipt</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Voters are issued a verifiable cryptographic receipt hash. They can audit that their vote exists in a confirmed block on the public explorer without revealing candidate choice.
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-6 space-y-3 shadow-sm">
            <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 flex items-center justify-center text-rose-700 dark:text-rose-400">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Brute-Force & Rate Limiting</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Login endpoints enforce rate limits. Three consecutive failed password attempts trigger automatic 5-minute account lockouts and log high-severity security alerts.
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-6 space-y-3 shadow-sm">
            <div className="w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-500/10 border border-teal-200 dark:border-teal-500/20 flex items-center justify-center text-teal-700 dark:text-teal-400">
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Solidity Smart Contract Logic</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Autonomous execution prevents election authority manipulation. Voting opening, closing, and tallying rules are governed by immutable smart contract logic.
            </p>
          </div>

        </div>
      </section>

      {/* Benefits Overview */}
      <section className="rounded-3xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-8 sm:p-12 shadow-sm">
        <div className="max-w-3xl space-y-4">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Benefits of Modern Blockchain Election Platforms
          </h2>
          <p className="text-slate-600 dark:text-slate-300 text-xs sm:text-sm leading-relaxed">
            Traditional electronic voting machines (EVMs) and physical ballot boxes require centralized trust and physical polling stations. ElectraChain explores the technological potential of decentralized protocols:
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Universal Accessibility</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">Senior citizens, disabled voters, and out-of-station citizens can vote securely from anywhere.</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Instant, Transparent Tallying</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">Eliminates counting delays, manual paper ballot discrepancies, and transport logistical risks.</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Public Auditability</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">Independent observers and journalists can verify the mathematical consistency of the blockchain.</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Reduced Administrative Cost</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">Lowers paper expenditure, polling booth infrastructure, and physical election security overhead.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Call to Action Bar */}
      <section className="text-center bg-gradient-to-r from-blue-50 via-white to-amber-50 dark:from-blue-900/50 dark:via-slate-900 dark:to-amber-900/30 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 space-y-4 shadow-sm">
        <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">Ready to Experience Decentralized Democracy?</h3>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
          Verify your Indian Voter ID / EPIC, review official pre-loaded candidates in your constituency, cast a verifiable ballot, and audit live blockchain proofs.
        </p>
        <div className="flex justify-center items-center gap-3 pt-2">
          <button
            onClick={() => setCurrentTab('register')}
            className="px-6 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold text-xs shadow-sm shadow-blue-700/20 transition-all"
          >
            Register as Voter
          </button>
          <button
            onClick={() => setCurrentTab('login')}
            className="px-6 py-2.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs border border-slate-300 dark:border-slate-700 transition-all"
          >
            Voter Login
          </button>
        </div>
      </section>

    </div>
  );
};
