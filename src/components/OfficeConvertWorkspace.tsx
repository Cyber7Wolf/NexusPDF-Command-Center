import React, { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Upload,
  Download,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  Trash2,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import {
  buildDocxFromPages,
  buildStyledTablePdfFromSheet,
  exportDocumentContentToPdf,
  exportPdfToRasterImages,
  extractPdfPagesText,
  parseDocxToHtmlAndText,
  parseSpreadsheetFile,
  type ExportedRasterPage,
  type ExtractedPdfPageText,
  type ParsedSpreadsheet,
} from '../utils/officeConvert';
import { buildPdfFromImages, triggerDownload, type ImageToPdfOptions } from '../utils/pdfClient';
import { formatBytes } from '../utils/fileHelpers';
import { sanitizeFileName, sanitizeHtml } from '../utils/securitySanitizers';

export type OfficeSubTool =
  | 'docx-to-pdf'
  | 'pdf-to-docx'
  | 'xlsx-to-pdf'
  | 'pdf-to-images'
  | 'images-to-pdf';

interface OfficeConvertWorkspaceProps {
  activeTool: OfficeSubTool;
  pendingFiles: File[] | null;
  onConsumePendingFiles: () => void;
  onNotify: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

export const OfficeConvertWorkspace: React.FC<OfficeConvertWorkspaceProps> = ({
  activeTool,
  pendingFiles,
  onConsumePendingFiles,
  onNotify,
}) => {
  const [isBusy, setIsBusy] = useState(false);

  // DOCX / MD / TXT -> PDF state
  const [docTitle, setDocTitle] = useState('Formatted Document');
  const [docMarkdown, setDocMarkdown] = useState(
    '# Executive Brief\n\nDrop a Word (.docx), Markdown (.md), or plain text (.txt) file above, or edit this document directly before exporting to PDF.\n\n## Key Capabilities\n- 100% client-side parsing via Mammoth.js\n- Clean typography preview before PDF export\n- Automatic multi-page pagination'
  );
  const [docPageSize, setDocPageSize] = useState<'a4' | 'letter'>('a4');
  const [docFontSize, setDocFontSize] = useState(11);
  const [docSanitizedHtml, setDocSanitizedHtml] = useState<string | null>(null);
  const [docPreviewMode, setDocPreviewMode] = useState<'markdown' | 'html'>('markdown');
  const docxInputRef = useRef<HTMLInputElement | null>(null);

  // PDF -> DOCX state
  const [pdfToDocxName, setPdfToDocxName] = useState('');
  const [extractedPages, setExtractedPages] = useState<ExtractedPdfPageText[]>([]);
  const pdfToDocxInputRef = useRef<HTMLInputElement | null>(null);

  // XLSX / CSV -> PDF state
  const [spreadsheet, setSpreadsheet] = useState<ParsedSpreadsheet | null>(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [sheetOrientation, setSheetOrientation] = useState<'landscape' | 'portrait'>(
    'landscape'
  );
  const xlsxInputRef = useRef<HTMLInputElement | null>(null);

  // PDF -> PNG/JPG state
  const [rasterSourceName, setRasterSourceName] = useState('');
  const [rasterBytes, setRasterBytes] = useState<Uint8Array | null>(null);
  const [rasterFormat, setRasterFormat] = useState<'png' | 'jpg'>('png');
  const [rasterScale, setRasterScale] = useState<1 | 2 | 3>(2);
  const [rasterPages, setRasterPages] = useState<ExportedRasterPage[]>([]);
  const rasterInputRef = useRef<HTMLInputElement | null>(null);

  // Images -> PDF state
  const [imageItems, setImageItems] = useState<
    Array<{ id: string; file: File; previewUrl: string }>
  >([]);
  const [imgOptions, setImgOptions] = useState<ImageToPdfOptions>({
    pageSize: 'a4',
    orientation: 'auto',
    marginPt: 24,
  });
  const imagesInputRef = useRef<HTMLInputElement | null>(null);

  const handleDocxOrTextUpload = async (file: File) => {
    const safeName = sanitizeFileName(file.name, 'document');
    setIsBusy(true);
    try {
      const lower = safeName.toLowerCase();
      if (lower.endsWith('.docx')) {
        const parsed = await parseDocxToHtmlAndText(file);
        setDocTitle(safeName.replace(/\.docx$/i, ''));
        setDocMarkdown(parsed.markdownText);
        setDocSanitizedHtml(sanitizeHtml(parsed.html));
        setDocPreviewMode('html');
        onNotify('success', `Parsed Word document "${safeName}" safely.`);
      } else {
        const txt = await file.text();
        setDocTitle(safeName.replace(/\.(md|markdown|txt)$/i, ''));
        setDocMarkdown(txt);
        setDocSanitizedHtml(null);
        setDocPreviewMode('markdown');
        onNotify('success', `Loaded "${safeName}".`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed reading document.');
    } finally {
      setIsBusy(false);
    }
  };

  const handlePdfToDocxUpload = async (file: File) => {
    const safeName = sanitizeFileName(file.name, 'document.pdf');
    setIsBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pages = await extractPdfPagesText(bytes);
      setPdfToDocxName(safeName);
      setExtractedPages(pages);
      onNotify('success', `Extracted text from ${pages.length} PDF page(s).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed extracting PDF text.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSpreadsheetUpload = async (file: File) => {
    setIsBusy(true);
    try {
      const parsed = await parseSpreadsheetFile(file);
      setSpreadsheet(parsed);
      setSelectedSheet(parsed.sheetNames[0] || '');
      onNotify(
        'success',
        `Loaded "${file.name}" (${parsed.sheetNames.length} sheet${
          parsed.sheetNames.length === 1 ? '' : 's'
        }).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed parsing spreadsheet.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRasterPdfUpload = async (
    file: File,
    fmt: 'png' | 'jpg' = rasterFormat,
    scale: 1 | 2 | 3 = rasterScale
  ) => {
    const safeName = sanitizeFileName(file.name, 'document.pdf');
    setIsBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      setRasterSourceName(safeName);
      setRasterBytes(bytes);
      const rendered = await exportPdfToRasterImages(bytes, safeName, fmt, scale);
      setRasterPages(rendered);
      onNotify(
        'success',
        `Rendered ${rendered.length} ${fmt.toUpperCase()} image(s) from "${safeName}".`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed rendering PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleAddImages = (files: File[]) => {
    const valid = files.filter(
      (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name)
    );
    if (valid.length === 0) {
      onNotify('error', 'Select PNG, JPG, or WEBP image files.');
      return;
    }
    const items = valid.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setImageItems((prev) => [...prev, ...items]);
    onNotify('success', `Added ${items.length} image(s).`);
  };

  // Handle pending files routed from SmartDropHome
  useEffect(() => {
    if (!pendingFiles || pendingFiles.length === 0) return;
    const files = [...pendingFiles];
    onConsumePendingFiles();

    if (activeTool === 'docx-to-pdf' && files[0]) {
      handleDocxOrTextUpload(files[0]);
    } else if (activeTool === 'pdf-to-docx' && files[0]) {
      handlePdfToDocxUpload(files[0]);
    } else if (activeTool === 'xlsx-to-pdf' && files[0]) {
      handleSpreadsheetUpload(files[0]);
    } else if (activeTool === 'pdf-to-images' && files[0]) {
      handleRasterPdfUpload(files[0]);
    } else if (activeTool === 'images-to-pdf') {
      handleAddImages(files);
    }
  }, [pendingFiles, activeTool]);

  return (
    <div className="px-5 lg:px-8 py-6 max-w-[1440px] w-full mx-auto space-y-6">
      {/* TOOL 5: DOCX / MD / TXT TO PDF */}
      {activeTool === 'docx-to-pdf' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                DOCX / Markdown / TXT to PDF
              </h1>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Parses Word .docx via Mammoth.js or Markdown/TXT into a clean live preview and multi-page PDF.
              </p>
            </div>
            <button
              type="button"
              onClick={() => docxInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload .docx / .md / .txt
            </button>
            <input
              ref={docxInputRef}
              type="file"
              accept=".docx,.md,.markdown,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleDocxOrTextUpload(f);
                e.target.value = '';
              }}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Source Content (Editable)
                </span>
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Document title"
                  className="px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleDocxOrTextUpload(f);
                }}
              >
                <textarea
                  value={docMarkdown}
                  onChange={(e) => setDocMarkdown(e.target.value)}
                  rows={19}
                  className="w-full rounded-[20px] nx-card p-4 font-mono text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
            </div>

            <div className="lg:col-span-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    Live Formatted Preview
                  </span>
                  {docSanitizedHtml && (
                    <div className="inline-flex p-0.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px]">
                      <button
                        type="button"
                        onClick={() => setDocPreviewMode('html')}
                        className={`px-2 py-0.5 rounded-lg ${
                          docPreviewMode === 'html'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] font-medium'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Sanitized DOCX
                      </button>
                      <button
                        type="button"
                        onClick={() => setDocPreviewMode('markdown')}
                        className={`px-2 py-0.5 rounded-lg ${
                          docPreviewMode === 'markdown'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] font-medium'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Markdown
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={docPageSize}
                    onChange={(e) =>
                      setDocPageSize(e.target.value as 'a4' | 'letter')
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                  >
                    <option value="a4">A4</option>
                    <option value="letter">US Letter</option>
                  </select>
                  <select
                    value={docFontSize}
                    onChange={(e) => setDocFontSize(parseInt(e.target.value, 10))}
                    className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                  >
                    {[10, 11, 12, 13].map((sz) => (
                      <option key={sz} value={sz}>
                        {sz} pt
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={isBusy || !docMarkdown.trim()}
                    onClick={async () => {
                      setIsBusy(true);
                      try {
                        const bytes = await exportDocumentContentToPdf(
                          docMarkdown,
                          docTitle,
                          docPageSize,
                          docFontSize
                        );
                        triggerDownload(
                          bytes,
                          `${sanitizeFileName(docTitle || 'document', 'document').toLowerCase().replace(/\s+/g, '-')}.pdf`,
                          'application/pdf'
                        );
                        onNotify('success', 'Exported formatted PDF.');
                      } catch (err) {
                        onNotify(
                          'error',
                          err instanceof Error ? err.message : 'PDF export failed.'
                        );
                      } finally {
                        setIsBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl nx-btn-primary nx-pressable disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export PDF
                  </button>
                </div>
              </div>

              <div className="rounded-[20px] bg-white text-slate-900 p-6 sm:p-8 shadow-xl max-h-[500px] overflow-y-auto space-y-2.5 border border-[var(--border-hairline)]">
                {docTitle && (
                  <h2 className="text-lg font-bold border-b border-slate-200 pb-2">
                    {docTitle}
                  </h2>
                )}
                {docSanitizedHtml && docPreviewMode === 'html' ? (
                  <div
                    className="text-xs leading-relaxed text-slate-800 space-y-2 [&_h1]:text-base [&_h1]:font-bold [&_h2]:text-sm [&_h2]:font-bold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:w-full [&_td]:border [&_td]:border-slate-300 [&_td]:p-1.5 [&_th]:border [&_th]:border-slate-300 [&_th]:p-1.5"
                    dangerouslySetInnerHTML={{ __html: sanitizeHtml(docSanitizedHtml) }}
                  />
                ) : (
                  docMarkdown.split('\n').map((line, i) => {
                    const t = line.trim();
                    if (!t) return <div key={i} className="h-2" />;
                    if (t.startsWith('# '))
                      return (
                        <h3 key={i} className="text-base font-bold text-slate-950 pt-1">
                          {t.slice(2)}
                        </h3>
                      );
                    if (t.startsWith('## '))
                      return (
                        <h4 key={i} className="text-sm font-bold text-slate-900 pt-1">
                          {t.slice(3)}
                        </h4>
                      );
                    if (t.startsWith('### '))
                      return (
                        <h5 key={i} className="text-xs font-bold text-slate-800 pt-0.5">
                          {t.slice(4)}
                        </h5>
                      );
                    if (t.startsWith('- ') || t.startsWith('* '))
                      return (
                        <div key={i} className="text-xs pl-3 flex gap-2">
                          <span>•</span>
                          <span>{t.slice(2)}</span>
                        </div>
                      );
                    return (
                      <p key={i} className="text-xs leading-relaxed text-slate-700">
                        {line}
                      </p>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* TOOL 6: PDF TO DOCX */}
      {activeTool === 'pdf-to-docx' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                PDF to Word (.docx)
              </h1>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Extracts text line-by-line via pdfjs-dist and builds an editable .docx file using the docx library.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => pdfToDocxInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-pressable"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Select PDF
              </button>
              <button
                type="button"
                disabled={extractedPages.length === 0 || isBusy}
                onClick={async () => {
                  setIsBusy(true);
                  try {
                    const blob = await buildDocxFromPages(
                      extractedPages.map((p) => ({
                        pageNumber: p.pageNumber,
                        textLines: p.lines,
                      })),
                      pdfToDocxName.replace(/\.pdf$/i, '') || 'Extracted Document'
                    );
                    const outName =
                      (pdfToDocxName.replace(/\.pdf$/i, '') || 'document') + '.docx';
                    triggerDownload(
                      blob,
                      outName,
                      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                    );
                    onNotify('success', `Generated "${outName}".`);
                  } catch (err) {
                    onNotify(
                      'error',
                      err instanceof Error ? err.message : 'DOCX export failed.'
                    );
                  } finally {
                    setIsBusy(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Download .DOCX
              </button>
            </div>
            <input
              ref={pdfToDocxInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handlePdfToDocxUpload(f);
                e.target.value = '';
              }}
            />
          </div>

          {extractedPages.length === 0 ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) handlePdfToDocxUpload(f);
              }}
              onClick={() => pdfToDocxInputRef.current?.click()}
              className="cursor-pointer rounded-[20px] border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/70 hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] py-16 px-6 text-center space-y-2 nx-ease"
            >
              <FileText className="w-8 h-8 text-[var(--accent-primary)] mx-auto" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Drop a PDF here to extract text and convert to .DOCX
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Preview extracted page text before downloading the Word document
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {extractedPages.map((pg) => (
                <div
                  key={pg.pageNumber}
                  className="rounded-[20px] nx-card p-5 space-y-2"
                >
                  <div className="text-xs font-mono font-medium text-[var(--accent-primary)]">
                    Page {pg.pageNumber} · {pg.lines.length} lines
                  </div>
                  <div className="text-xs text-[var(--text-primary)] leading-relaxed space-y-1 max-h-56 overflow-y-auto">
                    {pg.lines.length === 0 ? (
                      <span className="text-[var(--text-muted)]">
                        (No selectable text detected on this page — try OCR &amp; Extract for scanned PDFs.)
                      </span>
                    ) : (
                      pg.lines.map((line, lIdx) => <p key={lIdx}>{line}</p>)
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* TOOL 7: XLSX / CSV TO PDF */}
      {activeTool === 'xlsx-to-pdf' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                Excel (XLSX) / CSV to PDF
              </h1>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Parses workbooks locally with SheetJS, lets you choose any sheet, preview rows, and export a styled table PDF.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => xlsxInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-pressable"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Upload .XLSX / .CSV
              </button>
              <button
                type="button"
                disabled={!spreadsheet || !selectedSheet || isBusy}
                onClick={async () => {
                  if (!spreadsheet || !selectedSheet) return;
                  setIsBusy(true);
                  try {
                    const rows = spreadsheet.sheets[selectedSheet] || [];
                    const bytes = await buildStyledTablePdfFromSheet(
                      rows,
                      selectedSheet,
                      spreadsheet.fileName.replace(/\.(xlsx|xls|csv)$/i, ''),
                      sheetOrientation
                    );
                    triggerDownload(
                      bytes,
                      `${selectedSheet.toLowerCase().replace(/\s+/g, '-')}.pdf`,
                      'application/pdf'
                    );
                    onNotify('success', `Exported sheet "${selectedSheet}" to PDF.`);
                  } catch (err) {
                    onNotify(
                      'error',
                      err instanceof Error ? err.message : 'Spreadsheet PDF export failed.'
                    );
                  } finally {
                    setIsBusy(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Export Table PDF
              </button>
            </div>
            <input
              ref={xlsxInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleSpreadsheetUpload(f);
                e.target.value = '';
              }}
            />
          </div>

          {!spreadsheet ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) handleSpreadsheetUpload(f);
              }}
              onClick={() => xlsxInputRef.current?.click()}
              className="cursor-pointer rounded-[20px] border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/70 hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] py-16 px-6 text-center space-y-2 nx-ease"
            >
              <FileSpreadsheet className="w-8 h-8 text-[var(--accent-primary)] mx-auto" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Drop an Excel (.xlsx / .xls) or .CSV spreadsheet here
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Pick sheets, inspect table rows, and export a formatted landscape or portrait PDF
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {spreadsheet.sheetNames.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setSelectedSheet(name)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium border nx-ease ${
                        selectedSheet === name
                          ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>

                <div className="inline-flex p-0.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs">
                  {(['landscape', 'portrait'] as const).map((ori) => (
                    <button
                      key={ori}
                      type="button"
                      onClick={() => setSheetOrientation(ori)}
                      className={`px-3 py-1 rounded-lg capitalize nx-ease ${
                        sheetOrientation === ori
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] font-medium'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {ori}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-[20px] nx-card overflow-auto max-h-[520px]">
                <table className="w-full text-left border-collapse text-xs">
                  <tbody>
                    {(spreadsheet.sheets[selectedSheet] || []).slice(0, 200).map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className={
                          rIdx === 0
                            ? 'bg-[var(--bg-subtle)] font-semibold text-[var(--accent-primary)] border-b border-[var(--border-strong)]'
                            : 'border-b border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]/60'
                        }
                      >
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className="px-3.5 py-2 font-mono tabular-nums whitespace-nowrap text-[var(--text-primary)]"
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
          )}
        </>
      )}

      {/* TOOL 8: PDF TO PNG / JPG */}
      {activeTool === 'pdf-to-images' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                PDF to PNG / JPG Exporter
              </h1>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Render every PDF page via pdfjs-dist canvas into lossless PNG or compact JPG images.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-0.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs">
                {(['png', 'jpg'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={async () => {
                      setRasterFormat(fmt);
                      if (rasterBytes) {
                        const rendered = await exportPdfToRasterImages(
                          rasterBytes,
                          rasterSourceName,
                          fmt,
                          rasterScale
                        );
                        setRasterPages(rendered);
                      }
                    }}
                    className={`px-3 py-1 rounded-lg uppercase nx-ease ${
                      rasterFormat === fmt
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] font-medium'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
              <div className="inline-flex p-0.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs font-mono">
                {([1, 2, 3] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={async () => {
                      setRasterScale(sc);
                      if (rasterBytes) {
                        const rendered = await exportPdfToRasterImages(
                          rasterBytes,
                          rasterSourceName,
                          rasterFormat,
                          sc
                        );
                        setRasterPages(rendered);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg nx-ease ${
                      rasterScale === sc
                        ? 'bg-[var(--accent-soft-alt)] text-[var(--accent-secondary)] font-medium'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {sc}x
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => rasterInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold"
              >
                <Upload className="w-3.5 h-3.5" />
                Select PDF
              </button>
            </div>
            <input
              ref={rasterInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleRasterPdfUpload(f);
                e.target.value = '';
              }}
            />
          </div>

          {rasterPages.length === 0 ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) handleRasterPdfUpload(f);
              }}
              onClick={() => rasterInputRef.current?.click()}
              className="cursor-pointer rounded-[20px] border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/70 hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] py-16 px-6 text-center space-y-2 nx-ease"
            >
              <ImageIcon className="w-8 h-8 text-[var(--accent-primary)] mx-auto" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Drop a PDF here to render pages as PNG or JPG
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                  {rasterPages.length} {rasterFormat.toUpperCase()} image(s) rendered
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const zip = new JSZip();
                    rasterPages.forEach((p) => zip.file(p.fileName, p.blob));
                    const blob = await zip.generateAsync({ type: 'blob' });
                    triggerDownload(
                      blob,
                      `${rasterSourceName.replace(/\.pdf$/i, '')}-${rasterFormat}.zip`,
                      'application/zip'
                    );
                    onNotify('success', 'Downloaded all rendered pages as ZIP.');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download All ({rasterFormat.toUpperCase()} ZIP)
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {rasterPages.map((pg) => (
                  <div
                    key={pg.pageNumber}
                    className="rounded-[20px] nx-card p-2.5 flex flex-col gap-2"
                  >
                    <div className="aspect-[3/4] rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] overflow-hidden flex items-center justify-center p-1">
                      <img
                        src={pg.dataUrl}
                        alt={pg.fileName}
                        className="max-w-full max-h-full object-contain"
                      />
                    </div>
                    <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                      <span>p.{pg.pageNumber}</span>
                      <span>
                        {pg.width}×{pg.height}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => triggerDownload(pg.blob, pg.fileName)}
                      className="w-full py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] hover:text-[var(--accent-primary)] text-xs font-medium text-[var(--text-primary)] nx-ease"
                    >
                      Download {rasterFormat.toUpperCase()}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* IMAGES TO PDF */}
      {activeTool === 'images-to-pdf' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                Images to PDF
              </h1>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Combine PNG, JPG, and WEBP images into a single formatted PDF document.
              </p>
            </div>
            <button
              type="button"
              onClick={() => imagesInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold"
            >
              <Upload className="w-3.5 h-3.5" />
              Add Images
            </button>
            <input
              ref={imagesInputRef}
              type="file"
              multiple
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) handleAddImages(Array.from(e.target.files));
                e.target.value = '';
              }}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-4">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files?.length) {
                    handleAddImages(Array.from(e.dataTransfer.files));
                  }
                }}
                onClick={() => imagesInputRef.current?.click()}
                className="cursor-pointer rounded-[20px] border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/70 hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] py-10 px-6 text-center nx-ease"
              >
                <ImageIcon className="w-7 h-7 text-[var(--accent-primary)] mx-auto mb-2" />
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Drop PNG, JPG, or WEBP images here
                </p>
              </div>

              {imageItems.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {imageItems.map((item, idx) => (
                    <div
                      key={item.id}
                      className="rounded-[20px] nx-card p-2.5 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between text-xs font-mono text-[var(--text-muted)]">
                        <span>#{idx + 1}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setImageItems((prev) => {
                                const cp = [...prev];
                                const [x] = cp.splice(idx, 1);
                                cp.splice(idx - 1, 0, x);
                                return cp;
                              })
                            }
                            className="p-0.5 hover:text-[var(--text-primary)] disabled:opacity-25"
                            aria-label="Move earlier"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === imageItems.length - 1}
                            onClick={() =>
                              setImageItems((prev) => {
                                const cp = [...prev];
                                const [x] = cp.splice(idx, 1);
                                cp.splice(idx + 1, 0, x);
                                return cp;
                              })
                            }
                            className="p-0.5 hover:text-[var(--text-primary)] disabled:opacity-25"
                            aria-label="Move later"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setImageItems((prev) =>
                                prev.filter((x) => x.id !== item.id)
                              )
                            }
                            className="p-0.5 hover:text-rose-500"
                            aria-label="Remove image"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="aspect-square rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] overflow-hidden flex items-center justify-center p-1">
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="max-w-full max-h-full object-contain"
                        />
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {item.file.name} · {formatBytes(item.file.size)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <aside className="lg:col-span-4 rounded-[20px] nx-card p-5 space-y-4">
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Page Settings
              </h2>
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                {(['a4', 'letter', 'fit'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setImgOptions((o) => ({ ...o, pageSize: sz }))}
                    className={`py-2 rounded-xl border capitalize nx-ease ${
                      imgOptions.pageSize === sz
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-primary)] font-medium'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={imageItems.length === 0 || isBusy}
                onClick={async () => {
                  setIsBusy(true);
                  try {
                    const bytes = await buildPdfFromImages(
                      imageItems.map((i) => i.file),
                      imgOptions
                    );
                    triggerDownload(bytes, 'nexus-images.pdf', 'application/pdf');
                    onNotify('success', `Combined ${imageItems.length} images into PDF.`);
                  } catch (err) {
                    onNotify(
                      'error',
                      err instanceof Error ? err.message : 'Image PDF build failed.'
                    );
                  } finally {
                    setIsBusy(false);
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl nx-btn-primary nx-pressable disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                Combine &amp; Download PDF ({imageItems.length})
              </button>
            </aside>
          </div>
        </>
      )}
    </div>
  );
};
