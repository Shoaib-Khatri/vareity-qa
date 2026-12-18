'use client';

import React, { useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Code2,
  ListChecks,
  RefreshCw,
  Sparkles,
  Loader2,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  parsePlaywrightScriptToSteps,
  stepsToPlaywrightScript,
} from '@/lib/playwright-script';
import type {
  PlaywrightStepAction,
  TestCase,
  TestPriority,
  TestStep,
} from '@/lib/types';

interface TestCaseEditorModalProps {
  testCase: TestCase;
  onPromptEdit?: (
    draft: TestCase,
    prompt: string
  ) => Promise<{ testCase: TestCase; changeSummary: string }>;
  onSave: (updated: TestCase) => void;
  onClose: () => void;
}

const ACTION_OPTIONS: Array<{
  value: PlaywrightStepAction;
  label: string;
  needsSelector: boolean;
  needsValue: boolean;
  valuePlaceholder?: string;
}> = [
  { value: 'goto', label: 'goto (Navigate URL/Path)', needsSelector: false, needsValue: true, valuePlaceholder: '/pricing or https://...' },
  { value: 'click', label: 'click (Click Element)', needsSelector: true, needsValue: false },
  { value: 'fill', label: 'fill (Type Input Value)', needsSelector: true, needsValue: true, valuePlaceholder: 'Value to enter' },
  { value: 'press', label: 'press (Keyboard Key)', needsSelector: true, needsValue: true, valuePlaceholder: 'Enter' },
  { value: 'waitForSelector', label: 'waitForSelector (Wait Visible)', needsSelector: true, needsValue: false },
  { value: 'waitForTimeout', label: 'waitForTimeout (Wait ms)', needsSelector: false, needsValue: true, valuePlaceholder: '1000' },
  { value: 'assertVisible', label: 'assertVisible (Expect Visible)', needsSelector: true, needsValue: false },
  { value: 'assertText', label: 'assertText (Expect Text)', needsSelector: true, needsValue: true, valuePlaceholder: 'Expected text substring' },
  { value: 'assertTitle', label: 'assertTitle (Expect Page Title)', needsSelector: false, needsValue: true, valuePlaceholder: 'Expected title substring' },
  { value: 'assertUrl', label: 'assertUrl (Expect URL Match)', needsSelector: false, needsValue: true, valuePlaceholder: '/dashboard' },
  { value: 'screenshot', label: 'screenshot (Capture Frame)', needsSelector: false, needsValue: false },
];

