import { apiRequest } from './api';
import { Gender } from '../types';

export const MAX_VOTER_ID_FILE_BYTES = 5 * 1000 * 1000; // 5 MB (5,000,000 bytes)

export type VoterIdRejectionCode =
  | 'FILE_TOO_LARGE'
  | 'NOT_VOTER_ID'
  | 'BLURRY_PHOTO'
  | 'UNSUPPORTED_FILE';

export interface ScannedVoterCard {
  normalizedFile: File;
  rejected?: boolean;
  errorCode?: VoterIdRejectionCode;
  errorMessage?: string;
  ocrStatus: 'completed' | 'not_run';
  epicNumber: string;
  fullName: string;
  dob: string;
  gender: Gender | '';
  state: string;
  district: string;
  constituency: string;
  readableSummary: string;
  source: 'gemini_vision' | 'local_ocr' | 'direct_accept';
}

const DIRECT_UPLOAD_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf'
]);

export function extractEpicFromText(raw: string): string {
  const upper = String(raw || '').toUpperCase();
  if (!upper) return '';

  const slashMatch = upper.match(/[A-Z]{2}\s*\/\s*\d{2}\s*\/\s*\d{3}\s*\/\s*\d{6,7}/);
  if (slashMatch) {
    return slashMatch[0].replace(/\s+/g, '');
  }

  // Match spaced or hyphenated EPIC numbers like "ABC 1234567" or "ABC-1234567"
  const spacedMatch = upper.match(/\b([A-Z]{2,3})[\s-]?(\d{7,8})\b/);
  if (spacedMatch) {
    return `${spacedMatch[1]}${spacedMatch[2]}`;
  }

  return '';
}

function hasVoterIdTextCues(raw: string): boolean {
  const upper = String(raw || '').toUpperCase();
  if (!upper) return false;
  if (extractEpicFromText(upper)) return true;
  const cues = [
    'ELECTION COMMISSION',
    'ELECTOR PHOTO IDENTITY',
    'ELECTOR',
    'IDENTITY CARD',
    'VOTER ID',
    'VOTER',
    'EPIC',
    'FATHER',
    'HUSBAND',
    'ELECTORAL',
    'CONSTITUENCY'
  ];
  return cues.some(c => upper.includes(c));
}

/**
 * Measures spatial sharpness via 2D discrete Laplacian variance on an offscreen canvas.
 * Detects heavily out-of-focus / smeared / flat images cleanly while preserving crisp ID photos.
 */
async function checkImageBlur(file: File): Promise<{ blurry: boolean; score: number }> {
  if (!file.type.startsWith('image/')) {
    return { blurry: false, score: 100 };
  }

  return new Promise(resolve => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const targetMax = 320;
        const scale = Math.min(1, targetMax / Math.max(img.width, img.height, 1));
        const w = Math.max(32, Math.round(img.width * scale));
        const h = Math.max(32, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve({ blurry: false, score: 100 });
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const { data } = ctx.getImageData(0, 0, w, h);
        const gray = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) {
          const p = i * 4;
          gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
        }

        let sum = 0;
        let sumSq = 0;
        let count = 0;
        let strongEdges = 0;
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const idx = y * w + x;
            const lap =
              gray[idx - w] +
              gray[idx - 1] -
              4 * gray[idx] +
              gray[idx + 1] +
              gray[idx + w];
            sum += lap;
            sumSq += lap * lap;
            if (Math.abs(lap) > 16) strongEdges++;
            count++;
          }
        }
        URL.revokeObjectURL(url);
        if (count === 0) {
          resolve({ blurry: false, score: 100 });
          return;
        }
        const mean = sum / count;
        const variance = sumSq / count - mean * mean;
        const edgeRatio = strongEdges / count;
        const blurry = variance < 32 && edgeRatio < 0.03;
        resolve({ blurry, score: variance });
      } catch {
        URL.revokeObjectURL(url);
        resolve({ blurry: false, score: 100 });
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ blurry: false, score: 100 });
    };
    img.src = url;
  });
}

/**
 * Normalizes browser images (<= 5 MB) into clean JPG/PNG/WEBP/PDF without silently
 * compressing files that violate the 5 MB hard cap.
 */
