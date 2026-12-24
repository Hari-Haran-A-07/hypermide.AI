import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

const mockWindow = {
  localStorage: createMemoryStorage(),
  sessionStorage: createMemoryStorage(),
  addEventListener: vi.fn(),
  dispatchEvent: vi.fn(() => true),
};

vi.stubGlobal('window', mockWindow);
vi.stubGlobal(
  'CustomEvent',
  class CustomEvent {
    type: string;
    constructor(type: string) {
      this.type = type;
    }
  },
);

import { setAuthTokens } from '@/lib/api/api-client';
import {
  changeAssistantNickname,
  fetchAgeAssuranceStatus,
  fetchSupportedLanguages,
  redeemPromoCampaign,
  requestAgeVerification,
  resetAssistantIdentity,
  updateUserPreferences,
} from '@/lib/api/day11-client';

describe('Day 11 Frontend Multilingual, Identity, Voice, Safety, Age & Promo Clients', () => {
  beforeEach(() => {
    mockWindow.localStorage.clear();
    mockWindow.sessionStorage.clear();
    vi.restoreAllMocks();
    setAuthTokens({ accessToken: 'day11-jwt', refreshToken: 'day11-ref' }, true);
  });

  it('calls backend i18n, preference, nickname, and reset-identity endpoints cleanly', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>)['Authorization']).toBe('Bearer day11-jwt');
      if (url.endsWith('/api/v1/i18n/languages')) {
        return new Response(JSON.stringify({ total: 17, languages: [] }), { status: 200 });
      }
      if (url.endsWith('/api/v1/preferences') && init?.method === 'PATCH') {
        expect(JSON.parse(String(init.body))).toEqual({
          preferredLanguage: 'ar',
          voiceGender: 'FEMININE',
        });
        return new Response(
          JSON.stringify({
            effectiveAssistantName: 'Mrs. Hyper',
            direction: 'rtl',
            preferredLanguage: 'ar',
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/v1/preferences/nickname')) {
        return new Response(
          JSON.stringify({ effectiveAssistantName: 'MyHelper', nicknameChangesRemaining: 1 }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({ effectiveAssistantName: 'Mrs. Hyper', nicknameChangesRemaining: 1 }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const langs = await fetchSupportedLanguages();
    expect(langs.total).toBe(17);

    const prefs = await updateUserPreferences({
      preferredLanguage: 'ar',
      voiceGender: 'FEMININE',
    });
    expect(prefs.effectiveAssistantName).toBe('Mrs. Hyper');
    expect(prefs.direction).toBe('rtl');

    const nick = await changeAssistantNickname('MyHelper');
    expect(nick.nicknameChangesRemaining).toBe(1);

    const reset = await resetAssistantIdentity();
    expect(reset.effectiveAssistantName).toBe('Mrs. Hyper');
  });

  it('routes age assurance & inclusive 6-month Pro promo redemption requests honestly', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/age-assurance/status')) {
        return new Response(
          JSON.stringify({
            state: 'NOT_VERIFIED',
            providerConfigured: false,
            explicitSexualContentAlwaysBlocked: true,
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/age-assurance/request-verification')) {
        return new Response(
          JSON.stringify({
            state: 'NOT_VERIFIED',
            providerConfigured: false,
            message: 'Provider not configured',
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          redeemed: true,
          campaignCode: 'HYPERMIND_PRO_6M',
          durationMonths: 6,
          autoRenew: false,
          postTrialTier: 'FREE',
          subscription: { tier: 'PRO', status: 'TRIALING' },
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const age = await fetchAgeAssuranceStatus('IN');
    expect(age.providerConfigured).toBe(false);
    expect(age.explicitSexualContentAlwaysBlocked).toBe(true);

    const req = await requestAgeVerification({
      method: 'third_party_id_provider',
      consentAccepted: true,
      countryCode: 'IN',
    });
    expect(req.providerConfigured).toBe(false);

    const promo = await redeemPromoCampaign('HYPERMIND_PRO_6M', 'IN');
    expect(promo.autoRenew).toBe(false);
    expect(promo.subscription.tier).toBe('PRO');
  });

  it('removes simulated speech-to-text fake timer and preserves RTL & accessibility controls in components', () => {
    const chatInputSrc = readFileSync(
      path.resolve(__dirname, '../components/chat/chat-input.tsx'),
      'utf8',
    );
    expect(chatInputSrc).not.toContain('Simulate speech recognition');
    expect(chatInputSrc).not.toContain('How can we optimize this distributed system for low latency?');
    expect(chatInputSrc).toContain('SpeechRecognition');
    expect(chatInputSrc).toContain('dir={direction}');

    const panelsSrc = readFileSync(
      path.resolve(__dirname, '../components/settings/day11-settings-panels.tsx'),
      'utf8',
    );
    expect(panelsSrc).toContain('htmlFor="pref-language-select"');
    expect(panelsSrc).toContain('htmlFor="custom-nickname-input"');
    expect(panelsSrc).toContain('htmlFor="age-method-select"');
    expect(panelsSrc).toContain('htmlFor="promo-code-input"');
  });
});
