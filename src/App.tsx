/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Database,
  Download,
  Info,
  Menu,
  Search,
  Share,
  ShieldCheck,
  WifiOff,
  X,
  Bot,
  Palette,
} from 'lucide-react';
import type {
  AiDocumentFile,
  StudioPageItem,
  ToastItem,
  WorkspaceId,
} from './types';
import { Sidebar } from './components/Sidebar';
import { COMMAND_TOOLS, CommandPalette } from './components/CommandPalette';
import { SmartDropHome } from './components/SmartDropHome';
import {
  PdfCoreWorkspace,
  type PdfCoreSubTool,
} from './components/PdfCoreWorkspace';
import {
  OfficeConvertWorkspace,
  type OfficeSubTool,
} from './components/OfficeConvertWorkspace';
import { OcrExtractWorkspace } from './components/OcrExtractWorkspace';
import { AiIntelligenceWorkspace } from './components/AiIntelligenceWorkspace';
import { EbookReaderWorkspace } from './components/EbookReaderWorkspace';
import { PdfAnnotateWorkspace } from './components/PdfAnnotateWorkspace';
import {
  PrivacyVaultWorkspace,
  type VaultTab,
} from './components/PrivacyVaultWorkspace';
import {
  ZipCameraHubWorkspace,
  type HubTab,
} from './components/ZipCameraHubWorkspace';
import { WorkflowPipelinesWorkspace } from './components/WorkflowPipelinesWorkspace';
import { GeminiChatbotWorkspace } from './components/GeminiChatbotWorkspace';
import { VaultBackupModal, type VaultModalTab } from './components/VaultBackupModal';
import { LegalComplianceModals } from './components/LegalComplianceModals';
import { AiConsentGateModal } from './components/AiConsentGateModal';
import {
  OPEN_LEGAL_MODAL_EVENT,
  type LegalLanguage,
  type LegalModalTab,
} from './utils/aiConsent';
import { useOnlineStatus } from './utils/useOnlineStatus';
import { usePWAInstall } from './utils/usePWAInstall';
import type { SampleDemoAction } from './components/SampleDemoBar';
import {
  createSampleContractPdfFile,
  createSampleInvoicePdfFile,
  createSampleTechEpubFile,
} from './utils/sampleDemoFiles';
import { importBookFromBuffer } from './utils/bookshelfDb';
import {
  APP_THEMES,
  applyAppTheme,
  getSavedTheme,
  type AppThemeId,
} from './utils/theme';
import { recordRecentWorkspaceItem } from './utils/recentWorkspace';

