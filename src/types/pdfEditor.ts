export type EditorTabId = 'text' | 'objects' | 'forms' | 'geometry' | 'organizer';

export type EditorToolMode =
  | 'select'
  | 'edit-native-text'
  | 'textbox'
  | 'sticky-note'
  | 'callout'
  | 'image'
  | 'qr'
  | 'rect'
  | 'circle'
  | 'line'
  | 'arrow'
  | 'underline'
  | 'strikethrough'
  | 'checkmark'
  | 'cross'
  | 'whiteout'
  | 'redact'
  | 'pen'
  | 'highlighter'
  | 'signature'
  | 'stamp'
  | 'form-text'
  | 'form-checkbox'
  | 'form-radio'
  | 'form-dropdown'
  | 'crop';

export type PdfFontFamily = 'Helvetica' | 'Times' | 'Courier';
export type TextAlignMode = 'left' | 'center' | 'right';

export interface ExtractedPdfTextBlock {
  id: string;
  pageNumber: number;
  str: string;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
  fontSizePt: number;
  fontFamily: PdfFontFamily;
  bold: boolean;
  italic: boolean;
}

export interface NativeTextEditOverlay {
  id: string;
  kind: 'native-text-edit';
  sourceBlockId: string;
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
  originalText: string;
  text: string;
  fontFamily: PdfFontFamily;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  align: TextAlignMode;
  color: string; // hex
  maskColor: string; // sampled background hex
  rotation: number;
}

export interface RichTextBoxOverlay {
  id: string;
  kind: 'richtext';
  variant: 'plain' | 'sticky' | 'callout';
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
  text: string;
  fontFamily: PdfFontFamily;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  align: TextAlignMode;
  color: string;
  bgColor: string;
  borderColor: string;
  opacity: number;
  rotation: number;
}

export interface MediaImageOverlay {
  id: string;
  kind: 'media';
  isQr?: boolean;
  qrContent?: string;
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
  imageDataUrl: string;
  opacity: number;
  rotation: number;
}

export type ShapeType =
  | 'rect'
  | 'circle'
  | 'line'
  | 'arrow'
  | 'underline'
  | 'strikethrough'
  | 'checkmark'
  | 'cross'
  | 'whiteout'
  | 'redact';

export interface ShapeOverlay {
  id: string;
  kind: 'shape';
  shapeType: ShapeType;
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  opacity: number;
  rotation: number;
}

export interface PenStrokeOverlay {
  id: string;
  kind: 'pen';
  mode: 'pen' | 'highlighter';
  pageNumber: number;
  points: Array<{ x: number; y: number }>;
  color: string;
  strokeWidth: number;
  opacity: number;
}

export type BusinessStampPreset =
  | 'APPROVED'
  | 'CONFIDENTIAL'
  | 'DRAFT'
  | 'PAID'
  | 'VOID'
  | 'TODAY_DATE';

export interface BusinessStampOverlay {
  id: string;
  kind: 'stamp';
  preset: BusinessStampPreset | 'CUSTOM';
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
  text: string;
  color: string;
  opacity: number;
  rotation: number;
}

export type StudioOverlay =
  | NativeTextEditOverlay
  | RichTextBoxOverlay
  | MediaImageOverlay
  | ShapeOverlay
  | PenStrokeOverlay
  | BusinessStampOverlay;

export type StudioFormFieldType = 'text' | 'checkbox' | 'radio' | 'dropdown';

export interface StudioFormField {
  id: string;
  name: string;
  pageNumber: number;
  fieldType: StudioFormFieldType;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
  value: string | boolean;
  multiline: boolean;
  maxLength: number; // 0 = unlimited
  required: boolean;
  options: string[];
  groupName: string; // used for radio groups
  isExisting?: boolean;
  hasPageBox?: boolean;
}

export interface PageEnhancementConfig {
  skewAngle: number; // -15 to +15 degrees
  brightness: number; // -50 to +50
  contrast: number; // -50 to +50
  bwCleanup: boolean;
}

export interface CropFrameRatio {
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
}

export type CropPresetId = 'freeform' | 'a4' | 'letter' | '16:9' | '1:1';

export type ResizeTargetId = 'keep' | 'a4' | 'letter' | 'legal' | 'a3';

export interface MarginConfig {
  targetSize: ResizeTargetId;
  topPt: number;
  rightPt: number;
  bottomPt: number;
  leftPt: number;
  bgColor: string;
  scope: 'current' | 'all';
}

export interface HeaderFooterBatesConfig {
  enabled: boolean;
  headerLeft: string;
  headerCenter: string;
  headerRight: string;
  footerLeft: string;
  footerCenter: string;
  footerRight: string;
  batesEnabled: boolean;
  batesPrefix: string;
  batesStart: number;
  batesPadding: number;
  batesPosition: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  pageRange: string; // empty or 'all' = all pages
  fontSize: number;
  color: string;
}

export type ExportBundleMode =
  | 'editable-pdf'
  | 'flattened-pdf'
  | 'png-zip'
  | 'jpg-zip';

export interface PdfEditorSnapshot {
  pdfBytes: Uint8Array;
  overlays: StudioOverlay[];
  formFields: StudioFormField[];
  pageEnhancements: Record<number, PageEnhancementConfig>;
  label: string;
}

export interface BatchWatermarkConfig {
  enabled: boolean;
  kind: 'text' | 'image';
  text: string;
  imageDataUrl?: string;
  opacity: number; // 0.08 to 0.8
  fontSize: number;
  angle: number;
  color: string;
  pageRange: string;
}

export interface PageAspectMeta {
  width: number;
  height: number;
}
