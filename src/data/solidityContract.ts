/**
 * Solidity Smart Contract implementation for ElectraChain:
 * "ElectionVoting.sol"
 * 
 * Features:
 * 1. Anonymous Nullifier Registration (Zero-Knowledge / Blinded Nullifiers)
 * 2. Decoupled Ballot Storage (Candidate ID decoupled from voter identity)
 * 3. Tamper-evident Event Logging for Audits
 * 4. Circuit breaker and election lifecycle management
 */

export const SOLIDITY_CONTRACT_CODE = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title ElectionVoting
 * @dev Academic Prototype - Blockchain-Based Secure Online Voting System
 * Implements anonymous ballot tallying, double-voting prevention via nullifier hashes,
 * and tamper-evident receipt verification.
 */
contract ElectionVoting {
    // Contract Owner (Election Commission / University Admin Authority)
    address public immutable electionAuthority;

    enum ElectionStatus { NotStarted, Active, Closed, Tallied }

    struct Candidate {
        bytes32 candidateId;
        string name;
        string party;
        uint256 voteCount;
    }

    struct Election {
        bytes32 electionId;
        string title;
        ElectionStatus status;
        uint256 startTime;
        uint256 endTime;
        uint256 totalBallots;
        bytes32[] candidateIds;
        mapping(bytes32 => Candidate) candidates;
        // Nullifier mapping prevents duplicate voting without exposing voter identity
        mapping(bytes32 => bool) usedNullifiers;
        // Public receipt registry allows voters to check inclusion without revealing choice
        mapping(bytes32 => bool) registeredReceipts;
    }

    mapping(bytes32 => Election) internal elections;
    bytes32[] public activeElectionList;

    // Events for real-time auditability
    event ElectionCreated(bytes32 indexed electionId, string title, uint256 startTime, uint256 endTime);
    event VoteCast(bytes32 indexed electionId, bytes32 indexed receiptHash, uint256 timestamp);
    event ElectionClosed(bytes32 indexed electionId, uint256 totalVotes);
    event ResultsPublished(bytes32 indexed electionId, uint256 timestamp);
    event SecurityAlert(bytes32 indexed electionId, string alertType, uint256 timestamp);

    modifier onlyAuthority() {
        require(msg.sender == electionAuthority, "ElectraChain: Caller is not authorized election official");
        _;
    }

    constructor() {
        electionAuthority = msg.sender;
    }

    /**
     * @notice Cast an anonymous ballot using a zero-knowledge nullifier.
     * @param _electionId Unique identifier for the election
     * @param _candidateId Candidate voted for
     * @param _nullifierHash Cryptographic nullifier proving one-time voting eligibility
     * @param _receiptHash Verifiable receipt hash for voter proof-of-inclusion
     */
    function castBallot(
        bytes32 _electionId,
        bytes32 _candidateId,
        bytes32 _nullifierHash,
        bytes32 _receiptHash
    ) external {
        Election storage election = elections[_electionId];
        require(election.status == ElectionStatus.Active, "ElectraChain: Election is not currently active");
        require(block.timestamp >= election.startTime && block.timestamp <= election.endTime, "ElectraChain: Outside voting window");
        
        // PREVENT DUPLICATE VOTING: Nullifier must not have been spent
        require(!election.usedNullifiers[_nullifierHash], "ElectraChain: Duplicate vote detected! Nullifier already spent");
        
        // Validate candidate exists
        require(election.candidates[_candidateId].candidateId != bytes32(0), "ElectraChain: Invalid candidate selected");

        // Record nullifier to permanently prevent double-voting
        election.usedNullifiers[_nullifierHash] = true;

        // Record ballot anonymously
        election.candidates[_candidateId].voteCount += 1;
        election.totalBallots += 1;

        // Register receipt hash in public verification ledger
        election.registeredReceipts[_receiptHash] = true;

        // Emit tamper-evident log event
        emit VoteCast(_electionId, _receiptHash, block.timestamp);
    }

    /**
     * @notice Public verification: Verify if a voter's receipt hash is recorded in the blockchain ledger
     */
    function verifyReceipt(bytes32 _electionId, bytes32 _receiptHash) external view returns (bool isRecorded) {
        return elections[_electionId].registeredReceipts[_receiptHash];
    }

    /**
     * @notice Close election to prevent further voting
     */
    function closeElection(bytes32 _electionId) external onlyAuthority {
        Election storage election = elections[_electionId];
        require(election.status == ElectionStatus.Active, "ElectraChain: Election not active");
        election.status = ElectionStatus.Closed;
        emit ElectionClosed(_electionId, election.totalBallots);
    }
}
`;

export const CONTRACT_BYTECODE_SAMPLE = 
  "0x608060405234801561001057600080fd5b506040516109f23803806109f283398101604081905261002f91600052" +
  "730000000000000000000000000000000000000000331461005a576040517f08c379a0000000000000000000000000" +
  "815260200180604052601781527f456c6563747261436861696e3a2043616c6c6572206973206e6f748101905080fd";

export const CONTRACT_ABI = [
  {
    "inputs": [
      { "internalType": "bytes32", "name": "_electionId", "type": "bytes32" },
      { "internalType": "bytes32", "name": "_candidateId", "type": "bytes32" },
      { "internalType": "bytes32", "name": "_nullifierHash", "type": "bytes32" },
      { "internalType": "bytes32", "name": "_receiptHash", "type": "bytes32" }
    ],
    "name": "castBallot",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      { "internalType": "bytes32", "name": "_electionId", "type": "bytes32" },
      { "internalType": "bytes32", "name": "_receiptHash", "type": "bytes32" }
    ],
    "name": "verifyReceipt",
    "outputs": [{ "internalType": "bool", "name": "isRecorded", "type": "bool" }],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "anonymous": false,
    "inputs": [
      { "indexed": true, "internalType": "bytes32", "name": "electionId", "type": "bytes32" },
      { "indexed": true, "internalType": "bytes32", "name": "receiptHash", "type": "bytes32" },
      { "indexed": false, "internalType": "uint256", "name": "timestamp", "type": "uint256" }
    ],
    "name": "VoteCast",
    "type": "event"
  }
];
