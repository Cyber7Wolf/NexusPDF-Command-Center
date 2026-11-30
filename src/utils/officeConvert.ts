import mammoth from 'mammoth';
import { Document, HeadingLevel, Packer, PageBreak, Paragraph, TextRun } from 'docx';
import ExcelJS from 'exceljs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { buildPdfFromTextOrMarkdown } from './pdfClient';
import { sanitizeFileName, sanitizeHtml } from './securitySanitizers';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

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

// ==========================================
// 1. DOCX / MD / TXT -> Preview & PDF
// ==========================================
export async function parseDocxToHtmlAndText(
  file: File
): Promise<{ html: string; markdownText: string; warnings: string[] }> {
  const buffer = await file.arrayBuffer();
  const htmlResult = await mammoth.convertToHtml({ arrayBuffer: buffer });
  const cleanHtml = sanitizeHtml(htmlResult.value);

  // Convert sanitized HTML tags from mammoth into clean Markdown-like lines for PDF rendering
  const doc = new DOMParser().parseFromString(cleanHtml, 'text/html');
  const lines: string[] = [];

  const walk = (node: ChildNode) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();

    if (tag === 'h1' && txt) {
      lines.push(`# ${txt}`, '');
    } else if (tag === 'h2' && txt) {
      lines.push(`## ${txt}`, '');
    } else if ((tag === 'h3' || tag === 'h4') && txt) {
      lines.push(`### ${txt}`, '');
    } else if (tag === 'li' && txt) {
      lines.push(`- ${txt}`);
    } else if (tag === 'p') {
      if (txt) lines.push(txt, '');
    } else if (tag === 'ul' || tag === 'ol') {
      Array.from(el.children).forEach(walk);
      lines.push('');
    } else if (tag === 'table') {
      const rows = Array.from(el.querySelectorAll('tr'));
      rows.forEach((r) => {
        const cells = Array.from(r.querySelectorAll('th, td')).map((c) =>
          (c.textContent || '').replace(/\s+/g, ' ').trim()
        );
        if (cells.length) lines.push(cells.join('  |  '));
      });
      lines.push('');
    } else {
      Array.from(el.childNodes).forEach(walk);
    }
  };

  Array.from(doc.body.childNodes).forEach(walk);

  const markdownText =
    lines.join('\n').trim() ||
    (await mammoth.extractRawText({ arrayBuffer: buffer })).value;

  return {
    html: cleanHtml,
    markdownText,
    warnings: htmlResult.messages.map((m) => m.message),
  };
}

export async function exportDocumentContentToPdf(
  content: string,
  title: string,
  pageSize: 'a4' | 'letter' = 'a4',
  fontSize = 11
): Promise<Uint8Array> {
  return buildPdfFromTextOrMarkdown(content, {
    title,
    pageSize,
    fontSize,
    marginPt: 48,
  });
}

// ==========================================
// 2. PDF -> DOCX (Extract text & build .docx)
// ==========================================
export interface ExtractedPdfPageText {
  pageNumber: number;
  lines: string[];
}

export async function extractPdfPagesText(
  pdfBytes: Uint8Array
): Promise<ExtractedPdfPageText[]> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes) });
  const pdf = await loadingTask.promise;
  const pages: ExtractedPdfPageText[] = [];

  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();

      // Reconstruct lines by Y coordinate grouping
      const rowMap = new Map<number, Array<{ x: number; str: string }>>();
      for (const item of textContent.items) {
        if (!('str' in item) || !item.str) continue;
        const y = Math.round((item.transform?.[5] ?? 0) / 4) * 4;
        const x = item.transform?.[4] ?? 0;
        const existing = rowMap.get(y) || [];
        existing.push({ x, str: item.str });
        rowMap.set(y, existing);
      }

      const sortedY = Array.from(rowMap.keys()).sort((a, b) => b - a);
      const lines: string[] = [];
      for (const y of sortedY) {
        const items = (rowMap.get(y) || []).sort((a, b) => a.x - b.x);
        const line = items
          .map((it) => it.str)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (line) lines.push(line);
      }

      pages.push({ pageNumber: i, lines });
    }
  } finally {
    await loadingTask.destroy();
  }

  return pages;
}

