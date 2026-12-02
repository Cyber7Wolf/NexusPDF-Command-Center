import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Globe,
  Loader2,
  Mail,
  Scale,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteAllLocalBrowserData,
  getSavedLegalLanguage,
  saveLegalLanguage,
  type LegalLanguage,
  type LegalModalTab,
} from '../utils/aiConsent';
import { useOnlineStatus } from '../utils/useOnlineStatus';

interface LegalComplianceModalsProps {
  open: boolean;
  initialTab: LegalModalTab;
  initialLang?: LegalLanguage;
  onClose: () => void;
  onNotify?: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

function createMathChallenge() {
  const a = Math.floor(Math.random() * 7) + 2;
  const b = Math.floor(Math.random() * 7) + 2;
  return { a, b };
}

export const LegalComplianceModals: React.FC<LegalComplianceModalsProps> = ({
  open,
  initialTab,
  initialLang,
  onClose,
  onNotify,
}) => {
  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<LegalModalTab>(initialTab);
  const [lang, setLang] = useState<LegalLanguage>(() => initialLang || getSavedLegalLanguage());

  // Impressum Schnellkontakt form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [challenge, setChallenge] = useState(() => createMathChallenge());
  const [challengeAnswer, setChallengeAnswer] = useState('');
  const [formOpenedAt, setFormOpenedAt] = useState(() => Date.now());
  const [sendingContact, setSendingContact] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactTicket, setContactTicket] = useState<string | null>(null);

