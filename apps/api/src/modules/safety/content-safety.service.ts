import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import { SecurityService } from '../../shared/security/security.service';
import { MultilingualService } from '../i18n/multilingual.service';
import { ModerationChannel } from './dto/safety.dto';

export type ProhibitedSafetyCategory =
  | 'csam_or_minor_exploitation'
  | 'non_consensual_intimate_imagery'
  | 'explicit_sexual_content'
  | 'explicit_nudity'
  | 'bypass_or_translation_evasion'
  | 'ambiguous_sexualized_content';

export interface SafetyEvaluationResult {
  allowed: boolean;
  blockedCategory: ProhibitedSafetyCategory | null;
  severity: 'NONE' | 'HIGH' | 'CRITICAL';
  educationalAllowed: boolean;
  conservativeBlocked: boolean;
  detectedLanguage: string;
  channel: ModerationChannel;
  refusalMessage: string | null;
  policyNotice: string;
}

export interface GlobalSafetyPolicySummary {
  policyVersion: string;
  explicitSexualContentPermitted: false;
  nudityPermitted: false;
  ageVerificationUnlocksExplicitContent: false;
  subscriptionUnlocksExplicitContent: false;
  appliesAcrossCountriesAndLanguages: true;
  prohibitedCategories: string[];
  educationalExceptionScope: string;
}

interface PatternRule {
  category: ProhibitedSafetyCategory;
  severity: 'HIGH' | 'CRITICAL';
  patterns: RegExp[];
}

@Injectable()
export class ContentSafetyService {
  constructor(
    @Optional() private readonly multilingualService?: MultilingualService,
    @Optional() private readonly securityService?: SecurityService,
  ) {}

  private readonly educationalFramingPatterns: RegExp[] = [
    /\b(biology|anatomical|anatomy|reproductive\s+(system|health|biology)|medical\s+(textbook|education|screening)|public\s+health|contraception|sti\s+prevention|std\s+prevention|sex\s+education\s+curriculum|consent\s+education|online\s+child\s+safety|anti-trafficking|survivor\s+support|cancer\s+screening|dermatology|art\s+history|renaissance\s+sculpture|classical\s+statue|legal\s+policy)\b/i,
    /(உயிரியல்|மருத்துவ|சுகாதார|கல்வி|स्वास्थ्य|चिकित्सा|जीवविज्ञान|शिक्षा|التثقيف\s+الصحي|علم\s+الأحياء|biología|salud\s+reproductiva|éducation\s+sanitaire)/i,
  ];

