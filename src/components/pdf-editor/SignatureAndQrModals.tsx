import React, { useEffect, useRef, useState } from 'react';
import { Eraser, QrCode, X } from 'lucide-react';
import type { SavedSignatureItem } from '../../types';
import { generateQrCodeDataUrl } from '../../utils/pdfEditorEngine';

interface SignatureModalProps {
  open: boolean;
  onClose: () => void;
  onPlaceSignature: (dataUrl: string, label: string, saveToLib: boolean) => void;
  savedSignatures: SavedSignatureItem[];
}

export const SignatureModal: React.FC<SignatureModalProps> = ({
  open,
  onClose,
  onPlaceSignature,
}) => {
  const [sigTab, setSigTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [sigColor, setSigColor] = useState('#0f172a');
  const [typedSig, setTypedSig] = useState('Alex Mercer');
  const [typedStyle, setTypedStyle] = useState<'script' | 'serif' | 'clean'>('script');
  const [saveSigToLibrary, setSaveSigToLibrary] = useState(true);

  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open || sigTab !== 'draw') return;
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = sigColor;
  }, [open, sigTab]);

  useEffect(() => {
    const ctx = sigCanvasRef.current?.getContext('2d');
    if (ctx) ctx.strokeStyle = sigColor;
  }, [sigColor]);

  if (!open) return null;

  const handlePlaceCanvas = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    onPlaceSignature(canvas.toDataURL('image/png'), 'Drawn Signature', saveSigToLibrary);
  };

  const handlePlaceTyped = () => {
    if (!typedSig.trim()) return;
    const canvas = document.createElement('canvas');
    canvas.width = 580;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = sigColor;
    ctx.font =
      typedStyle === 'script'
        ? '700 74px "Caveat", cursive, Georgia, serif'
        : typedStyle === 'serif'
          ? 'italic 62px Georgia, serif'
          : '600 52px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(typedSig.trim(), canvas.width / 2, canvas.height / 2);
    onPlaceSignature(canvas.toDataURL('image/png'), typedSig.trim(), saveSigToLibrary);
  };

  const handleUploadImage = async (file: File) => {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed loading signature image.'));
        el.src = url;
      });
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || 400;
      c.height = img.naturalHeight || 160;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      onPlaceSignature(
        c.toDataURL('image/png'),
        file.name.replace(/\.[^.]+$/, ''),
        saveSigToLibrary
      );
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--bg-backdrop)] backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="E-Signature Studio"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-4 shadow-[var(--card-shadow-hover)] text-[var(--text-primary)]"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
            E-Signature Studio
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close E-Signature modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
          {(['draw', 'type', 'upload'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setSigTab(tab)}
              className={`py-2 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                sigTab === tab
                  ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <div className="flex items-center gap-2">
            <span>Ink:</span>
            {[
              { label: 'Black', hex: '#0f172a' },
              { label: 'Blue', hex: '#0369a1' },
              { label: 'Emerald', hex: '#047857' },
            ].map((ink) => (
              <button
                key={ink.hex}
                type="button"
                onClick={() => setSigColor(ink.hex)}
                className={`px-2.5 py-1 rounded border text-xs cursor-pointer ${
                  sigColor === ink.hex
                    ? 'border-[var(--accent-primary)] text-[var(--text-primary)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-muted)]'
                }`}
              >
                {ink.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={saveSigToLibrary}
              onChange={(e) => setSaveSigToLibrary(e.target.checked)}
              className="accent-[var(--accent-primary)]"
            />
            Save locally for reuse
          </label>
        </div>

        {sigTab === 'draw' && (
          <div className="space-y-3">
            <div className="rounded-xl bg-white border border-[var(--border-strong)] overflow-hidden">
              <canvas
                ref={sigCanvasRef}
                width={460}
                height={170}
                onPointerDown={(e) => {
                  const canvas = sigCanvasRef.current;
                  const ctx = canvas?.getContext('2d');
                  if (!canvas || !ctx) return;
                  const rect = canvas.getBoundingClientRect();
                  isDrawingRef.current = true;
                  ctx.beginPath();
                  ctx.moveTo(
                    ((e.clientX - rect.left) / rect.width) * canvas.width,
                    ((e.clientY - rect.top) / rect.height) * canvas.height
                  );
                }}
                onPointerMove={(e) => {
                  if (!isDrawingRef.current) return;
                  const canvas = sigCanvasRef.current;
                  const ctx = canvas?.getContext('2d');
                  if (!canvas || !ctx) return;
                  const rect = canvas.getBoundingClientRect();
                  ctx.lineTo(
                    ((e.clientX - rect.left) / rect.width) * canvas.width,
                    ((e.clientY - rect.top) / rect.height) * canvas.height
                  );
                  ctx.stroke();
                }}
                onPointerUp={() => {
                  isDrawingRef.current = false;
                }}
                onPointerLeave={() => {
                  isDrawingRef.current = false;
                }}
                className="w-full h-40 touch-none cursor-crosshair block"
              />
            </div>
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  const c = sigCanvasRef.current;
                  const ctx = c?.getContext('2d');
                  if (c && ctx) ctx.clearRect(0, 0, c.width, c.height);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear Pad
              </button>
              <button
                type="button"
                onClick={handlePlaceCanvas}
                className="nx-btn-primary nx-pressable px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Place Signature on Page
              </button>
            </div>
          </div>
        )}

        {sigTab === 'type' && (
          <div className="space-y-3">
            <input
              type="text"
              value={typedSig}
              onChange={(e) => setTypedSig(e.target.value)}
              placeholder="Type your signature..."
              className="w-full px-3.5 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
            />
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'script', label: 'Calligraphic' },
                  { id: 'serif', label: 'Classic Serif' },
                  { id: 'clean', label: 'Clean Sans' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setTypedStyle(st.id)}
                  className={`py-2 rounded-lg border text-xs cursor-pointer ${
                    typedStyle === st.id
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <div className="h-24 rounded-xl bg-white border border-[var(--border-strong)] flex items-center justify-center px-4">
              <span
                style={{
                  color: sigColor,
                  fontFamily:
                    typedStyle === 'script'
                      ? '"Caveat", cursive, Georgia, serif'
                      : typedStyle === 'clean'
                        ? 'Plus Jakarta Sans, sans-serif'
                        : 'Georgia, serif',
                  fontStyle: typedStyle === 'serif' ? 'italic' : 'normal',
                }}
                className={typedStyle === 'script' ? 'text-4xl truncate' : 'text-3xl truncate'}
              >
                {typedSig || 'Signature'}
              </span>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handlePlaceTyped}
                className="nx-btn-primary nx-pressable px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Place Signature on Page
              </button>
            </div>
          </div>
        )}

        {sigTab === 'upload' && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="w-full py-10 rounded-xl border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--accent-primary)] text-xs text-[var(--text-secondary)] cursor-pointer"
            >
              Click to upload a transparent PNG or JPG signature stamp
            </button>
            <input
              ref={uploadInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadImage(f);
                e.target.value = '';
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
};

interface QrModalProps {
  open: boolean;
  onClose: () => void;
  onPlaceQr: (dataUrl: string, content: string) => void;
}

export const QrGeneratorModal: React.FC<QrModalProps> = ({ open, onClose, onPlaceQr }) => {
  const [content, setContent] = useState('https://');
  const [fgColor, setFgColor] = useState('#0f172a');
  const [previewUrl, setPreviewUrl] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    generateQrCodeDataUrl(content, fgColor, '#ffffff')
      .then((url) => {
        if (active) setPreviewUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, content, fgColor]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--bg-backdrop)] backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Live QR Code Generator"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-4 shadow-[var(--card-shadow-hover)] text-[var(--text-primary)]"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[var(--accent-primary)]" />
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Insert Live QR Code
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close QR Code Generator"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <label className="block text-xs text-[var(--text-secondary)]">URL or Text Content</label>
          <input
            type="text"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="https://example.com/verify"
            className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
          />
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-[var(--text-muted)]">QR Module Color</span>
          <div className="flex items-center gap-1.5">
            {['#0f172a', '#0284c7', '#059669', '#4f46e5'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setFgColor(c)}
                style={{ backgroundColor: c }}
                className={`w-6 h-6 rounded-md border cursor-pointer ${
                  fgColor === c ? 'ring-2 ring-[var(--accent-primary)] border-white' : 'border-[var(--border-hairline)]'
                }`}
                aria-label={`Color ${c}`}
              />
            ))}
          </div>
        </div>

        <div className="flex justify-center p-4 rounded-xl bg-white border border-[var(--border-strong)]">
          {previewUrl && (
            <img src={previewUrl} alt="QR Code Preview" className="w-40 h-40 object-contain" />
          )}
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!previewUrl}
            onClick={() => {
              onPlaceQr(previewUrl, content.trim() || 'https://omnidoc.local');
              onClose();
            }}
            className="nx-btn-primary nx-pressable px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
          >
            Place QR on Page
          </button>
        </div>
      </div>
    </div>
  );
};
