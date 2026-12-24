import {
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiVoiceGender } from '@prisma/client';
import * as crypto from 'crypto';
import { ContentSafetyService } from '../safety/content-safety.service';
import {
  CreateAudioSessionDto,
  SynthesizeSpeechDto,
  TranscribeAudioDto,
} from './dto/personalization.dto';

export type VoiceCapabilityState =
  | 'AVAILABLE'
  | 'CONFIGURED'
  | 'VERIFIED'
  | 'UNAVAILABLE'
  | 'BLOCKED';

export interface SpeechRecognitionResult {
  transcript: string;
  language: string;
  confidence: number;
  providerId: string;
}

export interface TextToSpeechResult {
  audioBase64: string;
  mimeType: string;
  providerId: string;
  voiceId: string;
}

export interface SpeechRecognitionProvider {
  readonly id: string;
  readonly name: string;
  isConfigured(): boolean;
  transcribe(input: {
    audioBase64: string;
    mimeType?: string;
    language?: string;
  }): Promise<SpeechRecognitionResult>;
}

export interface TextToSpeechProvider {
  readonly id: string;
  readonly name: string;
  isConfigured(): boolean;
  synthesize(input: {
    text: string;
    voiceId: string;
    language?: string;
    speed?: number;
  }): Promise<TextToSpeechResult>;
}

export interface VoiceCatalogEntry {
  id: string;
  displayName: string;
  assistantPersona: 'Mr. Hyper' | 'Mrs. Hyper';
  gender: AiVoiceGender;
  languages: string[];
  bcp47: string;
  engineType: 'browser_web_speech_fallback' | 'external_neural_tts';
  externalProviderConfigured: boolean;
}

export interface VoiceCatalogService {
  listVoices(language?: string, gender?: AiVoiceGender): VoiceCatalogEntry[];
}

export interface AudioSession {
  id: string;
  userId: string;
  language: string;
  voiceGender: AiVoiceGender;
  state: 'ACTIVE' | 'PAUSED' | 'STOPPED';
  microphonePermissionGranted: boolean;
  createdAt: string;
  stoppedAt: string | null;
}

export interface AudioSessionService {
  createSession(userId: string, dto: CreateAudioSessionDto): AudioSession;
  stopSession(userId: string, sessionId: string): AudioSession;
  deleteUserAudioData(userId: string): { deletedSessions: number };
}

export interface VoiceCapabilitiesSummary {
  sttStatus: VoiceCapabilityState;
  ttsStatus: VoiceCapabilityState;
  configuredSttProvider: string | null;
  configuredTtsProvider: string | null;
  browserWebSpeechFallbackAvailable: true;
  textFallbackAlwaysAvailable: true;
  limitationReason: string | null;
  privacyNotice: string;
}

