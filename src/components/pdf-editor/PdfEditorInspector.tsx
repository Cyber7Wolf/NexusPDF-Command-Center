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
    <div className="h-full overflow-y-auto p-3.5 space-y-4 text-xs text-slate-200">
      {/* 1. Contextual Selected Object Inspector */}
      {selectedOverlay && (
        <section className="rounded-xl bg-[#090D16] border border-cyan-500/40 p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-cyan-300 capitalize">
              Selected: {selectedOverlay.kind.replace(/-/g, ' ')}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onMoveOverlayLayer(selectedOverlay.id, 'backward')}
                title="Send Backward"
                aria-label="Send Backward"
                className="p-1 rounded bg-slate-900 border border-slate-800 text-slate-300 hover:text-cyan-300"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onMoveOverlayLayer(selectedOverlay.id, 'forward')}
                title="Bring Forward"
                aria-label="Bring Forward"
                className="p-1 rounded bg-slate-900 border border-slate-800 text-slate-300 hover:text-cyan-300"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteOverlay(selectedOverlay.id)}
                title="Delete element"
                aria-label="Delete selected element"
                className="p-1 rounded bg-rose-950/50 border border-rose-500/40 text-rose-300 hover:bg-rose-900/60"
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
                  <label className="block text-[11px] text-slate-400 mb-1">Font</label>
                  <select
                    value={selectedOverlay.fontFamily}
                    onChange={(e) =>
                      onUpdateOverlay(selectedOverlay.id, (p) =>
                        p.kind === 'native-text-edit' || p.kind === 'richtext'
                          ? { ...p, fontFamily: e.target.value as PdfFontFamily }
                          : p
                      )
                    }
                    className="w-full px-2 py-1.5 rounded-lg bg-[#111827] border border-slate-700 text-xs"
                  >
                    <option value="Helvetica">Helvetica</option>
                    <option value="Times">Times</option>
                    <option value="Courier">Courier</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Size (pt)</label>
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
                    className="w-full px-2 py-1.5 rounded-lg bg-[#111827] border border-slate-700 text-xs font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-1.5">
                <div className="inline-flex rounded-lg bg-[#111827] border border-slate-800 p-0.5">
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
                      selectedOverlay.bold ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'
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
                      selectedOverlay.italic ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'
                    }`}
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="inline-flex rounded-lg bg-[#111827] border border-slate-800 p-0.5">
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
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : 'text-slate-400'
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
                  className="w-8 h-7 rounded bg-transparent border border-slate-700 cursor-pointer"
                />
              </div>

              {selectedOverlay.kind === 'native-text-edit' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">Mask Background</span>
                  <input
                    type="color"
                    value={selectedOverlay.maskColor}
                    onChange={(e) =>
                      onUpdateOverlay(selectedOverlay.id, (p) =>
                        p.kind === 'native-text-edit' ? { ...p, maskColor: e.target.value } : p
                      )
                    }
                    className="w-8 h-6 rounded border border-slate-700 cursor-pointer"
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
                    <label className="block text-[11px] text-slate-400 mb-1">Stroke Color</label>
                    <input
                      type="color"
                      value={selectedOverlay.strokeColor}
                      onChange={(e) =>
                        onUpdateOverlay(selectedOverlay.id, (p) =>
                          p.kind === 'shape' ? { ...p, strokeColor: e.target.value } : p
                        )
                      }
                      className="w-full h-7 rounded bg-[#111827] border border-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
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
                      className="w-full accent-cyan-400"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Opacity & Rotation for non-pen, non-native overlays */}
          {'opacity' in selectedOverlay && selectedOverlay.kind !== 'pen' && (
            <div>
              <div className="flex justify-between text-[11px] text-slate-400 mb-1">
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
                className="w-full accent-cyan-400"
              />
            </div>
          )}

          {'rotation' in selectedOverlay && selectedOverlay.kind !== 'native-text-edit' && (
            <div>
              <div className="flex justify-between text-[11px] text-slate-400 mb-1">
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
                className="w-full accent-emerald-400"
              />
            </div>
          )}

          {/* Exact X% / Y% / W% / H% Coordinates */}
          {selectedOverlay.kind !== 'pen' && (
            <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-slate-800">
              {(
                [
                  { key: 'xRatio', label: 'X%' },
                  { key: 'yRatio', label: 'Y%' },
                  { key: 'wRatio', label: 'W%' },
                  { key: 'hRatio', label: 'H%' },
                ] as const
              ).map((coord) => (
                <div key={coord.key}>
                  <label className="block text-[10px] text-slate-500">{coord.label}</label>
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
                    className="w-full px-1.5 py-1 rounded bg-[#111827] border border-slate-800 text-[11px] font-mono tabular-nums"
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Selected Form Field Inspector */}
      {selectedForm && (
        <section className="rounded-xl bg-[#090D16] border border-emerald-500/40 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-emerald-300 capitalize">
              Form {selectedForm.fieldType}
            </span>
            <button
              type="button"
              onClick={() => onDeleteFormField(selectedForm.id)}
              className="p-1 rounded bg-rose-950/50 border border-rose-500/40 text-rose-300"
              aria-label="Delete form field"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Field Name</label>
            <input
              type="text"
              value={selectedForm.name}
              onChange={(e) =>
                onUpdateFormField(selectedForm.id, (f) => ({ ...f, name: e.target.value }))
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#111827] border border-slate-700 text-xs font-mono"
            />
          </div>
          {selectedForm.fieldType === 'dropdown' && (
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Options (comma-separated)</label>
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
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#111827] border border-slate-700 text-xs"
              />
            </div>
          )}
          {selectedForm.fieldType === 'radio' && (
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Radio Group Name</label>
              <input
                type="text"
                value={selectedForm.groupName}
                onChange={(e) =>
                  onUpdateFormField(selectedForm.id, (f) => ({ ...f, groupName: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#111827] border border-slate-700 text-xs font-mono"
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
                className="accent-emerald-400"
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
                  className="accent-cyan-400"
                />
                Multiline
              </label>
            )}
          </div>
        </section>
      )}

      {/* 2. Tab-Contextual Tools & Drawers */}
      {activeTab === 'text' && (
        <section className="rounded-xl bg-[#090D16] border border-slate-800 p-3 space-y-2.5">
          <div className="font-semibold text-slate-100">Default Text Style</div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Font Size</label>
              <input
                type="number"
                min={8}
                max={48}
                value={textFontSize}
                onChange={(e) => onChangeTextFontSize(Math.max(8, Number(e.target.value) || 13))}
                className="w-full px-2 py-1.5 rounded-lg bg-[#111827] border border-slate-700 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Text Color</label>
              <input
                type="color"
                value={textColorHex}
                onChange={(e) => onChangeTextColorHex(e.target.value)}
                className="w-full h-8 rounded bg-[#111827] border border-slate-700"
              />
            </div>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Use <strong className="text-cyan-300">Click-to-Edit PDF Text</strong> to fix typos in existing sentences, or select any box to launch AI Magic Rewrite.
          </p>
        </section>
      )}

      {activeTab === 'objects' && (
        <section className="rounded-xl bg-[#090D16] border border-slate-800 p-3 space-y-2.5">
          <div className="font-semibold text-slate-100">Pen & Shape Style</div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Pen / Highlight Color</label>
              <input
                type="color"
                value={penColor}
                onChange={(e) => onChangePenColor(e.target.value)}
                className="w-full h-8 rounded bg-[#111827] border border-slate-700"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Stroke ({penWidth}px)
              </label>
              <input
                type="range"
                min={1}
                max={10}
                value={penWidth}
                onChange={(e) => onChangePenWidth(Number(e.target.value))}
                className="w-full accent-cyan-400 mt-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Shape Stroke</label>
              <input
                type="color"
                value={shapeStrokeColor}
                onChange={(e) => onChangeShapeStrokeColor(e.target.value)}
                className="w-full h-8 rounded bg-[#111827] border border-slate-700"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Shape Fill</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={shapeFillColor === 'transparent' ? '#06b6d4' : shapeFillColor}
                  onChange={(e) => onChangeShapeFillColor(e.target.value)}
                  className="flex-1 h-8 rounded bg-[#111827] border border-slate-700"
                />
                <button
                  type="button"
                  onClick={() => onChangeShapeFillColor('transparent')}
                  className="px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-300"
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
          <section className="rounded-xl bg-[#090D16] border border-slate-800 p-3 space-y-2.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-100">
              <Stamp className="w-3.5 h-3.5 text-emerald-400" />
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
                  className="px-2 py-1.5 rounded-lg bg-[#111827] hover:bg-slate-800 border border-slate-700/80 text-[11px] font-mono font-semibold text-slate-200"
                >
                  {preset === 'TODAY_DATE' ? 'TODAY DATE' : preset}
                </button>
              ))}
            </div>
          </section>

          {/* Saved Signatures Library */}
          <section className="rounded-xl bg-[#090D16] border border-slate-800 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-100">
                Saved Signatures ({savedSignatures.length})
              </span>
              <button
                type="button"
                onClick={onLoadSampleForm}
                className="text-[11px] text-cyan-300 hover:underline inline-flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                Sample Form
              </button>
            </div>
            {savedSignatures.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                Create a signature in E-Signature Studio to reuse it across documents.
              </p>
            ) : (
              <div className="space-y-1.5">
                {savedSignatures.map((sig) => (
                  <div
                    key={sig.id}
                    className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-[#111827] border border-slate-800"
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
                      <span className="text-[11px] text-slate-200 truncate">{sig.label}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedSignature(sig.id)}
                      className="p-1 text-slate-500 hover:text-rose-400"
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
          <section className="rounded-xl bg-[#090D16] border border-slate-800 p-3 space-y-2">
            <div className="font-semibold text-slate-100">
              Form Fields ({formFields.length})
            </div>
            {formFields.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                Select Text Field, Checkbox, Radio, or Dropdown and click the page to add interactive fields.
              </p>
            ) : (
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {formFields.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onSelectItem(f.id, f.pageNumber)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 ${
                      selectedId === f.id
                        ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-200'
                        : 'bg-[#111827] border-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="truncate font-mono text-[11px]">{f.name}</span>
                    <span className="text-[10px] text-slate-400 shrink-0">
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
        <section className="rounded-xl bg-[#090D16] border border-slate-800 p-3 space-y-3">
          {activeTab === 'geometry' && (
            <>
              <div className="space-y-2 pb-3 border-b border-slate-800">
                <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                  <Crop className="w-3.5 h-3.5 text-cyan-400" />
                  Interactive Page Crop
                </div>
                <div className="flex flex-wrap gap-1">
                  {(['freeform', 'a4', 'letter', '16:9', '1:1'] as CropPresetId[]).map((pr) => (
                    <button
                      key={pr}
                      type="button"
                      onClick={() => onChangeCropPreset(pr)}
                      className={`px-2 py-1 rounded text-[11px] font-medium uppercase ${
                        cropPreset === pr
                          ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-200'
                          : 'bg-[#111827] border border-slate-800 text-slate-400'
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
                    className="py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px]"
                  >
                    Crop Page {currentPage}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onApplyCrop('all')}
                    className="py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-medium text-[11px]"
                  >
                    Crop All Pages
                  </button>
                </div>
              </div>

              {redactionCount > 0 && (
                <div className="p-2.5 rounded-lg bg-rose-950/35 border border-rose-500/40 text-rose-200 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-[11px]">
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                    {redactionCount} Black-Box Redaction{redactionCount > 1 ? 's' : ''} Staged
                  </div>
                  <p className="text-[11px] text-rose-200/80 leading-snug">
                    Exporting flattens redacted pages into raster images so underlying text is permanently destroyed.
                  </p>
                </div>
              )}
            </>
          )}

          {/* Organize & Stamp Sub-Tabs */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-100 flex items-center gap-1.5">
                <Droplets className="w-3.5 h-3.5 text-emerald-400" />
                Organize &amp; Stamp Batch
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#111827] border border-slate-800">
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
                  className={`py-1 rounded text-[11px] font-medium ${
                    stampSection === s.id
                      ? 'bg-slate-800 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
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
                    className="px-2 py-1 rounded bg-[#111827] border border-slate-800 text-[11px]"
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
                    className="px-2 py-1 rounded bg-[#111827] border border-slate-800 text-[11px]"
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
                    className="accent-emerald-400"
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
                      className="px-2 py-1 rounded bg-[#111827] border border-slate-800 text-[11px] font-mono"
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
                      className="px-2 py-1 rounded bg-[#111827] border border-slate-800 text-[11px] font-mono"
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
                  className="w-full px-2 py-1 rounded bg-[#111827] border border-slate-800 text-[11px]"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onApplyHeadersFootersBates}
                  className="w-full py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[11px]"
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
                    className={`py-1 rounded text-[11px] border ${
                      watermarkConfig.kind === 'text'
                        ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                        : 'border-slate-800 bg-[#111827] text-slate-400'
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
                    className={`py-1 rounded text-[11px] border ${
                      watermarkConfig.kind === 'image'
                        ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                        : 'border-slate-800 bg-[#111827] text-slate-400'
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
                    className="w-full px-2 py-1.5 rounded bg-[#111827] border border-slate-800 text-xs"
                  />
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400">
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
                      className="w-full accent-cyan-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400">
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
                      className="w-full accent-emerald-400"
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
                  className="w-full px-2 py-1 rounded bg-[#111827] border border-slate-800 text-[11px]"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onApplyBatchWatermark}
                  className="w-full py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px]"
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
                  className="w-full px-2 py-1.5 rounded bg-[#111827] border border-slate-800 text-xs"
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
                      <label className="block text-[10px] text-slate-500 uppercase">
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
                        className="w-full px-1.5 py-1 rounded bg-[#111827] border border-slate-800 text-[11px] font-mono"
                      />
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onApplyResizeMargins}
                  className="w-full py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px]"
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
        <section className="rounded-xl bg-[#090D16] border border-slate-800 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-100 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
              Scan Deskew &amp; Cleanup
            </span>
            <button
              type="button"
              onClick={onToggleDeskewGrid}
              className={`px-2 py-0.5 rounded text-[10px] border ${
                showDeskewGrid
                  ? 'border-cyan-400 text-cyan-300 bg-cyan-500/15'
                  : 'border-slate-700 text-slate-400'
              }`}
            >
              Grid
            </button>
          </div>

          <div>
            <div className="flex justify-between text-[11px] text-slate-400">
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
              className="w-full accent-cyan-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-400">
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
                className="w-full accent-cyan-400"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400">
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
                className="w-full accent-emerald-400"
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
              className="accent-emerald-400"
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
              className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border border-slate-700 text-[11px] text-slate-300"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
            <button
              type="button"
              onClick={onApplyEnhancementToAll}
              className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-[11px] text-cyan-200 font-medium"
            >
              <RotateCw className="w-3 h-3" />
              Apply All
            </button>
          </div>
        </section>
      )}

      {/* 3. Filterable Comments & Markup Summary List */}
      <section className="rounded-xl bg-[#090D16] border border-slate-800 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-100 flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
            Comments &amp; Edits ({overlays.length})
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[#111827] border border-slate-800 text-[10px]">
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
              className={`py-1 rounded font-medium ${
                commentFilter === f.id
                  ? 'bg-slate-800 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filteredComments.length === 0 ? (
          <p className="text-[11px] text-slate-500">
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
                  className={`p-2 rounded-lg border cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                    selectedId === item.id
                      ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-100'
                      : 'bg-[#111827] border-slate-800 hover:border-slate-700 text-slate-300'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium truncate">
                      {summaryText || '(empty)'}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">
                      Page {item.pageNumber} · {item.kind}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteOverlay(item.id);
                    }}
                    className="p-1 text-slate-500 hover:text-rose-400 shrink-0"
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
