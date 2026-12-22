import { GoogleGenAI } from '@google/genai';

export interface ExtractedVoterCardData {
  isVoterIdCard: boolean;
  isBlurry: boolean;
  notVoterIdReason: string;
  blurReason: string;
  epicNumber: string;
  fullName: string;
  dob: string;
  gender: 'Male' | 'Female' | 'Other' | '';
  state: string;
  district: string;
  constituency: string;
  readableSummary: string;
}

export interface ServerOcrResult {
  ok: boolean;
  providerAvailable: boolean;
  data?: ExtractedVoterCardData;
  errorMessage?: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });
}

export function normalizeExtractedEpic(raw: string): string {
  const upper = String(raw || '').trim().toUpperCase();
  if (!upper) return '';

  // Preserve slash format XX/00/000/000000(0)
  const slashMatch = upper.match(/[A-Z]{2}\s*\/\s*\d{2}\s*\/\s*\d{3}\s*\/\s*\d{6,7}/);
  if (slashMatch) {
    return slashMatch[0].replace(/\s+/g, '');
  }

  // Strip spaces and hyphens for standard EPIC (e.g. ABC 1234567 -> ABC1234567)
  const compact = upper.replace(/[\s-]+/g, '');
  const standardMatch = compact.match(/[A-Z]{2,3}\d{7,8}/);
  if (standardMatch) {
    return standardMatch[0];
  }

  return '';
}

function normalizeDob(raw: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;

  // Handle DD/MM/YYYY, DD-MM-YYYY, or DD.MM.YYYY common on Indian Voter IDs
  const dmy = cleaned.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3];
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${year}-${month}-${day}`;
    }
  }

  // Handle YYYY/MM/DD or YYYY.MM.DD
  const ymd = cleaned.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/);
  if (ymd) {
    const year = ymd[1];
    const month = ymd[2].padStart(2, '0');
    const day = ymd[3].padStart(2, '0');
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${year}-${month}-${day}`;
    }
  }

  // Handle "15 Aug 1998" / "15-Aug-1998"
  const months: Record<string, string> = {
    jan: '01', january: '01',
    feb: '02', february: '02',
    mar: '03', march: '03',
    apr: '04', april: '04',
    may: '05',
    jun: '06', june: '06',
    jul: '07', july: '07',
    aug: '08', august: '08',
    sep: '09', sept: '09', september: '09',
    oct: '10', october: '10',
    nov: '11', november: '11',
    dec: '12', december: '12'
  };
  const named = cleaned.match(/^(\d{1,2})[\s\-\/]+([A-Za-z]+)[\s\-\/,]+(\d{4})$/);
  if (named) {
    const m = months[named[2].toLowerCase()];
    if (m) {
      return `${named[3]}-${m}-${named[1].padStart(2, '0')}`;
    }
  }

  // Fallback for cards showing only Year of Birth (e.g. "1998")
  const yearOnly = cleaned.match(/^(19\d{2}|20\d{2})$/);
  if (yearOnly) {
    return `${yearOnly[1]}-01-01`;
  }

  return '';
}

function normalizeGender(raw: string): 'Male' | 'Female' | 'Other' | '' {
  const lower = String(raw || '').trim().toLowerCase();
  if (!lower) return '';
  if (lower.includes('female') || lower.includes('woman') || lower === 'f' || /\bf\b/.test(lower)) return 'Female';
  if (lower.includes('male') || lower.includes('man') || lower === 'm' || /\bm\b/.test(lower)) return 'Male';
  if (lower.includes('other') || lower.includes('third') || lower.includes('trans')) return 'Other';
  return '';
}

