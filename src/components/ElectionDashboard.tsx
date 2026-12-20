import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Vote,
  Users,
  BarChart3,
  Clock,
  Calendar,
  MapPin,
  Building2,
  TrendingUp,
  ChevronRight,
  UserCheck,
  FileText,
  Receipt,
  Bell,
  Phone,
  Mail,
  CheckCircle2,
  AlertCircle,
  Download,
  Eye,
  Upload,
  Camera,
  ShieldCheck,
  RefreshCw,
  MessageSquare,
  Blocks
} from 'lucide-react';
import {
  ElectraChainStore,
  findMatchingElectionForUser,
  electionMatchesUserConstituency,
  isElectionEligibleForUserGeography
} from '../services/store';
import { INDIAN_ELECTION_TYPES } from '../data/indianElectionsDataset';
import { apiRequest, fetchAuthorizedBlobUrl, maskEmail, maskMobile } from '../services/api';
import { downloadVotingReceiptPdf, maskEpicDisplay } from '../services/receiptPdf';
import { scanVoterIdCard, MAX_VOTER_ID_FILE_BYTES } from '../services/cardOcr';
import {
  Voter,
  SupportedLanguage,
  IdentityDocumentRecord,
  VotingReceiptRecord,
  NotificationRecord
} from '../types';
import { LiveFaceCapture } from './LiveFaceCapture';

interface ElectionDashboardProps {
  setCurrentTab: (tab: string) => void;
  currentUser: Voter | null;
  language: SupportedLanguage;
}

