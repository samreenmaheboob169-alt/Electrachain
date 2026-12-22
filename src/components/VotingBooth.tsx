import React, { useState, useEffect, useCallback, useRef } from 'react';
import confetti from 'canvas-confetti';
import {
  Vote,
  ShieldCheck,
  Lock,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Fingerprint,
  Blocks,
  Copy,
  Check,
  Printer,
  Search,
  ShieldAlert,
  Building2,
  Volume2,
  RotateCcw,
  Smartphone,
  Camera,
  Download,
  QrCode,
  MapPin,
  Clock,
  Users,
  Mail,
  MessageSquare,
  RefreshCw,
  UserCheck
} from 'lucide-react';
import {
  ElectraChainStore,
  findMatchingElectionForUser,
  electionMatchesUserConstituency,
  isElectionEligibleForUserGeography
} from '../services/store';
import { apiRequest } from '../services/api';
import { downloadVotingReceiptPdf, generateReceiptQrDataUrl, maskEpicDisplay } from '../services/receiptPdf';
import { Voter, SupportedLanguage, VotingReceiptRecord } from '../types';
import { translations } from '../data/translations';
import { playEvmBeep, playClickSound, speakText } from '../services/audio';
import { LiveFaceCapture } from './LiveFaceCapture';

interface VotingBoothProps {
  setCurrentTab: (tab: string) => void;
  currentUser: Voter | null;
  selectedCandidateId?: string;
  selectedElectionId?: string;
  language: SupportedLanguage;
}

interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
  constituencyMatch: boolean;
  withinWindow: boolean;
  alreadyVoted: boolean;
  verificationOk: boolean;
  mobileVerified: boolean;
  emailVerified: boolean;
  faceEnrolled: boolean;
  facePassedRecently: boolean;
  faceVerificationId?: string | null;
  isDemoElection: boolean;
  isDemoAccount: boolean;
}

