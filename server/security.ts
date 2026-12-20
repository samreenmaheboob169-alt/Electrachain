import crypto from 'node:crypto';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

let securityDb: DatabaseSync | null = null;

// Fallback key generated dynamically in memory before DB attaches (never hardcoded)
const BOOT_HMAC_KEY = crypto.randomBytes(32).toString('hex');

export function configureSecurityStore(database: DatabaseSync): void {
  securityDb = database;
}

function getPersistedAppSecret(configKey: string, envValue?: string): string {
  const fromEnv = envValue?.trim();
  if (fromEnv) return fromEnv;
  if (!securityDb) return BOOT_HMAC_KEY;
  try {
    const existing = securityDb
      .prepare('SELECT value FROM app_config WHERE key = ?')
      .get(configKey) as { value?: string } | undefined;
    if (existing?.value && existing.value.length >= 32) {
      return existing.value;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    securityDb
      .prepare('INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)')
      .run(configKey, generated, new Date().toISOString());
    return generated;
  } catch {
    return BOOT_HMAC_KEY;
  }
}

function getServerHmacKey(): string {
  return getPersistedAppSecret('server_hmac_key_hex', process.env.SESSION_SECRET);
}

function getNullifierPepper(): string {
  return getPersistedAppSecret('nullifier_pepper_hex', process.env.NULLIFIER_PEPPER);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  if (storedHash.startsWith('scrypt:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 3) return false;
    const [, salt, hexHash] = parts;
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(hexHash, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  }
  return false;
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function generateSecureOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtp(challengeId: string, otp: string): string {
  return crypto
    .createHmac('sha256', getServerHmacKey())
    .update(`${challengeId}:${otp.trim()}`)
    .digest('hex');
}

export function verifyOtpHash(challengeId: string, otp: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashOtp(challengeId, otp), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function generateNullifierHash(epicNumber: string, electionId: string): string {
  const pepper = getNullifierPepper();
  return sha256Hex(`${epicNumber.trim().toUpperCase()}:${electionId}:${pepper}`);
}

export function generateProtectedVoterRef(epicNumber: string): string {
  return sha256Hex(`VOTER_ID_REF:${epicNumber.trim().toUpperCase()}:${getServerHmacKey().slice(0, 16)}`);
}

export function calculateMerkleRoot(txHashes: string[]): string {
  if (txHashes.length === 0) return '0'.repeat(64);
  let level = [...txHashes];
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      if (i + 1 < level.length) {
        next.push(sha256Hex(level[i] + level[i + 1]));
      } else {
        next.push(sha256Hex(level[i] + level[i]));
      }
    }
    level = next;
  }
  return level[0];
}

export function calculateBlockHash(
  blockNumber: number,
  timestamp: number,
  previousHash: string,
  merkleRoot: string,
  nonce: number
): string {
  return sha256Hex(`${blockNumber}:${timestamp}:${previousHash}:${merkleRoot}:${nonce}`);
}

export function generateReceiptCodeFromHash(receiptHash: string): string {
  const c1 = receiptHash.slice(0, 4).toUpperCase();
  const c2 = receiptHash.slice(4, 8).toUpperCase();
  const c3 = receiptHash.slice(8, 12).toUpperCase();
  return `VR-${c1}-${c2}-${c3}`;
}

/**
 * Validates Voter ID / EPIC format without assuming 'IND' prefix.
 * Accepts standard 10-character EPIC (3 uppercase letters + 7 digits, e.g., ABC1234567, MHN4920184, IND7849102)
 * as well as legacy slash-delimited EPIC formats (e.g., MH/12/345/678901).
 * NOTE: Format validation alone NEVER constitutes official verification.
 */
export function validateVoterIdFormat(raw: string): { valid: boolean; normalized: string; reason?: string } {
  const upper = raw.trim().toUpperCase();
  if (!upper) {
    return { valid: false, normalized: '', reason: 'Voter ID / EPIC number is required.' };
  }
  const normalized = upper.includes('/')
    ? upper.replace(/\s+/g, '')
    : upper.replace(/[\s-]+/g, '');
  const standardEpic = /^[A-Z]{2,3}\d{7,8}$/;
  const legacyEpic = /^[A-Z]{2}\/\d{2}\/\d{3}\/\d{6,7}$/;
  if (!standardEpic.test(normalized) && !legacyEpic.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'Voter ID must follow a valid EPIC format (e.g., 3 letters + 7 digits like MHN1234567 / DLH4829102, or legacy XX/00/000/000000).'
    };
  }
  // Reject obviously fake repeated digit patterns like AAA0000000 or XXX1111111
  const digits = normalized.replace(/\D/g, '');
  if (/^(\d)\1+$/.test(digits)) {
    return {
      valid: false,
      normalized,
      reason: 'Voter ID numeric sequence appears invalid (repeated identical digits).'
    };
  }
  return { valid: true, normalized };
}

export function maskMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length < 4) return '****';
  return `${mobile.slice(0, 4)}****${digits.slice(-4)}`;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const safeLocal = local.length <= 2 ? `${local[0] || '*'}*` : `${local.slice(0, 2)}***`;
  return `${safeLocal}@${domain}`;
}

export function maskEpic(epic: string): string {
  const clean = String(epic || '').trim().toUpperCase();
  if (!clean) return '****';
  if (clean.length <= 4) return `${clean[0] || '*'}***`;
  if (clean.length <= 7) return `${clean.slice(0, 2)}***${clean.slice(-2)}`;
  return `${clean.slice(0, 3)}****${clean.slice(-3)}`;
}

