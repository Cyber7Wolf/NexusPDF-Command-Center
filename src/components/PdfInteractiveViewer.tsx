import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { ChevronLeft, ChevronRight, FileText, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import type { AiDocumentFile } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

interface QuoteHighlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface PageMeta {
  width: number;
  height: number;
}

interface PdfInteractiveViewerProps {
  documentFile: AiDocumentFile | null;
  jumpTarget?: { page: number; quote?: string; nonce: number } | null;
  compact?: boolean;
  label?: string;
}

interface LazyViewerPageProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy | null;
  pageNumber: number;
  aspect: PageMeta;
  zoom: number;
  isWithinWindow: boolean;
  isHighlighted: boolean;
  scrollRoot: HTMLElement | null;
  quoteRects: QuoteHighlightRect[];
  hasQuoteHighlight: boolean;
  registerPageEl: (pageNum: number, el: HTMLDivElement | null) => void;
}

const LazyViewerPage: React.FC<LazyViewerPageProps> = ({
  pdfDoc,
  pageNumber,
  aspect,
  zoom,
  isWithinWindow,
  isHighlighted,
  scrollRoot,
  quoteRects,
  hasQuoteHighlight,
  registerPageEl,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const [isNearViewport, setIsNearViewport] = useState(pageNumber <= 2);
  const [rendered, setRendered] = useState(false);

  const cssWidth = Math.max(120, Math.floor(aspect.width * zoom));
  const cssHeight = Math.max(160, Math.floor(aspect.height * zoom));

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsNearViewport(entry.isIntersecting);
      },
      { root: scrollRoot, rootMargin: '400px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollRoot]);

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

    async function renderPage() {
      if (!pdfDoc || !canvas) return;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: zoom });
      const renderViewport = page.getViewport({ scale: zoom * dpr });

      canvas.width = Math.max(1, Math.floor(renderViewport.width));
      canvas.height = Math.max(1, Math.floor(renderViewport.height));
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const task = page.render({
        canvasContext: ctx,
        viewport: renderViewport,
        canvas,
      });
      renderTaskRef.current = task;
      await task.promise;
      if (!cancelled) setRendered(true);
    }

    renderPage().catch(() => {});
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
      data-page-number={pageNumber}
      ref={(el) => {
        wrapperRef.current = el;
        registerPageEl(pageNumber, el);
      }}
      className={`flex flex-col items-center scroll-mt-4 transition-all duration-300 ${
        isHighlighted ? 'scale-[1.01]' : ''
      }`}
    >
      <div
        style={{ width: `${cssWidth}px`, height: `${cssHeight}px` }}
        className={`relative rounded-xl overflow-hidden shadow-xl transition-all duration-300 bg-white ${
          isHighlighted
            ? 'ring-2 ring-[var(--accent-primary)] shadow-2xl'
            : 'ring-1 ring-[var(--border-strong)]'
        }`}
      >
        {!rendered && (
          <div className="absolute inset-0 flex items-center justify-center bg-[var(--bg-surface)] text-xs font-mono tabular-nums text-[var(--text-muted)] animate-pulse">
            Page {pageNumber}
          </div>
        )}
        <canvas ref={canvasRef} className="block bg-white max-w-full h-auto" />
        {hasQuoteHighlight && quoteRects.length > 0 && (
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {quoteRects.map((rect, rIdx) => (
              <div
                key={rIdx}
                style={{
                  left: `${rect.left}px`,
                  top: `${rect.top}px`,
                  width: `${rect.width}px`,
                  height: `${rect.height}px`,
                }}
                className="absolute rounded bg-amber-400/35 ring-1 ring-amber-500/70"
              />
            ))}
          </div>
        )}
      </div>
      <span className="mt-2 text-xs font-mono tabular-nums text-[var(--text-muted)]">
        Page {pageNumber}
        {hasQuoteHighlight && (
          <span className="ml-2 text-[var(--accent-primary)]">· Passage Highlighted</span>
        )}
      </span>
    </div>
  );
};