export async function normalizeDocumentFile(file: File): Promise<File> {
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    return file;
  }

  if (DIRECT_UPLOAD_MIME_TYPES.has(file.type) && file.size <= MAX_VOTER_ID_FILE_BYTES) {
    return file;
  }

  // Convert non-standard browser image formats (e.g. BMP/HEIC/AVIF) under 5 MB into clean JPEG
  return new Promise<File>((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const maxDim = 1800;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(file);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            if (!blob) {
              resolve(file);
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, '') || 'voter_id';
            resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }));
          },
          'image/jpeg',
          0.92
        );
      } catch {
        URL.revokeObjectURL(url);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

/**
 * Enhances contrast & upscales a photo on an offscreen canvas so Tesseract fallback
 * can read patterned/low-contrast ID cards far better than raw pixels.
 */
async function preprocessImageForTesseract(file: File): Promise<Blob | File> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const scale = img.width < 1200 ? Math.min(2, 1400 / Math.max(img.width, 1)) : 1;
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(file);
          return;
        }
        ctx.filter = 'grayscale(100%) contrast(155%) brightness(108%)';
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            resolve(blob || file);
          },
          'image/png',
          0.95
        );
      } catch {
        URL.revokeObjectURL(url);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

function makeRejectedScan(
  file: File,
  errorCode: VoterIdRejectionCode,
  errorMessage: string
): ScannedVoterCard {
  return {
    normalizedFile: file,
    rejected: true,
    errorCode,
    errorMessage,
    ocrStatus: 'not_run',
    epicNumber: '',
    fullName: '',
    dob: '',
    gender: '',
    state: '',
    district: '',
    constituency: '',
    readableSummary: errorMessage,
    source: 'direct_accept'
  };
}

const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
  'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
  'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh',
  'Uttarakhand', 'West Bengal', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Puducherry', 'Chandigarh'
];