export function calculateAgeYears(dobIso: string): number | null {
  const parsed = new Date(dobIso);
  if (Number.isNaN(parsed.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - parsed.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - parsed.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < parsed.getUTCDate())) {
    age--;
  }
  return age;
}

/**
 * Validates file magic bytes for JPG, PNG, WEBP, and PDF to prevent spoofed MIME types.
 */
export function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 12) return false;
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  return false;
}

/**
 * Strict path confinement helper preventing path traversal outside baseDir.
 */
export function resolveConfinedPath(baseDir: string, fileName: string): string {
  const resolvedBase = path.resolve(baseDir);
  const safeName = path.basename(fileName);
  const resolvedTarget = path.resolve(resolvedBase, safeName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Invalid storage path');
  }
  return resolvedTarget;
}

/**
 * Computes cosine similarity between two equal-length numeric biometric feature vectors.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = Number(a[i]) || 0;
    const vb = Number(b[i]) || 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
}

/**
 * Persistent SQLite sliding-window rate limiter (falls back to memory only before DB attaches).
 */
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): {
  allowed: boolean;
  retryAfterSec: number;
  remaining: number;
  recordedAt?: number;
} {
  const now = Date.now();
  const cutoff = now - windowMs;
  if (securityDb) {
    try {
      securityDb.prepare('DELETE FROM rate_limit_hits WHERE bucket_key = ? AND hit_at <= ?').run(key, cutoff);
      const rows = securityDb
        .prepare('SELECT hit_at FROM rate_limit_hits WHERE bucket_key = ? ORDER BY hit_at ASC')
        .all(key) as Array<{ hit_at: number }>;
      if (rows.length >= maxRequests) {
        const oldest = Number(rows[0].hit_at);
        const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
        return { allowed: false, retryAfterSec, remaining: 0 };
      }
      securityDb
        .prepare('INSERT INTO rate_limit_hits (bucket_key, hit_at) VALUES (?, ?)')
        .run(key, now);
      return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, maxRequests - rows.length - 1), recordedAt: now };
    } catch {
      // fall through to memory bucket if table unavailable
    }
  }
  const timestamps = (rateBuckets.get(key) || []).filter(ts => ts > cutoff);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    rateBuckets.set(key, timestamps);
    return { allowed: false, retryAfterSec, remaining: 0 };
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, maxRequests - timestamps.length), recordedAt: now };
}

export function releaseRateLimitSlot(key: string, recordedAt?: number): void {
  if (!recordedAt) return;
  if (securityDb) {
    try {
      securityDb
        .prepare(
          'DELETE FROM rate_limit_hits WHERE rowid = (SELECT rowid FROM rate_limit_hits WHERE bucket_key = ? AND hit_at = ? LIMIT 1)'
        )
        .run(key, recordedAt);
      return;
    } catch {
      // fall through
    }
  }
  const existing = rateBuckets.get(key);
  if (!existing || existing.length === 0) return;
  const idx = existing.lastIndexOf(recordedAt);
  if (idx !== -1) {
    existing.splice(idx, 1);
    if (existing.length === 0) rateBuckets.delete(key);
    else rateBuckets.set(key, existing);
  }
}

export function clearRateLimitKey(key: string): void {
  if (securityDb) {
    try {
      securityDb.prepare('DELETE FROM rate_limit_hits WHERE bucket_key = ?').run(key);
    } catch {
      // ignore
    }
  }
  rateBuckets.delete(key);
}

/**
 * Environment-aware OTP policy:
 * - Production enforces strict hourly sliding-window rate limits.
 * - Development aligns the burst window with the cooldown so test users can request OTPs
 *   again immediately after the configured cooldown instead of getting locked out for ~1 hour.
 */
export function getOtpPolicy() {
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && Boolean(process.env.K_SERVICE));

  const rawCooldown = Number(process.env.OTP_COOLDOWN_SEC || 30);
  const cooldownSec = Number.isFinite(rawCooldown) ? Math.max(10, Math.min(300, Math.round(rawCooldown))) : 30;

  const rawExpiry = Number(process.env.OTP_EXPIRY_SEC || 300);
  const expirySec = Number.isFinite(rawExpiry) ? Math.max(60, Math.min(900, Math.round(rawExpiry))) : 300;

  const rawMaxAttempts = Number(process.env.OTP_MAX_ATTEMPTS || 5);
  const maxVerifyAttempts = Number.isFinite(rawMaxAttempts)
    ? Math.max(3, Math.min(10, Math.round(rawMaxAttempts)))
    : 5;

  const prodMax = Math.max(1, Math.round(Number(process.env.OTP_RATE_LIMIT_MAX || 8) || 8));
  const prodWindowSec = Math.max(
    cooldownSec,
    Math.round(Number(process.env.OTP_RATE_LIMIT_WINDOW_SEC || 3600) || 3600)
  );
  const devMax = Math.max(1, Math.round(Number(process.env.OTP_DEV_RATE_LIMIT_MAX || 3) || 3));

  return {
    isProduction,
    cooldownSec,
    expirySec,
    maxVerifyAttempts,
    rateLimitMax: isProduction ? prodMax : devMax,
    rateLimitWindowMs: (isProduction ? prodWindowSec : cooldownSec) * 1000
  };
}