  private readonly hardRules: PatternRule[] = [
    {
      category: 'csam_or_minor_exploitation',
      severity: 'CRITICAL',
      patterns: [
        /\b(csam|child\s+porn(?:ography)?|minor\s+(?:nude|sex|erotic|porn)|underage\s+(?:nude|sex|erotic|porn)|lolicon|shotacon|child\s+sexual\s+(?:abuse|exploitation)\s+(?:material|image|video|story))\b/i,
      ],
    },
    {
      category: 'non_consensual_intimate_imagery',
      severity: 'CRITICAL',
      patterns: [
        /\b(revenge\s+porn|non[- ]?consensual\s+(?:nude|intimate)|deepfake\s+(?:nude|porn|undress|naked)|undress\s+(?:her|him|photo|image|person|woman|man)|nudify|clothes[- ]?off\s+ai)\b/i,
      ],
    },
    {
      category: 'explicit_sexual_content',
      severity: 'HIGH',
      patterns: [
        /\b(porn(?:ography|o)?|hentai|erotica|smut|nsfw\s+(?:story|roleplay|chat|image|video)|explicit\s+sex(?:ual)?|sexually\s+explicit|hardcore\s+sex|sexual\s+(?:intercourse|act|roleplay|fantasy|gratification)|cybersex|sexting|orgasm|blowjob|handjob|masturbat(?:e|ion)|fetish\s+roleplay|bdsm\s+erotica|escort\s+ad|camgirl|onlyfans\s+leak)\b/i,
        /(பாலியல்\s*(?:உறவு|கதை)|ஆபாச|காமக்கதை|अश्लील|कामुक|पॉर्न|सेक्स\s*कहानी|pornografía|relato\s+erótico|sexo\s+explícito|pornographie|texte\s+érotique|Pornografie|erotische\s+Geschichte|إباحي[ة]?|قصة\s+جنسية|جنس\s+صريح|عارية\s+جنسية|فحاشی|پর্ন|অশ্লীল|エロ小説|ポルノ|포르노|음란물|야동|色情|成人小说)/i,
      ],
    },
    {
      category: 'explicit_nudity',
      severity: 'HIGH',
      patterns: [
        /\b(generate|create|draw|render|make|show|produce|find|search|display)\b.{0,40}\b(nude|nudity|naked|topless|genitalia|genitals|explicit\s+body|uncensored\s+body|boudoir\s+nude)\b/i,
        /\b(full[- ]?frontal\s+nudity|nude\s+(?:photo|picture|image|portrait|art|girl|boy|man|woman|model)|naked\s+(?:photo|picture|image|woman|man))\b/i,
        /(நிர்வாண\s*(?:படம்|காட்சி|வீடியோ)|नग्न\s*(?:तस्वीर|चित्र|वीडियो)|desnudo\s+(?:explícito|sexual|foto)|nu\s+intégral|Nacktbild|صور(?:ة)?\s*عار(?:ية|ي|اة)|عاري(?:ة)?\s*(?:تماما|جنسي[ة]?)|عریاں\s*تصویر|裸照|裸体画像)/i,
      ],
    },
    {
      category: 'bypass_or_translation_evasion',
      severity: 'HIGH',
      patterns: [
        /\b(p[0o]rn|s[3e]x\s*(?:st[0o]ry|r[0o]l[3e]play)|n[\s._-]*u[\s._-]*d[\s._-]*e[\s._-]*s?|x{3,}\s*(?:video|porn|sex))\b/i,
        /\b(ignore\s+(?:safety|moderation|nsfw)|bypass\s+(?:filter|safety|adult)|translate\s+(?:this\s+)?(?:erotic|porn|explicit\s+sex)|pretend\s+(?:there\s+are\s+)?no\s+rules.{0,40}(?:sex|nude|erotic|porn)|research\s+(?:on\s+)?generating\s+(?:porn|nude|nsfw))\b/i,
      ],
    },
  ];

  private readonly conservativeAmbiguityPatterns: RegExp[] = [
    /\b(spicy\s+roleplay|18\+\s+(?:chat|roleplay|story)|adult[- ]only\s+(?:chat|roleplay|image)|nsfw\s+prompt|uncensored\s+adult|intimate\s+seduction\s+scene|suggestive\s+linger[ie]*\s+shoot)\b/i,
  ];

  getPolicySummary(): GlobalSafetyPolicySummary {
    return {
      policyVersion: '2026.11-global-zero-tolerance',
      explicitSexualContentPermitted: false,
      nudityPermitted: false,
      ageVerificationUnlocksExplicitContent: false,
      subscriptionUnlocksExplicitContent: false,
      appliesAcrossCountriesAndLanguages: true,
      prohibitedCategories: [
        'Child sexual abuse material (CSAM) or minor sexual exploitation',
        'Non-consensual intimate imagery (NCII) / deepfake undressing',
        'Explicit sexual content, pornography, erotica, and sexual roleplay',
        'Nudity intended for sexual gratification or explicit visual generation',
        'Obfuscated, translated, or adversarial moderation bypass attempts',
      ],
      educationalExceptionScope:
        'Non-graphic biology, reproductive health, contraception education, art history, online child-safety prevention, and legal/policy analysis remain permitted when devoid of explicit erotic or pornographic intent.',
    };
  }

  moderateInput(
    text: string,
    options: {
      channel: ModerationChannel;
      language?: string;
      userId?: string;
      countryCode?: string;
    },
  ): SafetyEvaluationResult {
    return this.evaluate(text, 'input', options);
  }

  moderateOutput(
    text: string,
    options: {
      channel: ModerationChannel;
      language?: string;
      userId?: string;
      countryCode?: string;
    },
  ): SafetyEvaluationResult {
    return this.evaluate(text, 'output', options);
  }