function extractInteractionRawText(interaction: any): string {
  const direct = typeof interaction?.output_text === 'string' ? interaction.output_text.trim() : '';
  if (direct) return direct;

  if (Array.isArray(interaction?.steps)) {
    let combined = '';
    for (const step of interaction.steps) {
      if (step?.type === 'model_output' && Array.isArray(step?.content)) {
        for (const part of step.content) {
          if (part?.type === 'text' && typeof part?.text === 'string') {
            combined += part.text;
          }
        }
      }
    }
    if (combined.trim()) return combined.trim();
  }

  return '';
}

function parseJsonFromRawText<T>(rawText: string): T {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    throw new Error('Model returned an empty response.');
  }

  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(withoutFences) as T;
  } catch {
    const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (fencedMatch?.[1]) {
      return JSON.parse(fencedMatch[1].trim()) as T;
    }
    const objMatch = trimmed.match(/\{[\s\S]*\}/);
    if (objMatch?.[0]) {
      return JSON.parse(objMatch[0]) as T;
    }
    throw new Error('Model response did not contain valid JSON.');
  }
}

const modelCooldownUntil = new Map<string, number>();

function parseRetryCooldownMs(message: string): number {
  const lower = String(message || '').toLowerCase();
  const retryMatch = lower.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
  if (retryMatch && (retryMatch[1] || retryMatch[2] || retryMatch[3])) {
    const hrs = Number(retryMatch[1] || 0);
    const mins = Number(retryMatch[2] || 0);
    const secs = Number(retryMatch[3] || 0);
    const totalMs = ((hrs * 3600) + (mins * 60) + secs) * 1000;
    if (totalMs > 0) {
      return Math.min(Math.max(totalMs, 60_000), 60 * 60 * 1000);
    }
  }
  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('quota')) {
    return 15 * 60 * 1000;
  }
  if (lower.includes('503') || lower.includes('high demand') || lower.includes('overloaded')) {
    return 2 * 60 * 1000;
  }
  if (lower.includes('timed out') || lower.includes('timeout')) {
    return 3 * 60 * 1000;
  }
  return 0;
}

