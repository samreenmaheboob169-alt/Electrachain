import React, { useState } from 'react';
import { 
  HelpCircle, 
  BookOpen, 
  Code2, 
  Send, 
  ChevronDown, 
  ChevronUp, 
  CheckCircle2, 
  MessageSquare, 
  ShieldCheck, 
  Sparkles,
  Mail,
  GraduationCap
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';

export const AboutHelp: React.FC = () => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [supportMessage, setSupportMessage] = useState({ name: '', email: '', subject: '', message: '' });
  const [submitted, setSubmitted] = useState(false);

  const faqs = [
    {
      q: 'How does ElectraChain keep my vote secret on a public blockchain?',
      a: 'The system uses an anonymous nullifier mechanism. When you register, your identity is verified against the test electoral roll and transformed into a cryptographic nullifier hash. When casting your vote, the candidate choice is recorded with a blinded ballot hash that contains no voter name or EPIC number. This ensures the public ledger records the tally without revealing who voted for whom.'
    },
    {
      q: 'How does the system prevent an elector from voting twice?',
      a: 'Each voter has a unique nullifier derived from their EPIC number and secret system salt. When a ballot is submitted, the smart contract checks whether the nullifier has already been recorded. If so, the transaction is immediately rejected, and a duplicate vote security alert is flagged.'
    },
    {
      q: 'What is a Vote Verification Receipt (VR-XXXX)?',
      a: 'It is a proof-of-inclusion cryptographic hash issued after your ballot is mined into a block. You can paste this code into the Receipt Verifier to verify that your ballot is counted in the blockchain ledger, without revealing your candidate selection.'
    },
    {
      q: 'Can anyone tamper with the vote tallies in past blocks?',
      a: 'No. Every block contains a SHA-256 Merkle root of its transactions and the hash of the preceding block. Changing any vote alters that block\'s hash and breaks the chain of all subsequent blocks. You can test this live using the "Simulate Block Tamper" button in the Blockchain Explorer.'
    },
    {
      q: 'Why can\'t this system be used for real national elections immediately?',
      a: 'Real-world public elections require sovereign constitutional approval, coercion-free physical environments (preventing vote-buying or forced voting at home), hardware security module (HSM) certifications, and voter verifiable paper audit trails (VVPAT). This project is an academic simulation.'
    }
  ];

  const handleSupportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportMessage.name || !supportMessage.email || !supportMessage.message) return;

    ElectraChainStore.logAudit('USER_SUPPORT_INQUIRY', supportMessage.email, `Inquiry submitted: ${supportMessage.subject || 'General'}`);
    setSubmitted(true);
    setSupportMessage({ name: '', email: '', subject: '', message: '' });
    setTimeout(() => setSubmitted(false), 5000);
  };

  return (
    <div className="space-y-12 py-6 max-w-4xl mx-auto">
      
      {/* Title */}
      <div className="text-center space-y-3">
        <div className="inline-flex p-3 rounded-2xl bg-blue-50 dark:bg-blue-600/10 border border-blue-200 dark:border-blue-500/20 text-blue-700 dark:text-blue-400">
          <GraduationCap className="w-8 h-8" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          About ElectraChain & Engineering Specifications
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
          College Mini-Project Documentation: Blockchain-Based Secure Online Voting and Election Tracking System.
        </p>
      </div>

      {/* Project Overview Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-4 shadow-sm dark:shadow-xl">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-blue-700 dark:text-blue-400" />
          <span>Project Abstract & Scope</span>
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Traditional democratic elections rely heavily on centralized electronic voting machines or manual paper ballots, requiring physical presence at designated polling stations. <strong className="text-slate-900 dark:text-white">ElectraChain</strong> investigates how decentralized blockchain consensus, cryptographic hash chains, voter identity validation, and anonymous ballot separation can enable remote voting from home without compromising ballot secrecy or auditability.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-slate-200 dark:border-slate-800/80 text-xs font-mono">
          <div className="bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 uppercase block">Frontend Architecture</span>
            <span className="text-slate-900 dark:text-slate-200 font-semibold">React 19, TypeScript, Tailwind</span>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 uppercase block">Cryptography Engine</span>
            <span className="text-amber-700 dark:text-amber-400 font-semibold">SHA-256 Merkle Trees, ZK Nullifiers</span>
          </div>
          <div className="bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
            <span className="text-[10px] text-slate-500 uppercase block">Smart Contracts</span>
            <span className="text-blue-700 dark:text-blue-400 font-semibold">Solidity ^0.8.20 (ElectionVoting.sol)</span>
          </div>
        </div>
      </div>

      {/* FAQ Accordion */}
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <HelpCircle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          <span>Frequently Asked Questions</span>
        </h2>

        <div className="space-y-3">
          {faqs.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div 
                key={idx}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-all"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full text-left p-4 sm:p-5 flex items-center justify-between gap-4 font-semibold text-xs sm:text-sm text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
                >
                  <span>{faq.q}</span>
                  {isOpen ? <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-400 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 flex-shrink-0" />}
                </button>

                {isOpen && (
                  <div className="px-4 pb-5 pt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-200 dark:border-slate-800/60 bg-slate-50 dark:bg-slate-950/40 animate-fade-in">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Support & Academic Inquiry Form */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-5 shadow-sm dark:shadow-xl">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <span>Academic Project Inquiry & Issue Reporting</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Submit simulated feedback or report bugs for evaluation logging.
          </p>
        </div>

        {submitted && (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Thank you! Your inquiry has been submitted and logged into the audit ledger.</span>
          </div>
        )}

        <form onSubmit={handleSupportSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">Your Name *</label>
              <input
                type="text"
                placeholder="Student / Faculty Reviewer"
                value={supportMessage.name}
                onChange={e => setSupportMessage({ ...supportMessage, name: e.target.value })}
                className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                required
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">Email Address *</label>
              <input
                type="email"
                placeholder="reviewer@college.edu"
                value={supportMessage.email}
                onChange={e => setSupportMessage({ ...supportMessage, email: e.target.value })}
                className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">Subject</label>
            <input
              type="text"
              placeholder="e.g. Question on Nullifier Generation or Merkle Proofs"
              value={supportMessage.subject}
              onChange={e => setSupportMessage({ ...supportMessage, subject: e.target.value })}
              className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">Inquiry / Feedback *</label>
            <textarea
              rows={3}
              placeholder="Enter your message or questions about the cryptographic voting architecture..."
              value={supportMessage.message}
              onChange={e => setSupportMessage({ ...supportMessage, message: e.target.value })}
              className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
              required
            />
          </div>

          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm shadow-blue-700/20 transition-all"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send Academic Inquiry</span>
          </button>
        </form>
      </div>

    </div>
  );
};
