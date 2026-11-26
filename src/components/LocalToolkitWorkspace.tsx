import React, { useRef, useState } from 'react';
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
  Image as ImageIcon,
  FileText,
  Layers,
  CheckSquare,
  Square,
  Plus,
  Archive,
  GripVertical,
  Sparkles,
} from 'lucide-react';
import type {
  ExportedPngPage,
  StudioPageItem,
  ToolkitMode,
  WatermarkConfig,
} from '../types';
import {
  buildPdfFromImages,
  buildPdfFromStudioPages,
  buildPdfFromTextOrMarkdown,
  downloadPngsZip,
  exportPdfBytesToPngs,
  ingestFilesToStudioPages,
  parsePageRangeGroups,
  renderPdfPageThumbnails,
  splitPagesCombined,
  splitPagesToZip,
  triggerDownload,
  type ImageToPdfOptions,
} from '../utils/pdfClient';
import { formatBytes } from '../utils/fileHelpers';

interface LocalToolkitWorkspaceProps {
  pages: StudioPageItem[];
  setPages: React.Dispatch<React.SetStateAction<StudioPageItem[]>>;
  onOpenMobileMenu: () => void;
}

const SAMPLE_MARKDOWN = `# Q4 Infrastructure & Operations Summary

## Executive Overview
All core client-side document engines transitioned to zero-copy worker pipelines in Q4, reducing median rasterization latency across multi-page PDF bundles.

## Key Operational Highlights
- Automated batch page verification across 48 regional compliance archives
- Standardized A4 and Letter export templates for engineering specs
- Reduced archival storage footprint by 31% through lossless image packing

### Engineering Milestones
1. Deployed high-DPI canvas thumbnail previews at 2x scale
2. Added multi-range PDF splitting and diagonal watermark overlays
3. Verified cross-browser UTF-8 text normalization

---

\`\`\`
Pipeline: pdf-lib + pdfjs-dist -> Local Browser Memory (Zero Server Upload)
\`\`\`
`;

