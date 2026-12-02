import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  Archive,
  Camera,
  Upload,
  Download,
  Trash2,
  Eye,
  Plus,
  RotateCw,
  ArrowLeft,
  ArrowRight,
  VideoOff,
  FileText,
  Folder,
  FolderOpen,
  File as FileIcon,
  X,
} from 'lucide-react';
import type { ScannedPageItem, ScanFilterMode, ZipEntryItem } from '../types';
import { formatBytes } from '../utils/fileHelpers';
import { triggerDownload } from '../utils/pdfClient';
import { applyDocumentScanFilter } from '../utils/scanFilters';
import DOMPurify from 'dompurify';
import {
  ZIP_MAX_FILES,
  ZIP_MAX_UNCOMPRESSED_BYTES,
  sanitizeFileName,
  sanitizeRelativeZipPath,
} from '../utils/securitySanitizers';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type HubTab = 'zip' | 'camera';

interface ZipCameraHubWorkspaceProps {
  onOpenMobileMenu: () => void;
  initialTab?: HubTab;
  pendingFiles?: File[] | null;
  onConsumePendingFiles?: () => void;
  onNotify?: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

interface TreeFolderNode {
  name: string;
  fullPath: string;
  folders: Map<string, TreeFolderNode>;
  files: Array<{ entry: ZipEntryItem; index: number }>;
}

function buildZipFolderTree(entries: ZipEntryItem[]): TreeFolderNode {
  const root: TreeFolderNode = {
    name: '/',
    fullPath: '',
    folders: new Map(),
    files: [],
  };

  entries.forEach((entry, index) => {
    const parts = entry.path.split('/').filter(Boolean);
    if (parts.length <= 1) {
      root.files.push({ entry, index });
      return;
    }
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const segment = parts[i];
      const nextPath = cur.fullPath ? `${cur.fullPath}/${segment}` : segment;
      let child = cur.folders.get(segment);
      if (!child) {
        child = {
          name: segment,
          fullPath: nextPath,
          folders: new Map(),
          files: [],
        };
        cur.folders.set(segment, child);
      }
      cur = child;
    }
    cur.files.push({ entry, index });
  });

  return root;
}

