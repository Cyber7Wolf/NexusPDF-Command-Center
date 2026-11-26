import React, { useMemo, useRef, useState } from 'react';
import {
  Upload,
  Minimize2,
  Scissors,
  Droplets,
  FileText,
  ScanText,
  Layers,
  Image as ImageIcon,
  FileSpreadsheet,
  ArrowUp,
  ArrowDown,
  Download,
  X,
  ArrowRight,
  GripVertical,
  BookOpen,
  PenTool,
  ShieldAlert,
  FileX2,
  Lock,
  Archive,
  Camera,
  Sparkles,
  GraduationCap,
  Workflow,
  Bot,
  Scale,
} from 'lucide-react';
import type { BookRecord, WorkspaceId } from '../types';
import { formatBytes } from '../utils/fileHelpers';
import { importBookFromBuffer } from '../utils/bookshelfDb';
import {
  buildPdfFromStudioPages,
  ingestFilesToStudioPages,
  triggerDownload,
} from '../utils/pdfClient';
import { SampleDemoBar, type SampleDemoAction } from './SampleDemoBar';
import { openLegalModal } from '../utils/aiConsent';

interface SmartDropHomeProps {
  onLaunchToolWithFiles: (tool: WorkspaceId, files: File[]) => void;
  onOpenBookInReader: (bookId: string) => void;
  onNavigateTool: (tool: WorkspaceId) => void;
  onSelectSampleDemo: (action: SampleDemoAction) => Promise<void> | void;
  onNotify: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

type DetectedBatchKind =
  | 'empty'
  | 'epub'
  | 'zip'
  | 'vault'
  | 'single-pdf'
  | 'multi-pdf'
  | 'images'
  | 'word-text'
  | 'spreadsheet'
  | 'mixed';

function classifyFiles(files: File[]): DetectedBatchKind {
  if (files.length === 0) return 'empty';

  const isEpub = (f: File) =>
    f.type === 'application/epub+zip' || f.name.toLowerCase().endsWith('.epub');
  const isZip = (f: File) =>
    f.type === 'application/zip' ||
    f.type === 'application/x-zip-compressed' ||
    f.name.toLowerCase().endsWith('.zip');
  const isVault = (f: File) => /\.(vault|nxvault)$/i.test(f.name);
  const isPdf = (f: File) =>
    f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
  const isImage = (f: File) =>
    f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name);
  const isWordOrText = (f: File) =>
    /\.(docx|md|markdown|txt)$/i.test(f.name) ||
    f.type ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    f.type === 'text/plain' ||
    f.type === 'text/markdown';
  const isSheet = (f: File) =>
    /\.(xlsx|xls|csv)$/i.test(f.name) ||
    f.type ===
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    f.type === 'text/csv';

  if (files.some(isEpub)) return 'epub';
  if (files.length === 1 && isVault(files[0])) return 'vault';
  if (files.length === 1 && isZip(files[0])) return 'zip';
  if (files.length === 1 && isPdf(files[0])) return 'single-pdf';
  if (files.length > 1 && files.every(isPdf)) return 'multi-pdf';
  if (files.every(isImage)) return 'images';
  if (files.every(isWordOrText)) return 'word-text';
  if (files.every(isSheet)) return 'spreadsheet';
  return 'mixed';
}

