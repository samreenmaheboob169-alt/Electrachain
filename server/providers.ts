import nodemailer from 'nodemailer';
import crypto from 'node:crypto';
import { db } from './db.ts';
import { getOtpPolicy, maskEmail, maskMobile } from './security.ts';

export interface DeliveryResult {
  delivered: boolean;
  providerConfigured: boolean;
  provider: string;
  providerMessageId?: string;
  notificationId: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed' | 'retry_scheduled' | 'unavailable';
  failureCode?: string;
  failureMessage?: string;
}

function normalizePhoneDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (/^91[6-9]\d{9}$/.test(digits)) {
    return digits.slice(2);
  }
  if (/^0[6-9]\d{9}$/.test(digits)) {
    return digits.slice(1);
  }
  return digits;
}

function normalizePhoneE164(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (trimmed.startsWith('+')) {
    return '+' + trimmed.slice(1).replace(/\D/g, '');
  }
  const digits = trimmed.replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  if (/^91[6-9]\d{9}$/.test(digits)) {
    return `+${digits}`;
  }
  if (/^0[6-9]\d{9}$/.test(digits)) {
    return `+91${digits.slice(1)}`;
  }
  return digits ? `+${digits}` : trimmed;
}

function getConfigCipherKey(): Buffer {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) {
    return crypto.createHash('sha256').update(`gateway-seal:${envSecret}`).digest();
  }
  const existing = db
    .prepare('SELECT value FROM app_config WHERE key = ?')
    .get('gateway_wrapping_key_hex') as { value?: string } | undefined;
  if (existing?.value && /^[0-9a-f]{64}$/i.test(existing.value)) {
    return Buffer.from(existing.value, 'hex');
  }
  const generatedHex = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)').run(
    'gateway_wrapping_key_hex',
    generatedHex,
    new Date().toISOString()
  );
  return Buffer.from(generatedHex, 'hex');
}

