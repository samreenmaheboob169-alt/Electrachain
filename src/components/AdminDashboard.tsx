import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  Users,
  Plus,
  Building2,
  RefreshCw,
  Clock,
  Layers,
  FileText,
  Camera,
  MapPin,
  Bell,
  Eye,
  CheckCircle2,
  XCircle,
  Server,
  Mail,
  Phone,
  Send
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';
import { INDIAN_ELECTION_TYPES } from '../data/indianElectionsDataset';
import { apiRequest, fetchAuthorizedBlobUrl } from '../services/api';
import {
  Election,
  Voter,
  ConstituencyRecord,
  IdentityDocumentRecord,
  FaceVerificationRecord,
  NotificationRecord,
  ProviderStatusSummary,
  LedgerStatsSummary
} from '../types';

interface AdminDashboardProps {
  setCurrentTab: (tab: string) => void;
  currentUser: Voter | null;
}

type AdminTab =
  | 'overview'
  | 'elections'
  | 'voters'
  | 'documents'
  | 'face-reviews'
  | 'constituencies'
  | 'notifications'
  | 'alerts'
  | 'audit';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ setCurrentTab, currentUser }) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [faceReviewBusyId, setFaceReviewBusyId] = useState<string | null>(null);

  // Server-backed admin overview state
  const [voters, setVoters] = useState<Voter[]>([]);
  const [elections, setElections] = useState<Election[]>(ElectraChainStore.getElections());
  const [documents, setDocuments] = useState<Array<IdentityDocumentRecord & { voterName?: string; epicNumber?: string }>>([]);
  const [faceReviews, setFaceReviews] = useState<Array<FaceVerificationRecord & { voterName?: string; epicNumber?: string }>>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [constituencies, setConstituencies] = useState<ConstituencyRecord[]>(ElectraChainStore.getConstituencies());
  const [providerStatus, setProviderStatus] = useState<ProviderStatusSummary>(ElectraChainStore.getProviderStatus());
  const [ledgerStats, setLedgerStats] = useState<LedgerStatsSummary>(() => ElectraChainStore.getLedgerStats());

  // Private document modal viewer for Verification Officers
  const [previewDoc, setPreviewDoc] = useState<{ url: string; mime: string; name: string } | null>(null);

  // Add constituency form
  const [newConst, setNewConst] = useState({
    officialCode: '',
    name: '',
    district: '',
    state: '',
    sourceReference: ''
  });

  // Live Email & SMS OTP Gateway configuration (saved encrypted on server)
  const [emailMode, setEmailMode] = useState<'gmail' | 'smtp' | 'resend'>('gmail');
  const [gmailUser, setGmailUser] = useState('');
  const [gmailAppPassword, setGmailAppPassword] = useState('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [smtpFrom, setSmtpFrom] = useState('');
  const [resendApiKey, setResendApiKey] = useState('');
  const [resendFrom, setResendFrom] = useState('');
  const [testEmailRecipient, setTestEmailRecipient] = useState('');
  const [emailCfgBusy, setEmailCfgBusy] = useState(false);
  const [emailCfgFeedback, setEmailCfgFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [smsGatewayMode, setSmsGatewayMode] = useState<'fast2sms' | 'msg91' | 'twilio'>('fast2sms');
  const [fast2smsApiKey, setFast2smsApiKey] = useState('');
  const [fast2smsTemplateId, setFast2smsTemplateId] = useState('');
  const [msg91AuthKey, setMsg91AuthKey] = useState('');
  const [msg91TemplateId, setMsg91TemplateId] = useState('');
  const [msg91SenderId, setMsg91SenderId] = useState('');
  const [twilioSid, setTwilioSid] = useState('');
  const [twilioAuthToken, setTwilioAuthToken] = useState('');
  const [twilioFromNumber, setTwilioFromNumber] = useState('');
  const [testSmsRecipient, setTestSmsRecipient] = useState('');
  const [smsCfgBusy, setSmsCfgBusy] = useState(false);
  const [smsCfgFeedback, setSmsCfgFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Create Election form state (with provenance, dates, timezone)
  const [newElection, setNewElection] = useState({
    title: '',
    type: 'Lok Sabha' as Election['type'],
    constituencyId: constituencies[0]?.id || 'const-north-09',
    constituency: constituencies[0]?.name || 'Bengaluru North (Lok Sabha)',
    description: '',
    sourceReference: 'Election Commission of India Notification #2026-01',
    timezone: 'Asia/Kolkata',
    status: 'active' as Election['status'],
    startDate: new Date().toISOString().slice(0, 16),
    endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
    candidate1Name: '',
    candidate1Party: '',
    candidate1Symbol: 'Torch of Unity',
    candidate2Name: '',
    candidate2Party: '',
    candidate2Symbol: 'Wheel of Progress'
  });

  const alerts = ElectraChainStore.getAlerts();
  const auditLogs = ElectraChainStore.getAuditLogs();
  const blocks = ElectraChainStore.getBlocks();

  const loadAdminOverview = useCallback(async () => {
    try {
      const { ok, data } = await apiRequest<any>('/api/admin/overview');
      if (ok && data?.success) {
        setVoters(data.voters || []);
        setElections(data.elections || []);
        setDocuments(data.documents || []);
        setFaceReviews(data.faceReviews || []);
        setNotifications(data.notifications || []);
        setConstituencies(data.constituencies || []);
        if (data.ledgerStats) {
          setLedgerStats(data.ledgerStats);
          ElectraChainStore.setLedgerStats(data.ledgerStats);
        }
        if (data.providerStatus) setProviderStatus(data.providerStatus);
      }
    } catch {
      // keep fallback state
    }
  }, []);

  useEffect(() => {
    ElectraChainStore.hydrateFromServer();
    loadAdminOverview();
  }, [loadAdminOverview, currentUser?.id]);

  useEffect(() => {
    return () => {
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
    };
  }, [previewDoc]);

  const refreshAll = async (msg?: string) => {
    if (msg) setStatusMessage(msg);
    await ElectraChainStore.hydrateFromServer();
    await loadAdminOverview();
  };

  const handleUpdateElectionStatus = async (electionId: string, status: Election['status'], resultsPublished?: boolean) => {
    const { ok, data } = await apiRequest<any>(`/api/admin/elections/${encodeURIComponent(electionId)}/status`, {
      method: 'PATCH',
      body: { status, resultsPublished }
    });
    if (ok && data?.success) {
      await refreshAll(`Election updated to ${status.toUpperCase()}.`);
      if (resultsPublished) setCurrentTab('results');
    } else {
      setStatusMessage(data?.message || 'Failed to update election status.');
    }
  };

  const handleToggleVoterVerification = async (
    voterId: string,
    status: 'verified' | 'pending' | 'needs_correction' | 'rejected' | 'ineligible'
  ) => {
    const { ok, data } = await apiRequest<any>(`/api/admin/voters/${encodeURIComponent(voterId)}/status`, {
      method: 'POST',
      body: { status }
    });
    if (ok && data?.success) {
      await refreshAll(`Voter status updated to ${status.toUpperCase()}.`);
    } else {
      setStatusMessage(data?.message || 'Failed to update voter status.');
    }
  };

  const handleReviewDocument = async (docId: string, decision: 'approved' | 'rejected') => {
    const reason = decision === 'approved' ? 'Verified against submitted ID document.' : 'Document details did not match registration; resubmission requested.';
    const { ok, data } = await apiRequest<any>(`/api/admin/documents/${encodeURIComponent(docId)}/review`, {
      method: 'POST',
      body: { decision, reason }
    });
    if (ok && data?.success) {
      await refreshAll(data.message);
    } else {
      setStatusMessage(data?.message || 'Document review action failed.');
    }
  };

  const handleOpenPrivateDoc = async (doc: IdentityDocumentRecord) => {
    const url = await fetchAuthorizedBlobUrl(`/api/documents/${encodeURIComponent(doc.id)}/content`);
    if (url) {
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
      setPreviewDoc({ url, mime: doc.mimeType, name: doc.fileName });
    } else {
      setStatusMessage('Unable to load private document file.');
    }
  };

  const handleFaceReviewDecision = async (reviewId: string, decision: 'approved' | 'rejected') => {
    setFaceReviewBusyId(reviewId);
    try {
      const { ok, data } = await apiRequest<any>(`/api/admin/face-reviews/${encodeURIComponent(reviewId)}/decision`, {
        method: 'POST',
        body: {
          decision,
          reason:
            decision === 'approved'
              ? 'Identity approved by Verification Officer.'
              : 'Manual identity verification rejected.'
        }
      });
      if (ok && data?.success) {
        await refreshAll(data.message);
      } else {
        setStatusMessage(data?.message || 'Identity review decision failed.');
      }
    } catch {
      setStatusMessage('Network error updating identity review decision.');
    } finally {
      setFaceReviewBusyId(null);
    }
  };

  const handleAddConstituency = async (e: React.FormEvent) => {
    e.preventDefault();
    const { ok, data } = await apiRequest<any>('/api/admin/constituencies', {
      method: 'POST',
      body: { ...newConst, verificationStatus: 'verified' }
    });
    if (ok && data?.success) {
      setNewConst({ officialCode: '', name: '', district: '', state: '', sourceReference: '' });
      await refreshAll('New constituency record added.');
    } else {
      setStatusMessage(data?.message || 'Failed to add constituency.');
    }
  };

  const handleResolveAlert = async (alertId: string) => {
    await apiRequest(`/api/admin/alerts/${encodeURIComponent(alertId)}/resolve`, { method: 'POST' });
    await refreshAll('Security alert marked resolved.');
  };

  const handleSaveEmailGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailCfgBusy(true);
    setEmailCfgFeedback(null);
    try {
      const { ok, data } = await apiRequest<any>('/api/admin/providers/configure-email', {
        method: 'POST',
        body: {
          mode: emailMode,
          gmailUser,
          gmailAppPassword,
          smtpHost,
          smtpPort: Number(smtpPort || 587),
          smtpUser,
          smtpPass,
          smtpFrom,
          resendApiKey,
          resendFrom
        }
      });
      setEmailCfgFeedback({ ok: Boolean(ok && data?.success), text: data?.message || 'Unable to verify email gateway.' });
      if (ok && data?.success) {
        setGmailAppPassword('');
        setSmtpPass('');
        setResendApiKey('');
        await refreshAll(data.message);
      }
    } catch {
      setEmailCfgFeedback({ ok: false, text: 'Network error verifying email gateway.' });
    } finally {
      setEmailCfgBusy(false);
    }
  };

  const handleSendAdminTestEmail = async () => {
    if (!testEmailRecipient.trim()) return;
    setEmailCfgBusy(true);
    setEmailCfgFeedback(null);
    try {
      const { ok, data } = await apiRequest<any>('/api/admin/providers/test-email', {
        method: 'POST',
        body: { toEmail: testEmailRecipient.trim() }
      });
      setEmailCfgFeedback({ ok: Boolean(ok && data?.success), text: data?.message || 'Test email failed.' });
      await refreshAll();
    } catch {
      setEmailCfgFeedback({ ok: false, text: 'Network error sending test email.' });
    } finally {
      setEmailCfgBusy(false);
    }
  };

  const handleSaveSmsGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    setSmsCfgBusy(true);
    setSmsCfgFeedback(null);
    try {
      const { ok, data } = await apiRequest<any>('/api/admin/providers/configure-sms', {
        method: 'POST',
        body: {
          provider: smsGatewayMode,
          fast2smsApiKey,
          fast2smsTemplateId,
          msg91AuthKey,
          msg91TemplateId,
          msg91SenderId,
          twilioSid,
          twilioAuthToken,
          twilioFromNumber
        }
      });
      setSmsCfgFeedback({ ok: Boolean(ok && data?.success), text: data?.message || 'Unable to save SMS gateway.' });
      if (ok && data?.success) {
        setFast2smsApiKey('');
        setMsg91AuthKey('');
        setTwilioAuthToken('');
        await refreshAll(data.message);
      }
    } catch {
      setSmsCfgFeedback({ ok: false, text: 'Network error saving SMS gateway.' });
    } finally {
      setSmsCfgBusy(false);
    }
  };

  const handleSendAdminTestSms = async () => {
    if (!testSmsRecipient.trim()) return;
    setSmsCfgBusy(true);
    setSmsCfgFeedback(null);
    try {
      const { ok, data } = await apiRequest<any>('/api/admin/providers/test-sms', {
        method: 'POST',
        body: { toMobile: testSmsRecipient.trim() }
      });
      setSmsCfgFeedback({ ok: Boolean(ok && data?.success), text: data?.message || 'Test SMS failed.' });
      await refreshAll();
    } catch {
      setSmsCfgFeedback({ ok: false, text: 'Network error sending test SMS.' });
    } finally {
      setSmsCfgBusy(false);
    }
  };

  const handleClearGateway = async (type: 'email' | 'sms') => {
    const { ok, data } = await apiRequest<any>(`/api/admin/providers/${type}`, { method: 'DELETE' });
    if (type === 'email') {
      setEmailCfgFeedback({ ok: Boolean(ok && data?.success), text: data?.message || 'Cleared.' });
    } else {
      setSmsCfgFeedback({ ok: Boolean(ok && data?.success), text: data?.message || 'Cleared.' });
    }
    if (ok && data?.success) {
      await refreshAll(data.message);
    }
  };

  const handleCreateElectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newElection.title.trim() || !newElection.constituency.trim() || !newElection.sourceReference.trim()) return;

    const candidateEntries = [
      newElection.candidate1Name.trim()
        ? {
            name: newElection.candidate1Name.trim(),
            party: newElection.candidate1Party.trim() || 'Independent',
            symbol: newElection.candidate1Symbol.trim() || 'Torch of Unity',
            symbolIcon: '🌟'
          }
        : null,
      newElection.candidate2Name.trim()
        ? {
            name: newElection.candidate2Name.trim(),
            party: newElection.candidate2Party.trim() || 'Independent',
            symbol: newElection.candidate2Symbol.trim() || 'Wheel of Progress',
            symbolIcon: '⚙️'
          }
        : null
    ].filter(Boolean);

    const selectedConst = constituencies.find(c => c.id === newElection.constituencyId);
    const { ok, data } = await apiRequest<any>('/api/admin/elections', {
      method: 'POST',
      body: {
        title: newElection.title.trim(),
        type: newElection.type,
        description: newElection.description.trim() || 'Chartered under ElectraChain administrative protocol.',
        constituencyId: selectedConst?.id || newElection.constituencyId,
        constituency: selectedConst?.name || newElection.constituency.trim(),
        state: selectedConst?.state || 'Karnataka',
        district: selectedConst?.district || 'Bengaluru North',
        startDate: new Date(newElection.startDate).toISOString(),
        endDate: new Date(newElection.endDate).toISOString(),
        timezone: newElection.timezone,
        status: newElection.status,
        sourceType: 'admin_verified',
        sourceReference: newElection.sourceReference.trim(),
        isDemo: false,
        candidates: candidateEntries
      }
    });

    if (ok && data?.success) {
      setShowCreateModal(false);
      await refreshAll(`Election "${newElection.title}" created and saved to server database.`);
    } else {
      setStatusMessage(data?.message || 'Failed to create election.');
    }
  };

  const pendingDocsCount = documents.filter(d => d.reviewStatus === 'pending_review' || d.reviewStatus === 'mismatch_flagged').length;
  const pendingFaceCount = faceReviews.filter(f => f.reviewDecision === 'pending').length;

  return (
    <div className="space-y-8 py-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Election Authority & Verification Officer Portal
            </h1>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 font-semibold">
              Server RBAC Protected
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Review private Voter ID documents, approve manual identity verifications, manage constituencies & election lifecycles, and monitor SMS/Email delivery.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create New Election</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              await ElectraChainStore.resetDemoData();
              setCurrentTab('home');
            }}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reset Ledger</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between">
          <span>{statusMessage}</span>
          <button type="button" onClick={() => setStatusMessage(null)} className="text-blue-700 dark:text-blue-300 font-bold">✕</button>
        </div>
      )}

      {/* Admin Nav Tabs */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3 overflow-x-auto text-xs">
        {[
          { id: 'overview', label: 'Overview', icon: Layers },
          { id: 'documents', label: `ID Docs (${pendingDocsCount})`, icon: FileText },
          { id: 'face-reviews', label: `Face Reviews (${pendingFaceCount})`, icon: Camera },
          { id: 'elections', label: `Elections (${elections.length})`, icon: Building2 },
          { id: 'voters', label: `Electoral Roll (${voters.length})`, icon: Users },
          { id: 'constituencies', label: `Constituencies (${constituencies.length})`, icon: MapPin },
          { id: 'notifications', label: `Providers & SMS/Email`, icon: Bell },
          { id: 'alerts', label: `Alerts (${alerts.filter(a => !a.resolved).length})`, icon: ShieldAlert },
          { id: 'audit', label: `Audit (${auditLogs.length})`, icon: Clock }
        ].map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as AdminTab)}
              className={`px-3.5 py-2 rounded-xl font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-blue-700 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Overview Metrics */}
      {activeTab === 'overview' && (() => {
        const eligibleRollVoters = voters.filter(
          v => v.role === 'voter' && v.verificationStatus !== 'ineligible' && v.verificationStatus !== 'rejected'
        );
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
        const totalBallotsMined = Math.max(ledgerStats.totalBallotsMined, confirmedTxHashes.size);
        const totalEligibleCount = ledgerStats.totalEligibleVoters || eligibleRollVoters.length;
        const uniqueVotedCount = ledgerStats.uniqueVotersVoted;
        const overallTurnoutPct =
          totalEligibleCount > 0
            ? Math.min(100, (uniqueVotedCount / totalEligibleCount) * 100).toFixed(1)
            : ledgerStats.overallTurnoutRate.toFixed(1);

        return (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1 shadow-sm">
              <span className="text-[10px] text-slate-500 uppercase font-mono">Total Ballots Mined</span>
              <p className="text-2xl font-bold font-mono text-amber-700 dark:text-amber-400">
                {totalBallotsMined.toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Confirmed blockchain transactions (Block #{Math.max(0, blocks.length - 1)})
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1 shadow-sm">
              <span className="text-[10px] text-slate-500 uppercase font-mono">Overall Turnout Rate</span>
              <p className="text-2xl font-bold font-mono text-emerald-700 dark:text-emerald-400">
                {overallTurnoutPct}%
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {uniqueVotedCount.toLocaleString()} / {totalEligibleCount.toLocaleString()} unique eligible voters
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1 shadow-sm">
              <span className="text-[10px] text-slate-500 uppercase font-mono">Registered Electors</span>
              <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white">{eligibleRollVoters.length}</p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                {eligibleRollVoters.filter(v => v.verificationStatus === 'verified').length} verified eligible electors
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1 shadow-sm">
              <span className="text-[10px] text-slate-500 uppercase font-mono">Pending ID / Face Queues</span>
              <p className="text-2xl font-bold font-mono text-amber-700 dark:text-amber-400">
                {pendingDocsCount + pendingFaceCount}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {pendingDocsCount} ID docs • {pendingFaceCount} face reviews
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1 shadow-sm">
              <span className="text-[10px] text-slate-500 uppercase font-mono">Security Incidents</span>
              <p className="text-2xl font-bold font-mono text-rose-700 dark:text-rose-400">
                {alerts.filter(a => !a.resolved).length} Active
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">Monitored server-side</p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1 shadow-sm">
              <span className="text-[10px] text-slate-500 uppercase font-mono">Blockchain Height</span>
              <p className="text-2xl font-bold font-mono text-blue-700 dark:text-blue-400">#{Math.max(0, blocks.length - 1)}</p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400">SQLite ledger synchronized</p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
            <h3 className="font-bold text-slate-900 dark:text-white text-base">Elections Lifecycle Management</h3>
            <div className="space-y-3">
              {elections.map(election => {
                const confirmedVotes =
                  ledgerStats.confirmedByElection[election.id] ??
                  confirmedByElectionFromBlocks[election.id] ??
                  election.confirmedBallots ??
                  election.totalVotesCast;
                const regEligible =
                  election.registeredEligibleVoters ??
                  ledgerStats.eligibleVotersByElection[election.id] ??
                  0;
                const uniqueInElec =
                  election.uniqueVotersVoted ??
                  ledgerStats.uniqueVotersByElection[election.id] ??
                  0;
                const elecTurnout =
                  regEligible > 0 ? Math.min(100, (uniqueInElec / regEligible) * 100).toFixed(1) : '0.0';
                return (
                <div key={election.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-bold text-slate-900 dark:text-white text-sm">{election.title}</h4>
                      <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase ${
                        election.status === 'active' ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}>
                        {election.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {confirmedVotes.toLocaleString()} confirmed ballots • {elecTurnout}% turnout ({uniqueInElec}/{regEligible} eligible) • {election.constituency} ({election.id})
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {election.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateElectionStatus(election.id, 'closed')}
                        className="px-3.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-500/20 border border-amber-300 text-amber-800 dark:text-amber-300 text-xs font-semibold"
                      >
                        Close Polls
                      </button>
                    )}
                    {election.status !== 'active' && election.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateElectionStatus(election.id, 'active')}
                        className="px-3.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/20 border border-blue-300 text-blue-800 dark:text-blue-300 text-xs font-semibold"
                      >
                        Activate
                      </button>
                    )}
                    {election.status === 'closed' && !election.resultsPublished && (
                      <button
                        type="button"
                        onClick={() => handleUpdateElectionStatus(election.id, 'completed', true)}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                      >
                        Publish Results
                      </button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        </div>
        );
      })()}

      {/* Tab 2: Voter ID Document Review Queue (Private Storage + OCR Discrepancies) */}
      {activeTab === 'documents' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-bold text-slate-900 dark:text-white text-base">Voter ID Document & OCR Review Queue</h3>
            <p className="text-xs text-slate-500">Inspect uploaded Voter ID documents via private officer-gated streams and review OCR mismatch flags.</p>
          </div>

          {documents.length === 0 ? (
            <p className="text-xs text-slate-500 p-6 text-center bg-slate-50 dark:bg-slate-950 rounded-xl">
              No Voter ID documents submitted yet. Register a new voter with an uploaded ID card to test officer document review.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {documents.map(doc => (
                <div key={doc.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">
                        {doc.voterName || doc.voterId} <span className="font-mono text-blue-700 dark:text-blue-400">({doc.epicNumber})</span>
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        File: {doc.fileName} • OCR Extracted EPIC: {doc.ocrExtractedEpic || 'None'} • Status: {doc.reviewStatus}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenPrivateDoc(doc)}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" /> Inspect File
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewDocument(doc.id, 'approved')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewDocument(doc.id, 'rejected')}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </div>
                  </div>
                  {doc.discrepancies.length > 0 && (
                    <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-300 text-[11px]">
                      {doc.discrepancies.join(' • ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {previewDoc && (
            <div className="p-4 rounded-xl bg-slate-900 text-white space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Officer Private View: {previewDoc.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewDoc.url);
                    setPreviewDoc(null);
                  }}
                  className="px-2.5 py-1 rounded bg-slate-800"
                >
                  Close
                </button>
              </div>
              {previewDoc.mime.startsWith('image/') ? (
                <img src={previewDoc.url} alt={previewDoc.name} className="max-h-96 mx-auto rounded-lg" />
              ) : (
                <iframe src={previewDoc.url} title={previewDoc.name} className="w-full h-96 bg-white rounded-lg" />
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Manual Identity & Flagged Face Review Queue */}
      {activeTab === 'face-reviews' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base">Identity &amp; Manual Face Verification Queue</h3>
              <p className="text-xs text-slate-500">Review inconclusive live face matches and accessible manual verification fallback requests.</p>
            </div>
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              Pending: {pendingFaceCount} • Total: {faceReviews.length}
            </span>
          </div>

          {faceReviews.length === 0 ? (
            <p className="text-xs text-slate-500 p-6 text-center bg-slate-50 dark:bg-slate-950 rounded-xl">
              No pending manual face/identity review requests.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {[...faceReviews]
                .sort((a, b) => {
                  const aPending = a.reviewDecision === 'pending' ? 0 : 1;
                  const bPending = b.reviewDecision === 'pending' ? 0 : 1;
                  return aPending - bPending;
                })
                .map(f => {
                  const isBusy = faceReviewBusyId === f.id;
                  const isApproved = f.reviewDecision === 'approved';
                  const isRejected = f.reviewDecision === 'rejected';
                  const isPending = !isApproved && !isRejected;

                  return (
                    <div
                      key={f.id}
                      className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isApproved
                          ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-500/30'
                          : isRejected
                            ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-500/30'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-slate-900 dark:text-white">
                            {f.voterName || f.voterId}{' '}
                            <span className="font-mono text-blue-700 dark:text-blue-400">({f.epicNumber})</span>
                          </p>
                          <span
                            className={`text-[10px] font-mono uppercase font-bold px-2 py-0.5 rounded-full border ${
                              isApproved
                                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/30'
                                : isRejected
                                  ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-500/30'
                                  : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/30'
                            }`}
                          >
                            {f.reviewDecision || 'pending'}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-slate-500">
                          Purpose: {f.purpose} • Outcome: {f.outcome} • Similarity: {(f.similarityScore * 100).toFixed(1)}%
                          {f.reviewedBy ? ` • Officer: ${f.reviewedBy}` : ''}
                        </p>
                        <p className="text-slate-700 dark:text-slate-300">{f.reason}</p>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        {isPending ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleFaceReviewDecision(f.id, 'approved')}
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold"
                            >
                              {isBusy ? 'Saving...' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleFaceReviewDecision(f.id, 'rejected')}
                              className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold"
                            >
                              {isBusy ? 'Saving...' : 'Reject'}
                            </button>
                          </>
                        ) : isApproved ? (
                          <>
                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600/15 text-emerald-800 dark:text-emerald-300 font-bold border border-emerald-300 dark:border-emerald-500/30">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Approved</span>
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleFaceReviewDecision(f.id, 'rejected')}
                              className="px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 font-medium text-[11px] disabled:opacity-50"
                            >
                              {isBusy ? '...' : 'Reject Instead'}
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600/15 text-rose-800 dark:text-rose-300 font-bold border border-rose-300 dark:border-rose-500/30">
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Rejected</span>
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleFaceReviewDecision(f.id, 'approved')}
                              className="px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-medium text-[11px] disabled:opacity-50"
                            >
                              {isBusy ? '...' : 'Approve Instead'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Elections */}
      {activeTab === 'elections' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {elections.map(election => (
            <div key={election.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 shadow-sm text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-semibold">
                  {election.type} • Admin-Verified
                </span>
                <span className="font-mono uppercase font-bold text-emerald-700 dark:text-emerald-300">{election.status}</span>
              </div>
              <h4 className="font-bold text-slate-900 dark:text-white text-sm">{election.title}</h4>
              <p className="text-slate-600 dark:text-slate-400">
                Constituency: <strong>{election.constituency}</strong> • Source: {election.sourceReference || 'Electoral Registry'}
              </p>
              <div className="flex flex-wrap gap-1.5 pt-2">
                {(['upcoming', 'scheduled', 'active', 'closed', 'completed', 'cancelled'] as const).map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleUpdateElectionStatus(election.id, st, st === 'completed')}
                    className={`px-2.5 py-1 rounded-lg font-mono text-[10px] uppercase font-bold border ${
                      election.status === st
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 5: Electoral Roll */}
      {activeTab === 'voters' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 dark:text-white text-base">Server Electoral Roll ({voters.length})</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 font-mono uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2.5">Voter</th>
                  <th className="px-3 py-2.5">EPIC</th>
                  <th className="px-3 py-2.5">Gender</th>
                  <th className="px-3 py-2.5">Constituency</th>
                  <th className="px-3 py-2.5">Contact / Doc / Face</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Officer Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 text-slate-700 dark:text-slate-300 font-mono text-[11px]">
                {voters.map(v => (
                  <tr key={v.id}>
                    <td className="px-3 py-2.5 font-sans font-semibold text-slate-900 dark:text-white">{v.fullName}</td>
                    <td className="px-3 py-2.5 text-blue-700 dark:text-blue-400 font-bold">{v.epicNumber}</td>
                    <td className="px-3 py-2.5 font-sans">{v.gender || 'N/A'}</td>
                    <td className="px-3 py-2.5 font-sans truncate max-w-[140px]">{v.constituency}</td>
                    <td className="px-3 py-2.5 text-[10px]">
                      SMS:{v.mobileVerified ? '✓' : '✗'} • Mail:{v.emailVerified ? '✓' : '✗'} • Face:{v.faceEnrolled ? '✓' : '✗'}
                    </td>
                    <td className="px-3 py-2.5 uppercase font-bold">{v.verificationStatus}</td>
                    <td className="px-3 py-2.5 text-right space-x-1">
                      <button
                        type="button"
                        onClick={() => handleToggleVoterVerification(v.id, 'verified')}
                        className="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-semibold"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleVoterVerification(v.id, 'pending')}
                        className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px]"
                      >
                        Pending
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 6: Constituency Management */}
      {activeTab === 'constituencies' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 shadow-sm">
            <h3 className="font-bold text-slate-900 dark:text-white text-base">Configured Constituencies</h3>
            <div className="space-y-2 text-xs">
              {constituencies.map(c => (
                <div key={c.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">{c.name} <span className="font-mono text-blue-700 dark:text-blue-400">({c.officialCode})</span></p>
                    <p className="text-[11px] text-slate-500">{c.district}, {c.state} • Source: {c.sourceReference}</p>
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 font-bold">
                    {c.verificationStatus}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={handleAddConstituency} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-xs shadow-sm">
            <h3 className="font-bold text-slate-900 dark:text-white text-base">Add Verified Constituency</h3>
            <input
              type="text"
              placeholder="Official Code (e.g. PC-12-MH)"
              value={newConst.officialCode}
              onChange={e => setNewConst({ ...newConst, officialCode: e.target.value })}
              required
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
            />
            <input
              type="text"
              placeholder="Constituency Name"
              value={newConst.name}
              onChange={e => setNewConst({ ...newConst, name: e.target.value })}
              required
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
            />
            <input
              type="text"
              placeholder="District"
              value={newConst.district}
              onChange={e => setNewConst({ ...newConst, district: e.target.value })}
              required
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
            />
            <input
              type="text"
              placeholder="State"
              value={newConst.state}
              onChange={e => setNewConst({ ...newConst, state: e.target.value })}
              required
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
            />
            <input
              type="text"
              placeholder="Official Source Reference"
              value={newConst.sourceReference}
              onChange={e => setNewConst({ ...newConst, sourceReference: e.target.value })}
              required
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
            />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold">
              Save Constituency
            </button>
          </form>
        </div>
      )}

      {/* Tab 7: Provider Configuration Status & Notification Monitoring */}
      {activeTab === 'notifications' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {[
              { title: `SMS Gateway (${providerStatus.sms.provider})`, ...providerStatus.sms },
              { title: `Email Provider (${providerStatus.email.provider})`, ...providerStatus.email },
              { title: 'Official Election API Feed', provider: 'Configured External Feed', ...providerStatus.officialElectionFeed }
            ].map((p, idx) => (
              <div key={idx} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Server className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    {p.title}
                  </span>
                  <span className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                    p.configured
                      ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                  }`}>
                    {p.configured ? 'Configured' : 'Not Configured'}
                  </span>
                </div>
                {'configuredAccountMasked' in p && p.configuredAccountMasked && (
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Active ({p.source === 'env' ? 'Env Secret' : 'Admin Portal'}): {p.configuredAccountMasked}
                  </p>
                )}
                <p className="text-[11px] text-slate-500 font-mono">
                  Env Vars: {p.requiredEnvVars.join(', ')}
                </p>
              </div>
            ))}
          </div>

          {/* Interactive Email & SMS OTP Gateway Setup */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            {/* Email OTP Gateway Form */}
            <form
              onSubmit={handleSaveEmailGateway}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span>Configure Email OTP Gateway</span>
                </h3>
                {providerStatus.email.configured && providerStatus.email.source === 'admin_portal' && (
                  <button
                    type="button"
                    onClick={() => handleClearGateway('email')}
                    className="text-[11px] font-semibold text-rose-600 hover:underline"
                  >
                    Clear Saved
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-[11px]">
                {([
                  { id: 'gmail', label: 'Gmail App Password' },
                  { id: 'smtp', label: 'Custom SMTP' },
                  { id: 'resend', label: 'Resend API' }
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEmailMode(opt.id)}
                    className={`flex-1 py-1.5 px-2 rounded-lg font-semibold ${
                      emailMode === opt.id
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {emailMode === 'gmail' && (
                <div className="space-y-2.5">
                  <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-500/20 text-[11px] text-blue-900 dark:text-blue-200">
                    In your Google Account → Security → 2-Step Verification → <strong>App Passwords</strong>, generate a 16-character password and paste it below. Credentials are verified live and encrypted on the server.
                  </div>
                  <input
                    type="email"
                    placeholder="Sender Gmail Address (e.g. electrachain.sender@gmail.com)"
                    value={gmailUser}
                    onChange={e => setGmailUser(e.target.value)}
                    required
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                  />
                  <input
                    type="password"
                    placeholder="16-character Google App Password"
                    value={gmailAppPassword}
                    onChange={e => setGmailAppPassword(e.target.value)}
                    required
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
              )}

              {emailMode === 'smtp' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    placeholder="SMTP Host (e.g. smtp.sendgrid.net)"
                    value={smtpHost}
                    onChange={e => setSmtpHost(e.target.value)}
                    required
                    className="col-span-2 sm:col-span-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                  />
                  <input
                    type="number"
                    placeholder="Port (587)"
                    value={smtpPort}
                    onChange={e => setSmtpPort(e.target.value)}
                    required
                    className="col-span-2 sm:col-span-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                  />
                  <input
                    type="text"
                    placeholder="SMTP Username"
                    value={smtpUser}
                    onChange={e => setSmtpUser(e.target.value)}
                    required
                    className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                  />
                  <input
                    type="password"
                    placeholder="SMTP Password"
                    value={smtpPass}
                    onChange={e => setSmtpPass(e.target.value)}
                    required
                    className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                  />
                  <input
                    type="email"
                    placeholder="From Email (optional)"
                    value={smtpFrom}
                    onChange={e => setSmtpFrom(e.target.value)}
                    className="col-span-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                  />
                </div>
              )}

              {emailMode === 'resend' && (
                <div className="space-y-2.5">
                  <input
                    type="password"
                    placeholder="Resend API Key (re_...)"
                    value={resendApiKey}
                    onChange={e => setResendApiKey(e.target.value)}
                    required
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 font-mono"
                  />
                  <input
                    type="email"
                    placeholder="Verified Sender Email (optional)"
                    value={resendFrom}
                    onChange={e => setResendFrom(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                  />
                </div>
              )}

              {emailCfgFeedback && (
                <p className={`text-[11px] font-semibold ${emailCfgFeedback.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                  {emailCfgFeedback.text}
                </p>
              )}

              <button
                type="submit"
                disabled={emailCfgBusy}
                className="w-full py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-semibold"
              >
                {emailCfgBusy ? 'Verifying Credentials...' : 'Verify Connection & Save Email Gateway'}
              </button>

              {providerStatus.email.configured && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex gap-2">
                  <input
                    type="email"
                    placeholder="Send test email to verify inbox..."
                    value={testEmailRecipient}
                    onChange={e => setTestEmailRecipient(e.target.value)}
                    className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-1.5"
                  />
                  <button
                    type="button"
                    disabled={emailCfgBusy || !testEmailRecipient.trim()}
                    onClick={handleSendAdminTestEmail}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Test</span>
                  </button>
                </div>
              )}
            </form>

            {/* SMS OTP Gateway Form */}
            <form
              onSubmit={handleSaveSmsGateway}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                  <Phone className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span>Configure SMS OTP Gateway</span>
                </h3>
                {providerStatus.sms.configured && providerStatus.sms.source === 'admin_portal' && (
                  <button
                    type="button"
                    onClick={() => handleClearGateway('sms')}
                    className="text-[11px] font-semibold text-rose-600 hover:underline"
                  >
                    Clear Saved
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-[11px]">
                {([
                  { id: 'fast2sms', label: 'Fast2SMS' },
                  { id: 'msg91', label: 'MSG91' },
                  { id: 'twilio', label: 'Twilio' }
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSmsGatewayMode(opt.id)}
                    className={`flex-1 py-1.5 px-2 rounded-lg font-semibold ${
                      smsGatewayMode === opt.id
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {smsGatewayMode === 'fast2sms' && (
                <div className="space-y-2.5">
                  <input
                    type="password"
                    placeholder="Fast2SMS API Authorization Key"
                    value={fast2smsApiKey}
                    onChange={e => setFast2smsApiKey(e.target.value)}
                    required
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 font-mono"
                  />
                  <input
                    type="text"
                    placeholder="Template ID (optional)"
                    value={fast2smsTemplateId}
                    onChange={e => setFast2smsTemplateId(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                  />
                </div>
              )}

              {smsGatewayMode === 'msg91' && (
                <div className="space-y-2.5">
                  <input
                    type="password"
                    placeholder="MSG91 Auth Key"
                    value={msg91AuthKey}
                    onChange={e => setMsg91AuthKey(e.target.value)}
                    required
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 font-mono"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="MSG91 Template ID"
                      value={msg91TemplateId}
                      onChange={e => setMsg91TemplateId(e.target.value)}
                      required
                      className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                    />
                    <input
                      type="text"
                      placeholder="Sender ID (optional)"
                      value={msg91SenderId}
                      onChange={e => setMsg91SenderId(e.target.value)}
                      className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                    />
                  </div>
                </div>
              )}

              {smsGatewayMode === 'twilio' && (
                <div className="space-y-2.5">
                  <input
                    type="text"
                    placeholder="Twilio Account SID (AC...)"
                    value={twilioSid}
                    onChange={e => setTwilioSid(e.target.value)}
                    required
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 font-mono"
                  />
                  <input
                    type="password"
                    placeholder="Twilio Auth Token"
                    value={twilioAuthToken}
                    onChange={e => setTwilioAuthToken(e.target.value)}
                    required
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 font-mono"
                  />
                  <input
                    type="text"
                    placeholder="Twilio From Number (+1...)"
                    value={twilioFromNumber}
                    onChange={e => setTwilioFromNumber(e.target.value)}
                    required
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
              )}

              {smsCfgFeedback && (
                <p className={`text-[11px] font-semibold ${smsCfgFeedback.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                  {smsCfgFeedback.text}
                </p>
              )}

              <button
                type="submit"
                disabled={smsCfgBusy}
                className="w-full py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-semibold"
              >
                {smsCfgBusy ? 'Verifying Credentials...' : 'Verify & Save SMS Gateway'}
              </button>

              {providerStatus.sms.configured && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex gap-2">
                  <input
                    type="tel"
                    placeholder="Send test SMS to (10-digit or +91...)"
                    value={testSmsRecipient}
                    onChange={e => setTestSmsRecipient(e.target.value)}
                    className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-1.5"
                  />
                  <button
                    type="button"
                    disabled={smsCfgBusy || !testSmsRecipient.trim()}
                    onClick={handleSendAdminTestSms}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Test</span>
                  </button>
                </div>
              )}
            </form>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3 shadow-sm">
            <h3 className="font-bold text-slate-900 dark:text-white text-base">Notification Delivery Monitor ({notifications.length})</h3>
            {notifications.length === 0 ? (
              <p className="text-xs text-slate-500">No SMS/Email delivery attempts recorded yet.</p>
            ) : (
              <div className="space-y-2 text-xs font-mono">
                {notifications.map(n => (
                  <div key={n.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold uppercase text-blue-700 dark:text-blue-400">[{n.channel}]</span>{' '}
                      <span className="text-slate-900 dark:text-white font-semibold">{n.triggerType}</span> → {n.recipientMasked}
                      {n.failureMessage && <p className="text-[11px] text-rose-600 dark:text-rose-400 font-sans mt-0.5">{n.failureMessage}</p>}
                    </div>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      n.status === 'sent' || n.status === 'delivered' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                    }`}>
                      {n.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 8: Security Alerts */}
      {activeTab === 'alerts' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm">
          <h3 className="font-bold text-slate-900 dark:text-white text-base">Suspicious Activity Monitoring Center</h3>
          <div className="space-y-3">
            {alerts.map(alert => (
              <div key={alert.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold text-[10px]">{alert.type}</span>
                    <span className="text-slate-500 text-[10px]">{new Date(alert.timestamp).toLocaleString()} • {alert.ipAddress}</span>
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 mt-1">{alert.message}</p>
                </div>
                {!alert.resolved && (
                  <button
                    type="button"
                    onClick={() => handleResolveAlert(alert.id)}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold whitespace-nowrap"
                  >
                    Mark Resolved
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 9: Audit Trail */}
      {activeTab === 'audit' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm">
          <h3 className="font-bold text-slate-900 dark:text-white text-base">Immutable Audit Trail ({auditLogs.length})</h3>
          <div className="space-y-2 font-mono text-xs">
            {auditLogs.map(log => (
              <div key={log.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-blue-700 dark:text-blue-400 font-bold">{log.action}</span>{' '}
                  <span className="text-slate-500">| {log.performedBy}</span>
                  <p className="text-[11px] text-slate-700 dark:text-slate-300 font-sans mt-0.5">{log.details}</p>
                </div>
                <span className="text-[10px] text-slate-500 whitespace-nowrap">{new Date(log.timestamp).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create Election Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl my-8">
            <h3 className="font-bold text-slate-900 dark:text-white text-lg">Charter New Election (With Provenance)</h3>

            <form onSubmit={handleCreateElectionSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Election Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Municipal Ward Council Election 2026"
                  value={newElection.title}
                  onChange={e => setNewElection({ ...newElection, title: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Indian Election Tier *</label>
                  <select
                    value={newElection.type}
                    onChange={e => setNewElection({ ...newElection, type: e.target.value as Election['type'] })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                  >
                    {INDIAN_ELECTION_TYPES.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Constituency *</label>
                  <select
                    value={newElection.constituencyId}
                    onChange={e => {
                      const c = constituencies.find(x => x.id === e.target.value);
                      setNewElection({
                        ...newElection,
                        constituencyId: e.target.value,
                        constituency: c?.name || ''
                      });
                    }}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                  >
                    {constituencies.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Official / Admin Source Reference *</label>
                <input
                  type="text"
                  required
                  value={newElection.sourceReference}
                  onChange={e => setNewElection({ ...newElection, sourceReference: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Start Date/Time</label>
                  <input
                    type="datetime-local"
                    value={newElection.startDate}
                    onChange={e => setNewElection({ ...newElection, startDate: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">End Date/Time</label>
                  <input
                    type="datetime-local"
                    value={newElection.endDate}
                    onChange={e => setNewElection({ ...newElection, endDate: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                Optional: Enter initial official candidates for this Indian election tier below.
              </p>

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Optional Candidate 1 Name"
                  value={newElection.candidate1Name}
                  onChange={e => setNewElection({ ...newElection, candidate1Name: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                />
                <input
                  type="text"
                  placeholder="Optional Candidate 2 Name"
                  value={newElection.candidate2Name}
                  onChange={e => setNewElection({ ...newElection, candidate2Name: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold"
                >
                  Create Election
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
