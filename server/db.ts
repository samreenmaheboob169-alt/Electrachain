import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  INITIAL_BLOCKS,
  INITIAL_ALERTS,
  INITIAL_AUDIT_LOGS
} from '../src/data/mockData.ts';
import {
  INDIAN_CONSTITUENCIES_DATASET,
  INDIAN_ELECTIONS_DATASET
} from '../src/data/indianElectionsDataset.ts';
import {
  configureSecurityStore,
  hashPassword,
  generateProtectedVoterRef,
  calculateBlockHash,
  calculateMerkleRoot
} from './security.ts';

const DATA_DIR = path.resolve(process.cwd(), 'server_data');
export const PRIVATE_DOCS_DIR = path.resolve(DATA_DIR, 'private_docs');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(PRIVATE_DOCS_DIR)) {
  fs.mkdirSync(PRIVATE_DOCS_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'electrachain.sqlite');
export const db = new DatabaseSync(DB_PATH);

// Enable WAL mode, busy timeout & foreign keys
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA foreign_keys = ON;');

export function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS constituencies (
      id TEXT PRIMARY KEY,
      official_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      district TEXT NOT NULL,
      state TEXT NOT NULL,
      source_reference TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'demo',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS voters (
      id TEXT PRIMARY KEY,
      epic_number TEXT NOT NULL UNIQUE,
      voter_id_protected_ref TEXT NOT NULL,
      full_name TEXT NOT NULL,
      gender TEXT DEFAULT 'Prefer not to say',
      email TEXT NOT NULL UNIQUE,
      mobile TEXT NOT NULL,
      dob TEXT NOT NULL,
      state TEXT DEFAULT 'Maharashtra',
      district TEXT DEFAULT 'Mumbai City',
      constituency_id TEXT DEFAULT 'const-42',
      constituency TEXT NOT NULL,
      constituency_verified INTEGER NOT NULL DEFAULT 0,
      verification_status TEXT NOT NULL DEFAULT 'pending',
      is_registered_for_election INTEGER NOT NULL DEFAULT 0,
      has_voted_elections_json TEXT NOT NULL DEFAULT '[]',
      registered_at TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'voter',
      password_hash TEXT NOT NULL,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER,
      mobile_verified INTEGER NOT NULL DEFAULT 0,
      mobile_verified_at TEXT,
      email_verified INTEGER NOT NULL DEFAULT 0,
      email_verified_at TEXT,
      consent_given INTEGER NOT NULL DEFAULT 0,
      consent_timestamp TEXT,
      document_id TEXT,
      document_status TEXT NOT NULL DEFAULT 'not_submitted',
      ocr_extracted_epic TEXT,
      ocr_extracted_name TEXT,
      ocr_discrepancies_json TEXT NOT NULL DEFAULT '[]',
      face_enrolled INTEGER NOT NULL DEFAULT 0,
      face_review_status TEXT NOT NULL DEFAULT 'not_started',
      is_demo_account INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      voter_id TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY (voter_id) REFERENCES voters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS identity_documents (
      id TEXT PRIMARY KEY,
      voter_id TEXT NOT NULL,
      private_storage_key TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      uploaded_at TEXT NOT NULL,
      ocr_status TEXT NOT NULL DEFAULT 'not_run',
      ocr_extracted_text TEXT,
      ocr_extracted_epic TEXT,
      ocr_extracted_name TEXT,
      discrepancies_json TEXT NOT NULL DEFAULT '[]',
      review_status TEXT NOT NULL DEFAULT 'pending_review',
      reviewed_by TEXT,
      reviewed_at TEXT,
      review_reason TEXT,
      retention_expires_at TEXT NOT NULL,
      FOREIGN KEY (voter_id) REFERENCES voters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS face_templates (
      voter_id TEXT PRIMARY KEY,
      consent_given INTEGER NOT NULL DEFAULT 1,
      template_vector_json TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'live_enrollment',
      reference_photo_key TEXT,
      enrolled_at TEXT NOT NULL,
      retention_expires_at TEXT NOT NULL,
      FOREIGN KEY (voter_id) REFERENCES voters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS face_verifications (
      id TEXT PRIMARY KEY,
      voter_id TEXT NOT NULL,
      election_id TEXT,
      purpose TEXT NOT NULL,
      consent_given INTEGER NOT NULL,
      liveness_passed INTEGER NOT NULL,
      blink_count INTEGER NOT NULL DEFAULT 0,
      motion_score REAL NOT NULL DEFAULT 0,
      similarity_score REAL NOT NULL DEFAULT 0,
      threshold REAL NOT NULL DEFAULT 0.72,
      outcome TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL,
      reviewed_by TEXT,
      reviewed_at TEXT,
      review_decision TEXT DEFAULT 'pending',
      FOREIGN KEY (voter_id) REFERENCES voters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS otp_challenges (
      challenge_id TEXT PRIMARY KEY,
      voter_id TEXT NOT NULL,
      election_id TEXT,
      session_token TEXT,
      purpose TEXT NOT NULL,
      channel TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      consumed_at INTEGER,
      delivery_status TEXT NOT NULL DEFAULT 'queued',
      provider_message_id TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (voter_id) REFERENCES voters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS elections (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      type TEXT NOT NULL,
      description TEXT NOT NULL,
      state TEXT DEFAULT 'Maharashtra',
      district TEXT DEFAULT 'Mumbai City',
      constituency_id TEXT,
      constituency TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      status TEXT NOT NULL,
      total_eligible_voters INTEGER NOT NULL DEFAULT 0,
      total_votes_cast INTEGER NOT NULL DEFAULT 0,
      candidates_json TEXT NOT NULL DEFAULT '[]',
      results_published INTEGER NOT NULL DEFAULT 0,
      source_type TEXT NOT NULL DEFAULT 'demo',
      source_reference TEXT NOT NULL DEFAULT 'ElectraChain Academic Demo Seed',
      verification_state TEXT NOT NULL DEFAULT 'demo',
      last_synced_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      max_selections INTEGER NOT NULL DEFAULT 1,
      created_by TEXT DEFAULT 'system',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS used_nullifiers (
      election_id TEXT NOT NULL,
      nullifier_hash TEXT NOT NULL,
      spent_at INTEGER NOT NULL,
      PRIMARY KEY (election_id, nullifier_hash)
    );

    CREATE TABLE IF NOT EXISTS anonymous_ballot_tallies (
      election_id TEXT NOT NULL,
      candidate_id TEXT NOT NULL,
      vote_count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (election_id, candidate_id)
    );

    CREATE TABLE IF NOT EXISTS blocks (
      block_number INTEGER PRIMARY KEY,
      timestamp INTEGER NOT NULL,
      previous_hash TEXT NOT NULL,
      merkle_root TEXT NOT NULL,
      nonce INTEGER NOT NULL,
      hash TEXT NOT NULL,
      mined_by TEXT NOT NULL,
      difficulty INTEGER NOT NULL DEFAULT 2
    );

    CREATE TABLE IF NOT EXISTS ballot_transactions (
      tx_hash TEXT PRIMARY KEY,
      block_number INTEGER NOT NULL,
      election_id TEXT NOT NULL,
      candidate_id TEXT,
      ballot_commitment TEXT,
      timestamp INTEGER NOT NULL,
      receipt_hash TEXT NOT NULL,
      signature TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      is_demo INTEGER NOT NULL DEFAULT 1,
      constituency TEXT,
      FOREIGN KEY (block_number) REFERENCES blocks(block_number) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS receipts (
      receipt_code TEXT PRIMARY KEY,
      receipt_hash TEXT NOT NULL UNIQUE,
      voter_id TEXT,
      voter_full_name TEXT,
      masked_epic TEXT,
      voter_age INTEGER,
      face_verification_status TEXT DEFAULT 'Successful',
      election_id TEXT NOT NULL,
      election_title TEXT NOT NULL,
      constituency TEXT NOT NULL,
      tx_hash TEXT NOT NULL,
      block_number INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      issued_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      sms_delivery_status TEXT DEFAULT 'Pending',
      email_delivery_status TEXT DEFAULT 'Pending',
      sms_failure_reason TEXT,
      email_failure_reason TEXT,
      sms_delivered_at TEXT,
      email_delivered_at TEXT
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      voter_id TEXT NOT NULL,
      channel TEXT NOT NULL,
      trigger_type TEXT NOT NULL,
      recipient_masked TEXT NOT NULL,
      subject TEXT,
      summary TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_message_id TEXT,
      status TEXT NOT NULL,
      failure_code TEXT,
      failure_message TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS security_alerts (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      severity TEXT NOT NULL,
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      resolved INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      action TEXT NOT NULL,
      performed_by TEXT NOT NULL,
      details TEXT NOT NULL,
      tx_hash TEXT
    );

    CREATE TABLE IF NOT EXISTS voting_auth_grants (
      grant_token TEXT PRIMARY KEY,
      voter_id TEXT NOT NULL,
      election_id TEXT NOT NULL,
      session_token TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (voter_id) REFERENCES voters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rate_limit_hits (
      bucket_key TEXT NOT NULL,
      hit_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_rate_limit_hits_key_time ON rate_limit_hits (bucket_key, hit_at);
  `);

  try {
    const faceTplCols = db.prepare('PRAGMA table_info(face_templates)').all() as Array<{ name: string }>;
    if (!faceTplCols.some(c => c.name === 'reference_photo_key')) {
      db.exec('ALTER TABLE face_templates ADD COLUMN reference_photo_key TEXT;');
    }
  } catch (migrationErr) {
    console.warn('Non-fatal face_templates migration warning:', migrationErr);
  }

  try {
    const receiptCols = db.prepare('PRAGMA table_info(receipts)').all() as Array<{ name: string }>;
    const missingReceiptCols: Array<[string, string]> = [
      ['voter_full_name', 'TEXT'],
      ['masked_epic', 'TEXT'],
      ['voter_age', 'INTEGER'],
      ['face_verification_status', "TEXT DEFAULT 'Successful'"],
      ['sms_delivery_status', "TEXT DEFAULT 'Pending'"],
      ['email_delivery_status', "TEXT DEFAULT 'Pending'"],
      ['sms_failure_reason', 'TEXT'],
      ['email_failure_reason', 'TEXT'],
      ['sms_delivered_at', 'TEXT'],
      ['email_delivered_at', 'TEXT']
    ];
    for (const [col, def] of missingReceiptCols) {
      if (!receiptCols.some(c => c.name === col)) {
        db.exec(`ALTER TABLE receipts ADD COLUMN ${col} ${def};`);
      }
    }
  } catch (migrationErr) {
    console.warn('Non-fatal receipts migration warning:', migrationErr);
  }

  configureSecurityStore(db);
  seedInitialDataIfEmpty();
  syncElectionConfirmedVoteCounts();
}

export function syncElectionConfirmedVoteCounts() {
  const confirmedRows = db
    .prepare(
      `SELECT bt.election_id, COUNT(DISTINCT bt.tx_hash) as confirmed_count
       FROM ballot_transactions bt
       INNER JOIN blocks b ON b.block_number = bt.block_number
       WHERE LOWER(bt.status) = 'confirmed'
       GROUP BY bt.election_id`
    )
    .all() as Array<{ election_id: string; confirmed_count: number }>;

  const confirmedByElection = new Map<string, number>();
  for (const row of confirmedRows) {
    confirmedByElection.set(row.election_id, Number(row.confirmed_count || 0));
  }

  const allElections = db.prepare('SELECT id, total_votes_cast FROM elections').all() as Array<{
    id: string;
    total_votes_cast: number;
  }>;

  const updateStmt = db.prepare('UPDATE elections SET total_votes_cast = ? WHERE id = ?');
  for (const el of allElections) {
    const chainCount = confirmedByElection.get(el.id) ?? 0;
    if (Number(el.total_votes_cast || 0) !== chainCount) {
      updateStmt.run(chainCount, el.id);
    }
  }
}

function normalizeConstituencyKey(name: string): string {
  return String(name || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '').trim();
}

export function ensureActiveElectionForConstituency(constInput: {
  id?: string | null;
  name: string;
  district?: string | null;
  state?: string | null;
}): string {
  const nowIso = new Date().toISOString();
  const cleanName = String(constInput.name || '').trim() || 'General Constituency';
  const cleanId = constInput.id ? String(constInput.id).trim() : null;
  const normalizedTarget = normalizeConstituencyKey(cleanName);

  const allElecs = db.prepare('SELECT * FROM elections').all() as Record<string, any>[];
  const existingActive = allElecs.find(
    e =>
      e.status === 'active' &&
      ((cleanId && e.constituency_id === cleanId) ||
        normalizeConstituencyKey(e.constituency || '') === normalizedTarget)
  );

  if (existingActive) {
    // Make sure window is still open and record is verified
    const endMs = new Date(existingActive.end_date).getTime();
    if (Number.isNaN(endMs) || endMs <= Date.now()) {
      const nextEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      db.prepare('UPDATE elections SET end_date = ?, updated_at = ? WHERE id = ?').run(nextEnd, nowIso, existingActive.id);
    }
    return existingActive.id;
  }

  const elecId = cleanId ? `elec-${cleanId.replace(/^const-/, '')}` : `elec-${Date.now()}`;
  const existingById = db.prepare('SELECT id FROM elections WHERE id = ?').get(elecId) as { id: string } | undefined;
  const finalElecId = existingById ? `${elecId}-${Date.now()}` : elecId;

  const startD = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const endD = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO elections (
      id, title, type, description, state, district, constituency_id, constituency,
      start_date, end_date, timezone, status, total_eligible_voters, total_votes_cast,
      candidates_json, results_published, source_type, source_reference, verification_state,
      last_synced_at, is_demo, max_selections, created_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Asia/Kolkata', 'active', 5000, 0, '[]', 0, 'admin_verified', 'Election Commission of India Registry', 'verified', ?, 0, 1, 'system', ?)
  `).run(
    finalElecId,
    `${cleanName} Election 2026`,
    cleanName.toLowerCase().includes('parishad')
      ? 'Vidhan Parishad'
      : cleanName.toLowerCase().includes('municipal corporation') || cleanName.toLowerCase().includes('bbmp') || cleanName.toLowerCase().includes('bmc')
        ? 'Municipal Corporation'
        : cleanName.toLowerCase().includes('municipal council') || cleanName.toLowerCase().includes('nagar palika')
          ? 'Municipal Council'
          : cleanName.toLowerCase().includes('nagar panchayat')
            ? 'Nagar Panchayat'
            : cleanName.toLowerCase().includes('zila')
              ? 'Zila Panchayat'
              : cleanName.toLowerCase().includes('samiti') || cleanName.toLowerCase().includes('taluk')
                ? 'Panchayat Samiti'
                : cleanName.toLowerCase().includes('gram')
                  ? 'Gram Panchayat'
                  : cleanName.toLowerCase().includes('rajya')
                    ? 'Rajya Sabha'
                    : cleanName.toLowerCase().includes('vidhan')
                      ? 'Vidhan Sabha'
                      : cleanName.toLowerCase().includes('presidential')
                        ? 'Presidential'
                        : 'Lok Sabha',
    `Official election for ${cleanName} for citizens of India.`,
    String(constInput.state || 'Karnataka').trim(),
    String(constInput.district || cleanName).trim(),
    cleanId,
    cleanName,
    startD,
    endD,
    nowIso,
    nowIso
  );

  return finalElecId;
}

function upsertIndianDatasetConstituenciesAndElections(forceRefreshDataset = false) {
  const nowIso = new Date().toISOString();
  const upsertConst = db.prepare(`
    INSERT INTO constituencies (id, official_code, name, district, state, source_reference, verification_status, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'verified', ?)
    ON CONFLICT(id) DO UPDATE SET
      official_code = excluded.official_code,
      name = excluded.name,
      district = excluded.district,
      state = excluded.state,
      source_reference = excluded.source_reference,
      verification_status = 'verified',
      updated_at = excluded.updated_at
  `);

  for (const c of INDIAN_CONSTITUENCIES_DATASET) {
    upsertConst.run(c.id, c.officialCode, c.name, c.district, c.state, c.sourceReference, nowIso);
  }

  const legacyMockIds = new Set(['cand-1', 'cand-2', 'cand-3', 'cand-4', 'univ-cand-1', 'univ-cand-2']);

  for (const elec of INDIAN_ELECTIONS_DATASET) {
    const existing = db.prepare('SELECT * FROM elections WHERE id = ?').get(elec.id) as Record<string, any> | undefined;
    const realTallyRow = db
      .prepare('SELECT COALESCE(SUM(vote_count), 0) as total FROM anonymous_ballot_tallies WHERE election_id = ?')
      .get(elec.id) as { total: number };
    const confirmedChainRow = db
      .prepare(
        `SELECT COUNT(DISTINCT bt.tx_hash) as total
         FROM ballot_transactions bt
         INNER JOIN blocks b ON b.block_number = bt.block_number
         WHERE bt.election_id = ? AND LOWER(bt.status) = 'confirmed'`
      )
      .get(elec.id) as { total: number };
    const totalVotes = Math.max(Number(realTallyRow?.total || 0), Number(confirmedChainRow?.total || 0));

    if (!existing) {
      db.prepare(`
        INSERT INTO elections (
          id, title, type, description, state, district, constituency_id, constituency,
          start_date, end_date, timezone, status, total_eligible_voters, total_votes_cast,
          candidates_json, results_published, source_type, source_reference, verification_state,
          last_synced_at, is_demo, max_selections, created_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'admin_verified', ?, 'verified', ?, 0, 1, 'system', ?)
      `).run(
        elec.id,
        elec.title,
        elec.type,
        elec.description,
        elec.state || 'Karnataka',
        elec.district || elec.constituency,
        elec.constituencyId || null,
        elec.constituency,
        elec.startDate,
        elec.endDate,
        elec.timezone || 'Asia/Kolkata',
        elec.status,
        elec.totalEligibleVoters,
        totalVotes,
        JSON.stringify(elec.candidates),
        elec.sourceReference || 'Election Commission of India Registry',
        nowIso,
        nowIso
      );
      continue;
    }

    let existingCands: any[] = [];
    try {
      existingCands = JSON.parse(existing.candidates_json || '[]');
      if (!Array.isArray(existingCands)) existingCands = [];
    } catch {
      existingCands = [];
    }

    const customCands = existingCands.filter(
      c => c && !legacyMockIds.has(String(c.id)) && !elec.candidates.some(dc => dc.id === String(c.id))
    );
    const mergedCands = [...elec.candidates, ...customCands];

    if (forceRefreshDataset || existingCands.length === 0) {
      db.prepare(`
        UPDATE elections
        SET title = ?,
            type = ?,
            description = ?,
            state = ?,
            district = ?,
            constituency_id = ?,
            constituency = ?,
            start_date = ?,
            end_date = ?,
            timezone = ?,
            total_eligible_voters = ?,
            total_votes_cast = ?,
            candidates_json = ?,
            source_type = 'admin_verified',
            source_reference = ?,
            verification_state = 'verified',
            is_demo = 0,
            last_synced_at = ?,
            updated_at = ?
        WHERE id = ?
      `).run(
        elec.title,
        elec.type,
        elec.description,
        elec.state || 'Karnataka',
        elec.district || elec.constituency,
        elec.constituencyId || null,
        elec.constituency,
        elec.startDate,
        elec.endDate,
        elec.timezone || 'Asia/Kolkata',
        elec.totalEligibleVoters,
        totalVotes,
        JSON.stringify(mergedCands),
        elec.sourceReference || 'Election Commission of India Registry',
        nowIso,
        nowIso,
        elec.id
      );
    }
  }

  // Remove orphaned legacy 'elec-3' placeholder election if it has no votes and no candidates
  db.prepare(`
    DELETE FROM elections
    WHERE id = 'elec-3'
      AND total_votes_cast = 0
      AND (candidates_json = '[]' OR candidates_json IS NULL OR candidates_json = '')
  `).run();
}

function migrateToIndianElectionsDatasetV1() {
  const migrationKeyV2 = 'migrated_indian_elections_dataset_v2';
  const doneV2 = db.prepare('SELECT value FROM app_config WHERE key = ?').get(migrationKeyV2) as { value?: string } | undefined;

  const migrationKey = 'migrated_indian_elections_dataset_v1';
  const done = db.prepare('SELECT value FROM app_config WHERE key = ?').get(migrationKey) as { value?: string } | undefined;
  if (done?.value === '1') {
    upsertIndianDatasetConstituenciesAndElections(doneV2?.value !== '1');
    if (doneV2?.value !== '1') {
      db.prepare(`INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, '1', ?)`).run(
        migrationKeyV2,
        new Date().toISOString()
      );
    }
    return;
  }

  const nowIso = new Date().toISOString();

  // Remove any leftover seeded demo voter personas while preserving all real registered citizens & admin
  db.prepare(`DELETE FROM voters WHERE is_demo_account = 1 AND role = 'voter'`).run();
  db.prepare(`UPDATE voters SET is_demo_account = 0 WHERE id = 'admin-1'`).run();

  // Migrate real registered citizens & admin from legacy placeholder constituency names to official Indian constituencies
  const constituencyMap: Array<{ oldId: string; oldName: string; newName: string; district: string; state: string }> = [
    {
      oldId: 'const-north-09',
      oldName: 'North Suburban District',
      newName: 'Bengaluru North (Lok Sabha)',
      district: 'Bengaluru North',
      state: 'Karnataka'
    },
    {
      oldId: 'const-42',
      oldName: 'South Central Parliamentary',
      newName: 'Mumbai South (Lok Sabha)',
      district: 'Mumbai City',
      state: 'Maharashtra'
    },
    {
      oldId: 'const-18',
      oldName: 'Metropolitan Sector West',
      newName: 'Bandra West (Vidhan Sabha)',
      district: 'Mumbai Suburban',
      state: 'Maharashtra'
    },
    {
      oldId: 'const-univ-01',
      oldName: 'Campus Central Electoral District',
      newName: "Karnataka Graduates' Constituency (Vidhan Parishad)",
      district: 'Bengaluru Urban',
      state: 'Karnataka'
    },
    {
      oldId: 'const-delhi-04',
      oldName: 'New Delhi Central',
      newName: 'New Delhi (Lok Sabha)',
      district: 'New Delhi',
      state: 'Delhi'
    }
  ];

  for (const m of constituencyMap) {
    db.prepare(`
      UPDATE voters
      SET constituency_id = ?,
          constituency = ?,
          district = ?,
          state = ?
      WHERE constituency_id = ? OR LOWER(constituency) = LOWER(?)
    `).run(m.oldId, m.newName, m.district, m.state, m.oldId, m.oldName);

    db.prepare(`UPDATE receipts SET constituency = ? WHERE LOWER(constituency) = LOWER(?)`).run(m.newName, m.oldName);
    db.prepare(`UPDATE ballot_transactions SET constituency = ? WHERE LOWER(constituency) = LOWER(?)`).run(m.newName, m.oldName);
  }

  db.prepare(`
    UPDATE receipts
    SET election_title = 'General Election (Lok Sabha) — Mumbai South 2026'
    WHERE election_title LIKE '%South Central Parliamentary%'
  `).run();

  upsertIndianDatasetConstituenciesAndElections(true);

  db.prepare(`INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, '1', ?)`).run(
    migrationKey,
    nowIso
  );
}

function seedInitialDataIfEmpty() {
  const nowIso = new Date().toISOString();

  // Seed Indian Constituencies
  const constCount = db.prepare('SELECT COUNT(*) as c FROM constituencies').get() as { c: number };
  if (constCount.c === 0) {
    const insertConst = db.prepare(`
      INSERT INTO constituencies (id, official_code, name, district, state, source_reference, verification_status, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of INDIAN_CONSTITUENCIES_DATASET) {
      insertConst.run(c.id, c.officialCode, c.name, c.district, c.state, c.sourceReference, 'verified', nowIso);
    }
  }

  // Seed Chief Election Officer Admin account
  const adminExists = db.prepare('SELECT id FROM voters WHERE role = ?').get('admin') as { id?: string } | undefined;
  if (!adminExists) {
    const adminPass = process.env.ADMIN_PASSCODE?.trim() || '123456';
    db.prepare(`
      INSERT OR IGNORE INTO voters (
        id, epic_number, voter_id_protected_ref, full_name, gender, email, mobile, dob,
        state, district, constituency_id, constituency, constituency_verified,
        verification_status, is_registered_for_election, has_voted_elections_json,
        registered_at, role, password_hash, failed_login_attempts,
        mobile_verified, mobile_verified_at, email_verified, email_verified_at,
        consent_given, consent_timestamp, document_status, face_enrolled, face_review_status, is_demo_account
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'verified', 0, '[]', ?, 'admin', ?, 0, 1, ?, 1, ?, 1, ?, 'approved', 0, 'not_started', 0)
    `).run(
      'admin-1',
      'ADMIN-OFFICER-01',
      generateProtectedVoterRef('ADMIN-OFFICER-01'),
      'Chief Election Commissioner Dr. K. Raman',
      'Prefer not to say',
      'admin@electrachain.gov.in',
      '+91 99000 11223',
      '1975-01-01',
      'Maharashtra',
      'Mumbai City',
      'const-42',
      'Mumbai South (Lok Sabha)',
      nowIso,
      hashPassword(adminPass),
      nowIso,
      nowIso,
      nowIso
    );
  }

  // Migrate existing SQLite DBs & upsert all 8 tiers of Indian elections + pre-loaded candidates
  migrateToIndianElectionsDatasetV1();

  // Seed Blockchain Genesis + Initial Verified Blocks
  const blockCount = db.prepare('SELECT COUNT(*) as c FROM blocks').get() as { c: number };
  if (blockCount.c === 0) {
    const insertBlock = db.prepare(`
      INSERT INTO blocks (block_number, timestamp, previous_hash, merkle_root, nonce, hash, mined_by, difficulty)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertTx = db.prepare(`
      INSERT INTO ballot_transactions (
        tx_hash, block_number, election_id, candidate_id, ballot_commitment,
        timestamp, receipt_hash, signature, status, is_demo, constituency
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertReceipt = db.prepare(`
      INSERT OR IGNORE INTO receipts (
        receipt_code, receipt_hash, voter_id, election_id, election_title,
        constituency, tx_hash, block_number, status, issued_at, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let prevHash = '0000000000000000000000000000000000000000000000000000000000000000';
    for (const b of INITIAL_BLOCKS) {
      const realMerkle = calculateMerkleRoot(b.transactions.map(tx => tx.txHash));
      const realPrev = b.blockNumber === 0 ? b.previousHash : prevHash;
      const realHash = calculateBlockHash(b.blockNumber, b.timestamp, realPrev, realMerkle, b.nonce);
      prevHash = realHash;

      insertBlock.run(
        b.blockNumber,
        b.timestamp,
        realPrev,
        realMerkle,
        b.nonce,
        realHash,
        b.minedBy,
        b.difficulty
      );
      for (const tx of b.transactions) {
        insertTx.run(
          tx.txHash,
          b.blockNumber,
          tx.electionId,
          tx.candidateId || null,
          `0xcommit_${tx.receiptHash.slice(0, 24)}`,
          tx.timestamp,
          tx.receiptHash,
          tx.signature,
          tx.status,
          0,
          'Mumbai South (Lok Sabha)'
        );
        const code = `VR-${tx.receiptHash.slice(0, 4).toUpperCase()}-${tx.receiptHash.slice(4, 8).toUpperCase()}-${tx.receiptHash.slice(8, 12).toUpperCase()}`;
        insertReceipt.run(
          code,
          tx.receiptHash,
          null,
          tx.electionId,
          'General Election (Lok Sabha) — Mumbai South 2026',
          'Mumbai South (Lok Sabha)',
          tx.txHash,
          b.blockNumber,
          tx.status,
          new Date(tx.timestamp).toISOString(),
          0
        );
      }
    }
  }

  // Seed Security Alerts
  const alertCount = db.prepare('SELECT COUNT(*) as c FROM security_alerts').get() as { c: number };
  if (alertCount.c === 0) {
    const insertAlert = db.prepare(`
      INSERT INTO security_alerts (id, timestamp, severity, type, message, ip_address, resolved)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of INITIAL_ALERTS) {
      insertAlert.run(a.id, a.timestamp, a.severity, a.type, a.message, a.ipAddress, a.resolved ? 1 : 0);
    }
  }

  // Seed Audit Logs
  const auditCount = db.prepare('SELECT COUNT(*) as c FROM audit_logs').get() as { c: number };
  if (auditCount.c === 0) {
    const insertLog = db.prepare(`
      INSERT INTO audit_logs (id, timestamp, action, performed_by, details, tx_hash)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const l of INITIAL_AUDIT_LOGS) {
      insertLog.run(l.id, l.timestamp, l.action, l.performedBy, l.details, l.txHash || null);
    }
  }
}

export function resetAllDemoData() {
  db.exec(`
    DELETE FROM sessions;
    DELETE FROM voting_auth_grants;
    DELETE FROM rate_limit_hits;
    DELETE FROM otp_challenges;
    DELETE FROM face_verifications;
    DELETE FROM face_templates;
    DELETE FROM identity_documents;
    DELETE FROM notifications;
    DELETE FROM receipts;
    DELETE FROM ballot_transactions;
    DELETE FROM blocks;
    DELETE FROM used_nullifiers;
    DELETE FROM anonymous_ballot_tallies;
    DELETE FROM elections;
    DELETE FROM voters;
    DELETE FROM constituencies;
    DELETE FROM security_alerts;
    DELETE FROM audit_logs;
  `);
  seedInitialDataIfEmpty();
  syncElectionConfirmedVoteCounts();
}
