import JSZip from 'jszip';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import type {
  ExecutiveSummaryResult,
  PipelineStep,
  PipelineStepType,
  StudyDeckRecord,
  TablesExtractionResult,
  WorkflowPipeline,
} from '../types';
import { buildPdfFromImages, buildPdfFromTextOrMarkdown } from './pdfClient';
import { buildStyledTablePdfFromSheet, parseDocxToHtmlAndText, parseSpreadsheetFile } from './officeConvert';
import { buildSearchablePdfFromOcr, runClientOcrOnFiles } from './ocrEngine';
import {
  compressPdfBytes,
  encryptFileWithPassword,
  flattenRedactedPdf,
  stripAllPdfMetadata,
} from './cryptoVault';
import { arrayBufferToBase64 } from './fileHelpers';
import { getAiRequestHeaders } from './customAiKey';
import { sanitizeFileName, sanitizeRelativeZipPath } from './securitySanitizers';
import { saveStudyDeck } from './studyDeckDb';
import * as XLSX from 'xlsx';

const PIPELINES_STORAGE_KEY = 'nexus_workflow_pipelines_v1';

export interface PipelineStepCatalogMeta {
  type: PipelineStepType;
  label: string;
  stage: 'Stage 1' | 'Stage 2' | 'Stage 3';
  description: string;
  requiresOnline?: boolean;
}

export const PIPELINE_STEP_CATALOG: PipelineStepCatalogMeta[] = [
  {
    type: 'normalize-pdf',
    label: 'Convert Images / Office / MD → PDF',
    stage: 'Stage 1',
    description: 'Normalize PNG/JPG/WEBP, DOCX, XLSX, CSV, MD, or TXT files into PDF.',
  },
  {
    type: 'ocr-scan',
    label: 'OCR Scan → Searchable PDF & TXT',
    stage: 'Stage 1',
    description: 'Run local Tesseract OCR on scans or images to embed selectable text.',
  },
  {
    type: 'scrub-metadata',
    label: 'Scrub Metadata & XMP Tags',
    stage: 'Stage 2',
    description: 'Strip Author, Creator, Producer, Dates, and hidden XMP streams.',
  },
  {
    type: 'add-watermark',
    label: 'Add Watermark & Page Numbers',
    stage: 'Stage 1',
    description: 'Stamp diagonal watermark text and optional Page X of Y footers.',
  },
  {
    type: 'compress-pdf',
    label: 'Compress & Optimize PDF',
    stage: 'Stage 1',
    description: 'Optimize embedded pages with Low, Balanced, or High compression.',
  },
  {
    type: 'flatten-redact-prep',
    label: 'Flatten PDF Pages (Redact Prep)',
    stage: 'Stage 2',
    description: 'Rasterize vector/text layers into flat images so hidden layers cannot leak.',
  },
  {
    type: 'ai-summary',
    label: 'AI Executive Summary & Risk Brief',
    stage: 'Stage 3',
    description: 'Generate a cited Gemini summary & risk report (.md + .json) per file.',
    requiresOnline: true,
  },
  {
    type: 'ai-tables-xlsx',
    label: 'AI Table & Invoice X-Ray (.xlsx)',
    stage: 'Stage 3',
    description: 'Extract tables & line items via Gemini directly into an Excel .xlsx workbook.',
    requiresOnline: true,
  },
  {
    type: 'ai-flashcards',
    label: 'AI Study Flashcards Deck',
    stage: 'Stage 3',
    description: 'Generate active-recall flashcards via Gemini, save to Study Lab & export .json.',
    requiresOnline: true,
  },
  {
    type: 'encrypt-vault',
    label: 'Encrypt Output (.vault AES-256)',
    stage: 'Stage 2',
    description: 'Seal the processed PDF with Web Crypto AES-256-GCM passphrase encryption.',
  },
];

