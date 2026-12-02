import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  RotateCw,
  X as XIcon,
} from 'lucide-react';
import type {
  CropFrameRatio,
  CropPresetId,
  EditorTabId,
  EditorToolMode,
  ExtractedPdfTextBlock,
  NativeTextEditOverlay,
  PageAspectMeta,
  PageEnhancementConfig,
  PenStrokeOverlay,
  RichTextBoxOverlay,
  ShapeOverlay,
  StudioFormField,
  StudioOverlay,
} from '../../types/pdfEditor';
import {
  extractPageTextBlocks,
  sampleCanvasBackgroundColor,
  uid,
} from '../../utils/pdfEditorEngine';
import { FloatingAiRewriteBar } from './FloatingAiRewriteBar';

export interface SearchHighlightMatch {
  id: string;
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
  sourceKind: 'native' | 'overlay';
  targetId: string;
  text: string;
}

interface PageCanvasItemProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy | null;
  pageNumber: number;
  aspect: PageAspectMeta;
  zoom: number;
  isCurrent: boolean;
  isWithinWindow: boolean;
  scrollRoot: HTMLElement | null;
  activeTab: EditorTabId;
  toolMode: EditorToolMode;
  testFillMode: boolean;
  snapToGrid: boolean;
  isCoarsePointer: boolean;
  showDeskewGrid: boolean;
  enhancement?: PageEnhancementConfig;
  overlays: StudioOverlay[];
  formFields: StudioFormField[];
  selectedId: string | null;
  editingTextId: string | null;
  cropFrame: CropFrameRatio;
  cropPreset: CropPresetId;
  searchMatches: SearchHighlightMatch[];
  activeMatchId: string | null;
  onPageVisible: (pageNum: number) => void;
  onSelectOverlay: (id: string | null) => void;
  onStartEditingText: (id: string | null) => void;
  onCreateOverlay: (overlay: StudioOverlay, editTextImmediately?: boolean) => void;
  onUpdateOverlay: (
    id: string,
    updater: (prev: StudioOverlay) => StudioOverlay,
    pushHistory?: boolean
  ) => void;
  onCreateFormField: (field: StudioFormField) => void;
  onUpdateFormField: (
    id: string,
    updater: (prev: StudioFormField) => StudioFormField,
    pushHistory?: boolean
  ) => void;
  onUpdateCropFrame: (frame: CropFrameRatio) => void;
  onSnapshotBeforeMutate: (label: string) => void;
  penColor: string;
  penWidth: number;
  shapeStrokeColor: string;
  shapeFillColor: string;
  textColorHex: string;
  textFontSize: number;
}