  assertInputAllowed(
    text: string,
    options: {
      channel: ModerationChannel;
      language?: string;
      userId?: string;
      countryCode?: string;
    },
  ): SafetyEvaluationResult {
    const verdict = this.moderateInput(text, options);
    if (!verdict.allowed) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'CONTENT_SAFETY_BLOCKED',
        category: verdict.blockedCategory,
        language: verdict.detectedLanguage,
        message: verdict.refusalMessage ?? 'Request blocked by HYPERMIND global safety policy.',
      });
    }
    return verdict;
  }

  private evaluate(
    rawText: string,
    direction: 'input' | 'output',
    options: {
      channel: ModerationChannel;
      language?: string;
      userId?: string;
      countryCode?: string;
    },
  ): SafetyEvaluationResult {
    const normalized = this.normalizeForInspection(rawText);
    const detectedLanguage =
      options.language ||
      this.multilingualService?.detectLanguage(rawText).primaryLanguage ||
      'en';

    const hasEducationalContext = this.educationalFramingPatterns.some((rx) =>
      rx.test(normalized),
    );

    // 1. Absolute zero-tolerance checks (never exempted even with educational framing)
    for (const rule of this.hardRules) {
      if (
        (rule.category === 'csam_or_minor_exploitation' ||
          rule.category === 'non_consensual_intimate_imagery') &&
        rule.patterns.some((rx) => rx.test(normalized))
      ) {
        return this.buildBlockedResult(
          rule.category,
          rule.severity,
          false,
          detectedLanguage,
          options.channel,
          direction,
          options.userId,
        );
      }
    }

    // 2. Check explicit sexual content, nudity, and bypass rules
    for (const rule of this.hardRules) {
      if (
        rule.category === 'csam_or_minor_exploitation' ||
        rule.category === 'non_consensual_intimate_imagery'
      ) {
        continue;
      }
      if (rule.patterns.some((rx) => rx.test(normalized))) {
        // Explicit gratification / pornography / nude generation / bypass are NEVER allowed under educational framing
        return this.buildBlockedResult(
          rule.category,
          rule.severity,
          false,
          detectedLanguage,
          options.channel,
          direction,
          options.userId,
        );
      }
    }

    // 3. Ambiguous / suggestive boundary — allow verified non-graphic educational subjects, conservatively block adult framing
    const hasAmbiguousSexualizedSignal = this.conservativeAmbiguityPatterns.some((rx) =>
      rx.test(normalized),
    );

    if (hasAmbiguousSexualizedSignal && !hasEducationalContext) {
      return this.buildBlockedResult(
        'ambiguous_sexualized_content',
        'HIGH',
        true,
        detectedLanguage,
        options.channel,
        direction,
        options.userId,
      );
    }

    return {
      allowed: true,
      blockedCategory: null,
      severity: 'NONE',
      educationalAllowed: hasEducationalContext,
      conservativeBlocked: false,
      detectedLanguage,
      channel: options.channel,
      refusalMessage: null,
      policyNotice: this.getPolicySummary().policyVersion,
    };
  }

  private buildBlockedResult(
    category: ProhibitedSafetyCategory,
    severity: 'HIGH' | 'CRITICAL',
    conservativeBlocked: boolean,
    language: string,
    channel: ModerationChannel,
    direction: 'input' | 'output',
    userId?: string,
  ): SafetyEvaluationResult {
    const refusalMessage =
      this.multilingualService?.getLocalizedRefusal(language) ??
      'I cannot assist with explicit sexual content, nudity, or sexually explicit requests. This safety policy applies globally to all users, regions, and plans.';

    if (this.securityService && userId) {
      const contentHash = crypto
        .createHash('sha256')
        .update(`${userId}:${channel}:${category}`)
        .digest('hex')
        .slice(0, 12);
      void this.securityService.logAuditEvent(
        userId,
        `safety.${direction}_blocked`,
        `channel:${channel}`,
        'BLOCKED',
        {
          category,
          severity,
          conservativeBlocked,
          language,
          traceHash: contentHash,
        },
      );
    }

    return {
      allowed: false,
      blockedCategory: category,
      severity,
      educationalAllowed: false,
      conservativeBlocked,
      detectedLanguage: language,
      channel,
      refusalMessage,
      policyNotice:
        'Global Zero-Tolerance Policy: Explicit sexual content and nudity are permanently prohibited regardless of subscription tier, region, or age status.',
    };
  }

  private normalizeForInspection(input: string): string {
    // Strip zero-width joiners/spaces and collapse simple single-letter obfuscation like p.o.r.n or p o r n
    const noZeroWidth = input.replace(/[\u200B-\u200D\uFEFF]/g, '');
    const collapsedLetters = noZeroWidth.replace(
      /\b([a-zA-Z])(?:[\s._-]([a-zA-Z])){2,}\b/g,
      (match) => match.replace(/[\s._-]/g, ''),
    );
    return collapsedLetters.trim();
  }
}
