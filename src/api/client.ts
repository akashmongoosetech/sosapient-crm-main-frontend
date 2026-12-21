// Configurable API base URL — defaults to '/api/v1' (same-origin preview)
// Set VITE_API_BASE_URL=http://localhost:5000/api/v1 to target the standalone MongoDB backend
export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');

// Access token store: in-memory primary, sessionStorage fallback (cleared when tab closes)
let memoryAccessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

const STORAGE_KEY = 'Sosapient_access_token';

function readStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.sessionStorage.setItem(STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage unavailable; ignore silently
  }
}

export function setAccessToken(token: string | null): void {
  memoryAccessToken = token;
  writeStoredToken(token);
}

export function getAccessToken(): string | null {
  if (memoryAccessToken) return memoryAccessToken;
  // After a browser refresh the in-memory token is gone but sessionStorage
  // still holds it — hydrate memory from storage instead of discarding it.
  const stored = readStoredToken();
  if (stored) memoryAccessToken = stored;
  return stored;
}

/**
 * Unwraps the standalone MongoDB backend envelope `{ success, message, data, pagination }`
 * while staying 100% compatible with flat JSON payloads.
 */
export function unwrapApiPayload<T>(payload: any): T {
  if (
    payload &&
    typeof payload === 'object' &&
    typeof payload.success === 'boolean' &&
    'data' in payload &&
    payload.data !== undefined
  ) {
    return payload.data as T;
  }
  return payload as T;
}

/**
 * Single-flight session refresh shared by the API client, AuthContext
 * restore, and the socket client. Concurrent callers (parallel API 401s,
 * socket reconnect, page-load restore) all await ONE refresh request, so
 * the rotating refresh cookie is never raced by two requests in this tab.
 */
export function refreshSession(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SosapientCRM',
        },
      });
      if (!res.ok) {
        // Genuinely invalid/expired session: clear memory AND storage so a
        // stale token cannot be replayed by the socket or next page load.
        setAccessToken(null);
        return null;
      }
      const raw = await res.json();
      const data = unwrapApiPayload<{ accessToken?: string }>(raw);
      // Persist (not just memory) so the next browser refresh can restore.
      setAccessToken(data?.accessToken || null);
      return memoryAccessToken;
    } catch {
      // Transient network failure: keep the stored token for the next attempt
      // instead of destroying a possibly-valid session.
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

// Public auth endpoints where a 401 is a credential error, not a session
// expiry — never trigger refresh/retry (and never infinite-loop) for these.
const NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/validate-reset-token',
  '/auth/refresh',
  '/auth/logout',
];

function shouldRetryAfter401(path: string): boolean {
  return !NO_REFRESH_PATHS.some((p) => path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}?`));
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'SosapientCRM');

  const token = getAccessToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  // Only a genuine 401 (invalid/expired session) triggers one shared
  // refresh + retry. 403s and validation errors surface to the caller and
  // never clear the session.
  if (res.status === 401 && retryOn401 && shouldRetryAfter401(path)) {
    const refreshed = await refreshSession();
    if (refreshed) {
      return apiFetch<T>(path, options, false);
    }
  }

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      const errBody = await res.json().catch(() => null);
      if (errBody?.error) message = errBody.error;
      else if (errBody?.message) message = errBody.message;
    }
    throw new Error(message);
  }

  if (contentType.includes('application/json')) {
    const raw = await res.json();
    return unwrapApiPayload<T>(raw);
  }
  return (await res.text()) as unknown as T;
}

export async function downloadProtectedFile(
  path: string,
  filename: string,
  retryOn401 = true
): Promise<void> {
  const headers = new Headers({ 'X-Requested-With': 'SosapientCRM' });
  const token = getAccessToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(`${API_BASE}${path}`, {
    headers,
    credentials: 'include',
  });
  if (res.status === 401 && retryOn401) {
    const refreshed = await refreshSession();
    if (refreshed) {
      return downloadProtectedFile(path, filename, false);
    }
  }
  if (!res.ok) {
    throw new Error('Unable to download file.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function downloadCsv(path: string, filename: string): Promise<void> {
  return downloadProtectedFile(path, filename);
}