const VOICE_CATALOG_DEFINITIONS: Omit<VoiceCatalogEntry, 'externalProviderConfigured'>[] = [
  {
    id: 'hyper-masculine-en',
    displayName: 'Mr. Hyper — Global English',
    assistantPersona: 'Mr. Hyper',
    gender: 'MASCULINE',
    languages: ['en', 'ta', 'hi', 'es', 'fr', 'de', 'pt', 'ar', 'zh', 'ja', 'ko', 'bn', 'te', 'ml', 'kn', 'mr', 'ur'],
    bcp47: 'en-US',
    engineType: 'browser_web_speech_fallback',
  },
  {
    id: 'hyper-feminine-en',
    displayName: 'Mrs. Hyper — Global English',
    assistantPersona: 'Mrs. Hyper',
    gender: 'FEMININE',
    languages: ['en', 'ta', 'hi', 'es', 'fr', 'de', 'pt', 'ar', 'zh', 'ja', 'ko', 'bn', 'te', 'ml', 'kn', 'mr', 'ur'],
    bcp47: 'en-US',
    engineType: 'browser_web_speech_fallback',
  },
  {
    id: 'hyper-masculine-ta',
    displayName: 'Mr. Hyper — Tamil Voice',
    assistantPersona: 'Mr. Hyper',
    gender: 'MASCULINE',
    languages: ['ta', 'en'],
    bcp47: 'ta-IN',
    engineType: 'browser_web_speech_fallback',
  },
  {
    id: 'hyper-feminine-ta',
    displayName: 'Mrs. Hyper — Tamil Voice',
    assistantPersona: 'Mrs. Hyper',
    gender: 'FEMININE',
    languages: ['ta', 'en'],
    bcp47: 'ta-IN',
    engineType: 'browser_web_speech_fallback',
  },
  {
    id: 'hyper-masculine-hi',
    displayName: 'Mr. Hyper — Hindi Voice',
    assistantPersona: 'Mr. Hyper',
    gender: 'MASCULINE',
    languages: ['hi', 'mr', 'en'],
    bcp47: 'hi-IN',
    engineType: 'browser_web_speech_fallback',
  },
  {
    id: 'hyper-feminine-hi',
    displayName: 'Mrs. Hyper — Hindi Voice',
    assistantPersona: 'Mrs. Hyper',
    gender: 'FEMININE',
    languages: ['hi', 'mr', 'en'],
    bcp47: 'hi-IN',
    engineType: 'browser_web_speech_fallback',
  },
  {
    id: 'hyper-masculine-es',
    displayName: 'Mr. Hyper — Spanish Voice',
    assistantPersona: 'Mr. Hyper',
    gender: 'MASCULINE',
    languages: ['es', 'pt', 'en'],
    bcp47: 'es-ES',
    engineType: 'browser_web_speech_fallback',
  },
  {
    id: 'hyper-feminine-es',
    displayName: 'Mrs. Hyper — Spanish Voice',
    assistantPersona: 'Mrs. Hyper',
    gender: 'FEMININE',
    languages: ['es', 'pt', 'en'],
    bcp47: 'es-ES',
    engineType: 'browser_web_speech_fallback',
  },
  {
    id: 'hyper-masculine-ar',
    displayName: 'Mr. Hyper — Arabic Voice',
    assistantPersona: 'Mr. Hyper',
    gender: 'MASCULINE',
    languages: ['ar', 'ur', 'en'],
    bcp47: 'ar-SA',
    engineType: 'browser_web_speech_fallback',
  },
  {
    id: 'hyper-feminine-ar',
    displayName: 'Mrs. Hyper — Arabic Voice',
    assistantPersona: 'Mrs. Hyper',
    gender: 'FEMININE',
    languages: ['ar', 'ur', 'en'],
    bcp47: 'ar-SA',
    engineType: 'browser_web_speech_fallback',
  },
];

@Injectable()
export class VoiceService implements VoiceCatalogService, AudioSessionService {
  private readonly sessions = new Map<string, AudioSession>();

  constructor(
    private readonly config: ConfigService,
    @Optional() private readonly contentSafetyService?: ContentSafetyService,
  ) {}

  getCapabilities(): VoiceCapabilitiesSummary {
    const openAiKey = this.cleanKey('OPENAI_API_KEY');
    const elevenLabsKey = this.cleanKey('ELEVENLABS_API_KEY');
    const azureSpeechKey = this.cleanKey('AZURE_SPEECH_KEY');

    const configuredSttProvider = openAiKey
      ? 'openai-whisper'
      : azureSpeechKey
        ? 'azure-speech'
        : null;

    const configuredTtsProvider = elevenLabsKey
      ? 'elevenlabs'
      : openAiKey
        ? 'openai-tts'
        : azureSpeechKey
          ? 'azure-speech'
          : null;

    const sttStatus: VoiceCapabilityState = configuredSttProvider ? 'CONFIGURED' : 'UNAVAILABLE';
    const ttsStatus: VoiceCapabilityState = configuredTtsProvider ? 'CONFIGURED' : 'UNAVAILABLE';

    return {
      sttStatus,
      ttsStatus,
      configuredSttProvider,
      configuredTtsProvider,
      browserWebSpeechFallbackAvailable: true,
      textFallbackAlwaysAvailable: true,
      limitationReason:
        !configuredSttProvider && !configuredTtsProvider
          ? 'No server-side STT/TTS API keys configured (OPENAI_API_KEY, ELEVENLABS_API_KEY, AZURE_SPEECH_KEY). Browser Web Speech API and full text interaction remain available with microphone permission.'
          : null,
      privacyNotice:
        'Microphone capture never activates silently. Browser Web Speech or user-approved audio streams obey strict ownership isolation and deletion controls.',
    };
  }

