import React, { useEffect, useRef, useState } from 'react';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import {
  Upload,
  RotateCcw,
  RotateCw,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Download,
  Scissors,
  Droplets,
  Minimize2,
  GripVertical,
  Archive,
  Layers,
} from 'lucide-react';
import type { StudioPageItem, WatermarkConfig } from '../types';
import {
  buildPdfFromStudioPages,
  ingestFilesToStudioPages,
  parsePageRangeGroups,
  splitPagesCombined,
  splitPagesToZip,
  triggerDownload,
} from '../utils/pdfClient';
import { compressPdfBytes } from '../utils/cryptoVault';
import { formatBytes } from '../utils/fileHelpers';

export type PdfCoreSubTool = 'merge' | 'split' | 'compress' | 'watermark';

interface PdfCoreWorkspaceProps {
  activeTool: PdfCoreSubTool;
  pages: StudioPageItem[];
  setPages: React.Dispatch<React.SetStateAction<StudioPageItem[]>>;
  pendingFiles: File[] | null;
  onConsumePendingFiles: () => void;
  onNotify: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

export const PdfCoreWorkspace: React.FC<PdfCoreWorkspaceProps> = ({
  activeTool,
  pages,
  setPages,
  pendingFiles,
  onConsumePendingFiles,
  onNotify,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  // Drag reorder state
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);

  // Split state
  const [splitRange, setSplitRange] = useState('1-2');

  // Compress state
  const [compressFile, setCompressFile] = useState<{
    name: string;
    bytes: Uint8Array;
  } | null>(null);
  const [compressPreset, setCompressPreset] = useState<'low' | 'balanced' | 'high'>(
    'balanced'
  );
  const [compressResult, setCompressResult] = useState<{
    originalSize: number;
    compressedSize: number;
    bytes: Uint8Array;
  } | null>(null);

  // Watermark & Page Numbers state
  const [watermark, setWatermark] = useState<WatermarkConfig>({
    enabled: true,
    text: 'CONFIDENTIAL',
    opacity: 0.25,
    fontSize: 48,
    angle: -45,
    color: 'cyan',
  });
  const [pageNumbersEnabled, setPageNumbersEnabled] = useState(true);
  const [pageNumPosition, setPageNumPosition] = useState<
    'bottom-center' | 'bottom-right' | 'top-right'
  >('bottom-center');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const compressInputRef = useRef<HTMLInputElement | null>(null);

  const ingestFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setIsBusy(true);
    try {
      if (activeTool === 'compress' && files[0]) {
        const bytes = new Uint8Array(await files[0].arrayBuffer());
        setCompressFile({ name: files[0].name, bytes });
        setCompressResult(null);
        onNotify('info', `Loaded "${files[0].name}" ready for compression.`);
      } else {
        const newPages = await ingestFilesToStudioPages(files);
        setPages((prev) => {
          const updated = [...prev, ...newPages];
          if (updated.length > 0 && prev.length === 0) {
            setSplitRange(updated.length > 1 ? `1-${Math.min(2, updated.length)}` : '1');
          }
          return updated;
        });
        onNotify('success', `Loaded ${newPages.length} page(s) into PDF Studio.`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed loading file.');
    } finally {
      setIsBusy(false);
    }
  };

  useEffect(() => {
    if (pendingFiles && pendingFiles.length > 0) {
      const files = [...pendingFiles];
      onConsumePendingFiles();
      ingestFiles(files);
    }
  }, [pendingFiles]);

  // Merge / Reorder helpers
  const rotatePage = (id: string, delta: number) => {
    setPages((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, rotation: (((p.rotation + delta) % 360) + 360) % 360 } : p
      )
    );
  };

  const movePage = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const cp = [...prev];
      const [item] = cp.splice(index, 1);
      cp.splice(target, 0, item);
      return cp;
    });
  };

  const handleReorderDrop = (targetIdx: number) => {
    if (dragIdx === null || dragIdx === targetIdx) {
      setDragIdx(null);
      setDropIdx(null);
      return;
    }
    setPages((prev) => {
      const cp = [...prev];
      const [moved] = cp.splice(dragIdx, 1);
      cp.splice(targetIdx, 0, moved);
      return cp;
    });
    setDragIdx(null);
    setDropIdx(null);
  };

  const handleDownloadMerged = async () => {
    if (pages.length === 0) return;
    setIsBusy(true);
    try {
      const bytes = await buildPdfFromStudioPages(pages);
      triggerDownload(bytes, 'nexus-merged.pdf', 'application/pdf');
      onNotify('success', `Merged ${pages.length} pages into nexus-merged.pdf.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Merge failed.');
    } finally {
      setIsBusy(false);
    }
  };

  // Split & Burst handlers
  const handleExtractRange = async () => {
    if (pages.length === 0) return;
    setIsBusy(true);
    try {
      const bytes = await splitPagesCombined(pages, splitRange);
      triggerDownload(bytes, 'nexus-extracted-pages.pdf', 'application/pdf');
      onNotify('success', `Extracted pages (${splitRange}) into PDF.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Split range error.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSplitSegmentsZip = async () => {
    if (pages.length === 0) return;
    setIsBusy(true);
    try {
      const blob = await splitPagesToZip(pages, splitRange);
      triggerDownload(blob, 'nexus-split-ranges.zip', 'application/zip');
      onNotify('success', `Split ranges (${splitRange}) into ZIP archive.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Split failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleBurstAllPages = async () => {
    if (pages.length === 0) return;
    setIsBusy(true);
    try {
      const zip = new JSZip();
      for (let i = 0; i < pages.length; i++) {
        const singleBytes = await buildPdfFromStudioPages([pages[i]]);
        zip.file(`page-${String(i + 1).padStart(3, '0')}.pdf`, singleBytes);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      triggerDownload(blob, 'nexus-burst-all-pages.zip', 'application/zip');
      onNotify('success', `Burst ${pages.length} pages into individual PDFs (ZIP).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Burst export failed.');
    } finally {
      setIsBusy(false);
    }
  };

  // Compress handler
  const handleRunCompression = async () => {
    let sourceBytes = compressFile?.bytes;
    let sourceName = compressFile?.name || 'studio-document.pdf';

    if (!sourceBytes && pages.length > 0) {
      sourceBytes = await buildPdfFromStudioPages(pages);
      sourceName = pages[0].sourceFileName;
    }
    if (!sourceBytes) return;

    setIsBusy(true);
    try {
      const quality =
        compressPreset === 'low' ? 0.38 : compressPreset === 'balanced' ? 0.62 : 0.84;
      const scale =
        compressPreset === 'low' ? 1.0 : compressPreset === 'balanced' ? 1.25 : 1.5;

      const res = await compressPdfBytes(sourceBytes, quality, scale);
      setCompressResult({
        originalSize: res.originalSize,
        compressedSize: res.compressedSize,
        bytes: res.compressedBytes,
      });
      setCompressFile({ name: sourceName, bytes: sourceBytes });
      onNotify(
        'success',
        `Compressed from ${(res.originalSize / (1024 * 1024)).toFixed(2)} MB to ${(
          res.compressedSize /
          (1024 * 1024)
        ).toFixed(2)} MB.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Compression failed.');
    } finally {
      setIsBusy(false);
    }
  };

  // Watermark & Page Numbers handler
  const handleExportWatermarkedAndNumbered = async () => {
    if (pages.length === 0) return;
    setIsBusy(true);
    try {
      const baseBytes = await buildPdfFromStudioPages(pages, watermark);
      const doc = await PDFDocument.load(baseBytes);

      if (pageNumbersEnabled) {
        const font = await doc.embedFont(StandardFonts.Helvetica);
        const allPages = doc.getPages();
        const total = allPages.length;
        allPages.forEach((p, idx) => {
          const { width, height } = p.getSize();
          const rot = p.getRotation().angle;
          const label = `Page ${idx + 1} of ${total}`;
          const textW = font.widthOfTextAtSize(label, 9.5);

          const x =
            pageNumPosition === 'bottom-center'
              ? (width - textW) / 2
              : width - textW - 28;
          const y = pageNumPosition === 'top-right' ? height - 26 : 20;

          p.drawText(label, {
            x,
            y,
            size: 9.5,
            font,
            color: rgb(0.3, 0.38, 0.48),
            rotate: degrees(rot ? 0 : 0),
          });
        });
      }

      const finalBytes = await doc.save();
      triggerDownload(finalBytes, 'nexus-stamped-watermarked.pdf', 'application/pdf');
      onNotify('success', 'Exported watermarked & page-numbered PDF.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setIsBusy(false);
    }
  };

  let splitRangePreview = '';
  if (pages.length > 0 && activeTool === 'split') {
    try {
      const groups = parsePageRangeGroups(splitRange, pages.length);
      splitRangePreview = `${groups.length} output group(s) · ${groups.flat().length} total pages`;
    } catch (err) {
      splitRangePreview = err instanceof Error ? err.message : 'Invalid range';
    }
  }

  // Dedicated Compress View
  if (activeTool === 'compress') {
    const hasSource = Boolean(compressFile) || pages.length > 0;
    return (
      <div className="px-5 lg:px-8 py-6 max-w-[1200px] w-full mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-50">
              Compress & Optimize PDF
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Re-encode embedded page imagery with selectable quality presets directly in browser memory.
            </p>
          </div>
          <button
            type="button"
            onClick={() => compressInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
          >
            <Upload className="w-3.5 h-3.5" />
            Select PDF
          </button>
          <input
            ref={compressInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                setCompressFile({
                  name: f.name,
                  bytes: new Uint8Array(await f.arrayBuffer()),
                });
                setCompressResult(null);
              }
              e.target.value = '';
            }}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-2xl bg-[#111827] border border-slate-800 p-6 space-y-5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={async (e) => {
                e.preventDefault();
                setIsDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) {
                  setCompressFile({
                    name: f.name,
                    bytes: new Uint8Array(await f.arrayBuffer()),
                  });
                  setCompressResult(null);
                }
              }}
              onClick={() => compressInputRef.current?.click()}
              className={`cursor-pointer rounded-xl border-2 border-dashed py-10 px-6 text-center transition-colors ${
                isDragging
                  ? 'border-cyan-400 bg-cyan-950/20'
                  : 'border-slate-700 bg-[#090D16] hover:border-cyan-500/50'
              }`}
            >
              <Minimize2 className="w-7 h-7 text-emerald-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-100">
                {compressFile
                  ? `${compressFile.name} (${formatBytes(compressFile.bytes.byteLength)})`
                  : pages.length > 0
                    ? `Ready to compress ${pages.length} staged Studio pages (or drop a PDF)`
                    : 'Drop a PDF file here to compress'}
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">
                Compression Quality Preset
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      id: 'low',
                      title: 'Low (Max Savings)',
                      desc: '1.0x DPI · 38% JPEG',
                    },
                    {
                      id: 'balanced',
                      title: 'Balanced',
                      desc: '1.25x DPI · 62% JPEG',
                    },
                    {
                      id: 'high',
                      title: 'High Quality',
                      desc: '1.5x DPI · 84% JPEG',
                    },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setCompressPreset(preset.id)}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      compressPreset === preset.id
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-800 bg-[#090D16] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="text-xs font-semibold">{preset.title}</div>
                    <div className="text-[11px] font-mono mt-0.5 opacity-80">
                      {preset.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={!hasSource || isBusy}
              onClick={handleRunCompression}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold"
            >
              <Minimize2 className="w-4 h-4" />
              {isBusy ? 'Optimizing PDF...' : 'Compress & Optimize PDF'}
            </button>
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-[#111827] border border-slate-800 p-6 space-y-4">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Before / After Savings
            </h2>
            {!compressResult ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                Run compression to preview exact MB savings before downloading the optimized file.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800">
                    <div className="text-[11px] text-slate-400">Before</div>
                    <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-200">
                      {(compressResult.originalSize / (1024 * 1024)).toFixed(2)} MB
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800">
                    <div className="text-[11px] text-slate-400">After</div>
                    <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-emerald-300">
                      {(compressResult.compressedSize / (1024 * 1024)).toFixed(2)} MB
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800">
                    <div className="text-[11px] text-slate-400">Saved</div>
                    <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-cyan-300">
                      {Math.round(
                        ((compressResult.originalSize - compressResult.compressedSize) /
                          Math.max(1, compressResult.originalSize)) *
                          100
                      )}
                      %
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      compressResult.bytes,
                      (compressFile?.name || 'document').replace(/\.pdf$/i, '') +
                        '-compressed.pdf',
                      'application/pdf'
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Download Optimized PDF
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Merge / Split / Watermark shared studio canvas + contextual right panel
  return (
    <div className="px-5 lg:px-8 py-6 max-w-[1440px] w-full mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-50">
            {activeTool === 'merge' && 'Merge & Reorder PDFs'}
            {activeTool === 'split' && 'Split & Extract Pages'}
            {activeTool === 'watermark' && 'Watermark & Page Numbers'}
          </h1>
          <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {pages.length} page{pages.length === 1 ? '' : 's'} staged in browser memory
          </p>
        </div>

        <div className="flex items-center gap-2">
          {pages.length > 0 && (
            <button
              type="button"
              onClick={() => setPages([])}
              className="px-3 py-2 rounded-lg border border-slate-700 bg-[#111827] text-xs text-slate-300 hover:text-rose-300"
            >
              Clear Pages
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
          >
            <Upload className="w-3.5 h-3.5" />
            Add PDFs / Images
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.webp,.md,.txt"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) ingestFiles(Array.from(e.target.files));
              e.target.value = '';
            }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Page Thumbnail Grid */}
        <div className="xl:col-span-8 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                ingestFiles(Array.from(e.dataTransfer.files));
              }
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-2xl border-2 border-dashed transition-colors ${
              pages.length === 0 ? 'py-16 px-6' : 'py-4 px-5'
            } ${
              isDragging
                ? 'border-cyan-400 bg-cyan-950/20'
                : 'border-slate-700/80 bg-[#111827]/70 hover:border-cyan-500/50'
            }`}
          >
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 text-center sm:text-left">
              <Upload className="w-5 h-5 text-cyan-400 shrink-0" />
              <p className="text-xs sm:text-sm text-slate-200">
                {isBusy
                  ? 'Rendering visual page thumbnails...'
                  : 'Drop PDFs or images here to stage pages locally'}
              </p>
            </div>
          </div>

          {pages.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {pages.map((page, idx) => (
                <div
                  key={page.id}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropIdx(idx);
                  }}
                  onDragLeave={() => setDropIdx(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleReorderDrop(idx);
                  }}
                  onDragEnd={() => {
                    setDragIdx(null);
                    setDropIdx(null);
                  }}
                  className={`rounded-xl bg-[#111827] border p-2.5 flex flex-col gap-2 transition-all ${
                    dropIdx === idx && dragIdx !== idx
                      ? 'border-cyan-400 ring-2 ring-cyan-400/40'
                      : 'border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-cyan-300">
                      <GripVertical className="w-3.5 h-3.5 text-slate-500 cursor-grab" />
                      #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPages((prev) => prev.filter((p) => p.id !== page.id))
                      }
                      className="p-1 rounded text-slate-500 hover:text-rose-400"
                      aria-label={`Delete page ${idx + 1}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="relative aspect-[3/4] rounded-lg bg-[#090D16] border border-slate-800 overflow-hidden flex items-center justify-center p-2">
                    <img
                      src={page.thumbnailUrl}
                      alt={`Page ${idx + 1}`}
                      style={{ transform: `rotate(${page.rotation}deg)` }}
                      className="max-w-full max-h-full object-contain transition-transform"
                    />
                    {activeTool === 'watermark' && watermark.enabled && watermark.text && (
                      <div
                        style={{
                          transform: `rotate(${watermark.angle}deg)`,
                          opacity: Math.min(0.85, watermark.opacity + 0.15),
                        }}
                        className="absolute inset-0 flex items-center justify-center pointer-events-none"
                      >
                        <span
                          className={`text-xs font-bold tracking-wider uppercase ${
                            watermark.color === 'emerald'
                              ? 'text-emerald-400'
                              : watermark.color === 'rose'
                                ? 'text-rose-400'
                                : watermark.color === 'slate'
                                  ? 'text-slate-500'
                                  : 'text-cyan-400'
                          }`}
                        >
                          {watermark.text}
                        </span>
                      </div>
                    )}
                    {activeTool === 'watermark' && pageNumbersEnabled && (
                      <span
                        className={`absolute text-[9px] font-mono text-slate-600 bg-white/80 px-1 rounded ${
                          pageNumPosition === 'top-right'
                            ? 'top-1.5 right-1.5'
                            : pageNumPosition === 'bottom-right'
                              ? 'bottom-1.5 right-1.5'
                              : 'bottom-1.5 left-1/2 -translate-x-1/2'
                        }`}
                      >
                        Page {idx + 1} of {pages.length}
                      </span>
                    )}
                  </div>

                  <div className="text-[11px] text-slate-400 truncate">
                    {page.sourceFileName}
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => movePage(idx, -1)}
                        className="p-1 text-slate-400 hover:text-slate-100 disabled:opacity-25"
                        aria-label="Move page earlier"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === pages.length - 1}
                        onClick={() => movePage(idx, 1)}
                        className="p-1 text-slate-400 hover:text-slate-100 disabled:opacity-25"
                        aria-label="Move page later"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => rotatePage(page.id, -90)}
                        className="p-1 text-slate-400 hover:text-cyan-300"
                        aria-label="Rotate left 90 degrees"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => rotatePage(page.id, 90)}
                        className="p-1 text-slate-400 hover:text-cyan-300"
                        aria-label="Rotate right 90 degrees"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT: Contextual Action Inspector */}
        <aside className="xl:col-span-4 rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4 xl:sticky xl:top-20">
          {activeTool === 'merge' && (
            <>
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-400" />
                <h2 className="font-display text-sm font-semibold text-slate-100">
                  Merge & Reorder Export
                </h2>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Drag thumbnails to reorder pages, rotate individual pages 90°, delete unwanted pages, and download the combined PDF.
              </p>
              <button
                type="button"
                disabled={pages.length === 0 || isBusy}
                onClick={handleDownloadMerged}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                Merge & Download PDF ({pages.length})
              </button>
            </>
          )}

          {activeTool === 'split' && (
            <>
              <div className="flex items-center gap-2">
                <Scissors className="w-4 h-4 text-cyan-400" />
                <h2 className="font-display text-sm font-semibold text-slate-100">
                  Split & Extract Pages
                </h2>
              </div>

              <div className="space-y-2">
                <label className="block text-xs text-slate-400">
                  Custom Page Ranges (e.g. 1-3, 5, 8-10)
                </label>
                <input
                  type="text"
                  value={splitRange}
                  onChange={(e) => setSplitRange(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-400"
                />
                {splitRangePreview && (
                  <p className="text-[11px] font-mono text-slate-400">
                    {splitRangePreview}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={pages.length === 0 || isBusy}
                  onClick={handleExtractRange}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Extract Range as Single PDF
                </button>
                <button
                  type="button"
                  disabled={pages.length === 0 || isBusy}
                  onClick={handleSplitSegmentsZip}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-700 bg-[#090D16] hover:border-cyan-500/50 disabled:opacity-40 text-xs font-medium text-slate-200"
                >
                  <Archive className="w-3.5 h-3.5 text-cyan-400" />
                  Split Ranges into ZIP
                </button>
                <div className="pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    disabled={pages.length === 0 || isBusy}
                    onClick={handleBurstAllPages}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold"
                  >
                    <Scissors className="w-4 h-4" />
                    Burst Every Page to Individual PDFs (ZIP)
                  </button>
                </div>
              </div>
            </>
          )}

          {activeTool === 'watermark' && (
            <>
              <div className="flex items-center gap-2">
                <Droplets className="w-4 h-4 text-emerald-400" />
                <h2 className="font-display text-sm font-semibold text-slate-100">
                  Watermark & Page Numbers
                </h2>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-200">
                    Diagonal Watermark
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={watermark.enabled}
                    onClick={() =>
                      setWatermark((w) => ({ ...w, enabled: !w.enabled }))
                    }
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                      watermark.enabled ? 'bg-emerald-500' : 'bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                        watermark.enabled ? 'translate-x-4.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {watermark.enabled && (
                  <div className="space-y-3">
                    <input
                      type="text"
                      value={watermark.text}
                      onChange={(e) =>
                        setWatermark((w) => ({ ...w, text: e.target.value }))
                      }
                      placeholder="Watermark text..."
                      className="w-full px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-xs text-slate-100"
                    />
                    <div className="grid grid-cols-2 gap-3 text-[11px] text-slate-400 tabular-nums">
                      <div>
                        <div className="flex justify-between mb-1">
                          <span>Opacity</span>
                          <span>{Math.round(watermark.opacity * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.08}
                          max={0.75}
                          step={0.02}
                          value={watermark.opacity}
                          onChange={(e) =>
                            setWatermark((w) => ({
                              ...w,
                              opacity: parseFloat(e.target.value),
                            }))
                          }
                          className="w-full accent-emerald-400"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between mb-1">
                          <span>Font Size</span>
                          <span>{watermark.fontSize}pt</span>
                        </div>
                        <input
                          type="range"
                          min={20}
                          max={92}
                          step={2}
                          value={watermark.fontSize}
                          onChange={(e) =>
                            setWatermark((w) => ({
                              ...w,
                              fontSize: parseInt(e.target.value, 10),
                            }))
                          }
                          className="w-full accent-emerald-400"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex gap-1.5">
                        {(['cyan', 'emerald', 'slate', 'rose'] as const).map((col) => (
                          <button
                            key={col}
                            type="button"
                            onClick={() => setWatermark((w) => ({ ...w, color: col }))}
                            className={`px-2 py-1 rounded text-[11px] capitalize border ${
                              watermark.color === col
                                ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                                : 'border-slate-800 bg-[#090D16] text-slate-400'
                            }`}
                          >
                            {col}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div className="pt-3 border-t border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-200">
                      Automatic Page X of Y Footers
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={pageNumbersEnabled}
                      onClick={() => setPageNumbersEnabled((v) => !v)}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                        pageNumbersEnabled ? 'bg-cyan-500' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          pageNumbersEnabled ? 'translate-x-4.5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {pageNumbersEnabled && (
                    <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                      {(
                        [
                          { id: 'bottom-center', label: 'Bottom Ctr' },
                          { id: 'bottom-right', label: 'Bottom Rt' },
                          { id: 'top-right', label: 'Top Rt' },
                        ] as const
                      ).map((pos) => (
                        <button
                          key={pos.id}
                          type="button"
                          onClick={() => setPageNumPosition(pos.id)}
                          className={`py-1.5 rounded-lg border ${
                            pageNumPosition === pos.id
                              ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                              : 'border-slate-800 bg-[#090D16] text-slate-400'
                          }`}
                        >
                          {pos.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={pages.length === 0 || isBusy}
                  onClick={handleExportWatermarkedAndNumbered}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Apply & Download PDF
                </button>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
};
