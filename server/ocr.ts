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

  const ocrModels: Array<{ model: string; thinkingLevel: 'low' | 'minimal' }> = [
    { model: 'gemini-helium', thinkingLevel: 'low' },
    { model: 'gemini-4-hydrogen', thinkingLevel: 'low' }
  ];

  let lastOcrError = 'Unable to scan document with Gemini Vision.';

  for (const cfg of ocrModels) {
    try {
      const interaction = await ai.interactions.create({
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
      });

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
  samePerson?: boolean;
  similarityScore?: number;
  reason?: string;
}

const FACE_COMPARE_SCHEMA = {
  type: 'object',
  properties: {
    voterIdHasFace: {
      type: 'boolean',
      description: 'True if Input 1 contains a visible person portrait photo on the ID card.'
    },
    liveHasSingleFace: {
      type: 'boolean',
      description: 'True if Input 2 contains one clearly visible human face.'
    },
    isLikelyLivePerson: {
      type: 'boolean',
      description: 'True if Input 2 is a direct camera capture of a person rather than a photograph of a screen or printed card.'
    },
    samePerson: {
      type: 'boolean',
      description: 'True if the visual facial features in Input 2 are consistent with the portrait on Input 1.'
    },
    similarityScore: {
      type: 'number',
      description: 'Visual similarity score from 0.0 to 1.0.'
    },
    reason: {
      type: 'string',
      description: 'Short plain-English explanation of the visual portrait comparison.'
    }
  },
  required: [
    'voterIdHasFace',
    'liveHasSingleFace',
    'isLikelyLivePerson',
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
    'Input 1 is the user-consented Voter ID / EPIC document card (note: Indian EPIC cards typically print a small color or monochrome passport photo of the cardholder on the front left or right side, sometimes alongside a faint ghost/watermark copy).',
    'Input 2 is a direct webcam/selfie camera capture of the person.',
    'Analyze both images carefully and return ONLY a JSON object with fields: voterIdHasFace (boolean), liveHasSingleFace (boolean), isLikelyLivePerson (boolean), samePerson (boolean), similarityScore (number 0.0 to 1.0), reason (string).',
    '1. voterIdHasFace: true if any human passport/portrait photograph is visible on Input 1 (even if small or printed on a card), else false.',
    '2. liveHasSingleFace: true if Input 2 clearly shows one human face.',
    '3. isLikelyLivePerson: true if Input 2 is a direct webcam/selfie image of a person rather than a photo of a rectangular phone/laptop screen border or printed card.',
    '4. Visual facial comparison (samePerson & similarityScore): compare eye spacing, nose shape, jawline, eyebrows, lip proportions, and overall facial structure between the portrait on Input 1 and Input 2.',
    'Be fair and account for natural real-world differences between a printed small ID card photo and a webcam photo: print grain, card lamination glare, lower ID resolution, webcam mirroring, webcam lighting, eyeglasses, hairstyle, or mild aging.',
    'If they visibly depict the same individual, set samePerson to true and similarityScore in 0.72-0.95. If they clearly depict two different people, set samePerson to false and similarityScore below 0.42.'
  ].join(' ');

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

  const attempts: Array<{ model: string; useSchema: boolean; thinkingLevel: 'low' | 'minimal' }> = [
    { model: 'gemini-3.5-flash-lite', useSchema: true, thinkingLevel: 'minimal' },
    { model: 'gemini-helium', useSchema: true, thinkingLevel: 'minimal' },
    { model: 'gemini-helium', useSchema: false, thinkingLevel: 'minimal' }
  ];

  const withTimeout = async <T>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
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
  };

  let lastError = 'Unable to compare face against Voter ID photo.';
  let lastNoFaceData: FaceComparisonWithIdResult['data'] | null = null;

  for (const attempt of attempts) {
    try {
      const requestPayload: Record<string, any> = {
        model: attempt.model,
        input: inputItems,
        system_instruction:
          'You are an automated visual quality & portrait similarity assistant checking user-submitted election verification photos with explicit user consent. Respond strictly with valid JSON matching the requested fields.',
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

      const interaction = await withTimeout(
        ai.interactions.create(requestPayload as any),
        38_000,
        `${attempt.model} portrait comparison`
      );
      const rawText = extractInteractionRawText(interaction);
      if (!rawText) {
        lastError = `${attempt.model} returned an empty response (status: ${String(interaction?.status || 'unknown')}).`;
        console.warn('[ocr/face-compare] empty output:', lastError);
        continue;
      }

      const parsed = parseJsonFromRawText<RawPortraitComparison>(rawText);
      const score = Math.max(0, Math.min(1, Number(parsed.similarityScore ?? 0) || 0));
      const resultData = {
        voterIdHasFace: Boolean(parsed.voterIdHasFace),
        liveHasSingleFace: Boolean(parsed.liveHasSingleFace ?? true),
        isLikelyLivePerson: Boolean(parsed.isLikelyLivePerson ?? true),
        samePerson: Boolean(parsed.samePerson),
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
      console.warn(`[ocr/face-compare] attempt (${attempt.model}, schema=${attempt.useSchema}) failed:`, lastError);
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
