import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';
import type { ExportedPngPage, StudioPageItem, WatermarkConfig } from '../types';
import { sanitizeFileName } from './securitySanitizers';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Normalizes text so pdf-lib's StandardFonts (WinAnsi encoding) never fail on smart quotes,
 * dashes, bullets, or unsupported Unicode characters.
 */
function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '?');
}

export function triggerDownload(
  data: Uint8Array | Blob | string,
  fileName: string,
  mimeType = 'application/octet-stream'
): void {
  const blob =
    data instanceof Blob
      ? data
      : typeof data === 'string'
        ? new Blob([data], { type: mimeType })
        : new Blob([new Uint8Array(data)], { type: mimeType });

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = sanitizeFileName(fileName, 'document');
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function renderPdfPageThumbnails(
  pdfBytes: Uint8Array,
  sourceFileName: string,
  sourceKind: 'pdf' | 'image' | 'text',
  thumbnailScale = 0.45
): Promise<StudioPageItem[]> {
  // Always pass a fresh copy because pdf.js transfers the buffer to its worker
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes) });
  const pdf = await loadingTask.promise;
  const items: StudioPageItem[] = [];

  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: thumbnailScale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: ctx,
        viewport,
        canvas,
      }).promise;

      const baseViewport = page.getViewport({ scale: 1 });
      items.push({
        id: uid(),
        sourceFileName: sanitizeFileName(sourceFileName, 'document.pdf'),
        sourceKind,
        pdfBytes,
        pageIndex: i - 1,
        rotation: 0,
        selected: true,
        thumbnailUrl: canvas.toDataURL('image/png'),
        width: Math.round(baseViewport.width),
        height: Math.round(baseViewport.height),
      });
    }
  } finally {
    await loadingTask.destroy();
  }

  return items;
}

export async function getPdfPageCount(pdfBytes: Uint8Array): Promise<number> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes) });
  const pdf = await loadingTask.promise;
  try {
    return pdf.numPages;
  } finally {
    await loadingTask.destroy();
  }
}

