import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ComposedChart,
  Line,
  AreaChart,
  Area
} from 'recharts';
import {
  RefreshCw,
  ArrowLeft,
  ShieldCheck,
  ShieldAlert,
  Search,
  BarChart3,
  PieChart as PieChartIcon,
  Activity,
  X,
  ArrowUpDown,
  Vote
} from 'lucide-react';
import {
  ElectraChainStore,
  findMatchingElectionForUser,
  electionMatchesUserConstituency
} from '../services/store';
import { Election, Voter } from '../types';

interface LiveChartsViewProps {
  setCurrentTab: (tab: string) => void;
  currentUser: Voter | null;
  theme: 'dark' | 'light';
}

type RefreshIntervalSec = 0 | 5 | 10;
type TurnoutChartMode = 'percent' | 'volume';
type SortField = 'turnout' | 'votes' | 'eligible' | 'name';

const SERIES_COLORS = [
  '#2563eb', // Cobalt blue
  '#d97706', // Amber
  '#059669', // Emerald
  '#7c3aed', // Violet
  '#e11d48', // Rose
  '#0891b2', // Cyan
  '#4f46e5', // Indigo
  '#ca8a04'  // Ochre
];

function computeElectionVoteMap(
  election: Election,
  talliesByElection: Record<string, Record<string, number>>,
  blocks: ReturnType<typeof ElectraChainStore.getBlocks>
): { counts: Record<string, number>; totalVotes: number; txCount: number } {
  const serverTallies = talliesByElection[election.id] || {};
  const counts: Record<string, number> = {};
  (election.candidates || []).forEach(c => {
    counts[c.id] = serverTallies[c.id] ? Number(serverTallies[c.id]) : 0;
  });

  const seenConfirmedTx = new Set<string>();
  blocks.forEach(block => {
    block.transactions.forEach(tx => {
      if (tx.electionId !== election.id) return;
      if (String(tx.status || '').toLowerCase() !== 'confirmed') return;
      if (tx.txHash && seenConfirmedTx.has(tx.txHash)) return;
      if (tx.txHash) seenConfirmedTx.add(tx.txHash);

      if (tx.candidateId && counts[tx.candidateId] !== undefined) {
        counts[tx.candidateId] += 1;
      }
    });
  });

  const txCount = seenConfirmedTx.size;
  const tallySum = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const totalVotes = Math.max(tallySum, txCount, Number(election.confirmedBallots ?? 0));
  return { counts, totalVotes, txCount };
}

