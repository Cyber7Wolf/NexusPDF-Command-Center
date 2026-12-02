import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckSquare,
  ChevronDown,
  Circle,
  CopyPlus,
  Crop,
  Download,
  Eraser,
  FilePlus,
  FileText,
  FormInput,
  Grid,
  Highlighter,
  ImagePlus,
  LayoutGrid,
  ListChecks,
  Maximize2,
  MessageSquare,
  Minus,
  MousePointer,
  PenTool,
  Pencil,
  QrCode,
  Redo2,
  ScanSearch,
  ScanText,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
  Stamp,
  StickyNote,
  Strikethrough,
  Type as TypeIcon,
  Underline,
  Undo2,
  X as XIcon,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  EditorTabId,
  EditorToolMode,
  ExportBundleMode,
} from '../../types/pdfEditor';

interface PdfEditorRibbonProps {
  activeTab: EditorTabId;
  onSelectTab: (tab: EditorTabId) => void;
  toolMode: EditorToolMode;
  onSelectTool: (tool: EditorToolMode) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  zoom: number;
  onChangeZoom: (next: number) => void;
  onFitWidth: () => void;
  onFitPage: () => void;
  snapToGrid: boolean;
  onToggleSnap: () => void;
  showFindBar: boolean;
  onToggleFindBar: () => void;
  testFillMode: boolean;
  onToggleTestFill: () => void;
  organizerGridOpen: boolean;
  onToggleOrganizerGrid: () => void;
  isScannedPdf: boolean;
  isOcrRunning: boolean;
  ocrProgressPct: number;
  onRunOcr: () => void;
  onOpenSignatureModal: () => void;
  onOpenQrModal: () => void;
  onInsertImageFile: (file: File) => void;
  onInsertBlankPage: () => void;
  onInsertExternalPdf: (file: File) => void;
  onApplyNUp: (mode: 2 | 4) => void;
  onExport: (mode: ExportBundleMode) => void;
  isBusy: boolean;
  hasPdf: boolean;
}

const TABS: Array<{ id: EditorTabId; label: string }> = [
  { id: 'text', label: 'Edit PDF & Text' },
  { id: 'objects', label: 'Comment & Markup' },
  { id: 'forms', label: 'Fill & Sign / Forms' },
  { id: 'geometry', label: 'Crop, Redact & Stamp' },
  { id: 'organizer', label: 'Organize & Deskew' },
];

