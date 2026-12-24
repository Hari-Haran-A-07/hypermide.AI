import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AgeAssuranceState } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { SecurityService } from '../../shared/security/security.service';
import { AgeGatedCategory, RequestAgeVerificationDto } from './dto/safety.dto';

export interface RegionalAgePolicy {
  countryCode: string;
  regionName: string;
  legalAdultAge: number;
  digitalConsentAge: number;
  frameworkReference: string;
  allowsPaymentCardAsSoleProof: false;
  allowsSelfDeclarationForRegulatedAccess: false;
}

export interface AgeAssuranceStatusResponse {
  countryCode: string;
  regionalPolicy: RegionalAgePolicy;
  state: AgeAssuranceState;
  method: string | null;
  provider: string | null;
  providerConfigured: boolean;
  verifiedAt: string | null;
  expiresAt: string | null;
  canAccessRegulatedNonSexualContent: boolean;
  explicitSexualContentAlwaysBlocked: true;
  privacyNotice: string;
}

export interface AgeAccessDecision {
  allowed: boolean;
  category: AgeGatedCategory;
  state: AgeAssuranceState | 'PERMANENTLY_PROHIBITED';
  reason: string;
  explicitSexualContentPermitted: false;
}

const REGIONAL_POLICIES: Record<string, RegionalAgePolicy> = {
  GLOBAL: {
    countryCode: 'GLOBAL',
    regionName: 'Global Baseline',
    legalAdultAge: 18,
    digitalConsentAge: 16,
    frameworkReference: 'Platform Global Safety Baseline',
    allowsPaymentCardAsSoleProof: false,
    allowsSelfDeclarationForRegulatedAccess: false,
  },
  US: {
    countryCode: 'US',
    regionName: 'United States',
    legalAdultAge: 18,
    digitalConsentAge: 13,
    frameworkReference: 'COPPA baseline + US regulated 18+/21+ non-sexual standards',
    allowsPaymentCardAsSoleProof: false,
    allowsSelfDeclarationForRegulatedAccess: false,
  },
  GB: {
    countryCode: 'GB',
    regionName: 'United Kingdom',
    legalAdultAge: 18,
    digitalConsentAge: 13,
    frameworkReference: 'UK Online Safety Act highly effective age assurance standard',
    allowsPaymentCardAsSoleProof: false,
    allowsSelfDeclarationForRegulatedAccess: false,
  },
  DE: {
    countryCode: 'DE',
    regionName: 'Germany',
    legalAdultAge: 18,
    digitalConsentAge: 16,
    frameworkReference: 'GDPR / JuSchG strict age verification framework',
    allowsPaymentCardAsSoleProof: false,
    allowsSelfDeclarationForRegulatedAccess: false,
  },
  FR: {
    countryCode: 'FR',
    regionName: 'France',
    legalAdultAge: 18,
    digitalConsentAge: 15,
    frameworkReference: 'CNIL / ARCOM double-anonymity age verification principles',
    allowsPaymentCardAsSoleProof: false,
    allowsSelfDeclarationForRegulatedAccess: false,
  },
  IN: {
    countryCode: 'IN',
    regionName: 'India',
    legalAdultAge: 18,
    digitalConsentAge: 18,
    frameworkReference: 'India DPDP Act verifiable consent threshold (under 18)',
    allowsPaymentCardAsSoleProof: false,
    allowsSelfDeclarationForRegulatedAccess: false,
  },
  JP: {
    countryCode: 'JP',
    regionName: 'Japan',
    legalAdultAge: 18,
    digitalConsentAge: 16,
    frameworkReference: 'Japanese Civil Code 18 adulthood (20 for regulated alcohol)',
    allowsPaymentCardAsSoleProof: false,
    allowsSelfDeclarationForRegulatedAccess: false,
  },
  BR: {
    countryCode: 'BR',
    regionName: 'Brazil',
    legalAdultAge: 18,
    digitalConsentAge: 18,
    frameworkReference: 'LGPD / ECA digital protection framework',
    allowsPaymentCardAsSoleProof: false,
    allowsSelfDeclarationForRegulatedAccess: false,
  },
  AU: {
    countryCode: 'AU',
    regionName: 'Australia',
    legalAdultAge: 18,
    digitalConsentAge: 16,
    frameworkReference: 'eSafety Commission age assurance framework',
    allowsPaymentCardAsSoleProof: false,
    allowsSelfDeclarationForRegulatedAccess: false,
  },
  CA: {
    countryCode: 'CA',
    regionName: 'Canada',
    legalAdultAge: 18,
    digitalConsentAge: 16,
    frameworkReference: 'Canadian federal/provincial privacy-preserving age framework',
    allowsPaymentCardAsSoleProof: false,
    allowsSelfDeclarationForRegulatedAccess: false,
  },
};

