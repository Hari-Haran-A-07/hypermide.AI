import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiService } from '../ai/ai.service';
import { DocumentExtractorService } from '../files/document-extractor.service';
import { ExternalSearchService } from '../research/external-search.service';
import { VoiceService } from '../personalization/voice.service';

export type CapabilityStatus =
  | 'VERIFIED'
  | 'AVAILABLE'
  | 'CONFIGURED'
  | 'UNAVAILABLE'
  | 'BLOCKED';

export interface ModalityCapabilityEntry {
  modality: string;
  title: string;
  status: CapabilityStatus;
  details: string;
  supportedFormats?: string[];
  providers?: string[];
  limitationReason?: string;
}

@Injectable()
export class MultimodalService {
  constructor(
    private readonly config: ConfigService,
    private readonly aiService: AiService,
    private readonly extractor: DocumentExtractorService,
    private readonly externalSearch: ExternalSearchService,
    @Optional() private readonly voiceService?: VoiceService,
  ) {}

  getModalitiesMatrix(): {
    generatedAt: string;
    capabilities: ModalityCapabilityEntry[];
  } {
    const configuredAiProviders = this.aiService
      .getConfiguredProviders()
      .filter((p) => p.configured)
      .map((p) => p.provider);

    const hasVisionCapableProvider = this.aiService
      .getAvailableModels()
      .some((m) => m.configured && m.supportsVision);

    const hasEmbeddingKey =
      Boolean(this.cleanKey('OPENAI_API_KEY')) || Boolean(this.cleanKey('GOOGLE_AI_API_KEY'));

    const searchProviders = this.externalSearch.getConfiguredProviders();

    return {
      generatedAt: new Date().toISOString(),
      capabilities: [
        {
          modality: 'text_chat',
          title: 'Multi-Model Text Chat & Streaming SSE',
          status: configuredAiProviders.length > 0 ? 'CONFIGURED' : 'UNAVAILABLE',
          details:
            configuredAiProviders.length > 0
              ? `Configured LLM providers ready: ${configuredAiProviders.join(', ')}`
              : 'Chat orchestration & SSE endpoints operational; awaiting external API key or local Ollama/OPENAI_COMPAT daemon.',
          providers: configuredAiProviders,
          ...(configuredAiProviders.length === 0
            ? { limitationReason: 'No OPENAI_API_KEY, ANTHROPIC_API_KEY, GOOGLE_AI_API_KEY, DEEPSEEK_API_KEY, OPENAI_COMPAT_BASE_URL, or OLLAMA_BASE_URL set' }
            : {}),
        },
        {
          modality: 'document_intelligence',
          title: 'Document Upload, Extraction & Grounded Q&A',
          status: 'AVAILABLE',
          details:
            'Extracts text and chunks from PDF (text-stream), DOCX, XLSX, CSV, JSON, Markdown, and source code with magic-byte verification.',
          supportedFormats: ['.pdf', '.docx', '.xlsx', '.csv', '.tsv', '.json', '.md', '.txt', '.ts', '.py'],
        },
        {
          modality: 'scanned_pdf_ocr',
          title: 'Scanned / Image-Only PDF OCR',
          status: 'UNAVAILABLE',
          details: 'Image-only or encrypted PDFs are detected cleanly and flagged as ocr_required.',
          limitationReason: 'No local OCR engine (Tesseract) or vision OCR API key configured.',
        },
        {
          modality: 'embeddings_pgvector',
          title: 'Semantic Vector Search (PostgreSQL pgvector)',
          status: hasEmbeddingKey ? 'CONFIGURED' : 'AVAILABLE',
          details: hasEmbeddingKey
            ? 'pgvector 1536-dim cosine similarity with active external embedding key.'
            : 'pgvector similarity schema & hybrid lexical retrieval active; external embedding generation awaits OPENAI_API_KEY or GOOGLE_AI_API_KEY.',
          ...(hasEmbeddingKey
            ? {}
            : { limitationReason: 'External dense embedding model unavailable without API key' }),
        },
        {
          modality: 'image_understanding',
          title: 'Image Inspection & Vision Understanding',
          status: hasVisionCapableProvider ? 'CONFIGURED' : 'AVAILABLE',
          details: hasVisionCapableProvider
            ? 'Magic-byte + dimension inspection active, plus vision-capable model configured.'
            : 'PNG/JPEG/GIF/WebP magic-byte and pixel-dimension inspection active; AI visual captioning requires a configured vision LLM provider.',
          supportedFormats: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'],
          ...(!hasVisionCapableProvider
            ? { limitationReason: 'AI vision inference requires OpenAI, Anthropic, or Google AI credentials' }
            : {}),
        },
        {
          modality: 'web_research',
          title: 'External Scholarly & Encyclopedia Research',
          status: 'AVAILABLE',
          details: `Active research search providers: ${searchProviders.join(', ')}.`,
          providers: searchProviders,
        },
        {
          modality: 'audio_tts_stt',
          title: 'Audio Transcription (STT) & Speech Synthesis (TTS)',
          status:
            this.voiceService?.getCapabilities().sttStatus === 'CONFIGURED' ||
            this.voiceService?.getCapabilities().ttsStatus === 'CONFIGURED'
              ? 'CONFIGURED'
              : 'UNAVAILABLE',
          details:
            this.voiceService?.getCapabilities().sttStatus === 'CONFIGURED' ||
            this.voiceService?.getCapabilities().ttsStatus === 'CONFIGURED'
              ? 'External speech provider configured; browser Web Speech fallback active.'
              : 'Voice catalog & browser Web Speech fallback active; no server STT/TTS API keys configured.',
          limitationReason:
            this.voiceService?.getCapabilities().limitationReason ??
            'Requires dedicated speech API or local Whisper/TTS worker.',
        },
        {
          modality: 'video_cinema_rendering',
          title: 'Cinema / Creative Studio Video Rendering',
          status: 'UNAVAILABLE',
          details: 'Screenplay, storyboard, and shot planning supported via Cinema & Creative agents; video synthesis engines not integrated.',
          limitationReason: 'Architectural preparation complete; external diffusion/video rendering pipeline not connected.',
        },
      ],
    };
  }

  inspectUploadedImage(buffer: Buffer, originalname: string, mimetype: string) {
    const validated = this.extractor.validateFileBuffer(buffer, originalname, mimetype);
    const dims = this.extractor.extractImageDimensions(buffer, validated.detectedMime);
    const visionReady = this.aiService
      .getAvailableModels()
      .some((m) => m.configured && m.supportsVision);

    return {
      filename: validated.safeFilename,
      detectedMime: validated.detectedMime,
      fileType: validated.fileType,
      sizeBytes: buffer.length,
      dimensions: dims,
      aiVisionInterpretationStatus: visionReady ? 'CONFIGURED' : 'UNAVAILABLE',
      note: visionReady
        ? 'Image validated cleanly and ready for vision-capable model routing.'
        : 'Image dimensions & format validated cleanly; visual content captioning requires a configured vision model key.',
    };
  }

  private cleanKey(name: string): string | undefined {
    const val = this.config.get<string>(name)?.trim();
    if (!val || val.length < 8 || val.startsWith('sk-...') || val.startsWith('AIza...') || val.includes('your_')) {
      return undefined;
    }
    return val;
  }
}
