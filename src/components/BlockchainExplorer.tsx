import React, { useState, useEffect, useMemo } from 'react';
import {
  Blocks,
  Search,
  AlertTriangle,
  RefreshCw,
  Code2,
  ShieldCheck,
  Copy,
  Check,
  ArrowRight,
  FileCode,
  Flame,
  Activity,
  X
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';
import { Block } from '../types';
import { SOLIDITY_CONTRACT_CODE, CONTRACT_BYTECODE_SAMPLE } from '../data/solidityContract';

interface BlockchainExplorerProps {
  setCurrentTab: (tab: string) => void;
}

export const BlockchainExplorer: React.FC<BlockchainExplorerProps> = () => {
  const [activeTab, setActiveTab] = useState<'blocks' | 'contract'>('blocks');
  const [selectedBlock, setSelectedBlock] = useState<Block | null>(null);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const [contractCopied, setContractCopied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [liveRefresh, setLiveRefresh] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(() => new Date());

  const blocks = ElectraChainStore.getBlocks();
  const integrity = ElectraChainStore.checkBlockchainIntegrity();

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
    if (!liveRefresh) return;
    const timer = setInterval(async () => {
      await ElectraChainStore.hydrateFromServer();
      setLastSyncedAt(new Date());
    }, 10000);
    return () => clearInterval(timer);
  }, [liveRefresh]);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedHash(id);
    setTimeout(() => setCopiedHash(null), 2000);
  };

  const handleCopyContract = () => {
    navigator.clipboard.writeText(SOLIDITY_CONTRACT_CODE);
    setContractCopied(true);
    setTimeout(() => setContractCopied(false), 2000);
  };

  const handleTamper = async (blockNum: number) => {
    await ElectraChainStore.simulateTamper(blockNum);
    setSelectedBlock(null);
  };

  const handleRestore = async () => {
    await ElectraChainStore.restoreBlockchain();
  };

  const totalTransactions = blocks.reduce((acc, b) => acc + b.transactions.length, 0);
  const nonGenesisBlocks = blocks.filter(b => b.blockNumber > 0);
  const avgTxPerBlock = nonGenesisBlocks.length
    ? (totalTransactions / nonGenesisBlocks.length).toFixed(1)
    : '0.0';
  const maxTxInBlock = Math.max(1, ...blocks.map(b => b.transactions.length));

  const recentBlocksForChart = useMemo(() => blocks.slice(-16), [blocks]);

  const filteredBlocks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const reversed = blocks.slice().reverse();
    if (!q) return reversed;
    return reversed.filter(block => {
      if (String(block.blockNumber).includes(q) || `#${block.blockNumber}`.includes(q)) return true;
      if (block.hash.toLowerCase().includes(q) || block.merkleRoot.toLowerCase().includes(q)) return true;
      return block.transactions.some(
        tx =>
          tx.txHash.toLowerCase().includes(q) ||
          tx.receiptHash.toLowerCase().includes(q) ||
          tx.electionId.toLowerCase().includes(q)
      );
    });
  }, [blocks, searchQuery]);

  return (
    <div className="space-y-8 py-6">
      {/* Explorer Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              ElectraChain Decentralized Block Explorer
            </h1>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 font-semibold">
              EVM Testnet
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Real-time public inspection of mined blocks, Merkle roots, cryptographic nullifier proofs, and smart contract bytecode.
          </p>
        </div>

        {/* Live Controls & View Switcher */}
        <div className="flex flex-wrap items-center gap-2">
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
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-50"
              title="Refresh ledger"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 hidden sm:inline">
              {lastSyncedAt.toLocaleTimeString()}
            </span>
          </div>

          <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs shadow-sm">
            <button
              type="button"
              onClick={() => setActiveTab('blocks')}
              className={`px-3.5 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
                activeTab === 'blocks'
                  ? 'bg-blue-700 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Blocks className="w-3.5 h-3.5" />
              <span>Mined Blocks ({blocks.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('contract')}
              className={`px-3.5 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
                activeTab === 'contract'
                  ? 'bg-blue-700 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Code2 className={`w-3.5 h-3.5 ${activeTab === 'contract' ? 'text-amber-300' : 'text-amber-600 dark:text-amber-400'}`} />
              <span>Solidity Contract</span>
            </button>
          </div>
        </div>
      </div>

      {/* Ledger Integrity Sentinel Banner */}
      <div
        className={`p-5 rounded-2xl border transition-all shadow-sm ${
          integrity.isValid
            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-300'
            : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-500/50 text-rose-900 dark:text-rose-200'
        }`}
      >
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                integrity.isValid
                  ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                  : 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400 animate-pulse'
              }`}
            >
              {integrity.isValid ? <ShieldCheck className="w-6 h-6" /> : <AlertTriangle className="w-6 h-6" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                  {integrity.isValid
                    ? 'Blockchain Cryptographic Integrity: 100% VALID'
                    : 'CRITICAL INTEGRITY FAILURE DETECTED!'}
                </h3>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase ${
                    integrity.isValid
                      ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                      : 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300'
                  }`}
                >
                  {integrity.isValid ? 'Tamper Proof' : 'Chain Invalidation'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {integrity.isValid
                  ? 'All block hashes, previous hash pointers, and Merkle root trees match cryptographically across validator nodes.'
                  : integrity.errorReason}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!integrity.isValid ? (
              <button
                type="button"
                onClick={handleRestore}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-lg shadow-emerald-600/25 transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Restore Valid Ledger</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleTamper(blocks.length > 1 ? 1 : 0)}
                className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-600/20 hover:bg-rose-100 dark:hover:bg-rose-600/30 border border-rose-300 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 font-semibold text-xs flex items-center gap-1.5 transition-all"
                title="Educational Demonstration: Intentionally modifies a transaction to show how blockchain hash validation breaks immediately"
              >
                <Flame className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                <span>Simulate Block Tamper (Demo Attack)</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Live Ledger Health & Throughput Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1 shadow-sm">
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono">Chain Height</span>
          <p className="text-xl font-bold font-mono text-slate-900 dark:text-white">
            Block #{Math.max(0, blocks.length - 1)}
          </p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">{blocks.length} total blocks</p>
        </div>
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1 shadow-sm">
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono">Total Ballot Tx</span>
          <p className="text-xl font-bold font-mono text-blue-700 dark:text-blue-400">{totalTransactions}</p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">Anonymous commitments</p>
        </div>
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1 shadow-sm">
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono">Avg Tx / Block</span>
          <p className="text-xl font-bold font-mono text-amber-700 dark:text-amber-400">{avgTxPerBlock}</p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">Excluding Genesis</p>
        </div>
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1 shadow-sm">
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono">Integrity Seal</span>
          <p
            className={`text-xl font-bold font-mono ${
              integrity.isValid
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {integrity.isValid ? 'VERIFIED' : 'INVALID'}
          </p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">SHA-256 Merkle chain</p>
        </div>
      </div>

      {/* Tab 1: Mined Blocks */}
      {activeTab === 'blocks' && (
        <div className="space-y-6">
          {/* Interactive Block Activity Chart + Visual Chain Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* SVG Block Activity Sparkline Bars */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                  <Activity className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span>Block Transaction Activity</span>
                </h3>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">Click bar to inspect</span>
              </div>

              <div className="h-36 flex items-end gap-1.5 pt-4 border-b border-slate-200 dark:border-slate-800 pb-2 px-1">
                {recentBlocksForChart.map(block => {
                  const txLen = block.transactions.length;
                  const heightPct = txLen === 0 ? 12 : Math.max(18, Math.round((txLen / maxTxInBlock) * 100));
                  const isTampered = integrity.tamperedBlockIndex === block.blockNumber;
                  const isSelected = selectedBlock?.blockNumber === block.blockNumber;

                  return (
                    <button
                      key={block.blockNumber}
                      type="button"
                      onClick={() => setSelectedBlock(block)}
                      title={`Block #${block.blockNumber}: ${txLen} ballot tx`}
                      className="flex-1 flex flex-col items-center justify-end gap-1 h-full group"
                    >
                      <span className="text-[9px] font-mono text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity">
                        {txLen}
                      </span>
                      <div
                        className={`w-full max-w-[26px] rounded-t-md transition-all ${
                          isTampered
                            ? 'bg-rose-500'
                            : isSelected
                              ? 'bg-amber-500'
                              : txLen === 0
                                ? 'bg-slate-200 dark:bg-slate-800'
                                : 'bg-blue-600 dark:bg-blue-500 group-hover:bg-blue-700 dark:group-hover:bg-blue-400'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
                <span>Block #{recentBlocksForChart[0]?.blockNumber ?? 0}</span>
                <span>Latest: #{recentBlocksForChart[recentBlocksForChart.length - 1]?.blockNumber ?? 0}</span>
              </div>
            </div>

            {/* Visual Blockchain Chain View */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                  <Blocks className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span>Cryptographic Chain Visualization</span>
                </h3>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                  Linked by Previous Hash pointers
                </span>
              </div>

              <div className="overflow-x-auto pb-2">
                <div className="flex items-center gap-3 min-w-max">
                  {blocks.map((block, idx) => {
                    const isTampered = integrity.tamperedBlockIndex === idx;
                    const isGenesis = block.blockNumber === 0;

                    return (
                      <React.Fragment key={block.blockNumber}>
                        <div
                          onClick={() => setSelectedBlock(block)}
                          className={`w-56 p-3.5 rounded-xl border cursor-pointer transition-all ${
                            selectedBlock?.blockNumber === block.blockNumber
                              ? 'bg-blue-50 dark:bg-blue-600/20 border-blue-500 dark:border-blue-400 ring-2 ring-blue-500/20'
                              : isTampered
                                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-500 animate-pulse'
                                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-slate-700 hover:bg-white dark:hover:bg-slate-900'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs mb-2">
                            <span
                              className={`font-mono font-bold ${
                                isGenesis
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-blue-700 dark:text-blue-400'
                              }`}
                            >
                              {isGenesis ? 'Genesis #0' : `Block #${block.blockNumber}`}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {block.transactions.length} Tx
                            </span>
                          </div>

                          <div className="space-y-1 text-[10px] font-mono text-slate-600 dark:text-slate-400">
                            <p className="truncate">
                              <span className="text-slate-400 dark:text-slate-500">Hash: </span>
                              <span
                                className={
                                  isTampered
                                    ? 'text-rose-600 dark:text-rose-400 font-bold'
                                    : 'text-slate-800 dark:text-slate-300'
                                }
                              >
                                {block.hash.slice(0, 12)}...
                              </span>
                            </p>
                            <p className="truncate">
                              <span className="text-slate-400 dark:text-slate-500">Prev: </span>
                              {block.previousHash.slice(0, 10)}...
                            </p>
                            <p className="text-slate-500">
                              {new Date(block.timestamp).toLocaleTimeString()}
                            </p>
                          </div>
                        </div>

                        {idx < blocks.length - 1 && (
                          <ArrowRight className="w-4 h-4 text-slate-400 dark:text-slate-600 flex-shrink-0" />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Searchable Blocks Registry Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-sm">Ledger Block Registry</h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Showing {filteredBlocks.length} of {blocks.length} blocks — click any row to inspect payload
                </span>
              </div>

              <div className="relative w-full sm:w-80">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search block #, tx hash, receipt, election..."
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl pl-8 pr-8 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 font-mono text-[11px] uppercase border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3">Block #</th>
                    <th className="px-4 py-3">Age / Timestamp</th>
                    <th className="px-4 py-3">Transactions</th>
                    <th className="px-4 py-3">Merkle Root</th>
                    <th className="px-4 py-3">Block Hash</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/60 text-slate-700 dark:text-slate-300 font-mono text-[11px]">
                  {filteredBlocks.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400 font-sans">
                        No blocks match &ldquo;{searchQuery}&rdquo;. Try clearing your search filter.
                      </td>
                    </tr>
                  ) : (
                    filteredBlocks.map(block => (
                      <tr
                        key={block.blockNumber}
                        onClick={() => setSelectedBlock(block)}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors ${
                          selectedBlock?.blockNumber === block.blockNumber
                            ? 'bg-blue-50/70 dark:bg-blue-600/10'
                            : ''
                        }`}
                      >
                        <td className="px-4 py-3 font-bold text-blue-700 dark:text-blue-400">
                          #{block.blockNumber}
                        </td>
                        <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                          {new Date(block.timestamp).toLocaleString()}
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                            {block.transactions.length} ballots
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                          {block.merkleRoot.slice(0, 16)}...
                        </td>
                        <td className="px-4 py-3 text-amber-700 dark:text-amber-300 font-medium">
                          {block.hash.slice(0, 18)}...
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setSelectedBlock(block);
                            }}
                            className="px-2.5 py-1 rounded bg-blue-50 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-slate-700 text-blue-800 dark:text-blue-300 font-medium transition-colors"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Selected Block Inspection Drawer */}
          {selectedBlock && (
            <div className="bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-500/30 rounded-2xl p-6 space-y-6 shadow-xl">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-600/20 text-blue-700 dark:text-blue-400 flex items-center justify-center font-bold font-mono border border-blue-200 dark:border-transparent">
                    #{selectedBlock.blockNumber}
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 dark:text-white text-base">
                      Block #{selectedBlock.blockNumber} Header &amp; Transactions
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      Mined by: {selectedBlock.minedBy}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedBlock(null)}
                  className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
                <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Block Hash:</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(selectedBlock.hash, 'hash')}
                      className="text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 flex items-center gap-1"
                    >
                      {selectedBlock.hash.slice(0, 16)}...
                      {copiedHash === 'hash' ? (
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Previous Hash:</span>
                    <span className="text-slate-800 dark:text-slate-300">
                      {selectedBlock.previousHash.slice(0, 16)}...
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Merkle Root:</span>
                    <span className="text-amber-700 dark:text-amber-300 font-medium">
                      {selectedBlock.merkleRoot.slice(0, 16)}...
                    </span>
                  </div>
                </div>

                <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Nonce:</span>
                    <span className="text-slate-900 dark:text-slate-200">{selectedBlock.nonce}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Difficulty:</span>
                    <span className="text-slate-900 dark:text-slate-200">{selectedBlock.difficulty}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Timestamp:</span>
                    <span className="text-slate-900 dark:text-slate-200">
                      {new Date(selectedBlock.timestamp).toISOString()}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h4 className="font-bold text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300 font-mono">
                  Anonymous Ballot Transactions in this Block ({selectedBlock.transactions.length})
                </h4>

                {selectedBlock.transactions.length === 0 ? (
                  <p className="text-xs text-slate-500 italic p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                    Genesis block contains no voter transactions.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedBlock.transactions.map((tx, i) => (
                      <div
                        key={tx.txHash || i}
                        className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs font-mono"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-blue-700 dark:text-blue-400 font-semibold truncate max-w-sm">
                            Tx: {tx.txHash}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {tx.isDemo && (
                              <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                                DEMO
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                              CONFIRMED
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-400 pt-1 border-t border-slate-200 dark:border-slate-900">
                          <div>
                            <span className="text-slate-500">Receipt Hash: </span>
                            <span className="text-amber-700 dark:text-amber-300 font-medium">
                              {tx.receiptHash.slice(0, 18)}...
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Election: </span>
                            <span className="text-slate-800 dark:text-slate-300">{tx.electionId}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">Ballot Decoupling: </span>
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                              Voter ID &amp; Choice Sealed Off-Chain
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">
                              {tx.ballotCommitment ? 'Ballot Commitment: ' : 'Validator Sig: '}
                            </span>
                            <span className="text-slate-600 dark:text-slate-400">
                              {(tx.ballotCommitment || tx.signature).slice(0, 18)}...
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Solidity Smart Contract Viewer */}
      {activeTab === 'contract' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6 shadow-sm">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <FileCode className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                <h3 className="font-bold text-slate-900 dark:text-white text-base">ElectionVoting.sol</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 font-semibold">
                  Solidity ^0.8.20
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Verified Smart Contract source code enforcing anonymous nullifier registration, duplicate vote prevention, and proof receipts.
              </p>
            </div>

            <button
              type="button"
              onClick={handleCopyContract}
              className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              {contractCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Copied to Clipboard!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Copy Contract Code</span>
                </>
              )}
            </button>
          </div>

          <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-800 dark:text-slate-300 p-4 max-h-[500px] overflow-y-auto">
            <pre className="whitespace-pre-wrap leading-relaxed">{SOLIDITY_CONTRACT_CODE}</pre>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <span className="text-slate-500 dark:text-slate-400 uppercase text-[10px] block font-bold">
                Compiler ABI Methods:
              </span>
              <ul className="space-y-1 text-slate-700 dark:text-slate-300 text-[11px]">
                <li>
                  • <span className="text-blue-700 dark:text-blue-400">castBallot(bytes32, bytes32, bytes32, bytes32)</span>
                </li>
                <li>
                  • <span className="text-blue-700 dark:text-blue-400">verifyReceipt(bytes32, bytes32) returns (bool)</span>
                </li>
                <li>
                  • <span className="text-blue-700 dark:text-blue-400">closeElection(bytes32)</span>
                </li>
              </ul>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <span className="text-slate-500 dark:text-slate-400 uppercase text-[10px] block font-bold">
                EVM Bytecode Sample:
              </span>
              <p className="text-[10px] text-slate-600 dark:text-slate-400 break-all line-clamp-3">
                {CONTRACT_BYTECODE_SAMPLE}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
