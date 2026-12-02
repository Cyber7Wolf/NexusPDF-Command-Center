import React, { useEffect, useRef, useState } from 'react';
import { exportTablesToXlsxBytes } from '../utils/officeConvert';
import {
  Upload,
  FileSpreadsheet,
  GitCompare,
  MessageSquareQuote,
  FileSearch,
  Download,
  Send,
  AlertCircle,
  Quote,
  ExternalLink,
  Loader2,
  Sparkles,
  RefreshCw,
  GraduationCap,
  WifiOff,
  X,
  Plus,
  FileJson,
} from 'lucide-react';
import type {
  AiActionMode,
  AiDocumentFile,
  DocumentCompareResult,
  ExecutiveSummaryResult,
  QaMessage,
  TablesExtractionResult,
} from '../types';
import {
  allTablesToCsvString,
  formatBytes,
  prepareAiDocumentFile,
  tableToCsvString,
} from '../utils/fileHelpers';
import { buildPdfFromTextOrMarkdown, triggerDownload } from '../utils/pdfClient';
import { getAiRequestHeaders } from '../utils/customAiKey';
import { sanitizeFileName } from '../utils/securitySanitizers';
import { useOnlineStatus } from '../utils/useOnlineStatus';
import { ensureAiConsent } from '../utils/aiConsent';
import { AiTransparencyBadge } from './AiTransparencyBadge';
import { PdfInteractiveViewer } from './PdfInteractiveViewer';
import { StudyQuizLabPanel } from './StudyQuizLabPanel';

interface AiIntelligenceWorkspaceProps {
  primaryDoc: AiDocumentFile | null;
  setPrimaryDoc: React.Dispatch<React.SetStateAction<AiDocumentFile | null>>;
  onOpenMobileMenu: () => void;
  initialTab?: AiActionMode;
  pendingFiles?: File[] | null;
  onConsumePendingFiles?: () => void;
  onNotify?: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

const SAMPLE_REPORT_TEXT = `# Northstar Cloud Systems — Q3 Financial & Operations Report

## 1. Executive Performance Summary
During Q3 2026, Northstar Cloud Systems expanded recurring infrastructure revenue to $14.8M, representing a 24.6% year-over-year increase. Gross margin improved to 74.2% following automated compute cluster consolidation across European and North American availability zones. Operating expenses totaled $8.1M, yielding an operating profit of $2.88M for the quarter.

## 2. Regional Revenue Breakdown
The following table summarizes quarterly revenue and net retention across primary operating regions:

Region | Q2 Revenue ($M) | Q3 Revenue ($M) | YoY Growth | Net Retention
North America | $7.40M | $8.90M | +26.4% | 118%
Europe (EMEA) | $3.10M | $3.85M | +22.1% | 114%
Asia-Pacific | $1.65M | $2.05M | +21.8% | 112%

---

## 3. Infrastructure Spend & SLA Compliance
Compute unit costs fell by 14% after migrating batch analytics pipelines to reserved instances. Core API availability reached 99.98% across 1.42 billion monthly requests, exceeding the contractual 99.95% SLA threshold.

Category | Planned Budget ($K) | Actual Spend ($K) | Variance
Cloud Compute | $1,850 | $1,620 | -12.4%
Storage & Egress | $640 | $615 | -3.9%
Security & Compliance | $420 | $445 | +6.0%

## 4. Q4 Strategic Priorities & Action Items
- Finalize SOC 2 Type II annual audit evidence package before November 30 (Owner: Security Operations).
- Expand APAC edge caching nodes in Tokyo and Singapore to reduce p95 latency below 35ms (Owner: Core Infrastructure).
- Complete enterprise billing migration for top 40 multi-year contracts (Owner: Revenue Operations).
`;

export const AiIntelligenceWorkspace: React.FC<AiIntelligenceWorkspaceProps> = ({
  primaryDoc,
  setPrimaryDoc,
  onOpenMobileMenu,
  initialTab,
  pendingFiles,
  onConsumePendingFiles,
  onNotify,
}) => {
  const isOnline = useOnlineStatus();
  const [actionMode, setActionMode] = useState<AiActionMode>(initialTab || 'summary');
  const [isDragging, setIsDragging] = useState(false);

  // Up to 5 uploaded documents in the active AI batch
  const [batchDocs, setBatchDocs] = useState<AiDocumentFile[]>(() =>
    primaryDoc ? [primaryDoc] : []
  );

  // Viewer jump targets (with optional quote highlight)
  const [jumpTargetA, setJumpTargetA] = useState<{
    page: number;
    quote?: string;
    nonce: number;
  } | null>(null);
  const [jumpTargetB, setJumpTargetB] = useState<{
    page: number;
    quote?: string;
    nonce: number;
  } | null>(null);

  // Compare mode second document & viewer layout
  const [compareDocA, setCompareDocA] = useState<AiDocumentFile | null>(null);
  const [compareDocB, setCompareDocB] = useState<AiDocumentFile | null>(null);
  const [compareViewerTab, setCompareViewerTab] = useState<'dual' | 'a' | 'b'>('dual');

  // AI Results State
  const [loadingAction, setLoadingAction] = useState<AiActionMode | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rateLimitSeconds, setRateLimitSeconds] = useState<number | null>(null);
  const [summaryResult, setSummaryResult] = useState<ExecutiveSummaryResult | null>(null);
  const [tablesResult, setTablesResult] = useState<TablesExtractionResult | null>(null);
  const [compareResult, setCompareResult] = useState<DocumentCompareResult | null>(null);
  const [qaMessages, setQaMessages] = useState<QaMessage[]>([]);
  const [qaInput, setQaInput] = useState('');

