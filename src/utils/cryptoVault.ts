import { PDFDocument, PDFName } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PdfMetadataInfo, RedactionBox } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const VAULT_MAGIC = new TextEncoder().encode('NXVAULT1'); // 8 bytes
const SALT_LEN = 16;
const IV_LEN = 12;
const PBKDF2_ITERATIONS = 250_000;

async function deriveAesKey(
  password: string,
  salt: Uint8Array,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new Uint8Array(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usage
  );
}

export async function encryptFileWithPassword(
  fileBytes: Uint8Array,
  originalFileName: string,
  password: string
): Promise<Uint8Array> {
  if (!password || password.length < 4) {
    throw new Error('Password must be at least 4 characters long.');
  }

  const salt = window.crypto.getRandomValues(new Uint8Array(SALT_LEN));
  const iv = window.crypto.getRandomValues(new Uint8Array(IV_LEN));
  const key = await deriveAesKey(password, salt, ['encrypt']);

  const nameBytes = new TextEncoder().encode(originalFileName);
  const nameLen = Math.min(65535, nameBytes.length);
  const payload = new Uint8Array(2 + nameLen + fileBytes.byteLength);
  new DataView(payload.buffer).setUint16(0, nameLen, false);
  payload.set(nameBytes.subarray(0, nameLen), 2);
  payload.set(fileBytes, 2 + nameLen);

  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv) },
    key,
    payload
  );
  const cipherBytes = new Uint8Array(cipherBuffer);

  const out = new Uint8Array(
    VAULT_MAGIC.length + SALT_LEN + IV_LEN + cipherBytes.byteLength
  );
  let offset = 0;
  out.set(VAULT_MAGIC, offset);
  offset += VAULT_MAGIC.length;
  out.set(salt, offset);
  offset += SALT_LEN;
  out.set(iv, offset);
  offset += IV_LEN;
  out.set(cipherBytes, offset);

  return out;
}

export async function decryptFileWithPassword(
  vaultBytes: Uint8Array,
  password: string
): Promise<{ fileName: string; data: Uint8Array }> {
  const minLength = VAULT_MAGIC.length + SALT_LEN + IV_LEN + 18;
  if (vaultBytes.byteLength < minLength) {
    throw new Error('File is not a valid NexusVault encrypted archive.');
  }

  for (let i = 0; i < VAULT_MAGIC.length; i++) {
    if (vaultBytes[i] !== VAULT_MAGIC[i]) {
      throw new Error('Unrecognized encrypted file header. Expected a .vault or .nxvault file.');
    }
  }

  let offset = VAULT_MAGIC.length;
  const salt = vaultBytes.slice(offset, offset + SALT_LEN);
  offset += SALT_LEN;
  const iv = vaultBytes.slice(offset, offset + IV_LEN);
  offset += IV_LEN;
  const cipherBytes = vaultBytes.slice(offset);

  const key = await deriveAesKey(password, salt, ['decrypt']);

  let plainBuffer: ArrayBuffer;
  try {
    plainBuffer = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(iv) },
      key,
      cipherBytes
    );
  } catch {
    throw new Error('Incorrect password or corrupted encrypted file.');
  }

  const plainBytes = new Uint8Array(plainBuffer);
  const nameLen = new DataView(plainBytes.buffer).getUint16(0, false);
  const fileName =
    new TextDecoder().decode(plainBytes.subarray(2, 2 + nameLen)) || 'decrypted-file';
  const data = plainBytes.slice(2 + nameLen);

  return { fileName, data };
}

export async function inspectPdfMetadata(pdfBytes: Uint8Array): Promise<PdfMetadataInfo> {
  const pdfDoc = await PDFDocument.load(pdfBytes, {
    ignoreEncryption: true,
    updateMetadata: false,
  });

  const cDate = pdfDoc.getCreationDate();
  const mDate = pdfDoc.getModificationDate();
  const hasXmp = Boolean(pdfDoc.catalog.get(PDFName.of('Metadata')));

  return {
    title: pdfDoc.getTitle() || '',
    author: pdfDoc.getAuthor() || '',
    subject: pdfDoc.getSubject() || '',
    keywords: pdfDoc.getKeywords() || '',
    creator: pdfDoc.getCreator() || '',
    producer: pdfDoc.getProducer() || '',
    creationDate: cDate ? cDate.toISOString() : '',
    modificationDate: mDate ? mDate.toISOString() : '',
    hasXmpMetadata: hasXmp,
    pageCount: pdfDoc.getPageCount(),
  };
}

