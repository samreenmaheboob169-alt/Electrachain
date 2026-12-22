import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import {
  db,
  ensureActiveElectionForConstituency,
  PRIVATE_DOCS_DIR,
  resetAllDemoData,
  syncElectionConfirmedVoteCounts
} from './db.ts';
import {
  calculateAgeYears,
  calculateBlockHash,
  calculateMerkleRoot,
  checkRateLimit,
  generateNullifierHash,
  generateProtectedVoterRef,
  generateReceiptCodeFromHash,
  generateSecureOtp,
  generateSessionToken,
  getOtpPolicy,
  hashOtp,
  hashPassword,
  maskEmail,
  maskEpic,
  maskMobile,
  releaseRateLimitSlot,
  resolveConfinedPath,
  sha256Hex,
  validateMagicBytes,
  validateVoterIdFormat,
  verifyOtpHash,
  verifyPassword
} from './security.ts';
import {
  clearStoredGatewayConfig,
  getProviderStatus,
  saveVerifiedEmailGatewayConfig,
  saveVerifiedSmsGatewayConfig,
  sendRealEmail,
  sendRealSms
} from './providers.ts';
import { compareFaceWithVoterIdWithGemini, extractVoterIdWithGemini, normalizeExtractedEpic } from './ocr.ts';
import { generateReceiptEmailHtml, generateReceiptEmailText, generateReceiptPdfBuffer } from './receiptPdf.ts';
import { buildCandidateHistoryDirectory } from '../src/data/candidateHistoryDataset.ts';
import { researchCandidatePublicHistory } from './candidateHistory.ts';

interface AuthContext {
  token: string;
  voterId: string;
  role: string;
  voter: Record<string, any>;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1000 * 1000 }, // 5 MB max (5,000,000 bytes)
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Allowed formats: JPG, JPEG, PNG, WEBP, PDF.'));
    }
  }
});

// Persistent single-use voting authorization grants stored in SQLite (bound to voter + election + session)
function issueVotingAuthGrant(voterId: string, electionId: string, sessionToken: string): string {
  const now = Date.now();
  const grantToken = `vgrant-${crypto.randomBytes(24).toString('hex')}`;
  // Prune stale grants opportunistically
  db.prepare('DELETE FROM voting_auth_grants WHERE expires_at < ?').run(now - 60_000);
  db.prepare(
    `INSERT INTO voting_auth_grants (grant_token, voter_id, election_id, session_token, expires_at, used_at, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?)`
  ).run(grantToken, voterId, electionId, sessionToken, now + 5 * 60 * 1000, now);
  return grantToken;
}

function consumeVotingAuthGrant(
  grantToken: string,
  voterId: string,
  electionId: string,
  sessionToken: string
): boolean {
  if (!grantToken) return false;
  const now = Date.now();
  const res = db
    .prepare(
      `UPDATE voting_auth_grants
       SET used_at = ?
       WHERE grant_token = ?
         AND voter_id = ?
         AND election_id = ?
         AND session_token = ?
         AND used_at IS NULL
         AND expires_at >= ?`
    )
    .run(now, grantToken, voterId, electionId, sessionToken, now);
  return res.changes === 1;
}

function formatVoterRow(row: Record<string, any>) {
  if (!row) return null;
  return {
    id: row.id,
    epicNumber: row.epic_number,
    fullName: row.full_name,
    gender: row.gender || 'Prefer not to say',
    email: row.email,
    mobile: row.mobile,
    dob: row.dob,
    state: row.state || '',
    district: row.district || '',
    constituencyId: row.constituency_id || '',
    constituency: row.constituency,
    constituencyVerified: Boolean(row.constituency_verified),
    verificationStatus: row.verification_status,
    isRegisteredForElection: Boolean(row.is_registered_for_election),
    hasVotedElections: JSON.parse(row.has_voted_elections_json || '[]'),
    registeredAt: row.registered_at,
    role: row.role,
    failedLoginAttempts: Number(row.failed_login_attempts || 0),
    lockedUntil: row.locked_until || undefined,
    mobileVerified: Boolean(row.mobile_verified),
    mobileVerifiedAt: row.mobile_verified_at || undefined,
    emailVerified: Boolean(row.email_verified),
    emailVerifiedAt: row.email_verified_at || undefined,
    consentGiven: Boolean(row.consent_given),
    consentTimestamp: row.consent_timestamp || undefined,
    documentId: row.document_id || undefined,
    documentStatus: row.document_status || 'not_submitted',
    ocrExtractedEpic: row.ocr_extracted_epic || undefined,
    ocrExtractedName: row.ocr_extracted_name || undefined,
    ocrDiscrepancies: JSON.parse(row.ocr_discrepancies_json || '[]'),
    faceEnrolled: Boolean(row.face_enrolled),
    faceReviewStatus: row.face_review_status || 'not_started',
    isDemoAccount: Boolean(row.is_demo_account)
  };
}

function formatElectionRow(
  row: Record<string, any>,
  ledgerStats?: ReturnType<typeof computeBlockchainLedgerStats>
) {
  const confirmedCount = ledgerStats
    ? (ledgerStats.confirmedByElection[row.id] ?? 0)
    : Number(row.total_votes_cast || 0);
  const uniqueVoters = ledgerStats ? (ledgerStats.uniqueVotersByElection[row.id] ?? 0) : undefined;
  const regEligible = ledgerStats ? (ledgerStats.eligibleVotersByElection[row.id] ?? 0) : undefined;
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    description: row.description,
    state: row.state,
    district: row.district,
    constituencyId: row.constituency_id,
    constituency: row.constituency,
    startDate: row.start_date,
    endDate: row.end_date,
    timezone: row.timezone || 'Asia/Kolkata',
    status: row.status,
    totalEligibleVoters: Number(row.total_eligible_voters || 0),
    totalVotesCast: confirmedCount,
    confirmedBallots: confirmedCount,
    ...(uniqueVoters !== undefined ? { uniqueVotersVoted: uniqueVoters } : {}),
    ...(regEligible !== undefined ? { registeredEligibleVoters: regEligible } : {}),
    candidates: JSON.parse(row.candidates_json || '[]'),
    resultsPublished: Boolean(row.results_published),
    sourceType: row.source_type || 'demo',
    sourceReference: row.source_reference || 'DEMO',
    verificationState: row.verification_state || 'demo',
    lastSyncedAt: row.last_synced_at,
    isDemo: Boolean(row.is_demo),
    maxSelections: Number(row.max_selections || 1),
    createdBy: row.created_by,
    updatedAt: row.updated_at
  };
}

function getBlocksWithTransactions() {
  const blockRows = db.prepare('SELECT * FROM blocks ORDER BY block_number ASC').all() as Record<string, any>[];
  const txStmt = db.prepare('SELECT * FROM ballot_transactions WHERE block_number = ? ORDER BY timestamp ASC');
  return blockRows.map(b => {
    const txs = (txStmt.all(b.block_number) as Record<string, any>[]).map(t => ({
      txHash: t.tx_hash,
      electionId: t.election_id,
      // Keep candidateId only for legacy demo blocks; privacy-hardened ballots keep choice sealed off public chain
      ...(t.candidate_id ? { candidateId: t.candidate_id } : {}),
      ballotCommitment: t.ballot_commitment || undefined,
      timestamp: Number(t.timestamp),
      blockNumber: Number(t.block_number),
      receiptHash: t.receipt_hash,
      signature: t.signature,
      status: t.status,
      isDemo: Boolean(t.is_demo),
      constituency: t.constituency || undefined
    }));
    return {
      blockNumber: Number(b.block_number),
      timestamp: Number(b.timestamp),
      transactions: txs,
      previousHash: b.previous_hash,
      merkleRoot: b.merkle_root,
      nonce: Number(b.nonce),
      hash: b.hash,
      minedBy: b.mined_by,
      difficulty: Number(b.difficulty)
    };
  });
}

function checkBlockchainIntegrity() {
  const blocks = getBlocksWithTransactions();
  for (let i = 1; i < blocks.length; i++) {
    const prev = blocks[i - 1];
    const curr = blocks[i];
    if (curr.previousHash !== prev.hash) {
      return {
        isValid: false,
        tamperedBlockIndex: i,
        errorReason: `Block #${curr.blockNumber} previousHash mismatch! Expected "${prev.hash.slice(0, 12)}...", got "${curr.previousHash.slice(0, 12)}..."`
      };
    }
    const calculatedMerkle = calculateMerkleRoot(curr.transactions.map(t => t.txHash));
    if (curr.merkleRoot !== calculatedMerkle) {
      return {
        isValid: false,
        tamperedBlockIndex: i,
        errorReason: `Block #${curr.blockNumber} Merkle root mismatch! Transactions were modified.`
      };
    }
    const calculatedHash = calculateBlockHash(
      curr.blockNumber,
      curr.timestamp,
      curr.previousHash,
      curr.merkleRoot,
      curr.nonce
    );
    if (curr.hash !== calculatedHash) {
      return {
        isValid: false,
        tamperedBlockIndex: i,
        errorReason: `Block #${curr.blockNumber} hash mismatch! Calculated hash does not match stored block header.`
      };
    }
  }
  return { isValid: true, tamperedBlockIndex: null, errorReason: null };
}

