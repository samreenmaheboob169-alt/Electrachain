/**
 * Cryptographic utilities for ElectraChain:
 * SHA-256 hashing, Merkle Tree generation, Anonymous Nullifiers,
 * and Verifiable Vote Receipts.
 */

// Simple fast SHA-256 implementation using WebCrypto API with fallback
export async function sha256(message: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
    try {
      const msgBuffer = new TextEncoder().encode(message);
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fallback if subtle crypto fails in rare contexts
    }
  }
  // Pure JS SHA-256 deterministic hash fallback
  return simpleSha256(message);
}

// Deterministic fast SHA-256 algorithm fallback in pure TypeScript
export function simpleSha256(ascii: string): string {
  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount));
  }

  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let lengthProperty = 'length';
  let i, j;
  let result = '';

  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  let hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ];

  const k = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  let compositeClearHex = '';
  for (let c = 0; c < ascii.length; c++) {
    compositeClearHex += ascii.charCodeAt(c).toString(16).padStart(2, '0');
  }

  // Pre-processing
  words[asciiBitLength >> 5] |= 0x80 << (24 - (asciiBitLength % 32));
  words[(((asciiBitLength + 64) >> 9) << 4) + 15] = asciiBitLength;

  for (i = 0; i < words.length; i += 16) {
    const w = words.slice(i, i + 16);
    const oldHash = hash.slice(0);

    for (j = 0; j < 64; j++) {
      const s0 = rightRotate(w[j - 15], 7) ^ rightRotate(w[j - 15], 18) ^ (w[j - 15] >>> 3);
      const s1 = rightRotate(w[j - 2], 17) ^ rightRotate(w[j - 2], 19) ^ (w[j - 2] >>> 10);
      w[j] = j < 16 ? (w[j] || 0) : ((w[j - 16] + s0 + w[j - 7] + s1) | 0);

      const ch = (hash[4] & hash[5]) ^ (~hash[4] & hash[6]);
      const maj = (hash[0] & hash[1]) ^ (hash[0] & hash[2]) ^ (hash[1] & hash[2]);
      const temp1 = (hash[7] + (rightRotate(hash[4], 6) ^ rightRotate(hash[4], 11) ^ rightRotate(hash[4], 25)) + ch + k[j] + w[j]) | 0;
      const temp2 = ((rightRotate(hash[0], 2) ^ rightRotate(hash[0], 13) ^ rightRotate(hash[0], 22)) + maj) | 0;

      hash = [(temp1 + temp2) | 0, hash[0], hash[1], hash[2], (hash[3] + temp1) | 0, hash[4], hash[5], hash[6]];
    }

    for (j = 0; j < 8; j++) {
      hash[j] = (hash[j] + oldHash[j]) | 0;
    }
  }

  for (j = 0; j < 8; j++) {
    for (i = 3; i + 1; i--) {
      const b = (hash[j] >> (i * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

/**
 * Computes Merkle Root of an array of transaction hashes.
 * If empty, returns default root.
 */
export function calculateMerkleRoot(txHashes: string[]): string {
  if (txHashes.length === 0) {
    return '0'.repeat(64);
  }
  let currentLevel = [...txHashes];

  while (currentLevel.length > 1) {
    const nextLevel: string[] = [];
    for (let i = 0; i < currentLevel.length; i += 2) {
      if (i + 1 < currentLevel.length) {
        nextLevel.push(simpleSha256(currentLevel[i] + currentLevel[i + 1]));
      } else {
        // Odd number of leaves: duplicate the last one
        nextLevel.push(simpleSha256(currentLevel[i] + currentLevel[i]));
      }
    }
    currentLevel = nextLevel;
  }

  return currentLevel[0];
}

/**
 * Computes SHA-256 hash of a Block
 */
export function calculateBlockHash(
  blockNumber: number,
  timestamp: number,
  previousHash: string,
  merkleRoot: string,
  nonce: number
): string {
  const data = `${blockNumber}:${timestamp}:${previousHash}:${merkleRoot}:${nonce}`;
  return simpleSha256(data);
}

/**
 * Generates an Anonymous Nullifier Hash for Voter Identity Separation.
 * Voter identity + Election ID + Salt -> Nullifier.
 * The nullifier prevents double-voting without revealing which ballot corresponds to which voter.
 */
export function generateVoterNullifier(epicNumber: string, electionId: string): string {
  const salt = 'ELECTRA_NULLIFIER_PEPPER_2026';
  return simpleSha256(`${epicNumber.trim().toUpperCase()}:${electionId}:${salt}`);
}

/**
 * Generates a Unique Vote Verification Receipt
 * Format: VR-XXXX-XXXX-XXXX
 */
export function generateReceiptCode(candidateId: string, timestamp: number, secretSalt: string): { receiptCode: string; receiptHash: string } {
  const rawData = `${candidateId}:${timestamp}:${secretSalt}`;
  const receiptHash = simpleSha256(rawData);
  const chunk1 = receiptHash.substring(0, 4).toUpperCase();
  const chunk2 = receiptHash.substring(4, 8).toUpperCase();
  const chunk3 = receiptHash.substring(8, 12).toUpperCase();
  const receiptCode = `VR-${chunk1}-${chunk2}-${chunk3}`;
  return { receiptCode, receiptHash };
}

/**
 * Generates a mock ECDSA validator signature for the block
 */
export function generateValidatorSignature(blockNumber: number, blockHash: string): string {
  const validatorPrivKey = '0x8f3c7e4a90123...mock_election_commission_node';
  return '0x' + simpleSha256(blockNumber + blockHash + validatorPrivKey).slice(0, 64);
}
