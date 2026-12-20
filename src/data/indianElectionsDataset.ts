import type { Candidate, ConstituencyRecord, Election } from '../types/index.ts';

export const CITIZEN_ELIGIBLE_ELECTION_TYPES = [
  'Lok Sabha',
  'Vidhan Sabha',
  'Gram Panchayat',
  'Panchayat Samiti',
  'Zila Panchayat',
  'Municipal Corporation',
  'Municipal Council',
  'Nagar Panchayat'
] as const;

export const CITIZEN_INELIGIBLE_ELECTION_TYPES = [
  'Presidential',
  'Rajya Sabha',
  'Vidhan Parishad'
] as const;

export const INDIAN_ELECTION_TYPES = [
  ...CITIZEN_ELIGIBLE_ELECTION_TYPES,
  ...CITIZEN_INELIGIBLE_ELECTION_TYPES
] as const;

const DEFAULT_START = '2026-11-01T07:00:00Z';
const DEFAULT_END = '2027-01-31T18:00:00Z';

export const INDIAN_CONSTITUENCIES_DATASET: ConstituencyRecord[] = [
  {
    id: 'const-north-09',
    officialCode: 'KA-PC-24',
    name: 'Bengaluru North (Lok Sabha)',
    district: 'Bengaluru North',
    state: 'Karnataka',
    sourceReference: 'Election Commission of India — Parliamentary Delimitation',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-delhi-04',
    officialCode: 'DL-PC-04',
    name: 'New Delhi (Lok Sabha)',
    district: 'New Delhi',
    state: 'Delhi',
    sourceReference: 'Election Commission of India — NCT Delhi Parliamentary Roll',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-42',
    officialCode: 'MH-PC-31',
    name: 'Mumbai South (Lok Sabha)',
    district: 'Mumbai City',
    state: 'Maharashtra',
    sourceReference: 'Election Commission of India — Maharashtra Parliamentary Roll',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-vs-ka',
    officialCode: 'KA-AC-173',
    name: 'Jayanagar (Vidhan Sabha)',
    district: 'Bengaluru Urban',
    state: 'Karnataka',
    sourceReference: 'Chief Electoral Officer Karnataka — Assembly Roll',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-18',
    officialCode: 'MH-AC-177',
    name: 'Bandra West (Vidhan Sabha)',
    district: 'Mumbai Suburban',
    state: 'Maharashtra',
    sourceReference: 'Chief Electoral Officer Maharashtra — Assembly Roll',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-rs-ka',
    officialCode: 'KA-RS-01',
    name: 'Karnataka State Council (Rajya Sabha)',
    district: 'Bengaluru Urban',
    state: 'Karnataka',
    sourceReference: 'ECI Council of States — Biennial Electoral College',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-univ-01',
    officialCode: 'KA-MLC-01',
    name: "Karnataka Graduates' Constituency (Vidhan Parishad)",
    district: 'Bengaluru Urban',
    state: 'Karnataka',
    sourceReference: 'Karnataka Legislative Council — Graduates Roll',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-zp-blru',
    officialCode: 'KA-ZP-01',
    name: 'Bengaluru Urban Zila Panchayat',
    district: 'Bengaluru Urban',
    state: 'Karnataka',
    sourceReference: 'Karnataka State Election Commission — Zila Panchayat',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-tp-yel',
    officialCode: 'KA-TP-01',
    name: 'Yelahanka Panchayat Samiti',
    district: 'Bengaluru North',
    state: 'Karnataka',
    sourceReference: 'Karnataka State Election Commission — Taluk Panchayat',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-gp-hes',
    officialCode: 'KA-GP-01',
    name: 'Hesaraghatta Gram Panchayat',
    district: 'Bengaluru North',
    state: 'Karnataka',
    sourceReference: 'Karnataka State Election Commission — Gram Panchayat',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-pres-india',
    officialCode: 'IN-PRES-01',
    name: 'All-India Presidential Electoral College',
    district: 'All India',
    state: 'All India',
    sourceReference: 'Election Commission of India — Presidential Election Registry',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-gp-dev',
    officialCode: 'KA-GP-02',
    name: 'Devanahalli Gram Panchayat',
    district: 'Bengaluru Rural',
    state: 'Karnataka',
    sourceReference: 'Karnataka State Election Commission — Gram Panchayat',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-mc-bbmp',
    officialCode: 'KA-MC-01',
    name: 'Greater Bengaluru Municipal Corporation (BBMP)',
    district: 'Bengaluru Urban',
    state: 'Karnataka',
    sourceReference: 'Karnataka State Election Commission — Municipal Corporation',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-mc-bmc',
    officialCode: 'MH-MC-01',
    name: 'Brihanmumbai Municipal Corporation (BMC)',
    district: 'Mumbai City',
    state: 'Maharashtra',
    sourceReference: 'Maharashtra State Election Commission — Municipal Corporation',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-mcouncil-hos',
    officialCode: 'KA-CMC-01',
    name: 'Hoskote City Municipal Council',
    district: 'Bengaluru Rural',
    state: 'Karnataka',
    sourceReference: 'Karnataka State Election Commission — Municipal Council',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  },
  {
    id: 'const-np-ane',
    officialCode: 'KA-NP-01',
    name: 'Anekal Town Nagar Panchayat',
    district: 'Bengaluru Urban',
    state: 'Karnataka',
    sourceReference: 'Karnataka State Election Commission — Nagar Panchayat',
    verificationStatus: 'verified',
    updatedAt: DEFAULT_START
  }
];

function makeCandidate(c: Candidate): Candidate {
  return {
    ...c,
    approvalStatus: 'approved'
  };
}

