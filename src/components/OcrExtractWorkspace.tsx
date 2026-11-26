import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  ScanText,
  Download,
  Copy,
  Check,
  FileText,
  Loader2,
} from 'lucide-react';
import type { OcrPageResult } from '../types';
import { buildDocxFromPages } from '../utils/officeConvert';
import { buildSearchablePdfFromOcr, runClientOcrOnFiles } from '../utils/ocrEngine';
import { triggerDownload } from '../utils/pdfClient';

interface OcrExtractWorkspaceProps {
  pendingFiles: File[] | null;
  onConsumePendingFiles: () => void;
  onNotify: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

export const OcrExtractWorkspace: React.FC<OcrExtractWorkspaceProps> = ({
  pendingFiles,
  onConsumePendingFiles,
  onNotify,
}) => {
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [lang, setLang] = useState('eng');
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState({
    currentPage: 0,
    totalPages: 0,
    status: '',
    percent: 0,
  });
  const [results, setResults] = useState<OcrPageResult[]>([]);
  const [copiedAll, setCopiedAll] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const startOcr = async (filesToProcess: File[]) => {
    if (filesToProcess.length === 0) return;
    setStagedFiles(filesToProcess);
    setResults([]);
    setIsRunning(true);
    setProgress({
      currentPage: 1,
      totalPages: filesToProcess.length,
      status: 'Preparing OCR pipeline...',
      percent: 5,
    });

    try {
      const ocrPages = await runClientOcrOnFiles(filesToProcess, lang, (upd) => {
        const overall =
          ((upd.currentPage - 1 + upd.pageProgress) / Math.max(1, upd.totalPages)) * 100;
        setProgress({
          currentPage: upd.currentPage,
          totalPages: upd.totalPages,
          status: upd.status,
          percent: Math.min(99, Math.max(4, Math.round(overall))),
        });
      });
      setResults(ocrPages);
      setProgress({
        currentPage: ocrPages.length,
        totalPages: ocrPages.length,
        status: 'OCR complete',
        percent: 100,
      });
      onNotify(
        'success',
        `OCR completed across ${ocrPages.length} page${ocrPages.length === 1 ? '' : 's'}.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'OCR failed.');
    } finally {
      setIsRunning(false);
    }
  };

  useEffect(() => {
    if (pendingFiles && pendingFiles.length > 0) {
      const files = [...pendingFiles];
      onConsumePendingFiles();
      startOcr(files);
    }
  }, [pendingFiles]);

  const combinedText = results
    .map((r) => `--- Page ${r.pageNumber} ---\n${r.text}`)
    .join('\n\n');

  const handleDownloadTxt = () => {
    if (results.length === 0) return;
    triggerDownload(combinedText, 'ocr-extracted-text.txt', 'text/plain;charset=utf-8');
    onNotify('success', 'Downloaded ocr-extracted-text.txt.');
  };

  const handleDownloadDocx = async () => {
    if (results.length === 0) return;
    try {
      const blob = await buildDocxFromPages(
        results.map((r) => ({
          pageNumber: r.pageNumber,
          textLines: r.text.split(/\r?\n/).filter(Boolean),
        })),
        'OCR Extracted Document'
      );
      triggerDownload(
        blob,
        'ocr-extracted-document.docx',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      onNotify('success', 'Downloaded ocr-extracted-document.docx.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'DOCX export failed.');
    }
  };

  const handleDownloadSearchablePdf = async () => {
    if (results.length === 0) return;
    try {
      const bytes = await buildSearchablePdfFromOcr(results);
      triggerDownload(bytes, 'ocr-searchable.pdf', 'application/pdf');
      onNotify('success', 'Downloaded searchable PDF with embedded OCR text layer.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Searchable PDF export failed.'
      );
    }
  };

  return (
    <div className="px-5 lg:px-8 py-6 max-w-[1440px] w-full mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-50">
            OCR Text & Searchable PDF Extractor
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Client-side Tesseract.js OCR running in a cached Web Worker with live page progress.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            aria-label="OCR Language"
            className="px-3 py-2 rounded-lg bg-[#111827] border border-slate-700 text-xs text-slate-200"
          >
            <option value="eng">English (eng)</option>
            <option value="deu">German (deu)</option>
            <option value="fra">French (fra)</option>
            <option value="spa">Spanish (spa)</option>
          </select>

          <button
            type="button"
            disabled={isRunning}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Scanned PDF / Images
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                startOcr(Array.from(e.target.files));
              }
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files?.length && !isRunning) {
            startOcr(Array.from(e.dataTransfer.files));
          }
        }}
        onClick={() => !isRunning && fileInputRef.current?.click()}
        className={`cursor-pointer rounded-2xl border-2 border-dashed transition-colors ${
          results.length === 0 ? 'py-14 px-6' : 'py-5 px-6'
        } border-slate-700/80 bg-[#111827]/75 hover:border-emerald-500/50 text-center`}
      >
        <ScanText className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
        <p className="text-sm font-semibold text-slate-100">
          {stagedFiles.length > 0
            ? `Loaded: ${stagedFiles.map((f) => f.name).join(', ')}`
            : 'Drop scanned PDFs or PNG/JPG images to run client-side OCR'}
        </p>
        <p className="text-xs text-slate-400 mt-1">
          Export extracted text to .txt, .docx, or a multi-page Searchable PDF
        </p>
      </div>

      {/* Live Progress Bar */}
      {isRunning && (
        <div className="rounded-2xl bg-[#111827] border border-cyan-500/40 p-5 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-cyan-300 font-medium">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{progress.status}</span>
            </div>
            <div className="font-mono tabular-nums text-slate-300">
              Page {progress.currentPage} of {progress.totalPages} · {progress.percent}%
            </div>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-200"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Results & Export Actions */}
      {results.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#111827] border border-slate-800 p-4">
            <div className="text-xs text-slate-300 tabular-nums">
              Recognized <span className="font-semibold text-slate-100">{results.length}</span>{' '}
              page(s) · Average confidence{' '}
              <span className="font-mono text-emerald-300">
                {Math.round(
                  results.reduce((s, r) => s + r.confidence, 0) / results.length
                )}
                %
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(combinedText);
                  setCopiedAll(true);
                  setTimeout(() => setCopiedAll(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-[#090D16] text-xs font-medium text-slate-200 hover:border-cyan-500/50"
              >
                {copiedAll ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedAll ? 'Copied' : 'Copy Text'}
              </button>

              <button
                type="button"
                onClick={handleDownloadTxt}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 bg-[#090D16] hover:border-cyan-500/50 text-xs font-medium text-slate-200"
              >
                <FileText className="w-3.5 h-3.5 text-cyan-400" />
                Download .TXT
              </button>

              <button
                type="button"
                onClick={handleDownloadDocx}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 bg-[#090D16] hover:border-emerald-500/50 text-xs font-medium text-slate-200"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                Download .DOCX
              </button>

              <button
                type="button"
                onClick={handleDownloadSearchablePdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Download Searchable PDF
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {results.map((page) => (
              <div
                key={page.pageNumber}
                className="grid grid-cols-1 lg:grid-cols-12 gap-4 rounded-2xl bg-[#111827] border border-slate-800 p-4"
              >
                <div className="lg:col-span-4 rounded-xl bg-[#090D16] border border-slate-800 p-2 flex items-center justify-center">
                  <img
                    src={page.imageDataUrl}
                    alt={`Scanned Page ${page.pageNumber}`}
                    className="max-h-72 object-contain rounded"
                  />
                </div>
                <div className="lg:col-span-8 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-cyan-300">
                      Page {page.pageNumber}
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      Confidence: {page.confidence}% · {page.words.length} words
                    </span>
                  </div>
                  <textarea
                    value={page.text}
                    onChange={(e) => {
                      const val = e.target.value;
                      setResults((prev) =>
                        prev.map((p) =>
                          p.pageNumber === page.pageNumber ? { ...p, text: val } : p
                        )
                      );
                    }}
                    rows={10}
                    className="flex-1 w-full rounded-xl bg-[#090D16] border border-slate-800 p-3 font-mono text-xs text-slate-200 leading-relaxed focus:outline-none focus:border-emerald-400"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
