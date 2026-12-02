import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ChevronDown,
  ChevronUp,
  CopyPlus,
  FilePlus,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  ScanText,
  Search,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { SavedSignatureItem } from '../types';
import type {
  BatchWatermarkConfig,
  BusinessStampPreset,
  CropFrameRatio,
  CropPresetId,
  EditorTabId,
  EditorToolMode,
  ExportBundleMode,
  HeaderFooterBatesConfig,
  MarginConfig,
  MediaImageOverlay,
  NativeTextEditOverlay,
  PageAspectMeta,
  PageEnhancementConfig,
  PdfEditorSnapshot,
  BusinessStampOverlay,
  StudioFormField,
  StudioOverlay,
} from '../types/pdfEditor';
import {
  applyBatchWatermarkToPdf,
  applyCropToPdf,
  applyHeadersFootersBatesToPdf,
  applyNUpLayoutToPdf,
  applyResizeAndMarginsToPdf,
  applyStructuralOperationToPdf,
  detectIfPdfIsImageOnly,
  exportStudioDocument,
  extractExistingAcroFormFields,
  extractPageTextBlocks,
  runInPlaceOcrOnPdfBytes,
  uid,
} from '../utils/pdfEditorEngine';
import { WORKSPACE_RESTORED_EVENT } from '../utils/workspaceBackup';
import { PdfEditorInspector } from './pdf-editor/PdfEditorInspector';
import { PdfEditorRibbon } from './pdf-editor/PdfEditorRibbon';
import { QrGeneratorModal, SignatureModal } from './pdf-editor/SignatureAndQrModals';
import {
  type SearchHighlightMatch,
  VirtualizedPageCanvas,
} from './pdf-editor/VirtualizedPageCanvas';
import { VirtualizedThumbnailStrip } from './pdf-editor/VirtualizedThumbnailStrip';
import { SampleDemoBar, type SampleDemoAction } from './SampleDemoBar';
import {
  createSampleContractPdfFile,
  createSampleInvoicePdfFile,
} from '../utils/sampleDemoFiles';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

