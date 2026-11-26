import React, { useState } from 'react';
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
  accent: 'cyan' | 'emerald';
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

  const toggleGroup = (key: string) => {
    setClosedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const sections: SidebarSection[] = [
    {
      key: 'home',
      title: 'Home / Smart Drop',
      items: [
        {
          id: 'home',
          label: 'Smart Dropzone',
          icon: <Home className="w-4 h-4 shrink-0" />,
          accent: 'cyan',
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
          accent: 'cyan',
        },
        {
          id: 'pdf-split',
          label: 'Split & Extract',
          icon: <Scissors className="w-4 h-4 shrink-0" />,
          accent: 'cyan',
        },
        {
          id: 'pdf-compress',
          label: 'Compress & Optimize',
          icon: <Minimize2 className="w-4 h-4 shrink-0" />,
          accent: 'emerald',
        },
        {
          id: 'pdf-watermark',
          label: 'Watermark & Page #',
          icon: <Droplets className="w-4 h-4 shrink-0" />,
          accent: 'emerald',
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
          accent: 'cyan',
        },
        {
          id: 'convert-pdf-to-docx',
          label: 'PDF → DOCX',
          icon: <FileText className="w-4 h-4 shrink-0" />,
          accent: 'emerald',
        },
        {
          id: 'convert-xlsx-to-pdf',
          label: 'XLSX / CSV → PDF',
          icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
          accent: 'emerald',
        },
        {
          id: 'convert-pdf-to-images',
          label: 'PDF → PNG / JPG',
          icon: <ImageIcon className="w-4 h-4 shrink-0" />,
          accent: 'cyan',
        },
        {
          id: 'convert-images-to-pdf',
          label: 'Images → PDF',
          icon: <ImageIcon className="w-4 h-4 shrink-0" />,
          accent: 'emerald',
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
          accent: 'emerald',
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
          accent: 'cyan',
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
          accent: 'emerald',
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
          accent: 'cyan',
        },
        {
          id: 'vault-metadata',
          label: 'Metadata Scrubber',
          icon: <FileX2 className="w-4 h-4 shrink-0" />,
          accent: 'cyan',
        },
        {
          id: 'vault-encrypt',
          label: 'AES-256 File Locker',
          icon: <Lock className="w-4 h-4 shrink-0" />,
          accent: 'emerald',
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
          accent: 'cyan',
        },
        {
          id: 'hub-camera',
          label: 'Camera Scan to PDF',
          icon: <Camera className="w-4 h-4 shrink-0" />,
          accent: 'emerald',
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
          accent: 'cyan',
        },
        {
          id: 'ai-study',
          label: 'Study, Flashcards & Quiz',
          icon: <GraduationCap className="w-4 h-4 shrink-0" />,
          accent: 'emerald',
        },
        {
          id: 'ai-chat',
          label: 'Gemini AI Chat',
          icon: <Bot className="w-4 h-4 shrink-0" />,
          accent: 'cyan',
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
          accent: 'cyan',
        },
      ],
    },
  ];

  const renderNavContent = (isCollapsed: boolean) => (
    <div className="flex flex-col h-full bg-[#0B101D] border-r border-slate-800/90 text-slate-200 select-none">
      <div
        className={`flex items-center h-14 border-b border-slate-800/80 shrink-0 ${
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onSelectWorkspace('home');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-lg"
          title="NexusPDF Command Center"
        >
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-500/40 flex items-center justify-center shrink-0">
            <svg
              viewBox="0 0 24 24"
              className="w-4 h-4 text-cyan-400"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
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
            <span className="font-display text-base font-semibold tracking-tight text-slate-50 whitespace-nowrap">
              NexusPDF
            </span>
          )}
        </button>

        {!isCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {isCollapsed && (
        <div className="hidden lg:flex justify-center py-2 border-b border-slate-800/70">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800/80 transition-colors"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      <nav
        className="flex-1 px-2.5 py-3 space-y-2.5 overflow-y-auto"
        aria-label="Command Center Tools"
      >
        {sections.map((section) => {
          const isGroupClosed = Boolean(closedGroups[section.key]) && !isCollapsed;
          return (
            <div key={section.key} className="space-y-1">
              {!isCollapsed ? (
                <button
                  type="button"
                  onClick={() => toggleGroup(section.key)}
                  className="w-full flex items-center justify-between px-2 py-1 text-[11px] font-semibold tracking-wide uppercase text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <span className="truncate">{section.title}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                      isGroupClosed ? '-rotate-90' : ''
                    }`}
                  />
                </button>
              ) : (
                <div className="h-px bg-slate-800/80 mx-2 my-1" />
              )}

              {!isGroupClosed && (
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const isActive = activeWorkspace === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={isCollapsed ? `${section.title}: ${item.label}` : undefined}
                        onClick={() => {
                          onSelectWorkspace(item.id);
                          onCloseMobile();
                        }}
                        className={`w-full flex items-center ${
                          isCollapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-2.5 py-2'
                        } rounded-xl border text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                          isActive
                            ? 'bg-[#111827] border-cyan-500/45 text-slate-50 shadow-[0_0_20px_-10px_rgba(6,182,212,0.5)]'
                            : 'bg-transparent border-transparent text-slate-400 hover:bg-slate-900/60 hover:text-slate-200 hover:border-slate-800/80'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`p-1 rounded-lg border shrink-0 ${
                              isActive
                                ? item.accent === 'cyan'
                                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                : 'bg-slate-900/80 border-slate-800 text-slate-400'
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
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-[10px] font-mono tabular-nums text-cyan-300 shrink-0">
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
        className={`p-3 border-t border-slate-800/80 text-[11px] text-slate-300 shrink-0 space-y-2.5 ${
          isCollapsed ? 'flex flex-col items-center' : ''
        }`}
      >
        <div
          className="flex items-center gap-2"
          title="Stage 1 & Stage 2 tools run 100% locally in your browser"
        >
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          {!isCollapsed && (
            <span className="leading-snug text-slate-300">
              100% Client-Side & Offline
            </span>
          )}
        </div>

        {!isCollapsed ? (
          <div
            className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-2 border-t border-slate-800/70 text-[11px] text-slate-300"
            aria-label="Legal navigation"
          >
            <button
              type="button"
              onClick={() => {
                openLegalModal('impressum');
                onCloseMobile();
              }}
              className="hover:text-cyan-300 underline-offset-2 hover:underline cursor-pointer"
            >
              Impressum
            </button>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <button
              type="button"
              onClick={() => {
                openLegalModal('privacy');
                onCloseMobile();
              }}
              className="hover:text-emerald-300 underline-offset-2 hover:underline cursor-pointer"
            >
              Datenschutz
            </button>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <button
              type="button"
              onClick={() => {
                openLegalModal('agb');
                onCloseMobile();
              }}
              className="hover:text-cyan-300 underline-offset-2 hover:underline cursor-pointer"
            >
              AGB
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => openLegalModal('impressum')}
            className="p-1.5 rounded-lg text-slate-300 hover:text-cyan-300 hover:bg-slate-800/80 transition-colors cursor-pointer"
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
        className={`hidden lg:block shrink-0 h-screen sticky top-0 transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-68'
        }`}
      >
        {renderNavContent(collapsed)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">
            {renderNavContent(false)}
          </aside>
        </div>
      )}
    </>
  );
};
