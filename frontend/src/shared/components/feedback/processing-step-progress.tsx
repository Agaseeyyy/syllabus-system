"use client";

import { useEffect, useId, useState } from "react";
import { CheckCircle2, Loader2, Bot, Workflow, ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/shared/utils/utils";
import { Progress } from "@/shared/components/ui/progress";

export interface ProcessingStep {
  label: string;
  description?: string;
  /** Explicit state for callers whose completion order differs from index order. */
  status?: "done" | "active" | "pending";
  /** Narration lines kept after a step finishes, shown in an expanded panel. */
  notes?: string[];
}

export interface ProcessingStepProgressProps {
  title?: string;
  subtitle?: string;
  steps: ProcessingStep[];
  /** Controlled step index (0-indexed). If omitted, automatically advances using autoAdvanceIntervals. */
  activeStep?: number;
  /** Intervals in ms to spend on each step before advancing (last step stays active until complete). Defaults to [3000, 5000, 8000, 10000]. */
  stepIntervals?: number[];
  showElapsed?: boolean;
  /** Optional ETA text (e.g. "~45s left") shown in place of elapsed time when provided. */
  etaLabel?: string | null;
  className?: string;
  variant?: "card" | "banner" | "compact" | "actions";
}

export function ProcessingStepProgress({
  title = "Processing...",
  subtitle,
  steps,
  activeStep: controlledStep,
  stepIntervals = [3000, 5000, 8000, 12000],
  showElapsed = true,
  etaLabel,
  className,
  variant = "card",
}: ProcessingStepProgressProps) {
  const [internalStep, setInternalStep] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [explicitExpansion, setExplicitExpansion] = useState<Record<string, boolean>>({});
  const actionsId = useId();

  const hasSteps = steps.length > 0;
  const isControlled = controlledStep !== undefined;
  const currentStep = hasSteps ? (isControlled ? controlledStep : internalStep) : 0;

  // Track elapsed seconds only when elapsed time is displayed
  useEffect(() => {
    if (!showElapsed || etaLabel) return;
    const timer = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [showElapsed, etaLabel]);

  // Auto-advance through steps if uncontrolled
  useEffect(() => {
    if (!hasSteps || isControlled) return;
    if (internalStep >= steps.length - 1) return;

    const delay = stepIntervals[internalStep] || 6000;
    const timeout = setTimeout(() => {
      setInternalStep((prev) => Math.min(prev + 1, steps.length - 1));
    }, delay);

    return () => clearTimeout(timeout);
  }, [internalStep, steps.length, isControlled, stepIntervals, hasSteps]);

  const progressPercent = hasSteps
    ? Math.min(Math.round(((currentStep + 0.5) / steps.length) * 100), 95)
    : 0;

  // "actions" derives state from explicit step.status when supplied, so a
  // step that finished out of order is still shown as completed.
  const actionStatuses = steps.map((step, idx) =>
    step.status ?? (idx < currentStep ? "done" : idx === currentStep ? "active" : "pending"));
  const completedCount = actionStatuses.filter(status => status === "done").length;
  const activeCount = actionStatuses.filter(status => status === "active").length;
  // No steps means generation has not reported any work yet — show a waiting
  // state, never a misleading "Completed" or "0/0 steps".
  const runStatus = !hasSteps
    ? "Queued"
    : completedCount === steps.length
      ? "Completed"
      : activeCount > 0 ? "In progress" : "Queued";
  const actionsPercent = hasSteps ? Math.round((completedCount / steps.length) * 100) : 0;

  if (variant === "actions") {
    return (
      <div
        className={cn(
          "rounded-lg border border-border/80 bg-card p-3.5 shadow-xs space-y-3",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 min-w-0">
              <div className="size-7 shrink-0 rounded-md bg-primary/10 flex items-center justify-center">
                <Workflow className="size-4 text-primary" aria-hidden />
              </div>
              <h4 className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">
                {title}
              </h4>
            </div>
            <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
              {subtitle ? <span className="min-w-0 truncate">{subtitle}</span> : null}
              {hasSteps ? (
                <span className="shrink-0 tabular-nums">
                  {completedCount}/{steps.length} steps
                </span>
              ) : null}
              <span
                className={cn(
                  "shrink-0 rounded-full border px-1.5 py-0.5 text-xs font-medium leading-none",
                  runStatus === "Completed" && "border-success/40 bg-success/10 text-success",
                  runStatus === "In progress" && "border-primary/40 bg-primary/10 text-primary",
                  runStatus === "Queued" && "border-border bg-muted/60 text-muted-foreground",
                )}
              >
                {runStatus}
              </span>
            </div>
          </div>
          {etaLabel ? (
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {etaLabel}
            </span>
          ) : showElapsed ? (
            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
              {elapsedSeconds}s
            </span>
          ) : null}
        </div>

        {hasSteps ? <Progress value={actionsPercent} className="h-1" /> : null}

        {hasSteps ? (
          <ol className="space-y-2.5">
            {steps.map((step, idx) => {
              const status = actionStatuses[idx];
              const isActive = status === "active";
              const isDone = status === "done";
              const notes = step.notes ?? [];
              const canExpand = notes.length > 0;
              // Active rows start expanded. An explicit toggle (including a
              // collapse) is remembered, so a newly active step auto-expands
              // unless this row was explicitly closed before.
              const isExpanded = Object.hasOwn(explicitExpansion, step.label)
                ? explicitExpansion[step.label]
                : isActive;
              const notesId = `${actionsId}-notes-${idx}`;
              const icon = (
                <span className="relative z-10 mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-card">
                  {isDone ? (
                    <CheckCircle2 className="size-3.5 text-success" aria-hidden />
                  ) : isActive ? (
                    <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden />
                  ) : (
                    <span className="size-3 rounded-full border border-muted-foreground/40" aria-hidden />
                  )}
                </span>
              );
              const labelRow = (
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate">{step.label}</span>
                    <span className="shrink-0 text-xs font-normal text-muted-foreground">
                      {isDone ? "completed" : isActive ? "in progress" : "queued"}
                    </span>
                  </div>
                </div>
              );
              return (
                <li
                  key={step.label || idx}
                  aria-current={isActive ? "step" : undefined}
                  className={cn(
                    "relative text-xs transition-colors",
                    isDone && "text-muted-foreground",
                    isActive && "text-foreground font-medium",
                    status === "pending" && "text-muted-foreground/50",
                  )}
                >
                  {idx < steps.length - 1 ? (
                    <span
                      aria-hidden
                      className="absolute left-1.75 top-4 -bottom-2.5 w-px bg-border"
                    />
                  ) : null}
                  {canExpand ? (
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-controls={notesId}
                      onClick={() => setExplicitExpansion(previous => ({
                        ...previous,
                        [step.label]: !isExpanded,
                      }))}
                      className="flex w-full min-w-0 items-start gap-2.5 rounded-md py-0.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {icon}
                      {labelRow}
                      {isExpanded ? (
                        <ChevronDown className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      ) : (
                        <ChevronRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      )}
                    </button>
                  ) : (
                    <div className="flex w-full min-w-0 items-start gap-2.5 py-0.5">
                      {icon}
                      {labelRow}
                    </div>
                  )}
                  {canExpand ? (
                    <div
                      id={notesId}
                      hidden={!isExpanded}
                      className="ml-6 mt-1 space-y-1 rounded-md border border-border/70 bg-muted/50 px-2 py-1.5"
                    >
                      {notes.map((note, noteIndex) => (
                        <div key={noteIndex} className="flex items-start gap-1.5">
                          <span aria-hidden className="shrink-0 font-mono text-xs text-primary">
                            &gt;
                          </span>
                          <span className="min-w-0 flex-1 truncate font-mono text-xs font-normal leading-snug text-muted-foreground">
                            {note}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        ) : null}
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div className={cn("rounded-lg border bg-muted/40 p-3 space-y-2", className)}>
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 font-medium text-foreground">
            <Loader2 className="size-3.5 animate-spin text-primary shrink-0" />
            {steps[currentStep]?.label || title}
          </span>
          {etaLabel ? (
            <span className="text-xs text-muted-foreground tabular-nums">{etaLabel}</span>
          ) : showElapsed ? (
            <span className="text-xs text-muted-foreground font-mono tabular-nums">
              {elapsedSeconds}s
            </span>
          ) : null}
        </div>
        {hasSteps ? <Progress value={progressPercent} className="h-1" /> : null}
        {steps[currentStep]?.description ? (
          <p className="text-xs text-muted-foreground leading-tight">
            {steps[currentStep]?.description}
          </p>
        ) : null}
      </div>
    );
  }

  if (variant === "banner") {
    return (
      <div
        className={cn(
          "rounded-lg border border-primary/20 bg-primary/5 p-3.5 space-y-2.5",
          className,
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="size-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <Bot className="size-3.5 text-primary animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-foreground truncate">{title}</div>
              {subtitle ? (
                <div className="text-xs text-muted-foreground truncate">{subtitle}</div>
              ) : null}
            </div>
          </div>
          {etaLabel ? (
            <span className="text-xs text-muted-foreground shrink-0 tabular-nums">{etaLabel}</span>
          ) : showElapsed ? (
            <span className="text-xs text-muted-foreground font-mono shrink-0 tabular-nums">
              {elapsedSeconds}s elapsed
            </span>
          ) : null}
        </div>

        {hasSteps ? <Progress value={progressPercent} className="h-1.5" /> : null}

        {hasSteps ? (
          <div className="space-y-1 pt-0.5">
            {steps.map((step, idx) => {
              const isDone = idx < currentStep;
              const isCurrent = idx === currentStep;
              return (
                <div
                  key={idx}
                  className={cn(
                    "flex items-center gap-2 text-xs transition-colors",
                    isDone && "text-muted-foreground",
                    isCurrent && "text-foreground font-medium",
                    idx > currentStep && "text-muted-foreground/40",
                  )}
                >
                  {isDone ? (
                    <CheckCircle2 className="size-3.5 text-success shrink-0" />
                  ) : isCurrent ? (
                    <Loader2 className="size-3.5 animate-spin text-primary shrink-0" />
                  ) : (
                    <div className="size-3.5 rounded-full border border-muted-foreground/30 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <span className="block truncate">{step.label}</span>
                    {isCurrent && step.description ? (
                      <span className="block truncate text-xs font-normal leading-tight text-muted-foreground">
                        {step.description}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rounded-xl border border-border/80 bg-card p-5 shadow-xs space-y-4",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <div className="size-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <Loader2 className="size-4 animate-spin text-primary" />
            </div>
            <h4 className="text-sm font-semibold text-foreground tracking-tight truncate">
              {title}
            </h4>
          </div>
          {subtitle ? (
            <p className="text-xs text-muted-foreground leading-relaxed pl-9">
              {subtitle}
            </p>
          ) : null}
        </div>
        {etaLabel ? (
          <div className="shrink-0 rounded-md bg-muted/60 px-2 py-0.5 text-xs tabular-nums text-muted-foreground border">
            {etaLabel}
          </div>
        ) : showElapsed ? (
          <div className="shrink-0 rounded-md bg-muted/60 px-2 py-0.5 text-xs font-mono tabular-nums text-muted-foreground border">
            {elapsedSeconds}s
          </div>
        ) : null}
      </div>

      {hasSteps ? <Progress value={progressPercent} className="h-1.5" /> : null}

      {hasSteps ? (
        <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
          {steps.map((step, idx) => {
            const isDone = idx < currentStep;
            const isCurrent = idx === currentStep;
            return (
              <div
                key={idx}
                className={cn(
                  "flex items-start gap-2.5 text-xs transition-colors",
                  isDone && "text-muted-foreground",
                  isCurrent && "text-foreground font-medium",
                  idx > currentStep && "text-muted-foreground/40",
                )}
              >
                <div className="mt-0.5 shrink-0">
                  {isDone ? (
                    <CheckCircle2 className="size-3.5 text-success" />
                  ) : isCurrent ? (
                    <Loader2 className="size-3.5 animate-spin text-primary" />
                  ) : (
                    <div className="size-3.5 rounded-full border border-muted-foreground/30" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate">{step.label}</div>
                  {isCurrent && step.description ? (
                    <div className="text-xs text-muted-foreground font-normal mt-0.5 leading-snug">
                      {step.description}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