interface PdfAnnotateWorkspaceProps {
  onOpenMobileMenu: () => void;
  pendingFiles?: File[] | null;
  onConsumePendingFiles?: () => void;
  onSelectSampleDemo?: (action: SampleDemoAction) => Promise<void> | void;
  onNotify?: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

const SAVED_SIGS_KEY = 'nexus_saved_signatures_v1';

function loadSavedSignatures(): SavedSignatureItem[] {
  try {
    const raw = localStorage.getItem(SAVED_SIGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistSavedSignatures(items: SavedSignatureItem[]): void {
  try {
    localStorage.setItem(SAVED_SIGS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

const DEFAULT_MARGIN_CONFIG: MarginConfig = {
  targetSize: 'keep',
  topPt: 24,
  rightPt: 24,
  bottomPt: 24,
  leftPt: 24,
  bgColor: '#ffffff',
  scope: 'all',
};

const DEFAULT_HF_CONFIG: HeaderFooterBatesConfig = {
  enabled: true,
  headerLeft: '',
  headerCenter: '',
  headerRight: '',
  footerLeft: '',
  footerCenter: 'Page {n} of {total}',
  footerRight: '',
  batesEnabled: false,
  batesPrefix: 'EXH-',
  batesStart: 1,
  batesPadding: 4,
  batesPosition: 'bottom-right',
  pageRange: 'all',
  fontSize: 10,
  color: '#1e293b',
};

const DEFAULT_WATERMARK_CONFIG: BatchWatermarkConfig = {
  enabled: true,
  kind: 'text',
  text: 'CONFIDENTIAL',
  opacity: 0.22,
  angle: -35,
  fontSize: 44,
  color: '#8b5cf6',
  pageRange: 'all',
};

const DEFAULT_ENHANCEMENT: PageEnhancementConfig = {
  skewAngle: 0,
  brightness: 0,
  contrast: 0,
  bwCleanup: false,
};

export const PdfAnnotateWorkspace: React.FC<PdfAnnotateWorkspaceProps> = ({
  onOpenMobileMenu,
  pendingFiles,
  onConsumePendingFiles,
  onSelectSampleDemo,
  onNotify,
}) => {
  // Core Document State
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [fileName, setFileName] = useState('');
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageMeta, setPageMeta] = useState<PageAspectMeta[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [jumpRequestNonce, setJumpRequestNonce] = useState(0);
  const [isScannedPdf, setIsScannedPdf] = useState(false);

  // Studio UI & Tool State
  const [activeTab, setActiveTab] = useState<EditorTabId>('text');
  const [toolMode, setToolMode] = useState<EditorToolMode>('select');
  const [zoom, setZoom] = useState(1.25);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [testFillMode, setTestFillMode] = useState(false);
  const [organizerGridOpen, setOrganizerGridOpen] = useState(false);
  const [leftRailOpen, setLeftRailOpen] = useState(true);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [showDeskewGrid, setShowDeskewGrid] = useState(false);

  // Interactive Objects & Undo/Redo History
  const [overlays, setOverlays] = useState<StudioOverlay[]>([]);
  const [formFields, setFormFields] = useState<StudioFormField[]>([]);
  const [pageEnhancements, setPageEnhancements] = useState<
    Record<number, PageEnhancementConfig>
  >({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  const [undoStack, setUndoStack] = useState<PdfEditorSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<PdfEditorSnapshot[]>([]);

  // Tool Defaults
  const [penColor, setPenColor] = useState('#8b5cf6');
  const [penWidth, setPenWidth] = useState(3);
  const [shapeStrokeColor, setShapeStrokeColor] = useState('#8b5cf6');
  const [shapeFillColor, setShapeFillColor] = useState('transparent');
  const [textColorHex, setTextColorHex] = useState('#0f172a');
  const [textFontSize, setTextFontSize] = useState(13);

  // Crop & Batch Stamp/Geometry State
  const [cropPreset, setCropPreset] = useState<CropPresetId>('freeform');
  const [cropFrame, setCropFrame] = useState<CropFrameRatio>({
    xRatio: 0.08,
    yRatio: 0.08,
    wRatio: 0.84,
    hRatio: 0.84,
  });
  const [marginConfig, setMarginConfig] = useState<MarginConfig>(DEFAULT_MARGIN_CONFIG);
  const [headerFooterConfig, setHeaderFooterConfig] =
    useState<HeaderFooterBatesConfig>(DEFAULT_HF_CONFIG);
  const [watermarkConfig, setWatermarkConfig] =
    useState<BatchWatermarkConfig>(DEFAULT_WATERMARK_CONFIG);

  // Modals & Saved Signatures
  const [showSigModal, setShowSigModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [savedSignatures, setSavedSignatures] = useState<SavedSignatureItem[]>(() =>
    loadSavedSignatures()
  );

  // Smart Find & Replace (Ctrl+F)
  const [showFindBar, setShowFindBar] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [searchMatches, setSearchMatches] = useState<SearchHighlightMatch[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [isSearching, setIsSearching] = useState(false);

  // Busy & Progress Flags
  const [isBusy, setIsBusy] = useState(false);
  const [isOcrRunning, setIsOcrRunning] = useState(false);
  const [ocrProgressPct, setOcrProgressPct] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pdfTaskRef = useRef<pdfjsLib.PDFDocumentLoadingTask | null>(null);
  const centerWrapRef = useRef<HTMLDivElement | null>(null);

  // Listen for Workspace Restore events
  useEffect(() => {
    const onRestored = () => setSavedSignatures(loadSavedSignatures());
    window.addEventListener(WORKSPACE_RESTORED_EVENT, onRestored);
    return () => window.removeEventListener(WORKSPACE_RESTORED_EVENT, onRestored);
  }, []);

  // Snapshot / Undo / Redo helpers
  const captureSnapshot = useCallback(
    (label: string): PdfEditorSnapshot | null => {
      if (!pdfBytes) return null;
      return {
        label,
        pdfBytes: pdfBytes.slice(0),
        overlays: JSON.parse(JSON.stringify(overlays)),
        formFields: JSON.parse(JSON.stringify(formFields)),
        pageEnhancements: JSON.parse(JSON.stringify(pageEnhancements)),
      };
    },
    [pdfBytes, overlays, formFields, pageEnhancements]
  );

  const pushUndoSnapshot = useCallback(
    (label: string) => {
      const snap = captureSnapshot(label);
      if (!snap) return;
      setUndoStack((prev) => [...prev.slice(-24), snap]);
      setRedoStack([]);
    },
    [captureSnapshot]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0 || !pdfBytes) return;
    const prevSnap = undoStack[undoStack.length - 1];
    const currentSnap = captureSnapshot('Redo state');
    setUndoStack((s) => s.slice(0, -1));
    if (currentSnap) {
      setRedoStack((r) => [...r.slice(-24), currentSnap]);
    }
    setPdfBytes(prevSnap.pdfBytes.slice(0));
    setOverlays(prevSnap.overlays);
    setFormFields(prevSnap.formFields);
    setPageEnhancements(prevSnap.pageEnhancements);
    setSelectedId(null);
    setEditingTextId(null);
    onNotify?.('info', `Undid: ${prevSnap.label}`);
  }, [undoStack, pdfBytes, captureSnapshot, onNotify]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0 || !pdfBytes) return;
    const nextSnap = redoStack[redoStack.length - 1];
    const currentSnap = captureSnapshot('Undo state');
    setRedoStack((r) => r.slice(0, -1));
    if (currentSnap) {
      setUndoStack((u) => [...u.slice(-24), currentSnap]);
    }
    setPdfBytes(nextSnap.pdfBytes.slice(0));
    setOverlays(nextSnap.overlays);
    setFormFields(nextSnap.formFields);
    setPageEnhancements(nextSnap.pageEnhancements);
    setSelectedId(null);
    setEditingTextId(null);
    onNotify?.('info', `Redid: ${nextSnap.label}`);
  }, [redoStack, pdfBytes, captureSnapshot, onNotify]);

  // Fit Width & Fit Page zoom helpers
  const computeFitWidthZoom = useCallback(
    (metaList: PageAspectMeta[] = pageMeta) => {
      const first = metaList[0];
      if (!first) return 1.25;
      const availW = centerWrapRef.current?.clientWidth
        ? Math.max(320, Math.min(880, centerWrapRef.current.clientWidth - 64))
        : 850;
      return Math.max(0.4, Math.min(2.6, +(availW / Math.max(200, first.width)).toFixed(2)));
    },
    [pageMeta]
  );

  const computeFitPageZoom = useCallback(
    (metaList: PageAspectMeta[] = pageMeta) => {
      const first = metaList[currentPage - 1] || metaList[0];
      if (!first) return 0.95;
      const availW = centerWrapRef.current?.clientWidth
        ? Math.max(300, centerWrapRef.current.clientWidth - 72)
        : 820;
      const availH = centerWrapRef.current?.clientHeight
        ? Math.max(380, centerWrapRef.current.clientHeight - 72)
        : 700;
      const z = Math.min(availW / first.width, availH / first.height);
      return Math.max(0.35, Math.min(2.5, +z.toFixed(2)));
    },
    [pageMeta, currentPage]
  );

  // Initialize / reload pdf.js proxy whenever pdfBytes updates
  useEffect(() => {
    let cancelled = false;
    async function openPdfJs() {
      if (pdfTaskRef.current) {
        await pdfTaskRef.current.destroy().catch(() => {});
        pdfTaskRef.current = null;
      }
      if (!pdfBytes) {
        setPdfDoc(null);
        setPageMeta([]);
        return;
      }

      const task = pdfjsLib.getDocument({ data: pdfBytes.slice(0) });
      pdfTaskRef.current = task;
      const doc = await task.promise;
      if (cancelled) {
        await task.destroy().catch(() => {});
        return;
      }

      const metas: PageAspectMeta[] = [];
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const vp = page.getViewport({ scale: 1 });
        metas.push({ width: vp.width, height: vp.height });
      }
      if (cancelled) return;

      const imageOnly = await detectIfPdfIsImageOnly(doc);
      if (cancelled) return;

      setPdfDoc(doc);
      setPageMeta(metas);
      setIsScannedPdf(imageOnly);
      setCurrentPage((cp) => Math.max(1, Math.min(doc.numPages, cp)));
    }

    openPdfJs().catch((err) => {
      if (!cancelled) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to initialize PDF viewer.');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [pdfBytes]);

  // Load new PDF document cleanly from File/Uint8Array
  const loadPdfDocument = async (bytes: Uint8Array, name: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setOverlays([]);
    setSelectedId(null);
    setEditingTextId(null);
    setUndoStack([]);
    setRedoStack([]);
    setPageEnhancements({});
    setCurrentPage(1);
    setOrganizerGridOpen(false);
    setFindQuery('');
    setSearchMatches([]);

    try {
      const cloned = bytes.slice(0);
      const parsedFields = await extractExistingAcroFormFields(cloned);
      const pdfLibDoc = await PDFDocument.load(cloned, { ignoreEncryption: true });
      const firstPage = pdfLibDoc.getPages()[0];
      const firstSize = firstPage ? firstPage.getSize() : { width: 612, height: 792 };

      setFormFields(parsedFields);
      setPdfBytes(cloned);
      setFileName(name);
      setZoom(computeFitWidthZoom([{ width: firstSize.width, height: firstSize.height }]));

      const msg = `Loaded "${name}" (${pdfLibDoc.getPageCount()} pages · ${parsedFields.length} AcroForm fields).`;
      setStatusMsg(msg);
      onNotify?.('info', msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to parse PDF file.';
      setErrorMsg(msg);
      onNotify?.('error', msg);
    }
  };

  useEffect(() => {
    if (pendingFiles && pendingFiles.length > 0) {
      const firstPdf = pendingFiles[0];
      onConsumePendingFiles?.();
      firstPdf
        .arrayBuffer()
        .then((buf) => loadPdfDocument(new Uint8Array(buf), firstPdf.name))
        .catch(() => {});
    }
  }, [pendingFiles]);

  // Generate Sample Fillable Form PDF for quick evaluation
  const handleLoadSampleFormPdf = async () => {
    setIsBusy(true);
    try {
      const doc = await PDFDocument.create();
      const page = doc.addPage([612, 792]);
      const bold = await doc.embedFont(StandardFonts.HelveticaBold);
      const regular = await doc.embedFont(StandardFonts.Helvetica);

      page.drawText('OMNIDOC PRO — AUTHORIZATION & INTAKE FORM', {
        x: 56,
        y: 720,
        size: 16,
        font: bold,
        color: rgb(0.06, 0.1, 0.18),
      });
      page.drawText(
        'Click any sentence above with Edit PDF Text, fill AcroForm widgets, or place an E-Signature.',
        {
          x: 56,
          y: 696,
          size: 10,
          font: regular,
          color: rgb(0.35, 0.42, 0.5),
        }
      );

      const form = doc.getForm();
      page.drawText('Full Legal Name', { x: 56, y: 646, size: 10, font: bold });
      const nameField = form.createTextField('applicant_name');
      nameField.setText('Jordan Vance');
      nameField.addToPage(page, { x: 56, y: 616, width: 240, height: 24 });

      page.drawText('Corporate Email', { x: 320, y: 646, size: 10, font: bold });
      const emailField = form.createTextField('corporate_email');
      emailField.setText('j.vance@northstar.io');
      emailField.addToPage(page, { x: 320, y: 616, width: 236, height: 24 });

      page.drawText('Department', { x: 56, y: 576, size: 10, font: bold });
      const deptField = form.createDropdown('department');
      deptField.addOptions(['Engineering', 'Security & Compliance', 'Finance', 'Operations']);
      deptField.select('Engineering');
      deptField.addToPage(page, { x: 56, y: 546, width: 240, height: 24 });

      const agreeBox = form.createCheckBox('terms_accepted');
      agreeBox.check();
      agreeBox.addToPage(page, { x: 56, y: 492, width: 18, height: 18 });
      page.drawText('I verify that the submitted operational records are complete and accurate.', {
        x: 84,
        y: 496,
        size: 10,
        font: regular,
      });

      page.drawText('Authorized Signature & Approval Stamp:', {
        x: 56,
        y: 360,
        size: 10,
        font: bold,
      });
      page.drawRectangle({
        x: 56,
        y: 254,
        width: 280,
        height: 92,
        borderWidth: 1,
        borderColor: rgb(0.7, 0.75, 0.82),
      });

      const bytes = await doc.save();
      await loadPdfDocument(bytes, 'omnidoc-sample-form.pdf');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed building sample form.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleEmptyStateSample = async (action: SampleDemoAction) => {
    if (action === 'invoice') {
      const f = await createSampleInvoicePdfFile();
      const bytes = new Uint8Array(await f.arrayBuffer());
      await loadPdfDocument(bytes, f.name);
      onNotify?.(
        'success',
        'Sample Invoice loaded! Try clicking any text to edit or drop a signature.'
      );
      return;
    }
    if (action === 'contract-redact') {
      const f = await createSampleContractPdfFile();
      const bytes = new Uint8Array(await f.arrayBuffer());
      await loadPdfDocument(bytes, f.name);
      setActiveTab('geometry');
      setToolMode('redact');
      onNotify?.(
        'info',
        'Sample NDA Contract loaded in Redact mode! Drag black boxes over the SSN or account numbers.'
      );
      return;
    }
    if (onSelectSampleDemo) {
      await onSelectSampleDemo(action);
    }
  };

  // Global Studio Keyboard Shortcuts (Ctrl+Z, Ctrl+Y, Ctrl+F, Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!pdfBytes) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowFindBar(true);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isTyping) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && !isTyping) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && !isTyping && !editingTextId) {
        e.preventDefault();
        if (overlays.some((o) => o.id === selectedId)) {
          pushUndoSnapshot('Delete annotation');
          setOverlays((prev) => prev.filter((o) => o.id !== selectedId));
          setSelectedId(null);
        } else if (formFields.some((f) => f.id === selectedId)) {
          pushUndoSnapshot('Delete form field');
          setFormFields((prev) => prev.filter((f) => f.id !== selectedId));
          setSelectedId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pdfBytes, selectedId, editingTextId, overlays, formFields, handleUndo, handleRedo, pushUndoSnapshot]);

  // Overlay & Form Field CRUD
  const handleCreateOverlay = useCallback(
    (overlay: StudioOverlay, editTextImmediately = false) => {
      pushUndoSnapshot(`Add ${overlay.kind}`);
      setOverlays((prev) => [...prev, overlay]);
      setSelectedId(overlay.id);
      if (editTextImmediately) {
        setEditingTextId(overlay.id);
      }
      if (
        overlay.kind !== 'pen' &&
        overlay.kind !== 'shape'
      ) {
        setToolMode('select');
      }
    },
    [pushUndoSnapshot]
  );

  const handleUpdateOverlay = useCallback(
    (
      id: string,
      updater: (prev: StudioOverlay) => StudioOverlay,
      pushHistory = true
    ) => {
      if (pushHistory) pushUndoSnapshot('Modify element');
      setOverlays((prev) => prev.map((o) => (o.id === id ? updater(o) : o)));
    },
    [pushUndoSnapshot]
  );

  const handleDeleteOverlay = useCallback(
    (id: string) => {
      pushUndoSnapshot('Delete element');
      setOverlays((prev) => prev.filter((o) => o.id !== id));
      if (selectedId === id) setSelectedId(null);
      if (editingTextId === id) setEditingTextId(null);
    },
    [pushUndoSnapshot, selectedId, editingTextId]
  );

  const handleMoveOverlayLayer = useCallback(
    (id: string, direction: 'forward' | 'backward') => {
      pushUndoSnapshot('Reorder layer');
      setOverlays((prev) => {
        const idx = prev.findIndex((o) => o.id === id);
        if (idx === -1) return prev;
        const target = direction === 'forward' ? Math.min(prev.length - 1, idx + 1) : Math.max(0, idx - 1);
        if (target === idx) return prev;
        const next = [...prev];
        const [item] = next.splice(idx, 1);
        next.splice(target, 0, item);
        return next;
      });
    },
    [pushUndoSnapshot]
  );

  const handleCreateFormField = useCallback(
    (field: StudioFormField) => {
      pushUndoSnapshot(`Add ${field.fieldType} field`);
      setFormFields((prev) => [...prev, field]);
      setSelectedId(field.id);
      setToolMode('select');
    },
    [pushUndoSnapshot]
  );

  const handleUpdateFormField = useCallback(
    (
      id: string,
      updater: (prev: StudioFormField) => StudioFormField,
      pushHistory = true
    ) => {
      if (pushHistory) pushUndoSnapshot('Update form field');
      setFormFields((prev) => prev.map((f) => (f.id === id ? updater(f) : f)));
    },
    [pushUndoSnapshot]
  );

  const handleDeleteFormField = useCallback(
    (id: string) => {
      pushUndoSnapshot('Delete form field');
      setFormFields((prev) => prev.filter((f) => f.id !== id));
      if (selectedId === id) setSelectedId(null);
    },
    [pushUndoSnapshot, selectedId]
  );

  // Place Signature, Image, QR, Business Stamp
  const handlePlaceSignature = (dataUrl: string, label: string, saveToLib: boolean) => {
    const media: MediaImageOverlay = {
      id: uid('sig'),
      kind: 'media',
      pageNumber: currentPage,
      xRatio: 0.14,
      yRatio: 0.56,
      wRatio: 0.28,
      hRatio: 0.11,
      imageDataUrl: dataUrl,
      opacity: 1,
      rotation: 0,
    };
    handleCreateOverlay(media);

    if (saveToLib) {
      const next: SavedSignatureItem[] = [
        {
          id: `saved-${Date.now()}`,
          label,
          imageDataUrl: dataUrl,
          createdAt: Date.now(),
        },
        ...savedSignatures.filter((s) => s.imageDataUrl !== dataUrl).slice(0, 7),
      ];
      setSavedSignatures(next);
      persistSavedSignatures(next);
    }
    setShowSigModal(false);
  };

  const handleInsertImageFile = async (file: File) => {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Unable to read image file.'));
        el.src = url;
      });
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || 400;
      c.height = img.naturalHeight || 300;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const dataUrl = c.toDataURL('image/png');
      const aspectRatio = c.height / Math.max(1, c.width);
      const wRatio = 0.28;
      const hRatio = Math.max(0.06, Math.min(0.5, wRatio * aspectRatio * 0.77));
      const media: MediaImageOverlay = {
        id: uid('img'),
        kind: 'media',
        pageNumber: currentPage,
        xRatio: 0.18,
        yRatio: 0.22,
        wRatio,
        hRatio,
        imageDataUrl: dataUrl,
        opacity: 1,
        rotation: 0,
      };
      handleCreateOverlay(media);
      onNotify?.('success', `Inserted "${file.name}" on Page ${currentPage}.`);
    } catch (err) {
      onNotify?.('error', err instanceof Error ? err.message : 'Image insert failed.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const handlePlaceQr = (dataUrl: string) => {
    const media: MediaImageOverlay = {
      id: uid('qr'),
      kind: 'media',
      pageNumber: currentPage,
      xRatio: 0.72,
      yRatio: 0.72,
      wRatio: 0.16,
      hRatio: 0.125,
      imageDataUrl: dataUrl,
      opacity: 1,
      rotation: 0,
      isQr: true,
    };
    handleCreateOverlay(media);
    onNotify?.('success', `Inserted QR code on Page ${currentPage}.`);
  };

  const handlePlaceBusinessStamp = (preset: BusinessStampPreset) => {
    const label =
      preset === 'TODAY_DATE' ? new Date().toISOString().slice(0, 10) : preset;
    const color =
      preset === 'APPROVED' || preset === 'PAID'
        ? '#059669'
        : preset === 'VOID' || preset === 'CONFIDENTIAL'
          ? '#dc2626'
          : '#0284c7';
    const stamp: BusinessStampOverlay = {
      id: uid('stmp'),
      kind: 'stamp',
      pageNumber: currentPage,
      xRatio: 0.62,
      yRatio: 0.16,
      wRatio: 0.22,
      hRatio: 0.06,
      preset,
      text: label,
      color,
      opacity: 0.92,
      rotation: preset === 'APPROVED' || preset === 'CONFIDENTIAL' ? -8 : 0,
    };
    handleCreateOverlay(stamp);
  };

  // Smart Find & Replace across all pages
  const runSearch = useCallback(async () => {
    const q = findQuery.trim().toLowerCase();
    if (!q || !pdfDoc) {
      setSearchMatches([]);
      setActiveMatchIdx(0);
      return;
    }

    setIsSearching(true);
    try {
      const matches: SearchHighlightMatch[] = [];
      for (const ov of overlays) {
        if (
          (ov.kind === 'native-text-edit' || ov.kind === 'richtext') &&
          ov.text.toLowerCase().includes(q)
        ) {
          matches.push({
            id: `m-ov-${ov.id}`,
            pageNumber: ov.pageNumber,
            xRatio: ov.xRatio,
            yRatio: ov.yRatio,
            wRatio: ov.wRatio,
            hRatio: ov.hRatio,
            sourceKind: 'overlay',
            targetId: ov.id,
            text: ov.text,
          });
        }
      }

      for (let p = 1; p <= pdfDoc.numPages; p++) {
        const blocks = await extractPageTextBlocks(pdfDoc, p);
        for (const blk of blocks) {
          const alreadyEdited = overlays.some(
            (o) => o.kind === 'native-text-edit' && o.sourceBlockId === blk.id
          );
          if (!alreadyEdited && blk.str.toLowerCase().includes(q)) {
            matches.push({
              id: `m-nat-${blk.id}`,
              pageNumber: p,
              xRatio: blk.xRatio,
              yRatio: blk.yRatio,
              wRatio: blk.wRatio,
              hRatio: blk.hRatio,
              sourceKind: 'native',
              targetId: blk.id,
              text: blk.str,
            });
          }
        }
      }

      setSearchMatches(matches);
      setActiveMatchIdx(0);
      if (matches.length > 0) {
        setCurrentPage(matches[0].pageNumber);
        setJumpRequestNonce((n) => n + 1);
      }
    } finally {
      setIsSearching(false);
    }
  }, [findQuery, pdfDoc, overlays]);

  useEffect(() => {
    if (!showFindBar) return;
    const timer = window.setTimeout(() => {
      runSearch().catch(() => {});
    }, 220);
    return () => window.clearTimeout(timer);
  }, [findQuery, showFindBar, runSearch]);

  const jumpToSearchMatch = (idx: number) => {
    if (searchMatches.length === 0) return;
    const wrapped = (idx + searchMatches.length) % searchMatches.length;
    setActiveMatchIdx(wrapped);
    setCurrentPage(searchMatches[wrapped].pageNumber);
    setJumpRequestNonce((n) => n + 1);
  };

  const replaceMatchAt = async (match: SearchHighlightMatch, query: string, replacement: string) => {
    const regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    if (match.sourceKind === 'overlay') {
      setOverlays((prev) =>
        prev.map((o) =>
          o.id === match.targetId && (o.kind === 'native-text-edit' || o.kind === 'richtext')
            ? { ...o, text: o.text.replace(regex, replacement) }
            : o
        )
      );
      return;
    }

    if (!pdfDoc) return;
    const blocks = await extractPageTextBlocks(pdfDoc, match.pageNumber);
    const blk = blocks.find((b) => b.id === match.targetId);
    if (!blk) return;

    const editOverlay: NativeTextEditOverlay = {
      id: uid('ned'),
      kind: 'native-text-edit',
      pageNumber: match.pageNumber,
      sourceBlockId: blk.id,
      xRatio: blk.xRatio,
      yRatio: blk.yRatio,
      wRatio: Math.max(blk.wRatio, 0.14),
      hRatio: Math.max(blk.hRatio, 0.024),
      originalText: blk.str,
      text: blk.str.replace(regex, replacement),
      fontFamily: blk.fontFamily,
      fontSize: blk.fontSizePt,
      bold: blk.bold,
      italic: blk.italic,
      align: 'left',
      color: '#0f172a',
      maskColor: '#ffffff',
      rotation: 0,
    };
    setOverlays((prev) => [...prev, editOverlay]);
  };

  const handleReplaceCurrent = async () => {
    const match = searchMatches[activeMatchIdx];
    if (!match || !findQuery.trim()) return;
    pushUndoSnapshot('Find & Replace');
    await replaceMatchAt(match, findQuery.trim(), replaceText);
    onNotify?.('success', 'Replaced match.');
    window.setTimeout(() => runSearch().catch(() => {}), 80);
  };

  const handleReplaceAll = async () => {
    if (searchMatches.length === 0 || !findQuery.trim()) return;
    pushUndoSnapshot('Replace All');
    for (const m of searchMatches) {
      await replaceMatchAt(m, findQuery.trim(), replaceText);
    }
    onNotify?.('success', `Replaced ${searchMatches.length} matches across document.`);
    window.setTimeout(() => runSearch().catch(() => {}), 100);
  };

  // Page Organizer, Geometry, OCR & Stamp Mutation Runners
  const runPdfMutation = async (
    label: string,
    mutator: (bytes: Uint8Array) => Promise<Uint8Array>,
    onSuccessMsg: string
  ) => {
    if (!pdfBytes) return;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      pushUndoSnapshot(label);
      const nextBytes = await mutator(pdfBytes.slice(0));
      setPdfBytes(nextBytes);
      setStatusMsg(onSuccessMsg);
      onNotify?.('success', onSuccessMsg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : `${label} failed.`;
      setErrorMsg(msg);
      onNotify?.('error', msg);
    } finally {
      setIsBusy(false);
    }
  };

  const handleReorderPages = (fromPage: number, toPage: number) => {
    const total = pageMeta.length;
    if (fromPage === toPage || total < 2) return;
    const order = Array.from({ length: total }, (_, i) => i + 1);
    const [moved] = order.splice(fromPage - 1, 1);
    order.splice(toPage - 1, 0, moved);
    runPdfMutation(
      'Reorder pages',
      (bytes) => applyStructuralOperationToPdf(bytes, { type: 'reorder', order }),
      `Moved Page ${fromPage} to position ${toPage}.`
    );
  };

  const handleRotatePage = (pageNum: number, deltaDeg: 90 | -90 | 180) => {
    runPdfMutation(
      `Rotate page ${pageNum}`,
      (bytes) =>
        applyStructuralOperationToPdf(bytes, { type: 'rotate', pageNumber: pageNum, deltaDeg }),
      `Rotated Page ${pageNum} by ${deltaDeg}°.`)
  };

  const handleDuplicatePage = (pageNum: number) => {
    runPdfMutation(
      `Duplicate page ${pageNum}`,
      (bytes) =>
        applyStructuralOperationToPdf(bytes, { type: 'duplicate', pageNumber: pageNum }),
      `Duplicated Page ${pageNum}.`
    );
  };

  const handleDeletePage = (pageNum: number) => {
    runPdfMutation(
      `Delete page ${pageNum}`,
      (bytes) =>
        applyStructuralOperationToPdf(bytes, { type: 'delete', pageNumber: pageNum }),
      `Deleted Page ${pageNum}.`
    );
  };

  const handleInsertBlankPage = () => {
    runPdfMutation(
      'Insert blank page',
      (bytes) =>
        applyStructuralOperationToPdf(bytes, {
          type: 'insert-blank',
          afterPage: currentPage,
          size: 'letter',
        }),
      `Inserted blank page after Page ${currentPage}.`
    );
  };

  const handleInsertExternalPdf = async (file: File) => {
    const extBytes = new Uint8Array(await file.arrayBuffer());
    runPdfMutation(
      'Insert external PDF pages',
      (bytes) =>
        applyStructuralOperationToPdf(bytes, {
          type: 'insert-pdf',
          afterPage: currentPage,
          externalBytes: extBytes,
        }),
      `Inserted pages from "${file.name}" after Page ${currentPage}.`
    );
  };

  const handleChangeCropPreset = useCallback(
    (preset: CropPresetId) => {
      setCropPreset(preset);
      setToolMode('crop');
      if (preset === 'freeform') return;

      const meta = pageMeta[currentPage - 1] || pageMeta[0] || { width: 612, height: 792 };
      const pageRatio = meta.width / Math.max(1, meta.height);
      const targetRatio =
        preset === 'a4'
          ? 595.28 / 841.89
          : preset === 'letter'
            ? 612 / 792
            : preset === '16:9'
              ? 16 / 9
              : 1;

      let wRatio = 0.84;
      let hRatio = (wRatio * pageRatio) / targetRatio;
      if (hRatio > 0.88) {
        hRatio = 0.88;
        wRatio = Math.min(0.92, (hRatio * targetRatio) / pageRatio);
      }
      setCropFrame({
        xRatio: (1 - wRatio) / 2,
        yRatio: (1 - hRatio) / 2,
        wRatio,
        hRatio,
      });
    },
    [pageMeta, currentPage]
  );

  const handleApplyCrop = (scope: 'current' | 'all') => {
    runPdfMutation(
      'Crop PDF',
      (bytes) => applyCropToPdf(bytes, cropFrame, scope, currentPage),
      scope === 'all' ? 'Cropped all pages.' : `Cropped Page ${currentPage}.`
    );
    setToolMode('select');
  };

  const handleApplyResizeMargins = () => {
    runPdfMutation(
      'Resize & Margins',
      (bytes) => applyResizeAndMarginsToPdf(bytes, marginConfig, currentPage),
      'Applied page resize & custom margins.'
    );
  };

  const handleApplyHeadersFootersBates = () => {
    runPdfMutation(
      'Headers, Footers & Bates',
      (bytes) => applyHeadersFootersBatesToPdf(bytes, headerFooterConfig),
      'Applied Headers, Footers & Bates numbering.'
    );
  };

  const handleApplyBatchWatermark = () => {
    runPdfMutation(
      'Batch Watermark',
      (bytes) => applyBatchWatermarkToPdf(bytes, watermarkConfig),
      'Applied batch watermark across selected pages.'
    );
  };

  const handleApplyNUp = (mode: 2 | 4) => {
    runPdfMutation(
      `${mode}-Up Booklet Layout`,
      (bytes) => applyNUpLayoutToPdf(bytes, mode, true),
      `Converted document to ${mode}-Up handout layout.`
    );
  };

  const handleRunOcr = async () => {
    if (!pdfBytes) return;
    setIsOcrRunning(true);
    setOcrProgressPct(0);
    setErrorMsg(null);
    try {
      pushUndoSnapshot('Recognize Text (OCR)');
      const { pdfBytes: searchableBytes, pagesRecognized } = await runInPlaceOcrOnPdfBytes(
        pdfBytes,
        fileName || 'document.pdf',
        (pct, status) => {
          setOcrProgressPct(pct);
          setStatusMsg(status);
        }
      );
      setPdfBytes(searchableBytes);
      setIsScannedPdf(false);
      const msg = `OCR embedded searchable & editable text across ${pagesRecognized} page(s).`;
      setStatusMsg(msg);
      onNotify?.('success', msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OCR failed.';
      setErrorMsg(msg);
      onNotify?.('error', msg);
    } finally {
      setIsOcrRunning(false);
    }
  };

  const handleExport = async (mode: ExportBundleMode) => {
    if (!pdfBytes) return;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const outName = await exportStudioDocument({
        pdfBytes: pdfBytes.slice(0),
        fileName: fileName || 'document.pdf',
        overlays,
        formFields,
        pageEnhancements,
        mode,
      });
      const msg = `Exported "${outName}" cleanly.`;
      setStatusMsg(msg);
      onNotify?.('success', msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed.';
      setErrorMsg(msg);
      onNotify?.('error', msg);
    } finally {
      setIsBusy(false);
    }
  };

  const currentEnhancement = useMemo(
    () => pageEnhancements[currentPage] || { ...DEFAULT_ENHANCEMENT },
    [pageEnhancements, currentPage]
  );

  return (
    <div className="flex flex-col h-full bg-[var(--bg-canvas)] overflow-hidden">
      {/* Studio Top Bar */}
      <header className="shrink-0 flex items-center justify-between gap-3 px-4 lg:px-6 h-14 nx-glass border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap"
          >
            Menu
          </button>
          {pdfBytes && (
            <button
              type="button"
              onClick={() => setLeftRailOpen((o) => !o)}
              className="hidden lg:inline-flex p-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--accent-primary)] nx-pressable"
              title={leftRailOpen ? 'Hide Thumbnails Rail' : 'Show Thumbnails Rail'}
              aria-label="Toggle thumbnails rail"
            >
              {leftRailOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>
          )}
          <h1 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate">
            Acrobat Pro PDF Studio
          </h1>
          {pdfBytes && (
            <div className="hidden md:flex items-center gap-2 text-xs text-[var(--text-muted)] tabular-nums whitespace-nowrap">
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-[180px] text-[var(--text-primary)]">{fileName}</span>
              <span aria-hidden="true">·</span>
              <span>{pageMeta.length} pages</span>
              <span aria-hidden="true">·</span>
              <span>{overlays.length + formFields.length} objects</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {pdfBytes && (
            <button
              type="button"
              onClick={() => setMobileInspectorOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-primary)] text-xs font-medium whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Inspector
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-pressable whitespace-nowrap"
          >
            {pdfBytes ? 'Switch PDF' : 'Upload PDF'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                const bytes = new Uint8Array(await file.arrayBuffer());
                await loadPdfDocument(bytes, file.name);
              }
              e.target.value = '';
            }}
          />
        </div>
      </header>

      {/* 5-Tab Studio Ribbon */}
      <PdfEditorRibbon
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== 'organizer') setOrganizerGridOpen(false);
        }}
        toolMode={toolMode}
        onSelectTool={(t) => {
          setToolMode(t);
          if (t === 'crop') setActiveTab('geometry');
        }}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        zoom={zoom}
        onChangeZoom={setZoom}
        onFitWidth={() => setZoom(computeFitWidthZoom())}
        onFitPage={() => setZoom(computeFitPageZoom())}
        snapToGrid={snapToGrid}
        onToggleSnap={() => setSnapToGrid((s) => !s)}
        showFindBar={showFindBar}
        onToggleFindBar={() => setShowFindBar((b) => !b)}
        testFillMode={testFillMode}
        onToggleTestFill={() => setTestFillMode((m) => !m)}
        organizerGridOpen={organizerGridOpen}
        onToggleOrganizerGrid={() => setOrganizerGridOpen((g) => !g)}
        isScannedPdf={isScannedPdf}
        isOcrRunning={isOcrRunning}
        ocrProgressPct={ocrProgressPct}
        onRunOcr={handleRunOcr}
        onOpenSignatureModal={() => setShowSigModal(true)}
        onOpenQrModal={() => setShowQrModal(true)}
        onInsertImageFile={handleInsertImageFile}
        onInsertBlankPage={handleInsertBlankPage}
        onInsertExternalPdf={handleInsertExternalPdf}
        onApplyNUp={handleApplyNUp}
        onExport={handleExport}
        isBusy={isBusy}
        hasPdf={Boolean(pdfBytes)}
      />

      {/* Smart Find & Replace Bar (Ctrl+F) */}
      {showFindBar && pdfBytes && (
        <div className="shrink-0 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] px-4 py-2 flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-lg px-2.5 py-1 flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
            <input
              type="text"
              autoFocus
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder="Find text across all pages..."
              className="w-full bg-transparent text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5 bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded-lg px-2.5 py-1 flex-1 min-w-[160px] max-w-xs">
            <input
              type="text"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              placeholder="Replace with..."
              className="w-full bg-transparent text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </div>
          <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)] px-1">
            {isSearching
              ? 'Scanning...'
              : searchMatches.length > 0
                ? `${activeMatchIdx + 1} / ${searchMatches.length}`
                : findQuery.trim()
                  ? '0 matches'
                  : ''}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={searchMatches.length === 0}
              onClick={() => jumpToSearchMatch(activeMatchIdx - 1)}
              className="p-1.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-primary)] disabled:opacity-35"
              aria-label="Previous match"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={searchMatches.length === 0}
              onClick={() => jumpToSearchMatch(activeMatchIdx + 1)}
              className="p-1.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-primary)] disabled:opacity-35"
              aria-label="Next match"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={searchMatches.length === 0}
              onClick={handleReplaceCurrent}
              className="px-2.5 py-1 rounded bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-primary)] hover:opacity-90 disabled:opacity-35 font-medium"
            >
              Replace
            </button>
            <button
              type="button"
              disabled={searchMatches.length === 0}
              onClick={handleReplaceAll}
              className="px-2.5 py-1 rounded bg-[var(--accent-soft-alt)] border border-[var(--accent-secondary)]/40 text-[var(--accent-secondary)] hover:opacity-90 disabled:opacity-35 font-medium"
            >
              Replace All
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowFindBar(false);
              setSearchMatches([]);
            }}
            className="ml-auto p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            aria-label="Close find bar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Scanned PDF Banner */}
      {pdfBytes && isScannedPdf && !isOcrRunning && (
        <div className="shrink-0 bg-[var(--accent-status-soft)] border-b border-[var(--accent-status-border)] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-primary)]">
          <div className="flex items-center gap-2">
            <ScanText className="w-4 h-4 text-[var(--accent-status)] shrink-0" />
            <span>
              This PDF appears to be a scanned image without selectable text. Run client-side OCR to make every line searchable and editable.
            </span>
          </div>
          <button
            type="button"
            onClick={handleRunOcr}
            className="px-3 py-1 rounded-lg nx-btn-primary nx-pressable font-semibold whitespace-nowrap"
          >
            Recognize Text (OCR)
          </button>
        </div>
      )}

      {(statusMsg || errorMsg) && (
        <div
          className={`shrink-0 px-4 py-1.5 text-xs font-medium border-b flex items-center justify-between gap-2 ${
            errorMsg
              ? 'bg-rose-500/12 border-rose-500/35 text-rose-500'
              : 'bg-[var(--accent-soft)] border-[var(--border-hairline)] text-[var(--text-primary)]'
          }`}
        >
          <span className="truncate">{errorMsg || statusMsg}</span>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setStatusMsg(null);
            }}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            aria-label="Dismiss status message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Empty Dropzone or 3-Pane Acrobat Workspace */}
      {!pdfBytes ? (
        <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center gap-5">
          <div className="w-full max-w-2xl rounded-[20px] nx-card border-2 border-dashed border-[var(--border-strong)] py-14 px-6 text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center">
              <PenTool className="w-7 h-7 text-[var(--accent-primary)]" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Acrobat Pro PDF Studio — 100% Client-Side
              </h2>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-lg mx-auto leading-relaxed">
                Click-to-edit existing PDF text, insert logos &amp; QR codes, highlight/underline/strikethrough, attach sticky notes, fill &amp; build AcroForms, crop, permanently black-box redact, OCR scanned PDFs, and batch stamp Bates numbers.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold"
              >
                <Upload className="w-4 h-4" />
                Upload PDF Document
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleLoadSampleFormPdf}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-pressable"
              >
                <Sparkles className="w-4 h-4 text-[var(--accent-secondary)]" />
                Load Sample Fillable PDF
              </button>
            </div>
          </div>

          <div className="w-full max-w-4xl">
            <SampleDemoBar
              onSelectDemo={handleEmptyStateSample}
              defaultContractAction="contract-redact"
              showRedactToggle={false}
            />
          </div>
        </div>
      ) : organizerGridOpen ? (
        <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)]">
          <VirtualizedThumbnailStrip
            pdfDoc={pdfDoc}
            pageMeta={pageMeta}
            currentPage={currentPage}
            mode="grid"
            onSelectPage={(p) => {
              setCurrentPage(p);
              setOrganizerGridOpen(false);
              setJumpRequestNonce((n) => n + 1);
            }}
            onReorderPages={handleReorderPages}
            onRotatePage={handleRotatePage}
            onDuplicatePage={handleDuplicatePage}
            onDeletePage={handleDeletePage}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden relative">
          {/* LEFT RAIL: Collapsible Page Thumbnails Strip */}
          {leftRailOpen && (
            <aside className="hidden md:flex flex-col w-44 xl:w-48 shrink-0 bg-[var(--bg-sidebar)] border-r border-[var(--border-hairline)] overflow-hidden">
              <div className="px-3 py-2 border-b border-[var(--border-hairline)] flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">
                <span className="tabular-nums">Pages ({pageMeta.length})</span>
                <button
                  type="button"
                  onClick={() => setOrganizerGridOpen(true)}
                  className="text-[var(--accent-primary)] hover:underline capitalize font-normal"
                >
                  Grid
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-hidden">
                <VirtualizedThumbnailStrip
                  pdfDoc={pdfDoc}
                  pageMeta={pageMeta}
                  currentPage={currentPage}
                  mode="strip"
                  onSelectPage={(p) => {
                    setCurrentPage(p);
                    setJumpRequestNonce((n) => n + 1);
                  }}
                  onReorderPages={handleReorderPages}
                  onRotatePage={handleRotatePage}
                  onDuplicatePage={handleDuplicatePage}
                  onDeletePage={handleDeletePage}
                />
              </div>
              <div className="p-2 border-t border-[var(--border-hairline)] grid grid-cols-2 gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleInsertBlankPage}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] disabled:opacity-40 nx-pressable"
                  title="Insert blank page after current page"
                >
                  <FilePlus className="w-3 h-3 text-[var(--accent-primary)]" />
                  Blank
                </button>
                <label
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] cursor-pointer nx-pressable"
                  title="Insert pages from another PDF"
                >
                  <CopyPlus className="w-3 h-3 text-[var(--accent-secondary)]" />
                  + PDF
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleInsertExternalPdf(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </aside>
          )}

          {/* CENTER: Scrollable High-DPI Virtualized Page Canvas */}
          <div ref={centerWrapRef} className="flex-1 min-w-0 flex flex-col overflow-hidden">
            <VirtualizedPageCanvas
              pdfDoc={pdfDoc}
              pageMeta={pageMeta}
              currentPage={currentPage}
              zoom={zoom}
              onChangeZoom={setZoom}
              onChangeCurrentPage={setCurrentPage}
              activeTab={activeTab}
              toolMode={toolMode}
              testFillMode={testFillMode}
              snapToGrid={snapToGrid}
              showDeskewGrid={showDeskewGrid}
              enhancements={pageEnhancements}
              overlays={overlays}
              formFields={formFields}
              selectedId={selectedId}
              editingTextId={editingTextId}
              cropFrame={cropFrame}
              cropPreset={cropPreset}
              searchMatches={searchMatches}
              activeMatchId={searchMatches[activeMatchIdx]?.id ?? null}
              onSelectOverlay={(id) => {
                setSelectedId(id);
                if (!id) setEditingTextId(null);
              }}
              onStartEditingText={setEditingTextId}
              onCreateOverlay={handleCreateOverlay}
              onUpdateOverlay={handleUpdateOverlay}
              onCreateFormField={handleCreateFormField}
              onUpdateFormField={handleUpdateFormField}
              onUpdateCropFrame={setCropFrame}
              onSnapshotBeforeMutate={pushUndoSnapshot}
              penColor={penColor}
              penWidth={penWidth}
              shapeStrokeColor={shapeStrokeColor}
              shapeFillColor={shapeFillColor}
              textColorHex={textColorHex}
              textFontSize={textFontSize}
              jumpRequestNonce={jumpRequestNonce}
            />
          </div>

          {/* RIGHT RAIL: Contextual Properties & Summary Inspector (Desktop) */}
          <aside className="hidden lg:block w-80 xl:w-[340px] shrink-0 bg-[var(--bg-surface)] border-l border-[var(--border-hairline)] overflow-hidden">
            <PdfEditorInspector
              activeTab={activeTab}
              currentPage={currentPage}
              totalPages={pageMeta.length}
              overlays={overlays}
              formFields={formFields}
              selectedId={selectedId}
              onSelectItem={(id, pageNum) => {
                setSelectedId(id);
                if (pageNum) {
                  setCurrentPage(pageNum);
                  setJumpRequestNonce((n) => n + 1);
                }
              }}
              onUpdateOverlay={handleUpdateOverlay}
              onDeleteOverlay={handleDeleteOverlay}
              onMoveOverlayLayer={handleMoveOverlayLayer}
              onUpdateFormField={handleUpdateFormField}
              onDeleteFormField={handleDeleteFormField}
              penColor={penColor}
              onChangePenColor={setPenColor}
              penWidth={penWidth}
              onChangePenWidth={setPenWidth}
              shapeStrokeColor={shapeStrokeColor}
              onChangeShapeStrokeColor={setShapeStrokeColor}
              shapeFillColor={shapeFillColor}
              onChangeShapeFillColor={setShapeFillColor}
              textColorHex={textColorHex}
              onChangeTextColorHex={setTextColorHex}
              textFontSize={textFontSize}
              onChangeTextFontSize={setTextFontSize}
              savedSignatures={savedSignatures}
              onPlaceSavedSignature={(sig) =>
                handlePlaceSignature(sig.imageDataUrl, sig.label, false)
              }
              onDeleteSavedSignature={(sigId) => {
                const next = savedSignatures.filter((s) => s.id !== sigId);
                setSavedSignatures(next);
                persistSavedSignatures(next);
              }}
              onPlaceBusinessStamp={handlePlaceBusinessStamp}
              cropPreset={cropPreset}
              onChangeCropPreset={handleChangeCropPreset}
              cropFrame={cropFrame}
              onApplyCrop={handleApplyCrop}
              marginConfig={marginConfig}
              onChangeMarginConfig={setMarginConfig}
              onApplyResizeMargins={handleApplyResizeMargins}
              headerFooterConfig={headerFooterConfig}
              onChangeHeaderFooterConfig={setHeaderFooterConfig}
              onApplyHeadersFootersBates={handleApplyHeadersFootersBates}
              watermarkConfig={watermarkConfig}
              onChangeWatermarkConfig={setWatermarkConfig}
              onApplyBatchWatermark={handleApplyBatchWatermark}
              currentEnhancement={currentEnhancement}
              onChangeEnhancement={(cfg) =>
                setPageEnhancements((prev) => ({ ...prev, [currentPage]: cfg }))
              }
              onApplyEnhancementToAll={() => {
                const all: Record<number, PageEnhancementConfig> = {};
                pageMeta.forEach((_, idx) => {
                  all[idx + 1] = { ...currentEnhancement };
                });
                setPageEnhancements(all);
                onNotify?.('info', 'Applied scan deskew & paper cleanup to all pages.');
              }}
              showDeskewGrid={showDeskewGrid}
              onToggleDeskewGrid={() => setShowDeskewGrid((g) => !g)}
              onLoadSampleForm={handleLoadSampleFormPdf}
              isBusy={isBusy}
            />
          </aside>

          {/* MOBILE SLIDE-UP INSPECTOR DRAWER */}
          {mobileInspectorOpen && (
            <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end">
              <div
                className="fixed inset-0 bg-[var(--bg-backdrop)] backdrop-blur-sm"
                onClick={() => setMobileInspectorOpen(false)}
              />
              <div className="relative z-10 max-h-[78vh] rounded-t-[20px] bg-[var(--bg-surface)] border-t border-[var(--border-strong)] flex flex-col overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-hairline)]">
                  <span className="text-xs font-semibold text-[var(--accent-primary)]">
                    Properties &amp; Batch Studio
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileInspectorOpen(false)}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    aria-label="Close inspector drawer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto">
                  <PdfEditorInspector
                    activeTab={activeTab}
                    currentPage={currentPage}
                    totalPages={pageMeta.length}
                    overlays={overlays}
                    formFields={formFields}
                    selectedId={selectedId}
                    onSelectItem={(id, pageNum) => {
                      setSelectedId(id);
                      if (pageNum) {
                        setCurrentPage(pageNum);
                        setJumpRequestNonce((n) => n + 1);
                      }
                    }}
                    onUpdateOverlay={handleUpdateOverlay}
                    onDeleteOverlay={handleDeleteOverlay}
                    onMoveOverlayLayer={handleMoveOverlayLayer}
                    onUpdateFormField={handleUpdateFormField}
                    onDeleteFormField={handleDeleteFormField}
                    penColor={penColor}
                    onChangePenColor={setPenColor}
                    penWidth={penWidth}
                    onChangePenWidth={setPenWidth}
                    shapeStrokeColor={shapeStrokeColor}
                    onChangeShapeStrokeColor={setShapeStrokeColor}
                    shapeFillColor={shapeFillColor}
                    onChangeShapeFillColor={setShapeFillColor}
                    textColorHex={textColorHex}
                    onChangeTextColorHex={setTextColorHex}
                    textFontSize={textFontSize}
                    onChangeTextFontSize={setTextFontSize}
                    savedSignatures={savedSignatures}
                    onPlaceSavedSignature={(sig) => {
                      handlePlaceSignature(sig.imageDataUrl, sig.label, false);
                      setMobileInspectorOpen(false);
                    }}
                    onDeleteSavedSignature={(sigId) => {
                      const next = savedSignatures.filter((s) => s.id !== sigId);
                      setSavedSignatures(next);
                      persistSavedSignatures(next);
                    }}
                    onPlaceBusinessStamp={(p) => {
                      handlePlaceBusinessStamp(p);
                      setMobileInspectorOpen(false);
                    }}
                    cropPreset={cropPreset}
                    onChangeCropPreset={handleChangeCropPreset}
                    cropFrame={cropFrame}
                    onApplyCrop={handleApplyCrop}
                    marginConfig={marginConfig}
                    onChangeMarginConfig={setMarginConfig}
                    onApplyResizeMargins={handleApplyResizeMargins}
                    headerFooterConfig={headerFooterConfig}
                    onChangeHeaderFooterConfig={setHeaderFooterConfig}
                    onApplyHeadersFootersBates={handleApplyHeadersFootersBates}
                    watermarkConfig={watermarkConfig}
                    onChangeWatermarkConfig={setWatermarkConfig}
                    onApplyBatchWatermark={handleApplyBatchWatermark}
                    currentEnhancement={currentEnhancement}
                    onChangeEnhancement={(cfg) =>
                      setPageEnhancements((prev) => ({ ...prev, [currentPage]: cfg }))
                    }
                    onApplyEnhancementToAll={() => {
                      const all: Record<number, PageEnhancementConfig> = {};
                      pageMeta.forEach((_, idx) => {
                        all[idx + 1] = { ...currentEnhancement };
                      });
                      setPageEnhancements(all);
                      onNotify?.('info', 'Applied enhancements to all pages.');
                    }}
                    showDeskewGrid={showDeskewGrid}
                    onToggleDeskewGrid={() => setShowDeskewGrid((g) => !g)}
                    onLoadSampleForm={() => {
                      handleLoadSampleFormPdf();
                      setMobileInspectorOpen(false);
                    }}
                    isBusy={isBusy}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* E-Signature & QR Code Modals */}
      <SignatureModal
        open={showSigModal}
        onClose={() => setShowSigModal(false)}
        onPlaceSignature={handlePlaceSignature}
        savedSignatures={savedSignatures}
      />
      <QrGeneratorModal
        open={showQrModal}
        onClose={() => setShowQrModal(false)}
        onPlaceQr={(dataUrl) => handlePlaceQr(dataUrl)}
      />
    </div>
  );
};