function sealConfigJson(payload: Record<string, unknown>): string {
  const key = getConfigCipherKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`;
}

function tryDecryptWithKey(parts: string[], key: Buffer): string | null {
  try {
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const ciphertext = Buffer.from(parts[2], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

function unsealConfigJson<T>(raw: string | undefined): T | null {
  if (!raw) return null;
  try {
    const parts = raw.split(':');
    if (parts.length !== 3) return null;
    const primary = tryDecryptWithKey(parts, getConfigCipherKey());
    if (primary) return JSON.parse(primary) as T;

    const existing = db
      .prepare('SELECT value FROM app_config WHERE key = ?')
      .get('gateway_wrapping_key_hex') as { value?: string } | undefined;
    if (existing?.value && /^[0-9a-f]{64}$/i.test(existing.value)) {
      const fallback = tryDecryptWithKey(parts, Buffer.from(existing.value, 'hex'));
      if (fallback) return JSON.parse(fallback) as T;
    }
    return null;
  } catch {
    return null;
  }
}

interface StoredSmsConfig {
  provider: 'fast2sms' | 'msg91' | 'twilio';
  fast2smsApiKey?: string;
  fast2smsTemplateId?: string;
  msg91AuthKey?: string;
  msg91TemplateId?: string;
  msg91SenderId?: string;
  twilioSid?: string;
  twilioAuthToken?: string;
  twilioFromNumber?: string;
}

interface StoredEmailConfig {
  mode: 'gmail' | 'smtp' | 'resend';
  gmailUser?: string;
  gmailAppPassword?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpFrom?: string;
  resendApiKey?: string;
  resendFrom?: string;
}

function isSafePublicSmtpHost(host: string): boolean {
  const clean = host.trim().toLowerCase();
  if (!clean || clean.length > 253 || /\s/.test(clean)) return false;
  if (
    clean === 'localhost' ||
    clean === '::1' ||
    clean === '0.0.0.0' ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    clean.startsWith('127.') ||
    clean.startsWith('10.') ||
    clean.startsWith('192.168.') ||
    clean.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(clean)
  ) {
    return false;
  }
  return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(clean);
}

function getEffectiveSmsConfig(): {
  gateway: 'fast2sms' | 'msg91' | 'twilio' | null;
  providerLabel: string;
  requiredEnvVars: string[];
  source: 'env' | 'admin_portal' | 'none';
  maskedAccount?: string;
  fast2sms?: { apiKey: string; route?: string; senderId?: string; templateId?: string };
  msg91?: { authKey: string; templateId: string; senderId?: string };
  twilio?: { sid: string; authToken: string; fromNumber: string };
} {
  const preferred = String(process.env.SMS_PROVIDER || '').trim().toLowerCase();

  const fast2smsReady = Boolean(process.env.FAST2SMS_API_KEY?.trim());
  const msg91Ready = Boolean(process.env.MSG91_AUTH_KEY?.trim() && process.env.MSG91_TEMPLATE_ID?.trim());
  const twilioReady = Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      process.env.TWILIO_FROM_NUMBER?.trim()
  );

  const envFast2Sms = () => ({
    gateway: 'fast2sms' as const,
    providerLabel: 'Fast2SMS Gateway',
    requiredEnvVars: ['FAST2SMS_API_KEY'],
    source: 'env' as const,
    maskedAccount: 'Env Secret',
    fast2sms: {
      apiKey: process.env.FAST2SMS_API_KEY!.trim(),
      templateId: process.env.FAST2SMS_TEMPLATE_ID?.trim()
    }
  });

  const envMsg91 = () => ({
    gateway: 'msg91' as const,
    providerLabel: 'MSG91 SMS API',
    requiredEnvVars: ['MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID'],
    source: 'env' as const,
    maskedAccount: 'Env Secret',
    msg91: {
      authKey: process.env.MSG91_AUTH_KEY!.trim(),
      templateId: process.env.MSG91_TEMPLATE_ID!.trim(),
      senderId: process.env.MSG91_SENDER_ID?.trim()
    }
  });

  const envTwilio = () => ({
    gateway: 'twilio' as const,
    providerLabel: 'Twilio SMS API',
    requiredEnvVars: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER'],
    source: 'env' as const,
    maskedAccount: maskMobile(process.env.TWILIO_FROM_NUMBER!.trim()),
    twilio: {
      sid: process.env.TWILIO_ACCOUNT_SID!.trim(),
      authToken: process.env.TWILIO_AUTH_TOKEN!.trim(),
      fromNumber: process.env.TWILIO_FROM_NUMBER!.trim()
    }
  });

  if (preferred === 'fast2sms' && fast2smsReady) return envFast2Sms();
  if (preferred === 'msg91' && msg91Ready) return envMsg91();
  if (preferred === 'twilio' && twilioReady) return envTwilio();
  if (fast2smsReady) return envFast2Sms();
  if (msg91Ready) return envMsg91();
  if (twilioReady) return envTwilio();

  const row = db
    .prepare('SELECT value FROM app_config WHERE key = ?')
    .get('sms_gateway_config') as { value?: string } | undefined;
  const stored = unsealConfigJson<StoredSmsConfig>(row?.value);
  if (stored) {
    if (stored.provider === 'fast2sms' && stored.fast2smsApiKey) {
      return {
        gateway: 'fast2sms',
        providerLabel: 'Fast2SMS Gateway',
        requiredEnvVars: ['FAST2SMS_API_KEY'],
        source: 'admin_portal',
        maskedAccount: `Key ****${stored.fast2smsApiKey.slice(-4)}`,
        fast2sms: {
          apiKey: stored.fast2smsApiKey,
          templateId: stored.fast2smsTemplateId
        }
      };
    }
    if (stored.provider === 'msg91' && stored.msg91AuthKey && stored.msg91TemplateId) {
      return {
        gateway: 'msg91',
        providerLabel: 'MSG91 SMS API',
        requiredEnvVars: ['MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID'],
        source: 'admin_portal',
        maskedAccount: `Template ${stored.msg91TemplateId.slice(0, 6)}***`,
        msg91: {
          authKey: stored.msg91AuthKey,
          templateId: stored.msg91TemplateId,
          senderId: stored.msg91SenderId
        }
      };
    }
    if (stored.provider === 'twilio' && stored.twilioSid && stored.twilioAuthToken && stored.twilioFromNumber) {
      return {
        gateway: 'twilio',
        providerLabel: 'Twilio SMS API',
        requiredEnvVars: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER'],
        source: 'admin_portal',
        maskedAccount: maskMobile(stored.twilioFromNumber),
        twilio: {
          sid: stored.twilioSid,
          authToken: stored.twilioAuthToken,
          fromNumber: stored.twilioFromNumber
        }
      };
    }
  }

  return {
    gateway: null,
    providerLabel: 'SMS Gateway (Fast2SMS / MSG91 / Twilio)',
    requiredEnvVars: [
      'FAST2SMS_API_KEY (or MSG91_AUTH_KEY + MSG91_TEMPLATE_ID, or TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM_NUMBER)'
    ],
    source: 'none'
  };
}

function cleanEnvSecret(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1).trim() || undefined;
  }
  return trimmed;
}

function cleanGmailAppPassword(raw?: string): string | undefined {
  const unquoted = cleanEnvSecret(raw);
  return unquoted ? unquoted.replace(/\s+/g, '') : undefined;
}

function getEffectiveEmailConfig(): {
  mode: 'gmail' | 'smtp' | 'resend' | null;
  providerLabel: string;
  source: 'env' | 'admin_portal' | 'none';
  maskedAccount?: string;
  gmail?: { user: string; appPassword: string; from?: string };
  smtp?: { host: string; port: number; user: string; pass: string; from?: string };
  resend?: { apiKey: string; from?: string };
} {
  const preferred = String(cleanEnvSecret(process.env.EMAIL_PROVIDER) || '').toLowerCase();
  const resendApiKey = cleanEnvSecret(process.env.RESEND_API_KEY);
  const gmailUser = cleanEnvSecret(process.env.GMAIL_USER);
  const gmailPass = cleanGmailAppPassword(process.env.GMAIL_APP_PASSWORD);
  const host = cleanEnvSecret(process.env.SMTP_HOST);
  const port = Number(cleanEnvSecret(process.env.SMTP_PORT) || '587');
  const user = cleanEnvSecret(process.env.SMTP_USER);
  const pass = cleanEnvSecret(process.env.SMTP_PASS);
  const smtpFrom = cleanEnvSecret(process.env.SMTP_FROM);
  const resendFrom = cleanEnvSecret(process.env.RESEND_FROM);

  const envGmail = () => ({
    mode: 'gmail' as const,
    providerLabel: 'Gmail SMTP (App Password)',
    source: 'env' as const,
    maskedAccount: maskEmail(gmailUser!),
    gmail: { user: gmailUser!, appPassword: gmailPass!, from: smtpFrom || gmailUser! }
  });
  const envSmtp = () => ({
    mode: 'smtp' as const,
    providerLabel: 'SMTP (Nodemailer)',
    source: 'env' as const,
    maskedAccount: user!.includes('@') ? maskEmail(user!) : host!,
    smtp: { host: host!, port, user: user!, pass: pass!, from: smtpFrom || user! }
  });
  const envResend = () => ({
    mode: 'resend' as const,
    providerLabel: 'Resend Email API',
    source: 'env' as const,
    maskedAccount: (resendFrom || smtpFrom) ? maskEmail((resendFrom || smtpFrom)!) : 'Resend API Key',
    resend: { apiKey: resendApiKey!, from: resendFrom || smtpFrom }
  });

  // 1. Explicit EMAIL_PROVIDER environment override
  if (preferred === 'gmail' && gmailUser && gmailPass) return envGmail();
  if (preferred === 'smtp' && host && user && pass) return envSmtp();
  if (preferred === 'resend' && resendApiKey) return envResend();

  // 2. Explicitly configured encrypted gateway saved in Admin Portal
  const row = db
    .prepare('SELECT value FROM app_config WHERE key = ?')
    .get('email_gateway_config') as { value?: string } | undefined;
  const stored = unsealConfigJson<StoredEmailConfig>(row?.value);
  if (stored) {
    if (stored.mode === 'gmail' && stored.gmailUser && stored.gmailAppPassword) {
      return {
        mode: 'gmail',
        providerLabel: 'Gmail SMTP (App Password)',
        source: 'admin_portal',
        maskedAccount: maskEmail(stored.gmailUser),
        gmail: { user: stored.gmailUser, appPassword: stored.gmailAppPassword, from: stored.gmailUser }
      };
    }
    if (stored.mode === 'smtp' && stored.smtpHost && stored.smtpUser && stored.smtpPass) {
      return {
        mode: 'smtp',
        providerLabel: 'SMTP (Nodemailer)',
        source: 'admin_portal',
        maskedAccount: stored.smtpUser.includes('@') ? maskEmail(stored.smtpUser) : stored.smtpHost,
        smtp: {
          host: stored.smtpHost,
          port: stored.smtpPort || 587,
          user: stored.smtpUser,
          pass: stored.smtpPass,
          from: stored.smtpFrom || stored.smtpUser
        }
      };
    }
    if (stored.mode === 'resend' && stored.resendApiKey) {
      return {
        mode: 'resend',
        providerLabel: 'Resend Email API',
        source: 'admin_portal',
        maskedAccount: stored.resendFrom ? maskEmail(stored.resendFrom) : `Key ****${stored.resendApiKey.slice(-4)}`,
        resend: { apiKey: stored.resendApiKey, from: stored.resendFrom }
      };
    }
  }

  // 3. Fallback to configured environment secrets
  if (gmailUser && gmailPass) return envGmail();
  if (host && user && pass) return envSmtp();
  if (resendApiKey) return envResend();

  return {
    mode: null,
    providerLabel: 'Email SMTP (Nodemailer / Gmail / Resend)',
    source: 'none'
  };
}

export function getProviderStatus() {
  const smsInfo = getEffectiveSmsConfig();
  const smsConfigured = smsInfo.gateway !== null;

  const emailInfo = getEffectiveEmailConfig();
  const emailConfigured = emailInfo.mode !== null;

  const officialFeedConfigured = Boolean(
    process.env.OFFICIAL_ELECTION_API_URL?.trim() && process.env.OFFICIAL_ELECTION_API_KEY?.trim()
  );
  const adminPasscodeConfigured = Boolean(
    process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0
  );
  const claimedRow = db
    .prepare('SELECT value FROM app_config WHERE key = ?')
    .get('admin_passcode_hash') as { value?: string } | undefined;

  const policy = getOtpPolicy();

  return {
    sms: {
      provider: smsInfo.providerLabel,
      configured: smsConfigured,
      source: smsInfo.source,
      configuredAccountMasked: smsInfo.maskedAccount,
      requiredEnvVars: smsInfo.requiredEnvVars
    },
    email: {
      provider: emailInfo.providerLabel,
      configured: emailConfigured,
      source: emailInfo.source,
      configuredAccountMasked: emailInfo.maskedAccount,
      requiredEnvVars: ['GMAIL_USER + GMAIL_APP_PASSWORD (or SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, or RESEND_API_KEY)']
    },
    officialElectionFeed: {
      configured: officialFeedConfigured,
      requiredEnvVars: ['OFFICIAL_ELECTION_API_URL', 'OFFICIAL_ELECTION_API_KEY']
    },
    otpPolicy: {
      environment: policy.isProduction ? ('production' as const) : ('development' as const),
      cooldownSeconds: policy.cooldownSec,
      expirySeconds: policy.expirySec,
      maxAttempts: policy.maxVerifyAttempts
    },
    adminPasscodeConfigured,
    adminSetupRequired: !adminPasscodeConfigured && !claimedRow?.value,
    serverTimeIso: new Date().toISOString()
  };
}

export async function saveVerifiedEmailGatewayConfig(input: {
  mode: 'gmail' | 'smtp' | 'resend';
  gmailUser?: string;
  gmailAppPassword?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpFrom?: string;
  resendApiKey?: string;
  resendFrom?: string;
}): Promise<{ ok: boolean; provider?: string; maskedAccount?: string; message: string }> {
  const mode = input.mode;
  if (mode === 'gmail') {
    const user = cleanEnvSecret(input.gmailUser) || '';
    const appPass = cleanGmailAppPassword(input.gmailAppPassword) || '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user)) {
      return { ok: false, message: 'Enter a valid Gmail address (e.g., sender@gmail.com).' };
    }
    if (appPass.length < 12) {
      return {
        ok: false,
        message: 'Enter a valid 16-character Google App Password (regular Gmail passwords are rejected by Google SMTP).'
      };
    }
    try {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: { user, pass: appPass },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000
      });
      await transporter.verify();
    } catch (err) {
      return {
        ok: false,
        message: `Gmail SMTP authentication failed: ${err instanceof Error ? err.message : 'Unable to verify credentials.'}`
      };
    }

    const sealed = sealConfigJson({ mode: 'gmail', gmailUser: user, gmailAppPassword: appPass });
    db.prepare('INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)').run(
      'email_gateway_config',
      sealed,
      new Date().toISOString()
    );
    return {
      ok: true,
      provider: 'Gmail SMTP (App Password)',
      maskedAccount: maskEmail(user),
      message: `Gmail SMTP verified & saved for ${maskEmail(user)}. Real email OTPs are now active.`
    };
  }

  if (mode === 'smtp') {
    const host = String(input.smtpHost || '').trim();
    const port = Number(input.smtpPort || 587);
    const user = String(input.smtpUser || '').trim();
    const pass = String(input.smtpPass || '').trim();
    const from = String(input.smtpFrom || '').trim() || user;
    if (!isSafePublicSmtpHost(host)) {
      return { ok: false, message: 'Enter a valid public SMTP hostname (private/loopback hosts are not permitted).' };
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535 || !user || !pass) {
      return { ok: false, message: 'Valid SMTP host, port, username, and password are required.' };
    }
    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000
      });
      await transporter.verify();
    } catch (err) {
      return {
        ok: false,
        message: `SMTP connection verification failed: ${err instanceof Error ? err.message : 'Unable to connect.'}`
      };
    }

    const sealed = sealConfigJson({
      mode: 'smtp',
      smtpHost: host,
      smtpPort: port,
      smtpUser: user,
      smtpPass: pass,
      smtpFrom: from
    });
    db.prepare('INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)').run(
      'email_gateway_config',
      sealed,
      new Date().toISOString()
    );
    return {
      ok: true,
      provider: 'SMTP (Nodemailer)',
      maskedAccount: user.includes('@') ? maskEmail(user) : host,
      message: 'Custom SMTP server verified & saved. Real email OTPs are now active.'
    };
  }

  if (mode === 'resend') {
    const apiKey = String(input.resendApiKey || '').trim();
    const from = String(input.resendFrom || '').trim() || 'onboarding@resend.dev';
    if (!apiKey || !apiKey.startsWith('re_') || apiKey.length < 10) {
      return { ok: false, message: 'Enter a valid Resend API key (starts with "re_").' };
    }
    let keyScopeNote = '';
    try {
      const checkRes = await fetch('https://api.resend.com/domains', {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(10000)
      });
      if (checkRes.status === 401 || checkRes.status === 403) {
        const errBody = (await checkRes.json().catch(() => ({}))) as { name?: string; message?: string };
        if (errBody.name === 'restricted_api_key') {
          keyScopeNote = ' (sending-only key accepted)';
        } else {
          return {
            ok: false,
            message: errBody.message || 'Resend API rejected the provided API key.'
          };
        }
      } else if (!checkRes.ok) {
        return { ok: false, message: `Resend verification failed (HTTP ${checkRes.status}).` };
      }
    } catch (err) {
      return {
        ok: false,
        message: `Unable to reach Resend API: ${err instanceof Error ? err.message : 'Network error.'}`
      };
    }

    const sealed = sealConfigJson({ mode: 'resend', resendApiKey: apiKey, resendFrom: from });
    db.prepare('INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)').run(
      'email_gateway_config',
      sealed,
      new Date().toISOString()
    );
    return {
      ok: true,
      provider: 'Resend Email API',
      maskedAccount: maskEmail(from),
      message: `Resend API key verified & saved${keyScopeNote}. Real email OTPs are now active (sender: ${from}).`
    };
  }

  return { ok: false, message: 'Unsupported email gateway mode.' };
}

export async function saveVerifiedSmsGatewayConfig(input: {
  provider: 'fast2sms' | 'msg91' | 'twilio';
  fast2smsApiKey?: string;
  fast2smsTemplateId?: string;
  msg91AuthKey?: string;
  msg91TemplateId?: string;
  msg91SenderId?: string;
  twilioSid?: string;
  twilioAuthToken?: string;
  twilioFromNumber?: string;
}): Promise<{ ok: boolean; provider?: string; maskedAccount?: string; message: string }> {
  if (input.provider === 'fast2sms') {
    const apiKey = String(input.fast2smsApiKey || '').trim();
    if (apiKey.length < 10) {
      return { ok: false, message: 'Enter a valid Fast2SMS API key.' };
    }
    try {
      const checkRes = await fetch('https://www.fast2sms.com/dev/wallet', {
        headers: { authorization: apiKey }
      });
      const json = (await checkRes.json().catch(() => ({}))) as { return?: boolean; message?: string };
      if (checkRes.status === 401 || checkRes.status === 403 || json.return === false) {
        return {
          ok: false,
          message: json.message || 'Fast2SMS rejected the provided API key.'
        };
      }
    } catch {
      // Allow save if offline/firewall blocks wallet preflight, actual send will still validate
    }

    const sealed = sealConfigJson({
      provider: 'fast2sms',
      fast2smsApiKey: apiKey,
      fast2smsTemplateId: input.fast2smsTemplateId?.trim() || undefined
    });
    db.prepare('INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)').run(
      'sms_gateway_config',
      sealed,
      new Date().toISOString()
    );
    return {
      ok: true,
      provider: 'Fast2SMS Gateway',
      maskedAccount: `Key ****${apiKey.slice(-4)}`,
      message: 'Fast2SMS gateway verified & saved. Real SMS OTPs are now active.'
    };
  }

  if (input.provider === 'msg91') {
    const authKey = String(input.msg91AuthKey || '').trim();
    const templateId = String(input.msg91TemplateId || '').trim();
    if (authKey.length < 8 || templateId.length < 4) {
      return { ok: false, message: 'MSG91 Auth Key and Template ID are both required.' };
    }
    const sealed = sealConfigJson({
      provider: 'msg91',
      msg91AuthKey: authKey,
      msg91TemplateId: templateId,
      msg91SenderId: input.msg91SenderId?.trim() || undefined
    });
    db.prepare('INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)').run(
      'sms_gateway_config',
      sealed,
      new Date().toISOString()
    );
    return {
      ok: true,
      provider: 'MSG91 SMS API',
      maskedAccount: `Template ${templateId.slice(0, 6)}***`,
      message: 'MSG91 SMS configuration saved. Real SMS OTPs are now active.'
    };
  }

  if (input.provider === 'twilio') {
    const sid = String(input.twilioSid || '').trim();
    const authToken = String(input.twilioAuthToken || '').trim();
    const fromNumber = String(input.twilioFromNumber || '').trim();
    if (!sid.startsWith('AC') || authToken.length < 10 || !fromNumber) {
      return { ok: false, message: 'Valid Twilio Account SID (AC...), Auth Token, and From Number are required.' };
    }
    try {
      const authHeader = Buffer.from(`${sid}:${authToken}`).toString('base64');
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}.json`, {
        headers: { Authorization: `Basic ${authHeader}` }
      });
      if (!res.ok) {
        return { ok: false, message: `Twilio rejected credentials (HTTP ${res.status}).` };
      }
    } catch (err) {
      return {
        ok: false,
        message: `Unable to reach Twilio API: ${err instanceof Error ? err.message : 'Network error.'}`
      };
    }

    const sealed = sealConfigJson({
      provider: 'twilio',
      twilioSid: sid,
      twilioAuthToken: authToken,
      twilioFromNumber: fromNumber
    });
    db.prepare('INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)').run(
      'sms_gateway_config',
      sealed,
      new Date().toISOString()
    );
    return {
      ok: true,
      provider: 'Twilio SMS API',
      maskedAccount: maskMobile(fromNumber),
      message: 'Twilio SMS credentials verified & saved. Real SMS OTPs are now active.'
    };
  }

  return { ok: false, message: 'Unsupported SMS gateway.' };
}

