import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';

export interface ReceiptEmailPayload {
  receiptCode: string;
  receiptHash: string;
  electionId: string;
  electionTitle: string;
  constituency: string;
  txHash: string;
  blockNumber: number;
  status: string;
  issuedAt: string;
  isDemo: boolean;
  voterFullName?: string;
  maskedEpic?: string;
  voterAge?: number | null;
  faceVerificationStatus?: string;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function generateReceiptPdfBuffer(
  receipt: ReceiptEmailPayload,
  verificationUrl: string
): Promise<Buffer> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const qrDataUrl = await QRCode.toDataURL(verificationUrl, {
    width: 240,
    margin: 1,
    color: { dark: '#0f172a', light: '#ffffff' }
  });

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

  // Highlight Reference Box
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

  // 1. Voter Information (Privacy-Protected)
  drawSectionHeader('Voter Information');
  drawRow('Registered Full Name', receipt.voterFullName || 'Verified Voter');
  drawRow('Masked EPIC / Voter ID', receipt.maskedEpic || '****', true);
  if (typeof receipt.voterAge === 'number' && receipt.voterAge >= 18) {
    drawRow('Age', `${receipt.voterAge} years`);
  }
  drawRow('Face Verification Status', receipt.faceVerificationStatus || 'Successful');
  y += 6;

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
    'Scan this QR code or open the link below to verify cryptographic ledger inclusion. The QR code never exposes biometric images, EPIC number, or candidate selection.',
    contentWidth - 136
  );
  doc.text(qrNote, left + 122, y + 42);

  doc.setFont('courier', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(29, 78, 216);
  const urlLines = doc.splitTextToSize(verificationUrl, contentWidth - 136);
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
  const privacyText = doc.splitTextToSize(
    'This receipt confirms that your ballot was recorded in an immutable SHA-256 Merkle block without exposing your candidate choice, party preference, full EPIC number, or facial photograph. No personal identity information is written to public blockchain transactions.',
    contentWidth - 24
  );
  doc.text(privacyText, left + 12, y + 32);

  const arrayBuffer = doc.output('arraybuffer');
  return Buffer.from(arrayBuffer);
}

export function generateReceiptEmailText(receipt: ReceiptEmailPayload, verificationUrl: string): string {
  const ageLine =
    typeof receipt.voterAge === 'number' && receipt.voterAge >= 18 ? `\nAge: ${receipt.voterAge} years` : '';
  return `ElectraChain – Your Voting Confirmation Receipt

Your vote has been securely recorded and sealed on the ElectraChain ledger. A printable PDF receipt is attached to this email.

--- VOTER INFORMATION ---
Full Name: ${receipt.voterFullName || 'Verified Voter'}
Masked EPIC / Voter ID: ${receipt.maskedEpic || '****'}${ageLine}
Face Verification Status: ${receipt.faceVerificationStatus || 'Successful'}

--- ELECTION INFORMATION ---
Election Name: ${receipt.electionTitle}
Election Identifier: ${receipt.electionId}
Constituency: ${receipt.constituency}
Accepted Timestamp (UTC): ${new Date(receipt.issuedAt).toUTCString()}

--- BLOCKCHAIN VERIFICATION ---
Receipt Reference Number: ${receipt.receiptCode}
Blockchain Block Number: #${receipt.blockNumber}
Ledger Transaction Hash: ${receipt.txHash}
Cryptographic Receipt Hash: ${receipt.receiptHash}
Verify Authenticity Online: ${verificationUrl}

BALLOT SECRECY GUARANTEE:
Your candidate selection, party choice, full EPIC number, and face biometric image are NEVER included in this receipt or stored on public blockchain transactions.`;
}