function normalizeLedgerConstituencyKey(name?: string | null): string {
  return String(name || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function computeBlockchainLedgerStats() {
  // 1. Fetch actual confirmed ballot transactions from the blockchain (deduplicated by tx_hash)
  const confirmedTxRows = db
    .prepare(
      `SELECT DISTINCT bt.tx_hash, bt.election_id, bt.block_number, bt.constituency, bt.timestamp, bt.is_demo
       FROM ballot_transactions bt
       INNER JOIN blocks b ON b.block_number = bt.block_number
       WHERE LOWER(bt.status) = 'confirmed'`
    )
    .all() as Array<{
      tx_hash: string;
      election_id: string;
      block_number: number;
      constituency: string | null;
      timestamp: number;
      is_demo: number;
    }>;

  const confirmedByElection: Record<string, number> = {};
  for (const tx of confirmedTxRows) {
    confirmedByElection[tx.election_id] = (confirmedByElection[tx.election_id] || 0) + 1;
  }

  // 2. Fetch registered eligible voters (exclude admin/officers, ineligible, and rejected accounts)
  const voterRows = db
    .prepare(
      `SELECT id, constituency_id, constituency, verification_status, is_registered_for_election
       FROM voters
       WHERE role = 'voter'
         AND LOWER(verification_status) NOT IN ('ineligible', 'rejected')`
    )
    .all() as Array<{
      id: string;
      constituency_id: string | null;
      constituency: string;
      verification_status: string;
      is_registered_for_election: number;
    }>;

  const eligibleVoterRows = voterRows.filter(
    v => String(v.verification_status || '').toLowerCase() === 'verified' || Number(v.is_registered_for_election) === 1
  );
  const eligibleVoterIds = new Set<string>(eligibleVoterRows.map(v => v.id));

  // 3. Count unique eligible voters whose ballot is confirmed on the blockchain
  const confirmedVoterCastRows = db
    .prepare(
      `SELECT DISTINCT r.voter_id, r.election_id
       FROM receipts r
       INNER JOIN ballot_transactions bt ON bt.tx_hash = r.tx_hash
       INNER JOIN blocks b ON b.block_number = bt.block_number
       INNER JOIN voters v ON v.id = r.voter_id
       WHERE r.voter_id IS NOT NULL
         AND v.role = 'voter'
         AND LOWER(v.verification_status) NOT IN ('ineligible', 'rejected')
         AND LOWER(r.status) = 'confirmed'
         AND LOWER(bt.status) = 'confirmed'`
    )
    .all() as Array<{ voter_id: string; election_id: string }>;

  const uniqueVotersSet = new Set<string>();
  const uniqueVotersByElectionSets: Record<string, Set<string>> = {};

  for (const row of confirmedVoterCastRows) {
    uniqueVotersSet.add(row.voter_id);
    eligibleVoterIds.add(row.voter_id);
    if (!uniqueVotersByElectionSets[row.election_id]) {
      uniqueVotersByElectionSets[row.election_id] = new Set<string>();
    }
    uniqueVotersByElectionSets[row.election_id].add(row.voter_id);
  }

  // Cross-verify nullifiers in case a confirmed voter ballot exists without voter_id on receipts
  const spentNullifiers = db
    .prepare('SELECT election_id, nullifier_hash FROM used_nullifiers')
    .all() as Array<{ election_id: string; nullifier_hash: string }>;
  if (spentNullifiers.length > 0 && voterRows.length > 0) {
    const nullifiersByElection = new Map<string, Set<string>>();
    for (const sn of spentNullifiers) {
      if (!nullifiersByElection.has(sn.election_id)) nullifiersByElection.set(sn.election_id, new Set());
      nullifiersByElection.get(sn.election_id)!.add(sn.nullifier_hash);
    }
    for (const [elId, hashes] of nullifiersByElection.entries()) {
      if ((confirmedByElection[elId] || 0) <= 0) continue;
      for (const v of voterRows) {
        if (hashes.has(generateNullifierHash(v.id, elId))) {
          uniqueVotersSet.add(v.id);
          eligibleVoterIds.add(v.id);
          if (!uniqueVotersByElectionSets[elId]) uniqueVotersByElectionSets[elId] = new Set<string>();
          uniqueVotersByElectionSets[elId].add(v.id);
        }
      }
    }
  }

  const uniqueVotersByElection: Record<string, number> = {};
  for (const [elId, set] of Object.entries(uniqueVotersByElectionSets)) {
    uniqueVotersByElection[elId] = set.size;
  }

  // 4. Per-election eligible registered voter counts (exact election constituency or nationwide scope)
  const electionsRows = db
    .prepare('SELECT id, type, constituency_id, constituency, state FROM elections')
    .all() as Array<{ id: string; type: string; constituency_id: string | null; constituency: string; state: string | null }>;

  const eligibleVotersByElection: Record<string, number> = {};
  for (const el of electionsRows) {
    const elConstNorm = normalizeLedgerConstituencyKey(el.constituency);
    const isNationalScope =
      String(el.state || '').toLowerCase() === 'all india' ||
      elConstNorm.includes('allindia') ||
      String(el.type || '').toLowerCase() === 'presidential';
    const matchedIds = new Set<string>();
    for (const v of eligibleVoterRows) {
      if (
        isNationalScope ||
        (el.constituency_id && v.constituency_id && el.constituency_id === v.constituency_id) ||
        (elConstNorm && normalizeLedgerConstituencyKey(v.constituency) === elConstNorm)
      ) {
        matchedIds.add(v.id);
      }
    }
    for (const vid of uniqueVotersByElectionSets[el.id] || []) {
      matchedIds.add(vid);
    }
    eligibleVotersByElection[el.id] = matchedIds.size;
  }

  const totalBallotsMined = confirmedTxRows.length;
  const uniqueVotersVoted = uniqueVotersSet.size;
  const totalEligibleVoters = eligibleVoterIds.size;
  const overallTurnoutRate =
    totalEligibleVoters > 0
      ? Math.min(100, Number(((uniqueVotersVoted / totalEligibleVoters) * 100).toFixed(2)))
      : 0;

  return {
    totalBallotsMined,
    uniqueVotersVoted,
    totalEligibleVoters,
    overallTurnoutRate,
    confirmedByElection,
    uniqueVotersByElection,
    eligibleVotersByElection,
    lastSyncedAt: new Date().toISOString()
  };
}

function addAuditLog(action: string, performedBy: string, details: string, txHash?: string) {
  db.prepare(`
    INSERT INTO audit_logs (id, timestamp, action, performed_by, details, tx_hash)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(`audit-${crypto.randomUUID()}`, new Date().toISOString(), action, performedBy, details, txHash || null);
}

function addSecurityAlert(
  severity: 'low' | 'medium' | 'high' | 'critical',
  type: string,
  message: string,
  ipAddress: string
) {
  db.prepare(`
    INSERT INTO security_alerts (id, timestamp, severity, type, message, ip_address, resolved)
    VALUES (?, ?, ?, ?, ?, ?, 0)
  `).run(`alert-${crypto.randomUUID()}`, new Date().toISOString(), severity, type, message, ipAddress);
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0].trim();
  return req.socket.remoteAddress || '127.0.0.1';
}

function autoVerifyEligibleCitizenRow(voter: Record<string, any> | undefined): Record<string, any> | undefined {
  if (!voter || voter.is_demo_account) return voter;
  if (voter.verification_status === 'pending' && voter.document_status !== 'mismatch_flagged') {
    const age = calculateAgeYears(String(voter.dob || ''));
    if (age !== null && age >= 18) {
      db.prepare(
        `UPDATE voters
         SET verification_status = 'verified',
             is_registered_for_election = 1,
             constituency_verified = 1
         WHERE id = ?`
      ).run(voter.id);
      return db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    }
  }
  return voter;
}

function attachOptionalAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const session = db
        .prepare('SELECT * FROM sessions WHERE token = ? AND expires_at > ?')
        .get(token, Date.now()) as Record<string, any> | undefined;
      if (session) {
        const rawVoter = db.prepare('SELECT * FROM voters WHERE id = ?').get(session.voter_id) as Record<string, any> | undefined;
        const voter = autoVerifyEligibleCitizenRow(rawVoter);
        if (voter) {
          req.auth = {
            token,
            voterId: voter.id,
            role: voter.role,
            voter
          };
        }
      }
    }
  }
  next();
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.auth) {
    res.status(401).json({ success: false, message: 'Authentication required. Please log in.' });
    return;
  }
  next();
}

function requireOfficerOrAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.auth) {
    res.status(401).json({ success: false, message: 'Authentication required.' });
    return;
  }
  const allowed = ['admin', 'verification_officer', 'system_admin'];
  if (!allowed.includes(req.auth.role)) {
    res.status(403).json({ success: false, message: 'Role-based access denied: Election Officer or Admin role required.' });
    return;
  }
  next();
}

function normalizeConstituencyName(name: string): string {
  return name.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '').trim();
}

const CITIZEN_ELIGIBLE_TYPES = new Set([
  'Lok Sabha',
  'Vidhan Sabha',
  'Gram Panchayat',
  'Panchayat Samiti',
  'Zila Panchayat',
  'Municipal Corporation',
  'Municipal Council',
  'Nagar Panchayat',
  'Panchayat'
]);

const CITIZEN_INELIGIBLE_TYPES = new Set([
  'Presidential',
  'Rajya Sabha',
  'Vidhan Parishad'
]);

function evaluateEligibility(voter: Record<string, any>, election: Record<string, any>) {
  const reasons: string[] = [];
  const now = Date.now();
  const startMs = new Date(election.start_date).getTime();
  const endMs = new Date(election.end_date).getTime();

  const verificationOk = voter.verification_status === 'verified' && Boolean(voter.is_registered_for_election);
  if (!verificationOk) {
    reasons.push(`Account verification status is "${voter.verification_status}". Officer verification is required before voting.`);
  }

  const isElectionVerified =
    election.verification_state === 'verified' ||
    (Boolean(election.is_demo) && election.verification_state === 'demo');
  if (!isElectionVerified) {
    reasons.push('Election record has not been verified by an authorized election administrator.');
  }

  const statusActive = election.status === 'active';
  if (!statusActive) {
    reasons.push(`Election status is "${election.status}" (voting requires "active" status).`);
  }

  const withinWindow = !Number.isNaN(startMs) && !Number.isNaN(endMs) && now >= startMs && now <= endMs;
  if (!withinWindow) {
    reasons.push('Current server time is outside the configured election voting window.');
  }

  const exactConstituencyMatch =
    (voter.constituency_id && election.constituency_id && voter.constituency_id === election.constituency_id) ||
    normalizeConstituencyName(voter.constituency || '') === normalizeConstituencyName(election.constituency || '');

  const isIndirectIneligible = CITIZEN_INELIGIBLE_TYPES.has(election.type);
  const isDirectCitizenTier = CITIZEN_ELIGIBLE_TYPES.has(election.type);

  if (isIndirectIneligible) {
    if (election.type === 'Presidential') {
      reasons.push(
        'Not eligible: Presidential Election is an indirect election restricted to the Electoral College of Elected MPs and MLAs (Article 54).'
      );
    } else if (election.type === 'Rajya Sabha') {
      reasons.push(
        'Not eligible: Rajya Sabha (Council of States) members are elected indirectly by Elected State Legislative Assembly MLAs (Article 80(4)).'
      );
    } else {
      reasons.push(
        "Not eligible: Vidhan Parishad (Legislative Council) voting is restricted to special Graduates' and Teachers' electoral rolls (Article 171(3))."
      );
    }
  } else if (!isDirectCitizenTier && !exactConstituencyMatch) {
    reasons.push(
      `Constituency mismatch: Your registered roll is ${voter.constituency} (${voter.district || ''}, ${voter.state || 'India'}), which does not cover ${election.constituency} (${election.state || 'India'}).`
    );
  }

  const constituencyMatch = !isIndirectIneligible && (isDirectCitizenTier || exactConstituencyMatch);

  const nullifier = generateNullifierHash(voter.epic_number, election.id);
  const spent = db
    .prepare('SELECT 1 FROM used_nullifiers WHERE election_id = ? AND nullifier_hash = ?')
    .get(election.id, nullifier);
  const votedList: string[] = JSON.parse(voter.has_voted_elections_json || '[]');
  const alreadyVoted = Boolean(spent) || votedList.includes(election.id);
  if (alreadyVoted) {
    reasons.push('Duplicate ballot blocked: A ballot has already been accepted for your nullifier in this election.');
  }

  const latestFace = db
    .prepare(
      `SELECT * FROM face_verifications
       WHERE voter_id = ? AND (election_id = ? OR election_id IS NULL OR purpose = 'manual_review_request')
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(voter.id, election.id) as Record<string, any> | undefined;

  const facePassedRecently =
    Boolean(
      latestFace &&
        ((latestFace.outcome === 'passed' && Date.now() - new Date(latestFace.created_at).getTime() < 15 * 60 * 1000) ||
          latestFace.review_decision === 'approved')
    ) || voter.face_review_status === 'manual_approved';

  return {
    eligible: reasons.length === 0,
    reasons,
    constituencyMatch,
    withinWindow,
    alreadyVoted,
    verificationOk,
    mobileVerified: Boolean(voter.mobile_verified),
    emailVerified: Boolean(voter.email_verified),
    faceEnrolled: Boolean(voter.face_enrolled),
    facePassedRecently,
    faceVerificationId: facePassedRecently ? latestFace?.id || null : null,
    isDemoElection: Boolean(election.is_demo),
    isDemoAccount: Boolean(voter.is_demo_account)
  };
}

export function createApiRouter() {
  const router = express.Router();
  router.use(express.json({ limit: '4mb' }));
  router.use(attachOptionalAuth);

  // ============================================================
  // 1. BOOTSTRAP & PUBLIC / AUTH STATE
  // ============================================================
  router.get('/bootstrap', (req, res) => {
    syncElectionConfirmedVoteCounts();
    const ledgerStats = computeBlockchainLedgerStats();
    const electionsRows = db.prepare('SELECT * FROM elections ORDER BY updated_at DESC').all() as Record<string, any>[];
    const constituencyRows = db.prepare('SELECT * FROM constituencies ORDER BY name ASC').all() as Record<string, any>[];
    const blocks = getBlocksWithTransactions();
    const integrity = checkBlockchainIntegrity();
    const alertRows = db.prepare('SELECT * FROM security_alerts ORDER BY timestamp DESC LIMIT 100').all() as Record<string, any>[];
    const auditRows = db.prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 100').all() as Record<string, any>[];
    const tallyRows = db.prepare('SELECT election_id, candidate_id, vote_count FROM anonymous_ballot_tallies').all() as Record<string, any>[];

    const talliesByElection: Record<string, Record<string, number>> = {};
    for (const r of tallyRows) {
      if (!talliesByElection[r.election_id]) talliesByElection[r.election_id] = {};
      talliesByElection[r.election_id][r.candidate_id] = Number(r.vote_count);
    }

    res.json({
      success: true,
      currentUser: req.auth ? formatVoterRow(req.auth.voter) : null,
      elections: electionsRows.map(r => formatElectionRow(r, ledgerStats)),
      constituencies: constituencyRows.map(c => ({
        id: c.id,
        officialCode: c.official_code,
        name: c.name,
        district: c.district,
        state: c.state,
        sourceReference: c.source_reference,
        verificationStatus: c.verification_status,
        updatedAt: c.updated_at
      })),
      blocks,
      integrity,
      talliesByElection,
      ledgerStats,
      alerts: alertRows.map(a => ({
        id: a.id,
        timestamp: a.timestamp,
        severity: a.severity,
        type: a.type,
        message: a.message,
        ipAddress: a.ip_address,
        resolved: Boolean(a.resolved)
      })),
      auditLogs: auditRows.map(l => ({
        id: l.id,
        timestamp: l.timestamp,
        action: l.action,
        performedBy: l.performed_by,
        details: l.details,
        txHash: l.tx_hash || undefined
      })),
      providerStatus: getProviderStatus()
    });
  });

  router.get('/providers/status', (_req, res) => {
    res.json({ success: true, ...getProviderStatus() });
  });

  // ============================================================
  // 2. VOTER REGISTRATION (WITH GENDER, FLEXIBLE EPIC, CONSENT)
  // ============================================================
  router.post('/auth/register', async (req, res) => {
    try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`register:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({
        success: false,
        message: `Too many registration requests. Please retry in ${rate.retryAfterSec}s.`
      });
      return;
    }

    const {
      fullName,
      dob,
      gender,
      epicNumber,
      state,
      district,
      constituencyId,
      constituency,
      mobile,
      email,
      password,
      consentGiven
    } = req.body || {};

    if (!fullName || String(fullName).trim().length < 3) {
      res.status(400).json({ success: false, message: 'Full legal name must be at least 3 characters.' });
      return;
    }

    const validGenders = ['Male', 'Female', 'Other', 'Prefer not to say'];
    const safeGender = validGenders.includes(gender) ? gender : 'Prefer not to say';

    const epicValidation = validateVoterIdFormat(String(epicNumber || ''));
    if (!epicValidation.valid) {
      res.status(400).json({ success: false, message: epicValidation.reason });
      return;
    }

    const age = calculateAgeYears(String(dob || ''));
    if (age === null) {
      res.status(400).json({ success: false, message: 'A valid date of birth is required.' });
      return;
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ success: false, message: 'A valid email address is required.' });
      return;
    }

    const cleanMobile = String(mobile || '').trim();
    if (cleanMobile.replace(/\D/g, '').length < 10) {
      res.status(400).json({ success: false, message: 'A valid mobile number (at least 10 digits) is required.' });
      return;
    }

    if (!password || String(password).length < 6) {
      res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
      return;
    }

    if (!consentGiven) {
      res.status(400).json({
        success: false,
        message: 'Informed consent for identity verification and data processing is required.'
      });
      return;
    }

    // Duplicate check using protected reference & normalized EPIC/email
    const protectedRef = generateProtectedVoterRef(epicValidation.normalized);
    const existing = db
      .prepare('SELECT id FROM voters WHERE epic_number = ? OR voter_id_protected_ref = ? OR LOWER(email) = ?')
      .get(epicValidation.normalized, protectedRef, cleanEmail);
    if (existing) {
      res.status(409).json({
        success: false,
        message: 'A voter record with this Voter ID or email address already exists.'
      });
      return;
    }

    if (req.body?.indianCitizenConfirmed === false) {
      res.status(403).json({
        success: false,
        message: 'Only citizens of India (18+ years) are eligible to register and vote on ElectraChain.'
      });
      return;
    }

    // Resolve constituency record
    const constRow = (constituencyId
      ? db.prepare('SELECT * FROM constituencies WHERE id = ?').get(constituencyId)
      : db.prepare('SELECT * FROM constituencies WHERE name = ?').get(constituency)) as Record<string, any> | undefined;

    const resolvedConstId = constRow?.id || constituencyId || 'const-42';
    const resolvedConstName = constRow?.name || constituency || 'Mumbai South (Lok Sabha)';
    const resolvedState = String(state || constRow?.state || 'Maharashtra').trim();
    const resolvedDistrict = String(district || constRow?.district || 'Mumbai City').trim();

    // Eligible adults (18+) with valid Voter ID format are marked verified on the roll; underage citizens (< 18) remain ineligible.
    const status = age < 18 ? 'ineligible' : 'verified';
    const isEligibleAdult = age >= 18 ? 1 : 0;
    const voterId = `voter-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();

    db.prepare(`
      INSERT INTO voters (
        id, epic_number, voter_id_protected_ref, full_name, gender, email, mobile, dob,
        state, district, constituency_id, constituency, constituency_verified,
        verification_status, is_registered_for_election, has_voted_elections_json,
        registered_at, role, password_hash, failed_login_attempts,
        mobile_verified, email_verified, consent_given, consent_timestamp,
        document_status, face_enrolled, face_review_status, is_demo_account
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, 'voter', ?, 0, 0, 0, 1, ?, 'not_submitted', 0, 'not_started', 0)
    `).run(
      voterId,
      epicValidation.normalized,
      protectedRef,
      String(fullName).trim(),
      safeGender,
      cleanEmail,
      cleanMobile,
      String(dob),
      resolvedState,
      resolvedDistrict,
      resolvedConstId,
      resolvedConstName,
      isEligibleAdult,
      status,
      isEligibleAdult,
      nowIso,
      hashPassword(String(password)),
      nowIso
    );

    // Ensure an active verified election exists for this voter's selected constituency
    try {
      ensureActiveElectionForConstituency({
        id: resolvedConstId,
        name: resolvedConstName,
        district: resolvedDistrict,
        state: resolvedState
      });
    } catch (elecErr) {
      console.warn('Non-fatal ensureActiveElectionForConstituency error:', elecErr);
    }

    // Issue server session token so voter can immediately upload Voter ID & verify mobile/email
    const sessionToken = generateSessionToken();
    const now = Date.now();
    db.prepare('INSERT INTO sessions (token, voter_id, role, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(
      sessionToken,
      voterId,
      'voter',
      now,
      now + 12 * 60 * 60 * 1000
    );

    addAuditLog(
      'VOTER_REGISTRATION',
      epicValidation.normalized,
      `New voter registered (${resolvedConstName}). Electoral roll status: ${status.toUpperCase()}.`
    );

    // Attempt real registration acknowledgement notifications without blocking registration success
    const smsRes = await sendRealSms({
      voterId,
      toMobile: cleanMobile,
      body: `ElectraChain: Registration ${status === 'verified' ? 'verified' : 'recorded'} for ${resolvedConstName}. Verify your mobile/email & live face in the portal to vote.`,
      triggerType: 'registration_completed',
      safeSummary: 'Registration acknowledgement SMS'
    }).catch(err => ({
      delivered: false,
      providerConfigured: false,
      provider: 'Twilio SMS API',
      notificationId: '',
      status: 'failed' as const,
      failureMessage: err instanceof Error ? err.message : 'SMS notification skipped'
    }));
    const emailRes = await sendRealEmail({
      voterId,
      toEmail: cleanEmail,
      subject:
        status === 'verified'
          ? 'ElectraChain — Voter Registration Verified'
          : 'ElectraChain — Voter Registration Recorded (Ineligible)',
      text: `Hello ${String(fullName).trim()},\n\nYour ElectraChain voter registration has been recorded with electoral roll status: ${status.toUpperCase()}.\nVoter ID / EPIC: ${epicValidation.normalized}\nConstituency: ${resolvedConstName} (${resolvedDistrict}, ${resolvedState})\n\nNext steps before voting:\n1. Confirm your email/mobile verification in your Dashboard.\n2. Enroll your live face reference.\n3. Enter the Voting Booth when polls are active.`,
      triggerType: 'registration_completed',
      safeSummary: 'Registration acknowledgement email'
    }).catch(err => ({
      delivered: false,
      providerConfigured: false,
      provider: 'SMTP (Nodemailer)',
      notificationId: '',
      status: 'failed' as const,
      failureMessage: err instanceof Error ? err.message : 'Email notification skipped'
    }));

    const createdRow = db.prepare('SELECT * FROM voters WHERE id = ?').get(voterId) as Record<string, any>;

    res.status(201).json({
      success: true,
      message:
        status === 'ineligible'
          ? 'Registration recorded, but voter is ineligible due to minimum age requirement (18+).'
          : 'Registration verified and added to the electoral roll! Complete email/mobile verification and live face enrollment in your Dashboard.',
      token: sessionToken,
      voter: formatVoterRow(createdRow),
      notifications: { sms: smsRes, email: emailRes }
    });
    } catch (err) {
      console.error('Voter registration error:', err);
      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          message: err instanceof Error && err.message ? err.message : 'Server error while recording voter registration.'
        });
      }
    }
  });

  // ============================================================
  // 3. LOGIN, DEMO SWITCHER & LOGOUT
  // ============================================================
  router.post('/auth/login', (req, res) => {
    const { identifier, password } = req.body || {};
    const cleanId = String(identifier || '').trim();
    const ip = getClientIp(req);

    if (!cleanId || !password) {
      res.status(400).json({ success: false, message: 'Voter ID/Email and password are required.' });
      return;
    }

    const voter = db
      .prepare('SELECT * FROM voters WHERE UPPER(epic_number) = UPPER(?) OR LOWER(email) = LOWER(?)')
      .get(cleanId, cleanId) as Record<string, any> | undefined;

    if (!voter) {
      addSecurityAlert('medium', 'UNAUTHORIZED_ACCESS', `Failed login attempt for unknown identifier "${cleanId}"`, ip);
      res.status(401).json({ success: false, message: 'Invalid Voter ID / Email or password.' });
      return;
    }

    const now = Date.now();
    if (voter.locked_until && Number(voter.locked_until) > now) {
      const waitMin = Math.ceil((Number(voter.locked_until) - now) / 60000);
      res.status(423).json({
        success: false,
        message: `Account temporarily locked after repeated failed attempts. Retry in ${waitMin} minute(s).`
      });
      return;
    }

    // Check password (for admin account, also allow configured ADMIN_PASSCODE or claimed passcode hash)
    let valid = verifyPassword(String(password), voter.password_hash);
    if (!valid && voter.role === 'admin') {
      const envAdminPass = process.env.ADMIN_PASSCODE?.trim();
      if (envAdminPass && String(password) === envAdminPass) {
        valid = true;
      } else {
        const claimed = db.prepare('SELECT value FROM app_config WHERE key = ?').get('admin_passcode_hash') as
          | { value?: string }
          | undefined;
        if (claimed?.value && verifyPassword(String(password), claimed.value)) {
          valid = true;
        }
      }
    }

    if (!valid) {
      const attempts = Number(voter.failed_login_attempts || 0) + 1;
      const MAX_ATTEMPTS = 3;
      const remaining = Math.max(0, MAX_ATTEMPTS - attempts);
      const lockedUntil = attempts >= MAX_ATTEMPTS ? now + 5 * 60 * 1000 : null;

      db.prepare('UPDATE voters SET failed_login_attempts = ?, locked_until = ? WHERE id = ?').run(
        attempts,
        lockedUntil,
        voter.id
      );

      if (lockedUntil) {
        addSecurityAlert(
          'high',
          'FAILED_LOGINS',
          `Brute-force protection: Account ${voter.epic_number} locked for 5 minutes after ${MAX_ATTEMPTS} failed login attempts.`,
          ip
        );
      }

      res.status(401).json({
        success: false,
        message:
          remaining > 0
            ? `Incorrect password. ${remaining} attempt(s) remaining before security lockout.`
            : 'Incorrect password. Account locked for 5 minutes.',
        attemptsRemaining: remaining
      });
      return;
    }

    db.prepare('UPDATE voters SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(voter.id);

    const token = generateSessionToken();
    db.prepare('INSERT INTO sessions (token, voter_id, role, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(
      token,
      voter.id,
      voter.role,
      now,
      now + 12 * 60 * 60 * 1000
    );

    addAuditLog('USER_LOGIN', voter.epic_number, `Authenticated via server session (Role: ${voter.role})`);

    const rawFreshVoter = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    const freshVoter = autoVerifyEligibleCitizenRow(rawFreshVoter) || rawFreshVoter;
    res.json({
      success: true,
      message: 'Login successful.',
      token,
      user: formatVoterRow(freshVoter)
    });
  });

  router.post('/auth/demo-switch', (_req, res) => {
    res.status(410).json({
      success: false,
      message: 'Demo persona switching is disabled. Please log in with your registered Voter ID credentials.'
    });
  });

  // Shared helper for unauthenticated OTP Login & Forgot Password challenges
  const findVoterByIdentifier = (raw: string) => {
    const clean = String(raw || '').trim();
    if (!clean) return undefined;
    return db
      .prepare('SELECT * FROM voters WHERE UPPER(epic_number) = UPPER(?) OR LOWER(email) = LOWER(?)')
      .get(clean, clean) as Record<string, any> | undefined;
  };

  const dispatchAccountOtp = async (params: {
    req: Request;
    res: Response;
    purpose: 'login_otp' | 'password_reset';
    ratePrefix: string;
  }) => {
    const { req, res, purpose, ratePrefix } = params;
    const { identifier, channel } = req.body || {};
    const targetChannel: 'email' | 'sms' = channel === 'sms' ? 'sms' : 'email';
    const ip = getClientIp(req);
    const providerCaps = getProviderStatus();
    const policy = getOtpPolicy();

    // Global IP rate limit to prevent SMS/email pumping
    const ipRate = checkRateLimit(`${ratePrefix}_ip:${ip}`, policy.isProduction ? 12 : 8, policy.rateLimitWindowMs);
    if (!ipRate.allowed) {
      res.status(429).json({
        success: false,
        cooldownRemainingSec: ipRate.retryAfterSec,
        message: `Too many OTP requests. Please retry in ${ipRate.retryAfterSec}s.`
      });
      return;
    }

    if (targetChannel === 'email' && !providerCaps.email.configured) {
      releaseRateLimitSlot(`${ratePrefix}_ip:${ip}`, ipRate.recordedAt);
      res.status(503).json({
        success: false,
        message: 'Email OTP provider is not configured on the server.'
      });
      return;
    }
    if (targetChannel === 'sms' && !providerCaps.sms.configured) {
      releaseRateLimitSlot(`${ratePrefix}_ip:${ip}`, ipRate.recordedAt);
      res.status(503).json({
        success: false,
        emailFallbackAvailable: providerCaps.email.configured,
        message: 'SMS gateway is unavailable on the server. Switch to Email OTP instead.'
      });
      return;
    }

    const voter = findVoterByIdentifier(String(identifier || ''));
    if (!voter) {
      res.status(404).json({
        success: false,
        message: 'No registered account found with that Voter ID / EPIC or Email.'
      });
      return;
    }

    const hasValidEmail = Boolean(voter.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(voter.email).trim()));
    const hasValidMobile = Boolean(voter.mobile && String(voter.mobile).replace(/\D/g, '').length >= 10);
    if (targetChannel === 'email' && !hasValidEmail) {
      res.status(400).json({ success: false, message: 'No valid email address is registered for this account.' });
      return;
    }
    if (targetChannel === 'sms' && !hasValidMobile) {
      res.status(400).json({ success: false, message: 'No valid mobile number is registered for this account.' });
      return;
    }

    // Cooldown since last accepted dispatch for this voter & purpose
    const recent = db
      .prepare(
        `SELECT created_at FROM otp_challenges
         WHERE voter_id = ? AND purpose = ? AND delivery_status IN ('sent', 'delivered', 'queued')
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(voter.id, purpose) as { created_at?: number } | undefined;

    if (recent?.created_at && Date.now() - recent.created_at < policy.cooldownSec * 1000) {
      const waitSec = Math.ceil((policy.cooldownSec * 1000 - (Date.now() - recent.created_at)) / 1000);
      res.status(429).json({
        success: false,
        cooldownRemainingSec: waitSec,
        message: `Please wait ${waitSec}s before requesting another OTP.`
      });
      return;
    }

    const acctRateKey = `${ratePrefix}:${voter.id}`;
    const acctRate = checkRateLimit(acctRateKey, policy.rateLimitMax, policy.rateLimitWindowMs);
    if (!acctRate.allowed) {
      res.status(429).json({
        success: false,
        cooldownRemainingSec: acctRate.retryAfterSec,
        message: `OTP request limit reached. Please retry in ${acctRate.retryAfterSec}s.`
      });
      return;
    }

    const challengeId = `${purpose === 'login_otp' ? 'lotp' : 'rst'}-${crypto.randomUUID()}`;
    const otp = generateSecureOtp();
    const otpHash = hashOtp(challengeId, otp);
    const now = Date.now();
    const expiresAt = now + policy.expirySec * 1000;

    db.prepare(
      'UPDATE otp_challenges SET consumed_at = ? WHERE voter_id = ? AND purpose = ? AND consumed_at IS NULL'
    ).run(now, voter.id, purpose);

    const destMasked = targetChannel === 'email' ? maskEmail(voter.email) : maskMobile(voter.mobile);
    const label = purpose === 'login_otp' ? 'Login' : 'Password Reset';
    const delivery =
      targetChannel === 'email'
        ? await sendRealEmail({
            voterId: voter.id,
            toEmail: voter.email,
            subject: `ElectraChain — ${label} Verification OTP`,
            text: `Hello ${voter.full_name},\n\nYour single-use ElectraChain ${label} OTP is: ${otp}\n\nThis code expires in 5 minutes. If you did not request this, please ignore this email.`,
            triggerType: purpose,
            safeSummary: `${label} Email OTP dispatched to ${destMasked} (code redacted)`
          })
        : await sendRealSms({
            voterId: voter.id,
            toMobile: voter.mobile,
            otpCode: otp,
            body: `ElectraChain ${label} OTP: ${otp}. Valid for 5 minutes. Do not share this code.`,
            triggerType: purpose,
            safeSummary: `${label} SMS OTP dispatched to ${destMasked} (code redacted)`
          });

    db.prepare(`
      INSERT INTO otp_challenges (
        challenge_id, voter_id, election_id, session_token, purpose, channel,
        otp_hash, expires_at, attempts, max_attempts, delivery_status, provider_message_id, consumed_at, created_at
      ) VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
    `).run(
      challengeId,
      voter.id,
      purpose,
      targetChannel,
      otpHash,
      expiresAt,
      policy.maxVerifyAttempts,
      delivery.status,
      delivery.providerMessageId || null,
      delivery.delivered ? null : now,
      now
    );

    if (!delivery.delivered) {
      if (!policy.isProduction || !delivery.providerConfigured) {
        releaseRateLimitSlot(acctRateKey, acctRate.recordedAt);
      }
      res.status(delivery.providerConfigured ? 502 : 503).json({
        success: false,
        provider: delivery.provider,
        destinationMasked: destMasked,
        message: delivery.failureMessage || `Unable to deliver ${label} OTP.`
      });
      return;
    }

    res.json({
      success: true,
      challengeId,
      expiresAt,
      cooldownSeconds: policy.cooldownSec,
      channel: targetChannel,
      provider: delivery.provider,
      destinationMasked: destMasked,
      message: `${label} OTP sent successfully to ${destMasked} via ${delivery.provider}. Expires in 5 minutes.`
    });
  };

  router.post('/auth/login/otp/send', async (req, res) => {
    await dispatchAccountOtp({ req, res, purpose: 'login_otp', ratePrefix: 'login_otp' });
  });

  router.post('/auth/login/otp/verify', (req, res) => {
    const { challengeId, otp } = req.body || {};
    const ip = getClientIp(req);
    const challenge = db
      .prepare(`SELECT * FROM otp_challenges WHERE challenge_id = ? AND purpose = 'login_otp'`)
      .get(String(challengeId || '')) as Record<string, any> | undefined;

    if (!challenge) {
      res.status(400).json({ success: false, message: 'Login OTP challenge not found. Request a new code.' });
      return;
    }
    if (challenge.consumed_at) {
      res.status(400).json({ success: false, message: 'This OTP has already been used or invalidated.' });
      return;
    }
    if (Date.now() > Number(challenge.expires_at)) {
      res.status(400).json({ success: false, message: 'OTP expired (5-minute limit). Request a new code.' });
      return;
    }
    if (Number(challenge.attempts) >= Number(challenge.max_attempts)) {
      res.status(429).json({ success: false, message: 'Maximum OTP attempts exceeded. Request a new code.' });
      return;
    }

    const ok = verifyOtpHash(challenge.challenge_id, String(otp || ''), challenge.otp_hash);
    if (!ok) {
      const next = Number(challenge.attempts) + 1;
      db.prepare('UPDATE otp_challenges SET attempts = ? WHERE challenge_id = ?').run(next, challenge.challenge_id);
      if (next >= Number(challenge.max_attempts)) {
        addSecurityAlert('high', 'OTP_ABUSE', `Repeated invalid login OTP attempts for voter ${challenge.voter_id}.`, ip);
      }
      res.status(400).json({
        success: false,
        message: `Incorrect OTP. ${Math.max(0, Number(challenge.max_attempts) - next)} attempt(s) remaining.`
      });
      return;
    }

    const consume = db
      .prepare('UPDATE otp_challenges SET consumed_at = ? WHERE challenge_id = ? AND consumed_at IS NULL')
      .run(Date.now(), challenge.challenge_id);
    if (consume.changes !== 1) {
      res.status(400).json({ success: false, message: 'OTP already used.' });
      return;
    }

    const voter = db.prepare('SELECT * FROM voters WHERE id = ?').get(challenge.voter_id) as Record<string, any> | undefined;
    if (!voter) {
      res.status(404).json({ success: false, message: 'Account not found.' });
      return;
    }

    const now = Date.now();
    const nowIso = new Date().toISOString();
    if (challenge.channel === 'email' && !voter.email_verified) {
      db.prepare('UPDATE voters SET email_verified = 1, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?').run(nowIso, voter.id);
    }
    if (challenge.channel === 'sms' && !voter.mobile_verified) {
      db.prepare('UPDATE voters SET mobile_verified = 1, mobile_verified_at = COALESCE(mobile_verified_at, ?) WHERE id = ?').run(nowIso, voter.id);
    }
    db.prepare('UPDATE voters SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(voter.id);

    const token = generateSessionToken();
    db.prepare('INSERT INTO sessions (token, voter_id, role, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(
      token,
      voter.id,
      voter.role,
      now,
      now + 12 * 60 * 60 * 1000
    );

    addAuditLog('USER_OTP_LOGIN', voter.epic_number, `Authenticated via single-use ${challenge.channel.toUpperCase()} OTP.`);
    const freshVoter = autoVerifyEligibleCitizenRow(
      db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>
    );
    res.json({
      success: true,
      message: 'OTP login successful.',
      token,
      user: formatVoterRow(freshVoter!)
    });
  });

  router.post('/auth/password/forgot/send', async (req, res) => {
    await dispatchAccountOtp({ req, res, purpose: 'password_reset', ratePrefix: 'pwd_reset' });
  });

  router.post('/auth/password/forgot/reset', (req, res) => {
    const { challengeId, otp, newPassword } = req.body || {};
    const ip = getClientIp(req);
    const pwd = String(newPassword || '');
    if (pwd.length < 8) {
      res.status(400).json({ success: false, message: 'New password must be at least 8 characters long.' });
      return;
    }

    const challenge = db
      .prepare(`SELECT * FROM otp_challenges WHERE challenge_id = ? AND purpose = 'password_reset'`)
      .get(String(challengeId || '')) as Record<string, any> | undefined;

    if (!challenge) {
      res.status(400).json({ success: false, message: 'Password reset challenge not found. Request a new code.' });
      return;
    }
    if (challenge.consumed_at) {
      res.status(400).json({ success: false, message: 'This reset code has already been used or invalidated.' });
      return;
    }
    if (Date.now() > Number(challenge.expires_at)) {
      res.status(400).json({ success: false, message: 'Reset OTP expired (5-minute limit). Request a new code.' });
      return;
    }
    if (Number(challenge.attempts) >= Number(challenge.max_attempts)) {
      res.status(429).json({ success: false, message: 'Maximum OTP attempts exceeded. Request a new code.' });
      return;
    }

    const ok = verifyOtpHash(challenge.challenge_id, String(otp || ''), challenge.otp_hash);
    if (!ok) {
      const next = Number(challenge.attempts) + 1;
      db.prepare('UPDATE otp_challenges SET attempts = ? WHERE challenge_id = ?').run(next, challenge.challenge_id);
      if (next >= Number(challenge.max_attempts)) {
        addSecurityAlert('high', 'OTP_ABUSE', `Repeated invalid password reset OTP attempts for voter ${challenge.voter_id}.`, ip);
      }
      res.status(400).json({
        success: false,
        message: `Incorrect reset OTP. ${Math.max(0, Number(challenge.max_attempts) - next)} attempt(s) remaining.`
      });
      return;
    }

    const consume = db
      .prepare('UPDATE otp_challenges SET consumed_at = ? WHERE challenge_id = ? AND consumed_at IS NULL')
      .run(Date.now(), challenge.challenge_id);
    if (consume.changes !== 1) {
      res.status(400).json({ success: false, message: 'Reset code already used.' });
      return;
    }

    const voter = db.prepare('SELECT * FROM voters WHERE id = ?').get(challenge.voter_id) as Record<string, any> | undefined;
    if (!voter) {
      res.status(404).json({ success: false, message: 'Account not found.' });
      return;
    }

    const nextHash = hashPassword(pwd);
    db.prepare('UPDATE voters SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(
      nextHash,
      voter.id
    );
    // Revoke all existing sessions for security after a password reset
    db.prepare('DELETE FROM sessions WHERE voter_id = ?').run(voter.id);
    db.prepare('DELETE FROM voting_auth_grants WHERE voter_id = ?').run(voter.id);

    addAuditLog('PASSWORD_RESET_OTP', voter.epic_number, `Password reset verified via ${challenge.channel.toUpperCase()} OTP; prior sessions revoked.`);
    res.json({
      success: true,
      message: 'Password updated successfully. You can now sign in with your new password.'
    });
  });

  router.post('/auth/logout', requireAuth, (req, res) => {
    const token = req.auth!.token;
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    // Invalidate any pending session-bound OTP challenges
    db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE session_token = ? AND consumed_at IS NULL').run(
      Date.now(),
      token
    );
    res.json({ success: true, message: 'Logged out and session invalidated.' });
  });

  // ============================================================
  // 4. CONTACT VERIFICATION (REAL SMS & EMAIL OTP)
  // ============================================================
  router.post('/auth/contact/send-otp', requireAuth, async (req, res) => {
    const { channel, deliverViaEmail } = req.body || {};
    if (channel !== 'mobile' && channel !== 'email') {
      res.status(400).json({ success: false, message: 'Channel must be "mobile" or "email".' });
      return;
    }

    const voter = req.auth!.voter;
    const purpose = channel === 'mobile' ? 'mobile_verify' : 'email_verify';
    const sendAsEmail = channel === 'email' || Boolean(deliverViaEmail);
    const hasValidEmail = Boolean(voter.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(voter.email).trim()));
    const hasValidMobile = Boolean(voter.mobile && String(voter.mobile).replace(/\D/g, '').length >= 10);

    if (sendAsEmail && !hasValidEmail) {
      res.status(400).json({ success: false, message: 'No valid email address is registered on your profile.' });
      return;
    }
    if (!sendAsEmail && !hasValidMobile) {
      res.status(400).json({ success: false, message: 'No valid mobile number is registered on your profile.' });
      return;
    }

    const providerCaps = getProviderStatus();
    const policy = getOtpPolicy();
    const destMasked = sendAsEmail ? maskEmail(voter.email) : maskMobile(voter.mobile);

    // Preflight: check provider readiness BEFORE consuming rate-limit quota
    if (sendAsEmail && !providerCaps.email.configured) {
      res.status(503).json({
        success: false,
        providerConfigured: false,
        provider: providerCaps.email.provider,
        deliveryStatus: 'unavailable',
        failureCode: 'PROVIDER_NOT_CONFIGURED',
        destinationMasked: destMasked,
        emailFallbackAvailable: false,
        providerStatus: providerCaps,
        delivery: {
          email: {
            status: 'unavailable',
            provider: providerCaps.email.provider,
            destinationMasked: hasValidEmail ? maskEmail(voter.email) : '',
            message: 'Email gateway not configured (GMAIL_USER + GMAIL_APP_PASSWORD or SMTP / Resend).'
          },
          sms: {
            status: providerCaps.sms.configured ? 'not_requested' : 'unavailable',
            provider: providerCaps.sms.provider,
            destinationMasked: hasValidMobile ? maskMobile(voter.mobile) : '',
            message: providerCaps.sms.configured ? 'SMS channel not requested' : 'SMS unavailable — gateway not configured'
          }
        },
        message:
          'Email gateway not configured. Configure GMAIL_USER + GMAIL_APP_PASSWORD (or SMTP / Resend) in backend secrets or Admin Portal → Notifications & Gateways.'
      });
      return;
    }

    if (!sendAsEmail && !providerCaps.sms.configured) {
      res.status(503).json({
        success: false,
        providerConfigured: false,
        provider: providerCaps.sms.provider,
        deliveryStatus: 'unavailable',
        failureCode: 'PROVIDER_NOT_CONFIGURED',
        destinationMasked: destMasked,
        emailFallbackAvailable: Boolean(providerCaps.email.configured && hasValidEmail),
        providerStatus: providerCaps,
        delivery: {
          sms: {
            status: 'unavailable',
            provider: providerCaps.sms.provider,
            destinationMasked: hasValidMobile ? maskMobile(voter.mobile) : '',
            message: 'SMS unavailable — configure Fast2SMS, MSG91, or Twilio.'
          },
          email: {
            status: providerCaps.email.configured ? 'not_requested' : 'unavailable',
            provider: providerCaps.email.provider,
            destinationMasked: hasValidEmail ? maskEmail(voter.email) : '',
            message: providerCaps.email.configured ? 'Ready for verified email OTP fallback' : 'Email unavailable — provider not configured'
          }
        },
        message:
          'SMS unavailable: no SMS gateway is configured. Use verified email OTP fallback or configure FAST2SMS_API_KEY / MSG91 / Twilio.'
      });
      return;
    }

    // Enforce cooldown since the last accepted OTP dispatch
    const recent = db
      .prepare(
        `SELECT created_at FROM otp_challenges
         WHERE voter_id = ? AND purpose = ? AND delivery_status IN ('sent', 'delivered', 'queued')
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(voter.id, purpose) as { created_at?: number } | undefined;

    if (recent?.created_at && Date.now() - recent.created_at < policy.cooldownSec * 1000) {
      const waitSec = Math.ceil((policy.cooldownSec * 1000 - (Date.now() - recent.created_at)) / 1000);
      res.status(429).json({
        success: false,
        cooldownRemainingSec: waitSec,
        providerStatus: providerCaps,
        message: `Please wait ${waitSec}s before requesting another verification code.`
      });
      return;
    }

    const rateKey = `contact_otp:${voter.id}:${channel}`;
    const rate = checkRateLimit(rateKey, policy.rateLimitMax, policy.rateLimitWindowMs);
    if (!rate.allowed) {
      res.status(429).json({
        success: false,
        cooldownRemainingSec: rate.retryAfterSec,
        providerStatus: providerCaps,
        message: `OTP request limit reached. Retry in ${rate.retryAfterSec}s.`
      });
      return;
    }

    const challengeId = `otp-${crypto.randomUUID()}`;
    const otp = generateSecureOtp();
    const otpHash = hashOtp(challengeId, otp);
    const now = Date.now();
    const expiresAt = now + policy.expirySec * 1000;

    // Invalidate prior unconsumed challenges for same purpose
    db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE voter_id = ? AND purpose = ? AND consumed_at IS NULL').run(
      now,
      voter.id,
      purpose
    );

    const delivery = sendAsEmail
      ? await sendRealEmail({
          voterId: voter.id,
          toEmail: voter.email,
          subject:
            channel === 'mobile'
              ? 'ElectraChain — Mobile Verification Code (Email Fallback)'
              : 'ElectraChain — Email Verification Code',
          text:
            channel === 'mobile'
              ? `Hello ${voter.full_name},\n\nYour ElectraChain verification code for mobile ${maskMobile(voter.mobile)} is: ${otp}\n\nThis code expires in 5 minutes and is single-use. If you did not request this, ignore this email.`
              : `Hello ${voter.full_name},\n\nYour ElectraChain email verification code is: ${otp}\n\nThis code expires in 5 minutes and is single-use. If you did not request this, ignore this email.`,
          triggerType: channel === 'mobile' ? 'mobile_verification' : 'email_verification',
          safeSummary:
            channel === 'mobile'
              ? 'Mobile verification OTP sent via verified email fallback (code redacted)'
              : 'Email ownership verification OTP (code redacted)'
        })
      : await sendRealSms({
          voterId: voter.id,
          toMobile: voter.mobile,
          otpCode: otp,
          body: `ElectraChain Verification Code: ${otp}. Valid for 5 minutes. Do not share this code.`,
          triggerType: 'mobile_verification',
          safeSummary: 'Mobile ownership verification OTP (code redacted)'
        });

    db.prepare(`
      INSERT INTO otp_challenges (
        challenge_id, voter_id, election_id, session_token, purpose, channel,
        otp_hash, expires_at, attempts, max_attempts, delivery_status, provider_message_id, consumed_at, created_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
    `).run(
      challengeId,
      voter.id,
      req.auth!.token,
      purpose,
      sendAsEmail ? 'email' : 'mobile',
      otpHash,
      expiresAt,
      policy.maxVerifyAttempts,
      delivery.status,
      delivery.providerMessageId || null,
      delivery.delivered ? null : now,
      now
    );

    const channelDeliveryPayload = sendAsEmail
      ? {
          email: {
            status: delivery.delivered ? 'sent' : delivery.status,
            provider: delivery.provider,
            destinationMasked: destMasked,
            ...(delivery.delivered ? { message: `Delivered via ${delivery.provider}` } : { error: delivery.failureMessage })
          },
          sms: {
            status: providerCaps.sms.configured ? 'not_requested' : 'unavailable',
            provider: providerCaps.sms.provider,
            destinationMasked: hasValidMobile ? maskMobile(voter.mobile) : '',
            message: providerCaps.sms.configured ? 'SMS channel not requested' : 'SMS unavailable (not configured)'
          }
        }
      : {
          sms: {
            status: delivery.delivered ? 'sent' : delivery.status,
            provider: delivery.provider,
            destinationMasked: destMasked,
            ...(delivery.delivered ? { message: `Delivered via ${delivery.provider}` } : { error: delivery.failureMessage })
          },
          email: {
            status: providerCaps.email.configured ? 'not_requested' : 'unavailable',
            provider: providerCaps.email.provider,
            destinationMasked: hasValidEmail ? maskEmail(voter.email) : '',
            message: providerCaps.email.configured ? 'Email channel not requested' : 'Email unavailable (not configured)'
          }
        };

    if (!delivery.delivered) {
      if (!policy.isProduction || !delivery.providerConfigured) {
        releaseRateLimitSlot(rateKey, rate.recordedAt);
      }
      const httpStatus = delivery.providerConfigured ? 502 : 503;
      res.status(httpStatus).json({
        success: false,
        providerConfigured: delivery.providerConfigured,
        provider: delivery.provider,
        deliveryStatus: delivery.status,
        failureCode: delivery.failureCode,
        destinationMasked: destMasked,
        emailFallbackAvailable: !sendAsEmail && providerCaps.email.configured,
        providerStatus: providerCaps,
        delivery: channelDeliveryPayload,
        message:
          !sendAsEmail && !delivery.providerConfigured
            ? 'SMS unavailable: no SMS gateway is configured. Use verified email OTP fallback or configure Fast2SMS, MSG91, or Twilio.'
            : delivery.failureMessage || 'Verification OTP could not be delivered by the provider.'
      });
      return;
    }

    res.json({
      success: true,
      challengeId,
      expiresAt,
      cooldownSeconds: policy.cooldownSec,
      deliveryStatus: delivery.status,
      provider: delivery.provider,
      providerMessageId: delivery.providerMessageId,
      destinationMasked: destMasked,
      fallbackUsed: channel === 'mobile' && sendAsEmail ? 'email' : null,
      providerStatus: providerCaps,
      delivery: channelDeliveryPayload,
      message:
        channel === 'mobile' && sendAsEmail
          ? `OTP sent successfully to ${destMasked} via ${delivery.provider} (Email Fallback). Expires in 5 minutes.`
          : `OTP sent successfully via ${delivery.provider} to ${destMasked}. Expires in 5 minutes.`
    });
  });

  router.post('/auth/contact/verify', requireAuth, (req, res) => {
    const { challengeId, otp, channel } = req.body || {};
    const voter = req.auth!.voter;
    const purpose = channel === 'mobile' ? 'mobile_verify' : 'email_verify';

    const challenge = db
      .prepare('SELECT * FROM otp_challenges WHERE challenge_id = ? AND voter_id = ? AND purpose = ?')
      .get(String(challengeId || ''), voter.id, purpose) as Record<string, any> | undefined;

    if (!challenge) {
      res.status(400).json({ success: false, message: 'Verification challenge not found. Request a new code.' });
      return;
    }
    if (challenge.session_token && challenge.session_token !== req.auth!.token) {
      res.status(403).json({ success: false, message: 'OTP session mismatch. Request a fresh verification code.' });
      return;
    }
    if (challenge.consumed_at) {
      res.status(400).json({ success: false, message: 'This verification code has already been used or invalidated.' });
      return;
    }
    if (Date.now() > Number(challenge.expires_at)) {
      res.status(400).json({ success: false, message: 'Verification code has expired (5-minute limit). Please request a new code.' });
      return;
    }
    if (Number(challenge.attempts) >= Number(challenge.max_attempts)) {
      res.status(429).json({ success: false, message: 'Too many failed OTP attempts. Please request a new code.' });
      return;
    }

    const isValid = verifyOtpHash(challenge.challenge_id, String(otp || ''), challenge.otp_hash);
    if (!isValid) {
      const nextAttempts = Number(challenge.attempts) + 1;
      db.prepare('UPDATE otp_challenges SET attempts = ? WHERE challenge_id = ?').run(
        nextAttempts,
        challenge.challenge_id
      );
      res.status(400).json({
        success: false,
        message: `Incorrect verification code. ${Math.max(0, Number(challenge.max_attempts) - nextAttempts)} attempt(s) remaining.`
      });
      return;
    }

    const consumeRes = db
      .prepare('UPDATE otp_challenges SET consumed_at = ? WHERE challenge_id = ? AND consumed_at IS NULL')
      .run(Date.now(), challenge.challenge_id);
    if (consumeRes.changes !== 1) {
      res.status(400).json({ success: false, message: 'This verification code has already been used.' });
      return;
    }

    const nowIso = new Date().toISOString();
    if (channel === 'mobile') {
      db.prepare('UPDATE voters SET mobile_verified = 1, mobile_verified_at = ? WHERE id = ?').run(nowIso, voter.id);
      addAuditLog('MOBILE_VERIFIED', voter.epic_number, `Mobile ownership confirmed (${maskMobile(voter.mobile)})`);
    } else {
      db.prepare('UPDATE voters SET email_verified = 1, email_verified_at = ? WHERE id = ?').run(nowIso, voter.id);
      addAuditLog('EMAIL_VERIFIED', voter.epic_number, `Email ownership confirmed (${maskEmail(voter.email)})`);
    }

    const updated = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    res.json({
      success: true,
      message: `${channel === 'mobile' ? 'Mobile number' : 'Email address'} verified successfully.`,
      voter: formatVoterRow(updated)
    });
  });

  router.post('/auth/contact/request-offline-verify', requireAuth, (req, res) => {
    const { channel } = req.body || {};
    if (channel !== 'mobile' && channel !== 'email') {
      res.status(400).json({ success: false, message: 'Channel must be "mobile" or "email".' });
      return;
    }

    const voter = req.auth!.voter;
    const nowIso = new Date().toISOString();
    const requestId = `face-${crypto.randomUUID()}`;
    const contactLabel = channel === 'mobile' ? `Mobile (${maskMobile(voter.mobile)})` : `Email (${maskEmail(voter.email)})`;

    const officerRow = db
      .prepare("SELECT full_name, epic_number, email FROM voters WHERE role IN ('admin', 'verification_officer') LIMIT 1")
      .get() as { full_name?: string; epic_number?: string; email?: string } | undefined;
    const assignedOfficer = {
      name: officerRow?.full_name || 'Chief Election Commissioner Dr. K. Raman',
      epicNumber: officerRow?.epic_number || 'ADMIN-OFFICER-01',
      email: officerRow?.email || 'admin@electrachain.gov.in',
      reviewQueue: 'Officer / Admin Portal → Face Reviews'
    };

    db.prepare(`
      INSERT INTO face_verifications (
        id, voter_id, election_id, purpose, consent_given, liveness_passed, blink_count,
        motion_score, similarity_score, threshold, outcome, reason, created_at, review_decision
      ) VALUES (?, ?, NULL, 'manual_review_request', 1, 0, 0, 0, 0, 0.62, 'manual_review', ?, ?, 'pending')
    `).run(
      requestId,
      voter.id,
      `Offline ${channel} contact verification requested for ${contactLabel} while external ${channel.toUpperCase()} gateway secrets are not configured.`,
      nowIso
    );

    db.prepare(`
      INSERT INTO notifications (
        id, voter_id, channel, trigger_type, recipient_masked, subject, summary,
        provider, provider_message_id, status, retry_count, created_at, updated_at
      ) VALUES (?, ?, 'in_app', 'offline_contact_verify_requested', ?, ?, ?, 'ElectraChain Officer Queue', ?, 'delivered', 0, ?, ?)
    `).run(
      `notif-${crypto.randomUUID()}`,
      voter.id,
      voter.epic_number,
      `Offline ${channel.toUpperCase()} Verification Sent to Officer`,
      `Queued for ${assignedOfficer.name} (${assignedOfficer.epicNumber}) in ${assignedOfficer.reviewQueue}.`,
      requestId,
      nowIso,
      nowIso
    );

    addAuditLog(
      'OFFLINE_CONTACT_VERIFICATION_REQUESTED',
      voter.epic_number,
      `Voter requested Verification Officer ${channel} check (${contactLabel}) assigned to ${assignedOfficer.epicNumber}.`
    );

    res.json({
      success: true,
      requestId,
      assignedOfficer,
      message: `Verification request queued for ${assignedOfficer.name} (${assignedOfficer.epicNumber} • ${assignedOfficer.email}) under ${assignedOfficer.reviewQueue}.`
    });
  });

  // ============================================================
  // 5. PRIVATE VOTER ID DOCUMENT SCAN & UPLOAD
  // ============================================================
  router.post('/documents/scan-id', (req, res) => {
    const rl = checkRateLimit(`scan-id:${getClientIp(req)}`, 30, 10 * 60 * 1000);
    if (!rl.allowed) {
      res.status(429).json({
        success: false,
        message: `Too many scan attempts. Please wait ${rl.retryAfterSec}s.`
      });
      return;
    }

    upload.single('document')(req, res, async (uploadErr) => {
      if (uploadErr) {
        const isSizeLimit = (uploadErr as any)?.code === 'LIMIT_FILE_SIZE';
        res.status(400).json({
          success: false,
          rejected: true,
          errorCode: isSizeLimit ? 'FILE_TOO_LARGE' : 'UNSUPPORTED_FILE',
          message: isSizeLimit
            ? 'Maximum file size exceeded (limit 5 MB)'
            : uploadErr.message || 'File upload failed.'
        });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ success: false, message: 'No document file uploaded.' });
        return;
      }

      if (file.size > 5 * 1000 * 1000) {
        res.status(400).json({
          success: false,
          rejected: true,
          errorCode: 'FILE_TOO_LARGE',
          message: 'Maximum file size exceeded (limit 5 MB)'
        });
        return;
      }

      if (!validateMagicBytes(file.buffer, file.mimetype)) {
        res.status(400).json({
          success: false,
          rejected: true,
          errorCode: 'UNSUPPORTED_FILE',
          message: 'Unsupported or corrupted file content. Please upload a valid JPG, PNG, WEBP, or PDF.'
        });
        return;
      }

      const ocrResult = await extractVoterIdWithGemini({
        buffer: file.buffer,
        mimeType: file.mimetype
      });

      if (!ocrResult.ok || !ocrResult.data) {
        res.json({
          success: false,
          providerAvailable: ocrResult.providerAvailable,
          message: ocrResult.errorMessage || 'Server vision scan unavailable; falling back to local scan.'
        });
        return;
      }

      if (!ocrResult.data.isVoterIdCard) {
        res.status(400).json({
          success: false,
          rejected: true,
          errorCode: 'NOT_VOTER_ID',
          providerAvailable: true,
          message: ocrResult.data.notVoterIdReason
            ? `Uploaded photo is not a Voter ID card. ${ocrResult.data.notVoterIdReason}`
            : 'Uploaded photo is not a Voter ID card.'
        });
        return;
      }

      if (ocrResult.data.isBlurry) {
        res.status(400).json({
          success: false,
          rejected: true,
          errorCode: 'BLURRY_PHOTO',
          providerAvailable: true,
          message: ocrResult.data.blurReason
            ? `Uploaded photo is blurry. ${ocrResult.data.blurReason}`
            : 'Uploaded photo is blurry. Please upload a clear, sharp Voter ID photo.'
        });
        return;
      }

      res.json({
        success: true,
        providerAvailable: true,
        extracted: ocrResult.data
      });
    });
  });

  router.post('/documents/upload', requireAuth, (req, res) => {
    upload.single('document')(req, res, async (uploadErr) => {
      if (uploadErr) {
        const isSizeLimit = (uploadErr as any)?.code === 'LIMIT_FILE_SIZE';
        res.status(400).json({
          success: false,
          rejected: true,
          errorCode: isSizeLimit ? 'FILE_TOO_LARGE' : 'UNSUPPORTED_FILE',
          message: isSizeLimit
            ? 'Maximum file size exceeded (limit 5 MB)'
            : uploadErr.message || 'File upload failed.'
        });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ success: false, message: 'No document file uploaded.' });
        return;
      }

      if (file.size > 5 * 1000 * 1000) {
        res.status(400).json({
          success: false,
          rejected: true,
          errorCode: 'FILE_TOO_LARGE',
          message: 'Maximum file size exceeded (limit 5 MB)'
        });
        return;
      }

      if (!validateMagicBytes(file.buffer, file.mimetype)) {
        res.status(400).json({
          success: false,
          rejected: true,
          errorCode: 'UNSUPPORTED_FILE',
          message: 'File signature check failed. Upload a genuine JPG, PNG, WEBP, or PDF document.'
        });
        return;
      }

      // Server-side authenticity & blur check BEFORE storing document
      let ocrStatus = String(req.body?.ocrStatus || 'not_run');
      let ocrExtractedText = String(req.body?.ocrExtractedText || '').slice(0, 4000);
      let ocrExtractedEpic = normalizeExtractedEpic(String(req.body?.ocrExtractedEpic || ''));
      let ocrExtractedName = String(req.body?.ocrExtractedName || '').trim();

      if (!ocrExtractedEpic && ocrExtractedText) {
        ocrExtractedEpic = normalizeExtractedEpic(ocrExtractedText);
      }

      const serverScan = await extractVoterIdWithGemini({
        buffer: file.buffer,
        mimeType: file.mimetype
      });
      if (serverScan.ok && serverScan.data) {
        if (!serverScan.data.isVoterIdCard) {
          res.status(400).json({
            success: false,
            rejected: true,
            errorCode: 'NOT_VOTER_ID',
            message: serverScan.data.notVoterIdReason
              ? `Uploaded photo is not a Voter ID card. ${serverScan.data.notVoterIdReason}`
              : 'Uploaded photo is not a Voter ID card.'
          });
          return;
        }
        if (serverScan.data.isBlurry) {
          res.status(400).json({
            success: false,
            rejected: true,
            errorCode: 'BLURRY_PHOTO',
            message: serverScan.data.blurReason
              ? `Uploaded photo is blurry. ${serverScan.data.blurReason}`
              : 'Uploaded photo is blurry. Please upload a clear, sharp Voter ID photo.'
          });
          return;
        }
        ocrStatus = 'completed';
        if (serverScan.data.epicNumber && !ocrExtractedEpic) ocrExtractedEpic = serverScan.data.epicNumber;
        if (serverScan.data.fullName && !ocrExtractedName) ocrExtractedName = serverScan.data.fullName;
        if (serverScan.data.readableSummary && !ocrExtractedText) {
          ocrExtractedText = serverScan.data.readableSummary;
        }
      }

      const voter = req.auth!.voter;
      const ext =
        file.mimetype === 'application/pdf'
          ? '.pdf'
          : file.mimetype === 'image/png'
            ? '.png'
            : file.mimetype === 'image/webp'
              ? '.webp'
              : '.jpg';
      const docId = `doc-${crypto.randomUUID()}`;
      const storageKey = `${docId}${ext}`;

      try {
        const confinedTarget = resolveConfinedPath(PRIVATE_DOCS_DIR, storageKey);
        fs.writeFileSync(confinedTarget, file.buffer);
      } catch {
        res.status(500).json({ success: false, message: 'Failed to store document in private encrypted storage.' });
        return;
      }

      // Only flag an actual mismatch if a clear, valid *different* EPIC number was detected on the card.
      // Never flag an error simply because a photo had regional script or partial OCR visibility.
      const discrepancies: string[] = [];
      if (
        ocrExtractedEpic &&
        validateVoterIdFormat(ocrExtractedEpic).valid &&
        ocrExtractedEpic !== voter.epic_number.toUpperCase()
      ) {
        discrepancies.push(
          `Voter ID difference noted: Profile has "${voter.epic_number}" while card shows "${ocrExtractedEpic}".`
        );
      }

      const reviewStatus = discrepancies.length > 0 ? 'mismatch_flagged' : 'approved';
      const nowIso = new Date().toISOString();
      const retentionExpiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
      const voterAge = calculateAgeYears(String(voter.dob || ''));
      const canVerifyAdultRoll = reviewStatus === 'approved' && !voter.is_demo_account && voterAge !== null && voterAge >= 18;

      db.prepare(`
        INSERT INTO identity_documents (
          id, voter_id, private_storage_key, file_name, mime_type, file_size, uploaded_at,
          ocr_status, ocr_extracted_text, ocr_extracted_epic, ocr_extracted_name,
          discrepancies_json, review_status, retention_expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        docId,
        voter.id,
        storageKey,
        path.basename(file.originalname || `voter_id${ext}`),
        file.mimetype,
        file.size,
        nowIso,
        ocrStatus,
        ocrExtractedText || null,
        ocrExtractedEpic || null,
        ocrExtractedName || null,
        JSON.stringify(discrepancies),
        reviewStatus,
        retentionExpiresAt
      );

      db.prepare(`
        UPDATE voters
        SET document_id = ?,
            document_status = ?,
            ocr_extracted_epic = ?,
            ocr_extracted_name = ?,
            ocr_discrepancies_json = ?,
            verification_status = CASE WHEN ? = 1 THEN 'verified' ELSE verification_status END,
            is_registered_for_election = CASE WHEN ? = 1 THEN 1 ELSE is_registered_for_election END,
            constituency_verified = CASE WHEN ? = 1 THEN 1 ELSE constituency_verified END
        WHERE id = ?
      `).run(
        docId,
        reviewStatus,
        ocrExtractedEpic || null,
        ocrExtractedName || null,
        JSON.stringify(discrepancies),
        canVerifyAdultRoll ? 1 : 0,
        canVerifyAdultRoll ? 1 : 0,
        canVerifyAdultRoll ? 1 : 0,
        voter.id
      );

      if (reviewStatus === 'mismatch_flagged') {
        addSecurityAlert(
          'medium',
          'OCR_MISMATCH',
          `Voter ID document OCR discrepancy flagged for ${voter.epic_number}: ${discrepancies[0]}`,
          getClientIp(req)
        );
      }

      addAuditLog(
        'VOTER_ID_DOCUMENT_UPLOADED',
        voter.epic_number,
        `Private Voter ID document stored (key ${docId}, status: ${reviewStatus}). Document is kept strictly off-chain.`
      );

      const updatedVoter = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;

      res.status(201).json({
        success: true,
        message:
          reviewStatus === 'mismatch_flagged'
            ? 'Document stored privately; please verify that your entered Voter ID matches the uploaded card.'
            : 'Voter ID card verified and accepted into private off-chain storage.',
        document: {
          id: docId,
          voterId: voter.id,
          fileName: path.basename(file.originalname || `voter_id${ext}`),
          mimeType: file.mimetype,
          fileSize: file.size,
          uploadedAt: nowIso,
          ocrStatus,
          ocrExtractedEpic: ocrExtractedEpic || undefined,
          ocrExtractedName: ocrExtractedName || undefined,
          discrepancies,
          reviewStatus,
          retentionExpiresAt
        },
        voter: formatVoterRow(updatedVoter)
      });
    });
  });

  // Private, role- and owner-gated document stream (NEVER public URL)
  router.get('/documents/:id/content', requireAuth, (req, res) => {
    const doc = db.prepare('SELECT * FROM identity_documents WHERE id = ?').get(req.params.id) as
      | Record<string, any>
      | undefined;

    if (!doc) {
      res.status(404).json({ success: false, message: 'Document not found.' });
      return;
    }

    const isOwner = doc.voter_id === req.auth!.voterId;
    const isOfficer = ['admin', 'verification_officer', 'system_admin'].includes(req.auth!.role);
    if (!isOwner && !isOfficer) {
      res.status(403).json({ success: false, message: 'Access denied to private identity document.' });
      return;
    }

    try {
      const confinedPath = resolveConfinedPath(PRIVATE_DOCS_DIR, doc.private_storage_key);
      if (!fs.existsSync(confinedPath)) {
        res.status(404).json({ success: false, message: 'Stored document file is unavailable.' });
        return;
      }
      res.setHeader('Content-Type', doc.mime_type);
      res.setHeader('Cache-Control', 'no-store, private');
      res.setHeader('Content-Disposition', `inline; filename="${path.basename(doc.file_name)}"`);
      fs.createReadStream(confinedPath).pipe(res);
    } catch {
      res.status(400).json({ success: false, message: 'Invalid document reference.' });
    }
  });

  // Helper: retrieve ONLY the registered reference photo stored on disk for this exact voter_id
  function getRegisteredReferencePhotoForVoter(voterId: string): {
    buffer: Buffer;
    mimeType: string;
    storageKey: string;
    source: 'voter_id_document' | 'enrolled_face_photo';
    label: string;
  } | null {
    const latestDoc = db
      .prepare('SELECT * FROM identity_documents WHERE voter_id = ? ORDER BY uploaded_at DESC LIMIT 1')
      .get(voterId) as Record<string, any> | undefined;

    if (latestDoc?.private_storage_key) {
      try {
        const confinedPath = resolveConfinedPath(PRIVATE_DOCS_DIR, String(latestDoc.private_storage_key));
        if (fs.existsSync(confinedPath)) {
          return {
            buffer: fs.readFileSync(confinedPath),
            mimeType: String(latestDoc.mime_type || 'image/jpeg'),
            storageKey: String(latestDoc.private_storage_key),
            source: 'voter_id_document',
            label: 'Registered Voter ID Reference Photo'
          };
        }
      } catch {
        // ignore invalid storage path
      }
    }

    const templateRow = db.prepare('SELECT * FROM face_templates WHERE voter_id = ?').get(voterId) as
      | Record<string, any>
      | undefined;

    if (templateRow?.reference_photo_key) {
      try {
        const confinedPath = resolveConfinedPath(PRIVATE_DOCS_DIR, String(templateRow.reference_photo_key));
        if (fs.existsSync(confinedPath)) {
          return {
            buffer: fs.readFileSync(confinedPath),
            mimeType: 'image/jpeg',
            storageKey: String(templateRow.reference_photo_key),
            source: 'enrolled_face_photo',
            label: 'Registered Enrolled Face Reference Photo'
          };
        }
      } catch {
        // ignore invalid storage path
      }
    }

    return null;
  }

  // ============================================================
  // 6. FACE ENROLLMENT, STRICT VOTER-ID FACE VERIFICATION & MANUAL FALLBACK
  // ============================================================
  router.post('/biometric/enroll', requireAuth, (req, res) => {
    const { consentGiven, templateVector, sourceType, liveSnapshotBase64 } = req.body || {};
    const voter = req.auth!.voter;

    if (!consentGiven) {
      res.status(400).json({
        success: false,
        message: 'Explicit informed consent is required before creating a protected biometric reference.'
      });
      return;
    }

    if (!Array.isArray(templateVector) || templateVector.length < 16 || templateVector.length > 512) {
      res.status(400).json({
        success: false,
        message: 'Valid live face feature vector is required. Ensure your face is visible and well-lit.'
      });
      return;
    }

    let referencePhotoKey: string | null = null;
    if (typeof liveSnapshotBase64 === 'string' && liveSnapshotBase64.length > 100) {
      const m = liveSnapshotBase64.trim().match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
      if (m?.[2]) {
        try {
          const imgBuf = Buffer.from(m[2], 'base64');
          if (imgBuf.length > 200 && imgBuf.length <= 5 * 1000 * 1000) {
            const key = `face-ref-${voter.id}.jpg`;
            const targetPath = resolveConfinedPath(PRIVATE_DOCS_DIR, key);
            fs.writeFileSync(targetPath, imgBuf);
            referencePhotoKey = key;
          }
        } catch {
          referencePhotoKey = null;
        }
      }
    }

    const cleanVec = templateVector.map(v => Number(v) || 0);
    const nowIso = new Date().toISOString();
    const retentionExpiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();

    db.prepare(`
      INSERT INTO face_templates (voter_id, consent_given, template_vector_json, source_type, reference_photo_key, enrolled_at, retention_expires_at)
      VALUES (?, 1, ?, ?, ?, ?, ?)
      ON CONFLICT(voter_id) DO UPDATE SET
        consent_given = 1,
        template_vector_json = excluded.template_vector_json,
        source_type = excluded.source_type,
        reference_photo_key = COALESCE(excluded.reference_photo_key, face_templates.reference_photo_key),
        enrolled_at = excluded.enrolled_at,
        retention_expires_at = excluded.retention_expires_at
    `).run(voter.id, JSON.stringify(cleanVec), String(sourceType || 'live_enrollment'), referencePhotoKey, nowIso, retentionExpiresAt);

    db.prepare(`
      INSERT INTO face_verifications (
        id, voter_id, election_id, purpose, consent_given, liveness_passed, blink_count,
        motion_score, similarity_score, threshold, outcome, reason, created_at, review_decision
      ) VALUES (?, ?, NULL, 'enrollment', 1, 1, 2, 0.05, 1.0, 0.72, 'passed', 'Live face template enrolled securely off-chain.', ?, 'approved')
    `).run(`face-${crypto.randomUUID()}`, voter.id, nowIso);

    db.prepare('UPDATE voters SET face_enrolled = 1, face_review_status = ? WHERE id = ?').run('enrolled', voter.id);
    addAuditLog('BIOMETRIC_FACE_ENROLLED', voter.epic_number, 'Protected face reference enrolled off-chain with informed consent.');

    const updated = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    res.json({
      success: true,
      message: 'Protected face reference enrolled successfully (stored off-chain with 90-day retention).',
      voter: formatVoterRow(updated)
    });
  });

  // Strict per-Voter-ID reference photo lookup (returns ONLY the registered photo for that exact Voter ID)
  router.post('/biometric/reference-lookup', requireAuth, (req, res) => {
    const voter = req.auth!.voter;
    const { voterId, electionId } = req.body || {};
    const enteredEpic = String(voterId || '').trim().toUpperCase().replace(/[\s-]+/g, '');
    const sessionEpic = String(voter.epic_number || '').trim().toUpperCase().replace(/[\s-]+/g, '');

    if (!enteredEpic || enteredEpic !== sessionEpic) {
      res.status(404).json({
        success: false,
        found: false,
        message: 'Voter photo not found'
      });
      return;
    }

    const refPhoto = getRegisteredReferencePhotoForVoter(voter.id);
    if (!refPhoto) {
      res.status(404).json({
        success: false,
        found: false,
        message: 'Voter photo not found'
      });
      return;
    }

    let eligible = true;
    let alreadyVoted = false;
    let eligibilityReason: string | null = null;
    if (electionId) {
      const election = db.prepare('SELECT * FROM elections WHERE id = ?').get(String(electionId)) as
        | Record<string, any>
        | undefined;
      if (election) {
        const elig = evaluateEligibility(voter, election);
        eligible = elig.eligible;
        alreadyVoted = elig.alreadyVoted;
        eligibilityReason = elig.reasons[0] || null;
      }
    }

    res.json({
      success: true,
      found: true,
      epicNumber: voter.epic_number,
      source: refPhoto.source,
      isImage: refPhoto.mimeType.startsWith('image/'),
      label: refPhoto.label,
      eligible,
      alreadyVoted,
      eligibilityReason
    });
  });

  // Stream ONLY the authenticated voter's own registered reference photo
  router.get('/biometric/reference-photo', requireAuth, (req, res) => {
    const voter = req.auth!.voter;
    const requestedEpic = String(req.query.voterId || '').trim().toUpperCase().replace(/[\s-]+/g, '');
    const sessionEpic = String(voter.epic_number || '').trim().toUpperCase().replace(/[\s-]+/g, '');

    if (requestedEpic && requestedEpic !== sessionEpic) {
      res.status(404).json({ success: false, message: 'Voter photo not found' });
      return;
    }

    const refPhoto = getRegisteredReferencePhotoForVoter(voter.id);
    if (!refPhoto) {
      res.status(404).json({ success: false, message: 'Voter photo not found' });
      return;
    }

    res.setHeader('Content-Type', refPhoto.mimeType);
    res.setHeader('Cache-Control', 'no-store, private');
    res.send(refPhoto.buffer);
  });

  router.post('/biometric/verify', requireAuth, async (req, res) => {
    const voter = req.auth!.voter;
    const ip = getClientIp(req);
    const rate = checkRateLimit(`face_verify:${voter.id}`, 15, 15 * 60 * 1000);
    if (!rate.allowed) {
      addSecurityAlert(
        'high',
        'FACE_CHECK_RATE_LIMIT',
        `Suspicious repeated face verification attempts for ${voter.epic_number}. Rate limit triggered.`,
        ip
      );
      res.status(429).json({
        success: false,
        outcome: 'failed',
        message: `Too many failed face verification attempts. Please wait ${rate.retryAfterSec}s before trying again.`
      });
      return;
    }

    const {
      electionId,
      voterId: rawEnteredVoterId,
      blinkCount,
      motionScore,
      faceCount,
      consentGiven,
      liveSnapshotBase64,
      captureSource
    } = req.body || {};

    if (!consentGiven) {
      res.status(400).json({ success: false, outcome: 'failed', message: 'Consent is required for live face verification.' });
      return;
    }

    // Reject uploaded replacement photos during face verification
    if (captureSource === 'camera_capture') {
      res.status(400).json({
        success: false,
        outcome: 'failed',
        message: 'Uploading a replacement photo is not allowed during face verification. Use live camera capture.'
      });
      return;
    }

    // Enforce exact Voter ID match & retrieve ONLY that voter's registered reference photo
    const enteredEpic = String(rawEnteredVoterId || '').trim().toUpperCase().replace(/[\s-]+/g, '');
    const sessionEpic = String(voter.epic_number || '').trim().toUpperCase().replace(/[\s-]+/g, '');
    if (!enteredEpic || enteredEpic !== sessionEpic) {
      releaseRateLimitSlot(`face_verify:${voter.id}`, rate.recordedAt);
      res.status(404).json({
        success: false,
        outcome: 'photo_not_found',
        reason: 'Voter photo not found',
        message: 'Voter photo not found'
      });
      return;
    }

    const refPhoto = getRegisteredReferencePhotoForVoter(voter.id);
    if (!refPhoto) {
      releaseRateLimitSlot(`face_verify:${voter.id}`, rate.recordedAt);
      res.status(404).json({
        success: false,
        outcome: 'photo_not_found',
        reason: 'Voter photo not found',
        message: 'Voter photo not found'
      });
      return;
    }

    const parsedFaces = Number(faceCount ?? 0);
    const parsedBlinks = Number(blinkCount ?? 0);
    const parsedMotion = Number(motionScore ?? 0);
    const threshold = 0.72;

    let outcome: 'passed' | 'retry_required' | 'photo_not_found' | 'ineligible' | 'failed' = 'failed';
    let livenessPassed = false;
    let similarity = 0;
    let reason = 'Face verification failed. Please try again';
    let auditDetail = '';
    let votingAuthorizationToken: string | undefined;

    const hasStreamLiveness = parsedBlinks >= 2 && parsedMotion >= 0.0005;

    if (parsedFaces !== 1) {
      outcome = 'retry_required';
      reason =
        parsedFaces === 0
          ? 'No usable face detected inside the capture frame. Improve lighting and center your face.'
          : 'Multiple faces detected in frame. Ensure only the voter is visible.';
    } else if (!hasStreamLiveness) {
      outcome = 'retry_required';
      reason =
        parsedBlinks < 2
          ? `Blink liveness challenge incomplete: please blink your eyes 2 times (detected ${parsedBlinks}/2 blinks).`
          : 'Anti-spoofing liveness check inconclusive (insufficient natural micro-motion). Slightly nod or blink naturally while keeping your face in the oval.';
    } else if (typeof liveSnapshotBase64 !== 'string' || liveSnapshotBase64.length <= 100) {
      releaseRateLimitSlot(`face_verify:${voter.id}`, rate.recordedAt);
      outcome = 'retry_required';
      reason = 'Face verification failed. Please try again';
    } else {
      const cmp = await compareFaceWithVoterIdWithGemini({
        idBuffer: refPhoto.buffer,
        idMimeType: refPhoto.mimeType,
        liveImageBase64: liveSnapshotBase64
      });

      if (!cmp.ok || !cmp.data) {
        releaseRateLimitSlot(`face_verify:${voter.id}`, rate.recordedAt);
        const errText = String(cmp.errorMessage || 'unknown');
        console.warn('[biometric/verify] Reference photo comparison error:', errText);
        const isTransient = /429|rate limit|quota|503|high demand|overloaded|timed out/i.test(errText);
        outcome = 'failed';
        reason = isTransient
          ? 'Face verification service is temporarily busy. Please wait a moment and try again.'
          : 'Face verification failed. Please try again';
        auditDetail = `provider_error=${errText}`;
      } else if (!cmp.data.voterIdHasFace) {
        outcome = 'photo_not_found';
        reason = 'Voter photo not found';
        auditDetail = `voterIdHasFace=false | ${cmp.data.reason}`;
      } else if (!cmp.data.liveHasSingleFace || !cmp.data.isLikelyLivePerson) {
        outcome = 'failed';
        reason = 'Face verification failed. Please try again';
        auditDetail = `liveHasSingleFace=${cmp.data.liveHasSingleFace} isLikelyLivePerson=${cmp.data.isLikelyLivePerson} | ${cmp.data.reason}`;
      } else {
        livenessPassed = hasStreamLiveness;
        similarity = Number(cmp.data.similarityScore.toFixed(4));
        const facesMatch =
          cmp.data.voterIdHasFace === true &&
          cmp.data.liveHasSingleFace === true &&
          cmp.data.isLikelyLivePerson === true &&
          cmp.data.samePerson === true &&
          cmp.data.identityVerdict === 'MATCH' &&
          similarity >= threshold;

        auditDetail = `verdict=${cmp.data.identityVerdict} samePerson=${cmp.data.samePerson} score=${similarity} | mismatches=${cmp.data.mismatchedFeatures.join('; ') || 'none'} | ${cmp.data.reason}`;

        if (facesMatch) {
          const election = db.prepare('SELECT * FROM elections WHERE id = ?').get(String(electionId || '')) as
            | Record<string, any>
            | undefined;

          if (!election) {
            outcome = 'ineligible';
            reason = 'Selected election not found.';
          } else {
            const elig = evaluateEligibility(voter, election);
            if (!elig.eligible) {
              outcome = 'ineligible';
              reason = elig.reasons[0] || 'Voter is not eligible or has already voted.';
            } else {
              outcome = 'passed';
              reason = `Face verified against registered reference photo (${(similarity * 100).toFixed(1)}% match). Please enter the OTP sent to your registered email.`;
            }
          }
        } else {
          console.warn(`[biometric/verify] Rejected mismatch for ${voter.epic_number}: ${auditDetail}`);
          outcome = 'failed';
          reason = 'Face verification failed. Please try again';
        }
      }
    }

    const verificationId = `face-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();

    db.prepare(`
      INSERT INTO face_verifications (
        id, voter_id, election_id, purpose, consent_given, liveness_passed, blink_count,
        motion_score, similarity_score, threshold, outcome, reason, created_at, review_decision
      ) VALUES (?, ?, ?, 'voting_check', 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      verificationId,
      voter.id,
      electionId || null,
      livenessPassed ? 1 : 0,
      parsedBlinks,
      parsedMotion,
      similarity,
      threshold,
      outcome,
      reason,
      nowIso,
      outcome === 'passed' ? 'approved' : 'pending'
    );

    if (outcome === 'failed') {
      addSecurityAlert('medium', 'UNAUTHORIZED_ACCESS', `Face verification mismatch for ${voter.epic_number}: ${reason}`, ip);
    }

    addAuditLog(
      'FACE_VERIFICATION_CHECK',
      voter.epic_number,
      `Outcome: ${outcome.toUpperCase()} | Blinks: ${parsedBlinks} | Similarity: ${(similarity * 100).toFixed(1)}%${auditDetail ? ` | ${auditDetail.slice(0, 260)}` : ''}`
    );

    let otpDelivery:
      | {
          sent: boolean;
          channel: 'email';
          destinationMasked?: string;
          provider?: string;
          challengeId?: string;
          expiresAt?: number;
          message: string;
        }
      | undefined;

    if (outcome === 'passed' && electionId) {
      const hasValidEmail = Boolean(voter.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(voter.email).trim()));
      const providerCaps = getProviderStatus();
      const policy = getOtpPolicy();
      const targetElection = db.prepare('SELECT id, title FROM elections WHERE id = ?').get(String(electionId)) as
        | { id: string; title: string }
        | undefined;

      if (!hasValidEmail) {
        otpDelivery = {
          sent: false,
          channel: 'email',
          message: 'No valid email address is registered on your voter profile.'
        };
      } else if (!providerCaps.email.configured) {
        otpDelivery = {
          sent: false,
          channel: 'email',
          destinationMasked: maskEmail(voter.email),
          provider: providerCaps.email.provider,
          message: 'Email gateway is not configured.'
        };
      } else if (targetElection) {
        try {
          const lastOtp = db
            .prepare(
              `SELECT challenge_id, expires_at, created_at, consumed_at, session_token FROM otp_challenges
               WHERE voter_id = ? AND election_id = ? AND purpose = 'voting_otp'
                 AND delivery_status IN ('sent', 'delivered', 'queued')
               ORDER BY created_at DESC LIMIT 1`
            )
            .get(voter.id, targetElection.id) as
            | { challenge_id?: string; expires_at?: number; created_at?: number; consumed_at?: number | null; session_token?: string }
            | undefined;

          const activeReusableChallenge =
            lastOtp?.challenge_id &&
            lastOtp.session_token === req.auth!.token &&
            !lastOtp.consumed_at &&
            Number(lastOtp.expires_at || 0) > Date.now()
              ? lastOtp
              : null;

          const withinCooldown = Boolean(
            activeReusableChallenge &&
              lastOtp?.created_at &&
              Date.now() - lastOtp.created_at < policy.cooldownSec * 1000
          );

          if (!withinCooldown) {
            const challengeId = `votp-${crypto.randomUUID()}`;
            const otp = generateSecureOtp();
            const otpHash = hashOtp(challengeId, otp);
            const now = Date.now();
            const expiresAt = now + policy.expirySec * 1000;

            db.prepare(
              `UPDATE otp_challenges SET consumed_at = ?
               WHERE voter_id = ? AND election_id = ? AND purpose = 'voting_otp' AND consumed_at IS NULL`
            ).run(now, voter.id, targetElection.id);

            const emailRes = await sendRealEmail({
              voterId: voter.id,
              toEmail: voter.email,
              subject: `ElectraChain Voting Security OTP — ${targetElection.title}`,
              text: `Hello ${voter.full_name},\n\nYour single-use ElectraChain Voting Security OTP for "${targetElection.title}" is: ${otp}\n\nThis code is valid for 5 minutes and bound strictly to your active voting session. Never share this code with anyone.`,
              triggerType: 'voting_otp',
              safeSummary: `Post-face-verification Email OTP sent for ${targetElection.id} (code redacted)`
            });

            db.prepare(`
              INSERT INTO otp_challenges (
                challenge_id, voter_id, election_id, session_token, purpose, channel,
                otp_hash, expires_at, attempts, max_attempts, delivery_status, provider_message_id, consumed_at, created_at
              ) VALUES (?, ?, ?, ?, 'voting_otp', 'email', ?, ?, 0, ?, ?, ?, ?, ?)
            `).run(
              challengeId,
              voter.id,
              targetElection.id,
              req.auth!.token,
              otpHash,
              expiresAt,
              policy.maxVerifyAttempts,
              emailRes.delivered ? 'sent' : emailRes.status,
              emailRes.providerMessageId || null,
              emailRes.delivered ? null : now,
              now
            );

            otpDelivery = {
              sent: Boolean(emailRes.delivered),
              channel: 'email',
              destinationMasked: maskEmail(voter.email),
              provider: emailRes.provider,
              ...(emailRes.delivered ? { challengeId, expiresAt } : {}),
              message: emailRes.delivered
                ? `OTP sent to ${maskEmail(voter.email)} via ${emailRes.provider}.`
                : emailRes.failureMessage || 'Email OTP delivery failed.'
            };
          } else {
            otpDelivery = {
              sent: true,
              channel: 'email',
              destinationMasked: maskEmail(voter.email),
              provider: providerCaps.email.provider,
              challengeId: activeReusableChallenge!.challenge_id,
              expiresAt: Number(activeReusableChallenge!.expires_at),
              message: `OTP was recently sent to ${maskEmail(voter.email)}. Enter the 6-digit code from your inbox.`
            };
          }
        } catch (otpErr) {
          console.warn('[biometric/verify] Non-fatal email OTP dispatch error:', otpErr);
          otpDelivery = {
            sent: false,
            channel: 'email',
            destinationMasked: maskEmail(voter.email),
            provider: providerCaps.email.provider,
            message: otpErr instanceof Error ? otpErr.message : 'Email OTP delivery error.'
          };
        }
      }
    }

    const statusCode =
      outcome === 'passed'
        ? 200
        : outcome === 'photo_not_found'
          ? 404
          : 403;

    res.status(statusCode).json({
      success: outcome === 'passed',
      verificationId,
      outcome,
      livenessPassed,
      blinkCount: parsedBlinks,
      motionScore: parsedMotion,
      similarityScore: similarity,
      threshold,
      votingAuthorizationToken,
      ...(otpDelivery ? { otpDelivery } : {}),
      reason,
      message: reason
    });
  });

  // Accessible manual verification fallback route
  router.post('/biometric/manual-review', requireAuth, (req, res) => {
    const voter = req.auth!.voter;
    const { electionId, reason } = req.body || {};
    const verificationId = `face-manual-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();

    const officerRow = db
      .prepare("SELECT full_name, epic_number, email FROM voters WHERE role IN ('admin', 'verification_officer') LIMIT 1")
      .get() as { full_name?: string; epic_number?: string; email?: string } | undefined;
    const assignedOfficer = {
      name: officerRow?.full_name || 'Chief Election Commissioner Dr. K. Raman',
      epicNumber: officerRow?.epic_number || 'ADMIN-OFFICER-01',
      email: officerRow?.email || 'admin@electrachain.gov.in',
      reviewQueue: 'Officer / Admin Portal → Face Reviews'
    };

    db.prepare(`
      INSERT INTO face_verifications (
        id, voter_id, election_id, purpose, consent_given, liveness_passed, blink_count,
        motion_score, similarity_score, threshold, outcome, reason, created_at, review_decision
      ) VALUES (?, ?, ?, 'manual_review_request', 1, 0, 0, 0, 0, 0.62, 'manual_review', ?, ?, 'pending')
    `).run(
      verificationId,
      voter.id,
      electionId || null,
      String(reason || 'Voter requested accessible manual verification route (camera unavailable or unable to complete automated face check).'),
      nowIso
    );

    db.prepare('UPDATE voters SET face_review_status = ? WHERE id = ?').run('manual_review_requested', voter.id);

    db.prepare(`
      INSERT INTO notifications (
        id, voter_id, channel, trigger_type, recipient_masked, subject, summary,
        provider, provider_message_id, status, retry_count, created_at, updated_at
      ) VALUES (?, ?, 'in_app', 'manual_review_requested', ?, ?, ?, 'ElectraChain Officer Queue', ?, 'delivered', 0, ?, ?)
    `).run(
      `notif-${crypto.randomUUID()}`,
      voter.id,
      voter.epic_number,
      'Manual Identity Review Sent to Officer',
      `Assigned to ${assignedOfficer.name} (${assignedOfficer.epicNumber}) in ${assignedOfficer.reviewQueue}.`,
      verificationId,
      nowIso,
      nowIso
    );

    addAuditLog(
      'MANUAL_IDENTITY_REVIEW_REQUESTED',
      voter.epic_number,
      `Manual identity verification requested for election ${electionId || 'general'} (Assigned Officer: ${assignedOfficer.epicNumber}).`
    );

    const updated = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    res.status(201).json({
      success: true,
      verificationId,
      assignedOfficer,
      message: `Manual verification request submitted to ${assignedOfficer.name} (${assignedOfficer.epicNumber} • ${assignedOfficer.email}). An officer approves requests under ${assignedOfficer.reviewQueue}.`,
      voter: formatVoterRow(updated)
    });
  });

  // ============================================================
  // 7. VOTING ELIGIBILITY, VOTING-TIME FRESH SMS OTP & ATOMIC VOTE CAST
  // ============================================================
  router.get('/voting/eligibility/:electionId', requireAuth, (req, res) => {
    const election = db.prepare('SELECT * FROM elections WHERE id = ?').get(req.params.electionId) as
      | Record<string, any>
      | undefined;
    if (!election) {
      res.status(404).json({ success: false, message: 'Election not found.' });
      return;
    }

    const result = evaluateEligibility(req.auth!.voter, election);
    res.json({
      success: true,
      election: formatElectionRow(election),
      eligibility: result,
      providerStatus: getProviderStatus(),
      serverTimeIso: new Date().toISOString()
    });
  });

  // Step 7: Fresh 6-digit voting OTP sent by ElectraChain Voting System ONLY after face verification passes
  router.post('/voting/otp/send', requireAuth, async (req, res) => {
    const voter = req.auth!.voter;
    const { electionId, faceVerificationId, channel } = req.body || {};

    const election = db.prepare('SELECT * FROM elections WHERE id = ?').get(String(electionId || '')) as
      | Record<string, any>
      | undefined;
    if (!election) {
      res.status(404).json({ success: false, message: 'Selected election not found.' });
      return;
    }

    const elig = evaluateEligibility(voter, election);
    if (!elig.eligible) {
      res.status(403).json({ success: false, message: elig.reasons[0] || 'Not eligible for this election.', reasons: elig.reasons });
      return;
    }

    const hasValidEmail = Boolean(voter.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(voter.email).trim()));
    // Voting OTP is strictly restricted to the voter's already registered email address (no SMS/mobile dispatch).
    const targetChannel: 'sms' | 'email' | 'both' = 'email';
    void channel;

    if (!hasValidEmail) {
      res.status(400).json({
        success: false,
        message: 'No valid email address is registered on your voter profile.'
      });
      return;
    }

    // Require fresh face verification OR officer-approved manual review
    const faceRow = faceVerificationId
      ? (db
          .prepare('SELECT * FROM face_verifications WHERE id = ? AND voter_id = ?')
          .get(String(faceVerificationId), voter.id) as Record<string, any> | undefined)
      : (db
          .prepare(
            `SELECT * FROM face_verifications
             WHERE voter_id = ?
               AND (election_id = ? OR election_id IS NULL OR purpose = 'manual_review_request')
               AND (outcome = 'passed' OR review_decision = 'approved')
             ORDER BY created_at DESC LIMIT 1`
          )
          .get(voter.id, election.id) as Record<string, any> | undefined);

    const faceOk =
      (faceRow &&
        ((faceRow.outcome === 'passed' && Date.now() - new Date(faceRow.created_at).getTime() < 15 * 60 * 1000) ||
          faceRow.review_decision === 'approved')) ||
      voter.face_review_status === 'manual_approved';

    if (!faceOk) {
      res.status(403).json({
        success: false,
        message: 'Live face & 2-blink liveness verification (or officer manual approval) must succeed before a voting OTP can be issued.'
      });
      return;
    }

    const providerCaps = getProviderStatus();
    const policy = getOtpPolicy();

    // Preflight: return accurate status WITHOUT consuming OTP quota when email gateway is not configured
    const emailReady = Boolean(providerCaps.email.configured);

    if (!emailReady) {
      const preflightEmailStatus = {
        status: 'unavailable' as const,
        provider: providerCaps.email.provider,
        destinationMasked: hasValidEmail ? maskEmail(voter.email) : '',
        message: 'Email unavailable — configure GMAIL_USER + GMAIL_APP_PASSWORD (or SMTP / Resend)'
      };
      const preflightSmsStatus = {
        status: 'not_requested' as const,
        provider: providerCaps.sms.provider,
        destinationMasked: '',
        message: 'SMS OTP disabled — OTP is sent to registered email only'
      };

      res.status(503).json({
        success: false,
        channel: targetChannel,
        providerConfigured: false,
        provider: providerCaps.email.provider,
        deliveryStatus: 'unavailable',
        failureCode: 'PROVIDER_NOT_CONFIGURED',
        destinationMasked: maskEmail(voter.email),
        emailFallbackAvailable: false,
        providerStatus: providerCaps,
        delivery: {
          email: preflightEmailStatus,
          sms: preflightSmsStatus
        },
        message:
          'Email gateway not configured. Set GMAIL_USER + GMAIL_APP_PASSWORD (or SMTP / Resend) in backend secrets or Admin Portal → Notifications & Gateways.'
      });
      return;
    }

    // Cooldown applies only after a successfully accepted OTP dispatch
    const lastChallenge = db
      .prepare(
        `SELECT created_at FROM otp_challenges
         WHERE voter_id = ? AND election_id = ? AND purpose = 'voting_otp'
           AND delivery_status IN ('sent', 'delivered', 'queued')
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(voter.id, election.id) as { created_at?: number } | undefined;

    if (lastChallenge?.created_at && Date.now() - lastChallenge.created_at < policy.cooldownSec * 1000) {
      const waitSec = Math.ceil((policy.cooldownSec * 1000 - (Date.now() - lastChallenge.created_at)) / 1000);
      res.status(429).json({
        success: false,
        cooldownRemainingSec: waitSec,
        providerStatus: providerCaps,
        message: `Resend cooldown active. Wait ${waitSec}s before requesting a new voting OTP.`
      });
      return;
    }

    const rateKey = `voting_otp:${voter.id}:${election.id}`;
    const rate = checkRateLimit(rateKey, policy.rateLimitMax, policy.rateLimitWindowMs);
    if (!rate.allowed) {
      res.status(429).json({
        success: false,
        cooldownRemainingSec: rate.retryAfterSec,
        providerStatus: providerCaps,
        message: `Voting OTP request limit reached. Please retry in ${rate.retryAfterSec}s.`
      });
      return;
    }

    const challengeId = `votp-${crypto.randomUUID()}`;
    const otp = generateSecureOtp();
    const otpHash = hashOtp(challengeId, otp);
    const now = Date.now();
    const expiresAt = now + policy.expirySec * 1000;

    // Invalidate prior unconsumed voting OTPs for this voter+election
    db.prepare(
      `UPDATE otp_challenges SET consumed_at = ?
       WHERE voter_id = ? AND election_id = ? AND purpose = 'voting_otp' AND consumed_at IS NULL`
    ).run(now, voter.id, election.id);

    const emailDelivery = await sendRealEmail({
      voterId: voter.id,
      toEmail: voter.email,
      subject: `ElectraChain Voting Security OTP — ${election.title}`,
      text: `Hello ${voter.full_name},\n\nYour single-use ElectraChain Voting Security OTP for "${election.title}" is: ${otp}\n\nThis code is valid for 5 minutes and bound strictly to your active voting session. Never share this code with anyone.`,
      triggerType: 'voting_otp',
      safeSummary: `Fresh voting-time Email OTP requested for ${election.id} (code redacted)`
    });
    const emailSent = Boolean(emailDelivery.delivered);
    const anyDelivered = emailSent;

    const emailStatus = {
      status: emailDelivery.delivered ? ('sent' as const) : emailDelivery.status,
      provider: emailDelivery.provider,
      destinationMasked: maskEmail(voter.email),
      message: emailDelivery.delivered
        ? `Delivered via ${emailDelivery.provider}`
        : emailDelivery.failureMessage || 'Email delivery failed.',
      ...(emailDelivery.delivered ? {} : { error: emailDelivery.failureMessage })
    };

    const smsStatus = {
      status: 'not_requested' as const,
      provider: providerCaps.sms.provider,
      destinationMasked: '',
      message: 'SMS OTP disabled — OTP is sent to registered email only'
    };

    const effectiveChannel = 'email' as const;
    const fallbackUsed = null;
    const primaryDelivery = emailDelivery;

    db.prepare(`
      INSERT INTO otp_challenges (
        challenge_id, voter_id, election_id, session_token, purpose, channel,
        otp_hash, expires_at, attempts, max_attempts, delivery_status, provider_message_id, consumed_at, created_at
      ) VALUES (?, ?, ?, ?, 'voting_otp', ?, ?, ?, 0, ?, ?, ?, ?, ?)
    `).run(
      challengeId,
      voter.id,
      election.id,
      req.auth!.token,
      effectiveChannel,
      otpHash,
      expiresAt,
      policy.maxVerifyAttempts,
      anyDelivered ? 'sent' : primaryDelivery.status,
      primaryDelivery.providerMessageId || null,
      anyDelivered ? null : now,
      now
    );

    if (!anyDelivered) {
      if (!policy.isProduction || !emailDelivery.providerConfigured) {
        releaseRateLimitSlot(rateKey, rate.recordedAt);
      }
      const friendlyMessage =
        emailDelivery.failureMessage || 'Email OTP delivery failed. Ballot access cannot be unlocked without confirmed OTP delivery.';

      res.status(emailDelivery.providerConfigured ? 502 : 503).json({
        success: false,
        channel: targetChannel,
        providerConfigured: Boolean(emailDelivery.providerConfigured),
        provider: primaryDelivery.provider,
        deliveryStatus: primaryDelivery.status,
        failureCode: primaryDelivery.failureCode,
        destinationMasked: maskEmail(voter.email),
        emailFallbackAvailable: Boolean(providerCaps.email.configured && hasValidEmail),
        providerStatus: providerCaps,
        delivery: {
          email: emailStatus,
          sms: smsStatus
        },
        message: friendlyMessage
      });
      return;
    }

    const deliveredDestMasked = maskEmail(voter.email);
    const successMessage = `OTP sent successfully to ${deliveredDestMasked} via ${emailDelivery.provider}. Expires in 5 minutes.`;

    res.json({
      success: true,
      challengeId,
      channel: effectiveChannel,
      requestedChannel: targetChannel,
      fallbackUsed,
      provider: primaryDelivery.provider,
      expiresAt,
      cooldownSeconds: policy.cooldownSec,
      deliveryStatus: 'sent',
      providerMessageId: primaryDelivery.providerMessageId,
      destinationMasked: deliveredDestMasked,
      providerStatus: providerCaps,
      delivery: {
        email: emailStatus,
        sms: smsStatus
      },
      message: successMessage
    });
  });

  router.post('/voting/otp/verify', requireAuth, (req, res) => {
    const voter = req.auth!.voter;
    const { challengeId, electionId, otp } = req.body || {};

    const challenge = db
      .prepare(
        `SELECT * FROM otp_challenges
         WHERE challenge_id = ? AND voter_id = ? AND election_id = ? AND purpose = 'voting_otp'`
      )
      .get(String(challengeId || ''), voter.id, String(electionId || '')) as Record<string, any> | undefined;

    if (!challenge) {
      res.status(400).json({ success: false, message: 'Voting OTP challenge not found or does not match this election.' });
      return;
    }
    if (challenge.session_token !== req.auth!.token) {
      res.status(403).json({ success: false, message: 'OTP session binding mismatch. Request a fresh OTP in this session.' });
      return;
    }
    if (challenge.consumed_at) {
      res.status(400).json({ success: false, message: 'OTP replay blocked: this code was already used or invalidated.' });
      return;
    }
    if (Date.now() > Number(challenge.expires_at)) {
      res.status(400).json({ success: false, message: 'Voting OTP has expired (5-minute limit). Request a fresh OTP.' });
      return;
    }
    if (Number(challenge.attempts) >= Number(challenge.max_attempts)) {
      res.status(429).json({ success: false, message: 'OTP attempt limit exceeded. Request a new voting OTP.' });
      return;
    }

    const ok = verifyOtpHash(challenge.challenge_id, String(otp || ''), challenge.otp_hash);
    if (!ok) {
      const nextAttempts = Number(challenge.attempts) + 1;
      db.prepare('UPDATE otp_challenges SET attempts = ? WHERE challenge_id = ?').run(
        nextAttempts,
        challenge.challenge_id
      );
      if (nextAttempts >= Number(challenge.max_attempts)) {
        addSecurityAlert(
          'high',
          'OTP_ABUSE',
          `Repeated invalid voting OTP attempts for ${voter.epic_number} in election ${electionId}.`,
          getClientIp(req)
        );
      }
      res.status(400).json({
        success: false,
        message: `Incorrect voting OTP. ${Math.max(0, Number(challenge.max_attempts) - nextAttempts)} attempt(s) remaining.`
      });
      return;
    }

    // Consume OTP atomically (single-use)
    const consumeRes = db
      .prepare('UPDATE otp_challenges SET consumed_at = ? WHERE challenge_id = ? AND consumed_at IS NULL')
      .run(Date.now(), challenge.challenge_id);
    if (consumeRes.changes !== 1) {
      res.status(400).json({ success: false, message: 'OTP replay blocked: this code was already used or invalidated.' });
      return;
    }

    const nowVerifiedIso = new Date().toISOString();
    if ((challenge.channel === 'email' || challenge.channel === 'both') && !voter.email_verified) {
      db.prepare('UPDATE voters SET email_verified = 1, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?').run(
        nowVerifiedIso,
        voter.id
      );
    }
    if ((challenge.channel === 'sms' || challenge.channel === 'both') && !voter.mobile_verified) {
      db.prepare('UPDATE voters SET mobile_verified = 1, mobile_verified_at = COALESCE(mobile_verified_at, ?) WHERE id = ?').run(
        nowVerifiedIso,
        voter.id
      );
    }

    const grantToken = issueVotingAuthGrant(voter.id, String(electionId), req.auth!.token);

    addAuditLog('VOTING_OTP_VERIFIED', voter.epic_number, `Fresh voting OTP verified for election ${electionId}.`);

    res.json({
      success: true,
      votingAuthorizationToken: grantToken,
      message: 'Voting OTP verified! Confidential ballot booth unlocked for 5 minutes.'
    });
  });

  // Officer-approved manual identity unlock (when Verification Officer approved manual review)
  router.post('/voting/officer-approved-unlock', requireAuth, (req, res) => {
    const voter = req.auth!.voter;
    const { electionId } = req.body || {};

    const election = db.prepare('SELECT * FROM elections WHERE id = ?').get(String(electionId || '')) as
      | Record<string, any>
      | undefined;
    if (!election) {
      res.status(404).json({ success: false, message: 'Selected election not found.' });
      return;
    }

    const elig = evaluateEligibility(voter, election);
    if (!elig.eligible) {
      res.status(403).json({
        success: false,
        message: elig.reasons[0] || 'Not eligible for this election.',
        reasons: elig.reasons
      });
      return;
    }

    if (voter.face_review_status !== 'manual_approved') {
      res.status(403).json({
        success: false,
        message:
          voter.face_review_status === 'rejected'
            ? 'Your manual identity review was rejected by the Verification Officer. Ballot access is blocked.'
            : 'Officer manual approval is required to use this unlock.'
      });
      return;
    }

    const grantToken = issueVotingAuthGrant(voter.id, String(election.id), req.auth!.token);

    addAuditLog(
      'OFFICER_APPROVAL_BALLOT_UNLOCK',
      voter.epic_number,
      `Ballot unlocked using Verification Officer approval for election ${election.id}.`
    );

    res.json({
      success: true,
      votingAuthorizationToken: grantToken,
      message: 'Officer approval confirmed! Confidential ballot unlocked for 5 minutes.'
    });
  });

  // Step 12-15: Atomic one-vote enforcement + Anonymous Blockchain Mining + Privacy-Safe Receipt
  router.post('/voting/cast', requireAuth, async (req, res) => {
    const voter = req.auth!.voter;
    const ip = getClientIp(req);
    const { electionId, candidateId, votingAuthorizationToken, demoSandboxMode } = req.body || {};

    const election = db.prepare('SELECT * FROM elections WHERE id = ?').get(String(electionId || '')) as
      | Record<string, any>
      | undefined;

    if (!election) {
      res.status(404).json({ success: false, message: 'Election not found.' });
      return;
    }

    const candidates = JSON.parse(election.candidates_json || '[]') as Array<Record<string, any>>;
    const candidate = candidates.find(
      c => c.id === candidateId && (c.approvalStatus === undefined || c.approvalStatus === 'approved')
    );
    if (!candidate) {
      res.status(400).json({ success: false, message: 'Selected candidate is not approved for this election.' });
      return;
    }

    // Server-side eligibility & constituency check
    const elig = evaluateEligibility(voter, election);
    if (!elig.eligible) {
      if (elig.alreadyVoted) {
        addSecurityAlert(
          'critical',
          'DUPLICATE_VOTE_ATTEMPT',
          `Server blocked duplicate ballot attempt for ${voter.epic_number} in election ${election.id}.`,
          ip
        );
        addAuditLog('DUPLICATE_VOTE_BLOCKED', voter.epic_number, `Duplicate submission rejected server-side for ${election.id}.`);
        res.status(409).json({ success: false, message: elig.reasons[0] });
        return;
      }
      res.status(403).json({ success: false, message: elig.reasons[0], reasons: elig.reasons });
      return;
    }

    // Security gate: strictly require a persisted, single-use votingAuthorizationToken
    const grantValid = consumeVotingAuthGrant(
      String(votingAuthorizationToken || ''),
      voter.id,
      election.id,
      req.auth!.token
    );
    if (!grantValid) {
      res.status(403).json({
        success: false,
        message: 'Complete Face Verification before submitting your ballot.'
      });
      return;
    }

    const nullifier = generateNullifierHash(voter.epic_number, election.id);
    const timestamp = Date.now();
    const secretSalt = crypto.randomBytes(16).toString('hex');
    const receiptHash = sha256Hex(`${election.id}:${candidate.id}:${timestamp}:${secretSalt}`);
    const receiptCode = generateReceiptCodeFromHash(receiptHash);
    // Privacy-hardened commitment: hides both voter identity AND candidate choice on the public ledger
    const ballotCommitment = '0x' + sha256Hex(`BALLOT_COMMIT:${election.id}:${candidate.id}:${secretSalt}`);
    const txHash = '0x' + sha256Hex(`${election.id}:${ballotCommitment}:${receiptHash}:${timestamp}`);

    let minedBlockNumber = 0;

    const maskedEpic = maskEpic(voter.epic_number);
    const computedAge = calculateAgeYears(voter.dob);
    const voterAge = typeof computedAge === 'number' && computedAge >= 18 ? computedAge : null;
    const faceVerificationStatus = 'Successful';
    const issuedAtIso = new Date(timestamp).toISOString();

    const rawAppUrl = String(process.env.APP_URL || '').trim();
    const validAppUrl = rawAppUrl && rawAppUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(rawAppUrl) ? rawAppUrl.replace(/\/+$/, '') : '';
    const protoHeader = String(req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
    const hostHeader = String(req.get('x-forwarded-host') || req.get('host') || '127.0.0.1:3000').split(',')[0].trim();
    const baseUrl = validAppUrl || `${protoHeader}://${hostHeader}`;
    const verificationUrl = `${baseUrl}/?verifyReceipt=${encodeURIComponent(receiptCode)}`;

    try {
      db.exec('BEGIN IMMEDIATE');

      // 1. Atomic PRIMARY KEY nullifier check prevents concurrent double voting!
      const alreadySpent = db
        .prepare('SELECT 1 FROM used_nullifiers WHERE election_id = ? AND nullifier_hash = ?')
        .get(election.id, nullifier);
      if (alreadySpent) {
        db.exec('ROLLBACK');
        addSecurityAlert(
          'critical',
          'DUPLICATE_VOTE_ATTEMPT',
          `Concurrent duplicate vote attempt blocked via DB nullifier constraint for ${voter.epic_number} in ${election.id}.`,
          ip
        );
        res.status(409).json({
          success: false,
          message: 'Duplicate vote rejected: your nullifier has already been spent in this election.'
        });
        return;
      }

      db.prepare('INSERT INTO used_nullifiers (election_id, nullifier_hash, spent_at) VALUES (?, ?, ?)').run(
        election.id,
        nullifier,
        timestamp
      );

      // 2. Mark voter's participation list (NO candidate stored on voter row!)
      const votedList: string[] = JSON.parse(voter.has_voted_elections_json || '[]');
      if (!votedList.includes(election.id)) votedList.push(election.id);
      db.prepare('UPDATE voters SET has_voted_elections_json = ? WHERE id = ?').run(
        JSON.stringify(votedList),
        voter.id
      );

      // 3. Increment decoupled anonymous ballot tally (NO voter reference!)
      db.prepare(`
        INSERT INTO anonymous_ballot_tallies (election_id, candidate_id, vote_count)
        VALUES (?, ?, 1)
        ON CONFLICT(election_id, candidate_id) DO UPDATE SET vote_count = vote_count + 1
      `).run(election.id, candidate.id);

      // 4. Mine new SHA-256 block into existing ElectraChain ledger
      const latestBlock = db
        .prepare('SELECT * FROM blocks ORDER BY block_number DESC LIMIT 1')
        .get() as Record<string, any>;
      minedBlockNumber = Number(latestBlock.block_number) + 1;
      const merkleRoot = calculateMerkleRoot([txHash]);
      const nonce = crypto.randomInt(10000, 99999);
      const blockHash = calculateBlockHash(minedBlockNumber, timestamp, latestBlock.hash, merkleRoot, nonce);
      const signature = '0x' + sha256Hex(`${minedBlockNumber}:${txHash}:validator_ec_node`).slice(0, 64);

      db.prepare(`
        INSERT INTO blocks (block_number, timestamp, previous_hash, merkle_root, nonce, hash, mined_by, difficulty)
        VALUES (?, ?, ?, ?, ?, ?, ?, 2)
      `).run(
        minedBlockNumber,
        timestamp,
        latestBlock.hash,
        merkleRoot,
        nonce,
        blockHash,
        `0x3Fe...ValidatorNode-Cloud-0${(minedBlockNumber % 3) + 1}`
      );

      // Public blockchain transaction strictly omits voter identity AND plaintext candidate choice!
      db.prepare(`
        INSERT INTO ballot_transactions (
          tx_hash, block_number, election_id, candidate_id, ballot_commitment,
          timestamp, receipt_hash, signature, status, is_demo, constituency
        ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 'confirmed', ?, ?)
      `).run(
        txHash,
        minedBlockNumber,
        election.id,
        ballotCommitment,
        timestamp,
        receiptHash,
        signature,
        election.is_demo ? 1 : 0,
        election.constituency
      );

      // 5. Update election total_votes_cast
      db.prepare('UPDATE elections SET total_votes_cast = total_votes_cast + 1, updated_at = ? WHERE id = ?').run(
        issuedAtIso,
        election.id
      );

      // 6. Persist privacy-safe voting receipt (no candidate choice, no full EPIC, no face photo)
      db.prepare(`
        INSERT INTO receipts (
          receipt_code, receipt_hash, voter_id, voter_full_name, masked_epic, voter_age, face_verification_status,
          election_id, election_title, constituency, tx_hash, block_number, status, issued_at, is_demo,
          sms_delivery_status, email_delivery_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, 'Pending', 'Pending')
      `).run(
        receiptCode,
        receiptHash,
        voter.id,
        voter.full_name,
        maskedEpic,
        voterAge,
        faceVerificationStatus,
        election.id,
        election.title,
        election.constituency,
        txHash,
        minedBlockNumber,
        issuedAtIso,
        election.is_demo ? 1 : 0
      );

      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      res.status(500).json({
        success: false,
        message: err instanceof Error ? err.message : 'Atomic ballot submission failed. Please retry.'
      });
      return;
    }

    addAuditLog(
      'BALLOT_COMMITTED_TO_BLOCKCHAIN',
      `Nullifier: 0x${nullifier.slice(0, 12)}...`,
      `Anonymous ballot sealed in Block #${minedBlockNumber} (${election.is_demo ? 'DEMO TESTNET' : 'VERIFIED'}). Receipt: ${receiptCode}`,
      txHash
    );

    const receiptPayload = {
      receiptCode,
      receiptHash,
      electionId: election.id,
      electionTitle: election.title,
      constituency: election.constituency,
      txHash,
      blockNumber: minedBlockNumber,
      status: 'confirmed' as const,
      issuedAt: issuedAtIso,
      isDemo: Boolean(election.is_demo),
      voterFullName: String(voter.full_name),
      maskedEpic,
      voterAge,
      faceVerificationStatus,
      verificationUrl
    };

    let pdfBuffer: Buffer | null = null;
    try {
      pdfBuffer = await generateReceiptPdfBuffer(receiptPayload, verificationUrl);
    } catch (pdfErr) {
      console.warn('[voting/cast] PDF attachment generation warning:', pdfErr);
    }

    // Send real vote-accepted SMS & Email with PDF receipt attachment (never roll back vote or delete receipt if delivery fails!)
    const smsNotif = await sendRealSms({
      voterId: voter.id,
      toMobile: voter.mobile,
      body: `Your vote has been successfully recorded in ElectraChain. Your receipt reference number is ${receiptCode}. View your secure receipt: ${verificationUrl}`,
      triggerType: 'vote_accepted',
      safeSummary: `Vote confirmation SMS for ${election.id} (Receipt ${receiptCode})`
    });

    const emailNotif = await sendRealEmail({
      voterId: voter.id,
      toEmail: voter.email,
      subject: 'ElectraChain – Your Voting Confirmation Receipt',
      text: generateReceiptEmailText(receiptPayload, verificationUrl),
      html: generateReceiptEmailHtml(receiptPayload, verificationUrl),
      ...(pdfBuffer
        ? {
            attachments: [
              {
                filename: `ElectraChain-Receipt-${receiptCode}.pdf`,
                content: pdfBuffer,
                contentType: 'application/pdf'
              }
            ]
          }
        : {}),
      triggerType: 'vote_accepted',
      safeSummary: `Vote confirmation & PDF receipt email (Receipt ${receiptCode})`
    });

    const smsDeliveryStatus = smsNotif.delivered ? 'Sent' : 'Failed';
    const emailDeliveryStatus = emailNotif.delivered ? 'Sent' : 'Failed';
    const smsFailureReason = smsNotif.delivered ? null : smsNotif.failureMessage || 'SMS delivery failed';
    const emailFailureReason = emailNotif.delivered ? null : emailNotif.failureMessage || 'Email delivery failed';
    const smsDeliveredAt = smsNotif.delivered ? new Date().toISOString() : null;
    const emailDeliveredAt = emailNotif.delivered ? new Date().toISOString() : null;

    db.prepare(`
      UPDATE receipts
      SET sms_delivery_status = ?, email_delivery_status = ?,
          sms_failure_reason = ?, email_failure_reason = ?,
          sms_delivered_at = COALESCE(?, sms_delivered_at),
          email_delivered_at = COALESCE(?, email_delivered_at)
      WHERE receipt_code = ?
    `).run(
      smsDeliveryStatus,
      emailDeliveryStatus,
      smsFailureReason,
      emailFailureReason,
      smsDeliveredAt,
      emailDeliveredAt,
      receiptCode
    );

    syncElectionConfirmedVoteCounts();
    const ledgerStats = computeBlockchainLedgerStats();
    const freshVoter = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;

    res.status(201).json({
      success: true,
      message: 'Vote atomically accepted and confirmed on the ElectraChain ledger!',
      receipt: {
        ...receiptPayload,
        smsDeliveryStatus,
        emailDeliveryStatus,
        smsFailureReason: smsFailureReason || undefined,
        emailFailureReason: emailFailureReason || undefined,
        smsDeliveredAt: smsDeliveredAt || undefined,
        emailDeliveredAt: emailDeliveredAt || undefined
      },
      notifications: { sms: smsNotif, email: emailNotif },
      voter: formatVoterRow(freshVoter),
      ledgerStats
    });
  });

  // ============================================================
  // 8. PRIVACY-SAFE RECEIPT VERIFICATION & VOTER DASHBOARD
  // ============================================================
  router.get('/receipts/:query', (req, res) => {
    const clean = decodeURIComponent(req.params.query || '').trim().toUpperCase();
    if (!clean) {
      res.status(400).json({ verified: false, message: 'Receipt code or transaction hash is required.' });
      return;
    }

    const receiptRow = db
      .prepare(
        `SELECT * FROM receipts
         WHERE UPPER(receipt_code) = ? OR UPPER(receipt_hash) = ? OR UPPER(tx_hash) = ?`
      )
      .get(clean, clean, clean) as Record<string, any> | undefined;

    // Also search transactions directly for backwards compatibility
    const normalizedChunk = clean.replace(/VR-|-/g, '');
    const txRow = receiptRow
      ? (db.prepare('SELECT * FROM ballot_transactions WHERE tx_hash = ?').get(receiptRow.tx_hash) as Record<string, any> | undefined)
      : (db
          .prepare(
            `SELECT * FROM ballot_transactions
             WHERE UPPER(tx_hash) = ? OR UPPER(receipt_hash) = ? OR UPPER(receipt_hash) LIKE ?`
          )
          .get(clean, clean, `%${normalizedChunk}%`) as Record<string, any> | undefined);

    if (!txRow) {
      res.json({
        verified: false,
        message: 'No matching vote receipt found in the blockchain ledger. Verify the receipt code or QR link.'
      });
      return;
    }

    const blockRow = db.prepare('SELECT * FROM blocks WHERE block_number = ?').get(txRow.block_number) as
      | Record<string, any>
      | undefined;
    const electionRow = db.prepare('SELECT * FROM elections WHERE id = ?').get(txRow.election_id) as
      | Record<string, any>
      | undefined;

    // Privacy-safe response: NEVER includes voter_id, EPIC, or candidateId!
    res.json({
      verified: true,
      message: `Cryptographic verification successful! Anonymous ballot receipt was confirmed in Block #${txRow.block_number}.`,
      receipt: {
        receiptCode: receiptRow?.receipt_code || generateReceiptCodeFromHash(txRow.receipt_hash),
        receiptHash: txRow.receipt_hash,
        electionId: txRow.election_id,
        electionTitle: receiptRow?.election_title || electionRow?.title || txRow.election_id,
        constituency: receiptRow?.constituency || txRow.constituency || electionRow?.constituency || 'Verified District',
        txHash: txRow.tx_hash,
        blockNumber: Number(txRow.block_number),
        status: txRow.status,
        issuedAt: receiptRow?.issued_at || new Date(Number(txRow.timestamp)).toISOString(),
        isDemo: Boolean(receiptRow ? receiptRow.is_demo : txRow.is_demo)
      },
      block: blockRow
        ? {
            blockNumber: Number(blockRow.block_number),
            timestamp: Number(blockRow.timestamp),
            previousHash: blockRow.previous_hash,
            merkleRoot: blockRow.merkle_root,
            nonce: Number(blockRow.nonce),
            hash: blockRow.hash,
            minedBy: blockRow.mined_by,
            difficulty: Number(blockRow.difficulty)
          }
        : undefined,
      tx: {
        txHash: txRow.tx_hash,
        electionId: txRow.election_id,
        ballotCommitment: txRow.ballot_commitment,
        timestamp: Number(txRow.timestamp),
        blockNumber: Number(txRow.block_number),
        receiptHash: txRow.receipt_hash,
        signature: txRow.signature,
        status: txRow.status
      }
    });
  });

  router.get('/voter/me/dashboard', requireAuth, (req, res) => {
    const voter = autoVerifyEligibleCitizenRow(req.auth!.voter) || req.auth!.voter;
    const docs = db
      .prepare('SELECT * FROM identity_documents WHERE voter_id = ? ORDER BY uploaded_at DESC LIMIT 5')
      .all(voter.id) as Record<string, any>[];
    const receipts = db
      .prepare('SELECT * FROM receipts WHERE voter_id = ? ORDER BY issued_at DESC')
      .all(voter.id) as Record<string, any>[];
    const notifications = db
      .prepare('SELECT * FROM notifications WHERE voter_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(voter.id) as Record<string, any>[];
    const faceChecks = db
      .prepare('SELECT * FROM face_verifications WHERE voter_id = ? ORDER BY created_at DESC LIMIT 10')
      .all(voter.id) as Record<string, any>[];
    const elections = db.prepare('SELECT * FROM elections ORDER BY start_date ASC').all() as Record<string, any>[];

    const electionStatuses = elections.map(e => ({
      election: formatElectionRow(e),
      eligibility: evaluateEligibility(voter, e)
    }));

    res.json({
      success: true,
      voter: formatVoterRow(voter),
      documents: docs.map(d => ({
        id: d.id,
        voterId: d.voter_id,
        fileName: d.file_name,
        mimeType: d.mime_type,
        fileSize: Number(d.file_size),
        uploadedAt: d.uploaded_at,
        ocrStatus: d.ocr_status,
        ocrExtractedEpic: d.ocr_extracted_epic || undefined,
        ocrExtractedName: d.ocr_extracted_name || undefined,
        discrepancies: JSON.parse(d.discrepancies_json || '[]'),
        reviewStatus: d.review_status,
        reviewedBy: d.reviewed_by || undefined,
        reviewedAt: d.reviewed_at || undefined,
        reviewReason: d.review_reason || undefined,
        retentionExpiresAt: d.retention_expires_at
      })),
      receipts: receipts.map(r => {
        const rawAppUrl = String(process.env.APP_URL || '').trim();
        const validAppUrl =
          rawAppUrl && rawAppUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(rawAppUrl) ? rawAppUrl.replace(/\/+$/, '') : '';
        const protoHeader = String(req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
        const hostHeader = String(req.get('x-forwarded-host') || req.get('host') || '127.0.0.1:3000').split(',')[0].trim();
        const baseUrl = validAppUrl || `${protoHeader}://${hostHeader}`;
        const computedAge = calculateAgeYears(voter.dob);
        return {
          receiptCode: r.receipt_code,
          receiptHash: r.receipt_hash,
          electionId: r.election_id,
          electionTitle: r.election_title,
          constituency: r.constituency,
          txHash: r.tx_hash,
          blockNumber: Number(r.block_number),
          status: r.status,
          issuedAt: r.issued_at,
          isDemo: Boolean(r.is_demo),
          verificationUrl: `${baseUrl}/?verifyReceipt=${encodeURIComponent(r.receipt_code)}`,
          voterFullName: r.voter_full_name || voter.full_name,
          maskedEpic: r.masked_epic || maskEpic(voter.epic_number),
          voterAge: r.voter_age ?? (typeof computedAge === 'number' && computedAge >= 18 ? computedAge : null),
          faceVerificationStatus: r.face_verification_status || 'Successful',
          smsDeliveryStatus: r.sms_delivery_status || 'Pending',
          emailDeliveryStatus: r.email_delivery_status || 'Pending',
          smsFailureReason: r.sms_failure_reason || undefined,
          emailFailureReason: r.email_failure_reason || undefined,
          smsDeliveredAt: r.sms_delivered_at || undefined,
          emailDeliveredAt: r.email_delivered_at || undefined
        };
      }),
      notifications: notifications.map(n => ({
        id: n.id,
        voterId: n.voter_id,
        channel: n.channel,
        triggerType: n.trigger_type,
        recipientMasked: n.recipient_masked,
        subject: n.subject || undefined,
        summary: n.summary,
        provider: n.provider,
        providerMessageId: n.provider_message_id || undefined,
        status: n.status,
        failureCode: n.failure_code || undefined,
        failureMessage: n.failure_message || undefined,
        retryCount: Number(n.retry_count || 0),
        createdAt: n.created_at,
        updatedAt: n.updated_at
      })),
      faceVerifications: faceChecks.map(f => ({
        id: f.id,
        voterId: f.voter_id,
        electionId: f.election_id || undefined,
        purpose: f.purpose,
        consentGiven: Boolean(f.consent_given),
        livenessPassed: Boolean(f.liveness_passed),
        blinkCount: Number(f.blink_count),
        motionScore: Number(f.motion_score),
        similarityScore: Number(f.similarity_score),
        threshold: Number(f.threshold),
        outcome: f.outcome,
        reason: f.reason,
        createdAt: f.created_at,
        reviewedBy: f.reviewed_by || undefined,
        reviewedAt: f.reviewed_at || undefined,
        reviewDecision: f.review_decision || 'pending'
      })),
      electionStatuses
    });
  });

  // Retry SMS and/or Email receipt delivery from Dashboard or Booth (never modifies vote or blockchain)
  router.post('/receipts/:receiptCode/resend', requireAuth, async (req, res) => {
    const voter = req.auth!.voter;
    const cleanCode = decodeURIComponent(req.params.receiptCode || '').trim().toUpperCase();
    const channelReq = String(req.body?.channel || 'both').toLowerCase();

    const receiptRow = db
      .prepare('SELECT * FROM receipts WHERE UPPER(receipt_code) = ? AND voter_id = ?')
      .get(cleanCode, voter.id) as Record<string, any> | undefined;

    if (!receiptRow) {
      res.status(404).json({ success: false, message: 'Voting receipt not found for your account.' });
      return;
    }

    const rawAppUrl = String(process.env.APP_URL || '').trim();
    const validAppUrl =
      rawAppUrl && rawAppUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(rawAppUrl) ? rawAppUrl.replace(/\/+$/, '') : '';
    const protoHeader = String(req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
    const hostHeader = String(req.get('x-forwarded-host') || req.get('host') || '127.0.0.1:3000').split(',')[0].trim();
    const baseUrl = validAppUrl || `${protoHeader}://${hostHeader}`;
    const verificationUrl = `${baseUrl}/?verifyReceipt=${encodeURIComponent(receiptRow.receipt_code)}`;

    const computedAge = calculateAgeYears(voter.dob);
    const receiptPayload = {
      receiptCode: receiptRow.receipt_code,
      receiptHash: receiptRow.receipt_hash,
      electionId: receiptRow.election_id,
      electionTitle: receiptRow.election_title,
      constituency: receiptRow.constituency,
      txHash: receiptRow.tx_hash,
      blockNumber: Number(receiptRow.block_number),
      status: receiptRow.status,
      issuedAt: receiptRow.issued_at,
      isDemo: Boolean(receiptRow.is_demo),
      voterFullName: receiptRow.voter_full_name || voter.full_name,
      maskedEpic: receiptRow.masked_epic || maskEpic(voter.epic_number),
      voterAge: receiptRow.voter_age ?? (typeof computedAge === 'number' && computedAge >= 18 ? computedAge : null),
      faceVerificationStatus: receiptRow.face_verification_status || 'Successful',
      verificationUrl
    };

    let smsNotif = null;
    let emailNotif = null;

    if (channelReq === 'sms' || channelReq === 'both') {
      smsNotif = await sendRealSms({
        voterId: voter.id,
        toMobile: voter.mobile,
        body: `Your vote has been successfully recorded in ElectraChain. Your receipt reference number is ${receiptPayload.receiptCode}. View your secure receipt: ${verificationUrl}`,
        triggerType: 'vote_accepted',
        safeSummary: `Retry SMS confirmation for ${receiptPayload.electionId} (Receipt ${receiptPayload.receiptCode})`
      });
    }

    if (channelReq === 'email' || channelReq === 'both') {
      let pdfBuffer: Buffer | null = null;
      try {
        pdfBuffer = await generateReceiptPdfBuffer(receiptPayload, verificationUrl);
      } catch (pdfErr) {
        console.warn('[receipts/resend] PDF generation warning:', pdfErr);
      }

      emailNotif = await sendRealEmail({
        voterId: voter.id,
        toEmail: voter.email,
        subject: 'ElectraChain – Your Voting Confirmation Receipt',
        text: generateReceiptEmailText(receiptPayload, verificationUrl),
        html: generateReceiptEmailHtml(receiptPayload, verificationUrl),
        ...(pdfBuffer
          ? {
              attachments: [
                {
                  filename: `ElectraChain-Receipt-${receiptPayload.receiptCode}.pdf`,
                  content: pdfBuffer,
                  contentType: 'application/pdf'
                }
              ]
            }
          : {}),
        triggerType: 'vote_accepted',
        safeSummary: `Retry Email & PDF receipt (Receipt ${receiptPayload.receiptCode})`
      });
    }

    const nextSmsStatus = smsNotif ? (smsNotif.delivered ? 'Sent' : 'Failed') : receiptRow.sms_delivery_status || 'Pending';
    const nextEmailStatus = emailNotif
      ? emailNotif.delivered
        ? 'Sent'
        : 'Failed'
      : receiptRow.email_delivery_status || 'Pending';
    const nextSmsFailure = smsNotif
      ? smsNotif.delivered
        ? null
        : smsNotif.failureMessage || 'SMS delivery failed'
      : receiptRow.sms_failure_reason;
    const nextEmailFailure = emailNotif
      ? emailNotif.delivered
        ? null
        : emailNotif.failureMessage || 'Email delivery failed'
      : receiptRow.email_failure_reason;
    const smsSentNow = smsNotif?.delivered ? new Date().toISOString() : null;
    const emailSentNow = emailNotif?.delivered ? new Date().toISOString() : null;

    db.prepare(`
      UPDATE receipts
      SET sms_delivery_status = ?, email_delivery_status = ?,
          sms_failure_reason = ?, email_failure_reason = ?,
          sms_delivered_at = COALESCE(?, sms_delivered_at),
          email_delivered_at = COALESCE(?, email_delivered_at)
      WHERE receipt_code = ?
    `).run(
      nextSmsStatus,
      nextEmailStatus,
      nextSmsFailure,
      nextEmailFailure,
      smsSentNow,
      emailSentNow,
      receiptRow.receipt_code
    );

    const updatedRow = db.prepare('SELECT * FROM receipts WHERE receipt_code = ?').get(receiptRow.receipt_code) as Record<string, any>;

    addAuditLog(
      'RECEIPT_DELIVERY_RETRY',
      maskEpic(voter.epic_number),
      `Retried ${channelReq.toUpperCase()} delivery for receipt ${receiptRow.receipt_code}: SMS=${nextSmsStatus}, Email=${nextEmailStatus}`
    );

    res.json({
      success: Boolean((smsNotif && smsNotif.delivered) || (emailNotif && emailNotif.delivered)),
      receipt: {
        ...receiptPayload,
        smsDeliveryStatus: updatedRow.sms_delivery_status || 'Pending',
        emailDeliveryStatus: updatedRow.email_delivery_status || 'Pending',
        smsFailureReason: updatedRow.sms_failure_reason || undefined,
        emailFailureReason: updatedRow.email_failure_reason || undefined,
        smsDeliveredAt: updatedRow.sms_delivered_at || undefined,
        emailDeliveredAt: updatedRow.email_delivered_at || undefined
      },
      notifications: { sms: smsNotif, email: emailNotif }
    });
  });

  // ============================================================
  // 9. BLOCKCHAIN EXPLORER, TAMPER SIMULATION & RESTORE (PRESERVED!)
  // ============================================================
  router.get('/blockchain', (_req, res) => {
    syncElectionConfirmedVoteCounts();
    res.json({
      success: true,
      blocks: getBlocksWithTransactions(),
      integrity: checkBlockchainIntegrity(),
      ledgerStats: computeBlockchainLedgerStats()
    });
  });

  router.get('/ledger/stats', (_req, res) => {
    syncElectionConfirmedVoteCounts();
    res.json({
      success: true,
      ledgerStats: computeBlockchainLedgerStats()
    });
  });

  router.post('/blockchain/tamper', (req, res) => {
    const blockNum = Number(req.body?.blockNumber ?? 1);
    const tx = db
      .prepare('SELECT * FROM ballot_transactions WHERE block_number = ? LIMIT 1')
      .get(blockNum) as Record<string, any> | undefined;

    if (!tx) {
      res.status(400).json({ success: false, message: `No transactions found in Block #${blockNum} to tamper.` });
      return;
    }

    db.prepare(
      `UPDATE ballot_transactions
       SET tx_hash = '0xTAMPERED_INVALID_HASH_DEADBEEF', ballot_commitment = '0xTAMPERED_MALICIOUS_PAYLOAD'
       WHERE tx_hash = ?`
    ).run(tx.tx_hash);

    addSecurityAlert(
      'critical',
      'BLOCKCHAIN_TAMPER',
      `CRITICAL INTEGRITY FAILURE: Block #${blockNum} contents were modified! Merkle root and block hash validation failed.`,
      `${getClientIp(req)} (Demo Simulation)`
    );
    addAuditLog('TAMPER_DETECTED', 'Integrity Sentinel', `Cryptographic mismatch detected on Block #${blockNum}`);

    res.json({
      success: true,
      blocks: getBlocksWithTransactions(),
      integrity: checkBlockchainIntegrity()
    });
  });

  router.post('/blockchain/restore', (_req, res) => {
    // Re-sync any tampered block hashes/transactions by restoring valid state
    const tampered = db
      .prepare(`SELECT * FROM ballot_transactions WHERE tx_hash = '0xTAMPERED_INVALID_HASH_DEADBEEF'`)
      .all() as Record<string, any>[];

    if (tampered.length > 0) {
      // Restore seeded initial blocks cleanly
      resetAllDemoData();
    }
    addAuditLog('LEDGER_RESTORED', 'System Admin', 'Blockchain ledger re-synchronized and cryptographic validity restored');
    res.json({
      success: true,
      blocks: getBlocksWithTransactions(),
      integrity: checkBlockchainIntegrity()
    });
  });

  // ============================================================
  // 10. VOTER IDENTITY LOOKUP (PRESERVED)
  // ============================================================
  router.get('/voters/lookup/:epic', (req, res) => {
    const clean = decodeURIComponent(req.params.epic || '').trim().toUpperCase();
    const rawVoter = db.prepare('SELECT * FROM voters WHERE UPPER(epic_number) = ?').get(clean) as
      | Record<string, any>
      | undefined;
    const voter = autoVerifyEligibleCitizenRow(rawVoter);

    if (!voter) {
      res.json({
        found: false,
        isEligible: false,
        status: 'NOT_FOUND',
        notes: 'Voter ID / EPIC number not found in electoral roll. Please register first.'
      });
      return;
    }

    const isEligible = voter.verification_status === 'verified' && Boolean(voter.is_registered_for_election);
    res.json({
      found: true,
      voter: formatVoterRow(voter),
      isEligible,
      status: String(voter.verification_status).toUpperCase(),
      notes: isEligible
        ? voter.is_demo_account
          ? 'Identity confirmed in DEMO test registry. Eligible for matching DEMO constituency elections.'
          : 'Identity verified in electoral roll. Eligible for matching constituency elections.'
        : voter.verification_status === 'pending'
          ? 'Identity record found, but verification is pending contact/document/officer approval.'
          : `Identity record status is ${String(voter.verification_status).toUpperCase()}.`
    });
  });

  // ============================================================
  // 11. ADMINISTRATOR & VERIFICATION OFFICER ROUTES (RBAC)
  // ============================================================
  router.get('/admin/overview', requireOfficerOrAdmin, (_req, res) => {
    const voters = (db.prepare('SELECT * FROM voters ORDER BY registered_at DESC').all() as Record<string, any>[]).map(
      formatVoterRow
    );
    const documents = (
      db
        .prepare(`
          SELECT d.*, v.full_name as voter_name, v.epic_number
          FROM identity_documents d
          JOIN voters v ON v.id = d.voter_id
          ORDER BY d.uploaded_at DESC
        `)
        .all() as Record<string, any>[]
    ).map(d => ({
      id: d.id,
      voterId: d.voter_id,
      voterName: d.voter_name,
      epicNumber: d.epic_number,
      fileName: d.file_name,
      mimeType: d.mime_type,
      fileSize: Number(d.file_size),
      uploadedAt: d.uploaded_at,
      ocrStatus: d.ocr_status,
      ocrExtractedEpic: d.ocr_extracted_epic || undefined,
      ocrExtractedName: d.ocr_extracted_name || undefined,
      discrepancies: JSON.parse(d.discrepancies_json || '[]'),
      reviewStatus: d.review_status,
      reviewedBy: d.reviewed_by || undefined,
      reviewedAt: d.reviewed_at || undefined,
      reviewReason: d.review_reason || undefined,
      retentionExpiresAt: d.retention_expires_at
    }));

    const faceReviews = (
      db
        .prepare(`
          SELECT f.*, v.full_name as voter_name, v.epic_number
          FROM face_verifications f
          JOIN voters v ON v.id = f.voter_id
          WHERE f.outcome IN ('manual_review', 'failed') OR f.purpose = 'manual_review_request'
          ORDER BY f.created_at DESC
          LIMIT 50
        `)
        .all() as Record<string, any>[]
    ).map(f => ({
      id: f.id,
      voterId: f.voter_id,
      voterName: f.voter_name,
      epicNumber: f.epic_number,
      electionId: f.election_id || undefined,
      purpose: f.purpose,
      consentGiven: Boolean(f.consent_given),
      livenessPassed: Boolean(f.liveness_passed),
      blinkCount: Number(f.blink_count),
      motionScore: Number(f.motion_score),
      similarityScore: Number(f.similarity_score),
      threshold: Number(f.threshold),
      outcome: f.outcome,
      reason: f.reason,
      createdAt: f.created_at,
      reviewedBy: f.reviewed_by || undefined,
      reviewedAt: f.reviewed_at || undefined,
      reviewDecision: f.review_decision || 'pending'
    }));

    const notifications = (
      db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 60').all() as Record<string, any>[]
    ).map(n => ({
      id: n.id,
      voterId: n.voter_id,
      channel: n.channel,
      triggerType: n.trigger_type,
      recipientMasked: n.recipient_masked,
      subject: n.subject || undefined,
      summary: n.summary,
      provider: n.provider,
      providerMessageId: n.provider_message_id || undefined,
      status: n.status,
      failureCode: n.failure_code || undefined,
      failureMessage: n.failure_message || undefined,
      retryCount: Number(n.retry_count || 0),
      createdAt: n.created_at,
      updatedAt: n.updated_at
    }));

    const constituencies = (
      db.prepare('SELECT * FROM constituencies ORDER BY name ASC').all() as Record<string, any>[]
    ).map(c => ({
      id: c.id,
      officialCode: c.official_code,
      name: c.name,
      district: c.district,
      state: c.state,
      sourceReference: c.source_reference,
      verificationStatus: c.verification_status,
      updatedAt: c.updated_at
    }));

    syncElectionConfirmedVoteCounts();
    const ledgerStats = computeBlockchainLedgerStats();
    const elections = (
      db.prepare('SELECT * FROM elections ORDER BY updated_at DESC').all() as Record<string, any>[]
    ).map(r => formatElectionRow(r, ledgerStats));

    res.json({
      success: true,
      voters,
      documents,
      faceReviews,
      notifications,
      constituencies,
      elections,
      ledgerStats,
      providerStatus: getProviderStatus()
    });
  });

  router.post('/admin/providers/configure-email', requireOfficerOrAdmin, async (req, res) => {
    if (!['admin', 'system_admin'].includes(req.auth!.role)) {
      res.status(403).json({ success: false, message: 'Administrator role required to configure OTP gateways.' });
      return;
    }
    const body = req.body || {};
    const mode = body.mode;
    if (mode !== 'gmail' && mode !== 'smtp' && mode !== 'resend') {
      res.status(400).json({ success: false, message: 'Email mode must be "gmail", "smtp", or "resend".' });
      return;
    }
    const result = await saveVerifiedEmailGatewayConfig({
      mode,
      gmailUser: body.gmailUser,
      gmailAppPassword: body.gmailAppPassword,
      smtpHost: body.smtpHost,
      smtpPort: body.smtpPort ? Number(body.smtpPort) : undefined,
      smtpUser: body.smtpUser,
      smtpPass: body.smtpPass,
      smtpFrom: body.smtpFrom,
      resendApiKey: body.resendApiKey,
      resendFrom: body.resendFrom
    });
    if (!result.ok) {
      res.status(400).json({ success: false, message: result.message });
      return;
    }
    addAuditLog(
      'ADMIN_EMAIL_GATEWAY_CONFIGURED',
      req.auth!.voter.epic_number,
      `Email OTP gateway verified & saved (${result.provider}: ${result.maskedAccount || 'configured'}).`
    );
    res.json({
      success: true,
      message: result.message,
      providerStatus: getProviderStatus()
    });
  });

  router.post('/admin/providers/configure-sms', requireOfficerOrAdmin, async (req, res) => {
    if (!['admin', 'system_admin'].includes(req.auth!.role)) {
      res.status(403).json({ success: false, message: 'Administrator role required to configure OTP gateways.' });
      return;
    }
    const body = req.body || {};
    const provider = body.provider;
    if (provider !== 'fast2sms' && provider !== 'msg91' && provider !== 'twilio') {
      res.status(400).json({ success: false, message: 'SMS provider must be "fast2sms", "msg91", or "twilio".' });
      return;
    }
    const result = await saveVerifiedSmsGatewayConfig({
      provider,
      fast2smsApiKey: body.fast2smsApiKey,
      fast2smsTemplateId: body.fast2smsTemplateId,
      msg91AuthKey: body.msg91AuthKey,
      msg91TemplateId: body.msg91TemplateId,
      msg91SenderId: body.msg91SenderId,
      twilioSid: body.twilioSid,
      twilioAuthToken: body.twilioAuthToken,
      twilioFromNumber: body.twilioFromNumber
    });
    if (!result.ok) {
      res.status(400).json({ success: false, message: result.message });
      return;
    }
    addAuditLog(
      'ADMIN_SMS_GATEWAY_CONFIGURED',
      req.auth!.voter.epic_number,
      `SMS OTP gateway verified & saved (${result.provider}: ${result.maskedAccount || 'configured'}).`
    );
    res.json({
      success: true,
      message: result.message,
      providerStatus: getProviderStatus()
    });
  });

  router.post('/admin/providers/test-email', requireOfficerOrAdmin, async (req, res) => {
    if (!['admin', 'system_admin'].includes(req.auth!.role)) {
      res.status(403).json({ success: false, message: 'Administrator role required to run gateway delivery tests.' });
      return;
    }
    const toEmail = String(req.body?.toEmail || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      res.status(400).json({ success: false, message: 'Enter a valid recipient email address.' });
      return;
    }
    const delivery = await sendRealEmail({
      voterId: req.auth!.voter.id,
      toEmail,
      subject: 'ElectraChain — Email Gateway Connectivity Check',
      text: 'This is a connectivity verification email from ElectraChain Voting System. Your Email OTP delivery gateway is working properly.',
      triggerType: 'email_verification',
      safeSummary: `Admin connectivity test email sent to ${maskEmail(toEmail)}`
    });
    if (!delivery.delivered) {
      res.status(delivery.providerConfigured ? 502 : 503).json({
        success: false,
        message: delivery.failureMessage || 'Test email delivery failed.'
      });
      return;
    }
    res.json({
      success: true,
      message: `Test email accepted by ${delivery.provider} for ${maskEmail(toEmail)}. Check inbox/spam.`
    });
  });

  router.post('/admin/providers/test-sms', requireOfficerOrAdmin, async (req, res) => {
    if (!['admin', 'system_admin'].includes(req.auth!.role)) {
      res.status(403).json({ success: false, message: 'Administrator role required to run gateway delivery tests.' });
      return;
    }
    const toMobile = String(req.body?.toMobile || '').trim();
    if (toMobile.replace(/\D/g, '').length < 10) {
      res.status(400).json({ success: false, message: 'Enter a valid 10-digit mobile number (or E.164 format).' });
      return;
    }
    const testCode = generateSecureOtp();
    const delivery = await sendRealSms({
      voterId: req.auth!.voter.id,
      toMobile,
      otpCode: testCode,
      body: `ElectraChain Gateway Test Verification Code: ${testCode}.`,
      triggerType: 'mobile_verification',
      safeSummary: `Admin connectivity test SMS sent to ${maskMobile(toMobile)}`
    });
    if (!delivery.delivered) {
      res.status(delivery.providerConfigured ? 502 : 503).json({
        success: false,
        message: delivery.failureMessage || 'Test SMS delivery failed.'
      });
      return;
    }
    res.json({
      success: true,
      message: `Test SMS accepted by ${delivery.provider} for ${maskMobile(toMobile)}.`
    });
  });

  router.delete('/admin/providers/:type', requireOfficerOrAdmin, (req, res) => {
    if (!['admin', 'system_admin'].includes(req.auth!.role)) {
      res.status(403).json({ success: false, message: 'Administrator role required to modify OTP gateways.' });
      return;
    }
    const type = req.params.type;
    if (type !== 'email' && type !== 'sms') {
      res.status(400).json({ success: false, message: 'Gateway type must be "email" or "sms".' });
      return;
    }
    clearStoredGatewayConfig(type);
    addAuditLog('ADMIN_GATEWAY_CLEARED', req.auth!.voter.epic_number, `Cleared saved ${type.toUpperCase()} gateway settings.`);
    res.json({
      success: true,
      message: `Saved ${type.toUpperCase()} gateway settings cleared.`,
      providerStatus: getProviderStatus()
    });
  });

  router.post('/admin/voters/:id/status', requireOfficerOrAdmin, (req, res) => {
    const { status, constituencyVerified } = req.body || {};
    const allowed = ['verified', 'pending', 'needs_correction', 'rejected', 'ineligible'];
    if (!allowed.includes(status)) {
      res.status(400).json({ success: false, message: 'Invalid verification status.' });
      return;
    }

    const voter = db.prepare('SELECT * FROM voters WHERE id = ?').get(req.params.id) as Record<string, any> | undefined;
    if (!voter) {
      res.status(404).json({ success: false, message: 'Voter not found.' });
      return;
    }

    const isApproved = status === 'verified';
    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE voters
       SET verification_status = ?,
           is_registered_for_election = ?,
           constituency_verified = ?,
           mobile_verified = CASE WHEN ? = 1 THEN 1 ELSE mobile_verified END,
           mobile_verified_at = CASE WHEN ? = 1 AND mobile_verified = 0 THEN ? ELSE mobile_verified_at END,
           email_verified = CASE WHEN ? = 1 THEN 1 ELSE email_verified END,
           email_verified_at = CASE WHEN ? = 1 AND email_verified = 0 THEN ? ELSE email_verified_at END
       WHERE id = ?`
    ).run(
      status,
      isApproved ? 1 : 0,
      constituencyVerified ?? (isApproved ? 1 : 0),
      isApproved ? 1 : 0,
      isApproved ? 1 : 0,
      nowIso,
      isApproved ? 1 : 0,
      isApproved ? 1 : 0,
      nowIso,
      voter.id
    );

    addAuditLog(
      'VOTER_STATUS_CHANGED',
      req.auth!.voter.epic_number,
      `Officer set voter ${voter.epic_number} status to ${String(status).toUpperCase()}`
    );

    const updated = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    res.json({ success: true, voter: formatVoterRow(updated) });
  });

  router.post('/admin/documents/:id/review', requireOfficerOrAdmin, (req, res) => {
    const { decision, reason } = req.body || {};
    if (decision !== 'approved' && decision !== 'rejected') {
      res.status(400).json({ success: false, message: 'Decision must be "approved" or "rejected".' });
      return;
    }

    const doc = db.prepare('SELECT * FROM identity_documents WHERE id = ?').get(req.params.id) as
      | Record<string, any>
      | undefined;
    if (!doc) {
      res.status(404).json({ success: false, message: 'Identity document not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const reviewer = req.auth!.voter.epic_number;
    db.prepare(
      `UPDATE identity_documents
       SET review_status = ?, reviewed_by = ?, reviewed_at = ?, review_reason = ?
       WHERE id = ?`
    ).run(decision, reviewer, nowIso, String(reason || ''), doc.id);

    db.prepare(
      `UPDATE voters
       SET document_status = ?, verification_status = CASE WHEN ? = 'approved' THEN 'verified' ELSE 'needs_correction' END,
           is_registered_for_election = CASE WHEN ? = 'approved' THEN 1 ELSE 0 END,
           constituency_verified = CASE WHEN ? = 'approved' THEN 1 ELSE constituency_verified END
       WHERE id = ?`
    ).run(decision, decision, decision, decision, doc.voter_id);

    addAuditLog(
      'DOCUMENT_REVIEW_DECISION',
      reviewer,
      `Document ${doc.id} marked ${decision.toUpperCase()}. Reason: ${reason || 'Officer verified'}`
    );

    res.json({ success: true, message: `Document review recorded as ${decision}.` });
  });

  router.post('/admin/face-reviews/:id/decision', requireOfficerOrAdmin, (req, res) => {
    const { decision, reason } = req.body || {};
    if (decision !== 'approved' && decision !== 'rejected') {
      res.status(400).json({ success: false, message: 'Decision must be "approved" or "rejected".' });
      return;
    }

    const row = db.prepare('SELECT * FROM face_verifications WHERE id = ?').get(req.params.id) as
      | Record<string, any>
      | undefined;
    if (!row) {
      res.status(404).json({ success: false, message: 'Identity review request not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const reviewer = req.auth!.voter.epic_number;
    const finalReason = String(
      reason ||
        (decision === 'approved'
          ? 'Identity approved by Verification Officer.'
          : 'Manual identity verification rejected by Verification Officer.')
    );

    db.prepare(
      `UPDATE face_verifications
       SET review_decision = ?, reviewed_by = ?, reviewed_at = ?, reason = ?
       WHERE id = ?`
    ).run(decision, reviewer, nowIso, finalReason, row.id);

    // Resolve any older pending checks/requests for this same voter so stale items do not linger in the queue
    db.prepare(
      `UPDATE face_verifications
       SET review_decision = ?, reviewed_by = ?, reviewed_at = ?
       WHERE voter_id = ? AND id != ? AND review_decision = 'pending'`
    ).run(decision, reviewer, nowIso, row.voter_id, row.id);

    if (decision === 'approved') {
      db.prepare(
        `UPDATE voters
         SET face_review_status = 'manual_approved',
             verification_status = 'verified',
             is_registered_for_election = 1,
             constituency_verified = 1
         WHERE id = ?`
      ).run(row.voter_id);
    } else {
      db.prepare('UPDATE voters SET face_review_status = ? WHERE id = ?').run('rejected', row.voter_id);
    }

    if (decision === 'approved') {
      const reasonLower = String(row.reason || '').toLowerCase();
      if (reasonLower.includes('offline mobile')) {
        db.prepare('UPDATE voters SET mobile_verified = 1, mobile_verified_at = COALESCE(mobile_verified_at, ?) WHERE id = ?').run(
          nowIso,
          row.voter_id
        );
      } else if (reasonLower.includes('offline email')) {
        db.prepare('UPDATE voters SET email_verified = 1, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?').run(
          nowIso,
          row.voter_id
        );
      }
    }

    const updatedVoter = db.prepare('SELECT * FROM voters WHERE id = ?').get(row.voter_id) as Record<string, any> | undefined;
    if (updatedVoter) {
      db.prepare(`
        INSERT INTO notifications (
          id, voter_id, channel, trigger_type, recipient_masked, subject, summary,
          provider, provider_message_id, status, retry_count, created_at, updated_at
        ) VALUES (?, ?, 'in_app', 'officer_identity_decision', ?, ?, ?, 'ElectraChain Officer Queue', ?, 'delivered', 0, ?, ?)
      `).run(
        `notif-${crypto.randomUUID()}`,
        row.voter_id,
        updatedVoter.epic_number,
        decision === 'approved' ? 'Identity Approved by Officer — Ready to Vote' : 'Identity Review Rejected by Officer',
        decision === 'approved'
          ? `Verification Officer ${reviewer} approved your manual identity request. Open Voting Booth to cast your vote.`
          : `Verification Officer ${reviewer} rejected your manual identity review. Re-enroll in Dashboard or contact support.`,
        row.id,
        nowIso,
        nowIso
      );
    }

    addAuditLog(
      'IDENTITY_REVIEW_DECISION',
      reviewer,
      `Manual identity review ${row.id} ${decision.toUpperCase()} for voter ${updatedVoter?.epic_number || row.voter_id}`
    );

    res.json({
      success: true,
      decision,
      message:
        decision === 'approved'
          ? `Approved! ${updatedVoter?.full_name || 'Voter'} (${updatedVoter?.epic_number || row.voter_id}) can now unlock the ballot and vote.`
          : `Rejected! ${updatedVoter?.full_name || 'Voter'} (${updatedVoter?.epic_number || row.voter_id}) was rejected and ballot access remains blocked.`,
      voter: updatedVoter ? formatVoterRow(updatedVoter) : undefined
    });
  });

  router.post('/admin/constituencies', requireOfficerOrAdmin, (req, res) => {
    const { officialCode, name, district, state, sourceReference, verificationStatus } = req.body || {};
    if (!officialCode || !name || !district || !state || !sourceReference) {
      res.status(400).json({ success: false, message: 'All constituency fields and source reference are required.' });
      return;
    }
    const id = `const-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    db.prepare(`
      INSERT INTO constituencies (id, official_code, name, district, state, source_reference, verification_status, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      String(officialCode).trim().toUpperCase(),
      String(name).trim(),
      String(district).trim(),
      String(state).trim(),
      String(sourceReference).trim(),
      verificationStatus === 'verified' ? 'verified' : 'demo',
      nowIso
    );

    ensureActiveElectionForConstituency({
      id,
      name: String(name).trim(),
      district: String(district).trim(),
      state: String(state).trim()
    });

    addAuditLog('CONSTITUENCY_ADDED', req.auth!.voter.epic_number, `Constituency "${name}" (${officialCode}) added with source: ${sourceReference}`);
    res.status(201).json({ success: true, id });
  });

  // ============================================================
  // CANDIDATE REGISTRATION & PROFILE MANAGEMENT (REGISTERED ONLY)
  // ============================================================
  router.post('/candidates', requireAuth, (req, res) => {
    const {
      electionId,
      constituencyId,
      constituency,
      name,
      party,
      symbol,
      symbolIcon,
      age,
      education,
      developmentPlans,
      manifesto,
      avatarUrl
    } = req.body || {};

    const cleanName = String(name || '').trim();
    const cleanParty = String(party || '').trim();
    const cleanSymbol = String(symbol || '').trim();
    const cleanEducation = String(education || '').trim();
    const cleanPlans = String(developmentPlans || '').trim();
    const numericAge = Number(age);

    if (cleanName.length < 2) {
      res.status(400).json({ success: false, message: 'Candidate full name must be at least 2 characters.' });
      return;
    }
    if (!cleanParty) {
      res.status(400).json({ success: false, message: 'Party or independent affiliation is required.' });
      return;
    }
    if (!cleanSymbol) {
      res.status(400).json({ success: false, message: 'Election symbol name is required.' });
      return;
    }
    if (!Number.isFinite(numericAge) || numericAge < 18 || numericAge > 110) {
      res.status(400).json({ success: false, message: 'Candidate age must be between 18 and 110.' });
      return;
    }
    if (!cleanEducation) {
      res.status(400).json({ success: false, message: 'Candidate education / qualification is required.' });
      return;
    }
    if (!cleanPlans) {
      res.status(400).json({ success: false, message: 'Constituency development plan summary is required.' });
      return;
    }

    let targetElec = electionId
      ? (db.prepare('SELECT * FROM elections WHERE id = ?').get(String(electionId)) as Record<string, any> | undefined)
      : undefined;

    if (!targetElec) {
      const targetConstId = constituencyId || req.auth!.voter.constituency_id || null;
      const targetConstName = constituency || req.auth!.voter.constituency || 'Mumbai South (Lok Sabha)';
      const resolvedElecId = ensureActiveElectionForConstituency({
        id: targetConstId,
        name: targetConstName,
        district: req.auth!.voter.district,
        state: req.auth!.voter.state
      });
      targetElec = db.prepare('SELECT * FROM elections WHERE id = ?').get(resolvedElecId) as Record<string, any> | undefined;
    }

    if (!targetElec) {
      res.status(404).json({ success: false, message: 'Target constituency election could not be resolved.' });
      return;
    }

    const manifestoItems = Array.isArray(manifesto)
      ? manifesto.map((m: any) => String(m || '').trim()).filter(Boolean)
      : String(manifesto || '')
          .split(/\r?\n|,/)
          .map(m => m.trim())
          .filter(Boolean);

    let existingCandidates: any[] = [];
    try {
      existingCandidates = JSON.parse(targetElec.candidates_json || '[]');
      if (!Array.isArray(existingCandidates)) existingCandidates = [];
    } catch {
      existingCandidates = [];
    }

    const palette = ['#3B82F6', '#F59E0B', '#10B981', '#8B5CF6', '#EC4899', '#0EA5E9'];
    const nowIso = new Date().toISOString();
    const safeAvatar =
      typeof avatarUrl === 'string' &&
      (avatarUrl.startsWith('data:image/') || avatarUrl.startsWith('https://'))
        ? avatarUrl
        : '';

    const newCandidate = {
      id: `cand-reg-${crypto.randomUUID().slice(0, 8)}`,
      electionId: targetElec.id,
      constituencyId: targetElec.constituency_id || constituencyId || undefined,
      name: cleanName,
      party: cleanParty,
      symbol: cleanSymbol,
      symbolIcon: String(symbolIcon || '🌟').trim() || '🌟',
      avatarUrl: safeAvatar,
      age: Math.floor(numericAge),
      education: cleanEducation,
      manifesto: manifestoItems.length > 0 ? manifestoItems : [cleanPlans],
      developmentPlans: cleanPlans,
      color: palette[existingCandidates.length % palette.length],
      approvalStatus: 'approved',
      registeredBy: req.auth!.voter.id,
      registeredAt: nowIso
    };

    const updatedList = [...existingCandidates, newCandidate];
    db.prepare('UPDATE elections SET candidates_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(updatedList),
      nowIso,
      targetElec.id
    );

    addAuditLog(
      'CANDIDATE_REGISTERED',
      req.auth!.voter.epic_number,
      `Registered candidate "${cleanName}" (${cleanParty}) for ${targetElec.constituency}`
    );

    const updatedElec = db.prepare('SELECT * FROM elections WHERE id = ?').get(targetElec.id) as Record<string, any>;
    res.status(201).json({
      success: true,
      message: `Candidate "${cleanName}" registered for ${targetElec.constituency}.`,
      candidate: newCandidate,
      election: formatElectionRow(updatedElec)
    });
  });

  router.delete('/candidates/:electionId/:candidateId', requireAuth, (req, res) => {
    const elec = db.prepare('SELECT * FROM elections WHERE id = ?').get(req.params.electionId) as
      | Record<string, any>
      | undefined;
    if (!elec) {
      res.status(404).json({ success: false, message: 'Election not found.' });
      return;
    }

    let list: any[] = [];
    try {
      list = JSON.parse(elec.candidates_json || '[]');
    } catch {
      list = [];
    }

    const candidate = list.find(c => c.id === req.params.candidateId);
    if (!candidate) {
      res.status(404).json({ success: false, message: 'Candidate not found.' });
      return;
    }

    const isPrivileged = ['admin', 'verification_officer', 'system_admin'].includes(req.auth!.role);
    const isOwner = candidate.registeredBy && candidate.registeredBy === req.auth!.voter.id;
    if (!isPrivileged && !isOwner) {
      res.status(403).json({
        success: false,
        message: 'Only an Election Officer or the user who registered this candidate can remove them.'
      });
      return;
    }

    const nextList = list.filter(c => c.id !== req.params.candidateId);
    db.prepare('UPDATE elections SET candidates_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(nextList),
      new Date().toISOString(),
      elec.id
    );

    addAuditLog(
      'CANDIDATE_REMOVED',
      req.auth!.voter.epic_number,
      `Removed candidate "${candidate.name}" from ${elec.constituency}`
    );

    res.json({ success: true, message: `Candidate "${candidate.name}" removed.` });
  });

  router.post('/admin/elections', requireOfficerOrAdmin, async (req, res) => {
    const {
      title,
      type,
      description,
      constituencyId,
      constituency,
      state,
      district,
      startDate,
      endDate,
      timezone,
      status,
      sourceType,
      sourceReference,
      isDemo,
      candidates
    } = req.body || {};

    if (!title || !constituency || !sourceReference) {
      res.status(400).json({
        success: false,
        message: 'Election title, constituency, and official/admin source reference are required.'
      });
      return;
    }

    const elecId = `elec-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const resolvedStart = startDate || nowIso;
    const resolvedEnd = endDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const demoFlag = Boolean(isDemo) && sourceType === 'demo';
    const verificationState = demoFlag ? 'demo' : 'verified';

    const candList = Array.isArray(candidates)
      ? candidates
          .filter((c: any) => c && String(c.name || '').trim().length > 0)
          .map((c: any, idx: number) => ({
            id: `cand-reg-${Date.now()}-${idx + 1}`,
            electionId: elecId,
            constituencyId: constituencyId || undefined,
            name: String(c.name).trim(),
            party: String(c.party || 'Independent').trim(),
            symbol: String(c.symbol || (idx === 0 ? 'Torch of Unity' : 'Wheel of Progress')).trim(),
            symbolIcon: String(c.symbolIcon || (idx === 0 ? '🌟' : '⚙️')).trim(),
            avatarUrl: typeof c.avatarUrl === 'string' ? c.avatarUrl : '',
            age: Number(c.age || 35),
            education: String(c.education || 'Registered Candidate').trim(),
            manifesto: Array.isArray(c.manifesto) && c.manifesto.length > 0 ? c.manifesto : ['Constituency governance & public service'],
            developmentPlans: String(c.developmentPlans || 'Constituency development plan.').trim(),
            color: idx % 2 === 0 ? '#3B82F6' : '#F59E0B',
            approvalStatus: 'approved',
            registeredBy: req.auth!.voter.id,
            registeredAt: nowIso
          }))
      : [];

    db.prepare(`
      INSERT INTO elections (
        id, title, type, description, state, district, constituency_id, constituency,
        start_date, end_date, timezone, status, total_eligible_voters, total_votes_cast,
        candidates_json, results_published, source_type, source_reference, verification_state,
        last_synced_at, is_demo, max_selections, created_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 5000, 0, ?, 0, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      elecId,
      String(title).trim(),
      String(type || 'Demo'),
      String(description || 'Administrator-scheduled election record.'),
      String(state || 'Maharashtra'),
      String(district || 'Mumbai City'),
      constituencyId || null,
      String(constituency).trim(),
      resolvedStart,
      resolvedEnd,
      String(timezone || 'Asia/Kolkata'),
      String(status || 'active'),
      JSON.stringify(candList),
      String(sourceType || (demoFlag ? 'demo' : 'admin_verified')),
      String(sourceReference).trim(),
      verificationState,
      nowIso,
      demoFlag ? 1 : 0,
      req.auth!.voter.epic_number,
      nowIso
    );

    addAuditLog(
      'ELECTION_CREATED',
      req.auth!.voter.epic_number,
      `Election "${title}" created (Source: ${sourceReference}, Status: ${status || 'active'}, Demo: ${demoFlag})`
    );

    // Notify eligible constituency voters via real SMS/Email boundary (honest delivery tracking!)
    const eligibleVoters = db
      .prepare('SELECT * FROM voters WHERE verification_status = ? AND is_demo_account = 0')
      .all('verified') as Record<string, any>[];

    let notifiedCount = 0;
    for (const v of eligibleVoters) {
      const sameConst =
        (constituencyId && v.constituency_id === constituencyId) ||
        normalizeConstituencyName(v.constituency) === normalizeConstituencyName(String(constituency));
      if (!sameConst) continue;
      notifiedCount++;
      if (v.mobile_verified) {
        await sendRealSms({
          voterId: v.id,
          toMobile: v.mobile,
          body: `ElectraChain Notice: "${title}" scheduled for ${constituency}. Window: ${new Date(resolvedStart).toLocaleDateString()} to ${new Date(resolvedEnd).toLocaleDateString()}.`,
          triggerType: 'election_scheduled',
          safeSummary: `Election schedule notice SMS for ${elecId}`
        });
      }
      if (v.email_verified) {
        await sendRealEmail({
          voterId: v.id,
          toEmail: v.email,
          subject: `ElectraChain Election Notice: ${title}`,
          text: `Election: ${title}\nConstituency: ${constituency}\nSource: ${sourceReference}\nVoting Window: ${resolvedStart} to ${resolvedEnd} (${timezone || 'Asia/Kolkata'})`,
          triggerType: 'election_scheduled',
          safeSummary: `Election schedule notice email for ${elecId}`
        });
      }
    }

    const created = db.prepare('SELECT * FROM elections WHERE id = ?').get(elecId) as Record<string, any>;
    res.status(201).json({
      success: true,
      election: formatElectionRow(created),
      notifiedEligibleVoters: notifiedCount
    });
  });

  router.patch('/admin/elections/:id/status', requireOfficerOrAdmin, (req, res) => {
    const { status, resultsPublished } = req.body || {};
    const elec = db.prepare('SELECT * FROM elections WHERE id = ?').get(req.params.id) as Record<string, any> | undefined;
    if (!elec) {
      res.status(404).json({ success: false, message: 'Election not found.' });
      return;
    }

    const nextStatus = status || elec.status;
    const nextPub = resultsPublished !== undefined ? (resultsPublished ? 1 : 0) : elec.results_published;

    db.prepare('UPDATE elections SET status = ?, results_published = ?, updated_at = ? WHERE id = ?').run(
      nextStatus,
      nextPub,
      new Date().toISOString(),
      elec.id
    );

    addAuditLog(
      resultsPublished ? 'RESULTS_PUBLISHED' : 'ELECTION_STATUS_UPDATED',
      req.auth!.voter.epic_number,
      `Election ${elec.id} status=${nextStatus}, resultsPublished=${Boolean(nextPub)}`
    );

    const updated = db.prepare('SELECT * FROM elections WHERE id = ?').get(elec.id) as Record<string, any>;
    res.json({ success: true, election: formatElectionRow(updated) });
  });

  router.post('/admin/alerts/:id/resolve', requireOfficerOrAdmin, (req, res) => {
    db.prepare('UPDATE security_alerts SET resolved = 1 WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  });

  router.post('/admin/reset-demo', requireOfficerOrAdmin, (_req, res) => {
    resetAllDemoData();
    addAuditLog('DEMO_RESET', 'System Admin', 'Academic demo database and blockchain ledger reset to baseline.');
    res.json({ success: true, message: 'Demo state reset to baseline.' });
  });

  // =========================================================================
  // CANDIDATE HISTORY & PUBLIC PERFORMANCE (NEUTRAL, SOURCE-BACKED)
  // =========================================================================
  router.get('/candidates/history', (req, res) => {
    const stateFilter = String(req.query.state || '').trim().toLowerCase();
    const constituencyFilter = String(req.query.constituency || '').trim().toLowerCase();
    const partyFilter = String(req.query.party || '').trim().toLowerCase();
    const queryText = String(req.query.q || '').trim().toLowerCase();

    const electionRows = db.prepare('SELECT * FROM elections ORDER BY updated_at DESC').all() as Record<
      string,
      any
    >[];
    const formattedElections = electionRows.map(r => formatElectionRow(r));
    const directory = buildCandidateHistoryDirectory(formattedElections);

    const states = Array.from(new Set(directory.map(r => r.state).filter(Boolean))).sort();
    const constituencies = Array.from(
      new Set(
        directory
          .filter(r => !stateFilter || r.state.toLowerCase() === stateFilter)
          .map(r => r.constituency)
          .filter(Boolean)
      )
    ).sort();
    const parties = Array.from(new Set(directory.map(r => r.party).filter(Boolean))).sort();

    const filtered = directory.filter(rec => {
      if (stateFilter && rec.state.toLowerCase() !== stateFilter) return false;
      if (constituencyFilter && rec.constituency.toLowerCase() !== constituencyFilter) return false;
      if (partyFilter && rec.party.toLowerCase() !== partyFilter) return false;
      if (queryText) {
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
        if (!hay.includes(queryText)) return false;
      }
      return true;
    });

    res.json({
      success: true,
      records: filtered,
      facets: {
        states,
        constituencies,
        parties
      },
      neutralityNotice:
        'ElectraChain maintains strict political neutrality. Records never rank or recommend candidates and display "Data Not Available" whenever verified information is missing.'
    });
  });

  router.post('/candidates/history/research', async (req, res) => {
    const clientIp = req.ip || '127.0.0.1';
    const rl = checkRateLimit(`cand-history:${clientIp}`, 12, 10 * 60 * 1000);
    if (!rl.allowed) {
      res.status(429).json({
        success: false,
        message: 'Too many public record searches. Please try again in a few minutes.'
      });
      return;
    }

    const { candidateName, state, constituency, party } = req.body || {};
    const trimmedName = String(candidateName || '').trim();
    if (trimmedName.length < 2) {
      res.status(400).json({
        success: false,
        message: 'Enter at least 2 characters for the candidate name.'
      });
      return;
    }

    const lookup = await researchCandidatePublicHistory({
      candidateName: trimmedName,
      state: state ? String(state).trim() : undefined,
      constituency: constituency ? String(constituency).trim() : undefined,
      party: party ? String(party).trim() : undefined
    });

    if (!lookup.ok || !lookup.record) {
      res.status(lookup.providerAvailable ? 502 : 503).json({
        success: false,
        providerAvailable: lookup.providerAvailable,
        message: lookup.errorMessage || 'Unable to retrieve public record at this time.'
      });
      return;
    }

    res.json({
      success: true,
      record: lookup.record
    });
  });

  router.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    if (res.headersSent) return;
    const status = typeof err?.status === 'number' ? err.status : 500;
    res.status(status).json({
      success: false,
      message: err?.message || 'Unexpected server error.'
    });
  });

  return router;
}