export const PdfInteractiveViewer: React.FC<PdfInteractiveViewerProps> = ({
  documentFile,
  jumpTarget,
  compact = false,
  label,
}) => {
  const [numPages, setNumPages] = useState(1);
  const [pageMeta, setPageMeta] = useState<PageMeta[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(compact ? 0.85 : 1.05);
  const [pageInput, setPageInput] = useState('1');
  const [highlightedPage, setHighlightedPage] = useState<number | null>(null);
  const [activeQuote, setActiveQuote] = useState<{ page: number; quote: string } | null>(
    null
  );
  const [quoteRects, setQuoteRects] = useState<QuoteHighlightRect[]>([]);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [isLoadingPages, setIsLoadingPages] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollRoot, setScrollRoot] = useState<HTMLElement | null>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const loadingTaskRef = useRef<pdfjsLib.PDFDocumentLoadingTask | null>(null);

  const pinchStateRef = useRef<{
    startDist: number;
    startZoom: number;
    lastMidX: number;
    lastMidY: number;
  } | null>(null);

  useEffect(() => {
    setScrollRoot(containerRef.current);
  }, []);

  const registerPageEl = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    if (el) pageRefs.current.set(pageNum, el);
    else pageRefs.current.delete(pageNum);
  }, []);

  // Load PDF document when documentFile changes (always clone ArrayBuffer)
  useEffect(() => {
    let cancelled = false;

    async function loadDoc() {
      setRenderError(null);
      setCurrentPage(1);
      setPageInput('1');
      setHighlightedPage(null);

      if (loadingTaskRef.current) {
        await loadingTaskRef.current.destroy().catch(() => {});
        loadingTaskRef.current = null;
      }
      setPdfDoc(null);
      setPageMeta([]);

      if (!documentFile) {
        setNumPages(1);
        return;
      }

      if (documentFile.mimeType !== 'application/pdf' || !documentFile.bytes) {
        setNumPages(1);
        return;
      }

      setIsLoadingPages(true);
      try {
        const loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(documentFile.bytes.slice(0)),
        });
        loadingTaskRef.current = loadingTask;
        const pdf = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy().catch(() => {});
          return;
        }
        const metas: PageMeta[] = [];
        for (let p = 1; p <= pdf.numPages; p++) {
          const page = await pdf.getPage(p);
          const vp = page.getViewport({ scale: 1 });
          metas.push({ width: vp.width, height: vp.height });
        }
        if (cancelled) return;
        setPdfDoc(pdf);
        setPageMeta(metas);
        setNumPages(pdf.numPages);
      } catch (err) {
        if (!cancelled) {
          setRenderError(
            err instanceof Error ? err.message : 'Unable to render PDF document.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingPages(false);
        }
      }
    }

    loadDoc();

    return () => {
      cancelled = true;
    };
  }, [documentFile]);

  // Track visible page on scroll
  useEffect(() => {
    const root = containerRef.current;
    if (!root || !documentFile || documentFile.mimeType !== 'application/pdf') return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestPage = currentPage;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            bestRatio = entry.intersectionRatio;
            const attr = entry.target.getAttribute('data-page-number');
            if (attr) bestPage = Number(attr);
          }
        }
        if (bestRatio > 0) {
          setCurrentPage(bestPage);
          setPageInput(String(bestPage));
        }
      },
      { root, threshold: [0.25, 0.5, 0.75] }
    );

    pageRefs.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [documentFile, numPages, pageMeta.length]);

  const scrollToPage = (targetPage: number, highlight = true, quote?: string) => {
    const clamped = Math.max(1, Math.min(numPages, targetPage));
    setCurrentPage(clamped);
    setPageInput(String(clamped));

    const el = pageRefs.current.get(clamped);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (highlight) {
      setHighlightedPage(clamped);
      window.setTimeout(() => {
        setHighlightedPage((prev) => (prev === clamped ? null : prev));
      }, 2400);
    }
    if (quote && quote.trim()) {
      setActiveQuote({ page: clamped, quote: quote.trim() });
    } else {
      setActiveQuote(null);
      setQuoteRects([]);
    }
  };

  // Compute quote bounding boxes on target PDF page whenever activeQuote or zoom changes
  useEffect(() => {
    let cancelled = false;

    async function computeQuoteHighlights() {
      if (
        !pdfDoc ||
        !activeQuote ||
        !documentFile ||
        documentFile.mimeType !== 'application/pdf'
      ) {
        setQuoteRects([]);
        return;
      }

      try {
        const pageNum = Math.max(1, Math.min(pdfDoc.numPages, activeQuote.page));
        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale: zoom });
        const content = await page.getTextContent();
        if (cancelled) return;

        const cleanQuote = activeQuote.quote
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        const quoteWords = cleanQuote.split(' ').filter((w) => w.length >= 3);

        interface TextEntry {
          str: string;
          norm: string;
          left: number;
          top: number;
          width: number;
          height: number;
        }

        const entries: TextEntry[] = [];
        for (const rawItem of content.items) {
          if (!('str' in rawItem) || !rawItem.str || !rawItem.str.trim()) continue;
          const tr = rawItem.transform;
          const tx = tr?.[4] ?? 0;
          const ty = tr?.[5] ?? 0;
          const itemW = Math.max(4, rawItem.width || 24);
          const itemH = Math.max(8, Math.abs(tr?.[3] ?? rawItem.height ?? 11));
          const [vx1, vy1] = viewport.convertToViewportPoint(tx, ty);
          const [vx2, vy2] = viewport.convertToViewportPoint(tx + itemW, ty + itemH);

          entries.push({
            str: rawItem.str,
            norm: rawItem.str
              .toLowerCase()
              .replace(/[^a-z0-9\s]/g, ' ')
              .replace(/\s+/g, ' ')
              .trim(),
            left: Math.min(vx1, vx2),
            top: Math.min(vy1, vy2),
            width: Math.max(6, Math.abs(vx2 - vx1)),
            height: Math.max(10, Math.abs(vy2 - vy1)),
          });
        }

        const matchedIndices = new Set<number>();
        if (cleanQuote.length >= 6) {
          let joined = '';
          const spans: Array<{ start: number; end: number; idx: number }> = [];
          entries.forEach((ent, idx) => {
            if (!ent.norm) return;
            const start = joined.length;
            joined += (joined ? ' ' : '') + ent.norm;
            spans.push({ start, end: joined.length, idx });
          });

          const snippet = cleanQuote.slice(0, Math.min(cleanQuote.length, 48));
          let hitPos = joined.indexOf(snippet);
          if (hitPos === -1 && cleanQuote.length > 24) {
            hitPos = joined.indexOf(cleanQuote.slice(0, 22));
          }
          if (hitPos !== -1) {
            const hitEnd = hitPos + cleanQuote.length;
            for (const sp of spans) {
              if (sp.end >= hitPos && sp.start <= hitEnd) {
                matchedIndices.add(sp.idx);
              }
            }
          }
        }

        if (matchedIndices.size === 0 && quoteWords.length > 0) {
          const wordSet = new Set(quoteWords);
          let bestScore = 0;
          let bestStart = -1;
          const winSize = Math.min(entries.length, Math.max(4, quoteWords.length + 3));
          for (let i = 0; i < entries.length; i++) {
            let score = 0;
            for (let j = i; j < Math.min(entries.length, i + winSize); j++) {
              const parts = entries[j].norm.split(' ');
              for (const p of parts) {
                if (wordSet.has(p)) score++;
              }
            }
            if (score > bestScore) {
              bestScore = score;
              bestStart = i;
            }
          }
          if (bestStart !== -1 && bestScore >= Math.min(2, wordSet.size)) {
            for (let j = bestStart; j < Math.min(entries.length, bestStart + winSize); j++) {
              const parts = entries[j].norm.split(' ');
              if (parts.some((p) => wordSet.has(p))) {
                matchedIndices.add(j);
              }
            }
          }
        }

        const rects: QuoteHighlightRect[] = Array.from(matchedIndices).map((idx) => {
          const e = entries[idx];
          return {
            left: Math.max(0, e.left - 2),
            top: Math.max(0, e.top - 2),
            width: e.width + 4,
            height: e.height + 4,
          };
        });
        setQuoteRects(rects);
      } catch {
        if (!cancelled) setQuoteRects([]);
      }
    }

    computeQuoteHighlights();
    return () => {
      cancelled = true;
    };
  }, [activeQuote, documentFile, pdfDoc, zoom, numPages]);

  // Handle imperative jumps from AI citations / badges
  useEffect(() => {
    if (!jumpTarget) return;
    scrollToPage(jumpTarget.page, true, jumpTarget.quote);
  }, [jumpTarget]);

  const handlePageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed)) {
      scrollToPage(parsed, true);
    } else {
      setPageInput(String(currentPage));
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      pinchStateRef.current = {
        startDist: Math.max(10, dist),
        startZoom: zoom,
        lastMidX: (t0.clientX + t1.clientX) / 2,
        lastMidY: (t0.clientY + t1.clientY) / 2,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStateRef.current) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const ratio = dist / pinchStateRef.current.startDist;
      setZoom(Math.max(0.5, Math.min(3.0, +(pinchStateRef.current.startZoom * ratio).toFixed(2))));

      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      const root = containerRef.current;
      if (root) {
        root.scrollLeft -= midX - pinchStateRef.current.lastMidX;
        root.scrollTop -= midY - pinchStateRef.current.lastMidY;
      }
      pinchStateRef.current.lastMidX = midX;
      pinchStateRef.current.lastMidY = midY;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStateRef.current = null;
    }
  };

  if (!documentFile) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-[360px] text-center p-8 text-[var(--text-muted)]">
        <FileText className="w-10 h-10 text-[var(--text-muted)] opacity-60 mb-3" />
        <p className="text-sm font-medium text-[var(--text-primary)]">No document loaded</p>
        <p className="text-xs text-[var(--text-muted)] mt-1 max-w-xs">
          Upload a PDF, scanned receipt image, or report to preview pages and navigate citations.
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col h-full bg-[var(--bg-surface)] rounded-[20px] border border-[var(--border-hairline)] overflow-hidden">
      {/* Viewer Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 nx-glass border-b border-[var(--border-hairline)] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {label && (
            <span className="text-xs font-semibold text-[var(--accent-primary)] shrink-0">{label}</span>
          )}
          <span
            className="text-xs font-medium text-[var(--text-primary)] truncate max-w-[180px]"
            title={documentFile.fileName}
          >
            {documentFile.fileName}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {documentFile.mimeType === 'application/pdf' && (
            <div className="flex items-center gap-1 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-xl px-1.5 py-1">
              <button
                type="button"
                onClick={() => scrollToPage(currentPage - 1, false)}
                disabled={currentPage <= 1}
                className="p-1 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] disabled:opacity-35 disabled:pointer-events-none nx-ease"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <form onSubmit={handlePageSubmit} className="flex items-center gap-1">
                <input
                  type="text"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  aria-label="Current page number"
                  className="w-9 text-center text-xs font-mono tabular-nums bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-lg px-1 py-0.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
                <span className="text-xs font-mono tabular-nums text-[var(--text-muted)] pr-1">
                  / {numPages}
                </span>
              </form>
              <button
                type="button"
                onClick={() => scrollToPage(currentPage + 1, false)}
                disabled={currentPage >= numPages}
                className="p-1 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] disabled:opacity-35 disabled:pointer-events-none nx-ease"
                aria-label="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Zoom Controls */}
          <div className="flex items-center gap-1 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-xl px-1.5 py-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}
              className="p-1 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] nx-ease"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-mono tabular-nums text-[var(--text-primary)] w-11 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3.0, +(z + 0.15).toFixed(2)))}
              className="p-1 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] nx-ease"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(compact ? 0.85 : 1.05)}
              className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] nx-ease"
              aria-label="Reset zoom"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Document Viewport (Virtualized + Pinch-to-Zoom) */}
      <div
        ref={containerRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="flex-1 overflow-auto p-4 pb-16 space-y-5 bg-[var(--bg-subtle)]"
      >
        {renderError && (
          <div className="p-4 rounded-2xl bg-rose-500/12 border border-rose-500/35 text-rose-500 text-sm">
            {renderError}
          </div>
        )}

        {documentFile.mimeType === 'application/pdf' && (
          <>
            {isLoadingPages ? (
              <div className="space-y-4">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="h-96 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] animate-pulse"
                  />
                ))}
              </div>
            ) : (
              pageMeta.map((aspect, idx) => {
                const pageNum = idx + 1;
                const isWithinWindow = Math.abs(pageNum - currentPage) <= 5;
                return (
                  <LazyViewerPage
                    key={`iv-${pageNum}-${aspect.width}-${aspect.height}`}
                    pdfDoc={pdfDoc}
                    pageNumber={pageNum}
                    aspect={aspect}
                    zoom={zoom}
                    isWithinWindow={isWithinWindow}
                    isHighlighted={highlightedPage === pageNum}
                    scrollRoot={scrollRoot}
                    quoteRects={activeQuote?.page === pageNum ? quoteRects : []}
                    hasQuoteHighlight={activeQuote?.page === pageNum}
                    registerPageEl={registerPageEl}
                  />
                );
              })
            )}
          </>
        )}

        {documentFile.mimeType.startsWith('image/') && documentFile.objectUrl && (
          <div className="flex flex-col items-center justify-center min-h-full">
            <img
              src={documentFile.objectUrl}
              alt={documentFile.fileName}
              referrerPolicy="no-referrer"
              style={{ width: `${Math.round(zoom * 100)}%`, maxWidth: 'none' }}
              className="rounded-xl border border-[var(--border-hairline)] shadow-xl bg-white"
            />
          </div>
        )}

        {documentFile.mimeType.startsWith('text/') && (
          <div className="max-w-3xl mx-auto p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
            <pre
              style={{ fontSize: `${Math.round(13 * zoom)}px` }}
              className="whitespace-pre-wrap font-mono text-[var(--text-primary)] leading-relaxed"
            >
              {renderTextWithQuoteHighlight(
                documentFile.textPreview || '',
                activeQuote?.quote
              )}
            </pre>
          </div>
        )}
      </div>

      {/* Floating Jump-to-Page Scrubber Bar for multi-page PDFs */}
      {documentFile.mimeType === 'application/pdf' && numPages > 1 && (
        <div className="pointer-events-none absolute bottom-3 left-0 right-0 z-20 flex justify-center px-3">
          <div className="pointer-events-auto flex items-center gap-2 px-3 py-1 rounded-xl nx-glass border border-[var(--border-strong)] shadow-2xl text-xs">
            <input
              type="range"
              min={1}
              max={numPages}
              value={currentPage}
              onChange={(e) => scrollToPage(parseInt(e.target.value, 10), false)}
              aria-label="Jump to page scrubber"
              className="w-28 sm:w-40 accent-[var(--accent-primary)] cursor-pointer"
            />
            <span className="font-mono tabular-nums text-[11px] text-[var(--text-primary)]">
              {currentPage} / {numPages}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

function renderTextWithQuoteHighlight(text: string, quote?: string): React.ReactNode {
  if (!quote || quote.trim().length < 4) return text;
  const idx = text.toLowerCase().indexOf(quote.trim().toLowerCase());
  if (idx === -1) return text;
  const end = idx + quote.trim().length;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-[var(--accent-soft)] text-[var(--accent-primary)] rounded px-0.5 ring-1 ring-[var(--accent-border)]">
        {text.slice(idx, end)}
      </mark>
      {text.slice(end)}
    </>
  );
}
