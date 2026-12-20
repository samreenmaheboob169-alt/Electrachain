import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { VotingReceiptRecord } from '../types';

export function buildReceiptVerificationUrl(receiptCode: string): string {
  if (typeof window === 'undefined') return `/?verifyReceipt=${encodeURIComponent(receiptCode)}`;
  return `${window.location.origin}/?verifyReceipt=${encodeURIComponent(receiptCode)}`;
}

export function maskEpicDisplay(raw?: string): string {
  const clean = String(raw || '').trim().toUpperCase();
  if (!clean) return '****';
  if (clean.includes('*')) return clean;
  if (clean.length <= 4) return `${clean[0] || '*'}***`;
  const prefix = clean.slice(0, 3);
  const suffix = clean.slice(-3);
  return `${prefix}${'*'.repeat(Math.max(4, clean.length - 6))}${suffix}`;
}

export async function generateReceiptQrDataUrl(receiptCode: string): Promise<string> {
  const url = buildReceiptVerificationUrl(receiptCode);
  return QRCode.toDataURL(url, {
    width: 240,
    margin: 1,
    color: {
      dark: '#0f172a',
      light: '#ffffff'
    }
  });
}

/**
 * Generates and downloads a privacy-preserving official-style PDF Voting Receipt.
 * Strictly excludes candidate selection, party choice, full EPIC/Voter ID, mobile, email, face photograph, or OTP.
 */
export async function downloadVotingReceiptPdf(receipt: VotingReceiptRecord): Promise<void> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const verifyUrl = receipt.verificationUrl || buildReceiptVerificationUrl(receipt.receiptCode);
  const qrDataUrl = await generateReceiptQrDataUrl(receipt.receiptCode);

  const pageWidth = doc.internal.pageSize.getWidth();
  const left = 42;
  const contentWidth = pageWidth - left * 2;

  // Header Banner (Navy + Gold Accent)
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setFillColor(217, 119, 6);
  doc.rect(0, 88, pageWidth, 4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('ELECTRACHAIN', left, 40);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text('OFFICIAL PRIVACY-PRESERVING VOTING CONFIRMATION RECEIPT', left, 58);
  doc.text(
    receipt.isDemo
      ? 'MODE: LOCAL TESTNET LEDGER — PRIVACY-SAFE PROOF OF BALLOT INCLUSION'
      : 'VERIFIED ELECTION PROTOCOL — PRIVACY-PRESERVING PROOF OF INCLUSION',
    left,
    73
  );

  // Unique Receipt Reference Highlight Box
  let y = 108;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(left, y, contentWidth, 56, 6, 6, 'FD');

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('UNIQUE RECEIPT REFERENCE NUMBER', left + 14, y + 18);

  doc.setTextColor(180, 83, 9);
  doc.setFont('courier', 'bold');
  doc.setFontSize(17);
  doc.text(receipt.receiptCode, left + 14, y + 42);

  doc.setTextColor(5, 150, 105);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`STATUS: ${String(receipt.status || 'confirmed').toUpperCase()}`, pageWidth - left - 118, y + 34);

  y += 72;

  const drawSectionHeader = (title: string) => {
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(191, 219, 254);
    doc.roundedRect(left, y, contentWidth, 22, 4, 4, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 58, 138);
    doc.text(title.toUpperCase(), left + 10, y + 14);
    y += 34;
  };

  const drawRow = (label: string, value: string, mono = false) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(label, left + 4, y);

    doc.setFont(mono ? 'courier' : 'helvetica', 'normal');
    doc.setFontSize(mono ? 8.5 : 9);
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(value, contentWidth - 170);
    doc.text(wrapped, left + 165, y);
    y += Math.max(18, wrapped.length * 12 + 6);

    doc.setDrawColor(226, 232, 240);
    doc.line(left, y - 6, pageWidth - left, y - 6);
  };

  // 1. Voter Information (only rendered on voter's private receipt copy; never exposed on public QR lookup)
  if (receipt.voterFullName || receipt.maskedEpic || receipt.faceVerificationStatus) {
    drawSectionHeader('Voter Information');
    drawRow('Registered Full Name', receipt.voterFullName || 'Verified Voter');
    drawRow('Masked EPIC / Voter ID', maskEpicDisplay(receipt.maskedEpic), true);
    if (typeof receipt.voterAge === 'number' && receipt.voterAge >= 18) {
      drawRow('Age', `${receipt.voterAge} years`);
    }
    drawRow('Face Verification Status', receipt.faceVerificationStatus || 'Successful');
    y += 6;
  }

  // 2. Election Information
  drawSectionHeader('Election Information');
  drawRow('Election Name', receipt.electionTitle);
  drawRow('Election Identifier', receipt.electionId, true);
  drawRow('Constituency', receipt.constituency);
  drawRow('Accepted Voting Timestamp', new Date(receipt.issuedAt).toUTCString());
  y += 6;

  // 3. Blockchain Verification
  drawSectionHeader('Blockchain Verification');
  drawRow('Receipt Reference Number', receipt.receiptCode, true);
  drawRow('Blockchain Block Number', `#${receipt.blockNumber}`, true);
  drawRow('Ledger Transaction Hash', receipt.txHash, true);
  drawRow('Cryptographic Receipt Hash', receipt.receiptHash, true);

  // QR Verification Box
  y += 8;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(left, y, contentWidth, 114, 6, 6, 'FD');

  doc.addImage(qrDataUrl, 'PNG', left + 12, y + 10, 94, 94);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('QR Receipt Authenticity Verification', left + 122, y + 26);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const qrNote = doc.splitTextToSize(
    'Scan this QR code or visit the ElectraChain Receipt Verifier to confirm cryptographic ledger inclusion. The QR code never exposes biometric images, EPIC number, or candidate selection.',
    contentWidth - 136
  );
  doc.text(qrNote, left + 122, y + 42);

  doc.setFont('courier', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(29, 78, 216);
  const urlLines = doc.splitTextToSize(verifyUrl, contentWidth - 136);
  doc.text(urlLines, left + 122, y + 84);

  // Privacy Guarantee Footer
  y += 126;
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(191, 219, 254);
  doc.roundedRect(left, y, contentWidth, 62, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 58, 138);
  doc.text('BALLOT SECRECY & VOTER PRIVACY GUARANTEE', left + 12, y + 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(30, 64, 175);
  const privacyCopy = doc.splitTextToSize(
    'This receipt is cryptographic proof that an eligible ballot was accepted into an immutable SHA-256 Merkle block. To protect voter secrecy and prevent coercion, no candidate choice, party preference, full EPIC/Voter ID number, or facial photograph is stored on public blockchain transactions or exposed by the QR verifier.',
    contentWidth - 24
  );
  doc.text(privacyCopy, left + 12, y + 32);

  doc.save(`ElectraChain-Receipt-${receipt.receiptCode}.pdf`);
}