export const SmartDropHome: React.FC<SmartDropHomeProps> = ({
  onLaunchToolWithFiles,
  onOpenBookInReader,
  onNavigateTool,
  onSelectSampleDemo,
  onNotify,
}) => {
  const [droppedFiles, setDroppedFiles] = useState<File[]>([]);
  const [importedBooks, setImportedBooks] = useState<BookRecord[]>([]);
  const [isImportingEpub, setIsImportingEpub] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isMergingNow, setIsMergingNow] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const detectedKind = useMemo(() => classifyFiles(droppedFiles), [droppedFiles]);

  const handleAcceptFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;
    setDroppedFiles(incoming);
    setImportedBooks([]);

    const kind = classifyFiles(incoming);
    if (kind === 'epub') {
      setIsImportingEpub(true);
      try {
        const epubs = incoming.filter((f) => f.name.toLowerCase().endsWith('.epub'));
        const saved: BookRecord[] = [];
        for (const epubFile of epubs) {
          const buf = await epubFile.arrayBuffer();
          const rec = await importBookFromBuffer(buf, epubFile.name);
          saved.push(rec);
        }
        setImportedBooks(saved);
        onNotify(
          'success',
          `Auto-imported "${saved[0]?.title || epubs[0].name}" into offline IndexedDB Bookshelf.`
        );
      } catch (err) {
        onNotify(
          'error',
          err instanceof Error ? err.message : 'Failed importing EPUB into IndexedDB.'
        );
      } finally {
        setIsImportingEpub(false);
      }
      return;
    }

    onNotify(
      'info',
      `Detected ${incoming.length} file${incoming.length === 1 ? '' : 's'} — select a recommended action.`
    );
  };

  const moveFile = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= droppedFiles.length) return;
    setDroppedFiles((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleDropReorder = (dropIndex: number) => {
    if (dragIdx === null || dragIdx === dropIndex) {
      setDragIdx(null);
      return;
    }
    setDroppedFiles((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragIdx, 1);
      next.splice(dropIndex, 0, moved);
      return next;
    });
    setDragIdx(null);
  };

  const handleQuickMergeDownload = async () => {
    if (droppedFiles.length < 2) return;
    setIsMergingNow(true);
    try {
      const pages = await ingestFilesToStudioPages(droppedFiles);
      const mergedBytes = await buildPdfFromStudioPages(pages);
      triggerDownload(mergedBytes, 'nexus-merged-bundle.pdf', 'application/pdf');
      onNotify(
        'success',
        `Merged ${droppedFiles.length} PDFs (${pages.length} pages) and started download.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Quick merge failed.');
    } finally {
      setIsMergingNow(false);
    }
  };

  return (
    <div className="px-5 lg:px-8 py-7 max-w-[1380px] w-full mx-auto space-y-8">
      {/* Hero Intro + Glowing Smart Auto-Detect Dropzone */}
      <section className="space-y-4">
        <div className="max-w-2xl space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-50">
            Universal File Command Center
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Drop any PDF, EPUB book, image, Word/Markdown/TXT, Excel/CSV, ZIP archive, or `.vault` file below. Everything is auto-detected and processed 100% offline in your browser.
          </p>
        </div>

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
              handleAcceptFiles(e.dataTransfer.files);
            }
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
          className={`relative cursor-pointer rounded-2xl border-2 border-dashed p-10 sm:p-12 text-center transition-all duration-200 ${
            isDragging
              ? 'border-cyan-400 bg-[#111827] shadow-[0_0_50px_-10px_rgba(6,182,212,0.55)] scale-[1.005]'
              : 'border-cyan-500/35 bg-[#111827]/85 hover:border-cyan-400/70 shadow-[0_0_40px_-18px_rgba(6,182,212,0.4)]'
          }`}
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300 mb-4">
            <Upload className="w-7 h-7" />
          </div>
          <p className="font-display text-lg font-semibold text-slate-50">
            Drop any file or batch of files to auto-detect actions
          </p>
          <p className="text-xs sm:text-sm text-slate-400 mt-1.5">
            Supports PDF, EPUB, PNG/JPG/WEBP, Word (.docx), Excel (.xlsx), CSV, Markdown (.md), TXT, ZIP, and .vault
          </p>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) handleAcceptFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        <SampleDemoBar onSelectDemo={onSelectSampleDemo} />
      </section>

      {/* Auto-Detected Smart Action Cards */}
      {droppedFiles.length > 0 && (
        <section className="rounded-2xl bg-[#111827]/90 border border-slate-800 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
            <div>
              <div className="text-xs font-medium text-emerald-400">
                Auto-Detected Input
              </div>
              <h2 className="font-display text-base sm:text-lg font-semibold text-slate-50 mt-0.5">
                {detectedKind === 'epub' &&
                  (isImportingEpub
                    ? 'Importing EPUB into IndexedDB Bookshelf...'
                    : `EPUB Saved Offline: ${importedBooks[0]?.title || droppedFiles[0].name}`)}
                {detectedKind === 'zip' && `ZIP Archive Ready: ${droppedFiles[0].name}`}
                {detectedKind === 'vault' && `Encrypted Vault Ready: ${droppedFiles[0].name}`}
                {detectedKind === 'single-pdf' && `Single PDF Ready: ${droppedFiles[0].name}`}
                {detectedKind === 'multi-pdf' && `${droppedFiles.length} PDF Documents Staged`}
                {detectedKind === 'images' &&
                  `${droppedFiles.length} Image${droppedFiles.length === 1 ? '' : 's'} Ready`}
                {detectedKind === 'word-text' &&
                  `Document Ready: ${droppedFiles[0].name}`}
                {detectedKind === 'spreadsheet' &&
                  `Spreadsheet Ready: ${droppedFiles[0].name}`}
                {detectedKind === 'mixed' && `${droppedFiles.length} Mixed Files Staged`}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => {
                setDroppedFiles([]);
                setImportedBooks([]);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:text-rose-300 text-xs text-slate-300"
            >
              <X className="w-3.5 h-3.5" />
              Clear Selection
            </button>
          </div>

          {/* EPUB AUTO-IMPORTED TO INDEXEDDB */}
          {detectedKind === 'epub' && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl bg-[#090D16] border border-cyan-500/35 p-5">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-16 rounded-lg bg-slate-900 border border-slate-700 overflow-hidden flex items-center justify-center shrink-0">
                  {importedBooks[0]?.coverUrl ? (
                    <img
                      src={importedBooks[0].coverUrl}
                      alt={importedBooks[0].title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <BookOpen className="w-6 h-6 text-cyan-400" />
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="inline-flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono uppercase text-cyan-300">
                      EPUB
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {formatBytes(droppedFiles[0].size)} · Stored in IndexedDB
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-100 truncate">
                    {importedBooks[0]?.title || droppedFiles[0].name}
                  </div>
                  <div className="text-xs text-slate-400 truncate">
                    {importedBooks[0]?.author || 'Imported for offline reading'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={isImportingEpub || importedBooks.length === 0}
                onClick={() => {
                  if (importedBooks[0]) onOpenBookInReader(importedBooks[0].id);
                  else onNavigateTool('reader');
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold shrink-0 transition-colors"
              >
                <BookOpen className="w-4 h-4" />
                {isImportingEpub ? 'Importing EPUB...' : 'Open in Book Reader'}
              </button>
            </div>
          )}

          {/* ZIP DROPPED */}
          {detectedKind === 'zip' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <SmartActionCard
                title="Explore Folder Tree & Preview Contents"
                description="Browse files inside the .zip archive and preview PDFs, images, or text without extracting to disk"
                icon={<Archive className="w-4 h-4 text-cyan-400" />}
                onClick={() => onLaunchToolWithFiles('hub-zip', droppedFiles)}
              />
              <SmartActionCard
                title="Encrypt Archive with AES-256 (.vault)"
                description="Lock this archive locally using native browser Web Crypto AES-256-GCM"
                icon={<Lock className="w-4 h-4 text-emerald-400" />}
                onClick={() => onLaunchToolWithFiles('vault-encrypt', droppedFiles)}
              />
            </div>
          )}

          {/* VAULT ENCRYPTED FILE DROPPED */}
          {detectedKind === 'vault' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <SmartActionCard
                title="Decrypt & Unlock Offline (.vault)"
                description="Enter your passphrase to verify integrity and restore the original file locally"
                icon={<Lock className="w-4 h-4 text-emerald-400" />}
                onClick={() => onLaunchToolWithFiles('vault-encrypt', droppedFiles)}
              />
            </div>
          )}

          {/* 1 PDF DROPPED */}
          {detectedKind === 'single-pdf' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {[
                {
                  tool: 'pdf-compress' as WorkspaceId,
                  title: 'Compress PDF',
                  desc: 'Reduce file size with Low / Balanced / High presets',
                  icon: <Minimize2 className="w-4 h-4 text-emerald-400" />,
                },
                {
                  tool: 'pdf-split' as WorkspaceId,
                  title: 'Split Pages',
                  desc: 'Extract ranges (1-3, 5) or burst every page',
                  icon: <Scissors className="w-4 h-4 text-cyan-400" />,
                },
                {
                  tool: 'pdf-watermark' as WorkspaceId,
                  title: 'Add Watermark & Page Numbers',
                  desc: 'Apply diagonal text stamp and Page X of Y footers',
                  icon: <Droplets className="w-4 h-4 text-emerald-400" />,
                },
                {
                  tool: 'annotate' as WorkspaceId,
                  title: 'Open in Acrobat Pro PDF Studio',
                  desc: 'Inline edit PDF text, AI rewrite, E-sign, sticky notes, crop, redact, Bates & AcroForms',
                  icon: <PenTool className="w-4 h-4 text-emerald-400" />,
                },
                {
                  tool: 'vault-redact' as WorkspaceId,
                  title: 'Black-Box Redact',
                  desc: 'Draw permanent black boxes & flatten pages to destroy text',
                  icon: <ShieldAlert className="w-4 h-4 text-rose-400" />,
                },
                {
                  tool: 'vault-metadata' as WorkspaceId,
                  title: 'Scrub Metadata',
                  desc: 'Inspect & strip hidden Author, Creator, Dates & XMP tags',
                  icon: <FileX2 className="w-4 h-4 text-cyan-400" />,
                },
                {
                  tool: 'convert-pdf-to-docx' as WorkspaceId,
                  title: 'Convert to Word (.docx)',
                  desc: 'Extract document text into an editable .docx file',
                  icon: <FileText className="w-4 h-4 text-cyan-400" />,
                },
                {
                  tool: 'convert-pdf-to-images' as WorkspaceId,
                  title: 'Export as PNG / JPG',
                  desc: 'Render crisp pages as downloadable images',
                  icon: <ImageIcon className="w-4 h-4 text-cyan-400" />,
                },
                {
                  tool: 'ocr' as WorkspaceId,
                  title: 'Run OCR',
                  desc: 'Recognize text or build a searchable PDF locally',
                  icon: <ScanText className="w-4 h-4 text-emerald-400" />,
                },
                {
                  tool: 'intelligence' as WorkspaceId,
                  title: 'AI Intelligence & Citations',
                  desc: 'Summarize, extract XLSX/CSV tables, compare contracts & verify quotes',
                  icon: <Sparkles className="w-4 h-4 text-cyan-400" />,
                },
                {
                  tool: 'ai-study' as WorkspaceId,
                  title: 'Generate Study Flashcards & Quiz',
                  desc: 'Build active-recall flip cards and an auto-graded practice exam',
                  icon: <GraduationCap className="w-4 h-4 text-emerald-400" />,
                },
                {
                  tool: 'pipelines' as WorkspaceId,
                  title: 'Run in Workflow Pipeline',
                  desc: 'Chain OCR, metadata scrub, watermark, compression & AI into a ZIP',
                  icon: <Workflow className="w-4 h-4 text-cyan-400" />,
                },
              ].map((card) => (
                <SmartActionCard
                  key={card.tool}
                  title={card.title}
                  description={card.desc}
                  icon={card.icon}
                  onClick={() => onLaunchToolWithFiles(card.tool, droppedFiles)}
                />
              ))}
            </div>
          )}

          {/* MULTIPLE PDFs DROPPED */}
          {detectedKind === 'multi-pdf' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 space-y-2">
                <div className="text-xs text-slate-400">
                  Drag files or use arrows to set merge order:
                </div>
                <div className="space-y-2">
                  {droppedFiles.map((file, idx) => (
                    <div
                      key={`${file.name}-${idx}`}
                      draggable
                      onDragStart={() => setDragIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropReorder(idx)}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#090D16] border border-slate-800 hover:border-cyan-500/40"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <GripVertical className="w-4 h-4 text-slate-500 cursor-grab shrink-0" />
                        <span className="text-xs font-mono tabular-nums text-cyan-400">
                          #{idx + 1}
                        </span>
                        <span className="text-xs font-medium text-slate-200 truncate">
                          {file.name}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                          {formatBytes(file.size)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveFile(idx, -1)}
                          className="p-1 text-slate-400 hover:text-slate-100 disabled:opacity-25"
                          aria-label="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === droppedFiles.length - 1}
                          onClick={() => moveFile(idx, 1)}
                          className="p-1 text-slate-400 hover:text-slate-100 disabled:opacity-25"
                          aria-label="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl bg-[#090D16] border border-slate-800 p-4 space-y-3">
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Merge into Single PDF
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Download the merged PDF right away or open all pages in the visual thumbnail studio to rotate or remove individual pages.
                </p>
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={isMergingNow}
                    onClick={handleQuickMergeDownload}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    {isMergingNow ? 'Merging PDFs...' : 'Merge & Download Single PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onLaunchToolWithFiles('pdf-merge', droppedFiles)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-700 bg-slate-900 hover:border-cyan-500/50 text-xs font-medium text-slate-200"
                  >
                    <Layers className="w-3.5 h-3.5 text-cyan-400" />
                    Open in Visual Page Studio
                  </button>
                  {droppedFiles.length <= 5 && (
                    <button
                      type="button"
                      onClick={() => onLaunchToolWithFiles('intelligence', droppedFiles)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-medium text-emerald-200"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                      Analyze Batch in AI Intelligence
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onLaunchToolWithFiles('pipelines', droppedFiles)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-700 bg-slate-900 hover:border-cyan-500/50 text-xs font-medium text-slate-200"
                  >
                    <Workflow className="w-3.5 h-3.5 text-cyan-400" />
                    Run Batch Workflow Pipeline
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* IMAGES DROPPED */}
          {detectedKind === 'images' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <SmartActionCard
                title="Combine into PDF"
                description="Pack all dropped images into a single A4, Letter, or Fit-to-Image PDF"
                icon={<ImageIcon className="w-4 h-4 text-cyan-400" />}
                onClick={() =>
                  onLaunchToolWithFiles('convert-images-to-pdf', droppedFiles)
                }
              />
              <SmartActionCard
                title="Extract Text (OCR)"
                description="Recognize text across images via Tesseract.js and export TXT, DOCX, or Searchable PDF"
                icon={<ScanText className="w-4 h-4 text-emerald-400" />}
                onClick={() => onLaunchToolWithFiles('ocr', droppedFiles)}
              />
              <SmartActionCard
                title="AI Receipt / Table X-Ray"
                description="Extract line items from scanned receipts or tables into XLSX/CSV/JSON"
                icon={<Sparkles className="w-4 h-4 text-cyan-400" />}
                onClick={() => onLaunchToolWithFiles('intelligence', droppedFiles)}
              />
              <SmartActionCard
                title="Bundle into .ZIP Archive"
                description="Package selected images into a compressed downloadable .zip"
                icon={<Archive className="w-4 h-4 text-emerald-400" />}
                onClick={() => onLaunchToolWithFiles('hub-zip', droppedFiles)}
              />
            </div>
          )}

          {/* WORD / MARKDOWN / TXT DROPPED */}
          {detectedKind === 'word-text' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <SmartActionCard
                title="Convert to Formatted PDF"
                description="Parse Word .docx, Markdown, or TXT into a live document preview and export PDF"
                icon={<FileText className="w-4 h-4 text-cyan-400" />}
                onClick={() =>
                  onLaunchToolWithFiles('convert-docx-to-pdf', droppedFiles)
                }
              />
              {droppedFiles.every((f) => /\.(md|markdown|txt)$/i.test(f.name)) && (
                <>
                  <SmartActionCard
                    title="Save to Book Reader Studio"
                    description="Store Markdown or TXT in IndexedDB for Bionic Reading, highlights & Read-Aloud"
                    icon={<BookOpen className="w-4 h-4 text-emerald-400" />}
                    onClick={() => onLaunchToolWithFiles('reader', droppedFiles)}
                  />
                  <SmartActionCard
                    title="AI Study Flashcards & Quiz"
                    description="Generate flip cards and a practice exam from this text via Gemini"
                    icon={<GraduationCap className="w-4 h-4 text-cyan-400" />}
                    onClick={() => onLaunchToolWithFiles('ai-study', droppedFiles)}
                  />
                </>
              )}
            </div>
          )}

          {/* EXCEL / CSV DROPPED */}
          {detectedKind === 'spreadsheet' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <SmartActionCard
                title="Preview Table & Export to PDF"
                description="Select spreadsheet sheets, inspect rows, and render a styled table PDF"
                icon={<FileSpreadsheet className="w-4 h-4 text-emerald-400" />}
                onClick={() =>
                  onLaunchToolWithFiles('convert-xlsx-to-pdf', droppedFiles)
                }
              />
            </div>
          )}

          {/* MIXED BATCH */}
          {detectedKind === 'mixed' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <SmartActionCard
                title="Run Batch Workflow Pipeline"
                description="Execute multi-step normalization, scrubbing, watermark, compression & AI export"
                icon={<Workflow className="w-4 h-4 text-cyan-400" />}
                onClick={() => onLaunchToolWithFiles('pipelines', droppedFiles)}
              />
              <SmartActionCard
                title="Combine All into Unified PDF Studio"
                description="Convert PDFs, images, and text files into unified pages to reorder and merge"
                icon={<Layers className="w-4 h-4 text-emerald-400" />}
                onClick={() => onLaunchToolWithFiles('pdf-merge', droppedFiles)}
              />
              <SmartActionCard
                title="Bundle Mixed Files into .ZIP"
                description="Pack all dropped files into a compressed archive client-side"
                icon={<Archive className="w-4 h-4 text-cyan-400" />}
                onClick={() => onLaunchToolWithFiles('hub-zip', droppedFiles)}
              />
            </div>
          )}
        </section>
      )}

      {/* Stage 1 & Stage 2 Quick Launch Tool Directory */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-300">
            All Client-Side Studios & Vault Tools
          </h2>
          <span className="text-xs text-slate-500">
            Press Ctrl+K / Cmd+K anytime to jump anywhere
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {[
            {
              id: 'pdf-merge' as WorkspaceId,
              title: 'Merge & Reorder PDFs',
              category: 'PDF Core',
              icon: <Layers className="w-4 h-4 text-cyan-400" />,
            },
            {
              id: 'pdf-split' as WorkspaceId,
              title: 'Split & Extract Pages',
              category: 'PDF Core',
              icon: <Scissors className="w-4 h-4 text-cyan-400" />,
            },
            {
              id: 'pdf-compress' as WorkspaceId,
              title: 'Compress & Optimize',
              category: 'PDF Core',
              icon: <Minimize2 className="w-4 h-4 text-emerald-400" />,
            },
            {
              id: 'pdf-watermark' as WorkspaceId,
              title: 'Watermark & Page Numbers',
              category: 'PDF Core',
              icon: <Droplets className="w-4 h-4 text-emerald-400" />,
            },
            {
              id: 'convert-docx-to-pdf' as WorkspaceId,
              title: 'DOCX / MD / TXT to PDF',
              category: 'Office & Image Convert',
              icon: <FileText className="w-4 h-4 text-cyan-400" />,
            },
            {
              id: 'convert-pdf-to-docx' as WorkspaceId,
              title: 'PDF to Word (.docx)',
              category: 'Office & Image Convert',
              icon: <FileText className="w-4 h-4 text-emerald-400" />,
            },
            {
              id: 'convert-xlsx-to-pdf' as WorkspaceId,
              title: 'XLSX / CSV to PDF',
              category: 'Office & Image Convert',
              icon: <FileSpreadsheet className="w-4 h-4 text-emerald-400" />,
            },
            {
              id: 'convert-pdf-to-images' as WorkspaceId,
              title: 'PDF to PNG / JPG',
              category: 'Office & Image Convert',
              icon: <ImageIcon className="w-4 h-4 text-cyan-400" />,
            },
            {
              id: 'ocr' as WorkspaceId,
              title: 'OCR & Searchable PDF',
              category: 'OCR & Extract',
              icon: <ScanText className="w-4 h-4 text-emerald-400" />,
            },
            {
              id: 'reader' as WorkspaceId,
              title: 'Offline Book Reader Studio',
              category: 'Book Reader · EPUB / PDF / MD / TXT',
              icon: <BookOpen className="w-4 h-4 text-cyan-400" />,
            },
            {
              id: 'annotate' as WorkspaceId,
              title: 'Acrobat Pro PDF Studio',
              category: 'Edit, Sign, Crop, Redact & Forms',
              icon: <PenTool className="w-4 h-4 text-emerald-400" />,
            },
            {
              id: 'vault-redact' as WorkspaceId,
              title: 'Black-Box Redaction',
              category: 'Privacy & Vault',
              icon: <ShieldAlert className="w-4 h-4 text-rose-400" />,
            },
            {
              id: 'vault-metadata' as WorkspaceId,
              title: 'Metadata Scrubber',
              category: 'Privacy & Vault',
              icon: <FileX2 className="w-4 h-4 text-cyan-400" />,
            },
            {
              id: 'vault-encrypt' as WorkspaceId,
              title: 'AES-256 File Locker (.vault)',
              category: 'Privacy & Vault',
              icon: <Lock className="w-4 h-4 text-emerald-400" />,
            },
            {
              id: 'hub-zip' as WorkspaceId,
              title: 'ZIP Explorer & Bundler',
              category: 'ZIP & Scan',
              icon: <Archive className="w-4 h-4 text-cyan-400" />,
            },
            {
              id: 'hub-camera' as WorkspaceId,
              title: 'Camera Scanner to PDF',
              category: 'ZIP & Scan',
              icon: <Camera className="w-4 h-4 text-emerald-400" />,
            },
            {
              id: 'intelligence' as WorkspaceId,
              title: 'AI Co-Pilot & Table X-Ray',
              category: 'AI Intelligence · Gemini',
              icon: <Sparkles className="w-4 h-4 text-cyan-400" />,
            },
            {
              id: 'ai-study' as WorkspaceId,
              title: 'AI Study, Flashcards & Quiz Lab',
              category: 'AI Intelligence · Spaced Repetition',
              icon: <GraduationCap className="w-4 h-4 text-emerald-400" />,
            },
            {
              id: 'ai-chat' as WorkspaceId,
              title: 'Gemini AI Multi-Turn Chatbot',
              category: 'AI Intelligence · Custom Roles',
              icon: <Bot className="w-4 h-4 text-cyan-400" />,
            },
            {
              id: 'pipelines' as WorkspaceId,
              title: 'Custom Batch Workflow Pipelines',
              category: 'Workflow Pipelines · 1–20 Files',
              icon: <Workflow className="w-4 h-4 text-cyan-400" />,
            },
          ].map((tool) => (
            <button
              key={tool.id}
              type="button"
              onClick={() => onNavigateTool(tool.id)}
              className="group text-left rounded-xl bg-[#111827]/85 hover:bg-[#111827] border border-slate-800 hover:border-cyan-500/45 p-4 flex items-center justify-between gap-3 transition-all"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#090D16] border border-slate-800 flex items-center justify-center shrink-0">
                  {tool.icon}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-100 truncate">
                    {tool.title}
                  </div>
                  <div className="text-xs text-slate-400 truncate">{tool.category}</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-600 group-hover:text-cyan-400 transition-colors shrink-0" />
            </button>
          ))}
        </div>
      </section>

      {/* Permanent Legal & Regulatory Compliance Footer (DDG / DSGVO / JMStV / EU AI Act) */}
      <footer
        className="rounded-2xl bg-[#0B101D] border border-slate-800/90 px-5 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-300"
        aria-label="Home legal footer"
      >
        <div className="flex items-center gap-2.5">
          <Scale className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
          <span>
            <strong className="text-slate-100 font-semibold">NexusPDF Command Center</strong>
            <span className="text-slate-400"> · Langenfeld, Germany · § 5 DDG · DSGVO · 18+ AI Policy</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openLegalModal('impressum')}
            className="px-2.5 py-1 rounded-lg border border-slate-700/80 bg-[#111827] hover:border-cyan-500/50 text-slate-200 hover:text-cyan-200 transition-colors cursor-pointer"
          >
            Impressum (§ 5 DDG)
          </button>
          <button
            type="button"
            onClick={() => openLegalModal('privacy')}
            className="px-2.5 py-1 rounded-lg border border-slate-700/80 bg-[#111827] hover:border-emerald-500/50 text-slate-200 hover:text-emerald-200 transition-colors cursor-pointer"
          >
            Datenschutz (Privacy)
          </button>
          <button
            type="button"
            onClick={() => openLegalModal('agb')}
            className="px-2.5 py-1 rounded-lg border border-slate-700/80 bg-[#111827] hover:border-cyan-500/50 text-slate-200 hover:text-cyan-200 transition-colors cursor-pointer"
          >
            AGB (Terms · 18+)
          </button>
        </div>
      </footer>
    </div>
  );
};

const SmartActionCard: React.FC<{
  title: string;
  description: string;
  icon: React.ReactNode;
  onClick: () => void;
}> = ({ title, description, icon, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="group text-left rounded-xl bg-[#090D16] hover:bg-slate-900/90 border border-slate-800 hover:border-cyan-400/60 p-4 flex flex-col justify-between gap-3 transition-all"
  >
    <div className="flex items-center justify-between gap-2">
      <div className="w-8 h-8 rounded-lg bg-[#111827] border border-slate-800 flex items-center justify-center">
        {icon}
      </div>
      <ArrowRight className="w-4 h-4 text-slate-600 group-hover:text-cyan-400 transition-colors" />
    </div>
    <div>
      <div className="text-sm font-semibold text-slate-100">{title}</div>
      <div className="text-xs text-slate-400 mt-1 leading-relaxed">{description}</div>
    </div>
  </button>
);
