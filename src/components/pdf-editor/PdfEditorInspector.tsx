import React, { useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Crop,
  Droplets,
  Italic,
  Layers,
  MessageSquare,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Stamp,
  Trash2,
} from 'lucide-react';
import type { SavedSignatureItem } from '../../types';
import type {
  BatchWatermarkConfig,
  BusinessStampPreset,
  CropFrameRatio,
  CropPresetId,
  EditorTabId,
  HeaderFooterBatesConfig,
  MarginConfig,
  PageEnhancementConfig,
  PdfFontFamily,
  ResizeTargetId,
  StudioFormField,
  StudioOverlay,
  TextAlignMode,
} from '../../types/pdfEditor';

interface PdfEditorInspectorProps {
  activeTab: EditorTabId;
  currentPage: number;
  totalPages: number;
  overlays: StudioOverlay[];
  formFields: StudioFormField[];
  selectedId: string | null;
  onSelectItem: (id: string | null, jumpToPage?: number) => void;
  onUpdateOverlay: (
    id: string,
    updater: (prev: StudioOverlay) => StudioOverlay,
    pushHistory?: boolean
  ) => void;
  onDeleteOverlay: (id: string) => void;
  onMoveOverlayLayer: (id: string, direction: 'forward' | 'backward') => void;
  onUpdateFormField: (
    id: string,
    updater: (prev: StudioFormField) => StudioFormField,
    pushHistory?: boolean
  ) => void;
  onDeleteFormField: (id: string) => void;
  // Tool defaults
  penColor: string;
  onChangePenColor: (c: string) => void;
  penWidth: number;
  onChangePenWidth: (w: number) => void;
  shapeStrokeColor: string;
  onChangeShapeStrokeColor: (c: string) => void;
  shapeFillColor: string;
  onChangeShapeFillColor: (c: string) => void;
  textColorHex: string;
  onChangeTextColorHex: (c: string) => void;
  textFontSize: number;
  onChangeTextFontSize: (s: number) => void;
  // Saved signatures & stamps
  savedSignatures: SavedSignatureItem[];
  onPlaceSavedSignature: (item: SavedSignatureItem) => void;
  onDeleteSavedSignature: (id: string) => void;
  onPlaceBusinessStamp: (preset: BusinessStampPreset) => void;
  // Crop, Geometry, Organize & Stamp, Deskew
  cropPreset: CropPresetId;
  onChangeCropPreset: (preset: CropPresetId) => void;
  cropFrame: CropFrameRatio;
  onApplyCrop: (scope: 'current' | 'all') => void;
  marginConfig: MarginConfig;
  onChangeMarginConfig: (cfg: MarginConfig) => void;
  onApplyResizeMargins: () => void;
  headerFooterConfig: HeaderFooterBatesConfig;
  onChangeHeaderFooterConfig: (cfg: HeaderFooterBatesConfig) => void;
  onApplyHeadersFootersBates: () => void;
  watermarkConfig: BatchWatermarkConfig;
  onChangeWatermarkConfig: (cfg: BatchWatermarkConfig) => void;
  onApplyBatchWatermark: () => void;
  currentEnhancement: PageEnhancementConfig;
  onChangeEnhancement: (cfg: PageEnhancementConfig) => void;
  onApplyEnhancementToAll: () => void;
  showDeskewGrid: boolean;
  onToggleDeskewGrid: () => void;
  onLoadSampleForm: () => void;
  isBusy: boolean;
}

