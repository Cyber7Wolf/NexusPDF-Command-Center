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
    <div className="flex flex-col min-h-full bg-[#090D16]">
      {/* Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-4 px-5 lg:px-7 h-16 bg-[#080d18]/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs font-medium text-slate-200 whitespace-nowrap"
          >
            Menu
          </button>
          <h1 className="font-display text-base sm:text-lg font-semibold text-slate-50 truncate">
            Privacy, Redaction & Compression Vault
          </h1>
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 whitespace-nowrap">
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
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-800 overflow-x-auto max-w-full">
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
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-800 text-emerald-300 border border-emerald-500/35'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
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
              className={`px-3.5 py-2 rounded-lg text-xs font-medium border ${
                errorMsg
                  ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                  : 'bg-emerald-950/30 border-emerald-500/35 text-emerald-200'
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
                <div className="rounded-2xl border-2 border-dashed border-slate-700/80 bg-slate-900/45 py-16 px-6 text-center space-y-4">
                  <ShieldAlert className="w-9 h-9 text-rose-400 mx-auto" />
                  <div className="space-y-1">
                    <h2 className="font-display text-base font-semibold text-slate-100">
                      Permanent Pixel-Flattened Redaction
                    </h2>
                    <p className="text-xs text-slate-400 max-w-md mx-auto">
                      Draw solid black boxes over sensitive text or numbers. Exporting rasterizes and flattens every page so redacted text cannot be copied or recovered.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => redactInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Select PDF to Redact
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadSampleConfidentialPdf}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:border-cyan-500/50 text-xs font-medium text-slate-200"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                      Load Sample Confidential PDF
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-900/80 border border-slate-800">
                    <span className="text-xs text-slate-300">
                      Click and drag on the document to draw permanent black-box redactions.
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={redactPage <= 1}
                        onClick={() => setRedactPage((p) => Math.max(1, p - 1))}
                        className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-300 disabled:opacity-35"
                        aria-label="Previous page"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-mono tabular-nums text-slate-200">
                        {redactPage} / {redactNumPages}
                      </span>
                      <button
                        type="button"
                        disabled={redactPage >= redactNumPages}
                        onClick={() => setRedactPage((p) => Math.min(redactNumPages, p + 1))}
                        className="p-1.5 rounded bg-slate-950 border border-slate-800 text-slate-300 disabled:opacity-35"
                        aria-label="Next page"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="overflow-auto rounded-2xl border border-slate-800 bg-[#060a14] p-4 flex justify-center">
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

            <aside className="xl:col-span-4 rounded-2xl bg-slate-900/75 border border-slate-800 p-5 space-y-4">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Redaction Queue ({redactions.length})
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Flattening converts every page into rasterized images with burned-in black boxes and zero metadata, guaranteeing redacted text is permanently destroyed.
              </p>

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {redactions.length === 0 ? (
                  <p className="text-xs text-slate-500">No redaction regions drawn yet.</p>
                ) : (
                  redactions.map((box, idx) => (
                    <div
                      key={box.id}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                    >
                      <span className="font-mono tabular-nums text-slate-300">
                        Box #{idx + 1} · Page {box.pageNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRedactions((prev) => prev.filter((r) => r.id !== box.id))
                        }
                        className="text-slate-500 hover:text-rose-400"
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
                  <div className="flex justify-between text-[11px] font-mono text-slate-300 tabular-nums">
                    <span>Flattening page pixels...</span>
                    <span>
                      Page {redactProgress.cur} of {redactProgress.total}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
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
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold transition-colors"
                >
                  <Download className="w-4 h-4" />
                  {isBusy ? 'Flattening Redactions...' : 'Flatten & Download Redacted PDF'}
                </button>
                {redactPdfBytes && (
                  <button
                    type="button"
                    onClick={() => redactInputRef.current?.click()}
                    className="w-full py-2 rounded-lg border border-slate-700 bg-slate-950/70 text-xs text-slate-300 hover:border-cyan-500/50"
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
            <div className="lg:col-span-5 rounded-2xl bg-slate-900/75 border border-slate-800 p-6 space-y-4">
              <div className="flex items-center gap-2">
                <FileX2 className="w-5 h-5 text-cyan-400" />
                <h2 className="font-display text-base font-semibold text-slate-100">
                  PDF Metadata Sanitizer
                </h2>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Inspect and permanently remove Author, Creator, Producer, Title, Keywords, Creation/Modification timestamps, and hidden XMP XML streams before sharing files.
              </p>

              <button
                type="button"
                onClick={() => metaInputRef.current?.click()}
                className="w-full py-8 rounded-xl border-2 border-dashed border-slate-700 hover:border-cyan-500/50 bg-slate-950/60 flex flex-col items-center gap-2 text-xs text-slate-300 transition-colors"
              >
                <Upload className="w-6 h-6 text-cyan-400" />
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
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold transition-colors"
              >
                <Download className="w-4 h-4" />
                Scrub & Download Clean PDF
              </button>
            </div>

            <div className="lg:col-span-7 rounded-2xl bg-slate-900/75 border border-slate-800 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Embedded Metadata Audit
                </h3>
                {strippedInfo && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Sanitized
                  </span>
                )}
              </div>

              {!metaInfo ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  Upload a PDF on the left to inspect its embedded Info dictionary and XMP stream.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                      <th className="px-4 py-2.5 font-medium">Property</th>
                      <th className="px-4 py-2.5 font-medium">Original Value</th>
                      {strippedInfo && (
                        <th className="px-4 py-2.5 font-medium text-emerald-300">
                          After Stripping
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono">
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
                      <tr key={label} className="hover:bg-slate-800/30">
                        <td className="px-4 py-2.5 text-slate-400">{label}</td>
                        <td className="px-4 py-2.5 text-slate-200 break-all">
                          {origVal || <span className="text-slate-600">—</span>}
                        </td>
                        {strippedInfo && (
                          <td className="px-4 py-2.5 text-emerald-300">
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
            <div className="lg:col-span-6 rounded-2xl bg-slate-900/75 border border-slate-800 p-6 space-y-5">
              <div className="flex items-center gap-2">
                <Minimize2 className="w-5 h-5 text-cyan-400" />
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Client-Side PDF Size Optimizer
                </h2>
              </div>

              <button
                type="button"
                onClick={() => compInputRef.current?.click()}
                className="w-full py-10 rounded-xl border-2 border-dashed border-slate-700 hover:border-cyan-500/50 bg-slate-950/60 flex flex-col items-center gap-2 text-xs text-slate-300"
              >
                <Upload className="w-6 h-6 text-cyan-400" />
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
                  <div className="flex justify-between text-xs text-slate-300 mb-1.5 tabular-nums">
                    <span>Embedded Image JPEG Quality</span>
                    <span className="font-mono text-cyan-300">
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
                    className="w-full accent-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">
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
                        className={`py-2 rounded-lg border text-xs font-medium ${
                          compScale === opt.scale
                            ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                            : 'border-slate-800 bg-slate-950 text-slate-400'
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
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold transition-colors"
              >
                <Minimize2 className="w-4 h-4" />
                {isBusy ? 'Compressing Pages...' : 'Compress PDF Now'}
              </button>
            </div>

            <div className="lg:col-span-6 rounded-2xl bg-slate-900/75 border border-slate-800 p-6 space-y-4">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Compression Summary
              </h3>
              {!compStats ? (
                <p className="text-xs text-slate-400 leading-relaxed">
                  Select a PDF and click Compress PDF Now to re-encode embedded visual pages and optimize object streams locally.
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5">
                      <div className="text-[11px] text-slate-400">Original Size</div>
                      <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-200">
                        {formatBytes(compStats.originalSize)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5">
                      <div className="text-[11px] text-slate-400">Compressed</div>
                      <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-emerald-300">
                        {formatBytes(compStats.compressedSize)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5">
                      <div className="text-[11px] text-slate-400">Reduction</div>
                      <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-cyan-300">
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
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors"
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
          <div className="max-w-2xl mx-auto rounded-2xl bg-slate-900/75 border border-slate-800 p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Browser Web Crypto AES-256-GCM Vault
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  PBKDF2-SHA256 key derivation (250,000 rounds) + authenticated AES-256-GCM encryption.
                </p>
              </div>
              <div className="inline-flex p-1 rounded-lg bg-slate-950 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setCryptoMode('encrypt')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium ${
                    cryptoMode === 'encrypt'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-slate-400'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  Encrypt
                </button>
                <button
                  type="button"
                  onClick={() => setCryptoMode('decrypt')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium ${
                    cryptoMode === 'decrypt'
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-slate-400'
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
              className="w-full py-9 rounded-xl border-2 border-dashed border-slate-700 hover:border-emerald-500/50 bg-slate-950/60 flex flex-col items-center gap-2 text-xs text-slate-300"
            >
              <Upload className="w-6 h-6 text-emerald-400" />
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
                <label className="block text-xs text-slate-400 mb-1">
                  Vault Passphrase
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter strong passphrase (min 4 chars)..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-emerald-400"
                />
              </div>

              {cryptoMode === 'encrypt' && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Confirm Passphrase
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter passphrase..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-emerald-400"
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!cryptoFile || !password || isBusy}
              onClick={handleRunCrypto}
              className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-slate-950 text-xs font-semibold transition-colors disabled:bg-slate-800 disabled:text-slate-500 ${
                cryptoMode === 'encrypt'
                  ? 'bg-emerald-500 hover:bg-emerald-400'
                  : 'bg-cyan-500 hover:bg-cyan-400'
              }`}
            >
              {cryptoMode === 'encrypt' ? (
                <>
                  <Lock className="w-4 h-4" />
                  Encrypt & Download .vault
                </>
              ) : (
                <>
                  <Unlock className="w-4 h-4" />
                  Decrypt & Restore Original File
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