  listVoices(language?: string, gender?: AiVoiceGender): VoiceCatalogEntry[] {
    const caps = this.getCapabilities();
    const externalConfigured = caps.ttsStatus === 'CONFIGURED';
    const normalizedLang = language?.trim().toLowerCase().split(/[-_]/)[0];

    return VOICE_CATALOG_DEFINITIONS.filter((voice) => {
      if (gender && voice.gender !== gender) {
        return false;
      }
      if (normalizedLang && !voice.languages.includes(normalizedLang)) {
        return false;
      }
      return true;
    }).map((voice) => ({
      ...voice,
      externalProviderConfigured: externalConfigured,
    }));
  }

  async transcribeAudio(
    userId: string,
    _dto: TranscribeAudioDto,
  ): Promise<SpeechRecognitionResult> {
    const caps = this.getCapabilities();
    if (!caps.configuredSttProvider) {
      throw new ServiceUnavailableException({
        code: 'STT_PROVIDER_UNAVAILABLE',
        status: caps.sttStatus,
        fallbackMode: 'browser_web_speech_or_text',
        userId,
        message:
          'Server-side speech-to-text is unavailable without a configured provider key. Use browser speech recognition or text input fallback.',
      });
    }

    throw new ServiceUnavailableException({
      code: 'STT_EXTERNAL_ADAPTER_REQUIRED',
      provider: caps.configuredSttProvider,
      message:
        'External audio file upload transcription requires an active streaming audio adapter verification call.',
    });
  }

  async synthesizeSpeech(
    userId: string,
    dto: SynthesizeSpeechDto,
  ): Promise<TextToSpeechResult> {
    if (this.contentSafetyService) {
      this.contentSafetyService.assertInputAllowed(dto.text, {
        channel: 'voice',
        language: dto.language,
        userId,
      });
    }

    const caps = this.getCapabilities();
    if (!caps.configuredTtsProvider) {
      throw new ServiceUnavailableException({
        code: 'TTS_PROVIDER_UNAVAILABLE',
        status: caps.ttsStatus,
        fallbackMode: 'browser_speech_synthesis_or_text',
        message:
          'Server-side text-to-speech is unavailable without OPENAI_API_KEY, ELEVENLABS_API_KEY, or AZURE_SPEECH_KEY. Use browser Web Speech synthesis or text response.',
      });
    }

    throw new ServiceUnavailableException({
      code: 'TTS_EXTERNAL_ADAPTER_REQUIRED',
      provider: caps.configuredTtsProvider,
      message:
        'External neural TTS synthesis awaits live runtime provider execution.',
    });
  }

  createSession(userId: string, dto: CreateAudioSessionDto): AudioSession {
    const session: AudioSession = {
      id: crypto.randomUUID(),
      userId,
      language: (dto.language || 'en').trim().toLowerCase(),
      voiceGender: dto.voiceGender ?? 'MASCULINE',
      state: 'ACTIVE',
      microphonePermissionGranted: Boolean(dto.microphonePermissionGranted),
      createdAt: new Date().toISOString(),
      stoppedAt: null,
    };

    this.sessions.set(session.id, session);
    return session;
  }

  stopSession(userId: string, sessionId: string): AudioSession {
    const existing = this.sessions.get(sessionId);
    if (!existing || existing.userId !== userId) {
      throw new NotFoundException('Audio session not found');
    }
    const stopped: AudioSession = {
      ...existing,
      state: 'STOPPED',
      stoppedAt: new Date().toISOString(),
    };
    this.sessions.set(sessionId, stopped);
    return stopped;
  }

  deleteUserAudioData(userId: string): { deletedSessions: number } {
    let deletedSessions = 0;
    for (const [id, session] of this.sessions.entries()) {
      if (session.userId === userId) {
        this.sessions.delete(id);
        deletedSessions++;
      }
    }
    return { deletedSessions };
  }

  private cleanKey(name: string): string {
    const val = (this.config.get<string>(name) ?? '').trim();
    if (!val || val.startsWith('replace-with-')) {
      return '';
    }
    return val;
  }
}