export const LocalToolkitWorkspace: React.FC<LocalToolkitWorkspaceProps> = ({
  pages,
  setPages,
  onOpenMobileMenu,
}) => {
  const [mode, setMode] = useState<ToolkitMode>('studio');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Drag-and-drop reorder state
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragTargetIndex, setDragTargetIndex] = useState<number | null>(null);

  // Split & Watermark state
  const [splitRange, setSplitRange] = useState('1-2');
  const [watermark, setWatermark] = useState<WatermarkConfig>({
    enabled: false,
    text: 'CONFIDENTIAL',
    opacity: 0.22,
    fontSize: 48,
    angle: -45,
    color: 'cyan',
  });

  // Images to PDF state
  const [imageFiles, setImageFiles] = useState<
    Array<{ id: string; file: File; previewUrl: string }>
  >([]);
  const [imgOptions, setImgOptions] = useState<ImageToPdfOptions>({
    pageSize: 'a4',
    orientation: 'auto',
    marginPt: 24,
  });

  // Markdown / Text to PDF state
  const [textTitle, setTextTitle] = useState('Document Export');
  const [textContent, setTextContent] = useState(SAMPLE_MARKDOWN);
  const [textPageSize, setTextPageSize] = useState<'a4' | 'letter'>('a4');
  const [textFontSize, setTextFontSize] = useState(11);

  // PDF to PNG state
  const [pngScale, setPngScale] = useState<1 | 2 | 3>(2);
  const [exportedPngs, setExportedPngs] = useState<ExportedPngPage[]>([]);
  const [pngSourceName, setPngSourceName] = useState('document');

  const studioFileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const textFileInputRef = useRef<HTMLInputElement | null>(null);
  const pngPdfInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (msg: string) => {
    setErrorMessage(null);
    setStatusMessage(msg);
  };

  const fail = (err: unknown) => {
    setStatusMessage(null);
    setErrorMessage(err instanceof Error ? err.message : 'Operation failed.');
  };

  const handleIngestStudioFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setIsBusy(true);
    setErrorMessage(null);
    try {
      const newPages = await ingestFilesToStudioPages(files);
      setPages((prev) => {
        const updated = [...prev, ...newPages];
        if (updated.length > 0 && prev.length === 0) {
          setSplitRange(updated.length > 1 ? `1-${Math.min(2, updated.length)}` : '1');
        }
        return updated;
      });
      notify(`Loaded ${newPages.length} page${newPages.length === 1 ? '' : 's'} locally.`);
    } catch (err) {
      fail(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleLoadSampleToStudio = async () => {
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const pdfBytes = await buildPdfFromTextOrMarkdown(SAMPLE_MARKDOWN, {
        title: 'Sample Operations Brief',
        pageSize: 'a4',
        fontSize: 11,
        marginPt: 48,
      });
      const samplePages = await renderPdfPageThumbnails(
        pdfBytes,
        'sample-operations-brief.pdf',
        'pdf'
      );
      setPages((prev) => [...prev, ...samplePages]);
      setSplitRange('1');
      notify('Generated a local sample PDF in your studio.');
    } catch (err) {
      fail(err);
    } finally {
      setIsBusy(false);
    }
  };

  const rotatePage = (id: string, delta: number) => {
    setPages((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, rotation: (((p.rotation + delta) % 360) + 360) % 360 } : p
      )
    );
  };

  const movePage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleReorderDrop = (dropIndex: number) => {
    if (draggedIndex === null || draggedIndex === dropIndex) {
      setDraggedIndex(null);
      setDragTargetIndex(null);
      return;
    }
    setPages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(draggedIndex, 1);
      copy.splice(dropIndex, 0, moved);
      return copy;
    });
    setDraggedIndex(null);
    setDragTargetIndex(null);
  };

  const toggleSelectPage = (id: string) => {
    setPages((prev) => prev.map((p) => (p.id === id ? { ...p, selected: !p.selected } : p)));
  };

  const selectAllPages = (selected: boolean) => {
    setPages((prev) => prev.map((p) => ({ ...p, selected })));
  };

  const removePage = (id: string) => {
    setPages((prev) => prev.filter((p) => p.id !== id));
  };

  const selectedPages = pages.filter((p) => p.selected);

  const handleExportMergedPdf = async (onlySelected: boolean) => {
    const target = onlySelected ? selectedPages : pages;
    if (target.length === 0) {
      fail(new Error('Select at least one page to export.'));
      return;
    }
    setIsBusy(true);
    try {
      const bytes = await buildPdfFromStudioPages(target, watermark);
      const name = watermark.enabled ? 'nexus-watermarked.pdf' : 'nexus-merged.pdf';
      triggerDownload(bytes, name, 'application/pdf');
      notify(`Exported ${target.length} page${target.length === 1 ? '' : 's'} to ${name}.`);
    } catch (err) {
      fail(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSplitCombined = async () => {
    if (pages.length === 0) return;
    setIsBusy(true);
    try {
      const bytes = await splitPagesCombined(pages, splitRange, watermark);
      triggerDownload(bytes, 'nexus-split-extract.pdf', 'application/pdf');
      notify(`Extracted pages (${splitRange}) into nexus-split-extract.pdf.`);
    } catch (err) {
      fail(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSplitZip = async () => {
    if (pages.length === 0) return;
    setIsBusy(true);
    try {
      const zipBlob = await splitPagesToZip(pages, splitRange, watermark);
      triggerDownload(zipBlob, 'nexus-split-segments.zip', 'application/zip');
      notify(`Split ranges (${splitRange}) into separate PDFs inside ZIP.`);
    } catch (err) {
      fail(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleExportStudioToPngs = async (onlySelected: boolean) => {
    const target = onlySelected ? selectedPages : pages;
    if (target.length === 0) {
      fail(new Error('Select at least one page to export as PNG.'));
      return;
    }
    setIsBusy(true);
    try {
      const bytes = await buildPdfFromStudioPages(target, watermark);
      const pngs = await exportPdfBytesToPngs(bytes, 'studio-page', pngScale);
      if (pngs.length === 1) {
        triggerDownload(pngs[0].blob, pngs[0].fileName, 'image/png');
        notify(`Exported ${pngs[0].fileName}.`);
      } else {
        await downloadPngsZip(pngs, 'nexus-pages-png.zip');
        notify(`Exported ${pngs.length} PNG images in nexus-pages-png.zip.`);
      }
    } catch (err) {
      fail(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSinglePagePngDownload = async (page: StudioPageItem, idx: number) => {
    setIsBusy(true);
    try {
      const bytes = await buildPdfFromStudioPages([page], watermark);
      const pngs = await exportPdfBytesToPngs(bytes, `page-${idx + 1}`, 2);
      if (pngs[0]) {
        triggerDownload(pngs[0].blob, pngs[0].fileName, 'image/png');
        notify(`Downloaded ${pngs[0].fileName}.`);
      }
    } catch (err) {
      fail(err);
    } finally {
      setIsBusy(false);
    }
  };

  // Images to PDF Handlers
  const handleAddImages = (fileList: FileList | File[]) => {
    const accepted = Array.from(fileList).filter(
      (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name)
    );
    if (accepted.length === 0) {
      fail(new Error('Please select PNG, JPG, or WEBP image files.'));
      return;
    }
    const items = accepted.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setImageFiles((prev) => [...prev, ...items]);
    notify(`Added ${items.length} image${items.length === 1 ? '' : 's'}.`);
  };

  const handleConvertImagesToPdf = async (sendToStudio = false) => {
    if (imageFiles.length === 0) return;
    setIsBusy(true);
    try {
      const bytes = await buildPdfFromImages(
        imageFiles.map((i) => i.file),
        imgOptions
      );
      if (sendToStudio) {
        const rendered = await renderPdfPageThumbnails(bytes, 'images-bundle.pdf', 'image');
        setPages((prev) => [...prev, ...rendered]);
        setMode('studio');
        notify(`Added ${rendered.length} image page(s) to Studio.`);
      } else {
        triggerDownload(bytes, 'images-to-pdf.pdf', 'application/pdf');
        notify(`Downloaded images-to-pdf.pdf (${imageFiles.length} pages).`);
      }
    } catch (err) {
      fail(err);
    } finally {
      setIsBusy(false);
    }
  };

  // Text / Markdown to PDF Handlers
  const handleLoadTextFile = async (file: File) => {
    const content = await file.text();
    setTextTitle(file.name.replace(/\.(md|markdown|txt)$/i, ''));
    setTextContent(content);
    notify(`Loaded "${file.name}" into editor.`);
  };

  const handleConvertTextToPdf = async (sendToStudio = false) => {
    if (!textContent.trim()) {
      fail(new Error('Enter or drop Markdown/text content first.'));
      return;
    }
    setIsBusy(true);
    try {
      const bytes = await buildPdfFromTextOrMarkdown(textContent, {
        title: textTitle,
        pageSize: textPageSize,
        fontSize: textFontSize,
        marginPt: 48,
      });
      if (sendToStudio) {
        const fileName = `${(textTitle || 'document').toLowerCase().replace(/\s+/g, '-')}.pdf`;
        const rendered = await renderPdfPageThumbnails(bytes, fileName, 'text');
        setPages((prev) => [...prev, ...rendered]);
        setMode('studio');
        notify(`Added ${rendered.length} formatted page(s) to Studio.`);
      } else {
        const fileName = `${(textTitle || 'document').toLowerCase().replace(/\s+/g, '-')}.pdf`;
        triggerDownload(bytes, fileName, 'application/pdf');
        notify(`Exported ${fileName}.`);
      }
    } catch (err) {
      fail(err);
    } finally {
      setIsBusy(false);
    }
  };

  // PDF to PNG Handlers
  const handleRenderPdfFileToPngs = async (file: File) => {
    setIsBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const base = file.name.replace(/\.pdf$/i, '');
      setPngSourceName(base);
      const pngs = await exportPdfBytesToPngs(bytes, base, pngScale);
      setExportedPngs(pngs);
      notify(`Rendered ${pngs.length} high-res PNG page(s) at ${pngScale}x scale.`);
    } catch (err) {
      fail(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRenderStudioToPngGallery = async () => {
    if (pages.length === 0) return;
    setIsBusy(true);
    try {
      const bytes = await buildPdfFromStudioPages(pages, watermark);
      setPngSourceName('studio-export');
      const pngs = await exportPdfBytesToPngs(bytes, 'studio-export', pngScale);
      setExportedPngs(pngs);
      notify(`Rendered ${pngs.length} PNG page(s) from Studio at ${pngScale}x scale.`);
    } catch (err) {
      fail(err);
    } finally {
      setIsBusy(false);
    }
  };

  let splitPreviewText = '';
  if (pages.length > 0) {
    try {
      const groups = parsePageRangeGroups(splitRange, pages.length);
      const count = groups.flat().length;
      splitPreviewText = `${groups.length} segment${groups.length === 1 ? '' : 's'} · ${count} page${count === 1 ? '' : 's'}`;
    } catch (err) {
      splitPreviewText = err instanceof Error ? err.message : 'Invalid range';
    }
  }

  return (
    <div className="flex flex-col min-h-screen bg-[#080d18]">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-4 px-5 lg:px-7 h-16 bg-[#080d18]/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs font-medium text-slate-200 whitespace-nowrap"
          >
            Menu
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-lg font-semibold text-slate-50 truncate">
              Local PDF & File Toolkit
            </h1>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 tabular-nums whitespace-nowrap">
            <span aria-hidden="true">·</span>
            <span>{pages.length} studio pages</span>
            <span aria-hidden="true">·</span>
            <span>Client-side processing</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {pages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPages([]);
                notify('Cleared studio pages.');
              }}
              className="px-3 py-2 rounded-lg border border-slate-700/80 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-300 transition-colors whitespace-nowrap shrink-0"
            >
              Clear Studio
            </button>
          )}
          <button
            type="button"
            onClick={() => studioFileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 shadow-[0_0_20px_-6px_rgba(34,211,238,0.6)]"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Files
          </button>
          <input
            ref={studioFileInputRef}
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.webp,.md,.markdown,.txt"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) {
                if (mode !== 'studio') setMode('studio');
                handleIngestStudioFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 px-5 lg:px-7 py-5 space-y-5 max-w-[1440px] w-full mx-auto">
        {/* Sub-mode Segmented Tabs & Status Banner */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-800 overflow-x-auto max-w-full"
            role="tablist"
            aria-label="Toolkit tools"
          >
            {[
              { id: 'studio' as ToolkitMode, label: 'Unified PDF Studio', icon: Layers },
              { id: 'images-to-pdf' as ToolkitMode, label: 'Images to PDF', icon: ImageIcon },
              { id: 'text-to-pdf' as ToolkitMode, label: 'Markdown & Text to PDF', icon: FileText },
              { id: 'pdf-to-png' as ToolkitMode, label: 'PDF to PNG', icon: Download },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMode(tab.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-800 text-cyan-300 border border-cyan-500/30'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {(statusMessage || errorMessage || isBusy) && (
            <div
              className={`px-3.5 py-2 rounded-lg text-xs font-medium border ${
                errorMessage
                  ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                  : 'bg-emerald-950/30 border-emerald-500/35 text-emerald-200'
              }`}
            >
              {isBusy ? 'Processing locally in browser...' : errorMessage || statusMessage}
            </div>
          )}
        </div>

        {/* MODE 1: UNIFIED PDF STUDIO */}
        {mode === 'studio' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left: Dropzone + Page Thumbnail Canvas */}
            <div className="xl:col-span-8 space-y-4">
              {/* Drag & Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(true);
                }}
                onDragLeave={() => setIsDraggingOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(false);
                  if (e.dataTransfer.files?.length) {
                    handleIngestStudioFiles(e.dataTransfer.files);
                  }
                }}
                onClick={() => studioFileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    studioFileInputRef.current?.click();
                  }
                }}
                className={`group cursor-pointer rounded-2xl border-2 border-dashed transition-all duration-150 ${
                  pages.length === 0 ? 'py-16 px-6' : 'py-5 px-6'
                } ${
                  isDraggingOver
                    ? 'border-cyan-400 bg-cyan-950/25 shadow-[0_0_32px_-12px_rgba(34,211,238,0.5)]'
                    : 'border-slate-700/80 bg-slate-900/45 hover:border-cyan-500/50 hover:bg-slate-900/75'
                }`}
              >
                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 text-center sm:text-left">
                  <div className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-300 shrink-0">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-100">
                      {pages.length === 0
                        ? 'Drop PDFs, PNG/JPG images, or Markdown/TXT files here'
                        : 'Drop additional PDFs, images, or text files to append pages'}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Supports PDF, PNG, JPG, WEBP, MD, and TXT · All files stay strictly on your device
                    </p>
                  </div>
                </div>
              </div>

              {pages.length === 0 && (
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleLoadSampleToStudio}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 bg-slate-900/80 hover:border-cyan-500/50 text-xs font-medium text-slate-200 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                    Load Sample Multi-Page PDF
                  </button>
                </div>
              )}

              {/* Page Grid Header Controls */}
              {pages.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-1">
                  <div className="flex items-center gap-3 text-xs text-slate-400 tabular-nums">
                    <span className="font-medium text-slate-200">
                      {pages.length} page{pages.length === 1 ? '' : 's'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedPages.length} selected</span>
                    <span aria-hidden="true">·</span>
                    <span className="hidden sm:inline">Drag thumbnails to reorder</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => selectAllPages(true)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-900/70 hover:text-cyan-300 text-xs text-slate-300 transition-colors"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => selectAllPages(false)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-900/70 hover:text-slate-100 text-xs text-slate-400 transition-colors"
                    >
                      Deselect All
                    </button>
                  </div>
                </div>
              )}

              {/* Visual Page Thumbnails Grid */}
              {pages.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {pages.map((page, index) => {
                    const isDragTarget = dragTargetIndex === index && draggedIndex !== index;
                    return (
                      <div
                        key={page.id}
                        draggable
                        onDragStart={() => setDraggedIndex(index)}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragTargetIndex(index);
                        }}
                        onDragLeave={() => setDragTargetIndex(null)}
                        onDrop={(e) => {
                          e.preventDefault();
                          handleReorderDrop(index);
                        }}
                        onDragEnd={() => {
                          setDraggedIndex(null);
                          setDragTargetIndex(null);
                        }}
                        className={`group relative flex flex-col rounded-xl border bg-slate-900/70 p-2.5 transition-all duration-150 ${
                          isDragTarget
                            ? 'border-cyan-400 ring-2 ring-cyan-400/40 scale-[1.02]'
                            : page.selected
                              ? 'border-cyan-500/45 shadow-[0_0_20px_-10px_rgba(34,211,238,0.35)]'
                              : 'border-slate-800 opacity-75 hover:opacity-100'
                        }`}
                      >
                        {/* Top Card Row: Index + Select + Remove */}
                        <div className="flex items-center justify-between gap-1 mb-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="cursor-grab active:cursor-grabbing text-slate-500 hover:text-slate-300"
                              title="Drag to reorder"
                            >
                              <GripVertical className="w-3.5 h-3.5" />
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleSelectPage(page.id)}
                              className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-slate-200 hover:text-cyan-300"
                              aria-label={`Select page ${index + 1}`}
                            >
                              {page.selected ? (
                                <CheckSquare className="w-3.5 h-3.5 text-cyan-400" />
                              ) : (
                                <Square className="w-3.5 h-3.5 text-slate-500" />
                              )}
                              <span>#{index + 1}</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => removePage(page.id)}
                            className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition-colors"
                            aria-label={`Remove page ${index + 1}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Thumbnail Image Preview */}
                        <div
                          onClick={() => toggleSelectPage(page.id)}
                          className="relative aspect-[3/4] w-full rounded-lg bg-slate-950 border border-slate-800/80 overflow-hidden flex items-center justify-center cursor-pointer p-2"
                        >
                          <img
                            src={page.thumbnailUrl}
                            alt={`${page.sourceFileName} page ${page.pageIndex + 1}`}
                            style={{
                              transform: `rotate(${page.rotation}deg)`,
                            }}
                            className="max-w-full max-h-full object-contain rounded-xs shadow-md transition-transform duration-150"
                          />
                          {page.rotation !== 0 && (
                            <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-950/90 border border-cyan-500/40 text-[10px] font-mono tabular-nums text-cyan-300">
                              {page.rotation}°
                            </span>
                          )}
                        </div>

                        {/* File Metadata */}
                        <div className="mt-2 px-0.5">
                          <p
                            className="text-xs text-slate-300 truncate"
                            title={page.sourceFileName}
                          >
                            {page.sourceFileName}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-slate-500">
                            Src p.{page.pageIndex + 1} · {page.width}×{page.height}
                          </p>
                        </div>

                        {/* Action Buttons */}
                        <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-1">
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => movePage(index, -1)}
                              disabled={index === 0}
                              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 disabled:opacity-25 disabled:pointer-events-none"
                              title="Move earlier"
                              aria-label="Move page left"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => movePage(index, 1)}
                              disabled={index === pages.length - 1}
                              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 disabled:opacity-25 disabled:pointer-events-none"
                              title="Move later"
                              aria-label="Move page right"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => rotatePage(page.id, -90)}
                              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-cyan-300"
                              title="Rotate 90° counter-clockwise"
                              aria-label="Rotate left"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => rotatePage(page.id, 90)}
                              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-cyan-300"
                              title="Rotate 90° clockwise"
                              aria-label="Rotate right"
                            >
                              <RotateCw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSinglePagePngDownload(page, index)}
                              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-emerald-300"
                              title="Download this page as PNG"
                              aria-label="Download page PNG"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Operations Inspector Panel */}
            <aside className="xl:col-span-4 space-y-4 xl:sticky xl:top-20">
              {/* Merge & Export Panel */}
              <section className="rounded-2xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-100">
                    Merge & Export
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Combines pages in their visual studio order with any applied rotations and watermarks.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={pages.length === 0 || isBusy}
                    onClick={() => handleExportMergedPdf(false)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    Merge & Download PDF ({pages.length})
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={selectedPages.length === 0 || isBusy}
                      onClick={() => handleExportMergedPdf(true)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-slate-950/60 hover:border-cyan-500/50 disabled:opacity-40 text-xs font-medium text-slate-200 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-cyan-400" />
                      Selected ({selectedPages.length})
                    </button>
                    <button
                      type="button"
                      disabled={pages.length === 0 || isBusy}
                      onClick={() => handleExportStudioToPngs(false)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-slate-950/60 hover:border-emerald-500/50 disabled:opacity-40 text-xs font-medium text-slate-200 transition-colors"
                    >
                      <Archive className="w-3.5 h-3.5 text-emerald-400" />
                      Export PNGs
                    </button>
                  </div>
                </div>
              </section>

              {/* Split by Page Range */}
              <section className="rounded-2xl bg-slate-900/75 border border-slate-800 p-5 space-y-3.5">
                <div className="flex items-center gap-2">
                  <Scissors className="w-4 h-4 text-cyan-400" />
                  <h2 className="font-display text-sm font-semibold text-slate-100">
                    Split by Page Range
                  </h2>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="split-range-input"
                    className="block text-xs text-slate-400"
                  >
                    Comma-separated ranges (e.g. 1-3, 5, 7-9)
                  </label>
                  <input
                    id="split-range-input"
                    type="text"
                    value={splitRange}
                    onChange={(e) => setSplitRange(e.target.value)}
                    placeholder="1-3, 5"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700/80 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-400"
                  />
                  {splitPreviewText && (
                    <p className="text-[11px] font-mono tabular-nums text-slate-400">
                      {splitPreviewText}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={pages.length === 0 || isBusy}
                    onClick={handleSplitCombined}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-100 transition-colors"
                  >
                    Extract Range PDF
                  </button>
                  <button
                    type="button"
                    disabled={pages.length === 0 || isBusy}
                    onClick={handleSplitZip}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-slate-950/60 hover:border-cyan-500/50 disabled:opacity-40 text-xs font-medium text-slate-200 transition-colors"
                  >
                    Split to ZIP
                  </button>
                </div>
              </section>

              {/* Custom Text Watermark */}
              <section className="rounded-2xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Droplets className="w-4 h-4 text-emerald-400" />
                    <h2 className="font-display text-sm font-semibold text-slate-100">
                      Custom Text Watermark
                    </h2>
                  </div>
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

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="wm-text"
                      className="block text-xs text-slate-400 mb-1"
                    >
                      Watermark Text
                    </label>
                    <input
                      id="wm-text"
                      type="text"
                      value={watermark.text}
                      onChange={(e) =>
                        setWatermark((w) => ({ ...w, text: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700/80 text-xs text-slate-100 focus:outline-none focus:border-emerald-400"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-400 mb-1 tabular-nums">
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
                      <div className="flex justify-between text-[11px] text-slate-400 mb-1 tabular-nums">
                        <span>Size</span>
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

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5">
                      {[-45, 0, 45].map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => setWatermark((w) => ({ ...w, angle: deg }))}
                          className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums border transition-colors ${
                            watermark.angle === deg
                              ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                              : 'bg-slate-950 border-slate-800 text-slate-400'
                          }`}
                        >
                          {deg}°
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: 'cyan', cls: 'bg-cyan-400' },
                          { id: 'emerald', cls: 'bg-emerald-400' },
                          { id: 'slate', cls: 'bg-slate-400' },
                          { id: 'rose', cls: 'bg-rose-400' },
                        ] as const
                      ).map((swatch) => (
                        <button
                          key={swatch.id}
                          type="button"
                          aria-label={`Watermark color ${swatch.id}`}
                          onClick={() =>
                            setWatermark((w) => ({ ...w, color: swatch.id }))
                          }
                          className={`w-5 h-5 rounded-full ${swatch.cls} transition-transform ${
                            watermark.color === swatch.id
                              ? 'ring-2 ring-white scale-110'
                              : 'opacity-55 hover:opacity-90'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {watermark.enabled && pages.length > 0 && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleExportMergedPdf(false)}
                      className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Watermarked PDF
                    </button>
                  )}
                </div>
              </section>
            </aside>
          </div>
        )}

        {/* MODE 2: IMAGES TO PDF */}
        {mode === 'images-to-pdf' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(true);
                }}
                onDragLeave={() => setIsDraggingOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(false);
                  if (e.dataTransfer.files?.length) handleAddImages(e.dataTransfer.files);
                }}
                onClick={() => imageInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    imageInputRef.current?.click();
                  }
                }}
                className={`cursor-pointer rounded-2xl border-2 border-dashed py-12 px-6 transition-all ${
                  isDraggingOver
                    ? 'border-cyan-400 bg-cyan-950/25'
                    : 'border-slate-700/80 bg-slate-900/45 hover:border-cyan-500/50'
                }`}
              >
                <div className="flex flex-col items-center text-center gap-2">
                  <ImageIcon className="w-8 h-8 text-cyan-400" />
                  <p className="text-sm font-semibold text-slate-100">
                    Drop PNG, JPG, or WEBP images to pack into a PDF
                  </p>
                  <p className="text-xs text-slate-400">
                    Click to browse files · Converted 100% locally via pdf-lib
                  </p>
                </div>
                <input
                  ref={imageInputRef}
                  type="file"
                  multiple
                  accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) handleAddImages(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>

              {imageFiles.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {imageFiles.map((item, idx) => (
                    <div
                      key={item.id}
                      className="rounded-xl bg-slate-900/70 border border-slate-800 p-2.5 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums">
                        <span>#{idx + 1}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setImageFiles((prev) => prev.filter((x) => x.id !== item.id))
                          }
                          className="p-1 rounded hover:text-rose-400"
                          aria-label="Remove image"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="aspect-square rounded-lg bg-slate-950 border border-slate-800 overflow-hidden flex items-center justify-center p-1">
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="max-w-full max-h-full object-contain"
                        />
                      </div>
                      <div className="text-xs text-slate-300 truncate" title={item.file.name}>
                        {item.file.name}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        {formatBytes(item.file.size)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <aside className="lg:col-span-4 rounded-2xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                PDF Layout Settings
              </h2>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Page Size</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['a4', 'letter', 'fit'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setImgOptions((o) => ({ ...o, pageSize: sz }))}
                        className={`py-2 rounded-lg text-xs font-medium border transition-colors ${
                          imgOptions.pageSize === sz
                            ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-300'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {sz === 'a4' ? 'A4' : sz === 'letter' ? 'Letter' : 'Fit Image'}
                      </button>
                    ))}
                  </div>
                </div>

                {imgOptions.pageSize !== 'fit' && (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">
                      Orientation
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['auto', 'portrait', 'landscape'] as const).map((ori) => (
                        <button
                          key={ori}
                          type="button"
                          onClick={() =>
                            setImgOptions((o) => ({ ...o, orientation: ori }))
                          }
                          className={`py-2 rounded-lg text-xs font-medium capitalize border transition-colors ${
                            imgOptions.orientation === ori
                              ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-300'
                              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {ori}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex justify-between text-xs text-slate-400 mb-1 tabular-nums">
                    <span>Page Margin</span>
                    <span>{imgOptions.marginPt} pt</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    step={4}
                    value={imgOptions.marginPt}
                    onChange={(e) =>
                      setImgOptions((o) => ({
                        ...o,
                        marginPt: parseInt(e.target.value, 10),
                      }))
                    }
                    className="w-full accent-cyan-400"
                  />
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <button
                  type="button"
                  disabled={imageFiles.length === 0 || isBusy}
                  onClick={() => handleConvertImagesToPdf(false)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Convert & Download PDF ({imageFiles.length})
                </button>
                <button
                  type="button"
                  disabled={imageFiles.length === 0 || isBusy}
                  onClick={() => handleConvertImagesToPdf(true)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-700 bg-slate-950/60 hover:border-cyan-500/50 disabled:opacity-40 text-xs font-medium text-slate-200 transition-colors"
                >
                  <Layers className="w-3.5 h-3.5 text-cyan-400" />
                  Send Pages to Unified Studio
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* MODE 3: MARKDOWN & TEXT TO PDF */}
        {mode === 'text-to-pdf' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-400">
                  Paste Markdown or plain text below, or drop a <code className="font-mono text-cyan-300">.md</code> / <code className="font-mono text-cyan-300">.txt</code> file.
                </p>
                <button
                  type="button"
                  onClick={() => textFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:border-cyan-500/50 text-xs font-medium text-slate-200 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-cyan-400" />
                  Load .md / .txt File
                </button>
                <input
                  ref={textFileInputRef}
                  type="file"
                  accept=".md,.markdown,.txt,text/plain,text/markdown"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleLoadTextFile(file);
                    e.target.value = '';
                  }}
                />
              </div>

              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleLoadTextFile(file);
                }}
              >
                <textarea
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  rows={18}
                  aria-label="Markdown or plain text content"
                  placeholder="# Heading&#10;&#10;Write or drop Markdown / plain text here..."
                  className="w-full rounded-2xl bg-slate-950/90 border border-slate-800 p-4 font-mono text-xs sm:text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-cyan-500/60"
                />
              </div>
            </div>

            <aside className="lg:col-span-4 rounded-2xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Typography & Document Setup
              </h2>

              <div className="space-y-3">
                <div>
                  <label htmlFor="md-title" className="block text-xs text-slate-400 mb-1">
                    Document Header Title
                  </label>
                  <input
                    id="md-title"
                    type="text"
                    value={textTitle}
                    onChange={(e) => setTextTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700/80 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Page Format</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['a4', 'letter'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setTextPageSize(sz)}
                        className={`py-2 rounded-lg text-xs font-medium border transition-colors ${
                          textPageSize === sz
                            ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-300'
                            : 'bg-slate-950 border-slate-800 text-slate-400'
                        }`}
                      >
                        {sz === 'a4' ? 'A4' : 'US Letter'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs text-slate-400 mb-1 tabular-nums">
                    <span>Body Font Size</span>
                    <span>{textFontSize} pt</span>
                  </div>
                  <input
                    type="range"
                    min={9}
                    max={15}
                    step={1}
                    value={textFontSize}
                    onChange={(e) => setTextFontSize(parseInt(e.target.value, 10))}
                    className="w-full accent-cyan-400"
                  />
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <button
                  type="button"
                  disabled={!textContent.trim() || isBusy}
                  onClick={() => handleConvertTextToPdf(false)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Convert & Download PDF
                </button>
                <button
                  type="button"
                  disabled={!textContent.trim() || isBusy}
                  onClick={() => handleConvertTextToPdf(true)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-700 bg-slate-950/60 hover:border-cyan-500/50 disabled:opacity-40 text-xs font-medium text-slate-200 transition-colors"
                >
                  <Layers className="w-3.5 h-3.5 text-cyan-400" />
                  Add Pages to Unified Studio
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* MODE 4: PDF TO PNG */}
        {mode === 'pdf-to-png' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center rounded-2xl bg-slate-900/70 border border-slate-800 p-5">
              <div className="lg:col-span-6 space-y-1.5">
                <h2 className="font-display text-base font-semibold text-slate-100">
                  High-Resolution PDF to PNG Rasterizer
                </h2>
                <p className="text-xs text-slate-400">
                  Render every page of a PDF into lossless PNG images directly in your browser using pdfjs-dist.
                </p>
              </div>

              <div className="lg:col-span-6 flex flex-wrap items-center justify-start lg:justify-end gap-2.5">
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
                  {([1, 2, 3] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setPngScale(s)}
                      className={`px-2.5 py-1 rounded text-xs font-mono tabular-nums transition-colors ${
                        pngScale === s
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {s}x DPI
                    </button>
                  ))}
                </div>

                {pages.length > 0 && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleRenderStudioToPngGallery}
                    className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-950 hover:border-cyan-500/50 text-xs font-medium text-slate-200 transition-colors"
                  >
                    Render Studio ({pages.length}p)
                  </button>
                )}

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => pngPdfInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Select PDF
                </button>
                <input
                  ref={pngPdfInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleRenderPdfFileToPngs(file);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            {exportedPngs.length === 0 ? (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
                    handleRenderPdfFileToPngs(file);
                  } else if (file) {
                    fail(new Error('Please drop a PDF file to export as PNGs.'));
                  }
                }}
                onClick={() => pngPdfInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    pngPdfInputRef.current?.click();
                  }
                }}
                className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-700/80 bg-slate-900/40 hover:border-cyan-500/50 py-16 px-6 text-center transition-colors"
              >
                <Upload className="w-8 h-8 text-cyan-400 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-100">
                  Drop a PDF here to convert every page to PNG
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Download individual PNGs or bundle all pages into a single ZIP archive
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-400 tabular-nums">
                    <span className="font-semibold text-slate-100">{pngSourceName}.pdf</span>
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span>{exportedPngs.length} PNG images ready</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadPngsZip(exportedPngs, `${pngSourceName}-pngs.zip`)
                    }
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Download All PNGs (ZIP)
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {exportedPngs.map((png) => (
                    <div
                      key={png.pageNumber}
                      className="rounded-xl bg-slate-900/75 border border-slate-800 p-2.5 flex flex-col gap-2"
                    >
                      <div className="aspect-[3/4] rounded-lg bg-slate-950 border border-slate-800 overflow-hidden flex items-center justify-center p-1.5">
                        <img
                          src={png.dataUrl}
                          alt={png.fileName}
                          className="max-w-full max-h-full object-contain rounded-xs"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                        <span>Page {png.pageNumber}</span>
                        <span>
                          {png.width}×{png.height}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          triggerDownload(png.blob, png.fileName, 'image/png')
                        }
                        className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 text-xs font-medium text-slate-200 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download PNG
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
