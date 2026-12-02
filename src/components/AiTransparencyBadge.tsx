import React from 'react';
import { Sparkles } from 'lucide-react';

interface AiTransparencyBadgeProps {
  compact?: boolean;
  className?: string;
}

export const AiTransparencyBadge: React.FC<AiTransparencyBadgeProps> = ({
  compact = false,
  className = '',
}) => {
  return (
    <div
      role="note"
      aria-label="EU AI Act Art. 50 transparency label: KI-generiert / AI-Generated — Please verify critical information"
      className={`inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent-status-border)] bg-[var(--accent-status-soft)] text-[var(--text-primary)] ${
        compact ? 'px-2.5 py-0.5 text-[10px]' : 'px-3 py-1 text-[11px]'
      } ${className}`}
    >
      <Sparkles className="w-3 h-3 text-[var(--accent-status)] shrink-0" aria-hidden="true" />
      <span className="leading-snug">
        <strong className="font-semibold text-[var(--text-primary)]">KI-generiert / AI-Generated</strong>
        <span className="text-[var(--text-secondary)]"> — Please verify critical information</span>
      </span>
    </div>
  );
};