export async function stripAllPdfMetadata(pdfBytes: Uint8Array): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(pdfBytes, {
    ignoreEncryption: true,
    updateMetadata: false,
  });

  // Build a fresh document copying pages cleanly without XMP or residual Info tags
  const cleanDoc = await PDFDocument.create({ updateMetadata: false });
  const indices = srcDoc.getPageIndices();
  const copiedPages = await cleanDoc.copyPages(srcDoc, indices);
  for (const p of copiedPages) {
    cleanDoc.addPage(p);
  }

  cleanDoc.setTitle('');
  cleanDoc.setAuthor('');
  cleanDoc.setSubject('');
  cleanDoc.setKeywords([]);
  cleanDoc.setCreator('');
  cleanDoc.setProducer('');
  cleanDoc.catalog.delete(PDFName.of('Metadata'));
  delete cleanDoc.context.trailerInfo.Info;

  return cleanDoc.save();
}

export async function flattenRedactedPdf(
  pdfBytes: Uint8Array,
  redactions: RedactionBox[],
  renderScale = 2.0,
  onProgress?: (page: number, total: number) => void
): Promise<Uint8Array> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes) });
  const pdf = await loadingTask.promise;
  const outDoc = await PDFDocument.create({ updateMetadata: false });

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      onProgress?.(pageNum, pdf.numPages);
      const page = await pdf.getPage(pageNum);
      const baseVp = page.getViewport({ scale: 1 });
      const renderVp = page.getViewport({ scale: renderScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderVp.width));
      canvas.height = Math.max(1, Math.floor(renderVp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport: renderVp, canvas }).promise;

      // Burn opaque black redaction rectangles permanently onto pixel buffer
      const pageBoxes = redactions.filter((r) => r.pageNumber === pageNum);
      ctx.fillStyle = '#000000';
      for (const box of pageBoxes) {
        const rx = Math.round(box.xRatio * canvas.width);
        const ry = Math.round(box.yRatio * canvas.height);
        const rw = Math.round(box.wRatio * canvas.width);
        const rh = Math.round(box.hRatio * canvas.height);
        ctx.fillRect(rx, ry, rw, rh);
      }

      const pngBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => {
          if (b) resolve(b);
          else reject(new Error(`Failed flattening page ${pageNum}.`));
        }, 'image/png');
      });

      const embeddedPng = await outDoc.embedPng(new Uint8Array(await pngBlob.arrayBuffer()));
      const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
      newPage.drawImage(embeddedPng, {
        x: 0,
        y: 0,
        width: baseVp.width,
        height: baseVp.height,
      });
    }
  } finally {
    await loadingTask.destroy();
  }

  delete outDoc.context.trailerInfo.Info;
  return outDoc.save();
}

export async function compressPdfBytes(
  pdfBytes: Uint8Array,
  quality: number,
  renderScale: number
): Promise<{ compressedBytes: Uint8Array; originalSize: number; compressedSize: number }> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes) });
  const pdf = await loadingTask.promise;
  const outDoc = await PDFDocument.create({ updateMetadata: false });

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const baseVp = page.getViewport({ scale: 1 });
      const renderVp = page.getViewport({ scale: renderScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderVp.width));
      canvas.height = Math.max(1, Math.floor(renderVp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport: renderVp, canvas }).promise;

      const jpgBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => {
            if (b) resolve(b);
            else reject(new Error(`Failed compressing page ${pageNum}.`));
          },
          'image/jpeg',
          quality
        );
      });

      const embeddedJpg = await outDoc.embedJpg(new Uint8Array(await jpgBlob.arrayBuffer()));
      const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
      newPage.drawImage(embeddedJpg, {
        x: 0,
        y: 0,
        width: baseVp.width,
        height: baseVp.height,
      });
    }
  } finally {
    await loadingTask.destroy();
  }

  const compressedBytes = await outDoc.save({ useObjectStreams: true });
  return {
    compressedBytes,
    originalSize: pdfBytes.byteLength,
    compressedSize: compressedBytes.byteLength,
  };
}