const LazyEditorPage: React.FC<PageCanvasItemProps> = ({
  pdfDoc,
  pageNumber,
  aspect,
  zoom,
  isCurrent,
  isWithinWindow,
  scrollRoot,
  activeTab,
  toolMode,
  testFillMode,
  snapToGrid,
  isCoarsePointer,
  showDeskewGrid,
  enhancement,
  overlays,
  formFields,
  selectedId,
  editingTextId,
  cropFrame,
  cropPreset,
  searchMatches,
  activeMatchId,
  onPageVisible,
  onSelectOverlay,
  onStartEditingText,
  onCreateOverlay,
  onUpdateOverlay,
  onCreateFormField,
  onUpdateFormField,
  onUpdateCropFrame,
  onSnapshotBeforeMutate,
  penColor,
  penWidth,
  shapeStrokeColor,
  shapeFillColor,
  textColorHex,
  textFontSize,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const [isNearViewport, setIsNearViewport] = useState(pageNumber <= 2);
  const [rendered, setRendered] = useState(false);
  const [nativeBlocks, setNativeBlocks] = useState<ExtractedPdfTextBlock[]>([]);
  const [hoveredBlockId, setHoveredBlockId] = useState<string | null>(null);
  const [expandedStickyIds, setExpandedStickyIds] = useState<Record<string, boolean>>({});
  const [snapGuides, setSnapGuides] = useState<{ v?: number; h?: number }>({});

  useEffect(() => {
    if (!selectedId) return;
    const target = overlays.find(
      (o) =>
        o.id === selectedId &&
        o.pageNumber === pageNumber &&
        o.kind === 'richtext' &&
        o.variant === 'sticky'
    );
    if (target) {
      setExpandedStickyIds((prev) => ({ ...prev, [target.id]: true }));
    }
  }, [selectedId, overlays, pageNumber]);

  // Draft shapes / pen strokes / drag / resize / rotate / crop handles
  const [draftBox, setDraftBox] = useState<{
    sx: number;
    sy: number;
    cx: number;
    cy: number;
  } | null>(null);
  const [draftPen, setDraftPen] = useState<Array<{ x: number; y: number }> | null>(null);
  const dragStateRef = useRef<{
    targetKind: 'overlay' | 'form' | 'crop-move' | 'crop-handle' | 'resize' | 'rotate';
    id: string;
    handle?: string;
    offsetX: number;
    offsetY: number;
    startX: number;
    startY: number;
    origRect: { x: number; y: number; w: number; h: number };
    mutated: boolean;
  } | null>(null);

  // IntersectionObserver with 400px buffer
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsNearViewport(entry.isIntersecting);
        if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
          onPageVisible(pageNumber);
        }
      },
      { root: scrollRoot, rootMargin: '400px 0px', threshold: [0, 0.35, 0.7] }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [scrollRoot, pageNumber, onPageVisible]);

  // Extract native PDF text blocks when near viewport (only needed for Text tab or Search)
  useEffect(() => {
    if (!pdfDoc || (!isNearViewport && !isWithinWindow)) return;
    let cancelled = false;
    extractPageTextBlocks(pdfDoc, pageNumber)
      .then((blocks) => {
        if (!cancelled) setNativeBlocks(blocks);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber, isNearViewport, isWithinWindow]);

  // Render PDF canvas when entering viewport buffer, cancel + free canvas outside 10-page sliding window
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

    async function render() {
      if (!pdfDoc || !canvas) return;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssVp = page.getViewport({ scale: zoom });
      const renderVp = page.getViewport({ scale: zoom * dpr });

      canvas.width = Math.max(1, Math.floor(renderVp.width));
      canvas.height = Math.max(1, Math.floor(renderVp.height));
      canvas.style.width = `${Math.floor(cssVp.width)}px`;
      canvas.style.height = `${Math.floor(cssVp.height)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const task = page.render({ canvasContext: ctx, viewport: renderVp, canvas });
      renderTaskRef.current = task;
      await task.promise;
      if (!cancelled) setRendered(true);
    }

    render().catch(() => {});
    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [pdfDoc, pageNumber, zoom, isNearViewport, isWithinWindow]);

  const cssWidth = Math.max(120, Math.floor(aspect.width * zoom));
  const cssHeight = Math.max(120, Math.floor(aspect.height * zoom));

  const getRel = useCallback((clientX: number, clientY: number) => {
    const rect = layerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  }, []);

  const applySnap = useCallback(
    (x: number, y: number, w: number, h: number) => {
      if (!snapToGrid) {
        setSnapGuides({});
        return { x, y };
      }
      const step = 0.02;
      let sx = Math.round(x / step) * step;
      let sy = Math.round(y / step) * step;
      const guides: { v?: number; h?: number } = {};

      const centerX = x + w / 2;
      const centerY = y + h / 2;
      if (Math.abs(centerX - 0.5) < 0.015) {
        sx = 0.5 - w / 2;
        guides.v = 0.5;
      }
      if (Math.abs(centerY - 0.5) < 0.015) {
        sy = 0.5 - h / 2;
        guides.h = 0.5;
      }
      setSnapGuides(guides);
      return {
        x: Math.max(0, Math.min(1 - w, sx)),
        y: Math.max(0, Math.min(1 - h, sy)),
      };
    },
    [snapToGrid]
  );

  const handleClickNativeBlock = (blk: ExtractedPdfTextBlock) => {
    // Check if already patched
    const existing = overlays.find(
      (o) =>
        o.kind === 'native-text-edit' &&
        o.pageNumber === pageNumber &&
        o.sourceBlockId === blk.id
    );
    if (existing) {
      onSelectOverlay(existing.id);
      onStartEditingText(existing.id);
      return;
    }

    const maskColor = sampleCanvasBackgroundColor(
      canvasRef.current,
      blk.xRatio,
      blk.yRatio,
      blk.wRatio,
      blk.hRatio
    );
    const patch: NativeTextEditOverlay = {
      id: uid('nt'),
      kind: 'native-text-edit',
      sourceBlockId: blk.id,
      pageNumber,
      xRatio: blk.xRatio,
      yRatio: blk.yRatio,
      wRatio: Math.max(blk.wRatio, 0.14),
      hRatio: Math.max(blk.hRatio, 0.032),
      originalText: blk.str,
      text: blk.str,
      fontFamily: blk.fontFamily,
      fontSize: blk.fontSizePt,
      bold: blk.bold,
      italic: blk.italic,
      align: 'left',
      color: '#0f172a',
      maskColor,
      rotation: 0,
    };
    onCreateOverlay(patch, true);
  };

  const handleLayerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== layerRef.current) return;
    const pt = getRel(e.clientX, e.clientY);

    if (toolMode === 'pen' || toolMode === 'highlighter') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftPen([pt]);
      return;
    }

    if (
      toolMode === 'rect' ||
      toolMode === 'circle' ||
      toolMode === 'line' ||
      toolMode === 'arrow' ||
      toolMode === 'underline' ||
      toolMode === 'strikethrough' ||
      toolMode === 'whiteout' ||
      toolMode === 'redact'
    ) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftBox({ sx: pt.x, sy: pt.y, cx: pt.x, cy: pt.y });
      return;
    }

    if (toolMode === 'textbox' || toolMode === 'sticky-note' || toolMode === 'callout') {
      const variant =
        toolMode === 'sticky-note'
          ? 'sticky'
          : toolMode === 'callout'
            ? 'callout'
            : 'plain';
      const box: RichTextBoxOverlay = {
        id: uid('txt'),
        kind: 'richtext',
        variant,
        pageNumber,
        xRatio: Math.min(0.68, pt.x),
        yRatio: Math.min(0.86, pt.y),
        wRatio: variant === 'plain' ? 0.28 : 0.3,
        hRatio: variant === 'plain' ? 0.065 : 0.11,
        text:
          variant === 'sticky'
            ? 'Sticky note comment...'
            : variant === 'callout'
              ? 'Important callout note'
              : 'Double-click or edit text',
        fontFamily: 'Helvetica',
        fontSize: textFontSize,
        bold: variant === 'callout',
        italic: false,
        align: 'left',
        color: variant === 'sticky' ? '#422006' : textColorHex,
        bgColor:
          variant === 'sticky'
            ? '#fef08a'
            : variant === 'callout'
              ? '#f5f3ff'
              : 'transparent',
        borderColor:
          variant === 'sticky'
            ? '#eab308'
            : variant === 'callout'
              ? '#8b5cf6'
              : '#8b5cf6',
        opacity: 1,
        rotation: 0,
      };
      onCreateOverlay(box, true);
      return;
    }

    if (toolMode === 'checkmark' || toolMode === 'cross') {
      const shape: ShapeOverlay = {
        id: uid('shp'),
        kind: 'shape',
        shapeType: toolMode,
        pageNumber,
        xRatio: Math.min(0.92, pt.x),
        yRatio: Math.min(0.92, pt.y),
        wRatio: 0.045,
        hRatio: 0.045,
        strokeColor: toolMode === 'checkmark' ? '#10b981' : '#ef4444',
        fillColor: 'transparent',
        strokeWidth: 3,
        opacity: 1,
        rotation: 0,
      };
      onCreateOverlay(shape);
      return;
    }

    if (
      toolMode === 'form-text' ||
      toolMode === 'form-checkbox' ||
      toolMode === 'form-radio' ||
      toolMode === 'form-dropdown'
    ) {
      const fieldType =
        toolMode === 'form-checkbox'
          ? 'checkbox'
          : toolMode === 'form-radio'
            ? 'radio'
            : toolMode === 'form-dropdown'
              ? 'dropdown'
              : 'text';
      const fCount = formFields.length + 1;
      const newField: StudioFormField = {
        id: uid('fld'),
        name: `${fieldType}_${fCount}`,
        pageNumber,
        fieldType,
        xRatio: Math.min(0.75, pt.x),
        yRatio: Math.min(0.9, pt.y),
        wRatio: fieldType === 'checkbox' || fieldType === 'radio' ? 0.036 : 0.24,
        hRatio: fieldType === 'checkbox' || fieldType === 'radio' ? 0.032 : 0.042,
        value: fieldType === 'checkbox' ? false : fieldType === 'dropdown' ? 'Option 1' : '',
        multiline: false,
        maxLength: 0,
        required: false,
        options:
          fieldType === 'dropdown'
            ? ['Option 1', 'Option 2', 'Option 3']
            : fieldType === 'radio'
              ? [`Choice_${fCount}`]
              : [],
        groupName: fieldType === 'radio' ? 'radio_group_1' : `field_${fCount}`,
        isExisting: false,
        hasPageBox: true,
      };
      onCreateFormField(newField);
      return;
    }

    onSelectOverlay(null);
    onStartEditingText(null);
  };

  const handleLayerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = getRel(e.clientX, e.clientY);

    if (draftPen) {
      setDraftPen((prev) => {
        if (!prev) return [pt];
        const last = prev[prev.length - 1];
        if (Math.hypot(pt.x - last.x, pt.y - last.y) < 0.003) return prev;
        return [...prev, pt];
      });
      return;
    }

    if (draftBox) {
      setDraftBox((d) => (d ? { ...d, cx: pt.x, cy: pt.y } : null));
      return;
    }

    const ds = dragStateRef.current;
    if (!ds) return;

    if (!ds.mutated) {
      onSnapshotBeforeMutate('Move or resize element');
      ds.mutated = true;
    }

    if (ds.targetKind === 'overlay') {
      const snapped = applySnap(
        Math.max(0, Math.min(0.96, pt.x - ds.offsetX)),
        Math.max(0, Math.min(0.96, pt.y - ds.offsetY)),
        ds.origRect.w,
        ds.origRect.h
      );
      onUpdateOverlay(
        ds.id,
        (o) => {
          if (o.kind === 'pen') return o;
          return { ...o, xRatio: snapped.x, yRatio: snapped.y };
        },
        false
      );
    } else if (ds.targetKind === 'resize') {
      const dx = pt.x - ds.startX;
      const dy = pt.y - ds.startY;
      onUpdateOverlay(
        ds.id,
        (o) => {
          if (o.kind === 'pen') return o;
          return {
            ...o,
            wRatio: Math.max(0.03, Math.min(0.95 - ds.origRect.x, ds.origRect.w + dx)),
            hRatio: Math.max(0.02, Math.min(0.95 - ds.origRect.y, ds.origRect.h + dy)),
          };
        },
        false
      );
    } else if (ds.targetKind === 'rotate') {
      const cx = ds.origRect.x + ds.origRect.w / 2;
      const cy = ds.origRect.y + ds.origRect.h / 2;
      const angleRad = Math.atan2(pt.y - cy, pt.x - cx);
      const deg = Math.round(((angleRad * 180) / Math.PI + 90) / 5) * 5;
      onUpdateOverlay(
        ds.id,
        (o) => {
          if (o.kind === 'pen' || o.kind === 'native-text-edit') return o;
          return { ...o, rotation: ((deg % 360) + 360) % 360 };
        },
        false
      );
    } else if (ds.targetKind === 'form') {
      if (ds.handle === 'resize') {
        const dx = pt.x - ds.startX;
        const dy = pt.y - ds.startY;
        onUpdateFormField(
          ds.id,
          (f) => ({
            ...f,
            wRatio: Math.max(0.025, Math.min(0.95 - ds.origRect.x, ds.origRect.w + dx)),
            hRatio: Math.max(0.02, Math.min(0.6, ds.origRect.h + dy)),
          }),
          false
        );
      } else {
        const snapped = applySnap(
          Math.max(0, Math.min(0.95, pt.x - ds.offsetX)),
          Math.max(0, Math.min(0.95, pt.y - ds.offsetY)),
          ds.origRect.w,
          ds.origRect.h
        );
        onUpdateFormField(
          ds.id,
          (f) => ({ ...f, xRatio: snapped.x, yRatio: snapped.y }),
          false
        );
      }
    } else if (ds.targetKind === 'crop-move') {
      const nx = Math.max(0, Math.min(1 - ds.origRect.w, pt.x - ds.offsetX));
      const ny = Math.max(0, Math.min(1 - ds.origRect.h, pt.y - ds.offsetY));
      onUpdateCropFrame({
        xRatio: nx,
        yRatio: ny,
        wRatio: ds.origRect.w,
        hRatio: ds.origRect.h,
      });
    } else if (ds.targetKind === 'crop-handle') {
      const dx = pt.x - ds.startX;
      const dy = pt.y - ds.startY;
      let { x, y, w, h } = ds.origRect;
      const handle = ds.handle || 'br';
      if (handle.includes('r')) w = Math.max(0.1, Math.min(1 - x, w + dx));
      if (handle.includes('b')) h = Math.max(0.1, Math.min(1 - y, h + dy));
      if (handle.includes('l')) {
        const nextX = Math.max(0, Math.min(x + w - 0.1, x + dx));
        w = w + (x - nextX);
        x = nextX;
      }
      if (handle.includes('t')) {
        const nextY = Math.max(0, Math.min(y + h - 0.1, y + dy));
        h = h + (y - nextY);
        y = nextY;
      }

      // Enforce aspect ratio lock when preset !== 'freeform'
      if (cropPreset !== 'freeform') {
        const pageRatio = aspect.width / Math.max(1, aspect.height);
        const targetRatio =
          cropPreset === 'a4'
            ? 595.28 / 841.89
            : cropPreset === 'letter'
              ? 612 / 792
              : cropPreset === '16:9'
                ? 16 / 9
                : 1;
        // wRatio * width / (hRatio * height) = targetRatio => hRatio = wRatio * pageRatio / targetRatio
        const lockedH = (w * pageRatio) / targetRatio;
        if (y + lockedH <= 1) {
          h = Math.max(0.1, lockedH);
        } else {
          h = Math.max(0.1, 1 - y);
          w = Math.max(0.1, (h * targetRatio) / pageRatio);
        }
      }

      onUpdateCropFrame({ xRatio: x, yRatio: y, wRatio: w, hRatio: h });
    }
  };

  const handleLayerPointerUp = () => {
    setSnapGuides({});
    if (draftPen && draftPen.length > 1) {
      const stroke: PenStrokeOverlay = {
        id: uid('pen'),
        kind: 'pen',
        mode: toolMode === 'highlighter' ? 'highlighter' : 'pen',
        pageNumber,
        points: draftPen,
        color: penColor,
        strokeWidth: toolMode === 'highlighter' ? Math.max(12, penWidth * 4) : penWidth,
        opacity: toolMode === 'highlighter' ? 0.36 : 1,
      };
      onCreateOverlay(stroke);
    }
    setDraftPen(null);

    if (draftBox) {
      const x = Math.min(draftBox.sx, draftBox.cx);
      const y = Math.min(draftBox.sy, draftBox.cy);
      const w = Math.abs(draftBox.cx - draftBox.sx);
      const h = Math.abs(draftBox.cy - draftBox.sy);
      if (w > 0.02 || h > 0.015) {
        const shape: ShapeOverlay = {
          id: uid('shp'),
          kind: 'shape',
          shapeType:
            toolMode === 'circle'
              ? 'circle'
              : toolMode === 'line'
                ? 'line'
                : toolMode === 'arrow'
                  ? 'arrow'
                  : toolMode === 'underline'
                    ? 'underline'
                    : toolMode === 'strikethrough'
                      ? 'strikethrough'
                      : toolMode === 'whiteout'
                        ? 'whiteout'
                        : toolMode === 'redact'
                          ? 'redact'
                          : 'rect',
          pageNumber,
          xRatio: x,
          yRatio: y,
          wRatio: Math.max(0.04, w),
          hRatio: Math.max(
            toolMode === 'line' ||
              toolMode === 'arrow' ||
              toolMode === 'underline' ||
              toolMode === 'strikethrough'
              ? 0.025
              : 0.025,
            h
          ),
          strokeColor:
            toolMode === 'whiteout'
              ? '#ffffff'
              : toolMode === 'redact'
                ? '#000000'
                : shapeStrokeColor,
          fillColor:
            toolMode === 'whiteout'
              ? '#ffffff'
              : toolMode === 'redact'
                ? '#000000'
                : shapeFillColor,
          strokeWidth: 2.5,
          opacity: 1,
          rotation: 0,
        };
        onCreateOverlay(shape);
      }
      setDraftBox(null);
    }

    dragStateRef.current = null;
  };

  const pageOverlays = useMemo(
    () => overlays.filter((o) => o.pageNumber === pageNumber),
    [overlays, pageNumber]
  );
  const pageForms = useMemo(
    () => formFields.filter((f) => f.pageNumber === pageNumber && f.hasPageBox !== false),
    [formFields, pageNumber]
  );
  const pageMatches = useMemo(
    () => searchMatches.filter((m) => m.pageNumber === pageNumber),
    [searchMatches, pageNumber]
  );

  // Exclude native blocks already replaced by an active patch
  const patchedSourceIds = useMemo(() => {
    const set = new Set<string>();
    for (const o of pageOverlays) {
      if (o.kind === 'native-text-edit') set.add(o.sourceBlockId);
    }
    return set;
  }, [pageOverlays]);

  const handleSizeCls = isCoarsePointer
    ? 'w-7 h-7 -bottom-3.5 -right-3.5 ring-2 ring-[var(--accent-primary)]/70 shadow-[0_0_12px_var(--accent-border)]'
    : 'w-3.5 h-3.5 -bottom-1.5 -right-1.5';

  const rotateHandleCls = isCoarsePointer
    ? 'w-7 h-7 -top-8 left-1/2 -translate-x-1/2 ring-2 ring-[var(--accent-secondary)]/70'
    : 'w-5 h-5 -top-6 left-1/2 -translate-x-1/2';

  const canvasFilterStyle = useMemo(() => {
    if (!enhancement) return undefined;
    const b = 100 + (enhancement.brightness || 0);
    const c = 100 + (enhancement.contrast || 0);
    const parts = [`brightness(${b}%)`, `contrast(${c}%)`];
    if (enhancement.bwCleanup) parts.push('grayscale(100%) contrast(135%)');
    return {
      filter: parts.join(' '),
      transform: enhancement.skewAngle ? `rotate(${enhancement.skewAngle}deg)` : undefined,
    };
  }, [enhancement]);

  const showNativeHotspots =
    activeTab === 'text' &&
    (toolMode === 'select' || toolMode === 'edit-native-text') &&
    !testFillMode;

  return (
    <div
      ref={wrapperRef}
      data-page-number={pageNumber}
      className="flex flex-col items-center gap-2 shrink-0"
    >
      <div
        style={{ width: `${cssWidth}px`, height: `${cssHeight}px` }}
        className={`relative rounded-sm shadow-2xl bg-white select-none transition-shadow ${
          isCurrent ? 'ring-2 ring-[var(--accent-primary)]' : 'ring-1 ring-[var(--border-strong)]'
        }`}
      >
        <div
          className="w-full h-full overflow-hidden rounded-sm relative"
          style={canvasFilterStyle}
        >
          <canvas
            ref={canvasRef}
            className={`block bg-white transition-opacity duration-150 ${
              rendered ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {!rendered && (
            <div className="absolute inset-0 bg-[var(--bg-elevated)] flex flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
              <div className="w-8 h-8 rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent-primary)] animate-spin" />
              <span className="text-xs font-mono tabular-nums">
                Page {pageNumber}
              </span>
            </div>
          )}
        </div>

        {/* Deskew Alignment Grid Overlay */}
        {showDeskewGrid && isCurrent && (
          <div
            className="pointer-events-none absolute inset-0 z-10"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(139,92,246,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(139,92,246,0.22) 1px, transparent 1px)',
              backgroundSize: '36px 36px',
            }}
          />
        )}

        {/* Interactive Overlay Layer */}
        <div
          ref={layerRef}
          onPointerDown={handleLayerPointerDown}
          onPointerMove={handleLayerPointerMove}
          onPointerUp={handleLayerPointerUp}
          className={`absolute inset-0 z-20 ${
            toolMode !== 'select' && toolMode !== 'edit-native-text'
              ? 'cursor-crosshair'
              : 'cursor-default'
          }`}
        >
          {/* Snap-to-grid visual guides */}
          {snapGuides.v !== undefined && (
            <div
              style={{ left: `${snapGuides.v * 100}%` }}
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-border)]"
            />
          )}
          {snapGuides.h !== undefined && (
            <div
              style={{ top: `${snapGuides.h * 100}%` }}
              className="pointer-events-none absolute left-0 right-0 h-px bg-[var(--accent-primary)] shadow-[0_0_8px_var(--accent-border)]"
            />
          )}

          {/* Smart Find & Replace Match Highlights */}
          {pageMatches.map((m) => {
            const isActiveMatch = m.id === activeMatchId;
            return (
              <div
                key={m.id}
                style={{
                  left: `${m.xRatio * 100}%`,
                  top: `${m.yRatio * 100}%`,
                  width: `${m.wRatio * 100}%`,
                  height: `${m.hRatio * 100}%`,
                }}
                className={`pointer-events-none absolute rounded-xs ${
                  isActiveMatch
                    ? 'bg-violet-500/35 ring-2 ring-violet-500 shadow-[0_0_12px_rgba(139,92,246,0.65)]'
                    : 'bg-amber-300/35 ring-1 ring-amber-400/80'
                }`}
              />
            );
          })}

          {/* Clickable Extracted Native PDF Text Hotspots */}
          {showNativeHotspots &&
            nativeBlocks
              .filter((blk) => !patchedSourceIds.has(blk.id))
              .map((blk) => (
                <div
                  key={blk.id}
                  onMouseEnter={() => setHoveredBlockId(blk.id)}
                  onMouseLeave={() =>
                    setHoveredBlockId((prev) => (prev === blk.id ? null : prev))
                  }
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    handleClickNativeBlock(blk);
                  }}
                  style={{
                    left: `${blk.xRatio * 100}%`,
                    top: `${blk.yRatio * 100}%`,
                    width: `${blk.wRatio * 100}%`,
                    height: `${blk.hRatio * 100}%`,
                  }}
                  title="Click to edit PDF text inline"
                  className={`absolute cursor-text rounded-xs transition-colors ${
                    hoveredBlockId === blk.id || toolMode === 'edit-native-text'
                      ? 'border border-dashed border-[var(--accent-primary)]/75 bg-[var(--accent-soft)]'
                      : 'border border-transparent hover:border-[var(--accent-primary)]/50'
                  }`}
                />
              ))}

          {/* Pen / Highlighter Vector SVG Layer */}
          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full"
          >
            {pageOverlays
              .filter((o): o is PenStrokeOverlay => o.kind === 'pen')
              .map((stroke) => {
                const pts = stroke.points
                  .map((p) => `${(p.x * 1000).toFixed(1)},${(p.y * 1000).toFixed(1)}`)
                  .join(' ');
                const isStrokeSelected = stroke.id === selectedId;
                return (
                  <g key={stroke.id}>
                    {isStrokeSelected && (
                      <polyline
                        points={pts}
                        fill="none"
                        stroke="#8b5cf6"
                        strokeWidth={stroke.strokeWidth * 1.4 + 8}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeOpacity={0.5}
                      />
                    )}
                    <polyline
                      points={pts}
                      fill="none"
                      stroke={stroke.color}
                      strokeWidth={stroke.strokeWidth * 1.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity={stroke.opacity}
                    />
                    <polyline
                      points={pts}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={Math.max(18, stroke.strokeWidth * 2)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectOverlay(stroke.id);
                      }}
                    />
                  </g>
                );
              })}
            {draftPen && draftPen.length > 1 && (
              <polyline
                points={draftPen
                  .map((p) => `${(p.x * 1000).toFixed(1)},${(p.y * 1000).toFixed(1)}`)
                  .join(' ')}
                fill="none"
                stroke={penColor}
                strokeWidth={(toolMode === 'highlighter' ? Math.max(12, penWidth * 4) : penWidth) * 1.4}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={toolMode === 'highlighter' ? 0.36 : 1}
              />
            )}
          </svg>

          {/* Draft Shape Preview */}
          {draftBox && (
            <div
              style={{
                left: `${Math.min(draftBox.sx, draftBox.cx) * 100}%`,
                top: `${Math.min(draftBox.sy, draftBox.cy) * 100}%`,
                width: `${Math.abs(draftBox.cx - draftBox.sx) * 100}%`,
                height: `${Math.abs(draftBox.cy - draftBox.sy) * 100}%`,
                borderColor:
                  toolMode === 'whiteout'
                    ? '#94a3b8'
                    : toolMode === 'redact'
                      ? '#f43f5e'
                      : shapeStrokeColor,
                backgroundColor:
                  toolMode === 'whiteout'
                    ? '#ffffff'
                    : toolMode === 'redact'
                      ? '#000000'
                      : shapeFillColor !== 'transparent'
                        ? shapeFillColor
                        : 'transparent',
              }}
              className={`pointer-events-none absolute border-2 ${
                toolMode === 'circle' ? 'rounded-full' : 'rounded-xs'
              }`}
            />
          )}

          {/* Overlays: Native Text Edits, Rich Text, Media/QR, Shapes, Stamps */}
          {pageOverlays.map((item) => {
            if (item.kind === 'pen') return null;
            const isSelected = item.id === selectedId;
            const isEditing = item.id === editingTextId;

            if (item.kind === 'native-text-edit' || item.kind === 'richtext') {
              const isNative = item.kind === 'native-text-edit';
              const isStickyCollapsed =
                !isNative &&
                item.variant === 'sticky' &&
                !(expandedStickyIds[item.id] ?? true);
              const bg = isNative ? item.maskColor : item.bgColor;
              const borderCol = isNative ? 'transparent' : item.borderColor;
              const cssFontFamily =
                item.fontFamily === 'Times'
                  ? 'Georgia, "Times New Roman", serif'
                  : item.fontFamily === 'Courier'
                    ? '"JetBrains Mono", monospace'
                    : '"Plus Jakarta Sans", sans-serif';

              return (
                <div
                  key={item.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectOverlay(item.id);
                    if (isEditing) return;
                    const pt = getRel(e.clientX, e.clientY);
                    dragStateRef.current = {
                      targetKind: 'overlay',
                      id: item.id,
                      offsetX: pt.x - item.xRatio,
                      offsetY: pt.y - item.yRatio,
                      startX: pt.x,
                      startY: pt.y,
                      origRect: {
                        x: item.xRatio,
                        y: item.yRatio,
                        w: item.wRatio,
                        h: item.hRatio,
                      },
                      mutated: false,
                    };
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectOverlay(item.id);
                    onStartEditingText(item.id);
                  }}
                  style={{
                    left: `${item.xRatio * 100}%`,
                    top: `${item.yRatio * 100}%`,
                    width: isStickyCollapsed ? undefined : `${item.wRatio * 100}%`,
                    minHeight: isStickyCollapsed ? undefined : `${item.hRatio * 100}%`,
                    backgroundColor:
                      isStickyCollapsed || bg === 'transparent' ? undefined : bg,
                    borderColor:
                      !isStickyCollapsed && !isNative && item.variant !== 'plain'
                        ? borderCol
                        : undefined,
                    opacity: isNative || isStickyCollapsed ? 1 : item.opacity,
                    transform:
                      !isNative && !isStickyCollapsed && item.rotation
                        ? `rotate(${item.rotation}deg)`
                        : undefined,
                  }}
                  className={`absolute ${
                    isStickyCollapsed
                      ? 'rounded-full'
                      : !isNative && item.variant === 'callout'
                        ? 'rounded-xs border-2 p-1.5 shadow-sm'
                        : !isNative && item.variant === 'sticky'
                          ? 'rounded-xs border p-1.5 shadow-md'
                          : 'rounded-xs px-1 py-0.5'
                  } ${
                    isSelected
                      ? isStickyCollapsed
                        ? 'z-30'
                        : 'ring-2 ring-[var(--accent-primary)] z-30'
                      : isStickyCollapsed
                        ? ''
                        : 'hover:ring-1 hover:ring-[var(--accent-primary)]/60'
                  } ${isEditing ? 'cursor-text' : 'cursor-move'}`}
                >
                  {isStickyCollapsed && (
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectOverlay(item.id);
                        setExpandedStickyIds((prev) => ({
                          ...prev,
                          [item.id]: true,
                        }));
                      }}
                      title={item.text}
                      className={`w-7 h-7 rounded-full bg-amber-400 text-slate-950 border-2 shadow-lg flex items-center justify-center hover:scale-110 transition-transform ${
                        isSelected ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/60' : 'border-slate-900'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {!isNative &&
                    item.variant === 'sticky' &&
                    (expandedStickyIds[item.id] ?? true) && (
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectOverlay(item.id);
                          setExpandedStickyIds((prev) => ({
                            ...prev,
                            [item.id]: false,
                          }));
                        }}
                        title="Collapse sticky note into pin"
                        className="absolute -top-3 -left-3 w-6 h-6 rounded-full bg-amber-400 text-slate-950 border-2 border-slate-950 shadow-md flex items-center justify-center hover:scale-110 transition-transform"
                      >
                        <MessageSquare className="w-3 h-3" />
                      </button>
                    )}
                  {!isStickyCollapsed && (
                    <>
                      {/* Floating Contextual AI Magic Rewrite Toolbar when selected or editing */}
                      {(isSelected || isEditing) && (
                        <FloatingAiRewriteBar
                          text={item.text}
                          fontSize={item.fontSize}
                          fontFamily={item.fontFamily}
                          boxWidthPt={item.wRatio * aspect.width}
                          boxHeightPt={item.hRatio * aspect.height}
                          topRatio={item.yRatio}
                          leftRatio={item.xRatio}
                          onApplyRewrite={(newText, newFontSize) => {
                            onSnapshotBeforeMutate('AI Rewrite text');
                            onUpdateOverlay(
                              item.id,
                              (prev) => {
                                if (
                                  prev.kind !== 'native-text-edit' &&
                                  prev.kind !== 'richtext'
                                ) {
                                  return prev;
                                }
                                return {
                                  ...prev,
                                  text: newText,
                                  fontSize: newFontSize ?? prev.fontSize,
                                };
                              },
                              false
                            );
                          }}
                        />
                      )}

                      {isEditing ? (
                        <textarea
                          autoFocus
                          value={item.text}
                          onPointerDown={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            onUpdateOverlay(
                              item.id,
                              (prev) =>
                                prev.kind === 'native-text-edit' || prev.kind === 'richtext'
                                  ? { ...prev, text: e.target.value }
                                  : prev,
                              false
                            )
                          }
                          style={{
                            fontFamily: cssFontFamily,
                            fontSize: `${Math.max(9, item.fontSize * zoom)}px`,
                            fontWeight: item.bold ? 700 : 400,
                            fontStyle: item.italic ? 'italic' : 'normal',
                            textAlign: item.align,
                            color: item.color,
                          }}
                          className="w-full h-full min-h-[28px] bg-transparent resize-none focus:outline-none leading-tight"
                        />
                      ) : (
                        <div
                          style={{
                            fontFamily: cssFontFamily,
                            fontSize: `${Math.max(9, item.fontSize * zoom)}px`,
                            fontWeight: item.bold ? 700 : 400,
                            fontStyle: item.italic ? 'italic' : 'normal',
                            textAlign: item.align,
                            color: item.color,
                          }}
                          className="w-full h-full whitespace-pre-wrap leading-tight break-words"
                        >
                          {item.text}
                        </div>
                      )}

                      {isSelected && (
                        <div
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            const pt = getRel(e.clientX, e.clientY);
                            dragStateRef.current = {
                              targetKind: 'resize',
                              id: item.id,
                              offsetX: 0,
                              offsetY: 0,
                              startX: pt.x,
                              startY: pt.y,
                              origRect: {
                                x: item.xRatio,
                                y: item.yRatio,
                                w: item.wRatio,
                                h: item.hRatio,
                              },
                              mutated: false,
                            };
                          }}
                          className={`absolute rounded-full bg-[var(--accent-primary)] border-2 border-[var(--bg-canvas)] cursor-nwse-resize ${handleSizeCls}`}
                          title="Drag to resize"
                        />
                      )}
                    </>
                  )}
                </div>
              );
            }

            if (item.kind === 'media') {
              return (
                <div
                  key={item.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectOverlay(item.id);
                    const pt = getRel(e.clientX, e.clientY);
                    dragStateRef.current = {
                      targetKind: 'overlay',
                      id: item.id,
                      offsetX: pt.x - item.xRatio,
                      offsetY: pt.y - item.yRatio,
                      startX: pt.x,
                      startY: pt.y,
                      origRect: {
                        x: item.xRatio,
                        y: item.yRatio,
                        w: item.wRatio,
                        h: item.hRatio,
                      },
                      mutated: false,
                    };
                  }}
                  style={{
                    left: `${item.xRatio * 100}%`,
                    top: `${item.yRatio * 100}%`,
                    width: `${item.wRatio * 100}%`,
                    height: `${item.hRatio * 100}%`,
                    opacity: item.opacity,
                    transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
                  }}
                  className={`absolute cursor-move ${
                    isSelected ? 'ring-2 ring-[var(--accent-primary)] z-30' : 'hover:ring-1 hover:ring-[var(--accent-primary)]/60'
                  }`}
                >
                  <img
                    src={item.imageDataUrl}
                    alt={item.isQr ? 'QR Code' : 'Inserted image'}
                    className="w-full h-full object-contain pointer-events-none"
                  />
                  {isSelected && (
                    <>
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const pt = getRel(e.clientX, e.clientY);
                          dragStateRef.current = {
                            targetKind: 'rotate',
                            id: item.id,
                            offsetX: 0,
                            offsetY: 0,
                            startX: pt.x,
                            startY: pt.y,
                            origRect: {
                              x: item.xRatio,
                              y: item.yRatio,
                              w: item.wRatio,
                              h: item.hRatio,
                            },
                            mutated: false,
                          };
                        }}
                        className={`absolute rounded-full bg-[var(--accent-secondary)] text-white flex items-center justify-center cursor-grab shadow ${rotateHandleCls}`}
                        title="Drag to rotate"
                      >
                        <RotateCw className="w-3 h-3" />
                      </div>
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const pt = getRel(e.clientX, e.clientY);
                          dragStateRef.current = {
                            targetKind: 'resize',
                            id: item.id,
                            offsetX: 0,
                            offsetY: 0,
                            startX: pt.x,
                            startY: pt.y,
                            origRect: {
                              x: item.xRatio,
                              y: item.yRatio,
                              w: item.wRatio,
                              h: item.hRatio,
                            },
                            mutated: false,
                          };
                        }}
                        className={`absolute rounded-full bg-[var(--accent-primary)] border-2 border-[var(--bg-canvas)] cursor-nwse-resize ${handleSizeCls}`}
                        title="Drag to resize"
                      />
                    </>
                  )}
                </div>
              );
            }

            if (item.kind === 'shape') {
              return (
                <div
                  key={item.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectOverlay(item.id);
                    const pt = getRel(e.clientX, e.clientY);
                    dragStateRef.current = {
                      targetKind: 'overlay',
                      id: item.id,
                      offsetX: pt.x - item.xRatio,
                      offsetY: pt.y - item.yRatio,
                      startX: pt.x,
                      startY: pt.y,
                      origRect: {
                        x: item.xRatio,
                        y: item.yRatio,
                        w: item.wRatio,
                        h: item.hRatio,
                      },
                      mutated: false,
                    };
                  }}
                  style={{
                    left: `${item.xRatio * 100}%`,
                    top: `${item.yRatio * 100}%`,
                    width: `${item.wRatio * 100}%`,
                    height: `${item.hRatio * 100}%`,
                    opacity: item.opacity,
                    transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
                  }}
                  className={`absolute cursor-move flex items-center justify-center ${
                    isSelected ? 'ring-2 ring-[var(--accent-primary)] z-30' : 'hover:ring-1 hover:ring-[var(--accent-primary)]/50'
                  }`}
                >
                  {item.shapeType === 'redact' && (
                    <div className="w-full h-full bg-black border border-rose-500/80 flex items-center justify-center">
                      <span className="text-[9px] font-mono font-bold tracking-wider text-rose-400/90 uppercase select-none">
                        REDACT
                      </span>
                    </div>
                  )}
                  {item.shapeType === 'whiteout' && (
                    <div
                      style={{ backgroundColor: item.fillColor || '#ffffff' }}
                      className="w-full h-full border border-slate-300/60"
                    />
                  )}
                  {item.shapeType === 'underline' && (
                    <div className="w-full h-full flex items-end">
                      <div
                        style={{
                          backgroundColor: item.strokeColor,
                          height: `${Math.max(2, item.strokeWidth)}px`,
                        }}
                        className="w-full rounded-full"
                      />
                    </div>
                  )}
                  {item.shapeType === 'strikethrough' && (
                    <div className="w-full h-full flex items-center">
                      <div
                        style={{
                          backgroundColor: item.strokeColor,
                          height: `${Math.max(2, item.strokeWidth)}px`,
                        }}
                        className="w-full rounded-full"
                      />
                    </div>
                  )}
                  {item.shapeType === 'rect' && (
                    <div
                      style={{
                        borderColor: item.strokeColor,
                        borderWidth: `${item.strokeWidth}px`,
                        backgroundColor:
                          item.fillColor !== 'transparent' ? item.fillColor : undefined,
                      }}
                      className="w-full h-full"
                    />
                  )}
                  {item.shapeType === 'circle' && (
                    <div
                      style={{
                        borderColor: item.strokeColor,
                        borderWidth: `${item.strokeWidth}px`,
                        backgroundColor:
                          item.fillColor !== 'transparent' ? item.fillColor : undefined,
                      }}
                      className="w-full h-full rounded-full"
                    />
                  )}
                  {(item.shapeType === 'line' || item.shapeType === 'arrow') && (
                    <svg viewBox="0 0 100 20" preserveAspectRatio="none" className="w-full h-full">
                      <line
                        x1="2"
                        y1="10"
                        x2="96"
                        y2="10"
                        stroke={item.strokeColor}
                        strokeWidth={item.strokeWidth * 1.4}
                      />
                      {item.shapeType === 'arrow' && (
                        <polyline
                          points="82,3 97,10 82,17"
                          fill="none"
                          stroke={item.strokeColor}
                          strokeWidth={item.strokeWidth * 1.4}
                        />
                      )}
                    </svg>
                  )}
                  {item.shapeType === 'checkmark' && (
                    <Check
                      style={{ color: item.strokeColor }}
                      className="w-full h-full stroke-[3]"
                    />
                  )}
                  {item.shapeType === 'cross' && (
                    <XIcon
                      style={{ color: item.strokeColor }}
                      className="w-full h-full stroke-[3]"
                    />
                  )}
                  {isSelected && (
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const pt = getRel(e.clientX, e.clientY);
                        dragStateRef.current = {
                          targetKind: 'resize',
                          id: item.id,
                          offsetX: 0,
                          offsetY: 0,
                          startX: pt.x,
                          startY: pt.y,
                          origRect: {
                            x: item.xRatio,
                            y: item.yRatio,
                            w: item.wRatio,
                            h: item.hRatio,
                          },
                          mutated: false,
                        };
                      }}
                      className={`absolute rounded-full bg-[var(--accent-primary)] border-2 border-[var(--bg-canvas)] cursor-nwse-resize ${handleSizeCls}`}
                    />
                  )}
                </div>
              );
            }

            if (item.kind === 'stamp') {
              return (
                <div
                  key={item.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectOverlay(item.id);
                    const pt = getRel(e.clientX, e.clientY);
                    dragStateRef.current = {
                      targetKind: 'overlay',
                      id: item.id,
                      offsetX: pt.x - item.xRatio,
                      offsetY: pt.y - item.yRatio,
                      startX: pt.x,
                      startY: pt.y,
                      origRect: {
                        x: item.xRatio,
                        y: item.yRatio,
                        w: item.wRatio,
                        h: item.hRatio,
                      },
                      mutated: false,
                    };
                  }}
                  style={{
                    left: `${item.xRatio * 100}%`,
                    top: `${item.yRatio * 100}%`,
                    width: `${item.wRatio * 100}%`,
                    height: `${item.hRatio * 100}%`,
                    color: item.color,
                    borderColor: item.color,
                    opacity: item.opacity,
                    transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
                  }}
                  className={`absolute cursor-move border-2 rounded-md bg-white/88 flex items-center justify-center px-2 font-mono font-bold tracking-wider text-xs sm:text-sm ${
                    isSelected ? 'ring-2 ring-[var(--accent-primary)] z-30' : ''
                  }`}
                >
                  <span className="truncate">{item.text}</span>
                  {isSelected && (
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const pt = getRel(e.clientX, e.clientY);
                        dragStateRef.current = {
                          targetKind: 'resize',
                          id: item.id,
                          offsetX: 0,
                          offsetY: 0,
                          startX: pt.x,
                          startY: pt.y,
                          origRect: {
                            x: item.xRatio,
                            y: item.yRatio,
                            w: item.wRatio,
                            h: item.hRatio,
                          },
                          mutated: false,
                        };
                      }}
                      className={`absolute rounded-full bg-[var(--accent-primary)] border-2 border-[var(--bg-canvas)] cursor-nwse-resize ${handleSizeCls}`}
                    />
                  )}
                </div>
              );
            }

            return null;
          })}

          {/* Interactive AcroForm Fields (Builder Mode vs Live Test-Fill Mode) */}
          {pageForms.map((f) => {
            const isSelected = f.id === selectedId;
            return (
              <div
                key={f.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectOverlay(f.id);
                  if (testFillMode) return;
                  const pt = getRel(e.clientX, e.clientY);
                  dragStateRef.current = {
                    targetKind: 'form',
                    id: f.id,
                    offsetX: pt.x - f.xRatio,
                    offsetY: pt.y - f.yRatio,
                    startX: pt.x,
                    startY: pt.y,
                    origRect: {
                      x: f.xRatio,
                      y: f.yRatio,
                      w: f.wRatio,
                      h: f.hRatio,
                    },
                    mutated: false,
                  };
                }}
                style={{
                  left: `${f.xRatio * 100}%`,
                  top: `${f.yRatio * 100}%`,
                  width: `${f.wRatio * 100}%`,
                  height: `${f.hRatio * 100}%`,
                }}
                className={`absolute rounded-xs transition-shadow ${
                  testFillMode
                    ? 'bg-indigo-50/90 border border-indigo-500/70'
                    : isSelected
                      ? 'bg-violet-500/15 border-2 border-violet-500 z-30 cursor-move'
                      : 'bg-amber-500/12 border border-amber-500/60 cursor-move'
                }`}
              >
                {testFillMode ? (
                  f.fieldType === 'text' ? (
                    f.multiline ? (
                      <textarea
                        value={String(f.value ?? '')}
                        maxLength={f.maxLength > 0 ? f.maxLength : undefined}
                        placeholder={f.name}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          onUpdateFormField(
                            f.id,
                            (prev) => ({ ...prev, value: e.target.value }),
                            false
                          )
                        }
                        className="w-full h-full bg-transparent px-1.5 py-0.5 text-xs text-slate-900 resize-none focus:outline-none"
                      />
                    ) : (
                      <input
                        type="text"
                        value={String(f.value ?? '')}
                        maxLength={f.maxLength > 0 ? f.maxLength : undefined}
                        placeholder={f.name}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          onUpdateFormField(
                            f.id,
                            (prev) => ({ ...prev, value: e.target.value }),
                            false
                          )
                        }
                        className="w-full h-full bg-transparent px-1.5 text-xs text-slate-900 focus:outline-none"
                      />
                    )
                  ) : f.fieldType === 'checkbox' ? (
                    <label
                      onPointerDown={(e) => e.stopPropagation()}
                      className="w-full h-full flex items-center justify-center cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(f.value)}
                        onChange={(e) =>
                          onUpdateFormField(
                            f.id,
                            (prev) => ({ ...prev, value: e.target.checked }),
                            false
                          )
                        }
                        className="w-4 h-4 accent-violet-600"
                      />
                    </label>
                  ) : f.fieldType === 'radio' ? (
                    <label
                      onPointerDown={(e) => e.stopPropagation()}
                      className="w-full h-full flex items-center justify-center cursor-pointer"
                    >
                      <input
                        type="radio"
                        name={f.groupName}
                        checked={Boolean(f.value)}
                        onChange={() =>
                          onUpdateFormField(f.id, (prev) => ({ ...prev, value: true }), false)
                        }
                        className="w-4 h-4 accent-rose-600"
                      />
                    </label>
                  ) : (
                    <select
                      value={String(f.value ?? '')}
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onUpdateFormField(
                          f.id,
                          (prev) => ({ ...prev, value: e.target.value }),
                          false
                        )
                      }
                      className="w-full h-full bg-transparent px-1 text-xs text-slate-900 focus:outline-none"
                    >
                      {(f.options || []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  )
                ) : (
                  <div className="w-full h-full flex items-center justify-between px-1.5 text-[10px] font-mono text-slate-900 overflow-hidden">
                    <span className="truncate font-semibold">
                      {f.fieldType === 'checkbox'
                        ? f.value
                          ? '☑'
                          : '☐'
                        : f.fieldType === 'radio'
                          ? '◉'
                          : f.name}
                    </span>
                    {f.required && <span className="text-rose-600 font-bold">*</span>}
                  </div>
                )}

                {!testFillMode && isSelected && (
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const pt = getRel(e.clientX, e.clientY);
                      dragStateRef.current = {
                        targetKind: 'form',
                        id: f.id,
                        handle: 'resize',
                        offsetX: 0,
                        offsetY: 0,
                        startX: pt.x,
                        startY: pt.y,
                        origRect: {
                          x: f.xRatio,
                          y: f.yRatio,
                          w: f.wRatio,
                          h: f.hRatio,
                        },
                        mutated: false,
                      };
                    }}
                    className={`absolute rounded-full bg-[var(--accent-primary)] border-2 border-[var(--bg-canvas)] cursor-nwse-resize ${handleSizeCls}`}
                  />
                )}
              </div>
            );
          })}

          {/* Interactive Visual Crop Frame (when Crop Tool is active on current page) */}
          {toolMode === 'crop' && isCurrent && (
            <div className="absolute inset-0 z-40 pointer-events-none">
              <div
                style={{
                  left: `${cropFrame.xRatio * 100}%`,
                  top: `${cropFrame.yRatio * 100}%`,
                  width: `${cropFrame.wRatio * 100}%`,
                  height: `${cropFrame.hRatio * 100}%`,
                  boxShadow: '0 0 0 9999px rgba(9, 9, 11, 0.58)',
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const pt = getRel(e.clientX, e.clientY);
                  dragStateRef.current = {
                    targetKind: 'crop-move',
                    id: 'crop',
                    offsetX: pt.x - cropFrame.xRatio,
                    offsetY: pt.y - cropFrame.yRatio,
                    startX: pt.x,
                    startY: pt.y,
                    origRect: {
                      x: cropFrame.xRatio,
                      y: cropFrame.yRatio,
                      w: cropFrame.wRatio,
                      h: cropFrame.hRatio,
                    },
                    mutated: true,
                  };
                }}
                className="pointer-events-auto absolute border-2 border-[var(--accent-primary)] cursor-move"
              >
                {(['tl', 'tr', 'bl', 'br'] as const).map((hKey) => (
                  <div
                    key={hKey}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const pt = getRel(e.clientX, e.clientY);
                      dragStateRef.current = {
                        targetKind: 'crop-handle',
                        id: 'crop',
                        handle: hKey,
                        offsetX: 0,
                        offsetY: 0,
                        startX: pt.x,
                        startY: pt.y,
                        origRect: {
                          x: cropFrame.xRatio,
                          y: cropFrame.yRatio,
                          w: cropFrame.wRatio,
                          h: cropFrame.hRatio,
                        },
                        mutated: true,
                      };
                    }}
                    className={`absolute ${
                      isCoarsePointer ? 'w-6 h-6' : 'w-3.5 h-3.5'
                    } rounded-full bg-[var(--accent-primary)] border-2 border-[var(--bg-canvas)] ${
                      hKey === 'tl'
                        ? '-top-2 -left-2 cursor-nwse-resize'
                        : hKey === 'tr'
                          ? '-top-2 -right-2 cursor-nesw-resize'
                          : hKey === 'bl'
                            ? '-bottom-2 -left-2 cursor-nesw-resize'
                            : '-bottom-2 -right-2 cursor-nwse-resize'
                    }`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
        Page {pageNumber}
      </span>
    </div>
  );
};

interface VirtualizedPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy | null;
  pageMeta: PageAspectMeta[];
  currentPage: number;
  zoom: number;
  onChangeZoom: (nextZoom: number) => void;
  onChangeCurrentPage: (pageNum: number) => void;
  activeTab: EditorTabId;
  toolMode: EditorToolMode;
  testFillMode: boolean;
  snapToGrid: boolean;
  showDeskewGrid: boolean;
  enhancements: Record<number, PageEnhancementConfig>;
  overlays: StudioOverlay[];
  formFields: StudioFormField[];
  selectedId: string | null;
  editingTextId: string | null;
  cropFrame: CropFrameRatio;
  cropPreset: CropPresetId;
  searchMatches: SearchHighlightMatch[];
  activeMatchId: string | null;
  onSelectOverlay: (id: string | null) => void;
  onStartEditingText: (id: string | null) => void;
  onCreateOverlay: (overlay: StudioOverlay, editTextImmediately?: boolean) => void;
  onUpdateOverlay: (
    id: string,
    updater: (prev: StudioOverlay) => StudioOverlay,
    pushHistory?: boolean
  ) => void;
  onCreateFormField: (field: StudioFormField) => void;
  onUpdateFormField: (
    id: string,
    updater: (prev: StudioFormField) => StudioFormField,
    pushHistory?: boolean
  ) => void;
  onUpdateCropFrame: (frame: CropFrameRatio) => void;
  onSnapshotBeforeMutate: (label: string) => void;
  penColor: string;
  penWidth: number;
  shapeStrokeColor: string;
  shapeFillColor: string;
  textColorHex: string;
  textFontSize: number;
  jumpRequestNonce?: number;
}

export const VirtualizedPageCanvas: React.FC<VirtualizedPageCanvasProps> = ({
  pdfDoc,
  pageMeta,
  currentPage,
  zoom,
  onChangeZoom,
  onChangeCurrentPage,
  enhancements,
  jumpRequestNonce,
  ...rest
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [scrollRoot, setScrollRoot] = useState<HTMLElement | null>(null);
  const [isCoarsePointer, setIsCoarsePointer] = useState(false);
  const [jumpInput, setJumpInput] = useState(String(currentPage));

  // Two-finger Pinch-to-Zoom & Two-Finger Pan state
  const pinchStateRef = useRef<{
    startDist: number;
    startZoom: number;
    lastMidX: number;
    lastMidY: number;
  } | null>(null);

  useEffect(() => {
    setScrollRoot(viewportRef.current);
    const mq = window.matchMedia?.('(pointer: coarse)');
    if (mq) {
      setIsCoarsePointer(mq.matches);
      const handler = (ev: MediaQueryListEvent) => setIsCoarsePointer(ev.matches);
      mq.addEventListener?.('change', handler);
      return () => mq.removeEventListener?.('change', handler);
    }
  }, []);

  useEffect(() => {
    setJumpInput(String(currentPage));
  }, [currentPage]);

  const scrollToPage = useCallback(
    (pageNum: number) => {
      const clamped = Math.max(1, Math.min(pageMeta.length, pageNum));
      onChangeCurrentPage(clamped);
      const root = viewportRef.current;
      if (!root) return;
      const target = root.querySelector<HTMLElement>(`[data-page-number="${clamped}"]`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [pageMeta.length, onChangeCurrentPage]
  );

  // Scroll when parent triggers explicit jump (thumbnail click, search match, etc.)
  useEffect(() => {
    if (!jumpRequestNonce) return;
    scrollToPage(currentPage);
  }, [jumpRequestNonce]);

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
      const scaleRatio = dist / pinchStateRef.current.startDist;
      const nextZoom = Math.max(0.5, Math.min(3.0, +(pinchStateRef.current.startZoom * scaleRatio).toFixed(2)));
      onChangeZoom(nextZoom);

      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      const vp = viewportRef.current;
      if (vp) {
        vp.scrollLeft -= midX - pinchStateRef.current.lastMidX;
        vp.scrollTop -= midY - pinchStateRef.current.lastMidY;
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

  return (
    <div className="relative flex-1 min-h-[78vh] flex flex-col bg-[var(--bg-canvas)]">
      <div
        ref={viewportRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="flex-1 min-h-0 overflow-auto p-3 sm:p-6 pb-20 flex flex-col items-center gap-6"
      >
        {pageMeta.map((aspect, idx) => {
          const pageNum = idx + 1;
          const isWithinWindow = Math.abs(pageNum - currentPage) <= 5;
          return (
            <LazyEditorPage
              key={`page-${pageNum}-${aspect.width}-${aspect.height}`}
              pdfDoc={pdfDoc}
              pageNumber={pageNum}
              aspect={aspect}
              zoom={zoom}
              isCurrent={currentPage === pageNum}
              isWithinWindow={isWithinWindow}
              scrollRoot={scrollRoot}
              isCoarsePointer={isCoarsePointer}
              enhancement={enhancements[pageNum]}
              onPageVisible={onChangeCurrentPage}
              {...rest}
            />
          );
        })}
      </div>

      {/* Sleek Floating Instant Jump-to-Page Scrubber Bar */}
      {pageMeta.length > 1 && (
        <div className="pointer-events-none absolute bottom-3 left-0 right-0 z-30 flex justify-center px-3">
          <div className="pointer-events-auto flex items-center gap-2 sm:gap-3 px-3 py-1.5 rounded-2xl nx-glass border border-[var(--border-strong)] shadow-2xl text-xs">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => scrollToPage(currentPage - 1)}
              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 nx-pressable"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <input
              type="range"
              min={1}
              max={pageMeta.length}
              value={currentPage}
              onChange={(e) => scrollToPage(parseInt(e.target.value, 10))}
              aria-label="Jump to page scrubber"
              className="w-24 sm:w-44 accent-[var(--accent-primary)] cursor-pointer"
            />

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = parseInt(jumpInput, 10);
                if (!Number.isNaN(parsed)) scrollToPage(parsed);
              }}
              className="flex items-center gap-1 font-mono tabular-nums"
            >
              <span className="text-[var(--text-muted)] hidden sm:inline">Page</span>
              <input
                type="text"
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                aria-label="Direct page number input"
                className="w-10 text-center bg-[var(--bg-elevated)] border border-[var(--border-strong)] rounded px-1 py-0.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <span className="text-[var(--text-muted)]">/ {pageMeta.length}</span>
            </form>

            <button
              type="button"
              disabled={currentPage >= pageMeta.length}
              onClick={() => scrollToPage(currentPage + 1)}
              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 nx-pressable"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
