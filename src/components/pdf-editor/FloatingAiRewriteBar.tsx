import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Languages,
  Loader2,
  Minimize2,
  RotateCcw,
  Send,
  Sparkles,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react';
import type { PdfFontFamily } from '../../types/pdfEditor';
import { getAiRequestHeaders } from '../../utils/customAiKey';
import { computeAutoFitFontSize } from '../../utils/pdfEditorEngine';
import { useOnlineStatus } from '../../utils/useOnlineStatus';
import { ensureAiConsent } from '../../utils/aiConsent';
import { AiTransparencyBadge } from '../AiTransparencyBadge';

type RewriteAction = 'fix-grammar' | 'tone' | 'translate' | 'custom';
type TonePreset = 'professional' | 'concise' | 'expand' | 'friendly';

const LANGUAGES = [
  'English',
  'Spanish',
  'French',
  'German',
  'Arabic',
  'Hindi',
  'Urdu',
  'Chinese',
  'Japanese',
] as const;

const TONE_PRESETS: Array<{ id: TonePreset; label: string }> = [
  { id: 'professional', label: 'Professional' },
  { id: 'concise', label: 'Concise / Shorter' },
  { id: 'expand', label: 'Expand / Detailed' },
  { id: 'friendly', label: 'Friendly' },
];

export interface FloatingAiRewriteBarProps {
  text: string;
  fontSize: number;
  fontFamily: PdfFontFamily;
  boxWidthPt: number;
  boxHeightPt: number;
  topRatio: number;
  leftRatio: number;
  onApplyRewrite: (newText: string, newFontSize?: number) => void;
}