export const PdfEditorRibbon: React.FC<PdfEditorRibbonProps> = ({
  activeTab,
  onSelectTab,
  toolMode,
  onSelectTool,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoom,
  onChangeZoom,
  onFitWidth,
  onFitPage,
  snapToGrid,
  onToggleSnap,
  showFindBar,
  onToggleFindBar,
  testFillMode,
  onToggleTestFill,
  organizerGridOpen,
  onToggleOrganizerGrid,
  isScannedPdf,
  isOcrRunning,
  ocrProgressPct,
  onRunOcr,
  onOpenSignatureModal,
  onOpenQrModal,
  onInsertImageFile,
  onInsertBlankPage,
  onInsertExternalPdf,
  onApplyNUp,
  onExport,
  isBusy,
  hasPdf,
}) => {
  const [exportOpen, setExportOpen] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const extPdfInputRef = useRef<HTMLInputElement | null>(null);

  const toolBtn = (
    active: boolean,
    onClick: () => void,
    icon: React.ReactNode,
    label: string,
    accent: 'cyan' | 'emerald' | 'amber' | 'rose' = 'cyan'
  ) => {
    const activeCls =
      accent === 'emerald'
        ? 'bg-[var(--accent-status-soft)] border-[var(--accent-status-border)] text-[var(--accent-status)]'
        : accent === 'amber'
          ? 'bg-amber-500/15 border-amber-500/45 text-amber-600 dark:text-amber-300'
          : accent === 'rose'
            ? 'bg-rose-500/15 border-rose-500/45 text-rose-600 dark:text-rose-300'
            : 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]';
    return (
      <button
        type="button"
        disabled={!hasPdf}
        onClick={onClick}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-35 ${
          active
            ? activeCls
            : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
        }`}
      >
        {icon}
        <span>{label}</span>
      </button>
    );
  };

  return (
    <div className="shrink-0 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] px-3 sm:px-5 py-2 space-y-2">
      {/* Row 1: 5 Acrobat Mode Tabs + Global Zoom/Fit/Undo/OCR/Export */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex items-center gap-1 overflow-x-auto pb-0.5 max-w-full"
          role="tablist"
          aria-label="PDF Studio Tool Tabs"
        >
          {TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] border border-[var(--accent-border)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent hover:bg-[var(--bg-elevated)]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Undo / Redo */}
          <div className="inline-flex items-center rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-0.5">
            <button
              type="button"
              disabled={!canUndo || !hasPdf}
              onClick={onUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--accent-primary)] disabled:opacity-30 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo || !hasPdf}
              onClick={onRedo}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--accent-primary)] disabled:opacity-30 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Zoom + Fit Width / Fit Page */}
          <div className="inline-flex items-center gap-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-0.5 text-xs font-mono tabular-nums">
            <button
              type="button"
              disabled={!hasPdf}
              onClick={() => onChangeZoom(Math.max(0.25, +(zoom - 0.15).toFixed(2)))}
              title="Zoom Out"
              aria-label="Zoom out"
              className="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--accent-primary)] disabled:opacity-30 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="w-11 text-center text-[11px] text-[var(--text-primary)]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              disabled={!hasPdf}
              onClick={() => onChangeZoom(Math.min(3.0, +(zoom + 0.15).toFixed(2)))}
              title="Zoom In"
              aria-label="Zoom in"
              className="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--accent-primary)] disabled:opacity-30 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!hasPdf}
              onClick={onFitWidth}
              title="Fit Width (~850px)"
              className="hidden sm:inline-flex px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-30 whitespace-nowrap cursor-pointer"
            >
              Fit Width
            </button>
            <button
              type="button"
              disabled={!hasPdf}
              onClick={onFitPage}
              title="Fit Entire Page"
              className="hidden sm:inline-flex px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-30 whitespace-nowrap cursor-pointer"
            >
              Fit Page
            </button>
          </div>

          {/* Snap to Grid */}
          <button
            type="button"
            disabled={!hasPdf}
            onClick={onToggleSnap}
            title="Toggle Snap-to-Grid Alignment Guides"
            className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs whitespace-nowrap cursor-pointer disabled:opacity-35 ${
              snapToGrid
                ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            Snap
          </button>

          {/* Recognize Text (OCR) Toggle */}
          {hasPdf && (
            <button
              type="button"
              disabled={isOcrRunning || isBusy}
              onClick={onRunOcr}
              title="Run Tesseract.js OCR to make scanned PDFs searchable and editable"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isScannedPdf
                  ? 'bg-[var(--accent-status-soft)] border-[var(--accent-status-border)] text-[var(--accent-status)]'
                  : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--accent-status-border)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ScanText className="w-3.5 h-3.5 text-[var(--accent-status)]" />
              {isOcrRunning
                ? `OCR ${ocrProgressPct}%`
                : isScannedPdf
                  ? 'Recognize Text (OCR)'
                  : 'OCR Scan'}
            </button>
          )}

          {/* Export Options Dropdown */}
          <div className="relative">
            <button
              type="button"
              disabled={!hasPdf || isBusy}
              onClick={() => setExportOpen((o) => !o)}
              className="nx-btn-primary nx-pressable inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg disabled:opacity-40 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isBusy ? 'Exporting...' : 'Export Options'}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {exportOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setExportOpen(false)}
                />
                <div className="absolute right-0 mt-1.5 w-64 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-[var(--card-shadow-hover)] p-1.5 z-50 space-y-1 text-left">
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      onExport('editable-pdf');
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-[var(--bg-subtle)] text-xs text-[var(--text-primary)] flex flex-col text-left cursor-pointer"
                  >
                    <span className="font-semibold text-[var(--accent-primary)]">
                      Save Fillable / Editable PDF
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Preserves interactive AcroForm fields & edits
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      onExport('flattened-pdf');
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-[var(--bg-subtle)] text-xs text-[var(--text-primary)] flex flex-col text-left cursor-pointer"
                  >
                    <span className="font-semibold text-[var(--accent-secondary)]">
                      Save Flattened (Locked) PDF
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Locks form fields & burns permanent redactions
                    </span>
                  </button>
                  <div className="h-px bg-[var(--border-hairline)] my-1" />
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      onExport('png-zip');
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-[var(--bg-subtle)] text-xs text-[var(--text-primary)] flex flex-col text-left cursor-pointer"
                  >
                    <span className="font-medium">High-Res PNG Bundle (.zip)</span>
                    <span className="text-[11px] text-[var(--text-muted)]">2× DPI PNG per page</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      onExport('jpg-zip');
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-[var(--bg-subtle)] text-xs text-[var(--text-primary)] flex flex-col text-left cursor-pointer"
                  >
                    <span className="font-medium">High-Res JPG Bundle (.zip)</span>
                    <span className="text-[11px] text-[var(--text-muted)]">2× DPI compressed JPGs</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Contextual Sub-Toolbar for Active Tab */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--border-hairline)]">
        {toolBtn(
          toolMode === 'select',
          () => onSelectTool('select'),
          <MousePointer className="w-3.5 h-3.5" />,
          'Select'
        )}

        {activeTab === 'text' && (
          <>
            {toolBtn(
              toolMode === 'edit-native-text',
              () => onSelectTool('edit-native-text'),
              <ScanSearch className="w-3.5 h-3.5" />,
              'Click-to-Edit PDF Text'
            )}
            {toolBtn(
              toolMode === 'textbox',
              () => onSelectTool('textbox'),
              <TypeIcon className="w-3.5 h-3.5" />,
              'Add Text Box'
            )}
            {toolBtn(
              toolMode === 'callout',
              () => onSelectTool('callout'),
              <MessageSquare className="w-3.5 h-3.5" />,
              'Callout Box'
            )}
            <button
              type="button"
              disabled={!hasPdf}
              onClick={() => imageInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Insert Image / Logo
            </button>
            <button
              type="button"
              disabled={!hasPdf}
              onClick={onOpenQrModal}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--accent-secondary)] hover:text-[var(--text-primary)] text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35 cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
              Insert QR Code
            </button>
            <button
              type="button"
              disabled={!hasPdf}
              onClick={onToggleFindBar}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35 cursor-pointer ${
                showFindBar
                  ? 'bg-[var(--accent-status-soft)] border-[var(--accent-status-border)] text-[var(--accent-status)]'
                  : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              Find & Replace (Ctrl+F)
            </button>
            <span className="hidden xl:inline-flex items-center gap-1 text-[11px] text-[var(--accent-primary)] ml-auto">
              <Sparkles className="w-3 h-3" />
              Select any text box for AI Magic Rewrite
            </span>
          </>
        )}

        {activeTab === 'objects' && (
          <>
            {toolBtn(
              toolMode === 'highlighter',
              () => onSelectTool('highlighter'),
              <Highlighter className="w-3.5 h-3.5" />,
              'Highlight',
              'amber'
            )}
            {toolBtn(
              toolMode === 'underline',
              () => onSelectTool('underline'),
              <Underline className="w-3.5 h-3.5" />,
              'Underline'
            )}
            {toolBtn(
              toolMode === 'strikethrough',
              () => onSelectTool('strikethrough'),
              <Strikethrough className="w-3.5 h-3.5" />,
              'Strikethrough',
              'rose'
            )}
            {toolBtn(
              toolMode === 'sticky-note',
              () => onSelectTool('sticky-note'),
              <StickyNote className="w-3.5 h-3.5" />,
              'Sticky Note Pin',
              'amber'
            )}
            {toolBtn(
              toolMode === 'callout',
              () => onSelectTool('callout'),
              <MessageSquare className="w-3.5 h-3.5" />,
              'Callout'
            )}
            {toolBtn(
              toolMode === 'pen',
              () => onSelectTool('pen'),
              <Pencil className="w-3.5 h-3.5" />,
              'Freehand Pen'
            )}
            {toolBtn(
              toolMode === 'arrow',
              () => onSelectTool('arrow'),
              <ArrowRight className="w-3.5 h-3.5" />,
              'Arrow'
            )}
            {toolBtn(
              toolMode === 'rect',
              () => onSelectTool('rect'),
              <Square className="w-3.5 h-3.5" />,
              'Rectangle'
            )}
            {toolBtn(
              toolMode === 'circle',
              () => onSelectTool('circle'),
              <Circle className="w-3.5 h-3.5" />,
              'Circle'
            )}
            {toolBtn(
              toolMode === 'line',
              () => onSelectTool('line'),
              <Minus className="w-3.5 h-3.5" />,
              'Line'
            )}
            {toolBtn(
              toolMode === 'checkmark',
              () => onSelectTool('checkmark'),
              <Check className="w-3.5 h-3.5" />,
              'Checkmark',
              'emerald'
            )}
            {toolBtn(
              toolMode === 'cross',
              () => onSelectTool('cross'),
              <XIcon className="w-3.5 h-3.5" />,
              'Cross',
              'rose'
            )}
            {toolBtn(
              toolMode === 'whiteout',
              () => onSelectTool('whiteout'),
              <Eraser className="w-3.5 h-3.5" />,
              'Whiteout Cover'
            )}
          </>
        )}

        {activeTab === 'forms' && (
          <>
            <button
              type="button"
              disabled={!hasPdf}
              onClick={onOpenSignatureModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border bg-[var(--accent-status-soft)] border-[var(--accent-status-border)] text-[var(--accent-status)] hover:brightness-110 text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-35 cursor-pointer"
            >
              <PenTool className="w-3.5 h-3.5" />
              E-Signature Studio
            </button>
            {toolBtn(
              toolMode === 'stamp',
              () => onSelectTool('stamp'),
              <Stamp className="w-3.5 h-3.5" />,
              'Stamps (Inspector)',
              'emerald'
            )}
            {toolBtn(
              toolMode === 'form-text',
              () => onSelectTool('form-text'),
              <FormInput className="w-3.5 h-3.5" />,
              'Text Field'
            )}
            {toolBtn(
              toolMode === 'form-checkbox',
              () => onSelectTool('form-checkbox'),
              <CheckSquare className="w-3.5 h-3.5" />,
              'Checkbox'
            )}
            {toolBtn(
              toolMode === 'form-radio',
              () => onSelectTool('form-radio'),
              <Circle className="w-3.5 h-3.5" />,
              'Radio Group'
            )}
            {toolBtn(
              toolMode === 'form-dropdown',
              () => onSelectTool('form-dropdown'),
              <ListChecks className="w-3.5 h-3.5" />,
              'Dropdown'
            )}
            <button
              type="button"
              disabled={!hasPdf}
              onClick={onToggleTestFill}
              className={`ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-35 cursor-pointer ${
                testFillMode
                  ? 'nx-btn-primary border-transparent'
                  : 'bg-[var(--bg-canvas)] border-[var(--accent-status-border)] text-[var(--accent-status)] hover:bg-[var(--accent-status-soft)]'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              {testFillMode ? 'Test Fill Mode: ON' : 'Test Fill Mode'}
            </button>
          </>
        )}

        {activeTab === 'geometry' && (
          <>
            {toolBtn(
              toolMode === 'crop',
              () => onSelectTool(toolMode === 'crop' ? 'select' : 'crop'),
              <Crop className="w-3.5 h-3.5" />,
              'Interactive Crop Frame'
            )}
            {toolBtn(
              toolMode === 'redact',
              () => onSelectTool('redact'),
              <ShieldAlert className="w-3.5 h-3.5" />,
              'Permanent Black-Box Redact',
              'rose'
            )}
            <span className="text-[11px] text-[var(--text-muted)] ml-1">
              Use Inspector on the right for Crop Presets, Margins, Headers/Footers, Watermarks &amp; Bates Stamping.
            </span>
          </>
        )}

        {activeTab === 'organizer' && (
          <>
            <button
              type="button"
              disabled={!hasPdf}
              onClick={onToggleOrganizerGrid}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35 cursor-pointer ${
                organizerGridOpen
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              {organizerGridOpen ? 'Back to Document Canvas' : 'Full Page Organizer Grid'}
            </button>
            <button
              type="button"
              disabled={!hasPdf || isBusy}
              onClick={onInsertBlankPage}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35 cursor-pointer"
            >
              <FilePlus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Insert Blank Page
            </button>
            <button
              type="button"
              disabled={!hasPdf || isBusy}
              onClick={() => extPdfInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[var(--accent-secondary)] text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35 cursor-pointer"
            >
              <CopyPlus className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
              Insert Pages from PDF
            </button>
            <button
              type="button"
              disabled={!hasPdf || isBusy}
              onClick={() => onApplyNUp(2)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              2-Up Layout
            </button>
            <button
              type="button"
              disabled={!hasPdf || isBusy}
              onClick={() => onApplyNUp(4)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              4-Up Layout
            </button>
          </>
        )}
      </div>

      <input
        ref={imageInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onInsertImageFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={extPdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onInsertExternalPdf(f);
          e.target.value = '';
        }}
      />
    </div>
  );
};

