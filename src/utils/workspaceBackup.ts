import JSZip from 'jszip';
import type {
  BookRecord,
  ReaderTheme,
  SavedSignatureItem,
  StudyDeckRecord,
  WorkflowPipeline,
} from '../types';
import { clearAllBooks, getAllBooks, saveBook } from './bookshelfDb';
import { clearAllStudyDecks, getAllStudyDecks, saveStudyDeck } from './studyDeckDb';
import { loadSavedPipelines, persistSavedPipelines, STARTER_PIPELINES } from './pipelineRunner';
import { arrayBufferToBase64, base64ToArrayBuffer } from './fileHelpers';
import {
  ZIP_MAX_UNCOMPRESSED_BYTES,
  isSafeRasterDataUrl,
  sanitizeFileName,
  stripDangerousObjectKeys,
} from './securitySanitizers';

export const WORKSPACE_RESTORED_EVENT = 'omnidoc:workspace-restored';
export const READER_PREFS_KEY = 'omnidoc_reader_prefs_v1';
const SAVED_SIGS_KEY = 'nexus_saved_signatures_v1';
const PIPELINES_STORAGE_KEY = 'nexus_workflow_pipelines_v1';

export interface ReaderPreferences {
  theme: ReaderTheme;
  fontSize: number;
  lineSpacing: 1.4 | 1.65 | 2.0;
  bionicReading: boolean;
  pdfViewMode: 'canvas' | 'reflow';
}

export const DEFAULT_READER_PREFS: ReaderPreferences = {
  theme: 'dark',
  fontSize: 17,
  lineSpacing: 1.65,
  bionicReading: false,
  pdfViewMode: 'canvas',
};

export function loadReaderPrefs(): ReaderPreferences {
  try {
    const raw = localStorage.getItem(READER_PREFS_KEY);
    if (!raw) return DEFAULT_READER_PREFS;
    const parsed = JSON.parse(raw) as Partial<ReaderPreferences>;
    const theme: ReaderTheme =
      parsed.theme === 'dark' ||
      parsed.theme === 'oled' ||
      parsed.theme === 'sepia' ||
      parsed.theme === 'daylight'
        ? parsed.theme
        : DEFAULT_READER_PREFS.theme;
    const lineSpacing: 1.4 | 1.65 | 2.0 =
      parsed.lineSpacing === 1.4 || parsed.lineSpacing === 1.65 || parsed.lineSpacing === 2.0
        ? parsed.lineSpacing
        : DEFAULT_READER_PREFS.lineSpacing;
    const fontSize =
      typeof parsed.fontSize === 'number' && parsed.fontSize >= 12 && parsed.fontSize <= 30
        ? parsed.fontSize
        : DEFAULT_READER_PREFS.fontSize;
    return {
      theme,
      fontSize,
      lineSpacing,
      bionicReading: Boolean(parsed.bionicReading),
      pdfViewMode: parsed.pdfViewMode === 'reflow' ? 'reflow' : 'canvas',
    };
  } catch {
    return DEFAULT_READER_PREFS;
  }
}

