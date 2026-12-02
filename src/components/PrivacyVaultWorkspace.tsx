import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ShieldAlert,
  FileX2,
  Minimize2,
  Lock,
  Unlock,
  Upload,
  Download,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import type { PdfMetadataInfo, RedactionBox } from '../types';
import {
  compressPdfBytes,
  decryptFileWithPassword,
  encryptFileWithPassword,
  flattenRedactedPdf,
  inspectPdfMetadata,
  stripAllPdfMetadata,
} from '../utils/cryptoVault';
import { formatBytes } from '../utils/fileHelpers';
import { buildPdfFromTextOrMarkdown, triggerDownload } from '../utils/pdfClient';

export type VaultTab = 'redact' | 'metadata' | 'compress' | 'encrypt';

interface PrivacyVaultWorkspaceProps {
  onOpenMobileMenu: () => void;
  initialTab?: VaultTab;
  pendingFiles?: File[] | null;
  onConsumePendingFiles?: () => void;
  onNotify?: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

export const PrivacyVaultWorkspace: React.FC<PrivacyVaultWorkspaceProps> = ({
  onOpenMobileMenu,
  initialTab,
  pendingFiles,
  onConsumePendingFiles,
  onNotify,
}) => {
  const [tab, setTab] = useState<VaultTab>(initialTab || 'redact');
  const [isBusy, setIsBusy] = useState(false);
  const [redactProgress, setRedactProgress] = useState<{ cur: number; total: number } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Redaction state
  const [redactPdfBytes, setRedactPdfBytes] = useState<Uint8Array | null>(null);
  const [redactFileName, setRedactFileName] = useState('');
  const [redactNumPages, setRedactNumPages] = useState(1);
  const [redactPage, setRedactPage] = useState(1);
  const [redactions, setRedactions] = useState<RedactionBox[]>([]);
  const [draftBox, setDraftBox] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const redactCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const redactOverlayRef = useRef<HTMLDivElement | null>(null);
  const redactTaskRef = useRef<pdfjsLib.PDFDocumentLoadingTask | null>(null);
  const redactProxyRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const redactInputRef = useRef<HTMLInputElement | null>(null);

  // Metadata Stripper state
  const [metaPdfBytes, setMetaPdfBytes] = useState<Uint8Array | null>(null);
  const [metaFileName, setMetaFileName] = useState('');
  const [metaInfo, setMetaInfo] = useState<PdfMetadataInfo | null>(null);
  const [strippedInfo, setStrippedInfo] = useState<PdfMetadataInfo | null>(null);
  const metaInputRef = useRef<HTMLInputElement | null>(null);

  // Compression state
  const [compPdfBytes, setCompPdfBytes] = useState<Uint8Array | null>(null);
  const [compFileName, setCompFileName] = useState('');
  const [compQuality, setCompQuality] = useState(0.62);
  const [compScale, setCompScale] = useState(1.25);
  const [compStats, setCompStats] = useState<{
    originalSize: number;
    compressedSize: number;
    bytes: Uint8Array;
  } | null>(null);
  const compInputRef = useRef<HTMLInputElement | null>(null);

  // Web Crypto Encrypt/Decrypt state
  const [cryptoMode, setCryptoMode] = useState<'encrypt' | 'decrypt'>('encrypt');
  const [cryptoFile, setCryptoFile] = useState<{
    name: string;
    bytes: Uint8Array;
  } | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const cryptoInputRef = useRef<HTMLInputElement | null>(null);

  // Load Redaction PDF into pdfjs
  useEffect(() => {
    let cancelled = false;
    async function init() {
      if (redactTaskRef.current) {
        await redactTaskRef.current.destroy().catch(() => {});
        redactTaskRef.current = null;
      }
      redactProxyRef.current = null;
      if (!redactPdfBytes) return;

      const task = pdfjsLib.getDocument({ data: new Uint8Array(redactPdfBytes) });
      redactTaskRef.current = task;
      const pdf = await task.promise;
      if (cancelled) {
        await task.destroy().catch(() => {});
        return;
      }
      redactProxyRef.current = pdf;
      setRedactNumPages(pdf.numPages);
      setRedactPage(1);
    }
    init().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [redactPdfBytes]);

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!pendingFiles || pendingFiles.length === 0) return;
    const f = pendingFiles[0];
    onConsumePendingFiles?.();
    const lower = f.name.toLowerCase();
    if (lower.endsWith('.vault') || lower.endsWith('.nxvault')) {
      setTab('encrypt');
      setCryptoMode('decrypt');
      f.arrayBuffer()
        .then((buf) => {
          setCryptoFile({ name: f.name, bytes: new Uint8Array(buf) });
          onNotify?.('info', `Loaded "${f.name}" ready to decrypt.`);
        })
        .catch(() => {});
    } else if (lower.endsWith('.pdf')) {
      f.arrayBuffer()
        .then(async (buf) => {
          const bytes = new Uint8Array(buf);
          if (initialTab === 'metadata') {
            setTab('metadata');
            await handleInspectMetadataFile(f);
          } else if (initialTab === 'encrypt') {
            setTab('encrypt');
            setCryptoMode('encrypt');
            setCryptoFile({ name: f.name, bytes });
          } else {
            setTab('redact');
            setRedactPdfBytes(bytes);
            setRedactFileName(f.name);
            setRedactions([]);
          }
        })
        .catch(() => {});
    } else {
      setTab('encrypt');
      setCryptoMode('encrypt');
      f.arrayBuffer()
        .then((buf) => {
          setCryptoFile({ name: f.name, bytes: new Uint8Array(buf) });
        })
        .catch(() => {});
    }
  }, [pendingFiles]);

  useEffect(() => {
    let cancelled = false;
    async function render() {
      const pdf = redactProxyRef.current;
      const canvas = redactCanvasRef.current;
      if (!pdf || !canvas) return;

      const page = await pdf.getPage(redactPage);
      if (cancelled) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssVp = page.getViewport({ scale: 1.05 });
      const renderVp = page.getViewport({ scale: 1.05 * dpr });

      canvas.width = Math.max(1, Math.floor(renderVp.width));
      canvas.height = Math.max(1, Math.floor(renderVp.height));
      canvas.style.width = `${Math.floor(cssVp.width)}px`;
      canvas.style.height = `${Math.floor(cssVp.height)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: renderVp, canvas }).promise;
    }
    render().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [redactPdfBytes, redactPage, redactNumPages]);

  const handleLoadSampleConfidentialPdf = async () => {
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const sample = `# Confidential Personnel & Settlement Record

## Employee Identification
- Full Name: Morgan Ellis
- Tax / SSN Identifier: 904-55-8219
- Direct Deposit Account: 0049-8821-4402
- Compensation Adjustment: $142,500 USD

## Restricted Access Key
Internal Vault Token: NX-LIVE-9940-REDACTED-TEST
`;
      const bytes = await buildPdfFromTextOrMarkdown(sample, {
        title: 'Confidential HR Record',
        pageSize: 'a4',
        fontSize: 12,
        marginPt: 52,
      });
      setRedactPdfBytes(bytes);
      setRedactFileName('confidential-hr-record.pdf');
      setRedactions([]);
      setStatusMsg('Loaded sample confidential PDF. Drag rectangles over sensitive lines to redact.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed loading sample.');
    } finally {
      setIsBusy(false);
    }
  };

  const getRel = (clientX: number, clientY: number) => {
    const rect = redactOverlayRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  const handleFlattenRedactions = async () => {
    if (!redactPdfBytes) return;
    if (redactions.length === 0) {
      setErrorMsg('Draw at least one black-box redaction area first.');
      return;
    }
    setIsBusy(true);
    setErrorMsg(null);
    setRedactProgress({ cur: 1, total: redactNumPages });
    try {
      const out = await flattenRedactedPdf(redactPdfBytes, redactions, 2.2, (cur, total) => {
        setRedactProgress({ cur, total });
      });
      const outName = redactFileName.replace(/\.pdf$/i, '') + '-redacted-flattened.pdf';
      triggerDownload(out, outName, 'application/pdf');
      const msg = `Flattened ${redactions.length} redaction box(es) permanently into "${outName}".`;
      setStatusMsg(msg);
      onNotify?.('success', msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Redaction failed.';
      setErrorMsg(msg);
      onNotify?.('error', msg);
    } finally {
      setIsBusy(false);
      setRedactProgress(null);
    }
  };

  const handleInspectMetadataFile = async (file: File) => {
    setErrorMsg(null);
    setStrippedInfo(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const info = await inspectPdfMetadata(bytes);
      setMetaPdfBytes(bytes);
      setMetaFileName(file.name);
      setMetaInfo(info);
      setStatusMsg(`Inspected metadata for "${file.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to inspect PDF metadata.');
    }
  };

  const handleStripMetadata = async () => {
    if (!metaPdfBytes) return;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const cleanBytes = await stripAllPdfMetadata(metaPdfBytes);
      const verified = await inspectPdfMetadata(cleanBytes);
      setStrippedInfo(verified);
      const outName = metaFileName.replace(/\.pdf$/i, '') + '-stripped.pdf';
      triggerDownload(cleanBytes, outName, 'application/pdf');
      setStatusMsg(`Stripped all document & XMP metadata into "${outName}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Metadata stripping failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunCompression = async () => {
    if (!compPdfBytes) return;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const res = await compressPdfBytes(compPdfBytes, compQuality, compScale);
      setCompStats({
        originalSize: res.originalSize,
        compressedSize: res.compressedSize,
        bytes: res.compressedBytes,
      });
      setStatusMsg(
        `Compressed "${compFileName}" from ${formatBytes(res.originalSize)} to ${formatBytes(res.compressedSize)}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Compression failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunCrypto = async () => {
    if (!cryptoFile) return;
    setErrorMsg(null);
    setStatusMsg(null);

    if (cryptoMode === 'encrypt') {
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      setIsBusy(true);
      try {
        const encrypted = await encryptFileWithPassword(
          cryptoFile.bytes,
          cryptoFile.name,
          password
        );
        const outName = `${cryptoFile.name}.vault`;
        triggerDownload(encrypted, outName, 'application/octet-stream');
        const msg = `Encrypted "${cryptoFile.name}" using AES-256-GCM into "${outName}".`;
        setStatusMsg(msg);
        onNotify?.('success', msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Encryption failed.');
      } finally {
        setIsBusy(false);
      }
    } else {
      setIsBusy(true);
      try {
        const { fileName: restoredName, data } = await decryptFileWithPassword(
          cryptoFile.bytes,
          password
        );
        triggerDownload(data, restoredName, 'application/octet-stream');
        const msg = `Decrypted "${cryptoFile.name}" back to "${restoredName}".`;
        setStatusMsg(msg);
        onNotify?.('success', msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Decryption failed.');
      } finally {
        setIsBusy(false);
      }
    }
  };

  const pageRedactions = redactions.filter((r) => r.pageNumber === redactPage);

  return (
    <div className="flex flex-col min-h-full bg-[var(--bg-canvas)]">
      {/* Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-4 px-5 lg:px-7 h-16 nx-glass border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden px-2.5 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap"
          >
            Menu
          </button>
          <h1 className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)] truncate">
            Privacy, Redaction &amp; Compression Vault
          </h1>
          <div className="hidden md:flex items-center gap-2 text-xs text-[var(--text-muted)] whitespace-nowrap">
            <span aria-hidden="true">·</span>
            <span>Zero-Upload Security</span>
            <span aria-hidden="true">·</span>
            <span>Web Crypto AES-256-GCM</span>
          </div>
        </div>
      </header>

      <div className="flex-1 px-5 lg:px-7 py-5 space-y-5 max-w-[1440px] w-full mx-auto">
        {/* Segmented Vault Tools */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] overflow-x-auto max-w-full">
            {[
              { id: 'redact' as VaultTab, label: 'Black-Box Redaction', icon: ShieldAlert },
              { id: 'metadata' as VaultTab, label: 'Strip Metadata', icon: FileX2 },
              { id: 'compress' as VaultTab, label: 'Compress PDF', icon: Minimize2 },
              { id: 'encrypt' as VaultTab, label: 'Encrypt / Decrypt File', icon: Lock },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium nx-ease whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--accent-border)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {(statusMsg || errorMsg) && (
            <div
              className={`px-3.5 py-2 rounded-xl text-xs font-medium border ${
                errorMsg
                  ? 'bg-rose-500/12 border-rose-500/35 text-rose-500'
                  : 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
              }`}
            >
              {errorMsg || statusMsg}
            </div>
          )}
        </div>

        {/* TAB A: PERMANENT BLACK-BOX REDACTION */}
        {tab === 'redact' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-8 space-y-4">
              {!redactPdfBytes ? (
                <div className="rounded-[20px] border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/70 py-16 px-6 text-center space-y-4">
                  <ShieldAlert className="w-9 h-9 text-rose-500 mx-auto" />
                  <div className="space-y-1">
                    <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                      Permanent Pixel-Flattened Redaction
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                      Draw solid black boxes over sensitive text or numbers. Exporting rasterizes and flattens every page so redacted text cannot be copied or recovered.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => redactInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Select PDF to Redact
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadSampleConfidentialPdf}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-ease"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      Load Sample Confidential PDF
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-[20px] nx-card">
                    <span className="text-xs text-[var(--text-secondary)]">
                      Click and drag on the document to draw permanent black-box redactions.
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={redactPage <= 1}
                        onClick={() => setRedactPage((p) => Math.max(1, p - 1))}
                        className="p-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-primary)] disabled:opacity-35"
                        aria-label="Previous page"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-mono tabular-nums text-[var(--text-primary)]">
                        {redactPage} / {redactNumPages}
                      </span>
                      <button
                        type="button"
                        disabled={redactPage >= redactNumPages}
                        onClick={() => setRedactPage((p) => Math.min(redactNumPages, p + 1))}
                        className="p-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-primary)] disabled:opacity-35"
                        aria-label="Next page"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="overflow-auto rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 flex justify-center">
                    <div className="relative inline-block shadow-2xl select-none">
                      <canvas ref={redactCanvasRef} className="block bg-white rounded-sm" />
                      <div
                        ref={redactOverlayRef}
                        onPointerDown={(e) => {
                          const pt = getRel(e.clientX, e.clientY);
                          setDraftBox({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
                        }}
                        onPointerMove={(e) => {
                          if (!draftBox) return;
                          const pt = getRel(e.clientX, e.clientY);
                          setDraftBox((d) => (d ? { ...d, curX: pt.x, curY: pt.y } : null));
                        }}
                        onPointerUp={() => {
                          if (!draftBox) return;
                          const x = Math.min(draftBox.startX, draftBox.curX);
                          const y = Math.min(draftBox.startY, draftBox.curY);
                          const w = Math.abs(draftBox.curX - draftBox.startX);
                          const h = Math.abs(draftBox.curY - draftBox.startY);
                          if (w > 0.015 && h > 0.01) {
                            setRedactions((prev) => [
                              ...prev,
                              {
                                id: `red-${Date.now()}`,
                                pageNumber: redactPage,
                                xRatio: x,
                                yRatio: y,
                                wRatio: w,
                                hRatio: h,
                              },
                            ]);
                          }
                          setDraftBox(null);
                        }}
                        className="absolute inset-0 cursor-crosshair"
                      >
                        {pageRedactions.map((box) => (
                          <div
                            key={box.id}
                            style={{
                              left: `${box.xRatio * 100}%`,
                              top: `${box.yRatio * 100}%`,
                              width: `${box.wRatio * 100}%`,
                              height: `${box.hRatio * 100}%`,
                            }}
                            className="absolute bg-black border border-rose-500/80 group"
                          >
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={() =>
                                setRedactions((prev) => prev.filter((r) => r.id !== box.id))
                              }
                              className="opacity-0 group-hover:opacity-100 absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] flex items-center justify-center"
                              aria-label="Remove redaction box"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                        {draftBox && (
                          <div
                            style={{
                              left: `${Math.min(draftBox.startX, draftBox.curX) * 100}%`,
                              top: `${Math.min(draftBox.startY, draftBox.curY) * 100}%`,
                              width: `${Math.abs(draftBox.curX - draftBox.startX) * 100}%`,
                              height: `${Math.abs(draftBox.curY - draftBox.startY) * 100}%`,
                            }}
                            className="absolute bg-black/80 border border-rose-400 pointer-events-none"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
              <input
                ref={redactInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setRedactPdfBytes(new Uint8Array(await f.arrayBuffer()));
                    setRedactFileName(f.name);
                    setRedactions([]);
                  }
                  e.target.value = '';
                }}
              />
            </div>

            <aside className="xl:col-span-4 rounded-[20px] nx-card p-5 space-y-4">
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Redaction Queue ({redactions.length})
              </h2>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Flattening converts every page into rasterized images with burned-in black boxes and zero metadata, guaranteeing redacted text is permanently destroyed.
              </p>

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {redactions.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No redaction regions drawn yet.</p>
                ) : (
                  redactions.map((box, idx) => (
                    <div
                      key={box.id}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs"
                    >
                      <span className="font-mono tabular-nums text-[var(--text-primary)]">
                        Box #{idx + 1} · Page {box.pageNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRedactions((prev) => prev.filter((r) => r.id !== box.id))
                        }
                        className="text-[var(--text-muted)] hover:text-rose-500"
                        aria-label="Delete redaction"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              {redactProgress && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono text-[var(--text-secondary)] tabular-nums">
                    <span>Flattening page pixels...</span>
                    <span>
                      Page {redactProgress.cur} of {redactProgress.total}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      className="h-full bg-rose-500 transition-all"
                      style={{
                        width: `${Math.round((redactProgress.cur / Math.max(1, redactProgress.total)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  disabled={!redactPdfBytes || redactions.length === 0 || isBusy}
                  onClick={handleFlattenRedactions}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold nx-pressable"
                >
                  <Download className="w-4 h-4" />
                  {isBusy ? 'Flattening Redactions...' : 'Flatten & Download Redacted PDF'}
                </button>
                {redactPdfBytes && (
                  <button
                    type="button"
                    onClick={() => redactInputRef.current?.click()}
                    className="w-full py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-border)]"
                  >
                    Choose Different PDF
                  </button>
                )}
              </div>
            </aside>
          </div>
        )}

        {/* TAB B: STRIP ALL PDF METADATA */}
        {tab === 'metadata' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 rounded-[20px] nx-card p-6 space-y-4">
              <div className="flex items-center gap-2">
                <FileX2 className="w-5 h-5 text-[var(--accent-primary)]" />
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  PDF Metadata Sanitizer
                </h2>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Inspect and permanently remove Author, Creator, Producer, Title, Keywords, Creation/Modification timestamps, and hidden XMP XML streams before sharing files.
              </p>

              <button
                type="button"
                onClick={() => metaInputRef.current?.click()}
                className="w-full py-8 rounded-xl border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--accent-border)] bg-[var(--bg-subtle)] flex flex-col items-center gap-2 text-xs text-[var(--text-primary)] nx-ease"
              >
                <Upload className="w-6 h-6 text-[var(--accent-primary)]" />
                <span>{metaFileName || 'Click to upload a PDF to inspect metadata'}</span>
              </button>
              <input
                ref={metaInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleInspectMetadataFile(f);
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                disabled={!metaPdfBytes || isBusy}
                onClick={handleStripMetadata}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl nx-btn-primary nx-pressable disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                Scrub &amp; Download Clean PDF
              </button>
            </div>

            <div className="lg:col-span-7 rounded-[20px] nx-card overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Embedded Metadata Audit
                </h3>
                {strippedInfo && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-primary)]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Sanitized
                  </span>
                )}
              </div>

              {!metaInfo ? (
                <div className="p-10 text-center text-xs text-[var(--text-muted)]">
                  Upload a PDF on the left to inspect its embedded Info dictionary and XMP stream.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                      <th className="px-4 py-2.5 font-medium">Property</th>
                      <th className="px-4 py-2.5 font-medium">Original Value</th>
                      {strippedInfo && (
                        <th className="px-4 py-2.5 font-medium text-[var(--accent-primary)]">
                          After Stripping
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)] font-mono">
                    {(
                      [
                        ['Title', metaInfo.title, strippedInfo?.title],
                        ['Author', metaInfo.author, strippedInfo?.author],
                        ['Subject', metaInfo.subject, strippedInfo?.subject],
                        ['Keywords', metaInfo.keywords, strippedInfo?.keywords],
                        ['Creator', metaInfo.creator, strippedInfo?.creator],
                        ['Producer', metaInfo.producer, strippedInfo?.producer],
                        ['Created', metaInfo.creationDate, strippedInfo?.creationDate],
                        ['Modified', metaInfo.modificationDate, strippedInfo?.modificationDate],
                        [
                          'XMP Stream',
                          metaInfo.hasXmpMetadata ? 'Present' : 'None',
                          strippedInfo
                            ? strippedInfo.hasXmpMetadata
                              ? 'Present'
                              : 'Removed'
                            : undefined,
                        ],
                      ] as const
                    ).map(([label, origVal, cleanVal]) => (
                      <tr key={label} className="hover:bg-[var(--bg-subtle)]/60">
                        <td className="px-4 py-2.5 text-[var(--text-secondary)]">{label}</td>
                        <td className="px-4 py-2.5 text-[var(--text-primary)] break-all">
                          {origVal || <span className="text-[var(--text-muted)]">—</span>}
                        </td>
                        {strippedInfo && (
                          <td className="px-4 py-2.5 text-[var(--accent-primary)]">
                            {cleanVal || 'Cleared'}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* TAB C: COMPRESS PDF */}
        {tab === 'compress' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 rounded-[20px] nx-card p-6 space-y-5">
              <div className="flex items-center gap-2">
                <Minimize2 className="w-5 h-5 text-[var(--accent-primary)]" />
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Client-Side PDF Size Optimizer
                </h2>
              </div>

              <button
                type="button"
                onClick={() => compInputRef.current?.click()}
                className="w-full py-10 rounded-xl border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--accent-border)] bg-[var(--bg-subtle)] flex flex-col items-center gap-2 text-xs text-[var(--text-primary)] nx-ease"
              >
                <Upload className="w-6 h-6 text-[var(--accent-primary)]" />
                <span>
                  {compFileName
                    ? `${compFileName} (${formatBytes(compPdfBytes?.byteLength || 0)})`
                    : 'Click to select a large PDF to compress'}
                </span>
              </button>
              <input
                ref={compInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setCompPdfBytes(new Uint8Array(await f.arrayBuffer()));
                    setCompFileName(f.name);
                    setCompStats(null);
                  }
                  e.target.value = '';
                }}
              />

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs text-[var(--text-secondary)] mb-1.5 tabular-nums">
                    <span>Embedded Image JPEG Quality</span>
                    <span className="font-mono font-semibold text-[var(--accent-primary)]">
                      {Math.round(compQuality * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={0.85}
                    step={0.05}
                    value={compQuality}
                    onChange={(e) => setCompQuality(parseFloat(e.target.value))}
                    className="w-full accent-[var(--accent-primary)]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1.5">
                    Raster Target Resolution
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { scale: 1.0, label: '1.0x Compact' },
                      { scale: 1.25, label: '1.25x Balanced' },
                      { scale: 1.5, label: '1.5x Sharp' },
                    ].map((opt) => (
                      <button
                        key={opt.scale}
                        type="button"
                        onClick={() => setCompScale(opt.scale)}
                        className={`py-2 rounded-xl border text-xs font-medium nx-ease ${
                          compScale === opt.scale
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={!compPdfBytes || isBusy}
                onClick={handleRunCompression}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl nx-btn-primary nx-pressable disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold"
              >
                <Minimize2 className="w-4 h-4" />
                {isBusy ? 'Compressing Pages...' : 'Compress PDF Now'}
              </button>
            </div>

            <div className="lg:col-span-6 rounded-[20px] nx-card p-6 space-y-4">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Compression Summary
              </h3>
              {!compStats ? (
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Select a PDF and click Compress PDF Now to re-encode embedded visual pages and optimize object streams locally.
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3.5">
                      <div className="text-[11px] text-[var(--text-muted)]">Original Size</div>
                      <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[var(--text-primary)]">
                        {formatBytes(compStats.originalSize)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3.5">
                      <div className="text-[11px] text-[var(--text-muted)]">Compressed</div>
                      <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[var(--accent-primary)]">
                        {formatBytes(compStats.compressedSize)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3.5">
                      <div className="text-[11px] text-[var(--text-muted)]">Reduction</div>
                      <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[var(--accent-secondary)]">
                        {Math.round(
                          ((compStats.originalSize - compStats.compressedSize) /
                            Math.max(1, compStats.originalSize)) *
                            100
                        )}
                        %
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      triggerDownload(
                        compStats.bytes,
                        compFileName.replace(/\.pdf$/i, '') + '-compressed.pdf',
                        'application/pdf'
                      )
                    }
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold"
                  >
                    <Download className="w-4 h-4" />
                    Download Compressed PDF
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB D: WEB CRYPTO FILE ENCRYPT / DECRYPT */}
        {tab === 'encrypt' && (
          <div className="max-w-2xl mx-auto rounded-[20px] nx-card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Browser Web Crypto AES-256-GCM Vault
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  PBKDF2-SHA256 key derivation (250,000 rounds) + authenticated AES-256-GCM encryption.
                </p>
              </div>
              <div className="inline-flex p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => setCryptoMode('encrypt')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium nx-ease ${
                    cryptoMode === 'encrypt'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  Encrypt
                </button>
                <button
                  type="button"
                  onClick={() => setCryptoMode('decrypt')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium nx-ease ${
                    cryptoMode === 'decrypt'
                      ? 'bg-[var(--accent-soft-alt)] text-[var(--accent-secondary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Decrypt
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => cryptoInputRef.current?.click()}
              className="w-full py-9 rounded-xl border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--accent-border)] bg-[var(--bg-subtle)] flex flex-col items-center gap-2 text-xs text-[var(--text-primary)] nx-ease"
            >
              <Upload className="w-6 h-6 text-[var(--accent-primary)]" />
              <span>
                {cryptoFile
                  ? `${cryptoFile.name} (${formatBytes(cryptoFile.bytes.byteLength)})`
                  : cryptoMode === 'encrypt'
                    ? 'Select any PDF, DOCX, ZIP, or image to encrypt'
                    : 'Select a .vault or .nxvault encrypted file to decrypt'}
              </span>
            </button>
            <input
              ref={cryptoInputRef}
              type="file"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setCryptoFile({
                    name: f.name,
                    bytes: new Uint8Array(await f.arrayBuffer()),
                  });
                  if (f.name.endsWith('.vault') || f.name.endsWith('.nxvault')) {
                    setCryptoMode('decrypt');
                  }
                }
                e.target.value = '';
              }}
            />

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Vault Passphrase
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter strong passphrase (min 4 chars)..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              {cryptoMode === 'encrypt' && (
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1">
                    Confirm Passphrase
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter passphrase..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!cryptoFile || !password || isBusy}
              onClick={handleRunCrypto}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl nx-btn-primary nx-pressable disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold"
            >
              {cryptoMode === 'encrypt' ? (
                <>
                  <Lock className="w-4 h-4" />
                  Encrypt &amp; Download .vault
                </>
              ) : (
                <>
                  <Unlock className="w-4 h-4" />
                  Decrypt &amp; Restore Original File
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
