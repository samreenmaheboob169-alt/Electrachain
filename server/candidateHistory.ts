import { GoogleGenAI } from '@google/genai';
import type {
  CandidateAttendanceMetrics,
  CandidateElectionHistoryEntry,
  CandidateHistoryRecord,
  CandidateProjectItem,
  CandidatePromiseItem,
  OfficialSourceReference
} from '../src/types/index.ts';

const NA = 'Data Not Available';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });
}

function cleanStr(val: unknown, fallback = NA): string {
  const s = typeof val === 'string' ? val.trim() : typeof val === 'number' ? String(val) : '';
  return s ? s : fallback;
}

function isTrustedPublicSourceUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (!['https:', 'http:'].includes(parsed.protocol)) return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith('.gov.in') ||
      host.endsWith('.nic.in') ||
      host.includes('eci.gov.in') ||
      host.includes('myneta.info') ||
      host.includes('adrindia.org') ||
      host.includes('prsindia.org') ||
      host.includes('sansad.in')
    );
  } catch {
    return false;
  }
}

function normalizeResult(val: unknown): CandidateElectionHistoryEntry['result'] {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'won' || s === 'winner') return 'Won';
  if (s === 'lost') return 'Lost';
  if (s === 'contested') return 'Contested';
  return 'Data Not Available';
}

function normalizeProjectStatus(val: unknown): CandidateProjectItem['status'] {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'completed') return 'Completed';
  if (s === 'in progress' || s === 'ongoing') return 'In Progress';
  if (s === 'planned' || s === 'proposed') return 'Planned';
  return 'Data Not Available';
}

function normalizePromiseStatus(val: unknown): CandidatePromiseItem['status'] {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'completed' || s === 'fulfilled') return 'Completed';
  if (s === 'partially fulfilled' || s === 'partial') return 'Partially Fulfilled';
  if (s === 'in progress' || s === 'ongoing') return 'In Progress';
  if (s === 'not started' || s === 'pending' || s === 'unfulfilled') return 'Not Started';
  return 'Data Not Available';
}

export interface CandidateHistoryResearchResult {
  ok: boolean;
  providerAvailable: boolean;
  record?: CandidateHistoryRecord;
  errorMessage?: string;
}