export const PdfEditorInspector: React.FC<PdfEditorInspectorProps> = ({
  activeTab,
  currentPage,
  overlays,
  formFields,
  selectedId,
  onSelectItem,
  onUpdateOverlay,
  onDeleteOverlay,
  onMoveOverlayLayer,
  onUpdateFormField,
  onDeleteFormField,
  penColor,
  onChangePenColor,
  penWidth,
  onChangePenWidth,
  shapeStrokeColor,
  onChangeShapeStrokeColor,
  shapeFillColor,
  onChangeShapeFillColor,
  textColorHex,
  onChangeTextColorHex,
  textFontSize,
  onChangeTextFontSize,
  savedSignatures,
  onPlaceSavedSignature,
  onDeleteSavedSignature,
  onPlaceBusinessStamp,
  cropPreset,
  onChangeCropPreset,
  onApplyCrop,
  marginConfig,
  onChangeMarginConfig,
  onApplyResizeMargins,
  headerFooterConfig,
  onChangeHeaderFooterConfig,
  onApplyHeadersFootersBates,
  watermarkConfig,
  onChangeWatermarkConfig,
  onApplyBatchWatermark,
  currentEnhancement,
  onChangeEnhancement,
  onApplyEnhancementToAll,
  showDeskewGrid,
  onToggleDeskewGrid,
  onLoadSampleForm,
  isBusy,
}) => {
  const [commentFilter, setCommentFilter] = useState<'all' | 'notes' | 'markups' | 'text'>('all');
  const [stampSection, setStampSection] = useState<'headers' | 'watermark' | 'margins'>('headers');
  const wmImageInputRef = useRef<HTMLInputElement | null>(null);

  const selectedOverlay = useMemo(
    () => overlays.find((o) => o.id === selectedId) || null,
    [overlays, selectedId]
  );
  const selectedForm = useMemo(
    () => formFields.find((f) => f.id === selectedId) || null,
    [formFields, selectedId]
  );

  const redactionCount = useMemo(
    () => overlays.filter((o) => o.kind === 'shape' && o.shapeType === 'redact').length,
    [overlays]
  );

  const filteredComments = useMemo(() => {
    return overlays.filter((o) => {
      if (commentFilter === 'notes') {
        return o.kind === 'richtext' && (o.variant === 'sticky' || o.variant === 'callout');
      }
      if (commentFilter === 'markups') {
        return o.kind === 'pen' || o.kind === 'shape';
      }
      if (commentFilter === 'text') {
        return o.kind === 'native-text-edit' || (o.kind === 'richtext' && o.variant === 'plain');
      }
      return true;
    });
  }, [overlays, commentFilter]);

  return (
    <div className="h-full overflow-y-auto p-3.5 space-y-4 text-xs text-[var(--text-primary)]">
      {/* 1. Contextual Selected Object Inspector */}
      {selectedOverlay && (
        <section className="rounded-[20px] nx-card border-[var(--accent-border)] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[var(--accent-primary)] capitalize">
              Selected: {selectedOverlay.kind.replace(/-/g, ' ')}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onMoveOverlayLayer(selectedOverlay.id, 'backward')}
                title="Send Backward"
                aria-label="Send Backward"
                className="p-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-primary)] nx-pressable"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onMoveOverlayLayer(selectedOverlay.id, 'forward')}
                title="Bring Forward"
                aria-label="Bring Forward"
                className="p-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-primary)] nx-pressable"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteOverlay(selectedOverlay.id)}
                title="Delete element"
                aria-label="Delete selected element"
                className="p-1.5 rounded-lg bg-rose-500/12 border border-rose-500/35 text-rose-500 hover:bg-rose-500/20 nx-pressable"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Text properties */}
          {(selectedOverlay.kind === 'native-text-edit' ||
            selectedOverlay.kind === 'richtext') && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Font</label>
                  <select
                    value={selectedOverlay.fontFamily}
                    onChange={(e) =>
                      onUpdateOverlay(selectedOverlay.id, (p) =>
                        p.kind === 'native-text-edit' || p.kind === 'richtext'
                          ? { ...p, fontFamily: e.target.value as PdfFontFamily }
                          : p
                      )
                    }
                    className="w-full px-2 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)]"
                  >
                    <option value="Helvetica">Helvetica</option>
                    <option value="Times">Times</option>
                    <option value="Courier">Courier</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Size (pt)</label>
                  <input
                    type="number"
                    min={7}
                    max={72}
                    value={selectedOverlay.fontSize}
                    onChange={(e) =>
                      onUpdateOverlay(selectedOverlay.id, (p) =>
                        p.kind === 'native-text-edit' || p.kind === 'richtext'
                          ? { ...p, fontSize: Math.max(7, Math.min(72, Number(e.target.value) || 12)) }
                          : p
                      )
                    }
                    className="w-full px-2 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-1.5">
                <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateOverlay(selectedOverlay.id, (p) =>
                        p.kind === 'native-text-edit' || p.kind === 'richtext'
                          ? { ...p, bold: !p.bold }
                          : p
                      )
                    }
                    className={`p-1.5 rounded ${
                      selectedOverlay.bold
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateOverlay(selectedOverlay.id, (p) =>
                        p.kind === 'native-text-edit' || p.kind === 'richtext'
                          ? { ...p, italic: !p.italic }
                          : p
                      )
                    }
                    className={`p-1.5 rounded ${
                      selectedOverlay.italic
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-0.5">
                  {(
                    [
                      { id: 'left', icon: <AlignLeft className="w-3.5 h-3.5" /> },
                      { id: 'center', icon: <AlignCenter className="w-3.5 h-3.5" /> },
                      { id: 'right', icon: <AlignRight className="w-3.5 h-3.5" /> },
                    ] as const
                  ).map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() =>
                        onUpdateOverlay(selectedOverlay.id, (p) =>
                          p.kind === 'native-text-edit' || p.kind === 'richtext'
                            ? { ...p, align: al.id as TextAlignMode }
                            : p
                        )
                      }
                      className={`p-1.5 rounded ${
                        selectedOverlay.align === al.id
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {al.icon}
                    </button>
                  ))}
                </div>

                <input
                  type="color"
                  value={selectedOverlay.color}
                  onChange={(e) =>
                    onUpdateOverlay(selectedOverlay.id, (p) =>
                      p.kind === 'native-text-edit' || p.kind === 'richtext'
                        ? { ...p, color: e.target.value }
                        : p
                    )
                  }
                  title="Text color"
                  className="w-8 h-7 rounded bg-transparent border border-[var(--border-strong)] cursor-pointer"
                />
              </div>

              {selectedOverlay.kind === 'native-text-edit' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--text-muted)]">Mask Background</span>
                  <input
                    type="color"
                    value={selectedOverlay.maskColor}
                    onChange={(e) =>
                      onUpdateOverlay(selectedOverlay.id, (p) =>
                        p.kind === 'native-text-edit' ? { ...p, maskColor: e.target.value } : p
                      )
                    }
                    className="w-8 h-6 rounded border border-[var(--border-strong)] cursor-pointer"
                  />
                </div>
              )}
            </div>
          )}

          {/* Shape properties */}
          {selectedOverlay.kind === 'shape' && (
            <div className="space-y-2.5">
              {selectedOverlay.shapeType !== 'redact' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Stroke Color</label>
                    <input
                      type="color"
                      value={selectedOverlay.strokeColor}
                      onChange={(e) =>
                        onUpdateOverlay(selectedOverlay.id, (p) =>
                          p.kind === 'shape' ? { ...p, strokeColor: e.target.value } : p
                        )
                      }
                      className="w-full h-7 rounded bg-[var(--bg-subtle)] border border-[var(--border-strong)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      Stroke Width ({selectedOverlay.strokeWidth}px)
                    </label>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      step={0.5}
                      value={selectedOverlay.strokeWidth}
                      onChange={(e) =>
                        onUpdateOverlay(selectedOverlay.id, (p) =>
                          p.kind === 'shape'
                            ? { ...p, strokeWidth: Number(e.target.value) }
                            : p
                        )
                      }
                      className="w-full accent-[var(--accent-primary)]"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Opacity & Rotation for non-pen, non-native overlays */}
          {'opacity' in selectedOverlay && selectedOverlay.kind !== 'pen' && (
            <div>
              <div className="flex justify-between text-[11px] text-[var(--text-muted)] mb-1">
                <span>Opacity</span>
                <span className="font-mono tabular-nums">
                  {Math.round(selectedOverlay.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={selectedOverlay.opacity}
                onChange={(e) =>
                  onUpdateOverlay(selectedOverlay.id, (p) =>
                    'opacity' in p ? { ...p, opacity: Number(e.target.value) } : p
                  )
                }
                className="w-full accent-[var(--accent-primary)]"
              />
            </div>
          )}

          {'rotation' in selectedOverlay && selectedOverlay.kind !== 'native-text-edit' && (
            <div>
              <div className="flex justify-between text-[11px] text-[var(--text-muted)] mb-1">
                <span>Rotation</span>
                <span className="font-mono tabular-nums">{selectedOverlay.rotation}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={355}
                step={5}
                value={selectedOverlay.rotation}
                onChange={(e) =>
                  onUpdateOverlay(selectedOverlay.id, (p) =>
                    'rotation' in p && p.kind !== 'native-text-edit'
                      ? { ...p, rotation: Number(e.target.value) }
                      : p
                  )
                }
                className="w-full accent-[var(--accent-secondary)]"
              />
            </div>
          )}

          {/* Exact X% / Y% / W% / H% Coordinates */}
          {selectedOverlay.kind !== 'pen' && (
            <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-[var(--border-hairline)]">
              {(
                [
                  { key: 'xRatio', label: 'X%' },
                  { key: 'yRatio', label: 'Y%' },
                  { key: 'wRatio', label: 'W%' },
                  { key: 'hRatio', label: 'H%' },
                ] as const
              ).map((coord) => (
                <div key={coord.key}>
                  <label className="block text-[10px] text-[var(--text-muted)]">{coord.label}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={Math.round(selectedOverlay[coord.key] * 100)}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(100, Number(e.target.value) || 0)) / 100;
                      onUpdateOverlay(selectedOverlay.id, (p) =>
                        p.kind !== 'pen' ? { ...p, [coord.key]: val } : p
                      );
                    }}
                    className="w-full px-1.5 py-1 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] font-mono tabular-nums"
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Selected Form Field Inspector */}
      {selectedForm && (
        <section className="rounded-[20px] nx-card border-[var(--accent-secondary)]/45 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--accent-secondary)] capitalize">
              Form {selectedForm.fieldType}
            </span>
            <button
              type="button"
              onClick={() => onDeleteFormField(selectedForm.id)}
              className="p-1.5 rounded-lg bg-rose-500/12 border border-rose-500/35 text-rose-500 hover:bg-rose-500/20 nx-pressable"
              aria-label="Delete form field"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Field Name</label>
            <input
              type="text"
              value={selectedForm.name}
              onChange={(e) =>
                onUpdateFormField(selectedForm.id, (f) => ({ ...f, name: e.target.value }))
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] font-mono"
            />
          </div>
          {selectedForm.fieldType === 'dropdown' && (
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Options (comma-separated)</label>
              <input
                type="text"
                value={selectedForm.options.join(', ')}
                onChange={(e) =>
                  onUpdateFormField(selectedForm.id, (f) => ({
                    ...f,
                    options: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)]"
              />
            </div>
          )}
          {selectedForm.fieldType === 'radio' && (
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Radio Group Name</label>
              <input
                type="text"
                value={selectedForm.groupName}
                onChange={(e) =>
                  onUpdateFormField(selectedForm.id, (f) => ({ ...f, groupName: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] font-mono"
              />
            </div>
          )}
          <div className="flex flex-wrap gap-3 text-[11px]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedForm.required}
                onChange={(e) =>
                  onUpdateFormField(selectedForm.id, (f) => ({ ...f, required: e.target.checked }))
                }
                className="accent-[var(--accent-secondary)]"
              />
              Required
            </label>
            {selectedForm.fieldType === 'text' && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedForm.multiline}
                  onChange={(e) =>
                    onUpdateFormField(selectedForm.id, (f) => ({
                      ...f,
                      multiline: e.target.checked,
                    }))
                  }
                  className="accent-[var(--accent-primary)]"
                />
                Multiline
              </label>
            )}
          </div>
        </section>
      )}

      {/* 2. Tab-Contextual Tools & Drawers */}
      {activeTab === 'text' && (
        <section className="rounded-[20px] nx-card p-3.5 space-y-2.5">
          <div className="font-semibold text-[var(--text-primary)]">Default Text Style</div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Font Size</label>
              <input
                type="number"
                min={8}
                max={48}
                value={textFontSize}
                onChange={(e) => onChangeTextFontSize(Math.max(8, Number(e.target.value) || 13))}
                className="w-full px-2 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Text Color</label>
              <input
                type="color"
                value={textColorHex}
                onChange={(e) => onChangeTextColorHex(e.target.value)}
                className="w-full h-8 rounded bg-[var(--bg-subtle)] border border-[var(--border-strong)]"
              />
            </div>
          </div>
          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Use <strong className="text-[var(--accent-primary)]">Click-to-Edit PDF Text</strong> to fix typos in existing sentences, or select any box to launch AI Magic Rewrite.
          </p>
        </section>
      )}

      {activeTab === 'objects' && (
        <section className="rounded-[20px] nx-card p-3.5 space-y-2.5">
          <div className="font-semibold text-[var(--text-primary)]">Pen &amp; Shape Style</div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Pen / Highlight Color</label>
              <input
                type="color"
                value={penColor}
                onChange={(e) => onChangePenColor(e.target.value)}
                className="w-full h-8 rounded bg-[var(--bg-subtle)] border border-[var(--border-strong)]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                Stroke ({penWidth}px)
              </label>
              <input
                type="range"
                min={1}
                max={10}
                value={penWidth}
                onChange={(e) => onChangePenWidth(Number(e.target.value))}
                className="w-full accent-[var(--accent-primary)] mt-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Shape Stroke</label>
              <input
                type="color"
                value={shapeStrokeColor}
                onChange={(e) => onChangeShapeStrokeColor(e.target.value)}
                className="w-full h-8 rounded bg-[var(--bg-subtle)] border border-[var(--border-strong)]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Shape Fill</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={shapeFillColor === 'transparent' ? '#8b5cf6' : shapeFillColor}
                  onChange={(e) => onChangeShapeFillColor(e.target.value)}
                  className="flex-1 h-8 rounded bg-[var(--bg-subtle)] border border-[var(--border-strong)]"
                />
                <button
                  type="button"
                  onClick={() => onChangeShapeFillColor('transparent')}
                  className="px-2 py-1.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  None
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'forms' && (
        <>
          {/* Quick Approval Stamps */}
          <section className="rounded-[20px] nx-card p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <Stamp className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
              Quick Approval Stamps
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  'APPROVED',
                  'PAID',
                  'CONFIDENTIAL',
                  'DRAFT',
                  'VOID',
                  'TODAY_DATE',
                ] as BusinessStampPreset[]
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onPlaceBusinessStamp(preset)}
                  className="px-2 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:border-[var(--accent-border)] border border-[var(--border-hairline)] text-[11px] font-mono font-semibold text-[var(--text-primary)] nx-pressable"
                >
                  {preset === 'TODAY_DATE' ? 'TODAY DATE' : preset}
                </button>
              ))}
            </div>
          </section>

          {/* Saved Signatures Library */}
          <section className="rounded-[20px] nx-card p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[var(--text-primary)]">
                Saved Signatures ({savedSignatures.length})
              </span>
              <button
                type="button"
                onClick={onLoadSampleForm}
                className="text-[11px] text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                Sample Form
              </button>
            </div>
            {savedSignatures.length === 0 ? (
              <p className="text-[11px] text-[var(--text-muted)]">
                Create a signature in E-Signature Studio to reuse it across documents.
              </p>
            ) : (
              <div className="space-y-1.5">
                {savedSignatures.map((sig) => (
                  <div
                    key={sig.id}
                    className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
                  >
                    <button
                      type="button"
                      onClick={() => onPlaceSavedSignature(sig)}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left"
                    >
                      <img
                        src={sig.imageDataUrl}
                        alt={sig.label}
                        className="h-7 w-16 object-contain bg-white rounded px-1 shrink-0"
                      />
                      <span className="text-[11px] text-[var(--text-primary)] truncate">{sig.label}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedSignature(sig.id)}
                      className="p-1 text-[var(--text-muted)] hover:text-rose-500"
                      aria-label={`Remove ${sig.label}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* AcroForm Fields List */}
          <section className="rounded-[20px] nx-card p-3.5 space-y-2">
            <div className="font-semibold text-[var(--text-primary)]">
              Form Fields ({formFields.length})
            </div>
            {formFields.length === 0 ? (
              <p className="text-[11px] text-[var(--text-muted)]">
                Select Text Field, Checkbox, Radio, or Dropdown and click the page to add interactive fields.
              </p>
            ) : (
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {formFields.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onSelectItem(f.id, f.pageNumber)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 nx-ease ${
                      selectedId === f.id
                        ? 'bg-[var(--accent-soft-alt)] border-[var(--accent-secondary)]/45 text-[var(--accent-secondary)]'
                        : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="truncate font-mono text-[11px]">{f.name}</span>
                    <span className="text-[10px] text-[var(--text-muted)] shrink-0 tabular-nums">
                      {f.fieldType} · p.{f.pageNumber}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Crop, Redact, Organize & Stamp Drawer */}
      {(activeTab === 'geometry' || activeTab === 'text') && (
        <section className="rounded-[20px] nx-card p-3.5 space-y-3">
          {activeTab === 'geometry' && (
            <>
              <div className="space-y-2 pb-3 border-b border-[var(--border-hairline)]">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <Crop className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  Interactive Page Crop
                </div>
                <div className="flex flex-wrap gap-1">
                  {(['freeform', 'a4', 'letter', '16:9', '1:1'] as CropPresetId[]).map((pr) => (
                    <button
                      key={pr}
                      type="button"
                      onClick={() => onChangeCropPreset(pr)}
                      className={`px-2 py-1 rounded text-[11px] font-medium uppercase border nx-ease ${
                        cropPreset === pr
                          ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-primary)]'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {pr}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onApplyCrop('current')}
                    className="py-1.5 rounded-xl nx-btn-primary nx-pressable font-semibold text-[11px] tabular-nums"
                  >
                    Crop Page {currentPage}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onApplyCrop('all')}
                    className="py-1.5 rounded-xl bg-[var(--bg-subtle)] hover:border-[var(--accent-border)] border border-[var(--border-strong)] text-[var(--text-primary)] font-medium text-[11px] nx-pressable"
                  >
                    Crop All Pages
                  </button>
                </div>
              </div>

              {redactionCount > 0 && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-500 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-[11px] tabular-nums">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    {redactionCount} Black-Box Redaction{redactionCount > 1 ? 's' : ''} Staged
                  </div>
                  <p className="text-[11px] opacity-90 leading-snug">
                    Exporting flattens redacted pages into raster images so underlying text is permanently destroyed.
                  </p>
                </div>
              )}
            </>
          )}

          {/* Organize & Stamp Sub-Tabs */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Droplets className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                Organize &amp; Stamp Batch
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
              {(
                [
                  { id: 'headers', label: 'Bates / HF' },
                  { id: 'watermark', label: 'Watermark' },
                  { id: 'margins', label: 'Resize' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStampSection(s.id)}
                  className={`py-1 rounded text-[11px] font-medium nx-ease ${
                    stampSection === s.id
                      ? 'bg-[var(--bg-elevated)] text-[var(--accent-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {stampSection === 'headers' && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    placeholder="Header left"
                    value={headerFooterConfig.headerLeft}
                    onChange={(e) =>
                      onChangeHeaderFooterConfig({
                        ...headerFooterConfig,
                        enabled: true,
                        headerLeft: e.target.value,
                      })
                    }
                    className="px-2 py-1 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)]"
                  />
                  <input
                    type="text"
                    placeholder="Footer center (Page {n} of {total})"
                    value={headerFooterConfig.footerCenter}
                    onChange={(e) =>
                      onChangeHeaderFooterConfig({
                        ...headerFooterConfig,
                        enabled: true,
                        footerCenter: e.target.value,
                      })
                    }
                    className="px-2 py-1 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)]"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={headerFooterConfig.batesEnabled}
                    onChange={(e) =>
                      onChangeHeaderFooterConfig({
                        ...headerFooterConfig,
                        batesEnabled: e.target.checked,
                      })
                    }
                    className="accent-[var(--accent-secondary)]"
                  />
                  Enable Legal Bates Numbering (e.g. EXH-0001)
                </label>
                {headerFooterConfig.batesEnabled && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={headerFooterConfig.batesPrefix}
                      onChange={(e) =>
                        onChangeHeaderFooterConfig({
                          ...headerFooterConfig,
                          batesPrefix: e.target.value,
                        })
                      }
                      placeholder="EXH-"
                      className="px-2 py-1 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] font-mono"
                    />
                    <input
                      type="number"
                      min={1}
                      value={headerFooterConfig.batesStart}
                      onChange={(e) =>
                        onChangeHeaderFooterConfig({
                          ...headerFooterConfig,
                          batesStart: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="px-2 py-1 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] font-mono tabular-nums"
                    />
                  </div>
                )}
                <input
                  type="text"
                  value={headerFooterConfig.pageRange}
                  onChange={(e) =>
                    onChangeHeaderFooterConfig({
                      ...headerFooterConfig,
                      pageRange: e.target.value,
                    })
                  }
                  placeholder="Page range (e.g. all or 1-3, 5)"
                  className="w-full px-2 py-1 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onApplyHeadersFootersBates}
                  className="w-full py-1.5 rounded-xl nx-btn-primary nx-pressable font-semibold text-[11px]"
                >
                  Apply Headers, Footers &amp; Bates
                </button>
              </div>
            )}

            {stampSection === 'watermark' && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeWatermarkConfig({ ...watermarkConfig, kind: 'text' })
                    }
                    className={`py-1 rounded text-[11px] border nx-ease ${
                      watermarkConfig.kind === 'text'
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                    }`}
                  >
                    Diagonal Text
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeWatermarkConfig({ ...watermarkConfig, kind: 'image' });
                      wmImageInputRef.current?.click();
                    }}
                    className={`py-1 rounded text-[11px] border nx-ease ${
                      watermarkConfig.kind === 'image'
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                    }`}
                  >
                    Logo / Image
                  </button>
                </div>
                <input
                  ref={wmImageInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          onChangeWatermarkConfig({
                            ...watermarkConfig,
                            kind: 'image',
                            imageDataUrl: reader.result,
                          });
                        }
                      };
                      reader.readAsDataURL(f);
                    }
                    e.target.value = '';
                  }}
                />
                {watermarkConfig.kind === 'text' && (
                  <input
                    type="text"
                    value={watermarkConfig.text}
                    onChange={(e) =>
                      onChangeWatermarkConfig({ ...watermarkConfig, text: e.target.value })
                    }
                    placeholder="CONFIDENTIAL"
                    className="w-full px-2 py-1.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                  />
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-[var(--text-muted)] tabular-nums">
                      Opacity ({Math.round(watermarkConfig.opacity * 100)}%)
                    </label>
                    <input
                      type="range"
                      min={0.08}
                      max={0.8}
                      step={0.04}
                      value={watermarkConfig.opacity}
                      onChange={(e) =>
                        onChangeWatermarkConfig({
                          ...watermarkConfig,
                          opacity: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[var(--accent-primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[var(--text-muted)] tabular-nums">
                      Angle ({watermarkConfig.angle}°)
                    </label>
                    <input
                      type="range"
                      min={-60}
                      max={60}
                      value={watermarkConfig.angle}
                      onChange={(e) =>
                        onChangeWatermarkConfig({
                          ...watermarkConfig,
                          angle: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[var(--accent-secondary)]"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={watermarkConfig.pageRange}
                  onChange={(e) =>
                    onChangeWatermarkConfig({ ...watermarkConfig, pageRange: e.target.value })
                  }
                  placeholder="Page range (all or 1-3)"
                  className="w-full px-2 py-1 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onApplyBatchWatermark}
                  className="w-full py-1.5 rounded-xl nx-btn-primary nx-pressable font-semibold text-[11px]"
                >
                  Apply Batch Watermark
                </button>
              </div>
            )}

            {stampSection === 'margins' && (
              <div className="space-y-2">
                <select
                  value={marginConfig.targetSize}
                  onChange={(e) =>
                    onChangeMarginConfig({
                      ...marginConfig,
                      targetSize: e.target.value as ResizeTargetId,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                >
                  <option value="keep">Keep Page Size (+ Margins)</option>
                  <option value="a4">Resize to A4</option>
                  <option value="letter">Resize to US Letter</option>
                  <option value="legal">Resize to US Legal</option>
                  <option value="a3">Resize to A3</option>
                </select>
                <div className="grid grid-cols-4 gap-1">
                  {(['topPt', 'rightPt', 'bottomPt', 'leftPt'] as const).map((k) => (
                    <div key={k}>
                      <label className="block text-[10px] text-[var(--text-muted)] uppercase">
                        {k.replace('Pt', '')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={200}
                        value={marginConfig[k]}
                        onChange={(e) =>
                          onChangeMarginConfig({
                            ...marginConfig,
                            [k]: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full px-1.5 py-1 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] font-mono tabular-nums"
                      />
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onApplyResizeMargins}
                  className="w-full py-1.5 rounded-xl nx-btn-primary nx-pressable font-semibold text-[11px]"
                >
                  Apply Resize / Margins
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Scan Deskew & Cleanup Controls on Organizer Tab */}
      {activeTab === 'organizer' && (
        <section className="rounded-[20px] nx-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Scan Deskew &amp; Cleanup
            </span>
            <button
              type="button"
              onClick={onToggleDeskewGrid}
              className={`px-2 py-0.5 rounded text-[10px] border nx-ease ${
                showDeskewGrid
                  ? 'border-[var(--accent-border)] text-[var(--accent-primary)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-strong)] text-[var(--text-muted)]'
              }`}
            >
              Grid
            </button>
          </div>

          <div>
            <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
              <span>Deskew Angle</span>
              <span className="font-mono tabular-nums">{currentEnhancement.skewAngle}°</span>
            </div>
            <input
              type="range"
              min={-15}
              max={15}
              step={0.5}
              value={currentEnhancement.skewAngle}
              onChange={(e) =>
                onChangeEnhancement({
                  ...currentEnhancement,
                  skewAngle: Number(e.target.value),
                })
              }
              className="w-full accent-[var(--accent-primary)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-[var(--text-muted)] tabular-nums">
                Brightness ({currentEnhancement.brightness})
              </label>
              <input
                type="range"
                min={-50}
                max={50}
                value={currentEnhancement.brightness}
                onChange={(e) =>
                  onChangeEnhancement({
                    ...currentEnhancement,
                    brightness: Number(e.target.value),
                  })
                }
                className="w-full accent-[var(--accent-primary)]"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[var(--text-muted)] tabular-nums">
                Contrast ({currentEnhancement.contrast})
              </label>
              <input
                type="range"
                min={-50}
                max={50}
                value={currentEnhancement.contrast}
                onChange={(e) =>
                  onChangeEnhancement({
                    ...currentEnhancement,
                    contrast: Number(e.target.value),
                  })
                }
                className="w-full accent-[var(--accent-secondary)]"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
            <input
              type="checkbox"
              checked={currentEnhancement.bwCleanup}
              onChange={(e) =>
                onChangeEnhancement({
                  ...currentEnhancement,
                  bwCleanup: e.target.checked,
                })
              }
              className="accent-[var(--accent-secondary)]"
            />
            B&amp;W Document Paper Cleanup
          </label>

          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() =>
                onChangeEnhancement({
                  skewAngle: 0,
                  brightness: 0,
                  contrast: 0,
                  bwCleanup: false,
                })
              }
              className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] nx-pressable"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
            <button
              type="button"
              onClick={onApplyEnhancementToAll}
              className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[11px] text-[var(--accent-primary)] font-medium nx-pressable"
            >
              <RotateCw className="w-3 h-3" />
              Apply All
            </button>
          </div>
        </section>
      )}

      {/* 3. Filterable Comments & Markup Summary List */}
      <section className="rounded-[20px] nx-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            Comments &amp; Edits ({overlays.length})
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[10px]">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'notes', label: 'Notes' },
              { id: 'markups', label: 'Markup' },
              { id: 'text', label: 'Text' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setCommentFilter(f.id)}
              className={`py-1 rounded font-medium nx-ease ${
                commentFilter === f.id
                  ? 'bg-[var(--bg-elevated)] text-[var(--accent-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filteredComments.length === 0 ? (
          <p className="text-[11px] text-[var(--text-muted)]">
            No matching comments or markups yet.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {filteredComments.map((item) => {
              const summaryText =
                item.kind === 'native-text-edit' || item.kind === 'richtext'
                  ? item.text.slice(0, 48)
                  : item.kind === 'stamp'
                    ? item.text
                    : item.kind === 'shape'
                      ? item.shapeType.toUpperCase()
                      : item.kind === 'pen'
                        ? item.mode === 'highlighter'
                          ? 'Highlighter stroke'
                          : 'Freehand ink'
                        : item.isQr
                          ? 'QR Code'
                          : 'Image overlay';

              return (
                <div
                  key={item.id}
                  onClick={() => onSelectItem(item.id, item.pageNumber)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectItem(item.id, item.pageNumber);
                    }
                  }}
                  className={`p-2 rounded-xl border cursor-pointer flex items-center justify-between gap-2 nx-ease ${
                    selectedId === item.id
                      ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[var(--text-secondary)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium truncate text-[var(--text-primary)]">
                      {summaryText || '(empty)'}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[var(--text-muted)]">
                      Page {item.pageNumber} · {item.kind}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteOverlay(item.id);
                    }}
                    className="p-1 text-[var(--text-muted)] hover:text-rose-500 shrink-0"
                    aria-label="Delete item"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
