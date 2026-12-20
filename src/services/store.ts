import {
  Voter,
  Election,
  Block,
  SecurityAlert,
  AuditLog,
  SupportedLanguage,
  ConstituencyRecord,
  ProviderStatusSummary,
  LedgerStatsSummary
} from '../types';
import {
  INITIAL_ELECTIONS,
  INITIAL_BLOCKS,
  INITIAL_ALERTS,
  INITIAL_AUDIT_LOGS
} from '../data/mockData';
import {
  INDIAN_CONSTITUENCIES_DATASET,
  CITIZEN_ELIGIBLE_ELECTION_TYPES,
  CITIZEN_INELIGIBLE_ELECTION_TYPES
} from '../data/indianElectionsDataset';
import { apiRequest, setAuthToken } from './api';

export function normalizeConstituencyKey(name?: string | null): string {
  return String(name || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

export function electionMatchesUserConstituency(election: Election, user: Voter | null): boolean {
  if (!user) return false;
  if (user.constituencyId && election.constituencyId && user.constituencyId === election.constituencyId) {
    return true;
  }
  const userNorm = normalizeConstituencyKey(user.constituency);
  const elecNorm = normalizeConstituencyKey(election.constituency);
  return Boolean(userNorm && elecNorm && (userNorm === elecNorm || elecNorm.includes(userNorm) || userNorm.includes(elecNorm)));
}

export function isElectionEligibleForUserGeography(election: Election, user: Voter | null): boolean {
  if (!user) return false;
  if ((CITIZEN_INELIGIBLE_ELECTION_TYPES as readonly string[]).includes(election.type)) {
    return false;
  }
  if ((CITIZEN_ELIGIBLE_ELECTION_TYPES as readonly string[]).includes(election.type) || election.type === 'Panchayat') {
    return true;
  }
  return electionMatchesUserConstituency(election, user);
}

export function findMatchingElectionForUser(elections: Election[], user: Voter | null): Election | undefined {
  if (!elections.length) return undefined;
  if (user) {
    const exactActive = elections.find(e => e.status === 'active' && electionMatchesUserConstituency(e, user));
    if (exactActive) return exactActive;
    const geoActive = elections.find(e => e.status === 'active' && isElectionEligibleForUserGeography(e, user));
    if (geoActive) return geoActive;
    const anyExact = elections.find(e => electionMatchesUserConstituency(e, user));
    if (anyExact) return anyExact;
  }
  return elections.find(e => e.status === 'active') || elections[0];
}

const PREF_KEYS = {
  LANGUAGE: 'electrachain_language',
  THEME: 'electrachain_theme_v2'
};

interface IntegrityState {
  isValid: boolean;
  tamperedBlockIndex: number | null;
  errorReason: string | null;
}

export class ElectraChainStore {
  private static listeners: Array<() => void> = [];

  // In-memory state hydrated from the real Express + SQLite backend
  private static currentUser: Voter | null = null;
  private static elections: Election[] = INITIAL_ELECTIONS;
  private static constituencies: ConstituencyRecord[] = INDIAN_CONSTITUENCIES_DATASET;
  private static blocks: Block[] = INITIAL_BLOCKS;
  private static integrity: IntegrityState = {
    isValid: true,
    tamperedBlockIndex: null,
    errorReason: null
  };
  private static alerts: SecurityAlert[] = INITIAL_ALERTS;
  private static auditLogs: AuditLog[] = INITIAL_AUDIT_LOGS;
  private static talliesByElection: Record<string, Record<string, number>> = {};
  private static ledgerStats: LedgerStatsSummary | null = null;
  private static providerStatus: ProviderStatusSummary = {
    sms: {
      provider: 'Twilio SMS API',
      configured: false,
      requiredEnvVars: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER']
    },
    email: {
      provider: 'SMTP (Nodemailer)',
      configured: false,
      requiredEnvVars: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']
    },
    officialElectionFeed: {
      configured: false,
      requiredEnvVars: ['OFFICIAL_ELECTION_API_URL', 'OFFICIAL_ELECTION_API_KEY']
    },
    adminPasscodeConfigured: false,
    adminSetupRequired: false,
    serverTimeIso: new Date().toISOString()
  };

  public static subscribe(listener: () => void) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private static notify() {
    this.listeners.forEach(l => l());
  }

  // Hydrate all state from real backend server
  public static async hydrateFromServer(): Promise<void> {
    try {
      const { ok, data } = await apiRequest<any>('/api/bootstrap');
      if (!ok || !data?.success) return;

      if (data.currentUser !== undefined) this.currentUser = data.currentUser;
      if (Array.isArray(data.elections)) this.elections = data.elections;
      if (Array.isArray(data.constituencies)) this.constituencies = data.constituencies;
      if (Array.isArray(data.blocks)) this.blocks = data.blocks;
      if (data.integrity) this.integrity = data.integrity;
      if (Array.isArray(data.alerts)) this.alerts = data.alerts;
      if (Array.isArray(data.auditLogs)) this.auditLogs = data.auditLogs;
      if (data.talliesByElection) this.talliesByElection = data.talliesByElection;
      if (data.ledgerStats) this.ledgerStats = data.ledgerStats;
      if (data.providerStatus) this.providerStatus = data.providerStatus;

      this.notify();
    } catch {
      // Keep current cached state if network temporarily unavailable
    }
  }

  // UI Preferences (safe for localStorage)
  public static getLanguage(): SupportedLanguage {
    try {
      const saved = localStorage.getItem(PREF_KEYS.LANGUAGE);
      return (saved as SupportedLanguage) || 'en';
    } catch {
      return 'en';
    }
  }

  public static setLanguage(lang: SupportedLanguage) {
    try {
      localStorage.setItem(PREF_KEYS.LANGUAGE, lang);
    } catch {
      // ignore
    }
    this.notify();
  }

  public static getTheme(): 'dark' | 'light' {
    try {
      const saved = localStorage.getItem(PREF_KEYS.THEME);
      return (saved as 'dark' | 'light') || 'light';
    } catch {
      return 'light';
    }
  }

  public static setTheme(theme: 'dark' | 'light') {
    try {
      localStorage.setItem(PREF_KEYS.THEME, theme);
    } catch {
      // ignore
    }
    this.notify();
  }

  // Current Authenticated Session (kept strictly in JS memory, never localStorage)
  public static getCurrentUser(): Voter | null {
    return this.currentUser;
  }

  public static setCurrentUser(user: Voter | null, token?: string | null) {
    if (token !== undefined) {
      setAuthToken(token);
    } else if (user === null) {
      setAuthToken(null);
    }
    this.currentUser = user;
    this.notify();
  }

  public static async logout(): Promise<void> {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    this.currentUser = null;
    this.notify();
  }

  // Getters
  public static getVoters(): Voter[] {
    return this.currentUser ? [this.currentUser] : [];
  }

  public static getConstituencies(): ConstituencyRecord[] {
    return this.constituencies;
  }

  public static getElections(): Election[] {
    return this.elections;
  }

  public static getBlocks(): Block[] {
    return this.blocks;
  }

  public static getAlerts(): SecurityAlert[] {
    return this.alerts;
  }

  public static getAuditLogs(): AuditLog[] {
    return this.auditLogs;
  }

  public static getTalliesByElection(): Record<string, Record<string, number>> {
    return this.talliesByElection;
  }

  public static setLedgerStats(stats: LedgerStatsSummary | null): void {
    if (stats) {
      this.ledgerStats = stats;
      this.notify();
    }
  }

  public static getLedgerStats(): LedgerStatsSummary {
    if (this.ledgerStats) return this.ledgerStats;

    const confirmedByElection: Record<string, number> = {};
    const seenHashes = new Set<string>();
    for (const b of this.blocks) {
      for (const tx of b.transactions || []) {
        if (String(tx.status || '').toLowerCase() === 'confirmed' && tx.txHash && !seenHashes.has(tx.txHash)) {
          seenHashes.add(tx.txHash);
          confirmedByElection[tx.electionId] = (confirmedByElection[tx.electionId] || 0) + 1;
        }
      }
    }

    return {
      totalBallotsMined: seenHashes.size,
      uniqueVotersVoted: 0,
      totalEligibleVoters: 0,
      overallTurnoutRate: 0,
      confirmedByElection,
      uniqueVotersByElection: {},
      eligibleVotersByElection: {},
      lastSyncedAt: new Date().toISOString()
    };
  }

  public static getProviderStatus(): ProviderStatusSummary {
    return this.providerStatus;
  }

  public static checkBlockchainIntegrity(): IntegrityState {
    return this.integrity;
  }

  // Server-backed Auth Login
  public static async loginAsync(
    identifier: string,
    password: string
  ): Promise<{ success: boolean; message: string; user?: Voter; attemptsRemaining?: number }> {
    const { data } = await apiRequest<any>('/api/auth/login', {
      method: 'POST',
      body: { identifier, password }
    });

    if (data?.success && data?.user) {
      setAuthToken(data.token || null);
      this.currentUser = data.user;
      this.notify();
      await this.hydrateFromServer();
      return { success: true, message: data.message || 'Login successful.', user: data.user };
    }

    await this.hydrateFromServer();
    return {
      success: false,
      message: data?.message || 'Login failed.',
      attemptsRemaining: data?.attemptsRemaining
    };
  }

  // Server-backed Voter Identity Lookup
  public static async verifyVoterIdentityAsync(epicNumber: string): Promise<{
    found: boolean;
    voter?: Voter;
    isEligible: boolean;
    status: string;
    notes: string;
  }> {
    const { data } = await apiRequest<any>(`/api/voters/lookup/${encodeURIComponent(epicNumber)}`);
    return {
      found: Boolean(data?.found),
      voter: data?.voter,
      isEligible: Boolean(data?.isEligible),
      status: data?.status || 'NOT_FOUND',
      notes: data?.notes || 'Unable to check electoral roll.'
    };
  }

  // Server-backed Receipt Verification
  public static async verifyReceiptAsync(receiptQuery: string): Promise<any> {
    const { data } = await apiRequest<any>(`/api/receipts/${encodeURIComponent(receiptQuery.trim())}`);
    return data;
  }

  // Preserved Blockchain Tamper Simulation & Restore (persisted on server SQLite ledger)
  public static async simulateTamper(blockNumber: number): Promise<void> {
    const { ok, data } = await apiRequest<any>('/api/blockchain/tamper', {
      method: 'POST',
      body: { blockNumber }
    });
    if (ok && data?.success) {
      if (Array.isArray(data.blocks)) this.blocks = data.blocks;
      if (data.integrity) this.integrity = data.integrity;
      this.notify();
      await this.hydrateFromServer();
    }
  }

  public static async restoreBlockchain(): Promise<void> {
    const { ok, data } = await apiRequest<any>('/api/blockchain/restore', {
      method: 'POST'
    });
    if (ok && data?.success) {
      if (Array.isArray(data.blocks)) this.blocks = data.blocks;
      if (data.integrity) this.integrity = data.integrity;
      this.notify();
      await this.hydrateFromServer();
    }
  }

  public static logAudit(action: string, performedBy: string, details: string, txHash?: string): void {
    this.auditLogs = [
      {
        id: `audit-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action,
        performedBy,
        details,
        txHash
      },
      ...this.auditLogs
    ];
    this.notify();
  }

  public static async resetDemoData(): Promise<void> {
    await apiRequest('/api/admin/reset-demo', { method: 'POST' });
    setAuthToken(null);
    this.currentUser = null;
    await this.hydrateFromServer();
  }
}
