/**
 * ElectraChain Backend API Client
 * Keeps server-verified Authorization Bearer token strictly in memory (never localStorage/sessionStorage).
 */

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export async function apiRequest<T = any>(
  path: string,
  options: {
    method?: string;
    body?: any;
    isFormData?: boolean;
    headers?: Record<string, string>;
  } = {}
): Promise<{ ok: boolean; status: number; data: T }> {
  const headers: Record<string, string> = { ...(options.headers || {}) };
  if (inMemoryAuthToken) {
    headers['Authorization'] = `Bearer ${inMemoryAuthToken}`;
  }
  if (!options.isFormData && options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.isFormData
      ? options.body
      : options.body !== undefined
        ? JSON.stringify(options.body)
        : undefined
  });

  const rawText = await res.text().catch(() => '');
  let data: any = {};
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      if (!res.ok) {
        data = {
          success: false,
          message: `Server returned HTTP ${res.status}${res.statusText ? ` (${res.statusText})` : ''}. Please refresh and try again.`
        };
      }
    }
  }
  return { ok: res.ok, status: res.status, data: data as T };
}

export async function fetchAuthorizedBlobUrl(path: string): Promise<string | null> {
  const headers: Record<string, string> = {};
  if (inMemoryAuthToken) {
    headers['Authorization'] = `Bearer ${inMemoryAuthToken}`;
  }
  const res = await fetch(path, { headers });
  if (!res.ok) return null;
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function maskMobile(mobile?: string | null): string {
  const raw = String(mobile || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 4) return '****';
  return `${raw.slice(0, 4)}****${digits.slice(-4)}`;
}

export function maskEmail(email?: string | null): string {
  const raw = String(email || '').trim();
  const [local, domain] = raw.split('@');
  if (!domain) return '***';
  const safeLocal = local.length <= 2 ? `${local[0] || '*'}*` : `${local.slice(0, 2)}***`;
  return `${safeLocal}@${domain}`;
}