export const FloatingAiRewriteBar: React.FC<FloatingAiRewriteBarProps> = ({
  text,
  fontSize,
  fontFamily,
  boxWidthPt,
  boxHeightPt,
  topRatio,
  leftRatio,
  onApplyRewrite,
}) => {
  const isOnline = useOnlineStatus();
  const [openMenu, setOpenMenu] = useState<'none' | 'tone' | 'translate' | 'custom'>('none');
  const [customInstruction, setCustomInstruction] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewResult, setPreviewResult] = useState<{
    rewrittenText: string;
    changeNote: string;
    lastPayload: {
      action: RewriteAction;
      tonePreset?: TonePreset;
      targetLanguage?: string;
      customInstruction?: string;
    };
  } | null>(null);
  const [autoFitEnabled, setAutoFitEnabled] = useState(false);

  const customInputRef = useRef<HTMLInputElement | null>(null);

  // Flip below the box if near the top edge of the page
  const flipBelow = topRatio < 0.16;
  const clampedLeftPct = Math.max(2, Math.min(62, leftRatio * 100));

  useEffect(() => {
    setPreviewResult(null);
    setErrorMsg(null);
    setAutoFitEnabled(false);
  }, [text]);

  const suggestedFitSize = useMemo(() => {
    if (!previewResult) return fontSize;
    return computeAutoFitFontSize(
      previewResult.rewrittenText,
      fontSize,
      boxWidthPt,
      boxHeightPt,
      fontFamily
    );
  }, [previewResult, fontSize, boxWidthPt, boxHeightPt, fontFamily]);

  const needsAutoFit = Boolean(previewResult && suggestedFitSize < fontSize - 0.4);

  const runAiRewrite = async (payload: {
    action: RewriteAction;
    tonePreset?: TonePreset;
    targetLanguage?: string;
    customInstruction?: string;
  }) => {
    if (!isOnline || !text.trim()) return;
    if (!(await ensureAiConsent('AI Magic Rewrite (PDF Editor)'))) return;
    setIsLoading(true);
    setErrorMsg(null);
    setOpenMenu('none');

    try {
      const res = await fetch('/api/ai-rewrite', {
        method: 'POST',
        headers: getAiRequestHeaders(),
        body: JSON.stringify({
          text,
          ...payload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      const nextText = typeof data.rewrittenText === 'string' ? data.rewrittenText : text;
      setPreviewResult({
        rewrittenText: nextText,
        changeNote: typeof data.changeNote === 'string' ? data.changeNote : 'AI Rewrite ready',
        lastPayload: payload,
      });
      const autoSize = computeAutoFitFontSize(nextText, fontSize, boxWidthPt, boxHeightPt, fontFamily);
      setAutoFitEnabled(autoSize < fontSize - 0.4);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach AI Rewrite service.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!previewResult) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPreviewResult(null);
      } else if (e.key === 'Enter' && !e.shiftKey) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          onApplyRewrite(
            previewResult.rewrittenText,
            autoFitEnabled ? suggestedFitSize : undefined
          );
          setPreviewResult(null);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewResult, autoFitEnabled, suggestedFitSize, onApplyRewrite]);

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        left: `${clampedLeftPct}%`,
        ...(flipBelow ? { top: 'calc(100% + 8px)' } : { bottom: 'calc(100% + 8px)' }),
      }}
      className="absolute z-40 min-w-[290px] max-w-[92vw] sm:max-w-[440px]"
    >
      {/* Main Floating Toolbar */}
      <div className="rounded-xl bg-[var(--bg-elevated)] backdrop-blur-md border border-[var(--accent-border)] shadow-[var(--card-shadow-hover)] p-1.5 flex flex-wrap items-center gap-1 text-[11px] text-[var(--text-primary)]">
        <span className="inline-flex items-center gap-1 px-2 py-1 text-[var(--accent-primary)] font-semibold whitespace-nowrap shrink-0">
          <Sparkles className="w-3.5 h-3.5" />
          AI Rewrite
        </span>

        {!isOnline ? (
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--accent-status)] text-[11px]"
            title="AI Rewrite requires internet — manual text editing remains fully available offline"
          >
            <WifiOff className="w-3 h-3 shrink-0" />
            AI Rewrite requires internet
          </span>
        ) : (
          <>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => runAiRewrite({ action: 'fix-grammar' })}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
              title="Fix grammar, spelling, and punctuation"
            >
              {isLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3 text-[var(--accent-status)]" />}
              Fix Grammar
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => setOpenMenu((m) => (m === 'tone' ? 'none' : 'tone'))}
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                openMenu === 'tone'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border-[var(--border-hairline)]'
              }`}
            >
              Tone
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => setOpenMenu((m) => (m === 'translate' ? 'none' : 'translate'))}
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                openMenu === 'translate'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border-[var(--border-hairline)]'
              }`}
            >
              <Languages className="w-3 h-3 text-[var(--accent-primary)]" />
              Translate
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                setOpenMenu((m) => (m === 'custom' ? 'none' : 'custom'));
                setTimeout(() => customInputRef.current?.focus(), 30);
              }}
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                openMenu === 'custom'
                  ? 'bg-[var(--accent-status-soft)] border-[var(--accent-status-border)] text-[var(--accent-status)]'
                  : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border-[var(--border-hairline)]'
              }`}
            >
              Custom
            </button>
          </>
        )}
      </div>

      {/* Tone Submenu */}
      {openMenu === 'tone' && isOnline && (
        <div className="mt-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-1.5 shadow-[var(--card-shadow-hover)] grid grid-cols-2 gap-1 text-[11px]">
          {TONE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => runAiRewrite({ action: 'tone', tonePreset: preset.id })}
              className="px-2.5 py-1.5 rounded-lg text-left bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}

      {/* 9-Language Translate Submenu */}
      {openMenu === 'translate' && isOnline && (
        <div className="mt-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-1.5 shadow-[var(--card-shadow-hover)] grid grid-cols-3 gap-1 text-[11px]">
          {LANGUAGES.map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => runAiRewrite({ action: 'translate', targetLanguage: lang })}
              className="px-2 py-1.5 rounded-lg text-center bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              {lang}
            </button>
          ))}
        </div>
      )}

      {/* Custom Instruction Inline Input */}
      {openMenu === 'custom' && isOnline && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (customInstruction.trim()) {
              runAiRewrite({
                action: 'custom',
                customInstruction: customInstruction.trim(),
              });
            }
          }}
          className="mt-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--accent-border)] p-1.5 shadow-[var(--card-shadow-hover)] flex items-center gap-1.5"
        >
          <input
            ref={customInputRef}
            type="text"
            value={customInstruction}
            onChange={(e) => setCustomInstruction(e.target.value)}
            placeholder="Tell AI how to change this..."
            className="flex-1 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
          />
          <button
            type="submit"
            disabled={isLoading || !customInstruction.trim()}
            className="nx-btn-primary nx-pressable px-2.5 py-1.5 rounded-lg disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Send className="w-3 h-3" />
            Go
          </button>
        </form>
      )}

      {/* Error Message */}
      {errorMsg && (
        <div className="mt-1.5 rounded-xl bg-rose-500/15 border border-rose-500/50 px-3 py-2 text-[11px] text-rose-600 dark:text-rose-100 flex items-center justify-between gap-2 shadow-xl">
          <span className="leading-snug">{errorMsg}</span>
          {errorMsg.toLowerCase().includes('limit') && (
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('omnidoc:open-vault-modal', { detail: { tab: 'security' } })
                )
              }
              className="px-2 py-1 rounded bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Add BYOK Key
            </button>
          )}
        </div>
      )}

      {/* Before / After Inline Diff Preview */}
      {previewResult && (
        <div className="mt-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--accent-status-border)] p-3 shadow-[var(--card-shadow-hover)] space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[var(--accent-status)]">
              AI Preview · {previewResult.changeNote}
            </span>
            <button
              type="button"
              onClick={() => setPreviewResult(null)}
              className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="Discard AI preview"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <AiTransparencyBadge compact />

          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            <div className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)] line-through">
              {text}
            </div>
            <div className="px-2.5 py-2 rounded-lg bg-[var(--accent-status-soft)] border border-[var(--accent-status-border)] text-xs text-[var(--text-primary)] whitespace-pre-wrap">
              {previewResult.rewrittenText}
            </div>
          </div>

          {needsAutoFit && (
            <button
              type="button"
              onClick={() => setAutoFitEnabled((v) => !v)}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                autoFitEnabled
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--accent-border)]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Minimize2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Auto-Fit Font Size ({fontSize}pt → {suggestedFitSize}pt)
              </span>
              <span className="font-mono text-[10px]">
                {autoFitEnabled ? 'Active' : 'Apply'}
              </span>
            </button>
          )}

          <div className="flex items-center justify-end gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => setPreviewResult(null)}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[11px] font-medium cursor-pointer"
            >
              Discard (Esc)
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => runAiRewrite(previewResult.lastPayload)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] text-[11px] font-medium cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Retry
            </button>
            <button
              type="button"
              onClick={() => {
                onApplyRewrite(
                  previewResult.rewrittenText,
                  autoFitEnabled ? suggestedFitSize : undefined
                );
                setPreviewResult(null);
              }}
              className="nx-btn-primary nx-pressable inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Accept (Enter)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