export async function researchCandidatePublicHistory(params: {
  candidateName: string;
  state?: string;
  constituency?: string;
  party?: string;
}): Promise<CandidateHistoryResearchResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      ok: false,
      providerAvailable: false,
      errorMessage:
        'Live official source search is currently unavailable because GEMINI_API_KEY is not configured.'
    };
  }

  const candidateName = cleanStr(params.candidateName, '');
  if (!candidateName) {
    return {
      ok: false,
      providerAvailable: true,
      errorMessage: 'Candidate name is required.'
    };
  }

  const contextParts = [
    `Candidate Name: ${candidateName}`,
    params.state ? `State/UT: ${params.state}` : '',
    params.constituency ? `Constituency: ${params.constituency}` : '',
    params.party ? `Party: ${params.party}` : ''
  ].filter(Boolean);

  const systemInstruction = [
    'You are a strictly neutral, non-partisan Indian civic data compiler.',
    'Search and retrieve factual public records ONLY from trusted Indian sources: Election Commission of India (eci.gov.in, affidavit.eci.gov.in, results.eci.gov.in), MyNeta / ADR (myneta.info, adrindia.org), PRS Legislative Research (prsindia.org), Digital Sansad (sansad.in), and official .gov.in / .nic.in legislature or ministry portals.',
    'CRITICAL INTEGRITY RULES:',
    '1. NEVER invent, guess, estimate, or extrapolate election vote counts, margins, attendance percentages, debates, questions, development projects, or promises.',
    '2. If any field, statistic, outcome, attendance number, or project status cannot be confirmed from the grounded search results, set its value strictly to "Data Not Available".',
    '3. Maintain absolute political neutrality. NEVER rank candidates, assign scores/grades, praise, criticize, or recommend voting for or against anyone.',
    '4. Respond with ONLY a valid JSON object matching this schema (no markdown commentary outside JSON):',
    '{',
    '  "name": "string",',
    '  "party": "string",',
    '  "partySymbol": "string",',
    '  "state": "string",',
    '  "constituency": "string",',
    '  "electionType": "string",',
    '  "politicalExperience": "string",',
    '  "educationalQualification": "string",',
    '  "previousElections": [{"year":"string","electionTitle":"string","electionType":"string","constituency":"string","state":"string","party":"string","result":"Won|Lost|Contested|Data Not Available","votesReceived":"string","voteSharePercent":"string","marginOrPosition":"string"}],',
    '  "developmentProjects": [{"title":"string","sector":"string","description":"string","status":"Completed|In Progress|Planned|Data Not Available","timeframe":"string"}],',
    '  "publicWelfareWork": [{"title":"string","sector":"string","description":"string","status":"Completed|In Progress|Planned|Data Not Available","timeframe":"string"}],',
    '  "previousPromises": [{"promise":"string","electionYear":"string","status":"Completed|Partially Fulfilled|In Progress|Not Started|Data Not Available","evidenceNote":"string"}],',
    '  "attendanceAndParticipation": {"houseName":"string","termPeriod":"string","attendancePercent":"string","debatesParticipated":"string","questionsRaised":"string","privateMemberBills":"string","committeeMemberships":"string"}',
    '}'
  ].join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: systemInstruction,
      input: [
        `Compile a strictly factual, source-verified public record profile using ECI, MyNeta/ADR, PRS Legislative Research, Sansad, and official government records for:`,
        contextParts.join(' | '),
        'Return ONLY the JSON object. Use "Data Not Available" wherever reliable data is missing.'
      ].join('\n'),
      tools: [{ type: 'google_search' }],
      store: false
    });

    const rawText = String(interaction.output_text || '').trim();
    const cleanedJson = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    const firstBrace = cleanedJson.indexOf('{');
    const lastBrace = cleanedJson.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
      return {
        ok: false,
        providerAvailable: true,
        errorMessage: 'Unable to parse structured official record data for this candidate.'
      };
    }

    const parsed = JSON.parse(cleanedJson.slice(firstBrace, lastBrace + 1)) as Record<string, any>;

    // Extract grounded URL citations returned by google_search
    const citationMap = new Map<string, OfficialSourceReference>();
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url) {
                try {
                  const u = new URL(ann.url);
                  if (['http:', 'https:'].includes(u.protocol) && !citationMap.has(ann.url)) {
                    citationMap.set(ann.url, {
                      name: ann.title?.trim() || u.hostname,
                      url: ann.url
                    });
                  }
                } catch {
                  // ignore malformed citation URL
                }
              }
            }
          }
        }
      }
    }

    const allCitations = Array.from(citationMap.values());
    const trustedOnly = allCitations.filter(s => isTrustedPublicSourceUrl(s.url));
    const officialSources: OfficialSourceReference[] =
      trustedOnly.length > 0
        ? trustedOnly
        : allCitations.length > 0
          ? allCitations
          : [
              {
                name: 'Election Commission of India (Affidavit Portal)',
                url: 'https://affidavit.eci.gov.in/'
              },
              {
                name: 'MyNeta — ADR India',
                url: 'https://myneta.info/'
              },
              {
                name: 'PRS Legislative Research',
                url: 'https://prsindia.org/mptrack'
              }
            ];

    const previousElections: CandidateElectionHistoryEntry[] = Array.isArray(parsed.previousElections)
      ? parsed.previousElections.slice(0, 10).map((e: any) => ({
          year: cleanStr(e?.year),
          electionTitle: cleanStr(e?.electionTitle),
          electionType: cleanStr(e?.electionType),
          constituency: cleanStr(e?.constituency, cleanStr(parsed.constituency, params.constituency || NA)),
          state: cleanStr(e?.state, cleanStr(parsed.state, params.state || NA)),
          party: cleanStr(e?.party, cleanStr(parsed.party, params.party || NA)),
          result: normalizeResult(e?.result),
          votesReceived: cleanStr(e?.votesReceived),
          voteSharePercent: cleanStr(e?.voteSharePercent),
          marginOrPosition: cleanStr(e?.marginOrPosition)
        }))
      : [];

    const developmentProjects: CandidateProjectItem[] = Array.isArray(parsed.developmentProjects)
      ? parsed.developmentProjects.slice(0, 8).map((p: any) => ({
          title: cleanStr(p?.title),
          sector: cleanStr(p?.sector, 'Infrastructure & Governance'),
          description: cleanStr(p?.description),
          status: normalizeProjectStatus(p?.status),
          timeframe: cleanStr(p?.timeframe)
        }))
      : [];

    const publicWelfareWork: CandidateProjectItem[] = Array.isArray(parsed.publicWelfareWork)
      ? parsed.publicWelfareWork.slice(0, 8).map((p: any) => ({
          title: cleanStr(p?.title),
          sector: cleanStr(p?.sector, 'Public Welfare'),
          description: cleanStr(p?.description),
          status: normalizeProjectStatus(p?.status),
          timeframe: cleanStr(p?.timeframe)
        }))
      : [];

    const previousPromises: CandidatePromiseItem[] = Array.isArray(parsed.previousPromises)
      ? parsed.previousPromises.slice(0, 8).map((p: any) => ({
          promise: cleanStr(p?.promise),
          electionYear: cleanStr(p?.electionYear),
          status: normalizePromiseStatus(p?.status),
          evidenceNote: cleanStr(p?.evidenceNote)
        }))
      : [];

    const att = parsed.attendanceAndParticipation || {};
    const attendanceAndParticipation: CandidateAttendanceMetrics = {
      houseName: cleanStr(att.houseName),
      termPeriod: cleanStr(att.termPeriod),
      attendancePercent: cleanStr(att.attendancePercent),
      debatesParticipated: cleanStr(att.debatesParticipated),
      questionsRaised: cleanStr(att.questionsRaised),
      privateMemberBills: cleanStr(att.privateMemberBills),
      committeeMemberships: cleanStr(att.committeeMemberships)
    };

    const todayIso = new Date().toISOString().slice(0, 10);

    const record: CandidateHistoryRecord = {
      id: `live-${Date.now()}`,
      name: cleanStr(parsed.name, candidateName),
      photoUrl: '',
      party: cleanStr(parsed.party, params.party || NA),
      partySymbol: cleanStr(parsed.partySymbol),
      partySymbolIcon: '🏛️',
      state: cleanStr(parsed.state, params.state || NA),
      constituency: cleanStr(parsed.constituency, params.constituency || NA),
      electionType: cleanStr(parsed.electionType, 'Lok Sabha / Assembly'),
      politicalExperience: cleanStr(parsed.politicalExperience),
      educationalQualification: cleanStr(parsed.educationalQualification),
      previousElections:
        previousElections.length > 0
          ? previousElections
          : [
              {
                year: NA,
                electionTitle: NA,
                electionType: NA,
                constituency: cleanStr(parsed.constituency, params.constituency || NA),
                state: cleanStr(parsed.state, params.state || NA),
                party: cleanStr(parsed.party, params.party || NA),
                result: 'Data Not Available',
                votesReceived: NA,
                voteSharePercent: NA,
                marginOrPosition: NA
              }
            ],
      developmentProjects:
        developmentProjects.length > 0
          ? developmentProjects
          : [
              {
                title: NA,
                sector: 'Development Works',
                description: NA,
                status: 'Data Not Available',
                timeframe: NA
              }
            ],
      publicWelfareWork:
        publicWelfareWork.length > 0
          ? publicWelfareWork
          : [
              {
                title: NA,
                sector: 'Public Welfare',
                description: NA,
                status: 'Data Not Available',
                timeframe: NA
              }
            ],
      previousPromises:
        previousPromises.length > 0
          ? previousPromises
          : [
              {
                promise: NA,
                electionYear: NA,
                status: 'Data Not Available',
                evidenceNote: NA
              }
            ],
      attendanceAndParticipation,
      officialSources,
      verificationDate: todayIso,
      recordScope: 'official_verified'
    };

    return {
      ok: true,
      providerAvailable: true,
      record
    };
  } catch (err: any) {
    return {
      ok: false,
      providerAvailable: true,
      errorMessage: err?.message || 'Unable to complete grounded public record search.'
    };
  }
}