function parseDobFromText(raw: string): string {
  const text = String(raw || '');
  // Priority: DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY near DOB or anywhere
  const dmyMatches = Array.from(text.matchAll(/\b(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.]((?:19|20)\d{2})\b/g));
  for (const m of dmyMatches) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 1900 && y <= 2012) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  const ymd = text.match(/\b((?:19|20)\d{2})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})\b/);
  if (ymd) {
    const y = Number(ymd[1]);
    const mo = Number(ymd[2]);
    const d = Number(ymd[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 1900 && y <= 2012) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  const yob = text.match(/(?:Year\s*of\s*Birth|Birth\s*Year|YOB|DOB|Date\s*of\s*Birth)[\s:\/\-]*((?:19|20)\d{2})\b/i);
  if (yob && Number(yob[1]) <= 2012) {
    return `${yob[1]}-01-01`;
  }
  const ageMatch = text.match(/\bAge(?:\s*as\s*on[^:\n]*)?[\s:]*(\d{2})\b/i);
  if (ageMatch) {
    const age = Number(ageMatch[1]);
    if (age >= 18 && age <= 110) {
      const approxYear = new Date().getFullYear() - age;
      return `${approxYear}-01-01`;
    }
  }
  return '';
}

function parseGenderFromText(raw: string): Gender | '' {
  const lower = String(raw || '').toLowerCase();
  if (/\bfemale\b/.test(lower) || /sex\s*[:\/\-]?\s*f\b/.test(lower) || /gender\s*[:\/\-]?\s*f\b/.test(lower)) {
    return 'Female';
  }
  if (/\bmale\b/.test(lower) || /sex\s*[:\/\-]?\s*m\b/.test(lower) || /gender\s*[:\/\-]?\s*m\b/.test(lower)) {
    return 'Male';
  }
  if (/\bother\b|\btransgender\b|\bthird\s*gender\b/.test(lower)) {
    return 'Other';
  }
  return '';
}

function parseNameFromText(raw: string): string {
  const lines = String(raw || '')
    .split(/\r?\n/)
    .map(l => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Skip Father/Husband/Mother name lines
    if (/\b(father|husband|mother|spouse|relation|guardian)\b/i.test(line)) {
      continue;
    }
    const match = line.match(/(?:Elector'?s?\s*Name|Name)\s*[:\-]\s*([A-Za-z][A-Za-z .']{2,50})/i);
    if (match?.[1]) {
      const candidate = match[1].replace(/[^A-Za-z .']/g, '').trim();
      if (candidate.length >= 3 && !/\b(father|husband|election|commission|card|india)\b/i.test(candidate)) {
        return candidate;
      }
    }
    if (/^(?:Elector'?s?\s*Name|Name)\s*[:\-]?\s*$/i.test(line) && lines[i + 1]) {
      const nextLine = lines[i + 1].replace(/[^A-Za-z .']/g, '').trim();
      if (nextLine.length >= 3 && !/\b(father|husband|mother)\b/i.test(nextLine)) {
        return nextLine;
      }
    }
  }
  return '';
}

function parseLocationFromText(raw: string): { state: string; district: string; constituency: string } {
  const text = String(raw || '');
  const lower = text.toLowerCase();
  const state = INDIAN_STATES.find(s => lower.includes(s.toLowerCase())) || '';
  const distMatch = text.match(/District\s*[:\-]\s*([A-Za-z .'-]{2,40})/i);
  const constMatch = text.match(/(?:Constituency|Assembly\s*Constituency)\s*[:\-]\s*([A-Za-z0-9 .'\-()]{2,50})/i);
  return {
    state,
    district: distMatch?.[1]?.trim() || '',
    constituency: constMatch?.[1]?.trim() || ''
  };
}

function parseVoterIdFieldsFromOcrText(raw: string) {
  const epicNumber = extractEpicFromText(raw);
  const fullName = parseNameFromText(raw);
  const dob = parseDobFromText(raw);
  const gender = parseGenderFromText(raw);
  const loc = parseLocationFromText(raw);

  const summaryParts: string[] = [];
  if (epicNumber) summaryParts.push(`EPIC: ${epicNumber}`);
  if (fullName) summaryParts.push(`Name: ${fullName}`);
  if (dob) summaryParts.push(`DOB: ${dob}`);
  if (gender) summaryParts.push(`Gender: ${gender}`);
  if (loc.constituency) summaryParts.push(`Constituency: ${loc.constituency}`);

  return {
    epicNumber,
    fullName,
    dob,
    gender,
    state: loc.state,
    district: loc.district,
    constituency: loc.constituency,
    readableSummary:
      summaryParts.length > 0 ? summaryParts.join(' • ') : 'Voter ID card attached and accepted.'
  };
}

/**
 * Validates and scans an uploaded Voter ID card:
 * 1) Hard 5 MB file size limit check BEFORE compression/scaling.
 * 2) Blur / sharpness check on images.
 * 3) Server-side Gemini Vision authenticity & OCR extraction (rejects non-Voter-ID & blurry cards).
 * 4) Local Tesseract OCR fallback whenever server vision is unavailable OR returned incomplete fields.
 */
export async function scanVoterIdCard(
  rawFile: File,
  onProgress?: (pct: number) => void
): Promise<ScannedVoterCard> {
  if (rawFile.size > MAX_VOTER_ID_FILE_BYTES) {
    return makeRejectedScan(
      rawFile,
      'FILE_TOO_LARGE',
      'Maximum file size exceeded (limit 5 MB)'
    );
  }

  onProgress?.(15);
  const normalizedFile = await normalizeDocumentFile(rawFile);

  if (normalizedFile.size > MAX_VOTER_ID_FILE_BYTES) {
    return makeRejectedScan(
      rawFile,
      'FILE_TOO_LARGE',
      'Maximum file size exceeded (limit 5 MB)'
    );
  }

  // Local client sharpness check before server round-trip
  if (normalizedFile.type.startsWith('image/')) {
    const quality = await checkImageBlur(normalizedFile);
    if (quality.blurry) {
      return makeRejectedScan(
        normalizedFile,
        'BLURRY_PHOTO',
        'Uploaded photo is blurry. Please upload a clear, sharp Voter ID photo.'
      );
    }
  }

  // Primary path: Server-side Gemini Vision document authenticity & extraction
  let serverExtracted: Partial<ScannedVoterCard> | null = null;
  let serverFullyValidated = false;
  try {
    onProgress?.(35);
    const formPayload = new FormData();
    formPayload.append('document', normalizedFile);
    const { ok, status, data } = await apiRequest<any>('/api/documents/scan-id', {
      method: 'POST',
      body: formPayload,
      isFormData: true
    });

    if (!ok && status === 413) {
      return makeRejectedScan(
        normalizedFile,
        'FILE_TOO_LARGE',
        'Maximum file size exceeded (limit 5 MB)'
      );
    }

    if (!ok && (status === 400 || data?.rejected)) {
      const code: VoterIdRejectionCode =
        data?.errorCode === 'FILE_TOO_LARGE' ||
        data?.errorCode === 'NOT_VOTER_ID' ||
        data?.errorCode === 'BLURRY_PHOTO'
          ? data.errorCode
          : 'UNSUPPORTED_FILE';
      return makeRejectedScan(
        normalizedFile,
        code,
        data?.message || 'Uploaded file was rejected. Please upload a clear Voter ID card (max 5 MB).'
      );
    }

    if (ok && data?.success && data?.extracted) {
      const ex = data.extracted;
      serverFullyValidated = true;
      serverExtracted = {
        epicNumber: ex.epicNumber || '',
        fullName: ex.fullName || '',
        dob: ex.dob || '',
        gender: (ex.gender as Gender | '') || '',
        state: ex.state || '',
        district: ex.district || '',
        constituency: ex.constituency || '',
        readableSummary: ex.readableSummary || 'Voter ID card scanned and accepted.'
      };

      // Return immediately if primary scan extracted the core fields cleanly
      if (serverExtracted.epicNumber && serverExtracted.fullName && serverExtracted.dob && serverExtracted.gender) {
        onProgress?.(100);
        return {
          normalizedFile,
          rejected: false,
          ocrStatus: 'completed',
          epicNumber: serverExtracted.epicNumber,
          fullName: serverExtracted.fullName,
          dob: serverExtracted.dob,
          gender: serverExtracted.gender as Gender | '',
          state: serverExtracted.state || '',
          district: serverExtracted.district || '',
          constituency: serverExtracted.constituency || '',
          readableSummary: serverExtracted.readableSummary || 'Voter ID card scanned and accepted.',
          source: 'gemini_vision'
        };
      }
    }
  } catch {
    // Fall back cleanly to local Tesseract OCR when server scan is unavailable
  }

  // Fallback/enrichment path for images: enhanced preprocessing + Tesseract.js
  if (normalizedFile.type.startsWith('image/')) {
    try {
      onProgress?.(55);
      const enhancedBlob = await preprocessImageForTesseract(normalizedFile);
      const Tesseract = await import('tesseract.js');
      const res = await Tesseract.recognize(enhancedBlob as File, 'eng', {
        logger: (m: any) => {
          if (m?.status === 'recognizing text' && typeof m.progress === 'number') {
            onProgress?.(55 + Math.round(m.progress * 40));
          }
        }
      });

      const rawText = (res?.data?.text || '').trim();
      const confidence = Number(res?.data?.confidence ?? 0);
      const parsedLocal = parseVoterIdFieldsFromOcrText(rawText);
      const looksLikeVoterId = serverFullyValidated || hasVoterIdTextCues(rawText);

      if (!looksLikeVoterId) {
        return makeRejectedScan(
          normalizedFile,
          confidence < 35 ? 'BLURRY_PHOTO' : 'NOT_VOTER_ID',
          confidence < 35
            ? 'Uploaded photo is blurry or unreadable. Please upload a clear, sharp Voter ID photo.'
            : 'Uploaded photo is not a Voter ID card. Please upload your official EPIC / Voter ID card.'
        );
      }

      const mergedEpic = serverExtracted?.epicNumber || parsedLocal.epicNumber;
      const mergedName = serverExtracted?.fullName || parsedLocal.fullName;
      const mergedDob = serverExtracted?.dob || parsedLocal.dob;
      const mergedGender = (serverExtracted?.gender || parsedLocal.gender) as Gender | '';
      const mergedState = serverExtracted?.state || parsedLocal.state;
      const mergedDistrict = serverExtracted?.district || parsedLocal.district;
      const mergedConstituency = serverExtracted?.constituency || parsedLocal.constituency;

      const summaryParts: string[] = [];
      if (mergedEpic) summaryParts.push(`EPIC: ${mergedEpic}`);
      if (mergedName) summaryParts.push(`Name: ${mergedName}`);
      if (mergedDob) summaryParts.push(`DOB: ${mergedDob}`);
      if (mergedGender) summaryParts.push(`Gender: ${mergedGender}`);
      if (mergedConstituency) summaryParts.push(`Constituency: ${mergedConstituency}`);

      onProgress?.(100);
      return {
        normalizedFile,
        rejected: false,
        ocrStatus: mergedEpic || mergedName || mergedDob ? 'completed' : 'not_run',
        epicNumber: mergedEpic,
        fullName: mergedName,
        dob: mergedDob,
        gender: mergedGender,
        state: mergedState,
        district: mergedDistrict,
        constituency: mergedConstituency,
        readableSummary:
          summaryParts.length > 0
            ? summaryParts.join(' • ')
            : serverExtracted?.readableSummary || 'Voter ID card attached and accepted.',
        source: serverExtracted ? 'gemini_vision' : mergedEpic || mergedName ? 'local_ocr' : 'direct_accept'
      };
    } catch {
      // Fall through cleanly below if Tesseract errors
    }
  }

  onProgress?.(100);
  if (serverExtracted) {
    return {
      normalizedFile,
      rejected: false,
      ocrStatus: serverExtracted.epicNumber || serverExtracted.fullName ? 'completed' : 'not_run',
      epicNumber: serverExtracted.epicNumber || '',
      fullName: serverExtracted.fullName || '',
      dob: serverExtracted.dob || '',
      gender: (serverExtracted.gender as Gender | '') || '',
      state: serverExtracted.state || '',
      district: serverExtracted.district || '',
      constituency: serverExtracted.constituency || '',
      readableSummary: serverExtracted.readableSummary || 'Voter ID card scanned and accepted.',
      source: 'gemini_vision'
    };
  }

  return {
    normalizedFile,
    rejected: false,
    ocrStatus: 'not_run',
    epicNumber: '',
    fullName: '',
    dob: '',
    gender: '',
    state: '',
    district: '',
    constituency: '',
    readableSummary: 'Voter ID card attached and accepted.',
    source: 'direct_accept'
  };
}
