import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  Home,
  Layers,
  Scissors,
  Minimize2,
  Droplets,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  ScanText,
  Sparkles,
  BookOpen,
  PenTool,
  ShieldAlert,
  FileX2,
  Lock,
  Archive,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  X,
  GraduationCap,
  Workflow,
  Bot,
  Scale,
} from 'lucide-react';
import type { WorkspaceId } from '../types';
import { openLegalModal } from '../utils/aiConsent';

interface SidebarProps {
  activeWorkspace: WorkspaceId;
  onSelectWorkspace: (workspace: WorkspaceId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  studioPageCount: number;
  hasAiDocument: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface SidebarNavItem {
  id: WorkspaceId;
  label: string;
  badge?: string;
  icon: React.ReactNode;
  accent: 'primary' | 'secondary';
}

interface SidebarSection {
  key: string;
  title: string;
  items: SidebarNavItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeWorkspace,
  onSelectWorkspace,
  collapsed,
  onToggleCollapse,
  studioPageCount,
  hasAiDocument,
  mobileOpen,
  onCloseMobile,
}) => {
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({});
  const navRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<Partial<Record<WorkspaceId, HTMLButtonElement | null>>>({});
  const [sliderStyle, setSliderStyle] = useState<{ top: number; height: number; visible: boolean }>({
    top: 0,
    height: 0,
    visible: false,
  });

  const toggleGroup = (key: string) => {
    setClosedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  useLayoutEffect(() => {
    const activeEl = itemRefs.current[activeWorkspace];
    const navEl = navRef.current;
    if (!activeEl || !navEl) {
      setSliderStyle((prev) => ({ ...prev, visible: false }));
      return;
    }
    setSliderStyle({
      top: activeEl.offsetTop,
      height: activeEl.offsetHeight,
      visible: true,
    });
  }, [activeWorkspace, collapsed, closedGroups, mobileOpen]);

  const sections: SidebarSection[] = [
    {
      key: 'home',
      title: 'Home & Dropzone',
      items: [
        {
          id: 'home',
          label: 'Command Dashboard',
          icon: <Home className="w-4 h-4 shrink-0" />,
          accent: 'primary',
        },
      ],
    },
    {
      key: 'pdf-core',
      title: 'PDF Core',
      items: [
        {
          id: 'pdf-merge',
          label: 'Merge & Reorder',
          badge: studioPageCount > 0 ? String(studioPageCount) : undefined,
          icon: <Layers className="w-4 h-4 shrink-0" />,
          accent: 'primary',
        },
        {
          id: 'pdf-split',
          label: 'Split & Extract',
          icon: <Scissors className="w-4 h-4 shrink-0" />,
          accent: 'primary',
        },
        {
          id: 'pdf-compress',
          label: 'Compress & Optimize',
          icon: <Minimize2 className="w-4 h-4 shrink-0" />,
          accent: 'secondary',
        },
        {
          id: 'pdf-watermark',
          label: 'Watermark & Page #',
          icon: <Droplets className="w-4 h-4 shrink-0" />,
          accent: 'secondary',
        },
      ],
    },
    {
      key: 'office',
      title: 'Office & Image Convert',
      items: [
        {
          id: 'convert-docx-to-pdf',
          label: 'DOCX / MD / TXT → PDF',
          icon: <FileText className="w-4 h-4 shrink-0" />,
          accent: 'primary',
        },
        {
          id: 'convert-pdf-to-docx',
          label: 'PDF → DOCX',
          icon: <FileText className="w-4 h-4 shrink-0" />,
          accent: 'secondary',
        },
        {
          id: 'convert-xlsx-to-pdf',
          label: 'XLSX / CSV → PDF',
          icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
          accent: 'secondary',
        },
        {
          id: 'convert-pdf-to-images',
          label: 'PDF → PNG / JPG',
          icon: <ImageIcon className="w-4 h-4 shrink-0" />,
          accent: 'primary',
        },
        {
          id: 'convert-images-to-pdf',
          label: 'Images → PDF',
          icon: <ImageIcon className="w-4 h-4 shrink-0" />,
          accent: 'secondary',
        },
      ],
    },
    {
      key: 'ocr',
      title: 'OCR & Extract',
      items: [
        {
          id: 'ocr',
          label: 'OCR & Searchable PDF',
          icon: <ScanText className="w-4 h-4 shrink-0" />,
          accent: 'secondary',
        },
      ],
    },
    {
      key: 'book-reader',
      title: 'Book Reader',
      items: [
        {
          id: 'reader',
          label: 'E-Book & Reader Studio',
          icon: <BookOpen className="w-4 h-4 shrink-0" />,
          accent: 'primary',
        },
      ],
    },
    {
      key: 'annotate-sign',
      title: 'Annotate & Sign',
      items: [
        {
          id: 'annotate',
          label: 'Acrobat PDF Studio',
          icon: <PenTool className="w-4 h-4 shrink-0" />,
          accent: 'secondary',
        },
      ],
    },
    {
      key: 'privacy-vault',
      title: 'Privacy & Vault',
      items: [
        {
          id: 'vault-redact',
          label: 'Black-Box Redaction',
          icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
          accent: 'secondary',
        },
        {
          id: 'vault-metadata',
          label: 'Metadata Scrubber',
          icon: <FileX2 className="w-4 h-4 shrink-0" />,
          accent: 'primary',
        },
        {
          id: 'vault-encrypt',
          label: 'AES-256 File Locker',
          icon: <Lock className="w-4 h-4 shrink-0" />,
          accent: 'secondary',
        },
      ],
    },
    {
      key: 'zip-scan',
      title: 'ZIP & Scan',
      items: [
        {
          id: 'hub-zip',
          label: 'ZIP Explorer & Bundler',
          icon: <Archive className="w-4 h-4 shrink-0" />,
          accent: 'primary',
        },
        {
          id: 'hub-camera',
          label: 'Camera Scan to PDF',
          icon: <Camera className="w-4 h-4 shrink-0" />,
          accent: 'secondary',
        },
      ],
    },
    {
      key: 'ai',
      title: 'AI Intelligence',
      items: [
        {
          id: 'intelligence',
          label: 'AI Co-Pilot & Citations',
          badge: hasAiDocument ? 'Ready' : undefined,
          icon: <Sparkles className="w-4 h-4 shrink-0" />,
          accent: 'primary',
        },
        {
          id: 'ai-study',
          label: 'Study, Flashcards & Quiz',
          icon: <GraduationCap className="w-4 h-4 shrink-0" />,
          accent: 'secondary',
        },
        {
          id: 'ai-chat',
          label: 'Gemini AI Chat',
          icon: <Bot className="w-4 h-4 shrink-0" />,
          accent: 'primary',
        },
      ],
    },
    {
      key: 'pipelines',
      title: 'Workflow Pipelines',
      items: [
        {
          id: 'pipelines',
          label: 'Batch Recipe Builder',
          icon: <Workflow className="w-4 h-4 shrink-0" />,
          accent: 'primary',
        },
      ],
    },
  ];

  const renderNavContent = (isCollapsed: boolean, trackRefs: boolean) => (
    <div className="flex flex-col h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-hairline)] text-[var(--text-primary)] select-none nx-ease">
      <div
        className={`flex items-center h-14 border-b border-[var(--border-hairline)] shrink-0 ${
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onSelectWorkspace('home');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left rounded-xl nx-pressable"
          title="NexusPDF Command Center"
        >
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-sm"
            style={{ background: 'var(--accent-gradient)', color: 'var(--accent-on-gradient)' }}
          >
            <svg
              viewBox="0 0 24 24"
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="8" y1="13" x2="16" y2="13" />
              <line x1="8" y1="17" x2="13" y2="17" />
            </svg>
          </div>
          {!isCollapsed && (
            <span className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
              NexusPDF
            </span>
          )}
        </button>

        {!isCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] nx-pressable"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] nx-pressable"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {isCollapsed && (
        <div className="hidden lg:flex justify-center py-2 border-b border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-subtle)] nx-pressable"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      <nav
        ref={trackRefs ? navRef : undefined}
        className="relative flex-1 px-2.5 py-3 space-y-3 overflow-y-auto"
        aria-label="Command Center Tools"
      >
        {/* Smooth sliding active indicator pill */}
        {trackRefs && sliderStyle.visible && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 right-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--accent-border)] shadow-sm transition-all duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] z-0"
            style={{
              transform: `translateY(${sliderStyle.top - 12}px)`,
              height: `${sliderStyle.height}px`,
            }}
          >
            <span
              className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full"
              style={{ background: 'var(--accent-gradient)' }}
            />
          </div>
        )}

        {sections.map((section) => {
          const isGroupClosed = Boolean(closedGroups[section.key]) && !isCollapsed;
          return (
            <div key={section.key} className="relative z-10 space-y-1">
              {!isCollapsed ? (
                <button
                  type="button"
                  onClick={() => toggleGroup(section.key)}
                  className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold tracking-wide text-[var(--text-muted)] hover:text-[var(--text-secondary)] nx-ease cursor-pointer"
                >
                  <span className="truncate">{section.title}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                      isGroupClosed ? '-rotate-90' : ''
                    }`}
                  />
                </button>
              ) : (
                <div className="h-px bg-[var(--border-hairline)] mx-2 my-1" />
              )}

              {!isGroupClosed && (
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const isActive = activeWorkspace === item.id;
                    return (
                      <button
                        key={item.id}
                        ref={
                          trackRefs
                            ? (el) => {
                                itemRefs.current[item.id] = el;
                              }
                            : undefined
                        }
                        type="button"
                        title={isCollapsed ? `${section.title}: ${item.label}` : undefined}
                        onClick={() => {
                          onSelectWorkspace(item.id);
                          onCloseMobile();
                        }}
                        className={`w-full flex items-center ${
                          isCollapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-2.5 py-2'
                        } rounded-xl border text-left nx-pressable cursor-pointer ${
                          isActive
                            ? trackRefs
                              ? 'bg-transparent border-transparent text-[var(--text-primary)]'
                              : 'bg-[var(--bg-elevated)] border-[var(--accent-border)] text-[var(--text-primary)]'
                            : 'bg-transparent border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/70 hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`p-1.5 rounded-lg border shrink-0 nx-ease ${
                              isActive
                                ? item.accent === 'primary'
                                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-primary)]'
                                  : 'bg-[var(--accent-soft-alt)] border-[var(--accent-border)] text-[var(--accent-secondary)]'
                                : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                            }`}
                          >
                            {item.icon}
                          </span>
                          {!isCollapsed && (
                            <span className="text-[12.5px] font-medium truncate whitespace-nowrap">
                              {item.label}
                            </span>
                          )}
                        </div>
                        {!isCollapsed && item.badge && (
                          <span className="ml-2 px-1.5 py-0.5 rounded-md bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[10px] font-mono tabular-nums text-[var(--accent-primary)] shrink-0">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div
        className={`p-3 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] shrink-0 space-y-2.5 ${
          isCollapsed ? 'flex flex-col items-center' : ''
        }`}
      >
        <div
          className="flex items-center gap-2"
          title="Core PDF, OCR, Reader, and AES Vault tools run 100% locally in your browser"
        >
          <ShieldCheck className="w-4 h-4 text-[var(--accent-status)] shrink-0" aria-hidden="true" />
          {!isCollapsed && (
            <span className="leading-snug text-[var(--text-secondary)]">
              100% Client-Side &amp; Offline
            </span>
          )}
        </div>

        {!isCollapsed ? (
          <div
            className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-2 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)]"
            aria-label="Legal navigation"
          >
            <button
              type="button"
              onClick={() => {
                openLegalModal('impressum');
                onCloseMobile();
              }}
              className="hover:text-[var(--accent-primary)] underline-offset-2 hover:underline cursor-pointer"
            >
              Impressum
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                openLegalModal('privacy');
                onCloseMobile();
              }}
              className="hover:text-[var(--accent-secondary)] underline-offset-2 hover:underline cursor-pointer"
            >
              Datenschutz
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                openLegalModal('agb');
                onCloseMobile();
              }}
              className="hover:text-[var(--accent-primary)] underline-offset-2 hover:underline cursor-pointer"
            >
              AGB
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => openLegalModal('impressum')}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-subtle)] nx-pressable cursor-pointer"
            title="Impressum, Datenschutz & AGB"
            aria-label="Open Impressum, Privacy Policy and Terms"
          >
            <Scale className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`relative z-30 hidden lg:block shrink-0 h-screen sticky top-0 transition-[width] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          collapsed ? 'w-[72px]' : 'w-68'
        }`}
      >
        {renderNavContent(collapsed, true)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[var(--bg-backdrop)] backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">
            {renderNavContent(false, false)}
          </aside>
        </div>
      )}
    </>
  );
};
