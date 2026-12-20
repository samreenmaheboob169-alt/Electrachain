export type UserRole = 'voter' | 'admin' | 'verification_officer' | 'system_admin';

export type Gender = 'Male' | 'Female' | 'Other' | 'Prefer not to say';

export type VerificationStatus = 'verified' | 'pending' | 'needs_correction' | 'rejected' | 'ineligible';

export type ElectionStatus =
  | 'draft'
  | 'pending_verification'
  | 'upcoming'
  | 'scheduled'
  | 'active'
  | 'closed'
  | 'completed'
  | 'cancelled';

export interface ConstituencyRecord {
  id: string;
  officialCode: string;
  name: string;
  district: string;
  state: string;
  sourceReference: string;
  verificationStatus: 'verified' | 'pending_verification' | 'demo';
  updatedAt: string;
}

export interface Voter {
  id: string;
  epicNumber: string; // Voter ID (supports valid prefixes e.g., ABC1234567, IND9823471, MH/12/345/678901)
  fullName: string;
  gender?: Gender;
  email: string;
  mobile: string;
  dob: string;
  state?: string;
  district?: string;
  constituencyId?: string;
  constituency: string;
  constituencyVerified?: boolean;
  verificationStatus: VerificationStatus;
  isRegisteredForElection: boolean;
  hasVotedElections: string[]; // List of election IDs voted in
  registeredAt: string;
  role: UserRole;
  passwordHash?: string;
  failedLoginAttempts: number;
  lockedUntil?: number;
  mobileVerified?: boolean;
  mobileVerifiedAt?: string;
  emailVerified?: boolean;
  emailVerifiedAt?: string;
  consentGiven?: boolean;
  consentTimestamp?: string;
  documentId?: string;
  documentStatus?: 'not_submitted' | 'pending_review' | 'mismatch_flagged' | 'approved' | 'rejected';
  ocrExtractedEpic?: string;
  ocrExtractedName?: string;
  ocrDiscrepancies?: string[];
  faceEnrolled?: boolean;
  faceReviewStatus?: 'not_started' | 'enrolled' | 'manual_review_requested' | 'manual_approved' | 'rejected';
  isDemoAccount?: boolean;
}

export interface IdentityDocumentRecord {
  id: string;
  voterId: string;
  voterName?: string;
  epicNumber?: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: string;
  ocrStatus: 'not_run' | 'completed' | 'failed';
  ocrExtractedText?: string;
  ocrExtractedEpic?: string;
  ocrExtractedName?: string;
  discrepancies: string[];
  reviewStatus: 'pending_review' | 'mismatch_flagged' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewReason?: string;
  retentionExpiresAt: string;
}

export interface FaceVerificationRecord {
  id: string;
  voterId: string;
  voterName?: string;
  epicNumber?: string;
  electionId?: string;
  purpose: 'enrollment' | 'voting_check' | 'manual_review_request';
  consentGiven: boolean;
  livenessPassed: boolean;
  blinkCount: number;
  motionScore: number;
  similarityScore: number;
  threshold: number;
  outcome: 'passed' | 'retry_required' | 'manual_review' | 'failed';
  reason: string;
  createdAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewDecision?: 'approved' | 'rejected' | 'pending';
}

export interface Candidate {
  id: string;
  electionId: string;
  constituencyId?: string;
  name: string;
  party: string;
  symbol: string;
  symbolIcon: string;
  avatarUrl: string;
  age: number;
  education: string;
  manifesto: string[];
  developmentPlans: string;
  color: string;
  approvalStatus?: 'approved' | 'pending' | 'rejected';
  registeredBy?: string;
  registeredAt?: string;
}

export interface CandidateElectionHistoryEntry {
  year: string;
  electionTitle: string;
  electionType: string;
  constituency: string;
  state: string;
  party: string;
  result: 'Won' | 'Lost' | 'Contested' | 'Data Not Available';
  votesReceived: string;
  voteSharePercent: string;
  marginOrPosition: string;
}

export interface CandidateProjectItem {
  title: string;
  sector: string;
  description: string;
  status: 'Completed' | 'In Progress' | 'Planned' | 'Data Not Available';
  timeframe: string;
}

export interface CandidatePromiseItem {
  promise: string;
  electionYear: string;
  status: 'Completed' | 'Partially Fulfilled' | 'In Progress' | 'Not Started' | 'Data Not Available';
  evidenceNote: string;
}

export interface CandidateAttendanceMetrics {
  houseName: string;
  termPeriod: string;
  attendancePercent: string;
  debatesParticipated: string;
  questionsRaised: string;
  privateMemberBills: string;
  committeeMemberships: string;
}

export interface OfficialSourceReference {
  name: string;
  url: string;
}

export interface CandidateHistoryRecord {
  id: string;
  candidateId?: string;
  electionId?: string;
  name: string;
  photoUrl: string;
  party: string;
  partySymbol: string;
  partySymbolIcon: string;
  state: string;
  constituency: string;
  electionType: string;
  politicalExperience: string;
  educationalQualification: string;
  previousElections: CandidateElectionHistoryEntry[];
  developmentProjects: CandidateProjectItem[];
  publicWelfareWork: CandidateProjectItem[];
  previousPromises: CandidatePromiseItem[];
  attendanceAndParticipation: CandidateAttendanceMetrics;
  officialSources: OfficialSourceReference[];
  verificationDate: string;
  recordScope: 'official_verified' | 'nominee_roll';
}