export const STARTER_PIPELINES: WorkflowPipeline[] = [
  {
    id: 'starter-clean-email',
    name: 'Clean & Compress for Email',
    description:
      'Normalize inputs to PDF, strip author/XMP metadata, and compress pages cleanly for email attachment.',
    isStarter: true,
    createdAt: 1700000000001,
    updatedAt: 1700000000001,
    steps: [
      { id: 'st-1a', type: 'normalize-pdf', config: {} },
      { id: 'st-1b', type: 'scrub-metadata', config: {} },
      {
        id: 'st-1c',
        type: 'compress-pdf',
        config: { compressionPreset: 'balanced' },
      },
    ],
  },
  {
    id: 'starter-contract-risk',
    name: 'Contract Risk & Redact Prep',
    description:
      'Scrub metadata, generate an AI risk & citation brief, stamp CONFIDENTIAL watermark, and flatten PDF layers.',
    isStarter: true,
    createdAt: 1700000000002,
    updatedAt: 1700000000002,
    steps: [
      { id: 'st-2a', type: 'scrub-metadata', config: {} },
      { id: 'st-2b', type: 'ai-summary', config: {} },
      {
        id: 'st-2c',
        type: 'add-watermark',
        config: {
          watermarkText: 'CONFIDENTIAL',
          watermarkOpacity: 0.22,
          watermarkColor: 'rose',
          addPageNumbers: true,
        },
      },
      { id: 'st-2d', type: 'flatten-redact-prep', config: {} },
    ],
  },
  {
    id: 'starter-textbook-flashcards',
    name: 'Textbook to Study Flashcards',
    description:
      'Run local OCR if scanned, generate a 12-card active-recall deck saved to Study Lab, and compress output.',
    isStarter: true,
    createdAt: 1700000000003,
    updatedAt: 1700000000003,
    steps: [
      { id: 'st-3a', type: 'ocr-scan', config: { ocrLang: 'eng' } },
      { id: 'st-3b', type: 'ai-flashcards', config: { flashcardCount: 12 } },
      { id: 'st-3c', type: 'compress-pdf', config: { compressionPreset: 'balanced' } },
    ],
  },
];

export function loadSavedPipelines(): WorkflowPipeline[] {
  try {
    const raw = localStorage.getItem(PIPELINES_STORAGE_KEY);
    if (!raw) return STARTER_PIPELINES;
    const parsed = JSON.parse(raw) as WorkflowPipeline[];
    if (!Array.isArray(parsed) || parsed.length === 0) return STARTER_PIPELINES;
    // Ensure starter presets remain accessible if deleted? Respect user edits, only fallback if empty.
    return parsed;
  } catch {
    return STARTER_PIPELINES;
  }
}

export function persistSavedPipelines(pipelines: WorkflowPipeline[]): void {
  localStorage.setItem(PIPELINES_STORAGE_KEY, JSON.stringify(pipelines));
}

function stripExt(name: string): string {
  const safe = sanitizeFileName(name, 'document');
  return safe.replace(/\.[^.]+$/, '') || 'document';
}

function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '?');
}

async function applyWatermarkAndNumbers(
  pdfBytes: Uint8Array,
  text: string,
  opacity: number,
  color: 'cyan' | 'emerald' | 'slate' | 'rose',
  addPageNumbers: boolean
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);
  const bodyFont = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();

  const wmColor =
    color === 'cyan'
      ? rgb(0.02, 0.65, 0.8)
      : color === 'emerald'
        ? rgb(0.06, 0.72, 0.5)
        : color === 'rose'
          ? rgb(0.88, 0.2, 0.35)
          : rgb(0.35, 0.42, 0.52);

  const cleanText = sanitizeWinAnsi(text.trim() || 'CONFIDENTIAL');
  const fontSize = 42;
  const angle = -35;
  const rad = (angle * Math.PI) / 180;

  pages.forEach((p, idx) => {
    const { width, height } = p.getSize();
    const textW = boldFont.widthOfTextAtSize(cleanText, fontSize);
    const halfW = textW / 2;
    const halfH = fontSize / 3;
    const x = width / 2 - (halfW * Math.cos(rad) - halfH * Math.sin(rad));
    const y = height / 2 - (halfW * Math.sin(rad) + halfH * Math.cos(rad));

    p.drawText(cleanText, {
      x,
      y,
      size: fontSize,
      font: boldFont,
      color: wmColor,
      opacity: Math.max(0.05, Math.min(0.85, opacity)),
      rotate: degrees(angle),
    });

    if (addPageNumbers) {
      const label = `Page ${idx + 1} of ${pages.length}`;
      const lw = bodyFont.widthOfTextAtSize(label, 9);
      p.drawText(label, {
        x: (width - lw) / 2,
        y: 16,
        size: 9,
        font: bodyFont,
        color: rgb(0.4, 0.48, 0.58),
      });
    }
  });

  return doc.save();
}

async function convertAnyFileToPdfBytes(file: File): Promise<Uint8Array> {
  const lower = file.name.toLowerCase();
  if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
    return new Uint8Array(await file.arrayBuffer());
  }
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lower)) {
    return buildPdfFromImages([file], { pageSize: 'a4', orientation: 'auto', marginPt: 20 });
  }
  if (lower.endsWith('.docx')) {
    const parsed = await parseDocxToHtmlAndText(file);
    return buildPdfFromTextOrMarkdown(parsed.markdownText, {
      title: stripExt(file.name),
      pageSize: 'a4',
      fontSize: 11,
      marginPt: 48,
    });
  }
  if (/\.(xlsx|xls|csv)$/i.test(lower)) {
    const parsed = await parseSpreadsheetFile(file);
    const firstSheet = parsed.sheetNames[0] || 'Sheet1';
    const rows = parsed.sheets[firstSheet] || [];
    return buildStyledTablePdfFromSheet(rows, firstSheet, stripExt(file.name), 'landscape');
  }
  const text = await file.text();
  return buildPdfFromTextOrMarkdown(text, {
    title: stripExt(file.name),
    pageSize: 'a4',
    fontSize: 11,
    marginPt: 48,
  });
}