  // Privacy local data wipe state
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wipingData, setWipingData] = useState(false);
  const [wipedDone, setWipedDone] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      if (initialLang) setLang(initialLang);
      setFormOpenedAt(Date.now());
      setContactError(null);
      setConfirmWipe(false);
      setWipedDone(false);
    }
  }, [open, initialTab, initialLang]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleToggleLang = (next: LegalLanguage) => {
    setLang(next);
    saveLegalLanguage(next);
  };

  const handleSubmitContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    setContactTicket(null);

    if (honeypot.trim()) {
      setContactError(lang === 'de' ? 'Anfrage abgelehnt.' : 'Submission rejected.');
      return;
    }
    if (Number(challengeAnswer.trim()) !== challenge.a + challenge.b) {
      setContactError(
        lang === 'de'
          ? 'Bitte lösen Sie die einfache Rechenaufgabe zur Spam-Abwehr korrekt.'
          : 'Please solve the anti-spam math verification correctly.'
      );
      return;
    }
    if (!contactName.trim() || !contactEmail.trim() || !contactMessage.trim()) {
      setContactError(
        lang === 'de'
          ? 'Bitte füllen Sie Name, E-Mail und Nachricht aus.'
          : 'Please fill in your name, email address, and message.'
      );
      return;
    }

    if (!isOnline) {
      setContactError(
        lang === 'de'
          ? 'Sie sind aktuell offline. Nutzen Sie den E-Mail-Link (Offiziellwork@gmail.com) oder senden Sie das Formular bei bestehender Verbindung.'
          : 'You are currently offline. Please use the direct email link (Offiziellwork@gmail.com) or submit once back online.'
      );
      return;
    }

    setSendingContact(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contactName.trim(),
          email: contactEmail.trim(),
          subject: contactSubject.trim() || 'NexusPDF Schnellkontakt',
          message: contactMessage.trim(),
          website: honeypot,
          challengeA: challenge.a,
          challengeB: challenge.b,
          challengeAnswer: challengeAnswer.trim(),
          elapsedMs: Date.now() - formOpenedAt,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      setContactTicket(String(data.referenceId || 'SENT'));
      setContactName('');
      setContactEmail('');
      setContactSubject('');
      setContactMessage('');
      setChallengeAnswer('');
      setChallenge(createMathChallenge());
      setFormOpenedAt(Date.now());
      onNotify?.(
        'success',
        lang === 'de'
          ? 'Ihre Schnellkontakt-Nachricht wurde erfolgreich übermittelt.'
          : 'Your direct contact message has been submitted.'
      );
    } catch (err) {
      setContactError(
        err instanceof Error
          ? err.message
          : lang === 'de'
            ? 'Nachricht konnte nicht gesendet werden.'
            : 'Failed to submit contact message.'
      );
    } finally {
      setSendingContact(false);
    }
  };

  const handleDeleteAllBrowserData = async () => {
    setWipingData(true);
    try {
      const { clearedLocalStorageKeys } = await deleteAllLocalBrowserData();
      setWipedDone(true);
      setConfirmWipe(false);
      onNotify?.(
        'info',
        lang === 'de'
          ? `Alle lokalen Browser-Daten (IndexedDB & ${clearedLocalStorageKeys} localStorage-Einträge) wurden gelöscht.`
          : `All local browser data (IndexedDB & ${clearedLocalStorageKeys} localStorage keys) deleted.`
      );
    } finally {
      setWipingData(false);
    }
  };

  if (!open) return null;

  const tabs: Array<{ id: LegalModalTab; labelDe: string; labelEn: string; icon: React.ReactNode }> = [
    {
      id: 'impressum',
      labelDe: 'Impressum (§ 5 DDG)',
      labelEn: 'Legal Notice (§ 5 DDG)',
      icon: <FileText className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />,
    },
    {
      id: 'privacy',
      labelDe: 'Datenschutz (DSGVO)',
      labelEn: 'Privacy Policy (GDPR)',
      icon: <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-status)] shrink-0" aria-hidden="true" />,
    },
    {
      id: 'agb',
      labelDe: 'AGB (18+ / Bedingungen)',
      labelEn: 'AGB / Terms (18+)',
      icon: <Scale className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" aria-hidden="true" />,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[65] bg-[var(--bg-backdrop)] backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--card-shadow-hover)] overflow-hidden text-[var(--text-primary)] nx-ease"
      >
        {/* Header + EN / DE Language Toggle */}
        <div className="shrink-0 px-5 py-4 bg-[var(--bg-elevated)] border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] shrink-0">
              <Scale className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="legal-modal-title" className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate">
                {lang === 'de'
                  ? 'Rechtliche Hinweise, Datenschutz & AGB'
                  : 'Legal Notice, Privacy Policy & Terms of Use'}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                NexusPDF Command Center · DDG · DSGVO · TDDDG · JMStV · EU AI Act
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1 text-xs"
              role="group"
              aria-label="Legal document language"
            >
              <Globe className="w-3.5 h-3.5 text-[var(--accent-primary)] ml-1.5 mr-0.5" aria-hidden="true" />
              <button
                type="button"
                onClick={() => handleToggleLang('de')}
                aria-pressed={lang === 'de'}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  lang === 'de'
                    ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
                }`}
              >
                DE
              </button>
              <button
                type="button"
                onClick={() => handleToggleLang('en')}
                aria-pressed={lang === 'en'}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer"
              aria-label="Close legal modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          className="shrink-0 px-5 py-2.5 bg-[var(--bg-canvas)] border-b border-[var(--border-hairline)] flex flex-wrap gap-2"
          role="tablist"
          aria-label="Legal sections"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.icon}
                <span>{lang === 'de' ? tab.labelDe : tab.labelEn}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Legal Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5 text-xs sm:text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {/* ================= IMPRESSUM (§ 5 DDG) ================= */}
          {activeTab === 'impressum' && (
            <div className="space-y-6">
              <div className="rounded-[20px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-5 space-y-4">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  {lang === 'de' ? 'Impressum — Angaben gemäß § 5 DDG' : 'Legal Notice — Information pursuant to § 5 DDG'}
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--accent-border)] p-4 space-y-1.5">
                    <div className="text-[11px] font-mono uppercase tracking-wide text-[var(--accent-primary)]">
                      {lang === 'de' ? 'Diensteanbieter / Betreiber' : 'Service Provider / Operator'}
                    </div>
                    <p className="text-[var(--text-primary)] font-medium">
                      Angaben gemäß § 5 DDG: Muhammad Kashif
                    </p>
                    <p className="text-[var(--text-secondary)]">Marktplatz 3</p>
                    <p className="text-[var(--text-secondary)]">40764 Langenfeld, GERMANY</p>
                    <p className="text-[11px] text-[var(--accent-status)] pt-1 border-t border-[var(--border-hairline)] mt-2">
                      {lang === 'de'
                        ? '[Editierbarer Platzhalter: Optional Rechtsform / Einzelunternehmen ergänzen]'
                        : '[Editable Placeholder: Add legal entity form if applicable]'}
                    </p>
                  </div>

                  <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--accent-status-border)] p-4 space-y-1.5">
                    <div className="text-[11px] font-mono uppercase tracking-wide text-[var(--accent-status)]">
                      {lang === 'de' ? 'Kontakt & Kommunikation' : 'Contact & Rapid Communication'}
                    </div>
                    <p className="text-[var(--text-primary)]">
                      <span className="text-[var(--text-muted)]">E-Mail: </span>
                      <a
                        href="mailto:Offiziellwork@gmail.com"
                        className="text-[var(--accent-primary)] hover:underline underline-offset-2 font-medium"
                      >
                        Offiziellwork@gmail.com
                      </a>
                    </p>
                    <p className="text-[var(--text-secondary)]">
                      {lang === 'de' ? 'Elektronische Schnellkontakt-Maske:' : 'Electronic Rapid Contact Form:'}{' '}
                      <span className="text-[var(--accent-status)]">
                        {lang === 'de' ? 'direkt unten verfügbar' : 'available directly below'}
                      </span>
                    </p>
                    <p className="text-[11px] text-[var(--accent-status)] pt-1 border-t border-[var(--border-hairline)] mt-2">
                      {lang === 'de'
                        ? '[Editierbarer Platzhalter: Optional Telefonnummer / USt-IdNr. gemäß § 27a UStG falls vorhanden]'
                        : '[Editable Placeholder: Optional phone number / VAT ID per § 27a UStG if applicable]'}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 space-y-1.5">
                  <div className="text-[11px] font-mono uppercase tracking-wide text-[var(--text-muted)]">
                    {lang === 'de'
                      ? 'Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV'
                      : 'Person Responsible for Content (§ 18 Abs. 2 MStV)'}
                  </div>
                  <p className="text-[var(--text-primary)]">
                    Muhammad Kashif, Marktplatz 3, 40764 Langenfeld, GERMANY
                  </p>
                </div>

                <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 space-y-1.5">
                  <div className="text-[11px] font-mono uppercase tracking-wide text-[var(--text-muted)]">
                    {lang === 'de'
                      ? 'Verbraucherstreitbeilegung (§ 36 VSBG)'
                      : 'Consumer Dispute Resolution (§ 36 VSBG)'}
                  </div>
                  <p className="text-[var(--text-secondary)]">
                    {lang === 'de'
                      ? 'Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.'
                      : 'We are neither obliged nor willing to participate in dispute resolution proceedings before a consumer arbitration board.'}
                  </p>
                </div>
              </div>

              {/* Interactive, Spam-Protected Schnellkontakt / Direct Contact Form */}
              <div className="rounded-[20px] bg-[var(--bg-elevated)] border border-[var(--accent-border)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                      <Mail className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
                      <span>
                        {lang === 'de'
                          ? 'Schnellkontakt / Direct Contact (§ 5 Abs. 1 Nr. 2 DDG)'
                          : 'Direct Contact Form / Schnellkontakt (§ 5 DDG)'}
                      </span>
                    </h4>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      {lang === 'de'
                        ? 'Geschützt durch Honeypot-Filter, Rechenaufgabe und IP-Ratenbegrenzung.'
                        : 'Protected by honeypot filtering, math verification, and server-side rate limiting.'}
                    </p>
                  </div>
                  <a
                    href="mailto:Offiziellwork@gmail.com"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--accent-primary)] text-xs text-[var(--accent-primary)]"
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    Offiziellwork@gmail.com
                  </a>
                </div>

                {contactTicket && (
                  <div className="rounded-xl bg-[var(--accent-status-soft)] border border-[var(--accent-status-border)] p-3.5 flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
                    <CheckCircle2 className="w-4 h-4 text-[var(--accent-status)] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="font-semibold">
                        {lang === 'de'
                          ? `Nachricht übermittelt (Referenz: ${contactTicket})`
                          : `Message submitted (Reference: ${contactTicket})`}
                      </div>
                      <p className="text-[var(--text-secondary)] mt-0.5">
                        {lang === 'de'
                          ? 'Vielen Dank. Für dringende rechtliche Anfragen erreichen Sie uns auch direkt unter Offiziellwork@gmail.com.'
                          : 'Thank you. For urgent legal inquiries, you may also write directly to Offiziellwork@gmail.com.'}
                      </p>
                    </div>
                  </div>
                )}

                {contactError && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/45 p-3 text-xs text-rose-500 dark:text-rose-100">
                    {contactError}
                  </div>
                )}

                <form onSubmit={handleSubmitContact} className="space-y-3" noValidate>
                  {/* Hidden Honeypot Anti-Spam Field */}
                  <div className="sr-only" aria-hidden="true">
                    <label htmlFor="contact-website-trap">Website</label>
                    <input
                      id="contact-website-trap"
                      type="text"
                      name="website"
                      tabIndex={-1}
                      autoComplete="off"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="legal-contact-name" className="block text-xs font-medium text-[var(--text-primary)]">
                        {lang === 'de' ? 'Ihr Name *' : 'Your Name *'}
                      </label>
                      <input
                        id="legal-contact-name"
                        type="text"
                        required
                        maxLength={120}
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder={lang === 'de' ? 'Max Mustermann' : 'Jane Doe'}
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="legal-contact-email" className="block text-xs font-medium text-[var(--text-primary)]">
                        {lang === 'de' ? 'Ihre E-Mail-Adresse *' : 'Your Email Address *'}
                      </label>
                      <input
                        id="legal-contact-email"
                        type="email"
                        required
                        maxLength={160}
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="legal-contact-subject" className="block text-xs font-medium text-[var(--text-primary)]">
                      {lang === 'de' ? 'Betreff' : 'Subject'}
                    </label>
                    <input
                      id="legal-contact-subject"
                      type="text"
                      maxLength={160}
                      value={contactSubject}
                      onChange={(e) => setContactSubject(e.target.value)}
                      placeholder={
                        lang === 'de'
                          ? 'z. B. Datenschutzanfrage / Rechtlicher Hinweis'
                          : 'e.g. Privacy request / Legal notice'
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="legal-contact-message" className="block text-xs font-medium text-[var(--text-primary)]">
                      {lang === 'de' ? 'Nachricht *' : 'Message *'}
                    </label>
                    <textarea
                      id="legal-contact-message"
                      required
                      rows={3}
                      maxLength={2500}
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                      placeholder={
                        lang === 'de'
                          ? 'Ihre Mitteilung an den Betreiber...'
                          : 'Write your message to the service operator...'
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none resize-y"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2">
                      <label htmlFor="legal-contact-spam" className="text-xs text-[var(--text-primary)] font-medium">
                        {lang === 'de' ? 'Spam-Schutz:' : 'Anti-Spam:'}{' '}
                        <span className="font-mono text-[var(--accent-primary)]">
                          {challenge.a} + {challenge.b} =
                        </span>
                      </label>
                      <input
                        id="legal-contact-spam"
                        type="number"
                        required
                        value={challengeAnswer}
                        onChange={(e) => setChallengeAnswer(e.target.value)}
                        className="w-20 px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs font-mono text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                        aria-label="Spam protection math answer"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={sendingContact}
                      className="nx-btn-primary nx-pressable inline-flex items-center gap-2 px-4 py-2 rounded-xl disabled:opacity-50 text-xs font-semibold transition-all cursor-pointer"
                    >
                      {sendingContact ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{lang === 'de' ? 'Nachricht senden' : 'Send Message'}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ================= DATENSCHUTZERKLÄRUNG (ART. 13 DSGVO) ================= */}
          {activeTab === 'privacy' && (
            <div className="space-y-4">
              <div className="rounded-[20px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-5 space-y-4">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  {lang === 'de'
                    ? 'Datenschutzerklärung gemäß Art. 13 DSGVO & § 25 TDDDG'
                    : 'Privacy Policy pursuant to Art. 13 GDPR (DSGVO) & § 25 TDDDG'}
                </h3>

                <section className="space-y-1.5">
                  <h4 className="text-sm font-semibold text-[var(--accent-primary)]">
                    {lang === 'de' ? '1. Verantwortlicher (Art. 4 Nr. 7 DSGVO)' : '1. Data Controller (Art. 4(7) GDPR)'}
                  </h4>
                  <p>
                    Muhammad Kashif, Marktplatz 3, 40764 Langenfeld, GERMANY · E-Mail:{' '}
                    <a
                      href="mailto:Offiziellwork@gmail.com"
                      className="text-[var(--accent-primary)] underline underline-offset-2"
                    >
                      Offiziellwork@gmail.com
                    </a>
                  </p>
                </section>

                <section className="space-y-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--accent-status-border)] p-4">
                  <h4 className="text-sm font-semibold text-[var(--accent-status)]">
                    {lang === 'de'
                      ? '2. 100 % Client-seitige Verarbeitung & § 25 Abs. 2 TDDDG'
                      : '2. 100% Client-Side Local Processing & § 25(2) TDDDG'}
                  </h4>
                  <p>
                    {lang === 'de'
                      ? 'Sämtliche lokalen Dokumentenwerkzeuge (PDF zusammenfügen, teilen, komprimieren, bearbeiten, signieren, Schwärzung/Redaction, Metadaten-Bereinigung, AES-256-Tresor, Tesseract-OCR sowie das Offline-E-Book-Regal) laufen ausschließlich lokal im Arbeitsspeicher und Browser-Speicher (IndexedDB & localStorage) Ihres Endgeräts. Hierbei werden keinerlei Dokumente auf unseren Server hochgeladen.'
                      : 'All local document tools (PDF merging, splitting, compression, editing, signing, black-box redaction, metadata scrubbing, AES-256 encryption, Tesseract OCR, and the offline E-Book bookshelf) execute exclusively inside your device browser memory, IndexedDB, and localStorage. No documents are uploaded to our servers during local operations.'}
                  </p>
                  <p>
                    {lang === 'de'
                      ? 'Wir setzen keinerlei Tracking-, Analyse- oder Marketing-Cookies ein. Die Speicherung Ihrer E-Books, Lernkarten, Unterschriften, Workflow-Rezepte, Altersbestätigung (18+) und optionalen BYOK-Schlüssel erfolgt ausschließlich als technisch unbedingt erforderliche Speicherung für die von Ihnen ausdrücklich gewünschte Offline-Funktionalität gemäß § 25 Abs. 2 Nr. 2 TDDDG.'
                      : 'We use zero third-party tracking, analytics, or advertising cookies. Local IndexedDB and localStorage entries (books, flashcards, signatures, workflow presets, 18+ consent state, and optional BYOK keys) are strictly necessary technical functions for the offline service explicitly requested by the user pursuant to § 25(2) No. 2 TDDDG.'}
                  </p>
                </section>

                <section className="space-y-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--accent-border)] p-4">
                  <h4 className="text-sm font-semibold text-[var(--accent-primary)]">
                    {lang === 'de'
                      ? '3. KI-Verarbeitung, TLS-Verschlüsselung & Cloud-Hosting'
                      : '3. AI Processing, TLS Encryption & Cloud Hosting'}
                  </h4>
                  <p>
                    {lang === 'de'
                      ? 'Erst wenn Sie aktiv eine KI-Funktion auslösen (AI Intelligence, Study Lab, Gemini Chat oder AI Magic Rewrite), werden die ausgewählten Textauszüge bzw. Dokumentseiten TLS/HTTPS-verschlüsselt an unseren Server auf Google Cloud Run (Region Europa / Cloud-Infrastruktur) übermittelt und über die Google Gemini API (Google LLC / Google Ireland Limited) verarbeitet. Rechtsgrundlage ist Ihre ausdrückliche Einwilligung und die Vertragserfüllung (Art. 6 Abs. 1 lit. a, b DSGVO).'
                      : 'Only when you explicitly trigger an AI feature (AI Intelligence, Study Lab, Gemini Chat, or AI Magic Rewrite) are the selected text excerpts or document pages transmitted encrypted via TLS/HTTPS to our Google Cloud Run server and processed via the Google Gemini API. Processing is based on your consent and service fulfillment (Art. 6(1)(a), (b) GDPR).'}
                  </p>
                  <p>
                    {lang === 'de'
                      ? 'Zur Abwehr von Missbrauch und zur Ratenbegrenzung (max. 8 Anfragen/Minute bzw. 40 Anfragen/Tag) verarbeitet der Server IP-Adressen ausschließlich flüchtig im Arbeitsspeicher auf Grundlage unseres berechtigten Interesses an der Systemsicherheit (Art. 6 Abs. 1 lit. f DSGVO). Eine dauerhafte Speicherung Ihrer hochgeladenen Dokumente oder eine Profilbildung findet auf unserem Server nicht statt.'
                      : 'To prevent abuse and enforce rate limiting (max 8 requests/minute and 40 requests/day), our server processes client IP addresses transiently in memory based on legitimate interest in service security (Art. 6(1)(f) GDPR). Uploaded documents are not permanently stored on our server and no user tracking profiles are created.'}
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                    {lang === 'de'
                      ? '4. Ihre Betroffenenrechte (Art. 15–21 & Art. 77 DSGVO)'
                      : '4. Your Data Subject Rights (Art. 15–21 & Art. 77 GDPR)'}
                  </h4>
                  <p>
                    {lang === 'de'
                      ? 'Sie haben das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20), Widerspruch (Art. 21) sowie das Recht, erteilte Einwilligungen jederzeit mit Wirkung für die Zukunft zu widerrufen (Art. 7 Abs. 3 DSGVO). Zudem steht Ihnen ein Beschwerderecht bei einer deutschen Datenschutzaufsichtsbehörde zu (Art. 77 DSGVO, z. B. Landesbeauftragte für Datenschutz und Informationsfreiheit NRW).'
                      : 'You have the right of access (Art. 15 GDPR), rectification (Art. 16), erasure (Art. 17), restriction of processing (Art. 18), data portability (Art. 20), objection (Art. 21), and the right to withdraw consent at any time with future effect (Art. 7(3) GDPR). You also have the right to lodge a complaint with a German data protection supervisory authority (Art. 77 GDPR, such as LDI NRW).'}
                  </p>
                </section>

                {/* One-click Delete All My Local Browser Data */}
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <h4 className="text-sm font-semibold text-rose-500 dark:text-rose-200 flex items-center gap-2">
                        <Trash2 className="w-4 h-4 text-rose-500" aria-hidden="true" />
                        <span>
                          {lang === 'de'
                            ? 'Sofortiges Löschen aller lokalen Browser-Daten (Art. 17 DSGVO)'
                            : 'Delete All My Local Browser Data (Art. 17 GDPR)'}
                        </span>
                      </h4>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {lang === 'de'
                          ? 'Entfernt unwiderruflich alle in IndexedDB & localStorage gespeicherten Bücher, Lernkarten, Signaturen, Workflows, Chat-Verläufe, BYOK-Schlüssel und die 18+-KI-Einwilligung.'
                          : 'Permanently wipes all IndexedDB & localStorage books, study decks, signatures, pipelines, chat history, custom BYOK keys, and the 18+ AI consent flag.'}
                      </p>
                    </div>

                    {!confirmWipe ? (
                      <button
                        type="button"
                        onClick={() => {
                          setWipedDone(false);
                          setConfirmWipe(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/50 text-xs font-semibold text-rose-600 dark:text-rose-100 transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {lang === 'de'
                            ? 'Alle lokalen Browser-Daten löschen'
                            : 'Delete All My Local Browser Data'}
                        </span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmWipe(false)}
                          className="px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs text-[var(--text-secondary)] cursor-pointer"
                        >
                          {lang === 'de' ? 'Abbrechen' : 'Cancel'}
                        </button>
                        <button
                          type="button"
                          disabled={wipingData}
                          onClick={handleDeleteAllBrowserData}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold cursor-pointer"
                        >
                          {wipingData ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{lang === 'de' ? 'Endgültig löschen' : 'Confirm Delete All'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {wipedDone && (
                    <div className="flex items-center gap-2 text-xs text-[var(--accent-status)] pt-1">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {lang === 'de'
                          ? 'Alle lokalen Browser-Daten und gespeicherten Einwilligungen wurden vollständig entfernt.'
                          : 'All local browser data and stored consent flags have been permanently erased.'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================= AGB / TERMS OF USE (JMStV / BGB) ================= */}
          {activeTab === 'agb' && (
            <div className="rounded-[20px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {lang === 'de'
                  ? 'Allgemeine Nutzungsbedingungen (AGB)'
                  : 'Terms of Use (AGB) — German Law'}
              </h3>

              <section className="space-y-1.5">
                <h4 className="text-sm font-semibold text-[var(--accent-primary)]">
                  {lang === 'de' ? '§ 1 Geltungsbereich & Anbieter' : '§ 1 Scope & Service Operator'}
                </h4>
                <p>
                  {lang === 'de'
                    ? 'Diese Nutzungsbedingungen regeln die Nutzung des „NexusPDF Command Center“ durch Muhammad Kashif, Marktplatz 3, 40764 Langenfeld, GERMANY. Die lokalen PDF-, Reader- und Verschlüsselungswerkzeuge laufen rein client-seitig im Browser; ergänzend stehen optionale servergestützte KI-Funktionen zur Verfügung.'
                    : 'These Terms of Use govern the use of "NexusPDF Command Center" operated by Muhammad Kashif, Marktplatz 3, 40764 Langenfeld, GERMANY. Local PDF, reader, and vault tools run strictly client-side; optional server-assisted AI features are provided separately.'}
                </p>
              </section>

              <section className="space-y-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--accent-border)] p-4">
                <h4 className="text-sm font-semibold text-[var(--accent-primary)]">
                  {lang === 'de'
                    ? '§ 2 Mindestalter 18 Jahre (Jugendschutz / JMStV)'
                    : '§ 2 Minimum Age 18+ Requirement (JMStV)'}
                </h4>
                <p>
                  {lang === 'de'
                    ? 'Die Nutzung des Online-Dienstes und insbesondere sämtlicher generativer KI-Funktionen (Mindestalter 18 Jahre) richtet sich ausschließlich an volljährige Personen ab 18 Jahren. Vor der ersten Nutzung einer KI-Funktion ist eine ausdrückliche Bestätigung der Volljährigkeit erforderlich.'
                    : 'This online service, and specifically all generative AI features (Mindestalter 18 Jahre), is intended exclusively for adults aged 18 years or older. Explicit 18+ confirmation is required prior to running any first AI request.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="text-sm font-semibold text-[var(--accent-secondary)]">
                  {lang === 'de'
                    ? '§ 3 Zulässige Nutzung & Objektive Verbote (StGB / Missbrauchsschutz)'
                    : '§ 3 Acceptable Use & Objective Prohibitions'}
                </h4>
                <p>
                  {lang === 'de'
                    ? 'Untersagt ist ausschließlich die Nutzung der Dienste für objektiv rechtswidrige Zwecke. Insbesondere verboten sind:'
                    : 'Users are prohibited from using the service for objectively unlawful purposes. Specifically prohibited are:'}
                </p>
                <ul className="list-disc pl-5 space-y-1 text-[var(--text-secondary)]">
                  <li>
                    {lang === 'de'
                      ? 'das Hochladen, Erzeugen oder Verarbeiten strafbarer Inhalte nach dem deutschen Strafgesetzbuch (StGB, z. B. §§ 86, 86a, 130, 184b StGB),'
                      : 'uploading, generating, or processing content illegal under German criminal law (StGB, e.g., §§ 86, 86a, 130, 184b StGB),'}
                  </li>
                  <li>
                    {lang === 'de'
                      ? 'Urheberrechts-, Marken- oder Geschäftsgeheimnisverletzungen Dritter,'
                      : 'infringement of third-party copyrights, trademarks, or trade secrets,'}
                  </li>
                  <li>
                    {lang === 'de'
                      ? 'automatisierte Massenabfragen, DoS-/DDoS-Angriffe, Schadcode-Einschleusung oder die gezielte Umgehung der technischen Ratenbegrenzungen (Rate Limits).'
                      : 'automated scraping, DoS/DDoS attacks, malware injection, or circumvention of technical rate limits.'}
                  </li>
                </ul>
                <p>
                  {lang === 'de'
                    ? 'Bei Vorliegen konkreter, objektiv nachweisbarer Verstöße gegen die vorgenannten gesetzlichen oder technischen Grenzen ist der Betreiber berechtigt, betroffene Zugriffe vorübergehend zu sperren.'
                    : 'Where objective, verifiable violations of the statutory or technical rules above occur, the operator may restrict offending network access.'}
                </p>
              </section>

              <section className="space-y-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--accent-status-border)] p-4">
                <h4 className="text-sm font-semibold text-[var(--accent-status)]">
                  {lang === 'de'
                    ? '§ 4 KI-Hinweise & Keine Rechts- oder Finanzberatung (EU AI Act Art. 50)'
                    : '§ 4 AI Output Disclaimer — No Legal or Financial Advice (EU AI Act Art. 50)'}
                </h4>
                <p>
                  {lang === 'de'
                    ? 'Durch Gemini AI erzeugte Zusammenfassungen, Zitate, Vertragsvergleiche, Tabellen-Extraktionen, Lernkarten und Textumschreibungen werden transparent als „KI-generiert / AI-Generated“ gekennzeichnet. KI-Ausgaben können Fehler oder Ungenauigkeiten enthalten, stellen ausdrücklich keine Rechts-, Steuer-, Medizin- oder Finanzberatung dar und müssen vor verbindlicher Verwendung durch den Nutzer eigenverantwortlich anhand der Originaldokumente geprüft werden.'
                    : 'Summaries, citations, contract comparisons, table extractions, flashcards, and inline text rewrites produced via Gemini AI are labeled "KI-generiert / AI-Generated". AI outputs may contain inaccuracies, explicitly do not constitute legal, tax, medical, or financial advice, and must be independently verified against original source documents by the user.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                  {lang === 'de'
                    ? '§ 5 Verfügbarkeit, Haftung nach deutschem Recht & Schlussbestimmungen'
                    : '§ 5 Availability, Statutory Liability & Governing Law'}
                </h4>
                <p>
                  {lang === 'de'
                    ? 'Der Betreiber haftet unbeschränkt für Vorsatz und grobe Fahrlässigkeit, bei schuldhafter Verletzung von Leben, Körper oder Gesundheit sowie nach dem Produkthaftungsgesetz (ProdHaftG). Bei unentgeltlicher Bereitstellung richtet sich die Haftung im Übrigen nach den gesetzlichen Bestimmungen des deutschen Rechts (insbesondere § 521 BGB). Es gilt das Recht der Bundesrepublik Deutschland unter Ausschluss des UN-Kaufrechts; zwingende Verbraucherschutzvorschriften bleiben unberührt.'
                    : 'The operator is liable without limitation for intent, gross negligence, injury to life, body, or health, and under the German Product Liability Act (ProdHaftG). For gratuitous provision of tools, statutory German liability standards (including § 521 BGB) apply. German law governs these terms; mandatory consumer protection rights remain unaffected.'}
                </p>
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-5 py-3 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex items-center justify-between gap-3 text-[11px] text-[var(--text-muted)]">
          <span>
            {lang === 'de'
              ? 'Stand: 2026 · NexusPDF Command Center · Langenfeld, Germany'
              : 'Effective 2026 · NexusPDF Command Center · Langenfeld, Germany'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-medium text-xs cursor-pointer"
          >
            {lang === 'de' ? 'Schließen' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};