export function generateReceiptEmailHtml(receipt: ReceiptEmailPayload, verificationUrl: string): string {
  const ageRow =
    typeof receipt.voterAge === 'number' && receipt.voterAge >= 18
      ? `<tr><td style="padding:6px 0;color:#64748b;font-weight:600;">Age</td><td style="padding:6px 0;color:#0f172a;text-align:right;">${receipt.voterAge} years</td></tr>`
      : '';

  return `
  <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:620px;margin:0 auto;background:#f8fafc;padding:24px;color:#0f172a;">
    <div style="background:#0f172a;color:#ffffff;padding:22px 24px;border-radius:14px 14px 0 0;border-bottom:4px solid #d97706;">
      <h1 style="margin:0;font-size:20px;letter-spacing:0.5px;">ELECTRACHAIN</h1>
      <p style="margin:4px 0 0;font-size:12px;color:#cbd5e1;">Voting Confirmation Receipt &amp; Privacy-Safe Ledger Proof</p>
    </div>

    <div style="background:#ffffff;padding:24px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 14px 14px;">
      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:14px 16px;margin-bottom:20px;">
        <div style="font-size:11px;font-weight:700;color:#92400e;text-transform:uppercase;letter-spacing:0.5px;">Unique Receipt Reference Number</div>
        <div style="font-size:22px;font-weight:800;font-family:monospace;color:#b45309;margin-top:4px;">${escapeHtml(receipt.receiptCode)}</div>
      </div>

      <h2 style="font-size:13px;text-transform:uppercase;letter-spacing:0.5px;color:#1e3a8a;background:#eff6ff;padding:8px 12px;border-radius:6px;margin:0 0 10px;">Voter Information</h2>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
        <tr><td style="padding:6px 0;color:#64748b;font-weight:600;">Registered Full Name</td><td style="padding:6px 0;color:#0f172a;text-align:right;font-weight:700;">${escapeHtml(receipt.voterFullName || 'Verified Voter')}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b;font-weight:600;">Masked EPIC / Voter ID</td><td style="padding:6px 0;color:#0f172a;text-align:right;font-family:monospace;">${escapeHtml(receipt.maskedEpic || '****')}</td></tr>
        ${ageRow}
        <tr><td style="padding:6px 0;color:#64748b;font-weight:600;">Face Verification Status</td><td style="padding:6px 0;color:#059669;text-align:right;font-weight:700;">${escapeHtml(receipt.faceVerificationStatus || 'Successful')}</td></tr>
      </table>

      <h2 style="font-size:13px;text-transform:uppercase;letter-spacing:0.5px;color:#1e3a8a;background:#eff6ff;padding:8px 12px;border-radius:6px;margin:0 0 10px;">Election Information</h2>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
        <tr><td style="padding:6px 0;color:#64748b;font-weight:600;">Election Name</td><td style="padding:6px 0;color:#0f172a;text-align:right;font-weight:600;">${escapeHtml(receipt.electionTitle)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b;font-weight:600;">Election Identifier</td><td style="padding:6px 0;color:#0f172a;text-align:right;font-family:monospace;">${escapeHtml(receipt.electionId)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b;font-weight:600;">Constituency</td><td style="padding:6px 0;color:#0f172a;text-align:right;">${escapeHtml(receipt.constituency)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b;font-weight:600;">Accepted Timestamp (UTC)</td><td style="padding:6px 0;color:#0f172a;text-align:right;">${escapeHtml(new Date(receipt.issuedAt).toUTCString())}</td></tr>
      </table>

      <h2 style="font-size:13px;text-transform:uppercase;letter-spacing:0.5px;color:#1e3a8a;background:#eff6ff;padding:8px 12px;border-radius:6px;margin:0 0 10px;">Blockchain Verification</h2>
      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:16px;">
        <tr><td style="padding:6px 0;color:#64748b;font-weight:600;">Blockchain Block Number</td><td style="padding:6px 0;color:#0f172a;text-align:right;font-family:monospace;font-weight:700;">#${receipt.blockNumber}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b;font-weight:600;">Ledger Transaction Hash</td><td style="padding:6px 0;color:#1d4ed8;text-align:right;font-family:monospace;word-break:break-all;">${escapeHtml(receipt.txHash)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b;font-weight:600;">Cryptographic Receipt Hash</td><td style="padding:6px 0;color:#334155;text-align:right;font-family:monospace;word-break:break-all;">${escapeHtml(receipt.receiptHash)}</td></tr>
      </table>

      <div style="text-align:center;margin:20px 0;">
        <a href="${escapeHtml(verificationUrl)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:12px 22px;border-radius:8px;">Verify Receipt on ElectraChain Ledger</a>
      </div>

      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px 14px;font-size:12px;color:#1e40af;line-height:1.5;">
        <strong>Ballot Secrecy Protected:</strong> Your PDF receipt is attached. Candidate selection, party preference, full EPIC number, and face photograph are never stored in public ledger transactions or exposed via the verification link.
      </div>
    </div>
  </div>`;
}
