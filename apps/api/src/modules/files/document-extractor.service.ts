import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { FileType } from '@prisma/client';
import * as zlib from 'zlib';

export interface ValidatedFileInfo {
  safeFilename: string;
  extension: string;
  detectedMime: string;
  fileType: FileType;
}

export interface DocumentChunkItem {
  chunkIndex: number;
  content: string;
  sectionTitle?: string;
  pageNumber?: number;
  charStart: number;
  charEnd: number;
  estTokens: number;
}

export interface DocumentExtractionResult {
  extractedText: string;
  pageCount: number | null;
  extractionStatus: 'extracted' | 'partial' | 'ocr_required' | 'metadata_only';
  extractionNote?: string;
  imageWidth?: number;
  imageHeight?: number;
  wordCount: number;
  charCount: number;
  chunks: DocumentChunkItem[];
}

const BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.ps1',
  '.msi',
  '.com',
  '.scr',
  '.vbs',
  '.vbe',
  '.pif',
]);

const CODE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.cpp',
  '.c',
  '.h',
  '.cs',
  '.sql',
  '.yaml',
  '.yml',
  '.toml',
  '.xml',
  '.html',
  '.css',
  '.sh',
]);

@Injectable()
export class DocumentExtractorService {
  private readonly logger = new Logger(DocumentExtractorService.name);

  validateFileBuffer(
    buffer: Buffer,
    originalname: string,
    declaredMime: string,
  ): ValidatedFileInfo {
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('Uploaded file is empty');
    }

    const cleanName = originalname
      .replace(/[\\/]+/g, '_')
      .replace(/[^a-zA-Z0-9._\- ]/g, '_')
      .trim()
      .slice(0, 180);
    const safeFilename = cleanName || `document-${Date.now()}.txt`;
    const dotIdx = safeFilename.lastIndexOf('.');
    const extension = dotIdx >= 0 ? safeFilename.slice(dotIdx).toLowerCase() : '';

    if (BLOCKED_EXTENSIONS.has(extension)) {
      throw new BadRequestException(`Unsupported or unsafe file extension: ${extension}`);
    }

    // Reject native PE / ELF / Mach-O executables via magic bytes regardless of filename
    if (buffer.length >= 4) {
      const b0 = buffer[0];
      const b1 = buffer[1];
      const b2 = buffer[2];
      const b3 = buffer[3];
      if (
        (b0 === 0x4d && b1 === 0x5a) || // MZ (Windows PE)
        (b0 === 0x7f && b1 === 0x45 && b2 === 0x4c && b3 === 0x46) || // ELF
        (b0 === 0xcf && b1 === 0xfa && b2 === 0xed && b3 === 0xfe) // Mach-O
      ) {
        throw new BadRequestException('Executable binaries are not permitted');
      }
    }

    // 1. PDF check
    if (extension === '.pdf' || declaredMime === 'application/pdf') {
      if (!buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
        throw new BadRequestException('Invalid PDF file: missing %PDF- header signature');
      }
      return {
        safeFilename,
        extension: '.pdf',
        detectedMime: 'application/pdf',
        fileType: FileType.PDF,
      };
    }

    // 2. Images check (magic-byte validated)
    if (this.isPng(buffer)) {
      return { safeFilename, extension: extension || '.png', detectedMime: 'image/png', fileType: FileType.IMAGE };
    }
    if (this.isJpeg(buffer)) {
      return { safeFilename, extension: extension || '.jpg', detectedMime: 'image/jpeg', fileType: FileType.IMAGE };
    }
    if (this.isGif(buffer)) {
      return { safeFilename, extension: extension || '.gif', detectedMime: 'image/gif', fileType: FileType.IMAGE };
    }
    if (this.isWebp(buffer)) {
      return { safeFilename, extension: extension || '.webp', detectedMime: 'image/webp', fileType: FileType.IMAGE };
    }

    // 3. OOXML ZIP containers (.docx / .xlsx)
    if (extension === '.docx' || declaredMime.includes('wordprocessingml')) {
      if (!this.isZip(buffer)) {
        throw new BadRequestException('Invalid DOCX file: expected ZIP/OOXML container signature');
      }
      return {
        safeFilename,
        extension: '.docx',
        detectedMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        fileType: FileType.DOCUMENT,
      };
    }

    if (extension === '.xlsx' || declaredMime.includes('spreadsheetml')) {
      if (!this.isZip(buffer)) {
        throw new BadRequestException('Invalid XLSX file: expected ZIP/OOXML container signature');
      }
      return {
        safeFilename,
        extension: '.xlsx',
        detectedMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        fileType: FileType.SPREADSHEET,
      };
    }