export interface Election {
  id: string;
  title: string;
  type:
    | 'Presidential'
    | 'Lok Sabha'
    | 'Rajya Sabha'
    | 'Vidhan Sabha'
    | 'Vidhan Parishad'
    | 'Zila Panchayat'
    | 'Panchayat Samiti'
    | 'Gram Panchayat'
    | 'Municipal Corporation'
    | 'Municipal Council'
    | 'Nagar Panchayat'
    | 'Panchayat'
    | 'National'
    | 'State'
    | 'University'
    | 'Municipal'
    | 'Assembly'
    | 'Parliamentary'
    | 'Local-Body'
    | 'Demo';
  description: string;
  state?: string;
  district?: string;
  constituencyId?: string;
  constituency: string;
  startDate: string;
  endDate: string;
  timezone?: string;
  status: ElectionStatus;
  totalEligibleVoters: number;
  totalVotesCast: number;
  candidates: Candidate[];
  resultsPublished: boolean;
  sourceType?: 'official_api' | 'admin_verified' | 'demo';
  sourceReference?: string;
  verificationState?: 'verified' | 'pending_verification' | 'unverified' | 'demo';
  lastSyncedAt?: string;
  isDemo?: boolean;
  maxSelections?: number;
  createdBy?: string;
  updatedAt?: string;
  confirmedBallots?: number;
  uniqueVotersVoted?: number;
  registeredEligibleVoters?: number;
}

export interface LedgerStatsSummary {
  totalBallotsMined: number;
  uniqueVotersVoted: number;
  totalEligibleVoters: number;
  overallTurnoutRate: number;
  confirmedByElection: Record<string, number>;
  uniqueVotersByElection: Record<string, number>;
  eligibleVotersByElection: Record<string, number>;
  lastSyncedAt: string;
}

export interface BallotTransaction {
  txHash: string;
  electionId: string;
  candidateId?: string; // Legacy seeded demo blocks may carry candidateId; privacy-hardened ballots omit plaintext choice on-chain
  ballotCommitment?: string; // SHA-256 commitment hiding choice & voter identity
  timestamp: number;
  blockNumber: number;
  receiptHash: string; // Cryptographic voter receipt hash (ZK nullifier based)
  signature: string; // Validator signature
  status: 'confirmed' | 'pending' | 'failed';
  isDemo?: boolean;
  constituency?: string;
}

export interface Block {
  blockNumber: number;
  timestamp: number;
  transactions: BallotTransaction[];
  previousHash: string;
  merkleRoot: string;
  nonce: number;
  hash: string;
  minedBy: string;
  difficulty: number;
}

export interface VotingReceiptRecord {
  receiptCode: string;
  receiptHash: string;
  electionId: string;
  electionTitle: string;
  constituency: string;
  txHash: string;
  blockNumber: number;
  status: 'confirmed' | 'pending' | 'failed';
  issuedAt: string;
  isDemo: boolean;
  verificationUrl?: string;
  voterFullName?: string;
  maskedEpic?: string;
  voterAge?: number | null;
  faceVerificationStatus?: string;
  smsDeliveryStatus?: 'Sent' | 'Failed' | 'Pending';
  emailDeliveryStatus?: 'Sent' | 'Failed' | 'Pending';
  smsFailureReason?: string;
  emailFailureReason?: string;
  smsDeliveredAt?: string;
  emailDeliveredAt?: string;
}

export interface NotificationRecord {
  id: string;
  voterId: string;
  channel: 'sms' | 'email';
  triggerType:
    | 'registration_completed'
    | 'mobile_verification'
    | 'email_verification'
    | 'election_scheduled'
    | 'schedule_changed'
    | 'voting_otp'
    | 'vote_accepted'
    | 'election_reminder';
  recipientMasked: string;
  subject?: string;
  summary: string;
  provider: string;
  providerMessageId?: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed' | 'retry_scheduled';
  failureCode?: string;
  failureMessage?: string;
  retryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderStatusSummary {
  sms: {
    provider: string;
    configured: boolean;
    source?: 'env' | 'admin_portal' | 'none';
    configuredAccountMasked?: string;
    requiredEnvVars: string[];
  };
  email: {
    provider: string;
    configured: boolean;
    source?: 'env' | 'admin_portal' | 'none';
    configuredAccountMasked?: string;
    requiredEnvVars: string[];
  };
  officialElectionFeed: {
    configured: boolean;
    requiredEnvVars: string[];
  };
  otpPolicy?: {
    environment: 'development' | 'production';
    cooldownSeconds: number;
    expirySeconds: number;
    maxAttempts: number;
  };
  adminPasscodeConfigured: boolean;
  adminSetupRequired: boolean;
  serverTimeIso: string;
}

export interface SecurityAlert {
  id: string;
  timestamp: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  type:
    | 'FAILED_LOGINS'
    | 'DUPLICATE_VOTE_ATTEMPT'
    | 'BLOCKCHAIN_TAMPER'
    | 'UNAUTHORIZED_ACCESS'
    | 'SUSPICIOUS_IP'
    | 'FACE_CHECK_RATE_LIMIT'
    | 'OTP_ABUSE'
    | 'OCR_MISMATCH';
  message: string;
  ipAddress: string;
  resolved: boolean;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  action: string;
  performedBy: string;
  details: string;
  txHash?: string;
}

export type SupportedLanguage =
  | 'en' // English
  | 'hi' // हिन्दी (Hindi)
  | 'bn' // বাংলা (Bengali)
  | 'te' // తెలుగు (Telugu)
  | 'mr' // मराठी (Marathi)
  | 'ta' // தமிழ் (Tamil)
  | 'gu' // ગુજરાતી (Gujarati)
  | 'kn' // ಕನ್ನಡ (Kannada)
  | 'ml' // മലയാളം (Malayalam)
  | 'pa' // ਪੰਜਾਬੀ (Punjabi)
  | 'ur' // اردو (Urdu)
  | 'or'; // ଓଡ଼ିଆ (Odia)
