// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 11 Client: i18n, Identity, Voice, Safety, Age, Plans & Promos
// ───────────────────────────────────────────────────────────
import { apiFetch } from './api-client';

export interface SupportedLanguageDTO {
  code: string;
  name: string;
  nativeName: string;
  direction: 'ltr' | 'rtl';
  script: string;
  speechBcp47: string;
  supportTier: string;
  notes?: string;
}

export interface AssistantPreferencesDTO {
  userId: string;
  defaultAssistantName: 'Mr. Hyper' | 'Mrs. Hyper';
  effectiveAssistantName: string;
  voiceGender: 'MASCULINE' | 'FEMININE';
  customNickname: string | null;
  nicknameChangesUsed: number;
  nicknameChangesLimit: number;
  nicknameChangesRemaining: number;
  nicknameHistory: Array<{
    nickname: string;
    previousName: string;
    changedAt: string;
  }>;
  preferredLanguage: string;
  responseLanguage: string;
  direction: 'ltr' | 'rtl';
  localizedGreeting: string;
  interactionMode: string;
  speechSpeed: number;
  voiceId: string | null;
  countryCode: string | null;
  timezone: string;
  highContrast: boolean;
  reducedMotion: boolean;
  notificationsEnabled: boolean;
  audioRetentionAllowed: boolean;
}

export interface VoiceCapabilitiesDTO {
  sttStatus: 'AVAILABLE' | 'CONFIGURED' | 'VERIFIED' | 'UNAVAILABLE' | 'BLOCKED';
  ttsStatus: 'AVAILABLE' | 'CONFIGURED' | 'VERIFIED' | 'UNAVAILABLE' | 'BLOCKED';
  configuredSttProvider: string | null;
  configuredTtsProvider: string | null;
  browserWebSpeechFallbackAvailable: boolean;
  textFallbackAlwaysAvailable: boolean;
  limitationReason: string | null;
  privacyNotice: string;
}

export interface VoiceCatalogEntryDTO {
  id: string;
  displayName: string;
  assistantPersona: 'Mr. Hyper' | 'Mrs. Hyper';
  gender: 'MASCULINE' | 'FEMININE';
  languages: string[];
  bcp47: string;
  engineType: string;
  externalProviderConfigured: boolean;
}

export interface SafetyPolicySummaryDTO {
  policyVersion: string;
  explicitSexualContentPermitted: false;
  nudityPermitted: false;
  ageVerificationUnlocksExplicitContent: false;
  subscriptionUnlocksExplicitContent: false;
  appliesAcrossCountriesAndLanguages: true;
  prohibitedCategories: string[];
  educationalExceptionScope: string;
}

export interface AgeAssuranceStatusDTO {
  countryCode: string;
  regionalPolicy: {
    countryCode: string;
    regionName: string;
    legalAdultAge: number;
    digitalConsentAge: number;
    frameworkReference: string;
    allowsPaymentCardAsSoleProof: false;
    allowsSelfDeclarationForRegulatedAccess: false;
  };
  state: 'NOT_REQUIRED' | 'NOT_VERIFIED' | 'PENDING' | 'VERIFIED' | 'FAILED' | 'EXPIRED' | 'RESTRICTED';
  method: string | null;
  provider: string | null;
  providerConfigured: boolean;
  verifiedAt: string | null;
  expiresAt: string | null;
  canAccessRegulatedNonSexualContent: boolean;
  explicitSexualContentAlwaysBlocked: true;
  privacyNotice: string;
}

export interface SubscriptionPlanDTO {
  tier: string;
  displayName: string;
  tagline: string;
  monthlyPriceUsd: number | null;
  monthlyTokenBudget: number;
  requestsPerMinute: number;
  dailyMessageLimit: number;
  maxResearchDepth: string;
  maxConcurrentAgentTasks: number;
  maxFileUploads: number;
  maxMemories: number;
  entitlements: string[];
  explicitSexualContentPermitted: false;
  highlights: string[];
}

export interface EffectiveSubscriptionDTO {
  userId: string;
  tier: string;
  status: string;
  billingProvider: string;
  billingConfigured: boolean;
  isTrialOrPromo: boolean;
  trialCampaignId: string | null;
  trialStartedAt: string | null;
  trialExpiresAt: string | null;
  trialDaysRemaining: number | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  autoRenew: boolean;
  postTrialTier: string;
  monthlyTokenBudget: number;
  plan: SubscriptionPlanDTO;
  explicitSexualContentPermitted: false;
}

export interface PromoCampaignDTO {
  code: string;
  name: string;
  description: string | null;
  grantTier: string;
  durationMonths: number;
  inclusiveAllUsers: boolean;
  requiresEmailVerified: boolean;
  isActive: boolean;
  alreadyRedeemed: boolean;
  redemptionStatus: string | null;
  redemptionExpiresAt: string | null;
  noAutoChargePolicy: string;
}

