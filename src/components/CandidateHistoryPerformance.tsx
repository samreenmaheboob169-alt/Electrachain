import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSearch,
  GraduationCap,
  Hammer,
  HeartHandshake,
  Landmark,
  Loader2,
  MapPin,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  Users
} from 'lucide-react';
import { apiRequest } from '../services/api';
import { ElectraChainStore } from '../services/store';
import { buildCandidateHistoryDirectory } from '../data/candidateHistoryDataset';
import type {
  CandidateHistoryRecord,
  CandidateProjectItem,
  CandidatePromiseItem
} from '../types';

interface CandidateHistoryPerformanceProps {
  initialCandidateId?: string;
  onClearInitialCandidate?: () => void;
  setCurrentTab?: (tab: string) => void;
}

function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function CandidateAvatar({
  name,
  photoUrl,
  sizeClass = 'w-14 h-14 text-base'
}: {
  name: string;
  photoUrl?: string;
  sizeClass?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (photoUrl && !imgFailed) {
    return (
      <img
        src={photoUrl}
        alt={`Portrait of ${name}`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-xl bg-slate-800 dark:bg-slate-700 text-white font-bold flex items-center justify-center border border-slate-300 dark:border-slate-600 shrink-0 select-none`}
      aria-label={`Initials for ${name}`}
    >
      {getInitials(name)}
    </div>
  );
}

function StatusLabel({
  status
}: {
  status:
    | CandidateProjectItem['status']
    | CandidatePromiseItem['status']
    | 'Won'
    | 'Lost'
    | 'Contested';
}) {
  if (status === 'Completed' || status === 'Won') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }
  if (status === 'In Progress' || status === 'Partially Fulfilled' || status === 'Contested') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }
  if (status === 'Planned') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
        <Calendar className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }
  if (status === 'Lost' || status === 'Not Started') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
        <span>{status}</span>
      </span>
    );
  }
  return (
    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
      Data Not Available
    </span>
  );
}

export const CandidateHistoryPerformance: React.FC<CandidateHistoryPerformanceProps> = ({
  initialCandidateId,
  onClearInitialCandidate,
  setCurrentTab
}) => {
  const [records, setRecords] = useState<CandidateHistoryRecord[]>(() =>
    buildCandidateHistoryDirectory(ElectraChainStore.getElections())
  );
  const [liveResearchedRecords, setLiveResearchedRecords] = useState<CandidateHistoryRecord[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [directoryError, setDirectoryError] = useState<string | null>(null);

  // Filters & search
  const [searchQuery, setSearchQuery] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [constituencyFilter, setConstituencyFilter] = useState('');
  const [partyFilter, setPartyFilter] = useState('');

  // Selected candidate dossier
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  // Official public record lookup (ECI / MyNeta / ADR / PRS)
  const [lookupName, setLookupName] = useState('');
  const [lookupState, setLookupState] = useState('');
  const [lookupConstituency, setLookupConstituency] = useState('');
  const [lookupParty, setLookupParty] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const fetchDirectory = async () => {
      setLoadingDirectory(true);
      setDirectoryError(null);
      try {
        const { ok, data } = await apiRequest<{
          success?: boolean;
          records?: CandidateHistoryRecord[];
          message?: string;
        }>('/api/candidates/history');

        if (!active) return;
        if (ok && data?.success && Array.isArray(data.records)) {
          setRecords(data.records);
        } else {
          setDirectoryError(
            data?.message || 'Unable to load candidate history from server. Showing local registry.'
          );
        }
      } catch {
        if (active) {
          setDirectoryError('Network issue loading candidate history. Showing local registry.');
        }
      } finally {
        if (active) setLoadingDirectory(false);
      }
    };

    fetchDirectory();
    return () => {
      active = false;
    };
  }, []);

  const allRecords = useMemo(() => {
    return [...liveResearchedRecords, ...records];
  }, [liveResearchedRecords, records]);

  // Pre-select candidate if opened from Candidate Profiles tab
  useEffect(() => {
    if (!initialCandidateId || allRecords.length === 0) return;
    const match = allRecords.find(
      r => r.candidateId === initialCandidateId || r.id === initialCandidateId
    );
    if (match) {
      setSelectedRecordId(match.id);
    }
  }, [initialCandidateId, allRecords]);

  // Dynamic facets
  const states = useMemo(
    () => Array.from(new Set(allRecords.map(r => r.state).filter(Boolean))).sort(),
    [allRecords]
  );

  const constituencies = useMemo(
    () =>
      Array.from(
        new Set(
          allRecords
            .filter(r => !stateFilter || r.state === stateFilter)
            .map(r => r.constituency)
            .filter(Boolean)
        )
      ).sort(),
    [allRecords, stateFilter]
  );

  const parties = useMemo(
    () => Array.from(new Set(allRecords.map(r => r.party).filter(Boolean))).sort(),
    [allRecords]
  );

  // Neutral filtering (never ranked or sorted by performance score)
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRecords.filter(rec => {
      if (stateFilter && rec.state !== stateFilter) return false;
      if (constituencyFilter && rec.constituency !== constituencyFilter) return false;
      if (partyFilter && rec.party !== partyFilter) return false;
      if (q) {
        const hay = [
          rec.name,
          rec.party,
          rec.constituency,
          rec.state,
          rec.electionType,
          rec.educationalQualification
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allRecords, searchQuery, stateFilter, constituencyFilter, partyFilter]);

  const selectedRecord = useMemo(
    () => allRecords.find(r => r.id === selectedRecordId) || null,
    [allRecords, selectedRecordId]
  );

  const handleResetFilters = () => {
    setSearchQuery('');
    setStateFilter('');
    setConstituencyFilter('');
    setPartyFilter('');
  };

  const handleOfficialLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lookupName.trim().length < 2) {
      setLookupError('Enter at least 2 characters for the candidate name.');
      return;
    }

    setLookupLoading(true);
    setLookupError(null);
    try {
      const { ok, data } = await apiRequest<{
        success?: boolean;
        record?: CandidateHistoryRecord;
        message?: string;
      }>('/api/candidates/history/research', {
        method: 'POST',
        body: {
          candidateName: lookupName.trim(),
          state: lookupState.trim() || undefined,
          constituency: lookupConstituency.trim() || undefined,
          party: lookupParty.trim() || undefined
        }
      });

      if (ok && data?.success && data.record) {
        setLiveResearchedRecords(prev => [data.record!, ...prev]);
        setSelectedRecordId(data.record.id);
        setLookupName('');
        setLookupState('');
        setLookupConstituency('');
        setLookupParty('');
      } else {
        setLookupError(
          data?.message ||
            'Could not retrieve verified public record data from official portals right now.'
        );
      }
    } catch {
      setLookupError('Network error while querying official public sources.');
    } finally {
      setLookupLoading(false);
    }
  };

  // Detailed Dossier View
  if (selectedRecord) {
    const att = selectedRecord.attendanceAndParticipation;

    return (
      <div className="space-y-6 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedRecordId(null);
              if (onClearInitialCandidate) onClearInitialCandidate();
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to All Candidates</span>
          </button>

          <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2 tabular-nums">
            <Scale className="w-3.5 h-3.5 text-slate-500" />
            <span>Politically Neutral Public Record</span>
            <span aria-hidden="true">·</span>
            <span>Last Verified: {selectedRecord.verificationDate}</span>
          </div>
        </div>

        {/* Profile Overview Card */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-5">
            <div className="flex items-start gap-4">
              <CandidateAvatar
                name={selectedRecord.name}
                photoUrl={selectedRecord.photoUrl}
                sizeClass="w-20 h-20 text-xl"
              />
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {selectedRecord.electionType} · {selectedRecord.state} · {selectedRecord.constituency}
                </p>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                  {selectedRecord.name}
                </h1>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-blue-800 dark:text-blue-300">
                    {selectedRecord.party}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Symbol: {selectedRecord.partySymbolIcon} {selectedRecord.partySymbol}
                  </span>
                </div>
              </div>
            </div>

            {selectedRecord.electionId && setCurrentTab && (
              <button
                type="button"
                onClick={() => setCurrentTab('candidates')}
                className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Open Election Ballot Roll
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div className="space-y-1">
              <div className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-medium">
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Educational Qualification</span>
              </div>
              <p className="text-slate-900 dark:text-slate-100 font-medium leading-relaxed">
                {selectedRecord.educationalQualification}
              </p>
            </div>

            <div className="space-y-1">
              <div className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-medium">
                <Briefcase className="w-3.5 h-3.5" />
                <span>Political Experience</span>
              </div>
              <p className="text-slate-900 dark:text-slate-100 font-medium leading-relaxed">
                {selectedRecord.politicalExperience}
              </p>
            </div>
          </div>
        </section>

        {/* Election History Timeline */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Landmark className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>Election History Timeline</span>
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {selectedRecord.previousElections.length} record
              {selectedRecord.previousElections.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="space-y-4">
            {selectedRecord.previousElections.map((entry, idx) => (
              <div
                key={`${entry.year}-${idx}`}
                className="relative pl-6 pb-4 last:pb-0 border-l border-slate-200 dark:border-slate-800 ml-2"
              >
                <span className="absolute -left-1.5 top-1 w-3 h-3 rounded-full bg-blue-700 dark:bg-blue-400 border-2 border-white dark:border-slate-900" />
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {entry.year} · {entry.electionType} · {entry.constituency}, {entry.state}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {entry.electionTitle}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Party: {entry.party}
                    </p>
                  </div>
                  <StatusLabel status={entry.result} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/70 text-xs tabular-nums">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Votes Received</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {entry.votesReceived}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Vote Share</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {entry.voteSharePercent}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Margin / Position</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {entry.marginOrPosition}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Parliamentary / Assembly Attendance & Participation */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>Parliamentary / Assembly Attendance &amp; Participation</span>
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {att.houseName} · Term: {att.termPeriod}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 text-xs tabular-nums">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400 block">Attendance</span>
              <span className="font-mono text-sm font-bold text-slate-900 dark:text-white mt-1 block">
                {att.attendancePercent}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400 block">Debates</span>
              <span className="font-mono text-sm font-bold text-slate-900 dark:text-white mt-1 block">
                {att.debatesParticipated}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400 block">Questions Raised</span>
              <span className="font-mono text-sm font-bold text-slate-900 dark:text-white mt-1 block">
                {att.questionsRaised}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400 block">Private Bills</span>
              <span className="font-mono text-sm font-bold text-slate-900 dark:text-white mt-1 block">
                {att.privateMemberBills}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 col-span-2 sm:col-span-1">
              <span className="text-slate-500 dark:text-slate-400 block">Committees</span>
              <span className="font-medium text-slate-900 dark:text-white mt-1 block">
                {att.committeeMemberships}
              </span>
            </div>
          </div>
        </section>

        {/* Development Projects & Public Welfare Work */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Hammer className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>Development Projects</span>
            </h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {selectedRecord.developmentProjects.map((proj, idx) => (
                <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {proj.title}
                    </h3>
                    <StatusLabel status={proj.status} />
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {proj.description}
                  </p>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {proj.sector} · {proj.timeframe}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>Public Welfare Work</span>
            </h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {selectedRecord.publicWelfareWork.map((work, idx) => (
                <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {work.title}
                    </h3>
                    <StatusLabel status={work.status} />
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {work.description}
                  </p>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {work.sector} · {work.timeframe}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Previous Election Promises & Completion Status */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>Previous Election Promises &amp; Completion Status</span>
          </h2>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {selectedRecord.previousPromises.map((item, idx) => (
              <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.promise}
                  </h3>
                  <StatusLabel status={item.status} />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.evidenceNote}
                </p>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Election Year: {item.electionYear}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Official Sources & Verification Date */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Official Source Links &amp; Verification</span>
            </h2>
            <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              Verification Date: {selectedRecord.verificationDate}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {selectedRecord.officialSources.map((src, idx) => (
              <a
                key={`${src.url}-${idx}`}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500 text-xs transition-colors"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {src.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {src.url}
                  </div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
              </a>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // Main Directory View
  return (
    <div className="space-y-7 py-6">
      {/* Page Header & Political Neutrality Policy */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Official Public Records · ECI · MyNeta · ADR · PRS Legislative Research
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Candidate History &amp; Public Performance
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Inspect candidate backgrounds, contested elections, vote totals, development projects,
            public welfare work, prior promises, and legislative participation. Missing or unverified
            data is marked strictly as <strong className="text-slate-800 dark:text-slate-200">Data Not Available</strong>.
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5 max-w-md">
          <Scale className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
          <span>
            Strict Political Neutrality: Candidates are listed without ranking, scores, or
            endorsements.
          </span>
        </div>
      </div>

      {/* Live Official Public Record Lookup (ECI / MyNeta / ADR / PRS) */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileSearch className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>Lookup Official Public Record (ECI, MyNeta, ADR, PRS &amp; Gov Portals)</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Look up any Indian MP, MLA, or election candidate directly from trusted public archives.
            </p>
          </div>
        </div>

        <form onSubmit={handleOfficialLookup} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            value={lookupName}
            onChange={e => setLookupName(e.target.value)}
            placeholder="Candidate / MP / MLA name *"
            className="px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
          />
          <input
            type="text"
            value={lookupState}
            onChange={e => setLookupState(e.target.value)}
            placeholder="State / UT (optional)"
            className="px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
          />
          <input
            type="text"
            value={lookupConstituency}
            onChange={e => setLookupConstituency(e.target.value)}
            placeholder="Constituency (optional)"
            className="px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
          />
          <input
            type="text"
            value={lookupParty}
            onChange={e => setLookupParty(e.target.value)}
            placeholder="Party (optional)"
            className="px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={lookupLoading}
            className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            {lookupLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Checking Sources...</span>
              </>
            ) : (
              <>
                <Search className="w-3.5 h-3.5" />
                <span>Fetch Official Record</span>
              </>
            )}
          </button>
        </form>

        {lookupError && (
          <p className="text-xs text-rose-700 dark:text-rose-400 font-medium">{lookupError}</p>
        )}
      </section>

      {/* Search & Filters Bar (State, Constituency, Party) */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search candidate name, party, constituency, or education..."
              className="w-full pl-9 pr-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
            />
          </div>

          <select
            value={stateFilter}
            onChange={e => {
              setStateFilter(e.target.value);
              setConstituencyFilter('');
            }}
            aria-label="Filter by State"
            className="px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
          >
            <option value="">All States / UTs</option>
            {states.map(st => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={constituencyFilter}
            onChange={e => setConstituencyFilter(e.target.value)}
            aria-label="Filter by Constituency"
            className="px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
          >
            <option value="">All Constituencies</option>
            {constituencies.map(c => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <select
              value={partyFilter}
              onChange={e => setPartyFilter(e.target.value)}
              aria-label="Filter by Party"
              className="w-full px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
            >
              <option value="">All Parties</option>
              {parties.map(p => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            {(searchQuery || stateFilter || constituencyFilter || partyFilter) && (
              <button
                type="button"
                onClick={handleResetFilters}
                title="Reset filters"
                className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          <span>
            Showing {filteredRecords.length} of {allRecords.length} candidate dossier
            {allRecords.length === 1 ? '' : 's'}
          </span>
          {directoryError && <span className="text-amber-700 dark:text-amber-400">{directoryError}</span>}
        </div>
      </section>

      {/* Candidate Profile Cards Grid */}
      {loadingDirectory && allRecords.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map(i => (
            <div
              key={i}
              className="h-56 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-3">
          <Users className="w-8 h-8 mx-auto text-slate-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            No candidates match the selected filters
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Clear your search criteria or use the Official Record Lookup above to inspect another
            candidate.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredRecords.map(rec => {
            const latestElection = rec.previousElections[0];
            return (
              <article
                key={rec.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-slate-600 transition-colors p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start gap-3.5">
                    <CandidateAvatar name={rec.name} photoUrl={rec.photoUrl} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {rec.electionType} · {rec.state}
                      </p>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {rec.name}
                      </h3>
                      <p className="text-xs font-medium text-blue-800 dark:text-blue-300 truncate">
                        {rec.party}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span>Constituency</span>
                      </span>
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[60%] text-right">
                        {rec.constituency}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Party Symbol</span>
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[60%] text-right">
                        {rec.partySymbolIcon} {rec.partySymbol}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Education</span>
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[60%] text-right">
                        {rec.educationalQualification}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 tabular-nums">
                      <span className="text-slate-500 dark:text-slate-400">Latest Result</span>
                      <StatusLabel status={latestElection?.result || 'Data Not Available'} />
                    </div>

                    <div className="flex items-center justify-between gap-2 tabular-nums">
                      <span className="text-slate-500 dark:text-slate-400">Attendance</span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {rec.attendanceAndParticipation.attendancePercent}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    Verified {rec.verificationDate} · {rec.officialSources.length} sources
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedRecordId(rec.id)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-600 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    View Dossier
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