export interface PipelineFileArtifact {
  name: string;
  data: Uint8Array | string;
}

export async function runPipelineOnSingleFile(
  file: File,
  steps: PipelineStep[],
  onStepUpdate: (stepIndex: number, message: string) => void
): Promise<PipelineFileArtifact[]> {
  const baseName = stripExt(file.name);
  let currentPdfBytes: Uint8Array | null =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
      ? new Uint8Array(await file.arrayBuffer())
      : null;
  let currentOutputName = `${baseName}.pdf`;
  let currentMime = file.type || 'application/pdf';
  const sidecarArtifacts: PipelineFileArtifact[] = [];
  let encryptedArtifact: PipelineFileArtifact | null = null;

  const ensurePdf = async (): Promise<Uint8Array> => {
    if (!currentPdfBytes) {
      currentPdfBytes = await convertAnyFileToPdfBytes(file);
      currentMime = 'application/pdf';
    }
    return currentPdfBytes;
  };

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const meta = PIPELINE_STEP_CATALOG.find((m) => m.type === step.type);
    onStepUpdate(i, `Running ${meta?.label ?? step.type}...`);

    switch (step.type) {
      case 'normalize-pdf': {
        currentPdfBytes = await convertAnyFileToPdfBytes(file);
        currentMime = 'application/pdf';
        break;
      }
      case 'ocr-scan': {
        const lang = step.config.ocrLang || 'eng';
        const inputFile = currentPdfBytes
          ? new File([new Uint8Array(currentPdfBytes)], `${baseName}.pdf`, {
              type: 'application/pdf',
            })
          : file;
        const ocrPages = await runClientOcrOnFiles([inputFile], lang, () => {});
        currentPdfBytes = await buildSearchablePdfFromOcr(ocrPages);
        currentMime = 'application/pdf';
        const fullText = ocrPages
          .map((p) => `--- Page ${p.pageNumber} ---\n${p.text}`)
          .join('\n\n');
        sidecarArtifacts.push({
          name: `${baseName}_ocr.txt`,
          data: fullText,
        });
        break;
      }
      case 'scrub-metadata': {
        const pdf = await ensurePdf();
        currentPdfBytes = await stripAllPdfMetadata(pdf);
        break;
      }
      case 'add-watermark': {
        const pdf = await ensurePdf();
        currentPdfBytes = await applyWatermarkAndNumbers(
          pdf,
          step.config.watermarkText || 'CONFIDENTIAL',
          step.config.watermarkOpacity ?? 0.25,
          step.config.watermarkColor || 'cyan',
          step.config.addPageNumbers ?? true
        );
        break;
      }
      case 'compress-pdf': {
        const pdf = await ensurePdf();
        const preset = step.config.compressionPreset || 'balanced';
        const quality = preset === 'low' ? 0.45 : preset === 'high' ? 0.85 : 0.68;
        const scale = preset === 'low' ? 1.1 : preset === 'high' ? 1.7 : 1.35;
        const { compressedBytes } = await compressPdfBytes(pdf, quality, scale);
        currentPdfBytes = compressedBytes;
        break;
      }
      case 'flatten-redact-prep': {
        const pdf = await ensurePdf();
        currentPdfBytes = await flattenRedactedPdf(pdf, [], 1.8);
        break;
      }
      case 'ai-summary': {
        if (!navigator.onLine) {
          throw new Error('Offline Mode: reconnect to run AI Executive Summary step.');
        }
        const pdf = await ensurePdf();
        const b64 = arrayBufferToBase64(new Uint8Array(pdf).buffer);
        const res = await fetch('/api/ai/summary', {
          method: 'POST',
          headers: getAiRequestHeaders(),
          body: JSON.stringify({
            documents: [
              { fileName: currentOutputName, mimeType: currentMime || 'application/pdf', data: b64 },
            ],
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'AI Summary step failed.');
        const summary = data as ExecutiveSummaryResult;
        const mdReport = [
          `# ${summary.title}`,
          `**Type:** ${summary.documentType}`,
          '',
          summary.overview,
          '',
          '## Key Metrics',
          ...summary.keyMetrics.map((m) => `- **${m.label}**: ${m.value} (Page ${m.pageNumber})`),
          '',
          '## Key Findings',
          ...summary.keyFindings.map(
            (f) => `### ${f.heading}\n${f.detail} _(Pages: ${f.pageNumbers.join(', ')})_`
          ),
          '',
          '## Action Items',
          ...summary.actionItems.map(
            (a) => `- [${a.priority}] ${a.item} (Pages: ${a.pageNumbers.join(', ')})`
          ),
        ].join('\n');
        sidecarArtifacts.push({ name: `${baseName}_summary.md`, data: mdReport });
        break;
      }
      case 'ai-tables-xlsx': {
        if (!navigator.onLine) {
          throw new Error('Offline Mode: reconnect to run AI Table X-Ray step.');
        }
        const pdf = await ensurePdf();
        const b64 = arrayBufferToBase64(new Uint8Array(pdf).buffer);
        const res = await fetch('/api/ai/tables', {
          method: 'POST',
          headers: getAiRequestHeaders(),
          body: JSON.stringify({
            documents: [
              { fileName: currentOutputName, mimeType: 'application/pdf', data: b64 },
            ],
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'AI Tables step failed.');
        const extracted = data as TablesExtractionResult;
        const wb = XLSX.utils.book_new();
        if (extracted.tables.length === 0) {
          const ws = XLSX.utils.aoa_to_sheet([[extracted.summaryNote || 'No tables found']]);
          XLSX.utils.book_append_sheet(wb, ws, 'Summary');
        } else {
          extracted.tables.forEach((tbl, tIdx) => {
            const aoa = [tbl.headers, ...tbl.rows];
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            const safeSheet = (tbl.tableName || `Table_${tIdx + 1}`)
              .replace(/[\\/?*[\]:]/g, '')
              .slice(0, 28) || `Table_${tIdx + 1}`;
            XLSX.utils.book_append_sheet(wb, ws, safeSheet);
          });
        }
        const xlsxArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
        sidecarArtifacts.push({
          name: `${baseName}_tables.xlsx`,
          data: new Uint8Array(xlsxArray),
        });
        break;
      }
      case 'ai-flashcards': {
        if (!navigator.onLine) {
          throw new Error('Offline Mode: reconnect to run AI Flashcards step.');
        }
        const pdf = await ensurePdf();
        const b64 = arrayBufferToBase64(new Uint8Array(pdf).buffer);
        const count = step.config.flashcardCount ?? 12;
        const res = await fetch('/api/ai/flashcards', {
          method: 'POST',
          headers: getAiRequestHeaders(),
          body: JSON.stringify({
            count,
            documents: [
              { fileName: currentOutputName, mimeType: 'application/pdf', data: b64 },
            ],
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'AI Flashcards step failed.');
        const cards = (Array.isArray(data.flashcards) ? data.flashcards : []).map(
          (c: Record<string, unknown>, cIdx: number) => ({
            id: `card-${Date.now()}-${cIdx}`,
            front: String(c.front || ''),
            back: String(c.back || ''),
            hint: String(c.hint || ''),
            fileName: String(c.fileName || file.name),
            pageReference: Number(c.pageReference) || 1,
            status: 'new' as const,
            reviewCount: 0,
          })
        );
        const deck: StudyDeckRecord = {
          id: `deck-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          title: String(data.topicTitle || baseName),
          sourceName: file.name,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          cards,
        };
        await saveStudyDeck(deck);
        sidecarArtifacts.push({
          name: `${baseName}_flashcards.json`,
          data: JSON.stringify(deck, null, 2),
        });
        break;
      }
      case 'encrypt-vault': {
        const pdf = await ensurePdf();
        const password = (step.config.vaultPassword || '').trim() || 'nexus-batch-2026';
        const vaultBytes = await encryptFileWithPassword(pdf, currentOutputName, password);
        encryptedArtifact = {
          name: `${baseName}.vault`,
          data: vaultBytes,
        };
        break;
      }
    }
  }

  const finalArtifacts: PipelineFileArtifact[] = [];
  if (encryptedArtifact) {
    finalArtifacts.push(encryptedArtifact);
  } else if (currentPdfBytes) {
    finalArtifacts.push({
      name: `${baseName}_processed.pdf`,
      data: currentPdfBytes,
    });
  }
  finalArtifacts.push(...sidecarArtifacts);
  return finalArtifacts;
}

export async function packagePipelineOutputsToZip(
  allArtifacts: Array<{ folder: string; files: PipelineFileArtifact[] }>
): Promise<Blob> {
  const zip = new JSZip();
  for (const item of allArtifacts) {
    const cleanFolder = sanitizeFileName(item.folder, 'file').replace(/\.[^.]+$/, '') || 'file';
    for (const art of item.files) {
      const safeArt = sanitizeFileName(art.name, 'artifact');
      const targetPath = sanitizeRelativeZipPath(
        allArtifacts.length > 1 ? `${cleanFolder}/${safeArt}` : safeArt
      );
      zip.file(targetPath, art.data);
    }
  }
  return zip.generateAsync({ type: 'blob' });
}