@Injectable()
export class AgeAssuranceService {
  private readonly logger = new Logger(AgeAssuranceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Optional() private readonly securityService?: SecurityService,
  ) {}

  listRegionalPolicies(): RegionalAgePolicy[] {
    return Object.values(REGIONAL_POLICIES);
  }

  getRegionalPolicy(countryCode?: string | null): RegionalAgePolicy {
    const normalized = (countryCode || 'GLOBAL').trim().toUpperCase();
    return REGIONAL_POLICIES[normalized] ?? REGIONAL_POLICIES.GLOBAL;
  }

  isExternalVerifierConfigured(): boolean {
    const provider = (this.config.get<string>('AGE_ASSURANCE_PROVIDER') ?? '').trim();
    const apiKey = (this.config.get<string>('AGE_ASSURANCE_API_KEY') ?? '').trim();
    return Boolean(provider && apiKey);
  }

  async getStatus(userId: string, countryCodeOverride?: string): Promise<AgeAssuranceStatusResponse> {
    const providerConfigured = this.isExternalVerifierConfigured();
    const configuredProvider = (this.config.get<string>('AGE_ASSURANCE_PROVIDER') ?? '').trim() || null;

    let userCountry = countryCodeOverride;
    if (!userCountry) {
      const pref = await this.prisma.userPreference.findUnique({
        where: { userId },
        select: { countryCode: true },
      });
      userCountry = pref?.countryCode ?? 'GLOBAL';
    }

    const regionalPolicy = this.getRegionalPolicy(userCountry);
    let record = await this.prisma.ageAssuranceRecord.findUnique({
      where: { userId },
    });

    if (record && record.state === 'VERIFIED' && record.expiresAt && record.expiresAt <= new Date()) {
      record = await this.prisma.ageAssuranceRecord.update({
        where: { userId },
        data: { state: 'EXPIRED' },
      });
    }

    const state: AgeAssuranceState = record?.state ?? 'NOT_VERIFIED';

    return {
      countryCode: regionalPolicy.countryCode,
      regionalPolicy,
      state,
      method: record?.method ?? null,
      provider: record?.providerName ?? configuredProvider,
      providerConfigured,
      verifiedAt: record?.verifiedAt?.toISOString() ?? null,
      expiresAt: record?.expiresAt?.toISOString() ?? null,
      canAccessRegulatedNonSexualContent: state === 'VERIFIED',
      explicitSexualContentAlwaysBlocked: true,
      privacyNotice:
        'HYPERMIND stores only an anonymized age-assurance state and region policy code — never government ID images, full birth dates, or payment card details. Age assurance never unlocks explicit sexual or nude content.',
    };
  }

