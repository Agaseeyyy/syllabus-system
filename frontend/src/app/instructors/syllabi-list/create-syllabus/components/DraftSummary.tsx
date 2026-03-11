import { cn } from "@/lib/utils";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@/components/ui/sidebar";
import { Switch } from "@/components/ui/switch";
import { CircleCheck, FileText, Pencil, Sparkles } from "lucide-react";
import type { SemesterValue, Course } from "../types";

// ─── Props ────────────────────────────────────────────────────────────────────

interface DraftSummaryProps {
  step: number;
  year: string;
  semester: SemesterValue;
  selectedCourse?: Course;
  aiEnabled: boolean;
  onGoToStep: (s: number) => void;
}

// ─── Step Divider ─────────────────────────────────────────────────────────────

function StepDivider({ active }: { active: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-px border-t border-dashed border-border/60" />
      {active && (
        <span className="text-[10px] font-semibold tracking-widest text-muted-foreground uppercase">
          Current Step
        </span>
      )}
      <div className="flex-1 h-px border-t border-dashed border-border/60" />
    </div>
  );
}

// ─── DraftSummary ─────────────────────────────────────────────────────────────

export function DraftSummary({
  step,
  year,
  semester,
  selectedCourse,
  aiEnabled,
  onGoToStep,
}: DraftSummaryProps) {
  return (
    <Sidebar
      collapsible="none"
      className="hidden md:flex w-72! border-r border-sidebar-border"
    >
      {/* Header */}
      <SidebarHeader className="border-b border-sidebar-border px-5 py-4 gap-0">
        <h2 className="text-xl font-bold text-foreground">Draft Summary</h2>
      </SidebarHeader>

      {/* Step cards */}
      <SidebarContent className="px-4 py-4 gap-3">
        {/* ── Step 1: Academic Context ── */}
        <StepDivider active={step === 1} />

        <div
          className={cn(
            "rounded-xl border p-4 space-y-3 transition-colors",
            step === 1
              ? "border-primary/60 bg-primary/5"
              : step > 1
                ? "border-border bg-card/40"
                : "border-border bg-card/20 opacity-60",
          )}
        >
          <div className="flex items-center justify-between">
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
            {step > 1 && (
              <button
                onClick={() => onGoToStep(1)}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <Pencil className="size-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-0.5">
                Year
              </div>
              <div className="text-sm font-semibold text-foreground">
                20{year.replace("-", " – 20")}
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
        </div>

        {/* ── Step 2: Course Selection ── */}
        <StepDivider active={step === 2} />

        <div
          className={cn(
            "rounded-xl border p-4 space-y-3 transition-colors",
            step === 2
              ? "border-primary/60 bg-primary/5"
              : step > 2
                ? "border-border bg-card/40"
                : "border-border bg-card/20 opacity-50",
          )}
        >
          <div className="flex items-center justify-between">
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
            {step > 2 && (
              <button
                onClick={() => onGoToStep(2)}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <Pencil className="size-3.5" />
              </button>
            )}
          </div>

          {selectedCourse ? (
            <div className="flex items-start gap-3">
              <div className="rounded-md border border-border bg-secondary px-2 py-1 text-xs font-mono font-bold text-secondary-foreground shrink-0 leading-none text-center">
                {selectedCourse.code.split(" ")[0]}
                <br />
                {selectedCourse.code.split(" ")[1]}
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
        </div>

        {/* ── Step 3: Settings & AI ── */}
        <StepDivider active={step === 3} />

        <div
          className={cn(
            "rounded-xl border p-4 space-y-3 transition-colors",
            step === 3
              ? "border-primary/60 bg-primary/5"
              : "border-border bg-card/20 opacity-50",
          )}
        >
          <div className="flex items-center gap-1.5">
            <span
              className={cn(
                "text-[11px] font-bold uppercase tracking-wider",
                step === 3 ? "text-primary" : "text-muted-foreground",
              )}
            >
              {step === 3 ? "Settings & AI" : "Step 3: Settings"}
            </span>
          </div>

          {step === 3 ? (
            <ul className="space-y-1.5">
              <li className="flex items-center gap-2">
                <FileText className="size-3.5 text-primary shrink-0" />
                <span className="text-xs text-foreground truncate">
                  Standard OBE
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Sparkles className="size-3.5 text-primary shrink-0" />
                <span className="text-xs text-foreground">
                  {aiEnabled ? "AI Assisted" : "AI Disabled"}
                </span>
              </li>
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Pending selection…</p>
          )}
        </div>

        {/* ── Ready to initialize (step 3 only) ── */}
        {step === 3 && (
          <div className="rounded-xl border border-chart-2/40 bg-chart-2/10 p-4">
            <div className="flex items-center gap-2 text-chart-2 font-semibold text-sm">
              <CircleCheck className="size-4 shrink-0" />
              Ready to Initialize
            </div>
            <p className="text-xs text-muted-foreground mt-1.5">
              You have provided all necessary information.
            </p>
          </div>
        )}
      </SidebarContent>

      {/* AI footer */}
      <SidebarFooter className="border-t border-sidebar-border p-4 gap-0">
        <div className="flex items-start gap-3">
          <div className="size-8 rounded-md bg-primary/20 text-primary grid place-items-center shrink-0">
            <Sparkles className="size-4" />
          </div>
          <div className="space-y-1.5 min-w-0">
            <h4 className="text-sm font-semibold text-foreground">
              AI Assistance Ready
            </h4>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Once you select a course, our AI can draft 80% of your syllabus
              content based on the latest curriculum standards.
            </p>
            <div className="flex items-center gap-2 text-xs text-muted-foreground pt-0.5">
              <Switch checked={aiEnabled} disabled size="sm" />
              <span>Enable in next step</span>
            </div>
          </div>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
