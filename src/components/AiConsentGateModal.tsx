import React, { useEffect, useState } from 'react';
import { ShieldCheck, Sparkles, X, Lock, ExternalLink } from 'lucide-react';
import {
  grantAiConsent,
  openLegalModal,
  REQUEST_AI_CONSENT_EVENT,
  type LegalLanguage,
} from '../utils/aiConsent';

interface PendingConsentRequest {
  featureName: string;
  resolve: (accepted: boolean) => void;
}

export const AiConsentGateModal: React.FC = () => {
  const [pending, setPending] = useState<PendingConsentRequest | null>(null);
  const [checked, setChecked] = useState(false);
  const [lang, setLang] = useState<LegalLanguage>('en');

  useEffect(() => {
    const onRequest = (e: Event) => {
      const detail = (e as CustomEvent<PendingConsentRequest>).detail;
      if (!detail || typeof detail.resolve !== 'function') return;
      setChecked(false);
      setPending((prev) => {
        if (prev) prev.resolve(false);
        return detail;
      });
    };
    window.addEventListener(REQUEST_AI_CONSENT_EVENT, onRequest);
    return () => window.removeEventListener(REQUEST_AI_CONSENT_EVENT, onRequest);
  }, []);

  useEffect(() => {
    if (!pending) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        pending.resolve(false);
        setPending(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pending]);

  if (!pending) return null;

  const handleCancel = () => {
    pending.resolve(false);
    setPending(null);
  };

  const handleConfirm = () => {
    if (!checked) return;
    grantAiConsent();
    pending.resolve(true);
    setPending(null);
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-[var(--bg-backdrop)] backdrop-blur-sm flex items-center justify-center p-4"
      onClick={handleCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-gate-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-[20px] nx-card overflow-hidden text-[var(--text-primary)]"
      >
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 bg-[var(--bg-surface)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] shrink-0">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="ai-gate-title" className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate">
                {lang === 'de'
                  ? 'Altersbestätigung (18+) & KI-Datenschutz'
                  : '18+ Confirmation & AI Data Processing Notice'}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                {pending.featureName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-[11px]"
              role="group"
              aria-label="Language switch"
            >
              <button
                type="button"
                onClick={() => setLang('de')}
                className={`px-2 py-0.5 rounded font-medium nx-ease cursor-pointer ${
                  lang === 'de'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                DE
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2 py-0.5 rounded font-medium nx-ease cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={handleCancel}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] nx-pressable"
              aria-label="Close AI consent dialog"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 text-xs leading-relaxed text-[var(--text-secondary)]">
          <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-[var(--accent-status)] font-semibold">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {lang === 'de'
                  ? 'Lokale PDF-, Reader- & Tresor-Tools bleiben 100 % offline'
                  : 'Local PDF, Reader & Vault tools remain 100% offline'}
              </span>
            </div>
            <p className="text-[var(--text-secondary)]">
              {lang === 'de'
                ? 'Nur wenn Sie eine KI-Funktion aktiv starten, werden ausgewählte Textauszüge oder Dokumentseiten TLS-verschlüsselt über unseren Google Cloud Run Server an die Google Gemini API übermittelt. KI-Ergebnisse dienen nur zur Unterstützung und ersetzen keine Rechts- oder Finanzberatung.'
                : 'Only when you actively trigger an AI feature are selected excerpts or document pages transmitted over encrypted TLS/HTTPS via our Google Cloud Run server to the Google Gemini API. AI outputs are informational aids and do not constitute legal or financial advice.'}
            </p>
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] cursor-pointer nx-ease">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-[var(--border-strong)] bg-[var(--bg-surface)] shrink-0 accent-[var(--accent-primary)]"
            />
            <span className="text-xs text-[var(--text-primary)] leading-relaxed">
              {lang === 'de'
                ? 'Ich bestätige, dass ich mindestens 18 Jahre alt bin und der Datenschutzerklärung (DSGVO) sowie den AGB für die KI-Dokumentenverarbeitung zustimme.'
                : 'I confirm that I am at least 18 years old and agree to the Privacy Policy (DSGVO) & Terms of Use for AI document processing.'}
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
            <button
              type="button"
              onClick={() => openLegalModal('privacy', lang)}
              className="inline-flex items-center gap-1 text-[var(--accent-primary)] hover:underline underline-offset-2 cursor-pointer"
            >
              <span>{lang === 'de' ? 'Datenschutzerklärung (DSGVO)' : 'Privacy Policy (DSGVO)'}</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => openLegalModal('agb', lang)}
              className="inline-flex items-center gap-1 text-[var(--accent-primary)] hover:underline underline-offset-2 cursor-pointer"
            >
              <span>{lang === 'de' ? 'AGB / Nutzungsbedingungen (18+)' : 'AGB / Terms of Use (18+)'}</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={handleCancel}
            className="px-3.5 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] nx-pressable cursor-pointer"
          >
            {lang === 'de' ? 'Abbrechen (Nur Lokal nutzen)' : 'Cancel (Use Local Tools Only)'}
          </button>
          <button
            type="button"
            disabled={!checked}
            onClick={handleConfirm}
            className="nx-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl disabled:opacity-45 text-xs font-semibold cursor-pointer disabled:cursor-not-allowed"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>{lang === 'de' ? 'Bestätigen & KI starten' : 'Confirm & Continue to AI'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
