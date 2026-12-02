import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Cpu,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import type { GeminiChatMessage, GeminiChatModelId } from '../types';
import { getAiRequestHeaders } from '../utils/customAiKey';
import { useOnlineStatus } from '../utils/useOnlineStatus';
import { ensureAiConsent } from '../utils/aiConsent';
import { AiTransparencyBadge } from './AiTransparencyBadge';

interface GeminiChatbotWorkspaceProps {
  onNotify?: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

const CHAT_STORAGE_KEY = 'omnidoc_gemini_chat_history_v1';

const MODEL_OPTIONS: Array<{
  id: GeminiChatModelId;
  label: string;
  badge: string;
  hint: string;
}> = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    badge: 'General',
    hint: 'Balanced everyday Q&A, drafting & summarization',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite',
    badge: 'Fast',
    hint: 'Ultra-low latency quick answers & proofreading',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    badge: 'Interactive',
    hint: 'Complex interactive reasoning, coding & STEM',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    badge: 'Deep Reason',
    hint: 'Deep root-cause analysis, legal/architecture audits',
  },
];

const ROLE_PRESETS: Array<{
  id: string;
  label: string;
  instruction: string;
}> = [
  {
    id: 'strategist',
    label: 'Document Strategist',
    instruction:
      'You are an executive document strategist inside OmniDoc Command Center. Give clear, structured, actionable answers with concise bullet points and practical next steps.',
  },
  {
    id: 'legal',
    label: 'Legal & Contract Analyst',
    instruction:
      'You are a meticulous legal and compliance reviewer. Identify risks, missing protections, ambiguous clauses, and plain-language negotiation options without offering formal legal representation.',
  },
  {
    id: 'architect',
    label: 'Deep Technical Architect',
    instruction:
      'You are a principal software and systems architect. Analyze trade-offs, failure modes, security boundaries, and concrete engineering solutions with precision.',
  },
  {
    id: 'editor',
    label: 'Precision Copy Editor',
    instruction:
      'You are a ruthless, crisp editor. Improve clarity, grammar, tone, and structure while preserving factual accuracy and original intent.',
  },
];