function truncateLabel(text: string, maxLen: number): string {
  if (!text) return '';
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

export const LiveChartsView: React.FC<LiveChartsViewProps> = ({
  setCurrentTab,
  currentUser,
  theme
}) => {
  const elections = ElectraChainStore.getElections();
  const blocks = ElectraChainStore.getBlocks();
  const talliesByElection = ElectraChainStore.getTalliesByElection();
  const ledgerStats = ElectraChainStore.getLedgerStats();
  const integrity = ElectraChainStore.checkBlockchainIntegrity();

  const hasManuallySelectedRef = useRef(false);
  const [selectedElectionId, setSelectedElectionId] = useState<string>(
    () => findMatchingElectionForUser(elections, currentUser)?.id || elections[0]?.id || ''
  );
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [tableSearch, setTableSearch] = useState('');
  const [sortField, setSortField] = useState<SortField>('turnout');
  const [sortAsc, setSortAsc] = useState(false);
  const [turnoutChartMode, setTurnoutChartMode] = useState<TurnoutChartMode>('percent');
  const [refreshSeconds, setRefreshSeconds] = useState<RefreshIntervalSec>(5);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(() => new Date());
  const [activePieIndex, setActivePieIndex] = useState<number | null>(null);

  const isDark = theme === 'dark';
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const axisTickColor = isDark ? '#94a3b8' : '#475569';
  const tooltipBg = isDark ? '#0f172a' : '#ffffff';
  const tooltipBorder = isDark ? '#334155' : '#e2e8f0';
  const tooltipText = isDark ? '#f8fafc' : '#0f172a';
  const tooltipMuted = isDark ? '#94a3b8' : '#64748b';

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await ElectraChainStore.hydrateFromServer();
      setLastSyncedAt(new Date());
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (refreshSeconds === 0) return;
    const timer = setInterval(async () => {
      await ElectraChainStore.hydrateFromServer();
      setLastSyncedAt(new Date());
    }, refreshSeconds * 1000);
    return () => clearInterval(timer);
  }, [refreshSeconds]);

  useEffect(() => {
    if (!elections.length) return;
    const stillExists = elections.some(e => e.id === selectedElectionId);
    if (!hasManuallySelectedRef.current || !stillExists) {
      const matched = findMatchingElectionForUser(elections, currentUser);
      if (matched && matched.id !== selectedElectionId) {
        setSelectedElectionId(matched.id);
      }
    }
  }, [currentUser?.id, elections, selectedElectionId]);

  const availableTiers = useMemo(() => {
    const unique = Array.from(new Set(elections.map(e => e.type))).filter(Boolean);
    return ['all', ...unique];
  }, [elections]);

  // Compute full metrics per constituency/election
  const constituencyMetrics = useMemo(() => {
    return elections.map(election => {
      const { counts, totalVotes, txCount } = computeElectionVoteMap(election, talliesByElection, blocks);
      const hasRegisteredEligible = (election.registeredEligibleVoters ?? 0) > 0;
      const eligible = hasRegisteredEligible
        ? Number(election.registeredEligibleVoters)
        : Math.max(0, Number(election.totalEligibleVoters) || 0);
      const turnoutBasisVotes =
        hasRegisteredEligible && election.uniqueVotersVoted !== undefined
          ? Number(election.uniqueVotersVoted)
          : totalVotes;
      const turnoutPct = eligible > 0 ? Math.min(100, Number(((turnoutBasisVotes / eligible) * 100).toFixed(2))) : 0;
      const remaining = Math.max(0, eligible - turnoutBasisVotes);

      const candidateShares = (election.candidates || [])
        .map((candidate, idx) => {
          const votes = counts[candidate.id] || 0;
          const share = totalVotes > 0 ? Number(((votes / totalVotes) * 100).toFixed(1)) : 0;
          return {
            id: candidate.id,
            name: candidate.name,
            shortName: truncateLabel(candidate.name, 18),
            party: candidate.party,
            symbol: candidate.symbol,
            votes,
            share,
            color: SERIES_COLORS[idx % SERIES_COLORS.length]
          };
        })
        .sort((a, b) => b.votes - a.votes);

      const leader = candidateShares[0];
      return {
        election,
        id: election.id,
        title: election.title,
        constituency: election.constituency,
        shortConstituency: truncateLabel(election.constituency, 16),
        type: election.type,
        status: election.status,
        eligible,
        totalVotes,
        remaining,
        turnoutPct,
        txCount,
        candidateCount: candidateShares.length,
        candidateShares,
        leaderName: totalVotes > 0 && leader ? leader.name : 'No votes yet',
        leaderShare: totalVotes > 0 && leader ? leader.share : 0,
        isUserConstituency: electionMatchesUserConstituency(election, currentUser)
      };
    });
  }, [elections, talliesByElection, blocks, currentUser]);

  const filteredMetrics = useMemo(() => {
    if (tierFilter === 'all') return constituencyMetrics;
    return constituencyMetrics.filter(m => m.type === tierFilter);
  }, [constituencyMetrics, tierFilter]);

  const selectedMetric = useMemo(() => {
    return (
      filteredMetrics.find(m => m.id === selectedElectionId) ||
      constituencyMetrics.find(m => m.id === selectedElectionId) ||
      filteredMetrics[0] ||
      constituencyMetrics[0] ||
      null
    );
  }, [filteredMetrics, constituencyMetrics, selectedElectionId]);

  // Aggregate KPI totals for filtered scope
  const aggregateKpis = useMemo(() => {
    const confirmedHashes = new Set<string>();
    blocks.forEach(b => {
      b.transactions.forEach(tx => {
        if (String(tx.status || '').toLowerCase() === 'confirmed' && tx.txHash) {
          confirmedHashes.add(tx.txHash);
        }
      });
    });

    const useGlobalLedgerStats = tierFilter === 'all' && ledgerStats.totalEligibleVoters > 0;
    const totalBallots = useGlobalLedgerStats
      ? ledgerStats.totalBallotsMined
      : filteredMetrics.reduce((s, m) => s + m.totalVotes, 0);
    const totalEligible = useGlobalLedgerStats
      ? ledgerStats.totalEligibleVoters
      : filteredMetrics.reduce((s, m) => s + m.eligible, 0);
    const avgTurnout = useGlobalLedgerStats
      ? ledgerStats.overallTurnoutRate.toFixed(1)
      : totalEligible > 0
      ? Math.min(100, (totalBallots / totalEligible) * 100).toFixed(1)
      : '0.0';
    const activeCount = filteredMetrics.filter(m => m.status === 'active').length;
    const closedCount = filteredMetrics.filter(m => m.status === 'closed' || m.status === 'completed').length;
    const totalTx = confirmedHashes.size;
    return {
      totalBallots,
      totalEligible,
      avgTurnout,
      activeCount,
      closedCount,
      totalTx,
      constituencyCount: filteredMetrics.length
    };
  }, [filteredMetrics, blocks, tierFilter, ledgerStats]);

  // Turnout chart data (capped to top 12 by relevance/votes so bars stay crisp and readable)
  const turnoutChartData = useMemo(() => {
    const ranked = [...filteredMetrics].sort((a, b) => {
      if (turnoutChartMode === 'volume') return b.totalVotes - a.totalVotes || b.eligible - a.eligible;
      return b.turnoutPct - a.turnoutPct || b.totalVotes - a.totalVotes;
    });
    return ranked.slice(0, 12).map(m => ({
      id: m.id,
      name: m.shortConstituency,
      fullConstituency: m.constituency,
      type: m.type,
      turnoutPct: m.turnoutPct,
      votesCast: m.totalVotes,
      eligible: m.eligible,
      remaining: m.remaining,
      leaderName: m.leaderName
    }));
  }, [filteredMetrics, turnoutChartMode]);

  // Election tier summary breakdown (aggregated across filtered or all elections)
  const tierBreakdownData = useMemo(() => {
    const grouped = new Map<string, { tier: string; votes: number; eligible: number; count: number }>();
    constituencyMetrics.forEach(m => {
      const existing = grouped.get(m.type) || { tier: m.type, votes: 0, eligible: 0, count: 0 };
      existing.votes += m.totalVotes;
      existing.eligible += m.eligible;
      existing.count += 1;
      grouped.set(m.type, existing);
    });
    return Array.from(grouped.values())
      .map(g => ({
        ...g,
        shortTier: truncateLabel(g.tier, 14),
        turnoutPct: g.eligible > 0 ? Number(((g.votes / g.eligible) * 100).toFixed(2)) : 0
      }))
      .sort((a, b) => b.votes - a.votes || b.eligible - a.eligible);
  }, [constituencyMetrics]);

  // Cumulative on-chain ballot timeline across blocks
  const blockTimelineData = useMemo(() => {
    let cumulative = 0;
    return blocks.map(block => {
      const txInBlock = block.transactions.length;
      cumulative += txInBlock;
      return {
        label: `#${block.blockNumber}`,
        blockNumber: block.blockNumber,
        time: new Date(block.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        txInBlock,
        cumulative
      };
    });
  }, [blocks]);

  // Table rows with live search & sorting
  const tableRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = filteredMetrics.filter(m => {
      if (!q) return true;
      return (
        m.constituency.toLowerCase().includes(q) ||
        m.title.toLowerCase().includes(q) ||
        m.type.toLowerCase().includes(q) ||
        m.leaderName.toLowerCase().includes(q)
      );
    });
    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'turnout') cmp = a.turnoutPct - b.turnoutPct;
      else if (sortField === 'votes') cmp = a.totalVotes - b.totalVotes;
      else if (sortField === 'eligible') cmp = a.eligible - b.eligible;
      else cmp = a.constituency.localeCompare(b.constituency);
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [filteredMetrics, tableSearch, sortField, sortAsc]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(prev => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'name');
    }
  };

  const pieData = useMemo(() => {
    if (!selectedMetric) return [];
    const positive = selectedMetric.candidateShares.filter(c => c.votes > 0);
    return positive;
  }, [selectedMetric]);

  const tooltipStyle: React.CSSProperties = {
    backgroundColor: tooltipBg,
    border: `1px solid ${tooltipBorder}`,
    borderRadius: '10px',
    color: tooltipText,
    fontSize: '12px',
    boxShadow: isDark ? '0 12px 28px rgba(0,0,0,0.45)' : '0 8px 24px rgba(15,23,42,0.08)'
  };

  return (
    <div className="space-y-8 py-6">
      {/* Page Header & Single-Line Live Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => setCurrentTab('results')}
              className="inline-flex items-center gap-1 hover:text-blue-700 dark:hover:text-blue-400 transition-colors font-medium whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Election Results</span>
            </button>
            <span aria-hidden="true">·</span>
            <span>Real-time ledger analytics</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Synced {lastSyncedAt.toLocaleTimeString()}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
            Live Election Results Charts
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Interactive vote-share distributions per candidate and constituency turnout breakdowns synced directly from the blockchain ledger.
          </p>
        </div>

        {/* Live Polling Segmented Control + Manual Refresh */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
            {([
              { val: 5 as RefreshIntervalSec, label: 'Live 5s' },
              { val: 10 as RefreshIntervalSec, label: '10s' },
              { val: 0 as RefreshIntervalSec, label: 'Paused' }
            ]).map(opt => (
              <button
                key={opt.val}
                type="button"
                onClick={() => setRefreshSeconds(opt.val)}
                className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap shrink-0 transition-colors ${
                  refreshSeconds === opt.val
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Chain Integrity Notice (only shown if tampered) */}
      {!integrity.isValid && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-500/40 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-900 dark:text-rose-200">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
            <div>
              <p className="font-semibold">Ledger Integrity Alert</p>
              <p className="text-rose-700 dark:text-rose-300">
                {integrity.errorReason || 'A block hash mismatch was detected on the blockchain.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCurrentTab('explorer')}
            className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold whitespace-nowrap shrink-0"
          >
            Inspect Explorer
          </button>
        </div>
      )}

      {/* Tier Filter & Constituency Focus Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto max-w-full">
          {availableTiers.map(tier => (
            <button
              key={tier}
              type="button"
              onClick={() => setTierFilter(tier)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                tierFilter === tier
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tier === 'all' ? 'All Tiers' : tier}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs shrink-0">
          <label htmlFor="live-charts-election-select" className="text-slate-600 dark:text-slate-400 font-medium whitespace-nowrap">
            Focused Constituency:
          </label>
          <select
            id="live-charts-election-select"
            value={selectedMetric?.id || ''}
            onChange={e => {
              hasManuallySelectedRef.current = true;
              setSelectedElectionId(e.target.value);
              setActivePieIndex(null);
            }}
            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600/30 max-w-[280px]"
          >
            {filteredMetrics.map(m => (
              <option key={m.id} value={m.id}>
                {m.constituency} — {m.type} ({m.totalVotes.toLocaleString()} votes)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4-Column Summary KPI Strip (Single-Elevation, Hairline Borders, Tabular Numerals) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Ballots Cast</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {aggregateKpis.totalBallots.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {aggregateKpis.totalTx} ledger transactions
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Aggregate Turnout</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
            {aggregateKpis.avgTurnout}%
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            of {aggregateKpis.totalEligible.toLocaleString()} eligible voters
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Constituencies Tracked</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {aggregateKpis.constituencyCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {aggregateKpis.activeCount} active · {aggregateKpis.closedCount} closed
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Chain Integrity</p>
          <div className={`flex items-center gap-1.5 text-lg font-bold pt-0.5 ${integrity.isValid ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
            {integrity.isValid ? <ShieldCheck className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
            <span>{integrity.isValid ? 'Verified' : 'Alert'}</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {blocks.length} blocks · Merkle intact
          </p>
        </div>
      </div>

      {/* Section 1: Vote Shares per Candidate (Selected Constituency) */}
      {selectedMetric && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                01. Candidate Vote Share — {selectedMetric.constituency}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {selectedMetric.title} · {selectedMetric.type} · {selectedMetric.candidateCount} candidates ·{' '}
                <span className="font-mono tabular-nums">{selectedMetric.totalVotes.toLocaleString()}</span> ballots cast
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCurrentTab('vote')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0 transition-colors"
            >
              <Vote className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>Open Voting Booth</span>
            </button>
          </div>

          {selectedMetric.candidateShares.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
              <PieChartIcon className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                No candidates registered for {selectedMetric.constituency}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Choose another constituency from the selector above to inspect live candidate vote shares.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Recharts Donut Chart: Vote Share % */}
              <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Vote Share Distribution</h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {selectedMetric.turnoutPct}% turnout
                  </span>
                </div>

                {selectedMetric.totalVotes === 0 ? (
                  <div className="h-[280px] flex flex-col items-center justify-center text-center px-4 gap-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                    <PieChartIcon className="w-8 h-8 text-slate-400" />
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Awaiting first ballots</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                      Vote shares will populate here automatically as soon as ballots are confirmed on the ledger.
                    </p>
                  </div>
                ) : (
                  <div className="relative h-[280px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          dataKey="votes"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={68}
                          outerRadius={104}
                          paddingAngle={2}
                          onMouseEnter={(_, idx) => setActivePieIndex(idx)}
                          onMouseLeave={() => setActivePieIndex(null)}
                          isAnimationActive={false}
                        >
                          {pieData.map((entry, idx) => (
                            <Cell
                              key={entry.id}
                              fill={entry.color}
                              opacity={activePieIndex === null || activePieIndex === idx ? 1 : 0.45}
                              stroke={isDark ? '#0f172a' : '#ffffff'}
                              strokeWidth={2}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(value: unknown, _name: unknown, item: { payload?: { party?: string; share?: number } }) => [
                            `${Number(value).toLocaleString()} votes (${item.payload?.share ?? 0}%)`,
                            item.payload?.party || 'Candidate'
                          ]}
                        />
                        <Legend
                          verticalAlign="bottom"
                          height={36}
                          formatter={value => (
                            <span style={{ color: axisTickColor, fontSize: '11px' }}>
                              {truncateLabel(String(value), 20)}
                            </span>
                          )}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-9">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {activePieIndex !== null && pieData[activePieIndex]
                          ? truncateLabel(pieData[activePieIndex].name, 14)
                          : 'Total Votes'}
                      </span>
                      <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {activePieIndex !== null && pieData[activePieIndex]
                          ? `${pieData[activePieIndex].share}%`
                          : selectedMetric.totalVotes.toLocaleString()}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Recharts Horizontal Bar Chart: Votes per Candidate */}
              <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Ranked Votes per Candidate</h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedMetric.totalVotes > 0
                      ? `Leader: ${selectedMetric.leaderName} (${selectedMetric.leaderShare}%)`
                      : '0 ballots recorded'}
                  </span>
                </div>

                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={selectedMetric.candidateShares}
                      layout="vertical"
                      margin={{ top: 8, right: 28, left: 12, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fill: axisTickColor, fontSize: 11 }}
                        axisLine={{ stroke: gridColor }}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="shortName"
                        width={130}
                        tick={{ fill: axisTickColor, fontSize: 11 }}
                        axisLine={{ stroke: gridColor }}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                        contentStyle={tooltipStyle}
                        formatter={(value: unknown, _name: unknown, item: { payload?: { share?: number; party?: string; symbol?: string } }) => [
                          `${Number(value).toLocaleString()} votes (${item.payload?.share ?? 0}%)`,
                          `${item.payload?.party || ''} · ${item.payload?.symbol || ''}`
                        ]}
                      />
                      <Bar dataKey="votes" radius={[0, 6, 6, 0]} maxBarSize={28} isAnimationActive={false}>
                        {selectedMetric.candidateShares.map(entry => (
                          <Cell key={entry.id} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Section 2: Constituency Turnout Breakdowns & Election Tier Comparison */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              02. Constituency Turnout Breakdowns
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click any constituency bar to focus its candidate vote-share charts above.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs shrink-0">
            <button
              type="button"
              onClick={() => setTurnoutChartMode('percent')}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap shrink-0 transition-colors ${
                turnoutChartMode === 'percent'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Turnout %
            </button>
            <button
              type="button"
              onClick={() => setTurnoutChartMode('volume')}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap shrink-0 transition-colors ${
                turnoutChartMode === 'volume'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Votes Cast
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Composed Chart: Turnout % & Votes Cast per Constituency */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>
                  {turnoutChartMode === 'percent'
                    ? 'Turnout Rate (%) & Ballots by Constituency'
                    : 'Total Ballots Cast by Constituency'}
                </span>
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Top {turnoutChartData.length} shown
              </span>
            </div>

            {turnoutChartData.length === 0 ? (
              <div className="h-[300px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                No constituencies match the selected tier filter.
              </div>
            ) : (
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={turnoutChartData}
                    margin={{ top: 12, right: 20, left: 4, bottom: 28 }}
                    onClick={state => {
                      const clickedId = (state as { activePayload?: Array<{ payload?: { id?: string } }> })
                        ?.activePayload?.[0]?.payload?.id;
                      if (clickedId) {
                        hasManuallySelectedRef.current = true;
                        setSelectedElectionId(clickedId);
                        setActivePieIndex(null);
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis
                      dataKey="name"
                      angle={-22}
                      textAnchor="end"
                      height={56}
                      interval={0}
                      tick={{ fill: axisTickColor, fontSize: 10 }}
                      axisLine={{ stroke: gridColor }}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      axisLine={{ stroke: gridColor }}
                      tickLine={false}
                      unit={turnoutChartMode === 'percent' ? '%' : ''}
                    />
                    {turnoutChartMode === 'percent' && (
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        allowDecimals={false}
                        tick={{ fill: axisTickColor, fontSize: 11 }}
                        axisLine={{ stroke: gridColor }}
                        tickLine={false}
                      />
                    )}
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelStyle={{ color: tooltipText, fontWeight: 600, marginBottom: 4 }}
                      formatter={(value: unknown, name: unknown) => {
                        if (name === 'Turnout %') return [`${value}%`, 'Turnout Rate'];
                        return [Number(value).toLocaleString(), String(name)];
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px', color: tooltipMuted }} />
                    {turnoutChartMode === 'percent' ? (
                      <>
                        <Bar
                          yAxisId="left"
                          dataKey="turnoutPct"
                          name="Turnout %"
                          fill="#2563eb"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={36}
                          cursor="pointer"
                          isAnimationActive={false}
                        />
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="votesCast"
                          name="Votes Cast"
                          stroke="#d97706"
                          strokeWidth={2}
                          dot={{ r: 3.5, fill: '#d97706' }}
                          isAnimationActive={false}
                        />
                      </>
                    ) : (
                      <Bar
                        yAxisId="left"
                        dataKey="votesCast"
                        name="Votes Cast"
                        fill="#059669"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={36}
                        cursor="pointer"
                        isAnimationActive={false}
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Cumulative Ballot Flow Over Mined Blocks (AreaChart) */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>Cumulative Ledger Activity</span>
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {blocks.length} blocks
              </span>
            </div>

            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={blockTimelineData} margin={{ top: 12, right: 10, left: -12, bottom: 12 }}>
                  <defs>
                    <linearGradient id="electraBallotArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#d97706" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#d97706" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: axisTickColor, fontSize: 10 }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: unknown, name: unknown) => [
                      Number(value).toLocaleString(),
                      name === 'cumulative' ? 'Cumulative Ballots' : 'Block Transactions'
                    ]}
                    labelFormatter={label => `Block ${label}`}
                  />
                  <Area
                    type="monotone"
                    dataKey="cumulative"
                    name="cumulative"
                    stroke="#d97706"
                    strokeWidth={2}
                    fill="url(#electraBallotArea)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Turnout by Election Tier + Searchable Constituency Table */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            03. Tier Summary &amp; Constituency Registry
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Compare participation across election tiers and filter individual constituencies.
          </p>
        </div>

        {/* Election Tier Bar Chart */}
        {tierBreakdownData.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Votes Cast by Election Tier</h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {tierBreakdownData.length} tiers represented
              </span>
            </div>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tierBreakdownData} margin={{ top: 8, right: 20, left: 0, bottom: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="shortTier"
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: unknown, _name: unknown, item: { payload?: { turnoutPct?: number; count?: number } }) => [
                      `${Number(value).toLocaleString()} votes (${item.payload?.turnoutPct ?? 0}% turnout · ${item.payload?.count ?? 0} elections)`,
                      'Total Ballots'
                    ]}
                  />
                  <Bar dataKey="votes" radius={[6, 6, 0, 0]} maxBarSize={44} isAnimationActive={false}>
                    {tierBreakdownData.map((entry, idx) => (
                      <Cell key={entry.tier} fill={SERIES_COLORS[idx % SERIES_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Searchable Constituency Turnout Table */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-400">
              Showing <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{tableRows.length}</span> of{' '}
              <span className="font-mono tabular-nums">{filteredMetrics.length}</span> constituencies · Click any row to load its charts
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={tableSearch}
                onChange={e => setTableSearch(e.target.value)}
                placeholder="Search constituency, tier, leader..."
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg pl-8 pr-8 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
              {tableSearch && (
                <button
                  type="button"
                  onClick={() => setTableSearch('')}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                    >
                      <span>Constituency</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-2.5 font-medium">Tier</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Leading Candidate</th>
                  <th className="px-4 py-2.5 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('votes')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ml-auto"
                    >
                      <span>Votes Cast</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-2.5 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('eligible')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ml-auto"
                    >
                      <span>Eligible</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-2.5 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('turnout')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white ml-auto"
                    >
                      <span>Turnout</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                {tableRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                      No constituencies match your search.
                    </td>
                  </tr>
                ) : (
                  tableRows.map(row => {
                    const isSelected = selectedMetric?.id === row.id;
                    return (
                      <tr
                        key={row.id}
                        onClick={() => {
                          hasManuallySelectedRef.current = true;
                          setSelectedElectionId(row.id);
                          setActivePieIndex(null);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="px-4 py-2.5">
                          <p className="font-semibold text-slate-900 dark:text-white">{row.constituency}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                            {row.title}
                          </p>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {row.type}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap capitalize">
                          {row.status.replace(/_/g, ' ')}
                        </td>
                        <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {row.leaderName}
                          {row.totalVotes > 0 && (
                            <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums ml-1.5">
                              ({row.leaderShare}%)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {row.totalVotes.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {row.eligible.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                          {row.turnoutPct.toFixed(2)}%
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
