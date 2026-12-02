import React, { useEffect, useMemo, useRef, useState } from 'react';
import ePub from 'epubjs';
import type { Book as EpubBook, Rendition } from 'epubjs';
import * as pdfjsLib from 'pdfjs-dist';
import {
  BookOpen,
  Upload,
  Trash2,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  Highlighter,
  Volume2,
  Play,
  Pause,
  Square,
  Sparkles,
  Eye,
  List,
  X,
  MessageSquarePlus,
  GraduationCap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { StudyQuizLabPanel } from './StudyQuizLabPanel';
import { SampleDemoBar, type SampleDemoAction } from './SampleDemoBar';
import { createSampleTechEpubBuffer } from '../utils/sampleDemoFiles';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();
import type {
  BookBookmark,
  BookHighlight,
  BookRecord,
  ReaderTheme,
} from '../types';
import {
  deleteBookById,
  getAllBooks,
  getBookById,
  importBookFromBuffer,
  saveBook,
} from '../utils/bookshelfDb';
import { formatBytes } from '../utils/fileHelpers';
import { sanitizeEpubIframeDocument, sanitizeFileName } from '../utils/securitySanitizers';
import {
  loadReaderPrefs,
  saveReaderPrefs,
  WORKSPACE_RESTORED_EVENT,
} from '../utils/workspaceBackup';

interface EbookReaderWorkspaceProps {
  onOpenMobileMenu: () => void;
  initialBookId?: string | null;
  onConsumeInitialBookId?: () => void;
  pendingFiles?: File[] | null;
  onConsumePendingFiles?: () => void;
  onSelectSampleDemo?: (action: SampleDemoAction) => Promise<void> | void;
  onNotify?: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

function applyBionicToText(text: string): React.ReactNode[] {
  const parts = text.split(/(\s+)/);
  return parts.map((part, idx) => {
    if (/^\s+$/.test(part) || part.length < 2) {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }
    const splitAt = Math.max(1, Math.ceil(part.length * 0.42));
    return (
      <React.Fragment key={idx}>
        <strong className="font-bold">{part.slice(0, splitAt)}</strong>
        {part.slice(splitAt)}
      </React.Fragment>
    );
  });
}

function applyBionicToIframeDocument(doc: Document): void {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    const parent = node.parentElement;
    if (
      parent &&
      !parent.closest('[data-bionic="1"]') &&
      !['SCRIPT', 'STYLE', 'CODE', 'PRE'].includes(parent.tagName) &&
      node.nodeValue &&
      node.nodeValue.trim().length > 0
    ) {
      textNodes.push(node as Text);
    }
    node = walker.nextNode();
  }

  for (const tNode of textNodes) {
    const raw = tNode.nodeValue || '';
    const tokens = raw.split(/(\s+)/);
    const frag = doc.createDocumentFragment();

    for (const token of tokens) {
      if (/^\s+$/.test(token) || token.length < 2) {
        frag.appendChild(doc.createTextNode(token));
      } else {
        const splitAt = Math.max(1, Math.ceil(token.length * 0.42));
        const strong = doc.createElement('strong');
        strong.setAttribute('data-bionic', '1');
        strong.style.fontWeight = '700';
        strong.textContent = token.slice(0, splitAt);
        frag.appendChild(strong);
        frag.appendChild(doc.createTextNode(token.slice(splitAt)));
      }
    }
    tNode.parentNode?.replaceChild(frag, tNode);
  }
}

function paginateTextContent(rawText: string, targetChars = 2600): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n');
  if (!normalized.trim()) return [''];
  const paragraphs = normalized.split(/\n{2,}/);
  const pages: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if (current.length + para.length + 2 > targetChars && current.trim().length > 0) {
      pages.push(current.trim());
      current = para;
    } else {
      current = current ? `${current}\n\n${para}` : para;
    }
  }
  if (current.trim()) pages.push(current.trim());
  return pages.length > 0 ? pages : [''];
}

const FORMAT_BADGE_STYLES: Record<BookRecord['format'], string> = {
  epub: 'bg-[var(--bg-surface)]/90 backdrop-blur-sm border-[var(--accent-border)] text-[var(--accent-primary)]',
  pdf: 'bg-[var(--bg-surface)]/90 backdrop-blur-sm border-[var(--accent-status-border)] text-[var(--accent-status)]',
  md: 'bg-[var(--bg-surface)]/90 backdrop-blur-sm border-[var(--border-strong)] text-[var(--accent-secondary)]',
  txt: 'bg-[var(--bg-surface)]/90 backdrop-blur-sm border-[var(--border-hairline)] text-[var(--text-secondary)]',
};

interface ReaderPdfMeta {
  width: number;
  height: number;
}

interface LazyReaderPdfPageProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy | null;
  pageNumber: number;
  aspect: ReaderPdfMeta;
  zoom: number;
  isWithinWindow: boolean;
  scrollRoot: HTMLElement | null;
  themeFilterClass: string;
  onPageVisible: (pageNum: number) => void;
  registerEl: (pageNum: number, el: HTMLDivElement | null) => void;
}