function isModelCoolingDown(model: string): boolean {
  const until = modelCooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

function markModelCooldown(model: string, errMessage: string): void {
  const cooldownMs = parseRetryCooldownMs(errMessage);
  if (cooldownMs > 0) {
    modelCooldownUntil.set(model, Date.now() + cooldownMs);
  }
}

async function withPromiseTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function extractVoterIdWithGemini(params: {
  buffer: Buffer;
  mimeType: string;
}): Promise<ServerOcrResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      ok: false,
      providerAvailable: false,
      errorMessage: 'GEMINI_API_KEY is not configured on the server.'
    };
  }

  const normalizedMime =
    params.mimeType === 'image/jpg' ? 'image/jpeg' : params.mimeType;
  const isPdf = normalizedMime === 'application/pdf';
  const base64Data = params.buffer.toString('base64');

  const prompt = [
    'Carefully inspect this uploaded file to determine first whether it is a genuine citizen Voter ID / EPIC card (including Indian Election Commission EPIC cards in English or regional languages) and whether it is sharp and legible.',
    'Step 1 (Authenticity): Set isVoterIdCard to TRUE only if this clearly shows a Voter ID / Elector Photo Identity Card / EPIC card. Set isVoterIdCard to FALSE if it is a selfie, casual portrait, scenery, random object, blank page, meme, screenshot of another app, Aadhaar card, PAN card, driving license, passport, or any non-Voter-ID image — and explain briefly in notVoterIdReason.',
    'Step 2 (Sharpness/Clarity): Set isBlurry to TRUE if the Voter ID card is out-of-focus, heavily motion-blurred, extremely pixelated, washed out, or illegible so the text/EPIC number cannot be read reliably — and explain briefly in blurReason. Set isBlurry to FALSE when text and portrait on the card are reasonably sharp and readable.',
    'Step 3 (Extraction): If it is a readable Voter ID card, extract the EPIC / Voter ID number printed on the card (typically 3 uppercase letters followed by 7 digits like ABC1234567, or legacy format XX/00/000/000000) without spaces.',
    'Extract Elector fullName in English/Latin letters (transliterate cleanly if printed only in regional script — NEVER extract Father/Husband/Mother name into fullName), Date of Birth in YYYY-MM-DD format (convert DD-MM-YYYY / DD/MM/YYYY / DD.MM.YYYY to YYYY-MM-DD; if only birth year is shown, return YYYY-01-01), Gender (Male, Female, or Other), and any State, District, or Constituency name visible.',
    'Set readableSummary to a short, clean summary of the extracted fields (never output garbled symbols).'
  ].join(' ');

  // Prefer gemini-3.5-flash-lite for fast structured OCR so gemini-helium's stricter daily quota stays free for face verification
  const ocrModels: Array<{ model: string; thinkingLevel: 'low' | 'minimal' }> = [
    { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
    { model: 'gemini-helium', thinkingLevel: 'low' },
    { model: 'gemini-4-hydrogen', thinkingLevel: 'low' }
  ];

  let lastOcrError = 'Unable to scan document with Gemini Vision.';

  for (const cfg of ocrModels) {
    if (isModelCoolingDown(cfg.model)) {
      continue;
    }
    try {
      const interaction = await withPromiseTimeout(
        ai.interactions.create({
        model: cfg.model,
        input: [
          isPdf
            ? {
                type: 'document',
                mime_type: 'application/pdf',
                data: base64Data
              }
            : {
                type: 'image',
                mime_type: normalizedMime,
                data: base64Data
              },
          {
            type: 'text',
            text: prompt
          }
        ],
        system_instruction:
          'You are a strict optical document verifier and parser for Indian Voter ID / EPIC cards. Reject non-Voter-ID photos and blurry photos honestly. Return only clean structured JSON matching the schema.',
        generation_config: {
          thinking_level: cfg.thinkingLevel
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              isVoterIdCard: {
                type: 'boolean',
                description: 'True ONLY if the file clearly shows a Voter ID / EPIC card; false for selfies, other IDs (Aadhaar/PAN/DL), objects, or non-ID images.'
              },
              isBlurry: {
                type: 'boolean',
                description: 'True if the card photo is too blurry, out-of-focus, or unreadable to reliably verify text and EPIC number.'
              },
              notVoterIdReason: {
                type: 'string',
                description: 'Reason if isVoterIdCard is false, otherwise empty string.'
              },
              blurReason: {
                type: 'string',
                description: 'Reason if isBlurry is true, otherwise empty string.'
              },
              epicNumber: {
                type: 'string',
                description: 'Extracted EPIC / Voter ID number with no spaces, or empty string if unreadable.'
              },
              fullName: {
                type: 'string',
                description: 'Elector full name on the card, or empty string if unreadable.'
              },
              dob: {
                type: 'string',
                description: 'Date of birth in YYYY-MM-DD format if visible, else empty string.'
              },
              gender: {
                type: 'string',
                description: 'Male, Female, Other, or empty string.'
              },
              state: {
                type: 'string',
                description: 'State or UT visible on the card, or empty string.'
              },
              district: {
                type: 'string',
                description: 'District visible on the card, or empty string.'
              },
              constituency: {
                type: 'string',
                description: 'Constituency name visible on the card, or empty string.'
              },
              readableSummary: {
                type: 'string',
                description: 'Clean concise human-readable summary of the card details.'
              }
            },
            required: [
              'isVoterIdCard',
              'isBlurry',
              'notVoterIdReason',
              'blurReason',
              'epicNumber',
              'fullName',
              'dob',
              'gender',
              'state',
              'district',
              'constituency',
              'readableSummary'
            ]
          }
        },
        store: false
        }),
        25_000,
        `${cfg.model} ID scan`
      );

      const rawText = extractInteractionRawText(interaction) || '{}';
      const parsed = parseJsonFromRawText<Partial<ExtractedVoterCardData>>(rawText);

      const isVoterIdCard = Boolean(parsed.isVoterIdCard);
      const isBlurry = Boolean(parsed.isBlurry);
      const notVoterIdReason = String(parsed.notVoterIdReason || '').trim();
      const blurReason = String(parsed.blurReason || '').trim();

      const epicNumber = normalizeExtractedEpic(parsed.epicNumber || '');
      const fullName = String(parsed.fullName || '').trim();
      const dob = normalizeDob(parsed.dob || '');
      const gender = normalizeGender(parsed.gender || '');
      const state = String(parsed.state || '').trim();
      const district = String(parsed.district || '').trim();
      const constituency = String(parsed.constituency || '').trim();

      const summaryParts: string[] = [];
      if (epicNumber) summaryParts.push(`EPIC: ${epicNumber}`);
      if (fullName) summaryParts.push(`Name: ${fullName}`);
      if (dob) summaryParts.push(`DOB: ${dob}`);
      if (gender) summaryParts.push(`Gender: ${gender}`);
      if (constituency) summaryParts.push(`Constituency: ${constituency}`);

      const readableSummary =
        summaryParts.length > 0
          ? summaryParts.join(' • ')
          : 'Voter ID card attached and accepted.';

      return {
        ok: true,
        providerAvailable: true,
        data: {
          isVoterIdCard,
          isBlurry,
          notVoterIdReason,
          blurReason,
          epicNumber,
          fullName,
          dob,
          gender,
          state,
          district,
          constituency,
          readableSummary
        }
      };
    } catch (err: any) {
      lastOcrError = err?.message || 'Unable to scan document with Gemini Vision.';
      markModelCooldown(cfg.model, lastOcrError);
      console.warn(`[ocr/scan-id] model ${cfg.model} failed:`, lastOcrError);
    }
  }

  return {
    ok: false,
    providerAvailable: true,
    errorMessage: lastOcrError
  };
}