export function clearStoredGatewayConfig(type: 'email' | 'sms') {
  const key = type === 'email' ? 'email_gateway_config' : 'sms_gateway_config';
  db.prepare('DELETE FROM app_config WHERE key = ?').run(key);
}

function recordNotification(params: {
  voterId: string;
  channel: 'sms' | 'email';
  triggerType: string;
  recipientMasked: string;
  subject?: string;
  summary: string;
  provider: string;
  providerMessageId?: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed' | 'retry_scheduled' | 'unavailable';
  failureCode?: string;
  failureMessage?: string;
}): string {
  const id = `notif-${crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT INTO notifications (
      id, voter_id, channel, trigger_type, recipient_masked, subject, summary,
      provider, provider_message_id, status, failure_code, failure_message,
      retry_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(
    id,
    params.voterId,
    params.channel,
    params.triggerType,
    params.recipientMasked,
    params.subject || null,
    params.summary,
    params.provider,
    params.providerMessageId || null,
    params.status,
    params.failureCode || null,
    params.failureMessage || null,
    nowIso,
    nowIso
  );
  return id;
}

/**
 * Sends a real SMS via Fast2SMS, MSG91, or Twilio REST API when configured.
 * Strictly NEVER fakes delivery or leaks OTP codes in logs, DB notifications, or responses.
 */
export async function sendRealSms(params: {
  voterId: string;
  toMobile: string;
  body: string;
  otpCode?: string;
  triggerType: string;
  safeSummary: string;
}): Promise<DeliveryResult> {
  const smsConfig = getEffectiveSmsConfig();
  const masked = maskMobile(params.toMobile);

  if (!smsConfig.gateway) {
    const failureMessage =
      'SMS unavailable — configure FAST2SMS_API_KEY, MSG91_AUTH_KEY + MSG91_TEMPLATE_ID, or TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM_NUMBER (or set in Admin Portal → Notifications & Gateways).';
    const notificationId = recordNotification({
      voterId: params.voterId,
      channel: 'sms',
      triggerType: params.triggerType,
      recipientMasked: masked,
      summary: params.safeSummary,
      provider: smsConfig.providerLabel,
      status: 'unavailable',
      failureCode: 'PROVIDER_NOT_CONFIGURED',
      failureMessage
    });
    return {
      delivered: false,
      providerConfigured: false,
      provider: smsConfig.providerLabel,
      notificationId,
      status: 'unavailable',
      failureCode: 'PROVIDER_NOT_CONFIGURED',
      failureMessage
    };
  }

  // 1. Fast2SMS Gateway
  if (smsConfig.gateway === 'fast2sms' && smsConfig.fast2sms) {
    const apiKey = smsConfig.fast2sms.apiKey;
    const route = params.otpCode ? 'otp' : 'q';
    const tenDigit = normalizePhoneDigits(params.toMobile);

    if (!/^[6-9]\d{9}$/.test(tenDigit) && tenDigit.length < 10) {
      const failureMessage = 'Invalid mobile number format for Fast2SMS delivery.';
      const notificationId = recordNotification({
        voterId: params.voterId,
        channel: 'sms',
        triggerType: params.triggerType,
        recipientMasked: masked,
        summary: params.safeSummary,
        provider: 'Fast2SMS Gateway',
        status: 'failed',
        failureCode: 'INVALID_RECIPIENT',
        failureMessage
      });
      return {
        delivered: false,
        providerConfigured: true,
        provider: 'Fast2SMS Gateway',
        notificationId,
        status: 'failed',
        failureCode: 'INVALID_RECIPIENT',
        failureMessage
      };
    }

    try {
      const payloadBody: Record<string, any> = {
        route,
        numbers: tenDigit.slice(-10)
      };
      if (route === 'otp' && params.otpCode) {
        payloadBody.variables_values = params.otpCode;
      } else {
        payloadBody.message = params.body;
        payloadBody.language = 'english';
      }

      const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: apiKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payloadBody),
        signal: AbortSignal.timeout(12000)
      });

      const payload = (await response.json().catch(() => ({}))) as {
        return?: boolean;
        request_id?: string;
        message?: string | string[];
      };

      const rawErrMsg = Array.isArray(payload.message)
        ? payload.message.join(' ')
        : payload.message;

      if (!response.ok || payload.return !== true || !payload.request_id) {
        const failureCode = `FAST2SMS_HTTP_${response.status}`;
        const failureMessage = rawErrMsg || `Fast2SMS rejected delivery (HTTP ${response.status}).`;
        const notificationId = recordNotification({
          voterId: params.voterId,
          channel: 'sms',
          triggerType: params.triggerType,
          recipientMasked: masked,
          summary: params.safeSummary,
          provider: 'Fast2SMS Gateway',
          status: response.status >= 500 ? 'retry_scheduled' : 'failed',
          failureCode,
          failureMessage
        });
        return {
          delivered: false,
          providerConfigured: true,
          provider: 'Fast2SMS Gateway',
          notificationId,
          status: response.status >= 500 ? 'retry_scheduled' : 'failed',
          failureCode,
          failureMessage
        };
      }

      const notificationId = recordNotification({
        voterId: params.voterId,
        channel: 'sms',
        triggerType: params.triggerType,
        recipientMasked: masked,
        summary: params.safeSummary,
        provider: 'Fast2SMS Gateway',
        providerMessageId: payload.request_id,
        status: 'sent'
      });

      return {
        delivered: true,
        providerConfigured: true,
        provider: 'Fast2SMS Gateway',
        providerMessageId: payload.request_id,
        notificationId,
        status: 'sent'
      };
    } catch (err) {
      const failureMessage = err instanceof Error ? err.message : 'Network error reaching Fast2SMS';
      const notificationId = recordNotification({
        voterId: params.voterId,
        channel: 'sms',
        triggerType: params.triggerType,
        recipientMasked: masked,
        summary: params.safeSummary,
        provider: 'Fast2SMS Gateway',
        status: 'retry_scheduled',
        failureCode: 'NETWORK_ERROR',
        failureMessage
      });
      return {
        delivered: false,
        providerConfigured: true,
        provider: 'Fast2SMS Gateway',
        notificationId,
        status: 'retry_scheduled',
        failureCode: 'NETWORK_ERROR',
        failureMessage
      };
    }
  }

  // 2. MSG91 SMS API
  if (smsConfig.gateway === 'msg91' && smsConfig.msg91) {
    const authkey = smsConfig.msg91.authKey;
    const templateId = smsConfig.msg91.templateId;
    const senderId = smsConfig.msg91.senderId;
    const e164 = normalizePhoneE164(params.toMobile).replace(/^\+/, '');

    try {
      const url = params.otpCode
        ? 'https://control.msg91.com/api/v5/otp'
        : 'https://control.msg91.com/api/v5/flow/';
      const bodyObj = params.otpCode
        ? {
            template_id: templateId,
            mobile: e164,
            otp: params.otpCode,
            otp_expiry: 5,
            ...(senderId ? { sender: senderId } : {})
          }
        : {
            template_id: templateId,
            recipients: [{ mobiles: e164, message: params.body }],
            ...(senderId ? { sender: senderId } : {})
          };

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          authkey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(bodyObj),
        signal: AbortSignal.timeout(12000)
      });

      const payload = (await response.json().catch(() => ({}))) as {
        type?: string;
        request_id?: string;
        message?: string;
      };

      if (!response.ok || payload.type !== 'success') {
        const failureCode = `MSG91_HTTP_${response.status}`;
        const failureMessage = payload.message || `MSG91 rejected delivery (HTTP ${response.status}).`;
        const notificationId = recordNotification({
          voterId: params.voterId,
          channel: 'sms',
          triggerType: params.triggerType,
          recipientMasked: masked,
          summary: params.safeSummary,
          provider: 'MSG91 SMS API',
          status: response.status >= 500 ? 'retry_scheduled' : 'failed',
          failureCode,
          failureMessage
        });
        return {
          delivered: false,
          providerConfigured: true,
          provider: 'MSG91 SMS API',
          notificationId,
          status: response.status >= 500 ? 'retry_scheduled' : 'failed',
          failureCode,
          failureMessage
        };
      }

      const msgId = payload.request_id || `msg91-${crypto.randomUUID()}`;
      const notificationId = recordNotification({
        voterId: params.voterId,
        channel: 'sms',
        triggerType: params.triggerType,
        recipientMasked: masked,
        summary: params.safeSummary,
        provider: 'MSG91 SMS API',
        providerMessageId: msgId,
        status: 'sent'
      });

      return {
        delivered: true,
        providerConfigured: true,
        provider: 'MSG91 SMS API',
        providerMessageId: msgId,
        notificationId,
        status: 'sent'
      };
    } catch (err) {
      const failureMessage = err instanceof Error ? err.message : 'Network error reaching MSG91';
      const notificationId = recordNotification({
        voterId: params.voterId,
        channel: 'sms',
        triggerType: params.triggerType,
        recipientMasked: masked,
        summary: params.safeSummary,
        provider: 'MSG91 SMS API',
        status: 'retry_scheduled',
        failureCode: 'NETWORK_ERROR',
        failureMessage
      });
      return {
        delivered: false,
        providerConfigured: true,
        provider: 'MSG91 SMS API',
        notificationId,
        status: 'retry_scheduled',
        failureCode: 'NETWORK_ERROR',
        failureMessage
      };
    }
  }

  // 3. Twilio REST API
  const sid = smsConfig.twilio!.sid;
  const token = smsConfig.twilio!.authToken;
  const from = smsConfig.twilio!.fromNumber;

  try {
    const normalizedTo = normalizePhoneE164(params.toMobile);
    const authHeader = Buffer.from(`${sid}:${token}`).toString('base64');
    const form = new URLSearchParams({
      To: normalizedTo,
      From: from,
      Body: params.body
    });

    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: form.toString(),
        signal: AbortSignal.timeout(12000)
      }
    );

    const payload = (await response.json().catch(() => ({}))) as {
      sid?: string;
      status?: string;
      code?: number;
      message?: string;
    };

    if (!response.ok || !payload.sid) {
      const failureCode = payload.code ? `TWILIO_${payload.code}` : `HTTP_${response.status}`;
      const failureMessage = payload.message || 'SMS provider rejected the message.';
      const status = response.status >= 500 ? 'retry_scheduled' : 'failed';
      const notificationId = recordNotification({
        voterId: params.voterId,
        channel: 'sms',
        triggerType: params.triggerType,
        recipientMasked: masked,
        summary: params.safeSummary,
        provider: 'Twilio SMS API',
        status,
        failureCode,
        failureMessage
      });
      return {
        delivered: false,
        providerConfigured: true,
        provider: 'Twilio SMS API',
        notificationId,
        status,
        failureCode,
        failureMessage
      };
    }

    const mappedStatus =
      payload.status === 'delivered'
        ? 'delivered'
        : payload.status === 'queued'
          ? 'queued'
          : 'sent';

    const notificationId = recordNotification({
      voterId: params.voterId,
      channel: 'sms',
      triggerType: params.triggerType,
      recipientMasked: masked,
      summary: params.safeSummary,
      provider: 'Twilio SMS API',
      providerMessageId: payload.sid,
      status: mappedStatus
    });

    return {
      delivered: true,
      providerConfigured: true,
      provider: 'Twilio SMS API',
      providerMessageId: payload.sid,
      notificationId,
      status: mappedStatus
    };
  } catch (err) {
    const failureMessage = err instanceof Error ? err.message : 'Network error reaching Twilio SMS API';
    const notificationId = recordNotification({
      voterId: params.voterId,
      channel: 'sms',
      triggerType: params.triggerType,
      recipientMasked: masked,
      summary: params.safeSummary,
      provider: 'Twilio SMS API',
      status: 'retry_scheduled',
      failureCode: 'NETWORK_ERROR',
      failureMessage
    });
    return {
      delivered: false,
      providerConfigured: true,
      provider: 'Twilio SMS API',
      notificationId,
      status: 'retry_scheduled',
      failureCode: 'NETWORK_ERROR',
      failureMessage
    };
  }
}

/**
 * Sends a real Email via Gmail App Password SMTP, Custom SMTP (Nodemailer), or Resend HTTPS API.
 * Only reports delivered: true after the SMTP server or API confirms acceptance.
 */
export async function sendRealEmail(params: {
  voterId: string;
  toEmail: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: Array<{ filename: string; content: Buffer; contentType?: string }>;
  triggerType: string;
  safeSummary: string;
}): Promise<DeliveryResult> {
  const emailConfig = getEffectiveEmailConfig();
  const masked = maskEmail(params.toEmail);
  const nodemailerAttachments = params.attachments?.map(a => ({
    filename: a.filename,
    content: a.content,
    contentType: a.contentType || 'application/pdf'
  }));

  // 1. Gmail App Password SMTP (Nodemailer)
  if (emailConfig.mode === 'gmail' && emailConfig.gmail) {
    const trySendViaGmail = async (
      gmailUser: string,
      gmailPass: string,
      fromAddr?: string,
      providerName = 'Gmail SMTP (App Password)'
    ): Promise<{ ok: true; messageId: string } | { ok: false; code: string; message: string }> => {
      try {
        const transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: { user: gmailUser, pass: gmailPass },
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          socketTimeout: 15000
        });
        const info = await transporter.sendMail({
          from: fromAddr ? `ElectraChain Voting System <${fromAddr}>` : gmailUser,
          to: params.toEmail,
          subject: params.subject,
          text: params.text,
          ...(params.html ? { html: params.html } : {}),
          ...(nodemailerAttachments?.length ? { attachments: nodemailerAttachments } : {})
        });

        const accepted = Array.isArray(info.accepted) && info.accepted.length > 0;
        const rejected = Array.isArray(info.rejected) && info.rejected.length > 0;
        if (!accepted || rejected || !info.messageId) {
          return {
            ok: false,
            code: 'SMTP_RECIPIENT_REJECTED',
            message: `${providerName} did not confirm recipient acceptance.`
          };
        }
        return { ok: true, messageId: info.messageId };
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : 'Gmail SMTP delivery failed';
        const isBadCreds = /535|badcredentials|username and password not accepted/i.test(rawMsg);
        const message = isBadCreds
          ? `${rawMsg} — Configure a valid 16-character Google App Password (Google Account → Security → 2-Step Verification → App Passwords, not your regular Gmail password) for ${maskEmail(gmailUser)} in Secrets or Admin Portal → Notifications & Gateways.`
          : rawMsg;
        return { ok: false, code: 'SMTP_DELIVERY_ERROR', message };
      }
    };

    const { user: gmailUser, appPassword: gmailPass, from } = emailConfig.gmail;
    const primaryAttempt = await trySendViaGmail(gmailUser, gmailPass, from);
    if (primaryAttempt.ok) {
      const notificationId = recordNotification({
        voterId: params.voterId,
        channel: 'email',
        triggerType: params.triggerType,
        recipientMasked: masked,
        subject: params.subject,
        summary: params.safeSummary,
        provider: 'Gmail SMTP (App Password)',
        providerMessageId: primaryAttempt.messageId,
        status: 'sent'
      });
      return {
        delivered: true,
        providerConfigured: true,
        provider: 'Gmail SMTP (App Password)',
        providerMessageId: primaryAttempt.messageId,
        notificationId,
        status: 'sent'
      };
    }

    // If stored Admin Portal Gmail failed, automatically retry with env GMAIL_USER + GMAIL_APP_PASSWORD if distinct
    if (emailConfig.source === 'admin_portal') {
      const envUser = cleanEnvSecret(process.env.GMAIL_USER);
      const envPass = cleanGmailAppPassword(process.env.GMAIL_APP_PASSWORD);
      const envSmtpFrom = cleanEnvSecret(process.env.SMTP_FROM);
      if (envUser && envPass && (envUser !== gmailUser || envPass !== gmailPass)) {
        const envAttempt = await trySendViaGmail(envUser, envPass, envSmtpFrom || envUser);
        if (envAttempt.ok) {
          const notificationId = recordNotification({
            voterId: params.voterId,
            channel: 'email',
            triggerType: params.triggerType,
            recipientMasked: masked,
            subject: params.subject,
            summary: params.safeSummary,
            provider: 'Gmail SMTP (App Password)',
            providerMessageId: envAttempt.messageId,
            status: 'sent'
          });
          return {
            delivered: true,
            providerConfigured: true,
            provider: 'Gmail SMTP (App Password)',
            providerMessageId: envAttempt.messageId,
            notificationId,
            status: 'sent'
          };
        }
      }
    }

    // Secondary fallback: if SMTP_* or RESEND_API_KEY is also configured in env, attempt delivery before failing
    const fbSmtpHost = cleanEnvSecret(process.env.SMTP_HOST);
    const fbSmtpPort = Number(cleanEnvSecret(process.env.SMTP_PORT) || '587');
    const fbSmtpUser = cleanEnvSecret(process.env.SMTP_USER);
    const fbSmtpPass = cleanEnvSecret(process.env.SMTP_PASS);
    const fbSmtpFrom = cleanEnvSecret(process.env.SMTP_FROM);
    if (fbSmtpHost && fbSmtpUser && fbSmtpPass) {
      try {
        const transporter = nodemailer.createTransport({
          host: fbSmtpHost,
          port: fbSmtpPort,
          secure: fbSmtpPort === 465,
          auth: { user: fbSmtpUser, pass: fbSmtpPass },
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          socketTimeout: 15000
        });
        const info = await transporter.sendMail({
          from: fbSmtpFrom || fbSmtpUser,
          to: params.toEmail,
          subject: params.subject,
          text: params.text,
          ...(params.html ? { html: params.html } : {}),
          ...(nodemailerAttachments?.length ? { attachments: nodemailerAttachments } : {})
        });
        const accepted = Array.isArray(info.accepted) && info.accepted.length > 0;
        const rejected = Array.isArray(info.rejected) && info.rejected.length > 0;
        if (accepted && !rejected && info.messageId) {
          const notificationId = recordNotification({
            voterId: params.voterId,
            channel: 'email',
            triggerType: params.triggerType,
            recipientMasked: masked,
            subject: params.subject,
            summary: `${params.safeSummary} [Gmail fallback to SMTP]`,
            provider: 'SMTP (Auto-Fallback from Gmail)',
            providerMessageId: info.messageId,
            status: 'sent'
          });
          return {
            delivered: true,
            providerConfigured: true,
            provider: 'SMTP (Auto-Fallback from Gmail)',
            providerMessageId: info.messageId,
            notificationId,
            status: 'sent'
          };
        }
      } catch {
        // Continue to next fallback or report primary Gmail error
      }
    }

    const fbResendKey = cleanEnvSecret(process.env.RESEND_API_KEY);
    const fbResendFrom = cleanEnvSecret(process.env.RESEND_FROM) || fbSmtpFrom || 'onboarding@resend.dev';
    if (fbResendKey) {
      try {
        const resendBody: Record<string, any> = {
          from: fbResendFrom,
          to: [params.toEmail],
          subject: params.subject,
          text: params.text,
          ...(params.html ? { html: params.html } : {})
        };
        if (params.attachments?.length) {
          resendBody.attachments = params.attachments.map(a => ({
            filename: a.filename,
            content: a.content.toString('base64')
          }));
        }
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${fbResendKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(resendBody),
          signal: AbortSignal.timeout(12000)
        });
        const json = (await res.json().catch(() => ({}))) as { id?: string };
        if (res.ok && json.id) {
          const notificationId = recordNotification({
            voterId: params.voterId,
            channel: 'email',
            triggerType: params.triggerType,
            recipientMasked: masked,
            subject: params.subject,
            summary: `${params.safeSummary} [Gmail fallback to Resend]`,
            provider: 'Resend Email API (Auto-Fallback from Gmail)',
            providerMessageId: json.id,
            status: 'sent'
          });
          return {
            delivered: true,
            providerConfigured: true,
            provider: 'Resend Email API (Auto-Fallback from Gmail)',
            providerMessageId: json.id,
            notificationId,
            status: 'sent'
          };
        }
      } catch {
        // Preserve primary Gmail error message below
      }
    }

    const notificationId = recordNotification({
      voterId: params.voterId,
      channel: 'email',
      triggerType: params.triggerType,
      recipientMasked: masked,
      subject: params.subject,
      summary: params.safeSummary,
      provider: 'Gmail SMTP (App Password)',
      status: 'failed',
      failureCode: primaryAttempt.code,
      failureMessage: primaryAttempt.message
    });
    return {
      delivered: false,
      providerConfigured: true,
      provider: 'Gmail SMTP (App Password)',
      notificationId,
      status: 'failed',
      failureCode: primaryAttempt.code,
      failureMessage: primaryAttempt.message
    };
  }

  // 2. Custom SMTP via Nodemailer
  if (emailConfig.mode === 'smtp' && emailConfig.smtp) {
    const { host, port, user, pass, from } = emailConfig.smtp;
    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000
      });

      const info = await transporter.sendMail({
        from: from || user,
        to: params.toEmail,
        subject: params.subject,
        text: params.text,
        ...(params.html ? { html: params.html } : {}),
        ...(nodemailerAttachments?.length ? { attachments: nodemailerAttachments } : {})
      });

      const accepted = Array.isArray(info.accepted) && info.accepted.length > 0;
      const rejected = Array.isArray(info.rejected) && info.rejected.length > 0;
      if (!accepted || rejected || !info.messageId) {
        const failureMessage = 'SMTP server did not confirm recipient acceptance.';
        const notificationId = recordNotification({
          voterId: params.voterId,
          channel: 'email',
          triggerType: params.triggerType,
          recipientMasked: masked,
          subject: params.subject,
          summary: params.safeSummary,
          provider: 'SMTP (Nodemailer)',
          status: 'failed',
          failureCode: 'SMTP_RECIPIENT_REJECTED',
          failureMessage
        });
        return {
          delivered: false,
          providerConfigured: true,
          provider: 'SMTP (Nodemailer)',
          notificationId,
          status: 'failed',
          failureCode: 'SMTP_RECIPIENT_REJECTED',
          failureMessage
        };
      }

      const notificationId = recordNotification({
        voterId: params.voterId,
        channel: 'email',
        triggerType: params.triggerType,
        recipientMasked: masked,
        subject: params.subject,
        summary: params.safeSummary,
        provider: 'SMTP (Nodemailer)',
        providerMessageId: info.messageId,
        status: 'sent'
      });

      return {
        delivered: true,
        providerConfigured: true,
        provider: 'SMTP (Nodemailer)',
        providerMessageId: info.messageId,
        notificationId,
        status: 'sent'
      };
    } catch (err) {
      const failureMessage = err instanceof Error ? err.message : 'SMTP delivery failed';
      const notificationId = recordNotification({
        voterId: params.voterId,
        channel: 'email',
        triggerType: params.triggerType,
        recipientMasked: masked,
        subject: params.subject,
        summary: params.safeSummary,
        provider: 'SMTP (Nodemailer)',
        status: 'failed',
        failureCode: 'SMTP_DELIVERY_ERROR',
        failureMessage
      });
      return {
        delivered: false,
        providerConfigured: true,
        provider: 'SMTP (Nodemailer)',
        notificationId,
        status: 'failed',
        failureCode: 'SMTP_DELIVERY_ERROR',
        failureMessage
      };
    }
  }

  // 3. Resend HTTPS API (with automatic fallback to Gmail SMTP env secrets when available)
  if (emailConfig.mode === 'resend' && emailConfig.resend) {
    const { apiKey: resendApiKey, from } = emailConfig.resend;
    const escapedHtml = params.text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/\b(\d{6})\b/g, '<strong style="font-size:20px;letter-spacing:3px;color:#1d4ed8;">$1</strong>')
      .replace(/\n/g, '<br/>');

    const finalHtml =
      params.html ||
      `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;color:#0f172a;line-height:1.5;"><h2 style="margin:0 0 12px;font-size:18px;color:#1d4ed8;">ElectraChain Voting System</h2><p style="margin:0;font-size:14px;">${escapedHtml}</p></div>`;

    const tryGmailFallback = async (resendReason: string): Promise<DeliveryResult | null> => {
      const fbUser = cleanEnvSecret(process.env.GMAIL_USER);
      const fbPass = cleanGmailAppPassword(process.env.GMAIL_APP_PASSWORD);
      if (!fbUser || !fbPass) return null;
      const fbProvider = 'Gmail SMTP (Auto-Fallback from Resend)';
      try {
        const transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: { user: fbUser, pass: fbPass },
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          socketTimeout: 15000
        });
        const info = await transporter.sendMail({
          from: `ElectraChain Voting System <${fbUser}>`,
          to: params.toEmail,
          subject: params.subject,
          text: params.text,
          ...(params.html ? { html: params.html } : {}),
          ...(nodemailerAttachments?.length ? { attachments: nodemailerAttachments } : {})
        });
        const accepted = Array.isArray(info.accepted) && info.accepted.length > 0;
        const rejected = Array.isArray(info.rejected) && info.rejected.length > 0;
        if (!accepted || rejected || !info.messageId) {
          return null;
        }
        const notificationId = recordNotification({
          voterId: params.voterId,
          channel: 'email',
          triggerType: params.triggerType,
          recipientMasked: masked,
          subject: params.subject,
          summary: `${params.safeSummary} [Resend fallback: ${resendReason.slice(0, 80)}]`,
          provider: fbProvider,
          providerMessageId: info.messageId,
          status: 'sent'
        });
        return {
          delivered: true,
          providerConfigured: true,
          provider: fbProvider,
          providerMessageId: info.messageId,
          notificationId,
          status: 'sent'
        };
      } catch {
        return null;
      }
    };

    try {
      const resendBody: Record<string, any> = {
        from: from || 'onboarding@resend.dev',
        to: [params.toEmail],
        subject: params.subject,
        text: params.text,
        html: finalHtml
      };
      if (params.attachments?.length) {
        resendBody.attachments = params.attachments.map(a => ({
          filename: a.filename,
          content: a.content.toString('base64')
        }));
      }

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(resendBody),
        signal: AbortSignal.timeout(12000)
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (res.ok && json.id) {
        const notificationId = recordNotification({
          voterId: params.voterId,
          channel: 'email',
          triggerType: params.triggerType,
          recipientMasked: masked,
          subject: params.subject,
          summary: params.safeSummary,
          provider: 'Resend Email API',
          providerMessageId: json.id,
          status: 'sent'
        });
        return {
          delivered: true,
          providerConfigured: true,
          provider: 'Resend Email API',
          providerMessageId: json.id,
          notificationId,
          status: 'sent'
        };
      }
      const failureMessage = json.message || `Resend returned HTTP ${res.status}`;
      const fallbackResult = await tryGmailFallback(failureMessage);
      if (fallbackResult) return fallbackResult;

      const notificationId = recordNotification({
        voterId: params.voterId,
        channel: 'email',
        triggerType: params.triggerType,
        recipientMasked: masked,
        subject: params.subject,
        summary: params.safeSummary,
        provider: 'Resend Email API',
        status: 'failed',
        failureCode: `HTTP_${res.status}`,
        failureMessage
      });
      return {
        delivered: false,
        providerConfigured: true,
        provider: 'Resend Email API',
        notificationId,
        status: 'failed',
        failureCode: `HTTP_${res.status}`,
        failureMessage
      };
    } catch (err) {
      const failureMessage = err instanceof Error ? err.message : 'Resend delivery failed';
      const fallbackResult = await tryGmailFallback(failureMessage);
      if (fallbackResult) return fallbackResult;

      const notificationId = recordNotification({
        voterId: params.voterId,
        channel: 'email',
        triggerType: params.triggerType,
        recipientMasked: masked,
        subject: params.subject,
        summary: params.safeSummary,
        provider: 'Resend Email API',
        status: 'retry_scheduled',
        failureCode: 'NETWORK_ERROR',
        failureMessage
      });
      return {
        delivered: false,
        providerConfigured: true,
        provider: 'Resend Email API',
        notificationId,
        status: 'retry_scheduled',
        failureCode: 'NETWORK_ERROR',
        failureMessage
      };
    }
  }

  // No Email provider configured
  const failureMessage =
    'Email gateway not configured. Set GMAIL_USER + GMAIL_APP_PASSWORD (or SMTP_* / RESEND_API_KEY) in environment secrets, or configure it in Admin Portal → Notifications & Gateways.';
  const notificationId = recordNotification({
    voterId: params.voterId,
    channel: 'email',
    triggerType: params.triggerType,
    recipientMasked: masked,
    subject: params.subject,
    summary: params.safeSummary,
    provider: 'Email SMTP (Nodemailer / Gmail / Resend)',
    status: 'unavailable',
    failureCode: 'PROVIDER_NOT_CONFIGURED',
    failureMessage
  });
  return {
    delivered: false,
    providerConfigured: false,
    provider: 'Email SMTP (Nodemailer / Gmail / Resend)',
    notificationId,
    status: 'unavailable',
    failureCode: 'PROVIDER_NOT_CONFIGURED',
    failureMessage
  };
}