export async function fetchSupportedLanguages(
  signal?: AbortSignal,
): Promise<{ total: number; languages: SupportedLanguageDTO[] }> {
  return apiFetch('/i18n/languages', { signal });
}

export async function detectLanguageSample(text: string) {
  return apiFetch<{
    primaryLanguage: string;
    detectedLanguages: string[];
    confidence: number;
    direction: 'ltr' | 'rtl';
    isMixedLanguage: boolean;
    script: string;
  }>('/i18n/detect', {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export async function fetchUserPreferences(
  signal?: AbortSignal,
): Promise<AssistantPreferencesDTO> {
  return apiFetch('/preferences', { signal });
}

export async function updateUserPreferences(
  payload: Partial<{
    preferredLanguage: string;
    responseLanguage: string;
    voiceGender: 'MASCULINE' | 'FEMININE';
    interactionMode: 'text' | 'voice' | 'hybrid';
    speechSpeed: number;
    voiceId: string | null;
    countryCode: string | null;
    timezone: string;
    highContrast: boolean;
    reducedMotion: boolean;
    notificationsEnabled: boolean;
    audioRetentionAllowed: boolean;
  }>,
): Promise<AssistantPreferencesDTO> {
  return apiFetch('/preferences', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function changeAssistantNickname(
  nickname: string,
): Promise<AssistantPreferencesDTO> {
  return apiFetch('/preferences/nickname', {
    method: 'POST',
    body: JSON.stringify({ nickname }),
  });
}

export async function resetAssistantIdentity(): Promise<AssistantPreferencesDTO> {
  return apiFetch('/preferences/reset-identity', {
    method: 'POST',
  });
}

export async function fetchVoiceCapabilities(
  signal?: AbortSignal,
): Promise<VoiceCapabilitiesDTO> {
  return apiFetch('/voice/capabilities', { signal });
}

export async function fetchVoiceCatalog(
  params?: { language?: string; gender?: 'MASCULINE' | 'FEMININE' },
  signal?: AbortSignal,
): Promise<{ voices: VoiceCatalogEntryDTO[] }> {
  const qs = new URLSearchParams();
  if (params?.language) qs.set('language', params.language);
  if (params?.gender) qs.set('gender', params.gender);
  const query = qs.toString();
  return apiFetch(`/voice/catalog${query ? `?${query}` : ''}`, { signal });
}

export async function deleteUserVoiceData(): Promise<{ deletedSessions: number }> {
  return apiFetch('/voice/data', { method: 'DELETE' });
}

export async function fetchSafetyPolicy(
  signal?: AbortSignal,
): Promise<SafetyPolicySummaryDTO> {
  return apiFetch('/safety/policy', { signal });
}

export async function fetchAgeAssuranceStatus(
  countryCode?: string,
  signal?: AbortSignal,
): Promise<AgeAssuranceStatusDTO> {
  const qs = countryCode ? `?countryCode=${encodeURIComponent(countryCode)}` : '';
  return apiFetch(`/age-assurance/status${qs}`, { signal });
}

export async function requestAgeVerification(payload: {
  method:
    | 'third_party_id_provider'
    | 'digital_identity_wallet'
    | 'age_estimation_provider'
    | 'government_id_portal'
    | 'payment_card'
    | 'self_declaration';
  consentAccepted: boolean;
  countryCode?: string;
}): Promise<AgeAssuranceStatusDTO & { message: string }> {
  return apiFetch('/age-assurance/request-verification', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteAgeAssuranceRecord(): Promise<{ deleted: boolean }> {
  return apiFetch('/age-assurance/record', { method: 'DELETE' });
}

export async function fetchSubscriptionPlans(
  signal?: AbortSignal,
): Promise<{
  billingConfigured: boolean;
  billingProvider: string | null;
  plans: SubscriptionPlanDTO[];
}> {
  return apiFetch('/subscriptions/plans', { signal });
}

export async function fetchMySubscription(
  signal?: AbortSignal,
): Promise<EffectiveSubscriptionDTO> {
  return apiFetch('/subscriptions/me', { signal });
}

export async function cancelMySubscription(): Promise<EffectiveSubscriptionDTO> {
  return apiFetch('/subscriptions/cancel', { method: 'POST' });
}

export async function fetchPromoCampaigns(
  signal?: AbortSignal,
): Promise<{ campaigns: PromoCampaignDTO[] }> {
  return apiFetch('/promotions/campaigns', { signal });
}

export async function redeemPromoCampaign(
  code: string,
  countryCode?: string,
): Promise<{
  redeemed: true;
  campaignCode: string;
  durationMonths: number;
  activatedAt: string;
  expiresAt: string;
  autoRenew: false;
  postTrialTier: 'FREE';
  subscription: EffectiveSubscriptionDTO;
}> {
  return apiFetch('/promotions/redeem', {
    method: 'POST',
    body: JSON.stringify({ code, ...(countryCode ? { countryCode } : {}) }),
  });
}
