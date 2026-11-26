import React, { useState } from 'react';
import { BookOpen, FileText, Loader2, ShieldAlert, Sparkles } from 'lucide-react';

export type SampleDemoAction = 'invoice' | 'epub' | 'contract-ai' | 'contract-redact';

interface SampleDemoBarProps {
  onSelectDemo: (action: SampleDemoAction) => Promise<void> | void;
  defaultContractAction?: 'contract-ai' | 'contract-redact';
  showRedactToggle?: boolean;
  className?: string;
}

export const SampleDemoBar: React.FC<SampleDemoBarProps> = ({
  onSelectDemo,
  defaultContractAction = 'contract-ai',
  showRedactToggle = true,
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

  return (
    <div
      className={`rounded-xl bg-[#111827]/75 border border-slate-800/90 px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${className}`}
    >
      <div className="flex items-center gap-2 text-xs text-slate-300 shrink-0">
        <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
        <span className="font-medium">No file handy? Test instantly with a sample:</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* 1. Sample Invoice -> Acrobat PDF Editor */}
        <button
          type="button"
          disabled={Boolean(busyKey)}
          onClick={() => trigger('invoice')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#090D16] hover:bg-slate-900 border border-cyan-500/35 hover:border-cyan-400 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          {busyKey === 'invoice' ? (
            <Loader2 className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
          ) : (
            <FileText className="w-3.5 h-3.5 text-cyan-400" />
          )}
          <span>Try Sample Invoice</span>
          <span className="text-[11px] font-mono text-cyan-300/85 hidden sm:inline">
            (Invoice_Demo.pdf)
          </span>
        </button>

        {/* 2. Sample E-Book -> Reader Studio */}
        <button
          type="button"
          disabled={Boolean(busyKey)}
          onClick={() => trigger('epub')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#090D16] hover:bg-slate-900 border border-emerald-500/35 hover:border-emerald-400 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          {busyKey === 'epub' ? (
            <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
          ) : (
            <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
          )}
          <span>Try Sample E-Book</span>
          <span className="text-[11px] font-mono text-emerald-300/85 hidden sm:inline">
            (Future_Tech_Guide.epub)
          </span>
        </button>

        {/* 3. Sample Contract -> AI Intelligence or Black-Box Redact */}
        <div className="inline-flex items-stretch rounded-lg overflow-hidden border border-slate-700/90 bg-[#090D16]">
          <button
            type="button"
            disabled={Boolean(busyKey)}
            onClick={() => trigger(defaultContractAction)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 hover:bg-slate-900 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {busyKey === 'contract-ai' || busyKey === 'contract-redact' ? (
              <Loader2 className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
            )}
            <span>Try Sample Contract</span>
            <span className="text-[11px] font-mono text-slate-400 hidden sm:inline">
              (NDA_Agreement.pdf)
            </span>
          </button>

          {showRedactToggle && defaultContractAction === 'contract-ai' && (
            <button
              type="button"
              disabled={Boolean(busyKey)}
              onClick={() => trigger('contract-redact')}
              title="Open NDA_Agreement.pdf directly in Black-Box Redaction Studio"
              className="px-2.5 py-1.5 border-l border-slate-800 bg-rose-950/25 hover:bg-rose-950/50 text-[11px] font-medium text-rose-300 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              Redact
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
