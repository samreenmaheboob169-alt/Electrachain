import type { Voter, Election, Candidate, Block, SecurityAlert, AuditLog, BallotTransaction } from '../types/index.ts';
import { calculateBlockHash, calculateMerkleRoot } from '../services/crypto.ts';
import { INDIAN_ELECTIONS_DATASET } from './indianElectionsDataset.ts';

// No pre-seeded demo voter personas; admin officer account is managed server-side
export const INITIAL_VOTERS: Voter[] = [];

export const INITIAL_CANDIDATES: Candidate[] = INDIAN_ELECTIONS_DATASET.flatMap(e => e.candidates);

export const INITIAL_ELECTIONS: Election[] = INDIAN_ELECTIONS_DATASET;

// Initial mock transactions recorded on blockchain
const initialTxList1: BallotTransaction[] = [
  {
    txHash: '0x9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b',
    electionId: 'elec-1',
    candidateId: 'cand-1',
    timestamp: 1730910000000,
    blockNumber: 1,
    receiptHash: 'c7b2a9e145f8923019bc019a2e4857d1948301fa382901ce48a9018274019283',
    signature: '0x88f23...ec_validator_sig',
    status: 'confirmed'
  },
  {
    txHash: '0x4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e',
    electionId: 'elec-1',
    candidateId: 'cand-2',
    timestamp: 1730910030000,
    blockNumber: 1,
    receiptHash: '5e3a890b21394857c91028374659102938475610293847561029384756102938',
    signature: '0x91d45...ec_validator_sig',
    status: 'confirmed'
  }
];

const initialTxList2: BallotTransaction[] = [
  {
    txHash: '0x1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b',
    electionId: 'elec-1',
    candidateId: 'cand-3',
    timestamp: 1730915000000,
    blockNumber: 2,
    receiptHash: '8f9e1234bc56789a0123456789abcdef0123456789abcdef0123456789abcdef',
    signature: '0x44c12...ec_validator_sig',
    status: 'confirmed'
  },
  {
    txHash: '0x3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d',
    electionId: 'elec-1',
    candidateId: 'cand-1',
    timestamp: 1730915045000,
    blockNumber: 2,
    receiptHash: '3b1274a980c54129380123984012398401293840192834019283401928340192',
    signature: '0x77e99...ec_validator_sig',
    status: 'confirmed'
  }
];

// Pre-calculated Genesis Block
const genesisHash = '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f';
const block1Merkle = calculateMerkleRoot(initialTxList1.map(t => t.txHash));
const block1Hash = calculateBlockHash(1, 1730910100000, genesisHash, block1Merkle, 42109);

const block2Merkle = calculateMerkleRoot(initialTxList2.map(t => t.txHash));
const block2Hash = calculateBlockHash(2, 1730915100000, block1Hash, block2Merkle, 89143);

export const INITIAL_BLOCKS: Block[] = [
  {
    blockNumber: 0,
    timestamp: 1730900000000,
    transactions: [],
    previousHash: '0000000000000000000000000000000000000000000000000000000000000000',
    merkleRoot: '0000000000000000000000000000000000000000000000000000000000000000',
    nonce: 0,
    hash: genesisHash,
    minedBy: '0x0000000000000000000000000000000000000000 (ElectraChain Genesis)',
    difficulty: 2
  },
  {
    blockNumber: 1,
    timestamp: 1730910100000,
    transactions: initialTxList1,
    previousHash: genesisHash,
    merkleRoot: block1Merkle,
    nonce: 42109,
    hash: block1Hash,
    minedBy: '0x71C...ElectionNode-Mumbai-01',
    difficulty: 2
  },
  {
    blockNumber: 2,
    timestamp: 1730915100000,
    transactions: initialTxList2,
    previousHash: block1Hash,
    merkleRoot: block2Merkle,
    nonce: 89143,
    hash: block2Hash,
    minedBy: '0x94B...ElectionNode-Delhi-02',
    difficulty: 2
  }
];

export const INITIAL_ALERTS: SecurityAlert[] = [
  {
    id: 'alert-1',
    timestamp: '2026-11-06T19:42:10Z',
    severity: 'medium',
    type: 'FAILED_LOGINS',
    message: '3 consecutive failed password attempts detected for demo account IND7849102. Temporary 5-minute cooldown initiated.',
    ipAddress: '192.168.1.104',
    resolved: true
  },
  {
    id: 'alert-2',
    timestamp: '2026-11-06T20:15:33Z',
    severity: 'high',
    type: 'DUPLICATE_VOTE_ATTEMPT',
    message: 'Duplicate ballot cast rejected: Voter nullifier "0x8f4c...91" was already spent in Election elec-1. Transaction terminated at consensus stage.',
    ipAddress: '10.0.4.88',
    resolved: true
  },
  {
    id: 'alert-3',
    timestamp: '2026-11-06T21:05:12Z',
    severity: 'low',
    type: 'SUSPICIOUS_IP',
    message: 'Node synchronization check: Latency jitter across validator peer 0x94B within safe threshold (+14ms).',
    ipAddress: '172.16.0.12',
    resolved: true
  }
];

export const INITIAL_AUDIT_LOGS: AuditLog[] = [
  {
    id: 'audit-1',
    timestamp: '2026-11-06T18:00:00Z',
    action: 'ELECTION_INITIALIZED',
    performedBy: '0xAuthority (Chief Election Commissioner)',
    details: 'Election elec-1 smart contract deployed on local test network. Merkle tree initialized.',
    txHash: '0xdeploy77a90123...mock'
  },
  {
    id: 'audit-2',
    timestamp: '2026-11-06T18:15:00Z',
    action: 'VOTER_ROLL_SEALED',
    performedBy: 'System Integrity Engine',
    details: '12,450 eligible voter public keys hashed and committed to state storage.',
  },
  {
    id: 'audit-3',
    timestamp: '2026-11-06T19:30:00Z',
    action: 'BLOCK_MINED',
    performedBy: 'Validator Node #1 (Mumbai)',
    details: 'Block #1 committed with 2 anonymous ballot transactions. Previous hash verified.',
    txHash: block1Hash
  },
  {
    id: 'audit-4',
    timestamp: '2026-11-06T20:45:00Z',
    action: 'BLOCK_MINED',
    performedBy: 'Validator Node #2 (Delhi)',
    details: 'Block #2 committed with 2 anonymous ballot transactions. Merkle root validated.',
    txHash: block2Hash
  }
];
