import JSZip from 'jszip';
import ePub from 'epubjs';
import * as pdfjsLib from 'pdfjs-dist';
import type { BookRecord } from '../types';
import { isSafeRasterDataUrl, sanitizeFileName } from './securitySanitizers';

const DB_NAME = 'nexuspdf_bookshelf_v1';
const STORE_NAME = 'books';
const DB_VERSION = 1;

function openBooksDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('lastOpenedAt', 'lastOpenedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB bookshelf.'));
  });
}

export async function getAllBooks(): Promise<BookRecord[]> {
  const db = await openBooksDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = (req.result as BookRecord[]) || [];
      rows.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
      resolve(rows);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to load books.'));
  });
}

export async function getBookById(id: string): Promise<BookRecord | null> {
  const db = await openBooksDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve((req.result as BookRecord) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to load book.'));
  });
}

export async function saveBook(book: BookRecord): Promise<void> {
  const db = await openBooksDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(book);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save book.'));
  });
}

export async function deleteBookById(id: string): Promise<void> {
  const db = await openBooksDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete book.'));
  });
}

export async function clearAllBooks(): Promise<void> {
  const db = await openBooksDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to clear books store.'));
  });
}

async function blobUrlToDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed reading cover blob.'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function importBookFromBuffer(
  buffer: ArrayBuffer,
  fileName: string
): Promise<BookRecord> {
  const safeFileName = sanitizeFileName(fileName, 'book');
  const lower = safeFileName.toLowerCase();
  const isEpub = lower.endsWith('.epub');
  const isPdf = lower.endsWith('.pdf');
  const isMd = lower.endsWith('.md') || lower.endsWith('.markdown');
  const isTxt = lower.endsWith('.txt');

  if (!isEpub && !isPdf && !isMd && !isTxt) {
    throw new Error('Supported book formats: .epub, .pdf, .md, and .txt.');
  }

  let title = safeFileName.replace(/\.(epub|pdf|md|markdown|txt)$/i, '');
  let author = isMd || isTxt ? 'Local Manuscript' : 'Unknown Author';
  let coverUrl: string | null = null;
  let totalPages = 1;

  if (isEpub) {
    const book = ePub(buffer.slice(0));
    try {
      await book.ready;
      const meta = await book.loaded.metadata;
      if (meta?.title) title = meta.title;
      if (meta?.creator) author = meta.creator;
      const rawCoverUrl = await book.coverUrl();
      if (rawCoverUrl) {
        coverUrl = await blobUrlToDataUrl(rawCoverUrl);
      }
      const spine = await book.loaded.spine;
      totalPages = Math.max(1, (spine as unknown as { length?: number })?.length ?? 1);
    } catch {
      // Fallback gracefully with filename metadata
    } finally {
      book.destroy();
    }
  } else if (isPdf) {
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer.slice(0)) });
    try {
      const pdf = await loadingTask.promise;
      totalPages = pdf.numPages;
      const meta = await pdf.getMetadata().catch(() => null);
      const info = (meta?.info as Record<string, unknown> | undefined) ?? undefined;
      if (info && typeof info.Title === 'string' && info.Title.trim()) {
        title = info.Title.trim();
      }
      if (info && typeof info.Author === 'string' && info.Author.trim()) {
        author = info.Author.trim();
      }
      const page1 = await pdf.getPage(1);
      const viewport = page1.getViewport({ scale: 0.45 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page1.render({ canvasContext: ctx, viewport, canvas }).promise;
        coverUrl = canvas.toDataURL('image/png');
      }
    } finally {
      await loadingTask.destroy();
    }
  } else {
    const text = new TextDecoder().decode(new Uint8Array(buffer));
    const headingMatch = isMd ? text.match(/^#\s+(.+)$/m) : null;
    if (headingMatch?.[1]) {
      title = headingMatch[1].trim();
    }
    totalPages = Math.max(1, Math.ceil(text.length / 2600));
  }

  const format: BookRecord['format'] = isEpub
    ? 'epub'
    : isPdf
      ? 'pdf'
      : isMd
        ? 'md'
        : 'txt';

  const now = Date.now();
  const record: BookRecord = {
    id: `book-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    author,
    format,
    fileName: safeFileName,
    sizeBytes: buffer.byteLength,
    coverUrl: isSafeRasterDataUrl(coverUrl) ? coverUrl : null,
    fileBuffer: buffer,
    progress: 0,
    lastLocation: isEpub ? '' : '1',
    totalPages,
    addedAt: now,
    lastOpenedAt: now,
    highlights: [],
    bookmarks: [],
  };

  await saveBook(record);
  return record;
}

/**
 * Generates a valid, multi-chapter EPUB 3 archive locally using JSZip so users can test
 * Bionic Reading, highlights, bookmarks, and SpeechSynthesis audio right away.
 */
export async function createSampleEpubBuffer(): Promise<ArrayBuffer> {
  const zip = new JSZip();

  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  const coverSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840" viewBox="0 0 600 840">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#09111f"/>
      <stop offset="100%" stop-color="#0f2537"/>
    </linearGradient>
  </defs>
  <rect width="600" height="840" fill="url(#bg)"/>
  <circle cx="480" cy="180" r="140" fill="#06b6d4" fill-opacity="0.14"/>
  <circle cx="140" cy="680" r="180" fill="#10b981" fill-opacity="0.12"/>
  <rect x="48" y="48" width="504" height="744" fill="none" stroke="#22d3ee" stroke-opacity="0.35" stroke-width="2"/>
  <text x="80" y="250" font-family="sans-serif" font-size="44" font-weight="bold" fill="#f8fafc">The Architecture of</text>
  <text x="80" y="310" font-family="sans-serif" font-size="44" font-weight="bold" fill="#22d3ee">Silent Systems</text>
  <text x="80" y="390" font-family="sans-serif" font-size="22" fill="#94a3b8">Field Notes on Resilient Computing</text>
  <text x="80" y="710" font-family="sans-serif" font-size="20" fill="#34d399">Clara Lindqvist</text>
</svg>`;

  zip.file('OEBPS/cover.svg', coverSvg);

  zip.file(
    'OEBPS/chapter1.xhtml',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Chapter 1: Signal and Silence</title></head>
<body>
  <h1>Chapter 1: Signal and Silence</h1>
  <p>Modern software rarely fails because a single arithmetic operation goes wrong. Instead, complex platforms falter in the quiet seams between memory, storage, and human attention. When interfaces demand constant vigilance, engineers burn cognitive fuel merely monitoring dashboards rather than solving structural problems.</p>
  <p>Local-first architectures reverse this imbalance. By keeping primary data structures close to the user's device, latency drops from hundreds of milliseconds to sub-frame responsiveness. Even when external networks flicker or vanish altogether, an offline workbench continues operating with calm predictability.</p>
  <p>Consider how a physical drafting table behaves: every tool rests within arm's reach, ink dries directly onto paper without asking permission from a remote coordinator, and nothing interrupts your train of thought.</p>
</body>
</html>`
  );

  zip.file(
    'OEBPS/chapter2.xhtml',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Chapter 2: Typography as Navigation</title></head>
<body>
  <h1>Chapter 2: Typography as Navigation</h1>
  <p>Reading speed depends far more on fixation anchors than raw font decoration. When the eye scans dense technical prose across a glowing display, subtle contrast adjustments and rhythmic line spacing reduce visual fatigue dramatically.</p>
  <p>Bionic reading strategies emphasize the opening consonants and syllables of each word, allowing the visual cortex to complete familiar patterns effortlessly. Combined with deliberate spacing and dark OLED contrast, long-form reading becomes sustainable even during late-night review sessions.</p>
  <p>Audio narration offers a complementary channel. Converting structured chapters into spoken phrases lets readers absorb dense architectural notes while stepping away from the screen.</p>
</body>
</html>`
  );

  zip.file(
    'OEBPS/chapter3.xhtml',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Chapter 3: Zero-Knowledge Vaults</title></head>
<body>
  <h1>Chapter 3: Zero-Knowledge Vaults</h1>
  <p>True document privacy requires cryptographic guarantees rather than policy promises. When sensitive contracts or financial ledgers leave a workstation, every residual author tag, revision timestamp, and embedded preview bitmap can leak context unintentionally.</p>
  <p>By flattening redacted regions directly into raster pixels and sealing archives with authenticated AES-GCM keys derived locally in browser memory, individuals retain complete custody of their records from creation to archival.</p>
</body>
</html>`
  );

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Table of Contents</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
    <ol>
      <li><a href="chapter1.xhtml">Chapter 1: Signal and Silence</a></li>
      <li><a href="chapter2.xhtml">Chapter 2: Typography as Navigation</a></li>
      <li><a href="chapter3.xhtml">Chapter 3: Zero-Knowledge Vaults</a></li>
    </ol>
  </nav>
</body>
</html>`
  );

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:uuid:nexuspdf-sample-001</dc:identifier>
    <dc:title>The Architecture of Silent Systems</dc:title>
    <dc:creator>Clara Lindqvist</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">2026-11-25T00:00:00Z</meta>
    <meta name="cover" content="cover-img"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="cover-img" href="cover.svg" media-type="image/svg+xml" properties="cover-image"/>
    <item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="chapter2.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch3" href="chapter3.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
    <itemref idref="ch3"/>
  </spine>
</package>`
  );

  return zip.generateAsync({ type: 'arraybuffer' });
}