export const ZipCameraHubWorkspace: React.FC<ZipCameraHubWorkspaceProps> = ({
  onOpenMobileMenu,
  initialTab,
  pendingFiles,
  onConsumePendingFiles,
  onNotify,
}) => {
  const [tab, setTab] = useState<HubTab>(initialTab || 'zip');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [zipProgress, setZipProgress] = useState<number | null>(null);

  // ZIP Explorer & Bundler state
  const [zipName, setZipName] = useState('nexus-archive.zip');
  const [zipEntries, setZipEntries] = useState<ZipEntryItem[]>([]);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [compressionLevel, setCompressionLevel] = useState<1 | 6 | 9>(6);
  const [previewEntry, setPreviewEntry] = useState<{
    name: string;
    kind: 'image' | 'text' | 'pdf';
    content: string;
    pdfPageImages?: string[];
  } | null>(null);
  const zipOpenInputRef = useRef<HTMLInputElement | null>(null);
  const zipAddFilesInputRef = useRef<HTMLInputElement | null>(null);

  // Camera Scanner state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<ScanFilterMode>('bw');
  const [scannedPages, setScannedPages] = useState<ScannedPageItem[]>([]);
  const [scanPageSize, setScanPageSize] = useState<'a4' | 'letter' | 'fit'>('a4');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (tab !== 'camera') stopCamera();
  }, [tab]);

  const handleInspectZipFile = async (file: File) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setIsBusy(true);
    try {
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const items: ZipEntryItem[] = [];

      const entries = Object.values(zip.files).filter((e) => !e.dir);
      if (entries.length > ZIP_MAX_FILES) {
        throw new Error(
          `Archive exceeds the maximum safety limit of ${ZIP_MAX_FILES} files (${entries.length} found).`
        );
      }

      let cumulativeBytes = 0;
      let nestedZipCount = 0;

      for (const entry of entries) {
        const meta = (
          entry as unknown as {
            _data?: { compressedSize?: number; uncompressedSize?: number };
          }
        )._data;

        const declaredUncompressed =
          typeof meta?.uncompressedSize === 'number' ? meta.uncompressedSize : 0;
        const declaredCompressed =
          typeof meta?.compressedSize === 'number' ? meta.compressedSize : 0;

        if (declaredUncompressed > 0) {
          if (cumulativeBytes + declaredUncompressed > ZIP_MAX_UNCOMPRESSED_BYTES) {
            throw new Error(
              'ZIP decompression aborted: archive exceeds the 100 MB extracted size limit.'
            );
          }
          if (
            declaredCompressed > 0 &&
            declaredUncompressed > 2 * 1024 * 1024 &&
            declaredUncompressed / declaredCompressed > 150
          ) {
            throw new Error(
              'ZIP decompression aborted: suspicious compression ratio detected (possible archive bomb).'
            );
          }
        }

        const safePath = sanitizeRelativeZipPath(entry.name);
        const safeName = sanitizeFileName(safePath.split('/').pop() || safePath, 'entry');

        if (safeName.toLowerCase().endsWith('.zip')) {
          nestedZipCount += 1;
          if (nestedZipCount > 5 || declaredUncompressed > 25 * 1024 * 1024) {
            throw new Error(
              'ZIP decompression aborted: nested archive threshold exceeded (possible zip bomb).'
            );
          }
        }

        const data = await entry.async('uint8array');
        cumulativeBytes += data.byteLength;
        if (cumulativeBytes > ZIP_MAX_UNCOMPRESSED_BYTES) {
          throw new Error(
            'ZIP decompression aborted: extracted contents exceed the 100 MB safety cap.'
          );
        }

        const compressedSize =
          typeof meta?.compressedSize === 'number'
            ? meta.compressedSize
            : data.byteLength;

        if (
          compressedSize > 0 &&
          data.byteLength > 2 * 1024 * 1024 &&
          data.byteLength / compressedSize > 150
        ) {
          throw new Error(
            'ZIP decompression aborted: extreme compression ratio detected.'
          );
        }

        items.push({
          path: safePath,
          name: safeName,
          isDir: false,
          uncompressedSize: data.byteLength,
          compressedSize,
          data,
        });
      }

      const cleanZipName = sanitizeFileName(file.name, 'archive.zip');
      setZipName(cleanZipName);
      setZipEntries(items);
      setCollapsedFolders({});
      const msg = `Inspected "${cleanZipName}" (${items.length} files, ${formatBytes(cumulativeBytes)}).`;
      setStatusMsg(msg);
      onNotify?.('success', msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read ZIP archive.';
      setErrorMsg(msg);
      onNotify?.('error', msg);
    } finally {
      setIsBusy(false);
    }
  };

  const handleAddFilesToZip = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setErrorMsg(null);
    if (zipEntries.length + files.length > ZIP_MAX_FILES) {
      const msg = `Cannot stage more than ${ZIP_MAX_FILES} files in one ZIP archive.`;
      setErrorMsg(msg);
      onNotify?.('error', msg);
      return;
    }

    let runningBytes = zipEntries.reduce((sum, e) => sum + e.uncompressedSize, 0);
    const added: ZipEntryItem[] = [];
    for (const file of files) {
      const data = new Uint8Array(await file.arrayBuffer());
      runningBytes += data.byteLength;
      if (runningBytes > ZIP_MAX_UNCOMPRESSED_BYTES) {
        const msg = 'Staging aborted: total uncompressed archive size exceeds 100 MB limit.';
        setErrorMsg(msg);
        onNotify?.('error', msg);
        return;
      }
      const safeName = sanitizeFileName(file.name, 'file');
      added.push({
        path: safeName,
        name: safeName,
        isDir: false,
        uncompressedSize: data.byteLength,
        compressedSize: data.byteLength,
        data,
      });
    }
    setZipEntries((prev) => [...prev, ...added]);
    const msg = `Staged ${added.length} file(s) into archive.`;
    setStatusMsg(msg);
    onNotify?.('info', msg);
  };

  useEffect(() => {
    if (!pendingFiles || pendingFiles.length === 0) return;
    const files = [...pendingFiles];
    onConsumePendingFiles?.();
    if (files.length === 1 && files[0].name.toLowerCase().endsWith('.zip')) {
      setTab('zip');
      handleInspectZipFile(files[0]);
    } else if (initialTab === 'camera') {
      setTab('camera');
    } else {
      setTab('zip');
      handleAddFilesToZip(files);
    }
  }, [pendingFiles]);

  const handlePreviewZipEntry = async (entry: ZipEntryItem) => {
    const lower = entry.name.toLowerCase();
    setErrorMsg(null);
    if (/\.(png|jpe?g|webp|gif|svg)$/i.test(lower)) {
      if (lower.endsWith('.svg')) {
        const rawSvg = new TextDecoder().decode(entry.data);
        const cleanSvg = DOMPurify.sanitize(rawSvg, { USE_PROFILES: { svg: true } });
        const url = URL.createObjectURL(new Blob([cleanSvg], { type: 'image/svg+xml' }));
        setPreviewEntry({ name: entry.path, kind: 'image', content: url });
        return;
      }
      const mime = lower.endsWith('.png')
        ? 'image/png'
        : lower.endsWith('.webp')
          ? 'image/webp'
          : lower.endsWith('.gif')
            ? 'image/gif'
            : 'image/jpeg';
      const url = URL.createObjectURL(new Blob([new Uint8Array(entry.data)], { type: mime }));
      setPreviewEntry({ name: entry.path, kind: 'image', content: url });
    } else if (lower.endsWith('.pdf')) {
      setIsBusy(true);
      try {
        const task = pdfjsLib.getDocument({ data: new Uint8Array(entry.data) });
        const pdf = await task.promise;
        const pageImgs: string[] = [];
        const maxPreview = Math.min(pdf.numPages, 6);
        for (let p = 1; p <= maxPreview; p++) {
          const page = await pdf.getPage(p);
          const vp = page.getViewport({ scale: 1.2 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(vp.width));
          canvas.height = Math.max(1, Math.floor(vp.height));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
            pageImgs.push(canvas.toDataURL('image/png'));
          }
        }
        await task.destroy();
        setPreviewEntry({
          name: `${entry.path} (${pdf.numPages} page${pdf.numPages === 1 ? '' : 's'})`,
          kind: 'pdf',
          content: '',
          pdfPageImages: pageImgs,
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to preview PDF inside ZIP.');
      } finally {
        setIsBusy(false);
      }
    } else if (/\.(txt|md|json|csv|xml|html|ts|tsx|js|css|log|xhtml|opf)$/i.test(lower)) {
      const text = new TextDecoder().decode(entry.data.subarray(0, 65536));
      setPreviewEntry({ name: entry.path, kind: 'text', content: text });
    } else {
      setErrorMsg(`Preview not supported for "${entry.name}". Use Extract to download it.`);
    }
  };

  const handleBuildAndDownloadZip = async () => {
    if (zipEntries.length === 0) return;
    setIsBusy(true);
    setZipProgress(5);
    setErrorMsg(null);
    try {
      const zip = new JSZip();
      for (const entry of zipEntries) {
        zip.file(sanitizeRelativeZipPath(entry.path), entry.data);
      }
      const blob = await zip.generateAsync(
        {
          type: 'blob',
          compression: 'DEFLATE',
          compressionOptions: { level: compressionLevel },
        },
        (meta) => {
          setZipProgress(Math.round(meta.percent));
        }
      );
      const safeOut = sanitizeFileName(zipName, 'nexus-archive.zip');
      const outName = safeOut.endsWith('.zip') ? safeOut : `${safeOut}.zip`;
      triggerDownload(blob, outName, 'application/zip');
      const msg = `Built "${outName}" (${formatBytes(blob.size)}).`;
      setStatusMsg(msg);
      onNotify?.('success', msg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed generating ZIP.');
    } finally {
      setIsBusy(false);
      setZipProgress(null);
    }
  };

  // Camera Handlers
  const handleStartCamera = async () => {
    setCameraError(null);
    setErrorMsg(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera capture API is unavailable in this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `${err.message} You can still upload a document photo below.`
          : 'Unable to access camera. Upload a document photo instead.'
      );
    }
  };

  const ingestRawScanImage = async (rawDataUrl: string) => {
    setIsBusy(true);
    try {
      const { filteredDataUrl, width, height } = await applyDocumentScanFilter(
        rawDataUrl,
        activeFilter
      );
      const item: ScannedPageItem = {
        id: `scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        rawDataUrl,
        filteredDataUrl,
        filter: activeFilter,
        rotation: 0,
        width,
        height,
      };
      setScannedPages((prev) => [...prev, item]);
      setStatusMsg('Captured document scan frame.');
      onNotify?.('success', 'Captured document page.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed processing scan.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCaptureCameraFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    await ingestRawScanImage(canvas.toDataURL('image/jpeg', 0.94));
  };

  const handleChangeScanFilter = async (id: string, nextFilter: ScanFilterMode) => {
    const target = scannedPages.find((p) => p.id === id);
    if (!target) return;
    const { filteredDataUrl } = await applyDocumentScanFilter(target.rawDataUrl, nextFilter);
    setScannedPages((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, filter: nextFilter, filteredDataUrl } : p
      )
    );
  };

  const handleCompileScannedPdf = async () => {
    if (scannedPages.length === 0) return;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const pdfDoc = await PDFDocument.create();

      for (const scan of scannedPages) {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Failed loading scan frame.'));
          el.src = scan.filteredDataUrl;
        });

        const rad = (scan.rotation * Math.PI) / 180;
        const swap = scan.rotation % 180 !== 0;
        const outW = swap ? img.naturalHeight : img.naturalWidth;
        const outH = swap ? img.naturalWidth : img.naturalHeight;

        const c = document.createElement('canvas');
        c.width = outW;
        c.height = outH;
        const ctx = c.getContext('2d');
        if (!ctx) continue;
        ctx.translate(outW / 2, outH / 2);
        ctx.rotate(rad);
        ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

        const jpgBlob = await new Promise<Blob>((resolve, reject) => {
          c.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Failed encoding scan JPEG.'))),
            'image/jpeg',
            0.9
          );
        });
        const embedded = await pdfDoc.embedJpg(new Uint8Array(await jpgBlob.arrayBuffer()));

        if (scanPageSize === 'fit') {
          const page = pdfDoc.addPage([outW, outH]);
          page.drawImage(embedded, { x: 0, y: 0, width: outW, height: outH });
        } else {
          const baseW = scanPageSize === 'a4' ? 595.28 : 612;
          const baseH = scanPageSize === 'a4' ? 841.89 : 792;
          const isLandscape = outW > outH;
          const pw = isLandscape ? baseH : baseW;
          const ph = isLandscape ? baseW : baseH;
          const page = pdfDoc.addPage([pw, ph]);
          const margin = 24;
          const scale = Math.min((pw - margin * 2) / outW, (ph - margin * 2) / outH);
          const dw = outW * scale;
          const dh = outH * scale;
          page.drawImage(embedded, {
            x: (pw - dw) / 2,
            y: (ph - dh) / 2,
            width: dw,
            height: dh,
          });
        }
      }

      const bytes = await pdfDoc.save();
      triggerDownload(bytes, 'nexus-camera-scan.pdf', 'application/pdf');
      const msg = `Compiled ${scannedPages.length} scan page(s) into nexus-camera-scan.pdf.`;
      setStatusMsg(msg);
      onNotify?.('success', msg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed compiling scanned PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const folderTree = useMemo(() => buildZipFolderTree(zipEntries), [zipEntries]);

  const renderTreeNodes = (node: TreeFolderNode, depth = 0): React.ReactNode => {
    const folderEntries = Array.from(node.folders.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    const fileEntries = [...node.files].sort((a, b) =>
      a.entry.name.localeCompare(b.entry.name)
    );

    return (
      <>
        {folderEntries.map((folder) => {
          const isClosed = Boolean(collapsedFolders[folder.fullPath]);
          return (
            <div key={folder.fullPath}>
              <button
                type="button"
                onClick={() =>
                  setCollapsedFolders((prev) => ({
                    ...prev,
                    [folder.fullPath]: !prev[folder.fullPath],
                  }))
                }
                style={{ paddingLeft: `${12 + depth * 16}px` }}
                className="w-full flex items-center gap-2 py-2 pr-4 text-left text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)]"
              >
                {isClosed ? (
                  <Folder className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                ) : (
                  <FolderOpen className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                )}
                <span className="truncate">{folder.name}/</span>
              </button>
              {!isClosed && renderTreeNodes(folder, depth + 1)}
            </div>
          );
        })}

        {fileEntries.map(({ entry, index }) => (
          <div
            key={`${entry.path}-${index}`}
            style={{ paddingLeft: `${12 + depth * 16}px` }}
            className="flex items-center justify-between gap-2 py-2 pr-4 border-b border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <FileIcon className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              <span className="font-mono text-[var(--text-primary)] truncate">{entry.name}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="font-mono tabular-nums text-[var(--text-muted)]">
                {formatBytes(entry.uncompressedSize)}
              </span>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handlePreviewZipEntry(entry)}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--accent-primary)]"
                  title="Preview PDF, image, or text inside ZIP"
                  aria-label={`Preview ${entry.name}`}
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => triggerDownload(entry.data, entry.name)}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-emerald-500"
                  title="Extract single file"
                  aria-label={`Extract ${entry.name}`}
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setZipEntries((prev) => prev.filter((_, i) => i !== index))
                  }
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-rose-500"
                  title="Remove from archive"
                  aria-label={`Remove ${entry.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </>
    );
  };

  return (
    <div className="flex flex-col min-h-full bg-[var(--bg-canvas)]">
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
            ZIP Archive Explorer &amp; Camera Scanner
          </h1>
          <div className="hidden md:flex items-center gap-2 text-xs text-[var(--text-muted)] whitespace-nowrap">
            <span aria-hidden="true">·</span>
            <span>Client-Side JSZip</span>
            <span aria-hidden="true">·</span>
            <span>Live Document Scan</span>
          </div>
        </div>
      </header>

      <div className="flex-1 px-5 lg:px-7 py-5 space-y-5 max-w-[1440px] w-full mx-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => setTab('zip')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium nx-ease ${
                tab === 'zip'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--accent-border)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              ZIP Explorer &amp; Bundler
            </button>
            <button
              type="button"
              onClick={() => setTab('camera')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium nx-ease ${
                tab === 'camera'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--accent-border)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              Camera Scan to PDF
            </button>
          </div>

          {(statusMsg || errorMsg) && (
            <div
              className={`px-3.5 py-2 rounded-xl text-xs font-medium border ${
                errorMsg
                  ? 'bg-rose-500/12 border-rose-500/35 text-rose-500'
                  : 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-primary)]'
              }`}
            >
              {errorMsg || statusMsg}
            </div>
          )}
        </div>

        {/* TAB 1: UNIVERSAL ZIP EXPLORER & BUNDLER */}
        {tab === 'zip' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-8 space-y-4">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const files = Array.from(e.dataTransfer.files || []);
                  if (files.length === 1 && files[0].name.toLowerCase().endsWith('.zip')) {
                    handleInspectZipFile(files[0]);
                  } else if (files.length > 0) {
                    handleAddFilesToZip(files);
                  }
                }}
                className="rounded-[20px] border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 flex flex-col sm:flex-row items-center justify-between gap-4"
              >
                <div className="text-center sm:text-left">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Drop a .ZIP archive to browse folder tree, or drop mixed files to bundle
                  </p>
                  <p className="text-xs text-[var(--text-muted)] mt-1">
                    Preview PDFs, images, and text entries inside the archive without extracting to disk.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => zipOpenInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-ease"
                  >
                    <Upload className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    Open .ZIP
                  </button>
                  <button
                    type="button"
                    onClick={() => zipAddFilesInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Files
                  </button>
                </div>
                <input
                  ref={zipOpenInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleInspectZipFile(f);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={zipAddFilesInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) handleAddFilesToZip(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>

              {/* Hierarchical Folder Tree & File Explorer */}
              <div className="rounded-[20px] nx-card overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                    Archive Folder Tree ({zipEntries.length} files)
                  </span>
                  {zipEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setZipEntries([])}
                      className="text-xs text-[var(--text-muted)] hover:text-rose-500"
                    >
                      Clear All
                    </button>
                  )}
                </div>

                {zipEntries.length === 0 ? (
                  <div className="p-10 text-center text-xs text-[var(--text-muted)]">
                    No files staged. Drop a .zip archive to browse its contents or add mixed files to bundle.
                  </div>
                ) : (
                  <div className="max-h-[480px] overflow-y-auto">
                    {renderTreeNodes(folderTree)}
                  </div>
                )}
              </div>
            </div>

            {/* ZIP Packager Sidebar */}
            <aside className="xl:col-span-4 rounded-[20px] nx-card p-5 space-y-4">
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Archive Bundler
              </h2>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">
                    Output Archive Filename
                  </label>
                  <input
                    type="text"
                    value={zipName}
                    onChange={(e) => setZipName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1.5">
                    DEFLATE Compression Level
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { lvl: 1 as const, label: 'Fast (1)' },
                      { lvl: 6 as const, label: 'Balanced (6)' },
                      { lvl: 9 as const, label: 'Max (9)' },
                    ].map((opt) => (
                      <button
                        key={opt.lvl}
                        type="button"
                        onClick={() => setCompressionLevel(opt.lvl)}
                        className={`py-2 rounded-xl border text-xs font-medium nx-ease ${
                          compressionLevel === opt.lvl
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-1 text-xs font-mono tabular-nums text-[var(--text-muted)]">
                  Total Uncompressed:{' '}
                  <span className="text-[var(--text-primary)]">
                    {formatBytes(
                      zipEntries.reduce((acc, e) => acc + e.uncompressedSize, 0)
                    )}
                  </span>
                </div>
              </div>

              {zipProgress !== null && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono text-[var(--accent-primary)] tabular-nums">
                    <span>Compressing archive...</span>
                    <span>{zipProgress}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      className="h-full transition-all"
                      style={{ width: `${zipProgress}%`, background: 'var(--accent-gradient)' }}
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={zipEntries.length === 0 || isBusy}
                onClick={handleBuildAndDownloadZip}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl nx-btn-primary nx-pressable disabled:opacity-40 text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                {isBusy ? 'Packaging ZIP...' : 'Bundle & Download .ZIP'}
              </button>
            </aside>
          </div>
        )}

        {/* TAB 2: CAMERA SCAN TO PDF */}
        {tab === 'camera' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-7 space-y-4">
              <div className="rounded-[20px] nx-card overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Camera className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Document Scanner Viewfinder
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {!cameraActive ? (
                      <button
                        type="button"
                        onClick={handleStartCamera}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        Start Camera
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-500/35 bg-rose-500/12 text-rose-500 text-xs font-medium"
                      >
                        <VideoOff className="w-3.5 h-3.5" />
                        Stop Camera
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => scanPhotoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-ease"
                    >
                      <Upload className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      Upload Photo
                    </button>
                    <input
                      ref={scanPhotoInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = () => {
                            if (typeof reader.result === 'string') {
                              ingestRawScanImage(reader.result);
                            }
                          };
                          reader.readAsDataURL(file);
                        }
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>

                <div className="relative bg-black min-h-[280px] flex items-center justify-center">
                  {cameraActive ? (
                    <>
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className={`w-full max-h-[420px] object-contain ${
                          activeFilter === 'bw'
                            ? 'grayscale contrast-200'
                            : activeFilter === 'grayscale'
                              ? 'grayscale contrast-125'
                              : ''
                        }`}
                      />
                      <button
                        type="button"
                        onClick={handleCaptureCameraFrame}
                        className="absolute bottom-4 left-1/2 -translate-x-1/2 inline-flex items-center gap-2 px-5 py-2.5 rounded-full nx-btn-primary nx-pressable text-xs font-semibold shadow-xl"
                      >
                        <Camera className="w-4 h-4" />
                        Capture Page
                      </button>
                    </>
                  ) : (
                    <div className="p-8 text-center space-y-2 max-w-md">
                      {cameraError ? (
                        <p className="text-xs text-amber-400 leading-relaxed">
                          {cameraError}
                        </p>
                      ) : (
                        <p className="text-xs text-slate-400 leading-relaxed">
                          Click Start Camera to capture document snaps via webcam/phone, or upload an image to apply high-contrast B&amp;W Document Scan filtering.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="px-4 py-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-subtle)]">
                  <span className="text-xs text-[var(--text-muted)]">Scan Filter Mode:</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'bw', label: 'B&W Document Scan' },
                        { id: 'magic', label: 'Magic Contrast' },
                        { id: 'grayscale', label: 'Grayscale' },
                        { id: 'original', label: 'Original' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setActiveFilter(f.id)}
                        className={`px-2.5 py-1 rounded-xl text-xs font-medium border nx-ease ${
                          activeFilter === f.id
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <aside className="xl:col-span-5 rounded-[20px] nx-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Captured Pages ({scannedPages.length})
                </h2>
                <div className="inline-flex p-0.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs">
                  {(['a4', 'letter', 'fit'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setScanPageSize(sz)}
                      className={`px-2.5 py-1 rounded-lg uppercase ${
                        scanPageSize === sz
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] font-medium'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              {scannedPages.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-hairline)] rounded-2xl">
                  Captured or uploaded document photos appear here for reordering &amp; PDF compilation.
                </div>
              ) : (
                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                  {scannedPages.map((scan, idx) => (
                    <div
                      key={scan.id}
                      className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3 flex gap-3 items-start"
                    >
                      <div className="w-20 h-24 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden flex items-center justify-center shrink-0">
                        <img
                          src={scan.filteredDataUrl}
                          alt={`Scan ${idx + 1}`}
                          style={{ transform: `rotate(${scan.rotation}deg)` }}
                          className="max-w-full max-h-full object-contain"
                        />
                      </div>

                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-mono tabular-nums text-[var(--text-primary)]">
                            Scan #{idx + 1}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() =>
                                setScannedPages((prev) => {
                                  const cp = [...prev];
                                  const [x] = cp.splice(idx, 1);
                                  cp.splice(idx - 1, 0, x);
                                  return cp;
                                })
                              }
                              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25"
                              aria-label="Move earlier"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === scannedPages.length - 1}
                              onClick={() =>
                                setScannedPages((prev) => {
                                  const cp = [...prev];
                                  const [x] = cp.splice(idx, 1);
                                  cp.splice(idx + 1, 0, x);
                                  return cp;
                                })
                              }
                              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25"
                              aria-label="Move later"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setScannedPages((prev) =>
                                  prev.map((p) =>
                                    p.id === scan.id
                                      ? { ...p, rotation: (p.rotation + 90) % 360 }
                                      : p
                                  )
                                )
                              }
                              className="p-1 text-[var(--text-muted)] hover:text-[var(--accent-primary)]"
                              aria-label="Rotate 90 degrees"
                            >
                              <RotateCw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setScannedPages((prev) =>
                                  prev.filter((p) => p.id !== scan.id)
                                )
                              }
                              className="p-1 text-[var(--text-muted)] hover:text-rose-500"
                              aria-label="Delete scan"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {(['bw', 'magic', 'grayscale', 'original'] as const).map((f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => handleChangeScanFilter(scan.id, f)}
                              className={`px-2 py-0.5 rounded-lg text-[11px] capitalize border ${
                                scan.filter === f
                                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                              }`}
                            >
                              {f === 'bw' ? 'B&W Scan' : f}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={scannedPages.length === 0 || isBusy}
                onClick={handleCompileScannedPdf}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl nx-btn-primary nx-pressable disabled:opacity-40 text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                {isBusy
                  ? 'Compiling PDF...'
                  : `Compile & Download Scanned PDF (${scannedPages.length})`}
              </button>
            </aside>
          </div>
        )}
      </div>

      {/* ZIP File Preview Modal (Images, Text, AND PDFs) */}
      {previewEntry && (
        <div className="fixed inset-0 z-50 bg-[var(--bg-backdrop)] backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[85vh] rounded-[20px] nx-card border border-[var(--border-strong)] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <span className="text-xs font-mono text-[var(--text-primary)] truncate">
                  {previewEntry.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (previewEntry.kind === 'image') {
                    URL.revokeObjectURL(previewEntry.content);
                  }
                  setPreviewEntry(null);
                }}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-[var(--bg-subtle)]">
              {previewEntry.kind === 'image' ? (
                <img
                  src={previewEntry.content}
                  alt={previewEntry.name}
                  className="max-w-full max-h-[65vh] mx-auto rounded"
                />
              ) : previewEntry.kind === 'pdf' ? (
                <div className="space-y-4 flex flex-col items-center">
                  {(previewEntry.pdfPageImages || []).map((imgUrl, idx) => (
                    <div key={idx} className="space-y-1 text-center">
                      <div className="text-[11px] font-mono text-[var(--text-muted)]">
                        Page {idx + 1}
                      </div>
                      <img
                        src={imgUrl}
                        alt={`PDF page ${idx + 1}`}
                        className="max-w-full rounded border border-[var(--border-hairline)] shadow-lg bg-white"
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <pre className="text-xs font-mono text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                  {previewEntry.content}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
