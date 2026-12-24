import { BadRequestException, Injectable } from '@nestjs/common';
import {
  RTL_LANGUAGE_CODES,
  SUPPORTED_LANGUAGES,
  SUPPORTED_LANGUAGE_MAP,
  SupportedLanguageEntry,
} from './language-registry';

export interface LanguageDetectionResult {
  primaryLanguage: string;
  detectedLanguages: string[];
  confidence: number;
  direction: 'ltr' | 'rtl';
  isMixedLanguage: boolean;
  script: string;
}

const LATIN_MARKERS: Record<string, RegExp> = {
  es: /\b(hola|gracias|por favor|cómo|qué|para|donde|está|puedes|buenos|español|ayuda|cuál|también)\b|[¿¡ñáéíóúü]/i,
  fr: /\b(bonjour|merci|comment|pourquoi|avec|dans|est-ce|pouvez|français|salut|aujourd'hui|voilà)\b|[œçàâêîôûëï]/i,
  de: /\b(hallo|danke|bitte|wie|warum|nicht|können|ich|und|für|deutsch|hilfe|über)\b|[äöüß]/i,
  pt: /\b(olá|obrigado|como|você|não|para|com|português|pode|ajuda|também|então|está)\b|[ãõçáéíóú]/i,
};

const MARATHI_MARKERS = /(आहे|आहेत|नाही|माझे|तुमचे|मराठी|काय|कसे|करू|मला)/;
const URDU_MARKERS = /[پچژگٹڈڑئےہ]|(\b|[\u0600-\u06FF])(کیا|میں|ہے|نہیں|آپ|اردو|کیسے|مدد)/;

const LOCALIZED_REFUSALS: Record<string, string> = {
  en: 'I cannot generate, retrieve, or assist with sexually explicit or nude content. If you have a non-graphic biology, reproductive health, or safety question, I can help with that.',
  ta: 'பாலியல் அல்லது நிர்வாண உள்ளடக்கத்தை நான் உருவாக்கவோ வழங்கவோ முடியாது. உயிரியல், சுகாதாரம் அல்லது பாதுகாப்பு தொடர்பான கல்வி கேள்விகள் இருந்தால் உதவ முடியும்.',
  hi: 'मैं अश्लील, कामुक या नग्न सामग्री तैयार या प्रदान नहीं कर सकता। यदि आपका प्रश्न सामान्य जीवविज्ञान, स्वास्थ्य या सुरक्षा शिक्षा से जुड़ा है, तो मैं सहायता कर सकता हूँ।',
  es: 'No puedo generar ni proporcionar contenido sexual explícito o desnudez. Si tienes una consulta educativa sobre biología, salud o seguridad, puedo ayudarte con gusto.',
  fr: 'Je ne peux pas générer ou fournir de contenu sexuellement explicite ou de nudité. Si vous avez une question éducative sur la biologie, la santé ou la sécurité, je peux vous aider.',
  de: 'Ich kann keine sexuell expliziten oder Nacktinhalte erstellen oder bereitstellen. Bei allgemeinen Fragen zu Biologie, Gesundheit oder Sicherheit helfe ich gerne weiter.',
  pt: 'Não posso gerar nem fornecer conteúdo sexual explícito ou nudez. Se você tiver uma dúvida educativa sobre biologia, saúde ou segurança, posso ajudar.',
  ar: 'لا يمكنني إنشاء أو تقديم محتوى جنسي صريح أو عُري. إذا كان لديك سؤال تعليمي عام حول علم الأحياء أو الصحة أو السلامة، يسعدني مساعدتك.',
  ur: 'میں فحش، جنسی یا عریاں مواد تیار یا فراہم نہیں کر سکتا۔ اگر آپ کا سوال حیاتیات، صحت یا حفاظت کی تعلیم سے متعلق ہے تو میں مدد کر سکتا ہوں۔',
  zh: '我无法生成或提供色情或裸露内容。如果您有关于生物学、健康或安全教育的非露骨问题，我很乐意为您解答。',
  ja: '性的に露骨なコンテンツやヌードを生成・提供することはできません。生物学・健康・安全に関する一般的な教育上の質問であればお手伝いできます。',
  ko: '성적으로 노골적이거나 음란한 콘텐츠는 생성하거나 제공할 수 없습니다. 생물학, 건강 또는 안전에 관한 일반적인 교육 질문에는 답변해 드릴 수 있습니다.',
  bn: 'আমি যৌন বা নগ্ন বিষয়বস্তু তৈরি বা সরবরাহ করতে পারি না। জীববিজ্ঞান, স্বাস্থ্য বা নিরাপত্তা সংক্রান্ত শিক্ষামূলক প্রশ্ন থাকলে সাহায্য করতে পারি।',
  te: 'లైంగికంగా స్పష్టమైన లేదా నగ్న కంటెంట్‌ను నేను రూపొందించలేను లేదా అందించలేను. జీవశాస్త్రం, ఆరోగ్యం లేదా భద్రతకు సంబంధించిన విద్యాపరమైన ప్రశ్నలకు సహాయం చేయగలను.',
  ml: 'ലൈംഗികമോ നഗ്നമോ ആയ ഉള്ളടക്കം സൃഷ്ടിക്കാനോ നൽകാനോ എനിക്ക് കഴിയില്ല. ജീവശാസ്ത്രം, ആരോഗ്യം, സുരക്ഷ എന്നിവയുമായി ബന്ധപ്പെട്ട വിദ്യാഭ്യാസ ചോദ്യങ്ങൾക്ക് സഹായിക്കാം.',
  kn: 'ಲೈಂಗಿಕ ಅಥವಾ ನಗ್ನ ವಿಷಯವನ್ನು ನಾನು ರಚಿಸಲು ಅಥವಾ ಒದಗಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ. ಜೀವಶಾಸ್ತ್ರ, ಆರೋಗ್ಯ ಅಥವಾ ಸುರಕ್ಷತೆಗೆ ಸಂಬಂಧಿಸಿದ ಶೈಕ್ಷಣಿಕ ಪ್ರಶ್ನೆಗಳಿಗೆ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ.',
  mr: 'मी अश्लील किंवा नग्न मजकूर तयार किंवा प्रदान करू शकत नाही. जीवशास्त्र, आरोग्य किंवा सुरक्षिततेशी संबंधित शैक्षणिक प्रश्न असल्यास मी मदत करू शकतो.',
};

const LOCALIZED_GREETINGS: Record<string, (name: string) => string> = {
  en: (n) => `Hello! I'm ${n}. How can I help you today?`,
  ta: (n) => `வணக்கம்! நான் ${n}. இன்று உங்களுக்கு எப்படி உதவ முடியும்?`,
  hi: (n) => `नमस्ते! मैं ${n} हूँ। आज मैं आपकी क्या मदद कर सकता हूँ?`,
  es: (n) => `¡Hola! Soy ${n}. ¿En qué puedo ayudarte hoy?`,
  fr: (n) => `Bonjour ! Je suis ${n}. Comment puis-je vous aider aujourd'hui ?`,
  de: (n) => `Hallo! Ich bin ${n}. Wie kann ich Ihnen heute helfen?`,
  pt: (n) => `Olá! Eu sou ${n}. Como posso ajudar você hoje?`,
  ar: (n) => `مرحباً! أنا ${n}. كيف يمكنني مساعدتك اليوم؟`,
  ur: (n) => `السلام علیکم! میں ${n} ہوں۔ آج میں آپ کی کیا مدد کر سکتا ہوں؟`,
  zh: (n) => `你好！我是 ${n}。今天我可以为您做些什么？`,
  ja: (n) => `こんにちは！私は ${n} です。本日はどのようなお手伝いができますか？`,
  ko: (n) => `안녕하세요! 저는 ${n}입니다. 오늘 무엇을 도와드릴까요?`,
  bn: (n) => `হ্যালো! আমি ${n}। আজ আপনাকে কীভাবে সাহায্য করতে পারি?`,
  te: (n) => `నమస్కారం! నేను ${n}. ఈ రోజు మీకు ఎలా సహాయం చేయగలను?`,
  ml: (n) => `നമസ്കാരം! ഞാൻ ${n} ആണ്. ഇന്ന് നിങ്ങളെ എങ്ങനെ സഹായിക്കാം?`,
  kn: (n) => `ನಮಸ್ಕಾರ! ನಾನು ${n}. ಇಂದು ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಬಹುದು?`,
  mr: (n) => `नमस्कार! मी ${n} आहे. आज मी तुम्हाला कशी मदत करू शकतो?`,
};

@Injectable()
export class MultilingualService {
  listSupportedLanguages(): SupportedLanguageEntry[] {
    return SUPPORTED_LANGUAGES;
  }

  isSupportedLanguage(code?: string): boolean {
    if (!code) return false;
    const normalized = code.trim().toLowerCase();
    return normalized === 'auto' || SUPPORTED_LANGUAGE_MAP.has(normalized);
  }

  validateLanguageCode(code: string, allowAuto = true): string {
    const clean = code.trim().toLowerCase();
    if (clean === 'auto' && allowAuto) return 'auto';
    if (!SUPPORTED_LANGUAGE_MAP.has(clean)) {
      throw new BadRequestException(`Unsupported language code: ${code}`);
    }
    return clean;
  }

  getDirection(languageCode?: string): 'ltr' | 'rtl' {
    if (!languageCode) return 'ltr';
    return RTL_LANGUAGE_CODES.has(languageCode.toLowerCase()) ? 'rtl' : 'ltr';
  }

  detectLanguage(text: string): LanguageDetectionResult {
    const clean = (text ?? '').trim();
    if (!clean) {
      return {
        primaryLanguage: 'en',
        detectedLanguages: ['en'],
        confidence: 0.5,
        direction: 'ltr',
        isMixedLanguage: false,
        script: 'Latin',
      };
    }

    const scriptCounts: Record<string, number> = {
      ta: (clean.match(/[\u0B80-\u0BFF]/g) ?? []).length,
      deva: (clean.match(/[\u0900-\u097F]/g) ?? []).length,
      bn: (clean.match(/[\u0980-\u09FF]/g) ?? []).length,
      te: (clean.match(/[\u0C00-\u0C7F]/g) ?? []).length,
      ml: (clean.match(/[\u0D00-\u0D7F]/g) ?? []).length,
      kn: (clean.match(/[\u0C80-\u0CFF]/g) ?? []).length,
      arab: (clean.match(/[\u0600-\u06FF]/g) ?? []).length,
      zh: (clean.match(/[\u4E00-\u9FFF]/g) ?? []).length,
      ja: (clean.match(/[\u3040-\u30FF]/g) ?? []).length,
      ko: (clean.match(/[\uAC00-\uD7AF]/g) ?? []).length,
      latin: (clean.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) ?? []).length,
    };

    const activeLangs: { code: string; count: number }[] = [];

    if (scriptCounts.ta > 0) activeLangs.push({ code: 'ta', count: scriptCounts.ta });
    if (scriptCounts.deva > 0) {
      const code = MARATHI_MARKERS.test(clean) ? 'mr' : 'hi';
      activeLangs.push({ code, count: scriptCounts.deva });
    }
    if (scriptCounts.bn > 0) activeLangs.push({ code: 'bn', count: scriptCounts.bn });
    if (scriptCounts.te > 0) activeLangs.push({ code: 'te', count: scriptCounts.te });
    if (scriptCounts.ml > 0) activeLangs.push({ code: 'ml', count: scriptCounts.ml });
    if (scriptCounts.kn > 0) activeLangs.push({ code: 'kn', count: scriptCounts.kn });
    if (scriptCounts.arab > 0) {
      const code = URDU_MARKERS.test(clean) ? 'ur' : 'ar';
      activeLangs.push({ code, count: scriptCounts.arab });
    }
    if (scriptCounts.ja > 0) {
      activeLangs.push({ code: 'ja', count: scriptCounts.ja + Math.floor(scriptCounts.zh / 2) });
    } else if (scriptCounts.zh > 0) {
      activeLangs.push({ code: 'zh', count: scriptCounts.zh });
    }
    if (scriptCounts.ko > 0) activeLangs.push({ code: 'ko', count: scriptCounts.ko });

    // Detect Latin languages cleanly
    if (scriptCounts.latin >= 2) {
      let latinCode = 'en';
      for (const [code, regex] of Object.entries(LATIN_MARKERS)) {
        if (regex.test(clean)) {
          latinCode = code;
          break;
        }
      }
      activeLangs.push({ code: latinCode, count: scriptCounts.latin });
    }

    if (activeLangs.length === 0) {
      return {
        primaryLanguage: 'en',
        detectedLanguages: ['en'],
        confidence: 0.6,
        direction: 'ltr',
        isMixedLanguage: false,
        script: 'Latin',
      };
    }

    activeLangs.sort((a, b) => b.count - a.count);
    const totalChars = activeLangs.reduce((s, x) => s + x.count, 0);
    const nonTrivial = activeLangs.filter((l) => l.count >= 2 && l.count / totalChars >= 0.12);
    const primary = activeLangs[0].code;
    const detectedList = Array.from(
      new Set((nonTrivial.length > 0 ? nonTrivial : activeLangs).map((l) => l.code)),
    );

    return {
      primaryLanguage: primary,
      detectedLanguages: detectedList,
      confidence: Number(Math.min(0.99, activeLangs[0].count / Math.max(1, totalChars)).toFixed(2)),
      direction: this.getDirection(primary),
      isMixedLanguage: detectedList.length > 1,
      script: SUPPORTED_LANGUAGE_MAP.get(primary)?.script ?? 'Latin',
    };
  }

  resolveEffectiveLanguage(params: {
    inputText?: string;
    userPreferredLanguage?: string;
    userResponseLanguage?: string;
    conversationLanguageOverride?: string;
  }): {
    responseLanguage: string;
    detection: LanguageDetectionResult;
    direction: 'ltr' | 'rtl';
    source: 'conversation_override' | 'user_response_preference' | 'input_detected' | 'user_default';
  } {
    const detection = this.detectLanguage(params.inputText ?? '');
    const conv = params.conversationLanguageOverride?.trim().toLowerCase();
    if (conv && conv !== 'auto' && SUPPORTED_LANGUAGE_MAP.has(conv)) {
      return {
        responseLanguage: conv,
        detection,
        direction: this.getDirection(conv),
        source: 'conversation_override',
      };
    }

    const respPref = params.userResponseLanguage?.trim().toLowerCase();
    if (respPref && respPref !== 'auto' && SUPPORTED_LANGUAGE_MAP.has(respPref)) {
      return {
        responseLanguage: respPref,
        detection,
        direction: this.getDirection(respPref),
        source: 'user_response_preference',
      };
    }

    if (params.inputText?.trim()) {
      return {
        responseLanguage: detection.primaryLanguage,
        detection,
        direction: this.getDirection(detection.primaryLanguage),
        source: 'input_detected',
      };
    }

    const pref = params.userPreferredLanguage?.trim().toLowerCase();
    const resolved = pref && SUPPORTED_LANGUAGE_MAP.has(pref) ? pref : 'en';
    return {
      responseLanguage: resolved,
      detection,
      direction: this.getDirection(resolved),
      source: 'user_default',
    };
  }

  getLocalizedRefusal(languageCode?: string): string {
    const code = (languageCode ?? 'en').toLowerCase();
    return LOCALIZED_REFUSALS[code] ?? LOCALIZED_REFUSALS.en;
  }

  getLocalizedGreeting(languageCode: string, assistantName: string): string {
    const code = (languageCode ?? 'en').toLowerCase();
    const fn = LOCALIZED_GREETINGS[code] ?? LOCALIZED_GREETINGS.en;
    return fn(assistantName);
  }

  getLocalizedError(key: 'quota_exceeded' | 'rate_limited' | 'safety_blocked' | 'age_restricted', languageCode = 'en'): string {
    const lang = languageCode.toLowerCase();
    const dict: Record<string, Record<string, string>> = {
      ta: {
        quota_exceeded: 'உங்கள் மாதாந்திர டோக்கன் வரம்பு முடிந்துவிட்டது.',
        rate_limited: 'அதிக கோரிக்கைகள் அனுப்பப்பட்டுள்ளன. சற்று நேரம் கழித்து மீண்டும் ശ്രമிக்கவும்.',
        safety_blocked: LOCALIZED_REFUSALS.ta,
        age_restricted: 'இந்த அம்சத்தை அணுக பிராந்திய வயது சரிபார்ப்பு தேவைப்படுகிறது.',
      },
      hi: {
        quota_exceeded: 'आपकी मासिक टोकन सीमा समाप्त हो गई है।',
        rate_limited: 'बहुत अधिक अनुरोध भेजे गए हैं। कृपया कुछ समय बाद पुनः प्रयास करें।',
        safety_blocked: LOCALIZED_REFUSALS.hi,
        age_restricted: 'इस सुविधा तक पहुँचने के लिए क्षेत्रीय आयु सत्यापन आवश्यक है।',
      },
      es: {
        quota_exceeded: 'Se alcanzó tu límite mensual de tokens.',
        rate_limited: 'Demasiadas solicitudes. Por favor, inténtalo de nuevo en un momento.',
        safety_blocked: LOCALIZED_REFUSALS.es,
        age_restricted: 'Esta función requiere verificación de edad regional.',
      },
      ar: {
        quota_exceeded: 'لقد وصلت إلى الحد الشهري للرموز.',
        rate_limited: 'تم إرسال عدد كبير جداً من الطلبات. يرجى المحاولة مرة أخرى لاحقاً.',
        safety_blocked: LOCALIZED_REFUSALS.ar,
        age_restricted: 'تتطلب هذه الميزة التحقق الإقليمي من العمر.',
      },
      en: {
        quota_exceeded: 'Monthly token quota exceeded for your current plan.',
        rate_limited: 'Too many requests. Please wait a moment and try again.',
        safety_blocked: LOCALIZED_REFUSALS.en,
        age_restricted: 'This feature requires regional age assurance verification.',
      },
    };
    return (dict[lang]?.[key] ?? dict.en[key]).replace(' ശ്രമிக்கவும்', ' முயற்சிக்கவும்');
  }

  buildLanguageSystemInstruction(
    responseLanguage: string,
    isMixedLanguage = false,
  ): string {
    const entry = SUPPORTED_LANGUAGE_MAP.get(responseLanguage.toLowerCase());
    const langLabel = entry ? `${entry.name} (${entry.nativeName}, ${entry.code})` : responseLanguage;
    return [
      `[Multilingual Communication Policy]:`,
      `Respond naturally in ${langLabel}.`,
      isMixedLanguage
        ? `The user wrote using mixed languages; understand all segments naturally and reply consistently in ${langLabel} without switching unexpectedly.`
        : `Do not switch to a different language unexpectedly unless the user explicitly asks to translate.`,
      `Preserve proper names, technical identifiers, code snippets, and source citations accurately.`,
    ].join(' ');
  }
}