function loadSavedHistory(): GeminiChatMessage[] {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const GeminiChatbotWorkspace: React.FC<GeminiChatbotWorkspaceProps> = ({
  onNotify,
}) => {
  const isOnline = useOnlineStatus();
  const [messages, setMessages] = useState<GeminiChatMessage[]>(() => loadSavedHistory());
  const [input, setInput] = useState('');
  const [model, setModel] = useState<GeminiChatModelId>('gemini-4-hydrogen');
  const [rolePresetId, setRolePresetId] = useState<string>('strategist');
  const [customRole, setCustomRole] = useState<string>(ROLE_PRESETS[0].instruction);
  const [isSending, setIsSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
      // Ignore storage quota issues
    }
  }, [messages]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isSending]);

  const handleSelectRole = (id: string) => {
    setRolePresetId(id);
    const found = ROLE_PRESETS.find((r) => r.id === id);
    if (found) setCustomRole(found.instruction);
  };

  const handleSend = async (overrideText?: string) => {
    const textToSend = (overrideText ?? input).trim();
    if (!textToSend || isSending) return;

    if (!isOnline) {
      onNotify?.('error', 'AI Chat requires an internet connection.');
      return;
    }

    if (!(await ensureAiConsent('Gemini Multi-Turn AI Assistant'))) {
      return;
    }

    const userMsg: GeminiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: textToSend,
      createdAt: Date.now(),
    };

    const nextThread = [...messages, userMsg];
    setMessages(nextThread);
    if (!overrideText) setInput('');
    setIsSending(true);

    try {
      const historyPayload = messages
        .filter((m) => !m.error && m.text.trim())
        .slice(-20)
        .map((m) => ({
          role: m.role,
          text: m.text,
        }));

      const res = await fetch('/api/ai-chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAiRequestHeaders(),
        },
        body: JSON.stringify({
          message: textToSend,
          model,
          systemInstruction: customRole,
          history: historyPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gemini chat request failed.');
      }

      const botMsg: GeminiChatMessage = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: data.reply || 'No response generated.',
        model: (data.model as GeminiChatModelId) || model,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Gemini chat.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'model',
          text: msg,
          model,
          createdAt: Date.now(),
          error: msg,
        },
      ]);
      onNotify?.('error', msg);
    } finally {
      setIsSending(false);
    }
  };

  const activeModelMeta = MODEL_OPTIONS.find((m) => m.id === model) || MODEL_OPTIONS[0];

  return (
    <div className="flex flex-col h-full bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Role & Model Bar */}
      <div className="shrink-0 px-4 lg:px-6 py-3 nx-glass border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)]">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <h1 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)]">
              Gemini Multi-Turn AI Assistant
            </h1>
            <p className="text-[11px] text-[var(--text-muted)]">
              {activeModelMeta.hint}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Role Preset Picker */}
          <div className="flex items-center gap-1.5 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-xl px-2.5 py-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" />
            <select
              value={rolePresetId}
              onChange={(e) => handleSelectRole(e.target.value)}
              aria-label="Chatbot role persona"
              className="bg-transparent text-xs text-[var(--text-primary)] focus:outline-none"
            >
              {ROLE_PRESETS.map((r) => (
                <option key={r.id} value={r.id} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                  Role: {r.label}
                </option>
              ))}
            </select>
          </div>

          {/* Model Picker */}
          <div className="flex items-center gap-1.5 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-xl px-2.5 py-1.5">
            <Cpu className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
            <select
              value={model}
              onChange={(e) => setModel(e.target.value as GeminiChatModelId)}
              aria-label="Gemini model"
              className="bg-transparent text-xs text-[var(--text-primary)] focus:outline-none"
            >
              {MODEL_OPTIONS.map((m) => (
                <option key={m.id} value={m.id} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                  {m.label} ({m.badge})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={messages.length === 0}
            onClick={() => {
              setMessages([]);
              onNotify?.('info', 'Started a fresh chat conversation.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-rose-500/40 text-xs text-[var(--text-secondary)] hover:text-rose-500 disabled:opacity-35 nx-ease"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Chat
          </button>
        </div>
      </div>

      {/* Collapsible Editable System Instruction Strip */}
      <div className="shrink-0 px-4 lg:px-6 py-2 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] flex items-center gap-2">
        <span className="text-[11px] font-mono uppercase text-[var(--accent-primary)] shrink-0">
          System Role
        </span>
        <input
          type="text"
          value={customRole}
          onChange={(e) => setCustomRole(e.target.value)}
          placeholder="Customize assistant persona and instructions..."
          className="flex-1 bg-transparent text-xs text-[var(--text-secondary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:text-[var(--text-primary)]"
        />
      </div>

      {/* Scrollable Conversation Thread */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 lg:px-6 py-5 space-y-4 max-w-4xl w-full mx-auto">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)]">
              <Bot className="w-7 h-7" />
            </div>
            <div className="space-y-1 max-w-md">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Start a multi-turn Gemini conversation
              </h2>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Switch models anytime between Hydrogen (general), Flash Lite (fast), Neon (complex interactive), and Carbon (deep reasoning) with full thread memory.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 max-w-xl">
              {[
                'Draft a crisp NDA executive summary checklist',
                'Compare indemnity vs limitation of liability clauses',
                'Suggest an automated 4-step PDF redaction & Bates workflow',
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleSend(prompt)}
                  className="px-3.5 py-2 rounded-xl nx-card-interactive text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] shrink-0 mt-0.5">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-[20px] px-4 py-3 text-xs sm:text-[13px] leading-relaxed space-y-2 border ${
                    isUser
                      ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                      : msg.error
                        ? 'bg-rose-500/12 border-rose-500/35 text-rose-500'
                        : 'nx-card text-[var(--text-primary)]'
                  }`}
                >
                  <div className="whitespace-pre-wrap break-words">{msg.text}</div>

                  {!isUser && !msg.error && (
                    <AiTransparencyBadge compact />
                  )}

                  {!isUser && (
                    <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-[var(--border-hairline)] text-[10px] text-[var(--text-muted)]">
                      <span className="font-mono">{msg.model || model}</span>
                      <div className="flex items-center gap-2">
                        {msg.error && (
                          <button
                            type="button"
                            onClick={() => {
                              const lastUser = [...messages]
                                .reverse()
                                .find((m) => m.role === 'user');
                              if (lastUser) handleSend(lastUser.text);
                            }}
                            className="inline-flex items-center gap-1 text-[var(--accent-primary)] hover:underline"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Retry
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(msg.text).catch(() => {});
                            setCopiedId(msg.id);
                            setTimeout(() => setCopiedId((id) => (id === msg.id ? null : id)), 1500);
                          }}
                          className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--accent-primary)]"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-500" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {isUser && (
                  <div className="w-8 h-8 rounded-xl bg-[var(--accent-status-soft)] border border-[var(--accent-status-border)] flex items-center justify-center text-[var(--accent-status)] shrink-0 mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })
        )}

        {isSending && (
          <div className="flex items-center gap-3 text-xs text-[var(--accent-primary)]">
            <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center">
              <Bot className="w-4 h-4 animate-pulse" />
            </div>
            <div className="px-4 py-2.5 rounded-[20px] nx-card text-[var(--text-secondary)]">
              Thinking with {activeModelMeta.label}...
            </div>
          </div>
        )}
        <div ref={threadEndRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="shrink-0 px-4 lg:px-6 py-3 nx-glass border-t border-[var(--border-hairline)]"
      >
        <div className="max-w-4xl mx-auto flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={
              isOnline
                ? `Message ${activeModelMeta.label} (Shift+Enter for newline)...`
                : 'Offline — reconnect to send messages to Gemini'
            }
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-none focus:outline-none focus:border-[var(--accent-primary)]"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSending || !isOnline}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl nx-btn-primary nx-pressable disabled:opacity-40 text-xs font-semibold shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </div>
      </form>
    </div>
  );
};