  const primaryInputRef = useRef<HTMLInputElement | null>(null);
  const compareAInputRef = useRef<HTMLInputElement | null>(null);
  const compareBInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialTab) setActionMode(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (rateLimitSeconds === null || rateLimitSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setRateLimitSeconds((prev) => (prev !== null && prev > 1 ? prev - 1 : null));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [rateLimitSeconds]);

  // Accept pending files forwarded from SmartDropHome
  useEffect(() => {
    if (!pendingFiles || pendingFiles.length === 0) return;
    handleUploadBatch(pendingFiles, true);
    onConsumePendingFiles?.();
  }, [pendingFiles]);

  const activeDocA = compareDocA ?? primaryDoc;

  const jumpToDocCitation = (
    fileName: string | undefined,
    page: number,
    quote?: string
  ) => {
    if (fileName && batchDocs.length > 0) {
      const normalized = fileName.trim().toLowerCase();
      const matched =
        batchDocs.find((d) => d.fileName.toLowerCase() === normalized) ??
        batchDocs.find(
          (d) =>
            d.fileName.toLowerCase().includes(normalized) ||
            normalized.includes(d.fileName.toLowerCase())
        );
      if (matched && matched.id !== primaryDoc?.id) {
        setPrimaryDoc(matched);
      }
    }
    window.setTimeout(() => {
      setJumpTargetA({
        page: Math.max(1, page || 1),
        quote,
        nonce: Date.now() + Math.random(),
      });
    }, 40);
  };

  const jumpToPageB = (page: number, quote?: string) => {
    setJumpTargetB({
      page: Math.max(1, page || 1),
      quote,
      nonce: Date.now() + Math.random(),
    });
  };

  const handleUploadBatch = async (files: FileList | File[], replace = false) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setErrorMsg(null);

    try {
      const existing = replace ? [] : batchDocs;
      const room = Math.max(0, 5 - existing.length);
      if (room === 0) {
        onNotify?.('info', 'Batch limit is 5 files. Remove a file to add another.');
        return;
      }
      const slice = list.slice(0, room);
      if (list.length > room) {
        onNotify?.('info', `Loaded ${room} file(s) up to the 5-file batch limit.`);
      }

      const preparedList: AiDocumentFile[] = [];
      for (const f of slice) {
        preparedList.push(await prepareAiDocumentFile(f));
      }

      const nextBatch = [...existing, ...preparedList];
      setBatchDocs(nextBatch);
      const focusDoc = preparedList[0] ?? nextBatch[0] ?? null;
      if (focusDoc) {
        setPrimaryDoc(focusDoc);
        setCompareDocA(focusDoc);
        setJumpTargetA({ page: 1, nonce: Date.now() });
      }
      setSummaryResult(null);
      setTablesResult(null);
      setQaMessages([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load file.');
    }
  };

  const handleRemoveBatchDoc = (id: string) => {
    const next = batchDocs.filter((d) => d.id !== id);
    setBatchDocs(next);
    if (primaryDoc?.id === id) {
      setPrimaryDoc(next[0] ?? null);
    }
    setSummaryResult(null);
    setTablesResult(null);
  };

  const handleLoadSampleReport = async () => {
    setErrorMsg(null);
    try {
      const pdfBytes = await buildPdfFromTextOrMarkdown(SAMPLE_REPORT_TEXT, {
        title: 'Northstar Cloud Systems — Q3 Report',
        pageSize: 'a4',
        fontSize: 11,
        marginPt: 48,
      });
      const sampleFile = new File(
        [new Uint8Array(pdfBytes)],
        'northstar-q3-report.pdf',
        { type: 'application/pdf' }
      );
      await handleUploadBatch([sampleFile], true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate sample PDF.');
    }
  };

  const handleUploadCompareDoc = async (slot: 'a' | 'b', file: File) => {
    setErrorMsg(null);
    try {
      const prepared = await prepareAiDocumentFile(file);
      if (slot === 'a') {
        setCompareDocA(prepared);
        if (!primaryDoc) {
          setPrimaryDoc(prepared);
          setBatchDocs([prepared]);
        }
      } else {
        setCompareDocB(prepared);
      }
      setCompareResult(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load file.');
    }
  };

  const serializeDoc = (doc: AiDocumentFile) => ({
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    data: doc.base64,
  });

  const activeDocsPayload = () => {
    const list = batchDocs.length > 0 ? batchDocs : primaryDoc ? [primaryDoc] : [];
    return list.map(serializeDoc);
  };

  const friendlyAiError = (err: unknown, fallback: string): string => {
    if (!navigator.onLine) {
      return 'Offline Mode: Local PDF & Reader tools active; reconnect for Gemini AI.';
    }
    const msg = err instanceof Error ? err.message : fallback;
    if (msg.toLowerCase().includes('failed to fetch') || msg.toLowerCase().includes('networkerror')) {
      return 'Offline Mode: Local PDF & Reader tools active; reconnect for Gemini AI.';
    }
    return msg;
  };

  // (a) Executive Summary
  const runSummary = async (force = false) => {
    setActionMode('summary');
    const docs = activeDocsPayload();
    if (docs.length === 0) return;
    if (summaryResult && !force) return;
    if (!isOnline) {
      setErrorMsg('Offline Mode: Local PDF & Reader tools active; reconnect for Gemini AI.');
      return;
    }
    if (!(await ensureAiConsent('AI Executive Summary'))) {
      return;
    }

    setLoadingAction('summary');
    setErrorMsg(null);
    setRateLimitSeconds(null);
    try {
      const res = await fetch('/api/ai/summary', {
        method: 'POST',
        headers: getAiRequestHeaders(),
        body: JSON.stringify({ documents: docs }),
      });
      const data = await res.json();
      if (res.status === 429) {
        if (typeof data.retryAfter === 'number') setRateLimitSeconds(data.retryAfter);
        throw new Error(
          data.error ||
            'Daily free AI limit reached — all local PDF, OCR, Reader, and Vault tools remain 100% unlimited.'
        );
      }
      if (!res.ok) throw new Error(data.error || 'Failed to generate Executive Summary.');
      setSummaryResult(data as ExecutiveSummaryResult);
    } catch (err) {
      setErrorMsg(friendlyAiError(err, 'Executive summary failed.'));
    } finally {
      setLoadingAction(null);
    }
  };

  // (b) Multimodal Table & Invoice X-Ray
  const runExtractTables = async (force = false) => {
    setActionMode('tables');
    const docs = activeDocsPayload();
    if (docs.length === 0) return;
    if (tablesResult && !force) return;
    if (!isOnline) {
      setErrorMsg('Offline Mode: Local PDF & Reader tools active; reconnect for Gemini AI.');
      return;
    }
    if (!(await ensureAiConsent('AI Table & Invoice X-Ray'))) {
      return;
    }

    setLoadingAction('tables');
    setErrorMsg(null);
    setRateLimitSeconds(null);
    try {
      const res = await fetch('/api/ai/tables', {
        method: 'POST',
        headers: getAiRequestHeaders(),
        body: JSON.stringify({ documents: docs }),
      });
      const data = await res.json();
      if (res.status === 429) {
        if (typeof data.retryAfter === 'number') setRateLimitSeconds(data.retryAfter);
        throw new Error(
          data.error ||
            'Daily free AI limit reached — all local PDF, OCR, Reader, and Vault tools remain 100% unlimited.'
        );
      }
      if (!res.ok) throw new Error(data.error || 'Failed to extract tables.');
      setTablesResult(data as TablesExtractionResult);
    } catch (err) {
      setErrorMsg(friendlyAiError(err, 'Table extraction failed.'));
    } finally {
      setLoadingAction(null);
    }
  };

  const exportTablesToXlsx = async (tablesToExport: TablesExtractionResult['tables'], fileName: string) => {
    const buffer = await exportTablesToXlsxBytes(tablesToExport);
    triggerDownload(
      buffer,
      sanitizeFileName(fileName, 'tables.xlsx'),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  };

  // (c) Side-by-Side Contract & Version Compare
  const runCompare = async () => {
    setActionMode('compare');
    if (!activeDocA || !compareDocB) {
      setErrorMsg('Upload both Document A and Document B to run a side-by-side comparison.');
      return;
    }
    if (!isOnline) {
      setErrorMsg('Offline Mode: Local PDF & Reader tools active; reconnect for Gemini AI.');
      return;
    }
    if (!(await ensureAiConsent('AI Contract & Version Comparison'))) {
      return;
    }

    setLoadingAction('compare');
    setErrorMsg(null);
    setRateLimitSeconds(null);
    try {
      const res = await fetch('/api/ai/compare', {
        method: 'POST',
        headers: getAiRequestHeaders(),
        body: JSON.stringify({
          documentA: serializeDoc(activeDocA),
          documentB: serializeDoc(compareDocB),
        }),
      });
      const data = await res.json();
      if (res.status === 429) {
        if (typeof data.retryAfter === 'number') setRateLimitSeconds(data.retryAfter);
        throw new Error(
          data.error ||
            'Daily free AI limit reached — all local PDF, OCR, Reader, and Vault tools remain 100% unlimited.'
        );
      }
      if (!res.ok) throw new Error(data.error || 'Document comparison failed.');
      setCompareResult(data as DocumentCompareResult);
    } catch (err) {
      setErrorMsg(friendlyAiError(err, 'Document comparison failed.'));
    } finally {
      setLoadingAction(null);
    }
  };

  // (d) Multi-Doc Q&A with Click-to-Verify JSON Citations
  const handleAskQuestion = async (questionText?: string) => {
    const q = (questionText ?? qaInput).trim();
    const docs = activeDocsPayload();
    if (!q || docs.length === 0) return;
    if (!isOnline) {
      setErrorMsg('Offline Mode: Local PDF & Reader tools active; reconnect for Gemini AI.');
      return;
    }
    if (!(await ensureAiConsent('AI Document Q&A Citations'))) {
      return;
    }

    setActionMode('qa');
    if (!questionText) setQaInput('');
    setErrorMsg(null);
    setRateLimitSeconds(null);

    const userMsg: QaMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: q,
    };
    setQaMessages((prev) => [...prev, userMsg]);
    setLoadingAction('qa');

    try {
      const res = await fetch('/api/ai/qa', {
        method: 'POST',
        headers: getAiRequestHeaders(),
        body: JSON.stringify({
          documents: docs,
          question: q,
          history: qaMessages.map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await res.json();
      if (res.status === 429) {
        if (typeof data.retryAfter === 'number') setRateLimitSeconds(data.retryAfter);
        throw new Error(
          data.error ||
            'Daily free AI limit reached — all local PDF, OCR, Reader, and Vault tools remain 100% unlimited.'
        );
      }
      if (!res.ok) throw new Error(data.error || 'Q&A request failed.');

      const aiMsg: QaMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: data.answer || '',
        notFound: Boolean(data.notFound),
        citations: Array.isArray(data.citations) ? data.citations : [],
      };
      setQaMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      const msg = friendlyAiError(err, 'Q&A failed.');
      setErrorMsg(msg);
      setQaMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: msg,
          error: msg,
        },
      ]);
    } finally {
      setLoadingAction(null);
    }
  };

  const baseFileStem = sanitizeFileName(
    (primaryDoc?.fileName || 'nexus-batch').replace(/\.[^.]+$/, '') || 'document',
    'document'
  );

  return (
    <div className="flex flex-col h-full bg-[var(--bg-canvas)] overflow-hidden">
      {/* Top Bar */}
      <header className="shrink-0 flex items-center justify-between gap-4 px-5 lg:px-7 h-16 nx-glass border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap"
          >
            Menu
          </button>
          <h1 className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)] truncate">
            AI Document Intelligence &amp; Study Lab
          </h1>
          <div className="hidden md:flex items-center gap-2 text-xs text-[var(--text-muted)] tabular-nums whitespace-nowrap">
            <span aria-hidden="true">·</span>
            <span>Gemini Flash</span>
            {batchDocs.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--accent-primary)] font-medium">
                  {batchDocs.length} / 5 file{batchDocs.length === 1 ? '' : 's'}
                </span>
              </>
            )}
            {primaryDoc && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--text-primary)] truncate max-w-[180px]">
                  {primaryDoc.fileName}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(primaryDoc.sizeBytes)}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {batchDocs.length > 0 && batchDocs.length < 5 && (
            <button
              type="button"
              onClick={() => primaryInputRef.current?.click()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap nx-pressable"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Add File ({batchDocs.length}/5)
            </button>
          )}
          <button
            type="button"
            onClick={() => primaryInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            {batchDocs.length > 0 ? 'Add / Upload Files' : 'Upload Files (1–5)'}
          </button>
          <input
            ref={primaryInputRef}
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.webp,.md,.markdown,.txt,.csv"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) handleUploadBatch(e.target.files, false);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      {/* Split-Screen Workspace Body */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 lg:p-5 max-w-[1600px] w-full mx-auto overflow-hidden">
        {/* LEFT PANE: Interactive Document Viewer + Batch Switcher */}
        <section
          className="lg:col-span-6 flex flex-col min-h-[360px] h-full gap-2.5 overflow-hidden"
          aria-label="Interactive document viewer"
        >
          {/* Multi-Document Batch Bar (1-5 files) */}
          {batchDocs.length > 0 && actionMode !== 'compare' && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0">
              {batchDocs.map((doc) => {
                const isActive = primaryDoc?.id === doc.id;
                return (
                  <div
                    key={doc.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs shrink-0 nx-ease ${
                      isActive
                        ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setPrimaryDoc(doc)}
                      className="truncate max-w-[140px] font-medium text-left"
                      title={doc.fileName}
                    >
                      {doc.fileName}
                    </button>
                    <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                      {doc.pageCount}p
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveBatchDoc(doc.id)}
                      className="text-[var(--text-muted)] hover:text-rose-500"
                      aria-label={`Remove ${doc.fileName}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {!primaryDoc && actionMode !== 'compare' ? (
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
                  handleUploadBatch(e.dataTransfer.files, false);
                }
              }}
              onClick={() => primaryInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  primaryInputRef.current?.click();
                }
              }}
              className={`flex-1 cursor-pointer rounded-[20px] border-2 border-dashed flex flex-col items-center justify-center p-8 text-center nx-ease ${
                isDragging
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] mb-4">
                <Upload className="w-6 h-6" />
              </div>
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Drop up to 5 PDFs, scanned receipts, or chapters
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1.5 max-w-sm leading-relaxed">
                Supports multi-page PDFs, PNG/JPG receipts, Markdown, CSV, and TXT files. Click any citation badge on the right to jump straight to that file and highlight the exact quote.
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleLoadSampleReport();
                }}
                className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-pressable"
              >
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Load Sample Multi-Page Report
              </button>
            </div>
          ) : actionMode === 'compare' && (activeDocA || compareDocB) ? (
            <div className="flex flex-col h-full gap-2.5 overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-1 shrink-0">
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  Contract &amp; Version Viewer
                </span>
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
                  {[
                    { id: 'dual' as const, label: 'Side-by-Side' },
                    { id: 'a' as const, label: 'Doc A' },
                    { id: 'b' as const, label: 'Doc B' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCompareViewerTab(tab.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium nx-ease ${
                        compareViewerTab === tab.id
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div
                className={`flex-1 min-h-0 grid gap-3 overflow-hidden ${
                  compareViewerTab === 'dual' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {(compareViewerTab === 'dual' || compareViewerTab === 'a') && (
                  <div className="min-h-0 h-full overflow-hidden">
                    <PdfInteractiveViewer
                      documentFile={activeDocA}
                      jumpTarget={jumpTargetA}
                      compact={compareViewerTab === 'dual'}
                      label="Doc A"
                    />
                  </div>
                )}
                {(compareViewerTab === 'dual' || compareViewerTab === 'b') && (
                  <div className="min-h-0 h-full overflow-hidden">
                    <PdfInteractiveViewer
                      documentFile={compareDocB}
                      jumpTarget={jumpTargetB}
                      compact={compareViewerTab === 'dual'}
                      label="Doc B"
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-hidden">
              <PdfInteractiveViewer
                documentFile={primaryDoc}
                jumpTarget={jumpTargetA}
              />
            </div>
          )}
        </section>

        {/* RIGHT PANE: AI Intelligence Co-Pilot + Study & Quiz Lab */}
        <section
          className="lg:col-span-6 flex flex-col h-full min-h-0 rounded-[20px] nx-card overflow-hidden"
          aria-label="AI document intelligence assistant"
        >
          {/* Multi-Tab AI Action Bar */}
          <div className="shrink-0 p-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              <button
                type="button"
                onClick={() => runSummary(false)}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium border nx-ease whitespace-nowrap ${
                  actionMode === 'summary'
                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <FileSearch className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                <span>Summary</span>
              </button>

              <button
                type="button"
                onClick={() => setActionMode('qa')}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium border nx-ease whitespace-nowrap ${
                  actionMode === 'qa'
                    ? 'bg-[var(--accent-soft-alt)] border-[var(--accent-secondary)]/45 text-[var(--accent-secondary)]'
                    : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <MessageSquareQuote className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" />
                <span>Q&amp;A Cite</span>
              </button>

              <button
                type="button"
                onClick={() => runExtractTables(false)}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium border nx-ease whitespace-nowrap ${
                  actionMode === 'tables'
                    ? 'bg-[var(--accent-soft-alt)] border-[var(--accent-secondary)]/45 text-[var(--accent-secondary)]'
                    : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" />
                <span>Tables X-Ray</span>
              </button>

              <button
                type="button"
                onClick={() => setActionMode('compare')}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium border nx-ease whitespace-nowrap ${
                  actionMode === 'compare'
                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <GitCompare className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                <span>Compare</span>
              </button>

              <button
                type="button"
                onClick={() => setActionMode('study')}
                className={`col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium border nx-ease whitespace-nowrap ${
                  actionMode === 'study'
                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                <span>Study Lab</span>
              </button>
            </div>
          </div>

          {/* Offline Banner */}
          {!isOnline && actionMode !== 'study' && (
            <div className="mx-4 mt-4 p-3.5 rounded-xl bg-[var(--accent-status-soft)] border border-[var(--accent-status-border)] flex items-start gap-2.5 text-xs text-[var(--text-primary)] shrink-0">
              <WifiOff className="w-4 h-4 text-[var(--accent-status)] shrink-0 mt-0.5" />
              <div>
                Offline Mode: Local PDF &amp; Reader tools active; reconnect for Gemini AI.
              </div>
            </div>
          )}

          {/* Error / Rate-Limit Banner */}
          {errorMsg && (
            <div
              className={`mx-4 mt-4 p-3.5 rounded-xl border flex flex-col gap-2.5 text-xs shrink-0 ${
                rateLimitSeconds !== null || errorMsg.toLowerCase().includes('limit reached')
                  ? 'bg-[var(--accent-status-soft)] border-[var(--accent-status-border)] text-[var(--text-primary)]'
                  : 'bg-rose-500/12 border-rose-500/35 text-rose-500'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    rateLimitSeconds !== null || errorMsg.toLowerCase().includes('limit reached')
                      ? 'text-[var(--accent-status)]'
                      : 'text-rose-500'
                  }`}
                />
                <div className="flex-1 leading-relaxed">{errorMsg}</div>
              </div>
              {(rateLimitSeconds !== null || errorMsg.toLowerCase().includes('limit reached')) && (
                <div className="flex flex-wrap items-center justify-between gap-2 pl-6">
                  <span className="font-mono text-[11px] text-[var(--accent-status)] tabular-nums">
                    {rateLimitSeconds !== null
                      ? `Retry available in ${rateLimitSeconds}s`
                      : 'Public quota reached'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent('omnidoc:open-vault-modal', {
                          detail: { tab: 'security' },
                        })
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] hover:opacity-90 border border-[var(--accent-border)] text-[11px] font-semibold text-[var(--accent-primary)] transition-colors cursor-pointer"
                  >
                    Use Custom Gemini API Key (BYOK)
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Scrollable AI Output Content */}
          <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
            {/* ACTION A: EXECUTIVE SUMMARY WITH [FILE - PAGE X] CITATIONS */}
            {actionMode === 'summary' && (
              <div className="space-y-5">
                {batchDocs.length === 0 ? (
                  <EmptyAiPrompt
                    title="Executive Summary with [File - Page X] Citations"
                    description="Upload 1 to 5 PDFs, scanned receipts, or reports to generate a cited executive summary where clicking any badge jumps the viewer straight to that file and page."
                    onUpload={() => primaryInputRef.current?.click()}
                    onLoadSample={handleLoadSampleReport}
                  />
                ) : loadingAction === 'summary' ? (
                  <AiLoadingState label="Analyzing document pages and extracting [File - Page X] citations..." />
                ) : !summaryResult ? (
                  <div className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-6 text-center space-y-3">
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      Ready to summarize {batchDocs.length === 1 ? `"${batchDocs[0].fileName}"` : `${batchDocs.length} uploaded documents`}
                    </p>
                    <button
                      type="button"
                      disabled={!isOnline}
                      onClick={() => runSummary(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable disabled:opacity-40 text-xs font-semibold"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Generate Executive Summary
                    </button>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="text-xs text-[var(--accent-primary)] font-medium">
                          {summaryResult.documentType}
                        </div>
                        <h2 className="font-display text-lg font-semibold text-[var(--text-primary)] mt-0.5">
                          {summaryResult.title}
                        </h2>
                        <AiTransparencyBadge />
                      </div>
                      <button
                        type="button"
                        disabled={!isOnline}
                        onClick={() => runSummary(true)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] text-xs text-[var(--text-secondary)] shrink-0"
                        title="Regenerate summary"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Refresh
                      </button>
                    </div>

                    <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                      {summaryResult.overview}
                    </p>

                    {summaryResult.keyMetrics.length > 0 && (
                      <div className="space-y-2.5">
                        <h3 className="text-xs font-semibold text-[var(--text-muted)]">
                          Key Metrics
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {summaryResult.keyMetrics.map((metric, idx) => (
                            <div
                              key={idx}
                              className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3.5 flex items-start justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="text-xs text-[var(--text-muted)] truncate">
                                  {metric.label}
                                </div>
                                <div className="mt-1 font-mono tabular-nums text-base font-semibold text-[var(--text-primary)]">
                                  {metric.value}
                                </div>
                              </div>
                              <PageJumpBadge
                                fileName={metric.fileName}
                                page={metric.pageNumber}
                                showFile={batchDocs.length > 1}
                                onJump={(pg) => jumpToDocCitation(metric.fileName, pg)}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {summaryResult.keyFindings.length > 0 && (
                      <div className="space-y-3">
                        <h3 className="text-xs font-semibold text-[var(--text-muted)]">
                          Key Findings
                        </h3>
                        <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                          {summaryResult.keyFindings.map((finding, idx) => (
                            <div key={idx} className="p-4 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                                  {finding.heading}
                                </h4>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {finding.pageNumbers.map((pg, pIdx) => (
                                    <PageJumpBadge
                                      key={`${pg}-${pIdx}`}
                                      fileName={finding.fileName}
                                      page={pg}
                                      showFile={batchDocs.length > 1}
                                      onJump={(p) => jumpToDocCitation(finding.fileName, p)}
                                    />
                                  ))}
                                </div>
                              </div>
                              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                                {finding.detail}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {summaryResult.actionItems.length > 0 && (
                      <div className="space-y-2.5">
                        <h3 className="text-xs font-semibold text-[var(--text-muted)]">
                          Action Items &amp; Next Steps
                        </h3>
                        <div className="space-y-2">
                          {summaryResult.actionItems.map((act, idx) => (
                            <div
                              key={idx}
                              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 flex items-start justify-between gap-3"
                            >
                              <div className="space-y-1">
                                <div className="text-xs font-medium text-[var(--accent-secondary)]">
                                  {act.priority} Priority
                                </div>
                                <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed">
                                  {act.item}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-1 shrink-0">
                                {act.pageNumbers.map((pg, pIdx) => (
                                  <PageJumpBadge
                                    key={`${pg}-${pIdx}`}
                                    fileName={act.fileName}
                                    page={pg}
                                    showFile={batchDocs.length > 1}
                                    onJump={(p) => jumpToDocCitation(act.fileName, p)}
                                  />
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ACTION B: MULTIMODAL TABLE & INVOICE X-RAY (.XLSX / .CSV / .JSON) */}
            {actionMode === 'tables' && (
              <div className="space-y-5">
                {batchDocs.length === 0 ? (
                  <EmptyAiPrompt
                    title="Multimodal Table & Invoice X-Ray"
                    description="Upload invoices, financial PDFs, or scanned receipts to extract every tabular grid and export cleanly to Excel (.xlsx), CSV, or JSON."
                    onUpload={() => primaryInputRef.current?.click()}
                    onLoadSample={handleLoadSampleReport}
                  />
                ) : loadingAction === 'tables' ? (
                  <AiLoadingState label="Running X-Ray on tables, schedules, and receipt line items..." />
                ) : !tablesResult ? (
                  <div className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-6 text-center space-y-3">
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      Ready to extract tables &amp; line-items from {batchDocs.length} file{batchDocs.length === 1 ? '' : 's'}
                    </p>
                    <button
                      type="button"
                      disabled={!isOnline}
                      onClick={() => runExtractTables(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Run Table &amp; Invoice X-Ray
                    </button>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1.5">
                        <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                          Extracted Tables ({tablesResult.tables.length})
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {tablesResult.summaryNote}
                        </p>
                        <AiTransparencyBadge compact />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!isOnline}
                          onClick={() => runExtractTables(true)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Re-scan
                        </button>
                        {tablesResult.tables.length > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                exportTablesToXlsx(
                                  tablesResult.tables,
                                  `${baseFileStem}-tables.xlsx`
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5" />
                              .XLSX
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                triggerDownload(
                                  allTablesToCsvString(tablesResult.tables),
                                  `${baseFileStem}-all-tables.csv`,
                                  'text/csv;charset=utf-8'
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] hover:bg-[var(--accent-soft-alt)] text-[var(--accent-primary)] text-xs font-semibold nx-ease"
                            >
                              <Download className="w-3.5 h-3.5" />
                              .CSV
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                triggerDownload(
                                  JSON.stringify(tablesResult, null, 2),
                                  `${baseFileStem}-tables.json`,
                                  'application/json'
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-ease"
                            >
                              <FileJson className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                              .JSON
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {tablesResult.tables.length === 0 ? (
                      <div className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
                        No structured tables or invoice grids were detected.
                      </div>
                    ) : (
                      tablesResult.tables.map((table, idx) => (
                        <div
                          key={idx}
                          className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 overflow-hidden"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                {table.tableName}
                              </span>
                              <PageJumpBadge
                                fileName={table.fileName}
                                page={table.pageNumber}
                                showFile={batchDocs.length > 1}
                                onJump={(pg) => jumpToDocCitation(table.fileName, pg)}
                              />
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  exportTablesToXlsx(
                                    [table],
                                    `${table.tableName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.xlsx`
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] hover:text-[var(--accent-primary)] text-[11px] font-medium text-[var(--text-primary)] nx-ease"
                              >
                                XLSX
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerDownload(
                                    tableToCsvString(table),
                                    `${table.tableName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`,
                                    'text/csv;charset=utf-8'
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] hover:text-[var(--accent-primary)] text-[11px] font-medium text-[var(--text-primary)] nx-ease"
                              >
                                CSV
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerDownload(
                                    JSON.stringify(table, null, 2),
                                    `${table.tableName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`,
                                    'application/json'
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] nx-ease"
                              >
                                JSON
                              </button>
                            </div>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                                  {table.headers.map((h, hIdx) => (
                                    <th
                                      key={hIdx}
                                      className="px-3.5 py-2.5 font-semibold text-[var(--text-secondary)] whitespace-nowrap"
                                    >
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[var(--border-hairline)]">
                                {table.rows.map((row, rIdx) => (
                                  <tr
                                    key={rIdx}
                                    className="hover:bg-[var(--bg-subtle)]/70 nx-ease"
                                  >
                                    {row.map((cell, cIdx) => (
                                      <td
                                        key={cIdx}
                                        className="px-3.5 py-2.5 text-[var(--text-primary)] font-mono tabular-nums whitespace-nowrap"
                                      >
                                        {cell}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ACTION C: COLOR-CODED CONTRACT & VERSION COMPARE */}
            {actionMode === 'compare' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Document A Slot */}
                  <div className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--accent-primary)]">
                        Document A (Baseline)
                      </span>
                      <button
                        type="button"
                        onClick={() => compareAInputRef.current?.click()}
                        className="text-xs text-[var(--text-secondary)] hover:text-[var(--accent-primary)] underline"
                      >
                        {activeDocA ? 'Replace' : 'Choose File'}
                      </button>
                      <input
                        ref={compareAInputRef}
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.webp,.md,.markdown,.txt"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadCompareDoc('a', file);
                          e.target.value = '';
                        }}
                      />
                    </div>
                    {activeDocA ? (
                      <div className="text-xs text-[var(--text-primary)] truncate" title={activeDocA.fileName}>
                        {activeDocA.fileName} ·{' '}
                        <span className="text-[var(--text-muted)] font-mono tabular-nums">
                          {activeDocA.pageCount}p
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => compareAInputRef.current?.click()}
                        className="w-full py-3 rounded-xl border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
                      >
                        Upload Document A
                      </button>
                    )}
                  </div>

                  {/* Document B Slot */}
                  <div className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--accent-secondary)]">
                        Document B (Revision)
                      </span>
                      <button
                        type="button"
                        onClick={() => compareBInputRef.current?.click()}
                        className="text-xs text-[var(--text-secondary)] hover:text-[var(--accent-secondary)] underline"
                      >
                        {compareDocB ? 'Replace' : 'Choose File'}
                      </button>
                      <input
                        ref={compareBInputRef}
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.webp,.md,.markdown,.txt"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadCompareDoc('b', file);
                          e.target.value = '';
                        }}
                      />
                    </div>
                    {compareDocB ? (
                      <div className="text-xs text-[var(--text-primary)] truncate" title={compareDocB.fileName}>
                        {compareDocB.fileName} ·{' '}
                        <span className="text-[var(--text-muted)] font-mono tabular-nums">
                          {compareDocB.pageCount}p
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => compareBInputRef.current?.click()}
                        className="w-full py-3 rounded-xl border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
                      >
                        Upload Document B to Compare
                      </button>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!activeDocA || !compareDocB || loadingAction === 'compare' || !isOnline}
                  onClick={runCompare}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl nx-btn-primary nx-pressable disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold"
                >
                  {loadingAction === 'compare' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Analyzing Clause-by-Clause Diff...
                    </>
                  ) : (
                    <>
                      <GitCompare className="w-4 h-4" />
                      Compare Versions &amp; Highlight Risks
                    </>
                  )}
                </button>

                {compareResult && (
                  <div className="space-y-4">
                    <div className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                          Comparison Verdict
                        </h3>
                        <AiTransparencyBadge compact />
                      </div>
                      <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed">
                        {compareResult.summary}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {compareResult.similarityOverview}
                      </p>
                    </div>

                    <div className="space-y-3">
                      <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
                        Clause-by-Clause Redline ({compareResult.differences.length})
                      </h3>

                      {compareResult.differences.map((diff, idx) => {
                        const isAddedRisk = /added|risk/i.test(diff.category);
                        const isChangedNum = /number|numeric|price/i.test(diff.category);
                        const isRemoved = /removed|deleted/i.test(diff.category);

                        const cardTint = isAddedRisk
                          ? 'border-rose-500/40 bg-rose-500/10'
                          : isChangedNum
                            ? 'border-[var(--accent-status-border)] bg-[var(--accent-status-soft)]'
                            : isRemoved
                              ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]';

                        const categoryColor = isAddedRisk
                          ? 'text-rose-500'
                          : isChangedNum
                            ? 'text-[var(--accent-status)]'
                            : isRemoved
                              ? 'text-[var(--accent-primary)]'
                              : 'text-[var(--accent-secondary)]';

                        return (
                          <div key={idx} className={`rounded-[20px] border p-4 space-y-3 ${cardTint}`}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                                {diff.topic}
                              </h4>
                              <div className="flex items-center gap-2 text-xs">
                                <span className={`font-semibold ${categoryColor}`}>
                                  {diff.category}
                                </span>
                                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                                <span
                                  className={
                                    /high|major/i.test(diff.severity)
                                      ? 'text-rose-500 font-semibold'
                                      : /medium|moderate/i.test(diff.severity)
                                        ? 'text-[var(--accent-status)] font-semibold'
                                        : 'text-[var(--accent-primary)] font-medium'
                                  }
                                >
                                  {diff.severity}
                                </span>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                              <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 space-y-1.5">
                                <div className="flex items-center justify-between">
                                  <span className="font-medium text-[var(--accent-primary)]">Doc A</span>
                                  <PageJumpBadge
                                    page={diff.docAPage}
                                    label={`A p.${diff.docAPage}`}
                                    onJump={(pg) =>
                                      setJumpTargetA({
                                        page: Math.max(1, pg),
                                        quote: diff.docAExcerpt,
                                        nonce: Date.now() + Math.random(),
                                      })
                                    }
                                  />
                                </div>
                                <p className="text-[var(--text-secondary)] leading-relaxed">
                                  {diff.docAExcerpt}
                                </p>
                              </div>

                              <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 space-y-1.5">
                                <div className="flex items-center justify-between">
                                  <span className="font-medium text-[var(--accent-secondary)]">Doc B</span>
                                  <PageJumpBadge
                                    page={diff.docBPage}
                                    label={`B p.${diff.docBPage}`}
                                    onJump={(pg) => jumpToPageB(pg, diff.docBExcerpt)}
                                  />
                                </div>
                                <p className="text-[var(--text-secondary)] leading-relaxed">
                                  {diff.docBExcerpt}
                                </p>
                              </div>
                            </div>

                            <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                              {diff.analysis}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ACTION D: CLICK-TO-VERIFY Q&A CITATIONS */}
            {actionMode === 'qa' && (
              <div className="flex flex-col h-full min-h-[380px]">
                {batchDocs.length === 0 ? (
                  <EmptyAiPrompt
                    title="Click-to-Verify Q&A Citations"
                    description="Upload up to 5 documents and ask cross-file questions. Click any [File - Page X] badge to jump the viewer straight to that page and highlight the quoted passage."
                    onUpload={() => primaryInputRef.current?.click()}
                    onLoadSample={handleLoadSampleReport}
                  />
                ) : (
                  <div className="flex flex-col flex-1 gap-4">
                    {qaMessages.length === 0 && (
                      <div className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 space-y-3">
                        <p className="text-xs text-[var(--text-secondary)]">
                          Ask any question across{' '}
                          <span className="font-semibold text-[var(--text-primary)]">
                            {batchDocs.length === 1
                              ? batchDocs[0].fileName
                              : `${batchDocs.length} uploaded files`}
                          </span>
                          . Click any returned badge to locate and highlight the exact quote.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {[
                            'What are the total amounts or key figures?',
                            'Summarize the main obligations or action items.',
                            'Are there any deadlines, dates, or SLA thresholds?',
                          ].map((prompt) => (
                            <button
                              key={prompt}
                              type="button"
                              onClick={() => handleAskQuestion(prompt)}
                              className="px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-primary)] nx-ease text-left"
                            >
                              {prompt}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex-1 space-y-4">
                      {qaMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`rounded-[20px] p-4 ${
                            msg.role === 'user'
                              ? 'bg-[var(--bg-subtle)] border border-[var(--border-strong)] ml-6'
                              : msg.error
                                ? 'bg-rose-500/10 border border-rose-500/40 mr-2'
                                : 'bg-[var(--bg-surface)] border border-[var(--border-hairline)] mr-2'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                            <span className="text-[11px] font-medium text-[var(--text-muted)]">
                              {msg.role === 'user' ? 'Your Question' : 'Grounded Answer'}
                            </span>
                            {msg.role === 'assistant' && !msg.error && (
                              <AiTransparencyBadge compact />
                            )}
                          </div>
                          <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
                            {msg.text}
                          </p>

                          {msg.notFound && (
                            <p className="mt-2 text-xs text-[var(--accent-status)]">
                              Insufficient evidence found in the uploaded file(s) to verify a complete answer.
                            </p>
                          )}

                          {msg.citations && msg.citations.length > 0 && (
                            <div className="mt-3 pt-3 border-t border-[var(--border-hairline)] space-y-2.5">
                              <div className="text-[11px] font-semibold text-[var(--accent-primary)]">
                                Click-to-Verify Citations ({msg.citations.length})
                              </div>
                              {msg.citations.map((cit, cIdx) => (
                                <div
                                  key={cIdx}
                                  className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3 space-y-1.5"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-start gap-2 text-xs text-[var(--text-primary)] italic leading-relaxed">
                                      <Quote className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                                      <span>“{cit.exactQuote}”</span>
                                    </div>
                                    <PageJumpBadge
                                      fileName={cit.fileName || primaryDoc?.fileName}
                                      page={cit.pageNumber}
                                      showFile
                                      onJump={(pg) =>
                                        jumpToDocCitation(
                                          cit.fileName || primaryDoc?.fileName,
                                          pg,
                                          cit.exactQuote
                                        )
                                      }
                                    />
                                  </div>
                                  {cit.relevance && (
                                    <p className="text-[11px] text-[var(--text-secondary)] pl-5">
                                      {cit.relevance}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}

                      {loadingAction === 'qa' && (
                        <AiLoadingState label="Searching document(s) for exact quotes..." />
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ACTION E: AI STUDY, FLASHCARDS & QUIZ LAB */}
            {actionMode === 'study' && (
              <StudyQuizLabPanel
                documents={batchDocs}
                onJumpToReference={(fileName, pg) => jumpToDocCitation(fileName, pg)}
              />
            )}
          </div>

          {/* Sticky Q&A Input Footer when in Q&A Mode and Documents Loaded */}
          {actionMode === 'qa' && batchDocs.length > 0 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAskQuestion();
              }}
              className="shrink-0 p-3.5 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 flex items-center gap-2.5"
            >
              <input
                type="text"
                value={qaInput}
                onChange={(e) => setQaInput(e.target.value)}
                placeholder="Ask a question across your uploaded document(s)..."
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <button
                type="submit"
                disabled={!qaInput.trim() || loadingAction === 'qa' || !isOnline}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl nx-btn-primary nx-pressable disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                Ask
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};

interface PageJumpBadgeProps {
  page: number;
  fileName?: string;
  showFile?: boolean;
  label?: string;
  onJump: (page: number) => void;
}

const PageJumpBadge: React.FC<PageJumpBadgeProps> = ({
  page,
  fileName,
  showFile = false,
  label,
  onJump,
}) => {
  const shortFile = fileName
    ? fileName.length > 18
      ? `${fileName.slice(0, 15)}...`
      : fileName
    : '';
  const displayLabel =
    label ?? (showFile && shortFile ? `${shortFile} - Page ${page}` : `Page ${page}`);

  return (
    <button
      type="button"
      onClick={() => onJump(page)}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--accent-soft)] hover:bg-[var(--accent-soft-alt)] border border-[var(--accent-border)] text-[11px] font-mono tabular-nums font-medium text-[var(--accent-primary)] nx-ease whitespace-nowrap shrink-0"
      title={`Jump viewer to ${fileName ? `${fileName} ` : ''}Page ${page}`}
    >
      <span>{displayLabel}</span>
      <ExternalLink className="w-2.5 h-2.5" />
    </button>
  );
};

const AiLoadingState: React.FC<{ label: string }> = ({ label }) => (
  <div className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-6 flex items-center gap-3 text-xs text-[var(--text-secondary)]">
    <Loader2 className="w-4 h-4 text-[var(--accent-primary)] animate-spin shrink-0" />
    <span>{label}</span>
  </div>
);

const EmptyAiPrompt: React.FC<{
  title: string;
  description: string;
  onUpload: () => void;
  onLoadSample: () => void;
}> = ({ title, description, onUpload, onLoadSample }) => (
  <div className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-6 text-center space-y-4">
    <div className="space-y-1.5">
      <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">{title}</h2>
      <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
        {description}
      </p>
    </div>
    <div className="flex flex-wrap items-center justify-center gap-2.5">
      <button
        type="button"
        onClick={onUpload}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold"
      >
        <Upload className="w-3.5 h-3.5" />
        Upload Files (1–5)
      </button>
      <button
        type="button"
        onClick={onLoadSample}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-ease"
      >
        <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
        Use Sample Report
      </button>
    </div>
  </div>
);
