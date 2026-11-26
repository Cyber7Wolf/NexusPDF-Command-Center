import fontkit from '@pdf-lib/fontkit';
import JSZip from 'jszip';
import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFRadioGroup,
  PDFTextField,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import QRCode from 'qrcode';
import type {
  BatchWatermarkConfig,
  CropFrameRatio,
  ExportBundleMode,
  ExtractedPdfTextBlock,
  HeaderFooterBatesConfig,
  MarginConfig,
  PageEnhancementConfig,
  PdfFontFamily,
  StudioFormField,
  StudioOverlay,
  TextAlignMode,
} from '../types/pdfEditor';
import { buildSearchablePdfFromOcr, runClientOcrOnFiles } from './ocrEngine';
import { parsePageRangeGroups, triggerDownload } from './pdfClient';
import { isSafeRasterDataUrl, sanitizeFileName } from './securitySanitizers';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function hexToRgb(hex: string): ReturnType<typeof rgb> {
  const clean = (hex || '#0f172a').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return rgb(0.06, 0.09, 0.16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return rgb(r, g, b);
}

export function isWinAnsiSafe(text: string): boolean {
  const normalized = text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ');
  return !/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/.test(normalized);
}

export function normalizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '?');
}

function detectFontMeta(fontName: string): {
  family: PdfFontFamily;
  bold: boolean;
  italic: boolean;
} {
  const lower = (fontName || '').toLowerCase();
  const bold = /bold|black|heavy|semibold|demi/i.test(lower);
  const italic = /italic|oblique|slant/i.test(lower);
  let family: PdfFontFamily = 'Helvetica';
  if (/times|serif|georgia|garamond|cambria|palatino/i.test(lower)) {
    family = 'Times';
  } else if (/courier|mono|consolas|menlo|code/i.test(lower)) {
    family = 'Courier';
  }
  return { family, bold, italic };
}

/**
 * Extracts grouped line/sentence text blocks from a PDF page via pdfjs-dist
 * with normalized bounding boxes (0..1 relative to page viewport).
 */
export async function extractPageTextBlocks(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number
): Promise<ExtractedPdfTextBlock[]> {
  const page = await pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent();
  const styles = (textContent.styles || {}) as Record<
    string,
    { fontFamily?: string; ascent?: number; descent?: number }
  >;

  interface RawRun {
    str: string;
    left: number;
    top: number;
    right: number;
    bottom: number;
    fontSizePt: number;
    fontName: string;
  }

  const runs: RawRun[] = [];
  for (const rawItem of textContent.items) {
    if (!('str' in rawItem) || !rawItem.str || !rawItem.str.trim()) continue;
    const tr = rawItem.transform;
    const tx = tr?.[4] ?? 0;
    const ty = tr?.[5] ?? 0;
    const fontHeight = Math.max(6, Math.hypot(tr?.[2] ?? 0, tr?.[3] ?? 12));
    const itemW = Math.max(4, rawItem.width || fontHeight * rawItem.str.length * 0.5);

    const [x1, y1] = viewport.convertToViewportPoint(tx, ty);
    const [x2, y2] = viewport.convertToViewportPoint(tx + itemW, ty + fontHeight);

    const left = Math.min(x1, x2);
    const right = Math.max(x1, x2);
    const top = Math.min(y1, y2);
    const bottom = Math.max(y1, y2);

    const styleObj = rawItem.fontName ? styles[rawItem.fontName] : undefined;
    runs.push({
      str: rawItem.str,
      left,
      top,
      right,
      bottom,
      fontSizePt: Math.round(fontHeight * 10) / 10,
      fontName: `${rawItem.fontName || ''} ${styleObj?.fontFamily || ''}`,
    });
  }

  // Group runs sharing the same baseline row and close horizontal proximity
  runs.sort((a, b) => (Math.abs(a.top - b.top) < 4 ? a.left - b.left : a.top - b.top));

  const blocks: ExtractedPdfTextBlock[] = [];
  let current: {
    texts: string[];
    left: number;
    top: number;
    right: number;
    bottom: number;
    fontSizePt: number;
    fontName: string;
  } | null = null;

  const flush = () => {
    if (!current) return;
    const text = current.texts.join('').replace(/\s+/g, ' ').trim();
    if (!text) {
      current = null;
      return;
    }
    const meta = detectFontMeta(current.fontName);
    const padX = 2;
    const padY = 1.5;
    const xRatio = Math.max(0, (current.left - padX) / viewport.width);
    const yRatio = Math.max(0, (current.top - padY) / viewport.height);
    const wRatio = Math.min(
      1 - xRatio,
      Math.max(0.03, (current.right - current.left + padX * 2) / viewport.width)
    );
    const hRatio = Math.min(
      1 - yRatio,
      Math.max(0.018, (current.bottom - current.top + padY * 2) / viewport.height)
    );
    blocks.push({
      id: `blk-p${pageNumber}-${blocks.length}`,
      pageNumber,
      str: text,
      xRatio,
      yRatio,
      wRatio,
      hRatio,
      fontSizePt: Math.max(7, Math.min(48, Math.round(current.fontSizePt))),
      fontFamily: meta.family,
      bold: meta.bold,
      italic: meta.italic,
    });
    current = null;
  };

  for (const run of runs) {
    if (!current) {
      current = {
        texts: [run.str],
        left: run.left,
        top: run.top,
        right: run.right,
        bottom: run.bottom,
        fontSizePt: run.fontSizePt,
        fontName: run.fontName,
      };
      continue;
    }

    const sameRow = Math.abs(run.top - current.top) <= Math.max(4.5, current.fontSizePt * 0.45);
    const horizontalGap = run.left - current.right;
    const sameSize = Math.abs(run.fontSizePt - current.fontSizePt) <= 3;

    if (sameRow && sameSize && horizontalGap >= -8 && horizontalGap <= current.fontSizePt * 1.9) {
      if (horizontalGap > current.fontSizePt * 0.16 && !current.texts[current.texts.length - 1].endsWith(' ')) {
        current.texts.push(' ');
      }
      current.texts.push(run.str);
      current.left = Math.min(current.left, run.left);
      current.top = Math.min(current.top, run.top);
      current.right = Math.max(current.right, run.right);
      current.bottom = Math.max(current.bottom, run.bottom);
    } else {
      flush();
      current = {
        texts: [run.str],
        left: run.left,
        top: run.top,
        right: run.right,
        bottom: run.bottom,
        fontSizePt: run.fontSizePt,
        fontName: run.fontName,
      };
    }
  }
  flush();

  return blocks;
}

/**
 * Samples border pixels around a text bounding box from the rendered page canvas
 * so export masking blends cleanly into colored/shaded backgrounds instead of harsh white boxes.
 */