export const INDIAN_ELECTIONS_DATASET: Election[] = [
  // 1. Presidential Election
  {
    id: 'elec-pres-india',
    title: 'Presidential Election of India 2026',
    type: 'Presidential',
    description:
      'National Presidential Election of the Republic of India. Open to all verified citizens of India across every state and union territory.',
    state: 'All India',
    district: 'All India',
    constituencyId: 'const-pres-india',
    constituency: 'All-India Presidential Electoral College',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 968000,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'Election Commission of India — Rashtrapati Bhavan Notification',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-pres-1',
        electionId: 'elec-pres-india',
        constituencyId: 'const-pres-india',
        name: 'Smt. Vasundhara Deshmukh',
        party: 'Rashtriya Janmat Coalition',
        symbol: 'Rising Sun',
        symbolIcon: '☀️',
        avatarUrl: '',
        age: 64,
        education: 'LL.M. Constitutional Law, University of Delhi',
        developmentPlans:
          'Strengthen cooperative federalism, accelerate digital public infrastructure across rural districts, and safeguard constitutional rights.',
        manifesto: [
          'Expand citizen grievance redressal & legal aid across all 28 states',
          'Support green energy & water conservation missions nationwide',
          'Promote women leadership in panchayats and parliament'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-pres-2',
        electionId: 'elec-pres-india',
        constituencyId: 'const-pres-india',
        name: 'Justice (Retd.) Raghuveer Narayanan',
        party: 'Bharatiya Samvidhan Front',
        symbol: 'Scales of Justice',
        symbolIcon: '⚖️',
        avatarUrl: '',
        age: 68,
        education: 'Ph.D. Jurisprudence, Madras Law College',
        developmentPlans:
          'Uphold independent judicial institutions, transparent governance, and equal educational access for every citizen of India.',
        manifesto: [
          'Fast-track constitutional & citizen-rights dispute reforms',
          'Ensure transparent public audit of national welfare funds',
          'Champion multilingual higher education initiatives'
        ],
        color: '#3B82F6'
      }),
      makeCandidate({
        id: 'cand-pres-3',
        electionId: 'elec-pres-india',
        constituencyId: 'const-pres-india',
        name: 'Dr. Meenakshi Sundaram',
        party: "United Citizens' Democratic Alliance",
        symbol: 'Ashoka Chakra',
        symbolIcon: '☸️',
        avatarUrl: '',
        age: 61,
        education: 'D.Litt. Public Administration, JNU New Delhi',
        developmentPlans:
          'Advance scientific research, tribal welfare boards, and universal primary healthcare parity across every Indian state.',
        manifesto: [
          'Modernize district hospitals with telemedicine hubs',
          'Boost national R&D grants for universities and youth startups',
          'Protect forest rights and coastal livelihoods'
        ],
        color: '#10B981'
      }),
      makeCandidate({
        id: 'cand-pres-4',
        electionId: 'elec-pres-india',
        constituencyId: 'const-pres-india',
        name: 'Prof. Harbhajan Singh Gill',
        party: "Independent Citizens' Forum",
        symbol: 'Banyan Tree',
        symbolIcon: '🌳',
        avatarUrl: '',
        age: 59,
        education: 'M.A., Ph.D. Economics, Panjab University',
        developmentPlans:
          'Empower farmer producer organizations, sustainable agriculture, and transparent digital governance from village to Union level.',
        manifesto: [
          'Strengthen agricultural price stability & rural cold-chain grids',
          'Promote skill-based vocational education across India',
          'Enforce zero-tolerance anti-corruption standards'
        ],
        color: '#8B5CF6'
      })
    ]
  },

  // 2A. General Elections (Lok Sabha) — Bengaluru North
  {
    id: 'elec-north-09',
    title: 'General Election (Lok Sabha) — Bengaluru North 2026',
    type: 'Lok Sabha',
    description:
      'Parliamentary General Election for the House of the People (Lok Sabha), Bengaluru North Constituency, Karnataka.',
    state: 'Karnataka',
    district: 'Bengaluru North',
    constituencyId: 'const-north-09',
    constituency: 'Bengaluru North (Lok Sabha)',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 321400,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'Election Commission of India — Lok Sabha Constituency KA-24',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-blr-1',
        electionId: 'elec-north-09',
        constituencyId: 'const-north-09',
        name: 'Smt. Shobha Krishnamurthy',
        party: 'Bharatiya Janata Front',
        symbol: 'Lotus Lamp',
        symbolIcon: '🪷',
        avatarUrl: '',
        age: 52,
        education: 'M.A. Sociology, Bangalore University',
        developmentPlans:
          'Complete Peripheral Ring Road connectivity, expand Namma Metro Phase-3 to Yelahanka, and upgrade Hebbal flyover junctions.',
        manifesto: [
          'Direct Metro & Suburban Rail link to Kempegowda Airport',
          '24/7 Cauvery drinking water pipeline for all Bengaluru North wards',
          'Zero-flooding stormwater drain & lake rejuvenation plan'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-blr-2',
        electionId: 'elec-north-09',
        constituencyId: 'const-north-09',
        name: 'Sri. Dinesh Gowda',
        party: 'Indian National Democratic Congress',
        symbol: 'Hand Torch',
        symbolIcon: '🔦',
        avatarUrl: '',
        age: 48,
        education: 'B.E. Civil Engineering, UVCE Bengaluru',
        developmentPlans:
          'Build affordable public healthcare clinics, clean urban lakes, and dedicated EV bus corridors across North Bengaluru.',
        manifesto: [
          'Free neighborhood diagnostic clinics in every assembly segment',
          'Youth tech-incubation centers in Dasarahalli & Byatarayanapura',
          'Solar rooftop subsidies for middle-class and rural households'
        ],
        color: '#3B82F6'
      }),
      makeCandidate({
        id: 'cand-blr-3',
        electionId: 'elec-north-09',
        constituencyId: 'const-north-09',
        name: 'Dr. Kavitha Hegde',
        party: 'Karnataka Pragati Party',
        symbol: 'Banyan Tree',
        symbolIcon: '🌳',
        avatarUrl: '',
        age: 44,
        education: 'Ph.D. Urban Mobility, IISc Bengaluru',
        developmentPlans:
          'Traffic-free IT corridors, scientific waste-to-compost plants, and transparent MP local area fund dashboards.',
        manifesto: [
          'Real-time public audit of all MPLADS ward infrastructure projects',
          'Protected cycling lanes & pedestrian footpaths across Outer Ring Road',
          'Restoring Arkavathy & Yelahanka lake ecosystems'
        ],
        color: '#10B981'
      }),
      makeCandidate({
        id: 'cand-blr-4',
        electionId: 'elec-north-09',
        constituencyId: 'const-north-09',
        name: 'Sri. Praveen Kulkarni',
        party: 'Aam Jan Swaraj Party',
        symbol: 'Open Book',
        symbolIcon: '📖',
        avatarUrl: '',
        age: 39,
        education: 'MBA Public Policy, IIM Bangalore',
        developmentPlans:
          'Upgrade government schools to smart digital classrooms, lower commuter congestion, and eliminate civic red tape.',
        manifesto: [
          'Government school digital labs & free morning nutrition',
          'Online single-window grievance portal with 7-day resolution SLA',
          'Strict air & noise pollution monitoring near industrial zones'
        ],
        color: '#8B5CF6'
      })
    ]
  },

  // 2B. General Elections (Lok Sabha) — New Delhi
  {
    id: 'elec-delhi-04',
    title: 'General Election (Lok Sabha) — New Delhi 2026',
    type: 'Lok Sabha',
    description:
      'Parliamentary General Election for the House of the People (Lok Sabha), New Delhi Constituency, NCT of Delhi.',
    state: 'Delhi',
    district: 'New Delhi',
    constituencyId: 'const-delhi-04',
    constituency: 'New Delhi (Lok Sabha)',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 168500,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'Election Commission of India — Lok Sabha Constituency DL-04',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-dl-1',
        electionId: 'elec-delhi-04',
        constituencyId: 'const-delhi-04',
        name: 'Smt. Bansuri Malhotra',
        party: 'Bharatiya Janata Front',
        symbol: 'Lotus Lamp',
        symbolIcon: '🪷',
        avatarUrl: '',
        age: 41,
        education: 'Barrister-at-Law, University of Oxford',
        developmentPlans:
          'Clean air action corridors, regularized urban colony amenities, and smart digital civic services across New Delhi.',
        manifesto: [
          'Electric last-mile shuttle fleet connecting every metro station',
          '24/7 clean Yamuna water filtration upgrades',
          'Heritage market redevelopment & trader tax simplification'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-dl-2',
        electionId: 'elec-delhi-04',
        constituencyId: 'const-delhi-04',
        name: 'Sri. Somnath Chaturvedi',
        party: 'Lok Adhikar Party',
        symbol: 'Rising Sun',
        symbolIcon: '☀️',
        avatarUrl: '',
        age: 49,
        education: 'M.Sc. Physics & LL.B., IIT Delhi',
        developmentPlans:
          'Zero-cost quality healthcare clinics, cleaner neighborhood parks, and affordable residential utility tariffs.',
        manifesto: [
          'Upgrade all neighborhood Mohalla clinics & diagnostic labs',
          'Air-purifying green belts and winter smog taskforce',
          'Modernize NDMC school sports complexes'
        ],
        color: '#3B82F6'
      }),
      makeCandidate({
        id: 'cand-dl-3',
        electionId: 'elec-delhi-04',
        constituencyId: 'const-delhi-04',
        name: 'Dr. Farhan Siddiqui',
        party: 'National Citizen Congress',
        symbol: 'Open Book',
        symbolIcon: '📖',
        avatarUrl: '',
        age: 46,
        education: 'Ph.D. Urban Governance, Jamia Millia Islamia',
        developmentPlans:
          'Expand affordable student housing, strengthen women safety patrol lighting, and modernize municipal drainage.',
        manifesto: [
          'Smart CCTV & emergency SOS kiosks across all markets',
          'Subsidized metro & bus passes for college students and seniors',
          'Transparent ward-level infrastructure budgeting'
        ],
        color: '#10B981'
      })
    ]
  },

  // 2C. General Elections (Lok Sabha) — Mumbai South
  {
    id: 'elec-1',
    title: 'General Election (Lok Sabha) — Mumbai South 2026',
    type: 'Lok Sabha',
    description:
      'Parliamentary General Election for the House of the People (Lok Sabha), Mumbai South Constituency, Maharashtra.',
    state: 'Maharashtra',
    district: 'Mumbai City',
    constituencyId: 'const-42',
    constituency: 'Mumbai South (Lok Sabha)',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 158400,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'Election Commission of India — Lok Sabha Constituency MH-31',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-mum-1',
        electionId: 'elec-1',
        constituencyId: 'const-42',
        name: 'Sri. Arvind Sawantkar',
        party: 'Maharashtra Swabhiman Sena',
        symbol: 'Flaming Torch',
        symbolIcon: '🔥',
        avatarUrl: '',
        age: 56,
        education: 'B.Com, University of Mumbai',
        developmentPlans:
          'Accelerate safe redevelopment of legacy chawls and cessed buildings, modernize suburban railway stations, and protect coastal fishing livelihoods.',
        manifesto: [
          'Guaranteed local transit & housing rehabilitation safeguards',
          'Upgrade heritage BEST electric bus connectivity',
          'Coastal promenade safety & flood mitigation pumps'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-mum-2',
        electionId: 'elec-1',
        constituencyId: 'const-42',
        name: 'Smt. Yamini Patil',
        party: 'Rashtriya Jan Vikas Party',
        symbol: 'Conch Shell',
        symbolIcon: '🐚',
        avatarUrl: '',
        age: 47,
        education: 'M.A. Public Administration, SNDT University',
        developmentPlans:
          'Complete underground Metro Aqua Line feeder routes, empower women self-help micro-enterprises, and upgrade civic hospitals.',
        manifesto: [
          'Seamless Metro-to-Local-Rail interchange concourses',
          'Interest-free working capital for women entrepreneurs',
          'Clean drinking water pipeline modernization'
        ],
        color: '#3B82F6'
      }),
      makeCandidate({
        id: 'cand-mum-3',
        electionId: 'elec-1',
        constituencyId: 'const-42',
        name: 'Dr. Rustom Irani',
        party: 'United Civic Congress',
        symbol: 'Sailboat',
        symbolIcon: '⛵',
        avatarUrl: '',
        age: 53,
        education: 'M.D. Community Medicine, Grant Medical College',
        developmentPlans:
          'Zero-queue municipal hospital emergency wards, green open-space preservation, and maritime heritage tourism.',
        manifesto: [
          '24/7 trauma & geriatric care centers in Colaba, Byculla & Worli',
          'Mandatory air quality & coastal pollution reporting',
          'Small-business digital fintech empowerment zones'
        ],
        color: '#10B981'
      })
    ]
  },

  // 3. Rajya Sabha Elections (Council of States)
  {
    id: 'elec-rs-ka',
    title: 'Rajya Sabha Biennial Election — Karnataka 2026',
    type: 'Rajya Sabha',
    description:
      'Election to the Council of States (Rajya Sabha) representing the State of Karnataka.',
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    constituencyId: 'const-rs-ka',
    constituency: 'Karnataka State Council (Rajya Sabha)',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 22400,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'Election Commission of India — Council of States Biennial Notification',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-rs-1',
        electionId: 'elec-rs-ka',
        constituencyId: 'const-rs-ka',
        name: 'Dr. N. Chandrashekhar',
        party: 'Karnataka Janata Coalition',
        symbol: 'Farmer Tractor',
        symbolIcon: '🚜',
        avatarUrl: '',
        age: 62,
        education: 'Ph.D. Agricultural Economics, UAS Bengaluru',
        developmentPlans:
          'Advocate equitable GST revenue devolution and national irrigation funding for Karnataka river basins in Parliament.',
        manifesto: [
          'Fair Union Finance Commission grants for Karnataka districts',
          'National MSP legal guarantee & agricultural export corridors',
          'Expansion of high-speed rail links across South India'
        ],
        color: '#10B981'
      }),
      makeCandidate({
        id: 'cand-rs-2',
        electionId: 'elec-rs-ka',
        constituencyId: 'const-rs-ka',
        name: 'Smt. Padma Iyer',
        party: 'Bharatiya Janata Front',
        symbol: 'Rising Star',
        symbolIcon: '🌟',
        avatarUrl: '',
        age: 58,
        education: 'M.A. Economics, University of Mysore',
        developmentPlans:
          'Bring national semiconductor, aerospace, and clean-tech manufacturing parks to Karnataka.',
        manifesto: [
          'Tier-2 IT & manufacturing hubs in Mysuru, Hubballi & Mangaluru',
          'National scholarship funds for STEM and skill universities',
          'Coastal port modernization & fisheries cold storage'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-rs-3',
        electionId: 'elec-rs-ka',
        constituencyId: 'const-rs-ka',
        name: 'Sri. Syed Nasir Hussain',
        party: 'United Democratic Congress',
        symbol: 'Heritage Clock',
        symbolIcon: '🕰️',
        avatarUrl: '',
        age: 51,
        education: 'Ph.D. Political Science, JNU',
        developmentPlans:
          'Protect constitutional state autonomy, minority & backward-class welfare fellowships, and rural employment guarantees.',
        manifesto: [
          'Enhanced MGNREGA & rural livelihood wage protection',
          'Protection of classical Kannada language & heritage grants',
          'Parliamentary oversight on digital privacy rights'
        ],
        color: '#3B82F6'
      })
    ]
  },

  // 4A. State Assembly Elections (Vidhan Sabha) — Jayanagar, Karnataka
  {
    id: 'elec-vs-ka',
    title: 'State Assembly Election (Vidhan Sabha) — Jayanagar 2026',
    type: 'Vidhan Sabha',
    description:
      'Karnataka Legislative Assembly (Vidhan Sabha) Constituency Election for Jayanagar, Bengaluru.',
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    constituencyId: 'const-vs-ka',
    constituency: 'Jayanagar (Vidhan Sabha)',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 210400,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'CEO Karnataka — Vidhan Sabha Constituency AC-173',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-vs-ka-1',
        electionId: 'elec-vs-ka',
        constituencyId: 'const-vs-ka',
        name: 'Smt. Sowmya Reddy-Rao',
        party: 'Karnataka Jan Congress',
        symbol: 'Spinning Wheel',
        symbolIcon: '🎡',
        avatarUrl: '',
        age: 42,
        education: 'M.S. Environmental Engineering, NYIT',
        developmentPlans:
          'Preserve Jayanagar tree canopy, install solar-powered ward street lights, and upgrade BBMP government hospitals.',
        manifesto: [
          'Zero-plastic sustainable neighborhood markets',
          'Free senior citizen day-care & physiotherapy centers',
          'Transparent ward-by-ward road repair tracking'
        ],
        color: '#3B82F6'
      }),
      makeCandidate({
        id: 'cand-vs-ka-2',
        electionId: 'elec-vs-ka',
        constituencyId: 'const-vs-ka',
        name: 'Sri. C. K. Ramamurthy',
        party: 'Rashtriya Vikas Party',
        symbol: 'Saffron Pennant',
        symbolIcon: '🚩',
        avatarUrl: '',
        age: 54,
        education: 'B.Com, National College Jayanagar',
        developmentPlans:
          'Build multi-level parking around Jayanagar shopping complex, modernize storm drains, and digitize civic birth/property certificates.',
        manifesto: [
          'Congestion-free Jayanagar 4th Block pedestrian plaza',
          '24/7 water supply pressure balancing for old layouts',
          'Modern sports indoor stadium for local youth'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-vs-ka-3',
        electionId: 'elec-vs-ka',
        constituencyId: 'const-vs-ka',
        name: 'Dr. Vikramaditya Urs',
        party: 'Janata Dal Secular Front',
        symbol: 'Green Leaf',
        symbolIcon: '🌿',
        avatarUrl: '',
        age: 47,
        education: 'M.B.B.S., Bengaluru Medical College',
        developmentPlans:
          'Neighborhood primary health insurance support, rooftop rainwater harvesting rebates, and clean public playgrounds.',
        manifesto: [
          'Subsidized generic medicine pharmacies in every ward',
          'Underground power cabling to prevent monsoon outages',
          'Women safety emergency panic poles in parks'
        ],
        color: '#10B981'
      })
    ]
  },

  // 4B. State Assembly Elections (Vidhan Sabha) — Bandra West, Maharashtra
  {
    id: 'elec-2',
    title: 'State Assembly Election (Vidhan Sabha) — Bandra West 2026',
    type: 'Vidhan Sabha',
    description:
      'Maharashtra Legislative Assembly (Vidhan Sabha) Election for Bandra West Constituency, Mumbai.',
    state: 'Maharashtra',
    district: 'Mumbai Suburban',
    constituencyId: 'const-18',
    constituency: 'Bandra West (Vidhan Sabha)',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 282000,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'CEO Maharashtra — Vidhan Sabha Constituency AC-177',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-vs-mh-1',
        electionId: 'elec-2',
        constituencyId: 'const-18',
        name: 'Sri. Ashish Deshpande',
        party: 'Maharashtra Pragati Dal',
        symbol: 'Lion Emblem',
        symbolIcon: '🦁',
        avatarUrl: '',
        age: 51,
        education: 'LL.B., Government Law College Mumbai',
        developmentPlans:
          'Upgrade Bandra waterfront resilience, expedite society redevelopment clearances, and expand BEST feeder buses.',
        manifesto: [
          'Single-window society redevelopment NOC clearance',
          'Upgraded Carter Road & Bandstand public parks',
          'Monsoon waterlogging prevention pumping stations'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-vs-mh-2',
        electionId: 'elec-2',
        constituencyId: 'const-18',
        name: 'Smt. Priya Sawant',
        party: 'Lok Jan Congress',
        symbol: 'Shining Star',
        symbolIcon: '🌟',
        avatarUrl: '',
        age: 45,
        education: 'M.A. Social Work, TISS Mumbai',
        developmentPlans:
          'Strengthen municipal schools, protect heritage Gaothan neighborhoods, and provide affordable senior citizen clinics.',
        manifesto: [
          'Heritage Gaothan preservation & civic title rights',
          'Skill development hubs for Bandra-Khar youth',
          'Women-safe night lighting across link roads'
        ],
        color: '#3B82F6'
      }),
      makeCandidate({
        id: 'cand-vs-mh-3',
        electionId: 'elec-2',
        constituencyId: 'const-18',
        name: 'Sri. Imtiaz Qureshi',
        party: 'Samajik Nyay Party',
        symbol: 'Bicycle',
        symbolIcon: '🚲',
        avatarUrl: '',
        age: 43,
        education: 'M.Com, HR College Mumbai',
        developmentPlans:
          'Modernize local markets, support small shopkeepers, and upgrade municipal maternity hospitals.',
        manifesto: [
          'Clean municipal markets with cold-chain storage',
          'Accessible ramps and sidewalks for senior citizens',
          'Zero-fee digital municipal grievance service'
        ],
        color: '#10B981'
      })
    ]
  },

  // 5. Legislative Council Elections (Vidhan Parishad)
  {
    id: 'elec-univ-01',
    title: "Legislative Council (Vidhan Parishad) — Karnataka Graduates' 2026",
    type: 'Vidhan Parishad',
    description:
      "Biennial Election to the Karnataka Legislative Council (Vidhan Parishad) — Graduates' & Teachers' Constituency.",
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    constituencyId: 'const-univ-01',
    constituency: "Karnataka Graduates' Constituency (Vidhan Parishad)",
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 98400,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'ECI Legislative Council Notification — KA-MLC-01',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-mlc-1',
        electionId: 'elec-univ-01',
        constituencyId: 'const-univ-01',
        name: 'Prof. A. Devegowda',
        party: 'Teachers & Graduates Forum',
        symbol: 'Fountain Pen',
        symbolIcon: '✒️',
        avatarUrl: '',
        age: 57,
        education: 'Ph.D. Education Policy, University of Mysore',
        developmentPlans:
          'Regularize aided college faculty vacancies, revive old pension protections, and create graduate employment exchanges.',
        manifesto: [
          'Time-bound recruitment for university and PU college lecturers',
          'Statewide paid graduate apprenticeship stipend program',
          'Health insurance coverage for unaided school teachers'
        ],
        color: '#3B82F6'
      }),
      makeCandidate({
        id: 'cand-mlc-2',
        electionId: 'elec-univ-01',
        constituencyId: 'const-univ-01',
        name: 'Dr. Sunanda Kulkarni',
        party: 'Academic Reform Front',
        symbol: 'Open Book',
        symbolIcon: '📖',
        avatarUrl: '',
        age: 49,
        education: 'Ph.D. Computer Science, VTU Belagavi',
        developmentPlans:
          'Bridge industry-academia R&D gaps, fund AI & biotechnology labs in public colleges, and ensure transparent exam schedules.',
        manifesto: [
          'Zero-delay university examination & marksheet portal',
          'Research seed grants for state degree college students',
          'Subsidized startup co-working hubs for fresh graduates'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-mlc-3',
        electionId: 'elec-univ-01',
        constituencyId: 'const-univ-01',
        name: 'Sri. Karthik Narayan',
        party: 'Youth Employment Alliance',
        symbol: 'Rocket',
        symbolIcon: '🚀',
        avatarUrl: '',
        age: 36,
        education: 'M.Tech Data Engineering, NITK Surathkal',
        developmentPlans:
          'Enforce transparent KPSC exam calendars, expand UPSC/KPSC free coaching libraries, and support rural graduate skill centers.',
        manifesto: [
          'Fixed annual public-service recruitment calendar law',
          '24/7 digital public libraries in every taluk headquarters',
          'Interest-free higher education loans for first-gen graduates'
        ],
        color: '#10B981'
      })
    ]
  },

  // 6. Zila Panchayat Elections
  {
    id: 'elec-zp-blru',
    title: 'Zila Panchayat Election — Bengaluru Urban 2026',
    type: 'Zila Panchayat',
    description:
      'District-tier Rural Local Body Election for Bengaluru Urban Zila Panchayat under the 73rd Constitutional Amendment.',
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    constituencyId: 'const-zp-blru',
    constituency: 'Bengaluru Urban Zila Panchayat',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 142000,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'Karnataka State Election Commission — Zila Panchayat KA-ZP-01',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-zp-1',
        electionId: 'elec-zp-blru',
        constituencyId: 'const-zp-blru',
        name: 'Sri. Manjunath Reddy',
        party: 'Gramin Vikas Manch',
        symbol: 'Banyan Tree',
        symbolIcon: '🌳',
        avatarUrl: '',
        age: 46,
        education: 'B.A. Rural Development, Bangalore University',
        developmentPlans:
          'Connect every rural hobli with all-weather concrete roads, upgrade primary health centers, and desilt district irrigation tanks.',
        manifesto: [
          '100% piped Jal Jeevan Mission connections across Zila wards',
          'District agricultural cold-storage hubs near expressways',
          'Solar streetlights across every village approach road'
        ],
        color: '#10B981'
      }),
      makeCandidate({
        id: 'cand-zp-2',
        electionId: 'elec-zp-blru',
        constituencyId: 'const-zp-blru',
        name: 'Smt. Lakshmi Bai',
        party: 'Kisan Ekta Front',
        symbol: 'Wheat Sheaf',
        symbolIcon: '🌾',
        avatarUrl: '',
        age: 41,
        education: 'M.A. Public Policy, Karnataka State Open University',
        developmentPlans:
          'Empower dairy & women self-help collectives, build modern veterinary clinics, and modernize Zila Parishad high schools.',
        manifesto: [
          'Subsidized cattle feed & mobile veterinary units per hobli',
          'Smart classrooms & clean sanitation in all Zila schools',
          'Direct farm-to-market cooperative transport vans'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-zp-3',
        electionId: 'elec-zp-blru',
        constituencyId: 'const-zp-blru',
        name: 'Sri. Venkatesh Murthy',
        party: 'Swachh Zila Alliance',
        symbol: 'Water Tap',
        symbolIcon: '🚰',
        avatarUrl: '',
        age: 50,
        education: 'Diploma in Civil Engineering',
        developmentPlans:
          'Scientific solid-waste processing units at cluster level, borewell recharge pits, and digital land-record kiosks.',
        manifesto: [
          'Zero open dumping through rural waste-sorting centers',
          'Check-dams & groundwater recharge in every panchayat circle',
          'Mobile e-Seva service camps in remote villages'
        ],
        color: '#3B82F6'
      })
    ]
  },

  // 7. Panchayat Samiti Elections (Taluk / Block Panchayat)
  {
    id: 'elec-tp-yel',
    title: 'Panchayat Samiti Election — Yelahanka 2026',
    type: 'Panchayat Samiti',
    description:
      'Block / Taluk Panchayat Samiti Election for Yelahanka, Bengaluru North District, Karnataka.',
    state: 'Karnataka',
    district: 'Bengaluru North',
    constituencyId: 'const-tp-yel',
    constituency: 'Yelahanka Panchayat Samiti',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 64200,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'Karnataka State Election Commission — Taluk Panchayat KA-TP-01',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-tp-1',
        electionId: 'elec-tp-yel',
        constituencyId: 'const-tp-yel',
        name: 'Smt. Geetha Gowda',
        party: 'Jan Kalyan Panchayat Front',
        symbol: 'Earthen Lamp',
        symbolIcon: '🪔',
        avatarUrl: '',
        age: 38,
        education: 'B.Sc., Maharani Lakshmi Ammanni College',
        developmentPlans:
          'Expand Anganwadi nutrition centers, pave internal village lanes, and organize skill-training camps for rural women.',
        manifesto: [
          'Clean drinking water RO plants at every Anganwadi & school',
          'Micro-credit linkage for women tailoring & food collectives',
          'Monthly open-house Panchayat Samiti grievance hearings'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-tp-2',
        electionId: 'elec-tp-yel',
        constituencyId: 'const-tp-yel',
        name: 'Sri. Basavaraj Patil',
        party: 'Ryot Sangha Party',
        symbol: 'Farmer Plough',
        symbolIcon: '⚒️',
        avatarUrl: '',
        age: 52,
        education: 'B.A. History & Kannada Literature',
        developmentPlans:
          'Provide subsidised drip-irrigation kits, repair rural power transformers, and protect village grazing commons.',
        manifesto: [
          '3-phase uninterrupted daytime agricultural power supply',
          'Subsidized organic fertilizer & soil testing lab at taluk center',
          'Desilting of feeder canals before monsoon'
        ],
        color: '#10B981'
      }),
      makeCandidate({
        id: 'cand-tp-3',
        electionId: 'elec-tp-yel',
        constituencyId: 'const-tp-yel',
        name: 'Sri. Ramesh Acharya',
        party: 'Gram Swaraj Committee',
        symbol: 'Temple Bell',
        symbolIcon: '🔔',
        avatarUrl: '',
        age: 44,
        education: 'M.Com, Bangalore University',
        developmentPlans:
          'Digitize Panchayat tax & certificate portals, upgrade rural bus shelters, and support youth sports grounds.',
        manifesto: [
          'Same-day digital issuance of e-Khata & income certificates',
          'Dedicated taluk-level rural youth cricket & kabaddi grounds',
          'Solar backup for village primary health sub-centers'
        ],
        color: '#3B82F6'
      })
    ]
  },

  // 8. Gram Panchayat Elections
  {
    id: 'elec-gp-hes',
    title: 'Gram Panchayat Election — Hesaraghatta 2026',
    type: 'Gram Panchayat',
    description:
      'Village-level Gram Panchayat & Gram Sabha Election for Hesaraghatta, Bengaluru North, Karnataka.',
    state: 'Karnataka',
    district: 'Bengaluru North',
    constituencyId: 'const-gp-hes',
    constituency: 'Hesaraghatta Gram Panchayat',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 18900,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'Karnataka State Election Commission — Gram Panchayat KA-GP-01',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-gp-1',
        electionId: 'elec-gp-hes',
        constituencyId: 'const-gp-hes',
        name: 'Sri. Narasimha Murthy',
        party: 'Gram Sabha Ekta Panel',
        symbol: 'Coconut Tree',
        symbolIcon: '🌴',
        avatarUrl: '',
        age: 49,
        education: 'Pre-University (12th), Govt PU College Hesaraghatta',
        developmentPlans:
          'Maintain daily door-to-door waste collection, repair village drainage covers, and keep every street LED light working.',
        manifesto: [
          'Weekly Gram Sabha social audit of village works',
          'Clean borewell & overhead water tank chlorination schedule',
          'All-weather cement lanes in every hamlet'
        ],
        color: '#10B981'
      }),
      makeCandidate({
        id: 'cand-gp-2',
        electionId: 'elec-gp-hes',
        constituencyId: 'const-gp-hes',
        name: 'Smt. Savithramma K.',
        party: 'Mahila Shakti Rural Panel',
        symbol: 'Water Pitcher',
        symbolIcon: '🏺',
        avatarUrl: '',
        age: 37,
        education: 'B.A., Government First Grade College Yelahanka',
        developmentPlans:
          'Upgrade village primary school toilets, install safe pedestrian speed-breakers near schools, and expand SHG dairy centers.',
        manifesto: [
          'Safe drinking water & clean sanitation in all village schools',
          'Monthly women health & anemia screening camps',
          'Zero-corruption MGNREGA job card & pension enrollment'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-gp-3',
        electionId: 'elec-gp-hes',
        constituencyId: 'const-gp-hes',
        name: 'Sri. Hanumantha Rao',
        party: 'Nava Grama Panel',
        symbol: 'Bicycle',
        symbolIcon: '🚲',
        avatarUrl: '',
        age: 42,
        education: 'ITI Electrical Trade Certificate',
        developmentPlans:
          'Build a free Wi-Fi Gram Panchayat library for students, upgrade lake bund walking paths, and speed up housing scheme approvals.',
        manifesto: [
          'Digital Gram Panchayat library with free competitive exam books',
          'Transparent beneficiary list display on Gram Panchayat notice board',
          'Prompt streetlamp maintenance within 24 hours of complaint'
        ],
        color: '#3B82F6'
      })
    ]
  },

  // 8B. Gram Panchayat Elections — Devanahalli Rural
  {
    id: 'elec-gp-dev',
    title: 'Gram Panchayat Election — Devanahalli Rural 2026',
    type: 'Gram Panchayat',
    description:
      'Village-tier Gram Panchayat Election for Devanahalli Rural Constituency, Bengaluru Rural District, Karnataka.',
    state: 'Karnataka',
    district: 'Bengaluru Rural',
    constituencyId: 'const-gp-dev',
    constituency: 'Devanahalli Gram Panchayat',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 21400,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'Karnataka State Election Commission — Gram Panchayat KA-GP-02',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-gpdev-1',
        electionId: 'elec-gp-dev',
        constituencyId: 'const-gp-dev',
        name: 'Sri. Muniyappa Gowda',
        party: 'Gramin Janashakti Panel',
        symbol: 'Plough',
        symbolIcon: '🌾',
        avatarUrl: '',
        age: 51,
        education: 'B.A., Rural Development College Devanahalli',
        developmentPlans:
          'Install solar overhead borewell pumps, clean village storm drains, and expand rural veterinary camps.',
        manifesto: [
          '100% piped drinking water to all Devanahalli hamlets',
          'Weekly Gram Sabha social audit of local development funds',
          'Streetlight solar maintenance within 48 hours'
        ],
        color: '#10B981'
      }),
      makeCandidate({
        id: 'cand-gpdev-2',
        electionId: 'elec-gp-dev',
        constituencyId: 'const-gp-dev',
        name: 'Smt. Jayamma N.',
        party: 'Mahila Swaraj Rural Front',
        symbol: 'Water Pitcher',
        symbolIcon: '🏺',
        avatarUrl: '',
        age: 40,
        education: 'B.Com, Bengaluru University',
        developmentPlans:
          'Support village women self-help micro-credit groups, repair primary school roofs, and upgrade anganwadi kitchens.',
        manifesto: [
          'Zero-interest working credit linkages for SHG collectives',
          'Modern digital classroom & toilets in government primary school',
          'Monthly maternal nutrition & senior pension camps'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-gpdev-3',
        electionId: 'elec-gp-dev',
        constituencyId: 'const-gp-dev',
        name: 'Sri. Kempegowda R.',
        party: 'Nava Karnataka Grama Panel',
        symbol: 'Bicycle',
        symbolIcon: '🚲',
        avatarUrl: '',
        age: 44,
        education: 'Diploma in Agriculture',
        developmentPlans:
          'Construct covered agricultural produce drying yards, cement internal roads, and open a rural digital library.',
        manifesto: [
          'All-weather concrete village feeder roads',
          'Free Wi-Fi student reading room at Gram Panchayat office',
          'Lake bund desilting & rainwater harvesting pits'
        ],
        color: '#3B82F6'
      })
    ]
  },

  // 9A. Municipal Corporation Elections — Greater Bengaluru (BBMP)
  {
    id: 'elec-mc-bbmp',
    title: 'Municipal Corporation Election — Greater Bengaluru (BBMP) 2026',
    type: 'Municipal Corporation',
    description:
      'Metropolitan Urban Local Body Election for Greater Bengaluru Municipal Corporation (BBMP) under the 74th Constitutional Amendment.',
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    constituencyId: 'const-mc-bbmp',
    constituency: 'Greater Bengaluru Municipal Corporation (BBMP)',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 412000,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'Karnataka State Election Commission — BBMP Municipal Roll',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-bbmp-1',
        electionId: 'elec-mc-bbmp',
        constituencyId: 'const-mc-bbmp',
        name: 'Smt. Roopa Chandrashekar',
        party: 'Nagara Pragati Coalition',
        symbol: 'Rising Sun',
        symbolIcon: '☀️',
        avatarUrl: '',
        age: 45,
        education: 'M.Arch Urban Planning, UVCE Bengaluru',
        developmentPlans:
          'White-top arterial ward roads, 100% scientific waste segregation at source, and storm drain desilting ahead of monsoon.',
        manifesto: [
          'Ward-level pothole repair SLA within 72 hours',
          'Dedicated pedestrian footpaths & LED smart street lighting',
          'BBMP urban health clinics with evening OPD hours'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-bbmp-2',
        electionId: 'elec-mc-bbmp',
        constituencyId: 'const-mc-bbmp',
        name: 'Sri. Raghavendra Bhat',
        party: 'Bengaluru Civic Alliance',
        symbol: 'Open Book',
        symbolIcon: '📖',
        avatarUrl: '',
        age: 49,
        education: 'B.E. Environmental Engineering, BMSCE',
        developmentPlans:
          'Restore neighborhood lakes, install decentralized composting hubs, and digitize BBMP property tax & trade licenses.',
        manifesto: [
          'Zero-sewage entry into urban lakes via ward STPs',
          'Transparent ward budget dashboard for citizens',
          'Free municipal school STEM & robotics labs'
        ],
        color: '#3B82F6'
      }),
      makeCandidate({
        id: 'cand-bbmp-3',
        electionId: 'elec-mc-bbmp',
        constituencyId: 'const-mc-bbmp',
        name: 'Dr. Anitha Subramanian',
        party: 'Janata Swachh Front',
        symbol: 'Green Leaf',
        symbolIcon: '🌿',
        avatarUrl: '',
        age: 42,
        education: 'Ph.D. Public Health, NIMHANS Bengaluru',
        developmentPlans:
          'Strengthen municipal maternity centers, improve neighborhood parks, and deploy electric garbage collection fleets.',
        manifesto: [
          'Clean drinking water kiosks at major bus stops',
          '100% electric ward waste transport vehicles',
          'Neighborhood senior citizen fitness & daycare parks'
        ],
        color: '#10B981'
      })
    ]
  },

  // 9B. Municipal Corporation Elections — Brihanmumbai (BMC)
  {
    id: 'elec-mc-bmc',
    title: 'Municipal Corporation Election — Brihanmumbai (BMC) 2026',
    type: 'Municipal Corporation',
    description:
      'Metropolitan Municipal Corporation Election for Brihanmumbai (BMC), Mumbai City, Maharashtra.',
    state: 'Maharashtra',
    district: 'Mumbai City',
    constituencyId: 'const-mc-bmc',
    constituency: 'Brihanmumbai Municipal Corporation (BMC)',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 385000,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'Maharashtra State Election Commission — BMC Municipal Roll',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-bmc-1',
        electionId: 'elec-mc-bmc',
        constituencyId: 'const-mc-bmc',
        name: 'Smt. Kishori Kulkarni',
        party: 'Maharashtra Nagari Sena',
        symbol: 'Flaming Torch',
        symbolIcon: '🔥',
        avatarUrl: '',
        age: 50,
        education: 'B.A., University of Mumbai',
        developmentPlans:
          'Upgrade stormwater pumping stations for monsoon resilience, modernize BMC civic hospitals, and expand electric BEST buses.',
        manifesto: [
          '24/7 clean water pressure & pipeline leak elimination',
          'Free diagnostic & dialysis wings across BMC hospitals',
          'Safe elevated skywalks & station plaza upgrades'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-bmc-2',
        electionId: 'elec-mc-bmc',
        constituencyId: 'const-mc-bmc',
        name: 'Sri. Milind Deshmukh',
        party: 'Mumbai Civic Front',
        symbol: 'Sailboat',
        symbolIcon: '⛵',
        avatarUrl: '',
        age: 46,
        education: 'M.Tech Infrastructure, VJTI Mumbai',
        developmentPlans:
          'End open road digging with utility ducts, clear coastal plastic waste, and speed up online building permissions.',
        manifesto: [
          'Underground utility trenches to end repeated road digging',
          'Ward-level citizen audit of road resurfacing quality',
          'Affordable creches & skill centers in municipal buildings'
        ],
        color: '#3B82F6'
      }),
      makeCandidate({
        id: 'cand-bmc-3',
        electionId: 'elec-mc-bmc',
        constituencyId: 'const-mc-bmc',
        name: 'Smt. Farida Merchant',
        party: 'United Civic Congress',
        symbol: 'Hand Torch',
        symbolIcon: '🔦',
        avatarUrl: '',
        age: 43,
        education: 'M.Com, Sydenham College Mumbai',
        developmentPlans:
          'Modernize municipal markets, support hawker rehabilitation zones, and increase public green playgrounds.',
        manifesto: [
          'Solar cooling & clean sanitation in municipal markets',
          'Digital grievance tracking with 48-hour ward response',
          'Senior citizen accessibility upgrades on civic footpaths'
        ],
        color: '#10B981'
      })
    ]
  },

  // 10. Municipal Council Elections — Hoskote City Municipal Council
  {
    id: 'elec-mcouncil-hos',
    title: 'Municipal Council Election — Hoskote City Municipal Council 2026',
    type: 'Municipal Council',
    description:
      'Class-I City Municipal Council (Nagar Palika) Election for Hoskote, Bengaluru Rural District, Karnataka.',
    state: 'Karnataka',
    district: 'Bengaluru Rural',
    constituencyId: 'const-mcouncil-hos',
    constituency: 'Hoskote City Municipal Council',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 48600,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'Karnataka State Election Commission — Municipal Council KA-CMC-01',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-hos-1',
        electionId: 'elec-mcouncil-hos',
        constituencyId: 'const-mcouncil-hos',
        name: 'Sri. Nagaraj Shetty',
        party: 'Nagar Palika Vikas Manch',
        symbol: 'Rising Star',
        symbolIcon: '🌟',
        avatarUrl: '',
        age: 47,
        education: 'B.Com, Bangalore University',
        developmentPlans:
          'Complete underground sewage lines across all 31 council wards, upgrade town bus stand, and build a covered vegetable market.',
        manifesto: [
          'Underground drainage & road restoration in all council wards',
          'Clean drinking water RO stations in every town ward',
          'Modern municipal town hall & indoor badminton court'
        ],
        color: '#3B82F6'
      }),
      makeCandidate({
        id: 'cand-hos-2',
        electionId: 'elec-mcouncil-hos',
        constituencyId: 'const-mcouncil-hos',
        name: 'Smt. Mamatha Srinivas',
        party: 'Hoskote Janashakti Party',
        symbol: 'Earthen Lamp',
        symbolIcon: '🪔',
        avatarUrl: '',
        age: 39,
        education: 'M.A. Kannada, Karnataka University',
        developmentPlans:
          'Strengthen municipal schools, install CCTV cameras at market junctions, and provide vendor micro-stalls.',
        manifesto: [
          'Organized solar-lit evening vendor market complex',
          '100% online municipal e-Aasthi & birth certificate issuance',
          'Free municipal ambulance & maternity clinic upgrades'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-hos-3',
        electionId: 'elec-mcouncil-hos',
        constituencyId: 'const-mcouncil-hos',
        name: 'Sri. Syed Imran Pasha',
        party: 'Swachh Nagar Alliance',
        symbol: 'Water Tap',
        symbolIcon: '🚰',
        avatarUrl: '',
        age: 41,
        education: 'B.Sc., Government Science College',
        developmentPlans:
          'Modernize Hoskote Lake walking park, clear industrial stormwater channels, and launch youth employment center.',
        manifesto: [
          'Rejuvenated Hoskote Lake walkway & public park lighting',
          'Daily mechanized street sweeping & compost plant',
          'Free competitive exam library in Municipal Council building'
        ],
        color: '#10B981'
      })
    ]
  },

  // 11. Nagar Panchayat Elections — Anekal Town Nagar Panchayat
  {
    id: 'elec-np-ane',
    title: 'Nagar Panchayat Election — Anekal Town Nagar Panchayat 2026',
    type: 'Nagar Panchayat',
    description:
      'Transitional Urban Town Local Body (Nagar Panchayat) Election for Anekal Town, Karnataka under the 74th Constitutional Amendment.',
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    constituencyId: 'const-np-ane',
    constituency: 'Anekal Town Nagar Panchayat',
    startDate: DEFAULT_START,
    endDate: DEFAULT_END,
    timezone: 'Asia/Kolkata',
    status: 'active',
    totalEligibleVoters: 29800,
    totalVotesCast: 0,
    resultsPublished: false,
    sourceType: 'admin_verified',
    sourceReference: 'Karnataka State Election Commission — Nagar Panchayat KA-NP-01',
    verificationState: 'verified',
    isDemo: false,
    candidates: [
      makeCandidate({
        id: 'cand-ane-1',
        electionId: 'elec-np-ane',
        constituencyId: 'const-np-ane',
        name: 'Smt. Bhavani Mahesh',
        party: 'Town Swaraj Panel',
        symbol: 'Coconut Tree',
        symbolIcon: '🌴',
        avatarUrl: '',
        age: 40,
        education: 'B.Ed., Bengaluru University',
        developmentPlans:
          'Improve town drinking water supply regularity, upgrade government high school classrooms, and pave town internal streets.',
        manifesto: [
          'Alternate-day to daily piped water transition plan',
          'Safe crosswalks & speed-breakers outside all town schools',
          'Monthly ward-level town cleanliness & grievance drive'
        ],
        color: '#10B981'
      }),
      makeCandidate({
        id: 'cand-ane-2',
        electionId: 'elec-np-ane',
        constituencyId: 'const-np-ane',
        name: 'Sri. Prakash Reddy A.',
        party: 'Anekal Nagara Front',
        symbol: 'Banyan Tree',
        symbolIcon: '🌳',
        avatarUrl: '',
        age: 48,
        education: 'B.Com, National College Basavanagudi',
        developmentPlans:
          'Upgrade Anekal town bus shelter, digitize town property records, and build shaded stalls for local handloom & silk weavers.',
        manifesto: [
          'Handloom weaver cooperative display & marketing yard',
          'LED streetlights across all transitional town extensions',
          'Online tracking for street-light & drainage complaints'
        ],
        color: '#F59E0B'
      }),
      makeCandidate({
        id: 'cand-ane-3',
        electionId: 'elec-np-ane',
        constituencyId: 'const-np-ane',
        name: 'Sri. Lokesh Kumar V.',
        party: 'Nava Town Democratic Front',
        symbol: 'Temple Bell',
        symbolIcon: '🔔',
        avatarUrl: '',
        age: 35,
        education: 'B.E. Mechanical, SJCE',
        developmentPlans:
          'Establish rainwater recharge parks, improve town primary hospital diagnostics, and add youth IT skill training labs.',
        manifesto: [
          '24/7 digital diagnostic & emergency stabilization unit',
          'Rainwater harvesting parks & lake feeder protection',
          'Free municipal youth computer & digital skills hub'
        ],
        color: '#3B82F6'
      })
    ]
  }
];
