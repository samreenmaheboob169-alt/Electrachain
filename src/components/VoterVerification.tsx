import React, { useState } from 'react';
import {
  Fingerprint,
  Search,
  CheckCircle2,
  AlertCircle,
  Clock,
  ShieldCheck,
  ShieldAlert,
  UserCheck,
  Lock
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';
import { Voter, SupportedLanguage } from '../types';

interface VoterVerificationProps {
  setCurrentTab: (tab: string) => void;
  language: SupportedLanguage;
}

export const VoterVerification: React.FC<VoterVerificationProps> = ({ setCurrentTab }) => {
  const [epicInput, setEpicInput] = useState('');
  const [verificationResult, setVerificationResult] = useState<{
    searched: boolean;
    found: boolean;
    voter?: Voter;
    isEligible: boolean;
    status: string;
    notes: string;
  } | null>(null);

  const [isVerifying, setIsVerifying] = useState(false);

  const handleVerify = async (epicToTest?: string) => {
    const epic = (epicToTest || epicInput).trim().toUpperCase();
    if (!epic) return;

    setEpicInput(epic);
    setIsVerifying(true);

    try {
      const res = await ElectraChainStore.verifyVoterIdentityAsync(epic);
      setVerificationResult({
        searched: true,
        ...res
      });
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 space-y-8">
      {/* Page Title */}
      <div className="text-center space-y-2">
        <div className="inline-flex p-3 rounded-2xl bg-blue-50 dark:bg-blue-600/10 border border-blue-200 dark:border-blue-500/20 text-blue-700 dark:text-blue-400">
          <Fingerprint className="w-8 h-8" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          Voter Identity & Eligibility Verification
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
          Audit a voter’s registration status, constituency enrollment, contact verification, and document/face readiness in the server roll while keeping ballot choices completely decoupled.
        </p>
      </div>

      {/* Search Input Bar */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm dark:shadow-xl">
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
          Enter Voter ID / EPIC Number to Audit (any valid prefix e.g. IND7849102, MHN4829102):
        </label>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder="e.g. IND7849102 or MHN4829102"
              value={epicInput}
              onChange={e => setEpicInput(e.target.value.toUpperCase())}
              onKeyDown={e => e.key === 'Enter' && handleVerify()}
              className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl pl-4 pr-10 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 font-mono uppercase focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
            />
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3.5 top-3.5" />
          </div>

          <button
            type="button"
            disabled={isVerifying || !epicInput.trim()}
            onClick={() => handleVerify()}
            className="px-6 py-3 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-md shadow-blue-700/20 transition-all"
          >
            {isVerifying ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Checking Server Roll...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Verify Identity</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Verification Certificate / Status Card */}
      {verificationResult && verificationResult.searched && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 shadow-md dark:shadow-2xl animate-fade-in">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3.5">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                verificationResult.found && verificationResult.isEligible
                  ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                  : verificationResult.found && verificationResult.status === 'PENDING'
                    ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-300 dark:border-amber-500/30'
                    : 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30'
              }`}>
                {verificationResult.found && verificationResult.isEligible ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : verificationResult.found && verificationResult.status === 'PENDING' ? (
                  <Clock className="w-6 h-6" />
                ) : (
                  <AlertCircle className="w-6 h-6" />
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    {verificationResult.found ? verificationResult.voter?.fullName : 'Record Not Found'}
                  </h3>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase ${
                    verificationResult.isEligible
                      ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                      : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30'
                  }`}>
                    {verificationResult.status}
                  </span>
                  {verificationResult.voter?.isDemoAccount && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 font-bold">
                      DEMO RECORD
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                  Voter ID / EPIC: {epicInput}
                </p>
              </div>
            </div>

            <div className="text-right hidden sm:block">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono">Electoral Roll Registry</span>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">ElectraChain Verification Node</p>
            </div>
          </div>

          {verificationResult.found && verificationResult.voter && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-2.5">
                <h4 className="font-semibold text-slate-900 dark:text-slate-200 text-xs flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span>Identity & Contact Readiness</span>
                </h4>
                <div className="space-y-1.5 text-slate-600 dark:text-slate-400 font-mono text-[11px]">
                  <div className="flex justify-between gap-2">
                    <span>Constituency:</span>
                    <span className="text-slate-900 dark:text-slate-200 text-right">{verificationResult.voter.constituency}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Gender:</span>
                    <span className="text-slate-900 dark:text-slate-200">{verificationResult.voter.gender || 'Prefer not to say'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Mobile Ownership:</span>
                    <span className={verificationResult.voter.mobileVerified ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                      {verificationResult.voter.mobileVerified ? 'Verified' : 'Unverified'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Email Ownership:</span>
                    <span className={verificationResult.voter.emailVerified ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                      {verificationResult.voter.emailVerified ? 'Verified' : 'Unverified'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-2.5">
                <h4 className="font-semibold text-slate-900 dark:text-slate-200 text-xs flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Biometric, Document & Eligibility</span>
                </h4>
                <div className="space-y-1.5 text-slate-600 dark:text-slate-400 font-mono text-[11px]">
                  <div className="flex justify-between">
                    <span>Voter ID Document:</span>
                    <span className="text-slate-900 dark:text-slate-200 uppercase">
                      {verificationResult.voter.documentStatus || 'not_submitted'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Face Enrollment:</span>
                    <span className={verificationResult.voter.faceEnrolled ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                      {verificationResult.voter.faceEnrolled ? 'Enrolled (Live Camera)' : 'Not Enrolled'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Electoral Roll Status:</span>
                    <span className={verificationResult.isEligible ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                      {verificationResult.voter.isRegisteredForElection ? 'Enrolled & Approved' : 'Pending Officer Approval'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Voting Status:</span>
                    <span className={verificationResult.voter.hasVotedElections.length > 0 ? 'text-purple-700 dark:text-purple-400 font-bold' : 'text-emerald-700 dark:text-emerald-400 font-semibold'}>
                      {verificationResult.voter.hasVotedElections.length > 0 ? 'Ballot Recorded' : 'No Active Ballot Cast'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Notes & Explanation */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 space-y-1">
            <span className="font-bold text-slate-900 dark:text-slate-200">Server Verification Audit: </span>
            <span>{verificationResult.notes}</span>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="text-[11px] text-slate-600 dark:text-slate-400">
              {verificationResult.isEligible && verificationResult.voter?.hasVotedElections.length === 0 ? (
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">✓ Eligible to enter the guided voting booth.</span>
              ) : verificationResult.voter?.hasVotedElections.length ? (
                <span className="text-purple-700 dark:text-purple-400 font-medium">Notice: One voter, one vote enforced via atomic nullifier registry.</span>
              ) : (
                <span className="text-amber-700 dark:text-amber-400 font-medium">Attention: Unverified accounts cannot cast ballots until approved by an officer.</span>
              )}
            </div>

            {verificationResult.found && verificationResult.voter && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCurrentTab('login')}
                  className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm shadow-blue-700/20 transition-all"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Sign In to Continue</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Conceptual Distinction Banner */}
      <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3 shadow-sm">
        <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <span>Identity Verification vs. Ballot Eligibility: The Critical Difference</span>
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          In secure cryptographic voting, <strong className="text-slate-900 dark:text-slate-200">Identity Verification</strong> establishes who you are using Voter ID document review, mobile/email ownership checks, and live face + blink liveness verification.
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          When casting a ballot, your identity is converted into a <strong className="text-slate-900 dark:text-slate-200">blinded nullifier hash</strong> that proves you are an eligible elector in that constituency with 1 unspent vote — without storing your name, EPIC, or plaintext candidate selection on the public blockchain.
        </p>
      </div>
    </div>
  );
};
