import React, { useEffect, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import { Copy, RotateCcw, RotateCw, Trash2 } from 'lucide-react';
import type { PageAspectMeta } from '../../types/pdfEditor';

interface ThumbnailCardProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy | null;
  pageNumber: number;
  aspect: PageAspectMeta;
  isCurrent: boolean;
  isWithinWindow: boolean;
  isGridMode: boolean;
  scrollRoot: HTMLElement | null;
  onSelectPage: (pageNum: number) => void;
  onDragStartPage: (pageNum: number) => void;
  onDropOnPage: (targetPageNum: number) => void;
  onRotatePage: (pageNum: number, delta: 90 | -90 | 180) => void;
  onDuplicatePage: (pageNum: number) => void;
  onDeletePage: (pageNum: number) => void;
  totalPages: number;
}

const LazyThumbnailCard: React.FC<ThumbnailCardProps> = ({
  pdfDoc,
  pageNumber,
  aspect,
  isCurrent,
  isWithinWindow,
  isGridMode,
  scrollRoot,
  onSelectPage,
  onDragStartPage,
  onDropOnPage,
  onRotatePage,
  onDuplicatePage,
  onDeletePage,
  totalPages,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const [isNearViewport, setIsNearViewport] = useState(pageNumber <= 6);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const el = cardRef.current;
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

  // Memory cleanup beyond sliding window / off-screen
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

    async function renderThumb() {
      if (!pdfDoc || !canvas) return;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;

      const baseVp = page.getViewport({ scale: 1 });
      const targetWidth = isGridMode ? 180 : 120;
      const scale = targetWidth / Math.max(100, baseVp.width);
      const vp = page.getViewport({ scale });

      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const task = page.render({ canvasContext: ctx, viewport: vp, canvas });
      renderTaskRef.current = task;
      await task.promise;
      if (!cancelled) setRendered(true);
    }

    renderThumb().catch(() => {});
    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [pdfDoc, pageNumber, isNearViewport, isWithinWindow, isGridMode]);

  const ratioPct = (aspect.height / Math.max(1, aspect.width)) * 100;

  return (
    <div
      ref={cardRef}
      draggable
      onDragStart={() => onDragStartPage(pageNumber)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onDropOnPage(pageNumber);
      }}
      onClick={() => onSelectPage(pageNumber)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectPage(pageNumber);
        }
      }}
      className={`group relative rounded-xl p-1.5 border transition-all cursor-pointer select-none ${
        isCurrent
          ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] shadow-[var(--card-shadow)]'
          : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
      }`}
    >
      <div
        className="relative w-full rounded-lg overflow-hidden bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
        style={{ paddingBottom: `${Math.min(180, Math.max(60, ratioPct))}%` }}
      >
        <canvas
          ref={canvasRef}
          className={`absolute inset-0 w-full h-full object-contain bg-white transition-opacity ${
            rendered ? 'opacity-100' : 'opacity-0'
          }`}
        />
        {!rendered && (
          <div className="absolute inset-0 flex items-center justify-center bg-[var(--bg-surface)] text-[10px] font-mono tabular-nums text-[var(--text-muted)]">
            #{pageNumber}
          </div>
        )}
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
        <span className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
          {pageNumber}
        </span>

        <div
          className={`flex items-center gap-0.5 ${
            isGridMode ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          } transition-opacity`}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onRotatePage(pageNumber, -90)}
            className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--accent-primary)] cursor-pointer"
            title="Rotate 90° CCW"
            aria-label={`Rotate page ${pageNumber} counter-clockwise`}
          >
            <RotateCcw className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onRotatePage(pageNumber, 90)}
            className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--accent-primary)] cursor-pointer"
            title="Rotate 90° CW"
            aria-label={`Rotate page ${pageNumber} clockwise`}
          >
            <RotateCw className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onDuplicatePage(pageNumber)}
            className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--accent-secondary)] cursor-pointer"
            title="Duplicate page"
            aria-label={`Duplicate page ${pageNumber}`}
          >
            <Copy className="w-3 h-3" />
          </button>
          {totalPages > 1 && (
            <button
              type="button"
              onClick={() => onDeletePage(pageNumber)}
              className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
              title="Delete page"
              aria-label={`Delete page ${pageNumber}`}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface VirtualizedThumbnailStripProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy | null;
  pageMeta: PageAspectMeta[];
  currentPage: number;
  mode: 'strip' | 'grid';
  onSelectPage: (pageNum: number) => void;
  onReorderPages: (fromPage: number, toPage: number) => void;
  onRotatePage: (pageNum: number, delta: 90 | -90 | 180) => void;
  onDuplicatePage: (pageNum: number) => void;
  onDeletePage: (pageNum: number) => void;
}

export const VirtualizedThumbnailStrip: React.FC<VirtualizedThumbnailStripProps> = ({
  pdfDoc,
  pageMeta,
  currentPage,
  mode,
  onSelectPage,
  onReorderPages,
  onRotatePage,
  onDuplicatePage,
  onDeletePage,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [scrollRoot, setScrollRoot] = useState<HTMLElement | null>(null);
  const dragFromRef = useRef<number | null>(null);

  useEffect(() => {
    setScrollRoot(scrollContainerRef.current);
  }, []);

  return (
    <div
      ref={scrollContainerRef}
      className={
        mode === 'grid'
          ? 'flex-1 overflow-y-auto p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 content-start'
          : 'h-full overflow-y-auto p-2 space-y-2.5'
      }
    >
      {pageMeta.map((meta, idx) => {
        const pageNum = idx + 1;
        const isWithinWindow = Math.abs(pageNum - currentPage) <= 6;
        return (
          <LazyThumbnailCard
            key={`thumb-${pageNum}-${meta.width}-${meta.height}`}
            pdfDoc={pdfDoc}
            pageNumber={pageNum}
            aspect={meta}
            isCurrent={currentPage === pageNum}
            isWithinWindow={isWithinWindow}
            isGridMode={mode === 'grid'}
            scrollRoot={scrollRoot}
            onSelectPage={onSelectPage}
            onDragStartPage={(p) => {
              dragFromRef.current = p;
            }}
            onDropOnPage={(target) => {
              if (dragFromRef.current && dragFromRef.current !== target) {
                onReorderPages(dragFromRef.current, target);
              }
              dragFromRef.current = null;
            }}
            onRotatePage={onRotatePage}
            onDuplicatePage={onDuplicatePage}
            onDeletePage={onDeletePage}
            totalPages={pageMeta.length}
          />
        );
      })}
    </div>
  );
};