export const VotingBooth: React.FC<VotingBoothProps> = ({
  setCurrentTab,
  currentUser,
  selectedCandidateId: initialCandidateId,
  selectedElectionId: initialElectionId,
  language
}) => {
  const elections = ElectraChainStore.getElections();
  const hasManuallySelectedRef = useRef(false);

  const [selectedElectionId, setSelectedElectionId] = useState<string>(
    () => initialElectionId || findMatchingElectionForUser(elections, currentUser)?.id || elections[0]?.id || ''
  );
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(initialCandidateId || null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isMining, setIsMining] = useState(false);
  const [miningStep, setMiningStep] = useState('');
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Server-enforced Eligibility, Face Verification & Registered Email OTP State
  const ballotSectionRef = useRef<HTMLDivElement | null>(null);
  const otpSectionRef = useRef<HTMLDivElement | null>(null);
  const [eligibility, setEligibility] = useState<EligibilityResult | null>(null);
  const [serverTimeIso, setServerTimeIso] = useState<string>('');
  const [faceVerificationId, setFaceVerificationId] = useState<string | null>(null);
  const [faceVerified, setFaceVerified] = useState<boolean>(false);
  const [votingAuthToken, setVotingAuthToken] = useState<string | null>(null);
  const [officerUnlocking, setOfficerUnlocking] = useState(false);
  const [officerUnlockError, setOfficerUnlockError] = useState<string | null>(null);

  // Post-face-verification Registered Email OTP State (Email Only)
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(null);
  const [otpDestinationMasked, setOtpDestinationMasked] = useState<string>('');
  const [otpProvider, setOtpProvider] = useState<string>('');
  const [otpSent, setOtpSent] = useState<boolean>(false);
  const [otpCode, setOtpCode] = useState<string>('');
  const [otpSending, setOtpSending] = useState<boolean>(false);
  const [otpVerifying, setOtpVerifying] = useState<boolean>(false);
  const [otpError, setOtpError] = useState<string>('');
  const [otpStatusMessage, setOtpStatusMessage] = useState<string>('');
  const [otpCooldownSec, setOtpCooldownSec] = useState<number>(0);
  const [otpNowMs, setOtpNowMs] = useState<number>(() => Date.now());

  // Confirmed Receipt + QR + Delivery Status
  const [voteReceipt, setVoteReceipt] = useState<VotingReceiptRecord | null>(null);
  const [receiptQrDataUrl, setReceiptQrDataUrl] = useState<string>('');
  const [deliverySummary, setDeliverySummary] = useState<{
    sms?: { delivered: boolean; status: string; provider?: string; failureMessage?: string };
    email?: { delivered: boolean; status: string; provider?: string; failureMessage?: string };
  } | null>(null);
  const [retryingChannel, setRetryingChannel] = useState<'sms' | 'email' | null>(null);
  const [retryFeedback, setRetryFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const sortedElections = [...elections].sort((a, b) => {
    const aRank = electionMatchesUserConstituency(a, currentUser) ? 2 : isElectionEligibleForUserGeography(a, currentUser) ? 1 : 0;
    const bRank = electionMatchesUserConstituency(b, currentUser) ? 2 : isElectionEligibleForUserGeography(b, currentUser) ? 1 : 0;
    if (aRank !== bRank) return bRank - aRank;
    if (a.status === 'active' && b.status !== 'active') return -1;
    if (b.status === 'active' && a.status !== 'active') return 1;
    return 0;
  });

  const currentElection =
    elections.find(e => e.id === selectedElectionId) ||
    findMatchingElectionForUser(elections, currentUser) ||
    elections[0];

  useEffect(() => {
    hasManuallySelectedRef.current = false;
  }, [currentUser?.id, currentUser?.constituencyId]);

  useEffect(() => {
    if (!elections.length) return;
    if (initialElectionId && elections.some(e => e.id === initialElectionId)) {
      setSelectedElectionId(initialElectionId);
      return;
    }
    const currentExists = elections.some(e => e.id === selectedElectionId);
    if (!hasManuallySelectedRef.current || !currentExists) {
      const matched = findMatchingElectionForUser(elections, currentUser);
      if (matched && matched.id !== selectedElectionId) {
        setSelectedElectionId(matched.id);
      }
    }
  }, [currentUser?.id, currentUser?.constituencyId, initialElectionId, elections, selectedElectionId]);

  // Fetch server-enforced eligibility whenever user or election changes
  const fetchEligibility = useCallback(async () => {
    if (!currentUser || !selectedElectionId) {
      setEligibility(null);
      return;
    }
    try {
      const { ok, data } = await apiRequest<any>(`/api/voting/eligibility/${encodeURIComponent(selectedElectionId)}`);
      if (ok && data?.success) {
        setEligibility(data.eligibility);
        setServerTimeIso(data.serverTimeIso || '');
        if (currentUser.faceReviewStatus === 'manual_approved') {
          setFaceVerified(true);
        }
      }
    } catch {
      // ignore transient error
    }
  }, [currentUser?.id, currentUser?.faceReviewStatus, selectedElectionId]);

  useEffect(() => {
    setFaceVerified(currentUser?.faceReviewStatus === 'manual_approved');
    setFaceVerificationId(null);
    setVotingAuthToken(null);
    setOfficerUnlockError(null);
    setOtpChallengeId(null);
    setOtpExpiresAt(null);
    setOtpDestinationMasked('');
    setOtpProvider('');
    setOtpSent(false);
    setOtpCode('');
    setOtpError('');
    setOtpStatusMessage('');
    setOtpCooldownSec(0);
    setErrorMessage('');
    fetchEligibility();
  }, [fetchEligibility, currentUser?.faceReviewStatus]);

  useEffect(() => {
    if (otpCooldownSec <= 0 && (!otpExpiresAt || votingAuthToken)) return;
    const timer = window.setInterval(() => {
      setOtpNowMs(Date.now());
      setOtpCooldownSec(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpCooldownSec, otpExpiresAt, votingAuthToken]);

  const hasVotedInThisElection =
    Boolean(eligibility?.alreadyVoted) ||
    (currentUser ? currentUser.hasVotedElections.includes(selectedElectionId) : false);

  const serverEligible = Boolean(eligibility?.eligible);

  // Ballot selection unlocks directly once server eligibility and live face verification pass
  const securityGatesCleared = Boolean(votingAuthToken);
  const canInteractWithBallot = serverEligible && !hasVotedInThisElection && securityGatesCleared;

  const handleOfficerApprovedUnlock = async () => {
    setOfficerUnlocking(true);
    setOfficerUnlockError(null);
    try {
      const { ok, data } = await apiRequest<any>('/api/voting/officer-approved-unlock', {
        method: 'POST',
        body: { electionId: selectedElectionId }
      });
      if (ok && data?.success && data.votingAuthorizationToken) {
        setVotingAuthToken(data.votingAuthorizationToken);
        setTimeout(() => {
          ballotSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      } else {
        setOfficerUnlockError(data?.message || 'Unable to unlock ballot with officer approval.');
      }
    } catch {
      setOfficerUnlockError('Network error confirming officer approval.');
    } finally {
      setOfficerUnlocking(false);
    }
  };

  const handleSendEmailOtp = async () => {
    if (!currentUser || !selectedElectionId) return;
    setOtpSending(true);
    setOtpError('');
    setOtpStatusMessage('');
    try {
      const { ok, data } = await apiRequest<any>('/api/voting/otp/send', {
        method: 'POST',
        body: {
          electionId: selectedElectionId,
          faceVerificationId: faceVerificationId || undefined,
          channel: 'email'
        }
      });
      if (ok && data?.success) {
        setOtpSent(true);
        setOtpChallengeId(data.challengeId || null);
        setOtpExpiresAt(data.expiresAt || null);
        setOtpDestinationMasked(data.destinationMasked || '');
        setOtpProvider(data.provider || 'Gmail SMTP');
        setOtpCooldownSec(Number(data.cooldownSeconds || 30));
        setOtpStatusMessage(data.message || 'OTP sent to your registered email address.');
        setOtpNowMs(Date.now());
      } else {
        if (data?.cooldownRemainingSec) {
          setOtpCooldownSec(Number(data.cooldownRemainingSec));
        }
        setOtpError(data?.message || 'Unable to send email OTP. Please try again.');
      }
    } catch {
      setOtpError('Network error while sending email OTP. Please try again.');
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyEmailOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!otpChallengeId) {
      setOtpError('No active email OTP found. Click Resend Email OTP to receive a fresh code.');
      return;
    }
    const cleanOtp = otpCode.trim().replace(/\D+/g, '');
    if (cleanOtp.length !== 6) {
      setOtpError('Please enter the 6-digit OTP sent to your registered email.');
      return;
    }
    setOtpVerifying(true);
    setOtpError('');
    try {
      const { ok, data } = await apiRequest<any>('/api/voting/otp/verify', {
        method: 'POST',
        body: {
          challengeId: otpChallengeId,
          electionId: selectedElectionId,
          otp: cleanOtp
        }
      });
      if (ok && data?.success && data.votingAuthorizationToken) {
        setVotingAuthToken(data.votingAuthorizationToken);
        setOtpCode('');
        setOtpStatusMessage('');
        setOtpError('');
        setTimeout(() => {
          ballotSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      } else {
        setOtpError(data?.message || 'Invalid or expired email OTP. Please try again.');
      }
    } catch {
      setOtpError('Network error while verifying email OTP. Please try again.');
    } finally {
      setOtpVerifying(false);
    }
  };

  const handleSelectCandidate = (candidateId: string) => {
    if (!canInteractWithBallot) return;
    setSelectedCandidateId(candidateId);
    setErrorMessage('');
  };

  const handleInitiateVote = () => {
    if (!currentUser) {
      setErrorMessage('Please log in with your Voter ID credentials to access the voting booth.');
      return;
    }
    if (!serverEligible) {
      setErrorMessage(eligibility?.reasons?.[0] || 'You are not eligible to vote in this election.');
      return;
    }
    if (!securityGatesCleared) {
      setErrorMessage(
        faceVerified
          ? 'Verify the 6-digit OTP sent to your registered email before casting your ballot.'
          : 'Complete Live Face Verification and Registered Email OTP before casting your ballot.'
      );
      return;
    }
    if (!selectedCandidateId) {
      setErrorMessage('Please select a candidate before proceeding.');
      return;
    }
    setShowConfirmModal(true);
  };

  const handleConfirmAndCast = async () => {
    if (!currentUser || !selectedCandidateId) return;
    setShowConfirmModal(false);
    setIsMining(true);
    setErrorMessage('');

    try {
      setMiningStep('Step 1/4: Verifying Server Eligibility, Constituency & Atomic Nullifier Lock...');
      await new Promise(r => setTimeout(r, 350));

      setMiningStep('Step 2/4: Sealing Anonymous Ballot Commitment (Hiding Voter ID & Choice)...');
      await new Promise(r => setTimeout(r, 350));

      setMiningStep('Step 3/4: Mining SHA-256 Merkle Block on ElectraChain Ledger...');
      const { ok, data } = await apiRequest<any>('/api/voting/cast', {
        method: 'POST',
        body: {
          electionId: selectedElectionId,
          candidateId: selectedCandidateId,
          votingAuthorizationToken: votingAuthToken || undefined
        }
      });

      setMiningStep('Step 4/4: Issuing Privacy-Safe Proof-of-Inclusion Receipt...');
      await new Promise(r => setTimeout(r, 250));

      if (!ok || !data?.success) {
        setIsMining(false);
        setErrorMessage(data?.message || 'Ballot submission rejected by server.');
        await ElectraChainStore.hydrateFromServer();
        await fetchEligibility();
        return;
      }

      const confirmedReceipt: VotingReceiptRecord = data.receipt;
      setVoteReceipt(confirmedReceipt);
      setDeliverySummary(data.notifications || null);

      const qrUrl = await generateReceiptQrDataUrl(confirmedReceipt.receiptCode);
      setReceiptQrDataUrl(qrUrl);

      if (data.ledgerStats) {
        ElectraChainStore.setLedgerStats(data.ledgerStats);
      }

      // Hydrate updated blockchain, tallies, and voter's hasVoted state from server
      await ElectraChainStore.hydrateFromServer();
      await fetchEligibility();

      setIsMining(false);

      // Play authentic EVM confirmation beep + spoken announcement + celebratory confetti
      playEvmBeep();
      const spokenSuccess = (translations[language] || translations.en).voteSuccessSpeech;
      speakText(spokenSuccess, language);
      try {
        confetti({ particleCount: 90, spread: 80, origin: { y: 0.6 } });
      } catch {
        // ignore
      }
    } catch {
      setIsMining(false);
      setErrorMessage('Network error while committing ballot to blockchain server.');
    }
  };

  const handleCopyReceipt = () => {
    if (voteReceipt) {
      navigator.clipboard.writeText(voteReceipt.receiptCode);
      setCopiedReceipt(true);
      setTimeout(() => setCopiedReceipt(false), 2000);
    }
  };

  const handleRetryReceiptDelivery = async (channel: 'sms' | 'email') => {
    if (!voteReceipt) return;
    setRetryingChannel(channel);
    setRetryFeedback(null);
    try {
      const { data } = await apiRequest<any>(
        `/api/receipts/${encodeURIComponent(voteReceipt.receiptCode)}/resend`,
        {
          method: 'POST',
          body: { channel }
        }
      );
      if (data?.receipt) {
        setVoteReceipt(data.receipt);
      }
      if (data?.notifications) {
        setDeliverySummary(prev => ({
          sms: data.notifications.sms ?? prev?.sms,
          email: data.notifications.email ?? prev?.email
        }));
      }
      const outcome = channel === 'sms' ? data?.notifications?.sms : data?.notifications?.email;
      if (outcome?.delivered) {
        setRetryFeedback({
          ok: true,
          text: `${channel === 'sms' ? 'SMS' : 'Email + PDF'} receipt delivered via ${outcome.provider}.`
        });
      } else {
        setRetryFeedback({
          ok: false,
          text: outcome?.failureMessage || `${channel.toUpperCase()} delivery failed. Your receipt remains saved in Dashboard.`
        });
      }
    } catch {
      setRetryFeedback({
        ok: false,
        text: `Unable to reach server while retrying ${channel.toUpperCase()} delivery. Your vote and receipt remain safe.`
      });
    } finally {
      setRetryingChannel(null);
    }
  };

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 space-y-8">
      {/* Header */}
      <div className="text-center space-y-2">
        <div className="inline-flex p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-700 dark:text-amber-400">
          <Vote className="w-8 h-8" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          Secure Remote Voting Booth
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
          Guided verification: Constituency &amp; Eligibility Check → Voter ID Live Face Verification → Registered Email OTP → Anonymous Blockchain Ballot.
        </p>
      </div>

      {/* Guided Stepper Bar Across Voting Gates */}
      {(() => {
        const eligiblePassed = Boolean(currentUser && serverEligible && !hasVotedInThisElection);
        const receiptIssued = Boolean(voteReceipt);
        const isOfficerManual = Boolean(currentUser?.faceReviewStatus === 'manual_approved' && !faceVerificationId);
        const gate1Done = eligiblePassed || hasVotedInThisElection || receiptIssued;
        const gate2Done = (gate1Done && (faceVerified || Boolean(votingAuthToken))) || hasVotedInThisElection || receiptIssued;
        const gate3Done = (gate2Done && (Boolean(votingAuthToken) || isOfficerManual)) || hasVotedInThisElection || receiptIssued;
        const gate4Done = hasVotedInThisElection || receiptIssued;
        const gate5Done = receiptIssued;

        const isBlocked = Boolean(currentUser && !serverEligible && !hasVotedInThisElection && !receiptIssued);

        const activeStep = receiptIssued
          ? 5
          : hasVotedInThisElection
            ? 5
            : !currentUser || !serverEligible
              ? 1
              : !faceVerified && !votingAuthToken
                ? 2
                : !votingAuthToken
                  ? 3
                  : 4;

        const steps = [
          { id: 1, label: 'Eligibility', sub: 'Roll & Constituency', done: gate1Done, blocked: isBlocked },
          { id: 2, label: 'Face Verification', sub: 'Voter ID & Live Match', done: gate2Done, blocked: false },
          { id: 3, label: 'Email OTP', sub: 'Registered Inbox', done: gate3Done, blocked: false },
          { id: 4, label: 'Cast Ballot', sub: 'Select & Confirm', done: gate4Done, blocked: false },
          { id: 5, label: 'Receipt', sub: 'Chain Proof', done: gate5Done, blocked: false }
        ];

        const completedCount = steps.filter(s => s.done).length;
        const progressPercent = Math.round((completedCount / steps.length) * 100);

        const nextHint = !currentUser
          ? 'Sign in with your Voter ID to start your eligibility check.'
          : hasVotedInThisElection && !receiptIssued
            ? 'Your ballot is already recorded on the ledger for this election.'
            : receiptIssued
              ? 'Complete — save or print your cryptographic receipt below.'
              : isBlocked
                ? eligibility?.reasons?.[0] || 'Resolve eligibility requirements shown below to proceed.'
                : !faceVerified && !votingAuthToken
                  ? 'Next: Enter your Voter ID and complete live face verification to receive your email OTP.'
                  : !votingAuthToken
                    ? isOfficerManual
                      ? 'Next: Click Unlock Ballot to confirm officer approval.'
                      : 'Next: Enter the 6-digit OTP sent to your registered email to unlock the ballot.'
                    : selectedCandidateId
                      ? 'Ready: Review your choice and click Cast Confidential Vote below.'
                      : 'Next: Select your preferred candidate from Ballot Paper #01 below.';

        return (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>Guided Voting Progress</span>
              </div>
              <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-400">
                Gate {activeStep} of {steps.length} • {progressPercent}% complete
              </span>
            </div>

            {/* Connected Progress Track */}
            <div className="relative">
              <div className="hidden sm:block absolute top-4 left-6 right-6 h-0.5 bg-slate-200 dark:bg-slate-800 rounded-full" />
              <div
                className="hidden sm:block absolute top-4 left-6 h-0.5 bg-emerald-500 rounded-full transition-all duration-500"
                style={{ width: `calc(${Math.max(0, Math.min(100, ((activeStep - 1) / (steps.length - 1)) * 100))}% - 24px)` }}
              />
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 relative z-10">
                {steps.map(s => {
                  const isActive = !s.done && !s.blocked && s.id === activeStep;
                  return (
                    <div
                      key={s.id}
                      className={`flex sm:flex-col items-center sm:text-center gap-2.5 sm:gap-1.5 p-2 sm:p-1 rounded-xl border sm:border-0 transition-colors ${
                        s.blocked
                          ? 'bg-amber-50 sm:bg-transparent dark:bg-amber-950/30 dark:sm:bg-transparent border-amber-300 dark:border-amber-500/40'
                          : s.done
                            ? 'bg-emerald-50 sm:bg-transparent dark:bg-emerald-950/30 dark:sm:bg-transparent border-emerald-200 dark:border-emerald-500/30'
                            : isActive
                              ? 'bg-blue-50 sm:bg-transparent dark:bg-blue-950/30 dark:sm:bg-transparent border-blue-300 dark:border-blue-500/40'
                              : 'bg-slate-50 sm:bg-transparent dark:bg-slate-950/50 dark:sm:bg-transparent border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-mono font-bold flex-shrink-0 border-2 transition-all ${
                          s.blocked
                            ? 'bg-amber-500 border-amber-500 text-white'
                            : s.done
                              ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                              : isActive
                                ? 'bg-blue-700 border-blue-300 dark:border-blue-400 text-white ring-4 ring-blue-500/15'
                                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {s.blocked ? '!' : s.done ? '✓' : s.id}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-[11px] font-bold leading-tight truncate ${
                            s.blocked
                              ? 'text-amber-800 dark:text-amber-300'
                              : s.done
                                ? 'text-emerald-800 dark:text-emerald-300'
                                : isActive
                                  ? 'text-blue-800 dark:text-blue-300'
                                  : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {s.label}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-500 truncate">{s.sub}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Single-line actionable guidance */}
            <div
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-[11px] font-medium border ${
                isBlocked
                  ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200'
                  : receiptIssued
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              <ArrowRight className="w-3.5 h-3.5 flex-shrink-0 text-blue-700 dark:text-blue-400" />
              <span className="truncate">{nextHint}</span>
            </div>
          </div>
        );
      })()}

      {/* Voter Authentication & Server Eligibility Status Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-md dark:shadow-xl space-y-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
              !currentUser
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                : serverEligible
                  ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                  : 'bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30'
            }`}>
              <Fingerprint className="w-5 h-5" />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-900 dark:text-white text-sm">
                  {currentUser ? currentUser.fullName : 'Guest Visitor (Not Logged In)'}
                </span>
                {currentUser && (
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase ${
                    currentUser.verificationStatus === 'verified'
                      ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-transparent'
                      : 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-transparent'
                  }`}>
                    {currentUser.verificationStatus}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                {currentUser
                  ? `EPIC: ${currentUser.epicNumber} • Registered Constituency (Locked): ${currentUser.constituency}`
                  : 'Please log in to verify eligibility and cast your ballot'}
              </p>
            </div>
          </div>

          {!currentUser ? (
            <button
              onClick={() => setCurrentTab('login')}
              className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Login to Vote</span>
            </button>
          ) : (
            <div className="text-right">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold ${
                hasVotedInThisElection
                  ? 'bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-500/30 text-purple-800 dark:text-purple-300'
                  : serverEligible
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                    : 'bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
              }`}>
                {hasVotedInThisElection ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                    <span>Ballot Already Recorded</span>
                  </>
                ) : serverEligible ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Server Roll Eligible</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Not Eligible for Selected Election</span>
                  </>
                )}
              </span>
            </div>
          )}
        </div>

        {/* Detailed Server Eligibility Blocking Reasons */}
        {currentUser && eligibility && !eligibility.eligible && (
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Server Eligibility Guard — Action Blocked:</span>
            </div>
            <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
              {eligibility.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Election Selector (with Constituency & Provenance info) */}
      <div className="bg-white dark:bg-slate-900/80 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs shadow-sm space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span className="text-slate-700 dark:text-slate-300 font-semibold">Select Election:</span>
          </div>
          <select
            value={currentElection?.id || ''}
            onChange={e => {
              hasManuallySelectedRef.current = true;
              setSelectedElectionId(e.target.value);
              setSelectedCandidateId(null);
              setVoteReceipt(null);
            }}
            className="bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white rounded-lg px-3 py-1.5 font-semibold border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-blue-600 max-w-full"
          >
            {sortedElections.map(e => {
              const exact = electionMatchesUserConstituency(e, currentUser);
              const geoOk = isElectionEligibleForUserGeography(e, currentUser);
              const badge = !currentUser
                ? ''
                : exact && geoOk
                  ? '(Your Constituency — Eligible)'
                  : geoOk
                    ? '(Eligible)'
                    : '(Not Eligible)';
              return (
                <option key={e.id} value={e.id}>
                  [{e.type}] {e.constituency} — {e.title} [{e.status.toUpperCase()}] {badge}
                </option>
              );
            })}
          </select>
        </div>

        {currentElection && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400">
            <span className="flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-mono font-bold text-[10px]">
                {currentElection.type}
              </span>
              <span>
                Constituency: <strong className="text-slate-900 dark:text-slate-200">{currentElection.constituency}</strong>
              </span>
            </span>
            <span className="flex items-center gap-1 font-mono">
              <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              Source: {currentElection.sourceReference || 'Election Commission of India Registry'}
              {serverTimeIso && ` • Server UTC synced`}
            </span>
          </div>
        )}
      </div>

      {/* Face Verification Gate (Shown when eligible & hasn't voted yet) */}
      {currentUser && serverEligible && !hasVotedInThisElection && !voteReceipt && (
        <div className="space-y-4">
          {!votingAuthToken ? (
            currentUser.faceReviewStatus === 'manual_approved' && faceVerified ? (
              <div className="bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-500/40 rounded-2xl p-5 space-y-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Verification Officer Approval Confirmed
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Unlock your confidential ballot directly to proceed to candidate selection.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={officerUnlocking}
                    onClick={handleOfficerApprovedUnlock}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs shadow-sm"
                  >
                    {officerUnlocking ? 'Unlocking Ballot...' : 'Unlock Ballot & Proceed to Voting'}
                  </button>
                </div>
                {officerUnlockError && (
                  <p className="text-xs text-rose-700 dark:text-rose-300 font-semibold">{officerUnlockError}</p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {!faceVerified ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Camera className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                        <span>Live Face Verification Against Registered Voter ID Photo</span>
                      </span>
                    </div>
                    <LiveFaceCapture
                      mode="verify"
                      electionId={selectedElectionId}
                      onSuccess={res => {
                        setFaceVerified(true);
                        setFaceVerificationId(res.verificationId || null);
                        setOtpError('');
                        setOtpCode('');
                        if (res.otpDelivery) {
                          setOtpSent(Boolean(res.otpDelivery.sent));
                          setOtpChallengeId(res.otpDelivery.challengeId || null);
                          setOtpExpiresAt(res.otpDelivery.expiresAt || null);
                          setOtpDestinationMasked(res.otpDelivery.destinationMasked || '');
                          setOtpProvider(res.otpDelivery.provider || 'Gmail SMTP');
                          setOtpNowMs(Date.now());
                          if (res.otpDelivery.sent) {
                            setOtpStatusMessage(res.otpDelivery.message);
                            setOtpCooldownSec(30);
                          } else {
                            setOtpError(res.otpDelivery.message || 'Could not send OTP email. Click Resend Email OTP.');
                          }
                        }
                        if (res.votingAuthorizationToken) {
                          setVotingAuthToken(res.votingAuthorizationToken);
                          setTimeout(() => {
                            ballotSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }, 120);
                        } else {
                          setTimeout(() => {
                            otpSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          }, 120);
                        }
                      }}
                    />
                  </div>
                ) : (
                  <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                      <span className="font-bold">Face Verification Passed — Complete Registered Email OTP Below</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                      Step 2 Done
                    </span>
                  </div>
                )}
                {faceVerified && !votingAuthToken && (
                  <div
                    ref={otpSectionRef}
                    className="mt-4 bg-white dark:bg-slate-900 border-2 border-blue-300 dark:border-blue-500/40 rounded-2xl p-5 space-y-4 shadow-md"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400 flex items-center justify-center flex-shrink-0">
                          <Mail className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            Step 3: Registered Email OTP Verification
                          </h3>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                            Face verification passed. Enter the 6-digit OTP sent to your registered email address
                            {otpDestinationMasked ? ` (${otpDestinationMasked})` : ''} — email only, no SMS OTP.
                          </p>
                        </div>
                      </div>
                      {otpExpiresAt && otpExpiresAt > otpNowMs && (
                        <span className="px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 text-[11px] font-mono font-semibold">
                          Expires in {String(Math.floor((otpExpiresAt - otpNowMs) / 60000)).padStart(2, '0')}:
                          {String(Math.floor(((otpExpiresAt - otpNowMs) % 60000) / 1000)).padStart(2, '0')}
                        </span>
                      )}
                    </div>

                    {otpStatusMessage && otpSent && !otpError && (
                      <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2 font-medium">
                        <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                        <span>
                          {otpStatusMessage}
                          {otpProvider ? ` (Delivered via ${otpProvider})` : ''}
                        </span>
                      </div>
                    )}

                    {otpError && (
                      <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs flex items-center gap-2 font-semibold">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        <span>{otpError}</span>
                      </div>
                    )}

                    <form onSubmit={handleVerifyEmailOtp} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCode}
                        onChange={e => {
                          setOtpCode(e.target.value.replace(/\D+/g, '').slice(0, 6));
                          if (otpError) setOtpError('');
                        }}
                        placeholder="Enter 6-digit Email OTP"
                        className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-mono font-bold tracking-[0.25em] text-center sm:text-left text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                      />
                      <button
                        type="submit"
                        disabled={otpVerifying || otpCode.trim().length !== 6 || !otpChallengeId}
                        className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold text-xs inline-flex items-center justify-center gap-2 shadow-sm"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>{otpVerifying ? 'Verifying OTP...' : 'Verify Email OTP & Unlock Ballot'}</span>
                      </button>
                    </form>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Check your inbox and spam/junk folder for the ElectraChain security email.</span>
                      <button
                        type="button"
                        disabled={otpSending || otpCooldownSec > 0}
                        onClick={handleSendEmailOtp}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-800 dark:text-slate-200 font-semibold inline-flex items-center gap-1.5"
                      >
                        <RefreshCw className={`w-3 h-3 ${otpSending ? 'animate-spin' : ''}`} />
                        <span>
                          {otpSending
                            ? 'Sending Email OTP...'
                            : otpCooldownSec > 0
                              ? `Resend OTP in ${otpCooldownSec}s`
                              : otpSent
                                ? 'Resend Email OTP'
                                : 'Send Email OTP'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          ) : (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5 text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <p className="font-bold">
                    {currentUser.faceReviewStatus === 'manual_approved' && !faceVerificationId
                      ? 'Identity Verified by Officer Approval — Ballot Unlocked'
                      : 'Face Verification & Registered Email OTP Verified — Ballot Unlocked'}
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                    Your live camera capture matched your registered Voter ID photo and your email OTP was verified. Select your candidate below to cast your vote.
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold">
                ✓ Ballot Unlocked
              </span>
            </div>
          )}
        </div>
      )}

      {/* Error Alert */}
      {errorMessage && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-800 dark:text-rose-300 text-xs flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Candidate Selection List (Preserved Iconic EVM Ballot Paper) */}
      {!voteReceipt && (
        <div ref={ballotSectionRef} className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Select Your Candidate</span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">
                {canInteractWithBallot
                  ? '(Tap candidate to select)'
                  : faceVerified
                    ? '(Verify the registered email OTP above to unlock ballot)'
                    : '(Complete face verification & email OTP above to unlock ballot)'}
              </span>
            </h2>
            <span className="text-[11px] text-amber-700 dark:text-amber-400 font-mono font-semibold">Ballot Paper #01</span>
          </div>

          {/* Citizen & Accessibility Guidance Bar */}
          <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-500/30 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-blue-950 dark:text-blue-200">
              <Volume2 className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
              <span><strong>Audio Assistance for All Citizens:</strong> Click the speaker icon 🔊 next to any candidate to hear their name & symbol read aloud.</span>
            </div>
            <span className="text-[11px] font-mono text-amber-800 dark:text-amber-300 font-semibold">
              EVM Ballot Unit #1
            </span>
          </div>

          <div className="space-y-3">
            {(!currentElection || currentElection.candidates.length === 0) ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400 flex items-center justify-center">
                  <Users className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  No official nominees currently listed for {currentElection?.constituency || 'this election'}.
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                  Select any active Indian election above or browse all 8 Indian election tiers with pre-loaded official candidates.
                </p>
                <button
                  type="button"
                  onClick={() => setCurrentTab('candidates')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold"
                >
                  <span>Browse Official Indian Candidates</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : currentElection.candidates.map((candidate, index) => {
              const isSelected = selectedCandidateId === candidate.id;

              return (
                <div
                  key={candidate.id}
                  onClick={() => {
                    playClickSound();
                    handleSelectCandidate(candidate.id);
                  }}
                  className={`p-3 sm:p-4 rounded-2xl border transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 select-none ${
                    isSelected
                      ? 'bg-blue-50 dark:bg-blue-600/20 border-blue-500 dark:border-blue-400 shadow-lg shadow-blue-500/10 ring-2 ring-blue-500 cursor-pointer'
                      : canInteractWithBallot
                        ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-slate-700 hover:bg-slate-50/70 shadow-sm cursor-pointer'
                        : 'bg-slate-100/80 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800/50 opacity-60 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center gap-3.5 flex-1 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center font-mono font-bold text-slate-700 dark:text-slate-300 text-sm flex-shrink-0">
                      {String(index + 1).padStart(2, '0')}
                    </div>

                    {candidate.avatarUrl ? (
                      <img
                        src={candidate.avatarUrl}
                        alt={candidate.name}
                        className="w-12 h-12 rounded-xl object-cover border-2 border-slate-200 dark:border-slate-700 flex-shrink-0 shadow-sm"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-700 to-indigo-700 text-white font-bold text-sm flex items-center justify-center border-2 border-blue-200 dark:border-blue-700 flex-shrink-0 shadow-sm">
                        {candidate.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base truncate">
                          {candidate.name}
                        </h3>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            const dict = translations[language] || translations.en;
                            const voiceText = dict.announceCandidate(
                              index + 1,
                              candidate.name,
                              candidate.party,
                              candidate.symbol
                            );
                            speakText(voiceText, language);
                          }}
                          className="p-1.5 rounded-lg bg-amber-50 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-slate-700 border border-amber-200 dark:border-transparent text-amber-800 dark:text-amber-400 transition-colors flex items-center gap-1 text-[11px]"
                          title="Listen to candidate details in your mother tongue"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline font-sans text-[10px] font-medium">
                            {(translations[language] || translations.en).listenAudio}
                          </span>
                        </button>
                      </div>

                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 truncate">
                        {candidate.party}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                        {candidate.manifesto[0]}
                      </p>
                    </div>
                  </div>

                  {/* Symbol, Glowing Red LED & Iconic Blue EVM Button */}
                  <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <div className="text-right hidden md:block">
                        <span className="text-[9px] text-slate-500 dark:text-slate-400 uppercase font-mono block">Symbol</span>
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{candidate.symbol}</span>
                      </div>
                      <div
                        className="w-12 h-12 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-2xl shadow-inner flex-shrink-0"
                        title={candidate.symbol}
                      >
                        {candidate.symbolIcon}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 px-2">
                      <div
                        className={`w-3.5 h-3.5 rounded-full transition-all duration-300 ${
                          isSelected
                            ? 'bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.9)] animate-pulse'
                            : 'bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700'
                        }`}
                        title={isSelected ? 'Selected candidate indicator LED (ON)' : 'Indicator LED (OFF)'}
                      />
                    </div>

                    <button
                      type="button"
                      disabled={!canInteractWithBallot}
                      onClick={e => {
                        e.stopPropagation();
                        playClickSound();
                        handleSelectCandidate(candidate.id);
                      }}
                      className={`px-4 sm:px-6 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-md active:scale-95 disabled:opacity-50 ${
                        isSelected
                          ? 'bg-blue-600 text-white shadow-blue-500/40 ring-2 ring-blue-300 dark:ring-white/50'
                          : 'bg-blue-700 hover:bg-blue-600 text-white shadow-blue-800/25'
                      }`}
                    >
                      <Vote className="w-3.5 h-3.5" />
                      <span>{isSelected ? 'SELECTED ✓' : 'VOTE BLUE'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Submit Vote Action Bar */}
      {!voteReceipt && (
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-md dark:shadow-xl">
          <div className="space-y-1 text-center sm:text-left">
            <h4 className="font-bold text-slate-900 dark:text-white text-sm">Review & Cast Confidential Ballot</h4>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {selectedCandidateId
                ? `Selected: ${currentElection?.candidates.find(c => c.id === selectedCandidateId)?.name}`
                : 'No candidate selected yet.'}
            </p>
          </div>

          <button
            type="button"
            disabled={!canInteractWithBallot || !selectedCandidateId || isMining}
            onClick={handleInitiateVote}
            className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 hover:from-blue-600 hover:to-indigo-600 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg shadow-blue-700/25 transition-all"
          >
            <Vote className="w-4 h-4 text-amber-300" />
            <span>Cast Confidential Vote</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Confirmation Modal */}
      {showConfirmModal && currentElection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-slate-950/85 backdrop-blur-md animate-fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-lg w-full p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex items-center gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-lg">Final Vote Submission Confirmation</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Verify your selection carefully — final once sealed</p>
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
              <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 tracking-wider">Your Confidential Candidate Choice</span>
              {(() => {
                const cand = currentElection.candidates.find(c => c.id === selectedCandidateId);
                return (
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="text-2xl p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                        {cand?.symbolIcon}
                      </div>
                      <div>
                        <p className="font-bold text-slate-900 dark:text-white text-base">{cand?.name}</p>
                        <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">{cand?.party}</p>
                      </div>
                    </div>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{cand?.symbol}</span>
                  </div>
                );
              })()}
            </div>

            <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300 bg-blue-50 dark:bg-blue-950/40 p-4 rounded-xl border border-blue-200 dark:border-blue-500/20">
              <p className="font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                <span>Cryptographic Ballot Secrecy & One-Vote Guarantees:</span>
              </p>
              <ul className="space-y-1 list-disc list-inside text-[11px] text-slate-700 dark:text-slate-300">
                <li>Your Voter ID and candidate selection are NEVER written in plaintext to the public blockchain.</li>
                <li>An atomic server nullifier guarantees one vote per voter per election even under concurrent requests.</li>
                <li>You will receive a downloadable PDF receipt & QR code that proves inclusion without revealing your choice.</li>
              </ul>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs"
              >
                Cancel / Change
              </button>
              <button
                type="button"
                onClick={handleConfirmAndCast}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-600 hover:to-indigo-600 text-white font-bold text-xs shadow-lg shadow-blue-700/25 flex items-center gap-2"
              >
                <Vote className="w-4 h-4 text-amber-300" />
                <span>Confirm & Seal Anonymous Ballot</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mining Spinner Overlay */}
      {isMining && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-slate-950/90 backdrop-blur-md">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-md w-full p-8 text-center space-y-6 shadow-2xl">
            <div className="relative flex items-center justify-center w-20 h-20 mx-auto">
              <div className="absolute inset-0 rounded-full border-4 border-blue-500/20 animate-ping" />
              <div className="w-16 h-16 rounded-full border-4 border-blue-600 border-t-amber-500 animate-spin flex items-center justify-center" />
              <Blocks className="w-7 h-7 text-blue-700 dark:text-white absolute" />
            </div>

            <div className="space-y-2">
              <h3 className="font-extrabold text-slate-900 dark:text-white text-lg">Sealing Anonymous Ballot</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 font-mono animate-pulse">
                {miningStep}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Official Cryptographic Vote Verification Receipt + QR + PDF */}
      {voteReceipt && (
        <div className="bg-gradient-to-br from-white via-emerald-50/40 to-blue-50/40 dark:from-slate-900 dark:via-blue-950/40 dark:to-slate-900 border-2 border-emerald-400 dark:border-emerald-500/40 rounded-3xl p-6 sm:p-8 space-y-6 shadow-xl dark:shadow-2xl animate-fade-in">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
                  Vote Successfully Sealed on Blockchain!
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {voteReceipt.electionTitle} • {voteReceipt.constituency}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono font-bold px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30">
                Block #{voteReceipt.blockNumber}
              </span>
              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                Ballot Choice Private
              </span>
            </div>
          </div>

          {/* Highlighted Receipt Reference + QR Code */}
          <div className="bg-slate-50 dark:bg-slate-950 rounded-2xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800/80 pb-3 text-[11px] font-mono">
              <span className="uppercase tracking-wider font-bold text-slate-700 dark:text-slate-300">
                Privacy-Safe Proof-of-Inclusion Certificate
              </span>
              <span>Candidate, Party &amp; Face Photo Excluded</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              <div className="md:col-span-2 space-y-4">
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shadow-sm font-mono">
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block uppercase">
                      Unique Receipt Reference Number:
                    </span>
                    <span className="text-base sm:text-xl font-bold text-amber-700 dark:text-amber-400 tracking-wider">
                      {voteReceipt.receiptCode}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyReceipt}
                    className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
                    title="Copy Receipt Code"
                  >
                    {copiedReceipt ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                {/* Structured Voter Information & Election Information */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-800 dark:text-blue-300 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Voter Information</span>
                    </div>
                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Full Name:</span>
                        <span className="font-semibold text-slate-900 dark:text-white text-right">
                          {voteReceipt.voterFullName || currentUser?.fullName || 'Verified Voter'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Masked EPIC / ID:</span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">
                          {maskEpicDisplay(voteReceipt.maskedEpic || currentUser?.epicNumber)}
                        </span>
                      </div>
                      {typeof voteReceipt.voterAge === 'number' && voteReceipt.voterAge >= 18 && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Age:</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-200">
                            {voteReceipt.voterAge} years
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Face Verification:</span>
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          {voteReceipt.faceVerificationStatus || 'Successful'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-800 dark:text-blue-300 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>Election Information</span>
                    </div>
                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Election:</span>
                        <span className="font-semibold text-slate-900 dark:text-white text-right">
                          {voteReceipt.electionTitle}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Identifier:</span>
                        <span className="font-mono text-slate-800 dark:text-slate-200 text-right truncate max-w-[150px]">
                          {voteReceipt.electionId}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Constituency:</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-200 text-right">
                          {voteReceipt.constituency}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500">Accepted Time:</span>
                        <span className="text-slate-900 dark:text-slate-200 text-right">
                          {new Date(voteReceipt.issuedAt).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {receiptQrDataUrl && (
                <div className="flex flex-col items-center justify-center p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
                  <img src={receiptQrDataUrl} alt="Scannable Receipt Verification QR" className="w-32 h-32" />
                  <span className="text-[10px] font-sans font-semibold text-slate-700 mt-2 flex items-center gap-1">
                    <QrCode className="w-3 h-3 text-blue-700" />
                    Scan to Verify Authenticity
                  </span>
                  <span className="text-[9px] text-slate-500 text-center mt-0.5">
                    Zero PII or choice in QR
                  </span>
                </div>
              )}
            </div>

            {/* Blockchain Verification Details */}
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-1.5">
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-800 dark:text-blue-300">
                  <Blocks className="w-3.5 h-3.5" />
                  <span>Blockchain Verification</span>
                </span>
                <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400">
                  Block #{voteReceipt.blockNumber}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-[11px]">
                <div className="space-y-1">
                  <span className="text-[10px] text-slate-500 uppercase">Ledger Transaction Hash:</span>
                  <p className="text-blue-700 dark:text-blue-300 break-all bg-slate-50 dark:bg-slate-950 p-2 rounded-lg border border-slate-200 dark:border-slate-800">
                    {voteReceipt.txHash}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] text-slate-500 uppercase">Cryptographic Receipt Hash:</span>
                  <p className="text-slate-700 dark:text-slate-300 break-all bg-slate-50 dark:bg-slate-950 p-2 rounded-lg border border-slate-200 dark:border-slate-800">
                    {voteReceipt.receiptHash}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Separate SMS & Email Delivery Status with Honest Retry */}
          {(() => {
            const smsStatus = voteReceipt.smsDeliveryStatus || (deliverySummary?.sms?.delivered ? 'Sent' : deliverySummary?.sms ? 'Failed' : 'Pending');
            const emailStatus = voteReceipt.emailDeliveryStatus || (deliverySummary?.email?.delivered ? 'Sent' : deliverySummary?.email ? 'Failed' : 'Pending');
            const smsReason = voteReceipt.smsFailureReason || deliverySummary?.sms?.failureMessage;
            const emailReason = voteReceipt.emailFailureReason || deliverySummary?.email?.failureMessage;

            const badgeClass = (s: string) =>
              s === 'Sent'
                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                : s === 'Failed'
                  ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
                  : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30';

            return (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5 text-blue-600" />
                        <span>SMS Delivery</span>
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass(smsStatus)}`}>
                        SMS: {smsStatus}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      {smsStatus === 'Sent'
                        ? `Sent via ${deliverySummary?.sms?.provider || 'SMS Gateway'} with verification link.`
                        : smsReason || 'SMS confirmation pending or unavailable.'}
                    </p>
                    {smsStatus !== 'Sent' && (
                      <button
                        type="button"
                        disabled={retryingChannel !== null}
                        onClick={() => handleRetryReceiptDelivery('sms')}
                        className="self-start px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1.5"
                      >
                        <RefreshCw className={`w-3 h-3 ${retryingChannel === 'sms' ? 'animate-spin' : ''}`} />
                        <span>{retryingChannel === 'sms' ? 'Retrying SMS...' : 'Retry SMS Delivery'}</span>
                      </button>
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-blue-600" />
                        <span>Email + PDF Delivery</span>
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass(emailStatus)}`}>
                        Email: {emailStatus}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      {emailStatus === 'Sent'
                        ? `Sent via ${deliverySummary?.email?.provider || 'Email Gateway'} with PDF attachment.`
                        : emailReason || 'Email confirmation pending or unavailable.'}
                    </p>
                    {emailStatus !== 'Sent' && (
                      <button
                        type="button"
                        disabled={retryingChannel !== null}
                        onClick={() => handleRetryReceiptDelivery('email')}
                        className="self-start px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1.5"
                      >
                        <RefreshCw className={`w-3 h-3 ${retryingChannel === 'email' ? 'animate-spin' : ''}`} />
                        <span>{retryingChannel === 'email' ? 'Retrying Email...' : 'Retry Email + PDF'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {retryFeedback && (
                  <div
                    className={`p-2.5 rounded-xl text-[11px] font-medium border ${
                      retryFeedback.ok
                        ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {retryFeedback.text}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Handover to Next Citizen Button for Shared Phones */}
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/30 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <Smartphone className="w-5 h-5 text-amber-700 dark:text-amber-400 flex-shrink-0" />
              <div>
                <p className="font-bold text-slate-900 dark:text-white">Voting on a Family or Friend's Mobile?</p>
                <p className="text-slate-600 dark:text-slate-400 text-[11px]">Tap to immediately invalidate this session so the next citizen can vote in complete secrecy.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await ElectraChainStore.logout();
                setVoteReceipt(null);
                setSelectedCandidateId(null);
                setCurrentTab('vote');
              }}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/20 transition-all"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Hand Over Phone to Next Voter 🤝</span>
            </button>
          </div>

          {/* Action Buttons including Official PDF Receipt Download */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadVotingReceiptPdf(voteReceipt)}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download Official PDF Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Printer className="w-4 h-4" />
                <span>Print</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCurrentTab('verify-receipt')}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Search className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>Verify Receipt</span>
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab('explorer')}
                className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-blue-700/25 transition-all"
              >
                <Blocks className="w-4 h-4" />
                <span>Inspect Block #{voteReceipt.blockNumber}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