async function fileToPngBytesViaCanvas(file: File): Promise<Uint8Array> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unable to decode image "${file.name}".`));
      el.src = bitmapUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to convert image to PNG.'));
      }, 'image/png');
    });

    return new Uint8Array(await pngBlob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export interface ImageToPdfOptions {
  pageSize: 'fit' | 'a4' | 'letter';
  orientation: 'auto' | 'portrait' | 'landscape';
  marginPt: number;
}

export async function buildPdfFromImages(
  files: File[],
  options: ImageToPdfOptions = { pageSize: 'fit', orientation: 'auto', marginPt: 24 }
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();

  for (const file of files) {
    const rawBytes = new Uint8Array(await file.arrayBuffer());
    const lower = file.name.toLowerCase();
    let embeddedImage;

    try {
      if (file.type === 'image/png' || lower.endsWith('.png')) {
        embeddedImage = await pdfDoc.embedPng(rawBytes);
      } else if (
        file.type === 'image/jpeg' ||
        lower.endsWith('.jpg') ||
        lower.endsWith('.jpeg')
      ) {
        embeddedImage = await pdfDoc.embedJpg(rawBytes);
      } else {
        const pngBytes = await fileToPngBytesViaCanvas(file);
        embeddedImage = await pdfDoc.embedPng(pngBytes);
      }
    } catch {
      const pngBytes = await fileToPngBytesViaCanvas(file);
      embeddedImage = await pdfDoc.embedPng(pngBytes);
    }

    const imgW = embeddedImage.width;
    const imgH = embeddedImage.height;

    if (options.pageSize === 'fit') {
      const margin = options.marginPt;
      const page = pdfDoc.addPage([imgW + margin * 2, imgH + margin * 2]);
      page.drawImage(embeddedImage, {
        x: margin,
        y: margin,
        width: imgW,
        height: imgH,
      });
    } else {
      const baseW = options.pageSize === 'a4' ? 595.28 : 612;
      const baseH = options.pageSize === 'a4' ? 841.89 : 792;
      const isLandscape =
        options.orientation === 'landscape' ||
        (options.orientation === 'auto' && imgW > imgH);
      const pageW = isLandscape ? baseH : baseW;
      const pageH = isLandscape ? baseW : baseH;
      const page = pdfDoc.addPage([pageW, pageH]);

      const availW = Math.max(40, pageW - options.marginPt * 2);
      const availH = Math.max(40, pageH - options.marginPt * 2);
      const scale = Math.min(availW / imgW, availH / imgH);
      const drawW = imgW * scale;
      const drawH = imgH * scale;

      page.drawImage(embeddedImage, {
        x: (pageW - drawW) / 2,
        y: (pageH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  return pdfDoc.save();
}

export interface TextToPdfOptions {
  title?: string;
  pageSize: 'a4' | 'letter';
  fontSize: number;
  marginPt: number;
}

export async function buildPdfFromTextOrMarkdown(
  content: string,
  options: TextToPdfOptions = { pageSize: 'a4', fontSize: 11, marginPt: 48 }
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const bodyFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const monoFont = await pdfDoc.embedFont(StandardFonts.Courier);

  const pageW = options.pageSize === 'a4' ? 595.28 : 612;
  const pageH = options.pageSize === 'a4' ? 841.89 : 792;
  const margin = options.marginPt;
  const contentWidth = pageW - margin * 2;

  let page = pdfDoc.addPage([pageW, pageH]);
  let cursorY = pageH - margin;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY - neededHeight < margin + 18) {
      page = pdfDoc.addPage([pageW, pageH]);
      cursorY = pageH - margin;
    }
  };

  const wrapAndDraw = (
    rawText: string,
    font: typeof bodyFont,
    size: number,
    color: ReturnType<typeof rgb>,
    indent = 0,
    lineMultiplier = 1.45
  ) => {
    const clean = sanitizeWinAnsi(rawText);
    const maxW = Math.max(60, contentWidth - indent);
    const lineHeight = size * lineMultiplier;

    if (!clean.trim()) {
      cursorY -= lineHeight * 0.65;
      return;
    }

    const words = clean.split(/\s+/);
    let line = '';

    for (const word of words) {
      const testLine = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(testLine, size) <= maxW) {
        line = testLine;
      } else {
        if (line) {
          ensureSpace(lineHeight);
          page.drawText(line, { x: margin + indent, y: cursorY, size, font, color });
          cursorY -= lineHeight;
        }
        // Handle single very long tokens
        if (font.widthOfTextAtSize(word, size) > maxW) {
          let chunk = '';
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, size) > maxW && chunk) {
              ensureSpace(lineHeight);
              page.drawText(chunk, { x: margin + indent, y: cursorY, size, font, color });
              cursorY -= lineHeight;
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          line = chunk;
        } else {
          line = word;
        }
      }
    }

    if (line) {
      ensureSpace(lineHeight);
      page.drawText(line, { x: margin + indent, y: cursorY, size, font, color });
      cursorY -= lineHeight;
    }
  };

  if (options.title?.trim()) {
    wrapAndDraw(options.title.trim(), boldFont, options.fontSize + 7, rgb(0.06, 0.09, 0.16), 0, 1.3);
    cursorY -= 6;
    page.drawLine({
      start: { x: margin, y: cursorY },
      end: { x: pageW - margin, y: cursorY },
      thickness: 0.75,
      color: rgb(0.8, 0.84, 0.88),
    });
    cursorY -= 16;
  }

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let inCodeBlock = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      cursorY -= 4;
      continue;
    }

    if (inCodeBlock) {
      wrapAndDraw(rawLine || ' ', monoFont, Math.max(9, options.fontSize - 1.5), rgb(0.15, 0.23, 0.33), 12, 1.35);
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      ensureSpace(16);
      cursorY -= 6;
      page.drawLine({
        start: { x: margin, y: cursorY },
        end: { x: pageW - margin, y: cursorY },
        thickness: 0.5,
        color: rgb(0.82, 0.85, 0.9),
      });
      cursorY -= 10;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      cursorY -= 6;
      wrapAndDraw(trimmed.slice(4), boldFont, options.fontSize + 2, rgb(0.08, 0.12, 0.2), 0, 1.35);
      cursorY -= 2;
    } else if (trimmed.startsWith('## ')) {
      cursorY -= 8;
      wrapAndDraw(trimmed.slice(3), boldFont, options.fontSize + 4, rgb(0.06, 0.09, 0.16), 0, 1.35);
      cursorY -= 3;
    } else if (trimmed.startsWith('# ')) {
      cursorY -= 10;
      wrapAndDraw(trimmed.slice(2), boldFont, options.fontSize + 7, rgb(0.04, 0.07, 0.14), 0, 1.3);
      cursorY -= 4;
    } else if (/^[-*+]\s+/.test(trimmed)) {
      const cleanItem = trimmed.replace(/^[-*+]\s+/, '').replace(/\*\*(.*?)\*\*/g, '$1');
      wrapAndDraw(`*  ${cleanItem}`, bodyFont, options.fontSize, rgb(0.12, 0.16, 0.23), 12, 1.42);
    } else if (/^\d+\.\s+/.test(trimmed)) {
      const cleanItem = trimmed.replace(/\*\*(.*?)\*\*/g, '$1');
      wrapAndDraw(cleanItem, bodyFont, options.fontSize, rgb(0.12, 0.16, 0.23), 12, 1.42);
    } else {
      const cleanPara = rawLine
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1');
      wrapAndDraw(cleanPara, bodyFont, options.fontSize, rgb(0.14, 0.18, 0.25), 0, 1.45);
    }
  }

  // Add subtle page numbering footer
  const allPages = pdfDoc.getPages();
  allPages.forEach((p, idx) => {
    const label = `${idx + 1} / ${allPages.length}`;
    const labelW = bodyFont.widthOfTextAtSize(label, 8.5);
    p.drawText(label, {
      x: (pageW - labelW) / 2,
      y: Math.max(18, margin * 0.45),
      size: 8.5,
      font: bodyFont,
      color: rgb(0.45, 0.52, 0.6),
    });
  });

  return pdfDoc.save();
}

export async function ingestFilesToStudioPages(files: File[]): Promise<StudioPageItem[]> {
  const collected: StudioPageItem[] = [];

  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pages = await renderPdfPageThumbnails(bytes, file.name, 'pdf');
      collected.push(...pages);
    } else if (
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp)$/i.test(lower)
    ) {
      const bytes = await buildPdfFromImages([file], {
        pageSize: 'fit',
        orientation: 'auto',
        marginPt: 16,
      });
      const pages = await renderPdfPageThumbnails(bytes, file.name, 'image');
      collected.push(...pages);
    } else if (
      file.type.startsWith('text/') ||
      /\.(md|markdown|txt)$/i.test(lower)
    ) {
      const text = await file.text();
      const bytes = await buildPdfFromTextOrMarkdown(text, {
        title: file.name,
        pageSize: 'a4',
        fontSize: 11,
        marginPt: 48,
      });
      const pages = await renderPdfPageThumbnails(bytes, file.name, 'text');
      collected.push(...pages);
    } else {
      throw new Error(
        `Unsupported file "${file.name}". Drop PDF, PNG, JPG, WEBP, Markdown (.md), or Text (.txt) files.`
      );
    }
  }

  return collected;
}

function getWatermarkRgb(color: WatermarkConfig['color']) {
  switch (color) {
    case 'cyan':
      return rgb(0.02, 0.65, 0.8);
    case 'emerald':
      return rgb(0.06, 0.72, 0.5);
    case 'rose':
      return rgb(0.88, 0.2, 0.35);
    case 'slate':
    default:
      return rgb(0.35, 0.42, 0.52);
  }
}

export async function buildPdfFromStudioPages(
  pages: StudioPageItem[],
  watermark?: WatermarkConfig
): Promise<Uint8Array> {
  if (pages.length === 0) {
    throw new Error('No pages available to export.');
  }

  const outDoc = await PDFDocument.create();
  const docCache = new Map<Uint8Array, PDFDocument>();

  for (const item of pages) {
    let srcDoc = docCache.get(item.pdfBytes);
    if (!srcDoc) {
      srcDoc = await PDFDocument.load(item.pdfBytes, { ignoreEncryption: true });
      docCache.set(item.pdfBytes, srcDoc);
    }
    const [copiedPage] = await outDoc.copyPages(srcDoc, [item.pageIndex]);
    const existingAngle = copiedPage.getRotation().angle;
    const totalAngle = (((existingAngle + item.rotation) % 360) + 360) % 360;
    copiedPage.setRotation(degrees(totalAngle));
    outDoc.addPage(copiedPage);
  }

  if (watermark?.enabled && watermark.text.trim()) {
    const font = await outDoc.embedFont(StandardFonts.HelveticaBold);
    const cleanText = sanitizeWinAnsi(watermark.text.trim());
    const wmColor = getWatermarkRgb(watermark.color);
    const outPages = outDoc.getPages();

    for (const p of outPages) {
      const { width, height } = p.getSize();
      const textWidth = font.widthOfTextAtSize(cleanText, watermark.fontSize);
      const rad = (watermark.angle * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      // Center the rotated text block on the page
      const halfW = textWidth / 2;
      const halfH = watermark.fontSize / 3;
      const x = width / 2 - (halfW * cos - halfH * sin);
      const y = height / 2 - (halfW * sin + halfH * cos);

      p.drawText(cleanText, {
        x,
        y,
        size: watermark.fontSize,
        font,
        color: wmColor,
        opacity: watermark.opacity,
        rotate: degrees(watermark.angle),
      });
    }
  }

  return outDoc.save();
}

export function parsePageRangeGroups(rangeInput: string, totalPages: number): number[][] {
  const trimmed = rangeInput.trim();
  if (!trimmed) {
    throw new Error('Enter a page range such as "1-3, 5".');
  }

  const segments = trimmed
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) {
    throw new Error('Enter at least one valid page number or range.');
  }

  const groups: number[][] = [];

  for (const segment of segments) {
    if (/^\d+$/.test(segment)) {
      const pageNum = Number(segment);
      if (pageNum < 1 || pageNum > totalPages) {
        throw new Error(`Page ${pageNum} is out of bounds (1-${totalPages}).`);
      }
      groups.push([pageNum]);
    } else if (/^\d+\s*-\s*\d+$/.test(segment)) {
      const [startStr, endStr] = segment.split('-').map((x) => x.trim());
      const start = Number(startStr);
      const end = Number(endStr);
      if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
        throw new Error(`Range "${segment}" exceeds document pages (1-${totalPages}).`);
      }
      const group: number[] = [];
      if (start <= end) {
        for (let p = start; p <= end; p++) group.push(p);
      } else {
        for (let p = start; p >= end; p--) group.push(p);
      }
      groups.push(group);
    } else {
      throw new Error(`Invalid range token "${segment}". Use formats like "1-3, 5".`);
    }
  }

  return groups;
}

export async function splitPagesCombined(
  pages: StudioPageItem[],
  rangeInput: string,
  watermark?: WatermarkConfig
): Promise<Uint8Array> {
  const groups = parsePageRangeGroups(rangeInput, pages.length);
  const selectedPages = groups.flat().map((oneBased) => pages[oneBased - 1]);
  return buildPdfFromStudioPages(selectedPages, watermark);
}

export async function splitPagesToZip(
  pages: StudioPageItem[],
  rangeInput: string,
  watermark?: WatermarkConfig
): Promise<Blob> {
  const groups = parsePageRangeGroups(rangeInput, pages.length);
  const zip = new JSZip();

  for (let idx = 0; idx < groups.length; idx++) {
    const group = groups[idx];
    const subset = group.map((oneBased) => pages[oneBased - 1]);
    const pdfBytes = await buildPdfFromStudioPages(subset, watermark);
    const label =
      group.length === 1
        ? `page-${group[0]}.pdf`
        : `pages-${group[0]}-to-${group[group.length - 1]}.pdf`;
    zip.file(`${String(idx + 1).padStart(2, '0')}_${label}`, pdfBytes);
  }

  return zip.generateAsync({ type: 'blob' });
}

export async function exportPdfBytesToPngs(
  pdfBytes: Uint8Array,
  baseName = 'document',
  scale = 2
): Promise<ExportedPngPage[]> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes) });
  const pdf = await loadingTask.promise;
  const results: ExportedPngPage[] = [];
  const safeBase = baseName.replace(/\.pdf$/i, '') || 'document';

  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: ctx,
        viewport,
        canvas,
      }).promise;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => {
          if (b) resolve(b);
          else reject(new Error(`Failed to encode page ${i} as PNG.`));
        }, 'image/png');
      });

      results.push({
        pageNumber: i,
        fileName: `${safeBase}-page-${String(i).padStart(2, '0')}.png`,
        dataUrl: canvas.toDataURL('image/png'),
        blob,
        width: canvas.width,
        height: canvas.height,
      });
    }
  } finally {
    await loadingTask.destroy();
  }

  return results;
}

export async function downloadPngsZip(
  pngs: ExportedPngPage[],
  zipFileName = 'exported-pages.zip'
): Promise<void> {
  const zip = new JSZip();
  for (const item of pngs) {
    zip.file(item.fileName, item.blob);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(zipBlob, zipFileName, 'application/zip');
}