export default function TestCaseEditorModal({
  testCase,
  onPromptEdit,
  onSave,
  onClose,
}: TestCaseEditorModalProps) {
  const [mode, setMode] = useState<'steps' | 'script'>('steps');
  const [title, setTitle] = useState(testCase.title);
  const [category, setCategory] = useState(testCase.category);
  const [priority, setPriority] = useState<TestPriority>(testCase.priority);
  const [targetPath, setTargetPath] = useState(testCase.targetPath);
  const [description, setDescription] = useState(testCase.description);
  const [steps, setSteps] = useState<TestStep[]>(testCase.steps);
  const [script, setScript] = useState(testCase.playwrightScript);
  const [scriptDirty, setScriptDirty] = useState(false);

  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [previousDraft, setPreviousDraft] = useState<TestCase | null>(null);

  const buildCurrentDraft = (): TestCase => {
    const currentSteps = scriptDirty
      ? parsePlaywrightScriptToSteps(script, targetPath)
      : steps;
    const currentScript = scriptDirty
      ? script
      : stepsToPlaywrightScript({
          title: title.trim() || 'Untitled Test Case',
          targetPath: targetPath.trim() || '/',
          steps: currentSteps,
        });
    return {
      ...testCase,
      title: title.trim() || 'Untitled Test Case',
      category: category.trim() || 'Functional',
      priority,
      targetPath: targetPath.trim() || '/',
      description: description.trim(),
      steps: currentSteps,
      playwrightScript: currentScript,
    };
  };

  const applyTestCaseToForm = (next: TestCase) => {
    setTitle(next.title);
    setCategory(next.category);
    setPriority(next.priority);
    setTargetPath(next.targetPath);
    setDescription(next.description);
    setSteps(next.steps);
    setScript(next.playwrightScript);
    setScriptDirty(false);
  };

  const handleApplyAiPrompt = async () => {
    if (!onPromptEdit || aiLoading || aiPrompt.trim().length < 3) return;
    setAiLoading(true);
    setAiError(null);
    setAiSummary(null);
    const snapshot = buildCurrentDraft();

    try {
      const result = await onPromptEdit(snapshot, aiPrompt.trim());
      setPreviousDraft(snapshot);
      applyTestCaseToForm(result.testCase);
      setAiSummary(result.changeSummary);
      setAiPrompt('');
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to apply AI prompt edit.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleUndoAi = () => {
    if (!previousDraft) return;
    applyTestCaseToForm(previousDraft);
    setPreviousDraft(null);
    setAiSummary(null);
  };

  const handleModeSwitch = (nextMode: 'steps' | 'script') => {
    if (nextMode === 'script' && !scriptDirty) {
      setScript(
        stepsToPlaywrightScript({
          title,
          targetPath,
          steps,
        })
      );
    } else if (nextMode === 'steps' && scriptDirty) {
      const parsed = parsePlaywrightScriptToSteps(script, targetPath);
      setSteps(parsed);
      setScriptDirty(false);
    }
    setMode(nextMode);
  };

  const handleUpdateStep = (index: number, patch: Partial<TestStep>) => {
    setSteps((prev) =>
      prev.map((step, i) => (i === index ? { ...step, ...patch } : step))
    );
    setScriptDirty(false);
  };

  const handleAddStep = () => {
    setSteps((prev) => [
      ...prev,
      {
        id: `step-${Date.now()}`,
        action: 'assertVisible',
        selector: 'main',
        description: 'Verify main content is visible',
      },
    ]);
    setScriptDirty(false);
  };

  const handleRemoveStep = (index: number) => {
    setSteps((prev) => prev.filter((_, i) => i !== index));
    setScriptDirty(false);
  };

  const handleMoveStep = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= steps.length) return;
    setSteps((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy;
    });
    setScriptDirty(false);
  };

  const handleSyncFromSteps = () => {
    setScript(
      stepsToPlaywrightScript({
        title,
        targetPath,
        steps,
      })
    );
    setScriptDirty(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalSteps = scriptDirty
      ? parsePlaywrightScriptToSteps(script, targetPath)
      : steps;
    const finalScript = scriptDirty
      ? script
      : stepsToPlaywrightScript({
          title: title.trim() || 'Untitled Test Case',
          targetPath: targetPath.trim() || '/',
          steps: finalSteps,
        });

    onSave({
      ...testCase,
      title: title.trim() || 'Untitled Test Case',
      category: category.trim() || 'Functional',
      priority,
      targetPath: targetPath.trim() || '/',
      description: description.trim(),
      steps: finalSteps,
      playwrightScript: finalScript,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-ink/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="editor-modal-title"
    >
      <div className="w-full max-w-3xl h-full bg-canvas border-l border-hairline flex flex-col">
        {/* Header */}
        <div className="h-16 px-6 border-b border-hairline flex items-center justify-between gap-4 shrink-0 bg-surface-soft">
          <h2
            id="editor-modal-title"
            className="font-display text-xl font-medium tracking-[-0.02em] text-ink truncate"
          >
            Edit Test Case
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close editor"
            className="p-2 text-muted hover:text-ink hover:bg-surface-card rounded-full transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* AI Prompt Quick Editor */}
            {onPromptEdit && (
              <div className="p-4 rounded-xl bg-surface-card border border-hairline space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="modal-ai-edit-prompt"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-ink"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-primary" />
                    <span>Edit with AI Prompt</span>
                  </label>
                  <span className="text-[11px] text-muted">
                    Updates steps &amp; Playwright script automatically
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    id="modal-ai-edit-prompt"
                    type="text"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleApplyAiPrompt();
                      }
                    }}
                    disabled={aiLoading}
                    placeholder="e.g., Change route to /pricing, click Pro plan, and verify checkout opens..."
                    className="flex-1 h-9 px-3 text-xs bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    disabled={aiLoading || aiPrompt.trim().length < 3}
                    onClick={() => void handleApplyAiPrompt()}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 text-xs font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active disabled:bg-primary-disabled disabled:text-muted transition-colors whitespace-nowrap"
                  >
                    {aiLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Updating...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Apply Prompt</span>
                      </>
                    )}
                  </button>
                </div>

                {aiError && (
                  <div className="flex items-center gap-1.5 text-xs text-error-text">
                    <AlertCircle className="w-3.5 h-3.5 text-error shrink-0" />
                    <span>{aiError}</span>
                  </div>
                )}

                {aiSummary && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-success-text bg-success-bg border border-success-border rounded-lg px-3 py-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <CheckCircle2 className="w-3.5 h-3.5 text-success-icon shrink-0" />
                      <span>{aiSummary}</span>
                    </div>
                    {previousDraft && (
                      <button
                        type="button"
                        onClick={handleUndoAi}
                        className="inline-flex items-center gap-1 font-medium text-success-text hover:underline whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Undo</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Metadata fields */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-8 space-y-1.5">
                <label className="block text-xs font-medium text-body-strong">
                  Test Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="w-full h-10 px-3.5 text-sm bg-canvas border border-hairline rounded-lg text-ink focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                />
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label className="block text-xs font-medium text-body-strong">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TestPriority)}
                  className="w-full h-10 px-3 text-sm bg-canvas border border-hairline rounded-lg text-ink focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                >
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                </select>
              </div>

              <div className="sm:col-span-6 space-y-1.5">
                <label className="block text-xs font-medium text-body-strong">
                  Category
                </label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Navigation, Forms, Auth, Checkout..."
                  className="w-full h-10 px-3.5 text-sm bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                />
              </div>

              <div className="sm:col-span-6 space-y-1.5">
                <label className="block text-xs font-medium text-body-strong">
                  Target Route Path
                </label>
                <input
                  type="text"
                  value={targetPath}
                  onChange={(e) => setTargetPath(e.target.value)}
                  placeholder="/"
                  className="w-full h-10 px-3.5 text-sm font-mono bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                />
              </div>

              <div className="sm:col-span-12 space-y-1.5">
                <label className="block text-xs font-medium text-body-strong">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-canvas border border-hairline rounded-lg text-ink focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                />
              </div>
            </div>

            {/* Mode Switch */}
            <div className="pt-4 border-t border-hairline flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-surface-card border border-hairline rounded-lg">
                <button
                  type="button"
                  onClick={() => handleModeSwitch('steps')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'steps'
                      ? 'bg-canvas text-ink'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <ListChecks className="w-3.5 h-3.5" />
                  <span>Step Builder ({steps.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('script')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'script'
                      ? 'bg-canvas text-ink'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Playwright Script</span>
                </button>
              </div>

              {mode === 'steps' ? (
                <button
                  type="button"
                  onClick={handleAddStep}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-ink bg-surface-card border border-hairline rounded-lg hover:bg-surface-cream-strong transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-primary" />
                  <span>Add Step</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSyncFromSteps}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-ink bg-surface-card border border-hairline rounded-lg hover:bg-surface-cream-strong transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Regenerate from Steps</span>
                </button>
              )}
            </div>

            {/* Step Builder Mode */}
            {mode === 'steps' && (
              <div className="space-y-3">
                {steps.map((step, index) => {
                  const meta =
                    ACTION_OPTIONS.find((a) => a.value === step.action) ||
                    ACTION_OPTIONS[0];
                  return (
                    <div
                      key={step.id}
                      className="p-4 border border-hairline rounded-xl bg-surface-soft space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-medium text-muted tabular-nums">
                          Step {index + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveStep(index, -1)}
                            disabled={index === 0}
                            aria-label="Move step up"
                            className="p-1 text-muted hover:text-ink disabled:opacity-30 rounded"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveStep(index, 1)}
                            disabled={index === steps.length - 1}
                            aria-label="Move step down"
                            className="p-1 text-muted hover:text-ink disabled:opacity-30 rounded"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveStep(index)}
                            disabled={steps.length <= 1}
                            aria-label="Remove step"
                            className="p-1 text-muted hover:text-error disabled:opacity-30 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-5">
                          <select
                            value={step.action}
                            onChange={(e) =>
                              handleUpdateStep(index, {
                                action: e.target.value as PlaywrightStepAction,
                              })
                            }
                            className="w-full h-9 px-2.5 text-xs font-mono bg-canvas border border-hairline rounded-lg text-ink focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                          >
                            {ACTION_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {meta.needsSelector && (
                          <div className={meta.needsValue ? 'sm:col-span-4' : 'sm:col-span-7'}>
                            <input
                              type="text"
                              value={step.selector || ''}
                              onChange={(e) =>
                                handleUpdateStep(index, { selector: e.target.value })
                              }
                              placeholder="CSS or text=... selector"
                              className="w-full h-9 px-2.5 text-xs font-mono bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                            />
                          </div>
                        )}

                        {meta.needsValue && (
                          <div className={meta.needsSelector ? 'sm:col-span-3' : 'sm:col-span-7'}>
                            <input
                              type="text"
                              value={step.value || ''}
                              onChange={(e) =>
                                handleUpdateStep(index, { value: e.target.value })
                              }
                              placeholder={meta.valuePlaceholder || 'Value'}
                              className="w-full h-9 px-2.5 text-xs font-mono bg-canvas border border-hairline rounded-lg text-ink placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                            />
                          </div>
                        )}
                      </div>

                      <input
                        type="text"
                        value={step.description}
                        onChange={(e) =>
                          handleUpdateStep(index, { description: e.target.value })
                        }
                        placeholder="Plain-English description shown in execution logs"
                        className="w-full h-9 px-3 text-xs bg-canvas border border-hairline rounded-lg text-body placeholder:text-muted-soft focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/15"
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {/* Script Mode */}
            {mode === 'script' && (
              <div className="space-y-2.5">
                <p className="text-xs text-muted leading-relaxed">
                  Edit the Playwright TypeScript script directly. Supported Playwright calls (goto, locator.click, locator.fill, press, waitForSelector, waitForTimeout, expect.toBeVisible, toContainText, toHaveTitle, toHaveURL, screenshot) are parsed safely for cloud execution.
                </p>
                <textarea
                  value={script}
                  onChange={(e) => {
                    setScript(e.target.value);
                    setScriptDirty(true);
                  }}
                  rows={16}
                  spellCheck={false}
                  className="w-full p-4 font-mono text-xs leading-relaxed bg-surface-dark text-on-dark border border-[#2d2a26] rounded-xl focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-primary/25"
                />
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-hairline bg-surface-soft flex items-center justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 h-10 text-sm font-medium text-ink bg-canvas border border-hairline rounded-lg hover:bg-surface-card transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 h-10 text-sm font-medium text-on-primary bg-primary rounded-lg hover:bg-primary-active transition-colors whitespace-nowrap"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
