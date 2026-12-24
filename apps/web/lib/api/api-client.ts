// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Unified Authenticated API Client
// ───────────────────────────────────────────────────────────

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export const ACCESS_TOKEN_KEY = 'hypermind_access_token';
export const REFRESH_TOKEN_KEY = 'hypermind_refresh_token';
export const UNAUTHORIZED_EVENT = 'hypermind:unauthorized';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

let refreshInFlight: Promise<string | null> | null = null;

function readStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return (
      window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key)
    );
  } catch {
    return null;
  }
}

export function getAccessToken(): string | null {
  return readStorage(ACCESS_TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  return readStorage(REFRESH_TOKEN_KEY);
}

export function setAuthTokens(
  tokens: AuthTokens,
  persistent = true,
): void {
  if (typeof window === 'undefined') return;
  try {
    const target = persistent ? window.localStorage : window.sessionStorage;
    const secondary = persistent ? window.sessionStorage : window.localStorage;
    secondary.removeItem(ACCESS_TOKEN_KEY);
    secondary.removeItem(REFRESH_TOKEN_KEY);
    target.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
    target.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
  } catch {
    // Storage unavailable (e.g. private browsing restrictions)
  }
}

export function clearAuthTokens(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ACCESS_TOKEN_KEY);
    window.localStorage.removeItem(REFRESH_TOKEN_KEY);
    window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
}

function notifyUnauthorized(): void {
  clearAuthTokens();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
  }
}

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;

  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${refreshToken}`,
        },
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as AuthTokens;
      if (!data?.accessToken || !data?.refreshToken) {
        return null;
      }
      const wasLocal =
        typeof window !== 'undefined' &&
        window.localStorage.getItem(REFRESH_TOKEN_KEY) !== null;
      setAuthTokens(data, wasLocal);
      return data.accessToken;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export function buildAuthHeaders(extra?: HeadersInit): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (extra) {
    if (extra instanceof Headers) {
      extra.forEach((v, k) => {
        headers[k] = v;
      });
    } else if (Array.isArray(extra)) {
      for (const [k, v] of extra) {
        headers[k] = v;
      }
    } else {
      Object.assign(headers, extra);
    }
  }

  const token = getAccessToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export interface ApiFetchOptions extends RequestInit {
  skipAuthRefresh?: boolean;
}

export async function apiFetch<T>(
  path: string,
  options?: ApiFetchOptions,
): Promise<T> {
  const { skipAuthRefresh, ...init } = options ?? {};

  const doRequest = (tokenOverride?: string) => {
    const headers = buildAuthHeaders(init.headers);
    if (tokenOverride) {
      headers['Authorization'] = `Bearer ${tokenOverride}`;
    }
    return fetch(`${API_BASE}/api/v1${path}`, {
      ...init,
      headers,
    });
  };

  let res = await doRequest();

  if (res.status === 401 && !skipAuthRefresh && getRefreshToken()) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      res = await doRequest(nextToken);
    } else {
      notifyUnauthorized();
    }
  } else if (res.status === 401 && !skipAuthRefresh) {
    notifyUnauthorized();
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const rawMsg = body?.message;
    const message = Array.isArray(rawMsg)
      ? rawMsg.join(', ')
      : typeof rawMsg === 'string'
        ? rawMsg
        : `Request failed with status ${res.status}`;
    throw new ApiError(message, res.status, body);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}
