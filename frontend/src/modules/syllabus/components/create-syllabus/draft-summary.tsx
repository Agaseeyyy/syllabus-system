import { cn } from "@/shared/lib/utils";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
} from "@/shared/components/ui/sidebar";
import { Separator } from "@/shared/components/ui/separator";
import { CircleCheck } from "lucide-react";
import type { SemesterValue, Course } from "@/modules/syllabus/types";
import { SummaryStepCard } from "./summary-step-card";

// ─── Props ────────────────────────────────────────────────────────────────────

interface DraftSummaryProps {
  step: number;
  year: string;
  semester: SemesterValue;
  selectedCourse?: Course;
  selectedOutcomeCount: number;
  onGoToStep: (s: number) => void;
}

// ─── Step Divider ─────────────────────────────────────────────────────────────

function StepDivider({ active }: { active: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Separator className="flex-1 border-t border-dashed border-border/60 bg-transparent" />
      {active && (
        <span className="text-[10px] font-semibold tracking-widest text-muted-foreground uppercase">
          Current Step
        </span>
      )}
      <Separator className="flex-1 border-t border-dashed border-border/60 bg-transparent" />
    </div>
  );
}

// ─── DraftSummary ─────────────────────────────────────────────────────────────

export function DraftSummary({
  step,
  year,
  semester,
  selectedCourse,
  selectedOutcomeCount,
  onGoToStep,
}: DraftSummaryProps) {
  return (
    <Sidebar
      collapsible="none"
      className="sticky top-0 hidden h-svh w-72! border-r border-sidebar-border md:flex"
    >
      {/* Header */}
      <SidebarHeader className="border-b border-sidebar-border px-5 py-4 gap-0">
        <h2 className="text-xl font-bold text-foreground">Draft Summary</h2>
      </SidebarHeader>

      {/* Step cards */}
      <SidebarContent className="px-4 py-4 gap-3">
        {/* ── Step 1: Academic Context ── */}
        <StepDivider active={step === 1} />

        <SummaryStepCard
          state={step === 1 ? "active" : step > 1 ? "completed" : "pending"}
          onEdit={step > 1 ? () => onGoToStep(1) : undefined}
          heading={
            <div className="flex items-center gap-1.5">
              {step > 1 && (
                <CircleCheck className="size-3.5 text-chart-2 shrink-0" />
              )}
              <span
                className={cn(
                  "text-[11px] font-bold uppercase tracking-wider",
                  step === 1
                    ? "text-primary"
                    : step > 1
                      ? "text-chart-2"
                      : "text-muted-foreground",
                )}
              >
                {step > 1 ? "Academic Context" : "Step 1: Context"}
              </span>
            </div>
          }
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-0.5">
                Year
              </div>
              <div className="text-sm font-semibold text-foreground">
                {year}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-0.5">
                Term
              </div>
              <div className="text-sm font-semibold text-foreground">
                {semester}
              </div>
            </div>
          </div>
        </SummaryStepCard>

        {/* ── Step 2: Course Selection ── */}
        <StepDivider active={step === 2} />

        <SummaryStepCard
          state={step === 2 ? "active" : step > 2 ? "completed" : "pending"}
          onEdit={step > 2 ? () => onGoToStep(2) : undefined}
          heading={
            <div className="flex items-center gap-1.5">
              {step > 2 && (
                <CircleCheck className="size-3.5 text-chart-2 shrink-0" />
              )}
              <span
                className={cn(
                  "text-[11px] font-bold uppercase tracking-wider",
                  step === 2
                    ? "text-primary"
                    : step > 2
                      ? "text-chart-2"
                      : "text-muted-foreground",
                )}
              >
                {step > 2 ? "Selected Course" : "Step 2: Course"}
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
            <p className="text-sm text-muted-foreground">Pending selection…</p>
          )}
        </SummaryStepCard>

        {/* ── Step 3: Program Outcomes ── */}
        <StepDivider active={step === 3} />

        <SummaryStepCard
          state={step === 3 ? "active" : "pending"}
          heading={
            <div className="flex items-center gap-1.5">
              <span
                className={cn(
                  "text-[11px] font-bold uppercase tracking-wider",
                  step === 3 ? "text-primary" : "text-muted-foreground",
                )}
              >
                Step 3: Outcomes
              </span>
            </div>
          }
        >
          {selectedOutcomeCount > 0 ? (
            <p className="text-sm font-semibold text-foreground">
              {selectedOutcomeCount} selected
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Pending selection…</p>
          )}
        </SummaryStepCard>
      </SidebarContent>
    </Sidebar>
  );
}