export function sampleCanvasBackgroundColor(
  canvas: HTMLCanvasElement | null | undefined,
  xRatio: number,
  yRatio: number,
  wRatio: number,
  hRatio: number
): string {
  if (!canvas || canvas.width < 10 || canvas.height < 10) return '#ffffff';
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '#ffffff';

  const x = Math.max(1, Math.min(canvas.width - 2, Math.round(xRatio * canvas.width)));
  const y = Math.max(1, Math.min(canvas.height - 2, Math.round(yRatio * canvas.height)));
  const w = Math.max(4, Math.min(canvas.width - x - 1, Math.round(wRatio * canvas.width)));
  const h = Math.max(4, Math.min(canvas.height - y - 1, Math.round(hRatio * canvas.height)));

  const points: Array<[number, number]> = [
    [Math.max(0, x - 2), Math.max(0, y - 2)],
    [Math.min(canvas.width - 1, x + w + 2), Math.max(0, y - 2)],
    [Math.max(0, x - 2), Math.min(canvas.height - 1, y + h + 2)],
    [Math.min(canvas.width - 1, x + w + 2), Math.min(canvas.height - 1, y + h + 2)],
    [Math.min(canvas.width - 1, x + Math.floor(w / 2)), Math.max(0, y - 2)],
    [Math.min(canvas.width - 1, x + Math.floor(w / 2)), Math.min(canvas.height - 1, y + h + 2)],
  ];

  // Collect median-ish lightest/background samples to avoid stray ink pixels
  const samples: Array<{ r: number; g: number; b: number; lum: number }> = [];
  for (const [px, py] of points) {
    try {
      const data = ctx.getImageData(px, py, 1, 1).data;
      const r = data[0];
      const g = data[1];
      const b = data[2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      samples.push({ r, g, b, lum });
    } catch {
      // Ignore canvas security/read errors
    }
  }
  if (samples.length === 0) return '#ffffff';
  samples.sort((a, b) => b.lum - a.lum);
  // Use upper-middle sample to avoid dark glyph edge contamination
  const picked = samples[Math.min(1, samples.length - 1)];
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(picked.r)}${toHex(picked.g)}${toHex(picked.b)}`;
}

export async function generateQrCodeDataUrl(
  content: string,
  darkColor = '#0f172a',
  lightColor = '#ffffff'
): Promise<string> {
  const safeText = content.trim() || 'https://omnidoc.local';
  return QRCode.toDataURL(safeText, {
    width: 512,
    margin: 2,
    color: {
      dark: darkColor,
      light: lightColor,
    },
    errorCorrectionLevel: 'M',
  });
}

/**
 * Computes an auto-fit font size (in pt) when updated text is longer than its bounding box.
 */
export function computeAutoFitFontSize(
  text: string,
  currentFontSize: number,
  boxWidthPt: number,
  boxHeightPt: number,
  fontFamily: PdfFontFamily = 'Helvetica'
): number {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return currentFontSize;

  const cssFamily =
    fontFamily === 'Times'
      ? 'Georgia, serif'
      : fontFamily === 'Courier'
        ? '"JetBrains Mono", monospace'
        : '"Plus Jakarta Sans", sans-serif';

  const safeW = Math.max(36, boxWidthPt - 6);
  const safeH = Math.max(14, boxHeightPt - 4);

  for (let size = currentFontSize; size >= 7; size -= 0.5) {
    ctx.font = `${size}px ${cssFamily}`;
    const paragraphs = text.split('\n');
    let totalLines = 0;
    let widest = 0;
    for (const para of paragraphs) {
      const words = para.split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        totalLines += 1;
        continue;
      }
      let line = '';
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        const m = ctx.measureText(test).width;
        if (m > safeW && line) {
          totalLines += 1;
          widest = Math.max(widest, ctx.measureText(line).width);
          line = w;
        } else {
          line = test;
          widest = Math.max(widest, m);
        }
      }
      if (line) totalLines += 1;
    }
    const neededH = totalLines * size * 1.28;
    if (neededH <= safeH && widest <= safeW * 1.05) {
      return Math.max(7, Math.round(size * 2) / 2);
    }
  }
  return 7;
}

/**
 * Extracts existing AcroForm fields along with widget coordinates on pages when present.
 */
export async function extractExistingAcroFormFields(
  pdfBytes: Uint8Array
): Promise<StudioFormField[]> {
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const form = doc.getForm();
  const pages = doc.getPages();
  const pageRefToIndex = new Map<unknown, number>();
  pages.forEach((p, idx) => {
    pageRefToIndex.set(p.ref, idx + 1);
  });

  const rawFields = form.getFields();
  const result: StudioFormField[] = [];

  for (const field of rawFields) {
    const name = field.getName();
    let pageNumber = 1;
    let xRatio = 0.1;
    let yRatio = 0.1;
    let wRatio = 0.25;
    let hRatio = 0.04;
    let hasPageBox = false;

    try {
      const widgets = field.acroField.getWidgets();
      if (widgets.length > 0) {
        const w = widgets[0];
        const rect = w.getRectangle();
        const pRef = w.P();
        const foundPage = pRef ? pageRefToIndex.get(pRef) || 1 : 1;
        pageNumber = foundPage;
        const pageObj = pages[pageNumber - 1];
        if (pageObj) {
          const { width, height } = pageObj.getSize();
          xRatio = Math.max(0, Math.min(0.95, rect.x / width));
          yRatio = Math.max(0, Math.min(0.95, 1 - (rect.y + rect.height) / height));
          wRatio = Math.max(0.025, Math.min(0.95, rect.width / width));
          hRatio = Math.max(0.02, Math.min(0.5, rect.height / height));
          hasPageBox = true;
        }
      }
    } catch {
      // Fallback to inspector-only coordinates
    }

    if (field instanceof PDFTextField) {
      result.push({
        id: uid('form'),
        name,
        pageNumber,
        fieldType: 'text',
        xRatio,
        yRatio,
        wRatio,
        hRatio,
        value: field.getText() || '',
        multiline: field.isMultiline(),
        maxLength: field.getMaxLength() ?? 0,
        required: field.isRequired(),
        options: [],
        groupName: name,
        isExisting: true,
        hasPageBox,
      });
    } else if (field instanceof PDFCheckBox) {
      result.push({
        id: uid('form'),
        name,
        pageNumber,
        fieldType: 'checkbox',
        xRatio,
        yRatio,
        wRatio,
        hRatio,
        value: field.isChecked(),
        multiline: false,
        maxLength: 0,
        required: field.isRequired(),
        options: [],
        groupName: name,
        isExisting: true,
        hasPageBox,
      });
    } else if (field instanceof PDFDropdown) {
      const sel = field.getSelected();
      result.push({
        id: uid('form'),
        name,
        pageNumber,
        fieldType: 'dropdown',
        xRatio,
        yRatio,
        wRatio,
        hRatio,
        value: sel[0] || '',
        multiline: false,
        maxLength: 0,
        required: field.isRequired(),
        options: field.getOptions(),
        groupName: name,
        isExisting: true,
        hasPageBox,
      });
    } else if (field instanceof PDFRadioGroup) {
      const opts = field.getOptions();
      result.push({
        id: uid('form'),
        name,
        pageNumber,
        fieldType: 'radio',
        xRatio,
        yRatio,
        wRatio,
        hRatio,
        value: field.getSelected() || opts[0] || '',
        multiline: false,
        maxLength: 0,
        required: field.isRequired(),
        options: opts,
        groupName: name,
        isExisting: true,
        hasPageBox,
      });
    }
  }

  return result;
}

/**
 * Applies interactive visual crop to either the current page or all pages in pdfBytes.
 */
export async function applyCropToPdf(
  pdfBytes: Uint8Array,
  crop: CropFrameRatio,
  scope: 'current' | 'all',
  currentPage: number
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const pages = doc.getPages();
  pages.forEach((page, idx) => {
    const pageNum = idx + 1;
    if (scope === 'current' && pageNum !== currentPage) return;
    const { width, height } = page.getSize();
    const x = Math.max(0, crop.xRatio * width);
    const w = Math.max(36, Math.min(width - x, crop.wRatio * width));
    const h = Math.max(36, Math.min(height, crop.hRatio * height));
    const y = Math.max(0, height - (crop.yRatio * height + h));
    page.setCropBox(x, y, w, h);
    page.setMediaBox(x, y, w, h);
  });
  return doc.save();
}

const STANDARD_PAGE_SIZES: Record<'a4' | 'letter' | 'legal' | 'a3', [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
  a3: [841.89, 1190.55],
};

/**
 * Resizes pages and/or adds custom colored margins around existing PDF page content.
 */
export async function applyResizeAndMarginsToPdf(
  pdfBytes: Uint8Array,
  config: MarginConfig,
  currentPage: number
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();
  const srcPages = srcDoc.getPages();
  const bg = hexToRgb(config.bgColor || '#ffffff');

  for (let i = 0; i < srcPages.length; i++) {
    const pageNum = i + 1;
    const srcPage = srcPages[i];
    const { width: srcW, height: srcH } = srcPage.getSize();
    const shouldApply = config.scope === 'all' || pageNum === currentPage;

    if (!shouldApply) {
      const [copied] = await outDoc.copyPages(srcDoc, [i]);
      outDoc.addPage(copied);
      continue;
    }

    let targetW = srcW;
    let targetH = srcH;
    if (config.targetSize !== 'keep') {
      const [baseW, baseH] = STANDARD_PAGE_SIZES[config.targetSize];
      const isLandscape = srcW > srcH;
      targetW = isLandscape ? baseH : baseW;
      targetH = isLandscape ? baseW : baseH;
    }

    const totalW =
      config.targetSize === 'keep'
        ? srcW + config.leftPt + config.rightPt
        : targetW;
    const totalH =
      config.targetSize === 'keep'
        ? srcH + config.topPt + config.bottomPt
        : targetH;

    const newPage = outDoc.addPage([Math.max(72, totalW), Math.max(72, totalH)]);
    newPage.drawRectangle({
      x: 0,
      y: 0,
      width: newPage.getWidth(),
      height: newPage.getHeight(),
      color: bg,
    });

    const embedded = await outDoc.embedPage(srcPage);
    const availW = Math.max(24, newPage.getWidth() - config.leftPt - config.rightPt);
    const availH = Math.max(24, newPage.getHeight() - config.topPt - config.bottomPt);
    const scale = Math.min(availW / srcW, availH / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    const drawX = config.leftPt + (availW - drawW) / 2;
    const drawY = config.bottomPt + (availH - drawH) / 2;

    newPage.drawPage(embedded, {
      x: drawX,
      y: drawY,
      width: drawW,
      height: drawH,
    });
  }

  return outDoc.save();
}

/**
 * Batch-applies Headers, Footers, Dynamic Page Numbering, and Legal Bates Stamping.
 */
export async function applyHeadersFootersBatesToPdf(
  pdfBytes: Uint8Array,
  config: HeaderFooterBatesConfig
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();
  const total = pages.length;

  let targetSet: Set<number>;
  if (!config.pageRange.trim() || config.pageRange.trim().toLowerCase() === 'all') {
    targetSet = new Set(pages.map((_, idx) => idx + 1));
  } else {
    const groups = parsePageRangeGroups(config.pageRange, total);
    targetSet = new Set(groups.flat());
  }

  const col = hexToRgb(config.color || '#1e293b');
  const size = Math.max(7, Math.min(20, config.fontSize || 10));
  const formatTokens = (tpl: string, pageNum: number) =>
    normalizeWinAnsi(
      tpl
        .replace(/\{n\}/gi, String(pageNum))
        .replace(/\{total\}/gi, String(total))
        .replace(/\{date\}/gi, new Date().toISOString().slice(0, 10))
    );

  let batesSeq = config.batesStart;
  pages.forEach((page, idx) => {
    const pageNum = idx + 1;
    if (!targetSet.has(pageNum)) return;
    const { width, height } = page.getSize();
    const marginX = 28;
    const topY = height - 24;
    const botY = 18;

    const drawAligned = (txt: string, y: number, align: 'left' | 'center' | 'right', f: PDFFont) => {
      if (!txt.trim()) return;
      const w = f.widthOfTextAtSize(txt, size);
      const x =
        align === 'left'
          ? marginX
          : align === 'right'
            ? Math.max(marginX, width - marginX - w)
            : Math.max(marginX, (width - w) / 2);
      page.drawText(txt, { x, y, size, font: f, color: col });
    };

    if (config.enabled) {
      drawAligned(formatTokens(config.headerLeft, pageNum), topY, 'left', font);
      drawAligned(formatTokens(config.headerCenter, pageNum), topY, 'center', font);
      drawAligned(formatTokens(config.headerRight, pageNum), topY, 'right', font);
      drawAligned(formatTokens(config.footerLeft, pageNum), botY, 'left', font);
      drawAligned(formatTokens(config.footerCenter, pageNum), botY, 'center', font);
      drawAligned(formatTokens(config.footerRight, pageNum), botY, 'right', font);
    }

    if (config.batesEnabled) {
      const batesNum = String(batesSeq++).padStart(Math.max(1, config.batesPadding || 4), '0');
      const stampText = normalizeWinAnsi(`${config.batesPrefix || 'DOC-'}${batesNum}`);
      const w = bold.widthOfTextAtSize(stampText, size);
      const isTop = config.batesPosition.startsWith('top');
      const isRight = config.batesPosition.endsWith('right');
      const bx = isRight ? Math.max(marginX, width - marginX - w) : marginX;
      const by = isTop ? height - 38 : 34;
      page.drawText(stampText, { x: bx, y: by, size, font: bold, color: col });
    }
  });

  return doc.save();
}

/**
 * Batch-applies diagonal Text or Image Watermarks across custom page ranges.
 */
export async function applyBatchWatermarkToPdf(
  pdfBytes: Uint8Array,
  config: BatchWatermarkConfig
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();
  const total = pages.length;

  let targetSet: Set<number>;
  if (!config.pageRange.trim() || config.pageRange.trim().toLowerCase() === 'all') {
    targetSet = new Set(pages.map((_, idx) => idx + 1));
  } else {
    const groups = parsePageRangeGroups(config.pageRange, total);
    targetSet = new Set(groups.flat());
  }

  let embeddedImg: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
  if (config.kind === 'image' && config.imageDataUrl && isSafeRasterDataUrl(config.imageDataUrl)) {
    const res = await fetch(config.imageDataUrl);
    const bytes = new Uint8Array(await res.arrayBuffer());
    embeddedImg = config.imageDataUrl.startsWith('data:image/jpeg')
      ? await doc.embedJpg(bytes)
      : await doc.embedPng(bytes);
  }

  const col = hexToRgb(config.color || '#06b6d4');
  const size = Math.max(14, Math.min(96, config.fontSize || 42));
  const opacity = Math.max(0.06, Math.min(0.85, config.opacity || 0.22));
  const angle = config.angle ?? -35;
  const label = normalizeWinAnsi(config.text || 'CONFIDENTIAL');

  pages.forEach((page, idx) => {
    const pageNum = idx + 1;
    if (!targetSet.has(pageNum)) return;
    const { width, height } = page.getSize();

    if (config.kind === 'image' && embeddedImg) {
      const targetW = Math.min(width * 0.45, embeddedImg.width);
      const scale = targetW / Math.max(1, embeddedImg.width);
      const targetH = embeddedImg.height * scale;
      page.drawImage(embeddedImg, {
        x: (width - targetW) / 2,
        y: (height - targetH) / 2,
        width: targetW,
        height: targetH,
        opacity,
        rotate: degrees(angle),
      });
    } else if (label.trim()) {
      const tw = font.widthOfTextAtSize(label, size);
      page.drawText(label, {
        x: Math.max(24, (width - tw) / 2),
        y: height / 2,
        size,
        font,
        color: col,
        opacity,
        rotate: degrees(angle),
      });
    }
  });

  return doc.save();
}

/**
 * Samples the first up to 3 pages to detect whether an uploaded PDF is scanned/image-only
 * with little or no selectable text layer.
 */
export async function detectIfPdfIsImageOnly(pdfDoc: pdfjsLib.PDFDocumentProxy): Promise<boolean> {
  try {
    const sampleCount = Math.min(3, pdfDoc.numPages);
    let totalChars = 0;
    for (let p = 1; p <= sampleCount; p++) {
      const page = await pdfDoc.getPage(p);
      const tc = await page.getTextContent();
      for (const item of tc.items) {
        if ('str' in item && item.str) {
          totalChars += item.str.trim().length;
        }
      }
    }
    return totalChars < 18;
  } catch {
    return false;
  }
}

/**
 * Runs Tesseract.js OCR across pdfBytes and builds a searchable PDF with invisible
 * selectable text coordinates so text blocks become selectable and click-to-edit inline.
 */
export async function runInPlaceOcrOnPdfBytes(
  pdfBytes: Uint8Array,
  fileName: string,
  onProgress?: (pct: number, status: string) => void
): Promise<{ pdfBytes: Uint8Array; pagesRecognized: number }> {
  const safeCopy = pdfBytes.slice(0);
  const file = new File([safeCopy], sanitizeFileName(fileName, 'document.pdf'), {
    type: 'application/pdf',
  });
  const ocrResults = await runClientOcrOnFiles([file], 'eng', (upd) => {
    const pct = Math.round(
      ((upd.currentPage - 1 + upd.pageProgress) / Math.max(1, upd.totalPages)) * 90
    );
    onProgress?.(pct, upd.status);
  });
  onProgress?.(94, 'Embedding searchable OCR text layer into PDF...');
  const searchableBytes = await buildSearchablePdfFromOcr(ocrResults);
  onProgress?.(100, 'OCR complete.');
  return { pdfBytes: searchableBytes, pagesRecognized: ocrResults.length };
}

/**
 * Combines 2 or 4 pages onto a single sheet (2-up / 4-up) for booklet/handout printing.
 */
export async function applyNUpLayoutToPdf(
  pdfBytes: Uint8Array,
  mode: 2 | 4,
  drawCutGuides = true
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();
  const srcPages = srcDoc.getPages();

  // Sheet dimensions (US Letter Landscape for 2-up, US Letter Portrait for 4-up)
  const sheetW = mode === 2 ? 792 : 612;
  const sheetH = mode === 2 ? 612 : 792;
  const cols = 2;
  const rows = mode === 2 ? 1 : 2;
  const outerMargin = 20;
  const gap = 12;

  const cellW = (sheetW - outerMargin * 2 - gap * (cols - 1)) / cols;
  const cellH = (sheetH - outerMargin * 2 - gap * (rows - 1)) / rows;

  for (let i = 0; i < srcPages.length; i += mode) {
    const sheet = outDoc.addPage([sheetW, sheetH]);
    sheet.drawRectangle({
      x: 0,
      y: 0,
      width: sheetW,
      height: sheetH,
      color: rgb(1, 1, 1),
    });

    for (let slot = 0; slot < mode; slot++) {
      const srcIdx = i + slot;
      if (srcIdx >= srcPages.length) break;

      const srcPage = srcPages[srcIdx];
      const { width: pw, height: ph } = srcPage.getSize();
      const embedded = await outDoc.embedPage(srcPage);

      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const cellX = outerMargin + col * (cellW + gap);
      const cellY = sheetH - outerMargin - (row + 1) * cellH - row * gap;

      const scale = Math.min((cellW - 8) / pw, (cellH - 8) / ph);
      const drawW = pw * scale;
      const drawH = ph * scale;

      sheet.drawPage(embedded, {
        x: cellX + (cellW - drawW) / 2,
        y: cellY + (cellH - drawH) / 2,
        width: drawW,
        height: drawH,
      });

      if (drawCutGuides) {
        sheet.drawRectangle({
          x: cellX,
          y: cellY,
          width: cellW,
          height: cellH,
          borderColor: rgb(0.8, 0.84, 0.9),
          borderWidth: 0.6,
        });
      }
    }
  }

  return outDoc.save();
}

export type StructuralOperation =
  | { type: 'reorder'; order: number[] } // 1-based page numbers
  | { type: 'rotate'; pageNumber: number; deltaDeg: 90 | -90 | 180 }
  | { type: 'duplicate'; pageNumber: number }
  | { type: 'delete'; pageNumber: number }
  | { type: 'insert-blank'; afterPage: number; size: 'a4' | 'letter' }
  | { type: 'insert-pdf'; afterPage: number; externalBytes: Uint8Array };

export async function applyStructuralOperationToPdf(
  pdfBytes: Uint8Array,
  op: StructuralOperation
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const total = srcDoc.getPageCount();

  if (op.type === 'rotate') {
    const page = srcDoc.getPages()[op.pageNumber - 1];
    if (page) {
      const cur = page.getRotation().angle;
      const next = (((cur + op.deltaDeg) % 360) + 360) % 360;
      page.setRotation(degrees(next));
    }
    return srcDoc.save();
  }

  const outDoc = await PDFDocument.create();

  if (op.type === 'reorder') {
    const indices = op.order.map((p) => Math.max(0, Math.min(total - 1, p - 1)));
    const copied = await outDoc.copyPages(srcDoc, indices);
    copied.forEach((p) => outDoc.addPage(p));
    return outDoc.save();
  }

  if (op.type === 'duplicate') {
    const targetIdx = Math.max(0, Math.min(total - 1, op.pageNumber - 1));
    const order: number[] = [];
    for (let i = 0; i < total; i++) {
      order.push(i);
      if (i === targetIdx) order.push(i);
    }
    const copied = await outDoc.copyPages(srcDoc, order);
    copied.forEach((p) => outDoc.addPage(p));
    return outDoc.save();
  }

  if (op.type === 'delete') {
    if (total <= 1) {
      throw new Error('Cannot delete the only remaining page.');
    }
    const targetIdx = Math.max(0, Math.min(total - 1, op.pageNumber - 1));
    const order = Array.from({ length: total }, (_, i) => i).filter((i) => i !== targetIdx);
    const copied = await outDoc.copyPages(srcDoc, order);
    copied.forEach((p) => outDoc.addPage(p));
    return outDoc.save();
  }

  if (op.type === 'insert-blank') {
    const allIndices = Array.from({ length: total }, (_, i) => i);
    const copied = await outDoc.copyPages(srcDoc, allIndices);
    const [bw, bh] = op.size === 'a4' ? STANDARD_PAGE_SIZES.a4 : STANDARD_PAGE_SIZES.letter;
    copied.forEach((p, idx) => {
      outDoc.addPage(p);
      if (idx + 1 === op.afterPage) {
        outDoc.addPage([bw, bh]);
      }
    });
    if (op.afterPage <= 0) {
      outDoc.insertPage(0, [bw, bh]);
    }
    return outDoc.save();
  }

  if (op.type === 'insert-pdf') {
    const extDoc = await PDFDocument.load(op.externalBytes, { ignoreEncryption: true });
    const mainIndices = Array.from({ length: total }, (_, i) => i);
    const extIndices = Array.from({ length: extDoc.getPageCount() }, (_, i) => i);
    const mainCopied = await outDoc.copyPages(srcDoc, mainIndices);
    const extCopied = await outDoc.copyPages(extDoc, extIndices);

    if (op.afterPage <= 0) {
      extCopied.forEach((p) => outDoc.addPage(p));
      mainCopied.forEach((p) => outDoc.addPage(p));
    } else {
      mainCopied.forEach((p, idx) => {
        outDoc.addPage(p);
        if (idx + 1 === op.afterPage) {
          extCopied.forEach((ep) => outDoc.addPage(ep));
        }
      });
    }
    return outDoc.save();
  }

  return srcDoc.save();
}

/**
 * Renders a single PDF page to a raster canvas with optional deskew angle,
 * brightness, contrast, and B&W document-cleanup filter baked into pixels.
 */
async function rasterizeEnhancedPageToPngBytes(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  enh: PageEnhancementConfig,
  scale = 2.0
): Promise<{ bytes: Uint8Array; widthPt: number; heightPt: number }> {
  const page = await pdfDoc.getPage(pageNumber);
  const baseVp = page.getViewport({ scale: 1 });
  const renderVp = page.getViewport({ scale });

  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = Math.max(1, Math.floor(renderVp.width));
  rawCanvas.height = Math.max(1, Math.floor(renderVp.height));
  const rawCtx = rawCanvas.getContext('2d');
  if (!rawCtx) throw new Error('Canvas 2D unavailable.');

  rawCtx.fillStyle = '#ffffff';
  rawCtx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
  await page.render({ canvasContext: rawCtx, viewport: renderVp, canvas: rawCanvas }).promise;

  // Apply skew rotation onto output canvas
  const outCanvas = document.createElement('canvas');
  outCanvas.width = rawCanvas.width;
  outCanvas.height = rawCanvas.height;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) throw new Error('Canvas 2D unavailable.');

  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
  outCtx.save();
  outCtx.translate(outCanvas.width / 2, outCanvas.height / 2);
  outCtx.rotate(((enh.skewAngle || 0) * Math.PI) / 180);
  outCtx.drawImage(rawCanvas, -outCanvas.width / 2, -outCanvas.height / 2);
  outCtx.restore();

  // Apply pixel-level brightness, contrast & B&W cleanup
  if (enh.brightness !== 0 || enh.contrast !== 0 || enh.bwCleanup) {
    const imgData = outCtx.getImageData(0, 0, outCanvas.width, outCanvas.height);
    const data = imgData.data;
    const brightOffset = (enh.brightness || 0) * 2.1;
    const cVal = enh.contrast || 0;
    const factor = (259 * (cVal * 2.55 + 255)) / (255 * (259 - cVal * 2.55));

    for (let i = 0; i < data.length; i += 4) {
      let r = data[i] + brightOffset;
      let g = data[i + 1] + brightOffset;
      let b = data[i + 2] + brightOffset;

      r = factor * (r - 128) + 128;
      g = factor * (g - 128) + 128;
      b = factor * (b - 128) + 128;

      r = Math.max(0, Math.min(255, r));
      g = Math.max(0, Math.min(255, g));
      b = Math.max(0, Math.min(255, b));

      if (enh.bwCleanup) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        // Soft adaptive paper cleanup: crush background > 185 to pure white, darken ink
        const cleaned = lum > 185 ? 255 : lum < 95 ? Math.max(0, lum * 0.55) : lum * 0.85;
        r = cleaned;
        g = cleaned;
        b = cleaned;
      }

      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
    outCtx.putImageData(imgData, 0, 0);
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed encoding enhanced page image.'));
    }, 'image/jpeg', 0.92);
  });

  return {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    widthPt: baseVp.width,
    heightPt: baseVp.height,
  };
}

/**
 * Renders non-WinAnsi Unicode text (e.g., Arabic, Hindi, Urdu, CJK) onto a crisp high-DPI
 * transparent PNG so translated PDFs export reliably offline without external font fetches.
 */
async function renderUnicodeTextPng(params: {
  text: string;
  widthPt: number;
  heightPt: number;
  fontSize: number;
  fontFamily: PdfFontFamily;
  bold: boolean;
  italic: boolean;
  align: TextAlignMode;
  color: string;
}): Promise<Uint8Array> {
  const scale = 3;
  const wPx = Math.max(40, Math.ceil(params.widthPt * scale));
  const hPx = Math.max(24, Math.ceil(params.heightPt * scale));
  const canvas = document.createElement('canvas');
  canvas.width = wPx;
  canvas.height = hPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');

  ctx.clearRect(0, 0, wPx, hPx);
  const cssFamily =
    params.fontFamily === 'Times'
      ? 'Georgia, "Times New Roman", serif'
      : params.fontFamily === 'Courier'
        ? '"JetBrains Mono", monospace'
        : '"Plus Jakarta Sans", Arial, sans-serif';

  const pxSize = params.fontSize * scale;
  ctx.font = `${params.italic ? 'italic ' : ''}${params.bold ? '700 ' : '400 '}${pxSize}px ${cssFamily}`;
  ctx.fillStyle = params.color || '#0f172a';
  ctx.textBaseline = 'top';

  const pad = 4 * scale;
  const maxW = Math.max(20, wPx - pad * 2);
  const lines: string[] = [];
  for (const para of params.text.split('\n')) {
    const words = para.split(/\s+/);
    let cur = '';
    for (const word of words) {
      const test = cur ? `${cur} ${word}` : word;
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = word;
      } else {
        cur = test;
      }
    }
    lines.push(cur);
  }

  let y = pad * 0.5;
  const lineH = pxSize * 1.24;
  for (const line of lines) {
    const lineW = ctx.measureText(line).width;
    const x =
      params.align === 'center'
        ? (wPx - lineW) / 2
        : params.align === 'right'
          ? Math.max(pad, wPx - pad - lineW)
          : pad;
    ctx.fillText(line, x, y);
    y += lineH;
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed rasterizing Unicode text.'))), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

async function resolvePdfFontMap(doc: PDFDocument) {
  const fonts = {
    Helvetica: {
      regular: await doc.embedFont(StandardFonts.Helvetica),
      bold: await doc.embedFont(StandardFonts.HelveticaBold),
      italic: await doc.embedFont(StandardFonts.HelveticaOblique),
      boldItalic: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
    },
    Times: {
      regular: await doc.embedFont(StandardFonts.TimesRoman),
      bold: await doc.embedFont(StandardFonts.TimesRomanBold),
      italic: await doc.embedFont(StandardFonts.TimesRomanItalic),
      boldItalic: await doc.embedFont(StandardFonts.TimesRomanBoldItalic),
    },
    Courier: {
      regular: await doc.embedFont(StandardFonts.Courier),
      bold: await doc.embedFont(StandardFonts.CourierBold),
      italic: await doc.embedFont(StandardFonts.CourierOblique),
      boldItalic: await doc.embedFont(StandardFonts.CourierBoldOblique),
    },
  };
  return (family: PdfFontFamily, bold: boolean, italic: boolean): PDFFont => {
    const grp = fonts[family] || fonts.Helvetica;
    if (bold && italic) return grp.boldItalic;
    if (bold) return grp.bold;
    if (italic) return grp.italic;
    return grp.regular;
  };
}

function wrapTextLines(text: string, font: PDFFont, size: number, maxW: number): string[] {
  const lines: string[] = [];
  const safe = normalizeWinAnsi(text);
  for (const para of safe.split('\n')) {
    const words = para.split(/\s+/);
    let cur = '';
    for (const word of words) {
      if (!word) continue;
      const test = cur ? `${cur} ${word}` : word;
      if (font.widthOfTextAtSize(test, size) <= maxW) {
        cur = test;
      } else {
        if (cur) lines.push(cur);
        cur = word;
      }
    }
    lines.push(cur);
  }
  return lines.length > 0 ? lines : [''];
}

async function drawAlignedTextBlock(
  doc: PDFDocument,
  page: PDFPage,
  getFont: (f: PdfFontFamily, b: boolean, i: boolean) => PDFFont,
  params: {
    text: string;
    x: number;
    yBottom: number;
    width: number;
    height: number;
    fontFamily: PdfFontFamily;
    fontSize: number;
    bold: boolean;
    italic: boolean;
    align: TextAlignMode;
    color: string;
    opacity?: number;
    rotation?: number;
  }
) {
  if (!params.text.trim()) return;
  if (!isWinAnsiSafe(params.text)) {
    const pngBytes = await renderUnicodeTextPng({
      text: params.text,
      widthPt: params.width,
      heightPt: params.height,
      fontSize: params.fontSize,
      fontFamily: params.fontFamily,
      bold: params.bold,
      italic: params.italic,
      align: params.align,
      color: params.color,
    });
    const img = await doc.embedPng(pngBytes);
    page.drawImage(img, {
      x: params.x,
      y: params.yBottom,
      width: params.width,
      height: params.height,
      opacity: params.opacity ?? 1,
      rotate: params.rotation ? degrees(-params.rotation) : undefined,
    });
    return;
  }

  const font = getFont(params.fontFamily, params.bold, params.italic);
  const col = hexToRgb(params.color || '#0f172a');
  const pad = 3;
  const maxW = Math.max(20, params.width - pad * 2);
  const lines = wrapTextLines(params.text, font, params.fontSize, maxW);
  const lineH = params.fontSize * 1.24;
  let curY = params.yBottom + params.height - params.fontSize - 2;

  for (const line of lines) {
    if (curY < params.yBottom - 4) break;
    const lw = font.widthOfTextAtSize(line, params.fontSize);
    const tx =
      params.align === 'center'
        ? params.x + (params.width - lw) / 2
        : params.align === 'right'
          ? params.x + params.width - pad - lw
          : params.x + pad;
    page.drawText(line, {
      x: tx,
      y: curY,
      size: params.fontSize,
      font,
      color: col,
      opacity: params.opacity ?? 1,
    });
    curY -= lineH;
  }
}

export interface ExportStudioOptions {
  pdfBytes: Uint8Array;
  fileName: string;
  overlays: StudioOverlay[];
  formFields: StudioFormField[];
  pageEnhancements: Record<number, PageEnhancementConfig>;
  mode: ExportBundleMode;
}

export async function exportStudioDocument(opts: ExportStudioOptions): Promise<string> {
  const safeBase = sanitizeFileName(opts.fileName, 'document').replace(/\.pdf$/i, '') || 'document';
  const doc = await PDFDocument.load(opts.pdfBytes, { ignoreEncryption: true });
  doc.registerFontkit(fontkit);

  const redactBoxesByPage = new Map<number, Array<{ xRatio: number; yRatio: number; wRatio: number; hRatio: number }>>();
  for (const ov of opts.overlays) {
    if (ov.kind === 'shape' && ov.shapeType === 'redact') {
      const arr = redactBoxesByPage.get(ov.pageNumber) || [];
      arr.push({ xRatio: ov.xRatio, yRatio: ov.yRatio, wRatio: ov.wRatio, hRatio: ov.hRatio });
      redactBoxesByPage.set(ov.pageNumber, arr);
    }
  }

  const hasEnhancements = Object.values(opts.pageEnhancements).some(
    (e) => e && (e.skewAngle !== 0 || e.brightness !== 0 || e.contrast !== 0 || e.bwCleanup)
  );
  const needsPageRasterFlatten = hasEnhancements || redactBoxesByPage.size > 0;

  // Bake scan deskew/enhancement filters AND permanent black-box redactions into page rasters
  // so underlying text inside redacted pages is permanently destroyed and unsearchable.
  if (needsPageRasterFlatten) {
    const task = pdfjsLib.getDocument({ data: opts.pdfBytes.slice(0) });
    const pdfProxy = await task.promise;
    try {
      const pageCount = doc.getPageCount();
      for (let p = 1; p <= pageCount; p++) {
        const enh = opts.pageEnhancements[p] || {
          skewAngle: 0,
          brightness: 0,
          contrast: 0,
          bwCleanup: false,
        };
        const pageRedactions = redactBoxesByPage.get(p) || [];
        const hasEnh =
          enh.skewAngle !== 0 || enh.brightness !== 0 || enh.contrast !== 0 || enh.bwCleanup;
        if (!hasEnh && pageRedactions.length === 0) {
          continue;
        }

        const baked = await rasterizeEnhancedPageToPngBytes(pdfProxy, p, enh, 2.0);
        // If this page has redactions, paint solid black boxes directly into the baked image
        let finalImgBytes = baked.bytes;
        if (pageRedactions.length > 0) {
          const blobUrl = URL.createObjectURL(new Blob([new Uint8Array(baked.bytes)], { type: 'image/jpeg' }));
          try {
            const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
              const el = new Image();
              el.onload = () => resolve(el);
              el.onerror = () => reject(new Error('Failed loading rasterized page for redaction.'));
              el.src = blobUrl;
            });
            const c = document.createElement('canvas');
            c.width = imgEl.naturalWidth || 1200;
            c.height = imgEl.naturalHeight || 1600;
            const ctx = c.getContext('2d');
            if (ctx) {
              ctx.drawImage(imgEl, 0, 0);
              ctx.fillStyle = '#000000';
              for (const rb of pageRedactions) {
                ctx.fillRect(
                  rb.xRatio * c.width,
                  rb.yRatio * c.height,
                  rb.wRatio * c.width,
                  rb.hRatio * c.height
                );
              }
              const redactedBlob = await new Promise<Blob>((resolve, reject) => {
                c.toBlob((b) => (b ? resolve(b) : reject(new Error('Redaction flatten failed.'))), 'image/jpeg', 0.94);
              });
              finalImgBytes = new Uint8Array(await redactedBlob.arrayBuffer());
            }
          } finally {
            URL.revokeObjectURL(blobUrl);
          }

          // Replace original vector page cleanly so redacted text cannot be extracted
          const origPage = doc.getPage(p - 1);
          const { width: pw, height: ph } = origPage.getSize();
          doc.removePage(p - 1);
          const cleanPage = doc.insertPage(p - 1, [pw, ph]);
          const img = await doc.embedJpg(finalImgBytes);
          cleanPage.drawImage(img, { x: 0, y: 0, width: pw, height: ph });
        } else {
          const img = await doc.embedJpg(finalImgBytes);
          const page = doc.getPage(p - 1);
          page.drawImage(img, {
            x: 0,
            y: 0,
            width: page.getWidth(),
            height: page.getHeight(),
          });
        }
      }
    } finally {
      await task.destroy().catch(() => {});
    }
  }

  const getFont = await resolvePdfFontMap(doc);
  const pages = doc.getPages();

  // 1. Apply / create AcroForm fields
  const form = doc.getForm();
  const radioGroupsCreated = new Map<string, PDFRadioGroup>();

  for (const f of opts.formFields) {
    const page = pages[f.pageNumber - 1];
    try {
      if (f.isExisting) {
        if (f.fieldType === 'text') {
          form.getTextField(f.name).setText(normalizeWinAnsi(String(f.value ?? '')));
        } else if (f.fieldType === 'checkbox') {
          const cb = form.getCheckBox(f.name);
          if (f.value) cb.check();
          else cb.uncheck();
        } else if (f.fieldType === 'dropdown' && typeof f.value === 'string' && f.value) {
          form.getDropdown(f.name).select(f.value);
        } else if (f.fieldType === 'radio' && typeof f.value === 'string' && f.value) {
          form.getRadioGroup(f.name).select(f.value);
        }
      } else if (page) {
        const { width, height } = page.getSize();
        const fx = f.xRatio * width;
        const fw = f.wRatio * width;
        const fh = f.hRatio * height;
        const fy = height - (f.yRatio + f.hRatio) * height;
        const safeFieldName = f.name.trim() || `field_${f.id}`;

        if (f.fieldType === 'text') {
          const tf = form.createTextField(safeFieldName);
          if (f.multiline) tf.enableMultiline();
          if (f.maxLength > 0) tf.setMaxLength(f.maxLength);
          if (f.required) tf.enableRequired();
          tf.setText(normalizeWinAnsi(String(f.value ?? '')));
          tf.addToPage(page, { x: fx, y: fy, width: fw, height: fh });
        } else if (f.fieldType === 'checkbox') {
          const cb = form.createCheckBox(safeFieldName);
          if (f.required) cb.enableRequired();
          if (f.value) cb.check();
          cb.addToPage(page, { x: fx, y: fy, width: fw, height: fh });
        } else if (f.fieldType === 'dropdown') {
          const dd = form.createDropdown(safeFieldName);
          if (f.required) dd.enableRequired();
          const cleanOpts = f.options.length > 0 ? f.options : ['Option 1', 'Option 2'];
          dd.addOptions(cleanOpts);
          if (typeof f.value === 'string' && cleanOpts.includes(f.value)) {
            dd.select(f.value);
          }
          dd.addToPage(page, { x: fx, y: fy, width: fw, height: fh });
        } else if (f.fieldType === 'radio') {
          const grpName = f.groupName.trim() || safeFieldName;
          let rg = radioGroupsCreated.get(grpName);
          if (!rg) {
            rg = form.createRadioGroup(grpName);
            if (f.required) rg.enableRequired();
            radioGroupsCreated.set(grpName, rg);
          }
          const radioOpt =
            (f.options && f.options[0]) || f.name || `choice_${radioGroupsCreated.size}`;
          rg.addOptionToPage(radioOpt, page, { x: fx, y: fy, width: fw, height: fh });
          if (f.value === true || f.value === radioOpt) {
            rg.select(radioOpt);
          }
        }
      }
    } catch {
      // Skip conflicting or duplicate field names cleanly
    }
  }

  if (opts.mode !== 'editable-pdf' && form.getFields().length > 0) {
    try {
      form.flatten();
    } catch {
      // Ignore empty/non-flattenable field edge cases
    }
  }

  // 2. Render all visual overlays onto PDF pages
  for (const item of opts.overlays) {
    const page = pages[item.pageNumber - 1];
    if (!page) continue;
    const { width, height } = page.getSize();

    if (item.kind === 'native-text-edit') {
      const bx = item.xRatio * width;
      const bw = item.wRatio * width;
      const bh = item.hRatio * height;
      const by = height - (item.yRatio + item.hRatio) * height;
      page.drawRectangle({
        x: Math.max(0, bx - 1.5),
        y: Math.max(0, by - 1.5),
        width: bw + 3,
        height: bh + 3,
        color: hexToRgb(item.maskColor || '#ffffff'),
      });
      await drawAlignedTextBlock(doc, page, getFont, {
        text: item.text,
        x: bx,
        yBottom: by,
        width: bw,
        height: bh,
        fontFamily: item.fontFamily,
        fontSize: item.fontSize,
        bold: item.bold,
        italic: item.italic,
        align: item.align,
        color: item.color,
      });
    } else if (item.kind === 'richtext') {
      const bx = item.xRatio * width;
      const bw = item.wRatio * width;
      const bh = item.hRatio * height;
      const by = height - (item.yRatio + item.hRatio) * height;
      if (item.variant !== 'plain' || item.bgColor !== 'transparent') {
        page.drawRectangle({
          x: bx,
          y: by,
          width: bw,
          height: bh,
          color:
            item.bgColor && item.bgColor !== 'transparent'
              ? hexToRgb(item.bgColor)
              : undefined,
          borderColor:
            item.variant === 'callout' || item.variant === 'sticky'
              ? hexToRgb(item.borderColor || '#06b6d4')
              : undefined,
          borderWidth: item.variant === 'callout' ? 1.5 : item.variant === 'sticky' ? 1 : 0,
          opacity: item.opacity ?? 0.96,
        });
      }
      await drawAlignedTextBlock(doc, page, getFont, {
        text: item.text,
        x: bx + 4,
        yBottom: by + 2,
        width: Math.max(20, bw - 8),
        height: Math.max(14, bh - 4),
        fontFamily: item.fontFamily,
        fontSize: item.fontSize,
        bold: item.bold,
        italic: item.italic,
        align: item.align,
        color: item.color,
        opacity: item.opacity ?? 1,
        rotation: item.rotation,
      });
    } else if (item.kind === 'media') {
      if (!isSafeRasterDataUrl(item.imageDataUrl)) continue;
      const bx = item.xRatio * width;
      const bw = item.wRatio * width;
      const bh = item.hRatio * height;
      const by = height - (item.yRatio + item.hRatio) * height;
      const res = await fetch(item.imageDataUrl);
      const raw = new Uint8Array(await res.arrayBuffer());
      const embedded = item.imageDataUrl.startsWith('data:image/jpeg')
        ? await doc.embedJpg(raw)
        : await doc.embedPng(raw);
      page.drawImage(embedded, {
        x: bx,
        y: by,
        width: bw,
        height: bh,
        opacity: item.opacity ?? 1,
        rotate: item.rotation ? degrees(-item.rotation) : undefined,
      });
    } else if (item.kind === 'shape') {
      const bx = item.xRatio * width;
      const bw = item.wRatio * width;
      const bh = item.hRatio * height;
      const by = height - (item.yRatio + item.hRatio) * height;
      const stroke = hexToRgb(item.strokeColor || '#06b6d4');
      const hasFill = Boolean(item.fillColor && item.fillColor !== 'transparent');
      const fill = hasFill ? hexToRgb(item.fillColor) : undefined;

      if (item.shapeType === 'redact') {
        // Already flattened permanently into raster pixels above
        continue;
      } else if (item.shapeType === 'whiteout') {
        page.drawRectangle({
          x: bx,
          y: by,
          width: bw,
          height: bh,
          color: hexToRgb(item.fillColor || '#ffffff'),
          opacity: 1,
        });
      } else if (item.shapeType === 'underline') {
        page.drawLine({
          start: { x: bx, y: by + 2 },
          end: { x: bx + bw, y: by + 2 },
          thickness: Math.max(1.5, item.strokeWidth || 2),
          color: stroke,
          opacity: item.opacity ?? 1,
        });
      } else if (item.shapeType === 'strikethrough') {
        page.drawLine({
          start: { x: bx, y: by + bh / 2 },
          end: { x: bx + bw, y: by + bh / 2 },
          thickness: Math.max(1.5, item.strokeWidth || 2),
          color: stroke,
          opacity: item.opacity ?? 1,
        });
      } else if (item.shapeType === 'rect') {
        page.drawRectangle({
          x: bx,
          y: by,
          width: bw,
          height: bh,
          borderColor: stroke,
          borderWidth: item.strokeWidth || 2,
          color: fill,
          opacity: item.opacity ?? 1,
        });
      } else if (item.shapeType === 'circle') {
        page.drawEllipse({
          x: bx + bw / 2,
          y: by + bh / 2,
          xScale: bw / 2,
          yScale: bh / 2,
          borderColor: stroke,
          borderWidth: item.strokeWidth || 2,
          color: fill,
          opacity: item.opacity ?? 1,
        });
      } else if (item.shapeType === 'line' || item.shapeType === 'arrow') {
        const start = { x: bx, y: by + bh / 2 };
        const end = { x: bx + bw, y: by + bh / 2 };
        page.drawLine({
          start,
          end,
          thickness: item.strokeWidth || 2.5,
          color: stroke,
          opacity: item.opacity ?? 1,
        });
        if (item.shapeType === 'arrow') {
          const head = Math.min(14, Math.max(6, bw * 0.16));
          page.drawLine({
            start: end,
            end: { x: end.x - head, y: end.y + head * 0.55 },
            thickness: item.strokeWidth || 2.5,
            color: stroke,
            opacity: item.opacity ?? 1,
          });
          page.drawLine({
            start: end,
            end: { x: end.x - head, y: end.y - head * 0.55 },
            thickness: item.strokeWidth || 2.5,
            color: stroke,
            opacity: item.opacity ?? 1,
          });
        }
      } else if (item.shapeType === 'checkmark') {
        const thick = Math.max(2, Math.min(6, bh * 0.12));
        page.drawLine({
          start: { x: bx + bw * 0.18, y: by + bh * 0.48 },
          end: { x: bx + bw * 0.42, y: by + bh * 0.2 },
          thickness: thick,
          color: stroke,
        });
        page.drawLine({
          start: { x: bx + bw * 0.42, y: by + bh * 0.2 },
          end: { x: bx + bw * 0.85, y: by + bh * 0.82 },
          thickness: thick,
          color: stroke,
        });
      } else if (item.shapeType === 'cross') {
        const thick = Math.max(2, Math.min(6, bh * 0.12));
        page.drawLine({
          start: { x: bx + bw * 0.2, y: by + bh * 0.2 },
          end: { x: bx + bw * 0.8, y: by + bh * 0.8 },
          thickness: thick,
          color: stroke,
        });
        page.drawLine({
          start: { x: bx + bw * 0.8, y: by + bh * 0.2 },
          end: { x: bx + bw * 0.2, y: by + bh * 0.8 },
          thickness: thick,
          color: stroke,
        });
      }
    } else if (item.kind === 'pen') {
      const col = hexToRgb(item.color || '#06b6d4');
      for (let i = 1; i < item.points.length; i++) {
        const p0 = item.points[i - 1];
        const p1 = item.points[i];
        page.drawLine({
          start: { x: p0.x * width, y: height - p0.y * height },
          end: { x: p1.x * width, y: height - p1.y * height },
          thickness: item.strokeWidth,
          color: col,
          opacity: item.opacity,
        });
      }
    } else if (item.kind === 'stamp') {
      const bx = item.xRatio * width;
      const bw = item.wRatio * width;
      const bh = item.hRatio * height;
      const by = height - (item.yRatio + item.hRatio) * height;
      const col = hexToRgb(item.color || '#dc2626');
      const boldFont = getFont('Helvetica', true, false);
      page.drawRectangle({
        x: bx,
        y: by,
        width: bw,
        height: bh,
        borderColor: col,
        borderWidth: 2,
        color: rgb(1, 1, 1),
        opacity: Math.min(0.92, item.opacity ?? 0.9),
        rotate: item.rotation ? degrees(-item.rotation) : undefined,
      });
      const label = normalizeWinAnsi(item.text);
      const fontSize = Math.max(8, Math.min(20, bh * 0.48));
      const tw = boldFont.widthOfTextAtSize(label, fontSize);
      page.drawText(label, {
        x: bx + Math.max(4, (bw - tw) / 2),
        y: by + (bh - fontSize) / 2 + 1,
        size: fontSize,
        font: boldFont,
        color: col,
        opacity: item.opacity ?? 0.95,
      });
    }
  }

  const savedPdfBytes = await doc.save();

  if (opts.mode === 'editable-pdf' || opts.mode === 'flattened-pdf') {
    const suffix = opts.mode === 'editable-pdf' ? '-editable.pdf' : '-flattened.pdf';
    const outName = `${safeBase}${suffix}`;
    triggerDownload(savedPdfBytes, outName, 'application/pdf');
    return outName;
  }

  // PNG or JPG High-Res Zip Bundle
  const imgExt = opts.mode === 'png-zip' ? 'png' : 'jpg';
  const imgMime = opts.mode === 'png-zip' ? 'image/png' : 'image/jpeg';
  const task = pdfjsLib.getDocument({ data: new Uint8Array(savedPdfBytes) });
  const pdf = await task.promise;
  const zip = new JSZip();

  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const p = await pdf.getPage(i);
      const vp = p.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await p.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error(`Failed exporting page ${i}`))),
          imgMime,
          0.93
        );
      });
      zip.file(`${safeBase}-page-${String(i).padStart(3, '0')}.${imgExt}`, blob);
    }
  } finally {
    await task.destroy().catch(() => {});
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const zipName = `${safeBase}-${imgExt}-bundle.zip`;
  triggerDownload(zipBlob, zipName, 'application/zip');
  return zipName;
}