export default function App() {
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceId>('home');
  const [activeTheme, setActiveTheme] = useState<AppThemeId>(() => getSavedTheme());
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [backupModalTab, setBackupModalTab] = useState<VaultModalTab>('backup');
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<LegalModalTab>('impressum');
  const [legalModalLang, setLegalModalLang] = useState<LegalLanguage | undefined>(undefined);
  const [showIosInstallGuide, setShowIosInstallGuide] = useState(false);

  const [studioPages, setStudioPages] = useState<StudioPageItem[]>([]);
  const [aiPrimaryDoc, setAiPrimaryDoc] = useState<AiDocumentFile | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[] | null>(null);
  const [pendingBookId, setPendingBookId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const isMac = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent),
    []
  );

  useEffect(() => {
    applyAppTheme(activeTheme, true);
  }, [activeTheme]);

  const notify = useCallback(
    (kind: ToastItem['kind'], message: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigateWorkspace = useCallback((tool: WorkspaceId, customLabel?: string) => {
    setActiveWorkspace(tool);
    if (tool !== 'home') {
      const meta = COMMAND_TOOLS.find((t) => t.id === tool);
      if (meta) {
        recordRecentWorkspaceItem({
          workspaceId: tool,
          title: customLabel || meta.title,
          subtitle: meta.category,
        });
      }
    }
  }, []);

  const handleLaunchToolWithFiles = useCallback(
    (tool: WorkspaceId, files: File[]) => {
      setPendingFiles(files);
      const first = files[0];
      const meta = COMMAND_TOOLS.find((t) => t.id === tool);
      recordRecentWorkspaceItem({
        workspaceId: tool,
        title: first
          ? files.length > 1
            ? `${first.name} (+${files.length - 1})`
            : first.name
          : meta?.title || tool,
        subtitle: meta?.title || tool,
        fileSizeBytes: files.reduce((sum, f) => sum + f.size, 0),
      });
      setActiveWorkspace(tool);
    },
    []
  );

  const handleOpenBookInReader = useCallback((bookId: string) => {
    setPendingBookId(bookId);
    setActiveWorkspace('reader');
  }, []);

  const handleConsumePendingFiles = useCallback(() => {
    setPendingFiles(null);
  }, []);

  const handleConsumePendingBookId = useCallback(() => {
    setPendingBookId(null);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    const onOpenVaultModal = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: VaultModalTab }>).detail;
      setBackupModalTab(detail?.tab === 'security' ? 'security' : 'backup');
      setBackupModalOpen(true);
    };
    const onOpenLegalModal = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: LegalModalTab; lang?: LegalLanguage }>).detail;
      setLegalModalTab(detail?.tab || 'impressum');
      setLegalModalLang(detail?.lang);
      setLegalModalOpen(true);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('omnidoc:open-vault-modal', onOpenVaultModal);
    window.addEventListener(OPEN_LEGAL_MODAL_EVENT, onOpenLegalModal);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('omnidoc:open-vault-modal', onOpenVaultModal);
      window.removeEventListener(OPEN_LEGAL_MODAL_EVENT, onOpenLegalModal);
    };
  }, []);

  useEffect(() => {
    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    const canonicalLink = document.getElementById('canonical-link') as HTMLLinkElement | null;
    if (canonicalLink) canonicalLink.href = canonicalUrl;
    const ogUrlMeta = document.getElementById('og-url-meta') as HTMLMetaElement | null;
    if (ogUrlMeta) ogUrlMeta.content = canonicalUrl;
  }, []);

  const handleSelectSampleDemo = useCallback(
    async (action: SampleDemoAction) => {
      try {
        if (action === 'invoice') {
          const file = await createSampleInvoicePdfFile();
          handleLaunchToolWithFiles('annotate', [file]);
          notify(
            'success',
            'Sample Invoice loaded! Try clicking any text to edit or drop a signature.'
          );
          return;
        }
        if (action === 'epub') {
          const file = await createSampleTechEpubFile();
          const rec = await importBookFromBuffer(await file.arrayBuffer(), file.name);
          handleOpenBookInReader(rec.id);
          notify(
            'success',
            'Sample E-Book "Future_Tech_Guide.epub" loaded! Try Bionic Reading, themes, highlights, or Read-Aloud.'
          );
          return;
        }
        const contractFile = await createSampleContractPdfFile();
        if (action === 'contract-redact') {
          handleLaunchToolWithFiles('vault-redact', [contractFile]);
          notify(
            'info',
            'Sample NDA Contract loaded in Black-Box Redaction! Drag over sensitive SSN or account lines to redact.'
          );
        } else {
          handleLaunchToolWithFiles('intelligence', [contractFile]);
          notify(
            'info',
            'Sample NDA Contract loaded in AI Intelligence! Click Executive Summary or ask a question for clickable citations.'
          );
        }
      } catch (err) {
        notify(
          'error',
          err instanceof Error ? err.message : 'Unable to generate sample demo file.'
        );
      }
    },
    [handleLaunchToolWithFiles, handleOpenBookInReader, notify]
  );

  const activeToolMeta = useMemo(
    () =>
      COMMAND_TOOLS.find((t) => t.id === activeWorkspace) ?? COMMAND_TOOLS[0],
    [activeWorkspace]
  );

  const pdfCoreTool: PdfCoreSubTool | null =
    activeWorkspace === 'pdf-merge'
      ? 'merge'
      : activeWorkspace === 'pdf-split'
        ? 'split'
        : activeWorkspace === 'pdf-compress'
          ? 'compress'
          : activeWorkspace === 'pdf-watermark'
            ? 'watermark'
            : null;

  const officeTool: OfficeSubTool | null =
    activeWorkspace === 'convert-docx-to-pdf'
      ? 'docx-to-pdf'
      : activeWorkspace === 'convert-pdf-to-docx'
        ? 'pdf-to-docx'
        : activeWorkspace === 'convert-xlsx-to-pdf'
          ? 'xlsx-to-pdf'
          : activeWorkspace === 'convert-pdf-to-images'
            ? 'pdf-to-images'
            : activeWorkspace === 'convert-images-to-pdf'
              ? 'images-to-pdf'
              : null;

  const vaultTab: VaultTab | null =
    activeWorkspace === 'vault' || activeWorkspace === 'vault-redact'
      ? 'redact'
      : activeWorkspace === 'vault-metadata'
        ? 'metadata'
        : activeWorkspace === 'vault-encrypt'
          ? 'encrypt'
          : null;

  const hubTab: HubTab | null =
    activeWorkspace === 'hub' || activeWorkspace === 'hub-zip'
      ? 'zip'
      : activeWorkspace === 'hub-camera'
        ? 'camera'
        : null;

  return (
    <div
      className="h-screen flex overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] nx-ease"
    >
      <Sidebar
        activeWorkspace={activeWorkspace}
        onSelectWorkspace={(tool) => navigateWorkspace(tool)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        studioPageCount={studioPages.length}
        hasAiDocument={Boolean(aiPrimaryDoc)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="relative flex-1 min-w-0 flex flex-col h-screen overflow-hidden">
        {/* Ambient Mesh Glow behind hero/workspace top edge */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[440px] overflow-hidden z-0"
        >
          <div className="nx-ambient-orb-primary absolute -top-44 left-[12%] w-[640px] h-[380px] rounded-full" />
          <div className="nx-ambient-orb-secondary absolute -top-36 right-[8%] w-[520px] h-[340px] rounded-full" />
        </div>

        {/* Global Top Header Bar (Glassmorphism 2.0) */}
        <header className="relative z-20 shrink-0 h-14 px-4 lg:px-6 nx-glass border-b border-[var(--border-hairline)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] nx-pressable"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="hidden sm:flex items-center gap-2 text-xs text-[var(--text-muted)] min-w-0">
              <span className="truncate">{activeToolMeta.category}</span>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-[var(--text-primary)] truncate">
                {activeToolMeta.title}
              </span>
            </div>
            <span className="sm:hidden text-xs font-medium text-[var(--text-primary)] truncate">
              {activeToolMeta.title}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Multi-Theme Switcher Pill */}
            <div
              role="radiogroup"
              aria-label="Color theme switcher"
              className="inline-flex items-center gap-0.5 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] shrink-0"
            >
              <Palette className="w-3.5 h-3.5 text-[var(--text-muted)] ml-1.5 mr-1 hidden xl:block shrink-0" aria-hidden="true" />
              {APP_THEMES.map((theme) => {
                const active = activeTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setActiveTheme(theme.id)}
                    title={`${theme.label} — ${theme.description}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer nx-pressable ${
                      active
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm border border-[var(--border-strong)]'
                        : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${theme.swatchStart}, ${theme.swatchEnd})`,
                      }}
                    />
                    <span className="hidden 2xl:inline">{theme.label}</span>
                    <span className="2xl:hidden">{theme.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={async () => {
                  const accepted = await install();
                  if (accepted) {
                    notify('success', 'NexusPDF Command Center installed for offline desktop/mobile use.');
                  }
                }}
                className="nx-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                title="Install NexusPDF as a standalone offline app"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xl:inline">Install App</span>
                <span className="xl:hidden">Install</span>
              </button>
            )}

            {!isInstalled && !isInstallable && isIOS && (
              <button
                type="button"
                onClick={() => setShowIosInstallGuide(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[11px] font-semibold text-[var(--text-primary)] whitespace-nowrap shrink-0 nx-pressable"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                <span>Install App</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 nx-pressable cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <span className="hidden md:inline">Search tools...</span>
              <span className="md:hidden">Tools</span>
              <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[10px] font-mono tabular-nums text-[var(--text-muted)]">
                {isMac ? '⌘K' : 'Ctrl+K'}
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => navigateWorkspace('ai-chat')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer nx-pressable ${
                activeWorkspace === 'ai-chat'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border-[var(--border-hairline)] hover:border-[var(--accent-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title="Open Multi-Turn Gemini AI Chatbot"
              aria-label="Open Gemini AI Chat"
            >
              <Bot className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <span className="hidden lg:inline">AI Chat</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setBackupModalTab('backup');
                setBackupModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer nx-pressable"
              title="Vault Backup & Storage Manager"
              aria-label="Open Vault Backup and Storage Manager"
            >
              <Database className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" />
              <span className="hidden lg:inline">Vault Backup</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setBackupModalTab('security');
                setBackupModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-border)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer nx-pressable"
              title="Security & Privacy Self-Check (BYOK)"
              aria-label="Open Security and Privacy Self-Check"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <span className="hidden xl:inline">Security Audit</span>
            </button>

            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium whitespace-nowrap shrink-0 nx-ease ${
                isOnline
                  ? 'bg-[var(--accent-status-soft)] border-[var(--accent-status-border)] text-[var(--text-primary)]'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-500'
              }`}
              title={
                isOnline
                  ? 'Online: Gemini AI Document Intelligence and all local browser tools are active'
                  : 'Offline Mode: All local PDF, Reader, Sign & Vault tools remain active'
              }
            >
              {isOnline ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-status)] shrink-0" aria-hidden="true" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {isOnline ? 'Online · AI + Local' : 'Offline · Local Active'}
              </span>
              <span className="sm:hidden">
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>
          </div>
        </header>

        {/* Active Workspace Viewport */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto">
          {activeWorkspace === 'home' && (
            <SmartDropHome
              onLaunchToolWithFiles={handleLaunchToolWithFiles}
              onOpenBookInReader={handleOpenBookInReader}
              onNavigateTool={(tool) => navigateWorkspace(tool)}
              onSelectSampleDemo={handleSelectSampleDemo}
              onNotify={notify}
            />
          )}

          {pdfCoreTool && (
            <PdfCoreWorkspace
              activeTool={pdfCoreTool}
              pages={studioPages}
              setPages={setStudioPages}
              pendingFiles={pendingFiles}
              onConsumePendingFiles={handleConsumePendingFiles}
              onNotify={notify}
            />
          )}

          {officeTool && (
            <OfficeConvertWorkspace
              activeTool={officeTool}
              pendingFiles={pendingFiles}
              onConsumePendingFiles={handleConsumePendingFiles}
              onNotify={notify}
            />
          )}

          {activeWorkspace === 'ocr' && (
            <OcrExtractWorkspace
              pendingFiles={pendingFiles}
              onConsumePendingFiles={handleConsumePendingFiles}
              onNotify={notify}
            />
          )}

          {activeWorkspace === 'reader' && (
            <EbookReaderWorkspace
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              initialBookId={pendingBookId}
              onConsumeInitialBookId={handleConsumePendingBookId}
              pendingFiles={pendingFiles}
              onConsumePendingFiles={handleConsumePendingFiles}
              onSelectSampleDemo={handleSelectSampleDemo}
              onNotify={notify}
            />
          )}

          {activeWorkspace === 'annotate' && (
            <PdfAnnotateWorkspace
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              pendingFiles={pendingFiles}
              onConsumePendingFiles={handleConsumePendingFiles}
              onSelectSampleDemo={handleSelectSampleDemo}
              onNotify={notify}
            />
          )}

          {vaultTab && (
            <PrivacyVaultWorkspace
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              initialTab={vaultTab}
              pendingFiles={pendingFiles}
              onConsumePendingFiles={handleConsumePendingFiles}
              onNotify={notify}
            />
          )}

          {hubTab && (
            <ZipCameraHubWorkspace
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              initialTab={hubTab}
              pendingFiles={pendingFiles}
              onConsumePendingFiles={handleConsumePendingFiles}
              onNotify={notify}
            />
          )}

          {(activeWorkspace === 'intelligence' || activeWorkspace === 'ai-study') && (
            <AiIntelligenceWorkspace
              primaryDoc={aiPrimaryDoc}
              setPrimaryDoc={setAiPrimaryDoc}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              initialTab={activeWorkspace === 'ai-study' ? 'study' : undefined}
              pendingFiles={pendingFiles}
              onConsumePendingFiles={handleConsumePendingFiles}
              onNotify={notify}
            />
          )}

          {activeWorkspace === 'ai-chat' && (
            <GeminiChatbotWorkspace onNotify={notify} />
          )}

          {activeWorkspace === 'pipelines' && (
            <WorkflowPipelinesWorkspace
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              pendingFiles={pendingFiles}
              onConsumePendingFiles={handleConsumePendingFiles}
              onNotify={notify}
            />
          )}
        </div>

        {/* Permanent 1-Click Legal Compliance Footer Bar (Accessible Across Every View) */}
        <footer
          className="relative z-20 shrink-0 h-8 px-4 lg:px-6 bg-[var(--bg-sidebar)] border-t border-[var(--border-hairline)] flex items-center justify-between gap-3 text-[11px] text-[var(--text-secondary)]"
          aria-label="Global legal compliance footer"
        >
          <span className="hidden sm:inline truncate text-[var(--text-muted)]">
            NexusPDF Command Center · 100% Client-Side Local Tools · EU AI Act &amp; DSGVO Compliant
          </span>
          <span className="sm:hidden truncate text-[var(--text-muted)]">
            NexusPDF Legal
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setLegalModalTab('impressum');
                setLegalModalLang(undefined);
                setLegalModalOpen(true);
              }}
              className="hover:text-[var(--accent-primary)] underline-offset-2 hover:underline cursor-pointer whitespace-nowrap"
            >
              Impressum
            </button>
            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
            <button
              type="button"
              onClick={() => {
                setLegalModalTab('privacy');
                setLegalModalLang(undefined);
                setLegalModalOpen(true);
              }}
              className="hover:text-[var(--accent-secondary)] underline-offset-2 hover:underline cursor-pointer whitespace-nowrap"
            >
              Datenschutz (Privacy)
            </button>
            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
            <button
              type="button"
              onClick={() => {
                setLegalModalTab('agb');
                setLegalModalLang(undefined);
                setLegalModalOpen(true);
              }}
              className="hover:text-[var(--accent-primary)] underline-offset-2 hover:underline cursor-pointer whitespace-nowrap"
            >
              AGB (Terms)
            </button>
          </div>
        </footer>
      </main>

      {/* Global Ctrl+K / Cmd+K Command Palette */}
      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onSelectTool={(toolId) => navigateWorkspace(toolId)}
        onOpenVaultBackup={(tab) => {
          setBackupModalTab(tab === 'security' ? 'security' : 'backup');
          setBackupModalOpen(true);
        }}
      />

      {/* Vault Backup & Security Diagnostics Modal */}
      <VaultBackupModal
        open={backupModalOpen}
        initialTab={backupModalTab}
        onClose={() => setBackupModalOpen(false)}
        onNotify={notify}
      />

      {/* German & EU Legal Compliance Modals (Impressum, DSGVO, AGB) */}
      <LegalComplianceModals
        open={legalModalOpen}
        initialTab={legalModalTab}
        initialLang={legalModalLang}
        onClose={() => setLegalModalOpen(false)}
        onNotify={notify}
      />

      {/* First-Time 18+ AI Gate Dialog */}
      <AiConsentGateModal />

      {/* iOS Safari Add-to-Home-Screen Guide */}
      {showIosInstallGuide && (
        <div
          className="fixed inset-0 z-50 bg-[var(--bg-backdrop)] backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowIosInstallGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Install NexusPDF on iOS"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[20px] nx-card p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Install NexusPDF on iPhone / iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIosInstallGuide(false)}
                className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] nx-pressable"
                aria-label="Close iOS install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="text-xs text-[var(--text-secondary)] space-y-2 leading-relaxed">
              <li className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] font-mono tabular-nums text-[11px] flex items-center justify-center shrink-0">
                  1
                </span>
                <span>
                  Tap the <Share className="w-3.5 h-3.5 inline text-[var(--accent-primary)] mx-0.5" />{' '}
                  <strong>Share</strong> button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[var(--accent-soft-alt)] text-[var(--accent-secondary)] font-mono tabular-nums text-[11px] flex items-center justify-center shrink-0">
                  2
                </span>
                <span>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIosInstallGuide(false)}
              className="w-full py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] nx-pressable"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification Stack */}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-10 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
          aria-live="polite"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border nx-glass shadow-xl text-xs nx-ease ${
                toast.kind === 'success'
                  ? 'border-[var(--accent-status-border)] text-[var(--text-primary)]'
                  : toast.kind === 'error'
                    ? 'border-rose-500/45 text-[var(--text-primary)]'
                    : 'border-[var(--accent-border)] text-[var(--text-primary)]'
              }`}
            >
              {toast.kind === 'success' && (
                <CheckCircle2 className="w-4 h-4 text-[var(--accent-status)] shrink-0 mt-0.5" />
              )}
              {toast.kind === 'error' && (
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              )}
              {toast.kind === 'info' && (
                <Info className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
              )}
              <span className="flex-1 leading-relaxed">{toast.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
