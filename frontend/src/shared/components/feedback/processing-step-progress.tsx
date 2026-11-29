"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Bot } from "lucide-react";
import { cn } from "@/shared/utils/utils";
import { Progress } from "@/shared/components/ui/progress";

export interface ProcessingStep {
  label: string;
  description?: string;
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
  className?: string;
  variant?: "card" | "banner" | "compact";
}

export function ProcessingStepProgress({
  title = "Processing...",
  subtitle,
  steps,
  activeStep: controlledStep,
  stepIntervals = [3000, 5000, 8000, 12000],
  showElapsed = true,
  className,
  variant = "card",
}: ProcessingStepProgressProps) {
  const [internalStep, setInternalStep] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const hasSteps = steps.length > 0;
  const isControlled = controlledStep !== undefined;
  const currentStep = hasSteps ? (isControlled ? controlledStep : internalStep) : 0;

  // Track elapsed seconds
  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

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

  if (variant === "compact") {
    return (
      <div className={cn("rounded-lg border bg-muted/40 p-3 space-y-2", className)}>
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 font-medium text-foreground">
            <Loader2 className="size-3.5 animate-spin text-primary shrink-0" />
            {steps[currentStep]?.label || title}
          </span>
          {showElapsed ? (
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
          {showElapsed ? (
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
        {showElapsed ? (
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
