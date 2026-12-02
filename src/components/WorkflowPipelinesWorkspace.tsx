import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  FileStack,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  WifiOff,
  Workflow,
  X,
  AlertCircle,
} from 'lucide-react';
import type {
  BatchFileRunState,
  PipelineStep,
  PipelineStepType,
  WorkflowPipeline,
} from '../types';
import {
  loadSavedPipelines,
  packagePipelineOutputsToZip,
  persistSavedPipelines,
  PIPELINE_STEP_CATALOG,
  runPipelineOnSingleFile,
  STARTER_PIPELINES,
  type PipelineFileArtifact,
} from '../utils/pipelineRunner';
import { formatBytes } from '../utils/fileHelpers';
import { triggerDownload } from '../utils/pdfClient';
import { useOnlineStatus } from '../utils/useOnlineStatus';
import { WORKSPACE_RESTORED_EVENT } from '../utils/workspaceBackup';
import { ensureAiConsent } from '../utils/aiConsent';
import { AiTransparencyBadge } from './AiTransparencyBadge';

interface WorkflowPipelinesWorkspaceProps {
  onOpenMobileMenu: () => void;
  pendingFiles?: File[] | null;
  onConsumePendingFiles?: () => void;
  onNotify?: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

function defaultConfigForStep(type: PipelineStepType): PipelineStep['config'] {
  switch (type) {
    case 'ocr-scan':
      return { ocrLang: 'eng' };
    case 'add-watermark':
      return {
        watermarkText: 'CONFIDENTIAL',
        watermarkOpacity: 0.25,
        watermarkColor: 'cyan',
        addPageNumbers: true,
      };
    case 'compress-pdf':
      return { compressionPreset: 'balanced' };
    case 'ai-flashcards':
      return { flashcardCount: 12 };
    case 'encrypt-vault':
      return { vaultPassword: 'nexus-batch-2026' };
    default:
      return {};
  }
}

export const WorkflowPipelinesWorkspace: React.FC<WorkflowPipelinesWorkspaceProps> = ({
  onOpenMobileMenu,
  pendingFiles,
  onConsumePendingFiles,
  onNotify,
}) => {
  const isOnline = useOnlineStatus();
  const [pipelines, setPipelines] = useState<WorkflowPipeline[]>(() =>
    loadSavedPipelines()
  );
  const [selectedId, setSelectedId] = useState<string>(
    () => loadSavedPipelines()[0]?.id || STARTER_PIPELINES[0].id
  );

  // Editable draft of the currently selected pipeline
  const activeSaved = useMemo(
    () => pipelines.find((p) => p.id === selectedId) ?? pipelines[0],
    [pipelines, selectedId]
  );

  useEffect(() => {
    const onRestored = () => {
      const reloaded = loadSavedPipelines();
      setPipelines(reloaded);
      setSelectedId((prev) =>
        reloaded.some((p) => p.id === prev) ? prev : reloaded[0]?.id || STARTER_PIPELINES[0].id
      );
    };
    window.addEventListener(WORKSPACE_RESTORED_EVENT, onRestored);
    return () => window.removeEventListener(WORKSPACE_RESTORED_EVENT, onRestored);
  }, []);

  const [draftName, setDraftName] = useState(activeSaved?.name || '');
  const [draftDesc, setDraftDesc] = useState(activeSaved?.description || '');
  const [draftSteps, setDraftSteps] = useState<PipelineStep[]>(activeSaved?.steps || []);
  const [stepToAdd, setStepToAdd] = useState<PipelineStepType>('scrub-metadata');

  // Batch runner state
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [runStates, setRunStates] = useState<BatchFileRunState[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [zipBlob, setZipBlob] = useState<Blob | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!activeSaved) return;
    setDraftName(activeSaved.name);
    setDraftDesc(activeSaved.description);
    setDraftSteps(activeSaved.steps);
  }, [activeSaved?.id]);

  // Accept files routed from SmartDropHome
  useEffect(() => {
    if (!pendingFiles || pendingFiles.length === 0) return;
    const incoming = pendingFiles.slice(0, 20);
    setQueuedFiles(incoming);
    setRunStates(
      incoming.map((f, idx) => ({
        id: `bf-${Date.now()}-${idx}`,
        fileName: f.name,
        sizeBytes: f.size,
        status: 'pending',
        currentStepIndex: 0,
        stepMessage: 'Queued',
        logs: [],
        outputFiles: [],
      }))
    );
    setZipBlob(null);
    onConsumePendingFiles?.();
  }, [pendingFiles]);

  const pipelineUsesAi = useMemo(
    () =>
      draftSteps.some((s) =>
        ['ai-summary', 'ai-tables-xlsx', 'ai-flashcards'].includes(s.type)
      ),
    [draftSteps]
  );

  const handleStageFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).slice(0, 20);
    if (incoming.length === 0) return;
    if (fileList.length > 20) {
      onNotify?.('info', 'Batch queue capped at 20 files per run.');
    }
    setQueuedFiles(incoming);
    setZipBlob(null);
    setRunStates(
      incoming.map((f, idx) => ({
        id: `bf-${Date.now()}-${idx}`,
        fileName: f.name,
        sizeBytes: f.size,
        status: 'pending',
        currentStepIndex: 0,
        stepMessage: 'Ready to run',
        logs: [],
        outputFiles: [],
      }))
    );
  };

  const handleAddStep = () => {
    if (draftSteps.length >= 5) {
      onNotify?.('info', 'Maximum 5 sequential steps per pipeline recipe.');
      return;
    }
    const newStep: PipelineStep = {
      id: `step-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      type: stepToAdd,
      config: defaultConfigForStep(stepToAdd),
    };
    setDraftSteps((prev) => [...prev, newStep]);
  };

  const handleMoveStep = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draftSteps.length) return;
    setDraftSteps((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleUpdateStepConfig = (
    stepId: string,
    patch: Partial<PipelineStep['config']>
  ) => {
    setDraftSteps((prev) =>
      prev.map((s) => (s.id === stepId ? { ...s, config: { ...s.config, ...patch } } : s))
    );
  };

  const handleSavePreset = (asNew = false) => {
    if (draftSteps.length < 2 || draftSteps.length > 5) {
      onNotify?.('error', 'Pipelines require between 2 and 5 steps.');
      return;
    }
    const cleanName = draftName.trim() || 'Custom Pipeline';
    const now = Date.now();

    if (asNew || !activeSaved) {
      const created: WorkflowPipeline = {
        id: `pipe-${now.toString(36)}`,
        name: asNew ? `${cleanName} (Copy)` : cleanName,
        description: draftDesc.trim() || 'Custom multi-step document workflow.',
        createdAt: now,
        updatedAt: now,
        steps: draftSteps,
      };
      const next = [created, ...pipelines];
      setPipelines(next);
      persistSavedPipelines(next);
      setSelectedId(created.id);
      onNotify?.('success', `Saved pipeline "${created.name}".`);
    } else {
      const updated: WorkflowPipeline = {
        ...activeSaved,
        name: cleanName,
        description: draftDesc.trim() || activeSaved.description,
        updatedAt: now,
        steps: draftSteps,
      };
      const next = pipelines.map((p) => (p.id === updated.id ? updated : p));
      setPipelines(next);
      persistSavedPipelines(next);
      onNotify?.('success', `Updated pipeline "${updated.name}".`);
    }
  };

  const handleCreateBlankPreset = () => {
    const now = Date.now();
    const blank: WorkflowPipeline = {
      id: `pipe-${now.toString(36)}`,
      name: 'New Custom Workflow',
      description: 'Chain Stage 1, Stage 2, and Stage 3 operations in sequence.',
      createdAt: now,
      updatedAt: now,
      steps: [
        { id: `s1-${now}`, type: 'scrub-metadata', config: {} },
        { id: `s2-${now}`, type: 'compress-pdf', config: { compressionPreset: 'balanced' } },
      ],
    };
    const next = [blank, ...pipelines];
    setPipelines(next);
    persistSavedPipelines(next);
    setSelectedId(blank.id);
  };

  const handleDeletePreset = (id: string) => {
    if (pipelines.length <= 1) return;
    const next = pipelines.filter((p) => p.id !== id);
    setPipelines(next);
    persistSavedPipelines(next);
    if (selectedId === id) {
      setSelectedId(next[0].id);
    }
  };

  const handleRestoreStarters = () => {
    const customOnly = pipelines.filter(
      (p) => !STARTER_PIPELINES.some((sp) => sp.id === p.id)
    );
    const merged = [...STARTER_PIPELINES, ...customOnly];
    setPipelines(merged);
    persistSavedPipelines(merged);
    setSelectedId(STARTER_PIPELINES[0].id);
    onNotify?.('info', 'Restored all 3 starter workflow presets.');
  };

  const handleRunBatch = async () => {
    if (queuedFiles.length === 0 || draftSteps.length === 0) return;
    if (pipelineUsesAi && !isOnline) {
      onNotify?.(
        'error',
        'Offline Mode: Local PDF & Reader tools active; reconnect for Gemini AI steps.'
      );
      return;
    }
    if (pipelineUsesAi && !(await ensureAiConsent('Batch Workflow Pipeline (AI Steps)'))) {
      return;
    }

    setIsRunning(true);
    setZipBlob(null);
    const allPackaged: Array<{ folder: string; files: PipelineFileArtifact[] }> = [];

    for (let fIdx = 0; fIdx < queuedFiles.length; fIdx++) {
      const file = queuedFiles[fIdx];
      setRunStates((prev) =>
        prev.map((rs, idx) =>
          idx === fIdx
            ? {
                ...rs,
                status: 'running',
                currentStepIndex: 0,
                stepMessage: 'Starting pipeline...',
                logs: [],
                error: undefined,
                outputFiles: [],
              }
            : rs
        )
      );

      try {
        const artifacts = await runPipelineOnSingleFile(
          file,
          draftSteps,
          (stepIndex, message) => {
            setRunStates((prev) =>
              prev.map((rs, idx) =>
                idx === fIdx
                  ? {
                      ...rs,
                      currentStepIndex: stepIndex,
                      stepMessage: message,
                      logs: [...rs.logs, `Step ${stepIndex + 1}/${draftSteps.length}: ${message}`],
                    }
                  : rs
              )
            );
          }
        );

        allPackaged.push({ folder: file.name, files: artifacts });

        setRunStates((prev) =>
          prev.map((rs, idx) =>
            idx === fIdx
              ? {
                  ...rs,
                  status: 'completed',
                  currentStepIndex: draftSteps.length,
                  stepMessage: `Completed (${artifacts.length} output file${artifacts.length === 1 ? '' : 's'})`,
                  outputFiles: artifacts.map((a) => ({
                    name: a.name,
                    sizeBytes:
                      typeof a.data === 'string'
                        ? new TextEncoder().encode(a.data).byteLength
                        : a.data.byteLength,
                  })),
                }
              : rs
          )
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Pipeline execution error.';
        setRunStates((prev) =>
          prev.map((rs, idx) =>
            idx === fIdx
              ? {
                  ...rs,
                  status: 'error',
                  stepMessage: 'Failed',
                  error: msg,
                }
              : rs
          )
        );
      }
    }

    if (allPackaged.length > 0) {
      try {
        const blob = await packagePipelineOutputsToZip(allPackaged);
        setZipBlob(blob);
        onNotify?.(
          'success',
          `Batch finished! ${allPackaged.length} of ${queuedFiles.length} file(s) ready in ZIP.`
        );
      } catch (err) {
        onNotify?.(
          'error',
          err instanceof Error ? err.message : 'Failed bundling ZIP archive.'
        );
      }
    }

    setIsRunning(false);
  };

  return (
    <div className="flex flex-col min-h-full bg-[var(--bg-canvas)]">
      {/* Sticky Workspace Header */}
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 px-5 lg:px-7 py-3 nx-glass border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden px-2.5 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap"
          >
            Menu
          </button>
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] shrink-0">
            <Workflow className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)] truncate">
              Visual Custom Batch Workflow Pipelines
            </h1>
            <p className="text-xs text-[var(--text-muted)] truncate">
              Chain 2–5 Stage 1, Stage 2 &amp; Gemini AI steps and execute across up to 20 files into one .ZIP
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRestoreStarters}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] text-xs text-[var(--text-secondary)] whitespace-nowrap nx-ease"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Starters
          </button>
          <button
            type="button"
            onClick={handleCreateBlankPreset}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Recipe
          </button>
        </div>
      </header>

      <div className="flex-1 px-5 lg:px-7 py-6 max-w-[1440px] w-full mx-auto space-y-6">
        {/* Offline Warning & EU AI Act Notice if Pipeline contains Stage 3 AI Step */}
        {pipelineUsesAi && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--text-primary)]">
            <span>
              This recipe includes Gemini AI output steps. Generated summaries, tables, and flashcards should be verified against source documents.
            </span>
            <AiTransparencyBadge compact />
          </div>
        )}
        {!isOnline && pipelineUsesAi && (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-500">
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Offline Mode: Local PDF &amp; Reader tools active; reconnect for Gemini AI steps in this pipeline (or remove Stage 3 AI steps to run purely offline).
            </span>
          </div>
        )}

        {/* Saved Starter & Custom Presets Strip */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Saved Workflow Recipes ({pipelines.length})
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {pipelines.map((pipe) => {
              const isSelected = pipe.id === activeSaved?.id;
              return (
                <div
                  key={pipe.id}
                  onClick={() => setSelectedId(pipe.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(pipe.id);
                    }
                  }}
                  className={`cursor-pointer rounded-[20px] p-4 nx-ease flex flex-col justify-between gap-2.5 ${
                    isSelected
                      ? 'nx-card border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]/40 bg-[var(--accent-soft)]'
                      : 'nx-card-interactive'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono text-[var(--accent-status)] tabular-nums">
                        {pipe.isStarter ? 'Starter Preset' : 'Custom Recipe'} · {pipe.steps.length} steps
                      </div>
                      <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] truncate mt-0.5">
                        {pipe.name}
                      </h3>
                    </div>
                    {pipelines.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeletePreset(pipe.id);
                        }}
                        className="p-1 rounded-lg text-[var(--text-muted)] hover:text-rose-500"
                        aria-label={`Delete ${pipe.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] line-clamp-2 leading-relaxed">
                    {pipe.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Main 2-Column Builder + Batch Runner */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Sequential Pipeline Builder */}
          <section className="lg:col-span-6 rounded-[20px] nx-card p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Pipeline Recipe Builder
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Configure 2 to 5 sequential actions and save locally
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSavePreset(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl nx-btn-primary nx-pressable text-xs font-semibold"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Preset
                </button>
                <button
                  type="button"
                  onClick={() => handleSavePreset(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-border)] text-xs text-[var(--text-primary)] nx-ease"
                >
                  Save As New
                </button>
              </div>
            </div>

            {/* Name & Description */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Recipe Name
                </label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={draftDesc}
                  onChange={(e) => setDraftDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
            </div>

            {/* Chained Steps List */}
            <div className="space-y-3">
              {draftSteps.map((step, idx) => {
                const meta = PIPELINE_STEP_CATALOG.find((m) => m.type === step.type);
                return (
                  <div
                    key={step.id}
                    className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-primary)] text-xs font-mono tabular-nums flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {meta?.label || step.type}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                            {meta?.stage} · {meta?.description}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveStep(idx, -1)}
                          className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25"
                          aria-label="Move step up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draftSteps.length - 1}
                          onClick={() => handleMoveStep(idx, 1)}
                          className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25"
                          aria-label="Move step down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={draftSteps.length <= 2}
                          onClick={() =>
                            setDraftSteps((prev) => prev.filter((x) => x.id !== step.id))
                          }
                          className="p-1 text-[var(--text-muted)] hover:text-rose-500 disabled:opacity-25"
                          aria-label="Remove step"
                          title={
                            draftSteps.length <= 2
                              ? 'Pipelines require at least 2 steps'
                              : 'Remove step'
                          }
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Inline Step Parameters */}
                    {step.type === 'ocr-scan' && (
                      <div className="flex items-center gap-2 pt-1 text-xs">
                        <span className="text-[var(--text-muted)]">OCR Language:</span>
                        <select
                          value={step.config.ocrLang || 'eng'}
                          onChange={(e) =>
                            handleUpdateStepConfig(step.id, { ocrLang: e.target.value })
                          }
                          className="px-2 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                        >
                          <option value="eng">English (eng)</option>
                          <option value="spa">Spanish (spa)</option>
                          <option value="fra">French (fra)</option>
                          <option value="deu">German (deu)</option>
                        </select>
                      </div>
                    )}

                    {step.type === 'compress-pdf' && (
                      <div className="flex items-center gap-2 pt-1 text-xs">
                        <span className="text-[var(--text-muted)]">Preset:</span>
                        <select
                          value={step.config.compressionPreset || 'balanced'}
                          onChange={(e) =>
                            handleUpdateStepConfig(step.id, {
                              compressionPreset: e.target.value as
                                | 'low'
                                | 'balanced'
                                | 'high',
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                        >
                          <option value="low">Low (Smallest File)</option>
                          <option value="balanced">Balanced (Recommended)</option>
                          <option value="high">High Quality</option>
                        </select>
                      </div>
                    )}

                    {step.type === 'add-watermark' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-xs">
                        <input
                          type="text"
                          value={step.config.watermarkText || ''}
                          onChange={(e) =>
                            handleUpdateStepConfig(step.id, {
                              watermarkText: e.target.value,
                            })
                          }
                          placeholder="Watermark text"
                          className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                        />
                        <select
                          value={step.config.watermarkColor || 'cyan'}
                          onChange={(e) =>
                            handleUpdateStepConfig(step.id, {
                              watermarkColor: e.target.value as
                                | 'cyan'
                                | 'emerald'
                                | 'slate'
                                | 'rose',
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                        >
                          <option value="cyan">Cyan</option>
                          <option value="emerald">Emerald</option>
                          <option value="rose">Crimson</option>
                          <option value="slate">Slate</option>
                        </select>
                        <label className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                          <input
                            type="checkbox"
                            checked={step.config.addPageNumbers ?? true}
                            onChange={(e) =>
                              handleUpdateStepConfig(step.id, {
                                addPageNumbers: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent-primary)]"
                          />
                          Page X of Y
                        </label>
                      </div>
                    )}

                    {step.type === 'ai-flashcards' && (
                      <div className="flex items-center gap-2 pt-1 text-xs">
                        <span className="text-[var(--text-muted)]">Cards per file:</span>
                        <select
                          value={step.config.flashcardCount || 12}
                          onChange={(e) =>
                            handleUpdateStepConfig(step.id, {
                              flashcardCount: Number(e.target.value),
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] font-mono"
                        >
                          {[10, 12, 15, 20].map((n) => (
                            <option key={n} value={n}>
                              {n} cards
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {step.type === 'encrypt-vault' && (
                      <div className="flex items-center gap-2 pt-1 text-xs">
                        <span className="text-[var(--text-muted)]">Passphrase:</span>
                        <input
                          type="password"
                          value={step.config.vaultPassword || ''}
                          onChange={(e) =>
                            handleUpdateStepConfig(step.id, {
                              vaultPassword: e.target.value,
                            })
                          }
                          placeholder="Batch AES-256 password"
                          className="flex-1 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* + Add Step Bar */}
            <div className="pt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)]">
              <select
                value={stepToAdd}
                onChange={(e) => setStepToAdd(e.target.value as PipelineStepType)}
                aria-label="Choose pipeline step to add"
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              >
                {PIPELINE_STEP_CATALOG.map((item) => (
                  <option key={item.type} value={item.type}>
                    [{item.stage}] {item.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={draftSteps.length >= 5}
                onClick={handleAddStep}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] hover:bg-[var(--accent-primary)] hover:text-white disabled:opacity-40 text-xs font-semibold text-[var(--accent-primary)] nx-ease whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Step ({draftSteps.length}/5)
              </button>
            </div>
          </section>

          {/* RIGHT: Batch File Dropzone & Live Execution Tracker */}
          <section className="lg:col-span-6 rounded-[20px] nx-card p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Batch Runner (1–20 Files)
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Final outputs bundle automatically into a single .ZIP archive
                </p>
              </div>
              {queuedFiles.length > 0 && (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => {
                    setQueuedFiles([]);
                    setRunStates([]);
                    setZipBlob(null);
                  }}
                  className="text-xs text-[var(--text-muted)] hover:text-rose-500"
                >
                  Clear Queue
                </button>
              )}
            </div>

            {/* Batch File Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files?.length) handleStageFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`cursor-pointer rounded-2xl border-2 border-dashed p-7 text-center nx-ease ${
                isDragging
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:border-[var(--accent-primary)]'
              }`}
            >
              <Upload className="w-7 h-7 text-[var(--accent-primary)] mx-auto mb-2" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Drop 1 to 20 files into "{draftName || 'Pipeline'}"
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                PDF, PNG/JPG/WEBP, DOCX, XLSX/CSV, Markdown, or TXT
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.xls,.csv,.md,.markdown,.txt"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) handleStageFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={
                  queuedFiles.length === 0 ||
                  draftSteps.length === 0 ||
                  isRunning ||
                  (pipelineUsesAi && !isOnline)
                }
                onClick={handleRunBatch}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl nx-btn-primary nx-pressable disabled:opacity-40 text-xs font-semibold"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Executing Batch Pipeline...
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    Run Batch on {queuedFiles.length} File{queuedFiles.length === 1 ? '' : 's'}
                  </>
                )}
              </button>

              {zipBlob && (
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      zipBlob,
                      `${(draftName || 'nexus-batch').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-outputs.zip`,
                      'application/zip'
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] hover:bg-[var(--accent-primary)] hover:text-white text-[var(--accent-primary)] text-xs font-semibold nx-ease whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  Download Batch .ZIP
                </button>
              )}
            </div>

            {/* Per-File Live Progress Tracker */}
            {runStates.length > 0 && (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {runStates.map((item) => {
                  const pct =
                    item.status === 'completed'
                      ? 100
                      : item.status === 'running'
                        ? Math.max(
                            10,
                            Math.round((item.currentStepIndex / Math.max(1, draftSteps.length)) * 100)
                          )
                        : 0;

                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {item.status === 'completed' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          ) : item.status === 'running' ? (
                            <Loader2 className="w-4 h-4 text-[var(--accent-primary)] animate-spin shrink-0" />
                          ) : item.status === 'error' ? (
                            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                          ) : (
                            <FileStack className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                          )}
                          <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                            {item.fileName}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                            {formatBytes(item.sizeBytes)}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-[var(--accent-primary)] shrink-0">
                          {item.status === 'completed'
                            ? 'Done'
                            : item.status === 'running'
                              ? `Step ${Math.min(draftSteps.length, item.currentStepIndex + 1)}/${draftSteps.length}`
                              : item.status === 'error'
                                ? 'Error'
                                : 'Queued'}
                        </span>
                      </div>

                      <div className="h-1.5 w-full rounded-full bg-[var(--bg-surface)] overflow-hidden">
                        <div
                          className="h-full transition-all"
                          style={{
                            width: `${pct}%`,
                            background:
                              item.status === 'error' ? '#f43f5e' : 'var(--accent-gradient)',
                          }}
                        />
                      </div>

                      <div className="text-[11px] text-[var(--text-muted)]">
                        {item.error ? (
                          <span className="text-rose-500">{item.error}</span>
                        ) : (
                          item.stepMessage
                        )}
                      </div>

                      {item.outputFiles.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {item.outputFiles.map((of, oIdx) => (
                            <span
                              key={oIdx}
                              className="px-2 py-0.5 rounded-lg bg-[var(--accent-status-soft)] border border-[var(--accent-status-border)] text-[10px] font-mono text-[var(--accent-status)]"
                            >
                              {of.name} ({formatBytes(of.sizeBytes)})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