    // 4. Reject unknown raw binaries masquerading as text
    if (!this.looksLikeUtf8Text(buffer)) {
      throw new BadRequestException(
        `Unsupported binary file format (${declaredMime || extension || 'unknown'})`,
      );
    }

    if (extension === '.csv' || extension === '.tsv' || declaredMime === 'text/csv') {
      return {
        safeFilename,
        extension: extension || '.csv',
        detectedMime: extension === '.tsv' ? 'text/tab-separated-values' : 'text/csv',
        fileType: FileType.SPREADSHEET,
      };
    }

    if (CODE_EXTENSIONS.has(extension)) {
      return {
        safeFilename,
        extension,
        detectedMime: declaredMime || 'text/plain',
        fileType: FileType.CODE,
      };
    }

    if (extension === '.json' || declaredMime === 'application/json') {
      return {
        safeFilename,
        extension: '.json',
        detectedMime: 'application/json',
        fileType: FileType.DOCUMENT,
      };
    }

    return {
      safeFilename,
      extension: extension || '.txt',
      detectedMime: extension === '.md' ? 'text/markdown' : declaredMime || 'text/plain',
      fileType: FileType.DOCUMENT,
    };
  }

  extract(buffer: Buffer, info: ValidatedFileInfo): DocumentExtractionResult {
    if (info.fileType === FileType.IMAGE) {
      const dims = this.extractImageDimensions(buffer, info.detectedMime);
      const summary = [
        `Image File: ${info.safeFilename}`,
        `Format: ${info.detectedMime}`,
        dims ? `Dimensions: ${dims.width}x${dims.height}px` : 'Dimensions: unknown',
        `Size: ${buffer.length} bytes`,
      ].join('\n');
      return {
        extractedText: summary,
        pageCount: 1,
        extractionStatus: 'metadata_only',
        extractionNote:
          'Image pixel metadata extracted cleanly; optical visual captioning requires a configured multimodal vision provider.',
        imageWidth: dims?.width,
        imageHeight: dims?.height,
        wordCount: summary.split(/\s+/).length,
        charCount: summary.length,
        chunks: this.chunkText(summary, info.safeFilename, { defaultSection: 'Image Metadata' }),
      };
    }

    if (info.extension === '.pdf') {
      return this.extractPdf(buffer, info.safeFilename);
    }

    if (info.extension === '.docx') {
      return this.extractDocx(buffer, info.safeFilename);
    }

    if (info.extension === '.xlsx') {
      return this.extractXlsx(buffer, info.safeFilename);
    }

    const rawText = buffer.toString('utf8').replace(/\0/g, '').replace(/\r\n/g, '\n');
    let normalizedText = rawText.trim();
    if (info.extension === '.json') {
      try {
        normalizedText = JSON.stringify(JSON.parse(rawText), null, 2);
      } catch {
        // Preserve raw text if malformed JSON
      }
    } else if (info.extension === '.csv' || info.extension === '.tsv') {
      normalizedText = this.formatCsvRows(rawText, info.extension === '.tsv' ? '\t' : ',');
    }

    const bounded = normalizedText.slice(0, 400_000);
    const chunks = this.chunkText(bounded, info.safeFilename);
    return {
      extractedText: bounded,
      pageCount: Math.max(1, Math.ceil(bounded.length / 3000)),
      extractionStatus: bounded.length > 0 ? 'extracted' : 'partial',
      wordCount: bounded ? bounded.split(/\s+/).filter(Boolean).length : 0,
      charCount: bounded.length,
      chunks,
    };
  }

  chunkText(
    text: string,
    filename: string,
    opts?: { maxChars?: number; overlapChars?: number; defaultSection?: string },
  ): DocumentChunkItem[] {
    const clean = text.trim();
    if (!clean) return [];

    const maxChars = Math.min(Math.max(300, opts?.maxChars ?? 1000), 2500);
    const overlapChars = Math.min(Math.max(0, opts?.overlapChars ?? 160), Math.floor(maxChars / 2));

    const blocks = clean.split(/\n{2,}/);
    const chunks: DocumentChunkItem[] = [];
    let currentSection = opts?.defaultSection ?? filename;
    let currentPage: number | undefined;
    let cursorOffset = 0;

    let bufferText = '';
    let bufferStart = 0;

    const flush = () => {
      const trimmed = bufferText.trim();
      if (!trimmed) return;
      chunks.push({
        chunkIndex: chunks.length,
        content: trimmed,
        sectionTitle: currentSection,
        pageNumber: currentPage,
        charStart: bufferStart,
        charEnd: bufferStart + trimmed.length,
        estTokens: Math.max(1, Math.ceil(trimmed.length / 4)),
      });
    };

    for (const rawBlock of blocks) {
      const block = rawBlock.trim();
      if (!block) {
        cursorOffset += rawBlock.length + 2;
        continue;
      }

      const pageMatch = block.match(/^\[Page\s+(\d+)\]/i);
      if (pageMatch) {
        currentPage = Number(pageMatch[1]);
      }
      const headingMatch = block.match(/^(?:#{1,3}\s+|\[Sheet:\s*([^\]]+)\]|Section:\s*)(.+)/m);
      if (headingMatch) {
        currentSection = (headingMatch[1] || headingMatch[2] || currentSection).trim().slice(0, 80);
      }

      // Split oversized single paragraphs gracefully
      if (block.length > maxChars) {
        if (bufferText) {
          flush();
          bufferText = '';
        }
        let pos = 0;
        while (pos < block.length) {
          const slice = block.slice(pos, pos + maxChars).trim();
          if (slice) {
            chunks.push({
              chunkIndex: chunks.length,
              content: slice,
              sectionTitle: currentSection,
              pageNumber: currentPage,
              charStart: cursorOffset + pos,
              charEnd: cursorOffset + pos + slice.length,
              estTokens: Math.max(1, Math.ceil(slice.length / 4)),
            });
          }
          if (pos + maxChars >= block.length) break;
          pos += maxChars - overlapChars;
        }
        cursorOffset += rawBlock.length + 2;
        continue;
      }

      if (!bufferText) {
        bufferStart = cursorOffset;
        bufferText = block;
      } else if (bufferText.length + block.length + 2 <= maxChars) {
        bufferText += `\n\n${block}`;
      } else {
        flush();
        const tail = overlapChars > 0 ? bufferText.slice(-overlapChars).trim() : '';
        bufferStart = cursorOffset;
        bufferText = tail ? `${tail}\n\n${block}` : block;
      }

      cursorOffset += rawBlock.length + 2;
    }

    flush();
    return chunks;
  }

  // ═══════════════════════════════════════════════════════════
  //  FORMAT EXTRACTORS (PDF, DOCX, XLSX, CSV, IMAGE)
  // ═══════════════════════════════════════════════════════════

  private extractPdf(buffer: Buffer, filename: string): DocumentExtractionResult {
    const latin = buffer.toString('latin1');
    const isEncrypted = /\/Encrypt\b/.test(latin);
    const pageMatches = latin.match(/\/Type\s*\/Page\b(?!s)/g);
    const pageCount = Math.max(1, pageMatches?.length ?? 1);

    const extractedSegments: string[] = [];

    // Extract text from compressed /FlateDecode streams + uncompressed text operators
    const streamRegex = /stream\r?\n([\s\S]*?)endstream/g;
    let match: RegExpExecArray | null;
    while ((match = streamRegex.exec(latin)) !== null && extractedSegments.length < 4000) {
      const rawStream = Buffer.from(match[1], 'latin1');
      let decoded = match[1];
      if (!isEncrypted) {
        try {
          decoded = zlib.inflateSync(rawStream).toString('latin1');
        } catch {
          try {
            decoded = zlib.inflateRawSync(rawStream).toString('latin1');
          } catch {
            // Leave uncompressed PDF stream text as-is
          }
        }
      }

      const textOps = this.extractPdfTextOperators(decoded);
      if (textOps) {
        extractedSegments.push(textOps);
      }
    }

    const joined = extractedSegments.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 400_000);
    if (!joined) {
      const reason = isEncrypted
        ? 'PDF is encrypted and cannot have text streams extracted without decryption credentials.'
        : 'No selectable text operators found in PDF streams; file appears scanned/image-only and requires OCR.';
      return {
        extractedText: '',
        pageCount,
        extractionStatus: 'ocr_required',
        extractionNote: reason,
        wordCount: 0,
        charCount: 0,
        chunks: [],
      };
    }

    const chunks = this.chunkText(joined, filename);
    return {
      extractedText: joined,
      pageCount,
      extractionStatus: 'extracted',
      wordCount: joined.split(/\s+/).filter(Boolean).length,
      charCount: joined.length,
      chunks,
    };
  }

  private extractPdfTextOperators(content: string): string {
    const pieces: string[] = [];
    const literalRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|'|")/g;
    let m: RegExpExecArray | null;
    while ((m = literalRegex.exec(content)) !== null) {
      pieces.push(this.unescapePdfString(m[1]));
    }

    const tjArrayRegex = /\[([^\]]+)\]\s*TJ/g;
    while ((m = tjArrayRegex.exec(content)) !== null) {
      const inner = m[1];
      const strRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
      let s: RegExpExecArray | null;
      const line: string[] = [];
      while ((s = strRe.exec(inner)) !== null) {
        line.push(this.unescapePdfString(s[1]));
      }
      if (line.length > 0) pieces.push(line.join(''));
    }

    return pieces.join(' ').replace(/\s+/g, ' ').trim();
  }

  private unescapePdfString(val: string): string {
    return val
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\')
      .replace(/[^\x20-\x7E\n\r\t]/g, ' ');
  }

  private extractDocx(buffer: Buffer, filename: string): DocumentExtractionResult {
    const entries = this.readZipEntries(buffer);
    const xmlTargets = Array.from(entries.keys())
      .filter((name) => /^word\/(document|header\d+|footer\d+)\.xml$/i.test(name))
      .sort((a, b) => (a === 'word/document.xml' ? -1 : b === 'word/document.xml' ? 1 : a.localeCompare(b)));

    if (xmlTargets.length === 0) {
      throw new BadRequestException('Invalid DOCX archive: missing word/document.xml');
    }

    const sections: string[] = [];
    for (const target of xmlTargets) {
      const xml = entries.get(target)?.toString('utf8') ?? '';
      const parsed = xml
        .replace(/<\/w:p>/g, '\n\n')
        .replace(/<\/w:tr>/g, '\n')
        .replace(/<\/w:tc>/g, ' | ')
        .replace(/<w:tab[^>]*\/>/g, '\t')
        .replace(/<[^>]+>/g, '')
        .trim();
      const decoded = this.decodeXmlEntities(parsed).replace(/\n{3,}/g, '\n\n').trim();
      if (decoded) sections.push(decoded);
    }

    const text = sections.join('\n\n').slice(0, 400_000);
    const chunks = this.chunkText(text, filename);
    return {
      extractedText: text,
      pageCount: Math.max(1, Math.ceil(text.length / 2800)),
      extractionStatus: text.length > 0 ? 'extracted' : 'partial',
      wordCount: text ? text.split(/\s+/).filter(Boolean).length : 0,
      charCount: text.length,
      chunks,
    };
  }

  private extractXlsx(buffer: Buffer, filename: string): DocumentExtractionResult {
    const entries = this.readZipEntries(buffer);
    const sharedStringsXml = entries.get('xl/sharedStrings.xml')?.toString('utf8') ?? '';
    const sharedStrings: string[] = [];
    const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let match: RegExpExecArray | null;
    while ((match = siRe.exec(sharedStringsXml)) !== null) {
      const text = this.decodeXmlEntities(match[1].replace(/<[^>]+>/g, '')).trim();
      sharedStrings.push(text);
    }

    const sheetNames = Array.from(entries.keys())
      .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(n))
      .sort();

    if (sheetNames.length === 0) {
      throw new BadRequestException('Invalid XLSX archive: missing worksheet XML');
    }

    const sheetBlocks: string[] = [];
    for (const sheet of sheetNames) {
      const xml = entries.get(sheet)?.toString('utf8') ?? '';
      const rows: string[] = [`[Sheet: ${sheet.replace('xl/worksheets/', '')}]`];
      const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
      let r: RegExpExecArray | null;
      let rowNum = 0;
      while ((r = rowRe.exec(xml)) !== null && rowNum < 2000) {
        rowNum++;
        const cells: string[] = [];
        const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
        let c: RegExpExecArray | null;
        while ((c = cellRe.exec(r[1])) !== null) {
          const attrs = c[1];
          const inner = c[2];
          const isShared = /\bt="s"/.test(attrs);
          const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/) || inner.match(/<t[^>]*>([\s\S]*?)<\/t>/);
          if (!vMatch) continue;
          const rawVal = vMatch[1].trim();
          const val = isShared ? (sharedStrings[Number(rawVal)] ?? rawVal) : this.decodeXmlEntities(rawVal);
          cells.push(val);
        }
        if (cells.length > 0) {
          rows.push(`Row ${rowNum}: ${cells.join(' | ')}`);
        }
      }
      sheetBlocks.push(rows.join('\n'));
    }

    const text = sheetBlocks.join('\n\n').slice(0, 400_000);
    return {
      extractedText: text,
      pageCount: sheetNames.length,
      extractionStatus: text.length > 0 ? 'extracted' : 'partial',
      wordCount: text ? text.split(/\s+/).filter(Boolean).length : 0,
      charCount: text.length,
      chunks: this.chunkText(text, filename),
    };
  }

  private formatCsvRows(raw: string, delimiter: string): string {
    const lines = raw.split('\n').filter((l) => l.trim().length > 0);
    if (lines.length === 0) return '';
    const headers = lines[0].split(delimiter).map((h) => h.trim().replace(/^"|"$/g, ''));
    const out: string[] = [`Headers: ${headers.join(' | ')}`];
    for (let i = 1; i < Math.min(lines.length, 3000); i++) {
      const cols = lines[i].split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));
      const paired = cols.map((val, idx) => `${headers[idx] ?? `col${idx + 1}`}=${val}`);
      out.push(`Row ${i}: ${paired.join('; ')}`);
    }
    return out.join('\n');
  }

  private readZipEntries(buffer: Buffer): Map<string, Buffer> {
    const entries = new Map<string, Buffer>();
    const MAX_ENTRIES = 500;
    const MAX_TOTAL_DECOMPRESSED = 25 * 1024 * 1024;
    let totalDecompressed = 0;

    // Scan PK\x03\x04 local file headers safely with bounds check
    let offset = 0;
    while (offset + 30 <= buffer.length && entries.size < MAX_ENTRIES) {
      if (buffer.readUInt32LE(offset) !== 0x04034b50) {
        offset++;
        continue;
      }

      const method = buffer.readUInt16LE(offset + 8);
      const flags = buffer.readUInt16LE(offset + 6);
      let compSize = buffer.readUInt32LE(offset + 18);
      const fileNameLen = buffer.readUInt16LE(offset + 26);
      const extraLen = buffer.readUInt16LE(offset + 28);
      const nameStart = offset + 30;
      const dataStart = nameStart + fileNameLen + extraLen;
      if (dataStart > buffer.length) break;

      const filename = buffer.subarray(nameStart, nameStart + fileNameLen).toString('utf8');
      if (filename.includes('..') || filename.startsWith('/')) {
        throw new BadRequestException('Unsafe archive entry path detected');
      }

      // Handle data descriptor (bit 3) when compSize === 0
      if ((flags & 0x08) !== 0 && compSize === 0) {
        const nextSig = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x07, 0x08]), dataStart);
        if (nextSig > dataStart) {
          compSize = nextSig - dataStart;
        }
      }

      const dataEnd = Math.min(buffer.length, dataStart + compSize);
      const payload = buffer.subarray(dataStart, dataEnd);

      try {
        let content: Buffer | null = null;
        if (method === 0) {
          content = Buffer.from(payload);
        } else if (method === 8) {
          content = zlib.inflateRawSync(payload, { maxOutputLength: 10 * 1024 * 1024 });
        }
        if (content) {
          totalDecompressed += content.length;
          if (totalDecompressed > MAX_TOTAL_DECOMPRESSED) {
            throw new BadRequestException('Archive exceeds safe decompressed size limit');
          }
          entries.set(filename, content);
        }
      } catch (err) {
        if (err instanceof BadRequestException) throw err;
        this.logger.debug(`Skipped zip entry ${filename}`);
      }

      offset = Math.max(offset + 30, dataEnd);
    }

    return entries;
  }

  private decodeXmlEntities(text: string): string {
    return text
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)));
  }

  extractImageDimensions(buffer: Buffer, mime: string): { width: number; height: number } | null {
    try {
      if (mime === 'image/png' && buffer.length >= 24) {
        return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
      }
      if (mime === 'image/gif' && buffer.length >= 10) {
        return { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
      }
      if (mime === 'image/jpeg') {
        let i = 2;
        while (i + 9 < buffer.length) {
          if (buffer[i] !== 0xff) {
            i++;
            continue;
          }
          const marker = buffer[i + 1];
          const len = buffer.readUInt16BE(i + 2);
          if (marker >= 0xc0 && marker <= 0xc3) {
            return { height: buffer.readUInt16BE(i + 5), width: buffer.readUInt16BE(i + 7) };
          }
          if (len < 2) break;
          i += 2 + len;
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  private isPng(b: Buffer): boolean {
    return b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }

  private isJpeg(b: Buffer): boolean {
    return b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  }

  private isGif(b: Buffer): boolean {
    const hdr = b.subarray(0, 6).toString('ascii');
    return hdr === 'GIF87a' || hdr === 'GIF89a';
  }

  private isWebp(b: Buffer): boolean {
    return (
      b.length >= 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }

  private isZip(b: Buffer): boolean {
    return b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
  }

  private looksLikeUtf8Text(buffer: Buffer): boolean {
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    let controlCount = 0;
    for (const byte of sample) {
      if (byte === 0) return false;
      if (byte < 0x09 || (byte > 0x0d && byte < 0x20)) controlCount++;
    }
    return controlCount / Math.max(1, sample.length) < 0.05;
  }
}