export function saveReaderPrefs(prefs: ReaderPreferences): void {
  try {
    localStorage.setItem(READER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function loadRawSignatures(): SavedSignatureItem[] {
  try {
    const raw = localStorage.getItem(SAVED_SIGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedSignatureItem[]) : [];
  } catch {
    return [];
  }
}

function persistRawSignatures(items: SavedSignatureItem[]): void {
  try {
    localStorage.setItem(SAVED_SIGS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export interface WorkspaceStorageSummary {
  usageBytes: number;
  quotaBytes: number;
  booksCount: number;
  highlightsCount: number;
  bookmarksCount: number;
  signaturesCount: number;
  decksCount: number;
  pipelinesCount: number;
  booksBytes: number;
}

export async function getWorkspaceStorageSummary(): Promise<WorkspaceStorageSummary> {
  const [books, decks] = await Promise.all([getAllBooks(), getAllStudyDecks()]);
  const signatures = loadRawSignatures();
  const pipelines = loadSavedPipelines();

  let highlightsCount = 0;
  let bookmarksCount = 0;
  let booksBytes = 0;

  for (const b of books) {
    highlightsCount += Array.isArray(b.highlights) ? b.highlights.length : 0;
    bookmarksCount += Array.isArray(b.bookmarks) ? b.bookmarks.length : 0;
    booksBytes += b.sizeBytes || (b.fileBuffer ? b.fileBuffer.byteLength : 0);
  }

  let usageBytes = booksBytes;
  let quotaBytes = 0;

  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      usageBytes = estimate.usage ?? booksBytes;
      quotaBytes = estimate.quota ?? 0;
    } catch {
      // Fallback to calculated sizes
    }
  }

  return {
    usageBytes,
    quotaBytes,
    booksCount: books.length,
    highlightsCount,
    bookmarksCount,
    signaturesCount: signatures.length,
    decksCount: decks.length,
    pipelinesCount: pipelines.length,
    booksBytes,
  };
}

interface SerializedBookRecord extends Omit<BookRecord, 'fileBuffer'> {
  fileBufferBase64: string;
}

export interface OmniDocBackupPayload {
  app: 'OmniDoc Command Center';
  version: 1;
  exportedAt: string;
  localStorage: {
    pipelines: WorkflowPipeline[];
    signatures: SavedSignatureItem[];
    readerPrefs: ReaderPreferences | null;
  };
  indexedDB: {
    books: SerializedBookRecord[];
    studyDecks: StudyDeckRecord[];
  };
}

export interface BackupPreviewSummary {
  exportedAt: string;
  booksCount: number;
  highlightsCount: number;
  bookmarksCount: number;
  signaturesCount: number;
  decksCount: number;
  pipelinesCount: number;
  hasReaderPrefs: boolean;
}

export function buildBackupPreview(payload: OmniDocBackupPayload): BackupPreviewSummary {
  let highlightsCount = 0;
  let bookmarksCount = 0;
  for (const b of payload.indexedDB.books) {
    highlightsCount += Array.isArray(b.highlights) ? b.highlights.length : 0;
    bookmarksCount += Array.isArray(b.bookmarks) ? b.bookmarks.length : 0;
  }
  return {
    exportedAt: payload.exportedAt,
    booksCount: payload.indexedDB.books.length,
    highlightsCount,
    bookmarksCount,
    signaturesCount: payload.localStorage.signatures.length,
    decksCount: payload.indexedDB.studyDecks.length,
    pipelinesCount: payload.localStorage.pipelines.length,
    hasReaderPrefs: Boolean(payload.localStorage.readerPrefs),
  };
}

export async function exportWorkspaceBackupFile(): Promise<{
  blob: Blob;
  fileName: string;
  preview: BackupPreviewSummary;
}> {
  const [books, studyDecks] = await Promise.all([getAllBooks(), getAllStudyDecks()]);
  const signatures = loadRawSignatures();
  const pipelines = loadSavedPipelines();
  const readerPrefs = localStorage.getItem(READER_PREFS_KEY) ? loadReaderPrefs() : null;

  const serializedBooks: SerializedBookRecord[] = books.map((book) => {
    const { fileBuffer, ...rest } = book;
    return {
      ...rest,
      fileBufferBase64: arrayBufferToBase64(fileBuffer),
    };
  });

  const payload: OmniDocBackupPayload = {
    app: 'OmniDoc Command Center',
    version: 1,
    exportedAt: new Date().toISOString(),
    localStorage: {
      pipelines,
      signatures,
      readerPrefs,
    },
    indexedDB: {
      books: serializedBooks,
      studyDecks,
    },
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `omnidoc-workspace-backup-${dateStamp}.omnidoc-backup.json`;

  return {
    blob,
    fileName,
    preview: buildBackupPreview(payload),
  };
}

export async function parseWorkspaceBackupFile(file: File): Promise<{
  payload: OmniDocBackupPayload;
  preview: BackupPreviewSummary;
}> {
  let jsonText = '';

  if (file.name.toLowerCase().endsWith('.zip')) {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const backupEntry = Object.values(zip.files).find(
      (entry) => !entry.dir && /\.(omnidoc-backup\.json|json)$/i.test(entry.name)
    );
    if (!backupEntry) {
      throw new Error('ZIP file does not contain a valid .omnidoc-backup.json file.');
    }
    const meta = (backupEntry as unknown as { _data?: { uncompressedSize?: number } })._data;
    if (
      typeof meta?.uncompressedSize === 'number' &&
      meta.uncompressedSize > ZIP_MAX_UNCOMPRESSED_BYTES
    ) {
      throw new Error('Backup archive exceeds the 100 MB maximum safe size.');
    }
    jsonText = await backupEntry.async('string');
    if (jsonText.length > ZIP_MAX_UNCOMPRESSED_BYTES) {
      throw new Error('Backup JSON exceeds the 100 MB maximum safe size.');
    }
  } else {
    if (file.size > ZIP_MAX_UNCOMPRESSED_BYTES) {
      throw new Error('Backup JSON exceeds the 100 MB maximum safe size.');
    }
    jsonText = await file.text();
  }

  let raw: unknown;
  try {
    raw = stripDangerousObjectKeys(JSON.parse(jsonText));
  } catch {
    throw new Error('Invalid backup file format: unable to parse JSON.');
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid backup payload structure.');
  }

  const candidate = raw as Record<string, unknown>;
  if (candidate.version !== 1 || !candidate.indexedDB || !candidate.localStorage) {
    throw new Error('Unsupported or incomplete OmniDoc backup file (expected version 1 schema).');
  }

  const ls = candidate.localStorage as Record<string, unknown>;
  const idb = candidate.indexedDB as Record<string, unknown>;

  const pipelines = Array.isArray(ls.pipelines)
    ? (ls.pipelines as WorkflowPipeline[]).filter(
        (p) =>
          p &&
          typeof p.id === 'string' &&
          typeof p.name === 'string' &&
          Array.isArray(p.steps)
      )
    : [];

  const signatures = Array.isArray(ls.signatures)
    ? (ls.signatures as SavedSignatureItem[]).filter(
        (s) =>
          s &&
          typeof s.id === 'string' &&
          typeof s.label === 'string' &&
          isSafeRasterDataUrl(s.imageDataUrl)
      )
    : [];

  const rawPrefs =
    ls.readerPrefs && typeof ls.readerPrefs === 'object'
      ? (ls.readerPrefs as Partial<ReaderPreferences>)
      : null;
  const readerPrefs: ReaderPreferences | null = rawPrefs
    ? {
        theme:
          rawPrefs.theme === 'dark' ||
          rawPrefs.theme === 'oled' ||
          rawPrefs.theme === 'sepia' ||
          rawPrefs.theme === 'daylight'
            ? rawPrefs.theme
            : DEFAULT_READER_PREFS.theme,
        fontSize:
          typeof rawPrefs.fontSize === 'number' &&
          rawPrefs.fontSize >= 12 &&
          rawPrefs.fontSize <= 30
            ? rawPrefs.fontSize
            : DEFAULT_READER_PREFS.fontSize,
        lineSpacing:
          rawPrefs.lineSpacing === 1.4 ||
          rawPrefs.lineSpacing === 1.65 ||
          rawPrefs.lineSpacing === 2.0
            ? rawPrefs.lineSpacing
            : DEFAULT_READER_PREFS.lineSpacing,
        bionicReading: Boolean(rawPrefs.bionicReading),
        pdfViewMode: rawPrefs.pdfViewMode === 'reflow' ? 'reflow' : 'canvas',
      }
    : null;

  const rawBooks = Array.isArray(idb.books) ? (idb.books as SerializedBookRecord[]) : [];
  const validBooks: SerializedBookRecord[] = rawBooks
    .filter(
      (b) =>
        b &&
        typeof b.id === 'string' &&
        typeof b.title === 'string' &&
        (b.format === 'epub' || b.format === 'pdf' || b.format === 'md' || b.format === 'txt') &&
        typeof b.fileBufferBase64 === 'string' &&
        /^[A-Za-z0-9+/=\s]+$/.test(b.fileBufferBase64)
    )
    .map((b) => ({
      ...b,
      fileName: sanitizeFileName(b.fileName, 'book'),
      coverUrl: isSafeRasterDataUrl(b.coverUrl) ? b.coverUrl : null,
      highlights: Array.isArray(b.highlights) ? b.highlights : [],
      bookmarks: Array.isArray(b.bookmarks) ? b.bookmarks : [],
    }));

  const studyDecks = Array.isArray(idb.studyDecks)
    ? (idb.studyDecks as StudyDeckRecord[]).filter(
        (d) =>
          d &&
          typeof d.id === 'string' &&
          typeof d.title === 'string' &&
          Array.isArray(d.cards)
      )
    : [];

  const payload: OmniDocBackupPayload = {
    app: 'OmniDoc Command Center',
    version: 1,
    exportedAt: typeof candidate.exportedAt === 'string' ? candidate.exportedAt : new Date().toISOString(),
    localStorage: {
      pipelines,
      signatures,
      readerPrefs,
    },
    indexedDB: {
      books: validBooks,
      studyDecks,
    },
  };

  return {
    payload,
    preview: buildBackupPreview(payload),
  };
}

export function notifyWorkspaceRestored(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WORKSPACE_RESTORED_EVENT));
  }
}

export async function applyWorkspaceBackup(
  payload: OmniDocBackupPayload,
  mode: 'merge' | 'overwrite'
): Promise<BackupPreviewSummary> {
  if (mode === 'overwrite') {
    await Promise.all([clearAllBooks(), clearAllStudyDecks()]);

    for (const sBook of payload.indexedDB.books) {
      const { fileBufferBase64, ...rest } = sBook;
      const fileBuffer = base64ToArrayBuffer(fileBufferBase64);
      await saveBook({
        ...rest,
        fileBuffer,
        sizeBytes: rest.sizeBytes || fileBuffer.byteLength,
      });
    }

    for (const deck of payload.indexedDB.studyDecks) {
      await saveStudyDeck(deck);
    }

    persistRawSignatures(payload.localStorage.signatures);
    persistSavedPipelines(
      payload.localStorage.pipelines.length > 0
        ? payload.localStorage.pipelines
        : STARTER_PIPELINES
    );

    if (payload.localStorage.readerPrefs) {
      saveReaderPrefs(payload.localStorage.readerPrefs);
    } else {
      localStorage.removeItem(READER_PREFS_KEY);
    }
  } else {
    // Smart Merge mode
    const [existingBooks, existingDecks] = await Promise.all([getAllBooks(), getAllStudyDecks()]);
    const existingBooksMap = new Map(existingBooks.map((b) => [b.id, b]));

    for (const sBook of payload.indexedDB.books) {
      const existing = existingBooksMap.get(sBook.id);
      const { fileBufferBase64, ...rest } = sBook;
      if (!existing) {
        const fileBuffer = base64ToArrayBuffer(fileBufferBase64);
        await saveBook({
          ...rest,
          fileBuffer,
          sizeBytes: rest.sizeBytes || fileBuffer.byteLength,
        });
      } else {
        // Merge highlights and bookmarks uniquely by id
        const hlMap = new Map(existing.highlights.map((h) => [h.id, h]));
        for (const h of rest.highlights || []) {
          if (!hlMap.has(h.id)) hlMap.set(h.id, h);
        }
        const bmMap = new Map(existing.bookmarks.map((bm) => [bm.id, bm]));
        for (const bm of rest.bookmarks || []) {
          if (!bmMap.has(bm.id)) bmMap.set(bm.id, bm);
        }
        await saveBook({
          ...existing,
          progress: Math.max(existing.progress, rest.progress || 0),
          lastOpenedAt: Math.max(existing.lastOpenedAt, rest.lastOpenedAt || 0),
          highlights: Array.from(hlMap.values()),
          bookmarks: Array.from(bmMap.values()),
        });
      }
    }

    const existingDecksMap = new Map(existingDecks.map((d) => [d.id, d]));
    for (const deck of payload.indexedDB.studyDecks) {
      const existing = existingDecksMap.get(deck.id);
      if (!existing || deck.updatedAt > existing.updatedAt) {
        await saveStudyDeck(deck);
      }
    }

    const currentSigs = loadRawSignatures();
    const sigIds = new Set(currentSigs.map((s) => s.id));
    const mergedSigs = [...currentSigs];
    for (const sig of payload.localStorage.signatures) {
      if (!sigIds.has(sig.id)) {
        sigIds.add(sig.id);
        mergedSigs.push(sig);
      }
    }
    persistRawSignatures(mergedSigs);

    const currentPipelines = loadSavedPipelines();
    const pipeIds = new Set(currentPipelines.map((p) => p.id));
    const mergedPipelines = [...currentPipelines];
    for (const pipe of payload.localStorage.pipelines) {
      if (!pipeIds.has(pipe.id)) {
        pipeIds.add(pipe.id);
        mergedPipelines.push(pipe);
      }
    }
    persistSavedPipelines(mergedPipelines);

    if (payload.localStorage.readerPrefs && !localStorage.getItem(READER_PREFS_KEY)) {
      saveReaderPrefs(payload.localStorage.readerPrefs);
    }
  }

  notifyWorkspaceRestored();
  return buildBackupPreview(payload);
}

export type ClearableCategory = 'books' | 'decks' | 'signatures' | 'pipelines' | 'all';

export async function clearWorkspaceCategory(category: ClearableCategory): Promise<void> {
  if (category === 'books' || category === 'all') {
    await clearAllBooks();
  }
  if (category === 'decks' || category === 'all') {
    await clearAllStudyDecks();
  }
  if (category === 'signatures' || category === 'all') {
    localStorage.removeItem(SAVED_SIGS_KEY);
  }
  if (category === 'pipelines' || category === 'all') {
    localStorage.removeItem(PIPELINES_STORAGE_KEY);
  }
  if (category === 'all') {
    localStorage.removeItem(READER_PREFS_KEY);
  }
  notifyWorkspaceRestored();
}
