export type WorkspaceId =
  | 'home'
  | 'pdf-merge'
  | 'pdf-split'
  | 'pdf-compress'
  | 'pdf-watermark'
  | 'convert-docx-to-pdf'
  | 'convert-pdf-to-docx'
  | 'convert-xlsx-to-pdf'
  | 'convert-pdf-to-images'
  | 'convert-images-to-pdf'
  | 'ocr'
  | 'reader'
  | 'annotate'
  | 'vault'
  | 'vault-redact'
  | 'vault-metadata'
  | 'vault-encrypt'
  | 'hub'
  | 'hub-zip'
  | 'hub-camera'
  | 'intelligence'
  | 'ai-study'
  | 'ai-chat'
  | 'pipelines';

export type GeminiChatModelId =
  | 'gemini-4-hydrogen'
  | 'gemini-3.1-flash-lite'
  | 'gemini-4-neon'
  | 'gemini-4-carbon';

export interface GeminiChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: GeminiChatModelId;
  createdAt: number;
  error?: string;
}

export type ToolkitMode = 'studio' | 'images-to-pdf' | 'text-to-pdf' | 'pdf-to-png';

export interface ToastItem {
  id: string;
  kind: 'success' | 'error' | 'info';
  message: string;
}

export interface StudioPageItem {
  id: string;
  sourceFileName: string;
  sourceKind: 'pdf' | 'image' | 'text';
  pdfBytes: Uint8Array;
  pageIndex: number; // 0-based index inside pdfBytes
  rotation: number; // 0, 90, 180, 270
  selected: boolean;
  thumbnailUrl: string;
  width: number;
  height: number;
}

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  opacity: number; // 0.05 - 0.8
  fontSize: number; // 18 - 96
  angle: number; // -60 to 60
  color: 'cyan' | 'emerald' | 'slate' | 'rose';
}

export interface ExportedPngPage {
  pageNumber: number;
  fileName: string;
  dataUrl: string;
  blob: Blob;
  width: number;
  height: number;
}

export interface AiDocumentFile {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  base64: string;
  objectUrl?: string;
  bytes?: Uint8Array;
  textPreview?: string;
  pageCount: number;
}

export type AiActionMode = 'summary' | 'tables' | 'compare' | 'qa' | 'study';

export interface ExecutiveSummaryResult {
  title: string;
  documentType: string;
  overview: string;
  keyMetrics: Array<{
    label: string;
    value: string;
    fileName?: string;
    pageNumber: number;
  }>;
  keyFindings: Array<{
    heading: string;
    detail: string;
    fileName?: string;
    pageNumbers: number[];
  }>;
  actionItems: Array<{
    item: string;
    priority: string;
    fileName?: string;
    pageNumbers: number[];
  }>;
}

export interface ExtractedTable {
  fileName?: string;
  tableName: string;
  pageNumber: number;
  headers: string[];
  rows: string[][];
}

export interface TablesExtractionResult {
  summaryNote: string;
  tables: ExtractedTable[];
}

export interface DocumentDifference {
  topic: string;
  category: string;
  severity: string;
  docAExcerpt: string;
  docAPage: number;
  docBExcerpt: string;
  docBPage: number;
  analysis: string;
}

export interface DocumentCompareResult {
  summary: string;
  similarityOverview: string;
  differences: DocumentDifference[];
}

export interface QaCitation {
  fileName?: string;
  pageNumber: number;
  exactQuote: string;
  relevance?: string;
}

export interface QaMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  notFound?: boolean;
  citations?: QaCitation[];
  error?: string;
}

// ==========================================
// Stage 3: Study, Flashcards & Quiz Lab
// ==========================================
export type CardReviewStatus = 'new' | 'review' | 'mastered';

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  hint?: string;
  fileName?: string;
  pageReference: number;
  status: CardReviewStatus;
  reviewCount: number;
  lastReviewedAt?: number;
}

export interface StudyDeckRecord {
  id: string;
  title: string;
  sourceName: string;
  createdAt: number;
  updatedAt: number;
  cards: FlashcardItem[];
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  fileName?: string;
  pageReference: number;
}

export interface QuizResult {
  quizTitle: string;
  questions: QuizQuestion[];
}

// ==========================================
// Stage 3: Visual Batch Workflow Pipelines
// ==========================================
export type PipelineStepType =
  | 'normalize-pdf'
  | 'ocr-scan'
  | 'scrub-metadata'
  | 'add-watermark'
  | 'compress-pdf'
  | 'flatten-redact-prep'
  | 'ai-summary'
  | 'ai-tables-xlsx'
  | 'ai-flashcards'
  | 'encrypt-vault';

