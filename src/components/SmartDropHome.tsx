import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Clock,
} from 'lucide-react';
import type { BookRecord, StudyDeckRecord, WorkspaceId } from '../types';
import { formatBytes } from '../utils/fileHelpers';
import { getAllBooks, importBookFromBuffer } from '../utils/bookshelfDb';
import { getAllStudyDecks } from '../utils/studyDeckDb';
import {
  buildPdfFromStudioPages,
  ingestFilesToStudioPages,
  triggerDownload,
} from '../utils/pdfClient';
import { SampleDemoBar, type SampleDemoAction } from './SampleDemoBar';
import { openLegalModal } from '../utils/aiConsent';
import {
  getRecentWorkspaceItems,
  type RecentWorkspaceItem,
} from '../utils/recentWorkspace';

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

type BentoToolFilter = 'all' | 'pdf' | 'convert' | 'vault-ai';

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

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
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
  const [toolFilter, setToolFilter] = useState<BentoToolFilter>('all');

  const [recentBooks, setRecentBooks] = useState<BookRecord[]>([]);
  const [recentDecks, setRecentDecks] = useState<StudyDeckRecord[]>([]);
  const [recentActions, setRecentActions] = useState<RecentWorkspaceItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const detectedKind = useMemo(() => classifyFiles(droppedFiles), [droppedFiles]);

  useEffect(() => {
    let active = true;
    const loadRecents = async () => {
      setRecentActions(getRecentWorkspaceItems());
      try {
        const [books, decks] = await Promise.all([
          getAllBooks().catch(() => [] as BookRecord[]),
          getAllStudyDecks().catch(() => [] as StudyDeckRecord[]),
        ]);
        if (!active) return;
        setRecentBooks(books.slice(0, 3));
        setRecentDecks(decks.slice(0, 2));
      } catch {
        // IndexedDB unavailable in private sandbox
      }
    };
    loadRecents();
    return () => {
      active = false;
    };
  }, []);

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
        setRecentBooks((prev) => [...saved, ...prev].slice(0, 3));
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

  const quickTools = useMemo(
    () => [
      {
        id: 'annotate' as WorkspaceId,
        group: 'pdf' as const,
        title: 'Acrobat Pro PDF Studio',
        category: 'Edit, Sign, Crop, Redact & Forms',
        icon: <PenTool className="w-4 h-4 text-[var(--accent-secondary)]" />,
      },
      {
        id: 'pdf-merge' as WorkspaceId,
        group: 'pdf' as const,
        title: 'Merge & Reorder PDFs',
        category: 'PDF Core',
        icon: <Layers className="w-4 h-4 text-[var(--accent-primary)]" />,
      },
      {
        id: 'pdf-split' as WorkspaceId,
        group: 'pdf' as const,
        title: 'Split & Extract Pages',
        category: 'PDF Core',
        icon: <Scissors className="w-4 h-4 text-[var(--accent-primary)]" />,
      },
      {
        id: 'pdf-compress' as WorkspaceId,
        group: 'pdf' as const,
        title: 'Compress & Optimize',
        category: 'PDF Core',
        icon: <Minimize2 className="w-4 h-4 text-[var(--accent-secondary)]" />,
      },
      {
        id: 'pdf-watermark' as WorkspaceId,
        group: 'pdf' as const,
        title: 'Watermark & Page Numbers',
        category: 'PDF Core',
        icon: <Droplets className="w-4 h-4 text-[var(--accent-secondary)]" />,
      },
      {
        id: 'reader' as WorkspaceId,
        group: 'pdf' as const,
        title: 'Offline Book Reader Studio',
        category: 'EPUB · PDF · MD · TXT',
        icon: <BookOpen className="w-4 h-4 text-[var(--accent-primary)]" />,
      },
      {
        id: 'convert-docx-to-pdf' as WorkspaceId,
        group: 'convert' as const,
        title: 'DOCX / MD / TXT to PDF',
        category: 'Office & Image Convert',
        icon: <FileText className="w-4 h-4 text-[var(--accent-primary)]" />,
      },
      {
        id: 'convert-pdf-to-docx' as WorkspaceId,
        group: 'convert' as const,
        title: 'PDF to Word (.docx)',
        category: 'Office & Image Convert',
        icon: <FileText className="w-4 h-4 text-[var(--accent-secondary)]" />,
      },
      {
        id: 'convert-xlsx-to-pdf' as WorkspaceId,
        group: 'convert' as const,
        title: 'XLSX / CSV to PDF',
        category: 'Office & Image Convert',
        icon: <FileSpreadsheet className="w-4 h-4 text-[var(--accent-secondary)]" />,
      },
      {
        id: 'convert-pdf-to-images' as WorkspaceId,
        group: 'convert' as const,
        title: 'PDF to PNG / JPG',
        category: 'Office & Image Convert',
        icon: <ImageIcon className="w-4 h-4 text-[var(--accent-primary)]" />,
      },
      {
        id: 'ocr' as WorkspaceId,
        group: 'convert' as const,
        title: 'OCR & Searchable PDF',
        category: 'Tesseract Worker · Local',
        icon: <ScanText className="w-4 h-4 text-[var(--accent-secondary)]" />,
      },
      {
        id: 'hub-zip' as WorkspaceId,
        group: 'convert' as const,
        title: 'ZIP Explorer & Bundler',
        category: 'ZIP & Scan',
        icon: <Archive className="w-4 h-4 text-[var(--accent-primary)]" />,
      },
      {
        id: 'hub-camera' as WorkspaceId,
        group: 'convert' as const,
        title: 'Camera Scanner to PDF',
        category: 'ZIP & Scan',
        icon: <Camera className="w-4 h-4 text-[var(--accent-secondary)]" />,
      },
      {
        id: 'vault-redact' as WorkspaceId,
        group: 'vault-ai' as const,
        title: 'Black-Box Redaction',
        category: 'Privacy & Vault',
        icon: <ShieldAlert className="w-4 h-4 text-[var(--accent-secondary)]" />,
      },
      {
        id: 'vault-metadata' as WorkspaceId,
        group: 'vault-ai' as const,
        title: 'Metadata Scrubber',
        category: 'Privacy & Vault',
        icon: <FileX2 className="w-4 h-4 text-[var(--accent-primary)]" />,
      },
      {
        id: 'vault-encrypt' as WorkspaceId,
        group: 'vault-ai' as const,
        title: 'AES-256 File Locker (.vault)',
        category: 'Web Crypto AES-GCM',
        icon: <Lock className="w-4 h-4 text-[var(--accent-secondary)]" />,
      },
      {
        id: 'intelligence' as WorkspaceId,
        group: 'vault-ai' as const,
        title: 'AI Co-Pilot & Table X-Ray',
        category: 'AI Intelligence · Citations',
        icon: <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />,
      },
      {
        id: 'ai-study' as WorkspaceId,
        group: 'vault-ai' as const,
        title: 'AI Study, Flashcards & Quiz',
        category: 'Spaced Repetition Lab',
        icon: <GraduationCap className="w-4 h-4 text-[var(--accent-secondary)]" />,
      },
      {
        id: 'ai-chat' as WorkspaceId,
        group: 'vault-ai' as const,
        title: 'Gemini AI Multi-Turn Chat',
        category: 'Custom Roles & Threads',
        icon: <Bot className="w-4 h-4 text-[var(--accent-primary)]" />,
      },
      {
        id: 'pipelines' as WorkspaceId,
        group: 'vault-ai' as const,
        title: 'Batch Workflow Pipelines',
        category: 'Multi-Step Automation · 1–20 Files',
        icon: <Workflow className="w-4 h-4 text-[var(--accent-primary)]" />,
      },
    ],
    []
  );

  const visibleQuickTools = useMemo(() => {
    if (toolFilter === 'all') return quickTools;
    return quickTools.filter((t) => t.group === toolFilter);
  }, [quickTools, toolFilter]);

  const hasRecentItems =
    recentBooks.length > 0 || recentDecks.length > 0 || recentActions.length > 0;

  return (
    <div className="px-5 lg:px-8 py-8 max-w-[1380px] w-full mx-auto space-y-7">
      {/* Hero Intro + Glassmorphism 2.0 Universal Dropzone */}
      <section className="space-y-5">
        <div className="max-w-2xl space-y-2">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]">
            Universal Document{' '}
            <span className="nx-gradient-text">Command Center</span>
          </h1>
          <p className="text-sm sm:text-[15px] text-[var(--text-secondary)] leading-relaxed">
            Drop any PDF, EPUB book, image, Word/Markdown/TXT, Excel/CSV, ZIP archive, or{' '}
            <code className="font-mono text-xs text-[var(--accent-primary)]">.vault</code> file
            below. Everything is auto-detected and processed 100% offline in your browser.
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
          className={`relative cursor-pointer rounded-[20px] nx-glass border p-9 sm:p-12 text-center nx-pressable ${
            isDragging
              ? 'border-[var(--accent-primary)] scale-[1.005] shadow-[0_24px_60px_-18px_var(--accent-soft)]'
              : 'border-dashed border-[var(--border-strong)] hover:border-[var(--accent-border)] shadow-[var(--card-shadow)] hover:shadow-[var(--card-shadow-hover)]'
          }`}
        >
          <div
            className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center mb-4 shadow-md"
            style={{ background: 'var(--accent-gradient)', color: 'var(--accent-on-gradient)' }}
          >
            <Upload className="w-6 h-6" />
          </div>
          <p className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Drop any file or batch of files to auto-detect actions
          </p>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1.5">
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
      </section>

      {/* Auto-Detected Smart Action Cards (Shown when user drops files) */}
      {droppedFiles.length > 0 && (
        <section className="rounded-[20px] nx-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
            <div>
              <div className="text-xs font-semibold text-[var(--accent-status)]">
                Auto-Detected Input
              </div>
              <h2 className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)] mt-0.5">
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:text-rose-400 text-xs text-[var(--text-secondary)] nx-pressable cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Clear Selection
            </button>
          </div>

          {detectedKind === 'epub' && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--accent-border)] p-5">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-16 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] overflow-hidden flex items-center justify-center shrink-0">
                  {importedBooks[0]?.coverUrl ? (
                    <img
                      src={importedBooks[0].coverUrl}
                      alt={importedBooks[0].title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <BookOpen className="w-6 h-6 text-[var(--accent-primary)]" />
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                    <span className="font-semibold text-[var(--accent-primary)]">EPUB</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(droppedFiles[0].size)}</span>
                    <span aria-hidden="true">·</span>
                    <span>Stored in IndexedDB</span>
                  </div>
                  <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                    {importedBooks[0]?.title || droppedFiles[0].name}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] truncate">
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
                className="nx-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl disabled:opacity-45 text-xs font-semibold shrink-0 cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                {isImportingEpub ? 'Importing EPUB...' : 'Open in Book Reader'}
              </button>
            </div>
          )}

          {detectedKind === 'zip' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <SmartActionCard
                title="Explore Folder Tree & Preview Contents"
                description="Browse files inside the .zip archive and preview PDFs, images, or text without extracting to disk"
                icon={<Archive className="w-4 h-4 text-[var(--accent-primary)]" />}
                onClick={() => onLaunchToolWithFiles('hub-zip', droppedFiles)}
              />
              <SmartActionCard
                title="Encrypt Archive with AES-256 (.vault)"
                description="Lock this archive locally using native browser Web Crypto AES-256-GCM"
                icon={<Lock className="w-4 h-4 text-[var(--accent-secondary)]" />}
                onClick={() => onLaunchToolWithFiles('vault-encrypt', droppedFiles)}
              />
            </div>
          )}

          {detectedKind === 'vault' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <SmartActionCard
                title="Decrypt & Unlock Offline (.vault)"
                description="Enter your passphrase to verify integrity and restore the original file locally"
                icon={<Lock className="w-4 h-4 text-[var(--accent-secondary)]" />}
                onClick={() => onLaunchToolWithFiles('vault-encrypt', droppedFiles)}
              />
            </div>
          )}

          {detectedKind === 'single-pdf' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {[
                {
                  tool: 'annotate' as WorkspaceId,
                  title: 'Open in Acrobat Pro PDF Studio',
                  desc: 'Inline edit PDF text, AI rewrite, E-sign, sticky notes, crop, redact, Bates & AcroForms',
                  icon: <PenTool className="w-4 h-4 text-[var(--accent-secondary)]" />,
                },
                {
                  tool: 'pdf-compress' as WorkspaceId,
                  title: 'Compress PDF',
                  desc: 'Reduce file size with Low / Balanced / High presets',
                  icon: <Minimize2 className="w-4 h-4 text-[var(--accent-primary)]" />,
                },
                {
                  tool: 'pdf-split' as WorkspaceId,
                  title: 'Split Pages',
                  desc: 'Extract ranges (1-3, 5) or burst every page',
                  icon: <Scissors className="w-4 h-4 text-[var(--accent-primary)]" />,
                },
                {
                  tool: 'pdf-watermark' as WorkspaceId,
                  title: 'Add Watermark & Page Numbers',
                  desc: 'Apply diagonal text stamp and Page X of Y footers',
                  icon: <Droplets className="w-4 h-4 text-[var(--accent-secondary)]" />,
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
                  icon: <FileX2 className="w-4 h-4 text-[var(--accent-primary)]" />,
                },
                {
                  tool: 'convert-pdf-to-docx' as WorkspaceId,
                  title: 'Convert to Word (.docx)',
                  desc: 'Extract document text into an editable .docx file',
                  icon: <FileText className="w-4 h-4 text-[var(--accent-primary)]" />,
                },
                {
                  tool: 'convert-pdf-to-images' as WorkspaceId,
                  title: 'Export as PNG / JPG',
                  desc: 'Render crisp pages as downloadable images',
                  icon: <ImageIcon className="w-4 h-4 text-[var(--accent-primary)]" />,
                },
                {
                  tool: 'ocr' as WorkspaceId,
                  title: 'Run OCR',
                  desc: 'Recognize text or build a searchable PDF locally',
                  icon: <ScanText className="w-4 h-4 text-[var(--accent-secondary)]" />,
                },
                {
                  tool: 'intelligence' as WorkspaceId,
                  title: 'AI Intelligence & Citations',
                  desc: 'Summarize, extract XLSX/CSV tables, compare contracts & verify quotes',
                  icon: <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />,
                },
                {
                  tool: 'ai-study' as WorkspaceId,
                  title: 'Generate Study Flashcards & Quiz',
                  desc: 'Build active-recall flip cards and an auto-graded practice exam',
                  icon: <GraduationCap className="w-4 h-4 text-[var(--accent-secondary)]" />,
                },
                {
                  tool: 'pipelines' as WorkspaceId,
                  title: 'Run in Workflow Pipeline',
                  desc: 'Chain OCR, metadata scrub, watermark, compression & AI into a ZIP',
                  icon: <Workflow className="w-4 h-4 text-[var(--accent-primary)]" />,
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

          {detectedKind === 'multi-pdf' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 space-y-2">
                <div className="text-xs text-[var(--text-secondary)]">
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
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] nx-ease"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <GripVertical className="w-4 h-4 text-[var(--text-muted)] cursor-grab shrink-0" />
                        <span className="text-xs font-mono tabular-nums text-[var(--accent-primary)]">
                          #{idx + 1}
                        </span>
                        <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {file.name}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                          {formatBytes(file.size)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveFile(idx, -1)}
                          className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                          aria-label="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === droppedFiles.length - 1}
                          onClick={() => moveFile(idx, 1)}
                          className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                          aria-label="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Merge into Single PDF
                </h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Download the merged PDF right away or open all pages in the visual thumbnail studio to rotate or remove individual pages.
                </p>
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={isMergingNow}
                    onClick={handleQuickMergeDownload}
                    className="nx-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    {isMergingNow ? 'Merging PDFs...' : 'Merge & Download Single PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onLaunchToolWithFiles('pdf-merge', droppedFiles)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-pressable cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    Open in Visual Page Studio
                  </button>
                  {droppedFiles.length <= 5 && (
                    <button
                      type="button"
                      onClick={() => onLaunchToolWithFiles('intelligence', droppedFiles)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] hover:brightness-110 text-xs font-medium text-[var(--text-primary)] nx-pressable cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      Analyze Batch in AI Intelligence
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onLaunchToolWithFiles('pipelines', droppedFiles)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-pressable cursor-pointer"
                  >
                    <Workflow className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                    Run Batch Workflow Pipeline
                  </button>
                </div>
              </div>
            </div>
          )}

          {detectedKind === 'images' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <SmartActionCard
                title="Combine into PDF"
                description="Pack all dropped images into a single A4, Letter, or Fit-to-Image PDF"
                icon={<ImageIcon className="w-4 h-4 text-[var(--accent-primary)]" />}
                onClick={() =>
                  onLaunchToolWithFiles('convert-images-to-pdf', droppedFiles)
                }
              />
              <SmartActionCard
                title="Extract Text (OCR)"
                description="Recognize text across images via Tesseract.js and export TXT, DOCX, or Searchable PDF"
                icon={<ScanText className="w-4 h-4 text-[var(--accent-secondary)]" />}
                onClick={() => onLaunchToolWithFiles('ocr', droppedFiles)}
              />
              <SmartActionCard
                title="AI Receipt / Table X-Ray"
                description="Extract line items from scanned receipts or tables into XLSX/CSV/JSON"
                icon={<Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />}
                onClick={() => onLaunchToolWithFiles('intelligence', droppedFiles)}
              />
              <SmartActionCard
                title="Bundle into .ZIP Archive"
                description="Package selected images into a compressed downloadable .zip"
                icon={<Archive className="w-4 h-4 text-[var(--accent-secondary)]" />}
                onClick={() => onLaunchToolWithFiles('hub-zip', droppedFiles)}
              />
            </div>
          )}

          {detectedKind === 'word-text' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <SmartActionCard
                title="Convert to Formatted PDF"
                description="Parse Word .docx, Markdown, or TXT into a live document preview and export PDF"
                icon={<FileText className="w-4 h-4 text-[var(--accent-primary)]" />}
                onClick={() =>
                  onLaunchToolWithFiles('convert-docx-to-pdf', droppedFiles)
                }
              />
              {droppedFiles.every((f) => /\.(md|markdown|txt)$/i.test(f.name)) && (
                <>
                  <SmartActionCard
                    title="Save to Book Reader Studio"
                    description="Store Markdown or TXT in IndexedDB for Bionic Reading, highlights & Read-Aloud"
                    icon={<BookOpen className="w-4 h-4 text-[var(--accent-secondary)]" />}
                    onClick={() => onLaunchToolWithFiles('reader', droppedFiles)}
                  />
                  <SmartActionCard
                    title="AI Study Flashcards & Quiz"
                    description="Generate flip cards and a practice exam from this text via Gemini"
                    icon={<GraduationCap className="w-4 h-4 text-[var(--accent-primary)]" />}
                    onClick={() => onLaunchToolWithFiles('ai-study', droppedFiles)}
                  />
                </>
              )}
            </div>
          )}

          {detectedKind === 'spreadsheet' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <SmartActionCard
                title="Preview Table & Export to PDF"
                description="Select spreadsheet sheets, inspect rows, and render a styled table PDF"
                icon={<FileSpreadsheet className="w-4 h-4 text-[var(--accent-secondary)]" />}
                onClick={() =>
                  onLaunchToolWithFiles('convert-xlsx-to-pdf', droppedFiles)
                }
              />
            </div>
          )}

          {detectedKind === 'mixed' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <SmartActionCard
                title="Run Batch Workflow Pipeline"
                description="Execute multi-step normalization, scrubbing, watermark, compression & AI export"
                icon={<Workflow className="w-4 h-4 text-[var(--accent-primary)]" />}
                onClick={() => onLaunchToolWithFiles('pipelines', droppedFiles)}
              />
              <SmartActionCard
                title="Combine All into Unified PDF Studio"
                description="Convert PDFs, images, and text files into unified pages to reorder and merge"
                icon={<Layers className="w-4 h-4 text-[var(--accent-secondary)]" />}
                onClick={() => onLaunchToolWithFiles('pdf-merge', droppedFiles)}
              />
              <SmartActionCard
                title="Bundle Mixed Files into .ZIP"
                description="Pack all dropped files into a compressed archive client-side"
                icon={<Archive className="w-4 h-4 text-[var(--accent-primary)]" />}
                onClick={() => onLaunchToolWithFiles('hub-zip', droppedFiles)}
              />
            </div>
          )}
        </section>
      )}

      {/* Asymmetrical Bento Grid Home Dashboard */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Bento Left (7 Cols): Quick Tools Directory */}
        <div className="lg:col-span-7 rounded-[20px] nx-card p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Quick Studios &amp; Vault Tools
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                20 client-side modules · Press{' '}
                <span className="font-mono text-[var(--text-primary)]">Ctrl+K</span> anytime
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Filter studios by category"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] self-start sm:self-auto"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'pdf', label: 'PDF & Reader' },
                  { id: 'convert', label: 'Convert & OCR' },
                  { id: 'vault-ai', label: 'Vault & AI' },
                ] as const
              ).map((tab) => {
                const active = toolFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setToolFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer nx-pressable ${
                      active
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm border border-[var(--border-strong)]'
                        : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {visibleQuickTools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => onNavigateTool(tool.id)}
                className="group text-left rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] p-3.5 flex items-center justify-between gap-3 nx-pressable cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0">
                    {tool.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                      {tool.title}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {tool.category}
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 transition-all shrink-0" />
              </button>
            ))}
          </div>
        </div>

        {/* Bento Right (5 Cols): Sample Demos + Recent Workspace Items */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Card 2: Interactive Sample Demos */}
          <div className="rounded-[20px] nx-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Instant Sample Demos
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  One-click generated files ready to edit, read, or inspect
                </p>
              </div>
              <Sparkles className="w-4 h-4 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
            </div>

            <SampleDemoBar layout="bento" onSelectDemo={onSelectSampleDemo} />
          </div>

          {/* Card 3: Recent Workspace Items */}
          <div className="flex-1 rounded-[20px] nx-card p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Recent Workspace
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Local IndexedDB books, study decks &amp; recent tools
                </p>
              </div>
              <Clock className="w-4 h-4 text-[var(--accent-secondary)] shrink-0" aria-hidden="true" />
            </div>

            {!hasRecentItems ? (
              <div className="flex-1 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-5 flex flex-col items-start justify-center gap-3">
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  No local files or sessions recorded yet. Open a studio or load a sample book to pin quick-resume entries here.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTool('annotate')}
                  className="nx-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  Launch Acrobat PDF Studio
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentBooks.map((book) => (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => onOpenBookInReader(book.id)}
                    className="w-full text-left rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] p-3 flex items-center justify-between gap-3 nx-pressable cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center shrink-0">
                        <BookOpen className="w-4 h-4 text-[var(--accent-primary)]" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {book.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] font-mono tabular-nums truncate">
                          {book.format.toUpperCase()} · {formatBytes(book.sizeBytes)} ·{' '}
                          {book.progress ?? 0}% read
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-[var(--accent-primary)] shrink-0">
                      Resume
                    </span>
                  </button>
                ))}

                {recentDecks.map((deck) => (
                  <button
                    key={deck.id}
                    type="button"
                    onClick={() => onNavigateTool('ai-study')}
                    className="w-full text-left rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] p-3 flex items-center justify-between gap-3 nx-pressable cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft-alt)] border border-[var(--accent-border)] flex items-center justify-center shrink-0">
                        <GraduationCap className="w-4 h-4 text-[var(--accent-secondary)]" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {deck.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] font-mono tabular-nums truncate">
                          Study Deck · {deck.cards.length} cards
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-[var(--accent-secondary)] shrink-0">
                      Study
                    </span>
                  </button>
                ))}

                {recentActions.slice(0, 3).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigateTool(item.workspaceId)}
                    className="w-full text-left rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] p-3 flex items-center justify-between gap-3 nx-pressable cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0">
                        <Clock className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] font-mono tabular-nums truncate">
                          {item.subtitle}
                          {typeof item.fileSizeBytes === 'number'
                            ? ` · ${formatBytes(item.fileSizeBytes)}`
                            : ''}{' '}
                          · {formatRelativeTime(item.updatedAt)}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Permanent Legal & Regulatory Compliance Footer (DDG / DSGVO / JMStV / EU AI Act) */}
      <footer
        className="rounded-[20px] nx-card px-5 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[var(--text-secondary)]"
        aria-label="Home legal footer"
      >
        <div className="flex items-center gap-2.5">
          <Scale className="w-4 h-4 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
          <span>
            <strong className="text-[var(--text-primary)] font-semibold">
              NexusPDF Command Center
            </strong>
            <span className="text-[var(--text-secondary)]">
              {' '}
              · Langenfeld, Germany · § 5 DDG · DSGVO · 18+ AI Policy
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openLegalModal('impressum')}
            className="px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] text-[var(--text-primary)] nx-pressable cursor-pointer whitespace-nowrap"
          >
            Impressum (§ 5 DDG)
          </button>
          <button
            type="button"
            onClick={() => openLegalModal('privacy')}
            className="px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] text-[var(--text-primary)] nx-pressable cursor-pointer whitespace-nowrap"
          >
            Datenschutz (Privacy)
          </button>
          <button
            type="button"
            onClick={() => openLegalModal('agb')}
            className="px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] text-[var(--text-primary)] nx-pressable cursor-pointer whitespace-nowrap"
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
    className="group text-left rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] p-4 flex flex-col justify-between gap-3 nx-pressable cursor-pointer"
  >
    <div className="flex items-center justify-between gap-2">
      <div className="w-8 h-8 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-center justify-center">
        {icon}
      </div>
      <ArrowRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] transition-colors" />
    </div>
    <div>
      <div className="text-sm font-semibold text-[var(--text-primary)]">{title}</div>
      <div className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
        {description}
      </div>
    </div>
  </button>
);
