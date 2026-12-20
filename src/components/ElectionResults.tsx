import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  BarChart3,
  Award,
  ShieldCheck,
  ShieldAlert,
  Building2,
  Blocks,
  Trophy,
  ArrowRight,
  Users,
  MapPin,
  RefreshCw,
  PieChart
} from 'lucide-react';
import {
  ElectraChainStore,
  findMatchingElectionForUser,
  electionMatchesUserConstituency,
  isElectionEligibleForUserGeography
} from '../services/store';
import { Candidate, SupportedLanguage, Voter } from '../types';

interface ElectionResultsProps {
  setCurrentTab: (tab: string) => void;
  currentUser: Voter | null;
  language: SupportedLanguage;
}

const CHART_COLORS = [
  { hex: '#d97706', tw: 'bg-amber-600' },
  { hex: '#1d4ed8', tw: 'bg-blue-700' },
  { hex: '#059669', tw: 'bg-emerald-600' },
  { hex: '#7c3aed', tw: 'bg-violet-600' },
  { hex: '#e11d48', tw: 'bg-rose-600' },
  { hex: '#0891b2', tw: 'bg-cyan-600' }
];

function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const ElectionResults: React.FC<ElectionResultsProps> = ({ setCurrentTab, currentUser }) => {
  const elections = ElectraChainStore.getElections();
  const blocks = ElectraChainStore.getBlocks();
  const integrity = ElectraChainStore.checkBlockchainIntegrity();
  const hasManuallySelected = useRef(false);

  const [selectedElectionId, setSelectedElectionId] = useState<string>(
    () => findMatchingElectionForUser(elections, currentUser)?.id || elections[0]?.id || ''
  );
  const [liveRefresh, setLiveRefresh] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(() => new Date());
  const [hoveredCandidateId, setHoveredCandidateId] = useState<string | null>(null);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      await ElectraChainStore.hydrateFromServer();
      setLastSyncedAt(new Date());
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (!liveRefresh) return;
    const interval = setInterval(async () => {
      await ElectraChainStore.hydrateFromServer();
      setLastSyncedAt(new Date());
    }, 10000);
    return () => clearInterval(interval);
  }, [liveRefresh]);

  useEffect(() => {
    hasManuallySelected.current = false;
  }, [currentUser?.id, currentUser?.constituencyId]);

  useEffect(() => {
    if (!elections.length) return;
    const exists = elections.some(e => e.id === selectedElectionId);
    if (!hasManuallySelected.current || !exists) {
      const matched = findMatchingElectionForUser(elections, currentUser);
      if (matched && matched.id !== selectedElectionId) {
        setSelectedElectionId(matched.id);
      }
    }
  }, [currentUser?.id, currentUser?.constituencyId, elections, selectedElectionId]);

  const sortedElections = [...elections].sort((a, b) => {
    const aRank = electionMatchesUserConstituency(a, currentUser) ? 2 : isElectionEligibleForUserGeography(a, currentUser) ? 1 : 0;
    const bRank = electionMatchesUserConstituency(b, currentUser) ? 2 : isElectionEligibleForUserGeography(b, currentUser) ? 1 : 0;
    return bRank - aRank;
  });

  const currentElection =
    elections.find(e => e.id === selectedElectionId) ||
    findMatchingElectionForUser(elections, currentUser) ||
    elections[0];

  const serverTallies = ElectraChainStore.getTalliesByElection()[currentElection?.id || ''] || {};

  // Calculate vote totals strictly from decoupled anonymous server tallies & block transactions
  const { rankedCandidates, totalCalculatedVotes, electionTxCount, latestElectionBlock } = useMemo(() => {
    const counts: Record<string, number> = {};
    (currentElection?.candidates || []).forEach(c => {
      counts[c.id] = serverTallies[c.id] ? Number(serverTallies[c.id]) : 0;
    });

    let txCount = 0;
    let latestBlockNum = 0;
    let latestMerkle = '';

    blocks.forEach(b => {
      b.transactions.forEach(tx => {
        if (tx.electionId === currentElection?.id) {
          txCount += 1;
          if (b.blockNumber >= latestBlockNum) {
            latestBlockNum = b.blockNumber;
            latestMerkle = b.merkleRoot;
          }
          if (tx.candidateId && counts[tx.candidateId] !== undefined) {
            counts[tx.candidateId] += 1;
          }
        }
      });
    });

    const ranked = (currentElection?.candidates || [])
      .map((candidate, idx) => ({
        candidate,
        votes: counts[candidate.id] || 0,
        color: CHART_COLORS[idx % CHART_COLORS.length]
      }))
      .sort((a, b) => b.votes - a.votes);

    const total = ranked.reduce((sum, item) => sum + item.votes, 0);
    return {
      rankedCandidates: ranked,
      totalCalculatedVotes: total,
      electionTxCount: txCount,
      latestElectionBlock: {
        blockNumber: latestBlockNum,
        merkleRoot: latestMerkle || (blocks[blocks.length - 1]?.merkleRoot ?? '')
      }
    };
  }, [currentElection, serverTallies, blocks]);

  const totalEligible = currentElection?.totalEligibleVoters || 1;
  const turnoutPercent = ((totalCalculatedVotes / totalEligible) * 100).toFixed(1);
  const leadingEntry = rankedCandidates[0];
  const runnerUpEntry = rankedCandidates[1];
  const leadingCandidate: Candidate | undefined = leadingEntry?.candidate;
  const maxVotes = leadingEntry?.votes || 0;
  const leadMargin = runnerUpEntry ? Math.max(0, maxVotes - runnerUpEntry.votes) : maxVotes;
  const isTied = totalCalculatedVotes > 0 && runnerUpEntry && maxVotes === runnerUpEntry.votes;

  const isClosed =
    currentElection?.status === 'closed' ||
    currentElection?.status === 'completed' ||
    currentElection?.resultsPublished;

  // Build SVG Donut arcs
  const radius = 68;
  const circumference = 2 * Math.PI * radius;
  let cumulativeFraction = 0;
  const donutSegments = rankedCandidates.map(entry => {
    const fraction = totalCalculatedVotes > 0 ? entry.votes / totalCalculatedVotes : 0;
    const strokeDasharray = `${fraction * circumference} ${circumference}`;
    const strokeDashoffset = -cumulativeFraction * circumference;
    cumulativeFraction += fraction;
    return {
      ...entry,
      fraction,
      percent: totalCalculatedVotes > 0 ? (fraction * 100).toFixed(1) : '0.0',
      strokeDasharray,
      strokeDashoffset
    };
  });

  const activeDonutEntry = hoveredCandidateId
    ? donutSegments.find(s => s.candidate.id === hoveredCandidateId)
    : donutSegments[0];

  const latestChainBlock = blocks[blocks.length - 1];

  return (
    <div className="space-y-8 py-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Election Results &amp; Blockchain Audit Tally
            </h1>
            <span
              className={`text-[10px] font-mono px-2 py-0.5 rounded uppercase font-bold ${
                isClosed
                  ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30'
                  : 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
              }`}
            >
              {isClosed ? 'Certified Final' : 'Live Progress Tally'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Live auditable tallies synchronized from anonymous server ballots and on-chain block receipts.
          </p>
        </div>

        {/* Live Controls & Election Selector */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCurrentTab('live-charts')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold whitespace-nowrap shrink-0 shadow-sm transition-colors"
          >
            <PieChart className="w-3.5 h-3.5" />
            <span>Open Live Charts</span>
          </button>

          <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-[11px] shadow-sm">
            <button
              type="button"
              onClick={() => setLiveRefresh(v => !v)}
              className={`inline-flex items-center gap-1.5 font-semibold px-2 py-1 rounded-lg transition-colors ${
                liveRefresh
                  ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${liveRefresh ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
              <span>{liveRefresh ? 'Live 10s' : 'Paused'}</span>
            </button>
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-50"
              title="Refresh tally from server"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 hidden sm:inline">
              {lastSyncedAt.toLocaleTimeString()}
            </span>
          </div>

          <div className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 text-xs shadow-sm">
            <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <select
              value={currentElection?.id || ''}
              onChange={e => {
                hasManuallySelected.current = true;
                setSelectedElectionId(e.target.value);
              }}
              className="bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1 font-semibold focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 max-w-[240px]"
            >
              {sortedElections.map(e => (
                <option key={e.id} value={e.id}>
                  [{e.type}] {e.constituency} — {e.title}{' '}
                  {electionMatchesUserConstituency(e, currentUser)
                    ? '(Your Constituency)'
                    : isElectionEligibleForUserGeography(e, currentUser)
                      ? '(Eligible)'
                      : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Chain Integrity Warning (only shown if tampered) */}
      {!integrity.isValid && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-500/40 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-900 dark:text-rose-200">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 flex-shrink-0" />
            <div>
              <p className="font-bold">Blockchain Integrity Alert — Tally Unverified</p>
              <p className="text-[11px] text-rose-700 dark:text-rose-300">
                {integrity.errorReason || 'A block hash mismatch was detected on the ledger.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCurrentTab('explorer')}
            className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold"
          >
            Inspect in Explorer
          </button>
        </div>
      )}

      {/* Empty State if no candidates are listed */}
      {!currentElection || currentElection.candidates.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400 flex items-center justify-center">
            <Users className="w-7 h-7" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              No Candidates Listed for {currentElection?.constituency || 'This Election'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Select another Indian election tier above to inspect official candidates and live blockchain tallies.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCurrentTab('candidates')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold text-xs"
          >
            <span>Browse Official Candidates</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <>
          {/* Winner / Leader Banner */}
          <div
            className={`p-6 sm:p-8 rounded-3xl border shadow-sm dark:shadow-2xl relative overflow-hidden ${
              isClosed
                ? 'bg-gradient-to-r from-amber-50 via-white to-blue-50 dark:from-amber-950/60 dark:via-slate-900 dark:to-blue-950/60 border-amber-300 dark:border-amber-500/40'
                : 'bg-gradient-to-r from-blue-50 via-white to-indigo-50 dark:from-blue-950/60 dark:via-slate-900 dark:to-indigo-950/60 border-blue-200 dark:border-blue-500/30'
            }`}
          >
            <div className="flex flex-col sm:flex-row items-center justify-between gap-6 relative z-10">
              <div className="flex items-center gap-4 text-center sm:text-left">
                <div
                  className={`w-16 h-16 rounded-2xl flex items-center justify-center flex-shrink-0 ${
                    isClosed
                      ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-300 dark:border-amber-500/40'
                      : 'bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-500/30'
                  }`}
                >
                  <Trophy className="w-8 h-8" />
                </div>

                <div>
                  <span className="text-[10px] uppercase font-mono tracking-wider px-2 py-0.5 rounded bg-amber-100 dark:bg-slate-950/80 text-amber-800 dark:text-amber-300 font-bold">
                    {totalCalculatedVotes === 0
                      ? 'Awaiting First Cast Ballots'
                      : isTied
                        ? 'Current Deadlock (Tie)'
                        : isClosed
                          ? 'Official Certified Winner'
                          : 'Current Vote Leader (Live Poll)'}
                  </span>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                    {totalCalculatedVotes === 0
                      ? 'Polls Open — 0 Ballots Cast Yet'
                      : isTied
                        ? `${leadingCandidate?.name} & ${runnerUpEntry?.candidate.name}`
                        : leadingCandidate?.name}
                  </h2>
                  <p className="text-xs text-amber-700 dark:text-amber-400 font-semibold flex items-center justify-center sm:justify-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>
                      {currentElection.constituency} •{' '}
                      {totalCalculatedVotes === 0
                        ? `${currentElection.candidates.length} Registered Candidate${
                            currentElection.candidates.length === 1 ? '' : 's'
                          }`
                        : `${leadingCandidate?.party} • Symbol: ${leadingCandidate?.symbol} (${leadingCandidate?.symbolIcon})`}
                    </span>
                  </p>
                </div>
              </div>

              <div className="text-center sm:text-right bg-white/90 dark:bg-slate-950/80 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm min-w-[160px]">
                <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 uppercase">
                  {totalCalculatedVotes === 0 ? 'Registered Contenders' : isTied ? 'Tied Votes Each' : 'Lead Margin'}
                </span>
                <p className="text-2xl sm:text-3xl font-extrabold text-amber-700 dark:text-amber-400 font-mono">
                  {totalCalculatedVotes === 0
                    ? currentElection.candidates.length
                    : isTied
                      ? maxVotes.toLocaleString()
                      : `+${leadMargin.toLocaleString()}`}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                  {totalCalculatedVotes > 0
                    ? `${maxVotes.toLocaleString()} votes (${((maxVotes / totalCalculatedVotes) * 100).toFixed(1)}%)`
                    : '0 votes cast'}
                </p>
              </div>
            </div>
          </div>

          {/* Participation & Audit Summary KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1 shadow-sm">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono">
                Total Ballots Counted
              </span>
              <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                {totalCalculatedVotes.toLocaleString()}
              </p>
              <p className="text-[11px] text-blue-700 dark:text-blue-400">
                {electionTxCount} anchored on-chain tx
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1 shadow-sm">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono">Voter Turnout</span>
              <p className="text-2xl font-bold font-mono text-emerald-700 dark:text-emerald-400">{turnoutPercent}%</p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                of {totalEligible.toLocaleString()} eligible electors
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1 shadow-sm">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono">Latest Block</span>
              <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                #{latestChainBlock?.blockNumber ?? 0}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 font-mono truncate">
                Merkle: {(latestElectionBlock.merkleRoot || '0x0').slice(0, 12)}...
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1 shadow-sm">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono">
                Blockchain Seal
              </span>
              <div
                className={`flex items-center gap-1.5 font-bold text-sm pt-1 ${
                  integrity.isValid
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {integrity.isValid ? <ShieldCheck className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                <span>{integrity.isValid ? 'Merkle Proof Valid' : 'Tamper Detected'}</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {integrity.isValid ? `${blocks.length} blocks verified` : `Block #${integrity.tamperedBlockIndex} altered`}
              </p>
            </div>
          </div>

          {/* Interactive Visualization Grid: Donut Share Ring + Ranked Bar Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* SVG Vote-Share Donut Ring */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between gap-5">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                  <PieChart className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span>Vote Share Distribution</span>
                </h3>
                <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Interactive</span>
              </div>

              <div className="flex items-center justify-center py-2">
                <div className="relative w-48 h-48">
                  <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
                    <circle
                      cx="90"
                      cy="90"
                      r={radius}
                      fill="none"
                      stroke="currentColor"
                      className="text-slate-100 dark:text-slate-800"
                      strokeWidth="22"
                    />
                    {totalCalculatedVotes > 0 &&
                      donutSegments.map(seg => {
                        if (seg.votes <= 0) return null;
                        const isActive = hoveredCandidateId === seg.candidate.id;
                        return (
                          <circle
                            key={seg.candidate.id}
                            cx="90"
                            cy="90"
                            r={radius}
                            fill="none"
                            stroke={seg.color.hex}
                            strokeWidth={isActive ? 26 : 22}
                            strokeDasharray={seg.strokeDasharray}
                            strokeDashoffset={seg.strokeDashoffset}
                            className="transition-all duration-300 cursor-pointer"
                            opacity={hoveredCandidateId && !isActive ? 0.45 : 1}
                            onMouseEnter={() => setHoveredCandidateId(seg.candidate.id)}
                            onMouseLeave={() => setHoveredCandidateId(null)}
                          />
                        );
                      })}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
                    <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 truncate max-w-[110px]">
                      {totalCalculatedVotes === 0
                        ? 'Total Votes'
                        : activeDonutEntry?.candidate.name.split(' ')[0]}
                    </span>
                    <span className="text-2xl font-extrabold font-mono text-slate-900 dark:text-white leading-tight">
                      {totalCalculatedVotes === 0 ? '0' : `${activeDonutEntry?.percent ?? '0.0'}%`}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {totalCalculatedVotes === 0
                        ? 'No ballots yet'
                        : `${(activeDonutEntry?.votes ?? 0).toLocaleString()} votes`}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 text-[11px]">
                {donutSegments.map(seg => (
                  <button
                    key={seg.candidate.id}
                    type="button"
                    onMouseEnter={() => setHoveredCandidateId(seg.candidate.id)}
                    onMouseLeave={() => setHoveredCandidateId(null)}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg transition-colors ${
                      hoveredCandidateId === seg.candidate.id
                        ? 'bg-slate-100 dark:bg-slate-800'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: seg.color.hex }} />
                      <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {seg.candidate.name}
                      </span>
                    </span>
                    <span className="font-mono font-bold text-slate-700 dark:text-slate-300 flex-shrink-0 ml-2">
                      {seg.percent}%
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Ranked Comparative Bar Chart */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 shadow-sm">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span>Ranked Candidate Vote Breakdown</span>
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  {currentElection.constituency}
                </span>
              </div>

              <div className="space-y-5">
                {rankedCandidates.map((entry, rankIdx) => {
                  const { candidate, votes, color } = entry;
                  const percentage = totalCalculatedVotes > 0 ? ((votes / totalCalculatedVotes) * 100).toFixed(1) : '0.0';
                  const isLeader = totalCalculatedVotes > 0 && rankIdx === 0 && !isTied;
                  const isHovered = hoveredCandidateId === candidate.id;

                  return (
                    <div
                      key={candidate.id}
                      onMouseEnter={() => setHoveredCandidateId(candidate.id)}
                      onMouseLeave={() => setHoveredCandidateId(null)}
                      className={`p-3 rounded-xl border transition-all space-y-2 ${
                        isHovered
                          ? 'bg-slate-50 dark:bg-slate-950 border-blue-300 dark:border-blue-500/40'
                          : 'bg-transparent border-transparent'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-[11px] font-mono font-bold text-slate-400 w-5 text-center flex-shrink-0">
                            #{rankIdx + 1}
                          </span>
                          {candidate.avatarUrl ? (
                            <img
                              src={candidate.avatarUrl}
                              alt={candidate.name}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 flex-shrink-0"
                            />
                          ) : (
                            <div
                              className="w-8 h-8 rounded-full text-white font-bold text-xs flex items-center justify-center flex-shrink-0"
                              style={{ backgroundColor: color.hex }}
                            >
                              {getInitials(candidate.name)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-slate-900 dark:text-white text-sm truncate">
                                {candidate.name}
                              </span>
                              {isLeader && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-semibold flex items-center gap-1">
                                  <Award className="w-3 h-3" />
                                  <span>{isClosed ? 'Winner' : 'Leading'}</span>
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                              {candidate.party} • Symbol: {candidate.symbol} ({candidate.symbolIcon})
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 font-mono text-right flex-shrink-0 pl-8 sm:pl-0">
                          <div>
                            <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                              {votes.toLocaleString()}
                            </span>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 ml-1">votes</span>
                          </div>
                          <span className="text-sm font-bold text-amber-700 dark:text-amber-400 w-14 text-right">
                            {percentage}%
                          </span>
                        </div>
                      </div>

                      <div className="w-full bg-slate-100 dark:bg-slate-950 h-3 rounded-full overflow-hidden border border-slate-200 dark:border-slate-800 p-0.5">
                        <div
                          className="h-full rounded-full transition-all duration-700"
                          style={{
                            width: `${votes > 0 ? Math.max(2, Number(percentage)) : 0}%`,
                            backgroundColor: color.hex
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Blockchain Verification Certificate & Audit Seal */}
      <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col md:flex-row items-center justify-between gap-6 text-xs">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-sm">
            {integrity.isValid ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            )}
            <span>On-Chain Merkle Audit Seal</span>
          </div>
          <p className="text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
            Every counted ballot corresponds to an anonymous one-way voter nullifier and is anchored inside the hash-linked block ledger without exposing voter identity.
          </p>
          {latestChainBlock && (
            <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400 break-all">
              Tip Hash (#{latestChainBlock.blockNumber}): {latestChainBlock.hash.slice(0, 28)}...
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setCurrentTab('explorer')}
          className="px-5 py-2.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
        >
          <Blocks className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <span>Audit Full Chain in Explorer</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