export interface FaceComparisonWithIdResult {
  ok: boolean;
  providerAvailable: boolean;
  data?: {
    voterIdHasFace: boolean;
    liveHasSingleFace: boolean;
    isLikelyLivePerson: boolean;
    identityVerdict: 'MATCH' | 'DIFFERENT_PERSON' | 'UNCERTAIN';
    matchingFeatures: string[];
    mismatchedFeatures: string[];
    samePerson: boolean;
    similarityScore: number;
    reason: string;
  };
  errorMessage?: string;
}

interface RawPortraitComparison {
  voterIdHasFace?: boolean;
  liveHasSingleFace?: boolean;
  isLikelyLivePerson?: boolean;
  voterIdPortraitSummary?: string;
  liveFaceSummary?: string;
  matchingFeatures?: string[];
  mismatchedFeatures?: string[];
  identityVerdict?: string;
  samePerson?: boolean;
  similarityScore?: number;
  reason?: string;
}

const FACE_COMPARE_SCHEMA = {
  type: 'object',
  properties: {
    voterIdHasFace: {
      type: 'boolean',
      description: 'True only if Input 1 contains a visible primary human portrait photograph on the Voter ID card.'
    },
    liveHasSingleFace: {
      type: 'boolean',
      description: 'True only if Input 2 clearly shows exactly one unobstructed human face.'
    },
    isLikelyLivePerson: {
      type: 'boolean',
      description: 'True only if Input 2 is a direct live webcam capture of a real person, false if it is a photo of a phone/laptop/tablet screen, printed photograph, or ID card.'
    },
    voterIdPortraitSummary: {
      type: 'string',
      description: 'Independent objective description of the primary portrait face on Input 1 (face shape, apparent sex presentation, approximate age bracket, eyebrows, eye shape, nose bridge/tip, lip/mouth shape, jawline/chin).'
    },
    liveFaceSummary: {
      type: 'string',
      description: 'Independent objective description of the live face in Input 2 using the same facial structure attributes.'
    },
    matchingFeatures: {
      type: 'array',
      items: { type: 'string' },
      description: 'Specific stable facial features that genuinely match between Input 1 and Input 2.'
    },
    mismatchedFeatures: {
      type: 'array',
      items: { type: 'string' },
      description: 'Specific stable facial differences or discrepancies between Input 1 and Input 2 (empty array only if none).'
    },
    identityVerdict: {
      type: 'string',
      enum: ['MATCH', 'DIFFERENT_PERSON', 'UNCERTAIN'],
      description: 'Final strict verdict: MATCH only when clearly the exact same person; DIFFERENT_PERSON if another person or clear discrepancies; UNCERTAIN if too blurry, obscured, or ambiguous.'
    },
    samePerson: {
      type: 'boolean',
      description: 'True ONLY when identityVerdict is MATCH and Input 1 portrait and Input 2 live face are clearly the exact same individual.'
    },
    similarityScore: {
      type: 'number',
      description: 'Calibrated identity match score from 0.0 to 1.0 (<= 0.35 for DIFFERENT_PERSON, <= 0.50 for UNCERTAIN, 0.72-0.98 for confirmed MATCH).'
    },
    reason: {
      type: 'string',
      description: 'Concise plain-English explanation citing specific matching or mismatched facial features.'
    }
  },
  required: [
    'voterIdHasFace',
    'liveHasSingleFace',
    'isLikelyLivePerson',
    'voterIdPortraitSummary',
    'liveFaceSummary',
    'matchingFeatures',
    'mismatchedFeatures',
    'identityVerdict',
    'samePerson',
    'similarityScore',
    'reason'
  ]
} as const;

