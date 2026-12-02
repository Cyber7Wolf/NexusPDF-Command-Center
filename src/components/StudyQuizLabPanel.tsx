import React, { useEffect, useMemo, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  GraduationCap,
  HelpCircle,
  Loader2,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trash2,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type {
  AiDocumentFile,
  BookRecord,
  CardReviewStatus,
  FlashcardItem,
  QuizResult,
  StudyDeckRecord,
} from '../types';
import {
  deleteStudyDeck,
  extractBookTextForStudy,
  getAllStudyDecks,
  saveStudyDeck,
  updateCardReviewStatus,
} from '../utils/studyDeckDb';
import { useOnlineStatus } from '../utils/useOnlineStatus';
import { getAiRequestHeaders } from '../utils/customAiKey';
import { WORKSPACE_RESTORED_EVENT } from '../utils/workspaceBackup';
import { ensureAiConsent } from '../utils/aiConsent';
import { AiTransparencyBadge } from './AiTransparencyBadge';

interface StudyQuizLabPanelProps {
  documents?: AiDocumentFile[];
  book?: BookRecord | null;
  onJumpToReference?: (fileName: string, pageNumber: number) => void;
  compact?: boolean;
}

export const StudyQuizLabPanel: React.FC<StudyQuizLabPanelProps> = ({
  documents = [],
  book = null,
  onJumpToReference,
  compact = false,
}) => {
  const isOnline = useOnlineStatus();
  const [subTab, setSubTab] = useState<'flashcards' | 'quiz'>('flashcards');

  // Flashcards State
  const [decks, setDecks] = useState<StudyDeckRecord[]>([]);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [cardFilter, setCardFilter] = useState<'all' | 'review' | 'mastered'>('all');
  const [cardIndex, setCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [flashcardCount, setFlashcardCount] = useState<number>(12);
  const [loadingCards, setLoadingCards] = useState(false);

  // Quiz State
  const [quizCount, setQuizCount] = useState<number>(8);
  const [quizResult, setQuizResult] = useState<QuizResult | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [loadingQuiz, setLoadingQuiz] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rateLimitSeconds, setRateLimitSeconds] = useState<number | null>(null);

  useEffect(() => {
    if (rateLimitSeconds === null || rateLimitSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setRateLimitSeconds((prev) => (prev !== null && prev > 1 ? prev - 1 : null));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [rateLimitSeconds]);

  useEffect(() => {
    const loadDecks = () => {
      getAllStudyDecks()
        .then((loaded) => {
          setDecks(loaded);
          if (loaded.length === 0) {
            setActiveDeckId(null);
            return;
          }
          setActiveDeckId((prevId) => {
            if (prevId && loaded.some((d) => d.id === prevId)) return prevId;
            const matching = book
              ? loaded.find((d) => d.sourceName === book.fileName)
              : documents[0]
                ? loaded.find((d) => d.sourceName === documents[0].fileName)
                : null;
            return (matching ?? loaded[0]).id;
          });
        })
        .catch(() => {});
    };

    loadDecks();
    window.addEventListener(WORKSPACE_RESTORED_EVENT, loadDecks);
    return () => window.removeEventListener(WORKSPACE_RESTORED_EVENT, loadDecks);
  }, [book?.id, documents[0]?.id]);

  const activeDeck = useMemo(
    () => decks.find((d) => d.id === activeDeckId) ?? null,
    [decks, activeDeckId]
  );

  const filteredCards = useMemo(() => {
    if (!activeDeck) return [];
    if (cardFilter === 'all') return activeDeck.cards;
    if (cardFilter === 'mastered') {
      return activeDeck.cards.filter((c) => c.status === 'mastered');
    }
    return activeDeck.cards.filter((c) => c.status !== 'mastered');
  }, [activeDeck, cardFilter]);

  const currentCard: FlashcardItem | null =
    filteredCards[Math.min(cardIndex, Math.max(0, filteredCards.length - 1))] ?? null;

  useEffect(() => {
    setCardIndex(0);
    setIsFlipped(false);
    setShowHint(false);
  }, [activeDeckId, cardFilter]);

  const hasSource = Boolean(book || documents.length > 0);
  const sourceLabel = book
    ? book.title
    : documents.length === 1
      ? documents[0].fileName
      : documents.length > 1
        ? `${documents.length} uploaded documents`
        : 'Saved IndexedDB Decks';

  const buildRequestPayload = async (count: number) => {
    if (book) {
      const textContent = await extractBookTextForStudy(book);
      if (!textContent.trim()) {
        throw new Error('Could not extract readable text from this book.');
      }
      return {
        count,
        sourceTitle: book.fileName,
        textContent,
      };
    }
    if (documents.length === 0) {
      throw new Error('Upload at least one PDF, image, or document first.');
    }
    return {
      count,
      documents: documents.map((d) => ({
        fileName: d.fileName,
        mimeType: d.mimeType,
        data: d.base64,
      })),
    };
  };

  const handleGenerateFlashcards = async () => {
    if (!isOnline) {
      setErrorMsg('Offline Mode: Local PDF & Reader tools active; reconnect for Gemini AI.');
      return;
    }
    if (!(await ensureAiConsent('AI Flashcards Generator'))) {
      return;
    }
    setErrorMsg(null);
    setRateLimitSeconds(null);
    setLoadingCards(true);
    try {
      const payload = await buildRequestPayload(flashcardCount);
      const res = await fetch('/api/ai/flashcards', {
        method: 'POST',
        headers: getAiRequestHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.status === 429) {
        if (typeof data.retryAfter === 'number') setRateLimitSeconds(data.retryAfter);
        throw new Error(
          data.error ||
            'Daily free AI limit reached — all local PDF, OCR, Reader, and Vault tools remain 100% unlimited.'
        );
      }
      if (!res.ok) throw new Error(data.error || 'Failed to generate flashcards.');

      const rawCards = Array.isArray(data.flashcards) ? data.flashcards : [];
      const cards: FlashcardItem[] = rawCards.map((c: Record<string, unknown>, idx: number) => ({
        id: `fc-${Date.now()}-${idx}`,
        front: String(c.front || ''),
        back: String(c.back || ''),
        hint: String(c.hint || ''),
        fileName: String(c.fileName || book?.fileName || documents[0]?.fileName || 'Document'),
        pageReference: Math.max(1, Number(c.pageReference) || 1),
        status: 'new',
        reviewCount: 0,
      }));

      const newDeck: StudyDeckRecord = {
        id: `deck-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: String(data.topicTitle || sourceLabel),
        sourceName: book?.fileName || documents[0]?.fileName || 'Batch Study',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        cards,
      };

      await saveStudyDeck(newDeck);
      setDecks((prev) => [newDeck, ...prev]);
      setActiveDeckId(newDeck.id);
      setCardFilter('all');
      setCardIndex(0);
      setIsFlipped(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Flashcard generation failed.';
      setErrorMsg(
        msg.toLowerCase().includes('fetch') || !navigator.onLine
          ? 'Offline Mode: Local PDF & Reader tools active; reconnect for Gemini AI.'
          : msg
      );
    } finally {
      setLoadingCards(false);
    }
  };

  const handleMarkCard = async (status: CardReviewStatus) => {
    if (!activeDeck || !currentCard) return;
    const updated = await updateCardReviewStatus(activeDeck.id, currentCard.id, status);
    if (updated) {
      setDecks((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    }
    setIsFlipped(false);
    setShowHint(false);
    setCardIndex((idx) => (filteredCards.length > 1 ? (idx + 1) % filteredCards.length : 0));
  };

  const handleShuffleDeck = () => {
    if (!activeDeck) return;
    const shuffled = [...activeDeck.cards].sort(() => Math.random() - 0.5);
    const updated: StudyDeckRecord = { ...activeDeck, cards: shuffled, updatedAt: Date.now() };
    saveStudyDeck(updated).catch(() => {});
    setDecks((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    setCardIndex(0);
    setIsFlipped(false);
  };

  const handleDeleteDeck = async (id: string) => {
    await deleteStudyDeck(id);
    setDecks((prev) => {
      const remaining = prev.filter((d) => d.id !== id);
      if (activeDeckId === id) {
        setActiveDeckId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  };

  const handleGenerateQuiz = async () => {
    if (!isOnline) {
      setErrorMsg('Offline Mode: Local PDF & Reader tools active; reconnect for Gemini AI.');
      return;
    }
    if (!(await ensureAiConsent('AI Practice Quiz Generator'))) {
      return;
    }
    setErrorMsg(null);
    setRateLimitSeconds(null);
    setLoadingQuiz(true);
    setSelectedAnswers({});
    try {
      const payload = await buildRequestPayload(quizCount);
      const res = await fetch('/api/ai/quiz', {
        method: 'POST',
        headers: getAiRequestHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.status === 429) {
        if (typeof data.retryAfter === 'number') setRateLimitSeconds(data.retryAfter);
        throw new Error(
          data.error ||
            'Daily free AI limit reached — all local PDF, OCR, Reader, and Vault tools remain 100% unlimited.'
        );
      }
      if (!res.ok) throw new Error(data.error || 'Failed to generate practice quiz.');

      const questions = (Array.isArray(data.questions) ? data.questions : []).map(
        (q: Record<string, unknown>, idx: number) => ({
          id: `q-${Date.now()}-${idx}`,
          question: String(q.question || ''),
          options: Array.isArray(q.options) ? q.options.map((o) => String(o)) : [],
          correctIndex: Math.max(0, Math.min(3, Number(q.correctIndex) || 0)),
          explanation: String(q.explanation || ''),
          fileName: String(q.fileName || book?.fileName || documents[0]?.fileName || 'Document'),
          pageReference: Math.max(1, Number(q.pageReference) || 1),
        })
      );

      setQuizResult({
        quizTitle: String(data.quizTitle || `${sourceLabel} — Practice Exam`),
        questions,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Quiz generation failed.';
      setErrorMsg(
        msg.toLowerCase().includes('fetch') || !navigator.onLine
          ? 'Offline Mode: Local PDF & Reader tools active; reconnect for Gemini AI.'
          : msg
      );
    } finally {
      setLoadingQuiz(false);
    }
  };

  const quizStats = useMemo(() => {
    if (!quizResult) return { answered: 0, correct: 0, total: 0 };
    const total = quizResult.questions.length;
    let answered = 0;
    let correct = 0;
    quizResult.questions.forEach((q, idx) => {
      const picked = selectedAnswers[idx];
      if (typeof picked === 'number') {
        answered++;
        if (picked === q.correctIndex) correct++;
      }
    });
    return { answered, correct, total };
  }, [quizResult, selectedAnswers]);

  const masteredCount = activeDeck
    ? activeDeck.cards.filter((c) => c.status === 'mastered').length
    : 0;
  const reviewCount = activeDeck
    ? activeDeck.cards.filter((c) => c.status === 'review').length
    : 0;

  return (
    <div className="space-y-4">
      {/* Offline Mode Banner */}
      {!isOnline && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-500">
          <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Offline Mode: Local PDF &amp; Reader tools active; reconnect for Gemini AI. Saved flashcard decks below remain available offline.
          </span>
        </div>
      )}

      {errorMsg && (
        <div
          className={`rounded-2xl border p-3.5 text-xs space-y-2 ${
            rateLimitSeconds !== null || errorMsg.toLowerCase().includes('limit reached')
              ? 'border-amber-500/35 bg-amber-500/10 text-amber-500'
              : 'border-rose-500/35 bg-rose-500/12 text-rose-500'
          }`}
        >
          <div>{errorMsg}</div>
          {(rateLimitSeconds !== null || errorMsg.toLowerCase().includes('limit reached')) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-amber-500">
                {rateLimitSeconds !== null
                  ? `Retry available in ${rateLimitSeconds}s`
                  : 'Public quota reached'}
              </span>
              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent('omnidoc:open-vault-modal', {
                      detail: { tab: 'security' },
                    })
                  )
                }
                className="px-2.5 py-1 rounded-xl bg-[var(--accent-soft)] hover:bg-[var(--accent-primary)] hover:text-white border border-[var(--accent-border)] text-[11px] font-semibold text-[var(--accent-primary)] nx-ease cursor-pointer"
              >
                Use Custom Gemini API Key (BYOK)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex items-center p-1 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => setSubTab('flashcards')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium nx-ease whitespace-nowrap ${
              subTab === 'flashcards'
                ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--accent-border)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
            }`}
          >
            <Brain className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            Flashcards ({activeDeck ? activeDeck.cards.length : 0})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('quiz')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium nx-ease whitespace-nowrap ${
              subTab === 'quiz'
                ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[var(--accent-border)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
            Practice Exam
          </button>
        </div>

        <span className="text-[11px] text-[var(--text-muted)] truncate max-w-[220px]">
          Source: {sourceLabel}
        </span>
      </div>

      {/* FLASHCARD DECK TAB */}
      {subTab === 'flashcards' && (
        <div className="space-y-4">
          {/* Generator Bar */}
          <div className="rounded-[20px] nx-card p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[var(--text-muted)]">Cards:</span>
              <select
                value={flashcardCount}
                onChange={(e) => setFlashcardCount(Number(e.target.value))}
                aria-label="Number of flashcards"
                className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] font-mono"
              >
                {[10, 12, 15, 20].map((n) => (
                  <option key={n} value={n}>
                    {n} cards
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={!hasSource || loadingCards || !isOnline}
              onClick={handleGenerateFlashcards}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable disabled:opacity-40 text-xs font-semibold whitespace-nowrap"
            >
              {loadingCards ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Building Deck...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Generate Flashcard Deck
                </>
              )}
            </button>
          </div>

          {/* Saved IndexedDB Deck Selector */}
          {decks.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <select
                  value={activeDeckId || ''}
                  onChange={(e) => setActiveDeckId(e.target.value)}
                  aria-label="Saved study decks"
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] truncate"
                >
                  {decks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} ({d.cards.length} cards · {d.sourceName})
                    </option>
                  ))}
                </select>
                {activeDeck && (
                  <>
                    <button
                      type="button"
                      onClick={handleShuffleDeck}
                      className="p-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--accent-primary)]"
                      title="Shuffle deck"
                      aria-label="Shuffle flashcard deck"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDeck(activeDeck.id)}
                      className="p-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-rose-500"
                      title="Delete saved deck"
                      aria-label="Delete saved flashcard deck"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Active Flip-Card Experience */}
          {!activeDeck ? (
            <div className="rounded-[20px] nx-card p-6 text-center space-y-2">
              <Brain className="w-8 h-8 text-[var(--accent-primary)] mx-auto" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No flashcard decks saved yet
              </p>
              <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                {hasSource
                  ? 'Click "Generate Flashcard Deck" above to extract active-recall cards with page citations and spaced-repetition tracking saved offline in IndexedDB.'
                  : 'Upload a PDF or open a book in the Reader Studio to generate flashcards.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              <AiTransparencyBadge compact />

              {/* Spaced Repetition Stats & Filter */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
                  <span className="text-emerald-500">{masteredCount} mastered</span>
                  <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>
                  <span className="text-amber-500">{reviewCount} review again</span>
                  <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>
                  <span className="text-[var(--text-muted)]">
                    {activeDeck.cards.length - masteredCount - reviewCount} new
                  </span>
                </div>

                <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'review', label: 'To Review' },
                      { id: 'mastered', label: 'Mastered' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCardFilter(f.id)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-medium ${
                        cardFilter === f.id
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Mastery Progress Bar */}
              <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                <div
                  className="h-full transition-all"
                  style={{
                    width: `${
                      activeDeck.cards.length
                        ? Math.round((masteredCount / activeDeck.cards.length) * 100)
                        : 0
                    }%`,
                    background: 'var(--accent-gradient)',
                  }}
                />
              </div>

              {!currentCard ? (
                <div className="rounded-[20px] nx-card p-6 text-center text-xs text-[var(--text-muted)]">
                  No cards match the "{cardFilter}" filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Interactive Flip Card */}
                  <div
                    onClick={() => setIsFlipped((f) => !f)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setIsFlipped((f) => !f);
                      }
                    }}
                    className={`cursor-pointer rounded-[20px] border p-6 nx-ease flex flex-col justify-between ${
                      compact ? 'min-h-[210px]' : 'min-h-[240px]'
                    } ${
                      isFlipped
                        ? 'nx-card border-[var(--accent-secondary)] ring-1 ring-[var(--accent-secondary)]/30 bg-[var(--accent-soft-alt)]'
                        : 'nx-card border-[var(--accent-border)] hover:border-[var(--accent-primary)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className={`font-semibold uppercase tracking-wide ${
                          isFlipped ? 'text-[var(--accent-secondary)]' : 'text-[var(--accent-primary)]'
                        }`}
                      >
                        {isFlipped ? 'Answer' : 'Prompt'} · Card {cardIndex + 1} /{' '}
                        {filteredCards.length}
                      </span>

                      <div className="flex items-center gap-2">
                        <span
                          className={`font-mono text-[10px] px-1.5 py-0.5 rounded-lg border ${
                            currentCard.status === 'mastered'
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500'
                              : currentCard.status === 'review'
                                ? 'bg-amber-500/15 border-amber-500/35 text-amber-500'
                                : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                          }`}
                        >
                          {currentCard.status === 'mastered'
                            ? 'Mastered'
                            : currentCard.status === 'review'
                              ? 'Review Again'
                              : 'New'}
                        </span>

                        {onJumpToReference && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToReference(
                                currentCard.fileName || '',
                                currentCard.pageReference
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--accent-primary)] hover:text-white border border-[var(--accent-border)] text-[11px] font-mono tabular-nums text-[var(--accent-primary)] nx-ease"
                            title="Jump to source page"
                          >
                            <span>Page {currentCard.pageReference}</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="my-5 text-center px-2">
                      <p className="text-sm sm:text-base font-medium text-[var(--text-primary)] leading-relaxed">
                        {isFlipped ? currentCard.back : currentCard.front}
                      </p>

                      {!isFlipped && showHint && currentCard.hint && (
                        <p className="mt-3 text-xs text-[var(--accent-primary)] italic">
                          Hint: {currentCard.hint}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                      <span>Click card to flip</span>
                      {!isFlipped && currentCard.hint && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowHint((h) => !h);
                          }}
                          className="inline-flex items-center gap-1 text-[var(--accent-primary)] hover:underline"
                        >
                          <HelpCircle className="w-3 h-3" />
                          {showHint ? 'Hide Hint' : 'Show Hint'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Spaced Repetition & Navigation Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setIsFlipped(false);
                          setShowHint(false);
                          setCardIndex((i) =>
                            filteredCards.length
                              ? (i - 1 + filteredCards.length) % filteredCards.length
                              : 0
                          );
                        }}
                        className="p-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        aria-label="Previous card"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsFlipped(false);
                          setShowHint(false);
                          setCardIndex((i) =>
                            filteredCards.length ? (i + 1) % filteredCards.length : 0
                          );
                        }}
                        className="p-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        aria-label="Next card"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleMarkCard('review')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-500/35 bg-amber-500/12 hover:bg-amber-500/20 text-xs font-semibold text-amber-500 nx-ease"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Review Again
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMarkCard('mastered')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/20 text-xs font-semibold text-emerald-500 nx-ease"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Know It
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* PRACTICE EXAM & AUTO-GRADER TAB */}
      {subTab === 'quiz' && (
        <div className="space-y-4">
          <div className="rounded-[20px] nx-card p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[var(--text-muted)]">Questions:</span>
              <select
                value={quizCount}
                onChange={(e) => setQuizCount(Number(e.target.value))}
                aria-label="Number of quiz questions"
                className="px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] font-mono"
              >
                {[5, 8, 10, 15].map((n) => (
                  <option key={n} value={n}>
                    {n} questions
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={!hasSource || loadingQuiz || !isOnline}
              onClick={handleGenerateQuiz}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nx-btn-primary nx-pressable disabled:opacity-40 text-xs font-semibold whitespace-nowrap"
            >
              {loadingQuiz ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Generating Quiz...
                </>
              ) : (
                <>
                  <GraduationCap className="w-3.5 h-3.5" />
                  {quizResult ? 'New Practice Exam' : 'Generate Practice Exam'}
                </>
              )}
            </button>
          </div>

          {!quizResult ? (
            <div className="rounded-[20px] nx-card p-6 text-center space-y-2">
              <GraduationCap className="w-8 h-8 text-[var(--accent-primary)] mx-auto" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Practice Exam &amp; Auto-Grader
              </p>
              <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                Generate a 5 to 15 question multiple-choice exam with instant grading, rationales, and clickable page citations back to your document.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Auto-Grader Score Banner */}
              <div className="rounded-[20px] nx-card p-4 flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1.5">
                  <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    {quizResult.quizTitle}
                  </h3>
                  <p className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] mt-0.5">
                    Score: <span className="text-emerald-500 font-semibold">{quizStats.correct} / {quizStats.total}</span> · Answered {quizStats.answered} of {quizStats.total}
                  </p>
                  <AiTransparencyBadge compact />
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAnswers({})}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
                >
                  <RefreshCw className="w-3 h-3" />
                  Reset Answers
                </button>
              </div>

              {/* Questions List */}
              <div className="space-y-3.5">
                {quizResult.questions.map((q, qIdx) => {
                  const chosen = selectedAnswers[qIdx];
                  const answered = typeof chosen === 'number';
                  const isCorrect = answered && chosen === q.correctIndex;

                  return (
                    <div
                      key={q.id}
                      className="rounded-[20px] nx-card p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs sm:text-sm font-medium text-[var(--text-primary)] leading-relaxed">
                          <span className="font-mono text-[var(--accent-primary)] mr-1.5">
                            {qIdx + 1}.
                          </span>
                          {q.question}
                        </p>
                        {onJumpToReference && (
                          <button
                            type="button"
                            onClick={() =>
                              onJumpToReference(q.fileName || '', q.pageReference)
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--accent-primary)] hover:text-white border border-[var(--accent-border)] text-[11px] font-mono tabular-nums text-[var(--accent-primary)] nx-ease shrink-0"
                            title={`Jump to page ${q.pageReference}`}
                          >
                            <span>Page {q.pageReference}</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        {q.options.map((opt, optIdx) => {
                          const isSelected = chosen === optIdx;
                          const isAnswerOption = q.correctIndex === optIdx;

                          let btnClass =
                            'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]';
                          if (answered) {
                            if (isAnswerOption) {
                              btnClass =
                                'bg-emerald-500/15 border-emerald-500/45 text-emerald-500 font-medium';
                            } else if (isSelected && !isAnswerOption) {
                              btnClass =
                                'bg-rose-500/15 border-rose-500/45 text-rose-500';
                            } else {
                              btnClass =
                                'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)] opacity-70';
                            }
                          }

                          return (
                            <button
                              key={optIdx}
                              type="button"
                              disabled={answered}
                              onClick={() =>
                                setSelectedAnswers((prev) => ({
                                  ...prev,
                                  [qIdx]: optIdx,
                                }))
                              }
                              className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 nx-ease ${btnClass}`}
                            >
                              <span>
                                <span className="font-mono opacity-65 mr-2">
                                  {String.fromCharCode(65 + optIdx)}.
                                </span>
                                {opt}
                              </span>
                              {answered && isAnswerOption && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                              )}
                              {answered && isSelected && !isAnswerOption && (
                                <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {answered && (
                        <div
                          className={`rounded-xl p-3 text-xs leading-relaxed border ${
                            isCorrect
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                              : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
                          }`}
                        >
                          <span className="font-semibold mr-1">
                            {isCorrect ? 'Correct:' : 'Review:'}
                          </span>
                          {q.explanation}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
