import React, { useState, useEffect, useRef } from 'react';
import {
  Users,
  Vote,
  BookOpen,
  GraduationCap,
  Calendar,
  Award,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Sparkles,
  Building2,
  ArrowRight,
  MapPin,
  ShieldCheck,
  Landmark
} from 'lucide-react';
import {
  ElectraChainStore,
  findMatchingElectionForUser,
  electionMatchesUserConstituency,
  isElectionEligibleForUserGeography
} from '../services/store';
import { INDIAN_ELECTION_TYPES } from '../data/indianElectionsDataset';
import { Election, Voter } from '../types';

interface CandidateProfilesProps {
  setCurrentTab: (tab: string) => void;
  currentUser: Voter | null;
  onSelectCandidateToVote?: (candidateId: string, electionId: string) => void;
  onViewCandidateHistory?: (candidateId: string) => void;
}

function getCandidateInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const CandidateProfiles: React.FC<CandidateProfilesProps> = ({
  setCurrentTab,
  currentUser,
  onSelectCandidateToVote,
  onViewCandidateHistory
}) => {
  const elections = ElectraChainStore.getElections();
  const hasManuallySelected = useRef(false);

  const [selectedCategory, setSelectedCategory] = useState<'All' | Election['type']>('All');
  const [selectedElectionId, setSelectedElectionId] = useState<string>(
    () => findMatchingElectionForUser(elections, currentUser)?.id || elections[0]?.id || ''
  );
  const [expandedManifesto, setExpandedManifesto] = useState<Record<string, boolean>>({});

  const categoryFilteredElections =
    selectedCategory === 'All'
      ? elections
      : elections.filter(e => e.type === selectedCategory);

  const sortedElections = [...categoryFilteredElections].sort((a, b) => {
    const aExact = electionMatchesUserConstituency(a, currentUser) ? 2 : isElectionEligibleForUserGeography(a, currentUser) ? 1 : 0;
    const bExact = electionMatchesUserConstituency(b, currentUser) ? 2 : isElectionEligibleForUserGeography(b, currentUser) ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;
    if (a.status === 'active' && b.status !== 'active') return -1;
    if (b.status === 'active' && a.status !== 'active') return 1;
    return 0;
  });

  // Automatically sync selected election to the logged-in user's registered Indian constituency or active category
  useEffect(() => {
    if (!sortedElections.length) return;
    const currentExists = sortedElections.some(e => e.id === selectedElectionId);
    if (!hasManuallySelected.current || !currentExists) {
      const matched = findMatchingElectionForUser(sortedElections, currentUser) || sortedElections[0];
      if (matched && matched.id !== selectedElectionId) {
        setSelectedElectionId(matched.id);
      }
    }
  }, [currentUser?.id, currentUser?.constituencyId, selectedCategory, elections.length]);

  useEffect(() => {
    hasManuallySelected.current = false;
  }, [currentUser?.id, currentUser?.constituencyId]);

  const currentElection =
    sortedElections.find(e => e.id === selectedElectionId) ||
    findMatchingElectionForUser(sortedElections, currentUser) ||
    sortedElections[0];

  const toggleManifesto = (candidateId: string) => {
    setExpandedManifesto(prev => ({
      ...prev,
      [candidateId]: !prev[candidateId]
    }));
  };

  const handleVoteForCandidate = (candidateId: string) => {
    if (onSelectCandidateToVote && currentElection) {
      onSelectCandidateToVote(candidateId, currentElection.id);
    }
    setCurrentTab('vote');
  };

  const isExactConstituency = Boolean(currentElection && electionMatchesUserConstituency(currentElection, currentUser));
  const isGeoEligible = Boolean(currentElection && isElectionEligibleForUserGeography(currentElection, currentUser));

  return (
    <div className="space-y-7 py-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Official Indian Election Candidates
            </h1>
            <span className="text-[10px] font-mono px-2.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-semibold flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              <span>Citizens of India (18+) • Ready to Vote</span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Official pre-loaded candidate rolls across 8 direct citizen election tiers (Lok Sabha, Vidhan Sabha, Gram Panchayat, Panchayat Samiti, Zila Panchayat, Municipal Corporation, Municipal Council, Nagar Panchayat) plus 3 indirect/special electoral college elections.
          </p>
        </div>

        {/* Election / Constituency Selector Dropdown */}
        <div className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm rounded-xl p-2 text-xs">
          <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400 flex-shrink-0" />
          <span className="text-slate-600 dark:text-slate-400 font-medium hidden sm:inline">Election:</span>
          <select
            value={currentElection?.id || ''}
            onChange={e => {
              hasManuallySelected.current = true;
              setSelectedElectionId(e.target.value);
            }}
            className="bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 font-semibold focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 max-w-[300px]"
          >
            {sortedElections.map(e => {
              const exact = electionMatchesUserConstituency(e, currentUser);
              const eligible = isElectionEligibleForUserGeography(e, currentUser);
              const tag = exact ? ' (Your Constituency)' : eligible ? ' (Eligible)' : '';
              return (
                <option key={e.id} value={e.id}>
                  [{e.type}] {e.constituency}{tag}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* 8-Tier Indian Election Category Filter Bar */}
      <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-xs">
        <div className="flex items-center gap-2 mb-2 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
          <Landmark className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          <span>Filter by Indian Election Tier:</span>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(['All', ...INDIAN_ELECTION_TYPES] as const).map(cat => {
            const count =
              cat === 'All'
                ? elections.length
                : elections.filter(e => e.type === cat).length;
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  hasManuallySelected.current = false;
                  setSelectedCategory(cat);
                }}
                className={`px-3 py-1.5 rounded-xl font-semibold transition-colors flex items-center gap-1.5 ${
                  active
                    ? 'bg-blue-700 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800'
                }`}
              >
                <span>{cat === 'All' ? 'All Indian Elections' : cat}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                    active ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-900 text-slate-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Election Overview Banner */}
      {currentElection && (
        <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="space-y-1">
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {currentElection.type} Election • {currentElection.state || 'India'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 text-sm">
                <MapPin className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>{currentElection.title}</span>
              </p>
              {currentUser && isExactConstituency && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-bold">
                  Your Registered Constituency
                </span>
              )}
              {currentUser && !isExactConstituency && isGeoEligible && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 font-bold">
                  {currentElection.type === 'Presidential' ? 'All-India Eligible' : `Eligible in ${currentUser.state}`}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Constituency / Jurisdiction
            </span>
            <p className="font-semibold text-slate-900 dark:text-slate-200">
              {currentElection.constituency}
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Official Contenders
            </span>
            <p className="font-semibold text-amber-700 dark:text-amber-400">
              {currentElection.candidates.length} Official Candidate{currentElection.candidates.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="space-y-1">
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Status
            </span>
            <span
              className={`inline-block px-2 py-0.5 rounded font-mono font-bold text-[10px] uppercase ${
                currentElection.status === 'active'
                  ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                  : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-transparent'
              }`}
            >
              {currentElection.status}
            </span>
          </div>
        </div>
      )}

      {/* Candidate Cards Grid */}
      {!currentElection || currentElection.candidates.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400 flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            No candidates listed for this selection.
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Select another Indian election tier above to inspect pre-loaded candidates and cast your ballot.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {currentElection.candidates.map(candidate => {
            const isExpanded = !!expandedManifesto[candidate.id];

            return (
              <div
                key={candidate.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-slate-700 transition-all p-6 space-y-5 shadow-sm hover:shadow-md dark:shadow-xl flex flex-col justify-between"
              >
                <div className="space-y-4">
                  {/* Top Profile Header */}
                  <div className="flex items-start gap-4">
                    <div className="relative flex-shrink-0">
                      {candidate.avatarUrl ? (
                        <img
                          src={candidate.avatarUrl}
                          alt={candidate.name}
                          className="w-16 h-16 rounded-2xl object-cover border-2 border-slate-200 dark:border-slate-700 shadow-sm"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-700 to-indigo-700 text-white font-extrabold text-lg flex items-center justify-center border-2 border-blue-200 dark:border-blue-700 shadow-sm">
                          {getCandidateInitials(candidate.name)}
                        </div>
                      )}
                      <div
                        className="absolute -bottom-1 -right-1 w-7 h-7 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-sm shadow-sm"
                        title={`Symbol: ${candidate.symbol}`}
                      >
                        {candidate.symbolIcon || '🌟'}
                      </div>
                    </div>

                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <h3 className="font-bold text-slate-900 dark:text-white text-base truncate">
                            {candidate.name}
                          </h3>
                          <Award className="w-4 h-4 text-blue-700 dark:text-blue-400 flex-shrink-0" />
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-semibold whitespace-nowrap">
                          Official Nominee
                        </span>
                      </div>

                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 truncate">
                        {candidate.party}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 font-mono pt-0.5">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-500" />
                          <span>Age {candidate.age}</span>
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1">
                          <GraduationCap className="w-3.5 h-3.5 text-slate-500" />
                          <span className="truncate max-w-[190px]">{candidate.education}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Development Vision Box */}
                  <div className="bg-slate-50 dark:bg-slate-950/70 rounded-xl p-3.5 border border-slate-200 dark:border-slate-800/80 space-y-1.5 text-xs">
                    <span className="text-[10px] font-mono text-blue-700 dark:text-blue-400 uppercase font-semibold flex items-center gap-1">
                      <Sparkles className="w-3 h-3" />
                      <span>Development &amp; Governance Roadmap:</span>
                    </span>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-[11px]">
                      "{candidate.developmentPlans}"
                    </p>
                  </div>

                  {/* Manifesto Section */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => toggleManifesto(candidate.id)}
                      className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white p-2.5 rounded-lg bg-slate-100 dark:bg-slate-950 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 transition-colors"
                    >
                      <span className="flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>Key Manifesto Pledges ({candidate.manifesto.length})</span>
                      </span>
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>

                    {isExpanded && (
                      <ul className="p-3 bg-slate-50 dark:bg-slate-950/80 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-2 text-xs text-slate-700 dark:text-slate-300 animate-fade-in">
                        {candidate.manifesto.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                            <span className="text-[11px] leading-relaxed">{item}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {/* Action Buttons: View History & Vote for Candidate */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] text-slate-500 font-mono">
                    Symbol:{' '}
                    <span className="text-slate-800 dark:text-slate-300 font-semibold">{candidate.symbol}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (onViewCandidateHistory) {
                          onViewCandidateHistory(candidate.id);
                        } else {
                          setCurrentTab('candidate-history');
                        }
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs transition-colors"
                    >
                      History &amp; Performance
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVoteForCandidate(candidate.id)}
                      className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm shadow-blue-700/20 dark:shadow-blue-600/30 transition-all hover:scale-[1.02]"
                    >
                      <Vote className="w-3.5 h-3.5 text-amber-300" />
                      <span>Vote in Booth</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