export interface PipelineStepConfig {
  ocrLang?: string;
  watermarkText?: string;
  watermarkOpacity?: number;
  watermarkColor?: 'cyan' | 'emerald' | 'slate' | 'rose';
  addPageNumbers?: boolean;
  compressionPreset?: 'low' | 'balanced' | 'high';
  flashcardCount?: number;
  vaultPassword?: string;
}

export interface PipelineStep {
  id: string;
  type: PipelineStepType;
  config: PipelineStepConfig;
}

export interface WorkflowPipeline {
  id: string;
  name: string;
  description: string;
  isStarter?: boolean;
  createdAt: number;
  updatedAt: number;
  steps: PipelineStep[];
}

export interface BatchFileRunState {
  id: string;
  fileName: string;
  sizeBytes: number;
  status: 'pending' | 'running' | 'completed' | 'error';
  currentStepIndex: number;
  stepMessage: string;
  logs: string[];
  error?: string;
  outputFiles: Array<{ name: string; sizeBytes: number }>;
}

// ==========================================
// Module 3: E-Book & Book Reader Studio
// ==========================================
export type ReaderTheme = 'dark' | 'oled' | 'sepia' | 'daylight';

export interface BookHighlight {
  id: string;
  cfiOrPage: string;
  text: string;
  note?: string;
  color: 'yellow' | 'cyan' | 'emerald';
  createdAt: number;
}

export interface BookBookmark {
  id: string;
  label: string;
  location: string;
  progress: number;
  createdAt: number;
}

export interface BookRecord {
  id: string;
  title: string;
  author: string;
  format: 'epub' | 'pdf' | 'md' | 'txt';
  fileName: string;
  sizeBytes: number;
  coverUrl: string | null;
  fileBuffer: ArrayBuffer;
  progress: number;
  lastLocation: string;
  totalPages: number;
  addedAt: number;
  lastOpenedAt: number;
  highlights: BookHighlight[];
  bookmarks: BookBookmark[];
}

// ==========================================
// Module 4: PDF Annotate, Sign & Form Studio
// ==========================================
export interface PdfSignatureOverlay {
  id: string;
  kind: 'signature';
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
  imageDataUrl: string;
}

export interface PdfTextBoxOverlay {
  id: string;
  kind: 'textbox';
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  text: string;
  fontSize: number;
  color: 'ink' | 'cyan' | 'emerald' | 'rose';
}

export interface PdfHighlightOverlay {
  id: string;
  kind: 'highlight';
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
  color: 'yellow' | 'cyan' | 'emerald';
}

export interface PdfStampOverlay {
  id: string;
  kind: 'stamp';
  stampType: 'date' | 'checkmark';
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
  text: string;
  color: 'ink' | 'cyan' | 'emerald';
}

export interface SavedSignatureItem {
  id: string;
  label: string;
  imageDataUrl: string;
  createdAt: number;
}

export type PdfAnnotationOverlay =
  | PdfSignatureOverlay
  | PdfTextBoxOverlay
  | PdfHighlightOverlay
  | PdfStampOverlay;

export interface PdfFormFieldItem {
  name: string;
  type: 'text' | 'checkbox' | 'dropdown' | 'radio';
  value: string | boolean;
  options?: string[];
}

export interface PageStampConfig {
  enabled: boolean;
  format: 'page-of' | 'slash' | 'number-only';
  position: 'bottom-center' | 'bottom-right' | 'top-right';
  fontSize: number;
}

// ==========================================
// Module 5: Privacy, Redaction & Compression Vault
// ==========================================
export interface RedactionBox {
  id: string;
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  wRatio: number;
  hRatio: number;
}

export interface PdfMetadataInfo {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  creationDate: string;
  modificationDate: string;
  hasXmpMetadata: boolean;
  pageCount: number;
}

// ==========================================
// Module 6: Universal ZIP & Camera Scanner Hub
// ==========================================
export interface ZipEntryItem {
  path: string;
  name: string;
  isDir: boolean;
  uncompressedSize: number;
  compressedSize: number;
  data: Uint8Array;
}

export type ScanFilterMode = 'original' | 'bw' | 'grayscale' | 'magic';

export interface ScannedPageItem {
  id: string;
  rawDataUrl: string;
  filteredDataUrl: string;
  filter: ScanFilterMode;
  rotation: number;
  width: number;
  height: number;
}

// ==========================================
// OCR Result Types
// ==========================================
export interface OcrWordBox {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrPageResult {
  pageNumber: number;
  imageDataUrl: string;
  width: number;
  height: number;
  text: string;
  confidence: number;
  words: OcrWordBox[];
}