export const ElectionDashboard: React.FC<ElectionDashboardProps> = ({
  setCurrentTab,
  currentUser
}) => {
  const [section, setSection] = useState<'elections' | 'profile' | 'document' | 'receipts' | 'notifications'>('elections');
  const [filter, setFilter] = useState<'all' | 'active' | 'upcoming' | 'closed'>('all');
  const [tierFilter, setTierFilter] = useState<string>('All');
  const elections = ElectraChainStore.getElections();
  const [liveProviderStatus, setLiveProviderStatus] = useState(() => ElectraChainStore.getProviderStatus());
  const providerStatus = liveProviderStatus;

  // Voter personal dashboard payload fetched from /api/voter/me/dashboard
  const [myDocs, setMyDocs] = useState<IdentityDocumentRecord[]>([]);
  const [myReceipts, setMyReceipts] = useState<VotingReceiptRecord[]>([]);
  const [myNotifications, setMyNotifications] = useState<NotificationRecord[]>([]);
  const [docPreviewUrl, setDocPreviewUrl] = useState<string | null>(null);
  const [docPreviewMime, setDocPreviewMime] = useState<string>('');
  const [loadingDocPreview, setLoadingDocPreview] = useState(false);

  // Contact verification (Voting System Mobile & Email OTP)
  const [mobileChallengeId, setMobileChallengeId] = useState<string | null>(null);
  const [mobileOtp, setMobileOtp] = useState('');
  const [mobileMsg, setMobileMsg] = useState<{ ok: boolean; text: string; emailFallbackAvailable?: boolean } | null>(null);
  const [mobileCooldown, setMobileCooldown] = useState(0);
  const [mobileExpiresAt, setMobileExpiresAt] = useState<number | null>(null);
  const [emailChallengeId, setEmailChallengeId] = useState<string | null>(null);
  const [emailOtp, setEmailOtp] = useState('');
  const [emailMsg, setEmailMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailExpiresAt, setEmailExpiresAt] = useState<number | null>(null);
  const [otpSecondsTick, setOtpSecondsTick] = useState(() => Date.now());
  const [otpBusy, setOtpBusy] = useState<'mobile' | 'email' | null>(null);

  // Re-upload ID document from dashboard
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadFeedback, setUploadFeedback] = useState<string | null>(null);

  // Receipt SMS / Email delivery retry state
  const [retryingReceiptKey, setRetryingReceiptKey] = useState<string | null>(null);
  const [receiptRetryNotes, setReceiptRetryNotes] = useState<Record<string, { ok: boolean; text: string }>>({});

  const fetchVoterDashboard = useCallback(async () => {
    if (!currentUser) {
      setMyDocs([]);
      setMyReceipts([]);
      setMyNotifications([]);
      return;
    }
    try {
      const { ok, data } = await apiRequest<any>('/api/voter/me/dashboard');
      if (ok && data?.success) {
        setMyDocs(data.documents || []);
        setMyReceipts(data.receipts || []);
        setMyNotifications(data.notifications || []);
      }
    } catch {
      // ignore transient error
    }
  }, [currentUser?.id]);

  useEffect(() => {
    fetchVoterDashboard();
  }, [fetchVoterDashboard]);

  const handleRetryReceiptChannel = async (receiptCode: string, channel: 'sms' | 'email') => {
    const busyKey = `${receiptCode}:${channel}`;
    setRetryingReceiptKey(busyKey);
    try {
      const { data } = await apiRequest<any>(
        `/api/receipts/${encodeURIComponent(receiptCode)}/resend`,
        {
          method: 'POST',
          body: { channel }
        }
      );
      if (data?.receipt) {
        setMyReceipts(prev => prev.map(item => (item.receiptCode === receiptCode ? data.receipt : item)));
      }
      const outcome = channel === 'sms' ? data?.notifications?.sms : data?.notifications?.email;
      setReceiptRetryNotes(prev => ({
        ...prev,
        [receiptCode]: outcome?.delivered
          ? { ok: true, text: `${channel === 'sms' ? 'SMS' : 'Email + PDF'} sent via ${outcome.provider}.` }
          : {
              ok: false,
              text: outcome?.failureMessage || `${channel.toUpperCase()} delivery failed. Receipt stays safely saved.`
            }
      }));
      await fetchVoterDashboard();
    } catch {
      setReceiptRetryNotes(prev => ({
        ...prev,
        [receiptCode]: {
          ok: false,
          text: `Network error retrying ${channel.toUpperCase()}. Your vote and receipt remain intact.`
        }
      }));
    } finally {
      setRetryingReceiptKey(null);
    }
  };

  useEffect(() => {
    ElectraChainStore.hydrateFromServer();
  }, []);

  // Cleanup private document blob preview URL
  useEffect(() => {
    return () => {
      if (docPreviewUrl) URL.revokeObjectURL(docPreviewUrl);
    };
  }, [docPreviewUrl]);

  const filteredElections = elections
    .filter(e => {
      if (tierFilter !== 'All' && e.type !== tierFilter) return false;
      if (filter === 'all') return true;
      if (filter === 'closed') return e.status === 'closed' || e.status === 'completed';
      if (filter === 'upcoming') return e.status === 'upcoming' || e.status === 'scheduled';
      return e.status === filter;
    })
    .sort((a, b) => {
      const aRank = electionMatchesUserConstituency(a, currentUser) ? 2 : isElectionEligibleForUserGeography(a, currentUser) ? 1 : 0;
      const bRank = electionMatchesUserConstituency(b, currentUser) ? 2 : isElectionEligibleForUserGeography(b, currentUser) ? 1 : 0;
      return bRank - aRank;
    });

  const ledgerStats = ElectraChainStore.getLedgerStats();
  const blocks = ElectraChainStore.getBlocks();

  // Compute confirmed blockchain transactions dynamically (excluding failed/pending/duplicate txs)
  const confirmedTxHashes = new Set<string>();
  const confirmedByElectionFromBlocks: Record<string, number> = {};
  for (const b of blocks) {
    for (const tx of b.transactions || []) {
      if (String(tx.status || '').toLowerCase() === 'confirmed' && tx.txHash && !confirmedTxHashes.has(tx.txHash)) {
        confirmedTxHashes.add(tx.txHash);
        confirmedByElectionFromBlocks[tx.electionId] = (confirmedByElectionFromBlocks[tx.electionId] || 0) + 1;
      }
    }
  }

  const totalEligibleOverall = ledgerStats.totalEligibleVoters;
  const totalVotesCastOverall = Math.max(ledgerStats.totalBallotsMined, confirmedTxHashes.size);
  const uniqueVotersVotedOverall = ledgerStats.uniqueVotersVoted;
  const overallTurnout =
    totalEligibleOverall > 0
      ? Math.min(100, (uniqueVotersVotedOverall / totalEligibleOverall) * 100).toFixed(1)
      : ledgerStats.overallTurnoutRate.toFixed(1);

  // Active election countdown prioritized for logged-in voter's constituency
  const activeElection = findMatchingElectionForUser(elections, currentUser);
  const [timeLeft, setTimeLeft] = useState<{ d: number; h: number; m: number; s: number }>({ d: 0, h: 0, m: 0, s: 0 });
  const activeElectionEndDate = activeElection?.endDate;

  useEffect(() => {
    if (!activeElectionEndDate) return;

    const updateCountdown = () => {
      const end = new Date(activeElectionEndDate).getTime();
      const diff = Math.max(0, end - Date.now());
      setTimeLeft({
        d: Math.floor(diff / (1000 * 60 * 60 * 24)),
        h: Math.floor((diff / (1000 * 60 * 60)) % 24),
        m: Math.floor((diff / 1000 / 60) % 60),
        s: Math.floor((diff / 1000) % 60)
      });
    };
    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [activeElectionEndDate]);

  useEffect(() => {
    if (mobileCooldown <= 0 && emailCooldown <= 0) return;
    const timer = setInterval(() => {
      setMobileCooldown(prev => (prev > 1 ? prev - 1 : 0));
      setEmailCooldown(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [mobileCooldown, emailCooldown]);

  useEffect(() => {
    if (!mobileExpiresAt && !emailExpiresAt) return;
    const timer = setInterval(() => setOtpSecondsTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [mobileExpiresAt, emailExpiresAt]);

  const handleSendContactOtp = async (
    channel: 'mobile' | 'email',
    deliverViaEmail = false
  ) => {
    setOtpBusy(channel);
    if (channel === 'mobile') setMobileMsg(null);
    else setEmailMsg(null);

    try {
      const { ok, data } = await apiRequest<any>('/api/auth/contact/send-otp', {
        method: 'POST',
        body: { channel, deliverViaEmail }
      });

      if (data?.providerStatus) {
        setLiveProviderStatus(data.providerStatus);
      }

      if (ok && data?.success) {
        const payload = {
          ok: true,
          text: data.message
        };
        if (channel === 'mobile') {
          setMobileChallengeId(data.challengeId);
          setMobileOtp('');
          setMobileExpiresAt(typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + 5 * 60 * 1000);
          setMobileCooldown(data.cooldownSeconds || 30);
          setMobileMsg(payload);
        } else {
          setEmailChallengeId(data.challengeId);
          setEmailOtp('');
          setEmailExpiresAt(typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + 5 * 60 * 1000);
          setEmailCooldown(data.cooldownSeconds || 30);
          setEmailMsg(payload);
        }
      } else {
        const msg = {
          ok: false,
          text: data?.message || `Failed to send ${channel} verification code.`,
          emailFallbackAvailable: Boolean(data?.emailFallbackAvailable)
        };
        if (channel === 'mobile') {
          setMobileMsg(msg);
          if (typeof data?.cooldownRemainingSec === 'number' && data.cooldownRemainingSec > 0) {
            setMobileCooldown(data.cooldownRemainingSec);
          }
        } else {
          setEmailMsg({ ok: false, text: msg.text });
          if (typeof data?.cooldownRemainingSec === 'number' && data.cooldownRemainingSec > 0) {
            setEmailCooldown(data.cooldownRemainingSec);
          }
        }
      }
      await fetchVoterDashboard();
    } finally {
      setOtpBusy(null);
    }
  };

  const requestContactOtp = (channel: 'mobile' | 'email', deliverViaEmail = false) => {
    if (!currentUser) return;
    handleSendContactOtp(channel, deliverViaEmail);
  };

  const handleRequestOfflineContactVerify = async (channel: 'mobile' | 'email') => {
    setOtpBusy(channel);
    try {
      const { ok, data } = await apiRequest<any>('/api/auth/contact/request-offline-verify', {
        method: 'POST',
        body: { channel }
      });
      const msg = {
        ok: Boolean(ok && data?.success),
        text: data?.message || 'Officer contact verification requested.'
      };
      if (channel === 'mobile') setMobileMsg(msg);
      else setEmailMsg(msg);
      await fetchVoterDashboard();
    } finally {
      setOtpBusy(null);
    }
  };

  const handleVerifyContactOtp = async (channel: 'mobile' | 'email') => {
    const challengeId = channel === 'mobile' ? mobileChallengeId : emailChallengeId;
    const otp = channel === 'mobile' ? mobileOtp : emailOtp;
    if (!challengeId || otp.length !== 6) return;

    setOtpBusy(channel);
    try {
      const { ok, data } = await apiRequest<any>('/api/auth/contact/verify', {
        method: 'POST',
        body: { channel, challengeId, otp }
      });
      if (ok && data?.success) {
        if (channel === 'mobile') {
          setMobileMsg({ ok: true, text: data.message });
          setMobileChallengeId(null);
          setMobileOtp('');
        } else {
          setEmailMsg({ ok: true, text: data.message });
          setEmailChallengeId(null);
          setEmailOtp('');
        }
        if (data.voter) ElectraChainStore.setCurrentUser(data.voter);
        await ElectraChainStore.hydrateFromServer();
        await fetchVoterDashboard();
      } else {
        const msg = { ok: false, text: data?.message || 'Verification failed.' };
        if (channel === 'mobile') setMobileMsg(msg);
        else setEmailMsg(msg);
      }
    } finally {
      setOtpBusy(null);
    }
  };

  const handleInspectPrivateDoc = async (doc: IdentityDocumentRecord) => {
    setLoadingDocPreview(true);
    try {
      if (docPreviewUrl) URL.revokeObjectURL(docPreviewUrl);
      const url = await fetchAuthorizedBlobUrl(`/api/documents/${encodeURIComponent(doc.id)}/content`);
      setDocPreviewUrl(url);
      setDocPreviewMime(doc.mimeType);
    } finally {
      setLoadingDocPreview(false);
    }
  };

  const handleUploadNewDoc = async (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_VOTER_ID_FILE_BYTES) {
      setUploadFeedback('Maximum file size exceeded (limit 5 MB)');
      if (uploadInputRef.current) uploadInputRef.current.value = '';
      return;
    }
    setUploadingDoc(true);
    setUploadFeedback('Validating and scanning Voter ID card...');
    try {
      const scanned = await scanVoterIdCard(file);
      if (scanned.rejected) {
        setUploadFeedback(scanned.errorMessage || 'Uploaded file was rejected. Please upload a clear Voter ID card.');
        return;
      }

      const fd = new FormData();
      fd.append('document', scanned.normalizedFile);
      fd.append('ocrStatus', scanned.ocrStatus);
      fd.append('ocrExtractedText', scanned.readableSummary);
      fd.append('ocrExtractedEpic', scanned.epicNumber);
      if (scanned.fullName) fd.append('ocrExtractedName', scanned.fullName);

      const { ok, data } = await apiRequest<any>('/api/documents/upload', {
        method: 'POST',
        body: fd,
        isFormData: true
      });
      setUploadFeedback(data?.message || (ok ? 'Voter ID card accepted and stored privately.' : 'Upload failed.'));
      if (ok && data?.voter) {
        ElectraChainStore.setCurrentUser(data.voter);
      }
      await ElectraChainStore.hydrateFromServer();
      await fetchVoterDashboard();
    } finally {
      setUploadingDoc(false);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-8 py-6">
      {/* Dashboard Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Election Tracking & Voter Dashboard
            </h1>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-semibold">
              Live Monitoring
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Real-time turnout analytics, voter identity/contact verification, private ID documents, PDF receipts, and notification history.
          </p>
        </div>

        {/* Voter Quick Status Pill */}
        {currentUser && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm rounded-xl px-4 py-2.5 flex items-center gap-3">
            <div className={`w-3 h-3 rounded-full ${
              currentUser.verificationStatus === 'verified' ? 'bg-emerald-500 dark:bg-emerald-400 animate-pulse' : 'bg-amber-500 dark:bg-amber-400'
            }`} />
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-200">
                {currentUser.fullName} ({currentUser.epicNumber})
              </p>
              <p className="text-[10px] text-slate-600 dark:text-slate-400">
                Constituency: <strong className="text-slate-800 dark:text-slate-200">{currentUser.constituency}</strong> • Status:{' '}
                <span
                  className={`uppercase font-mono font-semibold ${
                    currentUser.verificationStatus === 'verified'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : currentUser.verificationStatus === 'ineligible'
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {currentUser.verificationStatus}
                </span>
                {currentUser.hasVotedElections.length > 0 && ' • Ballot Cast'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Voter Self-Service Navigation Strip (Additive PRD Dashboard Sections) */}
      {currentUser && (
        <div className="flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3 overflow-x-auto text-xs">
          {[
            { id: 'elections', label: 'Elections & Turnout', icon: Building2 },
            { id: 'profile', label: 'My Profile, OTP & Face', icon: UserCheck },
            { id: 'document', label: `My Voter ID (${myDocs.length})`, icon: FileText },
            { id: 'receipts', label: `My Receipts (${myReceipts.length})`, icon: Receipt },
            { id: 'notifications', label: `Notifications (${myNotifications.length})`, icon: Bell }
          ].map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id as any)}
                className={`px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  section === tab.id
                    ? 'bg-blue-700 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* SECTION 1: Preserved Elections & Turnout Dashboard */}
      {section === 'elections' && (
        <>
          {/* Primary KPI Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 text-xs font-medium">
                <span>Active Elections</span>
                <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold font-mono text-slate-900 dark:text-white">
                {elections.filter(e => e.status === 'active').length}
              </p>
              <p className="text-[11px] text-blue-700 dark:text-blue-400">Open for remote digital balloting</p>
            </div>

            <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 text-xs font-medium">
                <span>Registered Eligible Electors</span>
                <Users className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold font-mono text-slate-900 dark:text-white">
                {totalEligibleOverall.toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {uniqueVotersVotedOverall.toLocaleString()} unique voters verified &amp; cast
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 text-xs font-medium">
                <span>Total Ballots Mined</span>
                <Vote className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold font-mono text-amber-700 dark:text-amber-400">
                {totalVotesCastOverall.toLocaleString()}
              </p>
              <p className="text-[11px] text-amber-700 dark:text-amber-300/80">Confirmed blockchain transactions</p>
            </div>

            <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 text-xs font-medium">
                <span>Overall Turnout Rate</span>
                <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold font-mono text-emerald-700 dark:text-emerald-400">
                {overallTurnout}%
              </p>
              <div className="w-full bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden mt-2">
                <div
                  className="bg-emerald-600 dark:bg-emerald-400 h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, Number(overallTurnout))}%` }}
                />
              </div>
            </div>
          </div>

          {/* Featured Active Election Countdown Banner */}
          {activeElection && (
            <div className="bg-gradient-to-r from-blue-50 via-white to-amber-50 dark:from-blue-950/70 dark:via-slate-900 dark:to-amber-950/40 rounded-2xl border border-blue-200 dark:border-blue-500/25 p-6 shadow-sm dark:shadow-xl flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 font-semibold">
                    {currentUser && electionMatchesUserConstituency(activeElection, currentUser)
                      ? 'Your Constituency Window'
                      : 'Primary Election Window'}
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mt-1">
                  {activeElection.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Constituency: <span className="text-slate-900 dark:text-slate-200 font-medium">{activeElection.constituency}</span> • Closing: {new Date(activeElection.endDate).toLocaleDateString()} ({activeElection.timezone || 'Asia/Kolkata'})
                </p>
              </div>

              <div className="flex items-center gap-4">
                <div className="text-center font-mono">
                  <span className="text-[10px] text-slate-600 dark:text-slate-400 uppercase tracking-wider block mb-1">Polls Close In</span>
                  <div className="flex items-center gap-1.5 text-base sm:text-lg font-bold text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800">
                    <span className="text-amber-700 dark:text-amber-400">{timeLeft.d}d</span>
                    <span>:</span>
                    <span>{String(timeLeft.h).padStart(2, '0')}h</span>
                    <span>:</span>
                    <span>{String(timeLeft.m).padStart(2, '0')}m</span>
                    <span>:</span>
                    <span className="text-blue-700 dark:text-blue-400">{String(timeLeft.s).padStart(2, '0')}s</span>
                  </div>
                </div>

                <button
                  onClick={() => setCurrentTab('vote')}
                  className="px-5 py-3 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-600 hover:to-indigo-600 text-white font-semibold text-xs shadow-md shadow-blue-700/20 flex items-center gap-2 transition-all"
                >
                  <Vote className="w-4 h-4" />
                  <span>Enter Booth</span>
                </button>
              </div>
            </div>
          )}

          {/* Election Cards Section with Filters & Provenance Badges */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Indian Election Catalog (Citizens of India)</h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  8 direct citizen-eligible tiers (Lok Sabha, Vidhan Sabha, Gram/Samiti/Zila Panchayats, Municipal Corp/Council, Nagar Panchayat) &amp; 3 restricted indirect tiers.
                </p>
              </div>
              <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                {(['all', 'active', 'upcoming', 'closed'] as const).map(tab => (
                  <button
                    key={tab}
                    onClick={() => setFilter(tab)}
                    className={`px-3 py-1 rounded-lg capitalize font-medium transition-colors ${
                      filter === tab ? 'bg-blue-700 dark:bg-blue-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {(['All', ...INDIAN_ELECTION_TYPES] as const).map(tier => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                    tierFilter === tier
                      ? 'bg-blue-700 text-white'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {tier === 'All' ? 'All Tiers' : tier}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredElections.map(election => {
                const confirmedVotes =
                  ledgerStats.confirmedByElection[election.id] ??
                  confirmedByElectionFromBlocks[election.id] ??
                  election.confirmedBallots ??
                  election.totalVotesCast;
                const registeredEligible =
                  election.registeredEligibleVoters ??
                  ledgerStats.eligibleVotersByElection[election.id] ??
                  0;
                const uniqueVotersInElection =
                  election.uniqueVotersVoted ??
                  ledgerStats.uniqueVotersByElection[election.id] ??
                  0;
                const turnoutPercent =
                  registeredEligible > 0
                    ? Math.min(100, (uniqueVotersInElection / registeredEligible) * 100).toFixed(1)
                    : '0.0';
                const isUserVoted = currentUser?.hasVotedElections.includes(election.id);
                const matchesConstituency = electionMatchesUserConstituency(election, currentUser);
                const geoEligible = isElectionEligibleForUserGeography(election, currentUser);

                return (
                  <div
                    key={election.id}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-slate-700 transition-all p-6 flex flex-col justify-between space-y-5 shadow-sm hover:shadow-md dark:shadow-lg group"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/20 font-semibold uppercase">
                            {election.type}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded font-bold uppercase bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                            Verified
                          </span>
                        </div>
                        <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase ${
                          election.status === 'active'
                            ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                            : election.status === 'upcoming' || election.status === 'scheduled'
                              ? 'bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30'
                              : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                        }`}>
                          {election.status}
                        </span>
                      </div>

                      <h3 className="font-bold text-slate-900 dark:text-white text-base group-hover:text-blue-700 dark:group-hover:text-blue-300 transition-colors leading-snug">
                        {election.title}
                      </h3>

                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {election.description}
                      </p>

                      <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 font-mono">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="flex items-center gap-1.5 truncate">
                            <MapPin className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                            <span className="truncate">{election.constituency}</span>
                          </span>
                          {currentUser && (
                            <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold whitespace-nowrap ${
                              matchesConstituency && geoEligible
                                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : geoEligible
                                  ? 'bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300'
                                  : 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
                            }`}>
                              {matchesConstituency && geoEligible
                                ? 'Your Constituency (Eligible)'
                                : geoEligible
                                  ? 'Eligible Tier'
                                  : 'Not Eligible (Indirect)'}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-500" />
                          <span>{new Date(election.startDate).toLocaleDateString()} - {new Date(election.endDate).toLocaleDateString()}</span>
                        </div>
                        <p className="text-[10px] text-slate-500 truncate">
                          Source: {election.sourceReference || 'Electoral Commission Registry'}
                        </p>
                      </div>

                      <div className="pt-2 space-y-1.5">
                        <div className="flex justify-between text-[11px] font-mono">
                          <span className="text-slate-600 dark:text-slate-400">Turnout:</span>
                          <span className="text-amber-700 dark:text-amber-400 font-bold">{turnoutPercent}%</span>
                        </div>
                        <div className="w-full bg-slate-100 dark:bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-200 dark:border-slate-800">
                          <div
                            className="bg-gradient-to-r from-blue-600 to-amber-500 h-full rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(100, Number(turnoutPercent))}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                          <span>{confirmedVotes.toLocaleString()} confirmed ballots</span>
                          <span>{registeredEligible.toLocaleString()} registered eligible</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800/80 space-y-3">
                      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                        <span>{election.candidates.length} Candidates</span>
                        <div className="flex -space-x-2">
                          {election.candidates.map(c =>
                            c.avatarUrl ? (
                              <img
                                key={c.id}
                                src={c.avatarUrl}
                                alt={c.name}
                                className="w-6 h-6 rounded-full border-2 border-white dark:border-slate-900 object-cover"
                              />
                            ) : (
                              <div
                                key={c.id}
                                title={c.name}
                                className="w-6 h-6 rounded-full border-2 border-white dark:border-slate-900 bg-blue-700 text-white text-[9px] font-bold flex items-center justify-center"
                              >
                                {c.name.slice(0, 2).toUpperCase()}
                              </div>
                            )
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {election.status === 'active' ? (
                          <button
                            onClick={() => setCurrentTab('vote')}
                            className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                              isUserVoted
                                ? 'bg-purple-50 dark:bg-purple-900/40 border border-purple-200 dark:border-purple-500/30 text-purple-700 dark:text-purple-300'
                                : 'bg-blue-700 hover:bg-blue-600 text-white shadow-sm'
                            }`}
                          >
                            <Vote className="w-3.5 h-3.5" />
                            <span>{isUserVoted ? 'Vote Recorded' : 'Cast Ballot'}</span>
                          </button>
                        ) : election.status === 'closed' || election.status === 'completed' ? (
                          <button
                            onClick={() => setCurrentTab('results')}
                            className="flex-1 py-2 px-3 rounded-xl bg-amber-50 dark:bg-amber-500/20 hover:bg-amber-100 border border-amber-300 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                          >
                            <BarChart3 className="w-3.5 h-3.5" />
                            <span>View Results</span>
                          </button>
                        ) : (
                          <button
                            disabled
                            className="flex-1 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-not-allowed"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>Opens Soon</span>
                          </button>
                        )}

                        <button
                          onClick={() => setCurrentTab('candidates')}
                          className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
                          title="Inspect Candidate Manifestos"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* SECTION 2: My Profile, Real Contact Verification (SMS & Email OTP) & Face Enrollment */}
      {section === 'profile' && currentUser && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Demographic & Constituency Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm">
              <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                <span>My Electoral Profile & Constituency</span>
              </h3>
              <div className="space-y-2 text-xs font-mono">
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Full Name:</span>
                  <span className="font-sans font-bold text-slate-900 dark:text-white">{currentUser.fullName}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Voter ID / EPIC:</span>
                  <span className="text-blue-700 dark:text-blue-400 font-bold">{currentUser.epicNumber}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Gender:</span>
                  <span className="text-slate-900 dark:text-slate-200">{currentUser.gender || 'Prefer not to say'}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Date of Birth:</span>
                  <span className="text-slate-900 dark:text-slate-200">{currentUser.dob}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Constituency:</span>
                  <span className="text-slate-900 dark:text-slate-200 text-right">{currentUser.constituency}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-slate-500">Roll Verification Status:</span>
                  <span
                    className={`uppercase font-bold ${
                      currentUser.verificationStatus === 'verified'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : currentUser.verificationStatus === 'ineligible'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {currentUser.verificationStatus}
                  </span>
                </div>
              </div>
            </div>

            {/* Real Mobile & Email Ownership Verification */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 shadow-sm">
              <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <span>Real Mobile & Email Ownership Verification</span>
              </h3>

              {/* Mobile OTP Block */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{maskMobile(currentUser.mobile)}</p>
                      <p className="text-[11px] text-slate-500">
                        {providerStatus.sms.configured
                          ? `${providerStatus.sms.provider}: Ready for live SMS OTP delivery`
                          : 'SMS unavailable — gateway not configured'}
                      </p>
                    </div>
                  </div>
                  {currentUser.mobileVerified ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={otpBusy === 'mobile' || mobileCooldown > 0}
                        onClick={() => requestContactOtp('mobile', false)}
                        className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-semibold text-[11px]"
                      >
                        {otpBusy === 'mobile'
                          ? 'Sending...'
                          : mobileCooldown > 0
                            ? `Resend (${mobileCooldown}s)`
                            : mobileChallengeId
                              ? 'Resend SMS OTP'
                              : 'Send SMS OTP'}
                      </button>
                      {!providerStatus.sms.configured && providerStatus.email.configured && (
                        <button
                          type="button"
                          disabled={otpBusy === 'mobile' || mobileCooldown > 0}
                          onClick={() => requestContactOtp('mobile', true)}
                          className="px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-600 disabled:opacity-50 text-white font-semibold text-[11px]"
                        >
                          Use Email Fallback
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={otpBusy === 'mobile'}
                        onClick={() => handleRequestOfflineContactVerify('mobile')}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold text-[11px]"
                      >
                        {otpBusy === 'mobile' ? 'Submitting...' : 'Officer Check'}
                      </button>
                    </div>
                  )}
                </div>

                {mobileMsg && (
                  <div className={`text-[11px] space-y-1.5 ${mobileMsg.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-300'}`}>
                    <p>{mobileMsg.text}</p>
                    {!mobileMsg.ok && mobileMsg.emailFallbackAvailable && (
                      <button
                        type="button"
                        disabled={otpBusy === 'mobile' || mobileCooldown > 0}
                        onClick={() => requestContactOtp('mobile', true)}
                        className="px-2.5 py-1 rounded bg-blue-700 hover:bg-blue-600 text-white font-semibold text-[11px]"
                      >
                        Send Verification OTP to {maskEmail(currentUser.email)}
                      </button>
                    )}
                  </div>
                )}

                {mobileChallengeId && !currentUser.mobileVerified && (
                  <div className="space-y-2">
                    {mobileExpiresAt && (
                      <p className="text-[10px] font-mono text-slate-500">
                        {mobileExpiresAt > otpSecondsTick
                          ? `Code valid for ${Math.floor((mobileExpiresAt - otpSecondsTick) / 60000)}m ${String(Math.ceil(((mobileExpiresAt - otpSecondsTick) % 60000) / 1000)).padStart(2, '0')}s • Single-use`
                          : 'OTP expired — please resend a fresh code.'}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={6}
                        placeholder="6-digit verification code"
                        value={mobileOtp}
                        onChange={e => setMobileOtp(e.target.value.replace(/\D/g, ''))}
                        className="flex-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 font-mono text-xs"
                      />
                      <button
                        type="button"
                        disabled={otpBusy === 'mobile' || mobileOtp.length !== 6}
                        onClick={() => handleVerifyContactOtp('mobile')}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-xs"
                      >
                        Confirm
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Email OTP Block */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Mail className="w-4 h-4 text-blue-700 dark:text-blue-400 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">{maskEmail(currentUser.email)}</p>
                      <p className="text-[11px] text-slate-500">
                        {providerStatus.email.configured
                          ? `${providerStatus.email.provider}: Ready for live email codes`
                          : 'Email unavailable — provider not configured'}
                      </p>
                    </div>
                  </div>
                  {currentUser.emailVerified ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] flex items-center gap-1 flex-shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={otpBusy === 'email' || emailCooldown > 0}
                        onClick={() => requestContactOtp('email', true)}
                        className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-semibold text-[11px] flex-shrink-0"
                      >
                        {otpBusy === 'email'
                          ? 'Sending...'
                          : emailCooldown > 0
                            ? `Resend (${emailCooldown}s)`
                            : emailChallengeId
                              ? 'Resend Email OTP'
                              : 'Send Email OTP'}
                      </button>
                      <button
                        type="button"
                        disabled={otpBusy === 'email'}
                        onClick={() => handleRequestOfflineContactVerify('email')}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold text-[11px] flex-shrink-0"
                      >
                        {otpBusy === 'email' ? 'Submitting...' : 'Officer Check'}
                      </button>
                    </div>
                  )}
                </div>

                {emailMsg && (
                  <div className={`text-[11px] space-y-1 ${emailMsg.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-300'}`}>
                    <p>{emailMsg.text}</p>
                  </div>
                )}

                {emailChallengeId && !currentUser.emailVerified && (
                  <div className="space-y-2">
                    {emailExpiresAt && (
                      <p className="text-[10px] font-mono text-slate-500">
                        {emailExpiresAt > otpSecondsTick
                          ? `Code valid for ${Math.floor((emailExpiresAt - otpSecondsTick) / 60000)}m ${String(Math.ceil(((emailExpiresAt - otpSecondsTick) % 60000) / 1000)).padStart(2, '0')}s • Single-use`
                          : 'OTP expired — please resend a fresh code.'}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={6}
                        placeholder="6-digit email code"
                        value={emailOtp}
                        onChange={e => setEmailOtp(e.target.value.replace(/\D/g, ''))}
                        className="flex-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 font-mono text-xs"
                      />
                      <button
                        type="button"
                        disabled={otpBusy === 'email' || emailOtp.length !== 6}
                        onClick={() => handleVerifyContactOtp('email')}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-xs"
                      >
                        Confirm
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Live Camera Face Reference Enrollment */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                <Camera className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                <span>Live Face Reference Enrollment (Off-Chain Biometric Security)</span>
              </h3>
              <span className={`text-xs font-mono font-bold px-2.5 py-1 rounded-full ${
                currentUser.faceEnrolled
                  ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
              }`}>
                {currentUser.faceEnrolled ? '✓ Face Template Enrolled' : 'Not Yet Enrolled'}
              </span>
            </div>
            <LiveFaceCapture
              mode="enroll"
              onSuccess={async () => {
                await ElectraChainStore.hydrateFromServer();
                await fetchVoterDashboard();
              }}
            />
          </div>
        </div>
      )}

      {/* SECTION 3: My Voter ID Document (Private Storage + OCR Discrepancies + Auth-Gated Preview) */}
      {section === 'document' && currentUser && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                <span>My Voter ID Document & OCR Verification</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Uploaded identity documents are stored privately off-chain with access controls and 90-day retention.
              </p>
            </div>
            <div>
              <input
                ref={uploadInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf,image/*,application/pdf"
                onChange={e => handleUploadNewDoc(e.target.files?.[0] || null)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingDoc}
                onClick={() => uploadInputRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingDoc ? 'Scanning & Uploading...' : 'Upload / Replace Voter ID'}</span>
              </button>
            </div>
          </div>

          {uploadFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-medium ${
                /exceeded|rejected|blurry|not a voter id|failed/i.test(uploadFeedback)
                  ? 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 font-semibold'
                  : 'bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30 text-blue-900 dark:text-blue-200'
              }`}
            >
              {uploadFeedback}
            </div>
          )}

          {myDocs.length === 0 ? (
            <div className="p-8 text-center rounded-xl bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500">
              No Voter ID document uploaded yet. Upload a JPG, PNG, or PDF above for OCR inspection and Verification Officer review.
            </div>
          ) : (
            <div className="space-y-3">
              {myDocs.map(doc => (
                <div key={doc.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{doc.fileName}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        Uploaded {new Date(doc.uploadedAt).toLocaleString()} • {(doc.fileSize / 1024).toFixed(1)} KB • OCR: {doc.ocrStatus}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                        doc.reviewStatus === 'approved'
                          ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                          : doc.reviewStatus === 'rejected' || doc.reviewStatus === 'mismatch_flagged'
                            ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                            : 'bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300'
                      }`}>
                        {doc.reviewStatus}
                      </span>
                      <button
                        type="button"
                        disabled={loadingDocPreview}
                        onClick={() => handleInspectPrivateDoc(doc)}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View Private File</span>
                      </button>
                    </div>
                  </div>

                  {doc.ocrExtractedEpic && (
                    <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                      OCR Extracted Voter ID: <strong className="text-slate-900 dark:text-white">{doc.ocrExtractedEpic}</strong>
                    </p>
                  )}

                  {doc.discrepancies.length > 0 && (
                    <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-300 text-[11px]">
                      <p className="font-bold">OCR / Review Notices:</p>
                      <ul className="list-disc pl-4 mt-1 space-y-0.5">
                        {doc.discrepancies.map((d, i) => <li key={i}>{d}</li>)}
                      </ul>
                    </div>
                  )}

                  {doc.reviewReason && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      Officer Note: <strong className="text-slate-900 dark:text-slate-200">{doc.reviewReason}</strong>
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {docPreviewUrl && (
            <div className="p-4 rounded-xl bg-slate-900 text-white space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Authorized Private Document Preview (Bearer Token Protected)</span>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(docPreviewUrl);
                    setDocPreviewUrl(null);
                  }}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs"
                >
                  Close Preview
                </button>
              </div>
              {docPreviewMime.startsWith('image/') ? (
                <img src={docPreviewUrl} alt="Private Voter ID" className="max-h-80 rounded-lg mx-auto border border-slate-700" />
              ) : (
                <iframe src={docPreviewUrl} title="Private Voter ID PDF" className="w-full h-80 rounded-lg bg-white" />
              )}
            </div>
          )}
        </div>
      )}

      {/* SECTION 4: My Receipts (Official PDF Download + Ledger Verification + Delivery Retry) */}
      {section === 'receipts' && currentUser && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
              <Receipt className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <span>My Privacy-Safe Voting Receipts</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Download official PDF receipts, inspect blockchain inclusion, and retry SMS or Email + PDF delivery if needed. Receipts never reveal your candidate choice.
            </p>
          </div>

          {myReceipts.length === 0 ? (
            <div className="p-8 text-center rounded-xl bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500">
              You have not cast any ballots yet. Cast a ballot in the Voting Booth to generate a verifiable PDF receipt.
            </div>
          ) : (
            <div className="space-y-4">
              {myReceipts.map(r => {
                const smsStatus = r.smsDeliveryStatus || 'Pending';
                const emailStatus = r.emailDeliveryStatus || 'Pending';
                const retryNote = receiptRetryNotes[r.receiptCode];
                const badgeStyle = (st: string) =>
                  st === 'Sent'
                    ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                    : st === 'Failed'
                      ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
                      : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30';

                return (
                  <div key={r.receiptCode} className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-amber-700 dark:text-amber-400 text-sm">{r.receiptCode}</span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold uppercase">
                            Block #{r.blockNumber}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeStyle(smsStatus)}`}>
                            SMS: {smsStatus}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeStyle(emailStatus)}`}>
                            Email: {emailStatus}
                          </span>
                        </div>
                        <p className="font-semibold text-slate-900 dark:text-white">{r.electionTitle}</p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {r.constituency} • {new Date(r.issuedAt).toLocaleString()}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => downloadVotingReceiptPdf(r)}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCurrentTab('verify-receipt')}
                          className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold"
                        >
                          Verify QR / Ledger
                        </button>
                      </div>
                    </div>

                    {/* Structured Voter, Election & Blockchain Verification Details */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                        <span className="font-bold text-blue-800 dark:text-blue-300 uppercase text-[10px] flex items-center gap-1">
                          <UserCheck className="w-3 h-3" /> Voter Information
                        </span>
                        <p><span className="text-slate-500">Name:</span> <strong className="text-slate-900 dark:text-white">{r.voterFullName || currentUser.fullName}</strong></p>
                        <p><span className="text-slate-500">Masked EPIC:</span> <span className="font-mono">{maskEpicDisplay(r.maskedEpic || currentUser.epicNumber)}</span></p>
                        {typeof r.voterAge === 'number' && r.voterAge >= 18 && (
                          <p><span className="text-slate-500">Age:</span> {r.voterAge} years</p>
                        )}
                        <p><span className="text-slate-500">Face Check:</span> <strong className="text-emerald-700 dark:text-emerald-400">{r.faceVerificationStatus || 'Successful'}</strong></p>
                      </div>

                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                        <span className="font-bold text-blue-800 dark:text-blue-300 uppercase text-[10px] flex items-center gap-1">
                          <Building2 className="w-3 h-3" /> Election Information
                        </span>
                        <p><span className="text-slate-500">Election ID:</span> <span className="font-mono">{r.electionId}</span></p>
                        <p><span className="text-slate-500">Constituency:</span> {r.constituency}</p>
                        <p><span className="text-slate-500">Accepted:</span> {new Date(r.issuedAt).toLocaleString()}</p>
                        <p className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">Candidate &amp; Party Strictly Private</p>
                      </div>

                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1 font-mono">
                        <span className="font-bold font-sans text-blue-800 dark:text-blue-300 uppercase text-[10px] flex items-center gap-1">
                          <Blocks className="w-3 h-3" /> Blockchain Verification
                        </span>
                        <p className="truncate"><span className="text-slate-500 font-sans">Block:</span> #{r.blockNumber}</p>
                        <p className="truncate text-blue-700 dark:text-blue-300" title={r.txHash}><span className="text-slate-500 font-sans">Tx:</span> {r.txHash}</p>
                        <p className="truncate text-slate-600 dark:text-slate-400" title={r.receiptHash}><span className="text-slate-500 font-sans">Hash:</span> {r.receiptHash}</p>
                      </div>
                    </div>

                    {/* Honest Delivery Status + Retry Controls */}
                    {(smsStatus !== 'Sent' || emailStatus !== 'Sent' || r.smsFailureReason || r.emailFailureReason || retryNote) && (
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5 text-slate-600 dark:text-slate-400">
                            {smsStatus !== 'Sent' && (
                              <p><strong className="text-rose-700 dark:text-rose-300">SMS {smsStatus}:</strong> {r.smsFailureReason || 'Awaiting delivery'}</p>
                            )}
                            {emailStatus !== 'Sent' && (
                              <p><strong className="text-rose-700 dark:text-rose-300">Email {emailStatus}:</strong> {r.emailFailureReason || 'Awaiting delivery'}</p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {smsStatus !== 'Sent' && (
                              <button
                                type="button"
                                disabled={retryingReceiptKey !== null}
                                onClick={() => handleRetryReceiptChannel(r.receiptCode, 'sms')}
                                className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-semibold flex items-center gap-1.5"
                              >
                                <RefreshCw className={`w-3 h-3 ${retryingReceiptKey === `${r.receiptCode}:sms` ? 'animate-spin' : ''}`} />
                                <MessageSquare className="w-3 h-3" />
                                <span>{retryingReceiptKey === `${r.receiptCode}:sms` ? 'Sending SMS...' : 'Retry SMS'}</span>
                              </button>
                            )}
                            {emailStatus !== 'Sent' && (
                              <button
                                type="button"
                                disabled={retryingReceiptKey !== null}
                                onClick={() => handleRetryReceiptChannel(r.receiptCode, 'email')}
                                className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-semibold flex items-center gap-1.5"
                              >
                                <RefreshCw className={`w-3 h-3 ${retryingReceiptKey === `${r.receiptCode}:email` ? 'animate-spin' : ''}`} />
                                <Mail className="w-3 h-3" />
                                <span>{retryingReceiptKey === `${r.receiptCode}:email` ? 'Sending Email...' : 'Retry Email + PDF'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                        {retryNote && (
                          <p className={retryNote.ok ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                            {retryNote.text}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 5: Notification History (Honest SMS/Email Delivery Log) */}
      {section === 'notifications' && currentUser && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
              <Bell className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              <span>Notification Delivery History (SMS & Email)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Every SMS and email trigger is logged honestly with real provider status and redacted OTP codes.
            </p>
          </div>

          {myNotifications.length === 0 ? (
            <div className="p-8 text-center rounded-xl bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500">
              No SMS or email notifications recorded for this account yet.
            </div>
          ) : (
            <div className="space-y-2.5 text-xs">
              {myNotifications.map(n => (
                <div key={n.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono">
                      <span className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 text-[10px] font-bold uppercase">
                        {n.channel}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white">{n.triggerType}</span>
                      <span className="text-slate-500 text-[11px]">→ {n.recipientMasked}</span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">{n.summary}</p>
                    {n.failureMessage && (
                      <p className="text-[11px] text-rose-700 dark:text-rose-400 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>{n.failureMessage}</span>
                      </p>
                    )}
                  </div>
                  <div className="text-right font-mono">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      n.status === 'sent' || n.status === 'delivered'
                        ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
                    }`}>
                      {n.status}
                    </span>
                    <p className="text-[10px] text-slate-500 mt-1">{new Date(n.createdAt).toLocaleString()}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

    </div>
  );
};