const LazyReaderPdfPage: React.FC<LazyReaderPdfPageProps> = ({
  pdfDoc,
  pageNumber,
  aspect,
  zoom,
  isWithinWindow,
  scrollRoot,
  themeFilterClass,
  onPageVisible,
  registerEl,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const [isNearViewport, setIsNearViewport] = useState(pageNumber <= 2);
  const [rendered, setRendered] = useState(false);

  const cssWidth = Math.max(160, Math.floor(aspect.width * zoom));
  const cssHeight = Math.max(200, Math.floor(aspect.height * zoom));

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsNearViewport(entry.isIntersecting);
        if (entry.isIntersecting && entry.intersectionRatio >= 0.45) {
          onPageVisible(pageNumber);
        }
      },
      { root: scrollRoot, rootMargin: '400px 0px', threshold: [0, 0.45] }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [scrollRoot, pageNumber, onPageVisible]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!isNearViewport && !isWithinWindow) {
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      if (canvas && canvas.width > 0) {
        canvas.width = 0;
        canvas.height = 0;
        setRendered(false);
      }
      return;
    }

    if (!pdfDoc || !canvas) return;
    let cancelled = false;

    async function draw() {
      if (!pdfDoc || !canvas) return;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssVp = page.getViewport({ scale: zoom });
      const renderVp = page.getViewport({ scale: zoom * dpr });

      canvas.width = Math.max(1, Math.floor(renderVp.width));
      canvas.height = Math.max(1, Math.floor(renderVp.height));
      canvas.style.width = `${Math.floor(cssVp.width)}px`;
      canvas.style.height = `${Math.floor(cssVp.height)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const task = page.render({ canvasContext: ctx, viewport: renderVp, canvas });
      renderTaskRef.current = task;
      await task.promise;
      if (!cancelled) setRendered(true);
    }

    draw().catch(() => {});
    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [pdfDoc, pageNumber, zoom, isNearViewport, isWithinWindow]);

  return (
    <div
      data-reader-page={pageNumber}
      ref={(el) => {
        wrapperRef.current = el;
        registerEl(pageNumber, el);
      }}
      className="flex flex-col items-center gap-1.5"
    >
      <div
        style={{ width: `${cssWidth}px`, height: `${cssHeight}px` }}
        className="relative rounded-xl overflow-hidden shadow-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
      >
        {!rendered && (
          <div className="absolute inset-0 flex items-center justify-center text-xs font-mono tabular-nums text-[var(--text-muted)] animate-pulse">
            Page {pageNumber}
          </div>
        )}
        <canvas
          ref={canvasRef}
          className={`block max-w-full h-auto ${themeFilterClass}`}
        />
      </div>
      <span className="text-[11px] font-mono tabular-nums opacity-60">
        Page {pageNumber}
      </span>
    </div>
  );
};

export const EbookReaderWorkspace: React.FC<EbookReaderWorkspaceProps> = ({
  onOpenMobileMenu,
  initialBookId,
  onConsumeInitialBookId,
  pendingFiles,
  onConsumePendingFiles,
  onSelectSampleDemo,
  onNotify,
}) => {
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [activeBook, setActiveBook] = useState<BookRecord | null>(null);
  const [isLoadingShelf, setIsLoadingShelf] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reader appearance & mode state (persisted in localStorage)
  const initialPrefs = useMemo(() => loadReaderPrefs(), []);
  const [theme, setTheme] = useState<ReaderTheme>(initialPrefs.theme);
  const [fontSize, setFontSize] = useState(initialPrefs.fontSize);
  const [lineSpacing, setLineSpacing] = useState<1.4 | 1.65 | 2.0>(initialPrefs.lineSpacing);
  const [bionicReading, setBionicReading] = useState(initialPrefs.bionicReading);
  const [pdfViewMode, setPdfViewMode] = useState<'canvas' | 'reflow'>(initialPrefs.pdfViewMode);
  const [showDrawer, setShowDrawer] = useState(false);
  const [showStudyLab, setShowStudyLab] = useState(false);
  const [highlightNoteDraft, setHighlightNoteDraft] = useState('');

  useEffect(() => {
    saveReaderPrefs({
      theme,
      fontSize,
      lineSpacing,
      bionicReading,
      pdfViewMode,
    });
  }, [theme, fontSize, lineSpacing, bionicReading, pdfViewMode]);

  // EPUB runtime refs & state
  const epubContainerRef = useRef<HTMLDivElement | null>(null);
  const epubBookRef = useRef<EpubBook | null>(null);
  const epubRenditionRef = useRef<Rendition | null>(null);
  const [epubChapters, setEpubChapters] = useState<Array<{ label: string; href: string }>>([]);
  const [pendingEpubSelection, setPendingEpubSelection] = useState<{
    cfiRange: string;
    text: string;
  } | null>(null);

  // PDF & MD/TXT paginated runtime state
  const pdfScrollRef = useRef<HTMLDivElement | null>(null);
  const [pdfScrollRoot, setPdfScrollRoot] = useState<HTMLElement | null>(null);
  const pdfPageElsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const pdfProxyRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pdfDocProxy, setPdfDocProxy] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pdfPageMeta, setPdfPageMeta] = useState<ReaderPdfMeta[]>([]);
  const [pdfZoom, setPdfZoom] = useState(1.2);
  const [pdfJumpNonce, setPdfJumpNonce] = useState(0);
  const pdfPinchRef = useRef<{
    startDist: number;
    startZoom: number;
    lastMidX: number;
    lastMidY: number;
  } | null>(null);
  const pdfTaskRef = useRef<pdfjsLib.PDFDocumentLoadingTask | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [pdfPageText, setPdfPageText] = useState('');

  // Read-Aloud speechSynthesis state
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState('');
  const [speechRate, setSpeechRate] = useState(1.0);
  const [speechStatus, setSpeechStatus] = useState<'idle' | 'playing' | 'paused'>('idle');
  const speechActiveRef = useRef(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const textPages = useMemo(() => {
    if (!activeBook || (activeBook.format !== 'md' && activeBook.format !== 'txt')) {
      return [];
    }
    const decoded = new TextDecoder().decode(new Uint8Array(activeBook.fileBuffer));
    return paginateTextContent(decoded);
  }, [activeBook?.id, activeBook?.format]);

  // Load bookshelf from IndexedDB and refresh on backup restore/clear
  useEffect(() => {
    let mounted = true;
    const refreshShelf = () => {
      getAllBooks()
        .then((rows) => {
          if (!mounted) return;
          setBooks(rows);
          setActiveBook((prev) =>
            prev ? rows.find((r) => r.id === prev.id) ?? null : null
          );
        })
        .catch((err) => {
          if (mounted) setErrorMsg(err instanceof Error ? err.message : 'Failed loading bookshelf.');
        })
        .finally(() => {
          if (mounted) setIsLoadingShelf(false);
        });
    };

    refreshShelf();

    const onRestored = () => {
      const nextPrefs = loadReaderPrefs();
      setTheme(nextPrefs.theme);
      setFontSize(nextPrefs.fontSize);
      setLineSpacing(nextPrefs.lineSpacing);
      setBionicReading(nextPrefs.bionicReading);
      setPdfViewMode(nextPrefs.pdfViewMode);
      refreshShelf();
    };

    window.addEventListener(WORKSPACE_RESTORED_EVENT, onRestored);
    return () => {
      mounted = false;
      window.removeEventListener(WORKSPACE_RESTORED_EVENT, onRestored);
    };
  }, []);

  // Auto-open book passed via initialBookId (e.g., from Smart Auto-Detect Dropzone)
  useEffect(() => {
    if (!initialBookId) return;
    onConsumeInitialBookId?.();
    getBookById(initialBookId)
      .then((found) => {
        if (found) {
          setBooks((prev) =>
            prev.some((b) => b.id === found.id) ? prev : [found, ...prev]
          );
          setCurrentPage(
            found.format === 'epub'
              ? 1
              : Math.max(1, parseInt(found.lastLocation || '1', 10) || 1)
          );
          setActiveBook(found);
        }
      })
      .catch(() => {});
  }, [initialBookId]);

  // Load system SpeechSynthesis voices
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      if (list.length > 0 && !selectedVoiceUri) {
        const english = list.find((v) => v.lang.startsWith('en')) || list[0];
        setSelectedVoiceUri(english.voiceURI);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
      window.speechSynthesis.cancel();
    };
  }, []);

  const stopSpeech = () => {
    speechActiveRef.current = false;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeechStatus('idle');
  };

  const persistBookUpdate = async (updated: BookRecord) => {
    setActiveBook(updated);
    setBooks((prev) =>
      prev
        .map((b) => (b.id === updated.id ? updated : b))
        .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)
    );
    await saveBook(updated);
  };

  const handleImportFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setIsImporting(true);
    setErrorMsg(null);
    try {
      const added: BookRecord[] = [];
      for (const file of files) {
        const buffer = await file.arrayBuffer();
        const rec = await importBookFromBuffer(buffer, sanitizeFileName(file.name, 'book'));
        added.push(rec);
      }
      setBooks((prev) => [...added, ...prev]);
      if (added.length === 1) {
        setCurrentPage(1);
        setActiveBook(added[0]);
      }
      onNotify?.(
        'success',
        `Imported ${added.length} book${added.length === 1 ? '' : 's'} to offline IndexedDB.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed importing book.';
      setErrorMsg(msg);
      onNotify?.('error', msg);
    } finally {
      setIsImporting(false);
    }
  };

  useEffect(() => {
    if (pendingFiles && pendingFiles.length > 0) {
      const files = [...pendingFiles];
      onConsumePendingFiles?.();
      handleImportFiles(files);
    }
  }, [pendingFiles]);

  const handleLoadSampleEpub = async () => {
    setIsImporting(true);
    setErrorMsg(null);
    try {
      const buffer = await createSampleTechEpubBuffer();
      const rec = await importBookFromBuffer(buffer, 'Future_Tech_Guide.epub');
      setBooks((prev) => [rec, ...prev]);
      setActiveBook(rec);
      onNotify?.(
        'success',
        'Sample E-Book "Future_Tech_Guide.epub" opened! Try Bionic Reading, themes, highlights, or Read-Aloud.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed generating sample EPUB.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleReaderSampleDemo = async (action: SampleDemoAction) => {
    if (action === 'epub') {
      await handleLoadSampleEpub();
      return;
    }
    if (onSelectSampleDemo) {
      await onSelectSampleDemo(action);
    }
  };

  const handleDeleteBook = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await deleteBookById(id);
    setBooks((prev) => prev.filter((b) => b.id !== id));
    if (activeBook?.id === id) {
      stopSpeech();
      setActiveBook(null);
    }
    onNotify?.('info', 'Removed book from local IndexedDB bookshelf.');
  };

  // Open EPUB book when activeBook is EPUB
  useEffect(() => {
    if (!activeBook || activeBook.format !== 'epub') {
      if (epubBookRef.current) {
        epubBookRef.current.destroy();
        epubBookRef.current = null;
        epubRenditionRef.current = null;
      }
      return;
    }

    const container = epubContainerRef.current;
    if (!container) return;
    container.replaceChildren();

    const book = ePub(activeBook.fileBuffer.slice(0));
    epubBookRef.current = book;

    const rendition = book.renderTo(container, {
      width: '100%',
      height: '100%',
      flow: 'paginated',
      spread: 'none',
    });
    epubRenditionRef.current = rendition;

    rendition.themes.register('dark', {
      body: {
        background: '#090D16 !important',
        color: '#e2e8f0 !important',
        'font-family': 'Plus Jakarta Sans, sans-serif !important',
        'line-height': `${lineSpacing} !important`,
        padding: '24px 32px !important',
      },
      'h1, h2, h3': { color: '#f8fafc !important' },
      a: { color: '#06b6d4 !important' },
    });
    rendition.themes.register('oled', {
      body: {
        background: '#000000 !important',
        color: '#e5e7eb !important',
        'font-family': 'Plus Jakarta Sans, sans-serif !important',
        'line-height': `${lineSpacing} !important`,
        padding: '24px 32px !important',
      },
      'h1, h2, h3': { color: '#ffffff !important' },
      a: { color: '#10b981 !important' },
    });
    rendition.themes.register('sepia', {
      body: {
        background: '#f4ecd8 !important',
        color: '#2d2218 !important',
        'font-family': 'Georgia, serif !important',
        'line-height': `${lineSpacing} !important`,
        padding: '24px 32px !important',
      },
      'h1, h2, h3': { color: '#1a130d !important' },
      a: { color: '#0e7490 !important' },
    });
    rendition.themes.register('daylight', {
      body: {
        background: '#f8fafc !important',
        color: '#0f172a !important',
        'font-family': 'Plus Jakarta Sans, sans-serif !important',
        'line-height': `${lineSpacing} !important`,
        padding: '24px 32px !important',
      },
      'h1, h2, h3': { color: '#020617 !important' },
      a: { color: '#0284c7 !important' },
    });

    rendition.themes.select(theme);
    rendition.themes.fontSize(`${fontSize}px`);

    rendition.hooks.content.register((contents: { document: Document }) => {
      if (contents?.document) {
        sanitizeEpubIframeDocument(contents.document);
      }
      if (bionicReading && contents?.document?.body) {
        applyBionicToIframeDocument(contents.document);
      }
    });

    book.loaded.navigation.then((nav) => {
      const flat: Array<{ label: string; href: string }> = [];
      const walk = (
        items: Array<{
          label: string;
          href: string;
          subitems?: Array<{ label: string; href: string }>;
        }>
      ) => {
        for (const item of items) {
          flat.push({ label: item.label.trim(), href: item.href });
          if (item.subitems?.length) walk(item.subitems);
        }
      };
      if (nav?.toc) walk(nav.toc);
      setEpubChapters(flat);
    });

    book.ready
      .then(() => book.locations.generate(1024))
      .catch(() => {});

    rendition.on('selected', (cfiRange: string, contents: { window: Window }) => {
      const sel = contents?.window?.getSelection()?.toString()?.trim() || '';
      if (sel) {
        setPendingEpubSelection({ cfiRange, text: sel });
      }
    });

    rendition.on(
      'relocated',
      (location: { start?: { cfi?: string; percentage?: number } }) => {
        const cfi = location?.start?.cfi || '';
        const pct =
          typeof location?.start?.percentage === 'number'
            ? Math.round(location.start.percentage * 100)
            : activeBook.progress;

        if (cfi) {
          persistBookUpdate({
            ...activeBook,
            lastLocation: cfi,
            progress: Math.max(0, Math.min(100, pct)),
            lastOpenedAt: Date.now(),
          }).catch(() => {});
        }
      }
    );

    const startLoc = activeBook.lastLocation || undefined;
    rendition.display(startLoc).then(() => {
      for (const hl of activeBook.highlights) {
        try {
          rendition.annotations.add('highlight', hl.cfiOrPage, {}, undefined, 'hl', {
            fill:
              hl.color === 'cyan'
                ? '#06b6d4'
                : hl.color === 'emerald'
                  ? '#10b981'
                  : '#facc15',
            'fill-opacity': '0.35',
          });
        } catch {
          // Ignore invalid saved CFI
        }
      }
    });

    return () => {
      setPendingEpubSelection(null);
      book.destroy();
      epubBookRef.current = null;
      epubRenditionRef.current = null;
    };
  }, [activeBook?.id]);

  // Apply theme, font size, line spacing, and bionic reading changes live on EPUB
  useEffect(() => {
    const rendition = epubRenditionRef.current;
    if (!rendition || !activeBook || activeBook.format !== 'epub') return;
    rendition.themes.select(theme);
    rendition.themes.fontSize(`${fontSize}px`);
    rendition.themes.override('line-height', `${lineSpacing}`, true);
  }, [theme, fontSize, lineSpacing]);

  useEffect(() => {
    const rendition = epubRenditionRef.current;
    if (!rendition || !activeBook || activeBook.format !== 'epub') return;
    const loc = rendition.currentLocation() as unknown as {
      start?: { cfi?: string };
    };
    const cfi = loc?.start?.cfi;
    rendition.display(cfi).catch(() => {});
  }, [bionicReading]);

  // Open PDF or MD/TXT book
  useEffect(() => {
    let cancelled = false;

    async function loadNonEpubBook() {
      if (pdfTaskRef.current) {
        await pdfTaskRef.current.destroy().catch(() => {});
        pdfTaskRef.current = null;
      }
      pdfProxyRef.current = null;
      setPdfDocProxy(null);
      setPdfPageMeta([]);

      if (!activeBook || activeBook.format === 'epub') return;

      if (activeBook.format === 'md' || activeBook.format === 'txt') {
        const count = Math.max(1, textPages.length);
        setTotalPages(count);
        const initial = Math.max(
          1,
          Math.min(count, parseInt(activeBook.lastLocation || '1', 10) || 1)
        );
        setCurrentPage(initial);
        return;
      }

      const task = pdfjsLib.getDocument({
        data: new Uint8Array(activeBook.fileBuffer.slice(0)),
      });
      pdfTaskRef.current = task;
      const pdf = await task.promise;
      if (cancelled) {
        await task.destroy().catch(() => {});
        return;
      }
      const metas: ReaderPdfMeta[] = [];
      for (let p = 1; p <= pdf.numPages; p++) {
        const pg = await pdf.getPage(p);
        const vp = pg.getViewport({ scale: 1 });
        metas.push({ width: vp.width, height: vp.height });
      }
      if (cancelled) return;

      pdfProxyRef.current = pdf;
      setPdfDocProxy(pdf);
      setPdfPageMeta(metas);
      setTotalPages(pdf.numPages);
      const initialPage = Math.max(
        1,
        Math.min(pdf.numPages, parseInt(activeBook.lastLocation || '1', 10) || 1)
      );
      setCurrentPage(initialPage);
      if (initialPage > 1) {
        window.setTimeout(() => setPdfJumpNonce((n) => n + 1), 60);
      }
    }

    loadNonEpubBook().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeBook?.id]);

  // Extract current page text (for Read-Aloud & reflow) and persist reading progress
  useEffect(() => {
    let cancelled = false;

    async function syncPage() {
      if (!activeBook || activeBook.format === 'epub') return;

      if (activeBook.format === 'md' || activeBook.format === 'txt') {
        const count = Math.max(1, textPages.length);
        const pct = Math.round((currentPage / count) * 100);
        if (
          activeBook.lastLocation !== String(currentPage) ||
          activeBook.progress !== pct
        ) {
          persistBookUpdate({
            ...activeBook,
            lastLocation: String(currentPage),
            totalPages: count,
            progress: pct,
            lastOpenedAt: Date.now(),
          }).catch(() => {});
        }
        return;
      }

      const pdf = pdfProxyRef.current;
      if (!pdf) return;

      const page = await pdf.getPage(currentPage);
      if (cancelled) return;

      const textContent = await page.getTextContent();
      const extracted = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cancelled) setPdfPageText(extracted);

      const pct = Math.round((currentPage / Math.max(1, pdf.numPages)) * 100);
      if (!cancelled) {
        persistBookUpdate({
          ...activeBook,
          lastLocation: String(currentPage),
          totalPages: pdf.numPages,
          progress: pct,
          lastOpenedAt: Date.now(),
        }).catch(() => {});
      }
    }

    syncPage().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentPage, pdfViewMode, totalPages, activeBook?.id]);

  useEffect(() => {
    setPdfScrollRoot(pdfScrollRef.current);
  }, [activeBook?.id, pdfViewMode]);

  useEffect(() => {
    if (!pdfJumpNonce) return;
    const el = pdfPageElsRef.current.get(currentPage);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [pdfJumpNonce]);

  const jumpReaderToPage = (pageNum: number) => {
    const clamped = Math.max(1, Math.min(totalPages, pageNum));
    setCurrentPage(clamped);
    setPdfJumpNonce((n) => n + 1);
  };

  const handleAddHighlight = async (color: 'yellow' | 'cyan' | 'emerald') => {
    if (!activeBook) return;
    const note = highlightNoteDraft.trim() || undefined;

    if (activeBook.format === 'epub' && pendingEpubSelection) {
      const { cfiRange, text } = pendingEpubSelection;
      try {
        epubRenditionRef.current?.annotations.add('highlight', cfiRange, {}, undefined, 'hl', {
          fill: color === 'cyan' ? '#06b6d4' : color === 'emerald' ? '#10b981' : '#facc15',
          'fill-opacity': '0.35',
        });
      } catch {
        // Ignore
      }
      const item: BookHighlight = {
        id: `hl-${Date.now()}`,
        cfiOrPage: cfiRange,
        text,
        note,
        color,
        createdAt: Date.now(),
      };
      await persistBookUpdate({
        ...activeBook,
        highlights: [item, ...activeBook.highlights],
      });
      setPendingEpubSelection(null);
      setHighlightNoteDraft('');
      onNotify?.('success', `Saved ${color} highlight.`);
    } else {
      const selectedText =
        window.getSelection()?.toString()?.trim() ||
        (activeBook.format === 'pdf'
          ? pdfPageText.slice(0, 160)
          : (textPages[currentPage - 1] || '').slice(0, 160));
      if (!selectedText) return;
      const item: BookHighlight = {
        id: `hl-${Date.now()}`,
        cfiOrPage: String(currentPage),
        text: selectedText,
        note,
        color,
        createdAt: Date.now(),
      };
      await persistBookUpdate({
        ...activeBook,
        highlights: [item, ...activeBook.highlights],
      });
      setHighlightNoteDraft('');
      onNotify?.('success', `Saved ${color} highlight on page ${currentPage}.`);
    }
  };

  const handleAddBookmark = async () => {
    if (!activeBook) return;
    const loc =
      activeBook.format === 'epub'
        ? (
            (epubRenditionRef.current?.currentLocation() as unknown as {
              start?: { cfi?: string };
            })?.start?.cfi || activeBook.lastLocation
          )
        : String(currentPage);

    const label =
      activeBook.format === 'epub'
        ? `Bookmark (${activeBook.progress}%)`
        : `Page ${currentPage} of ${totalPages}`;

    const bm: BookBookmark = {
      id: `bm-${Date.now()}`,
      label,
      location: loc,
      progress: activeBook.progress,
      createdAt: Date.now(),
    };
    await persistBookUpdate({
      ...activeBook,
      bookmarks: [bm, ...activeBook.bookmarks],
    });
    onNotify?.('success', `Added bookmark: ${label}`);
  };

  const jumpToBookmark = (bm: BookBookmark) => {
    if (!activeBook) return;
    if (activeBook.format !== 'epub') {
      const p = parseInt(bm.location, 10);
      if (!Number.isNaN(p)) setCurrentPage(Math.max(1, Math.min(totalPages, p)));
    } else if (bm.location) {
      epubRenditionRef.current?.display(bm.location).catch(() => {});
    }
  };

  // SpeechSynthesis Read-Aloud Player
  const getCurrentReadableText = (): string => {
    if (!activeBook) return '';
    if (activeBook.format === 'pdf') {
      return pdfPageText || 'No extractable text found on this PDF page.';
    }
    if (activeBook.format === 'md' || activeBook.format === 'txt') {
      return (textPages[currentPage - 1] || '').replace(/[#*_`>]/g, ' ').trim();
    }
    const iframe = epubContainerRef.current?.querySelector('iframe');
    const txt = iframe?.contentDocument?.body?.innerText || '';
    return txt.replace(/\s+/g, ' ').trim();
  };

  const handlePlaySpeech = () => {
    if (!('speechSynthesis' in window)) {
      setErrorMsg('Web Speech API is not supported in this browser.');
      return;
    }

    if (speechStatus === 'paused') {
      window.speechSynthesis.resume();
      setSpeechStatus('playing');
      return;
    }

    const fullText = getCurrentReadableText();
    if (!fullText) {
      setErrorMsg('No text available on the current page to read aloud.');
      return;
    }

    window.speechSynthesis.cancel();
    speechActiveRef.current = true;
    setSpeechStatus('playing');

    const sentences = fullText.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [fullText];
    const voiceObj = voices.find((v) => v.voiceURI === selectedVoiceUri) || null;

    let idx = 0;
    const speakNext = () => {
      if (!speechActiveRef.current || idx >= sentences.length) {
        speechActiveRef.current = false;
        setSpeechStatus('idle');
        return;
      }
      const chunk = sentences[idx++].trim();
      if (!chunk) {
        speakNext();
        return;
      }
      const utter = new SpeechSynthesisUtterance(chunk);
      if (voiceObj) utter.voice = voiceObj;
      utter.rate = speechRate;
      utter.onend = () => {
        if (speechActiveRef.current) speakNext();
      };
      utter.onerror = () => {
        speechActiveRef.current = false;
        setSpeechStatus('idle');
      };
      window.speechSynthesis.speak(utter);
    };

    speakNext();
  };

  const handlePauseSpeech = () => {
    if ('speechSynthesis' in window && speechStatus === 'playing') {
      window.speechSynthesis.pause();
      setSpeechStatus('paused');
    }
  };

  const readerShellThemeClass =
    theme === 'oled'
      ? 'bg-black text-slate-100'
      : theme === 'sepia'
        ? 'bg-[#f4ecd8] text-[#2d2218]'
        : theme === 'daylight'
          ? 'bg-[#f8fafc] text-slate-900'
          : 'bg-[#090D16] text-slate-100';

  // BOOKSHELF VIEW
  if (!activeBook) {
    return (
      <div className="flex flex-col min-h-full bg-[var(--bg-canvas)]">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 px-5 lg:px-7 h-16 nx-glass border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onOpenMobileMenu}
              className="lg:hidden px-2.5 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap"
            >
              Menu
            </button>
            <h1 className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)] truncate">
              Offline E-Book &amp; Book Reader Studio
            </h1>
            <div className="hidden sm:flex items-center gap-2 text-xs text-[var(--text-muted)] tabular-nums whitespace-nowrap">
              <span aria-hidden="true">·</span>
              <span>{books.length} books stored</span>
              <span aria-hidden="true">·</span>
              <span>IndexedDB Persistent</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleLoadSampleEpub}
              disabled={isImporting}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-ease whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Sample EPUB
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isImporting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Book
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".epub,.pdf,.md,.markdown,.txt,application/epub+zip,application/pdf,text/plain,text/markdown"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) handleImportFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
        </header>

        <div className="flex-1 px-5 lg:px-7 py-6 space-y-6 max-w-[1440px] w-full mx-auto">
          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-rose-500/12 border border-rose-500/35 text-xs text-rose-500">
              {errorMsg}
            </div>
          )}

          {/* Drag & Drop Bookshelf Importer */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) handleImportFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`cursor-pointer rounded-[20px] border-2 border-dashed py-10 px-6 text-center nx-ease ${
              isDragging
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-primary)]'
            }`}
          >
            <BookOpen className="w-8 h-8 text-[var(--accent-primary)] mx-auto mb-2.5" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {isImporting
                ? 'Indexing book into local IndexedDB...'
                : 'Drop .EPUB, .PDF, .MD, or .TXT books to save offline'}
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Books, covers, reading progress, highlights, and bookmarks persist across browser reloads.
            </p>
          </div>

          {/* Bookshelf Grid */}
          {isLoadingShelf ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-72 rounded-[20px] nx-card animate-pulse"
                />
              ))}
            </div>
          ) : books.length === 0 ? (
            <div className="space-y-4">
              <div className="rounded-[20px] nx-card p-10 text-center space-y-3">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Your offline bookshelf is empty
                </p>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  Import an EPUB, PDF, Markdown, or TXT file from your device, or launch the built-in sample EPUB to explore Velvet Dark, OLED, Sepia, Daylight, Bionic Reading, and Read-Aloud narration.
                </p>
                <button
                  type="button"
                  onClick={handleLoadSampleEpub}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-ease"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  Load Sample EPUB (Future_Tech_Guide.epub)
                </button>
              </div>
              <SampleDemoBar onSelectDemo={handleReaderSampleDemo} />
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
              {books.map((book) => (
                <div
                  key={book.id}
                  onClick={() => {
                    setCurrentPage(
                      book.format === 'epub'
                        ? 1
                        : Math.max(1, parseInt(book.lastLocation || '1', 10) || 1)
                    );
                    setActiveBook(book);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setCurrentPage(
                        book.format === 'epub'
                          ? 1
                          : Math.max(1, parseInt(book.lastLocation || '1', 10) || 1)
                      );
                      setActiveBook(book);
                    }
                  }}
                  className="group cursor-pointer rounded-[20px] nx-card-interactive p-3.5 flex flex-col gap-3"
                >
                  <div className="relative aspect-[2/3] w-full rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] overflow-hidden flex items-center justify-center">
                    {book.coverUrl ? (
                      <img
                        src={book.coverUrl}
                        alt={book.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="p-4 text-center space-y-2">
                        <BookOpen className="w-7 h-7 text-[var(--accent-primary)] mx-auto" />
                        <p className="font-display text-xs font-semibold text-[var(--text-primary)] line-clamp-3">
                          {book.title}
                        </p>
                      </div>
                    )}
                    <span
                      className={`absolute top-2 left-2 px-2 py-0.5 rounded-lg border text-[10px] font-mono font-semibold uppercase ${
                        FORMAT_BADGE_STYLES[book.format]
                      }`}
                    >
                      {book.format}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteBook(book.id, e)}
                      className="opacity-0 group-hover:opacity-100 absolute top-2 right-2 p-1.5 rounded-lg bg-[var(--bg-surface)]/90 border border-[var(--border-strong)] text-[var(--text-muted)] hover:text-rose-500 transition-opacity"
                      aria-label={`Remove ${book.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1 flex-1">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-1">
                      {book.title}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] truncate">{book.author}</p>
                    <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                      <span>{formatBytes(book.sizeBytes)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{book.highlights.length} notes</span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                      <span>Progress</span>
                      <span className="text-[var(--accent-primary)]">{book.progress}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${Math.max(4, book.progress)}%`,
                          background: 'var(--accent-gradient)',
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const currentTextChunk =
    activeBook.format === 'md' || activeBook.format === 'txt'
      ? textPages[currentPage - 1] || ''
      : pdfPageText;

  // DISTRACTION-FREE READER VIEW
  return (
    <div className={`flex flex-col h-full overflow-hidden ${readerShellThemeClass}`}>
      {/* Minimal Reader Header */}
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 lg:px-6 py-2.5 border-b border-[var(--border-hairline)] nx-glass text-[var(--text-primary)]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              stopSpeech();
              setActiveBook(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap nx-ease"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Bookshelf
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-sm font-semibold truncate max-w-[200px] sm:max-w-xs">
              {activeBook.title}
            </h1>
            <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
              {activeBook.format === 'epub'
                ? `${activeBook.progress}% read`
                : `Page ${currentPage} / ${totalPages} (${activeBook.progress}%)`}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{activeBook.highlights.length} highlights</span>
            </div>
          </div>
        </div>

        {/* Theme & Typography Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* 4-Theme Switcher */}
          <div className="inline-flex items-center p-0.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
            {(
              [
                { id: 'dark', label: 'Velvet Dark' },
                { id: 'oled', label: 'OLED' },
                { id: 'sepia', label: 'Sepia' },
                { id: 'daylight', label: 'Daylight' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTheme(t.id)}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium nx-ease whitespace-nowrap ${
                  theme === t.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--accent-border)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Font Size Slider + Readout */}
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs font-mono tabular-nums">
            <span className="text-[11px] text-[var(--text-muted)]">Size</span>
            <input
              type="range"
              min={13}
              max={28}
              value={fontSize}
              onChange={(e) => setFontSize(parseInt(e.target.value, 10))}
              aria-label="Font size slider"
              className="w-16 sm:w-20 accent-[var(--accent-primary)]"
            />
            <span className="text-[var(--accent-primary)] w-8 text-right">{fontSize}px</span>
            <span className="text-[var(--border-strong)]">|</span>
            <button
              type="button"
              onClick={() =>
                setLineSpacing((ls) => (ls === 1.4 ? 1.65 : ls === 1.65 ? 2.0 : 1.4))
              }
              className="px-1.5 text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
              title="Toggle line height"
            >
              {lineSpacing.toFixed(2)}×
            </button>
          </div>

          {/* Bionic Reading Toggle */}
          <button
            type="button"
            onClick={() => {
              setBionicReading((b) => !b);
              if (activeBook.format === 'pdf' && pdfViewMode === 'canvas') {
                setPdfViewMode('reflow');
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border nx-ease ${
              bionicReading
                ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-primary)]'
                : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Bionic
          </button>

          {activeBook.format === 'pdf' && (
            <button
              type="button"
              onClick={() =>
                setPdfViewMode((m) => (m === 'canvas' ? 'reflow' : 'canvas'))
              }
              className="px-3 py-1.5 rounded-xl text-xs font-medium border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-border)] nx-ease"
            >
              {pdfViewMode === 'canvas' ? 'Text Reflow' : 'Page View'}
            </button>
          )}

          <button
            type="button"
            onClick={handleAddBookmark}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-border)] text-xs text-[var(--text-primary)] nx-ease"
            title="Bookmark current location"
          >
            <Bookmark className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            Bookmark
          </button>

          <button
            type="button"
            onClick={() => {
              setShowDrawer((d) => !d);
              setShowStudyLab(false);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs nx-ease ${
              showDrawer
                ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Notes ({activeBook.highlights.length + activeBook.bookmarks.length})
          </button>

          <button
            type="button"
            onClick={() => {
              setShowStudyLab((s) => !s);
              setShowDrawer(false);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium nx-ease ${
              showStudyLab
                ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-border)]'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
            Study &amp; Quiz Lab
          </button>
        </div>
      </header>

      {/* Highlight & Note Bar */}
      {(pendingEpubSelection ||
        activeBook.format === 'md' ||
        activeBook.format === 'txt' ||
        (activeBook.format === 'pdf' && pdfViewMode === 'reflow')) && (
        <div className="shrink-0 flex flex-wrap items-center justify-center gap-2.5 px-4 py-2 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] text-xs text-[var(--text-primary)]">
          <Highlighter className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span className="truncate max-w-xs">
            {pendingEpubSelection
              ? `Selected: "${pendingEpubSelection.text.slice(0, 50)}..."`
              : 'Select passage (or click color to save excerpt):'}
          </span>
          <div className="inline-flex items-center gap-1.5 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-xl px-2.5 py-1">
            <MessageSquarePlus className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <input
              type="text"
              value={highlightNoteDraft}
              onChange={(e) => setHighlightNoteDraft(e.target.value)}
              placeholder="Optional note..."
              className="bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none w-32 sm:w-44"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {(['yellow', 'cyan', 'emerald'] as const).map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => handleAddHighlight(col)}
                className={`px-2.5 py-1 rounded-lg font-medium capitalize border ${
                  col === 'yellow'
                    ? 'bg-amber-500/15 text-amber-500 border-amber-500/35'
                    : col === 'cyan'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border-[var(--accent-border)]'
                      : 'bg-emerald-500/15 text-emerald-500 border-emerald-500/35'
                }`}
              >
                {col}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Reader Viewport + Side Drawer */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        <div className="flex-1 min-w-0 flex flex-col relative overflow-hidden">
          {activeBook.format === 'epub' ? (
            <div className="flex-1 min-h-0 relative flex items-center">
              <button
                type="button"
                onClick={() => epubRenditionRef.current?.prev()}
                className="z-10 ml-2 p-2.5 rounded-full bg-[var(--bg-surface)]/90 border border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] nx-ease"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div
                ref={epubContainerRef}
                className="flex-1 h-full max-w-4xl mx-auto overflow-hidden"
              />
              <button
                type="button"
                onClick={() => epubRenditionRef.current?.next()}
                className="z-10 mr-2 p-2.5 rounded-full bg-[var(--bg-surface)]/90 border border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] nx-ease"
                aria-label="Next page"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          ) : activeBook.format === 'pdf' && pdfViewMode === 'canvas' ? (
            <div className="relative flex-1 min-h-0 flex flex-col">
              <div
                ref={pdfScrollRef}
                onTouchStart={(e) => {
                  if (e.touches.length === 2) {
                    const t0 = e.touches[0];
                    const t1 = e.touches[1];
                    pdfPinchRef.current = {
                      startDist: Math.max(
                        10,
                        Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)
                      ),
                      startZoom: pdfZoom,
                      lastMidX: (t0.clientX + t1.clientX) / 2,
                      lastMidY: (t0.clientY + t1.clientY) / 2,
                    };
                  }
                }}
                onTouchMove={(e) => {
                  if (e.touches.length === 2 && pdfPinchRef.current) {
                    const t0 = e.touches[0];
                    const t1 = e.touches[1];
                    const dist = Math.hypot(
                      t1.clientX - t0.clientX,
                      t1.clientY - t0.clientY
                    );
                    const nextZ = Math.max(
                      0.5,
                      Math.min(3.0, +(pdfPinchRef.current.startZoom * (dist / pdfPinchRef.current.startDist)).toFixed(2))
                    );
                    setPdfZoom(nextZ);
                    const midX = (t0.clientX + t1.clientX) / 2;
                    const midY = (t0.clientY + t1.clientY) / 2;
                    const el = pdfScrollRef.current;
                    if (el) {
                      el.scrollLeft -= midX - pdfPinchRef.current.lastMidX;
                      el.scrollTop -= midY - pdfPinchRef.current.lastMidY;
                    }
                    pdfPinchRef.current.lastMidX = midX;
                    pdfPinchRef.current.lastMidY = midY;
                  }
                }}
                onTouchEnd={(e) => {
                  if (e.touches.length < 2) pdfPinchRef.current = null;
                }}
                className="flex-1 min-h-0 overflow-auto p-4 sm:p-6 pb-20 flex flex-col items-center gap-6"
              >
                {pdfPageMeta.map((aspect, idx) => {
                  const pNum = idx + 1;
                  const isWithinWindow = Math.abs(pNum - currentPage) <= 5;
                  const themeFilterClass =
                    theme === 'oled' || theme === 'dark'
                      ? 'invert-[0.9] hue-rotate-180'
                      : theme === 'sepia'
                        ? 'sepia-[0.45] brightness-95'
                        : '';
                  return (
                    <LazyReaderPdfPage
                      key={`rdr-${activeBook.id}-${pNum}`}
                      pdfDoc={pdfDocProxy}
                      pageNumber={pNum}
                      aspect={aspect}
                      zoom={pdfZoom}
                      isWithinWindow={isWithinWindow}
                      scrollRoot={pdfScrollRoot}
                      themeFilterClass={themeFilterClass}
                      onPageVisible={setCurrentPage}
                      registerEl={(num, el) => {
                        if (el) pdfPageElsRef.current.set(num, el);
                        else pdfPageElsRef.current.delete(num);
                      }}
                    />
                  );
                })}
              </div>

              {/* Floating Jump-to-Page Scrubber + Pinch-Zoom Readout */}
              <div className="pointer-events-none absolute bottom-3 left-0 right-0 z-20 flex justify-center px-3">
                <div className="pointer-events-auto flex items-center gap-2 sm:gap-3 px-3.5 py-1.5 rounded-2xl nx-glass border border-[var(--border-strong)] shadow-2xl text-xs text-[var(--text-primary)]">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => jumpReaderToPage(currentPage - 1)}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--accent-primary)] disabled:opacity-30"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  {totalPages > 1 && (
                    <input
                      type="range"
                      min={1}
                      max={totalPages}
                      value={currentPage}
                      onChange={(e) => jumpReaderToPage(parseInt(e.target.value, 10))}
                      aria-label="Jump to page scrubber"
                      className="w-24 sm:w-40 accent-[var(--accent-primary)] cursor-pointer"
                    />
                  )}
                  <span className="font-mono tabular-nums text-[11px]">
                    {currentPage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => jumpReaderToPage(currentPage + 1)}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--accent-primary)] disabled:opacity-30"
                    aria-label="Next page"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[var(--border-strong)]">|</span>
                  <button
                    type="button"
                    onClick={() => setPdfZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--accent-primary)]"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono tabular-nums text-[11px] w-10 text-center">
                    {Math.round(pdfZoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setPdfZoom((z) => Math.min(3.0, +(z + 0.15).toFixed(2)))}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--accent-primary)]"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-auto p-6 flex flex-col items-center">
              <div
                style={{
                  fontSize: `${fontSize}px`,
                  lineHeight: lineSpacing,
                }}
                className={`max-w-3xl w-full p-6 sm:p-8 rounded-[20px] border ${
                  theme === 'daylight' || theme === 'sepia'
                    ? 'border-black/10'
                    : 'border-white/10'
                }`}
              >
                <div className="whitespace-pre-wrap">
                  {bionicReading
                    ? applyBionicToText(currentTextChunk || 'No extractable text on this page.')
                    : currentTextChunk || 'No extractable text on this page.'}
                </div>
              </div>

              {/* Page Stepper */}
              <div className="mt-5 flex items-center gap-3">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] disabled:opacity-35"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <span className="text-xs font-mono tabular-nums opacity-75">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] disabled:opacity-35"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Chapters, Bookmarks & Highlights Drawer */}
        {showDrawer && (
          <aside className="w-80 max-w-[90vw] shrink-0 border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] overflow-y-auto p-4 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold">
                Highlights, Notes &amp; TOC
              </h2>
              <button
                type="button"
                onClick={() => setShowDrawer(false)}
                className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="Close notes drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeBook.format === 'epub' && epubChapters.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[var(--text-muted)]">Chapters</div>
                <div className="space-y-1">
                  {epubChapters.map((ch, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => epubRenditionRef.current?.display(ch.href)}
                      className="w-full text-left px-2.5 py-1.5 rounded-xl text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent-primary)] truncate"
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[var(--text-muted)]">
                Bookmarks ({activeBook.bookmarks.length})
              </div>
              {activeBook.bookmarks.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No bookmarks saved yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {activeBook.bookmarks.map((bm) => (
                    <div
                      key={bm.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
                    >
                      <button
                        type="button"
                        onClick={() => jumpToBookmark(bm)}
                        className="text-xs text-[var(--accent-primary)] hover:underline text-left truncate"
                      >
                        {bm.label}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          persistBookUpdate({
                            ...activeBook,
                            bookmarks: activeBook.bookmarks.filter((x) => x.id !== bm.id),
                          })
                        }
                        className="text-[var(--text-muted)] hover:text-rose-500"
                        aria-label="Delete bookmark"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[var(--text-muted)]">
                Highlights &amp; Notes ({activeBook.highlights.length})
              </div>
              {activeBook.highlights.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Select text while reading to save highlights.
                </p>
              ) : (
                <div className="space-y-2">
                  {activeBook.highlights.map((hl) => (
                    <div
                      key={hl.id}
                      className="p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-1.5"
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            hl.color === 'cyan'
                              ? 'bg-sky-400'
                              : hl.color === 'emerald'
                                ? 'bg-emerald-400'
                                : 'bg-amber-400'
                          }`}
                        />
                        <span className="text-[10px] font-mono uppercase text-[var(--text-muted)]">
                          {hl.color}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                        “{hl.text}”
                      </p>
                      {hl.note && (
                        <p className="text-[11px] text-[var(--accent-primary)] bg-[var(--accent-soft)] border border-[var(--accent-border)] rounded-lg px-2 py-1">
                          Note: {hl.note}
                        </p>
                      )}
                      <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                        <button
                          type="button"
                          onClick={() => {
                            if (activeBook.format === 'epub') {
                              epubRenditionRef.current?.display(hl.cfiOrPage);
                            } else {
                              setCurrentPage(parseInt(hl.cfiOrPage, 10) || 1);
                            }
                          }}
                          className="text-[var(--accent-primary)] hover:underline"
                        >
                          Jump to passage
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            persistBookUpdate({
                              ...activeBook,
                              highlights: activeBook.highlights.filter((x) => x.id !== hl.id),
                            })
                          }
                          className="text-[var(--text-muted)] hover:text-rose-500"
                          aria-label="Delete highlight"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* AI Study, Flashcards & Quiz Lab Drawer */}
        {showStudyLab && (
          <aside className="w-96 max-w-[94vw] shrink-0 border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] overflow-y-auto p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2.5">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[var(--accent-primary)]" />
                <h2 className="font-display text-sm font-semibold">
                  Study &amp; Quiz Lab
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowStudyLab(false)}
                className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="Close Study Lab"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <StudyQuizLabPanel
              book={activeBook}
              compact
              onJumpToReference={(_fileName, pageRef) => {
                if (activeBook.format === 'epub') {
                  const targetChapter = epubChapters[Math.max(0, pageRef - 1)];
                  if (targetChapter) {
                    epubRenditionRef.current?.display(targetChapter.href);
                  }
                } else {
                  setCurrentPage(Math.max(1, Math.min(totalPages, pageRef)));
                }
              }}
            />
          </aside>
        )}
      </div>

      {/* Offline Read-Aloud Audio Player Footer Bar */}
      <footer className="shrink-0 px-4 lg:px-6 py-2.5 nx-glass border-t border-[var(--border-hairline)] text-[var(--text-primary)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Volume2 className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
          <span className="text-xs font-medium text-[var(--text-primary)]">
            Offline Read-Aloud
          </span>
          <div className="flex items-center gap-1.5">
            {speechStatus === 'playing' ? (
              <button
                type="button"
                onClick={handlePauseSpeech}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
              >
                <Pause className="w-3.5 h-3.5" />
                Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={handlePlaySpeech}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold"
              >
                <Play className="w-3.5 h-3.5" />
                {speechStatus === 'paused' ? 'Resume' : 'Listen'}
              </button>
            )}
            {speechStatus !== 'idle' && (
              <button
                type="button"
                onClick={stopSpeech}
                className="p-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-rose-500"
                aria-label="Stop narration"
              >
                <Square className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={selectedVoiceUri}
            onChange={(e) => setSelectedVoiceUri(e.target.value)}
            aria-label="Speech voice"
            className="max-w-[200px] px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
          >
            {voices.length === 0 ? (
              <option value="">Default System Voice</option>
            ) : (
              voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))
            )}
          </select>

          <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] font-mono tabular-nums">
            {[0.75, 1, 1.25, 1.5, 2, 2.5].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => setSpeechRate(rate)}
                className={`px-2 py-1 rounded-lg text-[11px] ${
                  speechRate === rate
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {rate}×
              </button>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
};
