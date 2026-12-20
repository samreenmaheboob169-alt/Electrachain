import React, { useState, useEffect } from 'react';
import {
  Search,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Blocks,
  FileCheck,
  Sparkles,
  Download,
  QrCode
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';
import { downloadVotingReceiptPdf, generateReceiptQrDataUrl } from '../services/receiptPdf';
import { Block, BallotTransaction, Election, VotingReceiptRecord } from '../types';

interface ReceiptVerifierProps {
  setCurrentTab: (tab: string) => void;
  initialReceiptCode?: string;
}

export const ReceiptVerifier: React.FC<ReceiptVerifierProps> = ({
  setCurrentTab,
  initialReceiptCode
}) => {
  const [receiptInput, setReceiptInput] = useState(initialReceiptCode || '');
  const [isSearching, setIsSearching] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [result, setResult] = useState<{
    searched: boolean;
    verified: boolean;
    block?: Block;
    tx?: BallotTransaction;
    election?: Election;
    receipt?: VotingReceiptRecord;
    message: string;
  } | null>(null);

  const blocks = ElectraChainStore.getBlocks();

  // Extract confirmed transactions for quick test buttons
  const allTxs: { code: string; blockNum: number; electionId: string }[] = [];
  blocks.forEach(b => {
    b.transactions.forEach(tx => {
      const chunk1 = tx.receiptHash.slice(0, 4).toUpperCase();
      const chunk2 = tx.receiptHash.slice(4, 8).toUpperCase();
      const chunk3 = tx.receiptHash.slice(8, 12).toUpperCase();
      allTxs.push({
        code: `VR-${chunk1}-${chunk2}-${chunk3}`,
        blockNum: b.blockNumber,
        electionId: tx.electionId
      });
    });
  });

  const handleVerify = async (codeToTest?: string) => {
    const query = (codeToTest ?? receiptInput).trim();
    if (!query) return;

    setReceiptInput(query);
    setIsSearching(true);
    setQrDataUrl('');

    try {
      const res = await ElectraChainStore.verifyReceiptAsync(query);
      const verified = Boolean(res?.verified);
      setResult({
        searched: true,
        verified,
        block: res?.block,
        tx: res?.tx,
        election: res?.election,
        receipt: res?.receipt,
        message: res?.message || 'Receipt lookup completed.'
      });

      if (verified) {
        const displayCode =
          res?.receipt?.receiptCode ||
          (res?.tx?.receiptHash
            ? `VR-${res.tx.receiptHash.slice(0, 4).toUpperCase()}-${res.tx.receiptHash.slice(4, 8).toUpperCase()}-${res.tx.receiptHash.slice(8, 12).toUpperCase()}`
            : query);
        const qr = await generateReceiptQrDataUrl(displayCode);
        setQrDataUrl(qr);
      }
    } catch {
      setResult({
        searched: true,
        verified: false,
        message: 'Unable to reach verification server. Please retry.'
      });
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    if (initialReceiptCode && initialReceiptCode.trim()) {
      handleVerify(initialReceiptCode.trim());
    }
  }, [initialReceiptCode]);

  const handleDownloadPdf = async () => {
    if (!result?.verified || !result.tx || !result.block) return;
    const receiptRecord: VotingReceiptRecord = result.receipt || {
      receiptCode: `VR-${result.tx.receiptHash.slice(0, 4).toUpperCase()}-${result.tx.receiptHash.slice(4, 8).toUpperCase()}-${result.tx.receiptHash.slice(8, 12).toUpperCase()}`,
      receiptHash: result.tx.receiptHash,
      electionId: result.tx.electionId,
      electionTitle: result.election?.title || result.tx.electionId,
      constituency: result.tx.constituency || result.election?.constituency || 'Verified Constituency',
      txHash: result.tx.txHash,
      blockNumber: result.block.blockNumber,
      status: 'confirmed',
      issuedAt: new Date(result.tx.timestamp).toISOString(),
      isDemo: Boolean(result.tx.isDemo || result.election?.isDemo)
    };
    await downloadVotingReceiptPdf(receiptRecord);
  };

  return (
    <div className="max-w-3xl mx-auto py-8 px-4 sm:px-6 space-y-8">
      {/* Title */}
      <div className="text-center space-y-2">
        <div className="inline-flex p-3 rounded-2xl bg-purple-50 dark:bg-purple-600/10 border border-purple-200 dark:border-purple-500/20 text-purple-700 dark:text-purple-400">
          <FileCheck className="w-8 h-8" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          Cryptographic Vote Receipt Verifier
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
          Verify that your ballot was officially recorded on the decentralized blockchain ledger without exposing your confidential candidate selection or personal identity.
        </p>
      </div>

      {/* Quick Test Receipt Buttons */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-sm">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <span>Click to Test Existing Blockchain Receipts:</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
          {allTxs.slice(0, 6).map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleVerify(item.code)}
              className="text-left p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 hover:bg-blue-50/70 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-slate-700 transition-all text-xs space-y-1"
            >
              <span className="font-mono font-bold text-amber-700 dark:text-amber-300 block truncate">
                {item.code}
              </span>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">Mined in Block #{item.blockNum}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Search Input Bar */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-md dark:shadow-xl">
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
          Paste or Enter Your Vote Receipt Code (e.g. VR-XXXX-XXXX-XXXX) or Transaction Hash:
        </label>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder="e.g. VR-C7B2-A9E1-45F8 or 0x..."
              value={receiptInput}
              onChange={e => setReceiptInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleVerify()}
              className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl pl-4 pr-10 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 font-mono focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
            />
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3.5 top-3.5" />
          </div>

          <button
            type="button"
            disabled={isSearching || !receiptInput.trim()}
            onClick={() => handleVerify()}
            className="px-6 py-3 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-blue-700/25 transition-all"
          >
            {isSearching ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Auditing Chain...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Verify on Ledger</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Verification Proof Result Card */}
      {result && result.searched && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 shadow-lg dark:shadow-2xl animate-fade-in">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3.5">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                result.verified
                  ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                  : 'bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30'
              }`}>
                {result.verified ? <CheckCircle2 className="w-6 h-6" /> : <AlertCircle className="w-6 h-6" />}
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {result.verified ? 'Receipt Authenticated on Blockchain' : 'Receipt Not Found'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                  Query: {receiptInput}
                </p>
              </div>
            </div>

            {result.verified && result.block && (
              <div className="flex items-center gap-2">
                {(result.tx?.isDemo || result.election?.isDemo) && (
                  <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30">
                    DEMO LEDGER
                  </span>
                )}
                <span className="text-xs font-mono font-bold px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30">
                  Confirmed in Block #{result.block.blockNumber}
                </span>
              </div>
            )}
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
            <p className="leading-relaxed">{result.message}</p>
          </div>

          {result.verified && result.block && result.tx && (
            <div className="space-y-4 font-mono text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="md:col-span-2 space-y-2">
                  <div className="flex justify-between gap-2 text-slate-500 dark:text-slate-400 text-[11px]">
                    <span>Election:</span>
                    <span className="text-slate-900 dark:text-slate-200 text-right font-sans font-semibold">
                      {result.election?.title || result.tx.electionId}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 text-slate-500 dark:text-slate-400 text-[11px]">
                    <span>Block Hash:</span>
                    <span className="text-slate-900 dark:text-slate-200 truncate max-w-[210px]">{result.block.hash}</span>
                  </div>
                  <div className="flex justify-between gap-2 text-slate-500 dark:text-slate-400 text-[11px]">
                    <span>Transaction Hash:</span>
                    <span className="text-blue-700 dark:text-blue-400 truncate max-w-[210px]">{result.tx.txHash}</span>
                  </div>
                  <div className="flex justify-between gap-2 text-slate-500 dark:text-slate-400 text-[11px]">
                    <span>Merkle Root:</span>
                    <span className="text-amber-700 dark:text-amber-400 truncate max-w-[210px]">{result.block.merkleRoot}</span>
                  </div>
                  <div className="flex justify-between gap-2 text-slate-500 dark:text-slate-400 text-[11px]">
                    <span>Block Timestamp:</span>
                    <span className="text-slate-900 dark:text-slate-200">{new Date(result.block.timestamp).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between gap-2 text-slate-500 dark:text-slate-400 text-[11px]">
                    <span>Ballot Confidentiality:</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold">100% Sealed (Choice & Identity Excluded)</span>
                  </div>
                </div>

                {qrDataUrl && (
                  <div className="flex flex-col items-center justify-center p-2 bg-white rounded-xl border border-slate-200">
                    <img src={qrDataUrl} alt="Receipt Verification QR Code" className="w-28 h-28" />
                    <span className="text-[10px] text-slate-600 mt-1 flex items-center gap-1 font-sans">
                      <QrCode className="w-3 h-3" />
                      Scan to Re-Verify
                    </span>
                  </div>
                )}
              </div>

              {/* Zero-Knowledge explanation */}
              <div className="p-4 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-500/20 text-xs text-purple-950 dark:text-purple-200 space-y-1 font-sans">
                <span className="font-bold">Privacy-Preserving Verification Principle: </span>
                <p className="text-[11px] text-purple-800 dark:text-purple-300 leading-relaxed mt-1">
                  This receipt proves your ballot commitment was mined into the immutable ledger without revealing your name, Voter ID, or selected candidate — preventing vote buying and coercion.
                </p>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2 font-sans">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm transition-all"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Official PDF Receipt</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentTab('explorer')}
                  className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold text-xs flex items-center gap-1.5 shadow-md shadow-blue-700/25 transition-all"
                >
                  <Blocks className="w-4 h-4" />
                  <span>Inspect Block #{result.block.blockNumber} in Explorer</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
