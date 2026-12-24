'use client';

import * as React from 'react';
import {
  Globe,
  Volume2,
  VolumeX,
  Sparkles,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Crown,
  Gift,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/lib/stores/auth-store';
import {
  fetchSupportedLanguages,
  fetchUserPreferences,
  updateUserPreferences,
  changeAssistantNickname,
  resetAssistantIdentity,
  fetchVoiceCapabilities,
  fetchVoiceCatalog,
  deleteUserVoiceData,
  fetchSafetyPolicy,
  fetchAgeAssuranceStatus,
  requestAgeVerification,
  deleteAgeAssuranceRecord,
  fetchSubscriptionPlans,
  fetchMySubscription,
  fetchPromoCampaigns,
  redeemPromoCampaign,
  cancelMySubscription,
  type SupportedLanguageDTO,
  type AssistantPreferencesDTO,
  type VoiceCapabilitiesDTO,
  type VoiceCatalogEntryDTO,
  type SafetyPolicySummaryDTO,
  type AgeAssuranceStatusDTO,
  type SubscriptionPlanDTO,
  type EffectiveSubscriptionDTO,
  type PromoCampaignDTO,
} from '@/lib/api/day11-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export type Day11Section = 'language' | 'identity_voice' | 'safety_age' | 'plans_promo';

const COUNTRY_OPTIONS = [
  { code: 'GLOBAL', label: 'Global Baseline (18+)' },
  { code: 'IN', label: 'India (18+)' },
  { code: 'US', label: 'United States (18+)' },
  { code: 'GB', label: 'United Kingdom (18+)' },
  { code: 'DE', label: 'Germany (18+)' },
  { code: 'FR', label: 'France (18+)' },
  { code: 'JP', label: 'Japan (18+/20+)' },
  { code: 'BR', label: 'Brazil (18+)' },
  { code: 'AU', label: 'Australia (18+)' },
  { code: 'CA', label: 'Canada (18+)' },
];

export function Day11SettingsPanels({ section }: { section: Day11Section }) {
  const { setPreferences, setSubscription } = useAuthStore();

  const [languages, setLanguages] = React.useState<SupportedLanguageDTO[]>([]);
  const [prefs, setPrefsState] = React.useState<AssistantPreferencesDTO | null>(null);
  const [voiceCaps, setVoiceCaps] = React.useState<VoiceCapabilitiesDTO | null>(null);
  const [voices, setVoices] = React.useState<VoiceCatalogEntryDTO[]>([]);
  const [safetyPolicy, setSafetyPolicy] = React.useState<SafetyPolicySummaryDTO | null>(null);
  const [ageStatus, setAgeStatus] = React.useState<AgeAssuranceStatusDTO | null>(null);
  const [plans, setPlans] = React.useState<SubscriptionPlanDTO[]>([]);
  const [billingConfigured, setBillingConfigured] = React.useState(false);
  const [sub, setSub] = React.useState<EffectiveSubscriptionDTO | null>(null);
  const [campaigns, setCampaigns] = React.useState<PromoCampaignDTO[]>([]);

  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);

  // Nickname state
  const [nicknameInput, setNicknameInput] = React.useState('');
  const [isSpeaking, setIsSpeaking] = React.useState(false);

  // Age assurance state
  const [ageCountry, setAgeCountry] = React.useState('IN');
  const [ageMethod, setAgeMethod] = React.useState<
    | 'third_party_id_provider'
    | 'digital_identity_wallet'
    | 'age_estimation_provider'
    | 'government_id_portal'
    | 'payment_card'
    | 'self_declaration'
  >('third_party_id_provider');
  const [ageConsent, setAgeConsent] = React.useState(false);
  const [ageMessage, setAgeMessage] = React.useState<string | null>(null);

  // Promo state
  const [promoCodeInput, setPromoCodeInput] = React.useState('HYPERMIND_PRO_6M');

  const syncPrefs = React.useCallback(
    (next: AssistantPreferencesDTO) => {
      setPrefsState(next);
      setPreferences(next);
    },
    [setPreferences],
  );

  React.useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    const load = async () => {
      try {
        if (section === 'language') {
          const [langRes, prefRes] = await Promise.all([
            fetchSupportedLanguages(controller.signal),
            fetchUserPreferences(controller.signal),
          ]);
          if (controller.signal.aborted) return;
          setLanguages(langRes.languages);
          syncPrefs(prefRes);
        } else if (section === 'identity_voice') {
          const [prefRes, capsRes, catalogRes] = await Promise.all([
            fetchUserPreferences(controller.signal),
            fetchVoiceCapabilities(controller.signal),
            fetchVoiceCatalog(undefined, controller.signal),
          ]);
          if (controller.signal.aborted) return;
          syncPrefs(prefRes);
          setVoiceCaps(capsRes);
          setVoices(catalogRes.voices);
        } else if (section === 'safety_age') {
          const [policyRes, prefRes] = await Promise.all([
            fetchSafetyPolicy(controller.signal),
            fetchUserPreferences(controller.signal),
          ]);
          if (controller.signal.aborted) return;
          setSafetyPolicy(policyRes);
          syncPrefs(prefRes);
          const initialCountry = prefRes.countryCode || 'GLOBAL';
          setAgeCountry(initialCountry);
          const ageRes = await fetchAgeAssuranceStatus(initialCountry, controller.signal);
          if (!controller.signal.aborted) setAgeStatus(ageRes);
        } else if (section === 'plans_promo') {
          const [plansRes, subRes, campRes] = await Promise.all([
            fetchSubscriptionPlans(controller.signal),
            fetchMySubscription(controller.signal),
            fetchPromoCampaigns(controller.signal),
          ]);
          if (controller.signal.aborted) return;
          setPlans(plansRes.plans);
          setBillingConfigured(plansRes.billingConfigured);
          setSub(subRes);
          setSubscription(subRes);
          setCampaigns(campRes.campaigns);
        }
      } catch (err: unknown) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          toast.error('Failed to load settings section', {
            description: err instanceof Error ? err.message : undefined,
          });
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    load();
    return () => {
      controller.abort();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [section, syncPrefs, setSubscription]);

  const handlePatchPreferences = async (
    patch: Parameters<typeof updateUserPreferences>[0],
    successToast: string,
  ) => {
    setSaving(true);
    try {
      const updated = await updateUserPreferences(patch);
      syncPrefs(updated);
      toast.success(successToast);
    } catch (err: unknown) {
      toast.error('Update failed', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleNicknameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nicknameInput.trim()) return;
    setSaving(true);
    try {
      const updated = await changeAssistantNickname(nicknameInput.trim());
      syncPrefs(updated);
      setNicknameInput('');
      toast.success(`Assistant renamed to "${updated.effectiveAssistantName}"`);
    } catch (err: unknown) {
      toast.error('Nickname update rejected', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetIdentity = async () => {
    setSaving(true);
    try {
      const updated = await resetAssistantIdentity();
      syncPrefs(updated);
      toast.success(`Restored default identity (${updated.effectiveAssistantName})`);
    } catch (err: unknown) {
      toast.error('Failed to restore default identity', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePreviewVoice = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !prefs) {
      toast.info('Browser Speech Synthesis is unavailable in this environment');
      return;
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    const sampleText = prefs.localizedGreeting;
    const utterance = new SpeechSynthesisUtterance(sampleText);
    utterance.rate = prefs.speechSpeed || 1;
    utterance.pitch = prefs.voiceGender === 'FEMININE' ? 1.15 : 0.88;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  const handleAgeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setAgeMessage(null);
    try {
      const res = await requestAgeVerification({
        method: ageMethod,
        consentAccepted: ageConsent,
        countryCode: ageCountry,
      });
      setAgeStatus(res);
      setAgeMessage(res.message);
      toast.info('Age assurance request processed', { description: res.message });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Age assurance request failed';
      setAgeMessage(msg);
      toast.error('Verification request rejected', { description: msg });
    } finally {
      setSaving(false);
    }
  };

  const handleRedeemPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCodeInput.trim()) return;
    setSaving(true);
    try {
      const res = await redeemPromoCampaign(promoCodeInput.trim(), prefs?.countryCode || undefined);
      setSub(res.subscription);
      setSubscription(res.subscription);
      const refreshed = await fetchPromoCampaigns();
      setCampaigns(refreshed.campaigns);
      toast.success(
        `Activated 6-month ${res.subscription.tier} access until ${new Date(
          res.expiresAt,
        ).toLocaleDateString()}`,
      );
    } catch (err: unknown) {
      toast.error('Promotional code could not be redeemed', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-8 text-xs text-muted-foreground font-mono">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span>Loading settings...</span>
      </div>
    );
  }

  if (section === 'language' && prefs) {
    return (
      <div className="space-y-6" dir={prefs.direction}>
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Globe className="w-5 h-5 text-primary" />
            <span>Global Language, RTL & Accessibility</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Communicate naturally across 17 target languages with Unicode & RTL script support and regional timezone settings.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="pref-language-select" className="text-xs font-medium text-foreground block">
              Preferred Language
            </label>
            <select
              id="pref-language-select"
              value={prefs.preferredLanguage}
              disabled={saving}
              onChange={(e) =>
                handlePatchPreferences(
                  { preferredLanguage: e.target.value },
                  'Preferred language saved',
                )
              }
              className="w-full h-9 rounded-xl border border-border bg-background/80 px-3 text-xs text-foreground"
            >
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name} — {lang.nativeName} ({lang.direction.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="response-language-select" className="text-xs font-medium text-foreground block">
              Response Language Strategy
            </label>
            <select
              id="response-language-select"
              value={prefs.responseLanguage}
              disabled={saving}
              onChange={(e) =>
                handlePatchPreferences(
                  { responseLanguage: e.target.value },
                  'Response language strategy saved',
                )
              }
              className="w-full h-9 rounded-xl border border-border bg-background/80 px-3 text-xs text-foreground"
            >
              <option value="auto">Auto-detect from each prompt (Mixed-language safe)</option>
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  Always respond in {lang.name} ({lang.nativeName})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pref-country-select" className="text-xs font-medium text-foreground block">
              Region / Country Policy Context
            </label>
            <select
              id="pref-country-select"
              value={prefs.countryCode || 'GLOBAL'}
              disabled={saving}
              onChange={(e) =>
                handlePatchPreferences(
                  { countryCode: e.target.value },
                  'Region setting saved',
                )
              }
              className="w-full h-9 rounded-xl border border-border bg-background/80 px-3 text-xs text-foreground"
            >
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pref-timezone-input" className="text-xs font-medium text-foreground block">
              Timezone (IANA)
            </label>
            <div className="flex gap-2">
              <Input
                id="pref-timezone-input"
                type="text"
                defaultValue={prefs.timezone}
                onBlur={(e) => {
                  if (e.target.value.trim() && e.target.value.trim() !== prefs.timezone) {
                    void handlePatchPreferences(
                      { timezone: e.target.value.trim() },
                      'Timezone updated',
                    );
                  }
                }}
                className="h-9 text-xs bg-background/80"
              />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card/60 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground">Localized Greeting Preview</span>
            <span className="font-mono text-[10px] rounded-full border border-border px-2 py-0.5 text-primary">
              Direction: {prefs.direction.toUpperCase()}
            </span>
          </div>
          <p className="text-sm text-foreground font-medium" dir={prefs.direction}>
            {prefs.localizedGreeting}
          </p>
        </div>

        <div className="flex flex-wrap gap-4 pt-1 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.highContrast}
              onChange={(e) =>
                handlePatchPreferences(
                  { highContrast: e.target.checked },
                  'High contrast preference updated',
                )
              }
            />
            <span>High contrast UI preference</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.reducedMotion}
              onChange={(e) =>
                handlePatchPreferences(
                  { reducedMotion: e.target.checked },
                  'Reduced motion preference updated',
                )
              }
            />
            <span>Reduced motion preference</span>
          </label>
        </div>
      </div>
    );
  }

  if (section === 'identity_voice' && prefs) {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary" />
            <span>Personalized AI Identity & Voice Interaction</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Voice choice selects the default AI persona (Mr. Hyper or Mrs. Hyper) regardless of user gender. Nickname customization allows up to {prefs.nicknameChangesLimit} server-enforced changes per account.
          </p>
        </div>

        {/* Voice Gender Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              handlePatchPreferences(
                { voiceGender: 'MASCULINE' },
                'Voice set to Masculine (Mr. Hyper)',
              )
            }
            className={cn(
              'rounded-2xl border p-4 text-left transition-all',
              prefs.voiceGender === 'MASCULINE'
                ? 'border-primary bg-primary/10'
                : 'border-border bg-card/50 hover:border-primary/40',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm text-foreground">Mr. Hyper</span>
              <span className="text-[10px] font-mono uppercase rounded-full border border-border px-2 py-0.5 text-muted-foreground">
                Masculine Voice
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Default identity when masculine voice is selected.
            </p>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() =>
              handlePatchPreferences(
                { voiceGender: 'FEMININE' },
                'Voice set to Feminine (Mrs. Hyper)',
              )
            }
            className={cn(
              'rounded-2xl border p-4 text-left transition-all',
              prefs.voiceGender === 'FEMININE'
                ? 'border-primary bg-primary/10'
                : 'border-border bg-card/50 hover:border-primary/40',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm text-foreground">Mrs. Hyper</span>
              <span className="text-[10px] font-mono uppercase rounded-full border border-border px-2 py-0.5 text-muted-foreground">
                Feminine Voice
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Default identity when feminine voice is selected.
            </p>
          </button>
        </div>

        {/* Custom Nickname Form + 2-Change Allowance */}
        <div className="rounded-2xl border border-border bg-card/60 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Assistant Display Name: <span className="text-primary">{prefs.effectiveAssistantName}</span>
              </h3>
              <p className="text-xs text-muted-foreground">
                Remaining nickname changes:{' '}
                <strong className="text-foreground">
                  {prefs.nicknameChangesRemaining} of {prefs.nicknameChangesLimit}
                </strong>
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving || !prefs.customNickname}
              onClick={handleResetIdentity}
              className="text-xs gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Default ({prefs.defaultAssistantName})
            </Button>
          </div>

          <form onSubmit={handleNicknameSubmit} className="flex flex-col sm:flex-row gap-2">
            <div className="flex-1">
              <label htmlFor="custom-nickname-input" className="sr-only">
                Custom assistant nickname
              </label>
              <Input
                id="custom-nickname-input"
                type="text"
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                placeholder="Enter custom assistant name (2–32 chars)"
                disabled={saving || prefs.nicknameChangesRemaining <= 0}
                className="h-9 text-xs bg-background/80"
              />
            </div>
            <Button
              type="submit"
              disabled={saving || prefs.nicknameChangesRemaining <= 0 || nicknameInput.trim().length < 2}
              className="h-9 text-xs font-semibold"
            >
              Save Nickname
            </Button>
          </form>

          {prefs.nicknameHistory.length > 0 && (
            <div className="space-y-1 pt-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Recorded Name Changes
              </span>
              <ul className="text-xs text-muted-foreground space-y-1 font-mono">
                {prefs.nicknameHistory.map((h, idx) => (
                  <li key={`${h.changedAt}-${idx}`}>
                    {h.previousName} → <span className="text-foreground">{h.nickname}</span> ({new Date(h.changedAt).toLocaleString()})
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Voice Playback, Speed & Honest Capability Status */}
        <div className="rounded-2xl border border-border bg-card/60 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">Voice Synthesis & Capabilities</h3>
              <p className="text-xs text-muted-foreground">
                Server STT: <strong>{voiceCaps?.sttStatus}</strong> · Server TTS:{' '}
                <strong>{voiceCaps?.ttsStatus}</strong>
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handlePreviewVoice}
              className="text-xs gap-1.5"
            >
              {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              {isSpeaking ? 'Stop Preview' : `Preview ${prefs.effectiveAssistantName}`}
            </Button>
          </div>

          {voiceCaps?.limitationReason && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{voiceCaps.limitationReason}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="speech-speed-range" className="text-xs font-medium text-foreground block">
                Voice Playback Speed ({prefs.speechSpeed.toFixed(1)}x)
              </label>
              <input
                id="speech-speed-range"
                type="range"
                min="0.5"
                max="2.0"
                step="0.1"
                value={prefs.speechSpeed}
                onChange={(e) =>
                  handlePatchPreferences(
                    { speechSpeed: Number(e.target.value) },
                    'Playback speed updated',
                  )
                }
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="voice-catalog-select" className="text-xs font-medium text-foreground block">
                Preferred Voice Profile ({voices.length} entries)
              </label>
              <select
                id="voice-catalog-select"
                value={prefs.voiceId || ''}
                onChange={(e) =>
                  handlePatchPreferences(
                    { voiceId: e.target.value || null },
                    'Voice profile updated',
                  )
                }
                className="w-full h-9 rounded-xl border border-border bg-background/80 px-3 text-xs text-foreground"
              >
                <option value="">Auto-match preferred language & gender</option>
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.displayName} ({v.bcp47})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/50 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.audioRetentionAllowed}
                onChange={(e) =>
                  handlePatchPreferences(
                    { audioRetentionAllowed: e.target.checked },
                    'Audio privacy preference updated',
                  )
                }
              />
              <span>Allow temporary session audio transcript retention (explicit opt-in)</span>
            </label>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={async () => {
                const res = await deleteUserVoiceData();
                toast.success(`Cleared ${res.deletedSessions} audio session records`);
              }}
              className="text-xs text-rose-400 hover:text-rose-300 gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Voice Data
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'safety_age') {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-primary" />
            <span>Global Content Safety & Regional Age Assurance</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Strict zero-tolerance safety standards paired with privacy-preserving age assurance for regulated non-sexual categories only.
          </p>
        </div>

        {safetyPolicy && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-rose-400" />
                Permanent Global Zero-Tolerance Policy ({safetyPolicy.policyVersion})
              </h3>
              <span className="text-[10px] font-mono rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-rose-300">
                ALL TIERS · ALL AGES · ALL REGIONS
              </span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              HYPERMIND AI permanently prohibits explicit sexual content, nudity for sexual gratification, erotic roleplay, CSAM, NCII, and bypass attempts — age verification and Pro/Premium memberships never unlock prohibited sexual content.
            </p>
            <p className="text-[11px] text-muted-foreground/90">
              {safetyPolicy.educationalExceptionScope}
            </p>
          </div>
        )}

        {ageStatus && (
          <div className="rounded-2xl border border-border bg-card/60 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Privacy-Preserving Age Assurance ({ageStatus.regionalPolicy.regionName})
                </h3>
                <p className="text-xs text-muted-foreground">
                  Minimum adult age: {ageStatus.regionalPolicy.legalAdultAge}+ · {ageStatus.regionalPolicy.frameworkReference}
                </p>
              </div>
              <span
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-[11px] font-mono font-semibold',
                  ageStatus.state === 'VERIFIED'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-300',
                )}
              >
                {ageStatus.state} · External Verifier: {ageStatus.providerConfigured ? 'Configured' : 'Unconfigured'}
              </span>
            </div>

            {!ageStatus.providerConfigured && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  External age-verification provider is not configured on this server (AGE_ASSURANCE_PROVIDER unset). Status remains NOT_VERIFIED and cannot be artificially bypassed.
                </span>
              </div>
            )}

            <form onSubmit={handleAgeRequest} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="age-country-select" className="text-xs font-medium block">
                    Country / Jurisdiction
                  </label>
                  <select
                    id="age-country-select"
                    value={ageCountry}
                    onChange={async (e) => {
                      const next = e.target.value;
                      setAgeCountry(next);
                      const updated = await fetchAgeAssuranceStatus(next).catch(() => null);
                      if (updated) setAgeStatus(updated);
                    }}
                    className="w-full h-9 rounded-xl border border-border bg-background/80 px-3 text-xs text-foreground"
                  >
                    {COUNTRY_OPTIONS.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="age-method-select" className="text-xs font-medium block">
                    Verification Method
                  </label>
                  <select
                    id="age-method-select"
                    value={ageMethod}
                    onChange={(e) => setAgeMethod(e.target.value as typeof ageMethod)}
                    className="w-full h-9 rounded-xl border border-border bg-background/80 px-3 text-xs text-foreground"
                  >
                    <option value="third_party_id_provider">Third-Party Verified Identity Token</option>
                    <option value="digital_identity_wallet">Digital Identity Wallet (Zero-Knowledge)</option>
                    <option value="age_estimation_provider">Independent Privacy Age Estimation</option>
                    <option value="government_id_portal">Approved Regional Identity Portal</option>
                    <option value="payment_card">Payment Card (Blocked by Policy)</option>
                    <option value="self_declaration">Self-Declared Birthdate (Blocked by Policy)</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={ageConsent}
                  onChange={(e) => setAgeConsent(e.target.checked)}
                />
                <span>I consent to anonymized age-assurance status exchange (no ID images stored).</span>
              </label>

              {ageMessage && (
                <p className="text-xs text-amber-300 font-mono">{ageMessage}</p>
              )}

              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" disabled={saving} className="text-xs">
                  Request Privacy-Preserving Verification
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    await deleteAgeAssuranceRecord();
                    const fresh = await fetchAgeAssuranceStatus(ageCountry);
                    setAgeStatus(fresh);
                    toast.success('Age assurance metadata cleared');
                  }}
                  className="text-xs text-rose-400"
                >
                  Delete Age Record
                </Button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (section === 'plans_promo') {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Crown className="w-5 h-5 text-primary" />
            <span>Subscriptions & Promotional 6-Month Pro Access</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Compare Free, Premium, and Pro server-enforced entitlements. External billing gateway:{' '}
            <strong>{billingConfigured ? 'Configured' : 'Unconfigured (no automatic charges enabled)'}</strong>.
          </p>
        </div>

        {sub && (
          <div className="rounded-2xl border border-primary/40 bg-primary/5 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-foreground">{sub.tier} Tier</span>
                <span className="text-[10px] font-mono rounded-full border border-primary/40 bg-primary/15 px-2 py-0.5 text-primary">
                  {sub.status}
                </span>
                {sub.isTrialOrPromo && (
                  <span className="text-[10px] font-mono rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-emerald-400">
                    6-Month Promo · {sub.trialDaysRemaining ?? 0}d left
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Monthly budget: {sub.monthlyTokenBudget.toLocaleString()} tokens · Max Research Depth: {sub.plan.maxResearchDepth} · Auto-renew: {sub.autoRenew ? 'ON' : `OFF (reverts to ${sub.postTrialTier})`}
              </p>
            </div>

            {sub.isTrialOrPromo && sub.status !== 'CANCELLED' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  const next = await cancelMySubscription();
                  setSub(next);
                  setSubscription(next);
                  toast.success('Promotional auto-renewal disabled cleanly');
                }}
                className="text-xs"
              >
                Cancel Trial
              </Button>
            )}
          </div>
        )}

        {/* Inclusive 6-Month Promo Redemption */}
        <div className="rounded-2xl border border-border bg-card/60 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Gift className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-bold text-foreground">
              Redeem 6-Month Promotional Pro Access (Inclusive All Users)
            </h3>
          </div>
          <p className="text-xs text-muted-foreground">
            Open once per eligible account. Unlocks Pro entitlements for 6 calendar months and automatically returns to FREE on expiry with zero hidden charges.
          </p>

          <form onSubmit={handleRedeemPromo} className="flex flex-col sm:flex-row gap-2">
            <div className="flex-1">
              <label htmlFor="promo-code-input" className="sr-only">
                Promotional campaign code
              </label>
              <Input
                id="promo-code-input"
                type="text"
                value={promoCodeInput}
                onChange={(e) => setPromoCodeInput(e.target.value)}
                placeholder="HYPERMIND_PRO_6M"
                className="h-9 text-xs font-mono bg-background/80"
              />
            </div>
            <Button type="submit" disabled={saving} className="h-9 text-xs font-semibold">
              Activate 6-Month Pro Promo
            </Button>
          </form>

          {campaigns.length > 0 && (
            <div className="grid grid-cols-1 gap-2 pt-1">
              {campaigns.map((camp) => (
                <div
                  key={camp.code}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/50 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-foreground">{camp.code}</span>
                    <span className="text-muted-foreground ml-2">— {camp.name}</span>
                  </div>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 font-mono text-[10px] rounded-full px-2 py-0.5 border',
                      camp.alreadyRedeemed
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                        : 'border-primary/40 bg-primary/10 text-primary',
                    )}
                  >
                    {camp.alreadyRedeemed ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> Redeemed ({camp.redemptionStatus})
                      </>
                    ) : (
                      `Eligible (${camp.durationMonths} Months Free Pro)`
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Tier Comparison Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans
            .filter((p) => p.tier === 'FREE' || p.tier === 'PREMIUM' || p.tier === 'PRO')
            .map((plan) => {
              const isCurrent = sub?.tier === plan.tier;
              return (
                <div
                  key={plan.tier}
                  className={cn(
                    'rounded-2xl border p-4 space-y-3',
                    isCurrent ? 'border-primary bg-primary/5' : 'border-border bg-card/50',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-foreground">{plan.displayName}</h3>
                    <span className="text-xs font-mono text-primary">
                      {plan.monthlyPriceUsd !== null ? `$${plan.monthlyPriceUsd}/mo` : 'Custom'}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{plan.tagline}</p>
                  <ul className="space-y-1 text-[11px] text-muted-foreground">
                    {plan.highlights.map((h) => (
                      <li key={h} className="flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                  {isCurrent && (
                    <span className="inline-block text-[10px] font-mono uppercase rounded-full border border-primary/40 bg-primary/15 px-2.5 py-0.5 text-primary">
                      Current Active Plan
                    </span>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    );
  }

  return null;
}