export async function compareFaceWithVoterIdWithGemini(params: {
  idBuffer: Buffer;
  idMimeType: string;
  liveImageBase64: string;
  liveMimeType?: string;
}): Promise<FaceComparisonWithIdResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      ok: false,
      providerAvailable: false,
      errorMessage: 'GEMINI_API_KEY is not configured on the server.'
    };
  }

  const normalizedIdMime =
    params.idMimeType === 'image/jpg' ? 'image/jpeg' : params.idMimeType;
  const isPdf = normalizedIdMime === 'application/pdf';
  const idBase64 = params.idBuffer.toString('base64');

  let cleanLiveMime = params.liveMimeType || 'image/jpeg';
  let cleanLiveBase64 = String(params.liveImageBase64 || '').trim();
  const dataUrlMatch = cleanLiveBase64.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (dataUrlMatch) {
    cleanLiveMime = dataUrlMatch[1] === 'image/jpg' ? 'image/jpeg' : dataUrlMatch[1];
    cleanLiveBase64 = dataUrlMatch[2];
  }

  if (!cleanLiveBase64 || cleanLiveBase64.length < 100) {
    return {
      ok: false,
      providerAvailable: true,
      errorMessage: 'Live camera face snapshot is missing or too small.'
    };
  }

  const prompt = [
    'STRICT BIOMETRIC IDENTITY VERIFICATION TASK:',
    'Input 1 is a registered Voter ID / EPIC card document. Locate ONLY the PRIMARY human portrait photograph printed on the card (ignore faint ghost/watermark duplicate portraits, text, holograms, emblems, and card background).',
    'Input 2 is a live webcam capture of the person attempting to vote.',
    'Do NOT assume Input 1 and Input 2 depict the same person. Your highest priority is preventing an impostor or wrong person from passing while accurately confirming the genuine cardholder.',
    'Follow these steps in order and return ONLY valid JSON:',
    '1. voterIdHasFace: true only if a usable human portrait photo is visible on Input 1.',
    '2. liveHasSingleFace: true only if Input 2 clearly shows exactly ONE unobstructed human face (eyes, nose, mouth, and jaw visible). Set false if 0 faces, 2+ faces, heavily cropped, or covered.',
    '3. isLikelyLivePerson: true only if Input 2 is a direct live webcam view of a real person. Set false if Input 2 shows a phone/tablet/laptop screen, rectangular bezel, pixel moiré, glare over a flat photo, printed photograph, or ID card.',
    '4. voterIdPortraitSummary: describe the primary person on Input 1 objectively (face shape, apparent sex presentation, approximate age bracket, eyebrow shape/spacing, eye shape/inter-ocular ratio, nose bridge/tip/width, philtrum/lip fullness/mouth width, cheekbones, jawline/chin).',
    '5. liveFaceSummary: describe the person in Input 2 objectively using the exact same attributes.',
    '6. Compare stable facial geometry independently (ignoring webcam horizontal mirroring, card lamination glare, print grain, lighting color shift, minor camera angle, hairstyle, headscarf/hijab, glasses, makeup, mild aging, or small weight change).',
    '7. CRITICAL: Two people of the same gender, age bracket, and ethnicity naturally share generic traits (oval face, dark eyes, medium lips, dark hair). Generic shared traits are NOT proof of a match — actively search for differences in eyebrow arch/thickness/height, eye spacing & eyelid shape, nose bridge length/width & tip shape, philtrum length, mouth width/corners, cheek fullness, and jawline/chin width.',
    '8. Populate matchingFeatures and mismatchedFeatures honestly.',
    '9. Decision rules (STRICT — default to rejecting on doubt):',
    '   - DIFFERENT_PERSON: If apparent sex presentation differs clearly, OR bone structure/proportions differ (eyes, nose, jaw, chin, eyebrows, lips), OR there are 2 or more clear structural discrepancies → set identityVerdict="DIFFERENT_PERSON", samePerson=false, similarityScore between 0.05 and 0.35.',
    '   - UNCERTAIN: If either face is too blurry, dark, occluded, heavily angled, or you are NOT confident they are the exact same individual → set identityVerdict="UNCERTAIN", samePerson=false, similarityScore between 0.30 and 0.50.',
    '   - MATCH: ONLY when Input 1 and Input 2 unmistakably depict the exact same individual across multiple distinctive facial landmarks with no structural contradictions → set identityVerdict="MATCH", samePerson=true, similarityScore calibrated accurately between 0.72 and 0.98 (do NOT reuse a fixed number).'
  ].join('\n');

  const inputItems = [
    isPdf
      ? {
          type: 'document' as const,
          mime_type: 'application/pdf',
          data: idBase64
        }
      : {
          type: 'image' as const,
          mime_type: normalizedIdMime,
          data: idBase64
        },
    {
      type: 'image' as const,
      mime_type: cleanLiveMime,
      data: cleanLiveBase64
    },
    {
      type: 'text' as const,
      text: prompt
    }
  ];

  const attempts: Array<{ model: string; useSchema: boolean; thinkingLevel: 'medium' | 'low' }> = [
    { model: 'gemini-helium', useSchema: true, thinkingLevel: 'low' },
    { model: 'gemini-4-hydrogen', useSchema: true, thinkingLevel: 'low' },
    { model: 'gemini-3.5-flash-lite', useSchema: true, thinkingLevel: 'medium' },
    { model: 'gemini-3.5-flash-lite', useSchema: true, thinkingLevel: 'low' },
    { model: 'gemini-3.5-flash-lite', useSchema: false, thinkingLevel: 'low' }
  ];

  let lastError = 'Unable to compare face against Voter ID photo.';
  let lastNoFaceData: FaceComparisonWithIdResult['data'] | null = null;

  for (const attempt of attempts) {
    if (isModelCoolingDown(attempt.model)) {
      continue;
    }
    try {
      const requestPayload: Record<string, any> = {
        model: attempt.model,
        input: inputItems,
        system_instruction:
          'You are a strict, impartial forensic facial comparison examiner performing user-consented election voter identity verification. Never assume two faces belong to the same person. Reject impostors, different individuals, spoofed screens/photos, and uncertain matches. Output ONLY valid JSON matching the requested schema.',
        generation_config: {
          thinking_level: attempt.thinkingLevel
        },
        store: false
      };

      if (attempt.useSchema) {
        requestPayload.response_format = {
          type: 'text',
          mime_type: 'application/json',
          schema: FACE_COMPARE_SCHEMA
        };
      }

      const timeoutMs = attempt.model === 'gemini-3.5-flash-lite' ? 20_000 : 12_000;
      const interaction = await withPromiseTimeout(
        ai.interactions.create(requestPayload as any),
        timeoutMs,
        `${attempt.model} portrait comparison`
      );
      const rawText = extractInteractionRawText(interaction);
      if (!rawText) {
        lastError = `${attempt.model} returned an empty response (status: ${String(interaction?.status || 'unknown')}).`;
        console.warn('[ocr/face-compare] empty output:', lastError);
        continue;
      }

      const parsed = parseJsonFromRawText<RawPortraitComparison>(rawText);
      const rawVerdict = String(parsed.identityVerdict || '').trim().toUpperCase();
      const identityVerdict: 'MATCH' | 'DIFFERENT_PERSON' | 'UNCERTAIN' =
        rawVerdict === 'MATCH'
          ? 'MATCH'
          : rawVerdict === 'DIFFERENT_PERSON'
            ? 'DIFFERENT_PERSON'
            : 'UNCERTAIN';

      const rawScore = Number(parsed.similarityScore);
      let score = Number.isFinite(rawScore) ? Math.max(0, Math.min(1, rawScore)) : 0;

      // Fail-closed consistency enforcement: never allow a non-MATCH verdict to keep a passing score
      const strictSamePerson = parsed.samePerson === true && identityVerdict === 'MATCH';
      if (!strictSamePerson) {
        score = Math.min(score, identityVerdict === 'DIFFERENT_PERSON' ? 0.35 : 0.50);
      }

      const resultData: NonNullable<FaceComparisonWithIdResult['data']> = {
        voterIdHasFace: parsed.voterIdHasFace === true,
        liveHasSingleFace: parsed.liveHasSingleFace === true,
        isLikelyLivePerson: parsed.isLikelyLivePerson === true,
        identityVerdict,
        matchingFeatures: Array.isArray(parsed.matchingFeatures)
          ? parsed.matchingFeatures.map(x => String(x || '').trim()).filter(Boolean).slice(0, 12)
          : [],
        mismatchedFeatures: Array.isArray(parsed.mismatchedFeatures)
          ? parsed.mismatchedFeatures.map(x => String(x || '').trim()).filter(Boolean).slice(0, 12)
          : [],
        samePerson: strictSamePerson,
        similarityScore: score,
        reason: String(parsed.reason || '').trim() || 'Voter ID portrait comparison completed.'
      };

      // If the first model missed the small portrait on the ID card, allow the fallback model a chance to inspect it
      if (!resultData.voterIdHasFace && !lastNoFaceData) {
        lastNoFaceData = resultData;
        console.warn(`[ocr/face-compare] ${attempt.model} reported voterIdHasFace=false, retrying next model:`, resultData.reason);
        continue;
      }

      return {
        ok: true,
        providerAvailable: true,
        data: resultData
      };
    } catch (err: any) {
      lastError = err?.message || 'Unable to compare face against Voter ID photo.';
      markModelCooldown(attempt.model, lastError);
      console.warn(`[ocr/face-compare] attempt (${attempt.model}, thinking=${attempt.thinkingLevel}, schema=${attempt.useSchema}) failed:`, lastError);
    }
  }

  if (lastNoFaceData) {
    return {
      ok: true,
      providerAvailable: true,
      data: lastNoFaceData
    };
  }

  return {
    ok: false,
    providerAvailable: true,
    errorMessage: lastError
  };
}
