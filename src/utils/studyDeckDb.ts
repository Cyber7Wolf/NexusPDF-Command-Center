import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { BookRecord, CardReviewStatus, StudyDeckRecord } from '../types';
import {
  ZIP_MAX_FILES,
  ZIP_MAX_UNCOMPRESSED_BYTES,
  sanitizeHtml,
} from './securitySanitizers';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const DB_NAME = 'nexuspdf_study_v1';
const STORE_NAME = 'decks';
const DB_VERSION = 1;

function openStudyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open Study Lab IndexedDB.'));
  });
}

export async function getAllStudyDecks(): Promise<StudyDeckRecord[]> {
  const db = await openStudyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const rows = (req.result as StudyDeckRecord[]) || [];
      rows.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(rows);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to load study decks.'));
  });
}

export async function saveStudyDeck(deck: StudyDeckRecord): Promise<void> {
  const db = await openStudyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({
      ...deck,
      updatedAt: Date.now(),
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save study deck.'));
  });
}

export async function deleteStudyDeck(id: string): Promise<void> {
  const db = await openStudyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete study deck.'));
  });
}

export async function clearAllStudyDecks(): Promise<void> {
  const db = await openStudyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to clear study decks.'));
  });
}

export async function updateCardReviewStatus(
  deckId: string,
  cardId: string,
  status: CardReviewStatus
): Promise<StudyDeckRecord | null> {
  const decks = await getAllStudyDecks();
  const target = decks.find((d) => d.id === deckId);
  if (!target) return null;

  const updated: StudyDeckRecord = {
    ...target,
    updatedAt: Date.now(),
    cards: target.cards.map((c) =>
      c.id === cardId
        ? {
            ...c,
            status,
            reviewCount: (c.reviewCount || 0) + 1,
            lastReviewedAt: Date.now(),
          }
        : c
    ),
  };
  await saveStudyDeck(updated);
  return updated;
}

/**
 * Extracts structured page- or chapter-tagged text from an IndexedDB BookRecord
 * (.epub, .pdf, .md, or .txt) so Gemini Study & Quiz Lab can cite exact page/chapter references.
 */
export async function extractBookTextForStudy(book: BookRecord): Promise<string> {
  if (book.format === 'md' || book.format === 'txt') {
    const raw = new TextDecoder().decode(new Uint8Array(book.fileBuffer));
    const chunks = raw.split(/\n{2,}/);
    const pages: string[] = [];
    let current = '';
    for (const p of chunks) {
      if (current.length + p.length > 2600 && current) {
        pages.push(current);
        current = p;
      } else {
        current = current ? `${current}\n\n${p}` : p;
      }
    }
    if (current) pages.push(current);
    return pages.map((pg, idx) => `[Page ${idx + 1}]\n${pg}`).join('\n\n');
  }

  if (book.format === 'pdf') {
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(book.fileBuffer.slice(0)) });
    const pdf = await loadingTask.promise;
    const sections: string[] = [];
    try {
      const limit = Math.min(pdf.numPages, 40);
      for (let i = 1; i <= limit; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const text = content.items
          .map((it) => ('str' in it ? it.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (text) {
          sections.push(`[Page ${i}]\n${text}`);
        }
      }
    } finally {
      await loadingTask.destroy();
    }
    return sections.join('\n\n');
  }

  // EPUB extraction via JSZip with safety limits and DOMPurify sanitization
  const zip = await JSZip.loadAsync(book.fileBuffer.slice(0));
  const allEntries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (allEntries.length > ZIP_MAX_FILES * 2) {
    throw new Error('EPUB archive exceeds maximum safe entry count.');
  }
  const xhtmlFiles = allEntries
    .filter((entry) => /\.(xhtml|html|htm)$/i.test(entry.name))
    .filter((entry) => !/nav\.xhtml$/i.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  const sections: string[] = [];
  const parser = new DOMParser();
  let totalRead = 0;

  for (let i = 0; i < xhtmlFiles.length; i++) {
    const rawHtml = await xhtmlFiles[i].async('string');
    totalRead += rawHtml.length;
    if (totalRead > ZIP_MAX_UNCOMPRESSED_BYTES) break;
    const cleanHtml = sanitizeHtml(rawHtml);
    const doc = parser.parseFromString(cleanHtml, 'text/html');
    const cleanText = (doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
    if (cleanText) {
      sections.push(`[Page ${i + 1} · ${xhtmlFiles[i].name}]\n${cleanText}`);
    }
  }

  return sections.join('\n\n');
}
