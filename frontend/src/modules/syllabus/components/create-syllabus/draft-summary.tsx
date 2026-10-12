import { cn } from "@/shared/utils/utils";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
} from "@/shared/components/ui/sidebar";
import { CircleCheck } from "lucide-react";
import type { Course } from "@/modules/syllabus/types/wizard";
import { StepDivider } from "./step-divider";
import { SummaryStepCard } from "./summary-step-card";

// ─── Props ────────────────────────────────────────────────────────────────────

interface DraftSummaryProps {
  step: number;
  selectedCourse?: Course;
  selectedOutcomeCount: number;
  onGoToStep: (s: number) => void;
  canChangeCourse?: boolean;
}

// ─── DraftSummary ─────────────────────────────────────────────────────────────

export function DraftSummary({
  step,
  selectedCourse,
  selectedOutcomeCount,
  onGoToStep,
  canChangeCourse = true,
}: DraftSummaryProps) {
  return (
    <Sidebar
      collapsible="none"
      className="sticky top-0 hidden h-svh w-72! md:flex"
    >
      {/* Header */}
      <SidebarHeader>
        <h2 className="text-xl font-bold text-foreground">Draft Summary</h2>
      </SidebarHeader>

      {/* Step cards */}
      <SidebarContent>
        <SidebarGroup>
          <div className="flex flex-col gap-2">
            {/* ── Step 1: Course Selection ── */}
            <StepDivider active={step === 1} />

            <SummaryStepCard
              state={step === 1 ? "active" : step > 1 ? "completed" : "pending"}
              onEdit={step > 1 && canChangeCourse ? () => onGoToStep(1) : undefined}
              heading={
                <div className="flex items-center gap-1.5">
                  {step > 1 && (
                    <CircleCheck className="size-3.5 text-chart-2 shrink-0" />
                  )}
                  <span
                    className={cn(
                      "text-xs font-bold uppercase tracking-wider",
                      step === 1
                        ? "text-primary"
                        : step > 1
                          ? "text-chart-2"
                          : "text-muted-foreground",
                    )}
                  >
                    {step > 1 ? "Selected Course" : "Step 1: Course"}
                  </span>
                </div>
              }
            >
              {selectedCourse ? (
                <div className="flex items-start gap-3">
                  <div className="rounded-md border border-border bg-secondary px-2 py-1 text-xs font-mono font-bold text-secondary-foreground shrink-0 leading-none text-center">
                    {selectedCourse.code}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground leading-tight">
                      {selectedCourse.title}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {selectedCourse.units}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No course selected.
                </p>
              )}
            </SummaryStepCard>

            {/* ── Step 2: Program Outcomes ── */}
            <StepDivider active={step === 2} />

            <SummaryStepCard
              state={step === 2 ? "active" : "pending"}
              heading={
                <div className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      "text-xs font-bold uppercase tracking-wider",
                      step === 2 ? "text-primary" : "text-muted-foreground",
                    )}
                  >
                    Step 2: Outcomes
                  </span>
                </div>
              }
            >
              {selectedOutcomeCount > 0 ? (
                <p className="text-sm font-semibold text-foreground">
                  {selectedOutcomeCount} selected
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No outcomes selected.
                </p>
              )}
            </SummaryStepCard>
          </div>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
