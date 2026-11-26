import type { AiDocumentFile, ExtractedTable } from '../types';
import { getPdfPageCount } from './pdfClient';
import { sanitizeFileName } from './securitySanitizers';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(''));
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizeFileName(filename, 'download');
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function normalizeAiMimeType(file: File): string {
  if (file.type && file.type !== 'application/octet-stream') {
    if (file.type === 'image/jpg') return 'image/jpeg';
    return file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'text/markdown';
  if (lower.endsWith('.csv')) return 'text/csv';
  return 'text/plain';
}

export async function prepareAiDocumentFile(file: File): Promise<AiDocumentFile> {
  const mimeType = normalizeAiMimeType(file);
  const allowed = new Set([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'text/plain',
    'text/markdown',
    'text/csv',
  ]);

  if (!allowed.has(mimeType)) {
    throw new Error(
      `Unsupported format for "${file.name}". Please upload PDF, PNG, JPG, WEBP, Markdown, CSV, or TXT.`
    );
  }

  const buffer = await file.arrayBuffer();
  const base64 = arrayBufferToBase64(buffer);
  const bytes = new Uint8Array(buffer);

  let pageCount = 1;
  let objectUrl: string | undefined;
  let textPreview: string | undefined;

  if (mimeType === 'application/pdf') {
    pageCount = await getPdfPageCount(bytes);
  } else if (mimeType.startsWith('image/')) {
    objectUrl = URL.createObjectURL(file);
  } else if (mimeType.startsWith('text/')) {
    textPreview = await file.text();
  }

  const safeName = sanitizeFileName(file.name, 'document');
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    fileName: safeName,
    mimeType,
    sizeBytes: file.size,
    base64,
    objectUrl,
    bytes,
    textPreview,
    pageCount,
  };
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function tableToCsvString(table: ExtractedTable): string {
  const lines: string[] = [];
  if (table.headers.length > 0) {
    lines.push(table.headers.map(escapeCsvCell).join(','));
  }
  for (const row of table.rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\r\n');
}

export function allTablesToCsvString(tables: ExtractedTable[]): string {
  return tables
    .map((table) => {
      const header = `# ${table.tableName} (Page ${table.pageNumber})`;
      return `${header}\r\n${tableToCsvString(table)}`;
    })
    .join('\r\n\r\n');
}
