import { createWorker, type Worker as TesseractWorker } from 'tesseract.js';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import type { OcrPageResult, OcrWordBox } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

let cachedWorker: TesseractWorker | null = null;
let cachedLang = 'eng';

function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

export async function getOrCreateOcrWorker(
  lang: string,
  onStatus?: (status: string, progress: number) => void
): Promise<TesseractWorker> {
  if (cachedWorker && cachedLang === lang) {
    return cachedWorker;
  }

  if (cachedWorker) {
    await cachedWorker.terminate().catch(() => {});
    cachedWorker = null;
  }

  cachedLang = lang;
  cachedWorker = await createWorker(lang, 1, {
    logger: (m) => {
      if (onStatus && typeof m.progress === 'number') {
        onStatus(m.status || 'Recognizing', m.progress);
      }
    },
  });

  return cachedWorker;
}

async function fileImageToCanvas(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unable to load image "${file.name}".`));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface OcrProgressUpdate {
  currentPage: number;
  totalPages: number;
  status: string;
  pageProgress: number;
}

export async function runClientOcrOnFiles(
  files: File[],
  lang: string,
  onProgress: (update: OcrProgressUpdate) => void
): Promise<OcrPageResult[]> {
  // First build a flat queue of canvases (each PDF page or image becomes 1 item)
  const queue: Array<{ pageNumber: number; canvas: HTMLCanvasElement }> = [];
  let runningPage = 1;

  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const loadingTask = pdfjsLib.getDocument({ data: bytes });
      const pdf = await loadingTask.promise;
      try {
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const vp = page.getViewport({ scale: 2.0 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(vp.width));
          canvas.height = Math.max(1, Math.floor(vp.height));
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
          queue.push({ pageNumber: runningPage++, canvas });
        }
      } finally {
        await loadingTask.destroy();
      }
    } else if (
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|bmp)$/i.test(lower)
    ) {
      const canvas = await fileImageToCanvas(file);
      queue.push({ pageNumber: runningPage++, canvas });
    } else {
      throw new Error(`Unsupported OCR input "${file.name}". Use PDF, PNG, JPG, or WEBP.`);
    }
  }

  if (queue.length === 0) {
    throw new Error('No pages found to run OCR.');
  }

  let activeIdx = 0;
  const totalPages = queue.length;

  onProgress({
    currentPage: 1,
    totalPages,
    status: 'Initializing Tesseract Web Worker...',
    pageProgress: 0.05,
  });

  const worker = await getOrCreateOcrWorker(lang, (status, prog) => {
    onProgress({
      currentPage: Math.min(totalPages, activeIdx + 1),
      totalPages,
      status,
      pageProgress: prog,
    });
  });

  const results: OcrPageResult[] = [];

  for (let i = 0; i < queue.length; i++) {
    activeIdx = i;
    const item = queue[i];
    onProgress({
      currentPage: i + 1,
      totalPages,
      status: `Recognizing text on Page ${i + 1} of ${totalPages}...`,
      pageProgress: 0,
    });

    const rec = await worker.recognize(item.canvas, undefined, {
      text: true,
      blocks: true,
    });

    const words: OcrWordBox[] = [];
    for (const block of rec.data.blocks || []) {
      for (const para of block.paragraphs || []) {
        for (const line of para.lines || []) {
          for (const w of line.words || []) {
            if (w.text && w.text.trim()) {
              words.push({
                text: w.text,
                x0: w.bbox.x0,
                y0: w.bbox.y0,
                x1: w.bbox.x1,
                y1: w.bbox.y1,
              });
            }
          }
        }
      }
    }

    results.push({
      pageNumber: item.pageNumber,
      imageDataUrl: item.canvas.toDataURL('image/jpeg', 0.88),
      width: item.canvas.width,
      height: item.canvas.height,
      text: (rec.data.text || '').trim(),
      confidence: Math.round(rec.data.confidence || 0),
      words,
    });
  }

  return results;
}

/**
 * Builds a multi-page Searchable PDF by placing each scanned page image and overlaying
 * invisible selectable OCR words at their exact bounding-box coordinates.
 */
export async function buildSearchablePdfFromOcr(
  pages: OcrPageResult[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (const p of pages) {
    const res = await fetch(p.imageDataUrl);
    const imgBytes = new Uint8Array(await res.arrayBuffer());
    const embedded = await pdfDoc.embedJpg(imgBytes);

    // Scale down to standard ~72 DPI equivalent points while preserving aspect ratio
    const scaleFactor = Math.min(1, 792 / Math.max(p.width, p.height));
    const pageW = p.width * scaleFactor;
    const pageH = p.height * scaleFactor;
    const page = pdfDoc.addPage([pageW, pageH]);

    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
    });

    for (const w of p.words) {
      const cleanWord = sanitizeWinAnsi(w.text).trim();
      if (!cleanWord) continue;
      const boxH = Math.max(6, (w.y1 - w.y0) * scaleFactor);
      const fontSize = Math.max(5, Math.min(36, boxH * 0.85));
      const x = w.x0 * scaleFactor;
      const y = pageH - w.y1 * scaleFactor;

      page.drawText(cleanWord, {
        x,
        y,
        size: fontSize,
        font,
        opacity: 0,
      });
    }
  }

  return pdfDoc.save();
}
