// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Authentication API Client
// ───────────────────────────────────────────────────────────

import {
  apiFetch,
  AuthTokens,
  clearAuthTokens,
  getAccessToken,
  refreshAccessToken,
  setAuthTokens,
} from './api-client';

export interface LoginPayload {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
}

export async function loginApi(payload: LoginPayload): Promise<AuthTokens> {
  const tokens = await apiFetch<AuthTokens>('/auth/login', {
    method: 'POST',
    skipAuthRefresh: true,
    body: JSON.stringify({
      email: payload.email.trim(),
      password: payload.password,
    }),
  });
  setAuthTokens(tokens, payload.rememberMe !== false);
  return tokens;
}

export async function registerApi(payload: RegisterPayload): Promise<AuthTokens> {
  const tokens = await apiFetch<AuthTokens>('/auth/register', {
    method: 'POST',
    skipAuthRefresh: true,
    body: JSON.stringify({
      name: payload.name.trim(),
      email: payload.email.trim(),
      password: payload.password,
    }),
  });
  setAuthTokens(tokens, true);
  return tokens;
}

export async function logoutApi(): Promise<void> {
  const token = getAccessToken();
  try {
    if (token) {
      await apiFetch<void>('/auth/logout', {
        method: 'POST',
        skipAuthRefresh: true,
      });
    }
  } catch {
    // Always clear client tokens even if server token already expired
  } finally {
    clearAuthTokens();
  }
}

export { refreshAccessToken };
