import React from 'react';
import { ShieldCheck, Vote, GitBranch, Cpu, Lock, AlertTriangle, FileCode } from 'lucide-react';
import { ElectraChainStore } from '../services/store';

interface FooterProps {
  setCurrentTab: (tab: string) => void;
}

export const Footer: React.FC<FooterProps> = ({ setCurrentTab }) => {
  const blocks = ElectraChainStore.getBlocks();
  const latestBlock = blocks[blocks.length - 1];

  return (
    <footer className="bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 text-xs">
      {/* Real-time Testnet Node Bar */}
      <div className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800/80 py-2 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Testnet Node: Online</span>
            <span className="text-slate-300 dark:text-slate-600">|</span>
            <span className="text-slate-700 dark:text-slate-300">Chain ID: 0x1337 (Local EVM)</span>
            <span className="text-slate-300 dark:text-slate-600">|</span>
            <span className="text-slate-700 dark:text-slate-300">Height: Block #{latestBlock?.blockNumber ?? 0}</span>
          </div>

          <div className="flex items-center gap-4 text-slate-600 dark:text-slate-400">
            <span className="flex items-center gap-1">
              <Cpu className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              <span>Consensus: PoS-BFT Validator</span>
            </span>
            <span className="hidden sm:inline text-slate-300 dark:text-slate-600">|</span>
            <span className="hidden sm:flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Zero-Knowledge Nullifiers</span>
            </span>
          </div>
        </div>
      </div>

      {/* Main Footer Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          
          {/* Col 1: About Prototype */}
          <div className="md:col-span-2 space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-blue-700 flex items-center justify-center text-white">
                <Vote className="w-4 h-4 text-amber-300" />
              </div>
              <span className="font-extrabold text-base text-slate-900 dark:text-white tracking-tight">ElectraChain</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed text-xs max-w-md">
              A comprehensive academic mini-project demonstrating how blockchain consensus, 
              cryptographic hash trees, voter identity validation, and anonymous ballot separation 
              can enhance election integrity and public auditability.
            </p>
            
            {/* Academic Notice Banner */}
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-900 dark:text-amber-300 text-[11px] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
              <div>
                <span className="font-semibold text-amber-950 dark:text-amber-200">Academic Prototype Notice: </span>
                This system utilizes simulated voter registries and a local test ledger. It is not connected to any official governmental election commission. Real-world public remote voting requires independent audits, end-to-end verifiability, and coercion-free environments.
              </div>
            </div>
          </div>

          {/* Col 2: Architecture & Security */}
          <div className="space-y-2">
            <h4 className="text-slate-900 dark:text-white font-semibold text-xs tracking-wider uppercase">Cybersecurity</h4>
            <ul className="space-y-1.5 text-slate-600 dark:text-slate-400">
              <li>
                <button onClick={() => setCurrentTab('security')} className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
                  Zero-Knowledge Nullifiers
                </button>
              </li>
              <li>
                <button onClick={() => setCurrentTab('security')} className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
                  Decoupled Ballot Storage
                </button>
              </li>
              <li>
                <button onClick={() => setCurrentTab('security')} className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
                  Merkle Tree Block Auditing
                </button>
              </li>
              <li>
                <button onClick={() => setCurrentTab('verify-receipt')} className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
                  Voter Verification Receipts
                </button>
              </li>
              <li>
                <button onClick={() => setCurrentTab('security')} className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
                  Threat Model & Limitations
                </button>
              </li>
            </ul>
          </div>

          {/* Col 3: Quick Navigation */}
          <div className="space-y-2">
            <h4 className="text-slate-900 dark:text-white font-semibold text-xs tracking-wider uppercase">Quick Links</h4>
            <ul className="space-y-1.5 text-slate-600 dark:text-slate-400">
              <li>
                <button onClick={() => setCurrentTab('dashboard')} className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
                  Active Elections
                </button>
              </li>
              <li>
                <button onClick={() => setCurrentTab('vote')} className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
                  Secure Voting Booth
                </button>
              </li>
              <li>
                <button onClick={() => setCurrentTab('explorer')} className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
                  Blockchain Block Explorer
                </button>
              </li>
              <li>
                <button onClick={() => setCurrentTab('results')} className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
                  Election Results & Charts
                </button>
              </li>
              <li>
                <button onClick={() => setCurrentTab('live-charts')} className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
                  Live Recharts Analytics
                </button>
              </li>
              <li>
                <button onClick={() => setCurrentTab('about')} className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors">
                  Project Documentation & FAQ
                </button>
              </li>
            </ul>
          </div>

        </div>

        {/* Bottom Credits & Copyright */}
        <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-slate-500 dark:text-slate-400">
          <p>© 2026 ElectraChain — College Engineering Mini Project. Developed with React, TypeScript & Solidity.</p>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>SHA-256 Engine Verified</span>
            </span>
            <button 
              onClick={() => ElectraChainStore.resetDemoData()}
              className="text-amber-700 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-300 font-semibold hover:underline"
            >
              Reset Demo Data
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