export async function buildDocxFromPages(
  pages: Array<{ pageNumber: number; textLines: string[] }>,
  docTitle: string
): Promise<Blob> {
  const children: Paragraph[] = [
    new Paragraph({
      text: docTitle,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 240 },
    }),
  ];

  pages.forEach((p, idx) => {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: `Page ${p.pageNumber}`,
            bold: true,
            size: 20,
            color: '0E7490',
          }),
        ],
        spacing: { before: 160, after: 120 },
      })
    );

    if (p.textLines.length === 0) {
      children.push(
        new Paragraph({
          text: '(No selectable text on this page)',
          spacing: { after: 120 },
        })
      );
    } else {
      for (const line of p.textLines) {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: line, size: 22 })],
            spacing: { after: 100 },
          })
        );
      }
    }

    if (idx < pages.length - 1) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
  });

  const doc = new Document({
    sections: [{ children }],
  });

  return Packer.toBlob(doc);
}

// ==========================================
// 3. XLSX / CSV -> Sheet Preview & Styled PDF
// ==========================================
export interface ParsedSpreadsheet {
  fileName: string;
  sheetNames: string[];
  sheets: Record<string, string[][]>;
}

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (csvText[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function formatExcelCellValue(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value instanceof Date) {
    return value.toISOString().split('T')[0];
  }
  if (typeof value === 'object') {
    if ('text' in value && typeof value.text === 'string') return value.text;
    if ('result' in value && value.result !== undefined && value.result !== null) {
      return String(value.result);
    }
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || '').join('');
    }
  }
  return String(value);
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedSpreadsheet> {
  const safeName = sanitizeFileName(file.name, 'spreadsheet');
  const lower = safeName.toLowerCase();

  if (lower.endsWith('.xls')) {
    throw new Error(
      'Legacy binary .xls spreadsheets are disabled for security reasons. Please export as .xlsx or .csv and upload again.'
    );
  }

  const sheets: Record<string, string[][]> = {};
  const sheetNames: string[] = [];

  if (lower.endsWith('.csv')) {
    const rawRows = parseCsvRows(await file.text());
    const maxCols = rawRows.reduce((m, r) => Math.max(m, r.length), 0);
    sheets['Sheet1'] = rawRows.map((r) => {
      const normalized: string[] = [];
      for (let c = 0; c < maxCols; c++) normalized.push(String(r[c] ?? ''));
      return normalized;
    });
    sheetNames.push('Sheet1');
    return { fileName: safeName, sheetNames, sheets };
  }

  const buffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  workbook.worksheets.forEach((ws, idx) => {
    const name = ws.name || `Sheet${idx + 1}`;
    sheetNames.push(name);
    const rows: string[][] = [];
    let maxCols = 0;

    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals: string[] = [];
      const rowLen = Math.max(row.cellCount, row.actualCellCount);
      for (let c = 1; c <= rowLen; c++) {
        const cell = row.getCell(c);
        vals.push(cell.text || formatExcelCellValue(cell.value));
      }
      maxCols = Math.max(maxCols, vals.length);
      rows.push(vals);
    });

    sheets[name] = rows.map((r) => {
      const normalized: string[] = [];
      for (let c = 0; c < maxCols; c++) {
        normalized.push(String(r[c] ?? ''));
      }
      return normalized;
    });
  });

  return {
    fileName: safeName,
    sheetNames,
    sheets,
  };
}