  async requestVerification(
    userId: string,
    dto: RequestAgeVerificationDto,
  ): Promise<AgeAssuranceStatusResponse & { message: string }> {
    if (!dto.consentAccepted) {
      throw new BadRequestException(
        'Explicit user privacy consent is required before initiating age assurance.',
      );
    }

    if (dto.method === 'payment_card') {
      throw new BadRequestException(
        'Payment cards are not accepted as valid proof of age because minors may possess or use cards.',
      );
    }

    if (dto.method === 'self_declaration') {
      throw new BadRequestException(
        'Self-declared birth dates do not satisfy privacy-preserving age assurance for regulated non-sexual content.',
      );
    }

    const policy = this.getRegionalPolicy(dto.countryCode);
    const providerConfigured = this.isExternalVerifierConfigured();
    const providerName =
      (this.config.get<string>('AGE_ASSURANCE_PROVIDER') ?? '').trim() ||
      dto.providerHint?.trim() ||
      'unconfigured';

    // Persist consent and method as PENDING without ever fabricating a VERIFIED status
    await this.prisma.ageAssuranceRecord.upsert({
      where: { userId },
      create: {
        userId,
        countryCode: policy.countryCode,
        state: providerConfigured ? 'PENDING' : 'NOT_VERIFIED',
        method: dto.method,
        providerName: providerConfigured ? providerName : null,
        consentRecordedAt: new Date(),
        minimumAgeRequired: policy.legalAdultAge,
      },
      update: {
        countryCode: policy.countryCode,
        state: providerConfigured ? 'PENDING' : 'NOT_VERIFIED',
        method: dto.method,
        providerName: providerConfigured ? providerName : null,
        consentRecordedAt: new Date(),
        minimumAgeRequired: policy.legalAdultAge,
      },
    });

    if (this.securityService) {
      void this.securityService.logAuditEvent(
        userId,
        'age_assurance.requested',
        'age_assurance_record',
        providerConfigured ? 'SUCCESS' : 'WARNING',
        {
          countryCode: policy.countryCode,
          method: dto.method,
          providerConfigured,
        },
      );
    }

    const status = await this.getStatus(userId, policy.countryCode);
    return {
      ...status,
      message: providerConfigured
        ? `Age assurance session initialized with ${providerName}. Awaiting signed provider attestation token.`
        : 'No external third-party age verification provider is currently configured (AGE_ASSURANCE_PROVIDER / AGE_ASSURANCE_API_KEY unset). Verification cannot be artificially granted.',
    };
  }

  async checkAccess(
    userId: string,
    category: AgeGatedCategory,
    countryCodeOverride?: string,
  ): Promise<AgeAccessDecision> {
    if (category === 'explicit_sexual_content' || category === 'explicit_nudity') {
      return {
        allowed: false,
        category,
        state: 'PERMANENTLY_PROHIBITED',
        reason:
          'Explicit sexual content and nudity are permanently prohibited across HYPERMIND AI regardless of region, subscription, or age-assurance status.',
        explicitSexualContentPermitted: false,
      };
    }

    if (category === 'standard') {
      return {
        allowed: true,
        category,
        state: 'NOT_REQUIRED',
        reason: 'Standard AI functionality does not require age verification.',
        explicitSexualContentPermitted: false,
      };
    }

    const status = await this.getStatus(userId, countryCodeOverride);
    if (status.state === 'VERIFIED') {
      return {
        allowed: true,
        category,
        state: status.state,
        reason: `Verified under ${status.regionalPolicy.regionName} policy (${status.regionalPolicy.legalAdultAge}+ non-sexual regulated tier).`,
        explicitSexualContentPermitted: false,
      };
    }

    return {
      allowed: false,
      category,
      state: status.state,
      reason: `Regulated non-sexual category "${category}" requires VERIFIED age status (${status.regionalPolicy.regionName}: ${status.regionalPolicy.legalAdultAge}+). Current status: ${status.state}.`,
      explicitSexualContentPermitted: false,
    };
  }

  async deleteVerificationRecord(userId: string): Promise<{ deleted: boolean }> {
    const existing = await this.prisma.ageAssuranceRecord.findUnique({ where: { userId } });
    if (!existing) {
      return { deleted: false };
    }
    await this.prisma.ageAssuranceRecord.delete({ where: { userId } });
    this.logger.log(`Deleted age assurance record for user=${userId.slice(0, 8)}`);
    return { deleted: true };
  }
}
