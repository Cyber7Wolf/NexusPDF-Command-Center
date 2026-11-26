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
        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
        : accent === 'amber'
          ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
          : accent === 'rose'
            ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
            : 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200';
    return (
      <button
        type="button"
        disabled={!hasPdf}
        onClick={onClick}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors disabled:opacity-35 ${
          active
            ? activeCls
            : 'bg-[#090D16] border-slate-800 text-slate-300 hover:text-slate-100 hover:border-slate-700'
        }`}
      >
        {icon}
        <span>{label}</span>
      </button>
    );
  };

  return (
    <div className="shrink-0 bg-[#0d1424] border-b border-slate-800/90 px-3 sm:px-5 py-2 space-y-2">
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
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-cyan-500/18 text-cyan-200 border border-cyan-500/45 shadow-[0_0_16px_-6px_rgba(6,182,212,0.7)]'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent hover:bg-slate-800/60'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Undo / Redo */}
          <div className="inline-flex items-center rounded-lg bg-[#090D16] border border-slate-800 p-0.5">
            <button
              type="button"
              disabled={!canUndo || !hasPdf}
              onClick={onUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="p-1.5 rounded text-slate-300 hover:text-cyan-300 disabled:opacity-30"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo || !hasPdf}
              onClick={onRedo}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="p-1.5 rounded text-slate-300 hover:text-cyan-300 disabled:opacity-30"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Zoom + Fit Width / Fit Page */}
          <div className="inline-flex items-center gap-0.5 rounded-lg bg-[#090D16] border border-slate-800 p-0.5 text-xs font-mono tabular-nums">
            <button
              type="button"
              disabled={!hasPdf}
              onClick={() => onChangeZoom(Math.max(0.25, +(zoom - 0.15).toFixed(2)))}
              title="Zoom Out"
              aria-label="Zoom out"
              className="p-1.5 rounded text-slate-300 hover:text-cyan-300 disabled:opacity-30"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="w-11 text-center text-[11px] text-slate-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              disabled={!hasPdf}
              onClick={() => onChangeZoom(Math.min(3.0, +(zoom + 0.15).toFixed(2)))}
              title="Zoom In"
              aria-label="Zoom in"
              className="p-1.5 rounded text-slate-300 hover:text-cyan-300 disabled:opacity-30"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!hasPdf}
              onClick={onFitWidth}
              title="Fit Width (~850px)"
              className="hidden sm:inline-flex px-2 py-1 rounded text-[11px] font-sans text-slate-300 hover:text-cyan-300 hover:bg-slate-800/80 disabled:opacity-30 whitespace-nowrap"
            >
              Fit Width
            </button>
            <button
              type="button"
              disabled={!hasPdf}
              onClick={onFitPage}
              title="Fit Entire Page"
              className="hidden sm:inline-flex px-2 py-1 rounded text-[11px] font-sans text-slate-300 hover:text-cyan-300 hover:bg-slate-800/80 disabled:opacity-30 whitespace-nowrap"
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
            className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs whitespace-nowrap disabled:opacity-35 ${
              snapToGrid
                ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-200'
                : 'bg-[#090D16] border-slate-800 text-slate-400 hover:text-slate-200'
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
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isScannedPdf
                  ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200 shadow-[0_0_14px_-4px_rgba(16,185,129,0.75)]'
                  : 'bg-[#090D16] border-slate-800 text-slate-300 hover:border-emerald-500/45 hover:text-emerald-200'
              }`}
            >
              <ScanText className="w-3.5 h-3.5 text-emerald-400" />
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
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0"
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
                <div className="absolute right-0 mt-1.5 w-64 rounded-xl bg-[#111827] border border-slate-700 shadow-2xl p-1.5 z-50 space-y-1 text-left">
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      onExport('editable-pdf');
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-slate-800/90 text-xs text-slate-100 flex flex-col"
                  >
                    <span className="font-semibold text-cyan-300">
                      Save Fillable / Editable PDF
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Preserves interactive AcroForm fields & edits
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      onExport('flattened-pdf');
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-slate-800/90 text-xs text-slate-100 flex flex-col"
                  >
                    <span className="font-semibold text-emerald-300">
                      Save Flattened (Locked) PDF
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Locks form fields & burns permanent redactions
                    </span>
                  </button>
                  <div className="h-px bg-slate-800 my-1" />
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      onExport('png-zip');
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-slate-800/90 text-xs text-slate-200 flex flex-col"
                  >
                    <span className="font-medium">High-Res PNG Bundle (.zip)</span>
                    <span className="text-[11px] text-slate-400">2× DPI PNG per page</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      onExport('jpg-zip');
                    }}
                    className="w-full px-3 py-2 rounded-lg hover:bg-slate-800/90 text-xs text-slate-200 flex flex-col"
                  >
                    <span className="font-medium">High-Res JPG Bundle (.zip)</span>
                    <span className="text-[11px] text-slate-400">2× DPI compressed JPGs</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Contextual Sub-Toolbar for Active Tab */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/60">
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
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-[#090D16] border-slate-800 text-slate-300 hover:border-cyan-500/45 text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35"
            >
              <ImagePlus className="w-3.5 h-3.5 text-cyan-400" />
              Insert Image / Logo
            </button>
            <button
              type="button"
              disabled={!hasPdf}
              onClick={onOpenQrModal}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-[#090D16] border-slate-800 text-slate-300 hover:border-emerald-500/45 text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35"
            >
              <QrCode className="w-3.5 h-3.5 text-emerald-400" />
              Insert QR Code
            </button>
            <button
              type="button"
              disabled={!hasPdf}
              onClick={onToggleFindBar}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35 ${
                showFindBar
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                  : 'bg-[#090D16] border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              Find & Replace (Ctrl+F)
            </button>
            <span className="hidden xl:inline-flex items-center gap-1 text-[11px] text-cyan-300/80 ml-auto">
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border bg-emerald-500/15 border-emerald-500/45 text-emerald-200 hover:bg-emerald-500/25 text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-35"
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
              className={`ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-35 ${
                testFillMode
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                  : 'bg-[#090D16] border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/15'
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
            <span className="text-[11px] text-slate-400 ml-1">
              Use Inspector on the right for Crop Presets, Margins, Headers/Footers, Watermarks & Bates Stamping.
            </span>
          </>
        )}

        {activeTab === 'organizer' && (
          <>
            <button
              type="button"
              disabled={!hasPdf}
              onClick={onToggleOrganizerGrid}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35 ${
                organizerGridOpen
                  ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                  : 'bg-[#090D16] border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              {organizerGridOpen ? 'Back to Document Canvas' : 'Full Page Organizer Grid'}
            </button>
            <button
              type="button"
              disabled={!hasPdf || isBusy}
              onClick={onInsertBlankPage}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-[#090D16] border-slate-800 text-slate-200 hover:border-cyan-500/45 text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35"
            >
              <FilePlus className="w-3.5 h-3.5 text-cyan-400" />
              Insert Blank Page
            </button>
            <button
              type="button"
              disabled={!hasPdf || isBusy}
              onClick={() => extPdfInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-[#090D16] border-slate-800 text-slate-200 hover:border-emerald-500/45 text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35"
            >
              <CopyPlus className="w-3.5 h-3.5 text-emerald-400" />
              Insert Pages from PDF
            </button>
            <button
              type="button"
              disabled={!hasPdf || isBusy}
              onClick={() => onApplyNUp(2)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-[#090D16] border-slate-800 text-slate-300 hover:border-cyan-500/45 text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35"
            >
              <FileText className="w-3.5 h-3.5" />
              2-Up Layout
            </button>
            <button
              type="button"
              disabled={!hasPdf || isBusy}
              onClick={() => onApplyNUp(4)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-[#090D16] border-slate-800 text-slate-300 hover:border-cyan-500/45 text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-35"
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