export async function exportTablesToXlsxBytes(
  tables: Array<{ tableName?: string; headers: string[]; rows: string[][] }>
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const usedNames = new Set<string>();

  if (tables.length === 0) {
    const ws = wb.addWorksheet('Summary');
    ws.addRow(['No tables found']);
  } else {
    tables.forEach((tbl, idx) => {
      let baseName =
        (tbl.tableName || `Table_${idx + 1}`)
          .replace(/[\\/?*[\]:]/g, '')
          .trim()
          .slice(0, 28) || `Table_${idx + 1}`;
      if (usedNames.has(baseName)) {
        baseName = `${baseName.slice(0, 24)}_${idx + 1}`;
      }
      usedNames.add(baseName);

      const ws = wb.addWorksheet(baseName);
      if (tbl.headers.length > 0) {
        const headerRow = ws.addRow(tbl.headers);
        headerRow.font = { bold: true };
      }
      tbl.rows.forEach((row) => {
        ws.addRow(row);
      });
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export async function buildStyledTablePdfFromSheet(
  rows: string[][],
  sheetName: string,
  title: string,
  orientation: 'landscape' | 'portrait' = 'landscape'
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const bodyFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageW = orientation === 'landscape' ? 841.89 : 595.28;
  const pageH = orientation === 'landscape' ? 595.28 : 841.89;
  const margin = 36;
  const tableWidth = pageW - margin * 2;

  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  const colCount = Math.max(
    1,
    nonEmptyRows.reduce((m, r) => Math.max(m, r.length), 0)
  );
  const colWidth = tableWidth / colCount;
  const fontSize = colCount > 8 ? 7.5 : colCount > 5 ? 8.5 : 9.5;
  const rowHeight = Math.max(18, fontSize * 2.1);

  const truncateToWidth = (txt: string, font: typeof bodyFont, maxW: number): string => {
    const clean = sanitizeWinAnsi(txt);
    if (font.widthOfTextAtSize(clean, fontSize) <= maxW) return clean;
    let trimmed = clean;
    while (trimmed.length > 1 && font.widthOfTextAtSize(`${trimmed}...`, fontSize) > maxW) {
      trimmed = trimmed.slice(0, -1);
    }
    return trimmed.length > 1 ? `${trimmed}...` : trimmed;
  };

  let page = pdfDoc.addPage([pageW, pageH]);
  let cursorY = pageH - margin;

  const drawTitleHeader = () => {
    page.drawText(sanitizeWinAnsi(`${title} — ${sheetName}`), {
      x: margin,
      y: cursorY,
      size: 13,
      font: boldFont,
      color: rgb(0.06, 0.1, 0.18),
    });
    cursorY -= 20;
  };

  const drawRow = (cells: string[], isHeader: boolean, rowIdx: number) => {
    if (cursorY - rowHeight < margin + 16) {
      page = pdfDoc.addPage([pageW, pageH]);
      cursorY = pageH - margin;
      if (!isHeader && nonEmptyRows[0]) {
        drawRow(nonEmptyRows[0], true, 0);
      }
    }

    const yBottom = cursorY - rowHeight;
    if (isHeader) {
      page.drawRectangle({
        x: margin,
        y: yBottom,
        width: tableWidth,
        height: rowHeight,
        color: rgb(0.07, 0.13, 0.22),
      });
    } else if (rowIdx % 2 === 1) {
      page.drawRectangle({
        x: margin,
        y: yBottom,
        width: tableWidth,
        height: rowHeight,
        color: rgb(0.95, 0.97, 0.99),
      });
    }

    page.drawRectangle({
      x: margin,
      y: yBottom,
      width: tableWidth,
      height: rowHeight,
      borderWidth: 0.4,
      borderColor: rgb(0.82, 0.86, 0.9),
    });

    for (let c = 0; c < colCount; c++) {
      const cellVal = cells[c] ?? '';
      const font = isHeader ? boldFont : bodyFont;
      const fitted = truncateToWidth(cellVal, font, Math.max(12, colWidth - 8));
      page.drawText(fitted, {
        x: margin + c * colWidth + 4,
        y: yBottom + (rowHeight - fontSize) / 2 + 1,
        size: fontSize,
        font,
        color: isHeader ? rgb(0.95, 0.98, 1) : rgb(0.12, 0.16, 0.23),
      });
    }

    cursorY = yBottom;
  };

  drawTitleHeader();
  if (nonEmptyRows.length === 0) {
    page.drawText('No data rows found in selected sheet.', {
      x: margin,
      y: cursorY - 14,
      size: 10,
      font: bodyFont,
      color: rgb(0.4, 0.45, 0.52),
    });
  } else {
    nonEmptyRows.forEach((row, idx) => drawRow(row, idx === 0, idx));
  }

  // Page X of Y footers
  const pages = pdfDoc.getPages();
  pages.forEach((p, idx) => {
    const label = `Page ${idx + 1} of ${pages.length}`;
    const w = bodyFont.widthOfTextAtSize(label, 8.5);
    p.drawText(label, {
      x: (pageW - w) / 2,
      y: 16,
      size: 8.5,
      font: bodyFont,
      color: rgb(0.45, 0.5, 0.58),
    });
  });

  return pdfDoc.save();
}

// ==========================================
// 4. PDF -> PNG or JPG Exporter
// ==========================================
export interface ExportedRasterPage {
  pageNumber: number;
  fileName: string;
  dataUrl: string;
  blob: Blob;
  width: number;
  height: number;
}

export async function exportPdfToRasterImages(
  pdfBytes: Uint8Array,
  baseName: string,
  format: 'png' | 'jpg',
  scale = 2
): Promise<ExportedRasterPage[]> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes) });
  const pdf = await loadingTask.promise;
  const results: ExportedRasterPage[] = [];
  const safeBase =
    sanitizeFileName(baseName, 'document').replace(/\.pdf$/i, '') || 'document';
  const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';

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

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error(`Failed encoding page ${i}.`))),
          mime,
          format === 'jpg' ? 0.92 : undefined
        );
      });

      results.push({
        pageNumber: i,
        fileName: `${safeBase}-page-${String(i).padStart(2, '0')}.${format}`,
        dataUrl: canvas.toDataURL(mime, format === 'jpg' ? 0.92 : undefined),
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
