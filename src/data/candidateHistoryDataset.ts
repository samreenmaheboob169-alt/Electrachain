import type {
  Candidate,
  CandidateHistoryRecord,
  Election,
  OfficialSourceReference
} from '../types/index.ts';

export const TRUSTED_INDIAN_PUBLIC_SOURCES: OfficialSourceReference[] = [
  {
    name: 'Election Commission of India (ECI Affidavit & Results Portal)',
    url: 'https://affidavit.eci.gov.in/'
  },
  {
    name: 'MyNeta — Association for Democratic Reforms (ADR)',
    url: 'https://myneta.info/'
  },
  {
    name: 'Association for Democratic Reforms (ADR India)',
    url: 'https://adrindia.org/'
  },
  {
    name: 'PRS Legislative Research (MP / MLA Track)',
    url: 'https://prsindia.org/mptrack'
  },
  {
    name: 'Digital Sansad — Parliament of India',
    url: 'https://sansad.in/'
  }
];

function getOfficialSourcesForTier(election: Election): OfficialSourceReference[] {
  const sources: OfficialSourceReference[] = [
    {
      name: 'Election Commission of India (Affidavit & Candidate Portal)',
      url: 'https://affidavit.eci.gov.in/'
    },
    {
      name: 'MyNeta — ADR Candidate Disclosures',
      url: 'https://myneta.info/'
    },
    {
      name: 'ADR India — Election & Governance Reports',
      url: 'https://adrindia.org/'
    }
  ];

  if (election.type === 'Lok Sabha' || election.type === 'Rajya Sabha') {
    sources.push(
      {
        name: 'PRS Legislative Research — Parliament Track',
        url: 'https://prsindia.org/mptrack'
      },
      {
        name: 'Digital Sansad — Official Parliament Records',
        url: 'https://sansad.in/'
      }
    );
  } else if (election.type === 'Vidhan Sabha' || election.type === 'Vidhan Parishad') {
    sources.push({
      name: 'PRS Legislative Research — State Legislatures',
      url: 'https://prsindia.org/legislatures/state'
    });
  } else {
    sources.push({
      name: 'India.gov.in — Local Governance & State Election Portals',
      url: 'https://www.india.gov.in/'
    });
  }

  return sources;
}

/**
 * Converts a registered election candidate into a neutral public record dossier.
 * Never fabricates past election vote counts, completed projects, or attendance stats;
 * sets unverified historical fields strictly to "Data Not Available".
 */
export function buildCandidateHistoryRecord(
  candidate: Candidate,
  election: Election,
  verificationDate = '2026-12-17'
): CandidateHistoryRecord {
  const state = election.state || 'All India';
  const constituency = election.constituency || 'Data Not Available';
  const education = candidate.education?.trim() || 'Data Not Available';

  const declaredProposals = Array.isArray(candidate.manifesto)
    ? candidate.manifesto
        .map(item => String(item || '').trim())
        .filter(Boolean)
        .map(pledge => ({
          title: pledge,
          sector: 'Declared Governance Proposal',
          description: candidate.developmentPlans?.trim() || 'Data Not Available',
          status: 'Planned' as const,
          timeframe: '2026 Election Cycle'
        }))
    : [];

  return {
    id: `hist-${election.id}-${candidate.id}`,
    candidateId: candidate.id,
    electionId: election.id,
    name: candidate.name,
    photoUrl: candidate.avatarUrl || '',
    party: candidate.party || 'Independent',
    partySymbol: candidate.symbol || 'Data Not Available',
    partySymbolIcon: candidate.symbolIcon || '🏛️',
    state,
    constituency,
    electionType: election.type,
    politicalExperience: 'Data Not Available',
    educationalQualification: education,
    previousElections: [
      {
        year: '2026',
        electionTitle: election.title,
        electionType: election.type,
        constituency,
        state,
        party: candidate.party || 'Independent',
        result: 'Data Not Available',
        votesReceived: 'Data Not Available',
        voteSharePercent: 'Data Not Available',
        marginOrPosition: 'Data Not Available'
      }
    ],
    developmentProjects:
      declaredProposals.length > 0
        ? declaredProposals
        : [
            {
              title: 'Data Not Available',
              sector: 'Data Not Available',
              description: 'Data Not Available',
              status: 'Data Not Available',
              timeframe: 'Data Not Available'
            }
          ],
    publicWelfareWork: [
      {
        title: 'Data Not Available',
        sector: 'Public Welfare',
        description:
          'No verified historical public welfare execution records are linked for this nominee in official archives.',
        status: 'Data Not Available',
        timeframe: 'Data Not Available'
      }
    ],
    previousPromises: [
      {
        promise: 'Data Not Available',
        electionYear: 'Data Not Available',
        status: 'Data Not Available',
        evidenceNote:
          'No verified prior-term manifesto promises or completion audits are available from official sources for this candidate.'
      }
    ],
    attendanceAndParticipation: {
      houseName:
        election.type === 'Lok Sabha'
          ? 'Lok Sabha'
          : election.type === 'Rajya Sabha'
            ? 'Rajya Sabha'
            : election.type === 'Vidhan Sabha' || election.type === 'Vidhan Parishad'
              ? `${state} State Legislature`
              : `${election.type} Body`,
      termPeriod: 'Data Not Available',
      attendancePercent: 'Data Not Available',
      debatesParticipated: 'Data Not Available',
      questionsRaised: 'Data Not Available',
      privateMemberBills: 'Data Not Available',
      committeeMemberships: 'Data Not Available'
    },
    officialSources: getOfficialSourcesForTier(election),
    verificationDate,
    recordScope: 'nominee_roll'
  };
}

export function buildCandidateHistoryDirectory(
  elections: Election[],
  verificationDate = '2026-12-17'
): CandidateHistoryRecord[] {
  const records: CandidateHistoryRecord[] = [];
  for (const election of elections) {
    for (const candidate of election.candidates || []) {
      if (candidate.approvalStatus === 'rejected') continue;
      records.push(buildCandidateHistoryRecord(candidate, election, verificationDate));
    }
  }
  return records;
}
