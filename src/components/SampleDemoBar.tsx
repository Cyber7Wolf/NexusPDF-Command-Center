import React, { useState } from 'react';
import { BookOpen, FileText, Loader2, ShieldAlert, Sparkles } from 'lucide-react';

export type SampleDemoAction = 'invoice' | 'epub' | 'contract-ai' | 'contract-redact';

interface SampleDemoBarProps {
  onSelectDemo: (action: SampleDemoAction) => Promise<void> | void;
  defaultContractAction?: 'contract-ai' | 'contract-redact';
  showRedactToggle?: boolean;
  layout?: 'bar' | 'bento';
  className?: string;
}

export const SampleDemoBar: React.FC<SampleDemoBarProps> = ({
  onSelectDemo,
  defaultContractAction = 'contract-ai',
  showRedactToggle = true,
  layout = 'bar',
  className = '',
}) => {
  const [busyKey, setBusyKey] = useState<SampleDemoAction | null>(null);

  const trigger = async (action: SampleDemoAction) => {
    if (busyKey) return;
    setBusyKey(action);
    try {
      await onSelectDemo(action);
    } finally {
      setBusyKey(null);
    }
  };

  if (layout === 'bento') {
    return (
      <div className={`space-y-2.5 ${className}`}>
        {/* 1. Sample Invoice -> Acrobat PDF Editor */}
        <button
          type="button"
          disabled={Boolean(busyKey)}
          onClick={() => trigger('invoice')}
          className="w-full text-left rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] p-3.5 flex items-center justify-between gap-3 nx-pressable disabled:opacity-50 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center shrink-0">
              {busyKey === 'invoice' ? (
                <Loader2 className="w-4 h-4 text-[var(--accent-primary)] animate-spin" />
              ) : (
                <FileText className="w-4 h-4 text-[var(--accent-primary)]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                Try Sample Invoice
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] truncate">
                Invoice_Demo.pdf · Acrobat Edit &amp; Sign
              </div>
            </div>
          </div>
          <span className="text-[11px] font-medium text-[var(--accent-primary)] shrink-0">
            Open
          </span>
        </button>

        {/* 2. Sample E-Book -> Reader Studio */}
        <button
          type="button"
          disabled={Boolean(busyKey)}
          onClick={() => trigger('epub')}
          className="w-full text-left rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] p-3.5 flex items-center justify-between gap-3 nx-pressable disabled:opacity-50 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft-alt)] border border-[var(--accent-border)] flex items-center justify-center shrink-0">
              {busyKey === 'epub' ? (
                <Loader2 className="w-4 h-4 text-[var(--accent-secondary)] animate-spin" />
              ) : (
                <BookOpen className="w-4 h-4 text-[var(--accent-secondary)]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                Try Sample E-Book
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] truncate">
                Future_Tech_Guide.epub · Bionic Reader
              </div>
            </div>
          </div>
          <span className="text-[11px] font-medium text-[var(--accent-secondary)] shrink-0">
            Read
          </span>
        </button>

        {/* 3. Sample Contract -> AI Intelligence or Black-Box Redact */}
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={Boolean(busyKey)}
            onClick={() => trigger(defaultContractAction)}
            className="flex-1 flex items-center gap-3 min-w-0 text-left group cursor-pointer disabled:opacity-50"
          >
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-status-soft)] border border-[var(--accent-status-border)] flex items-center justify-center shrink-0">
              {busyKey === 'contract-ai' || busyKey === 'contract-redact' ? (
                <Loader2 className="w-4 h-4 text-[var(--accent-status)] animate-spin" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-[var(--accent-status)]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] transition-colors truncate">
                Try Sample Contract
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] truncate">
                NDA_Agreement.pdf · AI Citations
              </div>
            </div>
          </button>

          {showRedactToggle && defaultContractAction === 'contract-ai' && (
            <button
              type="button"
              disabled={Boolean(busyKey)}
              onClick={() => trigger('contract-redact')}
              title="Open NDA_Agreement.pdf directly in Black-Box Redaction Studio"
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-rose-500/40 hover:text-rose-400 text-[11px] font-medium text-[var(--text-secondary)] nx-pressable whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              Redact
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${className}`}
    >
      <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] shrink-0">
        <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
        <span className="font-medium">No file handy? Test instantly with a sample:</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={Boolean(busyKey)}
          onClick={() => trigger('invoice')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-pressable whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
        >
          {busyKey === 'invoice' ? (
            <Loader2 className="w-3.5 h-3.5 text-[var(--accent-primary)] animate-spin" />
          ) : (
            <FileText className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          )}
          <span>Try Sample Invoice</span>
          <span className="text-[11px] font-mono text-[var(--text-muted)] hidden sm:inline">
            (Invoice_Demo.pdf)
          </span>
        </button>

        <button
          type="button"
          disabled={Boolean(busyKey)}
          onClick={() => trigger('epub')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] nx-pressable whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
        >
          {busyKey === 'epub' ? (
            <Loader2 className="w-3.5 h-3.5 text-[var(--accent-secondary)] animate-spin" />
          ) : (
            <BookOpen className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
          )}
          <span>Try Sample E-Book</span>
          <span className="text-[11px] font-mono text-[var(--text-muted)] hidden sm:inline">
            (Future_Tech_Guide.epub)
          </span>
        </button>

        <div className="inline-flex items-stretch rounded-xl overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <button
            type="button"
            disabled={Boolean(busyKey)}
            onClick={() => trigger(defaultContractAction)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] nx-ease whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            {busyKey === 'contract-ai' || busyKey === 'contract-redact' ? (
              <Loader2 className="w-3.5 h-3.5 text-[var(--accent-status)] animate-spin" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5 text-[var(--accent-status)]" />
            )}
            <span>Try Sample Contract</span>
            <span className="text-[11px] font-mono text-[var(--text-muted)] hidden sm:inline">
              (NDA_Agreement.pdf)
            </span>
          </button>

          {showRedactToggle && defaultContractAction === 'contract-ai' && (
            <button
              type="button"
              disabled={Boolean(busyKey)}
              onClick={() => trigger('contract-redact')}
              title="Open NDA_Agreement.pdf directly in Black-Box Redaction Studio"
              className="px-2.5 py-1.5 border-l border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:text-rose-400 text-[11px] font-medium text-[var(--text-secondary)] nx-ease whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              Redact
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
