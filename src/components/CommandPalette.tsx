import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Sparkles,
  Layers,
  Scissors,
  Minimize2,
  Droplets,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  ScanText,
  BookOpen,
  PenTool,
  ShieldAlert,
  FileX2,
  Lock,
  Archive,
  Camera,
  CornerDownLeft,
  Home,
  GraduationCap,
  Workflow,
  Database,
  ShieldCheck,
  Bot,
  Scale,
} from 'lucide-react';
import type { WorkspaceId } from '../types';
import { openLegalModal } from '../utils/aiConsent';

export interface CommandToolItem {
  id: WorkspaceId;
  title: string;
  category: string;
  description: string;
  keywords: string[];
  icon: React.ReactNode;
}

export const COMMAND_TOOLS: CommandToolItem[] = [
  {
    id: 'home',
    title: 'Home / Smart Auto-Detect Dropzone',
    category: 'Home & Dropzone',
    description: 'Drop any file to auto-detect local PDF, Reader, Vault, or AI actions',
    keywords: ['home', 'drop', 'detect', 'start', 'upload'],
    icon: <Home className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
  {
    id: 'pdf-merge',
    title: 'Merge & Reorder PDFs',
    category: 'PDF Core',
    description: 'Drag thumbnails to reorder, rotate 90°, delete & merge',
    keywords: ['merge', 'combine', 'reorder', 'rotate', 'join', 'pdf'],
    icon: <Layers className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
  {
    id: 'pdf-split',
    title: 'Split & Extract Pages',
    category: 'PDF Core',
    description: 'Split by range (1-3, 5) or burst every page into individual PDFs',
    keywords: ['split', 'extract', 'burst', 'range', 'separate', 'pages'],
    icon: <Scissors className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
  {
    id: 'pdf-compress',
    title: 'Compress & Optimize PDF',
    category: 'PDF Core',
    description: 'Reduce PDF size with Low, Balanced, or High presets',
    keywords: ['compress', 'optimize', 'shrink', 'size', 'mb', 'reduce'],
    icon: <Minimize2 className="w-4 h-4 text-[var(--accent-secondary)]" />,
  },
  {
    id: 'pdf-watermark',
    title: 'Watermark & Page Numbers',
    category: 'PDF Core',
    description: 'Diagonal text watermarks and automatic Page X of Y footers',
    keywords: ['watermark', 'stamp', 'page numbers', 'footer', 'confidential'],
    icon: <Droplets className="w-4 h-4 text-[var(--accent-secondary)]" />,
  },
  {
    id: 'convert-docx-to-pdf',
    title: 'DOCX / MD / TXT to PDF',
    category: 'Office & Image Convert',
    description: 'Parse Word .docx, Markdown, or TXT with live preview to PDF',
    keywords: ['word', 'docx', 'markdown', 'md', 'txt', 'text', 'convert', 'pdf'],
    icon: <FileText className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
  {
    id: 'convert-pdf-to-docx',
    title: 'PDF to Word (.docx)',
    category: 'Office & Image Convert',
    description: 'Extract PDF text into a downloadable .docx Word document',
    keywords: ['pdf to word', 'docx', 'word', 'export', 'convert'],
    icon: <FileText className="w-4 h-4 text-[var(--accent-secondary)]" />,
  },
  {
    id: 'convert-xlsx-to-pdf',
    title: 'Excel (XLSX) / CSV to PDF',
    category: 'Office & Image Convert',
    description: 'Pick spreadsheet sheets, preview table, export styled table PDF',
    keywords: ['excel', 'xlsx', 'xls', 'csv', 'spreadsheet', 'table', 'sheet'],
    icon: <FileSpreadsheet className="w-4 h-4 text-[var(--accent-secondary)]" />,
  },
  {
    id: 'convert-pdf-to-images',
    title: 'PDF to PNG / JPG',
    category: 'Office & Image Convert',
    description: 'Render PDF pages to PNG or JPG images and download individually or ZIP',
    keywords: ['png', 'jpg', 'jpeg', 'image', 'raster', 'export'],
    icon: <ImageIcon className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
  {
    id: 'convert-images-to-pdf',
    title: 'Images to PDF',
    category: 'Office & Image Convert',
    description: 'Combine PNG, JPG, and WEBP images into a formatted PDF',
    keywords: ['images', 'png', 'jpg', 'webp', 'combine', 'photo', 'pdf'],
    icon: <ImageIcon className="w-4 h-4 text-[var(--accent-secondary)]" />,
  },
  {
    id: 'ocr',
    title: 'OCR Text & Searchable PDF',
    category: 'OCR & Extract',
    description: 'Client-side Tesseract OCR to .txt, .docx, or Searchable PDF',
    keywords: ['ocr', 'tesseract', 'scan', 'searchable', 'extract text', 'recognized'],
    icon: <ScanText className="w-4 h-4 text-[var(--accent-secondary)]" />,
  },
  {
    id: 'reader',
    title: 'Offline E-Book & Book Reader',
    category: 'Book Reader',
    description: 'IndexedDB EPUB/PDF/MD/TXT bookshelf, Bionic Reading, highlights & Read-Aloud',
    keywords: [
      'ebook',
      'epub',
      'book',
      'reader',
      'bookshelf',
      'bionic',
      'audio',
      'read aloud',
      'speech',
      'oled',
      'sepia',
      'daylight',
    ],
    icon: <BookOpen className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
  {
    id: 'annotate',
    title: 'Acrobat Pro PDF Studio (Edit, Sign, Crop, Redact & Forms)',
    category: 'Annotate & Sign',
    description: 'Inline text editing, AI rewrite, E-signatures, sticky notes, crop, redaction, Bates & AcroForms',
    keywords: [
      'acrobat',
      'edit text',
      'sign',
      'signature',
      'esignature',
      'annotate',
      'form',
      'acroform',
      'fill',
      'highlight',
      'underline',
      'strikethrough',
      'sticky note',
      'crop',
      'redact',
      'bates',
      'watermark',
      'ocr',
      'qr',
      'date stamp',
      'checkmark',
    ],
    icon: <PenTool className="w-4 h-4 text-[var(--accent-secondary)]" />,
  },
  {
    id: 'vault-redact',
    title: 'True Black-Box Redaction',
    category: 'Privacy & Vault',
    description: 'Draw black boxes & rasterize/flatten pages to permanently destroy text',
    keywords: ['redact', 'redaction', 'black box', 'censor', 'privacy', 'flatten'],
    icon: <ShieldAlert className="w-4 h-4 text-[var(--accent-secondary)]" />,
  },
  {
    id: 'vault-metadata',
    title: 'Metadata & Hidden-Data Scrubber',
    category: 'Privacy & Vault',
    description: 'Inspect Author, Creator, Dates, XMP streams & scrub clean PDF',
    keywords: ['metadata', 'scrub', 'strip', 'author', 'xmp', 'clean', 'privacy'],
    icon: <FileX2 className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
  {
    id: 'vault-encrypt',
    title: 'AES-256 Offline File Locker (.vault)',
    category: 'Privacy & Vault',
    description: 'Encrypt or decrypt any file with Web Crypto AES-256-GCM passphrase',
    keywords: ['encrypt', 'decrypt', 'aes', 'vault', 'password', 'lock', 'crypto'],
    icon: <Lock className="w-4 h-4 text-[var(--accent-secondary)]" />,
  },
  {
    id: 'hub-zip',
    title: 'ZIP Archive Explorer & Bundler',
    category: 'ZIP & Scan',
    description: 'Browse folder tree, preview PDFs/images/text inside ZIP, or bundle files',
    keywords: ['zip', 'archive', 'extract', 'bundle', 'folder', 'tree'],
    icon: <Archive className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
  {
    id: 'hub-camera',
    title: 'Camera Document Scanner to PDF',
    category: 'ZIP & Scan',
    description: 'Capture webcam/phone snaps with B&W Document Scan filter & compile PDF',
    keywords: ['camera', 'scan', 'webcam', 'photo', 'document scan', 'bw'],
    icon: <Camera className="w-4 h-4 text-[var(--accent-secondary)]" />,
  },
  {
    id: 'intelligence',
    title: 'AI Document Intelligence & Citations',
    category: 'AI Intelligence',
    description: 'Split-screen Gemini co-pilot, [File - Page X] citations, XLSX tables & contract diff',
    keywords: [
      'ai',
      'gemini',
      'summary',
      'compare',
      'contract',
      'diff',
      'qa',
      'citations',
      'tables',
      'xlsx',
      'invoice',
      'xray',
    ],
    icon: <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
  {
    id: 'ai-study',
    title: 'AI Study, Flashcards & Quiz Lab',
    category: 'AI Intelligence',
    description: 'Interactive flip-card deck with IndexedDB spaced repetition & practice exams',
    keywords: [
      'study',
      'flashcards',
      'quiz',
      'exam',
      'spaced repetition',
      'active recall',
      'deck',
      'textbook',
    ],
    icon: <GraduationCap className="w-4 h-4 text-[var(--accent-secondary)]" />,
  },
  {
    id: 'ai-chat',
    title: 'Gemini AI Multi-Turn Chatbot',
    category: 'AI Intelligence',
    description: 'Multi-turn conversation thread with role personas & Gemini models',
    keywords: [
      'chat',
      'chatbot',
      'gemini',
      'hydrogen',
      'carbon',
      'neon',
      'lite',
      'conversation',
      'assistant',
      'system instruction',
    ],
    icon: <Bot className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
  {
    id: 'pipelines',
    title: 'Custom Batch Workflow Pipelines',
    category: 'Workflow Pipelines',
    description: 'Chain 2–5 document, vault & AI actions into reusable presets and export batch .ZIP',
    keywords: [
      'pipeline',
      'workflow',
      'batch',
      'automation',
      'recipe',
      'preset',
      'chain',
      'zip',
    ],
    icon: <Workflow className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
];

interface CommandPaletteAction {
  actionId: 'vault-backup' | 'security-audit' | 'legal-impressum' | 'legal-privacy' | 'legal-agb';
  title: string;
  category: string;
  description: string;
  keywords: string[];
  icon: React.ReactNode;
}

type PaletteEntry =
  | ({ kind: 'tool' } & CommandToolItem)
  | ({ kind: 'action' } & CommandPaletteAction);

const COMMAND_ACTIONS: CommandPaletteAction[] = [
  {
    actionId: 'vault-backup',
    title: 'Vault Backup & Storage Manager',
    category: 'System & Offline Storage',
    description: 'View IndexedDB usage, export full workspace backup, restore/merge, or clear caches',
    keywords: [
      'backup',
      'restore',
      'storage',
      'indexeddb',
      'export',
      'merge',
      'cache',
      'clear',
      'vault backup',
      'quota',
    ],
    icon: <Database className="w-4 h-4 text-[var(--accent-secondary)]" />,
  },
  {
    actionId: 'security-audit',
    title: 'Security & Privacy Self-Check (BYOK)',
    category: 'System & Security',
    description: 'Run automated key leak, XSS sanitizer & SW checks, or configure Custom Gemini API Key',
    keywords: [
      'security',
      'audit',
      'privacy',
      'self check',
      'byok',
      'api key',
      'xss',
      'dompurify',
      'https',
      'csp',
    ],
    icon: <ShieldCheck className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
  {
    actionId: 'legal-impressum',
    title: 'Impressum (§ 5 DDG) & Direct Contact',
    category: 'Legal & Compliance (DE / EN)',
    description: 'Operator disclosure (§ 5 DDG) and spam-protected Schnellkontakt message form',
    keywords: ['impressum', 'ddg', 'contact', 'schnellkontakt', 'legal', 'kashif', 'langenfeld'],
    icon: <Scale className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
  {
    actionId: 'legal-privacy',
    title: 'Datenschutz / Privacy Policy (Art. 13 DSGVO)',
    category: 'Legal & Compliance (DE / EN)',
    description: 'GDPR / TDDDG disclosures & one-click Delete All Local Browser Data tool',
    keywords: ['datenschutz', 'privacy', 'dsgvo', 'gdpr', 'tdddg', 'delete data', 'cookies'],
    icon: <ShieldCheck className="w-4 h-4 text-[var(--accent-status)]" />,
  },
  {
    actionId: 'legal-agb',
    title: 'AGB / Terms of Use (18+ / JMStV)',
    category: 'Legal & Compliance (DE / EN)',
    description: 'German-law terms, 18+ AI requirement, StGB rules & AI disclaimer',
    keywords: ['agb', 'terms', '18+', 'jmstv', 'ai act', 'disclaimer'],
    icon: <Scale className="w-4 h-4 text-[var(--accent-primary)]" />,
  },
];

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectTool: (id: WorkspaceId) => void;
  onOpenVaultBackup?: (tab?: 'backup' | 'security') => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onSelectTool,
  onOpenVaultBackup,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const allEntries: PaletteEntry[] = useMemo(
    () => [
      ...COMMAND_TOOLS.map((t) => ({ kind: 'tool' as const, ...t })),
      ...(onOpenVaultBackup
        ? COMMAND_ACTIONS.map((a) => ({ kind: 'action' as const, ...a }))
        : []),
    ],
    [onOpenVaultBackup]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries;
    return allEntries.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.some((kw) => kw.includes(q))
    );
  }, [allEntries, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((idx) => (filtered.length ? (idx + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((idx) =>
        filtered.length ? (idx - 1 + filtered.length) % filtered.length : 0
      );
    } else if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      const entry = filtered[activeIndex];
      if (entry.kind === 'tool') {
        onSelectTool(entry.id);
      } else if (entry.actionId === 'legal-impressum') {
        openLegalModal('impressum');
      } else if (entry.actionId === 'legal-privacy') {
        openLegalModal('privacy');
      } else if (entry.actionId === 'legal-agb') {
        openLegalModal('agb');
      } else {
        onOpenVaultBackup?.(entry.actionId === 'security-audit' ? 'security' : 'backup');
      }
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--bg-backdrop)] backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global Command Palette"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl rounded-[20px] nx-card overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border-hairline)]">
          <Search className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any tool (e.g., epub, sign, redact, vault, zip, camera, merge, ocr)..."
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <kbd className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] font-mono text-[var(--text-muted)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[54vh] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              No matching tools found for “{query}”.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === activeIndex;
              const key = item.kind === 'tool' ? item.id : item.actionId;
              return (
                <button
                  key={key}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    if (item.kind === 'tool') {
                      onSelectTool(item.id);
                    } else if (item.actionId === 'legal-impressum') {
                      openLegalModal('impressum');
                    } else if (item.actionId === 'legal-privacy') {
                      openLegalModal('privacy');
                    } else if (item.actionId === 'legal-agb') {
                      openLegalModal('agb');
                    } else {
                      onOpenVaultBackup?.(item.actionId === 'security-audit' ? 'security' : 'backup');
                    }
                    onClose();
                  }}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 nx-pressable cursor-pointer ${
                    selected
                      ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--text-primary)]'
                      : 'border border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0">
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-[var(--text-secondary)] truncate">
                        {item.category} · {item.description}
                      </div>
                    </div>
                  </div>
                  {selected && (
                    <CornerDownLeft className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>Use ↑ ↓ arrows to navigate</span>
          <span>Press Enter to open tool</span>
        </div>
      </div>
    </div>
  );
};
